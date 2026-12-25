#!/usr/bin/env python3
"""Builds the combined bundle: Bettercord's patches, Sunbird's patch, Bettercord for Phoenix and the client switcher.

    python3 combined/tools/build.py

- Bettercord's patches are built from its release's sources, moved to a newer Discord build if needed and with
  the client switch in their settings (see bettercord.py).
- Bettercord for Phoenix (`combined/phoenix/`) is a Sunbird plugin made from those same sources.
- Sunbird's patch is compiled from `sunbird/`, with its loaders from its signed release. Three things
  differ from upstream: the patch also accepts Bettercord's Discord version if compat.py found that it works
  there, it brings Bettercord for Phoenix along, and `combined/patches/LauncherPatch.kt` replaces the patch that
  always starts Phoenix.
"""
import json
import os
import re
import shutil
import subprocess
import zipfile
from datetime import datetime, timezone

import apks
from bettercord import TREE, base_apk, bettercord_bundle
from common import COMBINED, REPO, ROOT, TOOLS, WORK, classpath, run, sha256, signing, state, toolchain, upstream_bundle

BUILD = WORK / "build"
SUNBIRD = ROOT / "sunbird/patches/src/main/kotlin"
SUNBIRD_PATCHES = SUNBIRD / "tools/sunbird/patches"
PLUGIN = "plugins/bettercord-phoenix.json"
# Sunbird's patch starts without plugins.
NO_PLUGINS = '"{}".toByteArray()'
WITH_PLUGIN = f"""(object {{}}.javaClass.getResourceAsStream("/{PLUGIN}")?.readBytes()
                    ?: throw PatchException("Missing plugin resource {PLUGIN}."))"""
WITH_TARGETS = """
private fun withBettercordTargets(vararg own: AppTarget) =
    (app.bettercord.patches.discord.targets + own).distinctBy { it.version }
"""


def kotlinc(sources, output, *libraries, friend=None):
    friends = [f"-Xfriend-paths={friend}"] if friend else []
    run("java", "-Xmx1g", "-jar", TOOLS / "kotlinc/lib/kotlin-compiler.jar", "-no-stdlib", "-no-reflect",
        "-jvm-target", "11", "-Xlambdas=class", "-module-name", "combined", "-cp", classpath(*libraries),
        *friends, *sources, "-d", output)


def d8(output, *inputs, libraries=(), min_api=26):
    output.mkdir(parents=True)
    extra = [arg for library in libraries for arg in ("--classpath", library)]
    # This R8 can't read Kotlin 2.4 metadata and warns about every class, so its output is only shown on failure.
    result = run("java", "-Xmx1g", "-cp", TOOLS / "r8.jar", "com.android.tools.r8.D8", "--release", "--min-api", min_api,
                 "--lib", TOOLS / "android.jar", *extra, "--output", output, *inputs,
                 check=False, capture_output=True, text=True)
    if result.returncode:
        raise SystemExit(f"D8 failed:\n{result.stderr[-4000:]}")
    produced = sorted(path.name for path in output.glob("*.dex"))
    if produced != ["classes.dex"]:
        raise SystemExit(f"Expected one DEX file, got {produced}")
    return (output / "classes.dex").read_bytes()


def switch_extension():
    classes = BUILD / "switch-classes"
    classes.mkdir()
    run("javac", "--release", "11", "-Xlint:-options", "-cp", TOOLS / "android.jar", "-d", classes,
        *sorted((COMBINED / "extension").rglob("*.java")))
    return d8(BUILD / "switch-dex", *sorted(classes.rglob("*.class")), min_api=24)  # Discord's own minimum


def phoenix_plugin(pins):
    """Bettercord as a plugin for Sunbird, from the sources that the classic client's patches were just built from."""
    own = re.findall(r'AppTarget\(version = "([^"]+)"', (SUNBIRD_PATCHES / "Constants.kt").read_text(encoding="utf-8"))
    builds = [pins["discord"], *sorted({apks.version_code(version) for version in own} - {pins["discord"]})]
    names = []
    for code in builds:
        listed = run("java", "-cp", TOOLS / "morphe.jar", COMBINED / "tools/HostNames.java", base_apk(code), stdout=subprocess.PIPE, text=True).stdout
        (BUILD / f"host-{code}.txt").write_text(listed, encoding="utf-8", newline="\n")
        names.append(f"{apks.version_name(code)}={BUILD / f'host-{code}.txt'}")
    spec, target = BUILD / "settings.json", BUILD / "plugins.json"
    run("node", COMBINED / "phoenix/extract.cjs", TREE / "patches/src/main/resources/bettercord/bootstrap.js",
        TREE / "patches/src/main/kotlin/app/bettercord/patches/DiscordPatches.kt", spec)
    bettercord = pins["bettercord"]
    # Translations are downloaded from the release the settings are from.
    packs = f"https://raw.githubusercontent.com/{bettercord['repo']}/{bettercord['commit']}/patches/src/main/resources/bettercord/i18n/"
    run("node", COMBINED / "phoenix/bundle.cjs", TREE, spec, ",".join(names), packs, pins["version"], target)
    return target.read_bytes()


