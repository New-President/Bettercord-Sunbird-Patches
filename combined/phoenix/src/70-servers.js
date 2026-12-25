// ---- Tools for a server or a channel ----
// They show in the menu a held server or channel opens, and for any server under Tools on Bettercord's page.
const channelRows = list();
function serverTool(item) { serverRows.add(item); }
function channelTool(item) { channelRows.add(item); }
const usableTools = (rows, target) => rows.items.filter(t => !t.visible || guard(t.label, () => t.visible(target)) === true);
async function openServerTools(id, from) {
    const guild = await cached.guild(id);
    if (!guild) { toast("Discord hasn't loaded this server yet."); return; }
    const all = usableTools(serverRows, guild).slice(from || 0);
    if (!all.length) { toast("No server tools are on."); return; }
    const picked = await pick(guildName(guild), all.map(t => ({label:tr(t.label), icon:t.icon, danger:t.danger, t})));
    if (picked) await picked.t.run(guild);
}
async function openChannelTools(id, from) {
    const channel = await cached.channel(id);
    if (!channel) { toast("Discord hasn't loaded this channel yet."); return; }
    const all = usableTools(channelRows, channel).slice(from || 0);
    if (!all.length) { toast("No channel tools are on."); return; }
    const picked = await pick(await chatTitle(channel), all.map(t => ({label:tr(t.label), icon:t.icon, danger:t.danger, t})));
    if (picked) await picked.t.run(channel);
}
hubRows.add({title:"Server tools", icon:ICON("server"), order:10, async run() { const picked = await pickServer("Server tools"); if (picked) await openServerTools(picked.id); }});
hubRows.add({title:"Channel tools", icon:ICON("chat"), order:11, async run() { const picked = await pickChat("Channel tools"); if (picked) await openChannelTools(picked.id); }});

// Discord builds the menu of a held icon as a sheet. Which icon it was comes from the row that was held: a list says its
// number, and only keeps the rows near the screen, so the numbers of rows are learned while the list's top is there.
const held = {at:0, rows:new Map(), top:null};
const HELD = [["navigation.server:", "server"], ["dm.row:", "channel"], ["navigation.channel:", "channel"]];
const nodeOf = id => id === null || id === undefined ? null : ui.node(id);
const heldIn = n => { const id = String(n.accessibilityId || ""), found = HELD.find(([prefix]) => id.startsWith(prefix)); return found ? {kind:found[1], id:id.slice(found[0].length).replace(/\D.*$/, "")} : null; };
function insideOf(id, look, depth) {
    const n = nodeOf(id);
    if (!n) return null;
    const found = look(n);
    if (found || !depth) return found;
    for (const child of n.children) { const inner = insideOf(child, look, depth - 1); if (inner) return inner; }
    return null;
}
function learnRows(list_) {
    const kids = list_ && list_.children;
    if (!kids || !kids.length) return;
    const old = held.rows.get(list_.id) || new Map(), known = kids.findIndex(id => old.has(id)), first = known >= 0 ? old.get(kids[known]) - known : 0;
    held.rows.set(list_.id, new Map(kids.map((id, i) => [id, first + i])));
    if (held.rows.size > 12) held.rows.delete(held.rows.keys().next().value);
}
function heldTarget(id, payload) {
    const at = payload && typeof payload === "object" ? payload.index : undefined;
    if (typeof at === "number") { const list_ = nodeOf(id); learnRows(list_); const row_ = list_ && list_.children.find(child => held.rows.get(id).get(child) === at); return row_ === undefined ? null : insideOf(row_, heldIn, 5); }
    let n = nodeOf(id);
    for (let up = 0; n && up < 5; up++) { const found = heldIn(n); if (found) return found; n = nodeOf(n.parent); }
    return null;
}
let menuMount = null;
function menuRow(label, icon, press, danger, o) {
    return node("view", {direction:"row", width:"fill", minHeight:o && o.tall ? 56 : 44, align:"center", padding:[o && o.tall ? 16 : 14, 10, 14, 10], activeBackground:C.press, role:"button", accessibilityLabel:label, accessibilityId:"bettercord-menu:" + label},
        [node("image", {uri:icon, width:o && o.tall ? 24 : 20, height:o && o.tall ? 24 : 20, margin:[0, 0, o && o.tall ? 16 : 12, 0], tint:danger ? C.danger : C.title, scale:"fit"}), node("view", {flex:1, direction:"column", align:"stretch"}, [words(label, {fontSize:15, color:danger ? C.danger : C.title})])], press);
}
// Where rows go: into the small menu itself, or as one more group in the tall sheet.
const SHEET_ROWS = ["Copy Channel ID", "Mark As Read", "Mute Conversation", "Mute Channel", "Close DM", "Notification Settings", "Leave Group"];
function menuPlace() {
    const newest_ = names => names.flatMap(name => ui.find(name)).sort((x, y) => y - x)[0], small_ = newest_(["menu-row-0"]), tall = newest_(SHEET_ROWS);
    if (small_ === undefined && tall === undefined) return null;
    if (tall === undefined || small_ > tall) return {parent:nodeOf(small_).parent};
    const group = nodeOf(nodeOf(tall).parent), all = group && nodeOf(group.parent);
    return all ? {parent:all.id, group:true} : null;
}
// The menu itself: a tall one is a sheet, which its rows name; a small one hangs from the icon that was held.
function menuRoot(id) {
    let n = nodeOf(id);
    if (n && typeof n.sheet === "number") return n.sheet;
    while (n) { const above = nodeOf(n.parent); if (above && heldIn(above)) return n.id; n = above; }
    return null;
}
async function growMenu(target) {
    const rows = target.kind === "server" ? serverRows : channelRows, thing = rows.items.length ? target.kind === "server" ? await cached.guild(target.id) : await cached.channel(target.id) : null;
    if (!thing) return;
    let place = null;
    for (let tries = 0; tries < 15 && !place; tries++) { await phoenix.sleep(80); if (held.at !== target.at) return; place = menuPlace(); }
    const tools = usableTools(rows, thing);
    if (!place || !tools.length) return;
    // Better server menu and better channel menu keep the first few in the menu; without them one row opens them all.
    const folds = target.kind === "server" ? "betterServerMenu" : "betterChannelMenu", pins = enabled(folds) ? Math.min(Number(read(folds + "PinCount")) || 0, tools.length) : tools.length <= 2 ? tools.length : 0;
    if (menuMount) { guard("menu", menuMount); menuMount = null; }
    // Discord's own menu goes away first, as it does for its own rows.
    const then = run => () => doing("tools", async () => { const menu = menuRoot(place.parent); if (menu !== null) { ui.dispatch(menu, "dismiss", {}); await phoenix.sleep(300); } await run(); });
    const children = tools.slice(0, pins).map(t => menuRow(tr(t.label), t.icon || ICON("wrench"), then(() => t.run(thing)), t.danger, {tall:place.group}));
    if (tools.length > pins) children.push(menuRow(tr(target.kind === "server" ? "Bettercord Server Tools" : "Bettercord Tools"), ICON("widgets"), then(() => target.kind === "server" ? openServerTools(target.id, pins) : openChannelTools(target.id, pins)), false, {tall:place.group}));
    menuMount = ui.mount(place.parent, column(children, Object.assign({accessibilityId:"bettercord-menu"}, place.group ? {background:C.row, radius:12, clip:true} : null)), {before:place.group ? "start" : "end"});
}
for (const event of ["rowLongPress", "longPress"]) guard("held menu", () => ui.onEvent(event, e => {
    if (!serverRows.items.length && !channelRows.items.length) return;
    const found = guard("held menu", () => heldTarget(e.node, e.payload));
    if (!found || !found.id) return;
    found.at = held.at = Date.now();
    after("held menu", growMenu(found));
}));
guard("held menu", () => ui.onEvent("range", e => {
    const list_ = ui.node(e.node);
    if (!list_ || !list_.children.length || held.top === list_.children[0] + ":" + list_.children.length || list_.on && !list_.on.includes("rowLongPress")) return;
    held.top = list_.children[0] + ":" + list_.children.length;
    learnRows(list_);
}));

