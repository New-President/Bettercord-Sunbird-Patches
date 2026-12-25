// Why a feature stays in the classic client, in a line on its page.
const WHY = {};
const because = (text, ...keys) => keys.forEach(key => { WHY[key] = text; });
because("It works with the files on your phone, which Phoenix doesn't let plugins read.", "picker", "compressUploads", "cloneExpressions", "imageEditor", "iconPacks");
because("Phoenix runs calls, recording and sound in its own code, where plugins can't reach.", "backgroundMedia", "noVoiceCancel", "unlockSoundboard", "autoVoiceMute", "forceKrisp", "voiceVolumeBoost", "voiceSleepTimer", "noBandwidthKick", "betterVoicePanel", "voiceOptions", "noHandsfree", "fakeDeafen");
because("It changes what Discord's connection says about you, which Phoenix sends without asking plugins.", "customIdle", "platformSpoof", "customRPC", "badges");
because("Quests are only finished by the classic client, so two clients never report the same Quest.", "quests");
because("Phoenix checks this inside its own code, where plugins can't reach.", "unlockSpotifyFree", "appIcons", "nitroThemes", "experiments", "accountSwitcher", "skipOnboarding");
because("Phoenix draws this itself and offers plugins no way in.", "clickableMentions", "smoothAnimations", "systemEmoji", "landscapeFull");
because("Sunbird has plugins of its own, under Plugins in its settings. Bettercord's add-ons are written for the classic client.", "customAddons");
because("It measures the classic client's own engine.", "startupTimings");
