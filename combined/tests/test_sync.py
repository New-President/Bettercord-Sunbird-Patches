"""python3 -m unittest discover -s combined/tests"""
import io
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import apks  # noqa: E402
import compat  # noqa: E402
import sync  # noqa: E402

PIN = {"tag": "v0.0.14-beta.5", "prereleases": True}


def release(tag, prerelease=False, draft=False, assets=1, digest="sha256:ab"):
    return {"tag_name": tag, "prerelease": prerelease, "draft": draft,
            "assets": [{"name": f"{index}.mpp", "digest": digest} for index in range(assets)] + [{"name": "SHA256SUMS"}]}


class Versions(unittest.TestCase):
    def test_order(self):
        tags = ["v0.0.13", "v0.0.14-alpha", "v0.0.14-beta.2", "v0.0.14-beta.10", "v0.0.14-rc.1", "v0.0.14", "v0.1.0", "v0.10.0"]
        self.assertEqual(sorted(reversed(tags), key=sync.version_key), tags)
        self.assertIsNone(sync.version_key("nightly"))

    def test_newest(self):
        def tag(releases, pin=PIN):
            return (sync.newest(pin, releases) or {}).get("tag")
        self.assertEqual(tag([release("v0.0.14-beta.6", True), release("v0.0.14-beta.10", True), release("v0.0.13")]), "v0.0.14-beta.10")
        self.assertEqual(tag([release("v0.0.14"), release("v0.0.14-beta.6", True)]), "v0.0.14")
        self.assertIsNone(tag([release("v0.0.14-beta.5", True), release("v0.0.13")]))
        self.assertIsNone(tag([release("v0.0.15", draft=True), release("v0.0.16", assets=0), release("v0.0.17", assets=2),
                               release("v0.0.18", digest=None), release("latest")]))
        self.assertIsNone(tag([release("v0.2.0-beta.1", True)], {"tag": "v0.1.8", "prereleases": False}))

    def test_version_code(self):
        self.assertEqual([apks.version_name(code) for code in (359024, 359201, 360105)], ["359.24 - Stable", "359.1 - Alpha", "360.5 - Beta"])
        self.assertEqual([apks.version_code(name) for name in ("359.20 - Stable", "359.1 - Alpha", "360.5 - Beta")], [359020, 359201, 360105])
        with self.assertRaises(SystemExit):
            apks.version_code("359.20")


class Choices(unittest.TestCase):
    def test_attempts(self):
        b, s, d = {"tag": "v1"}, {"tag": "v2"}, 360005
        self.assertEqual(sync.attempts({"bettercord": b, "sunbird": s, "discord": d}),
                         [{"bettercord": b, "sunbird": s, "discord": d}, {"bettercord": b, "sunbird": s}, {"bettercord": b}, {"sunbird": s}, {"discord": d}])
        self.assertEqual(sync.attempts({"bettercord": b, "discord": d}), [{"bettercord": b, "discord": d}, {"bettercord": b}, {"discord": d}])
        self.assertEqual(sync.attempts({"discord": d}), [{"discord": d}])
        self.assertEqual(sync.title_of({"bettercord": b, "discord": d}), ["Bettercord v1", "Discord 360.5 - Stable"])

    def test_newest_discord(self):
        def answer(content):
            return mock.patch("urllib.request.urlopen", return_value=io.BytesIO(content))
        with answer(b'{"latest":{"alpha":361205,"stable":360005}}'):
            self.assertEqual(sync.newest_discord(359024), 360005)
        with answer(b'{"latest":{"stable":359024}}'):
            self.assertIsNone(sync.newest_discord(359024))
        for broken in (b"<html>", b"{}", b'{"latest":[]}'):
            with answer(broken), mock.patch("builtins.print"):
                self.assertIsNone(sync.newest_discord(359024))


class Changelog(unittest.TestCase):
    def entry(self, works, gaps=()):
        def pins(tag):
            return {"bettercord": {"repo": "a/b", "tag": tag},
                    "sunbird": {"repo": "c/d", "tag": "v1", "bettercord_builds": {"works": works, "gaps": list(gaps)}}}
        return sync.changelog_entry("1.0.1", pins("v1"), pins("v2"), {"bettercord": "360.1 - Stable", "sunbird": "360.2 - Alpha"})

    def test_entry(self):
        text = self.entry(True, ["360001 armeabi-v7a: staff flag"])
        self.assertTrue(text.startswith("## [1.0.1]("))
        self.assertIn("https://github.com/a/b/compare/v1...v2", text)
        self.assertNotIn("c/d", text)
        self.assertIn("32-bit phones: staff flag", text)
        self.assertIn("doesn't fit that build yet", self.entry(False))


