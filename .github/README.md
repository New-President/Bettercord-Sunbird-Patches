<div align="center">

<img src="../patches-bundle.png" alt="" width="92" height="92" />

# Bettercord + Sunbird patches

[Bettercord](https://github.com/Kevz-ozz/Bettercord-Patches) and [Sunbird](https://github.com/sunbird-tools/morphe-patches)
for Discord on Android, in one patch source that follows both projects' releases and Discord's newest Stable build.

</div>

An unofficial fork. Neither project is involved in it, so report problems with this combination
[here](../../../issues), not to them.

> [!WARNING]
> Every release is built and checked by patching real Discord builds, but not by running them on a phone. For 1.1.0, both
> clients were also run by hand on Windows Subsystem for Android, Phoenix with a changed build of Sunbird's loader.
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
Sunbird runs in. Only one of them can run at a time. **Switch client** changes which. It is

- in Discord's settings under **Bettercord**, in both clients,
- in the menu when you hold Discord's icon, for when a client doesn't start.

It restarts Discord with the other client, and Discord remembers the choice. You start in the classic one. The options of
the *Client switcher* patch change that, and can add a separate *Switch client* icon.

### Bettercord in Phoenix

Bettercord can't run in Phoenix, so this project brings its features there as a Sunbird plugin. It has Bettercord's own
settings pages, read from its release at build time, and both clients share one set of settings.

204 of the 208 features work in Phoenix. Four stay classic-only: *Force Krisp* (Discord only enables Krisp in an app it
signed itself), *Strip JPEG EXIF metadata* (native upload pipeline), *Voice changer preset* (native DSP hook), and *App
biometric lock* (Activity lifecycle hook). *Quests* and *Badges* list progress and can accept or claim, without faking
watch or play time or running Bettercord's automated pacing (those stay in the classic client). A new Bettercord feature
works in the classic client at once, and shows up as classic-only in Phoenix until someone ports it.

- Bettercord's features start switched off.
- The clients may not share a login, so switching can ask you to log in once more.

## What differs from the originals

| | |
| --- | --- |
| Bettercord | Built from the sources of its release, with *Switch client* added to its settings and one bug fixed: saved bookmarks overwrote the switch of the same name. |
| Bettercord's Discord version | Each Bettercord release patches one Discord build. If Discord has moved on, [`port.py`](../combined/tools/port.py) moves the release to the newest Stable build. Bettercord's own checks have to find there everything they find on the old one. |
| Sunbird's loader | Nothing. It's the one in Sunbird's signed release. |
| Sunbird's Discord version | Sunbird itself only targets an Alpha. Here it also patches the Stable build, if Sunbird's own checkers find what the loader hooks in it. |
| Sunbird's plugins | Sunbird's patch starts without any. Here it brings [Bettercord for Phoenix](../combined/phoenix) along. |
| Sunbird's launcher patch | Sunbird makes Discord always start Phoenix, which would leave Bettercord unreachable. The *Client switcher* patch replaces that. |

On 32-bit phones, Sunbird's *Staff unlock* debug switch does nothing on Discord 359.24 Stable. The Alpha that Sunbird
targets has no such gap, but Bettercord can't patch it.

## Updates

A [workflow](workflows/combined.yml) looks for new releases of both projects and new Stable builds of Discord every six
hours, Bettercord's pre-releases included, because those follow Discord. For each it

1. checks the release against its published digest and its author's signing key,
2. takes over the sources, moves Bettercord to Discord's newest Stable build and builds the combined bundle,
3. runs Sunbird's checkers on Bettercord's Discord version if either changed,
4. patches real Discord builds, compares the result with what Bettercord alone gives, and tries every feature of
   Bettercord for Phoenix on a stand-in for Phoenix,
5. signs and publishes a new version.

If a release fails, it isn't published and an [issue](../../../issues) says why. The other project's update still goes
out. A new Discord build waits until both Bettercord and Sunbird's loader fit it.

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
