#!/usr/bin/env python3
"""Signs a verified bundle and publishes it. Runs in the workflow's publish job, the only one that has the key.

    MORPHE_SIGNING_KEY=... GH_TOKEN=... python3 combined/tools/release.py <folder with the build job's files>
"""
import os
import shutil
import subprocess
import sys
from pathlib import Path

from common import REPO, ROOT, run, sha256, signing, state


def git(*args):
    run("git", *args, cwd=ROOT)


def main():
    folder = Path(sys.argv[1]).resolve()
    commits = folder / "commits.bundle"
    if commits.is_file():
        git("fetch", "-q", commits, "HEAD")
        git("merge", "-q", "--ff-only", "FETCH_HEAD")
    # Published first, a release whose commit can't reach main would block the version.
    git("fetch", "-q", "origin", "main")
    git("merge-base", "--is-ancestor", "FETCH_HEAD", "HEAD")

    version = state()["version"]
    tag = f"v{version}"
    bundle = folder / f"patches-{version}.mpp"
    public_key = (ROOT / "morphe-signing.pub").read_text(encoding="utf-8").strip()
    signer = signing()
    signer.sign_mpp(bundle, os.environ.pop("MORPHE_SIGNING_KEY").strip(), public_key)
    signer.verify_mpp(bundle, expected_pub_b64=public_key)
    sums = folder / "SHA256SUMS"
    sums.write_text(f"{sha256(bundle)}  {bundle.name}\n", encoding="utf-8", newline="\n")
    notes = folder / "notes.md"
    changelog = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
    notes.write_text(changelog.split("\n## [", 1)[0].split("\n", 1)[1].strip() + "\n", encoding="utf-8", newline="\n")
    listing = shutil.copy(ROOT / "patches-list.json", folder / "patches-list.json")

    git("tag", "-f", tag)
    git("push", "-q", "-f", "origin", f"refs/tags/{tag}")
    exists = run("gh", "release", "view", tag, "--repo", REPO, check=False, stdout=subprocess.DEVNULL,
                 stderr=subprocess.DEVNULL).returncode == 0
    if exists:
        run("gh", "release", "upload", tag, bundle, sums, listing, "--clobber", "--repo", REPO)
    else:
        run("gh", "release", "create", tag, bundle, sums, listing, "--verify-tag", "--latest", "--title", version,
            "--notes-file", notes, "--repo", REPO)
    # Managers read patches-bundle.json from main, so it only moves once the download exists.
    git("push", "-q", "origin", "HEAD:refs/heads/main")
    print(f"Released {version}")


if __name__ == "__main__":
    main()
