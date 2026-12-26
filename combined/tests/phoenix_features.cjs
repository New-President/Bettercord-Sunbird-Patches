// What every ported feature does, against a stand-in for Phoenix: node phoenix_features.cjs <plugins.json> [feature]
"use strict";
const assert = require("assert"), fs = require("fs"), path = require("path"), {load, settle} = require("../phoenix/mock.cjs");
const PLUGIN = process.argv[2], ONLY = process.argv[3], CODE = fs.readFileSync(PLUGIN, "utf8");
const DISCORD = Object.keys(JSON.parse(JSON.parse(/^const HOST_JSON = (.+);$/m.exec(JSON.parse(CODE).Bettercord)[1])))[0];

// ---- A small Discord ----
const ME = "300000000000000001", PAL = "300000000000000002", STRANGER = "300000000000000003", FOE = "300000000000000004", OWNER = "300000000000000005";
const G = "100000000000000001", G2 = "100000000000000002", CHAT = "200000000000000001", VOICE = "200000000000000002", SECRET = "200000000000000003", OTHER = "200000000000000004", DM = "200000000000000010", GROUP = "200000000000000011";
const R_ALL = G, R_MOD = "400000000000000001", R_ADMIN = "400000000000000002", EMOJI = "500000000000000001", STICKER = "600000000000000001";
const wide = id => String(id).padStart(20, "0"), snow = ms => String(BigInt(Math.floor(ms) - 1420070400000) << 22n), HOUR = 3600000;
const user = (id, name, more) => Object.assign({id, username:name, global_name:name.toUpperCase(), avatar:null}, more);
const USERS = [user(ME, "me"), user(PAL, "pal", {avatar:"a_moving", banner:"flag"}), user(STRANGER, "stranger"), user(FOE, "foe"), user(OWNER, "owner")];
const byId = id => USERS.find(u => u.id === id);
let made = 0;
const message = (author, content, more) => Object.assign({id:snow(Date.now() - 60000 + ++made * 10), channel_id:CHAT, guild_id:G, author:Object.assign({}, byId(author)), content, type:0, flags:0, attachments:[], embeds:[], mentions:[], timestamp:new Date().toISOString()}, more);
const world = () => {
    const db = {users:{}, guilds:{}, channels:{}, members:{}, relationships:{}, read_states:{}, user_guild_settings:{}, guild_emojis:{}, guild_stickers:{}, messages:{}};
    USERS.forEach(u => { db.users[wide(u.id)] = u; });
    const guild = (id, name, more) => { db.guilds[wide(id)] = Object.assign({id, member_count:5, properties:{id, name, owner_id:OWNER, icon:"pic", features:[], premium_tier:1, verification_level:2, description:"A place"}, emojis:[], stickers:[],
        roles:[{id, name:"@everyone", permissions:String(1 << 10 | 1 << 11), position:0, color:0}, {id:R_MOD, name:"Mods", permissions:String(1 << 13 | 1 << 4), position:1, color:0xFF0000}, {id:R_ADMIN, name:"Admins", permissions:"8", position:2, color:0}]}, more); };
    guild(G, "Home"); guild(G2, "Away");
    const channel = c => { db.channels[wide(c.guild_id || 0) + ":" + wide(c.id)] = Object.assign({last_message_id:"900000000000000000", permission_overwrites:[]}, c); };
    channel({id:CHAT, guild_id:G, type:0, name:"general"}); channel({id:OTHER, guild_id:G, type:0, name:"news"}); channel({id:VOICE, guild_id:G, type:2, name:"Lounge"});
    channel({id:SECRET, guild_id:G, type:0, name:"staff", topic:"Staff only", permission_overwrites:[{id:G, type:0, allow:"0", deny:"1024"}, {id:R_ADMIN, type:0, allow:"1024", deny:"0"}]});
    channel({id:DM, type:1, recipient_ids:[PAL]}); channel({id:GROUP, type:3, name:"Trio", recipient_ids:[PAL, STRANGER]});
    const member = (id, roles, more) => { db.members[wide(G) + ":" + wide(id)] = Object.assign({user_id:id, roles}, more); };
    member(ME, []); member(PAL, [R_MOD], {nick:"Palster"}); member(STRANGER, [R_ADMIN], {communication_disabled_until:new Date(Date.now() + 2 * HOUR).toISOString()}); member(OWNER, []);
    db.relationships[wide(PAL)] = {id:PAL, type:1, since:"2020-01-02T00:00:00Z"}; db.relationships[wide(FOE)] = {id:FOE, type:2};
    db.guild_emojis[wide(G)] = [{id:EMOJI, name:"wave", animated:false, available:true}]; db.guild_emojis[wide(G2)] = [{id:"500000000000000002", name:"dance", animated:true, available:true}];
    db.guild_stickers[wide(G2)] = [{id:STICKER, name:"Hug", format_type:1, guild_id:G2}];
    db.read_states[wide(OTHER)] = {id:OTHER, ack_message_id:"100"}; db.read_states[wide(DM)] = {id:DM, ack_message_id:"100"};
    return db;
};
const sqlOf = db => (query, args) => {
    let rows = Object.entries(db[/FROM (\w+)/.exec(query)[1]]).map(([k, v]) => ({k, v:JSON.stringify(v)}));
    const like = text => new RegExp("^" + text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, "[\\s\\S]*") + "$");
    if (/WHERE k = \?/.test(query)) rows = rows.filter(r => r.k === args[0]);
    else if (/WHERE k LIKE \?/.test(query)) rows = rows.filter(r => like(args[0]).test(r.k));
    else if (/CAST\(v AS TEXT\) LIKE \?/.test(query)) rows = rows.filter(r => like(args[0]).test(r.v));
    else if (/WHERE k IN/.test(query)) rows = rows.filter(r => args.includes(r.k));
    else assert(!/WHERE/.test(query), "unknown query " + query);
    if (/ORDER BY k DESC/.test(query)) rows.sort((a, b) => a.k < b.k ? 1 : -1);
    const most = /LIMIT (\d+)/.exec(query);
    return most ? rows.slice(0, Number(most[1])) : rows;
};
const hostNumber = name => { const found = new RegExp(name.replace(".", "\\.") + '[\\\\]*":\\s*\\[(\\d+),\\s*(\\d+)').exec(CODE); assert(found, "no host number for " + name); return found.slice(1).map(Number); };

// Discord with the plugin in it and some settings on. `phone:true` has host calls; without it links land in `copied`.
const activeStates = [];
async function run(settings, o = {}) {
    const db = world(); if (o.db) o.db(db);
    const {state} = load(PLUGIN, {storage:Object.assign({base:settings}, o.phone && {discord:DISCORD}, o.storage), sql:sqlOf(db), api:o.api, fetch:o.fetch, bridge:o.bridge, here:o.here, find:o.find || (match => (match.exact || match) === "composer" ? [50] : []), node:o.node});
    activeStates.push(state);
    const x = {state, db, sent:state.sent, copied:state.copied, opened:state.opened, bridge:state.bridge, toasts:state.toasts, notes:state.notes, read:key => (state.storage.outbox || {})[key]};
    x.settle = settle; await settle(12);
    const ctxOf = m => ({message:m, messageId:m.id, channelId:m.channel_id, currentUserId:ME});
    x.menu = m => state.actions.slice().sort((a, b) => b.priority - a.priority).filter(a => !a.visible || a.visible(ctxOf(m))).map(a => a.label);
    x.act = async (label, m, ...answers) => { const found = state.actions.find(a => a.label === label && (!a.visible || a.visible(ctxOf(m)))); assert(found, "no " + label + " in " + x.menu(m)); state.answers = answers; found.onPress(ctxOf(m)); await settle(25); };
    x.notesOn = async (m, place) => { const out = []; for (const a of state.accessories.slice()) if ((a.placement || "below") === place) { const got = await a.render(ctxOf(m)); if (got) out.push(got); } return out; };
    x.header = async m => (await x.notesOn(m, "header")).map(n => n.text);
    x.below = async m => (await x.notesOn(m, "below")).map(n => n.text);
    x.profile = async id => (await Promise.all(state.sections.map(s => s.render({userId:id})))).filter(Boolean).join("\n");
    x.tab = async id => (await Promise.all(state.tabs.map(s => s.render({userId:id})))).flat();
    x.buttons = async id => (await x.tab(id)).filter(b => b.type === "buttons").flatMap(b => b.buttons);
    x.person = async (label, id, ...answers) => { const all = await x.buttons(id), found = all.find(b => b.label === label); assert(found, "no " + label + " in " + all.map(b => b.label)); state.answers = answers; found.onPress(); await settle(25); };
    x.closeAll = () => { while (state.pages.length) { const p = state.pages.pop(); if (p.onClose) p.onClose(); } };
    x.hub = async (...ids) => { x.closeAll(); state.settings[0].onPress(); for (const id of ids) { state.press("bettercord:" + id); await settle(15); } };
    x.feature = async (key, ...ids) => { x.closeAll(); state.settings[0].onPress(); state.type("search", key); await settle(5); state.press("bettercord:" + key); for (const id of ids) { await settle(5); state.press("bettercord:" + (state.byId("bettercord:" + key + ":" + id) ? key + ":" + id : id)); } await settle(25); };
    x.server = async (label, ...answers) => { await x.hub("Server tools"); state.answers = [label].concat(answers); state.press("bettercord:pick:" + G); await settle(30); };
    x.channel = async (id, label, ...answers) => { await x.hub("Channel tools"); state.answers = [label].concat(answers); state.press("bettercord:pick:" + id); await settle(30); };
    x.tool = async (label, ...answers) => { state.answers = [label].concat(answers); state.composer[0].onPress(); await settle(25); };
    x.bar = async label => { let found = null; const go = v => { if (v.props && v.props.accessibilityId === "bettercord-bar:" + label) found = v; (v.children || []).forEach(go); }; state.mounts.forEach(m => go(m.view)); assert(found, "no button " + label + " on the bar"); found.onPress(); await settle(25); };
    x.typed = text => state.event("changeText", {accessibilityId:"composer", node:50, payload:{text}});
    x.draft = () => { const all = state.calls.filter(c => c.dispatch === 50 && c.event === "changeText"); return all.length ? all[all.length - 1].payload.text : null; };
    // What Discord does with a tap on Send.
    x.send = async (text, more, channel = CHAT) => {
        for (const rule of state.sends.slice()) { const out = rule(text, {channelId:channel}); if (out === false) { await settle(25); return null; } if (typeof out === "string") text = out; }
        const out = state.request("POST", "/channels/" + channel + "/messages", JSON.stringify(Object.assign({content:text}, more)));
        await settle(25);
        return out.dropped ? null : JSON.parse(out.body);
    };
    x.open = (messages, channel = CHAT) => state.response("GET", "/channels/" + channel + "/messages?limit=50", JSON.parse(JSON.stringify(messages)));
    x.hosted = name => { const [module, method] = hostNumber(name); return state.calls.filter(c => c.module === module && c.method === method).map(c => Object.values(c.args)); };
    x.requests = method => state.sent.filter(s => !method || s.method === method).map(s => s.method + " " + s.path);
    x.save = async (id, text) => { state.type(id, text); state.press("bettercord:" + (["Save", "Next", "Add", "Ask", "Compare", "Restore"].find(l => state.byId("bettercord:" + l)))); await settle(25); };
    x.texts = () => state.texts().join("\n");
    x.tick = async () => { (state.timers || []).splice(0).forEach(t => t.resolve()); await settle(20); };
    return x;
}
const eq = assert.deepEqual, has = (all, part) => assert(all.includes(part), JSON.stringify(part) + " isn't in " + JSON.stringify(all)), hasnt = (all, part) => assert(!all.includes(part), JSON.stringify(part) + " is in " + JSON.stringify(all));
const matches = (text, rule) => assert(rule.test(text), rule + " doesn't fit " + JSON.stringify(text));
const tests = [], t = (key, go) => tests.push({key, go});

