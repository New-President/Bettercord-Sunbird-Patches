#!/usr/bin/env python3
"""Patches real Discord builds with the combined bundle and checks the resulting APKs.

    python3 combined/tools/verify.py [--stable 359020.apkm] [--alpha 359201.apkm] [--jobs 3]

--stable is the newest build Bettercord patches, --alpha the newest that only Sunbird does. Both are
downloaded unless given. The Bettercord bundle it was built from is patched in too: what it changes must come out
the same from the combined bundle. Bettercord for Phoenix is tried on a stand-in for Phoenix.
"""
import argparse
import concurrent.futures
import json
import re
import shutil
import subprocess
import time
import zipfile
from pathlib import Path

import apks
from bettercord import bettercord_bundle
from build import PLUGIN
from common import COMBINED, ROOT, TOOLS, WORK, classpath, state, toolchain, upstream_bundle

OUT = WORK / "verify"
LOADERS = {
    "arm64-v8a": ("libphoenix-arm64.so", "libshadowhook_nothing-arm64.so"),
    "armeabi-v7a": ("libphoenix-armv7.so", "libshadowhook_nothing-armv7.so"),
}
JS_BUNDLE = "assets/index.android.bundle"
# Everything the switcher and Sunbird's patch may change over Bettercord's own output.
# Morphe Patcher derives the baseline profiles from the DEX files, so they change along with them.
SUNBIRD_CHANGES = re.compile(
    r"AndroidManifest\.xml|resources\.arsc|classes\d*\.dex|META-INF/.*|assets/phoenix_fat_client_aliases\.txt|"
    r"assets/(dexopt|art-profile)/.*|lib/[^/]+/(libapp|liblibdiscord_wasm_host|libplm|libplm\.plugins|libshadowhook_nothing)\.so")


def patch(name, bundle, apkm, enable=()):
    """Runs the Morphe CLI and returns the patched APK, its log and how long it took."""
    folder = OUT / name
    folder.mkdir(parents=True)
    apk, log, report = folder / "patched.apk", folder / "patch.log", folder / "result.json"
    command = ["java", "-Xmx2g", "-jar", TOOLS / "morphe.jar", "patch", "-p", bundle, "-t", folder / "tmp",
               "-r", report, "-o", apk, "--unsigned"]
    command += [arg for patch_name in enable for arg in ("-e", patch_name)]
    started = time.time()
    with log.open("w", encoding="utf-8") as output:
        code = subprocess.run([str(arg) for arg in [*command, apkm]], stdout=output, stderr=subprocess.STDOUT).returncode
    text = log.read_text(encoding="utf-8", errors="replace")
    shutil.rmtree(folder / "tmp", ignore_errors=True)
    if code or not apk.is_file() or re.search(r"\bSEVERE\b", text):
        raise SystemExit(f"{name}: patching failed\n" + "\n".join(text.splitlines()[-40:]))
    applied = set(re.findall(r"Applied: (.+?)\s*$", text, re.M))
    return apk, applied, time.time() - started


def fail_unless(condition, message):
    if not condition:
        raise SystemExit(message)


def check_sunbird(name, apk, original, loaders, plugin):
    with zipfile.ZipFile(apk) as patched, zipfile.ZipFile(original) as source:
        names = set(patched.namelist())
        abis = [abi for abi in LOADERS if f"lib/{abi}/libapp.so" in names]
        fail_unless(abis, f"{name}: no libapp.so")
        for abi in abis:
            loader, probe = LOADERS[abi]
            split = next(entry for entry in source.namelist() if abi.replace("-", "_") in entry)
            with source.open(split) as stream, zipfile.ZipFile(stream) as apk_split:
                before = apk_split.read(f"lib/{abi}/libapp.so")
            expected = before.replace(b"\0liblog.so\0", b"\0libplm.so\0")
            fail_unless(before != expected and patched.read(f"lib/{abi}/libapp.so") == expected,
                        f"{name}: {abi}/libapp.so should differ from Discord's only in its liblog.so dependency")
            fail_unless(patched.read(f"lib/{abi}/libplm.so") == loaders[f"loader/{loader}"], f"{name}: wrong {abi} loader")
            fail_unless(patched.read(f"lib/{abi}/libshadowhook_nothing.so") == loaders[f"loader/{probe}"], f"{name}: wrong {abi} probe")
            fail_unless(patched.read(f"lib/{abi}/libplm.plugins.so") == plugin, f"{name}: wrong {abi} plugin bundle")
        manifest = patched.read("AndroidManifest.xml")
        for text in ("app.combined.client.ClientSwitchActivity", "combined-client", ":client_switch", "app.combined.client.default"):
            fail_unless(text.encode() in manifest or text.encode("utf-16-le") in manifest, f"{name}: {text} missing from the manifest")
    checked = subprocess.run(["java", "-cp", str(TOOLS / "morphe.jar"), str(COMBINED / "tools/CheckApk.java"), str(apk)],
                             check=True, capture_output=True, text=True).stdout.split("\n")
    launchers = [line for line in checked if line.startswith("launcher ")]
    fail_unless(len(launchers) == 1 and launchers[0].endswith("default=auto returns=true"), f"{name}: launcher not patched: {checked}")
    fail_unless("switch classes true true true" in checked, f"{name}: switch classes missing: {checked}")
    hooks = next((set(line.split()[1:]) for line in checked if line.startswith("hooks ")), set())
    expected_hooks = {"audio", "engine", "gateway", "incoming", "looks-bitmap", "looks-open", "looks-view"}
    fail_unless(expected_hooks <= hooks, f"{name}: missing hooks {sorted(expected_hooks - hooks)} (found {sorted(hooks)})")
    return abis


