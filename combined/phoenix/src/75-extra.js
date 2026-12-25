// ---- The chat that is open ----
// `run(list, channel, guild)` runs for each chat that opens and may return what takes it back.
const chatUsers = list(), CHAT_LIST = ["rowDoubleTap", "rowSwipe", "rowLongPress"];
const chatList = () => { for (const id of ui.find({exact:"chat-body"}).reverse()) { const found = insideOf(id, n => CHAT_LIST.some(event => n.on.includes(event)) ? n : null, 6); if (found) return found; } return null; };
let watchingChat = false;
function leaveChat(user) { const undo = user.undo; user.undo = null; user.at = null; if (typeof undo === "function") guard("chat", undo); }
function lookAtChat() {
    if (!chatUsers.items.length) return;
    const now = here(), found = chatList(), at = found && now.channelId ? found.id + ":" + found.parent + ":" + now.channelId : null;
    for (const user of chatUsers.items.slice()) if (user.at !== at) { leaveChat(user); user.at = at; if (at) user.undo = guard("chat", () => user.run(found, now.channelId, now.guildId)) || null; }
}
function inChat(run) {
    const user = {run, at:null, undo:null};
    chatUsers.add(user);
    track(() => leaveChat(user));
    later(lookAtChat);
    if (watchingChat) return;
    watchingChat = true;
    after("chat", (async () => { while (chatUsers.items.length) { await phoenix.sleep(700); guard("chat", lookAtChat); } watchingChat = false; })());
}
guard("chat", () => ui.onNode({exact:"chat-body"}, () => { if (chatUsers.items.length) { later(lookAtChat, 60); later(lookAtChat, 300); } }));

feature("noSwipeToReply", {start() { inChat(shown => { ui.update(shown.id, {rowSwipe:null}); return ui.holdProps ? ui.holdProps(shown.id, {rowSwipe:null}) : null; }); }});

// ---- Wallpapers. The picture lies right behind the messages. ----
const PICTURE_FIT = {contain:"fit", center:"fit"};
function wallpaper(cfg) {
    const tint = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(customWallpaperTintColor(cfg.tint) || ""), custom = cfg.tint === "custom" ? parseHexRgb(customWallpaperTintColor("custom").slice(0, 7)).concat(0x38 / 255) : null;
    const [r, g, b, a] = tint ? tint.slice(1).map(Number) : custom || [0, 0, 0, 0];
    // The tint shows through from behind a picture that is that much less solid.
    const solid = Math.max(0.05, Math.min(1, Number(cfg.brightness) / 100)) * (1 - a), behind = c => Math.min(255, Math.round(c * a / Math.max(0.05, 1 - solid)));
    return node("view", {position:"absolute", top:0, left:0, width:"fill", height:"fill", clip:true, pointerEvents:"none", background:argb(rgbToHexStr(behind(r), behind(g), behind(b))), accessibilityId:"bettercord-wallpaper"},
        [node("image", Object.assign({uri:cfg.uri, width:"fill", height:"fill", scale:PICTURE_FIT[cfg.scale] || "cover", opacity:solid}, Number(cfg.blur) ? {blur:Number(cfg.blur)} : null))]);
}
const pictureLink = text => /^https:\/\/\S+$/.test(text) ? undefined : tr("The link has to start with https://");
const wallpaperMap = guilds => guilds ? customWallpaperGuildsParse() : customWallpaperChannelsParse();
function setWallpaper(guilds, id, uri) {
    const all = Object.assign({}, wallpaperMap(guilds));
    if (uri) all[id] = Object.assign({}, all[id], {uri}); else delete all[id];
    setSetting(guilds ? "customWallpaperGuilds" : "customWallpaperChannels", JSON.stringify(all));
}
const askWallpaper = (guilds, id, title) => askText({id:"wallpaper:" + id, title, about:tr("A picture's https:// link. Leave it empty to remove this one."), placeholder:"https://", value:(wallpaperMap(guilds)[id] || {}).uri || "", save(text) {
    const link = text.trim(), wrong = link && pictureLink(link); if (wrong) return wrong; setWallpaper(guilds, id, link); return undefined; }});