class Compatibility(unittest.TestCase):
    def check(self, arm64, arm32, host=(0, "")):
        """Runs check_build with made-up checker results."""
        import zipfile
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            for split in ("arm64_v8a", "armeabi_v7a"):
                with zipfile.ZipFile(folder / f"{split}.apk", "w") as archive:
                    archive.writestr(f"lib/{split.replace('_', '-', 1) if split.startswith('arm64') else 'armeabi-v7a'}/libapp.so", b"")
            with zipfile.ZipFile(folder / "1.apkm", "w") as archive:
                archive.writestr("base.apk", b"")
                for split in ("arm64_v8a", "armeabi_v7a"):
                    archive.write(folder / f"{split}.apk", f"split_config.{split}.apk")

            def run(*command, **_):
                code, text = host if "--check-host" in command else arm64 if "arm64" in str(command[1]) else arm32
                return subprocess.CompletedProcess(command, code, text)
            with mock.patch.multiple(compat, WORK=folder, fetch=lambda code: folder / "1.apkm", run=run), mock.patch("builtins.print"):
                return compat.check_build(folder, 1)

    def test_results(self):
        good, miss = (0, "ok    staff flag           x\n"), (1, "MISS  staff flag           none\nError: 1 locators missed\n")
        self.assertEqual(self.check(good, good), ([], []))
        self.assertEqual(self.check(good, miss), ([], ["armeabi-v7a: staff flag"]))
        self.assertEqual(self.check(miss, good), (["arm64-v8a: staff flag"], []))
        self.assertEqual(self.check(good, (1, miss[1] * 3))[0], ["armeabi-v7a: staff flag"] * 3)
        self.assertEqual(self.check(good, good, (1, "no name"))[0], ["host calls: missing"])
        for crash in ((101, "panicked"), (1, "Error: not an ELF file")):
            with self.assertRaises(SystemExit):
                self.check(crash, good)


class Takeover(unittest.TestCase):
    """Runs the file replacement on small repositories."""

    def setUp(self):
        temporary = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name) / "fork"
        self.upstream = Path(temporary.name) / "upstream"
        for folder in (self.root, self.upstream):
            folder.mkdir()
            self.git(folder, "init", "-q", "-b", "main")
            self.git(folder, "config", "user.name", "test")
            self.git(folder, "config", "user.email", "test@example.invalid")
            self.git(folder, "config", "core.autocrlf", "false")
        patcher = mock.patch.object(sync, "ROOT", self.root)
        patcher.start()
        self.addCleanup(patcher.stop)

    def git(self, folder, *args):
        return subprocess.run(["git", *args], cwd=folder, check=True, capture_output=True, text=True).stdout

    def commit(self, folder, files):
        for name, text in files.items():
            path = folder / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")
        self.git(folder, "add", "-f", "-A")
        self.git(folder, "commit", "-qm", "files")
        return self.git(folder, "rev-parse", "HEAD").strip()

    def result(self, name, files):
        commit = self.commit(self.upstream, files)
        self.git(self.root, "fetch", "-q", str(self.upstream), "main")
        sync.take_over(name, commit)
        self.git(self.root, "commit", "-qm", "sync")
        self.git(self.root, "reset", "-q", "--hard")
        self.git(self.root, "clean", "-fdq")
        self.assertEqual(self.git(self.root, "status", "--porcelain"), "")
        self.assertEqual(len(self.git(self.root, "show", "-s", "--format=%P", "HEAD").split()), 1)
        return {path.relative_to(self.root).as_posix(): path.read_text(encoding="utf-8")
                for path in self.root.rglob("*") if path.is_file() and ".git" not in path.relative_to(self.root).parts[:1]}

    OWN = {"combined/tools/a.py": "ours", "CHANGELOG.md": "ours", ".github/workflows/ours.yml": "ours", ".github/README.md": "ours",
           "morphe-signing.pub": "ours"}

    def test_bettercord(self):
        self.commit(self.root, {**self.OWN, "sunbird/x": "sunbird", "README.md": "old", "gone.txt": "old", "scripts/a": "old"})
        files = self.result("bettercord", {
            "README.md": "new", "scripts/a": "old", "scripts/b": "new", "CHANGELOG.md": "theirs", "morphe-signing.pub": "theirs",
            ".github/workflows/build.yml": "theirs", ".github/dependabot.yml": "theirs", ".github/FUNDING.yml": "new"})
        self.assertEqual(files, {**self.OWN, "sunbird/x": "sunbird", "README.md": "new", "scripts/a": "old", "scripts/b": "new",
                                 ".github/FUNDING.yml": "new"})

    def test_sunbird(self):
        self.commit(self.root, {**self.OWN, "sunbird/gone": "old", "sunbird/kept": "old", "README.md": "bettercord"})
        files = self.result("sunbird", {"kept": "new", "README.md": "theirs", ".gitignore": "ignored\n", "ignored": "tracked anyway"})
        self.assertEqual(files, {**self.OWN, "README.md": "bettercord", "sunbird/kept": "new", "sunbird/README.md": "theirs",
                                 "sunbird/.gitignore": "ignored\n", "sunbird/ignored": "tracked anyway"})


class Repository(unittest.TestCase):
    def test_metadata_matches_the_pins(self):
        root = Path(__file__).resolve().parents[2]
        pins = json.loads((root / "combined/upstreams.json").read_text(encoding="utf-8"))
        bundle = json.loads((root / "patches-bundle.json").read_text(encoding="utf-8"))
        self.assertEqual(bundle["version"], pins["version"])
        self.assertTrue(bundle["download_url"].endswith(f"/v{pins['version']}/patches-{pins['version']}.mpp"))
        self.assertEqual(bundle["public_key"], (root / "morphe-signing.pub").read_text(encoding="utf-8").strip())
        self.assertRegex(bundle["created_at"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$")


if __name__ == "__main__":
    unittest.main()
