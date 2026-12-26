#!/usr/bin/env python3
"""Takes over new upstream releases and Discord's newest Stable build: sources, pins, changelog and metadata, then
builds and verifies the bundle.

    python3 combined/tools/sync.py [--recheck]

Each new version is one commit on top of HEAD that replaces the upstream-owned files with the release's.
If the newest releases don't work together, it tries them without the new Discord build, then each on its own,
so that one can't hold back the others. A Discord build that Sunbird's loader doesn't fit yet waits until it does. What failed ends up in work/combined/sync-failure.md. Needs a clean working tree.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone

import apks
from bettercord import patched_build
from common import COMBINED, REPO, ROOT, STATE, WORK, state, upstream_bundle

# Everything else in the repository belongs to Bettercord, and follows its releases.
OURS = [
    "combined", "sunbird", "CHANGELOG.md", "PATCHES.md", "patches-list.json", "patches-bundle.json",
    "morphe-signing.pub", ".github/README.md", ".github/workflows", ".github/dependabot.yml",
]
GENERATED = ["CHANGELOG.md", "PATCHES.md", "patches-list.json", "patches-bundle.json", "combined/upstreams.json"]
NAMES = {"bettercord": "Bettercord", "sunbird": "Sunbird"}
BUILDS = "https://tracker.vendetta.rocks/tracker/index"
FAILURE = WORK / "sync-failure.md"


def git(*args, capture=False):
    result = subprocess.run(["git", *args], cwd=ROOT, check=True, text=True, stdout=subprocess.PIPE if capture else None)
    return result.stdout.strip() if capture else None


def api(path):
    headers = {"User-Agent": "combined-patches-sync", "Accept": "application/vnd.github+json"}
    if token := os.environ.get("GH_TOKEN"):
        headers["Authorization"] = f"Bearer {token}"
    with urllib.request.urlopen(urllib.request.Request(f"https://api.github.com/{path}", headers=headers), timeout=60) as response:
        return json.load(response)


def version_key(tag):
    """Orders tags as semantic versions do. None for a tag that isn't one."""
    match = re.fullmatch(r"v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?", tag)
    if not match:
        return None
    suffix = [(0, int(part), "") if part.isdigit() else (1, 0, part) for part in (match[4] or "").split(".") if part]
    return tuple(map(int, match.group(1, 2, 3))), not suffix, suffix


def newest(pin, releases):
    """The pin for the newest usable release, or None if `pin` already is."""
    best = version_key(pin["tag"])
    found = None
    for release in releases:
        key = version_key(release["tag_name"])
        bundles = [asset for asset in release["assets"] if asset["name"].endswith(".mpp")]
        if release["draft"] or (release["prerelease"] and not pin["prereleases"]) or not key or len(bundles) != 1:
            continue
        digest = bundles[0].get("digest") or ""
        if key > best and digest.startswith("sha256:"):
            best, found = key, {"tag": release["tag_name"], "asset": bundles[0]["name"], "sha256": digest[7:]}
    return found


def newest_discord(current):
    """Discord's newest Stable build, or None if `current` is that or newer."""
    try:
        with urllib.request.urlopen(urllib.request.Request(BUILDS, headers={"User-Agent": "combined-patches-sync"}), timeout=60) as response:
            code = json.load(response)["latest"]["stable"]
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(f"::warning::Can't look up Discord's newest build: {error}")
        return None
    return code if isinstance(code, int) and code > current else None


def title_of(chosen):
    return [f"Discord {apks.version_name(pin)}" if name == "discord" else f"{NAMES[name]} {pin['tag']}" for name, pin in chosen.items()]


def attempts(found):
    """What to try, most wanted first: everything, everything but Discord's build, then each alone."""
    tries = [found, {name: pin for name, pin in found.items() if name != "discord"}, *({name: pin} for name, pin in found.items())]
    return [chosen for index, chosen in enumerate(tries) if chosen and chosen not in tries[:index]]


def is_released(version):
    try:
        api(f"repos/{REPO}/releases/tags/v{version}")
        return True
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return False
        raise


