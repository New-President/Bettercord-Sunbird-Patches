#!/usr/bin/env python3
"""Moves a copy of Bettercord's sources to another Discord build of the same bytecode version.

    python3 combined/tools/port.py <tree> <old base.apk> <new base.apk> <version name>

Bettercord names Discord's JavaScript modules by number, pins a few functions by offset and digest, and names
Java classes the way Discord's shrinker did. All of them move with every Discord build. Modules are matched by
what they contain, and the match is checked against their dependency lists. Classes are matched by
MatchClasses.java. Bettercord's own checks (`scripts/hbc/port_check.py`) then have to find on the new build
everything they find on the old one.
"""
import collections
import difflib
import hashlib
import json
import re
import subprocess
import sys
import zipfile
from pathlib import Path

import apks
from common import COMBINED, TOOLS

PLACEHOLDER = 5_000_000
JS = "patches/src/main/js"
KOTLIN = "patches/src/main/kotlin/app/bettercord/patches"
DESCRIPTOR = re.compile(r"(?<![\w/])L(?:[\w$]+/)+[\w$]+;")
DOTTED = re.compile(r'"((?:[a-z][\w$]*\.)+[\w$]+)"')
# Module numbers upstream left behind in an earlier port, by the path of the module they mean.
STALE = {
    17813: "modules/user_settings/phoenix_launch/native/PhoenixLaunchState.tsx",
    16434: "modules/user_settings/core/native/SettingsRendererConfig.tsx",
    16609: "modules/settings/native/renderer/SettingListRenderer.tsx",
}
# How Bettercord's boot test defines and reaches its stand-ins for Discord's modules.
STAND_INS = re.compile(r"((?:\}, |factories\[))(\d{3,5})(?=, \[|\])")
CALLS = re.compile(r"\b((?:safeRequire|initializedModule)\(\s*)(\d{2,5})(?=\s*[,)])")


class PortError(Exception):
    pass


def signature(bundle, module):
    """What a module holds, without the numbers a build assigns."""
    digest = hashlib.sha1()
    for function in bundle.tree(module):
        digest.update(repr((sorted(bundle.h.string(index) for index in bundle.strings[function]),
                            sorted(bundle.objkeys.get(function, ())), len(bundle.children[function])))
                      .encode("utf-8", "surrogatepass"))
    return digest.digest()


def match_modules(old, new):
    """Maps each module of `old` to its number in `new`, and returns the ones whose code changed."""
    before, after = sorted(old.modules), sorted(new.modules)
    mapped, changed = {}, set()
    matcher = difflib.SequenceMatcher(None, [signature(old, module) for module in before],
                                      [signature(new, module) for module in after], autojunk=False)
    for tag, a, b, c, d in matcher.get_opcodes():
        if tag == "equal":
            mapped.update(zip(before[a:b], after[c:d]))
            continue
        changed.update(before[a:b])
        # Changed modules keep their source path. A few have none, and only match by position.
        paths = collections.defaultdict(list)
        for module in after[c:d]:
            paths[new.path(module)].append(module)
        for module in before[a:b]:
            path = old.path(module)
            if path and len(paths[path]) == 1:
                mapped[module] = paths[path][0]
            elif b - a == d - c and not path and new.path(after[c + module_index(before, a, module)]) is None:
                mapped[module] = after[c + module_index(before, a, module)]
    wrong = [module for module in mapped if module not in changed
             and any(mapped.get(x) != y for x, y in zip(old.deps[module], new.deps[mapped[module]]) if x in mapped)]
    if wrong:
        raise PortError(f"{len(wrong)} modules match by content but not by dependencies, like {old.path(wrong[0])}")
    return mapped, changed


def module_index(modules, start, module):
    return modules.index(module, start) - start


def constants(bundle, raw):
    ids = {}
    for index in range(bundle.h.h["stringCount"]):
        text = bundle.h.string(index)
        if text in ("join", "eval", "", "Promise", "resolve"):
            ids.setdefault(text, index)
    main = bundle.h.func(0)
    body = bundle.h.b[main["offset"]:main["offset"] + main["size"]]
    return {
        "ORIGINAL_SHA256": hashlib.sha256(raw).hexdigest(), "FUNCTION_COUNT": bundle.h.h["functionCount"],
        "GLOBAL_OFFSET": main["offset"], "GLOBAL_SIZE": main["size"], "GLOBAL_SHA256": hashlib.sha256(body).hexdigest(),
        "JOIN_ID": ids["join"], "EVAL_ID": ids["eval"], "EMPTY_STRING_ID": ids[""],
        "PROMISE_ID": ids["Promise"], "RESOLVE_ID": ids["resolve"],
    }