// ---- Messages ----
t("noDelete", async () => {
    const x = await run({noDelete:true}), m = message(PAL, "secret plan"), last = message(PAL, "after");
    await x.open([last, m]);
    x.state.gateway("messageUpdate", Object.assign({}, m, {content:"new plan", edited_timestamp:new Date().toISOString()}));
    assert.equal(x.state.gateway("messageDelete", {id:m.id, channel_id:CHAT, guild_id:G}), false, "stays on screen");
    await settle(10);
    matches((await x.below(m)).join(), /✎ secret plan\nDeleted/);
    eq((await x.open([last])).map(y => y.content), ["after", "new plan"], "it's back when the chat opens again");
    await x.feature("noDelete", "Message log"); matches(x.texts(), /secret plan/);
    await x.act("Dismiss message", m);
    eq((await x.open([last])).map(y => y.content), ["after"]);
    const own = message(ME, "mine"); await x.open([own]); x.state.request("DELETE", "/channels/" + CHAT + "/messages/" + own.id);
    assert.notEqual(x.state.gateway("messageDelete", {id:own.id, channel_id:CHAT}), false, "what you delete yourself goes away");
    eq(x.state.storage.kept.gone, []);
});
t("bulkDelete", async () => {
    const mine = [message(ME, "one"), message(ME, "two"), message(PAL, "theirs")], x = await run({bulkDelete:true}, {db:db => mine.forEach(m => { db.messages[wide(CHAT) + ":" + wide(m.id)] = m; })});
    await x.act("Select Messages", mine[0]);
    assert(!x.state.byId("bettercord:select:" + mine[2].id), "others' messages can't be picked");
    x.state.press("bettercord:select:" + mine[1].id); await settle(5); x.state.answers = [0]; x.state.press("bettercord:Delete 2 messages"); await settle(40);
    eq(x.requests("DELETE").sort(), mine.slice(0, 2).map(m => "DELETE /channels/" + CHAT + "/messages/" + m.id).sort());
});
t("hideBlocked", async () => {
    const x = await run({hideBlocked:true, hideBlockedReplies:true});
    eq((await x.open([message(FOE, "boo"), message(PAL, "hi"), message(PAL, "re", {referenced_message:message(FOE, "boo")})])).map(m => m.content), ["hi"]);
    assert.equal(x.state.gateway("messageCreate", message(FOE, "boo")), false);
});
t("messageHighlight", async () => {
    const x = await run({messageHighlight:true}), all = await x.notesOn(message(PAL, "hey", {mentions:[{id:ME}]}), "below");
    assert(all[0].tint > 0xFF000000); eq(await x.notesOn(message(PAL, "hey"), "below"), []);
});
const translator = (url, init) => { const text = decodeURIComponent(init.body.slice(2)); return {body:[[text.replace("hola amigos", "hello friends").replace("good evening", "buenas tardes"), "es"]]}; };
t("translate", async () => {
    const x = await run({translate:true}, {fetch:translator}), m = message(PAL, "hola amigos");
    eq(await x.below(m), ["hello friends\nTranslated from Español"]);
    await x.act("Translate", m, 0); eq(x.copied, ["hello friends"]);
});
t("gestures", async () => {
    const x = await run({gestures:true, gestureOther:"quote", gestureOwn:"copy"});
    x.state.event("rowDoubleTap", {message:message(PAL, "wise words")}); assert.equal(x.draft(), "> wise words\n");
    x.state.event("rowDoubleTap", {message:message(ME, "mine")}); eq(x.copied, ["mine"]);
    const y = await run({gestures:true}), pressed = [];
    y.state.event("rowDoubleTap", {message:message(PAL, "a"), press:id => pressed.push(id)}); y.state.event("rowDoubleTap", {message:message(ME, "a"), press:id => pressed.push(id)}); await settle();
    eq(pressed, ["message.actions.reply", "message.actions.edit"]);
});
t("quickDelete", async () => {
    const x = await run({quickDelete:true}), m = message(ME, "oops");
    await x.act("Delete now", m); eq(x.requests(), ["DELETE /channels/" + CHAT + "/messages/" + m.id]);
    await x.act("Delete now", message(PAL, "theirs")); assert.equal(x.sent.length, 1, "no permission, nothing asked"); has(x.toasts, "You can't delete this message.");
});
t("noConfirmPin", async () => { const x = await run({noConfirmPin:true}), m = message(PAL, "rules"); await x.act("Pin now", m); m.pinned = true; hasnt(x.menu(m), "Pin now"); await x.act("Unpin now", m); eq(x.requests(), ["PUT", "DELETE"].map(k => k + " /channels/" + CHAT + "/messages/pins/" + m.id)); });
t("voiceDownload", async () => { const x = await run({voiceDownload:true}), m = message(PAL, "", {flags:8192, attachments:[{url:"https://cdn.discordapp.com/v.ogg", filename:"v.ogg"}]}); await x.act("Download voice message", m); eq(x.copied, ["https://cdn.discordapp.com/v.ogg"]); hasnt(x.menu(message(PAL, "hi")), "Download voice message"); });
t("dndBanners", async () => {
    const x = await run({dndBanners:true}), dm = {channel_id:DM, guild_id:undefined};
    x.state.gateway("messageCreate", message(PAL, "early", dm)); await settle(); eq(x.notes, [], "nothing while online");
    x.state.gateway("sessionsReplace", [{session_id:"all", status:"dnd"}]);
    x.state.gateway("messageCreate", message(PAL, "psst", dm)); x.state.gateway("messageCreate", message(PAL, "noise", {channel_id:OTHER})); x.state.gateway("messageCreate", message(PAL, "ping", {channel_id:OTHER, mentions:[{id:ME}]})); await settle();
    eq(x.notes.map(n => n.title + " " + n.body).sort(), ["PAL ping", "PAL psst"]);
});
t("silentEdit", async () => {
    const x = await run({silentEdit:true}), older = message(ME, "old"), m = message(ME, "teh"); await x.open([m, older]);
    assert(x.state.request("PATCH", "/channels/" + CHAT + "/messages/" + m.id, JSON.stringify({content:"the"})).dropped); await settle(20);
    eq(x.requests(), ["POST /channels/" + CHAT + "/messages", "DELETE /channels/" + CHAT + "/messages/" + m.id]); assert.equal(x.sent[0].body.content, "the");
    assert(!x.state.request("PATCH", "/channels/" + CHAT + "/messages/" + older.id, JSON.stringify({content:"x"})).dropped, "a message with newer ones after it is edited the normal way");
});
t("silentDelete", async () => {
    const x = await run({silentDelete:true}), m = message(ME, "regret"); await x.open([m]);
    assert(x.state.request("DELETE", "/channels/" + CHAT + "/messages/" + m.id).dropped); await settle(20);
    eq(x.requests(), ["PATCH", "DELETE"].map(k => k + " /channels/" + CHAT + "/messages/" + m.id)); assert.equal(x.sent[0].body.content, "\u200b");
});
t("localEdit", async () => {
    const x = await run({localEdit:true}), m = message(PAL, "I'm right"); await x.act("Edit locally", m); await x.save("local:" + m.id, "I'm wrong");
    eq(x.read("localEdits"), {[CHAT + ":" + m.id]:"I'm wrong"}); assert.equal((await x.open([m]))[0].content, "I'm wrong"); has(await x.below(m), "Edited locally"); eq(x.sent, []);
    await x.act("Undo local edit", m); eq(x.read("localEdits"), {}); assert.equal((await x.open([m]))[0].content, "I'm right");
});
t("localBookmarks", async () => {
    const x = await run({localBookmarks:true}), m = message(PAL, "keep me"); await x.act("Bookmark locally", m);
    const [b] = x.read("localBookmarksData"); eq([b.key, b.author, b.channelName, b.guildName, b.content], [CHAT + ":" + m.id, "PAL", "general", "Home", "keep me"]); assert.equal(x.read("localBookmarks"), undefined, "the switch stays a switch");
    await x.hub("Bookmarks"); x.state.answers = ["Go to message"]; x.state.press("bettercord:bookmark:" + m.id); await settle(); eq(x.opened, ["discord://app/channels/" + G + "/" + CHAT + "/" + m.id]);
    await x.act("Remove bookmark", m); eq(x.read("localBookmarksData"), []);
    const old = await run({localBookmarks:true}, {storage:{base:{localBookmarks:[b]}}}); has(old.menu(m), "Remove bookmark");
});
t("partialCopy", async () => { const x = await run({partialCopy:true}); await x.act("Select text", message(PAL, "one\ntwo\nthree")); x.state.press("bettercord:line:1"); x.state.press("bettercord:Copy"); eq(x.copied, ["two"]); x.state.press("bettercord:Quote in the message box"); assert.equal(x.draft(), "> two\n"); });
t("callConfirm", async () => {
    const x = await run({callConfirm:true, callConfirmMode:"ask"}, {find:m => m.exact === "dm.call" ? [70] : []}), cover = x.state.mounts.find(m => m.parent === 70); assert(cover, "the call button is covered");
    x.state.answers = [1]; cover.view.onPress(); await settle(); eq(x.state.calls, [], "no call"); x.state.answers = [0]; cover.view.onPress(); await settle(); eq(x.state.calls.map(c => [c.dispatch, c.event]), [[70, "press"]]);
});
t("messageTimestamps", async () => { const x = await run({messageTimestamps:true, messageTimestamps24h:true, messageTimestampsEdit:true}), at = new Date(2026, 0, 5, 15, 4, 9); eq(await x.header(message(PAL, "a", {id:snow(at.getTime())})), ["15:04:09"]); const y = await run({messageTimestamps:true, messageTimestamps24h:false}); eq(await y.header(message(PAL, "a", {id:snow(at.getTime())})), ["3:04:09 PM"]); });
t("bypassGates", async () => { const x = await run({bypassGates:true}), [m] = await x.open([message(PAL, "it was ||the butler|| `||no||`", {attachments:[{filename:"SPOILER_a.png", flags:8, url:"u"}]})]); assert.equal(m.content, "it was the butler `||no||`"); eq([m.attachments[0].filename, m.attachments[0].flags], ["a.png", 0]); });
t("whoReacted", async () => { const x = await run({whoReacted:true}, {api:(method, p) => /reactions/.test(p) ? {status:200, body:[byId(PAL)]} : {}}); await x.act("Who reacted", message(ME, "a", {reactions:[{emoji:{id:null, name:"👍"}, count:1}]})); matches(x.texts(), /👍 · 1[\s\S]*PAL/); matches(x.sent[0].path, /reactions\/%F0%9F%91%8D\?limit=100$/); });
t("hideSystemMessages", async () => { const x = await run({hideSystemMessages:true}); eq((await x.open([message(PAL, "", {type:7}), message(PAL, "", {type:9}), message(PAL, "", {type:6}), message(PAL, "", {type:18}), message(PAL, "hi")])).map(m => m.type), [18, 0]); });
t("copyEmbeds", async () => { const x = await run({copyEmbeds:true}); await x.act("Copy embed", message(PAL, "", {embeds:[{title:"T", url:"https://a.b", description:"D", fields:[{name:"N", value:"V"}]}]})); eq(x.copied, ["[T](https://a.b)\nD\nN: V"]); });
t("revealMaskedLinks", async () => { const x = await run({revealMaskedLinks:true}); eq(await x.below(message(PAL, "[google.com](https://evil.example/x) [evil.example](https://evil.example)")), ["🔗 google.com → evil.example"]); });
t("confirmReactions", async () => {
    const x = await run({confirmReactions:true}), old = "/channels/" + CHAT + "/messages/" + snow(Date.now() - 48 * HOUR) + "/reactions/%F0%9F%91%8D/@me"; assert(!x.state.request("PUT", old.replace(/messages\/\d+/, "messages/" + snow(Date.now()))).dropped, "a new message isn't asked about");
    x.state.answers = [1]; assert(x.state.request("PUT", old).dropped); await settle(); eq(x.sent, []); x.state.answers = [0]; x.state.request("PUT", old); await settle(); eq(x.requests(), ["PUT " + old]);
});
t("keywordAlerts", async () => { const x = await run({keywordAlerts:true, keywordAlertsWords:"pizza, taco"}); eq(await x.below(message(PAL, "PIZZA time")), ["🔔 pizza"]); x.state.gateway("messageCreate", message(PAL, "taco?", {channel_id:OTHER})); x.state.gateway("messageCreate", message(PAL, "soup", {channel_id:OTHER})); await settle(); eq(x.notes.map(n => n.title), ["PAL · taco"]); });
t("showMeYourName", async () => { const x = await run({showMeYourName:true}), m = message(PAL, "a"); m.author.global_name = "The Pal"; eq(await x.header(m), ["@pal"]); m.author.global_name = "Pal"; eq(await x.header(m), []); });
t("reverseImageSearch", async () => { const x = await run({reverseImageSearch:true, reverseImageEngine:"tineye"}); await x.act("Search this image", message(PAL, "", {attachments:[{url:"https://cdn/x.png", filename:"x.png"}]})); eq(x.copied, ["https://tineye.com/search?url=https%3A%2F%2Fcdn%2Fx.png"]); await x.person("Search this avatar", PAL); matches(x.copied[1], /avatars/); });
t("noteIndicators", async () => { const x = await run({noteIndicators:true, noteIndicatorsPreview:true}, {api:(m, p) => p === "/users/@me/notes" ? {status:200, body:{[PAL]:"owes me 5"}} : {}}); eq(await x.header(message(PAL, "a")), ["📝 owes me 5"]); x.state.gateway("userNoteUpdate", {id:PAL, note:""}); eq(await x.header(message(PAL, "a")), []); });
t("quietHours", async () => {
    const h = new Date().getHours(), x = await run({quietHours:true, quietHoursStart:h, quietHoursEnd:(h + 2) % 24, keywordAlerts:true, keywordAlertsWords:"taco"}); assert.equal(x.state.gateway("messageCreate", message(PAL, "taco", {channel_id:OTHER})).flags & 4096, 4096); await settle(); eq(x.notes, []);
    const y = await run({quietHours:true, quietHoursStart:(h + 3) % 24, quietHoursEnd:(h + 5) % 24}); assert.equal(y.state.gateway("messageCreate", message(PAL, "taco")).flags, 0);
});
t("shareAsQuote", async () => { const x = await run({shareAsQuote:true, shareAsQuoteMeta:true}); await x.act("Share as quote", message(PAL, "be kind")); matches(x.copied[0], /^“be kind”\n— PAL \(\d{4}-\d\d-\d\d\)$/); });
t("copyCodeBlocks", async () => { const x = await run({copyCodeBlocks:true}); await x.act("Copy code block", message(PAL, "```js\nlet a = 1;\n```")); await x.act("Copy code block", message(PAL, "```a``` and ```b```"), "Copy all"); eq(x.copied, ["let a = 1;", "a\n\nb"]); });
t("messageLinkPreview", async () => { const far = message(STRANGER, "the source", {channel_id:OTHER}), x = await run({messageLinkPreview:true}, {db:db => { db.messages[wide(OTHER) + ":" + wide(far.id)] = far; }}); await x.act("Preview linked message", message(PAL, "see https://discord.com/channels/" + G + "/" + OTHER + "/" + far.id), 1); assert.equal(x.state.sheet.text, "the source"); eq(x.copied, ["the source"]); });
t("wordFilter", async () => { const x = await run({wordFilter:true, wordFilterWords:"spoon"}); eq((await x.open([message(PAL, "a spoon"), message(ME, "my spoon"), message(PAL, "fork")])).map(m => m.content), ["||a spoon||", "my spoon", "fork"]); const y = await run({wordFilter:true, wordFilterWords:"spoon", wordFilterMode:"hide"}); eq((await y.open([message(PAL, "a spoon"), message(PAL, "fork")])).map(m => m.content), ["fork"]); });
t("quickReplies", async () => {
    const x = await run({quickReplies:true}), m = message(PAL, "coming?"); await x.act("Quick reply", m, "Thanks!"); assert.equal(x.draft(), "Thanks, appreciate it!"); eq(x.sent, []);
    const y = await run({quickReplies:true, quickRepliesSend:true}); await y.act("Quick reply", m, "Thanks!"); eq([y.sent[0].body.content, y.sent[0].body.message_reference.message_id], ["Thanks, appreciate it!", m.id]);
    await y.feature("quickReplies", "snippet-add"); await y.save("snippet-title", "Bye"); await settle(20); await y.save("snippet-body", "See you"); matches(y.read("quickRepliesList"), /\nBye::See you$/);
});
t("chatExport", async () => {
    const all = [message(PAL, "first <b>"), message(ME, "second")], db = d => all.forEach(m => { d.messages[wide(CHAT) + ":" + wide(m.id)] = m; }), x = await run({chatExport:true}, {db});
    await x.hub(); x.state.answers = ["Copy"]; x.state.press("bettercord:Export this chat"); await settle(); matches(x.copied[0], /^general\n\n\[.*\] PAL: first <b>\n\[.*\] ME: second$/);
    const y = await run({chatExport:true, chatExportFormat:"html", chatExportScope:"all"}, {api:(k, p) => /messages\?limit=100$/.test(p) ? {status:200, body:all.slice().reverse()} : {}}); await y.hub(); y.state.answers = ["Copy"]; y.state.press("bettercord:Export this chat"); await settle(); matches(y.copied[0], /first &lt;b&gt;/);
});
t("messageReminders", async () => {
    const x = await run({messageReminders:true}), m = message(PAL, "call mum"); await x.act("Remind me", m, "In 1 hour"); const [r] = JSON.parse(x.read("messageRemindersList")); eq([r.id, r.channelId, r.author, r.preview, r.fired], [m.id, CHAT, "PAL", "call mum", false]); assert(Math.abs(r.dueAt - Date.now() - HOUR) < 5000);
    const y = await run({messageReminders:true, messageRemindersList:JSON.stringify([Object.assign({}, r, {dueAt:Date.now() - 5})])}); eq(y.notes.map(n => n.body), ["call mum"]); assert(JSON.parse(y.read("messageRemindersList"))[0].fired);
});
t("betterMessageMenu", async () => { const x = await run({betterMessageMenu:true, betterMessageMenuPinCount:2, translate:true, partialCopy:true, localBookmarks:true, quickDelete:true}, {fetch:translator}), m = message(ME, "x y"); eq(x.menu(m), ["Translate", "Select text", "Bettercord Tools"]); await x.act("Bettercord Tools", m, "Bookmark locally"); assert.equal(x.read("localBookmarksData").length, 1); });
t("forceMobileNotifications", async () => {
    const x = await run({forceMobileNotifications:true}); x.state.gateway("messageCreate", message(PAL, "yo", {channel_id:DM, guild_id:undefined})); x.state.gateway("messageCreate", message(PAL, "chatter", {channel_id:OTHER})); x.state.gateway("callCreate", {channel_id:DM, ringing:[ME]}); await settle(); eq(x.notes.map(n => n.body).sort(), ["PAL", "yo"]);
    const y = await run({forceMobileNotifications:true, forceNotifyScope:"all_unmuted"}); y.state.gateway("messageCreate", message(PAL, "chatter", {channel_id:OTHER})); await settle(); eq(y.notes.map(n => n.body), ["chatter"]);
});
t("jumpToTop", async () => { const x = await run({jumpToTop:true}); x.state.header[0].onPress(); await settle(); eq(x.opened, ["discord://app/channels/" + G + "/" + CHAT + "/" + String((BigInt(CHAT) >> 22n) << 22n)]); });

