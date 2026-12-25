"""Shared by the combined bundle's tools: pinned downloads, upstream bundles and process helpers."""
import concurrent.futures
import hashlib
import json
import os
import subprocess
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
COMBINED = ROOT / "combined"
WORK = ROOT / "work" / "combined"
TOOLS = WORK / "tools"
STATE = COMBINED / "upstreams.json"
REPO = os.environ.get("GITHUB_REPOSITORY", "New-President/Bettercord-Sunbird-Patches")

# The CLI built on Morphe Patcher 2.9.0, the version Universal Patch Manager's Morphe runtime 1.2.0 patches with.
TOOLCHAIN = {
    "morphe.jar": (
        "https://github.com/MorpheApp/morphe-desktop/releases/download/v2.7.0/morphe-desktop-2.7.0-all.jar",
        "7d6a28a58bd772f80646f6c4aa3bf5fae7836ded0702705750a5bd5d6144b583"),
    "kotlin.zip": (
        "https://github.com/JetBrains/kotlin/releases/download/v2.4.0/kotlin-compiler-2.4.0.zip",
        "ba1b9e6eb6ddc3275079224f2e9ea4a2b02eef7d59ce2d38404f04b22613c20a"),
    "r8.jar": (
        "https://storage.googleapis.com/r8-releases/raw/8.12.22/r8.jar",
        "f18a6d1d7b37b7c9c8fbbcb5fd65b62f18bf7ce8f5be8e623b72648e282d964e"),
    "android-platform.zip": (
        "https://dl.google.com/android/repository/platform-35_r02.zip",
        "0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0"),
    "gson.jar": (
        "https://repo.maven.apache.org/maven2/com/google/code/gson/gson/2.14.0/gson-2.14.0.jar",
        "2cbd119bf1961c28788310963dc80ba65f58cdeec1dd139c8bdb1240faa2c36f"),
}


def state():
    return json.loads(STATE.read_text(encoding="utf-8"))


def classpath(*paths):
    return os.pathsep.join(str(path) for path in paths)


def run(*args, check=True, **options):
    return subprocess.run([str(arg) for arg in args], check=check, **options)


def sha256(path):
    with Path(path).open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def download(url, target, expected=None):
    """Downloads `url` to `target` unless a copy with the expected digest is there. Retries network errors."""
    target = Path(target)
    if target.is_file() and (expected is None or sha256(target) == expected):
        return target
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_name(target.name + ".part")
    for attempt in range(4):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "combined-patches-build"})
            with urllib.request.urlopen(request, timeout=60) as response, partial.open("wb") as out:
                while chunk := response.read(1 << 20):
                    out.write(chunk)
            break
        except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
            permanent = isinstance(error, urllib.error.HTTPError) and error.code in (400, 401, 403, 404, 410)
            if permanent or attempt == 3:
                raise SystemExit(f"Can't download {url}: {error}") from error
            time.sleep(2 ** attempt)
    if expected and sha256(partial) != expected:
        partial.unlink()
        raise SystemExit(f"{url} doesn't have the expected SHA-256 {expected}")
    partial.replace(target)
    return target


def toolchain():
    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        for future in [pool.submit(download, url, TOOLS / name, digest) for name, (url, digest) in TOOLCHAIN.items()]:
            future.result()
    if not (TOOLS / "kotlinc/lib/kotlin-compiler.jar").is_file():
        with zipfile.ZipFile(TOOLS / "kotlin.zip") as archive:
            archive.extractall(TOOLS)
    if not (TOOLS / "android.jar").is_file():
        with zipfile.ZipFile(TOOLS / "android-platform.zip") as archive:
            (TOOLS / "android.jar").write_bytes(archive.read("android-35/android.jar"))


def signing():
    """Bettercord's MorpheSig1 signer, which needs Node.js. Our copy, so a sync never changes what handles our key."""
    import sign_bundle
    return sign_bundle


def upstream_bundle(name, pin):
    """An upstream's released bundle, checked against its pinned digest and its author's signing key."""
    url = f"https://github.com/{pin['repo']}/releases/download/{pin['tag']}/{pin['asset']}"
    bundle = download(url, WORK / "upstream" / name / pin["asset"], pin["sha256"])
    signing().verify_mpp(bundle, expected_pub_b64=pin["public_key"])
    return bundle
