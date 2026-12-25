// ---- Hiding things. The same button can be hidden by more than one feature. ----
const hideAll = ids => ids.forEach(id => { const undo = guard("hide " + id, () => ui.hide(id)); if (undo) track(undo); });
feature("hideUpsells", {part:"The Nitro, Shop and Quests rows, the cards on your profile and the gift button", start() {
    const ids = [];
    if (!read("hideUpsellsKeepGetNitro")) ids.push("dm.nitro");
    if (read("hideUpsellsShop")) ids.push("dm.shop");
    if (read("hideUpsellsPopups")) ids.push("dm.quests", "composer.gift");
    if (read("hideUpsellsProfile")) ids.push("profile-upsell-premium", "profile-upsell-shop");
    hideAll(ids);
    // The promotions Discord asks its server for while it runs.
    if (read("hideUpsellsPopups")) track(phoenix.discord.onResponse({method:"GET", pathPrefix:"/outbound-promotions"}, reply => reply.status === 200 ? {body:[]} : undefined));
}});
feature("hideCosmetics", {live:true, part:"In chats as they load, member lists and profiles", start() { plainAuthors("hideCosmetics", () => ({decorations:read("hideCosmeticsDecorations"), plates:read("hideCosmeticsNameplates"), tags:read("hideCosmeticsTags"), fonts:read("hideCosmeticsDisplayNameFonts"), effects:read("hideCosmeticsEffects")})); }});
feature("reduceAnimations", {live:true, part:"Super reactions; Phoenix draws the typing dots itself", start() {
    gateway("messageReactionAdd", {before(r) { if (read("reduceAnimationsBurst") && r.burst) { r.burst = false; r.type = 0; } }});
}});
feature("cleanComposer", {start() { hideAll([read("cleanComposerGift") && "composer.gift", read("cleanComposerApps") && "composer.apps", read("cleanComposerVoice") && "Record Voice Message"].filter(Boolean)); }});

// The classic client's names for the buttons that exist here too.
const SPOTS = {"chat.voice":["Record Voice Message"], "chat.attach":["composer.attachments"], "chat.apps":["composer.apps"], "chat.gift":["composer.gift"], "chat.emoji":["composer.expressions"],
    "message.reactions":["message.actions.add_reaction"], "message.edit":["message.actions.edit"], "message.reply":["message.actions.reply"], "message.forward":["message.actions.forward"], "message.copyText":["message.actions.copy_text"], "message.markUnread":["message.actions.mark_unread"],
    "message.pin":["message.actions.pin"], "message.bookmark":["message.actions.bookmark_save"], "message.reminder":["message.actions.reminder_create"], "message.apps":["message.actions.apps"], "message.copyLink":["message.actions.copy_link"], "message.copyId":["message.actions.copy_id"], "message.report":["message.actions.report"], "message.delete":["message.actions.delete"],
    "dm.call":["dm.call"], "dm.video":["dm.video"], "dm.search":["search.entry"], "dm.mute":["Mute Conversation"], "messages.search":["dm-search"], "messages.addFriend":["dm-add-friends"], "messages.newDM":["dm-new-message"]};