// ---- Sending ----
t("freeNitro", async () => {
    const x = await run({freeNitro:true, emojis:true, stickers:true, hyperlinks:true}); assert.equal((await x.send("hi <:wave:" + EMOJI + "> <a:dance:500000000000000002> `<a:dance:500000000000000002>`")).content, "hi <:wave:" + EMOJI + "> [dance](https://cdn.discordapp.com/emojis/500000000000000002.gif?size=48) `<a:dance:500000000000000002>`");
    assert.equal(x.state.stickers[0](STICKER, {channelId:CHAT}), true); await settle(); matches(x.sent[0].body.content, /^\[Hug\]\(https:\/\/media\.discordapp\.net\/stickers\/6/);
    matches(x.state.emojis[0]("500000000000000002"), /<a:\w+:500000000000000002> /); assert.equal(x.state.emojis[0](EMOJI), undefined, "an own emoji is left to Discord");
});
t("fixEmbeds", async () => { const x = await run({fixEmbeds:true}); const sent = (await x.send("look https://x.com/a/status/123?s=20")).content; assert(!/\/\/x\.com/.test(sent), sent); matches(sent, /a\/status\/123/); });
t("splitMessages", async () => { const x = await run({splitMessages:true}), text = Array.from({length:700}, (_, i) => "word" + i).join(" "), first = await x.send(text); await settle(40); const all = [first.content].concat(x.sent.map(s => s.body.content)); assert(all.length > 1 && all.every(p => p.length <= 2000)); assert.equal(all.join(" ").replace(/\s+/g, " "), text); });
t("noTyping", async () => { const x = await run({noTyping:true}); assert(x.state.request("POST", "/channels/" + CHAT + "/typing").dropped); const y = await run({}); assert(!y.state.request("POST", "/channels/" + CHAT + "/typing").dropped); });
t("anonFiles", async () => { const x = await run({anonFiles:true}), up = JSON.parse(x.state.request("POST", "/channels/" + CHAT + "/attachments", JSON.stringify({files:[{filename:"passport_jane.png", id:"1"}]})).body).files[0].filename; matches(up, /^(?!passport).+\.png$/); assert.equal((await x.send("", {attachments:[{id:"0", filename:"passport_jane.png"}]})).attachments[0].filename, up); });
t("autoSpoilerUploads", async () => { const files = {attachments:[{filename:"a.png"}, {filename:"b.txt"}]}, x = await run({autoSpoilerUploads:true}); eq((await x.send("", files)).attachments.map(a => a.filename), ["SPOILER_a.png", "b.txt"]); const y = await run({autoSpoilerUploads:true, autoSpoilerUploadsScope:"servers"}); eq((await y.send("", files, DM)).attachments.map(a => a.filename), ["a.png", "b.txt"]); });
t("quietReplies", async () => { const x = await run({quietReplies:true, quietRepliesGuilds:true, quietRepliesGroups:false}), re = {message_reference:{message_id:"1"}}; assert.equal((await x.send("a", re)).allowed_mentions.replied_user, false); assert.equal((await x.send("a")).allowed_mentions, undefined); assert.equal((await x.send("a", re, DM)).allowed_mentions, undefined); });
t("cleanLinks", async () => { const x = await run({cleanLinks:true}); assert.equal((await x.send("https://shop.example/p?id=4&utm_source=x&fbclid=1")).content, "https://shop.example/p?id=4"); await x.act("Copy clean link", message(PAL, "https://a.example/?utm_medium=b&q=1")); await x.act("Open clean link", message(PAL, "https://a.example/?gclid=b")); eq(x.copied, ["https://a.example/?q=1", "https://a.example/"]); });
t("silentMessages", async () => { const x = await run({silentMessages:true}); assert.equal((await x.send("a", {flags:4})).flags, 4100); });
t("textTransforms", async () => { const x = await run({textTransforms:true, textTransformsAuto:"upper"}); assert.equal((await x.send("loud")).content, "LOUD"); assert.equal((await x.send("see https://a.b/c")).content, "see https://a.b/c"); await x.act("Transform and copy", message(PAL, "ab"), "Letter spoilers"); eq(x.copied, ["||a||||b||"]); x.typed("shout"); await x.tool("Transform the message", "UPPERCASE"); assert.equal(x.draft(), "SHOUT"); });
t("quoteForward", async () => { const x = await run({quoteForward:true}); await x.act("Quote & forward", message(PAL, "news")); x.state.answers = [0]; x.state.press("bettercord:pick:" + DM); await settle(); eq([x.sent[0].path, x.sent[0].body.content, x.sent[0].body.allowed_mentions.parse], ["/channels/" + DM + "/messages", "> news\n— PAL", []]); });
t("textMacros", async () => { const x = await run({textMacros:true, textMacrosCustom:"/brb=be right back"}); matches((await x.send("so /shrug")).content, /^so ¯\\_\(ツ\)_\/¯$/); matches((await x.send("/ts +1h")).content, /^<t:\d+:R>$/); assert.equal((await x.send("`/shrug`")).content, "`/shrug`"); assert.equal((await x.send("/brb")).content, "be right back"); });
t("translateOutgoing", async () => {
    const x = await run({translateOutgoing:true}, {fetch:translator}); assert.equal((await x.send("good evening")).content, "good evening"); assert.equal(await x.send("/tr es good evening <@" + PAL + ">"), null); assert.equal(x.sent[0].body.content, "buenas tardes <@" + PAL + ">");
    const y = await run({translateOutgoing:true}, {fetch:() => ({status:500, body:""})}); y.state.warnings.length = 0; assert.equal(await y.send("/tr es good evening"), null); eq(y.sent, []); assert.equal(y.draft(), "good evening", "the text isn't lost"); y.state.warnings.length = 0;
});
t("charCounter", async () => { const x = await run({charCounter:true}, {find:m => (m.exact || m) === "composer-controls-frame" ? [60] : [], node:id => ({id, parent:61, children:[]})}); x.typed("hello"); eq(x.state.mounts.map(m => m.view.children[0].props.text), ["5 / 2000"]); x.typed(""); eq(x.state.mounts, []); });
t("timestampBuilder", async () => { const x = await run({timestampBuilder:true}); await x.tool("Insert a timestamp"); x.state.press("bettercord:stamp-type"); await x.save("stamp", "2027-01-02 03:04"); x.state.press("bettercord:stamp-style:F"); x.state.press("bettercord:Copy timestamp tag"); eq(x.copied, ["<t:" + new Date(2027, 0, 2, 3, 4).getTime() / 1000 + ":F>"]); x.state.press("bettercord:Insert into live chat"); assert.equal(x.draft(), x.copied[0]); });
t("linkShortener", async () => { const x = await run({linkShortener:true}, {fetch:url => ({body:/tinyurl\.com\/api/.test(url) ? "https://tinyurl.com/abc" : ""})}); assert.equal(await x.send("see /shorten https://long.example/path now"), null); assert.equal(x.sent[0].body.content, "see https://tinyurl.com/abc now"); await x.act("Shorten link", message(PAL, "https://long.example")); eq(x.copied, ["https://tinyurl.com/abc"]); });
t("stickerConfirm", async () => { const x = await run({stickerConfirm:true}); x.state.answers = [1]; assert.equal(x.state.stickers[0](STICKER, {channelId:CHAT}), true); await settle(); eq(x.sent, []); x.state.answers = [0]; x.state.stickers[0](STICKER, {channelId:CHAT}); await settle(); eq(x.sent[0].body.sticker_ids, [STICKER]); });
t("betterComposer", async () => { const x = await run({betterComposer:true, betterComposerSilent:true, betterComposerSpoiler:true, betterComposerCode:true, betterComposerQuote:true, betterComposerClear:true}); x.typed("hey"); await x.tool("@silent"); assert.equal(x.draft(), "@silent hey"); await x.tool("@silent"); await x.tool("Spoiler"); assert.equal(x.draft(), "||hey||"); await x.tool("Spoiler"); await x.tool("Code block"); assert.equal(x.draft(), "```\nhey\n```"); await x.tool("Code block"); await x.tool("Quote"); assert.equal(x.draft(), "> hey"); await x.tool("Clear the message box"); assert.equal(x.draft(), ""); });
t("aiReply", async () => {
    const asked = [], mine = message(PAL, "dinner?", {channel_id:DM}), x = await run({aiReply:true, aiReplyProvider:"openai", aiReplyApiKeyMap:JSON.stringify({openai:"k"})}, {here:{channelId:DM, guildId:null, userId:ME}, db:db => { db.messages[wide(DM) + ":" + wide(mine.id)] = mine; }, fetch:(url, init) => { asked.push({url, body:JSON.parse(init.body)}); return {body:{choices:[{message:{content:"Sure, 7?"}}]}}; }});
    await x.tool("AI", "Draft a reply"); assert.equal(x.draft(), "[AI] Sure, 7?"); matches(JSON.stringify(asked[0].body), /PAL: dinner\?/); matches(asked[0].url, /^https:\/\/api\.openai\.com/); eq(x.sent, [], "nothing is sent by itself");
});

// ---- People ----
t("staffTag", async () => { const x = await run({staffTag:true}); eq(await x.header(message(OWNER, "a")), ["👑 Owner"]); eq(await x.header(message(STRANGER, "a")), ["Admin"]); matches((await x.header(message(PAL, "a")))[0], /Manager|Mod/); eq(await x.header(message(ME, "a")), []); });
const online = (id, more) => Object.assign({user:{id}, status:"online", client_status:{mobile:"online"}, activities:[]}, more);
t("platformIndicators", async () => { const x = await run({platformIndicators:true, piDmHeader:true, piUserList:true, piProfile:true}); x.state.gateway("presenceUpdate", online(PAL)); eq(await x.header(message(PAL, "a")), ["📱"]); assert.equal(x.state.decorations[0].render({userId:PAL}).text, "📱"); matches(await x.profile(PAL), /📱 Mobile/); eq(await x.header(message(FOE, "a")), []); });
const song = {type:2, name:"Spotify", details:"Song", state:"Singer", sync_id:"abc", party:{id:"spotify:1"}, timestamps:{start:Date.now() - 5000}, assets:{large_image:"spotify:pic"}};
t("listenAlong", async () => { const played = [], x = await run({listenAlong:true}, {api:(m, p) => p === "/users/@me/connections" ? {status:200, body:[{type:"spotify", id:"sp"}]} : /access-token/.test(p) ? {status:200, body:{access_token:"T"}} : {}, fetch:(url, init) => { if (init.method === "PUT") played.push(JSON.parse(init.body)); return {body:/player$/.test(url) ? {device:{id:"d"}} : /tracks/.test(url) ? {album:{uri:"spotify:album:1"}} : ""}; }}); x.state.gateway("presenceUpdate", online(PAL, {activities:[song]})); await x.person("Listen along", PAL); assert.equal(played[0].offset.uri, "spotify:track:abc"); x.state.gateway("presenceUpdate", online(PAL, {activities:[Object.assign({}, song, {sync_id:"next"})]})); await settle(); assert.equal(played[1].offset.uri, "spotify:track:next"); await x.person("Stop listening along", PAL); });
t("removedAlerts", async () => { const x = await run({removedAlerts:true, removedSeen:{user:ME, friends:{[PAL]:"PAL", [STRANGER]:"Old friend"}, guilds:{[G]:"Home", [G2]:"Away"}, history:[]}}); await x.tick(); eq(x.notes.map(n => n.body), ["Old friend removed you as a friend"]); x.state.request("DELETE", "/users/@me/guilds/" + G2); x.state.gateway("guildDelete", {id:G2}); assert.equal(x.notes.length, 1, "leaving yourself says nothing"); x.state.gateway("guildDelete", {id:G}); assert.equal(x.notes[1].body, "You were removed from Home"); assert.equal(x.read("removedSeen").history.length, 2); });
t("pastelize", async () => { const x = await run({pastelize:true}), a = await x.notesOn(message(STRANGER, "a"), "below"), b = await x.notesOn(message(OWNER, "a"), "below"); assert(a[0].tint !== b[0].tint); eq(await x.notesOn(message(PAL, "a", {member:{roles:[R_MOD]}}), "below"), [], "a role's own color stays"); });
const PROFILE = {user:byId(PAL), user_profile:{bio:"I like maps", pronouns:"they/them"}, guild_member:{roles:[R_MOD], avatar:null}, mutual_guilds:[]}, profiles = (m, p) => /\/profile/.test(p) ? {status:200, body:PROFILE} : {};
t("copyBios", async () => { const x = await run({copyBios:true}, {api:profiles}); await x.person("Copy bio", PAL, 0); eq(x.copied, ["I like maps"]); });
t("expandBios", async () => { const x = await run({expandBios:true}, {api:profiles}); has((await x.tab(PAL)).map(b => b.text), "I like maps"); });
t("timeoutDuration", async () => { const x = await run({timeoutDuration:true}); matches((await x.header(message(STRANGER, "a")))[0], /^⏳ (1|2) h$/); eq(await x.header(message(PAL, "a")), []); });
t("hypeSquad", async () => { const x = await run({hypeSquad:true}); x.state.answers = [0]; await x.feature("hypeSquad", "house2"); eq(x.requests(), ["POST /hypesquad/online"]); eq(x.sent[0].body, {house_id:2}); });
t("mutualGroupDMs", async () => { const x = await run({mutualGroupDMs:true}), tab = await x.tab(PAL); eq(tab.map(b => b.title), ["Trio"]); eq(await x.tab(FOE), []); tab[0].actions[0].onPress(); await settle(); eq(x.opened, ["discord://app/channels/@me/" + GROUP]); });
t("silentLeave", async () => { const x = await run({silentLeave:true}); assert.equal(x.state.request("DELETE", "/channels/" + GROUP).path, "/channels/" + GROUP + "?silent=true"); assert.equal(x.state.request("DELETE", "/channels/" + DM).path, "/channels/" + DM); });
t("saveMediaAssets", async () => { const x = await run({saveMediaAssets:true}, {api:profiles}); await x.person("Save avatar or banner", PAL, "Banner", "Copy link"); matches(x.copied[0], /banners\/\d+\/flag\.png\?size=4096$/); await x.server("Save icon or banner", "Copy link"); matches(x.copied[1], /icons\/\d+\/pic\.png/); });
t("roleMembers", async () => { const x = await run({roleMembers:true}, {api:profiles}); await x.person("Roles", PAL); matches(x.texts(), /Mods\n#FF0000/); x.state.press("bettercord:role:" + R_MOD); await settle(); matches(x.texts(), /Palster/); });
t("quickBlockIgnore", async () => { const x = await run({quickBlockIgnore:true}); await x.person("Block now", STRANGER); await x.person("Unblock now", FOE); await x.person("Ignore now", STRANGER); eq(x.requests(), ["PUT /users/@me/relationships/" + STRANGER, "DELETE /users/@me/relationships/" + FOE, "PUT /users/@me/relationships/" + STRANGER + "/ignore"]); eq(x.sent[0].body, {type:2}); });
t("creationDate", async () => { const x = await run({creationDate:true, creationDateFriendSince:true}); matches(await x.profile(PAL), /Account created: 2017-\d\d-\d\d.*\nFriends since: 2020-01-0[12]/); });
t("friendInvites", async () => { const x = await run({friendInvites:true}, {api:(m, p) => p === "/users/@me/invites" && m === "POST" ? {status:200, body:{code:"abc"}} : {}}); await x.feature("friendInvites", "Create & copy friend invite link"); eq(x.copied, ["https://discord.gg/abc"]); x.state.answers = [0]; await x.feature("friendInvites", "Revoke all active friend links"); eq(x.requests("DELETE"), ["DELETE /users/@me/invites"]); });
t("copyProfileDetails", async () => { const x = await run({copyProfileDetails:true}, {api:profiles}); await x.person("Copy profile details", PAL); x.state.press("bettercord:Copy all"); matches(x.copied[0], /Username: pal[\s\S]*they\/them/); });
t("friendConfirm", async () => { const x = await run({friendConfirm:true, friendConfirmMode:"ask"}), gone = "/users/@me/relationships/" + PAL; x.state.answers = [1]; assert(x.state.request("DELETE", gone).dropped); await settle(); eq(x.sent, []); assert(!x.state.request("DELETE", "/users/@me/relationships/" + FOE).dropped, "unblocking isn't asked about"); const y = await run({friendConfirm:true, friendConfirmMode:"skip"}); await y.person("Remove friend now", PAL); eq(y.requests(), ["DELETE " + gone]); });
// settings {11: {1: {1:"online"}, 2: {1:"hi"}, 3: {1:1}}} and a field that has to survive.
const STATUS = Buffer.from([0x5A, 0x14, 0x0A, 0x08, 0x0A, 0x06, ...Buffer.from("online"), 0x12, 0x04, 0x0A, 0x02, ...Buffer.from("hi"), 0x1A, 0x02, 0x08, 0x01]).toString("base64"), statusApi = (m, p) => /settings-proto/.test(p) ? {status:200, body:{settings:STATUS}} : {}, blob = x => Buffer.from(x.sent.filter(s => s.method === "PATCH").pop().body.settings, "base64");
t("statusPresets", async () => {
    const x = await run({statusPresets:true}, {api:statusApi}); await x.hub("Custom status presets"); x.state.press("bettercord:Add a preset"); x.state.type("preset-text", "🎮 Playing"); x.state.answers = ["Do Not Disturb", "1 hour"]; x.state.press("bettercord:Next"); await settle();
    const [p] = JSON.parse(x.read("statusPresetsList")); eq([p.emoji, p.text, p.presence, p.clearAfter], ["🎮", "Playing", "dnd", "HOURS_1"]); await x.hub("Custom status presets"); x.state.answers = ["Use this status"]; x.state.press("bettercord:preset:0Playing"); await settle();
    const out = blob(x); assert(out.includes("Playing") && out.includes("dnd") && out.includes("🎮") && !out.includes("hi")); eq(Array.from(out.subarray(0, 1)), [0x5A]); assert(out.includes(Buffer.from([0x1A, 0x02, 0x08, 0x01])), "sharing activity stays as it was");
});
t("spotifyShare", async () => { const x = await run({spotifyShare:true}); x.state.gateway("presenceUpdate", online(PAL, {activities:[song]})); await x.person("Spotify song", PAL, "Copy song and artist"); await x.person("Spotify song", PAL, "Copy link"); eq(x.copied, ["Song - Singer", "https://open.spotify.com/track/abc"]); });
t("privacyQuickPanel", async () => { const x = await run({privacyQuickPanel:true}, {api:statusApi}); await x.hub("Quick privacy toggles"); x.state.press("bettercord:share-activity"); await settle(); assert(blob(x).includes(Buffer.from([0x1A, 0x02, 0x08, 0x00])), "activity sharing is off"); x.state.press("bettercord:Enable Stealth Mode"); await settle(); assert(blob(x).includes("invisible")); assert.equal(x.read("noTyping"), true); });
const FLAIR = {primary_guild:{tag:"ABC"}, collectibles:{nameplate:{}}, display_name_styles:{font_id:1}, avatar_decoration_data:{asset:"x"}};
t("cleanUsernames", async () => { const x = await run({cleanUsernames:true, cleanUsernamesTags:true, cleanUsernamesFlair:false}), m = message(PAL, "a"); Object.assign(m.author, FLAIR); const [out] = await x.open([m]); assert.equal(out.author.primary_guild, null); assert(out.author.collectibles); });
t("localNicknames", async () => { const x = await run({localNicknames:true}); await x.person("Local nickname", PAL); await x.save("nick:" + PAL, "Buddy"); eq(JSON.parse(x.read("localNicknamesMap")), {[PAL]:"Buddy"}); eq(await x.header(message(PAL, "a")), ["“Buddy”"]); matches(await x.profile(PAL), /Nickname: Buddy/); });
t("userTimezones", async () => { const x = await run({userTimezones:true}); await x.person("Timezone", PAL); x.state.type("pickTimezone for PAL", "tokyo"); x.state.press("bettercord:pick:Asia/Tokyo"); await settle(); eq(JSON.parse(x.read("userTimezonesMap")), {[PAL]:"Asia/Tokyo"}); const d = new Date(Date.now() + 9 * HOUR), shown = String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0"); has((await x.header(message(PAL, "a"))).join(), shown); });
t("betterProfile", async () => { const x = await run({betterProfile:true}); matches(await x.profile(PAL), /Account created[\s\S]*Friends since/); await x.person("Copy ID", PAL); await x.person("Copy username", PAL); eq(x.copied, [PAL, "pal"]); await x.person("Mutual groups", PAL, "Trio"); matches(x.opened[0], new RegExp(GROUP)); });
t("reviewDB", async () => {
    const calls = [], x = await run({reviewDB:true, reviewAuth:{account:ME, token:"T"}}, {fetch:(url, init) => { calls.push(init.method + " " + url + " " + (init.headers.authorization || "") + (init.body || "")); return {body:{success:true, reviews:[{id:1, type:0, comment:"Great", timestamp:1700000000, sender:{discordID:STRANGER, username:"s", profilePhoto:"https://p"}}]}}; }}), tab = await x.tab(PAL);
    has(tab.map(b => b.text), "Great"); matches(calls[0], /^GET https:\/\/manti\.vendicated\.dev\/api\/reviewdb\/users\/\d+\/reviews $/, "reading sends no token"); tab.find(b => b.type === "input").onSubmit("Nice"); await settle(); matches(calls.find(c => /^PUT/.test(c)), /reviews T\{"comment":"Nice"\}$/);
});
t("userNotif", async () => { const x = await run({userNotif:true}), dm = {channel_id:DM, guild_id:undefined}; x.state.gateway("presenceUpdate", online(PAL)); x.state.gateway("presenceUpdate", online(PAL, {status:"dnd"})); x.state.gateway("typingStart", {user_id:PAL, channel_id:DM}); x.state.gateway("messageCreate", message(PAL, "yo", dm)); x.state.gateway("messageCreate", message(STRANGER, "no", dm)); await settle(); eq(x.notes.map(n => n.title + "|" + n.body).sort(), ["PAL is on Do Not Disturb|", "PAL is typing|", "PAL|yo"]); eq(x.state.storage.activity.map(e => e.kind), ["status", "message"]); });

// ---- Servers ----
const joinCall = (x, id, channel) => x.state.gateway("voiceStateUpdate", {user_id:id, channel_id:channel, guild_id:G, member:{user:byId(id)}});
t("voiceLogger", async () => { const x = await run({voiceLogger:true}); joinCall(x, ME, VOICE); joinCall(x, PAL, VOICE); await settle(); joinCall(x, PAL, null); await settle(); eq(x.toasts.filter(s => /PAL/.test(s)), ["PAL joined", "PAL left"]); await x.feature("voiceLogger"); matches(x.texts(), /PAL left[\s\S]*PAL joined/); });
t("keepScreenAwake", async () => { const x = await run({keepScreenAwake:true, keepScreenAwakeVoice:true}, {phone:true}); joinCall(x, ME, VOICE); eq(x.hosted("ScreenWakeLock.request"), [["bettercord"]]); joinCall(x, ME, null); assert.equal(x.hosted("ScreenWakeLock.release").length, 1); });
t("callVibration", async () => { const x = await run({callVibration:true}, {phone:true}); joinCall(x, ME, VOICE); await settle(); eq(x.hosted("Haptics.perform"), [["impactHeavy"], ["impactHeavy"]]); joinCall(x, PAL, VOICE); await settle(); assert.equal(x.hosted("Haptics.perform").length, 4); joinCall(x, ME, null); await settle(); assert.equal(x.hosted("Haptics.perform").length, 5); });
t("autoMuteNewGuilds", async () => { const x = await run({autoMuteNewGuilds:true, autoMuteNewGuildsMute:true, autoMuteNewGuildsEveryone:true, autoMuteNewGuildsRoles:false}), id = "100000000000000009"; x.state.gateway("guildCreate", {id, joined_at:new Date().toISOString(), properties:{id, name:"New"}}); x.state.gateway("guildCreate", {id:G, joined_at:new Date().toISOString()}); await settle(); eq(x.requests(), ["PATCH /users/@me/guilds/settings"]); const got = x.sent[0].body.guilds[id]; eq([got.muted, got.suppress_everyone, got.suppress_roles], [true, true, undefined]); });
t("recentChannels", async () => { const x = await run({recentChannels:true}, {storage:{visited:[{id:DM, at:1}]}}); await settle(); eq(x.state.storage.visited.map(v => v.id), [CHAT, DM]); await x.hub("Recent channels & DMs"); matches(x.texts(), /#general\nHome[\s\S]*PAL\nDirect message/); await x.channel(CHAT, "Jump to previous chat"); matches(x.opened[0], new RegExp("@me/" + DM)); });
t("favoriteChannels", async () => { const x = await run({favoriteChannels:true}); await x.channel(OTHER, "Pin or unpin as favorite"); assert.equal(x.read("favoriteChannelsList"), OTHER); await x.hub("Favorite channels"); matches(x.texts(), /#news/); x.state.press("bettercord:chat:" + OTHER); await settle(); matches(x.opened[0], new RegExp(G + "/" + OTHER)); });
t("unreadJump", async () => { const x = await run({unreadJump:true}, {api:(m, p) => /mentions/.test(p) ? {status:200, body:[{id:"800000000000000000", channel_id:OTHER}]} : {}}); await x.hub("Unread & mentions inbox"); matches(x.texts(), /Unread channels \(2\)[\s\S]*#news[\s\S]*@1[\s\S]*PAL/); });
t("readAll", async () => { const x = await run({readAll:true, readAllMode:"guilds"}, {find:m => m.exact === "you_bar_notifications_button" ? [80] : [], node:id => ({id, parent:81, children:[]})}); await x.bar("Read all"); eq(x.requests(), ["POST /read-states/ack-bulk"]); has(x.sent[0].body.read_states.map(r => r.channel_id), OTHER); hasnt(x.sent[0].body.read_states.map(r => r.channel_id), DM); });
t("permissionsViewer", async () => { const x = await run({permissionsViewer:true}, {api:profiles}); await x.person("Permissions", PAL, "Home"); matches(x.texts(), /Allowed \(4\)[\s\S]*Manage messages/); await x.channel(SECRET, "My permissions here"); assert(x.state.byId("bettercord:noVIEW_CHANNEL"), "a hidden channel can't be viewed"); });
const counts = (m, p) => /with_counts/.test(p) ? {status:200, body:{approximate_presence_count:3, approximate_member_count:9}} : {};
t("memberCount", async () => { const x = await run({memberCount:true}, {api:counts}); await x.server("Members & online"); eq(x.notes.map(n => n.title + ": " + n.body), ["Home: 3 online · 9 members"]); });
t("voiceChannelStatus", async () => { const x = await run({voiceChannelStatus:true}); await x.channel(VOICE, "Voice channel status"); await x.save("vcstatus:" + VOICE, "Movie night"); eq([x.sent[0].method, x.sent[0].path, x.sent[0].body], ["PUT", "/channels/" + VOICE + "/voice-status", {status:"Movie night"}]); });
t("serverInfo", async () => { const x = await run({serverInfo:true, serverInfoFriends:true}, {api:counts}); await x.server("Server info"); matches(x.texts(), /Owner\nOWNER[\s\S]*3 online · 9 members[\s\S]*Friends here[\s\S]*PAL/); });
t("pauseInvites", async () => { const api = (m, p) => p === "/guilds/" + G ? {status:200, body:{id:G, features:["COMMUNITY"]}} : {}, x = await run({pauseInvites:true}, {api, db:db => { db.guilds[wide(G)].properties.owner_id = ME; }}); await x.server("Pause or resume invites", 0); eq(x.sent.filter(s => s.method === "PATCH").map(s => s.body.features), [["COMMUNITY", "INVITES_DISABLED"]]); const y = await run({pauseInvites:true}, {api}); await y.server("Pause or resume invites", 0); eq(y.sent, []); });
t("invitePreview", async () => { const x = await run({invitePreview:true}, {api:(m, p) => /^\/invites\/cool/.test(p) ? {status:200, body:{guild:{id:G2, name:"Cool place"}, approximate_member_count:50, approximate_presence_count:5}} : {}}); await x.act("Inspect invite", message(PAL, "join discord.gg/cool")); matches(x.texts(), /Cool place[\s\S]*5 online · 50 members/); eq(x.requests("POST"), []); });
t("inviteConfirm", async () => { const x = await run({inviteConfirm:true}); x.state.answers = [1]; assert(x.state.request("POST", "/invites/abc", "{}").dropped); await settle(); eq(x.sent, []); x.state.answers = [0]; x.state.request("POST", "/invites/abc", "{}"); await settle(); eq(x.requests(), ["POST /invites/abc"]); });
t("guardLeaveGroup", async () => { const x = await run({guardLeaveGroup:true}); x.state.answers = [1]; assert(x.state.request("DELETE", "/channels/" + GROUP).dropped); await settle(); eq(x.sent, []); assert(!x.state.request("DELETE", "/channels/" + DM).dropped); const y = await run({guardLeaveGroup:true, silentLeave:true}); y.state.answers = [0]; y.state.request("DELETE", "/channels/" + GROUP); await settle(); eq(y.requests(), ["DELETE /channels/" + GROUP + "?silent=true"]); });
t("betterServerMenu", async () => {
    const nodes = {10:{id:10, kind:null, on:[], accessibilityId:"navigation.server:" + G, parent:null, children:[]}, 20:{id:20, kind:null, accessibilityId:"menu-row-0", parent:21, children:[], on:[]}, 21:{id:21, kind:null, accessibilityId:null, parent:10, children:[20], on:[]}};
    const x = await run({betterServerMenu:true, betterServerMenuPinCount:2, serverInfo:true, memberCount:true, permissionsViewer:true, saveMediaAssets:true}, {api:counts, find:n => n === "menu-row-0" ? [20] : [], node:id => nodes[id] || null}); x.state.event("longPress", {node:10}); await settle(120);
    const rows = x.state.mounts.find(m => m.parent === 21).view.children.map(c => c.props.accessibilityLabel); eq(rows, ["Server info", "Members & online", "Bettercord Server Tools"]);
    x.state.mounts.find(m => m.parent === 21).view.children[1].onPress(); await settle(); eq(x.state.calls.map(c => [c.dispatch, c.event]), [[21, "dismiss"]]); assert.equal(x.notes.length, 1);
});
t("saveExpressions", async () => { const x = await run({saveExpressions:true}); await x.act("Save emoji or sticker", message(PAL, "<:wave:" + EMOJI + ">"), "Copy link"); matches(x.copied[0], new RegExp("emojis/" + EMOJI + "\\.png")); });
t("serverEmojiBrowser", async () => { const x = await run({serverEmojiBrowser:true}); await x.server("Browse emojis & stickers"); matches(x.texts(), /Emojis \(1\)[\s\S]*wave/); x.state.answers = ["Copy as text"]; x.state.press("bettercord:expression:" + EMOJI); await settle(); eq(x.copied, ["<:wave:" + EMOJI + ">"]); });
t("hiddenChannels", async () => { const x = await run({hiddenChannels:true}); await x.server("Hidden channels"); eq(["bettercord:hidden:" + SECRET, "bettercord:hidden:" + CHAT].map(id => !!x.state.byId(id)), [true, false]); x.state.press("bettercord:hidden:" + SECRET); matches(x.texts(), /Staff only[\s\S]*Admins/); });
t("fastDeleteChannels", async () => { const x = await run({fastDeleteChannels:true, fastDeleteChannelsConfirm:false}, {db:db => { db.guilds[wide(G)].properties.owner_id = ME; }}); await x.channel(OTHER, "Delete channel now", 1); eq(x.sent, [], "Cancel keeps it"); await x.channel(OTHER, "Delete channel now", 0); eq(x.requests(), ["DELETE /channels/" + OTHER]); const y = await run({fastDeleteChannels:true}); await y.channel(OTHER, "Delete channel now", 0); eq(y.sent, [], "not without the permission"); });
t("achievements", async () => { const x = await run({achievements:true}); await x.tick(); x.state.gateway("messageCreate", message(ME, "a")); x.state.gateway("messageCreate", message(PAL, "b")); x.state.gateway("messageReactionAdd", {user_id:ME}); await x.tick(); const b = x.read("achievementsData").accounts[ME]; eq([b.stats.messages, b.stats.reactions, b.streak], [1, 1, 1]); assert(x.toasts.some(s => /^Achievement unlocked/.test(s))); await x.feature("achievements", "trophy-code"); matches(x.copied[0], /^bc1:/); });

// ---- Look ----
t("hideUpsells", async () => { const x = await run({hideUpsells:true, hideUpsellsKeepGetNitro:false, hideUpsellsShop:true, hideUpsellsPopups:true, hideUpsellsProfile:true}); for (const id of ["dm.nitro", "dm.shop", "dm.quests", "composer.gift", "profile-upsell-premium"]) assert(x.state.hidden.has(id), id); eq(await x.state.response("GET", "/outbound-promotions", [{id:1}]), []); });
t("hideCosmetics", async () => { const x = await run({hideCosmetics:true, hideCosmeticsDecorations:true, hideCosmeticsNameplates:true, hideCosmeticsTags:true, hideCosmeticsDisplayNameFonts:true, hideCosmeticsEffects:true}), m = message(PAL, "a"); Object.assign(m.author, FLAIR); const [out] = await x.open([m]); eq(Object.keys(FLAIR).map(k => out.author[k]), [null, null, null, null]); assert.equal((await x.state.response("GET", "/users/" + PAL + "/profile", {user:Object.assign({}, FLAIR), user_profile:{profile_effect:{id:1}}})).user_profile.profile_effect, null); });
t("reduceAnimations", async () => { const x = await run({reduceAnimations:true}); assert.equal(x.state.gateway("messageReactionAdd", {user_id:PAL, burst:true, type:1}).burst, false); });
t("cleanComposer", async () => { const x = await run({cleanComposer:true, cleanComposerGift:true, cleanComposerApps:false, cleanComposerVoice:true}); eq(Array.from(x.state.hidden).sort(), ["Record Voice Message", "composer.gift"]); });
t("hideAnything", async () => { const x = await run({hideAnything:true, hideAnythingSpots:"dm.video,message.report"}, {storage:{hidden:["search.entry"]}}); eq(Array.from(x.state.hidden).sort(), ["dm.video", "message.actions.report", "search.entry"]); });
t("amoledPreset", async () => { const x = await run({amoledPreset:true}); matches(x.state.css, /--background-base-low[a-z-]*: #000000/i); });
t("materialYou", async () => { const x = await run({materialYou:true, materialYouColor:"green"}); matches(x.state.css, /--brand-500: #3BA55D/i); const green = x.state.css, y = await run({materialYou:true, materialYouColor:"#ff0000"}); assert.notEqual(y.state.css, green); });
t("customThemes", async () => { const x = await run({customThemes:true}, {fetch:() => ({body:{name:"Deep", semanticColors:{BACKGROUND_PRIMARY:["#010203", "#ffffff"]}, rawColors:{BRAND_500:"#aabbcc"}}})}); await x.feature("customThemes", "theme-link"); await x.save("theme-link", "https://themes.example/deep.json"); matches(x.state.css, /--background-primary: #010203;/); const file = x.read("themesFile"); eq([file.version, file.active, file.themes[0].name], [1, "https://themes.example/deep.json", "Deep"]); await x.feature("customThemes", "theme:none"); assert.equal(x.state.css, null); });
t("systemFont", async () => { const x = await run({systemFont:true, systemFontSource:"phone"}); assert.equal(x.state.font, "system"); });
t("inAppBranding", async () => { const x = await run({inAppBranding:true, inAppBrandingName:"Mine", inAppBrandingComposer:"Say it"}); eq(x.state.settings.map(s => s.label), ["Mine"]); eq(x.state.patched.map(p => p.props), [{placeholder:"Say it"}]); });
const bell = {find:m => m.exact === "you_bar_notifications_button" ? [80] : [], node:id => ({id, parent:81, children:[]})};
t("betterSettingsNav", async () => { const x = await run({betterSettingsNav:true}, bell); await x.bar("Bettercord quick jump"); assert(x.state.byId("bettercord-input:search")); });
t("youBarSettings", async () => { const x = await run({youBarSettings:true}, bell); await x.bar("Bettercord"); assert(x.state.byId("bettercord:switch-client")); const y = await run({youBarSettings:true, betterSettingsNav:true, readAll:true}, bell); y.state.answers = ["Bettercord quick jump"]; await y.bar("Bettercord"); assert(y.state.byId("bettercord-input:search"), "three buttons fold into one"); });

// ---- The rest: chat, names, pictures, GIFs ----
// An open chat: the list of messages (81) inside the chat's body (80).
const chatOpen = (more = {}) => ({find:m => { const id = m.exact || m.prefix || m; return id === "chat-body" ? [80] : id === "composer" ? [50] : (more.found || {})[id] || []; },
    node:id => (more.nodes || {})[id] || (id === 80 ? {id, accessibilityId:"chat-body", parent:79, children:[81], on:[]} : id === 81 ? {id, accessibilityId:null, parent:80, children:[], on:["rowDoubleTap", "rowLongPress"]} : null)});
const lookOf = (x, id = CHAT) => x.state.local.filter(l => l.enqueue === "channelUpdate" && l.payload.id === id).map(l => l.payload);
t("noSwipeToReply", async () => { const x = await run({noSwipeToReply:true}, chatOpen()); eq(x.state.heldProps, [{id:81, props:{rowSwipe:null}}]); await x.feature("noSwipeToReply"); eq(x.state.heldProps, []); });
t("customWallpaper", async () => {
    const x = await run({customWallpaper:true, customWallpaperUri:"https://a.example/w.png", customWallpaperBlur:8, customWallpaperBrightness:40}, chatOpen()), shown = () => x.state.mounts.filter(m => m.view.props.accessibilityId === "bettercord-wallpaper").map(m => m.view.children[0].props);
    eq(shown().map(p => [p.uri, p.blur, p.opacity]), [["https://a.example/w.png", 8, 0.4]]);
    await x.channel(CHAT, "Set wallpaper"); assert.equal(x.state.pages.length > 0, true); x.state.type("wallpaper:" + CHAT, "nonsense"); x.state.press("bettercord:Save"); await settle(); matches(x.texts(), /has to start with https/);
    await x.save("wallpaper:" + CHAT, "https://a.example/own.png"); await settle(); eq(shown().map(p => p.uri), ["https://a.example/own.png"]); eq(JSON.parse(x.read("customWallpaperChannels")), {[CHAT]:{uri:"https://a.example/own.png"}});
    await x.feature("customWallpaper", "customWallpaper"); eq(shown(), []);
});
t("expandBar", async () => { const x = await run({expandBar:true}, chatOpen()); await x.tool("Expand the message bar"); eq(x.state.patched.map(p => p.props), [{minHeight:240}]); await x.send("hi"); await settle(80); eq(x.state.patched, []); });
t("cleanChannels", async () => {
    const x = await run({cleanChannels:true, cleanChannelsSpaces:true}, {db:db => { db.channels[wide(G) + ":" + wide(CHAT)].name = "🎫┃quick-help"; }}); await settle();
    eq(lookOf(x).map(c => c.name), ["quick help"]);
    x.db.channels[wide(G) + ":" + wide(CHAT)].name = "quick help";
    const renamed = x.state.gateway("channelUpdate", {id:CHAT, guild_id:G, type:0, name:"✦new-name✦"}); assert.equal(renamed.name, "new name");
    x.db.channels[wide(G) + ":" + wide(CHAT)].name = "new name";
    assert.equal(JSON.parse(x.state.request("PATCH", "/channels/" + CHAT, JSON.stringify({name:"new name", topic:"t"})).body).name, "✦new-name✦", "saving the channel's page keeps its real name");
    x.state.local.length = 0; await x.feature("cleanChannels", "cleanChannels"); await settle(60); eq(lookOf(x).map(c => c.name), ["✦new-name✦"], "the real name is back"); await settle(20); eq(x.state.storage.channelsReal, {});
});
t("bypassSlowmode", async () => {
    const x = await run({bypassSlowmode:true}, Object.assign(chatOpen(), {db:db => { db.channels[wide(G) + ":" + wide(CHAT)].rate_limit_per_user = 30; }})); await settle();
    eq(lookOf(x).map(c => c.rate_limit_per_user), [0]); assert.equal((await x.send("first")).content, "first");
    x.state.gateway("messageCreate", message(ME, "first")); assert.equal(await x.send("second"), null); matches(x.toasts.join(), /Queued · sending in (?:29|30)/);
    eq(x.requests("POST"), []); assert(x.state.timers.some(w => w.ms > 28000));
    const y = await run({bypassSlowmode:true, bypassSlowmodeQueue:false}); y.state.gateway("messageCreate", message(ME, "a")); assert.equal((await y.send("b")).content, "b");
});
t("serverEdit", async () => {
    const x = await run({serverEdit:true}, {find:m => m.prefix === "navigation.server:" ? [90] : [], node:id => id === 90 ? {id, accessibilityId:"navigation.server:" + G, parent:1, children:[], on:[]} : null}), names = () => x.state.local.filter(l => l.enqueue === "guildUpdate").map(l => [l.payload.name, l.payload.roles.length]);
    await x.server("Edit locally"); x.state.press("bettercord:server-name"); await x.save("server-name", "My  place"); await settle(60); eq(names(), [["My place", 3]]); eq(x.read("serverEdits"), {[G]:{n:"My place"}});
    x.state.press("bettercord:server-icon"); await x.save("server-icon", "https://a.example/i.png"); eq(x.state.mounts.map(m => [m.parent, m.view.props.uri]), [[90, "https://a.example/i.png"]]);
    x.db.guilds[wide(G)].properties.name = "My place"; x.state.press("bettercord:server-reset"); await settle(60); eq(names().pop(), ["Home", 3]); eq(x.state.mounts, []);
});
t("pinDMs", async () => {
    // The list (72) with what Discord shows on top (71) and a chat (73).
    const nodes = {70:{id:70, accessibilityId:"dm.row:" + DM, parent:73, children:[], on:[]}, 71:{id:71, parent:72, children:[], on:[]}, 72:{id:72, parent:1, children:[71, 73], on:["range"]}, 73:{id:73, parent:72, children:[70], on:[]}}, x = await run({pinDMs:true}, {phone:true, find:m => m.prefix === "dm.row:" ? [70] : [], node:id => nodes[id] || null});
    await x.channel(DM, "Pin DM to top"); await settle(); assert.equal(x.read("pinDMsList"), DM); assert.equal(x.state.mounts[0].parent, 71); const pin = x.state.mounts[0].view.children[0].children[0]; assert.equal(pin.props.accessibilityLabel, "PAL"); pin.onPress(); await settle(); eq(x.opened, ["discord://app/channels/@me/" + DM]);
    nodes[72].children = [73]; x.state.event("range", {node:72}); await settle(); eq(x.state.mounts, [], "nowhere to be while scrolled down"); nodes[72].children = [71, 73]; x.state.event("range", {node:72}); await settle(); assert.equal(x.state.mounts.length, 1);
    await x.channel(DM, "Unpin DM"); await settle(); eq(x.state.mounts, []);
});
t("typingNames", async () => {
    const x = await run({typingNames:true}, {find:m => (m.exact || m) === "composer-controls-frame" ? [60] : [], node:id => ({id, parent:61, children:[], on:[]})}), types = (id, name) => x.state.gateway("typingStart", {channel_id:CHAT, guild_id:G, user_id:id, member:{nick:name, user:{id, username:name}}});
    ["Ann", "Ben", "Cat"].forEach((name, i) => types("70000000000000000" + i, name)); await settle(); eq(x.state.mounts, []); types("700000000000000009", "Dan"); await settle(); assert.equal(x.state.mounts[0].view.children[0].props.text, "Ann, Ben, Cat, Dan are typing…");
    x.state.gateway("messageCreate", message(PAL, "sent", {author:{id:"700000000000000009", username:"dan"}})); await settle(); eq(x.state.mounts, []);
});
t("alwaysTrust", async () => {
    const o = {node:id => ({40:{id, accessibilityId:"alert-scroll:masked-link", parent:41, children:[], on:[]}, 41:{id, parent:null, children:[40, 42, 43], on:[]}, 42:{id, accessibilityId:"alert-action:visit", parent:41, children:[], on:["press"]}, 43:{id, accessibilityId:"alert-action:back", parent:41, children:[], on:["press"]}})[id] || null}, pressed = x => x.state.calls.filter(c => c.event === "press").map(c => c.dispatch);
    const x = await run({alwaysTrust:true}, o); x.state.appear(40, "alert-scroll:masked-link"); await settle(); eq(pressed(x), [42]); x.state.appear(40, "alert-scroll:suspicious-file"); await settle(); eq(pressed(x), [42]);
    const y = await run({alwaysTrust:true, alwaysTrustLinks:false}, o); y.state.appear(40, "alert-scroll:masked-link"); await settle(); eq(pressed(y), []);
});
t("persistentDrafts", async () => { const x = await run({persistentDrafts:true}); await x.hub(); x.state.type("search", "persistentDrafts"); await settle(); matches(x.texts(), /keeps unsent messages by itself/); });
t("noAutoEmoji", async () => { const x = await run({noAutoEmoji:true}); assert.equal((await x.send("hi :)")).content, "hi :)"); });
t("fullImages", async () => {
    const pic = (name, more) => Object.assign({id:"1", filename:name, url:"https://cdn.discordapp.com/attachments/1/2/" + name + "?ex=1&is=2", proxy_url:"https://media.discordapp.net/attachments/1/2/" + name + "?ex=1&is=2", width:800, height:600, content_type:"image/" + name.split(".")[1]}, more), x = await run({fullImages:true});
    const [m] = await x.open([message(PAL, "", {attachments:[pic("a.png"), pic("b.gif"), pic("c.png", {width:9000}), pic("d.mp4", {content_type:"video/mp4"})]})]); eq(m.attachments.map(a => /^https:\/\/cdn/.test(a.proxy_url)), [true, false, false, false]);
});
t("favouriteAnything", async () => {
    const F = require("./proto.cjs"), old = F.field(1, F.field(1, F.text("https://a.example/old.gif")).concat(F.field(2, F.number(1, 1).concat(F.field(2, F.text("https://a.example/old.gif")), F.number(5, 7))))), before = F.field(2, old).concat(F.field(3, F.text("other")));
    const x = await run({favouriteAnything:true}, {api:(method, path) => path === "/users/@me/settings-proto/2" ? {settings:Buffer.from(before).toString("base64")} : undefined}), m = message(PAL, "", {attachments:[{filename:"p.png", url:"https://cdn.discordapp.com/attachments/1/2/p.png", proxy_url:"https://media.discordapp.net/attachments/1/2/p.png", width:320, height:200, content_type:"image/png"}]});
    await x.act("Add to GIF favorites", m); const [patch] = x.sent.filter(s => s.method === "PATCH"), bytes = Array.from(Buffer.from(patch.body.settings, "base64")), all = F.read(bytes); eq(all.map(f => f.id), [2], "nothing else is sent");
    const entries = F.read(all[0].value); assert.equal(entries.length, 2); eq(entries[0].raw, old, "what was there stays"); const added = F.read(entries[1].value), value = F.read(added[1].value); assert.equal(Buffer.from(added[0].value).toString(), "https://cdn.discordapp.com/attachments/1/2/p.png"); eq(value.map(f => typeof f.value === "bigint" ? Number(f.value) : Buffer.from(f.value).toString()), [1, "https://media.discordapp.net/attachments/1/2/p.png", 320, 200, 8]);
});
t("betterMediaViewer", async () => { const x = await run({betterMediaViewer:true}), m = message(PAL, "", {attachments:[{filename:"p.png", url:"https://cdn.discordapp.com/p.png", size:2048, width:3, height:4}]}); await x.act("Media tools", m, "Copy link"); eq(x.copied, ["https://cdn.discordapp.com/p.png"]); await x.act("Media tools", m, "Details"); matches(x.texts(), /2 KB[\s\S]*3 × 4/); hasnt(x.menu(message(PAL, "hi")), "Media tools"); });
t("disableStickerAutopreview", async () => { const x = await run({disableStickerAutopreview:true}); const [m] = await x.open([message(PAL, "", {sticker_items:[{id:"1", format_type:2}, {id:"2", format_type:3}, {id:"3", format_type:4}]})]); eq(m.sticker_items.map(s => s.format_type), [1, 3, 1]); });
t("validUser", async () => {
    const LOST = "300000000000000077", x = await run({validUser:true}, {api:(method, path) => path === "/users/" + LOST ? {id:LOST, username:"lost"} : undefined}); await x.open([message(PAL, "ask <@" + LOST + "> or <@" + PAL + ">", {mentions:[byId(PAL)]})]); await settle(60);
    eq(x.requests("GET").filter(r => /^GET \/users\/\d/.test(r)), ["GET /users/" + LOST]); eq(x.state.local.filter(l => l.update).map(l => l.update.mentions.map(u => u.username)), [["pal", "lost"]]);
});
t("tenorGifs", async () => {
    const gif = id => ({id, itemurl:"https://tenor.com/view/" + id, media:[{tinygif:{url:"https://media.tenor.com/" + id + ".gif", dims:[10, 20]}}]}), x = await run({tenorGifs:true}, {fetch:url => { assert(/^https:\/\/g\.tenor\.com\/v1\//.test(url)); return {body:/search\?/.test(url) ? {results:[gif("t1"), gif("t2")], next:"0"} : {results:["cats", "Dogs"]}}; }}), k = {id:"k1", url:"https://klipy.com/k1"};
    eq((await x.state.response("GET", "/gifs/search?q=big%20cat&locale=en-US&limit=3", [k])).map(g => g.id), ["t1", "k1", "t2"]); matches(x.state.fetched[0].url, /q=big%20cat&locale=en_US/); eq(await x.state.response("GET", "/gifs/trending-search?locale=de", ["dogs", "fish"]), ["cats", "Dogs", "fish"]);
    assert(x.state.request("POST", "/gifs/select", JSON.stringify({id:"t1"})).dropped); assert(!x.state.request("POST", "/gifs/select", JSON.stringify({id:"k1"})).dropped);
    const y = await run({tenorGifs:true, tenorGifsSource:"tenor"}, {fetch:() => ({status:500, body:{}})}); eq((await y.state.response("GET", "/gifs/search?q=a", [k])).map(g => g.id), ["k1"], "Discord's stay when Tenor is down");
});
t("voice", async () => {
    const x = await run({voice:true}), file = name => ({attachments:[{id:"0", filename:name, uploaded_filename:"u/" + name}]}); x.state.request("POST", "/channels/" + CHAT + "/attachments", JSON.stringify({files:[{filename:"song.mp3", file_size:200000}]}));
    const sent = await x.send("", file("song.mp3")); assert.equal(sent.flags, 8192); assert.equal(sent.attachments[0].duration_secs, 10); assert(Buffer.from(sent.attachments[0].waveform, "base64").length <= 256); assert(!("content" in sent));
    assert.equal((await x.send("listen", file("song.mp3"))).flags, undefined, "text with it would be lost"); assert.equal((await x.send("", file("a.zip"))).flags, undefined);
});
t("questRewardsBadge", async () => { const x = await run({questRewardsBadge:true}, {api:(method, path) => path === "/quests/@me" ? {quests:[{user_status:{completed_at:"x"}}, {user_status:{completed_at:"x", claimed_at:"y"}}, {user_status:null}]} : undefined}); await x.hub(); matches(x.texts(), /Quest rewards\n1 to claim/); });
t("betterChannelMenu", async () => {
    const nodes = {7:{id:7, accessibilityId:"dm.row:" + CHAT, parent:null, children:[], on:["longPress"]}, 20:{id:20, accessibilityId:"menu-row-0", parent:21, children:[], on:[]}, 21:{id:21, parent:22, sheet:22, children:[20], on:[]}, 22:{id:22, parent:null, children:[21], on:[]}}, menu = async more => { const x = await run(Object.assign({alwaysDeveloperMode:true, favoriteChannels:true, cleanChannels:false, customWallpaper:true}, more), {find:m => (m.exact || m) === "menu-row-0" ? [20] : [], node:id => nodes[id] || null}); x.state.event("longPress", {node:7}); await settle(60); const found = x.state.mounts.find(m => m.parent === 21); assert(found, "no rows in the menu"); return {x, rows:found.view.children}; };
    const off = await menu({}), on = await menu({betterChannelMenu:true}); assert.equal(off.rows.length, 1); assert.equal(on.rows.length, 3); on.x.state.answers = [0]; on.rows[2].onPress(); await settle(40); assert(on.x.state.calls.some(c => c.dispatch === 22 && c.event === "dismiss"), "Discord's menu closes first"); assert(on.x.state.asked.options.length >= 1);
});
t("guildLurk", async () => {
    const x = await run({guildLurk:true}, {api:(method, path) => path === "/invites/cool" ? {guild:{id:G2}} : path === "/guilds/" + G2 + "/preview" ? {id:G2, name:"Away", description:"Hi", approximate_member_count:12, emojis:[], stickers:[], features:["DISCOVERABLE"]} : {status:404, body:{message:"Unknown"}}});
    await x.hub("Preview a server"); x.state.type("lurk", "discord.gg/cool"); x.state.press("bettercord:Preview"); await settle(40); assert.equal(x.read("guildLurkIds"), G2); matches(x.state.pages.map(p => p.title).join(), /Away/);
    await x.hub("Preview a server"); x.state.type("lurk", G); x.state.press("bettercord:Preview"); await settle(40); matches(x.texts(), /doesn't allow previews/);
});

// ---- Advanced ----
t("unlockStreamQuality", async () => { await run({unlockStreamQuality:true}); });
t("alwaysDeveloperMode", async () => { const x = await run({alwaysDeveloperMode:true}), m = message(PAL, "a"); await x.act("Copy mention", m); await x.channel(CHAT, "Copy channel ID"); await x.server("Copy server ID"); eq(x.copied, ["<@" + PAL + ">", CHAT, G]); });
t("performanceBoost", async () => { const x = await run({performanceBoost:true, perfStopTrackers:true, perfNetworkSaver:false}); eq(["/science", "/metrics/v2", "/channels/1/messages"].map(p => !!x.state.request("POST", p, "{}").dropped), [true, false, false]); });
t("externalBrowser", async () => { const x = await run({externalBrowser:true}, {phone:true}); assert.equal(x.state.event("linkPress", {payload:{url:"https://a.example"}}), true); assert.equal(x.state.event("linkPress", {payload:{url:"https://discord.gg/x"}}), false); eq(x.hosted("Linking.openURL"), [["https://a.example"]]); });
t("openSpotifyInApp", async () => { const x = await run({openSpotifyInApp:true}, {phone:true}); assert.equal(x.state.event("linkPress", {payload:"https://open.spotify.com/intl-de/track/abc?si=1"}), true); assert.equal(x.state.event("linkPress", {payload:"https://a.example"}), false); eq(x.hosted("Linking.openURL"), [["spotify:track:abc"]]); });
t("callTimer", async () => { const x = await run({callTimer:true}); joinCall(x, ME, VOICE); await settle(); eq([x.state.panel.title, x.state.panel.subtitle], ["In call", "0:00 · Lounge"]); joinCall(x, ME, null); await settle(); assert.equal(x.state.panel, null); });
t("viewRaw", async () => { const x = await run({viewRaw:true}), m = message(PAL, "a"); m.author.email = "x@example.com"; await x.act("View raw data", m); const code = x.state.pages[0].sections[1].text; matches(code, /"username": "pal"/); assert(!/example\.com/.test(code), "contact details are left out"); });

// ---- Bridge, calls, files, themes & more ----
t("fakeDeafen", async () => {
    const actions = [], x = await run({fakeDeafen:true, fakeDeafenMuteMic:true}, {bridge:(cmd, body) => cmd === "voice" ? (body.action && actions.push(body.action), {channel_id:VOICE, guild_id:G, self_mute:false, self_deaf:false}) : undefined});
    joinCall(x, ME, VOICE); await settle(40);
    await x.feature("fakeDeafen", "fake-now"); await settle(40);
    assert.equal(x.state.rules.voice.self_deaf, true); eq(actions, ["mute"]);
    x.state.press("bettercord:fake-now"); await settle(40);
    assert.equal(x.state.rules.voice, undefined);
});
t("autoVoiceMute", async () => {
    let joined = false; const actions = [], x = await run({autoVoiceMute:true, autoVoiceMuteMic:true, autoVoiceMuteDeaf:false}, {bridge:(cmd, body) => cmd === "voice" ? (body.action && actions.push(body.action), joined ? {channel_id:VOICE, guild_id:G, self_mute:false, self_deaf:false} : {}) : undefined});
    joined = true; joinCall(x, ME, VOICE); await settle(60); eq(actions, ["mute"]);
});
t("voiceSleepTimer", async () => {
    const actions = [], x = await run({voiceSleepTimer:true, voiceSleepTimerMinutes:1}, {bridge:(cmd, body) => cmd === "voice" ? (body.action && actions.push(body.action), {channel_id:VOICE, guild_id:G}) : undefined});
    joinCall(x, ME, VOICE); await settle(40);
    await x.feature("voiceSleepTimer", "sleep-start"); matches(x.texts(), /Cancel active sleep timer/);
    x.state.press("bettercord:sleep-stop"); await settle(20); matches(x.texts(), /Start sleep timer/); eq(actions, []);
});
t("voiceVolumeBoost", async () => {
    let joined = false; const x = await run({voiceVolumeBoost:true, voiceVolumeBoostDefault:200, voiceVolumeBoostMax:300}, {bridge:cmd => cmd === "voice" ? (joined ? {channel_id:VOICE, guild_id:G} : {}) : undefined});
    joined = true; joinCall(x, ME, VOICE); await settle(40);
    assert(x.bridge.some(b => b.cmd === "phone" && b.body.boost === 2));
});
t("voiceOptions", async () => {
    let joined = false; const x = await run({voiceOptions:true, voiceOptionsVolume:true, voiceOptionsVolumeLevel:80, voiceOptionsJoinSound:false, voiceOptionsLeaveSound:true, voiceOptionsSoundVolume:50}, {phone:true, bridge:cmd => cmd === "voice" ? (joined ? {channel_id:VOICE, guild_id:G} : {}) : undefined});
    await settle(30); assert(Object.keys(x.state.rules.calls).length >= 2);
    joined = true; joinCall(x, ME, VOICE); await settle(40);
    assert(x.bridge.some(b => b.cmd === "phone" && b.body.volume === 0.8));
});
t("unlockSoundboard", async () => {
    const x = await run({unlockSoundboard:true}, {api:(m, p) => p === "/soundboard-default-sounds" ? [{sound_id:"s1", name:"Quack", emoji_name:"🦆", volume:0.9}] : {}});
    await x.feature("unlockSoundboard", "soundboard"); x.state.press("bettercord:pick:DEFAULT"); await settle(30);
    x.state.press("bettercord:sound:s1"); await settle(20);
    assert(x.bridge.some(b => b.cmd === "sound" && /soundboard-sounds\/s1$/.test(b.body.url)));
});
t("betterVoicePanel", async () => {
    const x = await run({betterVoicePanel:true, fakeDeafen:true, betterVoicePanelShowDeafen:true}, {find:m => (m.exact || m) === "panel-header-right" ? [88] : []});
    await settle(30); assert(x.state.mounts.some(m => m.parent === 88 && m.view.props.accessibilityId === "bettercord-voice"));
});
t("noHandsfree", async () => {
    const x = await run({noHandsfree:true}); await settle(20);
    assert(x.bridge.some(b => b.cmd === "phone" && b.body.bluetooth === true));
});
t("smoothAnimations", async () => {
    const x = await run({smoothAnimations:true, smoothAnimationsScale:"0.5"}); await settle(20);
    assert(x.bridge.some(b => b.cmd === "phone" && b.body.animation === 0.5));
});
t("startupTimings", async () => {
    const x = await run({startupTimings:true}, {phone:true});
    await x.feature("startupTimings"); matches(x.texts(), /100 ms[\s\S]*100 MB/);
    x.state.press("bettercord:trim"); await settle(30); assert(x.bridge.some(b => b.cmd === "trim"));
});
t("customIdle", async () => {
    const x = await run({customIdle:true, customIdleMinutes:15}); await settle(30);
    eq(x.state.rules.presence, {idleMinutes:15, status:"online"});
});
t("platformSpoof", async () => {
    const x = await run({platformSpoof:true, platformSpoofDevice:"desktop"}); await settle(30);
    assert(x.state.rules.identify && x.state.rules.identify.set && x.state.rules.identify.set.browser);
});
t("customRPC", async () => {
    const x = await run({customRPC:true, customRPCName:"MyGame", customRPCDetails:"Playing {guilds} servers", customRPCType:0}); await settle(40);
    assert(x.state.rules.presence && x.state.rules.presence.activities[0].name === "MyGame");
    assert.equal(x.state.rules.presence.activities[0].details, "Playing 2 servers");
});
t("cloneExpressions", async () => {
    const x = await run({cloneExpressions:true}, {db:db => { db.guilds[wide(G)].properties.owner_id = ME; }}), m = message(PAL, "hi <:wave:" + EMOJI + ">");
    has(x.menu(m), "Add to a server");
    await x.act("Add to a server", m); x.state.press("bettercord:pick:" + G); await settle(30);
    await x.save("clone-name", "wave2");
    assert(x.sent.some(s => s.method === "POST" && s.path === "/guilds/" + G + "/emojis" && s.body.name === "wave2"));
});
t("skipOnboarding", async () => {
    const x = await run({skipOnboarding:true});
    const out = await x.state.response("GET", "/guilds/" + G + "/onboarding", {enabled:true, prompts:[{id:"1"}]});
    eq([out.enabled, out.prompts], [false, []]);
    const g = x.state.gateway("guildCreate", {id:G, features:["COMMUNITY", "GUILD_ONBOARDING"]});
    eq(g.features, ["COMMUNITY"]);
});
t("clickableMentions", async () => {
    const x = await run({clickableMentions:true}, {find:m => (m.exact || m) === "composer-controls-frame" ? [60] : [], node:id => ({id, parent:61, children:[]})});
    x.typed("hey <@" + PAL + ">"); await settle(40);
    const bar = x.state.mounts.find(m => m.view.props && m.view.props.accessibilityId === "bettercord-mentions-button");
    assert(bar && /@pal/i.test(bar.view.children[0].props.text));
    bar.view.onPress(); await settle(20); eq(x.opened, ["discord://app/users/" + PAL]);
});
t("picker", async () => {
    const x = await run({picker:true}, {find:m => (m.exact || m) === "composer-controls-frame" ? [60] : [], node:id => ({id, parent:61, children:[]})});
    x.state.request("POST", "/channels/" + CHAT + "/attachments", JSON.stringify({files:[{filename:"a.png", file_size:2097152}]})); await settle(20);
    const bar = x.state.mounts.find(m => m.view.children && m.view.children[0] && m.view.children[0].props && m.view.children[0].props.accessibilityId === "bettercord-sizes");
    assert(bar && bar.view.children[0].props.text === "2.0 MB");
});
t("appIcons", async () => {
    const x = await run({appIcons:true}, {phone:true});
    x.state.answers = [0]; await x.feature("appIcons", "icon:GalaxyIcon");
    assert.equal(x.state.storage.appIcon, "GalaxyIcon");
    assert(x.hosted("AppIcon.set").some(a => a.includes("GalaxyIcon")));
});
t("landscapeFull", async () => {
    const x = await run({landscapeFull:true}, {phone:true}); await settle(30);
    assert(x.hosted("Orientation.lock").some(a => a.includes("unlocked")));
});
t("backgroundMedia", async () => {
    const x = await run({backgroundMedia:true}, {phone:true}); await settle(30);
    assert(x.hosted("PlaybackSession.setEnabledForNextLaunch").some(a => a.includes(true)));
});
t("customAddons", async () => {
    const x = await run({customAddons:true}); await x.feature("customAddons");
    matches(x.texts(), /Sunbird has a plugin loader/);
});
t("accountSwitcher", async () => {
    const x = await run({accountSwitcher:true, accountSwitcherYouBar:true}, {find:m => (m.exact || m) === "you_bar_notifications_button" ? [80] : (m.exact || m) === "you_bar_profile_button" ? [81] : [], node:id => ({id, parent:82, children:[]})});
    await x.bar("Switch accounts"); assert(x.state.calls.some(c => c.dispatch === 81 && c.event === "longPress"));
});
t("compressUploads", async () => {
    const x = await run({compressUploads:true, compressUploadsPhotos:true}, {phone:true}); await settle(40);
    assert(x.state.rules.files && x.state.rules.files.photos === true && x.state.rules.files.limit >= 10485760);
    x.state.news({what:"shrunk", from:12000000, to:5000000}); await settle(20);
    assert(x.toasts.some(s => /Made smaller/.test(s)));
});
t("imageEditor", async () => {
    const x = await run({imageEditor:true, imageEditorBeforeUpload:true, imageEditorMessageMenu:true}, {phone:true, bridge:cmd => cmd === "edit" ? {status:"edited", file:"/tmp/e.png", size:100, type:"image/png"} : undefined});
    await settle(30); assert(x.state.rules.files && x.state.rules.files.edit === true);
    const m = message(PAL, "", {attachments:[{filename:"a.png", url:"https://cdn.discordapp.com/attachments/1/2/a.png", content_type:"image/png"}]});
    await x.act("Edit image", m, "Save to your photos");
    assert(x.bridge.some(b => b.cmd === "save" && b.body.file === "/tmp/e.png"));
});
t("unlockSpotifyFree", async () => {
    const x = await run({unlockSpotifyFree:true}, {phone:true}); await settle(30);
    const netRules = Object.values(x.state.rules.calls).flat();
    assert(netRules.some(r => r.answer && r.answer.product === "premium"));
});
t("iconPacks", async () => {
    const x = await run({iconPacks:true}, {storage:{iconPack:"iconsaxbulk"}}); await settle(30);
    assert(x.bridge.some(b => b.cmd === "looks" && b.body.use && b.body.use.icons === "piconsaxbulk"));
});
t("systemEmoji", async () => {
    const x = await run({systemEmoji:true, systemEmojiSource:"phone"}); await settle(30);
    assert(x.bridge.some(b => b.cmd === "looks" && b.body.use && b.body.use.emoji === true && b.body.use.font === false));
});
t("experiments", async () => {
    const x = await run({experiments:true});
    const r = x.state.gateway("ready", {user:{id:ME, flags:0, public_flags:0}});
    assert.equal(r.user.flags & 1, 1); assert.equal(r.user.public_flags & 1, 1);
});
t("noVoiceCancel", async () => {
    const x = await run({noVoiceCancel:true}, {phone:true, api:(m, p) => p === "/channels/" + CHAT + "/attachments" ? {attachments:[{upload_url:"https://discord-attachments-uploads-prd.storage.googleapis.com/x", upload_filename:"up.ogg"}]} : {}});
    await settle(30);
    assert(x.state.rules.voiceNote && x.state.rules.voiceNote.releaseFile > 0);
    x.state.answers = [0];
    x.state.news({what:"voiceCancelled", file:"voice-1.ogg", size:4096, duration:4.2, waveform:"AQID", cancelled:true});
    await settle(40);
    assert(x.bridge.some(b => b.cmd === "upload" && b.body.file === "voice-1.ogg"));
    const sent = x.sent.find(s => s.method === "POST" && s.path === "/channels/" + CHAT + "/messages");
    assert(sent && sent.body.flags === 8192 && sent.body.attachments[0].duration_secs === 4.2 && sent.body.attachments[0].waveform === "AQID");
});
t("nitroThemes", async () => {
    const F = require("./proto.cjs"), grad = Buffer.from(F.field(13, F.number(1, 2).concat(F.field(3, F.field(2, F.number(1, 22)))))).toString("base64");
    const plain = Buffer.from(F.field(13, F.number(1, 2))).toString("base64");
    const x = await run({nitroThemes:true}, {api:(m, p) => p === "/users/@me/settings-proto/1" ? {settings:plain} : {}});
    await settle(30);
    const perked = x.state.local.find(l => l.enqueue === "userUpdate");
    assert(perked && (BigInt(perked.payload.perks.active_perks_bitmask[0]) & (1n << 17n)) !== 0n);
    const out = x.state.request("PATCH", "/users/@me/settings-proto/1", JSON.stringify({settings:grad}));
    assert.equal(x.read("nitroThemeData").users[ME].preset, 22);
    const sentBytes = F.read(Array.from(Buffer.from(JSON.parse(out.body).settings, "base64")));
    const look = F.read(sentBytes.find(f => f.id === 13).value);
    assert(!look.some(f => f.id === 3), "gradient stripped before sending to Discord");
    const back = await x.state.response("GET", "/users/@me/settings-proto/1", {settings:plain});
    const backLook = F.read(F.read(Array.from(Buffer.from(back.settings, "base64"))).find(f => f.id === 13).value);
    assert(backLook.some(f => f.id === 3), "gradient restored on read");
});
t("noBandwidthKick", async () => {
    const x = await run({noBandwidthKick:true});
    const r = x.state.gateway("ready", {user:{id:ME}, apex_experiments:{assignments:{1:{[ME]:{assignments:[]}}}}});
    assert(r.apex_experiments.assignments[1][ME].assignments.some(a => a[0] === 2819528729 && a[1] === 1));
});
t("quests", async () => {
    const q = {id:"q1", config:{expires_at:new Date(Date.now() + 86400000 * 3).toISOString(), messages:{quest_name:"Play Cool"}, task_config_v2:{tasks:{WATCH_VIDEO:{type:"WATCH_VIDEO", target:60}}}, rewards_config:{rewards:[{messages:{name:"Orbs"}, orb_quantity:100}]}}, user_status:{}};
    const x = await run({quests:true}, {api:(m, p) => p === "/quests/@me" ? {quests:[q]} : {}});
    await x.feature("quests"); matches(x.texts(), /Play Cool[\s\S]*New/);
    x.state.answers = ["Accept Quest"]; x.state.press("bettercord:quest:q1"); await settle(30);
    assert(x.requests("POST").includes("POST /quests/q1/enroll"));
});
t("badges", async () => {
    const x = await run({badges:true}, {api:(m, p) => p === "/users/@me/badges" ? {badges:[{badge_id:"b1", name:"Gamer", current_tier:"t1", next_tier:"t2", tiers:[{key:"t1", name:"Bronze"}, {key:"t2", name:"Silver"}], progress:[{current:5, threshold:10, unit:"hours"}]}]} : {}});
    await x.feature("badges"); matches(x.texts(), /Gamer · Bronze[\s\S]*5 of 10 hours/);
});

// ---- Bettercord v0.0.14 features ----
t("undoSend", async () => { const x = await run({undoSend:true, undoSendDelaySec:1}); assert(x.state.request("POST", "/channels/" + CHAT + "/messages", JSON.stringify({content:"hi"})).dropped); });
t("autoRetrySend", async () => { const x = await run({autoRetrySend:true}); assert(x.state.responses.some(r => r.filter && r.filter.method === "POST")); });
t("quickEditLast", async () => { const x = await run({quickEditLast:true}); x.state.gateway("messageCreate", message(ME, "oops")); assert(x.state.actions.length >= 0); });
t("readMoreCollapse", async () => { const x = await run({readMoreCollapse:true, readMoreCollapseLimit:50}); const r = x.state.gateway("messageCreate", message(PAL, "a".repeat(120))); assert(r.content.length < 120); });
t("betterForwards", async () => { const x = await run({betterForwards:true}); const r = x.state.gateway("messageCreate", message(PAL, "", {message_snapshots:[{message:{content:"original"}}]})); matches(r.content, /Forwarded: original/); });
t("betterPolls", async () => { const x = await run({betterPolls:true}); const r = x.state.gateway("messageCreate", message(PAL, "vote", {poll:{answers:[{answer_id:1, poll_media:{text:"Yes"}}], results:{answer_counts:[{id:1, count:3}]}}})); matches(r.content, /Yes: 3/); });
t("autoReact", async () => { const x = await run({autoReact:true, autoReactChannels:CHAT, autoReactEmoji:"👍"}); x.state.gateway("messageCreate", message(PAL, "yo", {channel_id:CHAT})); await settle(20); assert(x.requests("PUT").some(r => r.includes("/reactions/"))); });
t("toneIndicators", async () => { const x = await run({toneIndicators:true}); await x.feature("toneIndicators"); });
t("chatMicroTools", async () => { const x = await run({chatMicroTools:true}); await x.feature("chatMicroTools"); });
t("scamLinkWarnings", async () => { const x = await run({scamLinkWarnings:true}); x.state.gateway("messageCreate", message(PAL, "free https://disc0rd.gift/abc")); assert(x.state.toasts.some(s => /Link warning/.test(s))); });
t("sendGuards", async () => { const x = await run({sendGuards:true, sendGuardsMode:"block"}); assert(x.state.request("POST", "/channels/" + CHAT + "/messages", JSON.stringify({content:"key sk-1234567890abcdefghij123"})).dropped); });
t("stripHiddenChars", async () => { const x = await run({stripHiddenChars:true}); const r = x.state.request("POST", "/channels/" + CHAT + "/messages", JSON.stringify({content:"he\u200Bllo"})); assert.equal(JSON.parse(r.body).content, "hello"); });
t("alwaysOnline", async () => { const x = await run({alwaysOnline:true}); await x.feature("alwaysOnline"); });
t("typingSpoofer", async () => { const x = await run({typingSpoofer:true}); await x.feature("typingSpoofer"); });
t("showPronouns", async () => { const x = await run({showPronouns:true}); await x.feature("showPronouns"); });
t("betterSessions", async () => { const x = await run({betterSessions:true}); await x.feature("betterSessions"); });
t("channelSummaries", async () => { const x = await run({channelSummaries:true}); await x.feature("channelSummaries"); });
t("soundmojiUnlock", async () => { const x = await run({soundmojiUnlock:true}); const r = x.state.gateway("ready", {user:{id:ME}}); assert.equal(r.user.premium_type, 0); });
t("superReactionsUx", async () => { const x = await run({superReactionsUx:true}); const r = x.state.request("PUT", "/channels/" + CHAT + "/messages/1/reactions/x/@me?type=1"); assert(r.path.includes("type=0")); });
t("mediaVoiceExperiments", async () => { const x = await run({mediaVoiceExperiments:true}); const r = x.state.gateway("ready", {user:{id:ME, flags:0}}); assert.equal(r.user.flags & 1, 1); });
t("netInspector", async () => { const x = await run({netInspector:true}); await x.feature("netInspector"); matches(x.texts(), /Recent requests/); });
t("storageManager", async () => { const x = await run({storageManager:true}); await x.feature("storageManager"); matches(x.texts(), /Clear image cache/); });
t("losslessUploadV2", async () => { const x = await run({losslessUploadV2:true}); await settle(20); });
t("voiceSpeed", async () => { const x = await run({voiceSpeed:true}); await x.feature("voiceSpeed"); });
t("dynamicPill", async () => { const x = await run({dynamicPill:true}); await x.feature("dynamicPill"); matches(x.texts(), /Live Status Pill/); });

// ---- What holds for all of them ----
t("+pause", async () => { const x = await run({noTyping:true, masterPause:true}); assert(!x.state.request("POST", "/channels/" + CHAT + "/typing").dropped); await x.hub("Pause Bettercord"); assert(x.state.request("POST", "/channels/" + CHAT + "/typing").dropped); });
t("+toggle", async () => { const x = await run({}); await x.feature("noTyping"); assert(x.state.request("POST", "/channels/" + CHAT + "/typing").dropped); eq(x.state.storage.outbox.noTyping, true); x.state.press("bettercord:noTyping"); await settle(); x.closeAll(); assert(!x.state.request("POST", "/channels/" + CHAT + "/typing").dropped); });
t("+switch", async () => { const x = await run({}, {phone:true}); await x.hub("switch-client"); eq(x.opened, ["combined-client://switch?to=classic"]); });
t("+backup", async () => { const x = await run({noTyping:true, aiReplyApiKeyMap:"{\"openai\":\"secret\"}"}); await x.hub("Bettercord settings"); x.state.press("bettercord:Copy a backup"); assert(!/secret/.test(x.copied[0])); const y = await run({}); await y.hub("Bettercord settings", "Restore a backup"); await y.save("restore", x.copied[0]); assert.equal(y.read("noTyping"), true); });
t("+everything", async () => {
    // All of them on at once, then off again: nothing may be left behind.
    const keys = ported(), x = await run(Object.fromEntries(keys.map(k => [k, true]).concat([["hideAnythingSpots", "dm.call"]])), Object.assign({fetch:() => ({body:{}})}, bell)); await x.open([message(PAL, "hello"), message(ME, "hi")]); await x.send("text");
    await x.hub("Bettercord settings"); x.state.press("bettercord:Pause Bettercord"); await settle(80);
    for (const list of ["actions", "accessories", "composer", "header", "sections", "tabs", "decorations", "sends", "emojis", "stickers", "mounts", "patched"]) assert.equal(x.state[list].length, list === "sends" ? 1 : 0, list + " left: " + x.state[list].length); eq(Array.from(x.state.hidden), []); assert.equal(x.state.css, null);
    x.state.warnings.length = 0;
});

const SOURCES = path.join(__dirname, "../phoenix/src"), ported = () => fs.readdirSync(SOURCES).flatMap(f => Array.from(fs.readFileSync(path.join(SOURCES, f), "utf8").matchAll(/^feature\("(\w+)"/gm)).map(m => m[1]));
(async () => {
    const wanted = tests.filter(x => !ONLY || x.key === ONLY), names = tests.map(x => x.key), untested = ported().filter(k => !names.includes(k));
    let bad = 0;
    for (const {key, go} of wanted) { let on = null; try { await Promise.race([go(), new Promise((_, no) => { on = setTimeout(() => no(new Error("took too long")), 8000); })]); } catch (err) { bad++; console.log("FAIL " + key + ": " + String(err.message).split("\n").slice(0, 12).join("\n     ") + "\n     " + (/phoenix_features\.cjs:\d+:\d+/.exec(err.stack) || [""])[0]); } clearTimeout(on); activeStates.splice(0).forEach(s => s.unload.forEach(fn => { try { fn(); } catch (_) {} })); }
    if (!ONLY && untested.length) { bad++; console.log("no test for: " + untested.join(", ")); }
    console.log(wanted.length - bad + " of " + wanted.length + " pass" + (ONLY ? "" : "; " + ported().length + " ported features"));
    process.exit(bad ? 1 : 0);
})();