def sunbird_sources(pin):
    """Sunbird's own sources, but for its launcher patch, with Bettercord's Discord version and plugin added."""
    launcher = SUNBIRD_PATCHES / "LauncherPatch.kt"
    if sha256(launcher) != pin["replaced_launcher_patch"]:
        raise SystemExit("Sunbird changed LauncherPatch.kt. Carry the change over to combined/patches/LauncherPatch.kt, "
                         "then update replaced_launcher_patch in combined/upstreams.json.")
    folder = BUILD / "sunbird-src"
    folder.mkdir()
    for source in SUNBIRD_PATCHES.glob("*.kt"):
        if source != launcher:
            shutil.copy(source, folder)
    inject = folder / "InjectLoaderPatch.kt"
    text = inject.read_text(encoding="utf-8")
    if text.count(NO_PLUGINS) != 1:
        raise SystemExit("Sunbird's InjectLoaderPatch.kt no longer writes one empty plugin list")
    inject.write_text(text.replace(NO_PLUGINS, WITH_PLUGIN), encoding="utf-8", newline="\n")
    if pin["bettercord_builds"]["works"]:
        constants = folder / "Constants.kt"
        text = constants.read_text(encoding="utf-8")
        if text.count("targets = listOf(") != 1:
            raise SystemExit("Sunbird's Constants.kt no longer declares one list of targets")
        constants.write_text(text.replace("targets = listOf(", "targets = withBettercordTargets(") + WITH_TARGETS, encoding="utf-8", newline="\n")
    return [*sorted(folder.glob("*.kt")), *sorted((COMBINED / "patches").glob("*.kt"))]


def manifest(version, bettercord):
    # Morphe Patcher keeps its older behaviour for bundles built for an older version. Bettercord's 189 patches
    # rely on what it declares, and Sunbird's patch works the same either way.
    attributes = dict(line.split(": ", 1) for line in bettercord.read("META-INF/MANIFEST.MF").decode().splitlines() if ": " in line)
    lines = [
        "Manifest-Version: 1.0", "Name: Bettercord + Sunbird",
        "Description: Bettercord and Sunbird for Discord in one source.",
        f"Version: {version}", f"Patcher-Version: {attributes['Patcher-Version']}",
        f"Source: https://github.com/{REPO}", f"Website: https://github.com/{REPO}",
        "Author: Kevz-ozz, Sunbird", "License: GPL-3.0",
    ]
    if any(len(line) > 70 for line in lines):
        raise SystemExit("A manifest line is too long for the JAR format")
    return ("\r\n".join(lines) + "\r\n\r\n").encode()


def assemble(target, version, bettercord_path, sunbird_path, sunbird_classes, extension, plugin):
    with zipfile.ZipFile(bettercord_path) as bettercord, zipfile.ZipFile(sunbird_path) as sunbird, \
            zipfile.ZipFile(sunbird_classes) as compiled:
        entries = {"META-INF/MANIFEST.MF": manifest(version, bettercord)}

        def add(name, content):
            if name in entries:
                raise SystemExit(f"Both projects ship {name}")
            entries[name] = content

        for name in bettercord.namelist():
            if name not in ("META-INF/MANIFEST.MF", "classes.dex") and not name.endswith("/"):
                add(name, bettercord.read(name))
        for name in compiled.namelist():
            if name != "META-INF/MANIFEST.MF" and not name.endswith("/"):
                add(name, compiled.read(name))
        loaders = [name for name in sunbird.namelist() if name.startswith("loader/") and not name.endswith("/")]
        if len([name for name in loaders if name.startswith("loader/libphoenix-")]) != 2:
            raise SystemExit(f"Sunbird's bundle no longer carries two loaders: {loaders}")
        for name in loaders:
            add(name, sunbird.read(name))
        add("extensions/client-switch.mpe", extension)
        add(PLUGIN, plugin)

        classes = BUILD / "all-classes.jar"
        with zipfile.ZipFile(classes, "w") as out:
            for name, content in entries.items():
                if name.endswith(".class"):
                    out.writestr(name, content)
        entries["classes.dex"] = d8(BUILD / "patches-dex", classes, libraries=[TOOLS / "morphe.jar"])

    # Fixed order and timestamps, so the same inputs give the same bundle.
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as out:
        for name in ["META-INF/MANIFEST.MF", *sorted(name for name in entries if name != "META-INF/MANIFEST.MF")]:
            entry = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            entry.compress_type = zipfile.ZIP_DEFLATED
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            out.writestr(entry, entries[name])


