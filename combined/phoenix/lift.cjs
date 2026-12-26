// Takes Bettercord's own pure functions and tables out of its source, so the Phoenix plugin keeps the same behaviour as
// the classic client and follows upstream's fixes. Top-level declarations there are indented four spaces and end with a
// line that closes them at the same indent, or on their own line.
"use strict";
const fs = require("fs"), path = require("path");

const NAMES = [
    // Values
    "owns", "FIX_STYLES", "TRANSLATE_LANGUAGES", "TRANSLATE_NATIVE",
    // Fix link previews
    "FIX_X_POST", "FIX_PIXIV_POST", "fixMirror", "fixSiteRows", "fixTrackingTable", "FIX_TRACKING_ANY", "fixEmbeds", "fixTables",
    "fixRows", "fixSite", "fixChoices", "fixChoicesText", "fixService", "fixSetChoice", "FIX_OPTION_DEFAULTS", "fixOptionValue", "fixOptionsParse",
    "fixOptionsText", "fixOptions", "fixSetOption", "fixClean", "fixStylePrefix", "fixTargetLanguage", "FIX_LANGUAGE_CODES", "fixLanguageFor",
    "FIX_TAIL", "fixLink", "FIX_SCAN", "fixContent",
    // Clean tracking links
    "TRACKER_PARAMS_GLOBAL", "CLEAN_LINKS_SCAN", "cleanLinksState", "cleanLinksHost", "cleanLinksUrl", "cleanLinksText",
    // Sending
    "TEXT_MACROS_BUILTIN", "textMacrosParseCustom", "textMacroReCache", "textMacrosExpand", "applyTextTransform", "SPLIT_MARKS", "SPLIT_QUOTE", "SPLIT_SILENT",
    "SPLIT_TOKENS", "splitMarks", "splitRegional", "splitSafeCut", "splitContent", "ANON_CHARS", "anonFileName",
    "TRANSLATE_HOSTS", "TRANSLATE_PATH",
    // Reading
    "keywordCache", "keywordAlertsList", "keywordAlertsMatch", "wordFilterState", "wordFilterTerms", "wordFilterMatch", "quietHoursActive",
    "quickRepliesCache", "quickRepliesParse", "chatExportEscapeHtml", "chatExportParseDateMs",
    // Look
    "AMOLED_ACCENTS", "THEME_GALLERY_PALETTES", "parseHexRgb", "rgbToHexStr", "shiftHex", "amoledAccentRamp", "amoledThemeSpec", "LEGACY_SEMANTIC_ALIASES", "BUILTIN_THEMES",
    // People
    "cloneRecord", "userMapCache", "parseUserMapSetting", "saveUserMapEntry", "STATUS_PRESETS_DEFAULTS", "statusPresetsParse", "messageRemindersParse",
    // Names of channels, wallpapers, pictures, GIFs, previews
    "DASHLESS_TYPES", "CLEAN_TYPES", "CLEAN_EMOJI_BMP", "CLEAN_LETTERLIKE", "CLEAN_SMALL_CAPS", "cleanPlainLetter", "cleanIsEmoji", "cleanIsSymbol", "CLEAN_EDGE", "cleanNames", "cleanVersion", "cleanName", "cleanOptionsKey", "cleanFormat",
    "wpCache", "customWallpaperChannelsParse", "customWallpaperGuildsParse", "customWallpaperConfigFor", "WALLPAPER_TINTS", "customWallpaperTintColor",
    "FULL_IMAGE_URL", "FULL_IMAGE_RESIZE", "FULL_IMAGE_SIDE", "fullImageUrl",
    "TENOR_API", "TENOR_MEDIA", "tenorLocale", "tenorItem", "tenorList", "tenorCategoryImage", "tenorMix", "tenorWords", "tenorAnswer",
    "GUILD_LURK_MAX", "guildLurkList", "guildLurkParse",
    // Achievements
    "ACHIEVEMENT_CATEGORIES", "ACHIEVEMENTS_LIST", "ACH_TIER_LABELS",
    // AI replies
    "AI_TONE_INSTRUCTIONS", "aiReplyKeyMapObj", "aiReplyGetKeyFor", "aiReplyLocalEndpoint", "aiReplyBuildPayload", "aiReplyExtractText", "aiReplyCleanDraftText",
    // Your device, rich presence, copied emojis
    "DISCORD_VERSION", "QUEST_DESKTOP", "QUEST_DESKTOP_UA", "SPOOF_KEYS", "platformSpoofParseCustom", "platformSpoofProperties",
    "CUSTOM_RPC_APP_ID", "customRPCParseProfiles", "customRPCNormalizeAsset", "customRPCTypeTitle", "cloneName",
    // Icon packs
    "BUILTIN_ICONPACKS", "ICONPACK_ID_ALIASES", "ICONPACK_NAME_ALIASES",
];

function lift(folder) {
    const lines = fs.readdirSync(folder).filter(name => /^\d+_.*\.js$/.test(name)).sort()
        .flatMap(name => fs.readFileSync(path.join(folder, name), "utf8").split(/\r?\n/));
    const at = new Map();
    lines.forEach((line, i) => {
        const found = /^    (?:async )?(?:function\*? (\w+)\s*\(|(?:const|let|var) (.*))/.exec(line);
        if (!found) return;
        if (found[1]) { if (!at.has(found[1])) at.set(found[1], i); return; }
        // "const A = …, B = …": the first name, and others declared on the same line.
        const names = [/^(\w+)/.exec(found[2])].concat(Array.from(found[2].matchAll(/, (\w+) = /g))).filter(Boolean);
        names.forEach(name => { if (!at.has(name[1])) at.set(name[1], i); });
    });
    const taken = new Set(), out = [], missing = [];
    for (const name of NAMES) {
        if (!at.has(name)) { missing.push(name); continue; }
        const from = at.get(name);
        if (taken.has(from)) continue;
        taken.add(from);
        let to = from;
        while (!whole(lines.slice(from, to + 1).join("\n"))) if (++to - from > 260) throw new Error("no end of " + name + " in Bettercord's source");
        out.push([from, lines.slice(from, to + 1).join("\n")]);
    }
    if (missing.length) throw new Error("Bettercord's source no longer has: " + missing.join(", "));
    return out.sort((a, b) => a[0] - b[0]).map(([, text]) => text).join("\n");
}

// A declaration is whole once it parses on its own.
function whole(text) {
    if (!/[;}]\s*(?:\/\/.*)?$/.test(text)) return false;
    try { new Function(text); return true; } catch (_) { return false; }
}

module.exports = {lift, NAMES};
if (require.main === module) process.stdout.write(lift(process.argv[2]) + "\n");