// ---- Voice: who is in which channel ----
const voice = {channels:new Map(), seen:list(), mine:null};
function takeVoice(state, guild, quiet) {
    if (!state || !state.user_id) return;
    const was = voice.channels.get(state.user_id), now = state.channel_id ? {channel:state.channel_id, guild:state.guild_id || guild || null, member:state.member, video:!!(state.self_video || state.self_stream)} : null;
    if (was && !now && state.guild_id && was.guild && was.guild !== state.guild_id) return;
    if (now) voice.channels.set(state.user_id, now); else voice.channels.delete(state.user_id);
    const own = state.user_id === me();
    if (own) voice.mine = now;
    if ((was && was.channel) !== (now && now.channel) || own) voice.seen.items.slice().forEach(item => guard("voice", () => item.run({user:state.user_id, own, was, now, quiet, member:state.member})));
}
gateway("voiceStateUpdate", {after:state => takeVoice(state, null, false)});
gateway("voiceStateUpdateBatch", {after:event => (Array.isArray(event) ? event : event && (event.voice_states || event.states || event.updates) || []).forEach(state => takeVoice(state, event && event.guild_id, true))});
gateway("ready", {after:event => (event && event.guilds || []).forEach(g => (g.voice_states || []).forEach(state => takeVoice(state, g.id, true)))});
gateway("readySupplemental", {after:event => (event && event.guilds || []).forEach(g => (g.voice_states || []).forEach(state => takeVoice(state, g.id, true)))});
gateway("guildCreate", {after:g => (g && g.voice_states || []).forEach(state => takeVoice(state, g.id, true))});
const inMyCall = channel => !!voice.mine && voice.mine.channel === channel;

const voiceLog = [];
feature("voiceLogger", {live:true, skip:r => r.type === "info", page() { return [section(tr("Voice Activity Log ({n})", {n:voiceLog.length}), voiceLog.slice().reverse().map((e, i) => row({id:"voicelog" + i, title:e.text, hint:clock(e.at, false, true)})), voiceLog.length ? undefined : tr("No voice activity recorded yet"))]; }, start() {
    voice.seen.add({async run(e) {
        if (e.own || e.quiet || !voice.mine) return;
        const joined = e.now && inMyCall(e.now.channel) && !(e.was && inMyCall(e.was.channel)), left = e.was && inMyCall(e.was.channel) && !(e.now && inMyCall(e.now.channel));
        if (!joined && !left) return;
        const user = e.member && e.member.user || await cached.user(e.user), name = e.member && e.member.nick || nameOf(user), to = left && e.now ? await cached.channel(e.now.channel) : null;
        const text = tr(joined ? "{name} joined" : to ? "{name} moved to {channel}" : "{name} left", {name, channel:to ? to.name : ""});
        voiceLog.push({text, at:Date.now()}); voiceLog.splice(0, Math.max(0, voiceLog.length - 50));
        if (read("voiceLoggerToast")) ui.toast(text);
        redraw();
    }});
}});

const awake = {on:false};
function keepAwake(on) { if (awake.on !== on && (on ? call("ScreenWakeLock.request", {key:"bettercord"}) : call("ScreenWakeLock.release", {key:"bettercord"}))) awake.on = on; }
feature("keepScreenAwake", {live:true, skip:r => r.type === "note" && /^Idle/.test(r.text || ""), start() {
    const check = () => keepAwake(!!voice.mine && (!!read("keepScreenAwakeVoice") || !!read("keepScreenAwakeVideo") && Array.from(voice.channels.values()).some(v => v.channel === voice.mine.channel && v.video)));
    voice.seen.add({run:check}); check();
    track(() => keepAwake(false));
}});