feature("customWallpaper", {part:"Behind the chat, from a link. Pictures from your phone, stretching, the position and the whole-app look are the classic client's",
    actions:{async "Pick a chat or DM..."() { const picked = await pickChat("Pick a chat or DM..."); if (picked) askWallpaper(false, picked.id, picked.title); }, async "Pick a server..."() { const picked = await pickServer("Pick a server..."); if (picked) askWallpaper(true, picked.id, picked.title); }},
    page() {
        const line = (guilds, id) => row({id:"wallpaper:" + id, title:id, hint:wallpaperMap(guilds)[id].uri, arrow:true, press:() => askWallpaper(guilds, id, id)}), chats_ = Object.keys(wallpaperMap(false)), servers = Object.keys(wallpaperMap(true));
        return [chats_.length || servers.length ? section(tr("Own wallpapers"), chats_.map(id => line(false, id)).concat(servers.map(id => line(true, id)))) : null];
    },
    start() {
        inChat((shown, channel, guild) => {
            const cfg = customWallpaperConfigFor(channel, guild), parent = shown.parent;
            return cfg && typeof cfg.uri === "string" && /^(?:https|file|content):/.test(cfg.uri) && parent !== null && parent !== undefined ? ui.mount(parent, wallpaper(cfg), {before:"start"}) : null;
        });
        channelTool({label:"Set wallpaper", icon:ICON("image"), order:55, async run(c) { askWallpaper(false, c.id, await chatTitle(c)); }});
        serverTool({label:"Set wallpaper", icon:ICON("image"), order:55, run:g => { askWallpaper(true, g.id || g.properties.id, guildName(g)); }});
    }});

// ---- A tall message box ----
let tall = null;
const shrinkBox = () => { if (!tall) return; const undo = tall; tall = null; guard("message box", undo); ui.find({exact:"composer"}).forEach(id => ui.update(id, {minHeight:null})); };
function growBox() {
    if (tall) { shrinkBox(); return; }
    tall = ui.patchProps({exact:"composer"}, {minHeight:240}, {sticky:true});
    ui.find({exact:"composer"}).forEach(id => ui.update(id, {minHeight:240}));
}
feature("expandBar", {live:true, part:"In the message box's Bettercord button", start() {
    composerTool({label:"Expand the message bar", order:1, run:growBox});
    track(phoenix.messages.onSend(() => { if (read("expandBarSending")) later(shrinkBox, 60); }));
    let last = null;
    inChat((shown, channel) => { if (last && last !== channel && read("expandBarChats")) shrinkBox(); last = channel; return null; });
    track(shrinkBox);
}});

// ---- Names that only look different here ----
// Phoenix keeps the changed channel or server in its own database, so the real values are remembered and put back.
function lookalikes(key, table, fields, tell) {
    const rules = list(), saved = store.get(key) || {}, told = new Map();
    let saving = false;
    const save = () => { if (!saving) { saving = true; later(() => { saving = false; store.set(key, saved); }, 200); } };
    const valueOf = thing => { const known = saved[thing.id], out = {}; for (const f of fields) out[f] = known && f in known.shown && thing[f] === known.shown[f] ? known.real[f] : thing[f]; return out; };
    // What to show for `thing` when its real values are `real`; remembers them. Null when nothing has to change.
    const change = (thing, real) => {
        const next = Object.assign({}, thing, real), asked = {}, about = {real:{}, shown:{}};
        for (const rule of rules.items.slice()) Object.assign(asked, guard(key, () => rule.run(next)) || {});
        for (const f of fields) if (f in asked && asked[f] !== real[f] && real[f] !== undefined) { about.real[f] = real[f]; about.shown[f] = asked[f]; }
        if (Object.keys(about.shown).length) { if (JSON.stringify(saved[thing.id]) !== JSON.stringify(about)) { saved[thing.id] = about; save(); } } else if (saved[thing.id]) { delete saved[thing.id]; save(); }
        const shown = Object.assign({}, real, about.shown);
        return fields.some(f => shown[f] !== undefined && shown[f] !== thing[f]) ? shown : null;
    };
    const apply = things => things.forEach(thing => { const shown = thing && thing.id ? change(thing, valueOf(thing)) : null; const text = shown && JSON.stringify(shown), last = text && told.get(thing.id);
        // Discord takes these over a moment later: until then the old value is still read, and asking once is enough.
        if (!text || last && last.text === text && Date.now() - last.at < 15000) return; told.set(thing.id, {text, at:Date.now()}); tell(thing, shown); });
    return {rules, saved, apply,
        // Something that comes from Discord carries the real values.
        incoming(thing) { if (!thing || !thing.id || !rules.items.length) return; const real = {}; fields.forEach(f => { real[f] = thing[f]; }); const shown = change(thing, real); if (shown) fields.forEach(f => { if (shown[f] !== undefined) thing[f] = shown[f]; }); },
        // Saving a change made on Discord's own page must not make a shown value the real one.
        outgoing(id, body) { const known = saved[id]; let changed = false; if (known && body) for (const f of Object.keys(known.shown)) if (body[f] === known.shown[f]) { body[f] = known.real[f]; changed = true; } return changed; },
        restore: async load => { const ids = Object.keys(saved); if (ids.length) apply((await Promise.all(ids.map(load))).filter(Boolean)); }};
}
const flat = guild => guild ? Object.assign({}, guild.properties, {id:guild.id || guild.properties.id, whole:guild}) : null;
const channelLook = lookalikes("channelsReal", "channels", ["name", "rate_limit_per_user"], (c, shown) => { if (phoenix.gateway.channelUpdate) phoenix.enqueue(phoenix.gateway.channelUpdate, Object.assign({permission_overwrites:[]}, c, shown)); });
const serverLook = lookalikes("serversReal", "guilds", ["name"], (g, shown) => { const {whole, ...own} = g; if (phoenix.gateway.guildUpdate) phoenix.enqueue(phoenix.gateway.guildUpdate, Object.assign(own, shown, {roles:whole.roles || [], emojis:whole.emojis || [], stickers:whole.stickers || []})); });
const lookedAt = {guild:null, channel:null};
// The server whose channels are on screen, and everything that was changed before.
const relook = whole => after("names", (async () => {
    const {guildId, channelId} = here();
    if (channelLook.rules.items.length && guildId) channelLook.apply(await cached.channels(guildId)); else if (channelLook.rules.items.length && channelId) channelLook.apply([await cached.channel(channelId)]);
    if (serverLook.rules.items.length) serverLook.apply((await cached.guilds()).map(flat));
    if (whole) { await channelLook.restore(cached.channel); await serverLook.restore(async id => flat(await cached.guild(id))); }
})());
let looking = false;
const lookAgain = () => { if (!looking) { looking = true; later(() => { looking = false; relook(true); }, 30); } };
let watchingPlace = false;
function lookRule(look, run) {
    look.rules.add({run});
    lookAgain(); track(lookAgain);
    if (watchingPlace) return;
    watchingPlace = true;
    after("names", (async () => { while (channelLook.rules.items.length) { await phoenix.sleep(700); const now = here(); if (now.guildId !== lookedAt.guild || now.channelId !== lookedAt.channel) { lookedAt.guild = now.guildId; lookedAt.channel = now.channelId; relook(false); } } watchingPlace = false; })());
}
for (const event of ["channelUpdate", "channelCreate"]) gateway(event, {before:c => channelLook.incoming(c)});
gateway("guildUpdate", {before:g => serverLook.incoming(g)});
gateway("guildCreate", {before(g) { (g && g.channels || []).forEach(c => channelLook.incoming(c)); if (g && g.properties) serverLook.incoming(g.properties); }});
phoenix.discord.onRequest({method:"PATCH", pathPrefix:"/channels/"}, asked => { const id = /^\/channels\/(\d+)$/.exec(asked.path), body = id && asked.json(); return id && channelLook.outgoing(id[1], body) ? {body} : undefined; });
phoenix.discord.onRequest({method:"PATCH", pathPrefix:"/guilds/"}, asked => { const id = /^\/guilds\/(\d+)$/.exec(asked.path), body = id && asked.json(); return id && serverLook.outgoing(id[1], body) ? {body} : undefined; });
// Switched off in the other client: the real names come back here too.
if (Object.keys(channelLook.saved).length || Object.keys(serverLook.saved).length) later(() => relook(true), 1500);

