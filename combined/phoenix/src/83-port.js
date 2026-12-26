// ---- Custom idle time ----
feature("customIdle", {start() {
    rule("presence", {idleMinutes:Math.max(0, Number(read("customIdleMinutes")) || 0), status:"online"});
}});

// ---- Device ----
// Discord hears once per connection what it talks to, so a change needs a new one: a restart.
const SPOOF_ALWAYS = ["client_launch_id", "client_heartbeat_session_id", "launch_signature", "system_locale"];
const spoofKind = () => String(read("platformSpoofDevice") || "desktop");
function spoofRule() {
    const kind = spoofKind();
    if (kind === "custom") { const set = platformSpoofParseCustom(read("platformSpoofCustomJson")); return set ? {set:Object.assign({}, set)} : null; }
    const set = Object.assign({}, platformSpoofProperties(kind, {}, "")), keep = SPOOF_ALWAYS.concat(kind === "s24" || kind === "pixel" || kind === "ios" ? ["client_version", "client_build_number"] : []);
    keep.forEach(key => { delete set[key]; });
    return {keep, set};
}
const spoofText = () => { const made = spoofRule(); return made ? JSON.stringify(made.set, null, 2) : tr("No valid JSON yet"); };
const SPOOF_TEMPLATE = {os:"Android", browser:"Discord Android", device:"SM-S921B", os_version:"15"};
const restartDiscord = () => { if (!call("AppState.restart", {})) ui.restart(); };
feature("platformSpoof", {part:"From the next start of Discord", skip:r => r.type === "note" && /^Windows · /.test(r.text || ""), actions:{
    "Save custom JSON":() => { if (!platformSpoofParseCustom(read("platformSpoofCustomJson"))) { toast("Enter a JSON object with at least one known field"); return; } setSetting("platformSpoofDevice", "custom"); toast("Saved"); },
    "Load Galaxy S24 template":() => setMany({platformSpoofCustomJson:JSON.stringify(SPOOF_TEMPLATE), platformSpoofDevice:"custom"}),
    "Copy effective JSON":() => copy(spoofText()),
    "Apply live (drop session)":async () => { if (await ask({title:"Restart Discord?", message:"The new device shows after a restart.", yes:"Restart now"})) restartDiscord(); },
    "Reopen Discord":restartDiscord,
}, start() { const made = spoofRule(); if (made) rule("identify", made); }});