const pulse = async times => { for (let i = 0; i < times; i++) { if (i) await phoenix.sleep(140); buzz("impactHeavy"); } };
feature("callVibration", {live:true, actions:{"Test vibration pattern":() => pulse(2)}, start() {
    voice.seen.add({run(e) {
        if (e.quiet) return;
        if (e.own) { const was = !!e.was, now = !!e.now; if (!was && now && read("callVibrationConnect")) after("vibration", pulse(2)); if (was && !now && read("callVibrationDisconnect")) after("vibration", pulse(1)); return; }
        if (read("callVibrationJoinEmpty") && e.now && inMyCall(e.now.channel) && !(e.was && inMyCall(e.was.channel)) && Array.from(voice.channels.values()).filter(v => v.channel === voice.mine.channel).length === 2) after("vibration", pulse(2));
    }});
}});

feature("autoMuteNewGuilds", {live:true, skip:r => r.type === "note" && /^0 /.test(r.text || ""), start() {
    const known = new Set();
    let ready = false;
    after("servers", cached.guilds().then(all => { all.forEach(g => known.add(g.id || g.properties.id)); ready = true; }));
    gateway("guildCreate", {after(g) {
        const id = g.id, joined = Date.parse(g.joined_at || "") || g.joined_at_ms || 0;
        if (!ready || g.unavailable || known.has(id)) return;
        known.add(id);
        if (!joined || Date.now() - joined > 120000) return;
        const wanted = {};
        if (read("autoMuteNewGuildsMute")) { wanted.muted = true; wanted.mute_config = {selected_time_window:-1, end_time:null}; }
        if (read("autoMuteNewGuildsEveryone")) wanted.suppress_everyone = true;
        if (read("autoMuteNewGuildsRoles")) wanted.suppress_roles = true;
        if (read("autoMuteNewGuildsPush")) wanted.mobile_push = false;
        if (read("autoMuteNewGuildsEvents")) wanted.mute_scheduled_events = true;
        if (read("autoMuteNewGuildsHideMuted")) wanted.hide_muted_channels = true;
        if (Object.keys(wanted).length) after("mute the new server", api("PATCH", "/users/@me/guilds/settings", {guilds:{[id]:wanted}}).then(() => ui.toast(tr("{name} muted", {name:guildName(g)}))));
    }});
}});

// ---- Getting around ----
const chatNames = new Map();
async function nameChats(ids) { if (ids.every(id => chatNames.has(id))) return; (await chats()).forEach(c => chatNames.set(c.id, c)); ids.forEach(id => { if (!chatNames.has(id)) chatNames.set(id, {id, name:id, place:"", guild:null}); }); redraw(); }
const chatRow = (id, o) => { const c = chatNames.get(id) || {name:id, place:"", guild:null}; return row(Object.assign({id:"chat:" + id, title:(c.guild ? "#" : "") + c.name, hint:c.place, press:() => jumpTo(c.guild, id)}, o)); };
let visited = (store.get("visited") || []).filter(v => v && v.id);
const recentPage = () => { after("names", nameChats(visited.map(v => v.id))); const text = inputText("recent").toLowerCase().trim(), shown = visited.filter(v => { const c = chatNames.get(v.id); return !text || c && (c.name + " " + c.place).toLowerCase().includes(text); });
    return [input({id:"recent", placeholder:tr("Filter recent channels & DMs..."), search:true, live:redraw}), section(tr("Recent channels & DMs ({n})", {n:visited.length}), shown.map(v => chatRow(v.id)), shown.length ? undefined : tr("No recent chats recorded yet"))]; };
const openRecent = () => { forgetInput("recent"); openPage(tr("Recent chats"), recentPage); };
feature("recentChannels", {live:true, skip:() => true, page:recentPage, start() {
    let last = null;
    every(1500, () => { const now = here().channelId; if (!now || now === last) return; last = now; visited = [{id:now, at:Date.now()}].concat(visited.filter(v => v.id !== now)).slice(0, 20); store.set("visited", visited); });
    hubRows.add({title:"Recent channels & DMs", icon:ICON("clock"), order:1, run:openRecent});
    channelTool({label:"Jump to previous chat", icon:ICON("arrow_large_left"), order:5, async run(channel) { const to = visited.find(v => v.id !== channel.id && v.id !== here().channelId); if (!to) { toast("No recent chats recorded yet"); return; } await nameChats([to.id]); jumpTo(chatNames.get(to.id).guild, to.id); }});
}});

const favorites = () => String(read("favoriteChannelsList") || "").split(",").map(s => s.trim()).filter(s => /^\d{15,21}$/.test(s)).slice(0, 50);
function toggleFavorite(id) { const all = favorites(), had = all.includes(id); setSetting("favoriteChannelsList", (had ? all.filter(x => x !== id) : [id].concat(all)).slice(0, 50).join(",")); toast(had ? "Removed from Favorite Channels" : "Pinned to Favorite Channels"); }
const addFavorite = async () => { const picked = await pickChat("Pin a channel or DM", c => !favorites().includes(c.id)); if (picked) toggleFavorite(picked.id); };
const favoritesPage = () => { const all = favorites(); after("names", nameChats(all)); return [section(tr("Pinned channels ({n})", {n:all.length}), all.map(id => chatRow(id)), all.length ? undefined : tr("No favorite channels yet")),
    all.length ? section("", [row({id:"unpin", title:tr("Unpin a channel"), danger:true, press:() => doing("unpin", async () => { const picked = await pick("Unpin a channel", all.map(id => ({label:(chatNames.get(id) || {name:id}).name, id}))); if (picked) toggleFavorite(picked.id); })})]) : null]; };
feature("favoriteChannels", {live:true, actions:{"Pin a DM or channel...":addFavorite}, skip:r => r.type === "info", page:favoritesPage, start() {
    hubRows.add({title:"Favorite channels", icon:ICON("star"), order:2, run:() => openPage(tr("Favorite channels"), () => favoritesPage().concat(button(tr("Pin a DM or channel..."), () => doing("pin", addFavorite))))});
    channelTool({label:"Pin or unpin as favorite", icon:ICON("star"), order:10, run:channel => toggleFavorite(channel.id)});
}});

