#!/usr/bin/env python3
"""Gets the Bettercord bundle for the Discord build in upstreams.json.

    python3 combined/tools/bettercord.py

It is built from the sources of the pinned release with Bettercord's own script, which also runs its tests. Two
things are done to them first: each release patches exactly one Discord build, so if Discord has moved on they are
moved to the newer one with port.py, and additions() puts the client switch into Bettercord's settings.
"""
import hashlib
import os
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

import apks
from common import COMBINED, WORK, run, state, toolchain, upstream_bundle

PORT = WORK / "port"
TREE = PORT / "tree"
PATCHES = "patches/src/main/kotlin/app/bettercord/patches/DiscordPatches.kt"


def patched_build(tree):
    """The Discord version code a Bettercord source tree is written for."""
    codes = re.findall(r"versionCode = (\d+)", (Path(tree) / PATCHES).read_text(encoding="utf-8"))
    if len(set(codes)) != 1:
        raise SystemExit(f"Bettercord no longer patches exactly one Discord build: {codes}")
    return int(codes[0])


def checkout(pin):
    """The release's sources, checked against the pinned commit."""
    TREE.mkdir(parents=True, exist_ok=True)
    if not (TREE / ".git").is_dir():
        run("git", "init", "-q", TREE)
        run("git", "-C", TREE, "config", "core.autocrlf", "false")
    run("git", "-C", TREE, "fetch", "-q", "--no-tags", "--depth", "1", f"https://github.com/{pin['repo']}", f"refs/tags/{pin['tag']}")
    commit = run("git", "-C", TREE, "rev-parse", "FETCH_HEAD^{commit}", capture_output=True, text=True).stdout.strip()
    if commit != pin["commit"]:
        raise SystemExit(f"{pin['tag']} points at {commit}, not at the pinned {pin['commit']}")
    run("git", "-C", TREE, "checkout", "-q", "-f", commit)
    # Its downloaded tools stay, and their digests are checked again on every build.
    run("git", "-C", TREE, "clean", "-ffdqx", "-e", "/work/tools")


# Between Bettercord's summary card and its features, where the plugin in the Phoenix client has it too.
SWITCH_ROW = """            clientSwitchThere && Row ? el(Group, {key:"client", title:CLIENT_SWITCH_TEXT.title},
                el(Row, {key:"client-switch", label:CLIENT_SWITCH_TEXT.label, subLabel:CLIENT_SWITCH_TEXT.hint,
                    icon:rowIcon(13156, "ArrowsUpDownIcon"), arrow:true, onPress:openClientSwitch})) : null,
"""
SWITCH_CODE = """    // The client switch of Bettercord + Sunbird. It is a screen outside this process, which has to end for the other client to start.
    const CLIENT_SWITCH = "combined-client://switch";
    // Bettercord's language files don't have these, so they stay in English.
    const CLIENT_SWITCH_TEXT = {title:"Client", label:"Switch client", hint:"Now: Bettercord (classic Discord). Switch to Sunbird, Discord's Phoenix client.",
        failed:"Couldn't open the client switch"};
    let clientSwitchFound = false;
    function useClientSwitch() {
        const [there, setThere] = React.useState(clientSwitchFound);
        React.useEffect(() => {
            let open = true;
            try {
                if (!there && RN && RN.Linking && typeof RN.Linking.canOpenURL === "function")
                    RN.Linking.canOpenURL(CLIENT_SWITCH).then(can => { clientSwitchFound = !!can; if (open && can) setThere(true); }).catch(() => {});
            } catch (e) { dlog("W", "clientSwitch", e); }
            return () => { open = false; };
        }, []);
        return there;
    }
    function openClientSwitch() {
        haptic("SELECTION");
        const failed = e => { dlog("W", "clientSwitch", e); reviewToast(reviewUI(), CLIENT_SWITCH_TEXT.failed, bcIcon(5975, "CircleInformationIcon")); };
        Promise.resolve().then(saveNow).then(() => RN.Linking.openURL(CLIENT_SWITCH + "?to=phoenix")).catch(failed);
    }

"""