feature("cleanChannels", {start() { lookRule(channelLook, c => c.guild_id ? {name:cleanFormat(c, c.name)} : null); }});

// ---- Slowmode ----
const slow = {free:new Map(), sent:new Map(), tail:new Map()};
const slowSeconds = id => { const known = channelLook.saved[id]; return known && known.real.rate_limit_per_user || 0; };
const slowLeft = id => { const seconds = slow.free.get(id) ? 0 : slowSeconds(id); return seconds ? Math.max(0, (slow.sent.get(id) || 0) + seconds * 1000 - Date.now()) : 0; };
feature("bypassSlowmode", {live:true, part:"A queued message goes out as text: files wait for you, and a reply becomes a plain message", start() {
    lookRule(channelLook, c => c.rate_limit_per_user ? {rate_limit_per_user:0} : null);
    // Whoever may manage a channel or its messages has no slowmode there.
    inChat((shown, channel, guild) => { if (guild && !slow.free.has(channel)) after("slowmode", permissionsIn(guild, me(), channel).then(mask => { const all = mask && mask.mask !== undefined ? mask.mask : mask; if (typeof all === "bigint") slow.free.set(channel, can(all, "MANAGE_CHANNELS") || can(all, "MANAGE_MESSAGES")); })); return null; });
    gateway("messageCreate", {after(m) { if (m.author && m.author.id === me()) slow.sent.set(m.channel_id, Date.now()); }});
    track(phoenix.messages.onSend((text, ctx) => {
        const channel = ctx.channelId || here().channelId, now = Date.now(), wait = Math.max(slowLeft(channel), (slow.tail.get(channel) || 0) - now);
        if (!read("bypassSlowmodeQueue") || wait <= 300 || !text.trim() || uploads.has(channel)) return undefined;
        const due = now + wait + 250;
        slow.tail.set(channel, due + slowSeconds(channel) * 1000);
        ui.toast(tr("Queued · sending in {s}s", {s:((due - now) / 1000).toFixed(1)}));
        doing("slowmode", async () => { while (Date.now() < due) await phoenix.sleep(Math.min(due - Date.now(), 3600000) + 1); try { await sendMessage(channel, outgoing(text, channel)); } catch (err) { copy(text, "Couldn't send a queued message. It's copied."); throw err; } });
        return false;
    }));
}});