const inbox = {rows:null, loading:false};
const newer = (a, b) => a.length !== b.length ? a.length > b.length : a > b;
async function loadInbox() {
    if (inbox.loading) return;
    inbox.loading = true;
    try {
        const [all, reads, muted, mentions] = await Promise.all([chats(), sql("SELECT CAST(k AS TEXT) AS k, CAST(v AS TEXT) AS v FROM read_states"), jsonRows("SELECT CAST(v AS TEXT) AS v FROM user_guild_settings"), api("GET", "/users/@me/mentions?limit=50&roles=true&everyone=true").catch(() => [])]);
        const acked = new Map(reads.map(r => [String(r.k).split(":").pop().replace(/^0+/, ""), safeJsonParse(r.v, {})]));
        const quiet = new Set(muted.filter(s => s.muted).map(s => s.guild_id)), quietChannels = new Set(muted.flatMap(s => (s.channel_overrides || []).filter(o => o.muted).map(o => o.channel_id)));
        const pinged = new Map();
        (Array.isArray(mentions) ? mentions : []).forEach(m => { const state = acked.get(m.channel_id); if (!state || newer(m.id, String(state.ack_message_id || "0"))) pinged.set(m.channel_id, (pinged.get(m.channel_id) || 0) + 1); });
        inbox.rows = all.filter(c => { const state = acked.get(c.id); if (!state || c.type === 2 || c.type === 13) return false; const last = newer(String(state.last_message_id || "0"), c.last) ? String(state.last_message_id) : c.last; return newer(last, String(state.ack_message_id || "0")) && (pinged.has(c.id) || !quiet.has(c.guild) && !quietChannels.has(c.id)); })
            .map(c => Object.assign(c, {pings:c.guild ? pinged.get(c.id) || 0 : Math.max(1, pinged.get(c.id) || 0)})).sort((a, b) => b.pings - a.pings || newest(b, a));
        inbox.rows.forEach(c => chatNames.set(c.id, c));
    } finally { inbox.loading = false; }
    redraw();
}
let onlyPings = false;
const inboxPage = () => {
    if (!inbox.rows) after("inbox", loadInbox());
    const text = inputText("inbox").toLowerCase().trim(), rows = (inbox.rows || []).filter(c => (!onlyPings || c.pings) && (!text || (c.name + " " + c.place).toLowerCase().includes(text)));
    return [input({id:"inbox", placeholder:tr("Filter unread channels or servers"), search:true, live:redraw}),
        section("", [switchRow({id:"only-pings", title:tr("Mentions only"), hint:tr("Hide channels without @mentions"), on:onlyPings, toggle:() => { onlyPings = !onlyPings; redraw(); }}), row({id:"inbox-again", title:tr("Refresh inbox"), icon:ICON("refresh"), press:() => { inbox.rows = null; redraw(); }})]),
        section(tr("Unread channels ({n})", {n:rows.length}), rows.slice(0, 100).map(c => chatRow(c.id, {value:c.pings ? "@" + c.pings : undefined})), rows.length ? undefined : tr(inbox.rows ? "All caught up" : "Loading"))];
};
feature("unreadJump", {live:true, skip:() => true, page:inboxPage, start() { hubRows.add({title:"Unread & mentions inbox", icon:ICON("inbox"), order:3, run:() => { inbox.rows = null; forgetInput("inbox"); openPage(tr("Unread & mentions inbox"), inboxPage); }}); }});

async function markRead(filter) {
    const [rows, reads] = await Promise.all([jsonRows("SELECT CAST(v AS TEXT) AS v FROM channels"), sql("SELECT CAST(k AS TEXT) AS k, CAST(v AS TEXT) AS v FROM read_states")]);
    const acked = new Map(reads.map(r => [String(r.k).split(":").pop().replace(/^0+/, ""), safeJsonParse(r.v, {})]));
    const all = rows.filter(filter).map(c => { const state = acked.get(c.id) || {}, last = newer(String(state.last_message_id || "0"), String(c.last_message_id || "0")) ? state.last_message_id : c.last_message_id; return {channel_id:c.id, message_id:last, read_state_type:0, seen:String(state.ack_message_id || "0")}; })
        .filter(c => c.message_id && newer(String(c.message_id), c.seen)).map(({channel_id, message_id, read_state_type}) => ({channel_id, message_id, read_state_type}));
    for (let i = 0; i < all.length; i += 100) { if (i) await phoenix.sleep(1000); await apiPatiently("POST", "/read-states/ack-bulk", {read_states:all.slice(i, i + 100)}); }
    ui.toast(all.length ? tr("Marked {n} chats as read", {n:all.length}) : tr("All caught up"));
}
const isDM = c => c.type === 1 || c.type === 3;
const READ_MODES = {guilds:c => !isDM(c), dms:isDM, both:() => true};
feature("readAll", {live:true, start() {
    const run = () => doing("read all", () => markRead(READ_MODES[read("readAllMode")] || READ_MODES.guilds));
    barButton({icon:ICON("double_checkmark"), label:"Read all", order:10, run});
    hubRows.add({title:"Mark everything as read", icon:ICON("double_checkmark"), order:4, async run() { const picked = await pick("Mark as read", [["guilds", "Servers"], ["dms", "Direct messages"], ["both", "Servers and DMs"]].map(([v, label]) => ({label:tr(label), v}))); if (picked) await markRead(READ_MODES[picked.v]); }});
    serverTool({label:"Mark server as read", icon:ICON("double_checkmark"), order:2, run:g => markRead(c => c.guild_id === (g.id || g.properties.id))});
}});

