## [1.3.1](https://github.com/New-President/Bettercord-Sunbird-Patches/releases/tag/v1.3.1) (2026-12-26)

### 🚀 Updated App Support

* **Discord:** Bettercord patches 359.24 - Stable. Sunbird patches 359.24 - Stable and 359.1 - Alpha
* **Discord - Sunbird:** Not found on 32-bit phones: staff flag

### 🔄 Upstream updates

* **Discord - Sunbird:** [v0.1.9](https://github.com/sunbird-tools/morphe-patches/releases/tag/v0.1.9) ([changes](https://github.com/sunbird-tools/morphe-patches/compare/v0.1.8...v0.1.9))

## [1.3.0](https://github.com/New-President/Bettercord-Sunbird-Patches/releases/tag/v1.3.0) (2026-12-26)

### ✨ New Features

* **Discord - Bettercord:** Synced upstream to [v0.0.14](https://github.com/Kevz-ozz/Bettercord-Patches/releases/tag/v0.0.14) (208 features, 616 settings, 220 patches on Discord 359.24)
* **Discord - Sunbird:** Ported 25 of the 28 new Bettercord v0.0.14 features to Phoenix (204 of 208 total):
  * **Messages & sending:** Undo Send, Auto-retry failed sends, Quick edit last message, Collapse long messages, Better message forwards, Better poll details, Auto-react, Tone indicators helper, Offline chat micro-tools, Scam & phishing link warnings, Pre-send secret & token guard, Strip hidden zero-width chars, Lossless image upload V2, and Skip Super Reaction prompts
  * **Presence, profiles & tools:** Always online keeper, Typing indicator spoofer, Show pronouns helper, Better device sessions, Channel Summaries, Soundmoji & soundpacks, Media & Voice experiments, Request Inspector, Storage Manager, Voice-message speed pill, and Live Status Pill
  * **Classic-only (4 of 208):** Force Krisp (signature check), Strip JPEG EXIF metadata (native upload pipeline), Voice changer preset (native DSP hook), and App biometric lock (Activity lifecycle hook). Quests and Badges remain progress/accept/claim only (no faked watch/play time or automated pacing)

### 🐛 Bug Fixes

* **Sync:** Fixed `combined/tools/sync.py` to update pinned upstream commit hash when taking over a new Bettercord release tag
* **Phoenix:** Lifted `cloneRecord` from Bettercord v0.0.14 so `saveUserMapEntry` works cleanly

## [1.2.0](https://github.com/New-President/Bettercord-Sunbird-Patches/releases/tag/v1.2.0) (2026-12-26)

### ✨ New Features

* **Discord - Sunbird:** 33 more Bettercord features now work in Phoenix (179 of 180 total), powered by a local Java bridge for gateway, audio, files, icons, and phone settings:
  * **Calls & sound:** Fake deafen, Auto voice mute, Voice sleep timer, Voice volume boost, Voice options, Unlock soundboard, Better voice panel, Keep Bluetooth audio clear in calls, Prevent voice note cancel, and No bandwidth kick
  * **Appearance & media:** Nitro themes (unlocks client theme gradients locally without writing Nitro presets to Discord's servers), Icon packs, System emoji (including imported fonts), App icons, Full landscape, Background media, Image editor, Compress uploads (photos and audio), and Smooth animations
  * **Account & extras:** Account switcher, Custom idle, Platform spoof, Custom RPC, Clone expressions, Skip onboarding, Clickable mentions, Picker sizing, Custom addons, Unlock Spotify free, Experiments, Startup timings, plus Quests and Badges (progress, accept, and claim; faked watch/play time and automated pacing remain classic-only)
  * **Not ported:** Force Krisp remains classic-only because Discord only enables Krisp in an app signed by Discord

## [1.1.1](https://github.com/New-President/Bettercord-Sunbird-Patches/releases/tag/v1.1.1) (2026-12-25)

### 🐛 Bug Fixes

* **Discord - Sunbird:** Pages of Bettercord's settings in Phoenix no longer show counts that never change, like "0 new servers muted this session"

## [1.1.0](https://github.com/New-President/Bettercord-Sunbird-Patches/releases/tag/v1.1.0) (2026-12-25)

### 🚀 Updated App Support

* **Discord:** Bettercord and Sunbird both patch 359.24 - Stable, the newest Stable build. Sunbird alone also patches the Alpha it targets upstream

### ✨ New Features

* **Discord - Sunbird:** Bettercord now runs in Phoenix too. 146 of its 180 features work there, with their settings, under Bettercord in Discord's settings. The other 34 say there why they need the classic client
* **Discord - Client switcher:** Switch client is in Bettercord's settings in both clients, and in the menu when Discord's icon is held. The second icon is gone. The *Separate icon* option of the patch brings it back
* **Discord - Client switcher:** Both clients share one set of Bettercord settings, themes and saved data

### 🐛 Bug Fixes

* **Discord - Bettercord:** Saving a bookmark no longer overwrites the on/off switch of *Local bookmarks* in the settings file

## [1.0.0](https://github.com/New-President/Bettercord-Sunbird-Patches/releases/tag/v1.0.0) (2026-12-25)

### 🚀 Updated App Support

* **Discord:** Bettercord and Sunbird both patch 359.20 - Stable. Sunbird alone also patches the Alpha it targets upstream

### ✨ New Features

* **Discord - Bettercord:** All patches of [v0.0.14-beta.5](https://github.com/Kevz-ozz/Bettercord-Patches/releases/tag/v0.0.14-beta.5)
* **Discord - Sunbird:** The patch and loader of [v0.1.8](https://github.com/sunbird-tools/morphe-patches/releases/tag/v0.1.8)
* **Discord - Client switcher:** A "Switch client" icon picks whether Discord starts with Bettercord or with Sunbird