def fetch_tag(repo, tag):
    git("fetch", "-q", "--no-tags", "--depth", "1", f"https://github.com/{repo}", f"refs/tags/{tag}")
    return git("rev-parse", "FETCH_HEAD^{commit}", capture=True)


def take_over(name, commit):
    """Puts the files of an upstream's `commit` in the index in place of its current ones."""
    if name == "sunbird":
        git("rm", "-rq", "--cached", "sunbird")
        git("read-tree", "--prefix=sunbird/", commit)
    else:
        git("read-tree", commit)
        git("reset", "-q", "HEAD", "--", *OURS)


def next_version(version):
    major, minor, patch = version.split(".")
    return f"{major}.{minor}.{int(patch) + 1}"


def changelog_entry(version, before, after, targets):
    lines = [f"## [{version}](https://github.com/{REPO}/releases/tag/v{version}) ({datetime.now(timezone.utc):%Y-%m-%d})", ""]
    support = []
    if targets:
        builds = after["sunbird"]["bettercord_builds"]
        support.append(f"* **Discord:** Bettercord patches {targets['bettercord']}. "
                       + (f"Sunbird patches {targets['sunbird']}" if builds["works"] else
                          f"Sunbird doesn't fit that build yet, so it only patches {targets['sunbird']}"))
        if builds["works"] and builds["gaps"]:
            support.append(f"* **Discord - Sunbird:** Not found on 32-bit phones: {', '.join(gap.split(': ', 1)[1] for gap in builds['gaps'])}")
    if support:
        lines += ["### 🚀 Updated App Support", "", *support, ""]
    updates = []
    for name, title in NAMES.items():
        old, new = before[name], after[name]
        if old["tag"] != new["tag"]:
            url = f"https://github.com/{new['repo']}"
            updates.append(f"* **Discord - {title}:** [{new['tag']}]({url}/releases/tag/{new['tag']}) "
                         f"([changes]({url}/compare/{old['tag']}...{new['tag']}))")
    if updates:
        lines += ["### 🔄 Upstream updates", "", *updates, ""]
    return "\n".join(lines) + "\n"