def additions(tree):
    """What this project changes in Bettercord itself."""
    source = Path(tree) / "patches/src/main/js"
    edits = {name: (source / name).read_text(encoding="utf-8") for name in ("00_core.js", "60_hub_ai_notify.js")}

    def replace(name, old, new, count=1):
        if edits[name].count(old) != count:
            raise SystemExit(f"Bettercord changed {name}: {old.strip()[:80]!r} is there {edits[name].count(old)} times, not {count}")
        edits[name] = edits[name].replace(old, new)

    page = "    function BettercordHubPage() {\n"
    hub = "60_hub_ai_notify.js"
    replace(hub, page, SWITCH_CODE + page)
    replace(hub, "        const [toolsOpen, setToolsOpen] = React.useState(false);\n",
            "        const clientSwitchThere = useClientSwitch();\n        const [toolsOpen, setToolsOpen] = React.useState(false);\n")
    replace(hub, "            studioCards.length ? el(BettercordReveal, ", SWITCH_ROW + "            studioCards.length ? el(BettercordReveal, ")
    # The saved bookmarks overwrote the switch of the same name in the settings file, which lost one or the other.
    if "extra.localBookmarks = localBookmarksData()" in edits["00_core.js"]:
        replace("00_core.js", "extra.localBookmarks = localBookmarksData()", "extra.localBookmarksData = localBookmarksData()")
        replace("00_core.js", "localBookmarksLoad(loaded.localBookmarks)", "localBookmarksLoad(loaded.localBookmarksData || loaded.localBookmarks)")
    for name, text in edits.items():
        (source / name).write_text(text, encoding="utf-8", newline="\n")


def base_apk(code):
    path = PORT / f"{code}.apk"
    if not path.is_file():
        with zipfile.ZipFile(apks.fetch(code)) as archive:
            path.write_bytes(archive.read("base.apk"))
    return path


def bundle_key(pins):
    digest = hashlib.sha256(f"{pins['bettercord']['sha256']} {pins['discord']}".encode())
    for name in ("port.py", "MatchClasses.java", "bettercord.py"):
        digest.update((COMBINED / "tools" / name).read_bytes())
    return digest.hexdigest()


def bettercord_bundle(pins):
    """The bundle for `pins`. The sources it was built from stay in TREE."""
    # Nothing is built from a release that its author's key doesn't vouch for.
    upstream_bundle("bettercord", pins["bettercord"])
    target, stamp = PORT / "patches.mpp", PORT / "patches.key"
    key = bundle_key(pins)
    if target.is_file() and stamp.is_file() and stamp.read_text(encoding="utf-8") == key:
        return target
    stamp.unlink(missing_ok=True)
    checkout(pins["bettercord"])
    before = patched_build(TREE)
    if before > pins["discord"]:
        raise SystemExit(f"Bettercord already patches Discord {before}, newer than {pins['discord']}")
    additions(TREE)  # First, so that port.py moves the module numbers in them too.
    if before < pins["discord"]:
        print(f"Moving Bettercord {pins['bettercord']['tag']} from Discord {before} to {pins['discord']}", flush=True)
        run(sys.executable, COMBINED / "tools/port.py", TREE, base_apk(before), base_apk(pins["discord"]), apks.version_name(pins["discord"]))
    # Bettercord's own key signs only Bettercord's own releases, and ours isn't for upstream code to see.
    environment = {name: value for name, value in os.environ.items() if name not in ("MORPHE_SIGNING_KEY", "GH_TOKEN", "GITHUB_TOKEN")}
    result = run(sys.executable, "scripts/build.py", cwd=TREE, env=environment, check=False,
                 stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    built = sorted((TREE / "patches/build/libs").glob("*.mpp"))
    if result.returncode or len(built) != 1:
        raise SystemExit(f"Bettercord doesn't build:\n{result.stdout[-6000:]}")
    shutil.copyfile(built[0], target)
    stamp.write_text(key, encoding="utf-8")
    return target


if __name__ == "__main__":
    toolchain()
    print(bettercord_bundle(state()))