// ---- Servers ----
function showPermissions(title, mask) {
    const all = Object.keys(PERMISSIONS), yes = all.filter(name => can(mask, name)), no = all.filter(name => !yes.includes(name));
    infoPage(title, () => [section(tr("Allowed ({n})", {n:yes.length}), yes.map(name => row({id:"yes" + name, title:permissionName(name)}))), section(tr("Not allowed ({n})", {n:no.length}), no.map(name => row({id:"no" + name, title:permissionName(name), off:true})))], () => yes.map(permissionName).join("\n"));
}
feature("permissionsViewer", {start() {
    profileButton({label:"Permissions", order:21, visible:() => !!here().guildId, async run(u) {
        const at = here(), guild = await cached.guild(at.guildId), p = await profileOf(u.id).catch(() => null), member = await cached.member(at.guildId, u.id) || p && p.guild_member, channel = at.channelId ? await cached.channel(at.channelId) : null;
        const where = channel ? await pick("Permissions", [{label:guildName(guild)}, {label:"#" + channel.name, channel}]) : {};
        if (guild && where) showPermissions(nameOf(u), permissionMask(guild, member, u.id, where.channel));
    }});
    serverTool({label:"My permissions", icon:ICON("shield"), order:20, async run(g) { const id = g.id || g.properties.id; showPermissions(guildName(g), permissionMask(g, await cached.member(id, me()), me())); }});
    channelTool({label:"My permissions here", icon:ICON("shield"), order:20, visible:c => !!c.guild_id, async run(c) { showPermissions("#" + c.name, await permissionsIn(c.guild_id, me(), c.id)); }});
}});

const countsOf = id => api("GET", "/guilds/" + id + "?with_counts=true");
feature("memberCount", {part:"Under Server tools, asked from Discord when you open it", start() { serverTool({label:"Members & online", icon:ICON("group"), order:1, async run(g) { const c = await countsOf(g.id || g.properties.id); ui.notify({title:guildName(g), body:tr("{online} online · {all} members", {online:c.approximate_presence_count, all:c.approximate_member_count}), icon:ICON("group"), durationMs:6000}); }}); }});

const isVoice = c => c.type === 2 || c.type === 13;
async function editVoiceStatus(channel) {
    askText({id:"vcstatus:" + channel.id, title:tr("Voice channel status"), about:"#" + channel.name + ". " + tr("Leave it empty to clear it."), value:channel.status || "", async save(text) { try { await api("PUT", "/channels/" + channel.id + "/voice-status", {status:text.trim().slice(0, 500)}); toast(text.trim() ? "Status set" : "Status cleared"); return undefined; } catch (err) { return err.message; } }});
}
feature("voiceChannelStatus", {start() {
    channelTool({label:"Voice channel status", icon:ICON("voice_normal"), order:15, visible:isVoice, run:editVoiceStatus});
    serverTool({label:"Voice channel status", icon:ICON("voice_normal"), order:25, async run(g) { const picked = await pickChat("Voice channel status", c => c.guild === (g.id || g.properties.id) && isVoice(c)); if (picked) await editVoiceStatus(picked.chat.channel); }});
}});

const VERIFICATION = ["None", "Low", "Medium", "High", "Highest"];
feature("serverInfo", {live:true, start() {
    serverTool({label:"Server info", icon:ICON("circle_information"), order:0, async run(g) {
        const p = g.properties || g, id = g.id || p.id, state = {counts:null, friends:null}, channels = await cached.channels(id), owner = await cached.user(p.owner_id);
        const rows = () => [["ID", id], [tr("Owner"), owner ? nameOf(owner) : p.owner_id], [tr("Created"), withAge(snowflakeMs(id), true)], [tr("You joined"), g.joined_at_ms || g.joined_at ? withAge(g.joined_at_ms || Date.parse(g.joined_at), true) : ""],
            [tr("Members"), state.counts ? tr("{online} online · {all} members", {online:state.counts.approximate_presence_count, all:state.counts.approximate_member_count}) : g.member_count], [tr("Boosts"), (p.premium_subscription_count || g.premium_subscription_count || 0) + " · " + tr("Level {n}", {n:p.premium_tier || 0})],
            [tr("Channels"), channels.length], [tr("Roles"), (g.roles || []).length], [tr("Emojis"), (g.emojis || []).length], [tr("Stickers"), (g.stickers || []).length], [tr("Verification"), tr(VERIFICATION[p.verification_level] || "None")], [tr("Vanity link"), p.vanity_url_code ? "discord.gg/" + p.vanity_url_code : ""], [tr("Description"), p.description]].filter(([, v]) => v !== undefined && v !== null && v !== "");
        infoPage(guildName(g), () => [section("", rows().map(([title, value]) => infoRow(title, value))), read("serverInfoFriends") ? section(tr("Friends here"), (state.friends || []).map(u => row({id:"friend:" + u.id, title:nameOf(u), hint:"@" + u.username})), state.friends ? state.friends.length ? tr("From the members Discord has loaded.") : tr("None among the members Discord has loaded.") : tr("Loading")) : null], () => rows().map(([title, value]) => title + ": " + value).join("\n"));
        after("counts", countsOf(id).then(c => { state.counts = c; redraw(); }));
        if (read("serverInfoFriends")) after("friends", (async () => { const ids = (await cached.relationships()).filter(r => r.type === 1).map(r => r.user_id || r.id), found = new Set(); for (const r of await sql("SELECT CAST(k AS TEXT) AS k FROM members WHERE k LIKE ?", wide(id) + ":%")) found.add(String(r.k).split(":")[1].replace(/^0+/, "")); state.friends = Array.from((await usersById(ids.filter(x => found.has(x)))).values()); redraw(); })());
    }});
}});

feature("pauseInvites", {start() {
    const paused = g => ((g.properties || g).features || g.features || []).includes("INVITES_DISABLED");
    serverTool({label:"Pause or resume invites", icon:ICON("pause"), order:35, async run(g) {
        const id = g.id || g.properties.id, mask = permissionMask(g, await cached.member(id, me()), me());
        if (!can(mask, "MANAGE_GUILD")) { toast("You need the Manage Server permission."); return; }
        const now = await api("GET", "/guilds/" + id), off = paused(now);
        if (!await ask({title:off ? "Resume invites?" : "Pause invites?", message:off ? "People can join with invites again." : "Nobody can join with an invite until you resume them.", yes:off ? "Resume" : "Pause", danger:!off})) return;
        await api("PATCH", "/guilds/" + id, {features:off ? now.features.filter(f => f !== "INVITES_DISABLED") : now.features.concat("INVITES_DISABLED")});
        if (off) await api("PUT", "/guilds/" + id + "/incident-actions", {invites_disabled_until:null, dms_disabled_until:now.incidents_data && now.incidents_data.dms_disabled_until || null}).catch(() => null);
        toast(off ? "Invites resumed" : "Invites paused");
    }});
}});