// ---- Rich presence ----
const RPC_APP = () => { const id = String(read("customRPCAppId") || "").trim(); return /^\d{17,20}$/.test(id) ? id : CUSTOM_RPC_APP_ID; };
const rpc = {since:Date.now(), images:new Map(), errors:new Map(), change:null, sent:"", others:[], turn:0};
const RPC_WORDS = /\{(?:time|date|day|year|uptime|status|voice|guilds|friends|username|channel|platform)\}/i;
async function rpcFill(text) {
    if (!RPC_WORDS.test(text)) return text;
    const now = new Date(), need = name => new RegExp("\\{" + name + "\\}", "i").test(text), values = {time:clock(now.getTime(), false), date:dateText(now.getTime()),
        day:tr(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][now.getDay()]), year:String(now.getFullYear()), platform:"Android"};
    if (need("uptime")) { const mins = Math.max(0, Math.floor((Date.now() - rpc.since) / 60000)); values.uptime = mins >= 60 ? Math.floor(mins / 60) + "h " + mins % 60 + "m" : mins + "m"; }
    if (need("status")) values.status = ((await phone("voice")).status || "online").replace(/^./, c => c.toUpperCase());
    if (need("voice")) { const channel = own.channel && await cached.channel(own.channel); values.voice = channel ? channelName(channel) : tr("Not in VC"); }
    if (need("guilds")) values.guilds = String((await cached.guilds()).length);
    if (need("friends")) values.friends = String((await cached.relationships()).filter(r => r.type === 1).length);
    if (need("username")) values.username = nameOf(await phoenix.discord.me());
    if (need("channel")) { const at = here().channelId, channel = at && await cached.channel(at); values.channel = !channel ? "Discord" : channel.name ? "#" + channel.name : "@" + await chatTitle(channel); }
    return text.replace(/\{(\w+)\}/g, (all, name) => { const value = values[name.toLowerCase()]; return value === undefined ? all : value; });
}
// Discord shows pictures through its own servers only: it is asked once for the address of each.
async function rpcImage(app, raw) {
    const value = String(raw || "").trim();
    if (!value) return "";
    if (!/^https?:\/\//i.test(value)) return /^(?:file|content):/i.test(value) ? "" : customRPCNormalizeAsset(value);
    const at = value.match(/^https?:\/\/(?:cdn\.discordapp\.com|media\.discordapp\.net)\/(attachments\/[^\s?#]+(?:\?[^\s#]*)?)/i), key = app + "|" + value;
    if (at) return "mp:" + at[1];
    if (rpc.images.has(key)) return rpc.images.get(key);
    let found = "";
    try {
        const reply = await api("POST", "/applications/" + app + "/external-assets", {urls:[value]}), path = Array.isArray(reply) && reply[0] && reply[0].external_asset_path;
        found = path ? customRPCNormalizeAsset(path) : "";
        rpc.errors.delete(value);
        if (!found) rpc.errors.set(value, tr("Discord didn't take this picture"));
    } catch (err) { rpc.errors.set(value, err.message); }
    if (rpc.images.size >= 32) rpc.images.delete(rpc.images.keys().next().value);
    rpc.images.set(key, found);
    return found;
}
async function rpcActivity() {
    const text = key => String(read(key) || "").trim(), app = RPC_APP();
    let type = [0, 1, 2, 3, 5].includes(Number(read("customRPCType"))) ? Number(read("customRPCType")) : 0, name = text("customRPCName") || "Bettercord";
    let [details, state] = [await rpcFill(text("customRPCDetails")), await rpcFill(text("customRPCState"))];
    const media = read("customRPCAutoMedia") && rpc.others.find(a => a.type === 2 || a.type === 3);
    if (media) { type = media.type; name = String(media.name || name); details = details || String(media.details || ""); state = state || String(media.state || ""); }
    const out = {application_id:app, name, type, flags:0};
    if (details) out.details = details.slice(0, 128);
    if (state) out.state = state.slice(0, 128);
    const timer = read("customRPCTimerMode") || (read("customRPCTimer") ? "elapsed" : "off"), back = (Math.max(0, Number(read("customRPCElapsedOffsetHours")) || 0) * 60 + Math.max(0, Number(read("customRPCElapsedOffsetMins")) || 0)) * 60000;
    if (timer === "elapsed") out.timestamps = {start:Math.max(0, rpc.since - back)};
    else if (timer === "countdown") out.timestamps = {end:rpc.since + Math.max(1, Math.min(1440, Number(read("customRPCCountdownMins")) || 30)) * 60000};
    if (type === 1) out.url = /^https?:\/\/(?:www\.)?(?:twitch\.tv|youtube\.com)\//i.test(text("customRPCStreamUrl")) ? text("customRPCStreamUrl") : "https://twitch.tv/discord";
    const [large, small_] = [await rpcImage(app, read("customRPCLargeImg")), await rpcImage(app, read("customRPCSmallImg"))], assets = {};
    if (large) assets.large_image = large;
    if (text("customRPCLargeText")) assets.large_text = text("customRPCLargeText");
    if (small_) assets.small_image = small_;
    if (text("customRPCSmallText")) assets.small_text = text("customRPCSmallText");
    if (Object.keys(assets).length) out.assets = assets;
    const links = [1, 2].map(n => [text("customRPCBtn" + n + "Label").slice(0, 32), text("customRPCBtn" + n + "Url")]).filter(([label, url]) => label && /^https?:\/\//i.test(url));
    if (links.length) { out.buttons = links.map(l => l[0]); out.metadata = {button_urls:links.map(l => l[1])}; }
    const size = Math.floor(Number(read("customRPCPartyCur")) || 0), most = Math.floor(Number(read("customRPCPartyMax")) || 0);
    if (size > 0 && most >= size) out.party = {id:"bettercord-party", size:[size, most]};
    return out;
}
function rpcInHours() {
    if (read("customRPCCondMode") !== "schedule") return true;
    const from = Number(read("customRPCCondStartHour")), to = Number(read("customRPCCondEndHour")), start = Number.isFinite(from) ? from : 9, end = Number.isFinite(to) ? to : 23, hour = new Date().getHours();
    return start === end || (start < end ? hour >= start && hour < end : hour >= start || hour < end);
}
async function rpcApply() {
    const turn = ++rpc.turn, busy = read("customRPCYieldReal") && rpc.others.length > 0;
    const next = !busy && rpcInHours() ? {activities:[await rpcActivity()], yield:!!read("customRPCYieldReal")} : null;
    if (turn !== rpc.turn || !rpc.change) return;
    if (next && read("customRPCCondMode") === "status") next.only = String(read("customRPCCondStatusMask") || "online,idle,dnd").split(",").map(s => s.trim()).filter(Boolean);
    const said = JSON.stringify(next);
    if (said === rpc.sent) return;
    rpc.sent = said;
    rpc.change(next);
    redraw();
}
const rpcFields = () => ({label:String(read("customRPCName") || "Bettercord").trim(), type:Number(read("customRPCType")) || 0, name:read("customRPCName"), details:read("customRPCDetails"), state:read("customRPCState"), largeImg:read("customRPCLargeImg"), largeText:read("customRPCLargeText"),
    smallImg:read("customRPCSmallImg"), smallText:read("customRPCSmallText"), btn1Label:read("customRPCBtn1Label"), btn1Url:read("customRPCBtn1Url"), btn2Label:read("customRPCBtn2Label"), btn2Url:read("customRPCBtn2Url"), partyCur:Number(read("customRPCPartyCur")) || 0,
    partyMax:Number(read("customRPCPartyMax")) || 0, streamUrl:read("customRPCStreamUrl"), appId:read("customRPCAppId"), timerMode:read("customRPCTimerMode"), countdownMins:Number(read("customRPCCountdownMins")) || 30});
const RPC_TEXTS = {name:"Name", details:"Details", state:"State", largeImg:"LargeImg", largeText:"LargeText", smallImg:"SmallImg", smallText:"SmallText", btn1Label:"Btn1Label", btn1Url:"Btn1Url", btn2Label:"Btn2Label", btn2Url:"Btn2Url", streamUrl:"StreamUrl", appId:"AppId"};
function rpcLoad(saved) {
    const values = {};
    for (const key of Object.keys(RPC_TEXTS)) if (typeof saved[key] === "string") values["customRPC" + RPC_TEXTS[key]] = saved[key].slice(0, 512);
    if ([0, 1, 2, 3, 5].includes(Number(saved.type))) values.customRPCType = Number(saved.type);
    if (["elapsed", "countdown", "off"].includes(saved.timerMode)) values.customRPCTimerMode = saved.timerMode;
    [["partyCur", "PartyCur"], ["partyMax", "PartyMax"], ["countdownMins", "CountdownMins"]].forEach(([from, to]) => { if (Number.isFinite(Number(saved[from]))) values["customRPC" + to] = Math.max(0, Math.floor(Number(saved[from]))); });
    if (!Object.keys(values).length) return false;
    rpc.since = Date.now();
    setMany(values);
    return true;
}
const saveProfiles = all => setSetting("customRPCProfiles", JSON.stringify(all.slice(0, 12)));
function rpcSave() {
    const now = rpcFields(), all = customRPCParseProfiles(), at = all.findIndex(p => p.label === now.label);
    if (at < 0 && all.length >= 12) { toast("Twelve profiles is the most. Remove one first."); return; }
    if (at >= 0) all[at] = now; else all.push(now);
    saveProfiles(all); toast("Saved");
}
async function rpcProfile(saved) {
    const picked = await pick(saved.label, [{label:tr("Use this profile"), use:true}, {label:tr("Remove"), danger:true}]);
    if (!picked) return;
    if (picked.use) rpcLoad(saved); else saveProfiles(customRPCParseProfiles().filter(p => p.label !== saved.label));
}
const rpcNumber = (key, title, most, hint) => row({id:key, title:tr(title), hint:hint && tr(hint), value:String(read(key) || 0), arrow:true, press:() => askText({id:key, title:tr(title), value:String(read(key) || 0), number:true, save(text) {
    const n = Number(String(text).trim() || 0);
    if (!Number.isInteger(n) || n < 0 || n > most) return tr("Enter a number from {a} to {b}", {a:0, b:most});
    setSetting(key, n);
    return undefined;
}})});
const rpcRestart = () => { rpc.since = Date.now(); rpc.sent = ""; if (rpc.change) after("rich presence", rpcApply()); };
feature("customRPC", {live:true, part:"Pictures come from links; one from your phone comes from the classic client",
    skip:r => r.type === "action" && /^\{\w+\}$/.test(r.title) || r.type === "input" || r.type === "info" || r.type === "action" && /^(?:-1h|-5m|Discard unsaved edits)$/.test(r.title) || /from device$/.test(r.title || "")
        || r.type === "set" && ("customRPCProfiles" in r.set || "customRPCElapsedOffsetHours" in r.set || "customRPCElapsedOffsetMins" in r.set || r.title === "Save & apply presence"),
    actions:{
        "Save & apply presence":() => { rpcRestart(); toast(read("customRPC") ? "Rich presence updated" : "Turn the feature on first"); },
        "Restart timer":() => { rpcRestart(); toast("Timer restarted"); },
        "Export RPC JSON":() => copy(JSON.stringify(rpcFields(), null, 2), "Copied RPC JSON to clipboard"),
        "Import RPC JSON from clipboard":() => askText({id:"rpc-import", title:tr("Import RPC JSON from clipboard"), about:tr("Paste an exported Rich Presence JSON."), multiline:true, save(text) { const saved = safeJsonParse(text, null); return saved && typeof saved === "object" && !Array.isArray(saved) && rpcLoad(saved) ? undefined : tr("That isn't a Rich Presence JSON"); }}),
        "Paste Large image URL from clipboard":() => askText({id:"rpc-large", title:tr("Large image URL (PNG/JPG/GIF)"), value:read("customRPCLargeImg"), save(text) { setSetting("customRPCLargeImg", text.trim()); }}),
        "Paste Small image URL from clipboard":() => askText({id:"rpc-small", title:tr("Small badge image URL (optional)"), value:read("customRPCSmallImg"), save(text) { setSetting("customRPCSmallImg", text.trim()); }}),
    },
    page:() => {
        const saved = customRPCParseProfiles(), shown = rpc.sent && rpc.sent !== "null" ? JSON.parse(rpc.sent).activities[0] : null;
        return [section(tr("Now"), [row({id:"rpc-now", title:shown ? customRPCTypeTitle(shown.type) + " " + shown.name : tr("Nothing is shown"), hint:shown ? [shown.details, shown.state].filter(Boolean).join("\n") : tr("Turn the feature on, and set your status to anything but invisible.")})],
                Array.from(rpc.errors.values())[0]),
            section(tr("Saved profiles"), saved.map(p => row({id:"rpc:" + p.label, title:p.label, hint:[p.details, p.state].filter(Boolean).join(" · "), arrow:true, press:() => doing("profile", () => rpcProfile(p))})).concat(row({id:"rpc-save", title:tr("Save or update profile"), hint:tr("Saves these fields under Saved profiles (overwrites matching name)."), icon:ICON("bookmark"), press:() => doing("profile", async () => rpcSave())}))),
            section(tr("Timer and party"), [rpcNumber("customRPCElapsedOffsetHours", "Backdate hours", 999), rpcNumber("customRPCElapsedOffsetMins", "Backdate minutes", 59), rpcNumber("customRPCPartyCur", "Party current size", 9999), rpcNumber("customRPCPartyMax", "Party max size", 9999)])];
    }, start() {
        rpc.change = rule("presence", null); rpc.sent = "";
        track(() => { rpc.change = null; rpc.sent = ""; rpc.turn++; });
        const again = () => after("rich presence", rpcApply()), seen = () => again();
        watchers.add(seen); track(() => watchers.delete(seen));
        // What you do on your other devices, for pausing and for the song that plays.
        gateway("sessionsReplace", {after(all) { const app = RPC_APP(); rpc.others = (Array.isArray(all) ? all : all && all.sessions || []).flatMap(s => s.activities || []).filter(a => a.type !== 4 && a.application_id !== app); again(); }});
        own.seen.add({run:again});
        every(60000, again);
        again();
    }});

// ---- Copying emojis and stickers ----
const EMOJI_IN = /<(a)?:(\w{2,32}):(\d{17,20})>/g;
function copiesIn(message) {
    const out = new Map();
    const emoji = (id, name, animated) => { if (id && !out.has(id)) out.set(id, {id, name:name || "emoji", animated:!!animated, title:":" + (name || "emoji") + ":", url:emojiUrl(id, animated)}); };
    for (const [, animated, name, id] of String(message.content || "").matchAll(EMOJI_IN)) emoji(id, name, animated);
    (message.reactions || []).forEach(r => r.emoji && emoji(r.emoji.id, r.emoji.name, r.emoji.animated));
    // Discord's own kind 3 is a drawing in a format that isn't a picture.
    (message.sticker_items || []).forEach(s => { if (s.format_type !== 3) out.set(s.id, {id:s.id, name:s.name, sticker:true, title:s.name, url:"https://media.discordapp.net/stickers/" + s.id + (s.format_type === 4 ? ".gif" : ".png")}); });
    return Array.from(out.values());
}
// Requests made here can only hold text. Java kept the picture and puts it where the mark is.
const FILE_HERE = "[[combined-file]]";
async function sendSticker(guild, name, about, tags, type) {
    const mark = "bettercord" + Date.now(), field = (key, value) => "--" + mark + "\r\nContent-Disposition: form-data; name=\"" + key + "\"\r\n\r\n" + value + "\r\n";
    const reply = await phoenix.discord.request("/guilds/" + guild + "/stickers", {method:"POST", headers:{"content-type":"multipart/form-data; boundary=" + mark, "x-combined-file":"1"},
        body:field("name", name) + field("description", about) + field("tags", tags) + "--" + mark + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"sticker." + (/gif/.test(type) ? "gif" : "png") + "\"\r\nContent-Type: " + type + "\r\n\r\n" + FILE_HERE + "\r\n--" + mark + "--\r\n"});
    if (!reply.ok) { const said = guard("reply", () => reply.json()) || {}; throw new Error(said.message || "HTTP " + reply.status); }
}
async function pickCloneServer() {
    const mine = me(), rows = [];
    for (const guild of await cached.guilds()) {
        const id = guild.id || guild.properties.id, mask = permissionMask(guild, await cached.member(id, mine).catch(() => null), mine, null);
        if (can(mask, "CREATE_EXPRESSIONS") || can(mask, "MANAGE_EXPRESSIONS")) rows.push({id, title:guildName(guild)});
    }
    if (!rows.length) { toast("You can't add emojis to any of your servers. You need the Create Expressions permission."); return null; }
    return pickFrom(tr("Add to a server"), rows.sort((a, b) => a.title.localeCompare(b.title)));
}
async function cloneExpression(message) {
    const all = copiesIn(message), item = all.length === 1 ? all[0] : (await pick("Add to a server", all.map(x => ({label:x.title, x}))) || {}).x;
    if (!item) return;
    const server = await pickCloneServer();
    if (!server) return;
    askText({id:"clone-name", title:item.title, about:tr("Added to {server}", {server:server.title}).replace(/^./, c => c.toUpperCase()), value:cloneName(item.name, !!item.sticker), button:tr("Add"), async save(text) {
        const name = cloneName(text, !!item.sticker);
        try {
            const file = await phone("picture", {url:item.url, keep:!!item.sticker}), type = String(file.type).split(";")[0];
            if (item.sticker) await sendSticker(server.id, name, "", name, type);
            else await api("POST", "/guilds/" + server.id + "/emojis", {name, image:"data:" + type + ";base64," + file.data, roles:[]});
        } catch (err) { return tr("Couldn't add it: {reason}", {reason:err.message}); }
        ui.toast(tr("Added to {server}", {server:server.title}));
        return undefined;
    }});
}
feature("cloneExpressions", {part:"In the message menu. Discord's own animated stickers can't be copied", start() {
    messageAction({label:"Add to a server", icon:ICON("reaction"), order:45, visible:m => copiesIn(m).length > 0, run:cloneExpression});
}});

// ---- Onboarding ----
feature("skipOnboarding", {live:true, start() {
    const strip = guild => { if (guild && Array.isArray(guild.features) && guild.features.includes("GUILD_ONBOARDING")) guild.features = guild.features.filter(f => f !== "GUILD_ONBOARDING"); };
    track(phoenix.discord.onResponse({method:"GET", pathPrefix:"/guilds/", pathIncludes:"/onboarding"}, reply => {
        if (reply.status !== 200 || !/^\/guilds\/\d+\/onboarding(?:\?|$)/.test(reply.path)) return undefined;
        const said = reply.json();
        return said && typeof said === "object" ? {body:Object.assign({}, said, {enabled:false, prompts:[]})} : undefined;
    }));
    gateway("guildCreate", {before(guild) { strip(guild); strip(guild.properties); }});
}});

// ---- People you mention, above the message box ----
const MENTION_TOKEN = /<@!?(\d{17,20})>|(?:^|\s)@([^\s@#:<>`]{2,32})/g;
async function mentionedIn(text) {
    const ids = [], names = [];
    for (const [, id, name] of text.matchAll(MENTION_TOKEN)) if (id) ids.push(id); else names.push(name.toLowerCase());
    const found = await usersById(ids), out = ids.map(id => found.get(id)).filter(Boolean);
    for (const name of names.slice(0, 5)) out.push(...await jsonRows("SELECT CAST(v AS TEXT) AS v FROM users WHERE CAST(v AS TEXT) LIKE ? LIMIT 1", "%\"username\":\"" + name.replace(/["%_\\]/g, "") + "\"%"));
    return Array.from(new Map(out.map(user => [user.id, user])).values()).slice(0, 4);
}
const openPerson = id => openUrl("discord://app/users/" + id);
feature("clickableMentions", {part:"As names above the message box while you write", start() {
    const show = aboveComposer("bettercord-mentions");
    let turn = 0, was = "";
    box.seen.add({run(text) {
        const at = ++turn;
        later(async () => {
            if (at !== turn) return;
            const people = /@/.test(text) ? await mentionedIn(text) : [], key = people.map(p => p.id).join();
            if (at !== turn || key === was) return;
            was = key;
            show(people.length ? people.map(p => "@" + nameOf(p)).join("  ") : "", C.brand, "start", people.length ? () => doing("profile", async () => {
                const picked = people.length === 1 ? {id:people[0].id} : await pick("Profile", people.map(p => ({label:nameOf(p), id:p.id})));
                if (picked) openPerson(picked.id);
            }) : null);
        }, 400);
    }});
}});

// ---- Sizes of files you attach ----
const fileSize = n => n >= 1048576 ? (n / 1048576).toFixed(n >= 104857600 ? 0 : 1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
feature("picker", {part:"Above the message box, once files are attached", start() {
    const show = aboveComposer("bettercord-sizes"), sizes = [];
    track(phoenix.discord.onRequest({method:"POST", pathPrefix:"/channels/", pathSuffix:"/attachments"}, asked => {
        ((asked.json() || {}).files || []).forEach(file => { if (file.file_size) sizes.push(Number(file.file_size)); });
        later(() => show(sizes.map(fileSize).join(" · ") + (sizes.length > 1 ? " = " + fileSize(sizes.reduce((a, b) => a + b, 0)) : "")));
    }));
    track(phoenix.discord.onRequest({method:"POST", pathPrefix:"/channels/", pathSuffix:"/messages"}, () => { sizes.length = 0; later(() => show("")); }));
}});

// ---- App icons ----
const APP_ICONS = [["AppIcon", "Default"], ["PhoenixIcon", "Phoenix"], ["HexagonIcon", "Hexagon"], ["BrandInvertedIcon", "Blurple"], ["BrandDarkIcon", "Dark blurple"], ["MatteDarkIcon", "Matte dark"], ["MatteLightIcon", "Matte light"], ["PastelIcon", "Pastel"], ["PirateIcon", "Pirate"], ["CamoIcon", "Camo"], ["SunsetIcon", "Sunset"], ["GalaxyIcon", "Galaxy"],
    ["Y2KIcon", "Y2K"], ["CherryBlossomIcon", "Cherry blossom"], ["BeanieIcon", "Beanie"], ["GamingIcon", "Gaming"], ["CircuitIcon", "Circuit"], ["HoloWavesIcon", "Holo waves"], ["BlushIcon", "Blush"], ["AngryIcon", "Angry"], ["MangaIcon", "Manga"], ["ControllerIcon", "Controller"], ["MushroomIcon", "Mushroom"],
    ["BlurpleTwilightIcon", "Blurple twilight"], ["InRainbowsIcon", "In rainbows"], ["MidnightPrismIcon", "Midnight prism"], ["ColorWaveIcon", "Color wave"]];
async function setAppIcon(id, title) {
    if (!await ask({title:"Use the app icon " + title, message:"Your launcher may take a moment. If the old icon stays next to the new one, remove it from the home screen; uninstalling either removes Discord.", yes:"Use it"})) return;
    if (!call("AppIcon.set", {id, req:1})) { toast("This Discord has no such icon"); return; }
    store.set("appIcon", id);
    redraw();
}
feature("appIcons", {live:true, page:() => [section(tr("App icon"), APP_ICONS.map(([id, title]) => checkRow({id:"icon:" + id, title:tr(title), on:(store.get("appIcon") || "AppIcon") === id, press:() => doing("app icon", () => setAppIcon(id, title))})))], start() {
    // Discord takes a Nitro icon back when you have no Nitro. Only the page above changes it now.
    const chosen = store.get("appIcon"), keep = chosen && chosen !== "AppIcon" && callRule("AppIcon.set", {id:1}, {when:{id:"AppIcon"}, set:{id:chosen}});
    if (keep) rule("calls", [keep]);
}});

// ---- Turning the screen ----
feature("landscapeFull", {part:"Discord turns with your phone. The new client fills the screen with the chat by itself", start() {
    const free = callRule("Orientation.lock", {to:1}, {when:{to:"portrait"}, set:{to:"unlocked"}});
    if (free) rule("calls", [free]);
    call("Orientation.lock", {to:"unlocked"});
    track(() => { call("Orientation.lock", {to:"portrait"}); });
}});

// ---- Media in the background: Phoenix's own player, which Discord hasn't switched on for everyone ----
feature("backgroundMedia", {live:true, part:"From the next start of Discord, with Phoenix's own player. Its buttons and window are Discord's", skip:() => true, page:() => [section("", [row({id:"media-restart", title:tr("Restart now"), icon:ICON("refresh"), press:restartDiscord})])], start() {
    const on = callRule("PlaybackSession.setEnabledForNextLaunch", {enabled:1}, {set:{enabled:true}});
    if (on) rule("calls", [on]);
    call("PlaybackSession.setEnabledForNextLaunch", {enabled:true});
    track(() => later(() => { call("PlaybackSession.setEnabledForNextLaunch", {enabled:false}); }, 200));
}});

// ---- What Sunbird and Phoenix bring themselves ----
feature("customAddons", {part:"As Sunbird's plugins, written for the new client", skip:() => true, page:() => [small(tr("Sunbird has a plugin loader of its own: Settings, Sunbird, Plugins. It installs plugins from a link or a file and pauses them when Discord doesn't start. Add-ons written for the classic client don't run here."), {fontSize:14, lineHeight:19})]});
feature("accountSwitcher", {part:"With Discord's own switcher: hold your picture on the bar with your name", skip:r => r.key !== "accountSwitcherYouBar" && r.key !== "accountSwitcherShare", page:() => [small(tr("The new client keeps several accounts itself, and tells you which one a notification is for. Your accounts there are its own: sign in once in each client."), {fontSize:14, lineHeight:19})], start() {
    if (read("accountSwitcherYouBar")) barButton({label:"Switch accounts", icon:ICON("group"), run() { const at = ui.find(BAR_PROFILE)[0]; if (at === undefined || !ui.dispatch(at, "longPress", {})) toast("Hold your picture on the bar with your name"); }});
}});
const BAR_PROFILE = {exact:"you_bar_profile_button"};