const hiddenHere = () => store.get("hidden") || [];
// Never offered: without these there is no way back to this page.
const NEVER_HIDE = /^(?:you_bar_profile_button|you_tab_settings_button|you-bar-card|phoenix|bettercord|main-|panels|home-shell|chat-body|composer$|navigation\.(?:messages|server|channel|category)|dm\.row|message\.|message-row|settings|jump-flash|keyboard)/;
function buttonsAround() {
    const found = new Set(), look = (id, depth) => { const n = nodeOf(id); if (!n || depth > 45) return; const name = n.accessibilityId; if (name && !NEVER_HIDE.test(name) && !/\d{15,}/.test(name) && (n.on.includes("press") || /[.A-Z_]|button|invite|search|add/.test(name))) found.add(name); n.children.forEach(child => look(child, depth + 1)); };
    const top = ui.root();
    if (top !== null && top !== undefined) look(top, 0);
    return Array.from(found);
}
const niceId = id => id.replace(/[._-]+/g, " ").trim().replace(/^./, c => c.toUpperCase());
let around = [];
const pickButtons = () => { around = Array.from(new Set(hiddenHere().concat(buttonsAround()))).sort(); openPage(tr("Remove anything"), () => [section(tr("Buttons on the screens open now"), around.map(id => switchRow({id:"hide:" + id, title:niceId(id), hint:id, on:hiddenHere().includes(id), toggle() {
    const all = hiddenHere(); store.set("hidden", all.includes(id) ? all.filter(x => x !== id) : all.concat(id)); if (running.has("hideAnything")) { stop("hideAnything"); start("hideAnything"); } redraw(); }})), tr("Open the screen with the button first, then come back here. A button you switch on here is removed."))]); };
feature("hideAnything", {part:"Buttons Phoenix has a name for", actions:{"Start removing":pickButtons}, skip:r => r.type === "member" && !SPOTS[r.value], start() {
    hideAll(Array.from(new Set(String(read("hideAnythingSpots") || "").split(",").map(s => s.trim()).filter(Boolean).flatMap(spot => SPOTS[spot] || []).concat(hiddenHere()))));
}});

