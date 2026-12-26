// Settings, features and the few names the code lifted from Bettercord expects.
const SPEC = JSON.parse(SPEC_JSON);
const HOST = JSON.parse(HOST_JSON);
const store = phoenix.storage, ui = phoenix.ui;
const warn = (where, err) => phoenix.log.warn(where + ": " + (err && err.message || err));
const guard = (where, run) => { try { return run(); } catch (err) { warn(where, err); return undefined; } };
const after = (where, promise) => Promise.resolve(promise).catch(err => warn(where, err));
// The same for something a person tapped: they get to see what went wrong.
const doing = (where, run) => Promise.resolve().then(run).catch(err => { warn(where, err); phoenix.ui.toast(String(err && err.message || err)); });

// Both clients share one set of settings. "base" is the classic client's settings file, copied in when Discord starts;
// "outbox" is what was changed here since then, written back to that file at the next start of either client. Only one
// client ever runs at a time, so neither can miss a change by the other.
const base = store.get("base") || {};
const outbox = store.get("outbox") || {};
const read = key => key in outbox ? outbox[key] : key in base ? base[key] : SPEC.defaults[key];
const settings = new Proxy({}, {
    get: (_, key) => typeof key === "string" ? read(key) : undefined,
    has: (_, key) => key in SPEC.defaults || key in outbox || key in base,
});
const allKeys = Object.keys(SPEC.defaults);

const OWNED_BY = [["pi", "platformIndicators"], ["pastel", "pastelize"], ["review", "reviewDB"], ["perf", "performanceBoost"], ["forceNotify", "forceMobileNotifications"],
    ["reverseImage", "reverseImageSearch"], ["gesture", "gestures"]];
const OWNED_EXACT = {emojis:"freeNitro", stickers:"freeNitro", hyperlinks:"freeNitro"};
const featureKeys = new Set(SPEC.features.map(f => f.key));
// The longest feature name a setting starts with: "translateOutgoingLang" is translateOutgoing's, not translate's.
const ownerOf = key => {
    if (featureKeys.has(key)) return key;
    if (OWNED_EXACT[key]) return OWNED_EXACT[key];
    let best = null;
    for (const name of featureKeys) if (key.startsWith(name) && /^[A-Z0-9]/.test(key.slice(name.length)) && (!best || name.length > best.length)) best = name;
    if (best) return best;
    const other = OWNED_BY.find(([prefix]) => key.startsWith(prefix) && /^[A-Z]/.test(key.slice(prefix.length)));
    return other ? other[1] : null;
};
const enabled = key => {
    if (read("masterPause") || !read(key)) return false;
    const owner = ownerOf(key);
    return !owner || owner === key || !!read(owner);
};
const watchers = new Set();
function setMany(values) {
    const keys = Object.keys(values).filter(key => JSON.stringify(read(key)) !== JSON.stringify(values[key]));
    if (!keys.length) return;
    keys.forEach(key => { outbox[key] = values[key]; });
    store.set("outbox", outbox);
    keys.forEach(key => settingChanged(key));
    watchers.forEach(run => guard("redraw", run));
}
const setSetting = (key, value) => setMany({[key]:value});

// Names the lifted code calls.
let language = "en", pack = null;
const tr = (text, values) => {
    let out = pack && pack[text] || text;
    if (values) out = out.replace(/\{(\w+)\}/g, (all, name) => name in values ? String(values[name]) : all);
    return out;
};
const patchHit = () => {};
const localeCode = () => language;
const questLocale = localeCode;
const safeJsonParse = (text, fallback) => { try { return JSON.parse(text); } catch (_) { return fallback; } };
const anonBytes = n => Array.from({length:n}, () => Math.floor(Math.random() * 256));