// ---- A server's own look on this phone ----
const serverEdits = () => { const saved = read("serverEdits"); return saved && typeof saved === "object" ? saved : {}; };
const iconCovers = new Map();
function coverIcon(at, id) {
    const old = iconCovers.get(at), uri = running.has("serverEdit") && (serverEdits()[id] || {}).i;
    if (old) { iconCovers.delete(at); guard("icon", old); }
    if (uri && pictureLink(uri) === undefined) iconCovers.set(at, ui.mount(at, node("image", {uri, position:"absolute", top:6, left:12, width:48, height:48, scale:"cover", radius:12, pointerEvents:"none", accessibilityId:"bettercord-server-icon"})));
}
const SERVER_NODE = "navigation.server:", drawIcons = () => ui.find({prefix:SERVER_NODE}).forEach(at => { const id = String((nodeOf(at) || {}).accessibilityId || "").slice(SERVER_NODE.length); if (/^\d+$/.test(id)) coverIcon(at, id); });
function editServer(id, edit) {
    const all = Object.assign({}, serverEdits()), next = Object.assign({}, all[id], edit);
    Object.keys(next).forEach(k => { if (!next[k]) delete next[k]; });
    if (Object.keys(next).length) all[id] = next; else delete all[id];
    setSetting("serverEdits", all); lookAgain(); drawIcons(); redraw();
}
function openServerEdit(guild) {
    const id = guild.id || guild.properties.id, real = () => (serverLook.saved[id] || {real:{}}).real.name || guildName(guild), now = () => serverEdits()[id] || {};
    openPage(real(), () => [section("", [
        row({id:"server-name", title:tr("Name"), value:now().n || real(), arrow:true, press:() => askText({id:"server-name", title:tr("Name"), value:now().n || "", placeholder:real(), save(text) { editServer(id, {n:text.replace(/\s+/g, " ").trim().slice(0, 100)}); }})}),
        row({id:"server-icon", title:tr("Icon"), value:now().i || tr("None"), arrow:true, press:() => askText({id:"server-icon", title:tr("Icon"), about:tr("A picture's https:// link. Leave it empty to remove this one."), placeholder:"https://", value:now().i || "", save(text) { const link = text.trim(), wrong = link && pictureLink(link); if (wrong) return wrong; editServer(id, {i:link}); return undefined; }})}),
        now().n || now().i ? row({id:"server-reset", title:tr("Reset"), danger:true, press:() => editServer(id, {n:"", i:""})}) : null], tr("Only this phone sees these."))]);
}
feature("serverEdit", {part:"Icons from a link; a picture from your phone comes from the classic client", actions:{async "Pick a server"() { const picked = await pickServer("Pick a server"); if (picked) openServerEdit(picked.guild); }}, start() {
    lookRule(serverLook, g => { const own = serverEdits()[g.id]; return own && own.n ? {name:own.n} : null; });
    serverTool({label:"Edit locally", icon:ICON("pencil"), order:5, run:openServerEdit});
    later(drawIcons);
    track(ui.onNode({prefix:SERVER_NODE}, n => later(() => { const id = String(n.accessibilityId || "").slice(SERVER_NODE.length); if (/^\d+$/.test(id) && serverEdits()[id]) coverIcon(n.id, id); }, 30)));
    track(() => { iconCovers.forEach(remove => guard("icon", remove)); iconCovers.clear(); });
}});

