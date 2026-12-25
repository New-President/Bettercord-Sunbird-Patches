#!/usr/bin/env python3
"""Checks whether Sunbird's released loader finds what it hooks in a Discord build.

    python3 combined/tools/compat.py 359020 [...]

Sunbird only declares the Alpha it was tested on. Its own checkers, built from the commit its loader was
built from, tell whether it also fits the Discord build Bettercord patches. Needs Rust and clang.
"""
import concurrent.futures
import os
import subprocess
import sys
import zipfile

from apks import fetch
from common import ROOT, WORK, run

SOURCE = "https://github.com/sunbird-tools/sunbird"
ABIS = {"arm64-v8a": "arm64_v8a", "armeabi-v7a": "armeabi_v7a"}


def loader():
    return (ROOT / "sunbird/loader-version").read_text(encoding="utf-8").strip()


def build_checkers():
    commit = loader().rsplit("-", 1)[-1]
    source = WORK / "sunbird-src"
    if not (source / ".git").is_dir():
        run("git", "clone", "-q", "--filter=blob:none", "--no-checkout", SOURCE, source)
    run("git", "-C", source, "fetch", "-q", "origin")
    run("git", "-C", source, "checkout", "-q", "-f", commit)
    # Sunbird builds with nightly Rust. RUSTC_BOOTSTRAP lets a stable compiler accept its feature flags.
    run("cargo", "build", "--locked", "--profile", "dev-fast", "-p", "sigscan", "-p", "patcher",
        cwd=source, env={**os.environ, "RUSTC_BOOTSTRAP": "1"})
    return source / "target/dev-fast"


def check_build(tools, code):
    """Returns the problems that rule the build out, and the smaller gaps on 32-bit phones."""
    folder = WORK / "compat" / str(code)
    folder.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(fetch(code)) as archive:
        (folder / "base.apk").write_bytes(archive.read("base.apk"))
        for abi, split in ABIS.items():
            with archive.open(f"split_config.{split}.apk") as stream, zipfile.ZipFile(stream) as apk:
                (folder / f"{abi}.so").write_bytes(apk.read(f"lib/{abi}/libapp.so"))
    commands = {abi: [tools / "sigscan", folder / f"{abi}.so", "check"] for abi in ABIS}
    commands["host calls"] = [tools / "patcher", "--check-host", folder / "base.apk"]
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        results = dict(zip(commands, pool.map(
            lambda command: run(*command, check=False, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True),
            commands.values())))
    problems, gaps = [], []
    for name, result in results.items():
        print(f"--- {code} {name}: exit {result.returncode}\n{result.stdout}", flush=True)
        if result.returncode == 0:
            continue
        missed = [line.split("  ")[1].strip() for line in result.stdout.splitlines() if line.startswith("MISS")]
        if result.returncode != 1 or (name in ABIS and not missed):
            raise SystemExit(f"Sunbird's checker crashed on {code} ({name})")
        # The loader skips a feature whose code it can't find. One that only 32-bit phones miss is no reason to
        # withhold Sunbird from everyone, unless hardly anything is left.
        if name == "armeabi-v7a" and len(missed) <= 2:
            gaps += [f"{name}: {locator}" for locator in missed]
        else:
            problems += [f"{name}: {locator}" for locator in missed or ["missing"]]
    return problems, gaps


def check(codes):
    tools = build_checkers()
    problems, gaps = [], []
    for code in codes:
        found = check_build(tools, code)
        problems += [f"{code} {problem}" for problem in found[0]]
        gaps += [f"{code} {gap}" for gap in found[1]]
    return problems, gaps


if __name__ == "__main__":
    found_problems, found_gaps = check([int(code) for code in sys.argv[1:]])
    print(f"Problems: {found_problems or 'none'}\nGaps: {found_gaps or 'none'}")
    sys.exit(1 if found_problems else 0)