def check_plugin():
    """Runs Bettercord for Phoenix against a stand-in for Phoenix: every feature, then every control on every page."""
    built = WORK / "build/plugins.json"
    for name, *arguments in (("phoenix_features.cjs",), ("phoenix_settings.cjs", WORK / "build/settings.json")):
        result = subprocess.run(["node", str(COMBINED / "tests" / name), str(built), *map(str, arguments)],
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
        fail_unless(result.returncode == 0, f"{name} failed:\n{result.stdout[-4000:]}")
        print(f"{name}: {result.stdout.strip().splitlines()[-1]}", flush=True)


def digests(apk):
    with zipfile.ZipFile(apk) as archive:
        return {entry.filename: (entry.CRC, entry.file_size) for entry in archive.infolist()}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--stable", type=Path)
    parser.add_argument("--alpha", type=Path)
    parser.add_argument("--jobs", type=int, default=3)
    options = parser.parse_args()

    pins = state()
    toolchain()
    bundle = WORK / "build" / f"patches-{pins['version']}.mpp"
    bettercord = bettercord_bundle(pins)
    with zipfile.ZipFile(upstream_bundle("sunbird", pins["sunbird"])) as archive:
        loaders = {name: archive.read(name) for name in archive.namelist() if name.startswith("loader/")}
    with zipfile.ZipFile(bundle) as archive:
        plugin = archive.read(PLUGIN)
    fail_unless(list(json.loads(plugin)) == ["Bettercord"], "The plugin for Phoenix is missing")
    listed = json.loads((ROOT / "patches-list.json").read_text(encoding="utf-8"))["patches"]
    ours = {"Sunbird", "Client switcher"}
    targets = {entry["name"]: {apks.version_code(target["version"]) for package in entry["compatiblePackages"]
                               for target in package["targets"]} for entry in listed}
    stable = max(code for name, codes in targets.items() if name not in ours for code in codes)
    own = targets["Sunbird"] - {code for name, codes in targets.items() if name not in ours for code in codes}
    shared = pins["sunbird"]["bettercord_builds"]["works"]
    fail_unless(ours <= targets.keys() and targets["Sunbird"] == targets["Client switcher"], "Sunbird's patches are missing")
    fail_unless((stable in targets["Sunbird"]) == shared, f"Sunbird's targets don't match upstreams.json: {targets['Sunbird']}")
    every = [name for name, codes in targets.items() if stable in codes]
    defaults = {entry["name"] for entry in listed if entry["default"] and entry["name"] in every}
    options.stable = options.stable or apks.fetch(stable)
    options.alpha = options.alpha or (apks.fetch(max(own)) if own else None)
    print(f"Discord {stable}: {len(every)} patches, {len(defaults)} on by default", flush=True)
    check_plugin()
    if OUT.exists():
        shutil.rmtree(OUT)

    # "Stay on classic Discord" forces the launcher method to return false, overriding the Client switcher.
    switcher_conflicts = {"Stay on classic Discord"}
    combined_every = [name for name in every if name not in switcher_conflicts]
    runs = {
        "everything": (bundle, options.stable, combined_every),
        "defaults": (bundle, options.stable, ()),
        "bettercord-only": (bettercord, options.stable, [name for name in combined_every if name not in ours]),
    }
    if options.alpha:
        runs["sunbird-alpha"] = (bundle, options.alpha, ())
    with concurrent.futures.ThreadPoolExecutor(options.jobs) as pool:
        futures = {name: pool.submit(patch, name, *arguments) for name, arguments in runs.items()}
        results = {name: future.result() for name, future in futures.items()}
    for name, (_, applied, seconds) in results.items():
        print(f"{name}: {len(applied)} patches applied in {seconds:.0f}s", flush=True)

    applied = {name: result[1] for name, result in results.items()}
    fail_unless(applied["everything"] == set(combined_every), f"everything: not applied: {set(combined_every) - applied['everything']}")
    fail_unless((ours <= applied["defaults"]) == shared, "defaults: Sunbird is applied where it shouldn't be, or missing")
    fail_unless(applied["defaults"] <= defaults, f"defaults: unexpected {applied['defaults'] - defaults}")
    fail_unless(applied["bettercord-only"] == set(combined_every) - ours, "bettercord-only: patches differ")

    for name in runs:
        if ours <= applied[name]:
            abis = check_sunbird(name, results[name][0], runs[name][1], loaders, plugin)
            print(f"{name}: Sunbird's loader, Bettercord for Phoenix and the client switch are in place for {', '.join(abis)}", flush=True)
    if options.alpha:
        fail_unless(applied["sunbird-alpha"] == ours, f"sunbird-alpha: applied {applied['sunbird-alpha']}")

    combined, upstream = digests(results["everything"][0]), digests(results["bettercord-only"][0])
    fail_unless("assets/bettercord/injection.json" in combined, "everything: Bettercord's runtime is missing")
    fail_unless(combined[JS_BUNDLE] == upstream[JS_BUNDLE], "Bettercord's JavaScript differs from what it was built with")
    different = {name for name in combined.keys() | upstream.keys() if combined.get(name) != upstream.get(name)}
    unexpected = sorted(name for name in different if not SUNBIRD_CHANGES.fullmatch(name))
    fail_unless(not unexpected, f"Differs from Bettercord's own output: {unexpected[:20]}")
    print(f"Bettercord parity: {len(combined) - len(different)} of {len(combined)} files identical to its own output, "
          f"JavaScript included; the rest are Sunbird's and the switcher's")


if __name__ == "__main__":
    main()