// A feature: `start` runs when it is switched on and again when one of its settings changes. Whatever it registers
// through the helpers below goes away by itself.
const features = {};
const running = new Map();
let collecting = null;
const track = remove => { if (collecting && typeof remove === "function") collecting.push(remove); return remove; };
const feature = (key, about) => { features[key] = Object.assign({part:null}, about); };
function stop(key) {
    const removers = running.get(key);
    running.delete(key);
    (removers || []).reverse().forEach(remove => guard(key, remove));
}
function start(key) {
    const removers = [], outer = collecting;
    collecting = removers;
    try { features[key].start && features[key].start(); } catch (err) { warn(key, err); }
    collecting = outer;
    running.set(key, removers);
}
function sync(key) {
    if (!features[key]) return;
    const wanted = enabled(key);
    if (running.has(key) === wanted) return;
    if (wanted) start(key); else stop(key);
}
function settingChanged(key) {
    if (key === "masterPause") { Object.keys(features).forEach(sync); return; }
    const owner = ownerOf(key);
    if (!owner || !features[owner]) return;
    if (owner === key) sync(key);
    else if (running.has(owner) && !features[owner].live) { stop(owner); start(owner); }
}

// Repeats `run` until the feature that asked for it stops.
function every(ms, run) {
    let on = true;
    (async () => { while (on) { await phoenix.sleep(ms); if (on) await after("timer", (async () => run())()); } })();
    track(() => { on = false; });
}
const later = (run, ms) => after("later", phoenix.sleep(ms || 0).then(run));

// ---- Discord ----
const me = () => { try { return phoenix.here ? phoenix.here().userId : null; } catch (_) { return null; } };
const here = () => { try { return phoenix.here ? phoenix.here() : {channelId:null, guildId:null, userId:null}; } catch (_) { return {channelId:null, guildId:null, userId:null}; } };
const wide = id => String(id).padStart(20, "0");
const sql = (query, ...args) => phoenix.stores.sql(query, ...args);
const jsonRows = async (query, ...args) => (await sql(query, ...args)).map(row => safeJsonParse(row.v, null)).filter(Boolean);
const cached = {
    user: async id => (await jsonRows("SELECT CAST(v AS TEXT) AS v FROM users WHERE k = ?", wide(id)))[0] || null,
    member: async (guild, user) => (await jsonRows("SELECT CAST(v AS TEXT) AS v FROM members WHERE k = ?", wide(guild) + ":" + wide(user)))[0]
        || (user === me() ? await api("GET", "/users/@me/guilds/" + guild + "/member").catch(() => null) : null),
    guild: async id => (await jsonRows("SELECT CAST(v AS TEXT) AS v FROM guilds WHERE k = ?", wide(id)))[0] || null,
    guilds: () => jsonRows("SELECT CAST(v AS TEXT) AS v FROM guilds"),
    channel: async id => (await jsonRows("SELECT CAST(v AS TEXT) AS v FROM channels WHERE k LIKE ? LIMIT 1", "%" + wide(id)))[0] || null,
    channels: guild => jsonRows("SELECT CAST(v AS TEXT) AS v FROM channels WHERE k LIKE ?", wide(guild) + "%"),
    dms: () => jsonRows("SELECT CAST(v AS TEXT) AS v FROM channels WHERE k LIKE ?", wide(0) + ":%"),
    messages: (channel, limit) => jsonRows("SELECT CAST(v AS TEXT) AS v FROM messages WHERE k LIKE ? ORDER BY k DESC LIMIT " + (limit || 200), "%" + wide(channel) + ":%"),
    relationships: () => jsonRows("SELECT CAST(v AS TEXT) AS v FROM relationships"),
};
async function ask_(path, init) {
    // Right after Discord starts there is no session to ask with yet.
    for (let tries = 0; ; tries++) { try { return await phoenix.discord.request(path, init); } catch (err) { if (tries > 20 || !/no session/.test(String(err && err.message))) throw err; await phoenix.sleep(1000); } }
}
async function api(method, path, body) {
    const reply = await ask_(path, body === undefined ? {method} : {method, body});
    if (!reply.ok) {
        const about = guard("reply", () => reply.json()) || {};
        const error = new Error(about.message || "HTTP " + reply.status);
        error.status = reply.status; error.retry = about.retry_after;
        throw error;
    }
    const text = reply.text();
    return text ? safeJsonParse(text, null) : null;
}
// Waits out one rate limit instead of failing a long job.
async function apiPatiently(method, path, body) {
    for (let tries = 0; ; tries++) {
        try { return await api(method, path, body); } catch (err) {
            if (err.status !== 429 || tries > 4) throw err;
            await phoenix.sleep(Math.ceil((err.retry || 2) * 1000) + 250);
        }
    }
}
let nonce = 0;
const sendMessage = (channel, content, extra) => {
    sendingOwn++;
    return api("POST", "/channels/" + channel + "/messages", Object.assign({content, nonce:String(Date.now()) + String(++nonce).padStart(4, "0")}, extra)).finally(() => { sendingOwn--; });
};
let sendingOwn = 0;
// Runs requests of this plugin's own past its own rules.
async function quietly(run) { sendingOwn++; try { return await run(); } finally { sendingOwn--; } }

