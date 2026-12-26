// What several features share: colours, permissions, the message box, saved lists and pickers.
const argb = (hex, alpha) => { const [r, g, b] = parseHexRgb(hex); return ((alpha === undefined ? 255 : alpha) * 16777216) + (r << 16) + (g << 8) + b; };
const NAMED_COLORS = {red:"#F23F42", yellow:"#F0B232", orange:"#F57C00", pink:"#EB459E", purple:"#9B59B6", cyan:"#1ABCDC", green:"#23A55A", blurple:"#5865F2", blue:"#3498DB", teal:"#1ABC9C"};
// A colour setting: one of Bettercord's names, a hex code, or the default.
const colorOf = (value, fallback) => NAMED_COLORS[value] || (/^#?[0-9a-fA-F]{6}$/.test(String(value || "").trim()) ? "#" + String(value).trim().replace(/^#/, "") : fallback);
// 0 to 100 around 50, which leaves a colour as it is.
const brighter = (hex, percent) => { const by = (Number(percent) - 50) / 50, part = c => by < 0 ? c * (1 + by * 0.7) : c + (255 - c) * by * 0.7; const [r, g, b] = parseHexRgb(hex); return rgbToHexStr(part(r), part(g), part(b)); };

const PERMISSIONS = {CREATE_INSTANT_INVITE:0, KICK_MEMBERS:1, BAN_MEMBERS:2, ADMINISTRATOR:3, MANAGE_CHANNELS:4, MANAGE_GUILD:5, ADD_REACTIONS:6, VIEW_AUDIT_LOG:7, PRIORITY_SPEAKER:8, STREAM:9, VIEW_CHANNEL:10, SEND_MESSAGES:11, SEND_TTS_MESSAGES:12,
    MANAGE_MESSAGES:13, EMBED_LINKS:14, ATTACH_FILES:15, READ_MESSAGE_HISTORY:16, MENTION_EVERYONE:17, USE_EXTERNAL_EMOJIS:18, VIEW_GUILD_INSIGHTS:19, CONNECT:20, SPEAK:21, MUTE_MEMBERS:22, DEAFEN_MEMBERS:23, MOVE_MEMBERS:24, USE_VAD:25,
    CHANGE_NICKNAME:26, MANAGE_NICKNAMES:27, MANAGE_ROLES:28, MANAGE_WEBHOOKS:29, MANAGE_EXPRESSIONS:30, USE_APPLICATION_COMMANDS:31, REQUEST_TO_SPEAK:32, MANAGE_EVENTS:33, MANAGE_THREADS:34, CREATE_PUBLIC_THREADS:35, CREATE_PRIVATE_THREADS:36,
    USE_EXTERNAL_STICKERS:37, SEND_MESSAGES_IN_THREADS:38, USE_EMBEDDED_ACTIVITIES:39, MODERATE_MEMBERS:40, VIEW_MONETIZATION:41, USE_SOUNDBOARD:42, CREATE_EXPRESSIONS:43, CREATE_EVENTS:44, USE_EXTERNAL_SOUNDS:45, SEND_VOICE_MESSAGES:46,
    SEND_POLLS:49, USE_EXTERNAL_APPS:50, PIN_MESSAGES:51};
const bits = text => { try { return BigInt(text || 0); } catch (_) { return 0n; } };
const can = (mask, name) => (mask >> 3n & 1n) === 1n || (mask >> BigInt(PERMISSIONS[name]) & 1n) === 1n;
const guildName = guild => guild && (guild.properties && guild.properties.name || guild.name) || "?";
const guildIcon = guild => { const p = guild && (guild.properties || guild); return p && p.icon ? "https://cdn.discordapp.com/icons/" + (p.id || guild.id) + "/" + p.icon + (p.icon.startsWith("a_") ? ".gif" : ".png") + "?size=4096" : null; };
// Everything someone's roles allow in a server, or in one of its channels.
function permissionMask(guild, member, userId, channel) {
    const own = guild.properties || guild;
    if (own.owner_id === userId) return (1n << 60n) - 1n;
    const held = new Set((member && member.roles || []).concat(own.id));
    let mask = 0n;
    for (const role of guild.roles || []) if (held.has(role.id)) mask |= bits(role.permissions);
    if (mask >> 3n & 1n) return (1n << 60n) - 1n;
    if (!channel || !channel.permission_overwrites) return mask;
    const all = channel.permission_overwrites, everyone = all.find(o => o.id === own.id);
    if (everyone) mask = mask & ~bits(everyone.deny) | bits(everyone.allow);
    let deny = 0n, allow = 0n;
    for (const o of all) if (o.id !== own.id && held.has(o.id)) { deny |= bits(o.deny); allow |= bits(o.allow); }
    mask = mask & ~deny | allow;
    const mine = all.find(o => o.id === userId);
    return mine ? mask & ~bits(mine.deny) | bits(mine.allow) : mask;
}
async function permissionsIn(guildId, userId, channelId) {
    const [guild, member, channel] = await Promise.all([cached.guild(guildId), cached.member(guildId, userId), channelId ? cached.channel(channelId) : null]);
    return guild ? permissionMask(guild, member, userId, channel) : 0n;
}

// ---- The message box ----
const box = {node:null, text:"", seen:list()};
ui.onEvent("changeText", event => {
    if (event.accessibilityId !== "composer") return;
    box.node = event.node; box.text = textOf(event.payload);
    box.seen.items.slice().forEach(item => guard("message box", () => item.run(box.text)));
});
function composerNode() { const found = ui.find("composer"); return found.length ? found[found.length - 1] : null; }
let forced = 1099511627776 * 2;
function setDraft(text) {
    const at = composerNode();
    if (at === null || !ui.dispatch(at, "changeText", {text})) { ui.copy(text); toast("Copied. Open a chat to paste it."); return false; }
    ui.update(at, {forceValue:{seq:++forced, text, start:text.length, end:text.length}});
    box.text = text;
    return true;
}
const insertDraft = text => setDraft(box.text && !/\s$/.test(box.text) ? box.text + " " + text : (box.text || "") + text);
phoenix.messages.onSend(() => { box.text = ""; });

// One line of text right above the message box; nothing takes it away.
function aboveComposer(id) {
    let panel = null;
    const clear = () => { if (panel) { panel.remove(); panel = null; } };
    track(clear);
    return (text, color, justify, press) => {
        if (!text) { clear(); return; }
        const frame = ui.find("composer-controls-frame")[0], view = node("view", Object.assign({direction:"row", width:"fill", justify:justify || "start", align:"center"}, press ? {role:"button", accessibilityId:id + "-button", accessibilityLabel:text} : null), [words(text, {fontSize:12, lineHeight:16, color:color || C.muted, margin:[16, 2, 16, 2], accessibilityId:id})], press);
        if (panel && panel.at === frame && panel.remove.update) { panel.remove.update(view); return; }
        clear();
        const info = nodeOf(frame);
        if (info && info.parent !== null) panel = {at:frame, remove:ui.mount(info.parent, view, {before:frame})};
    };
}
// Files wait in the message box until the message goes out: text can't be held back from under them.
const uploads = new Set();
phoenix.discord.onRequest({method:"POST", pathPrefix:"/channels/", pathSuffix:"/attachments"}, asked => { uploads.add(asked.path.split("/")[2]); });
phoenix.discord.onRequest({method:"POST", pathPrefix:"/channels/", pathSuffix:"/messages"}, asked => { uploads.delete(asked.path.split("/")[2]); });

// ---- Lists of people, chats and servers to pick from ----
async function chats() {
    const [guilds, rows] = await Promise.all([cached.guilds(), jsonRows("SELECT CAST(v AS TEXT) AS v FROM channels")]);
    const names = new Map(guilds.map(guild => [guild.id || guild.properties.id, guildName(guild)])), users = await usersById(rows.flatMap(row => row.recipient_ids || []));
    return rows.filter(row => [0, 1, 2, 3, 5, 10, 11, 12, 13, 15].includes(row.type)).map(row => ({id:row.id, type:row.type, guild:row.guild_id || null, last:row.last_message_id || "0", channel:row,
        name:row.type === 1 || row.type === 3 ? row.name || (row.recipient_ids || (row.recipients || []).map(u => u.id)).map(id => nameOf(users.get(id)) ).join(", ") || row.id : row.name || row.id,
        place:row.guild_id ? names.get(row.guild_id) || "" : tr(row.type === 3 ? "Group DM" : "Direct message")}));
}
async function usersById(ids) {
    const out = new Map(), wanted = Array.from(new Set(ids));
    for (let i = 0; i < wanted.length; i += 100) {
        const part = wanted.slice(i, i + 100);
        for (const user of await jsonRows("SELECT CAST(v AS TEXT) AS v FROM users WHERE k IN (" + part.map(() => "?").join(",") + ")", ...part.map(wide))) out.set(user.id, user);
    }
    return out;
}
const newest = (a, b) => a.last.length - b.last.length || (a.last < b.last ? -1 : a.last > b.last ? 1 : 0);
// A page with a search box over a list; resolves with the row that was tapped.
function pickFrom(title, rows, o) {
    return new Promise(resolve => {
        const id = "pick" + title;
        forgetInput(id);
        let done = null;
        const page = openPage(title, () => {
            const words_ = inputText(id).toLowerCase().trim(), shown = words_ ? rows.filter(r => (r.title + " " + (r.hint || "")).toLowerCase().includes(words_)) : rows;
            return [input({id, placeholder:tr("Search"), search:true, live:redraw}), shown.length ? section("", shown.slice(0, 80).map(r => row({id:"pick:" + r.id, title:r.title, hint:r.hint, icon:r.icon, press:() => { done = r; page.close(); }})))
                : small(tr("Nothing found"), {fontSize:14}), o && o.typed && /^\d{17,20}$/.test(words_) ? button(tr("Use this ID"), () => { done = {id:words_, title:words_}; page.close(); }) : null];
        }, () => resolve(done));
    });
}
async function pickPerson(title) {
    const [relationships, dms] = await Promise.all([cached.relationships(), cached.dms()]);
    const ids = relationships.filter(r => r.type === 1).map(r => r.user_id || r.id).concat(dms.flatMap(d => d.recipient_ids || (d.recipients || []).map(u => u.id))), users = await usersById(ids);
    const rows = Array.from(users.values()).map(user => ({id:user.id, title:nameOf(user), hint:"@" + user.username, user})).sort((a, b) => a.title.localeCompare(b.title));
    return pickFrom(tr(title), rows, {typed:true});
}
async function pickChat(title, filter) {
    const rows = (await chats()).filter(filter || (() => true)).sort((a, b) => newest(b, a)).map(chat => ({id:chat.id, title:(chat.guild ? "#" : "") + chat.name, hint:chat.place, chat}));
    return pickFrom(tr(title), rows);
}
async function pickServer(title) {
    const rows = (await cached.guilds()).map(guild => ({id:guild.id || guild.properties.id, title:guildName(guild), hint:pl(guild.member_count || 0, "{n} member", "{n} members"), guild})).sort((a, b) => a.title.localeCompare(b.title));
    return pickFrom(tr(title), rows);
}
// A page of plain lines, with a button that copies them all.
const infoPage = (title, sections, text) => openPage(title, () => sections().concat(text ? [button(tr("Copy all"), () => copy(text()))] : []));
const infoRow = (title, value, press) => row({id:"info:" + title, title, hint:value === undefined || value === null || value === "" ? tr("None") : String(value), press:press || (() => copy(String(value || "")))});

// ---- Files ----
// Plugins can't write to the phone's storage: the browser downloads instead, from the address Discord uses itself.
const download = url => openUrl(url);

// ---- Search engines, translation ----
async function translateText(text, to) {
    let problem = null;
    for (const from of TRANSLATE_HOSTS) {
        try {
            const reply = await phoenix.fetch(from + TRANSLATE_PATH + encodeURIComponent(to), {method:"POST", headers:{"Content-Type":"application/x-www-form-urlencoded;charset=UTF-8"}, body:"q=" + encodeURIComponent(text)});
            if (!reply.ok) throw new Error("HTTP " + reply.status);
            const data = reply.json(), first = Array.isArray(data) ? data[0] : null;
            const out = Array.isArray(first) ? {text:first[0], from:first[1]} : typeof first === "string" ? {text:first, from:typeof data[1] === "string" ? data[1] : ""} : null;
            if (!out || typeof out.text !== "string") throw new Error("no translation");
            return out;
        } catch (err) { problem = err; }
    }
    throw problem || new Error("no translation");
}
const languageName = code => TRANSLATE_NATIVE && TRANSLATE_NATIVE[code] ? (Array.isArray(TRANSLATE_NATIVE[code]) ? TRANSLATE_NATIVE[code][0] : TRANSLATE_NATIVE[code]) : LANGUAGE_NAMES[code] || code;
const base64 = text => {
    const bytes = unescape(encodeURIComponent(text)), chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let out = "";
    for (let i = 0; i < bytes.length; i += 3) {
        const a = bytes.charCodeAt(i), b = bytes.charCodeAt(i + 1), c = bytes.charCodeAt(i + 2);
        out += chars[a >> 2] + chars[(a & 3) << 4 | (b || 0) >> 4] + (i + 1 < bytes.length ? chars[(b & 15) << 2 | (c || 0) >> 6] : "=") + (i + 2 < bytes.length ? chars[c & 63] : "=");
    }
    return out;
};
const messageLink = (message, guild) => "https://discord.com/channels/" + (message.guild_id || guild || "@me") + "/" + message.channel_id + "/" + message.id;
// Where a message is: its server comes with live messages only, so an older one's is looked up.
async function guildOf(message) { if (message.guild_id) return message.guild_id; const channel = await cached.channel(message.channel_id); return channel && channel.guild_id || null; }
const goTo = async message => jumpTo(await guildOf(message), message.channel_id, message.id);
const mediaOf = message => (message.attachments || []).map(a => ({url:a.url, name:a.filename, image:/^image\//.test(a.content_type || "") || /\.(png|jpe?g|gif|webp|avif)$/i.test(a.filename || "")}))
    .concat((message.embeds || []).flatMap(e => [e.image, e.thumbnail].filter(Boolean).map(m => ({url:m.url, name:"embed", image:true}))), (message.sticker_items || []).map(s => ({url:stickerUrl(s), name:s.name, image:s.format_type !== 3})));
const stickerUrl = s => (s.format_type === 4 ? "https://media.discordapp.net/stickers/" + s.id + ".gif" : "https://media.discordapp.net/stickers/" + s.id + (s.format_type === 3 ? ".json" : ".png")) + (s.format_type === 3 ? "" : "?size=320");
const emojiUrl = (id, animated, size) => "https://cdn.discordapp.com/emojis/" + id + (animated ? ".gif" : ".webp") + "?size=" + (size || 128) + (animated ? "" : "&quality=lossless");

// ---- Small round buttons beside the bell, on the bar with your name ----
const barItems = list(), BELL = {exact:"you_bar_notifications_button"};
let barMounts = [], barHooked = false;
function drawBar() {
    barMounts.forEach(remove => guard("bar", remove));
    barMounts = [];
    if (!barItems.items.length) return;
    // More than two would push your name off the bar.
    const shown = barItems.items.length <= 2 ? barItems.items : [{icon:ICON("widgets"), label:"Bettercord", async run() { const all = barItems.items.slice(), picked = await pick("Bettercord", all.map(item => ({label:tr(item.label), icon:item.icon, item}))); if (picked) await picked.item.run(); }}];
    for (const bell of ui.find(BELL)) {
        const parent = ui.node(bell).parent;
        if (parent === null || parent === undefined) continue;
        barMounts.push(ui.mount(parent, node("view", {direction:"row", align:"center", gap:4}, shown.map(item => node("view", {width:32, height:32, radius:16, align:"center", justify:"center", activeBackground:C.press, role:"button", accessibilityLabel:tr(item.label), accessibilityId:"bettercord-bar:" + item.label},
            [node("image", {uri:item.icon, width:20, height:20, tint:C.title, scale:"fit"})], () => doing(item.label, () => item.run())))), {before:bell}));
    }
}
let barWaiting = false;
const barChanged = () => { if (!barWaiting) { barWaiting = true; later(() => { barWaiting = false; guard("bar", drawBar); }, 80); } };
function barButton(item) {
    if (!barHooked) { barHooked = true; ui.onNode(BELL, barChanged); }
    barItems.add(item); barChanged(); track(barChanged);
}

let toolButton = null;
// The button is there while anything has a tool to show.
function drawToolButton() {
    const wanted = composerTools.items.length > 0;
    if (wanted && !toolButton) toolButton = ui.addComposerButton({icon:ICON("sparkles"), label:tr("Bettercord Tools"), onPress:() => doing("tools", async () => {
        const all = composerTools.items.slice(), picked = await ui.choose({title:tr("Bettercord Tools"), options:all.map(t => tr(t.label))});
        if (picked >= 0) await all[picked].run();
    })});
    if (!wanted && toolButton) { toolButton(); toolButton = null; }
}
function composerTool(item) { composerTools.add(item); later(drawToolButton); track(() => later(drawToolButton)); }