// ---- Pinned chats above the list ----
const pinnedDMs = () => String(read("pinDMsList") || "").split(",").filter(id => /^\d{15,21}$/.test(id));
function togglePinnedDM(id) { const all = pinnedDMs(), had = all.includes(id); setSetting("pinDMsList", (had ? all.filter(x => x !== id) : [id].concat(all)).slice(0, 50).join(",")); toast(had ? "Unpinned DM" : "Pinned DM to top"); }
async function pinnedPeople() {
    const chats_ = (await Promise.all(pinnedDMs().map(cached.channel))).filter(Boolean), people = await usersById(chats_.flatMap(c => c.recipient_ids || []));
    return chats_.map(c => { const users = (c.recipient_ids || []).map(id => people.get(id)).filter(Boolean); return {id:c.id, name:c.name || users.map(nameOf).join(", ") || c.id,
        icon:c.icon ? "https://cdn.discordapp.com/channel-icons/" + c.id + "/" + c.icon + ".png?size=128" : users[0] ? avatarUrl(users[0]).replace(".gif", ".png").replace("size=4096", "size=128") : "https://cdn.discordapp.com/embed/avatars/0.png"}; });
}
feature("pinDMs", {live:true, part:"A row of pinned chats above your messages", page:() => [pinnedDMs().length ? section("", [row({id:"pins-clear", title:tr("Clear all pins"), danger:true, press:() => setSetting("pinDMsList", "")})]) : null], start() {
    let strip = null, turn = 0;
    const clear = () => { if (strip) { guard("pins", strip.remove); strip = null; } };
    // The list's first row holds what Discord shows above the chats. It is gone while the list is scrolled down.
    const spot = () => { const one = ui.find({prefix:"dm.row:"})[0]; let around = one === undefined ? null : nodeOf(one); while (around && !around.on.includes("range")) around = nodeOf(around.parent); const first = around && around.children[0]; return first === undefined || first === null || insideOf(first, n => String(n.accessibilityId || "").startsWith("dm.row:") ? n : null, 2) ? null : first; };
    const draw = again => after("pins", (async () => {
        const mine = ++turn, at = spot();
        if (at === null || !pinnedDMs().length) { clear(); return; }
        if (strip && strip.at === at && !again) return;
        const people = await pinnedPeople();
        if (mine !== turn || !running.has("pinDMs") || spot() !== at) return;
        clear();
        if (people.length) strip = {at, remove:ui.mount(at, node("hscroll", {width:"fill", height:76, accessibilityId:"bettercord-pins"}, [node("view", {direction:"row", gap:10, padding:[16, 4, 16, 4], align:"start"}, people.map(p =>
            node("view", {direction:"column", width:56, align:"center", role:"button", accessibilityLabel:p.name, accessibilityId:"bettercord-pin:" + p.id}, [node("image", {uri:p.icon, width:44, height:44, radius:22, scale:"cover"}), small(ellipsis(p.name, 9), {maxLines:1, margin:[0, 4, 0, 0]})], () => jumpTo(null, p.id))))]), {before:"end"})};
    })());
    draw(true);
    track(ui.onNode({prefix:"dm.row:"}, () => soon()));
    track(ui.onEvent("range", () => soon()));
    let waiting = false;
    const soon = () => { if (!waiting) { waiting = true; later(() => { waiting = false; draw(false); }, 120); } };
    let last = read("pinDMsList");
    const seen = () => { if (read("pinDMsList") !== last) { last = read("pinDMsList"); draw(true); } };
    watchers.add(seen); track(() => watchers.delete(seen));
    const dm = c => c.type === 1 || c.type === 3;
    channelTool({label:"Pin DM to top", icon:ICON("pin"), order:2, visible:c => dm(c) && !pinnedDMs().includes(c.id), run:c => togglePinnedDM(c.id)});
    channelTool({label:"Unpin DM", icon:ICON("pin_upright_slash"), order:2, visible:c => dm(c) && pinnedDMs().includes(c.id), run:c => togglePinnedDM(c.id)});
    track(() => { turn++; clear(); });
}});

// ---- Who is typing, when Discord only says "several people" ----
feature("typingNames", {part:"In a line above the message box when more than three people type", start() {
    const line = aboveComposer("bettercord-typing"), rooms = new Map();
    const draw = () => {
        const room = rooms.get(here().channelId), now = Date.now();
        if (room) room.forEach((who, id) => { if (who.until < now) room.delete(id); });
        const names_ = room ? Array.from(room.values()).map(who => who.name) : [];
        line(names_.length > 3 ? tr("{names} are typing…", {names:names_.slice(0, 6).join(", ") + (names_.length > 6 ? " +" + (names_.length - 6) : "")}) : null);
    };
    gateway("typingStart", {after(e) {
        if (!e.user_id || e.user_id === me()) return;
        const room = rooms.get(e.channel_id) || new Map(), name = e.member && (e.member.nick || e.member.user && nameOf(e.member.user));
        rooms.set(e.channel_id, room);
        if (rooms.size > 30) rooms.delete(rooms.keys().next().value);
        const who = {name:name || e.user_id, until:Date.now() + 10000};
        room.set(e.user_id, who);
        if (name) draw(); else after("typing", cached.user(e.user_id).then(user => { if (user) who.name = nameOf(user); draw(); }));
        later(draw, 10100);
    }});
    gateway("messageCreate", {after(m) { const room = rooms.get(m.channel_id); if (room && m.author && room.delete(m.author.id)) draw(); }});
    inChat(() => { draw(); return null; });
}});

// ---- "Leaving Discord" and "This file may be dangerous" ----
// The first button of the box goes on. Boxes about links and files Discord knows to be harmful have other names and stay.
function skipBox(name, on) {
    track(ui.onNode({exact:"alert-scroll:" + name}, n => { if (on()) after("alert", (async () => {
        for (let tries = 0; tries < 12; tries++) {
            await phoenix.sleep(60);
            for (let around = nodeOf(n.id), up = 0; around && up < 5; around = nodeOf(around.parent), up++) { const go = insideOf(around.id, x => String(x.accessibilityId || "").startsWith("alert-action:") ? x : null, 7); if (go) { ui.dispatch(go.id, "press", {}); return; } }
        }
    })()); }));
}
feature("alwaysTrust", {live:true, start() { skipBox("masked-link", () => read("alwaysTrustLinks")); skipBox("dangerous-file", () => read("alwaysTrustFiles")); }});