// Host calls Sunbird has no function for. The build writes the numbers of the Discord builds it knows; on another one
// these are missing and `openUrl` copies the link instead.
const host = HOST[String(store.get("discord") || "")] || null;
function call(name, args) {
    if (!host || !host[name]) return false;
    const [module, method] = host[name], fields = {};
    for (const key of Object.keys(args || {})) { if (host["=" + key] === undefined) return false; fields[host["=" + key]] = args[key]; }
    return guard(name, () => phoenix.bridge.invoke(module, method, fields)) === true;
}
// The numbers this Discord uses for these names, or null if it lacks one.
function numbersOf(names) {
    const out = {};
    for (const name of names) { if (!host || host["=" + name] === undefined) return null; out[name.replace("@", "")] = host["=" + name]; }
    return out;
}
function openUrl(url) {
    // Through Android's own search for an app it would ask which Discord is meant, if there is another one.
    if (/^(?:discord|combined-client):/.test(url)) { after("link", phone("open", {url}).catch(() => call("Linking.openURL", {url}))); return true; }
    if (call("Linking.openURL", {url})) return true;
    ui.copy(url);
    ui.toast(tr("Copied"));
    return false;
}
const jumpTo = (guild, channel, message) => openUrl("discord://app/channels/" + (guild || "@me") + "/" + channel + (message ? "/" + message : ""));
const buzz = type => call("Haptics.perform", {type:type || "impactLight"});
const toast = text => ui.toast(tr(text));
const copy = (text, said) => { ui.copy(text); ui.toast(said ? tr(said) : tr("Copied")); };