const INVITE = /(?:discord\.gg|discord(?:app)?\.com\/invite)\/([\w-]{2,64})/i;
const inviteOf = text => { const found = INVITE.exec(text || ""); return found ? found[1] : null; };
async function showInvite(code) {
    const i = await api("GET", "/invites/" + encodeURIComponent(code) + "?with_counts=true&with_expiration=true"), g = i.guild || {};
    const rows = [[tr("Server"), g.name || i.channel && i.channel.name], ["ID", g.id], [tr("Created"), g.id ? withAge(snowflakeMs(g.id), true) : ""], [tr("Members"), i.approximate_member_count !== undefined ? tr("{online} online · {all} members", {online:i.approximate_presence_count, all:i.approximate_member_count}) : ""],
        [tr("Channel"), i.channel && i.channel.name], [tr("Invited by"), i.inviter && nameOf(i.inviter)], [tr("Expires"), i.expires_at ? dateText(Date.parse(i.expires_at)) + " " + clock(Date.parse(i.expires_at)) : tr("Never")], [tr("Boosts"), g.premium_subscription_count], [tr("Verification"), g.verification_level !== undefined ? tr(VERIFICATION[g.verification_level]) : ""], [tr("Description"), g.description]].filter(([, v]) => v !== undefined && v !== null && v !== "");
    infoPage(tr("Invite"), () => [section("discord.gg/" + code, rows.map(([title, value]) => infoRow(title, value)))], () => rows.map(([title, value]) => title + ": " + value).join("\n"));
}
feature("invitePreview", {start() { messageAction({label:"Inspect invite", icon:ICON("magnifying_glass"), order:45, visible:m => !!inviteOf(m.content), run:m => showInvite(inviteOf(m.content))}); }});
feature("inviteConfirm", {start() { confirmRequest({method:"POST", pathPrefix:"/invites/"}, asked => /^\/invites\/[^/?]+(\?|$)/.test(asked.path) ? {title:"Join this server?", message:"Accept the invite?", yes:"Join", done:"Joined"} : null); }});
feature("guardLeaveGroup", {start() {
    const groups = new Set();
    after("groups", cached.dms().then(all => all.forEach(d => { if (d.type === 3) groups.add(d.id); })));
    gateway("channelCreate", {after(c) { if (c.type === 3) groups.add(c.id); }});
    confirmRequest({method:"DELETE", pathPrefix:"/channels/"}, asked => { const found = /^\/channels\/(\d+)(?:\?|$)/.exec(asked.path); return found && groups.has(found[1]) ? {title:"Leave this group?", yes:"Leave", danger:true, done:"Left", path:enabled("silentLeave") ? "/channels/" + found[1] + "?silent=true" : null} : null; });
}});

feature("betterServerMenu", {live:true, start() {}});

// ---- Emojis and stickers ----
async function saveExpression(e) {
    const url = e.sticker ? stickerUrl(e.sticker) : emojiUrl(e.id, e.animated, 1024).replace(".webp", ".png").replace("&quality=lossless", "");
    const picked = await pick(e.name, [{label:tr("Open in the browser to save"), run:() => download(url)}, {label:tr("Copy link"), run:() => copy(url)}, !e.sticker && {label:tr("Copy as text"), run:() => copy("<" + (e.animated ? "a" : "") + ":" + e.name + ":" + e.id + ">")}, {label:tr("Copy ID"), run:() => copy(e.sticker ? e.sticker.id : e.id)}].filter(Boolean));
    if (picked) picked.run();
}
const expressionsIn = m => Array.from((m.content || "").matchAll(/<(a?):(\w+):(\d+)>/g)).map(([, a, name, id]) => ({id, name, animated:!!a})).filter((e, i, all) => all.findIndex(x => x.id === e.id) === i).concat((m.sticker_items || []).map(s => ({name:s.name, sticker:s})));
feature("saveExpressions", {start() { messageAction({label:"Save emoji or sticker", icon:ICON("download"), order:46, visible:m => expressionsIn(m).length > 0, async run(m) { const all = expressionsIn(m), picked = all.length > 1 ? await pick("Which one?", all.map(e => ({label:e.name, e}))) : {e:all[0]}; if (picked) await saveExpression(picked.e); }}); }});
feature("serverEmojiBrowser", {start() {
    serverTool({label:"Browse emojis & stickers", icon:ICON("reaction"), order:28, async run(g) {
        const id = g.id || g.properties.id, flat = rows => rows.flatMap(v => Array.isArray(v) ? v : [v]);
        const [emojis, stickers] = await Promise.all([jsonRows("SELECT CAST(v AS TEXT) AS v FROM guild_emojis WHERE k = ?", wide(id)), jsonRows("SELECT CAST(v AS TEXT) AS v FROM guild_stickers WHERE k = ?", wide(id))]);
        const all = (flat(emojis).length ? flat(emojis) : g.emojis || []).map(e => ({id:e.id, name:e.name, animated:!!e.animated})).concat((flat(stickers).length ? flat(stickers) : g.stickers || []).map(s => ({id:s.id, name:s.name, sticker:s})));
        if (!all.length) { toast("This server has no emojis or stickers."); return; }
        const box_ = "browse" + id;
        forgetInput(box_);
        openPage(guildName(g), () => { const text = inputText(box_).toLowerCase().trim(), shown = all.filter(e => !text || e.name.toLowerCase().includes(text));
            const part = (title, list_) => section(title + " (" + list_.length + ")", list_.slice(0, 120).map(e => row({id:"expression:" + e.id, title:e.name, hint:e.animated ? tr("Animated") : undefined, end:node("image", {uri:e.sticker ? stickerUrl(e.sticker) : emojiUrl(e.id, e.animated, 96), width:40, height:40, scale:"fit"}), press:() => doing("save", () => saveExpression(e))})), list_.length > 120 ? tr("Search to see more.") : undefined);
            return [input({id:box_, placeholder:tr("Search"), search:true, live:redraw}), part(tr("Emojis"), shown.filter(e => !e.sticker)), part(tr("Stickers"), shown.filter(e => e.sticker))]; });
    }});
}});

