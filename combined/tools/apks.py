"""Fetches Discord builds from the tracker that Sunbird's own checks use, packed the way APKMirror packs them."""
import concurrent.futures
import re
import zipfile

from common import WORK, download

TRACKER = "https://tracker.vendetta.rocks/tracker/download"
SPLITS = ("base", "config.arm64_v8a", "config.armeabi_v7a", "config.xxhdpi", "config.en")
CHANNELS = {"Stable": 0, "Beta": 1, "Alpha": 2}


def version_code(version):
    """Discord's version code for a name like `359.20 - Stable` (359020)."""
    match = re.fullmatch(r"(\d+)\.(\d+) - (Stable|Beta|Alpha)", version)
    if not match:
        raise SystemExit(f"Unknown Discord version format: {version}")
    return int(match[1]) * 1000 + CHANNELS[match[3]] * 100 + int(match[2])


def version_name(code):
    """The reverse of version_code."""
    channel = {number: name for name, number in CHANNELS.items()}[code // 100 % 10]
    return f"{code // 1000}.{code % 100} - {channel}"


def fetch(code):
    target = WORK / "apks" / f"{code}.apkm"
    if target.is_file():
        return target
    folder = target.with_suffix("")
    with concurrent.futures.ThreadPoolExecutor(len(SPLITS)) as pool:
        splits = list(pool.map(lambda split: download(f"{TRACKER}/{code}/{split}", folder / f"{split}.apk"), SPLITS))
    partial = target.with_suffix(".part")
    with zipfile.ZipFile(partial, "w", zipfile.ZIP_STORED) as archive:
        for name, path in zip(SPLITS, splits):
            archive.write(path, "base.apk" if name == "base" else f"split_{name}.apk")
    partial.replace(target)
    for path in splits:
        path.unlink()
    folder.rmdir()
    return target