// ---- Colours. Sunbird's stylesheets use Discord's own names, which are the ones Bettercord's themes carry. ----
const cssName = key => "--" + key.toLowerCase().replace(/_/g, "-");
function cssOf(spec) {
    const out = {}, put = (key, value) => { const color = Array.isArray(value) ? value[0] : value; if (typeof color === "string" && /^#[0-9a-f]{3,8}$|^rgba?\([\d., %]+\)$/i.test(color.trim())) out[cssName(key)] = color.trim(); };
    const semantic = spec.semanticColors || {}, raw = spec.rawColors || {};
    Object.keys(raw).forEach(key => put(key, raw[key]));
    Object.keys(semantic).forEach(key => { (LEGACY_SEMANTIC_ALIASES[key] || []).forEach(name => { if (!semantic[name]) put(name, semantic[key]); }); });
    Object.keys(semantic).forEach(key => put(key, semantic[key]));
    const accent = raw.BRAND_500 || raw.BRAND_530;
    if (accent) { put("accent_color", accent); put("brand_experiment", accent); put("background_brand", accent); put("control_brand_foreground", accent); }
    return ":root {\n" + Object.keys(out).map(name => "  " + name + ": " + out[name] + ";").join("\n") + "\n}";
}
let stylesOn = false;
// One look at a time, the way the classic client orders them: an installed theme, then Material You, then the preset.
function paint() {
    if (!phoenix.themes || !phoenix.themes.supported()) return;
    const spec = running.has("customThemes") && activeTheme() || running.has("materialYou") && materialSpec() || running.has("amoledPreset") && amoledThemeSpec() || null;
    if (spec) { phoenix.themes.setCss(cssOf(spec)); stylesOn = true; }
    else if (stylesOn || store.get("painted")) { phoenix.themes.clear(); stylesOn = false; }
    store.set("painted", !!spec);
    if (Date.now() - loadedAt > 8000) toast("Colors change fully once Discord restarts.");
}
const loadedAt = Date.now();
let painting = false;
const repaint = () => { if (!painting) { painting = true; later(() => { painting = false; guard("colors", paint); }, 60); } };
feature("amoledPreset", {page:() => [section("", [row({id:"amoled-restart", title:tr("Restart now"), hint:tr("Colors change fully once Discord restarts."), icon:ICON("refresh"), press:() => ui.restart()})])], start() { repaint(); track(repaint); }});

const TINTS = {blue:"#4C8DF6", teal:"#1AA7A0", green:"#3BA55D", pink:"#EB6FA8", purple:"#9B6BF2"};
function hueOf(hex) { const [r, g, b] = parseHexRgb(hex).map(c => c / 255), top = Math.max(r, g, b), low = Math.min(r, g, b), d = top - low; if (!d) return [0, 0]; const h = top === r ? (g - b) / d % 6 : top === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(h * 60 + 360) % 360, d / (1 - Math.abs(top + low - 1) || 1)]; }
function hslHex(h, s, l) { const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255; }; return rgbToHexStr(f(0), f(8), f(4)); }
function materialSpec() {
    const wanted = read("materialYouColor"), system = read("materialYouSystem"), seed = TINTS[wanted] || (/^#?[0-9a-f]{6}$/i.test(wanted) ? "#" + wanted.replace("#", "") : system && Array.isArray(system.accent1) ? system.accent1[6] : TINTS.blue);
    const [h] = hueOf(seed), s = {subtle:0.06, balanced:0.14, vivid:0.28}[read("materialYouTint")] || 0.14, at = l => hslHex(h, s, l);
    return {rawColors:{BRAND_500:seed}, semanticColors:{BACKGROUND_PRIMARY:[at(0.1)], BACKGROUND_SECONDARY:[at(0.13)], BACKGROUND_TERTIARY:[at(0.075)], BACKGROUND_FLOATING:[at(0.17)], CARD_BACKGROUND_DEFAULT:[at(0.16)], CHANNELTEXTAREA_BACKGROUND:[at(0.18)], BG_SURFACE_RAISED:[at(0.19)],
        BACKGROUND_MODIFIER_SELECTED:[at(0.26)], TEXT_NORMAL:[hslHex(h, s, 0.92)], TEXT_MUTED:[hslHex(h, s, 0.68)], HEADER_PRIMARY:[hslHex(h, s, 0.97)]}};
}
feature("materialYou", {part:"Dark colors from one color. The wallpaper's own colors come from the classic client, which can read them", live:true, actions:{"Any color":() => askText({id:"material", title:tr("Any color"), placeholder:"#4C8DF6", value:/^#/.test(read("materialYouColor")) ? read("materialYouColor") : "", save(text) { if (!/^#?[0-9a-f]{6}$/i.test(text.trim())) return tr("Write a color like #4C8DF6."); setSetting("materialYouColor", "#" + text.trim().replace("#", "").toLowerCase()); return undefined; }}), "Wallpaper":() => setSetting("materialYouColor", "wallpaper")},
    skip:r => r.type === "action" && r.title === "Restart now" || r.type === "note" && /^Restart needed/.test(r.text || r.title || ""), start() { repaint(); track(repaint); const seen = () => repaint(); watchers.add(seen); track(() => watchers.delete(seen)); }});

const themeFile = () => { const saved = read("themesFile"); return saved && Array.isArray(saved.themes) ? saved : {version:1, active:"", themes:[]}; };
const activeTheme = () => { const file = themeFile(); return file.themes.concat(BUILTIN_THEMES).find(t => t.id === file.active) || null; };
const useTheme = id => { setSetting("themesFile", Object.assign({}, themeFile(), {active:id})); repaint(); };
async function installTheme(url) {
    if (!/^https:\/\//.test(url)) return tr("The link has to start with https://");
    let data;
    try { const reply = await phoenix.fetch(url.replace(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/blob\//, "https://raw.githubusercontent.com/$1/")); if (!reply.ok) return "HTTP " + reply.status; data = reply.json(); } catch (err) { return err.message; }
    return addTheme(data, url);
}
function addTheme(data, url) {
    const spec = data && (data.main || data);
    if (!spec || typeof spec !== "object" || !spec.semanticColors && !spec.rawColors) return tr("That isn't a Revenge or Vendetta theme.");
    const clean = {id:url || "local-" + Date.now(), name:String(spec.name || "Theme").slice(0, 80), authors:Array.isArray(spec.authors) ? spec.authors.map(a => a && a.name || a).join(", ").slice(0, 120) : String(spec.authors || "").slice(0, 120), semanticColors:spec.semanticColors || {}, rawColors:spec.rawColors || {}};
    if (url) clean.url = url;
    if (spec.background) clean.background = spec.background;
    if (JSON.stringify(clean).length > 200000) return tr("This theme is too large.");
    const file = themeFile();
    setSetting("themesFile", {version:1, active:clean.id, themes:file.themes.filter(t => t.id !== clean.id).concat(clean).slice(-40)});
    repaint(); toast("Theme installed");
    return undefined;
}
async function installedTheme(t) {
    if (themeFile().active !== t.id) { useTheme(t.id); return; }
    const picked = await pick(t.name, [{label:tr("Stop using it"), stop:true}, {label:tr("Copy theme as JSON"), json:true}, {label:tr("Remove"), danger:true}]);
    if (!picked) return;
    if (picked.json) copy(JSON.stringify(t, null, 1));
    else if (picked.stop) useTheme("");
    else { setSetting("themesFile", {version:1, active:"", themes:themeFile().themes.filter(x => x.id !== t.id)}); repaint(); }
}
const themePage = () => {
    const file = themeFile(), choice = (id, title, hint, run) => checkRow({id:"theme:" + (id || "none"), title, hint, on:file.active === id, press:run || (() => useTheme(id))});
    const rows = [choice("", tr("Discord's colors"))].concat(BUILTIN_THEMES.map(t => choice(t.id, t.name)), file.themes.map(t => choice(t.id, t.name, t.authors, () => doing("theme", () => installedTheme(t)))));
    return [section(tr("Themes"), rows),
        section("", [switchRow({id:"theme-background", title:tr("Theme backgrounds"), hint:tr("Works in the classic client"), on:!!read("customThemesBackground"), toggle:() => setSetting("customThemesBackground", !read("customThemesBackground"))})]),
        section(tr("Add a theme"), [row({id:"theme-link", title:tr("Theme JSON link"), icon:ICON("link"), arrow:true, press:() => askText({id:"theme-link", title:tr("Theme JSON link"), placeholder:"https://", button:tr("Add"), save:text => installTheme(text.trim())})}),
            row({id:"theme-json", title:tr("Paste JSON"), icon:ICON("copy"), arrow:true, press:() => askText({id:"theme-json", title:tr("Paste JSON"), multiline:true, button:tr("Add"), save:text => addTheme(safeJsonParse(text, null), null)})}),
            row({id:"theme-make", title:tr("Make one from five colors"), icon:ICON("paint_palette"), arrow:true, press:() => askText({id:"theme-make", title:tr("Make one from five colors"), about:tr("Chat, side bars, cards, text and accent, separated by commas."), value:"#101318, #0b0d11, #1a1e26, #e8ebf2, #7aa2f7", button:tr("Add"), save(text) {
                const all = text.split(/[\s,]+/).filter(Boolean); if (all.length !== 5 || all.some(c => !/^#[0-9a-f]{6}$/i.test(c))) return tr("Write five colors like #101318.");
                return addTheme({name:tr("My theme") + " " + dateText(Date.now()), authors:"", rawColors:{BRAND_500:all[4]}, semanticColors:{BACKGROUND_PRIMARY:[all[0]], CHAT_BACKGROUND:[all[0]], BACKGROUND_SECONDARY:[all[1]], BACKGROUND_TERTIARY:[all[1]], CARD_BACKGROUND_DEFAULT:[all[2]], BACKGROUND_FLOATING:[all[2]], TEXT_NORMAL:[all[3]], HEADER_PRIMARY:[all[3]]}}, null); }})})]),
        file.themes.length ? button(tr("Clear installed themes"), () => doing("themes", async () => { if (await ask({title:"Clear installed themes", yes:"Clear", danger:true})) { setSetting("themesFile", {version:1, active:"", themes:[]}); repaint(); } }), {quiet:true}) : null];
};
feature("customThemes", {live:true, part:"Colors only: a theme's background picture shows in the classic client", skip:() => true, page:themePage, start() { repaint(); track(repaint); }});

// ---- Fonts, names, shortcuts ----
const askRestart = async () => { if (await ask({title:"Restart Discord?", message:"The new font shows after a restart.", yes:"Restart now"})) ui.restart(); };
const setFont = async kind => { if (!ui.setDefaultFont) throw new Error(tr("This version of Sunbird can't change the font.")); if (!await ui.setDefaultFont(kind)) throw new Error(tr("The font couldn't be changed.")); };
feature("systemFont", {part:"Changing it needs a restart of Discord", live:true, actions:{"Restart now":() => ui.restart()}, page:() => [section(tr("Font"), [["phone", "Your phone's font"], ["import", "A font you import"]].map(([v, label]) => checkRow({id:"font:" + v, title:tr(label), on:v === "phone" ? read("systemFontSource") === "phone" : read("systemFontSource") !== "phone", press:() => doing("font", async () => {
    if (v === "import") { if (!ui.importFont || !await ui.importFont()) return; } setSetting("systemFontSource", v === "phone" ? "phone" : "file"); if (running.has("systemFont")) { await setFont(v === "phone" ? "system" : "imported"); store.set("font", v === "phone" ? "system" : "imported"); await askRestart(); } })})))],
start() {
    const wanted = read("systemFontSource") === "phone" ? "system" : "imported";
    if (store.get("font") !== wanted) doing("font", async () => { await setFont(wanted); store.set("font", wanted); await askRestart(); });
    track(() => { if (!enabled("systemFont")) doing("font", async () => { await setFont("discord"); store.set("font", "discord"); await askRestart(); }); });
}});
const brand = () => running.has("inAppBranding") && String(read("inAppBrandingName") || "").trim() || "Bettercord";
feature("inAppBranding", {part:"Bettercord's own page and the message box", skip:r => r.type === "action" || r.type === "note" && /^Restart needed/.test(r.text || r.title || ""), start() {
    const text = String(read("inAppBrandingComposer") || "").trim();
    if (text) track(ui.patchProps({exact:"composer"}, {placeholder:text}));
    later(drawEntry); track(() => later(drawEntry));
}});
const quickJump = () => { forgetInput("search"); openHub(); };
feature("betterSettingsNav", {live:true, actions:{"Open Quick Jump palette now":quickJump}, start() { barButton({icon:ICON("magnifying_glass"), label:"Bettercord quick jump", order:20, run:quickJump}); }});
feature("youBarSettings", {start() { barButton({icon:ICON("puzzle_piece_plus"), label:"Bettercord", order:30, run:() => openHub()}); }});

// ---- Advanced ----
feature("unlockStreamQuality", {part:"Discord's own quality page then offers every choice", start() { if (ui.unlockStreamQuality) track(ui.unlockStreamQuality()); }});
feature("alwaysDeveloperMode", {part:"Adds the copy rows; Developer Mode itself is a switch in Discord's settings", start() {
    messageAction({label:"Copy mention", icon:ICON("at"), order:80, run:m => copy("<@" + m.author.id + ">")});
    messageAction({label:"Copy link and ID", icon:ICON("link"), order:81, run:async m => copy(messageLink(m, await guildOf(m)) + "\n" + m.id)});
    profileButton({label:"Copy mention", order:62, run:u => copy("<@" + u.id + ">")});
    channelTool({label:"Copy channel ID", icon:ICON("id"), order:60, run:c => copy(c.id)}); serverTool({label:"Copy server ID", icon:ICON("id"), order:60, run:g => copy(g.id || g.properties.id)});
}});
feature("performanceBoost", {live:true, part:"Stops tracking requests; Phoenix looks after pictures and memory itself", actions:{"Restart Discord cleanly":async () => { if (await ask({title:"Restart Discord?", yes:"Restart now"})) ui.restart(); }}, skip:r => r.type === "action" && /Cache/.test(r.title), start() {
    ["/science", "/metrics"].forEach(path => track(phoenix.discord.onRequest({method:"POST", pathPrefix:path}, () => read(path === "/science" ? "perfStopTrackers" : "perfNetworkSaver") || read("perfNetworkSaver") ? false : undefined)));
}});
// Links in messages. A press this leaves alone goes on to Discord.
const linkRules = list();
let linksHooked = false;
function onLink(run) {
    if (!linksHooked) { linksHooked = true; ui.onEvent("linkPress", event => { const p = event.payload, url = p && typeof p === "object" ? p.url || p.href || p.link || p.target : p; if (typeof url !== "string" || !/^https?:\/\//.test(url)) return false; for (const rule of linkRules.items.slice()) if (guard("link", () => rule.run(url)) === true) return true; return false; }, {intercept:true}); }
    linkRules.add({run});
}
const inDiscord = /^https?:\/\/(?:[\w-]+\.)*(?:discord\.com|discordapp\.com|discord\.gg|discord\.new|dis\.gd)(?:\/|$)/i;
feature("externalBrowser", {part:"Links in messages", start() { onLink(url => !inDiscord.test(url) && call("Linking.openURL", {url})); }});
feature("openSpotifyInApp", {part:"Links in messages", start() { onLink(url => { const found = /^https?:\/\/open\.spotify\.com\/(?:intl-[\w-]+\/)?(track|album|playlist|artist|show|episode|user)\/([\w-]+)/.exec(url); return !!found && call("Linking.openURL", {url:"spotify:" + found[1] + ":" + found[2]}); }); }});

feature("callTimer", {live:true, start() {
    let since = 0, channel = null, name = "";
    const panel = ui.addUserPanel(null), draw = () => { const s = Math.floor((Date.now() - since) / 1000); panel.update(since ? {title:tr("In call"), subtitle:(s >= 3600 ? Math.floor(s / 3600) + ":" + pad(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ":" + pad(s % 60) + (name ? " · " + name : "")} : null); };
    const look = () => { const now = voice.mine && voice.mine.channel || null; if (now === channel) return; channel = now; since = now ? Date.now() : 0; name = ""; if (now) after("call", cached.channel(now).then(c => { name = c && c.name || ""; })); draw(); };
    voice.seen.add({run:look}); look();
    every(1000, () => { if (since) draw(); });
    track(() => panel());
}});

// ---- Raw data ----
const PRIVATE = new Set(["email", "phone", "mfa_enabled", "token", "access_token"]);
const hidePrivate = value => Array.isArray(value) ? value.map(hidePrivate) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).filter(([key]) => !PRIVATE.has(key)).map(([key, v]) => [key, hidePrivate(v)])) : value;
function showRaw(title, data) { const text = JSON.stringify(read("viewRawHideContact") ? hidePrivate(data) : data, null, 2); ui.openPage({title, sections:[{type:"buttons", buttons:[{label:tr("Copy"), onPress:() => copy(text)}]}, {type:"code", text:ellipsis(text, 60000), monospace:true, highlight:true}]}); }
feature("viewRaw", {part:"Long lines always wrap", start() {
    if (read("viewRawMessages")) messageAction({label:"View raw data", icon:ICON("wrench"), order:85, run:m => showRaw(tr("Message"), m)});
    if (read("viewRawChannels")) channelTool({label:"View raw data", icon:ICON("wrench"), order:85, run:async c => showRaw(await chatTitle(c), c)});
    if (read("viewRawServers")) serverTool({label:"View raw data", icon:ICON("wrench"), order:85, run:g => showRaw(guildName(g), g)});
    if (read("viewRawRoles")) serverTool({label:"View raw role", icon:ICON("wrench"), order:86, async run(g) { const picked = await pick("Roles", (g.roles || []).slice().sort((a, b) => b.position - a.position).map(r => ({label:r.name, r}))); if (picked) showRaw(picked.r.name, picked.r); }});
    if (read("viewRawPeople")) profileButton({label:"View raw data", order:85, run:async u => showRaw(nameOf(u), await profileOf(u.id).catch(() => u))});
}});
