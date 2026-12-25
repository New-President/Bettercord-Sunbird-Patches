<div align="center">

<img src="../patches-bundle.png" alt="" width="92" height="92" />

# Bettercord + Sunbird patches

[Bettercord](https://github.com/Kevz-ozz/Bettercord-Patches) and [Sunbird](https://github.com/sunbird-tools/morphe-patches)
for Discord on Android, in one patch source that follows both projects' releases.

</div>

An unofficial fork. Neither project is involved in it, so report problems with this combination
[here](../../../issues), not to them.

> [!WARNING]
> Every release is built and checked by patching real Discord builds, but not by running them on a phone.
> Client mods break Discord's terms of service, and accounts can be limited or banned for it.

## Install

1. In [Universal Patch Manager](https://github.com/Jman-Github/Universal-Patch-Manager), add a remote patch source with this URL:

   ```
   https://raw.githubusercontent.com/New-President/Bettercord-Sunbird-Patches/main/patches-bundle.json
   ```

   Or open [this add-source link](https://morphe.software/add-source?github=New-President/Bettercord-Sunbird-Patches&name=Bettercord%20%2B%20Sunbird)
   on your phone with the manager.

2. Get the Discord version that [PATCHES.md](../PATCHES.md) lists as a bundle (`.apkm`) from APKMirror. Both projects patch the
   Stable one.
3. Patch it with the default selection, or pick patches yourself, then install the result.

Remove the original Bettercord and Sunbird sources from the manager first, or don't select patches from them as well.
The manager offers new versions of this source as they come out.

## Two clients, one app

Discord ships two clients in one app: the classic one, which Bettercord patches, and the new one called Phoenix, which
Sunbird runs in. Only one of them can run at a time, so **Bettercord's and Sunbird's features are never active together**.

The patched app gets a second icon, **Switch client**. It restarts Discord with the client you pick, and Discord
remembers it. You start in Bettercord. The *First start* option of the *Client switcher* patch changes that.

- Bettercord's settings are in Discord's settings under **Bettercord**, and its features start switched off.
- Sunbird's settings are in Phoenix's settings.
- The clients may not share a login, so switching can ask you to log in once more.

## What differs from the originals

| | |
| --- | --- |
| Bettercord | Nothing. Its patches are the ones in its signed release, byte for byte. |
| Sunbird's loader | Nothing. It's the one in Sunbird's signed release. |
| Sunbird's Discord version | Sunbird itself only targets an Alpha. Here it also patches the Stable build Bettercord needs, if Sunbird's own checkers find what the loader hooks in it. |
| Sunbird's launcher patch | Sunbird makes Discord always start Phoenix, which would leave Bettercord unreachable. The *Client switcher* patch replaces that. |

On 32-bit phones, Sunbird's *Staff unlock* debug switch does nothing on Discord 359.20 Stable. The Alpha that Sunbird
targets has no such gap, but Bettercord can't patch it.

## Updates

A [workflow](workflows/combined.yml) looks for new releases of both projects every six hours, Bettercord's pre-releases
included, because those follow Discord. For each it

1. checks the release against its published digest and its author's signing key,
2. takes over the sources and builds the combined bundle,
3. runs Sunbird's checkers on Bettercord's Discord version if either changed,
4. patches real Discord builds and compares the result with what Bettercord's own bundle gives,
5. signs and publishes a new version.

If a release fails, it isn't published and an [issue](../../../issues) says why. The other project's update still goes
out. If Sunbird doesn't fit a new Discord version yet, it stays on its own build until it does.

Don't use GitHub's *Sync fork* button. It would overwrite this.

## Building

With Java 21, Node.js 24 and Python 3.11 or newer:

```sh
python3 combined/tools/build.py    # work/combined/build/patches-<version>.mpp
python3 combined/tools/verify.py   # patches real Discord builds, needs about 6 GB of memory
python3 -m unittest discover -s combined/tests
```

[`combined/`](../combined) holds everything this fork adds, [`sunbird/`](../sunbird) Sunbird's repository, and the rest is
Bettercord's, including its [README](../README.md).

## Licence

GPL-3.0, like both projects. See [LICENSE](../LICENSE), and the notices of [Bettercord](../NOTICE) and
[Sunbird](../sunbird/NOTICE). All credit for the features goes to their authors. Not affiliated with Discord.