def edit(path, change):
    text = path.read_text(encoding="utf-8")
    path.write_text(change(text), encoding="utf-8", newline="\n")


def port_check(tree, bundle):
    result = subprocess.run([sys.executable, "scripts/hbc/port_check.py", str(bundle)], cwd=tree, text=True, encoding="utf-8",
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    # Numbers differ between builds by design, everything else is a finding.
    lines = [re.sub(r"\d+", "N", line.strip()) for line in result.stdout.splitlines() if line.strip().startswith("[")]
    return collections.Counter(re.sub(r"actual_path=.*", "", line) for line in lines), result.stdout


def remap(tree, mapped, known, stale):
    """Renumbers every module reference. Placeholders keep a number from moving twice."""
    code = """
import subprocess, sys
from pathlib import Path
sys.path.insert(0, "scripts/hbc")
import upgrade_port
upgrade_port.subprocess.run = lambda *args, **options: None
upgrade_port.cmd_apply_metro_map(Path("work/module-map.json"), True)
"""
    placeholders = {str(module): PLACEHOLDER + target for module, target in mapped.items() if module in known}

    def calls(match):
        module = int(match[2])
        target = stale.get(module, mapped.get(module))
        if target is None:
            raise PortError(f"Module {module} is gone")
        return f"{match[1]}{PLACEHOLDER + target}"

    sources = sorted((tree / JS).glob("*.js"))
    for path in sources:
        edit(path, lambda text: CALLS.sub(calls, text))
    edit(tree / "scripts/hbc/runtime_audit.cjs", lambda text: STAND_INS.sub(
        lambda match: f"{match[1]}{PLACEHOLDER + mapped.get(int(match[2]), int(match[2]))}", text))
    (tree / "work/module-map.json").write_text(json.dumps({"metroMap": placeholders}), encoding="utf-8")
    subprocess.run([sys.executable, "-c", code], cwd=tree, check=True, stdout=subprocess.DEVNULL)
    others = ["scripts/hbc/port_check.py", "scripts/hbc/signature_audit.py", "scripts/hbc/runtime_audit.cjs",
              "tests/patch_contracts.json", "tests/feature_hooks.cjs", "tests/badge_engine.cjs", "tests/ui/entry.jsx"]
    moved = {str(module) for module, target in mapped.items() if module in known and module != target}
    missed = []
    for path in [*sources, *(tree / name for name in others if (tree / name).is_file())]:
        text = path.read_text(encoding="utf-8")
        if path in sources:
            for number, line in enumerate(text.split("\n"), 1):
                line = re.sub(r"(^|\s)//.*", "", line)
                missed += [f"{path.name}:{number}: {line.strip()[:120]}" for match in re.finditer(r"(?<![\w.#$])\d{4,5}(?![\w.%])", line)
                           if match[0] in moved]
        text = re.sub(r"(?<!\d)50\d{5}(?!\d)", lambda match: str(int(match[0]) - PLACEHOLDER), text)
        path.write_text(text, encoding="utf-8", newline="\n")
    if missed:
        raise PortError("Numbers that may be module references were not moved:\n" + "\n".join(missed[:20]))


def class_sources(tree):
    return [path for folder in ("patches/src/main/kotlin", "extensions") for path in sorted((tree / folder).rglob("*.kt"))]


def move_classes(tree, old_apk, new_apk):
    """Renames the shrunk Java classes. A name that still exists may well belong to another class now."""
    named = set()
    for path in class_sources(tree):
        text = re.sub(r"(^|\s)//[^\n]*", "", path.read_text(encoding="utf-8")).replace("\\$", "$")
        named |= set(DESCRIPTOR.findall(text)) | {f"L{name.replace('.', '/')};" for name in DOTTED.findall(text)}
    listed = tree / "work/classes.txt"
    listed.write_text("\n".join(sorted(named)), encoding="utf-8", newline="\n")
    result = subprocess.run(["java", "-Xmx2g", "-cp", str(TOOLS / "morphe.jar"), str(COMBINED / "tools/MatchClasses.java"),
                             str(old_apk), str(new_apk), str(listed)], check=True, text=True, encoding="utf-8", stdout=subprocess.PIPE)
    lines = [line.split() for line in result.stdout.splitlines()]
    lost = [line for line in result.stdout.splitlines() if line.startswith("lost")]
    if lost:
        raise PortError("Java classes Bettercord uses are gone:\n" + "\n".join(lost))
    moved = {line[1]: line[2] for line in lines if line[0] == "class" and line[1] != line[2]}
    cases = {(line[1], int(line[2])): int(line[3]) for line in lines if line[0] == "case"}
    dotted = {old[1:-1].replace("/", "."): new[1:-1].replace("/", ".") for old, new in moved.items()}

    patches = tree / KOTLIN / "DiscordPatches.kt"
    text = patches.read_text(encoding="utf-8")
    reply = re.search(r'REPLY_LAMBDA_CLASS = "([^"]+)"', text)
    if reply and reply[1] in moved:
        # The shrinker merged this lambda with others, and the patch tells it apart by number.
        guard = r"(iget v1, v0, \$REPLY_LAMBDA_CLASS->d:I\s+const/16 v2, )0x([0-9a-f]+)"
        number = re.search(guard, text)
        if not number or (reply[1], int(number[2], 16)) not in cases:
            raise PortError("The lambda that shows a reply's text changed")
        edit(patches, lambda text: re.sub(guard, lambda match: f"{match[1]}{cases[reply[1], int(match[2], 16)]:#x}", text))
    for path in class_sources(tree):
        def rename(text):
            text = DESCRIPTOR.sub(lambda match: moved.get(match[0], match[0]), text)
            return DOTTED.sub(lambda match: f'"{dotted.get(match[1], match[1])}"', text)
        if rename(before := path.read_text(encoding="utf-8")) != before:
            edit(path, rename)
    print(f"{len(moved)} of the {len(named)} Java classes Bettercord names moved: "
          + ", ".join(f"{old[1:-1]} -> {new[1:-1]}" for old, new in moved.items()))


def missing_classes(tree, apk):
    """What Bettercord's own class audit doesn't find in an APK."""
    result = subprocess.run([sys.executable, "scripts/hbc/upgrade_port.py", "--dex-audit", str(apk)], cwd=tree,
                            text=True, encoding="utf-8", stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if "DEX Reflection Audit" not in result.stdout:
        raise PortError(f"Bettercord's class audit failed:\n{result.stdout[-2000:]}")
    return {line.strip() for line in result.stdout.splitlines() if "MISSING" in line}


def port(tree, old_apk, new_apk, version):
    tree, old_apk, new_apk = Path(tree).resolve(), Path(old_apk).resolve(), Path(new_apk).resolve()
    (tree / "work").mkdir(exist_ok=True)
    old_bundle, new_bundle = tree / "work/old.bundle", tree / "work/new.bundle"
    for apk, bundle in ((old_apk, old_bundle), (new_apk, new_bundle)):
        with zipfile.ZipFile(apk) as archive:
            bundle.write_bytes(archive.read("assets/index.android.bundle"))
    sys.path.insert(0, str(tree / "scripts/hbc"))
    from hbc import Bundle
    from port_check import BOOTSTRAP_MODULES

    raw = Path(new_bundle).read_bytes()
    old, new = Bundle(str(old_bundle)), Bundle(str(new_bundle))
    known = {module for module, *_ in BOOTSTRAP_MODULES}
    mapped, changed = match_modules(old, new)
    gone = sorted(known - mapped.keys())
    if gone:
        raise PortError(f"Modules Bettercord hooks are gone: {[(module, old.path(module)) for module in gone]}")
    moved = sum(1 for module in known if mapped[module] != module)
    print(f"{len(mapped)} of {len(old.modules)} modules matched, {moved} of the {len(known)} Bettercord uses moved")
    hooked = sorted(known & changed)
    if hooked:
        print("Changed code in modules Bettercord uses: " + ", ".join(str(old.path(module)) for module in hooked))
    paths = {path: module for module, path in new.paths().items()}
    baseline, _ = port_check(tree, old_bundle)
    missing = missing_classes(tree, old_apk)
    remap(tree, mapped, known, {module: paths[path] for module, path in STALE.items() if path in paths})

    values = constants(new, raw)
    for name in ("HbcPrelude.kt", "HbcPrivacy.kt"):
        edit(tree / KOTLIN / name, lambda text: re.sub(
            r"(const val (\w+) = )(\"[0-9a-f]{64}\"|\d+)",
            lambda match: match[1] + (json.dumps(values[match[2]]) if match[2] in values else match[3]), text))
    move_privacy_targets(tree, old, new, mapped, changed)
    located = subprocess.run([sys.executable, "scripts/hbc/privacy_targets.py", str(new_bundle)], cwd=tree,
                             text=True, encoding="utf-8", stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if located.returncode:
        raise PortError(f"A function the privacy patches replace changed:\n{located.stderr[-1500:]}")
    groups = dict(re.findall(r"^    val (\w+) = listOf\(\n(.*?)^    \)$", located.stdout, re.M | re.S))

    def targets(text):
        for name, body in groups.items():
            text, count = re.subn(rf"(^    val {name} = listOf\(\n).*?(^    \))", lambda match: match[1] + body + match[2], text, flags=re.M | re.S)
            if count != 1:
                raise PortError(f"HbcPrivacy.kt has no list {name}")
        return text
    edit(tree / KOTLIN / "HbcPrivacy.kt", targets)

    number = version.split(" - ")[0]
    subprocess.run([sys.executable, "scripts/hbc/upgrade_port.py", "--version-audit", "--bump", number,
                    str(apks.version_code(version)), "--apply"], cwd=tree, check=True, stdout=subprocess.DEVNULL)
    # Upstream's tool writes the platform's line endings.
    for path in [tree / "CHANGELOG.md", *(tree / "patches/src/main").rglob("*.*"), *class_sources(tree)]:
        if path.suffix in (".md", ".kt", ".js") and b"\r\n" in (content := path.read_bytes()):
            path.write_bytes(content.replace(b"\r\n", b"\n"))
    move_classes(tree, old_apk, new_apk)
    if worse := missing_classes(tree, new_apk) - missing:
        raise PortError("Java classes Bettercord uses are gone:\n" + "\n".join(sorted(worse)))
    found, report = port_check(tree, new_bundle)
    worse = found - baseline
    if worse:
        raise PortError(f"Bettercord's own checks find new problems on Discord {version}:\n" + "\n".join(worse) + "\n" + report[-3000:])
    print(f"Bettercord's checks find nothing on {version} that they didn't on the build it was written for")
    return hooked and [old.path(module) for module in hooked]


def move_privacy_targets(tree, old, new, mapped, changed):
    """Renumbers the functions the privacy patches replace. A matched module lists its functions in the same order."""
    owner = {function: module for module in old.modules for function in old.tree(module)}
    # The Kotlin lists hold the numbers that count. Upstream lets those in privacy_targets.py go stale.
    kotlin = (tree / KOTLIN / "HbcPrivacy.kt").read_text(encoding="utf-8")
    patched = iter(re.findall(r'^\s*Target\((\d+), "([^"]+)"', kotlin, re.M))

    def move(match):
        function, name = next(patched, (0, None))
        function = int(function)
        if name != match[3]:
            raise PortError(f"HbcPrivacy.kt lists {name} where privacy_targets.py has {match[3]}")
        module = owner.get(function)
        if module is None or module not in mapped:
            raise PortError(f"The module of {name} is gone")
        tree_after = new.tree(mapped[module])
        if module in changed:
            named = [target for target in tree_after if new.h.fname(target) == name]
            if len(named) != 1:
                raise PortError(f"{name} isn't unique in {old.path(module)} anymore")
            target = named[0]
        else:
            target = tree_after[old.tree(module).index(function)]
        if new.h.fname(target) != name:
            raise PortError(f"{name} became {new.h.fname(target)}")
        return f"{match[1]}{target}, '{name}'"
    edit(tree / "scripts/hbc/privacy_targets.py",
         lambda text: re.sub(r"(^\s*\((?:None|'[^']*'), )(\d+), '([^']+)'", move, text, flags=re.M))


if __name__ == "__main__":
    try:
        port(*sys.argv[1:5])
    except PortError as error:
        raise SystemExit(str(error)) from error