const snowflakeMs = id => Number(BigInt(id) >> 22n) + 1420070400000;
const pad = n => (n < 10 ? "0" : "") + n;
const dateText = ms => { const d = new Date(ms); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
function clock(ms, twelve, seconds) {
    const d = new Date(ms), h = d.getHours();
    return (twelve ? h % 12 || 12 : pad(h)) + ":" + pad(d.getMinutes()) + (seconds ? ":" + pad(d.getSeconds()) : "") + (twelve ? h < 12 ? " AM" : " PM" : "");
}
function span(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    const [n, unit] = s >= 31536000 ? [s / 31536000, "y"] : s >= 2592000 ? [s / 2592000, "mo"] : s >= 86400 ? [s / 86400, "d"] : s >= 3600 ? [s / 3600, "h"] : s >= 60 ? [s / 60, "min"] : [s, "s"];
    return Math.floor(n) + " " + unit;
}
const nameOf = user => user ? user.global_name || user.username || user.id : "?";
const channelName = channel => channel ? channel.name || (channel.recipients || []).map(nameOf).join(", ") || channel.id : "?";
// A cached DM only has its people's ids.
async function chatTitle(channel) { return !channel ? "?" : channel.name || !channel.recipient_ids ? channelName(channel) : Array.from((await usersById(channel.recipient_ids)).values()).map(nameOf).join(", ") || channel.id; }
const avatarUrl = user => user.avatar ? "https://cdn.discordapp.com/avatars/" + user.id + "/" + user.avatar + (user.avatar.startsWith("a_") ? ".gif" : ".png") + "?size=4096"
    : "https://cdn.discordapp.com/embed/avatars/" + Number((BigInt(user.id) >> 22n) % 6n) + ".png";
const ellipsis = (text, n) => text.length > n ? text.slice(0, n - 1) + "…" : text;
const plainText = message => message.content || (message.embeds || []).map(e => [e.title, e.description].filter(Boolean).join("\n")).filter(Boolean).join("\n");

// ---- Shared hooks: one per kind, with a list of who uses it ----
function list() {
    const items = [];
    return {items, add(item) { items.push(item); items.sort((a, b) => (a.order || 0) - (b.order || 0)); return track(() => { const i = items.indexOf(item); if (i >= 0) items.splice(i, 1); }); }};
}
const gatewayUsers = {};
// `before` may return false to drop the event or change the payload in place. Discord's own handler runs in between.
function gateway(event, hooks) {
    if (!phoenix.gateway[event]) { phoenix.log.warn("this Discord has no " + event); return () => {}; }
    const users = gatewayUsers[event] || (gatewayUsers[event] = {before:list(), after:list()});
    if (hooks.before && !users.hookedBefore) {
        users.hookedBefore = true;
        phoenix.hook(phoenix.gateway[event], {before(payload) {
            if (!users.before.items.length) return undefined;
            for (const item of users.before.items.slice()) if (guard(event, () => item.run(payload)) === false) return false;
            return payload;
        }});
    }
    if (hooks.after && !users.hookedAfter) {
        users.hookedAfter = true;
        phoenix.on(phoenix.gateway[event], payload => users.after.items.slice().forEach(item => guard(event, () => item.run(payload))));
    }
    if (hooks.before) users.before.add({run:hooks.before, order:hooks.order});
    if (hooks.after) users.after.add({run:hooks.after, order:hooks.order});
}

// Every message on its way to the screen: new ones, edits, and the pages Discord loads when a chat opens. A rule
// changes the message in place or returns false to leave it out.
const messageRules = list();
const messagePages = list();
let messagesHooked = false;
function onMessage(run, order) {
    if (!messagesHooked) {
        messagesHooked = true;
        const pass = (message, live) => { for (const rule of messageRules.items.slice()) if (guard("message", () => rule.run(message, live)) === false) return false; return true; };
        const hook = event => phoenix.gateway[event] && phoenix.hook(phoenix.gateway[event], {before(message) {
            if (!messageRules.items.length || !message || !message.id) return undefined;
            return pass(message, event) ? message : false;
        }});
        hook("messageCreate"); hook("messageUpdate");
        phoenix.discord.onResponse({method:"GET", pathPrefix:"/channels/", pathIncludes:"/messages"}, reply => {
            if (!messageRules.items.length && !messagePages.items.length || reply.status !== 200 || !/^\/channels\/\d+\/messages(?:\?|$)/.test(reply.path)) return undefined;
            const all = reply.json();
            if (!Array.isArray(all)) return undefined;
            let shown = all.filter(message => pass(message, null));
            const channel = reply.path.split("/")[2];
            for (const page of messagePages.items.slice()) shown = guard("message page", () => page.run(channel, shown, reply.path)) || shown;
            return {body:shown};
        });
    }
    return messageRules.add({run, order});
}

// Every message on its way out. `edit` is true for edits.
const sendRules = list();
let sendsHooked = false;
function onOutgoing(run, order) {
    if (!sendsHooked) {
        sendsHooked = true;
        const handle = edit => request => {
            if (sendingOwn || !sendRules.items.length || !(edit ? /^\/channels\/\d+\/messages\/\d+$/ : /^\/channels\/\d+\/messages$/).test(request.path.split("?")[0])) return undefined;
            const body = request.json();
            if (!body) return undefined;
            const channel = request.path.split("/")[2], was = JSON.stringify(body);
            for (const rule of sendRules.items.slice()) if (guard("send", () => rule.run(body, {channel, edit, path:request.path.split("?")[0]})) === false) return false;
            return JSON.stringify(body) === was ? undefined : {body};
        };
        phoenix.discord.onRequest({method:"POST", pathPrefix:"/channels/", pathSuffix:"/messages"}, handle(false));
        phoenix.discord.onRequest({method:"PATCH", pathPrefix:"/channels/", pathIncludes:"/messages/"}, handle(true));
    }
    return sendRules.add({run, order});
}
const request = (filter, run) => track(phoenix.discord.onRequest(filter, asked => sendingOwn ? undefined : run(asked)));

// Asks before a request goes out. Phones can't hold a request back while a question is open, so it is dropped and sent
// again once it was confirmed.
function confirmRequest(filter, question) {
    return request(filter, asked => {
        const about = question(asked);
        if (!about) return undefined;
        after("confirm", (async () => {
            const picked = await ui.choose({title:tr(about.title), message:tr(about.message || ""), options:[{label:tr(about.yes || "Continue"), danger:!!about.danger}, tr("Cancel")]});
            if (picked !== 0) return;
            sendingOwn++;
            try { await api(asked.method, about.path || asked.path, asked.body ? asked.json() || asked.body : undefined); toast(about.done || "Done"); }
            catch (err) { ui.toast(err.message); }
            finally { sendingOwn--; }
        })());
        return false;
    });
}

// Taps on one of Discord's own buttons, by its id. An invisible cover on the button takes the tap: intercepting every
// press instead would stop the buttons plugins draw. `through` presses the button itself.
function onPress(id, run) {
    const covers = new Map();
    const cover = button_ => {
        if (covers.has(button_)) return;
        covers.set(button_, ui.mount(button_, {kind:"view", props:{position:"absolute", top:0, left:0, width:"fill", height:"fill", role:"button", accessibilityId:"bettercord-cover:" + id},
            onPress:() => guard("press", () => run(() => ui.dispatch(button_, "press", {})))}));
    };
    ui.find({exact:id}).forEach(cover);
    track(ui.onNode({exact:id}, n => later(() => cover(n.id), 30)));
    track(() => { covers.forEach(remove => guard("cover", remove)); covers.clear(); });
}

// Rows for the menu a message opens when held. Better message menu keeps the first few and puts the rest in one sheet.
const menuRows = list();
let menuShown = [];
function drawMenu() {
    menuShown.forEach(remove => guard("menu", remove));
    menuShown = [];
    const rows = menuRows.items.slice(), folded = enabled("betterMessageMenu"), pins = folded ? Number(read("betterMessageMenuPinCount")) || 0 : rows.length;
    // The rows that fit a message, asked for once per menu: every row wants to know.
    let last = {message:null, at:0, fit:[]};
    const fitting = ctx => { if (!ctx.message) return []; if (last.message !== ctx.message.id || Date.now() - last.at > 300) last = {message:ctx.message.id, at:Date.now(), fit:rows.filter(row => !row.visible || guard(row.label, () => row.visible(ctx.message, ctx)) === true)}; return last.fit; };
    // Phoenix orders by priority: the more, the higher up.
    rows.forEach(row => menuShown.push(ui.addMessageAction({label:tr(row.label), icon:row.icon, danger:!!row.danger, priority:-(row.order || 0),
        visible:ctx => { const at = fitting(ctx).indexOf(row); return at >= 0 && at < pins; }, onPress:ctx => { last.at = 0; doing(row.label, () => row.run(ctx.message, ctx)); }})));
    if (folded) menuShown.push(ui.addMessageAction({label:tr("Bettercord Tools"), icon:"res://ic_mana_widgets", priority:-1000, visible:ctx => fitting(ctx).length > pins, onPress:ctx => doing("tools", async () => {
        const usable = fitting(ctx).slice(pins);
        last.at = 0;
        await phoenix.sleep(250);
        const picked = await ui.choose({title:tr("Bettercord Tools"), options:usable.map(row => ({label:tr(row.label), icon:row.icon, danger:!!row.danger}))});
        if (picked >= 0) await usable[picked].run(ctx.message, ctx);
    })}));
}
let menuWaiting = false;
const menuChanged = () => { if (!menuWaiting) { menuWaiting = true; later(() => { menuWaiting = false; drawMenu(); }, 50); } };
function messageAction(row) { menuRows.add(row); menuChanged(); track(menuChanged); }

// The tools behind the button in the message box, and the ones on a person's or a server's page.
const composerTools = list(), profileLines = list(), profileBlocks = list(), profileButtons = list(), serverRows = list(), hubRows = list();
let profileSection = null, profileTab = null;
function profileChanged() {
    if (profileLines.items.length && !profileSection) profileSection = ui.addProfileSection({title:"Bettercord", async render(ctx) {
        if (!ctx.userId) return null;
        const parts = [];
        for (const item of profileLines.items.slice()) { try { const line = await item.run(ctx.userId, ctx); if (line) parts.push(line); } catch (err) { warn("profile", err); } }
        return parts.join("\n") || null;
    }});
    if (!profileLines.items.length && profileSection) { profileSection(); profileSection = null; }
    const blocksWanted = profileBlocks.items.length + profileButtons.items.length;
    if (blocksWanted && !profileTab) profileTab = ui.addProfileTab({title:"Bettercord", async render(ctx) {
        if (!ctx.userId) return [];
        const blocks = [], user = await cached.user(ctx.userId) || {id:ctx.userId, username:ctx.userId, avatar:null};
        const buttons = profileButtons.items.filter(b => !b.visible || guard(b.label, () => b.visible(user)) === true).map(b => ({label:tr(b.label), danger:!!b.danger, onPress:() => doing(b.label, () => b.run(user, ctx))}));
        if (buttons.length) blocks.push({type:"buttons", buttons});
        for (const item of profileBlocks.items.slice()) { try { blocks.push(...(await item.run(ctx.userId, ctx) || [])); } catch (err) { warn("profile tab", err); } }
        return blocks;
    }});
    if (!blocksWanted && profileTab) { profileTab(); profileTab = null; }
}
const redrawProfile = id => { if (profileSection) profileSection.update(id); if (profileTab) profileTab.update(id); };
function profileLine(run, order) { profileLines.add({run, order}); later(profileChanged); track(() => later(profileChanged)); }
function profileBlock(run, order) { profileBlocks.add({run, order}); later(profileChanged); track(() => later(profileChanged)); }

function profileButton(item) { profileButtons.add(item); later(profileChanged); track(() => later(profileChanged)); }

// People's profiles, kept for a few minutes: several features read the same one.
const profiles = new Map();
async function profileOf(id) {
    const known = profiles.get(id);
    if (known && Date.now() - known.at < 180000) return known.value;
    const value = api("GET", "/users/" + id + "/profile?with_mutual_guilds=true&with_mutual_friends=true");
    profiles.set(id, {at:Date.now(), value});
    if (profiles.size > 60) profiles.delete(profiles.keys().next().value);
    value.catch(() => profiles.delete(id));
    return value;
}

// Small notes under a message or in its header.
const accessory = options => track(ui.addMessageAccessory(options));

// The app's own words are English here; the chosen language's pack is the one the classic client carries, fetched once.
const PACKS = PACKS_URL;
async function loadLanguage() {
    let wanted = String(read("language") || "auto");
    if (wanted === "auto") wanted = await discordLocale();
    const known = SPEC.languages.find(code => code.toLowerCase() === wanted.toLowerCase()) || SPEC.languages.find(code => code.split("-")[0] === wanted.split("-")[0]);
    language = known || wanted || "en";
    if (!known) { if (pack) { pack = null; watchers.forEach(run => guard("language", run)); } return; }
    const saved = store.get("pack");
    if (saved && saved.code === known && saved.from === PACKS) { pack = saved.strings; }
    else {
        const reply = await phoenix.fetch(PACKS + known + ".json");
        if (!reply.ok) throw new Error("language " + known + ": HTTP " + reply.status);
        const strings = reply.json().strings, kept = {};
        SPEC.words.forEach(word => { if (strings[word]) kept[word] = strings[word]; });
        store.set("pack", {code:known, from:PACKS, strings:kept});
        pack = kept;
    }
    watchers.forEach(run => guard("language", run));
    menuChanged();
}
async function discordLocale() {
    try { const user = await phoenix.discord.me(); return user && user.locale || "en"; } catch (_) { return "en"; }
}