const channelKind = c => ({0:"Text channel", 2:"Voice channel", 4:"Category", 5:"Announcement channel", 13:"Stage channel", 15:"Forum", 16:"Media channel"})[c.type] || "Channel";
feature("hiddenChannels", {part:"As a list under Server tools instead of inside the channel list", start() {
    serverTool({label:"Hidden channels", icon:ICON("lock"), order:26, async run(g) {
        const id = g.id || g.properties.id, member = await cached.member(id, me()), all = (await cached.channels(id)).filter(c => c.type !== 4 && ![10, 11, 12].includes(c.type) && !can(permissionMask(g, member, me(), c), "VIEW_CHANNEL"));
        openPage(tr("Hidden channels"), () => [section(guildName(g), all.map(c => row({id:"hidden:" + c.id, title:(isVoice(c) ? "🔊 " : "# ") + c.name, hint:c.topic || tr(channelKind(c)), icon:ICON("lock"), press:() => {
            if (!read("hiddenChannelsMenu")) { jumpTo(id, c.id); return; }
            const roles = (c.permission_overwrites || []).filter(o => bits(o.allow) >> 10n & 1n).map(o => { const r = (g.roles || []).find(x => x.id === o.id); return r && r.name; }).filter(Boolean);
            infoPage("#" + c.name, () => [section("", [infoRow(tr("Kind"), tr(channelKind(c))), infoRow(tr("Topic"), c.topic), infoRow(tr("Created"), withAge(snowflakeMs(c.id), true)), infoRow(tr("Last message"), c.last_message_id ? withAge(snowflakeMs(c.last_message_id), true) : ""), infoRow(tr("Last pin"), c.last_pin_timestamp ? withAge(Date.parse(c.last_pin_timestamp), true) : ""), infoRow(tr("Roles that see it"), roles.join(", ")), infoRow("ID", c.id)]), button(tr("View Anyway"), () => jumpTo(id, c.id), {quiet:true})]);
        }})), all.length ? undefined : tr("You can see every channel here."))]);
    }});
}});

feature("fastDeleteChannels", {part:"Deletes from the channel's menu; Discord's own settings page still asks", start() {
    if (!read("fastDeleteChannelsMenu")) return;
    channelTool({label:"Delete channel now", icon:ICON("trash"), danger:true, order:99, visible:c => !!c.guild_id && ![10, 11, 12].includes(c.type), async run(c) {
        if (!can(await permissionsIn(c.guild_id, me(), c.id), "MANAGE_CHANNELS")) { toast("You need the Manage Channels permission."); return; }
        if (!read("fastDeleteChannelsConfirm") && !await ask({title:tr("Delete #{name}?", {name:c.name}), message:"There is no undo.", yes:"Delete", danger:true})) return;
        await api("DELETE", "/channels/" + c.id); toast("Channel deleted");
    }});
}});

// ---- Achievements, counted the way the classic client counts them and in the same place ----
const dayKey = d => dateText((d || new Date()).getTime());
const newBucket = () => ({unlocked:{}, stats:{messages:0, reactions:0, voiceJoins:0, edits:0, deletes:0}, streak:0, bestStreak:0, lastDay:"", todayDate:"", todayCount:0});
let trophies = null;
function bucket() { const user = me() || "default"; if (!trophies) { const saved = read("achievementsData"); trophies = saved && saved.v === 2 && saved.accounts ? JSON.parse(JSON.stringify(saved)) : {v:2, accounts:{}}; } const b = trophies.accounts[user] || (trophies.accounts[user] = newBucket()); b.stats = Object.assign(newBucket().stats, b.stats); return b; }
let trophySave = false;
const saveTrophies = () => { if (trophySave) return; trophySave = true; later(() => { trophySave = false; setSetting("achievementsData", JSON.parse(JSON.stringify(trophies))); }, 10000); };
const SPECIAL = {patches:() => SPEC.features.filter(f => read(f.key)).length, streak:b => b.streak, today:b => b.todayDate === dayKey() ? b.todayCount : 0, cleanLinks10:() => cleanLinksState.count || 0, cleanLinks100:() => cleanLinksState.count || 0, bookmarks1:() => bookmarks().length,
    unlocks:b => Object.keys(b.unlocked).filter(id => id !== "completionist" && id !== "grand_champion").length};
const anyOf = {themeOn:["amoledPreset", "customThemes", "materialYou"], amoledOn:["amoledPreset"], visualPackOn:["iconPacks", "systemFont", "systemEmoji"], smoothOn:["smoothAnimations"], cleanOn:["hideUpsells", "cleanComposer"], voiceTools:["voiceVolumeBoost", "voiceOptions"], voiceComfort:["keepScreenAwake", "voiceSleepTimer"], stealthOn:["noTyping", "quietReplies", "guildLurk"],
    wordFilterOn:["wordFilter"], noDeleteOn:["noDelete"], macrosOn:["quickReplies", "textMacros"], perfOn:["performanceBoost"], questsOn:["quests"], badgesOn:["badges"]};