// ---- Already so in Phoenix ----
feature("persistentDrafts", {skip:r => r.type === "note", part:"Phoenix keeps unsent messages by itself, also after a restart"});
feature("noAutoEmoji", {part:"Phoenix never changes what you type"});

// ---- Pictures as they were uploaded ----
const uncompressed = a => { const kind = String(a.content_type || ""); if (kind && !kind.startsWith("image/")) return; const own = fullImageUrl(a.url, a.width, a.height, read("fullImagesGifs")); if (own && a.proxy_url && a.proxy_url !== own) a.proxy_url = own; };
feature("fullImages", {live:true, part:"Pictures in messages, in the chat and opened; profile pictures and banners in the classic client", start() {
    onMessage(m => { if (read("fullImagesChat")) [m].concat((m.message_snapshots || []).map(s => s.message)).forEach(x => (x && x.attachments || []).forEach(uncompressed)); return true; });
}});

// Discord keeps favourite GIFs in a settings blob: only that part is read and written back.
const FAVOURITES = 2, IS_VIDEO = /\.(?:mp4|webm|mov)(?:[?#]|$)/i, IS_PICTURE = /\.(?:png|jpe?g|gif|webp|avif|heic|heif)(?:[?#]|$)/i;
const numberField = (id, n) => varint(id << 3).concat(varint(n));
async function favourite(url, src, width, height) {
    const now = await api("GET", "/users/@me/settings-proto/2"), old = fieldsOf(toBytes(now.settings)).find(f => f.id === FAVOURITES), parts = old ? fieldsOf(old.value) : [];
    const textOf_ = bytes => decodeURIComponent(escape(bytes.map(b => String.fromCharCode(b)).join(""))), entryOf = part => { const inner = fieldsOf(part.value), key = inner.find(f => f.id === 1), value = inner.find(f => f.id === 2); return {key:key ? textOf_(key.value) : "", value:value ? fieldsOf(value.value) : []}; };
    const all = parts.filter(f => f.id === 1).map(entryOf);
    if (all.some(e => e.key === url)) { toast("Already in your favorites"); return; }
    const order = all.reduce((top, e) => { const found = e.value.find(f => f.id === 5); return Math.max(top, found ? Number(found.value) : 0); }, 0) + 1;
    const about = numberField(1, IS_VIDEO.test(url) ? 2 : 1).concat(field(2, utf8(src)), numberField(3, Math.round(width) || 200), numberField(4, Math.round(height) || 200), numberField(5, order));
    await api("PATCH", "/users/@me/settings-proto/2", {settings:fromBytes(field(FAVOURITES, parts.flatMap(f => f.raw).concat(field(1, field(1, utf8(url)).concat(field(2, about))))))});
    toast("Added to your GIF favorites");
}
const pictureFiles = m => (m.attachments || []).filter(a => a.url).map(a => ({name:a.filename, url:a.url, src:a.proxy_url || a.url, width:a.width, height:a.height, size:a.size, type:a.content_type}))
    .concat((m.embeds || []).flatMap(e => [e.video, e.image, e.thumbnail].filter(x => x && x.url).slice(0, 1).map(x => ({name:e.title || x.url.split("/").pop().split("?")[0], url:x.url, src:x.proxy_url || x.url, width:x.width, height:x.height}))));
const pickMedia = async (title, all) => all.length > 1 ? (await pick(title, all.map(media => ({label:ellipsis(media.name || media.url, 60), media}))) || {}).media : all[0];
feature("favouriteAnything", {part:"In the message menu", start() {
    const usable = m => pictureFiles(m).filter(x => IS_VIDEO.test(x.url) || IS_PICTURE.test(x.url));
    messageAction({label:"Add to GIF favorites", icon:ICON("star"), order:40, visible:m => usable(m).length > 0, async run(m) { const media = await pickMedia("Add to GIF favorites", usable(m)); if (media) await favourite(media.url, media.src, media.width, media.height); }});
}});
const sizeText = bytes => bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + " MB" : Math.ceil(bytes / 1024) + " KB";
feature("betterMediaViewer", {live:true, part:"In the message menu; the full-screen viewer itself is Phoenix's own", start() {
    messageAction({label:"Media tools", icon:ICON("image"), order:41, visible:m => pictureFiles(m).length > 0, async run(m) {
        const media = await pickMedia("Media tools", pictureFiles(m)); if (!media) return;
        const picked = await pick(media.name || "Media tools", [{label:tr("Copy link"), run:() => copy(media.url)}, {label:tr("Open in browser"), run:() => openUrl(media.url)}, IS_PICTURE.test(media.url) ? {label:tr("Search this image"), run:() => searchImage(media.url)} : null,
            {label:tr("Details"), run:() => { infoPage(media.name || tr("Details"), () => [section("", [infoRow(tr("Name"), media.name), infoRow(tr("Size"), media.size ? sizeText(media.size) : ""), infoRow(tr("Dimensions"), media.width ? media.width + " × " + media.height : ""), infoRow(tr("Type"), media.type), infoRow(tr("Link"), media.url)])], () => [media.name, media.url].join("\n")); }}].filter(Boolean));
        if (picked) await picked.run();
    }});
}});
feature("disableStickerAutopreview", {part:"Discord's own animated stickers keep moving: they have no still picture", start() { onMessage(m => { (m.sticker_items || []).forEach(s => { if (s.format_type === 2 || s.format_type === 4) s.format_type = 1; }); return true; }); }});

// ---- Names instead of @unknown-user ----
const strangers = new Map();
async function stranger(id) {
    if (!strangers.has(id)) { strangers.set(id, cached.user(id).then(user => user || api("GET", "/users/" + id)).catch(err => { if (err.status === 404) return {id, username:"deleted_user", global_name:"Deleted User", avatar:null, discriminator:"0"}; strangers.delete(id); return null; })); if (strangers.size > 1000) strangers.delete(strangers.keys().next().value); }
    return strangers.get(id);
}
feature("validUser", {start() {
    const missing = m => { const known = new Set((m.mentions || []).map(u => u.id)), out = new Set(); [m.content].concat((m.embeds || []).flatMap(e => [e.description].concat((e.fields || []).map(f => f.value)))).forEach(text => { for (const found of String(text || "").matchAll(/<@!?(\d{17,20})>/g)) if (!known.has(found[1])) out.add(found[1]); }); return Array.from(out).slice(0, 10); };
    const queue = []; let busy = false;
    onMessage(m => {
        const ids = m.id && m.channel_id ? missing(m) : [];
        if (!ids.length) return true;
        queue.push({m, ids}); if (queue.length > 100) queue.shift();
        if (!busy) { busy = true; after("mentions", (async () => { await phoenix.sleep(400); while (queue.length) { const next = queue.shift(), users = []; for (const id of next.ids) { const user = await stranger(id); if (user) users.push(user); } if (users.length) phoenix.messages.updateLocal({id:next.m.id, channel_id:next.m.channel_id, mentions:(next.m.mentions || []).concat(users)}); } })().finally(() => { busy = false; })); }
        return true;
    }, 95);
}});

// ---- Tenor in Discord's GIF picker ----
const tenor = {cache:new Map(), ids:new Set()};
function tenorRequest(path, params) {
    let url = TENOR_API + path + "?key=" + TENOR_KEY + "&contentfilter=medium";
    for (const name of Object.keys(params)) if (params[name] !== undefined && params[name] !== null && params[name] !== "") url += "&" + name + "=" + encodeURIComponent(params[name]);
    const hit = tenor.cache.get(url);
    if (hit && hit.until > Date.now()) return hit.promise;
    const promise = phoenix.fetch(url).then(reply => { if (!reply.ok) throw new Error("Tenor " + reply.status); return reply.json(); }).catch(err => { tenor.cache.delete(url); throw err; });
    tenor.cache.set(url, {promise, until:Date.now() + 600000});
    if (tenor.cache.size > 80) tenor.cache.delete(tenor.cache.keys().next().value);
    return promise;
}
const queryOf = path => Object.fromEntries((path.split("?")[1] || "").split("&").filter(Boolean).map(part => { const at = part.indexOf("="), text = x => { try { return decodeURIComponent(x.replace(/\+/g, " ")); } catch (_) { return x; } }; return at < 0 ? [text(part), ""] : [text(part.slice(0, at)), text(part.slice(at + 1))]; }));
feature("tenorGifs", {live:true, start() {
    track(phoenix.discord.onResponse({method:"GET", pathPrefix:"/gifs/"}, reply => {
        const answer = tenorAnswer(reply.path.split("?")[0], queryOf(reply.path));
        if (!answer) return undefined;
        return answer.load().then(mine => { const only = answer.whole || read("tenorGifsSource") === "tenor", theirs = only || reply.status !== 200 ? null : reply.json(); return {body:answer.words ? tenorWords(mine, theirs, answer.limit) : answer.whole ? mine : tenorMix(mine, theirs, answer.limit)}; }).catch(err => { warn("Tenor", err); return undefined; });
    }));
    // Discord counts which of its own GIFs are picked; one from Tenor isn't its own.
    request({method:"POST", pathPrefix:"/gifs/select"}, asked => { const body = asked.json(); return body && tenor.ids.has(String(body.id)) ? false : undefined; });
}});

// ---- Audio files as voice messages ----
const KBPS = {ogg:64, opus:64, oga:64, mp3:160, m4a:128, aac:128, wav:1411, flac:900}, AUDIO = /\.(ogg|oga|opus|mp3|m4a|aac|wav|flac)$/i;
feature("voice", {part:"Sent as the file is: the length shown is worked out from its size", start() {
    const sizes = new Map();
    request({method:"POST", pathPrefix:"/channels/", pathSuffix:"/attachments"}, asked => { const body = asked.json(); (body && body.files || []).forEach(f => { sizes.set(f.filename, Number(f.file_size) || 0); if (sizes.size > 100) sizes.delete(sizes.keys().next().value); }); return undefined; });
    onOutgoing((body, {edit}) => {
        const all = body.attachments || [], file = all.length === 1 && !edit && !String(body.content || "").trim() ? all[0] : null, kind = file && AUDIO.exec(file.filename || "");
        if (!kind || file.waveform || !file.uploaded_filename) return true;
        const seconds = Math.min(1200, Math.max(1, (sizes.get(file.filename) || 160000) * 8 / 1000 / KBPS[kind[1].toLowerCase()]));
        file.duration_secs = Math.round(seconds * 10) / 10;
        file.waveform = fromBytes(Array.from({length:Math.min(256, Math.max(16, Math.round(seconds * 4)))}, (_, i) => Math.round(90 + 60 * Math.sin(i / 2.3) * Math.sin(i / 7.1))));
        body.flags = (body.flags || 0) | 8192;
        delete body.content;
        return true;
    }, 95);
}});

// ---- Rewards waiting to be claimed ----
const claimable = {count:0, at:0};
async function countRewards() { const all = await api("GET", "/quests/@me"); claimable.count = (all && all.quests || []).filter(q => q.user_status && q.user_status.completed_at && !q.user_status.claimed_at).length; claimable.at = Date.now(); redraw(); }
feature("questRewardsBadge", {part:"On Bettercord's page", start() {
    after("quests", countRewards()); every(1800000, countRewards);
    hubRows.add({title:"Quest rewards", icon:ICON("quests"), order:5, value:() => claimable.count ? tr("{n} to claim", {n:claimable.count}) : tr("None"), async run() { await countRewards(); ui.toast(claimable.count ? tr("{n} to claim", {n:claimable.count}) : tr("No rewards to claim.")); }});
}});

// ---- A menu of channel tools: the first few stay in it (70-servers.js) ----
feature("betterChannelMenu", {live:true});

// ---- A look at a server from outside ----
async function previewServer(text) {
    const target = guildLurkParse(text);
    if (!target) return tr("Paste a server ID or an invite link.");
    const id = target.id || await api("GET", "/invites/" + encodeURIComponent(target.code)).then(i => i && (i.guild && i.guild.id || i.guild_id)).catch(() => null);
    if (!id) return tr("This invite is invalid or has expired.");
    let g;
    try { g = await api("GET", "/guilds/" + id + "/preview"); } catch (err) { return err.status === 404 || err.status === 403 ? tr("This server doesn't allow previews.") : err.message; }
    setSetting("guildLurkIds", [id].concat(guildLurkList().filter(x => x !== id)).slice(0, GUILD_LURK_MAX).join(","));
    const names_ = all => (all || []).map(e => ":" + e.name + ":").join(" ");
    infoPage(g.name, () => [section("", [infoRow(tr("Description"), g.description), infoRow(tr("Members"), g.approximate_member_count), infoRow(tr("Online"), g.approximate_presence_count), infoRow("ID", g.id), infoRow(tr("Created"), dateText(snowflakeMs(g.id))), infoRow(tr("Features"), (g.features || []).join(", "))]),
        section(tr("Emojis") + " · " + (g.emojis || []).length, [infoRow(tr("Names"), names_(g.emojis).slice(0, 1500))]), section(tr("Stickers") + " · " + (g.stickers || []).length, [infoRow(tr("Names"), (g.stickers || []).map(s => s.name).join(", "))])], () => [g.name, g.id, g.description].filter(Boolean).join("\n"));
    return undefined;
}
const askPreview = () => askText({id:"lurk", title:tr("Preview a server"), placeholder:tr("Server ID or invite link"), button:tr("Preview"), save:previewServer});
feature("guildLurk", {live:true, part:"The server's own page. Reading its channels works in the classic client", page:() => [section("", [row({id:"lurk-open", title:tr("Preview a server"), icon:ICON("eye"), arrow:true, press:askPreview})]),
    guildLurkList().length ? section(tr("Previewed before"), guildLurkList().map(id => row({id:"lurk:" + id, title:id, arrow:true, press:() => doing("preview", async () => { const said = await previewServer(id); if (said) ui.toast(said); })}))) : null], start() { hubRows.add({title:"Preview a server", icon:ICON("eye"), order:35, run:askPreview}); }});