def write_patch_list(bundle):
    generator = BUILD / "patch-list.jar"
    kotlinc([SUNBIRD / "util/PatchListGenerator.kt"], generator, TOOLS / "morphe.jar", TOOLS / "gson.jar")
    # It writes ../patches-list.json.
    run("java", "-cp", classpath(generator, TOOLS / "morphe.jar", TOOLS / "gson.jar"),
        "util.PatchListGeneratorKt", bundle, cwd=ROOT / "combined")
    patches = json.loads((ROOT / "patches-list.json").read_text(encoding="utf-8"))["patches"]

    def cell(text):
        return (text or "").replace("|", "\\|").replace("\n", " ")

    rows = [f"| {cell(patch['name'])} | {'On' if patch['default'] else 'Off'} | "
            f"{', '.join(t['version'] for package in patch['compatiblePackages'] for t in package['targets'])} | "
            f"{cell(patch['description'])} |" for patch in patches]
    (ROOT / "PATCHES.md").write_text(
        f"# Patches\n\n{len(patches)} patches for `com.discord`.\n\n"
        "| Patch | Default | Discord | Description |\n| --- | --- | --- | --- |\n" + "\n".join(rows) + "\n", encoding="utf-8", newline="\n")
    return patches


def write_metadata(version, asset):
    existing = ROOT / "patches-bundle.json"
    previous = json.loads(existing.read_text(encoding="utf-8")) if existing.is_file() else {}
    # Managers read a new created_at as an update, so a rebuild of the same version keeps it.
    same = previous.get("version") == version and f"/{REPO}/" in previous.get("download_url", "")
    changelog = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
    if not changelog.startswith(f"## [{version}]"):
        raise SystemExit(f"CHANGELOG.md has no entry for {version} at the top")
    existing.write_text(json.dumps({
        # A LocalDateTime: an offset makes managers reject the source.
        "created_at": previous["created_at"] if same else datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S"),
        "description": changelog.split("\n## [", 1)[0].split("\n", 1)[1].strip(),
        "download_url": f"https://github.com/{REPO}/releases/download/v{version}/{asset}",
        "page_url": f"https://github.com/{REPO}/releases/tag/v{version}",
        "public_key": (ROOT / "morphe-signing.pub").read_text(encoding="utf-8").strip(),
        "signature_download_url": "",
        "version": version,
    }, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")


def main():
    pins = state()
    version = pins["version"]
    toolchain()
    bettercord = bettercord_bundle(pins)
    sunbird = upstream_bundle("sunbird", pins["sunbird"])
    if BUILD.exists():
        shutil.rmtree(BUILD)
    BUILD.mkdir(parents=True)

    extension, plugin = switch_extension(), phoenix_plugin(pins)
    sunbird_classes = BUILD / "sunbird.jar"
    kotlinc(sunbird_sources(pins["sunbird"]), sunbird_classes, TOOLS / "morphe.jar", bettercord, friend=bettercord)
    bundle = BUILD / f"patches-{version}.mpp"
    assemble(bundle, version, bettercord, sunbird, sunbird_classes, extension, plugin)
    patches = write_patch_list(bundle)
    write_metadata(version, bundle.name)

    key = os.environ.get("MORPHE_SIGNING_KEY", "").strip()
    if key:
        _, fingerprint = signing().sign_mpp(bundle, key, (ROOT / "morphe-signing.pub").read_text(encoding="utf-8"))
        print(f"Signed with {fingerprint}")
    elif os.environ.get("REQUIRE_SIGNATURE") == "1":
        raise SystemExit("MORPHE_SIGNING_KEY is missing")
    (BUILD / "SHA256SUMS").write_text(f"{sha256(bundle)}  {bundle.name}\n", encoding="utf-8", newline="\n")
    print(f"{bundle.relative_to(ROOT)}: {len(patches)} patches{'' if key else ', unsigned'}")


if __name__ == "__main__":
    main()