const progress = (a, b) => a.stat ? b.stats[a.stat] || 0 : SPECIAL[a.special] ? SPECIAL[a.special](b) : anyOf[a.special] ? anyOf[a.special].some(key => read(key)) ? 1 : 0 : b.unlocked[a.id] ? 1 : 0;
function checkTrophies(kind) {
    const b = bucket(), hour = new Date().getHours();
    for (const a of ACHIEVEMENTS_LIST) {
        if (b.unlocked[a.id]) continue;
        const done = a.special === "nightOwl" ? kind === "message" && hour < 4 : a.special === "earlyBird" ? kind === "message" && hour >= 5 && hour < 8 : progress(a, b) >= a.target;
        if (done) { b.unlocked[a.id] = Date.now(); buzz("notificationSuccess"); ui.toast(tr("Achievement unlocked: {name}", {name:tr(a.title)})); saveTrophies(); }
    }
}
const compareCode = () => { const b = bucket(); return "bc1:" + base64(JSON.stringify({v:1, name:trophyName, unlocked:Object.keys(b.unlocked), stats:b.stats, streak:b.streak, total:ACHIEVEMENTS_LIST.length})); };
let trophyName = "Me", compared = null;
function trophyPage() {
    const b = bucket(), done = ACHIEVEMENTS_LIST.filter(a => b.unlocked[a.id]).length, all = ACHIEVEMENTS_LIST.length;
    return [section(tr("{done} of {total} unlocked ({pct}%) · {streak}d streak", {done, total:all, pct:Math.floor(done * 100 / all), streak:b.streak || 0}), [
        infoRow(tr("Messages"), tr("{today} today · {all} total", {today:SPECIAL.today(b), all:b.stats.messages}), () => {}), infoRow(tr("Daily Streak"), tr("Current: {cur}d · Best: {best}d", {cur:b.streak, best:b.bestStreak}), () => {}),
        infoRow(tr("Reactions, Voice & Edits"), tr("{r} reactions · {v} voice · {e} edits · {d} deletes", {r:b.stats.reactions, v:b.stats.voiceJoins, e:b.stats.edits, d:b.stats.deletes}), () => {})])]
        .concat(ACHIEVEMENT_CATEGORIES.map(([id, title]) => { const mine = ACHIEVEMENTS_LIST.filter(a => a.cat === id); return section(tr(title) + " (" + mine.filter(a => b.unlocked[a.id]).length + "/" + mine.length + ")", mine.map(a => { const got = b.unlocked[a.id], secret = a.secret && !got; return row({id:"trophy:" + a.id, title:(got ? "🏆 " : "") + (secret ? "???" : tr(a.title)), hint:secret ? tr("Secret achievement — keep exploring to unlock!") : tr(ACH_TIER_LABELS[a.tier] || a.tier) + " · " + tr(a.desc) + (got ? "" : " (" + Math.min(progress(a, b), a.target) + "/" + a.target + ")")}); })); }),
        section(tr("Compare with Friends (Offline)"), [row({id:"trophy-code", title:tr("Copy my compare code"), press:() => copy(compareCode(), "Compare code copied")}), row({id:"trophy-share", title:tr("Copy my trophies"), press:() => copy("Bettercord Trophies (" + trophyName + "): " + done + "/" + all + " unlocked | " + b.stats.messages + " msgs | " + b.streak + "d streak\n" + compareCode())}),
            row({id:"trophy-compare", title:tr("Paste friend's bc1: code"), arrow:true, press:() => askText({id:"trophy-compare", title:tr("Compare"), placeholder:"bc1:eyJ...", button:tr("Compare"), save(text) { const code = text.trim(), data = code.startsWith("bc1:") ? guard("compare", () => JSON.parse(decodeURIComponent(escape(String.fromCharCode(...toBytes(code.slice(4))))))) : null; if (!data || !Array.isArray(data.unlocked)) return tr("Invalid compare code (must start with bc1:)"); compared = data; redraw(); return undefined; }})}),
            compared ? row({id:"trophy-vs", title:tr("You vs {name}", {name:String(compared.name || "Friend").slice(0, 32)}), hint:tr("Trophies: {a}/{ta} vs {b}/{tb} · Messages: {ma} vs {mb} · Streak: {sa}d vs {sb}d", {a:done, ta:all, b:compared.unlocked.length, tb:Number(compared.total) || all, ma:b.stats.messages, mb:Number(compared.stats && compared.stats.messages) || 0, sa:b.streak, sb:Number(compared.streak) || 0})}) : null]),
        section("", [row({id:"trophy-reset", title:tr("Reset achievement progress"), danger:true, press:() => doing("reset", async () => { if (!await ask({title:"Reset achievement progress", yes:"Reset", danger:true})) return; bucket(); trophies.accounts[me() || "default"] = newBucket(); setSetting("achievementsData", JSON.parse(JSON.stringify(trophies))); redraw(); })})]));
}
feature("achievements", {live:true, skip:() => true, page:trophyPage, start() {
    after("name", phoenix.discord.me().then(user => { if (user) trophyName = nameOf(user); }));
    const count = (what, kind) => { bucket().stats[what]++; checkTrophies(kind); saveTrophies(); };
    gateway("messageCreate", {after(m) {
        if (!m.author || m.author.id !== me()) return;
        const b = bucket(), today = dayKey();
        if (b.lastDay !== today) { const y = new Date(); y.setDate(y.getDate() - 1); b.streak = b.lastDay === dayKey(y) ? b.streak + 1 : 1; b.bestStreak = Math.max(b.bestStreak, b.streak); b.lastDay = today; }
        if (b.todayDate !== today) { b.todayDate = today; b.todayCount = 0; }
        b.todayCount++; count("messages", "message");
    }});
    gateway("messageReactionAdd", {after(r) { if (r.user_id === me()) count("reactions"); }});
    voice.seen.add({run(e) { if (e.own && !e.quiet && e.now && (!e.was || e.was.channel !== e.now.channel)) count("voiceJoins"); }});
    request({method:"PATCH", pathPrefix:"/channels/", pathIncludes:"/messages/"}, () => { count("edits"); });
    request({method:"DELETE", pathPrefix:"/channels/", pathIncludes:"/messages/"}, asked => { if (/^\/channels\/\d+\/messages\/\d+(\?|$)/.test(asked.path)) count("deletes"); });
    later(() => { if (running.has("achievements")) checkTrophies(); }, 8000);
}});