def tool(name, *args):
    """Runs one of our tools and passes its output on, keeping the end of it for a failure report."""
    process = subprocess.Popen([sys.executable, str(COMBINED / "tools" / name), *args], cwd=ROOT, text=True,
                               encoding="utf-8", errors="replace", stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    lines = []
    for line in process.stdout:
        print(line, end="", flush=True)
        lines.append(line)
    if process.wait():
        raise SystemExit(f"{name} failed:\n{''.join(lines[-40:])}")


def current_targets():
    """The Discord versions the built bundle declares for each project."""
    patches = json.loads((ROOT / "patches-list.json").read_text(encoding="utf-8"))["patches"]
    ours = {"Sunbird", "Client switcher"}

    def versions(chosen):
        return sorted({target["version"] for patch in chosen for package in patch["compatiblePackages"]
                       for target in package["targets"]}, key=apks.version_code)

    return {"bettercord": versions(patch for patch in patches if patch["name"] not in ours),
            "sunbird": versions(patch for patch in patches if patch["name"] == "Sunbird")}


def check_compatibility(pins, targets, recheck=False):
    """Records whether Sunbird's loader fits Bettercord's Discord builds. Returns whether the record changed."""
    codes = [apks.version_code(version) for version in targets["bettercord"]]
    key = f"{(ROOT / 'sunbird/loader-version').read_text(encoding='utf-8').strip()} on {', '.join(map(str, codes))}"
    record = pins["sunbird"]["bettercord_builds"]
    if record["checked"] == key and not recheck:
        return False
    import compat
    problems, gaps = compat.check(codes)
    if problems:
        print(f"Sunbird doesn't fit Bettercord's Discord build: {problems}")
    fresh = {"checked": key, "works": not problems, "gaps": problems + gaps}
    pins["sunbird"]["bettercord_builds"] = fresh
    return fresh != record


def save(pins):
    STATE.write_text(json.dumps(pins, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")


def update(chosen, recheck):
    """Commits, builds and verifies the version with the `chosen` upstream releases."""
    before, pins = state(), state()
    title = ", ".join(title_of(chosen)) or "Sunbird compatibility"
    chosen = dict(chosen)
    wanted = chosen.pop("discord", None)
    for name, pin in chosen.items():
        pins[name].update(pin)
        upstream_bundle(name, pins[name])  # Checks the digest and the author's signature.
    for name, pin in chosen.items():
        commit = fetch_tag(pins[name]["repo"], pin["tag"])
        if "commit" in pins[name]:
            pins[name]["commit"] = commit
        take_over(name, commit)
    pins["version"] = next_version(before["version"])
    git("commit", "-q", "--allow-empty", "-m", f"chore(sync): {title}")
    # The index held the new files only, so this writes them and the clean removes those that are gone.
    git("reset", "-q", "--hard")
    git("clean", "-fdq")

    # A Bettercord release can be ahead of the Stable build. Its patches only ever move forward.
    pins["discord"] = max(wanted or before["discord"], patched_build(ROOT))

    changelog = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
    old_targets = current_targets()

    def build(targets=None):
        save(pins)
        (ROOT / "CHANGELOG.md").write_text(changelog_entry(pins["version"], before, pins, targets) + changelog, encoding="utf-8", newline="\n")
        tool("build.py")

    build()
    changed = check_compatibility(pins, current_targets(), recheck)
    if wanted == pins["discord"] and not pins["sunbird"]["bettercord_builds"]["works"]:
        raise SystemExit(f"Sunbird's loader doesn't fit Discord {apks.version_name(wanted)} yet: {pins['sunbird']['bettercord_builds']['gaps']}")
    if changed or current_targets() != old_targets:
        save(pins)
        tool("build.py")  # Whether Sunbird covers Bettercord's build is part of its patch.
        targets = current_targets()
        build({name: " and ".join(versions) for name, versions in targets.items()})
    tool("verify.py")
    git("add", "--", *GENERATED)
    git("commit", "-q", "--amend", "--no-edit")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--recheck", action="store_true", help="check Sunbird against Bettercord's Discord build again")
    options = parser.parse_args()
    if git("status", "--porcelain", capture=True):
        raise SystemExit("The working tree has changes. Commit or stash them first.")
    base = git("rev-parse", "HEAD", capture=True)
    FAILURE.parent.mkdir(parents=True, exist_ok=True)
    FAILURE.unlink(missing_ok=True)

    pins = state()
    found = {name: newest(pins[name], api(f"repos/{pins[name]['repo']}/releases?per_page=100")) for name in NAMES}
    found = {name: pin for name, pin in found.items() if pin}
    for name in NAMES:
        print(f"{NAMES[name]}: {pins[name]['tag']} -> {found[name]['tag'] if name in found else 'up to date'}", flush=True)

    if build := newest_discord(pins["discord"]):
        found["discord"] = build
    print(f"Discord: {pins['discord']} -> {found.get('discord', 'up to date')}", flush=True)

    failures = []
    if found:
        for chosen in attempts(found):
            try:
                update(chosen, options.recheck)
                break
            except (SystemExit, Exception) as error:  # Whatever went wrong, the other upstream gets its turn.
                title = " and ".join(title_of(chosen))
                print(f"::error::{title} can't be taken over")
                print(error, flush=True)
                failures.append(f"### {title}\n\n```\n{str(error).replace('```', '')[-6000:]}\n```\n")
                git("reset", "-q", "--hard", base)
                git("clean", "-fdq")
    elif options.recheck:
        targets = current_targets()
        if check_compatibility(pins, targets, True):
            print("The result differs from combined/upstreams.json")
            failures.append(f"### Sunbird on Discord {targets['bettercord']}\n\nA new check gives another result: "
                            f"`{json.dumps(pins['sunbird']['bettercord_builds'])}`\n")
    if failures:
        FAILURE.write_text("\n".join(failures), encoding="utf-8", newline="\n")

    # A version that never got released, say because publishing it failed, is built again.
    if git("rev-parse", "HEAD", capture=True) == base and not is_released(pins["version"]):
        tool("build.py")
        tool("verify.py")


if __name__ == "__main__":
    main()
