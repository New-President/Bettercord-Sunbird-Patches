// ---- Messages ----
// Text as it was when a message was last seen: what an edit replaces, and what a deleted message said.
const lastSeen = new Map();
const remember = message => { if (!message || !message.id || typeof message.content !== "string") return; lastSeen.delete(message.id); lastSeen.set(message.id, message); if (lastSeen.size > 3000) lastSeen.delete(lastSeen.keys().next().value); };
const lean = m => ({id:m.id, channel_id:m.channel_id, guild_id:m.guild_id, author:m.author, member:m.member, content:m.content, timestamp:m.timestamp, edited_timestamp:m.edited_timestamp || null, attachments:m.attachments || [], embeds:m.embeds || [],
    mentions:m.mentions || [], mention_roles:m.mention_roles || [], mention_everyone:!!m.mention_everyone, type:m.type || 0, flags:m.flags || 0, pinned:!!m.pinned, tts:false, components:[], sticker_items:m.sticker_items, message_reference:m.message_reference});
const idAfter = (a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);

const kept = {gone:new Map(), edits:new Map(), log:[], own:new Set(), clear:new Set(), loaded:false};
const KEEP = {save() {
    if (kept.waiting) return;
    kept.waiting = true;
    later(() => {
        kept.waiting = false;
        const most = Number(read("noDeleteLimit")) || 1000;
        while (kept.gone.size > most) kept.gone.delete(kept.gone.keys().next().value);
        while (kept.edits.size > most) kept.edits.delete(kept.edits.keys().next().value);
        kept.log.splice(0, Math.max(0, kept.log.length - most));
        store.set("kept", enabled("noDeleteSave") ? {gone:Array.from(kept.gone.values()), edits:Array.from(kept.edits), log:kept.log} : {gone:[], edits:[], log:kept.log});
    }, 1500);
}, load() {
    if (kept.loaded) return;
    kept.loaded = true;
    const saved = store.get("kept");
    if (!saved) return;
    (saved.gone || []).forEach(m => kept.gone.set(m.id, m)); (saved.edits || []).forEach(([id, all]) => kept.edits.set(id, all)); kept.log = saved.log || [];
}};
function logged(message, kind, now) {
    const author = message.author || {};
    if (!read(kind === "deleted" ? "noDeleteLogDeleted" : "noDeleteLogEdits") || !read("noDeleteLogOwn") && author.id === me() || !read("noDeleteLogBots") && author.bot) return;
    kept.log.push({kind, at:Date.now(), id:message.id, channel:message.channel_id, guild:message.guild_id || null, who:nameOf(author), text:plainText(message), now, files:(message.attachments || []).map(a => a.url)});
}
const dropLocally = message => { kept.gone.delete(message.id); kept.clear.add(message.id); phoenix.enqueue(phoenix.gateway.messageDelete, {id:message.id, channel_id:message.channel_id, guild_id:message.guild_id}); };
let keptNote = null;
function openLog() {
    forgetInput("log");
    openPage(tr("Message log"), () => {
        const words_ = inputText("log").toLowerCase().trim(), shown = kept.log.filter(e => !words_ || (e.who + " " + e.text + " " + (e.now || "")).toLowerCase().includes(words_)).slice(-150).reverse();
        return [input({id:"log", placeholder:tr("Search"), search:true, live:redraw}), shown.length ? section("", shown.map((e, i) => row({id:"log" + i, title:e.who + " · " + tr(e.kind === "deleted" ? "Deleted" : "Edited") + " · " + dateText(e.at) + " " + clock(e.at),
            hint:ellipsis(e.text || (e.files || []).join("\n") || tr("No text"), 400) + (e.now ? "\n→ " + ellipsis(e.now, 400) : ""), press:() => after("log", (async () => {
                const picked = await pick(e.who, [{label:tr("Copy text"), run:() => copy(e.text)}, {label:tr("Go to message"), run:() => jumpTo(e.guild, e.channel, e.id)}].concat((e.files || []).length ? [{label:tr("Open attachment"), run:() => openUrl(e.files[0])}] : []));
                if (picked) picked.run();
            })())}))) : small(tr("Nothing logged yet"), {fontSize:14}),
            kept.log.length ? button(tr("Clear the log"), () => { kept.log = []; KEEP.save(); redraw(); }, {danger:true}) : null];
    });
}
feature("noDelete", {live:true, actions:{"Message log":openLog}, start() {
    KEEP.load();
    onMessage((message, live) => {
        const before = lastSeen.get(message.id) || null;
        if (live === "messageUpdate" && before && typeof message.content === "string" && before.content !== message.content && message.edited_timestamp) {
            if (read("noDeleteEdits")) {
                const all = kept.edits.get(message.id) || [];
                if (all[all.length - 1] !== before.content) all.push(before.content);
                kept.edits.delete(message.id); kept.edits.set(message.id, all.slice(-10));
            }
            logged(Object.assign({}, before), "edited", message.content);
            KEEP.save();
            later(() => keptNote && keptNote.update && keptNote.update(message.id));
        }
        if (typeof message.content === "string" && message.author) remember(lean(message));
        return true;
    }, -100);
    track(phoenix.discord.onRequest({method:"DELETE", pathPrefix:"/channels/", pathIncludes:"/messages/"}, asked => { const found = /\/messages\/(\d+)$/.exec(asked.path); if (found) kept.own.add(found[1]); }));
    const gone = (id, channel, guild) => {
        if (kept.clear.delete(id)) return false;
        const message = lastSeen.get(id);
        if (!message || message.flags & 64) return false;
        const own = kept.own.delete(id);
        logged(Object.assign({}, message, {guild_id:message.guild_id || guild}), "deleted");
        if (own) { KEEP.save(); return false; }
        kept.gone.set(id, Object.assign({}, message, {goneAt:Date.now()}));
        KEEP.save();
        later(() => keptNote && keptNote.update && keptNote.update(id));
        return true;
    };
    gateway("messageDelete", {before:event => gone(event.id, event.channel_id, event.guild_id) ? false : undefined});
    gateway("messageDeleteBulk", {before(event) { const left = (event.ids || []).filter(id => !gone(id, event.channel_id, event.guild_id)); if (!left.length) return false; event.ids = left; return undefined; }});
    messagePages.add({run(channel, all, query) {
        if (!kept.gone.size) return all;
        const here_ = Array.from(kept.gone.values()).filter(m => m.channel_id === channel && !all.some(x => x.id === m.id));
        const latest = !/[?&](?:before|after|around)=/.test(query), start_ = !/[?&](?:after|around)=/.test(query) && all.length < Number((/[?&]limit=(\d+)/.exec(query) || [0, 50])[1]);
        if (!here_.length || !all.length && !(latest && start_)) return all;
        const ids = all.map(m => m.id).sort(idAfter), first = ids[0], last = ids[ids.length - 1];
        const add = here_.filter(m => (start_ || idAfter(m.id, first) > 0) && (latest || idAfter(m.id, last) < 0));
        return add.length ? all.concat(add.map(({goneAt, ...m}) => m)).sort((a, b) => idAfter(b.id, a.id)) : all;
    }});
    keptNote = accessory({priority:90, render(ctx) {
        if (ctx.message && ctx.message.author) remember(lastSeen.get(ctx.messageId) || lean(ctx.message));
        const message = kept.gone.get(ctx.messageId), color = argb(brighter(colorOf(read("noDeleteColor"), "#F23F42"), read("noDeleteBrightness"))), edits = read("noDeleteEdits") ? kept.edits.get(ctx.messageId) : null;
        const lines = (edits || []).map(text => "✎ " + text);
        if (message) lines.push(tr("Deleted") + (message.goneAt ? " · " + clock(message.goneAt) : ""));
        return lines.length ? {text:lines.join("\n"), color:message ? color : C.faint, tint:message ? color : undefined} : null;
    }});
    messageAction({label:"Dismiss message", icon:ICON("x_large"), order:1, visible:m => kept.gone.has(m.id), run(m) { dropLocally(m); KEEP.save(); }});
    messageAction({label:"Remove edit history", icon:ICON("undo"), order:2, visible:m => kept.edits.has(m.id), run(m) { kept.edits.delete(m.id); KEEP.save(); keptNote.update(m.id); }});
}});

feature("bulkDelete", {live:true, start() {
    messageAction({label:"Select Messages", icon:ICON("checkmark_large"), order:20, async run(first) {
        const mine = me(), guild = await guildOf(first), manage = guild ? can(await permissionsIn(guild, mine, first.channel_id), "MANAGE_MESSAGES") : false;
        const loaded = await cached.messages(first.channel_id, 200), all = loaded.some(m => m.id === first.id) ? loaded : loaded.concat(first);
        const keptHere = read("bulkDeleteIncludeCached") ? Array.from(kept.gone.values()).filter(m => m.channel_id === first.channel_id && !all.some(x => x.id === m.id)) : [];
        const rows = all.concat(keptHere).filter(m => kept.gone.has(m.id) || m.author && m.author.id === mine || manage).sort((a, b) => idAfter(b.id, a.id));
        if (!rows.length) { toast("You can't delete any message here."); return; }
        const picked = new Set(rows.some(m => m.id === first.id) ? [first.id] : []);
        const page = openPage(tr("Select Messages"), () => [
            button(tr("Delete {n} messages", {n:picked.size}), () => after("bulk delete", (async () => {
                if (!picked.size || read("bulkDeleteConfirm") && !await ask({title:tr("Delete {n} messages", {n:picked.size}) + "?", message:"This can't be undone.", yes:"Delete", danger:true})) return;
                page.close();
                await deleteMany(rows.filter(m => picked.has(m.id)), first.channel_id);
            })()), {danger:true}),
            section("", rows.map(m => checkRow({id:"select:" + m.id, title:nameOf(m.author) + " · " + clock(snowflakeMs(m.id)), hint:ellipsis(plainText(m) || tr("Attachment"), 200), on:picked.has(m.id), press() { if (!picked.delete(m.id)) picked.add(m.id); redraw(); }})))]);
    }});
}});
async function deleteMany(messages, channel) {
    let done = 0;
    toast("Deleting…");
    for (const m of messages) {
        if (kept.gone.has(m.id)) { dropLocally(m); done++; continue; }
        try { kept.own.add(m.id); await apiPatiently("DELETE", "/channels/" + channel + "/messages/" + m.id); done++; await phoenix.sleep(350); } catch (err) { warn("bulk delete", err); }
    }
    KEEP.save();
    ui.toast(tr("Deleted {n} of {total}", {n:done, total:messages.length}));
}

const restricted = {blocked:new Set(), ignored:new Set()};
async function loadRestricted() {
    const all = await cached.relationships();
    restricted.blocked = new Set(all.filter(r => r.type === 2).map(r => r.user_id || r.id));
    restricted.ignored = new Set(all.filter(r => r.user_ignored || r.ignored).map(r => r.user_id || r.id));
}
feature("hideBlocked", {live:true, start() {
    after("blocked people", loadRestricted());
    const hidden = id => !!id && (read("hideBlockedBlocked") && restricted.blocked.has(id) || read("hideBlockedIgnored") && restricted.ignored.has(id));
    onMessage(m => !(hidden(m.author && m.author.id) || read("hideBlockedReplies") && m.referenced_message && hidden(m.referenced_message.author && m.referenced_message.author.id)));
    const changed = {after(r) {
        const id = r.id || r.user && r.user.id, added = r.type === 2 && !restricted.blocked.has(id);
        if (r.type === 2) restricted.blocked.add(id); else if (r.type !== undefined) restricted.blocked.delete(id);
        if (r.user_ignored) restricted.ignored.add(id); else restricted.ignored.delete(id);
        if (added && read("hideBlockedCloseDms")) after("close DM", (async () => { const dm = (await cached.dms()).find(d => d.type === 1 && (d.recipient_ids || []).includes(id)); if (dm) await api("DELETE", "/channels/" + dm.id); })());
    }};
    gateway("relationshipAdd", changed); gateway("relationshipUpdate", changed);
    gateway("relationshipRemove", {after(r) { restricted.blocked.delete(r.id); restricted.ignored.delete(r.id); }});
}});

const pingsMe = (m, mine) => !!m && (m.mention_everyone || (m.mentions || []).some(u => u.id === mine));
feature("messageHighlight", {part:"Colors the text of mentions and replies here. Phoenix draws the bar itself, so its width can't change", start() {
    const color = argb(brighter(colorOf(read("messageHighlightPingColor"), "#F0B232"), read("messageHighlightBrightness")));
    accessory({priority:-50, render:ctx => pingsMe(ctx.message, ctx.currentUserId) ? {text:"", tint:color} : null});
}});

const translations = new Map();
let translateNoteHandle = null;
const translateGoal = () => read("translateTarget") === "custom" ? read("translateLanguage") || "en" : language || "en";
const sameLanguage = (a, b) => !!a && !!b && a.split("-")[0].toLowerCase() === b.split("-")[0].toLowerCase() && !(a.startsWith("zh") && a !== b);
async function translated(message, asked) {
    const text = plainText(message), to = translateGoal(), key = message.id + to + text;
    if (!text || !/\p{L}{2}/u.test(text.replace(/https?:\/\/\S+|<[^>]+>/g, ""))) return null;
    const known = translations.get(key);
    if (known) return known.value;
    if (!asked && (read("translateMode") !== "auto" || message.author && message.author.id === me())) return null;
    const value = translateText(text, to).then(out => {
        const skip = String(read("translateSkip") || "").split(",");
        if (sameLanguage(out.from, to) || !asked && skip.some(code => code && sameLanguage(out.from, code)) || out.text.trim() === text.trim()) return null;
        return out;
    });
    translations.set(key, {value});
    if (translations.size > 400) translations.delete(translations.keys().next().value);
    value.catch(() => translations.delete(key));
    return value;
}
feature("translate", {actions:{"Add a language":() => openPage(tr("Don't translate"), () => [section("", TRANSLATE_LANGUAGES.map(code => checkRow({id:"skip:" + code, title:languageName(code), on:has("translateSkip", code), press:() => toggleToken("translateSkip", code)})))])},
page:() => read("translateTarget") === "custom" ? [section(tr("Another language"), [row({id:"translate-language", title:tr("Translate to"), value:languageName(read("translateLanguage")), arrow:true, press:() => openPage(tr("Another language"), () => [section("",
    TRANSLATE_LANGUAGES.map(code => checkRow({id:"to:" + code, title:languageName(code), on:read("translateLanguage") === code, press:() => setSetting("translateLanguage", code)})))])})])] : [],
start() {
    translations.clear();
    translateNoteHandle = accessory({priority:40, async render(ctx) {
        if (!ctx.message) return null;
        const out = await translated(ctx.message, false).catch(() => null);
        if (!out) return null;
        return {text:out.text + (read("translateNote") ? "\n" + tr("Translated from {language}", {language:languageName(out.from)}) : ""), color:C.muted};
    }});
    messageAction({label:"Translate", icon:ICON("language"), order:5, visible:m => !!plainText(m), run:showTranslation});
}});
async function showTranslation(message) {
    const out = await translated(message, true);
    if (!out) { toast("Already in your language"); return; }
    if (translateNoteHandle && translateNoteHandle.update && features.translate && running.has("translate")) translateNoteHandle.update(message.id);
    const picked = await ui.showSheet({title:tr("Translated from {language}", {language:languageName(out.from)}), text:out.text, options:[tr("Copy translation")]});
    if (picked === 0) copy(out.text);
}

const markdownQuote = text => text.split("\n").map(line => "> " + line).join("\n") + "\n";
const menuItem = id => { const found = ui.find(id); if (found.length) ui.dispatch(found[found.length - 1], "press"); return !!found.length; };
// Opens a message's own menu out of sight and presses one of its rows, the way Phoenix would.
async function pressInMenu(event, action) {
    if (event.press) { event.press(action); return; }
    ui.dispatch(event.node, "rowLongPress", event.payload || {});
    for (let i = 0; i < 20; i++) { await phoenix.sleep(40); if (menuItem(action)) return; }
}
feature("gestures", {part:"Triple-tap to delete isn't possible here", start() {
    track(ui.onEvent("rowDoubleTap", event => {
        const m = event.message;
        if (!m) return false;
        if (read("gestureHaptic")) buzz();
        const own = m.author && m.author.id === me(), wanted = own ? read("gestureOwn") : read("gestureOther");
        if (wanted === "edit") after("edit", pressInMenu(event, "message.actions.edit"));
        else if (wanted === "reply") after("reply", pressInMenu(event, "message.actions.reply"));
        else if (wanted === "quote") insertDraft(markdownQuote(plainText(m)));
        else if (wanted === "bookmark") after("bookmark", addBookmark(m));
        else if (wanted === "copy") copy(plainText(m));
        else if (wanted === "copyLink") after("link", guildOf(m).then(guild => copy(messageLink(m, guild))));
        else if (wanted === "translate") after("translate", showTranslation(m));
        return true;
    }, {intercept:true}));
}});

const deletable = async m => m.author && m.author.id === me() || !!m.guild_id && can(await permissionsIn(m.guild_id, me(), m.channel_id), "MANAGE_MESSAGES");
feature("quickDelete", {part:"Adds Delete now to a message's menu. Sunbird's own Quick Delete plugin skips the question on Discord's Delete", start() {
    messageAction({label:"Delete now", icon:ICON("trash"), danger:true, order:90, visible:m => !kept.gone.has(m.id) && (m.author && m.author.id === me() || !!m.guild_id), async run(m) {
        if (!await deletable(m)) { toast("You can't delete this message."); return; }
        kept.own.add(m.id);
        await api("DELETE", "/channels/" + m.channel_id + "/messages/" + m.id);
    }});
}});
feature("noConfirmPin", {part:"Adds Pin now to a message's menu", start() {
    messageAction({label:"Pin now", icon:ICON("pin"), order:80, visible:m => !m.pinned && !kept.gone.has(m.id), run:async m => { await api("PUT", "/channels/" + m.channel_id + "/messages/pins/" + m.id); toast("Pinned"); }});
    messageAction({label:"Unpin now", icon:ICON("pin_upright_slash"), order:80, visible:m => !!m.pinned, run:async m => { await api("DELETE", "/channels/" + m.channel_id + "/messages/pins/" + m.id); toast("Unpinned"); }});
}});

feature("voiceDownload", {start() {
    messageAction({label:"Download voice message", icon:ICON("download"), order:10, visible:m => !!(m.flags & 8192) && (m.attachments || []).length > 0, run:m => download(m.attachments[0].url)});
}});

const quietNow = () => enabled("quietHours") && quietHoursActive();
function banner(message, title, why) {
    if (quietNow() && read("quietHoursMode") === "both") return;
    ui.notify({title, body:ellipsis(plainText(message) || tr("Attachment"), 200), image:message.author ? avatarUrl(message.author).replace("size=4096", "size=128") : undefined, imageShape:"circle", icon:why || ICON("chat"), onPress:() => after("open", goTo(message))});
}
let ownStatus = "online";
gateway("sessionsReplace", {after(all) { const list_ = Array.isArray(all) ? all : all && all.sessions || [], whole_ = list_.find(s => s.session_id === "all") || list_[0]; if (whole_ && whole_.status) ownStatus = whole_.status; }});
const watchReady = {after(event) { const session = (event && event.sessions || [])[0]; if (session && session.status) ownStatus = session.status; }};
gateway("ready", watchReady); gateway("readySupplemental", watchReady);
const mutedGuild = async id => (await jsonRows("SELECT CAST(v AS TEXT) AS v FROM user_guild_settings WHERE k = ?", wide(id || 0)))[0] || null;
async function wantsAttention(m) {
    if (!m.guild_id) { const dm = await mutedGuild(0); const own = dm && (dm.channel_overrides || []).find(c => c.channel_id === m.channel_id); return !(own && own.muted); }
    if (pingsMe(Object.assign({}, m, {mention_everyone:false}), me())) return true;
    const kind = await mutedGuild(m.guild_id);
    if (kind && kind.muted) return false;
    const own = kind && (kind.channel_overrides || []).find(c => c.channel_id === m.channel_id);
    if (own && own.muted) return false;
    if (m.mention_everyone && !(kind && kind.suppress_everyone)) return true;
    return false;
}
feature("dndBanners", {start() {
    gateway("messageCreate", {after(m) {
        if (ownStatus !== "dnd" || !m.author || m.author.id === me() || m.channel_id === here().channelId || m.flags & 4096) return;
        after("banner", wantsAttention(m).then(yes => { if (yes) banner(m, nameOf(m.author)); }));
    }});
}});

feature("silentEdit", {live:true, start() {
    onOutgoing((body, {channel, edit, path}) => {
        if (!edit || typeof body.content !== "string" || body.flags !== undefined) return true;
        const id = path.split("/")[4], old = lastSeen.get(id), told = why => { if (read("silentEditNotice")) toast(why); return true; };
        if (!body.content.trim()) return true;
        if (!old || old.attachments.length || old.sticker_items) return told("Edited the normal way: this message has files or isn't loaded.");
        for (const m of lastSeen.values()) if (m.channel_id === channel && idAfter(m.id, id) > 0) return told("Edited the normal way: there are newer messages.");
        doing("silent edit", async () => {
            await sendMessage(channel, body.content, Object.assign({allowed_mentions:{parse:[], replied_user:false}}, old.message_reference ? {message_reference:{message_id:old.message_reference.message_id, channel_id:old.message_reference.channel_id}} : null, old.flags & 4 ? {flags:4} : null));
            kept.own.add(id);
            await quietly(() => api("DELETE", "/channels/" + channel + "/messages/" + id));
        });
        return false;
    }, 100);
    onMessage(m => { if (m.author && typeof m.content === "string") remember(lean(m)); return true; }, -100);
}});
feature("silentDelete", {live:true, start() {
    onMessage(m => { if (m.author && typeof m.content === "string") remember(lean(m)); return true; }, -100);
    request({method:"DELETE", pathPrefix:"/channels/", pathIncludes:"/messages/"}, asked => {
        const found = /^\/channels\/(\d+)\/messages\/(\d+)$/.exec(asked.path), m = found && lastSeen.get(found[2]);
        if (!m || !m.author || m.author.id !== me() || !m.content || m.type !== 0 && m.type !== 19 || kept.gone.has(m.id)) return undefined;
        doing("silent delete", () => quietly(async () => {
            kept.own.add(m.id);
            if (read("silentDeleteDms") || await guildOf(m)) {
                try { await api("PATCH", asked.path, {content:"\u200b", embeds:[], attachments:[]}); await phoenix.sleep(350); } catch (err) { warn("silent delete", err); }
            }
            await api("DELETE", asked.path);
        }));
        return false;
    });
}});

// Your own wording for any message, kept on the phone: {"channel:message": text}, as the classic client saves it.
const edited = () => { const all = read("localEdits"); return all && typeof all === "object" && !Array.isArray(all) ? all : {}; };
const editKey = m => m.channel_id + ":" + m.id;
const originals = new Map();
let editedNote = null;
feature("localEdit", {live:true, start() {
    onMessage(m => {
        const own = edited()[editKey(m)];
        if (typeof own === "string" && typeof m.content === "string") { originals.set(m.id, m.content); m.content = own; }
        return true;
    }, 50);
    editedNote = accessory({priority:80, render:ctx => read("localEditMark") && ctx.message && edited()[editKey(ctx.message)] !== undefined ? {text:tr("Edited locally"), color:C.faint} : null});
    messageAction({label:"Edit locally", icon:ICON("pencil"), order:40, visible:m => typeof m.content === "string", run(m) {
        askText({id:"local:" + m.id, title:tr("Edit locally"), about:tr("Only you see this, and only on this phone."), value:m.content, multiline:true, save(text) {
            if (!originals.has(m.id)) originals.set(m.id, m.content);
            const next = Object.assign({}, edited());
            if (text === originals.get(m.id) || !text.trim()) delete next[editKey(m)]; else next[editKey(m)] = text.slice(0, 4000);
            const keys = Object.keys(next);
            if (keys.length > 500) delete next[keys[0]];
            setSetting("localEdits", next);
            showText(m, text.trim() ? text : originals.get(m.id));
        }});
    }});
    messageAction({label:"Undo local edit", icon:ICON("undo"), order:41, visible:m => edited()[editKey(m)] !== undefined, async run(m) {
        const next = Object.assign({}, edited());
        delete next[editKey(m)];
        setSetting("localEdits", next);
        let was = originals.get(m.id);
        if (was === undefined) { const found = (await quietly(() => api("GET", "/channels/" + m.channel_id + "/messages?limit=1&around=" + m.id)))[0]; was = found && found.id === m.id ? found.content : m.content; }
        showText(m, was);
    }});
}});
function showText(m, text) { phoenix.messages.updateLocal({id:m.id, channel_id:m.channel_id, content:text}); later(() => editedNote && editedNote.update && editedNote.update(m.id)); }

// Saved the way the classic client saves them, so both show the same list.
const bookmarks = () => [read("localBookmarksData"), read("localBookmarks")].find(Array.isArray) || [];
async function addBookmark(m) {
    const key = m.channel_id + ":" + m.id, guild = await guildOf(m), channel = await cached.channel(m.channel_id), place = guild ? await cached.guild(guild) : null;
    const item = {key, channelId:m.channel_id, id:m.id, guildId:guild || "@me", author:nameOf(m.author).slice(0, 80), channelName:(guild ? channelName(channel) : channel && channel.name || "").slice(0, 80), guildName:place ? guildName(place).slice(0, 80) : "", content:(plainText(m) || tr("Attachment")).slice(0, 2000), savedAt:Date.now()};
    setSetting("localBookmarksData", [item].concat(bookmarks().filter(b => b.key !== key)));
    toast("Bookmarked");
}
const removeBookmark = key => setSetting("localBookmarksData", bookmarks().filter(b => b.key !== key));
function openBookmarks() {
    forgetInput("bookmarks");
    openPage(tr("Bookmarks"), () => {
        const words_ = inputText("bookmarks").toLowerCase().trim(), all = bookmarks().filter(b => !words_ || ((b.author || "") + " " + (b.content || "") + " " + (b.channelName || "") + " " + (b.guildName || "")).toLowerCase().includes(words_)).sort((x, y) => (y.savedAt || 0) - (x.savedAt || 0));
        return [input({id:"bookmarks", placeholder:tr("Search"), search:true, live:redraw}), all.length ? section("", all.slice(0, 150).map(b => row({id:"bookmark:" + b.id, title:(b.author || "?") + (b.channelName ? " · " + (b.guildName ? b.guildName + " #" : "") + b.channelName : ""), hint:ellipsis(b.content || "", 300),
            press:() => doing("bookmark", async () => {
                const picked = await pick(b.author || "Bookmarks", [{label:tr("Go to message"), run:() => jumpTo(b.guildId, b.channelId, b.id)}, {label:tr("Copy text"), run:() => copy(b.content || "")}, {label:tr("Remove bookmark"), danger:true, run:() => removeBookmark(b.key)}]);
                if (picked) picked.run();
            })}))) : small(tr("No bookmarks yet"), {fontSize:14})];
    });
}
feature("localBookmarks", {live:true, actions:{"Browse bookmarks":openBookmarks}, start() {
    const marked = m => bookmarks().some(b => b.id === m.id);
    messageAction({label:"Bookmark locally", icon:ICON("bookmark"), order:30, visible:m => !marked(m), run:addBookmark});
    messageAction({label:"Remove bookmark", icon:ICON("bookmark_outline"), order:30, visible:marked, run:m => { removeBookmark(m.channel_id + ":" + m.id); toast("Bookmark removed"); }});
    hubRows.add({title:"Bookmarks", icon:ICON("bookmark"), run:openBookmarks, order:1});
}});

feature("partialCopy", {start() {
    messageAction({label:"Select text", icon:ICON("copy"), order:25, visible:m => !!plainText(m), run(m) {
        const lines = plainText(m).split("\n").filter(line => line.trim()), picked = new Set();
        const id = "part:" + m.id;
        forgetInput(id);
        const chosen = () => picked.size ? lines.filter((_, i) => picked.has(i)).join("\n") : inputText(id, plainText(m));
        openPage(tr("Select text"), () => [column([input({id, value:plainText(m), multiline:true})]), small(tr("Hold the text to select part of it, or cut it down to what you want.")),
            button(tr("Copy"), () => copy(chosen())), button(tr("Quote in the message box"), () => { if (insertDraft(markdownQuote(chosen()))) toast("Quoted"); }, {quiet:true}),
            lines.length > 1 ? section(tr("Or pick lines"), lines.slice(0, 60).map((line, i) => checkRow({id:"line:" + i, title:ellipsis(line, 200), on:picked.has(i), press() { if (!picked.delete(i)) picked.add(i); redraw(); }}))) : null]);
    }});
}});

feature("callConfirm", {part:"Discord on Phoenix has no call prompt of its own to skip", start() {
    if (read("callConfirmMode") !== "ask") return;
    [["dm.call", "Start a voice call?"], ["dm.video", "Start a video call?"]].forEach(([id, title]) => onPress(id, through => doing("call", async () => { if (await ask({title, yes:"Call"})) through(); })));
}});

feature("messageTimestamps", {start() {
    const twelve = !read("messageTimestamps24h");
    accessory({placement:"header", priority:-20, render(ctx) {
        const m = ctx.message, at = snowflakeMs(ctx.messageId);
        return {text:clock(at, twelve, true) + (read("messageTimestampsEdit") && m && m.edited_timestamp ? " · ✎ " + clock(Date.parse(m.edited_timestamp), twelve, true) : ""), color:C.faint};
    }});
}});

feature("bypassGates", {part:"Spoilers and marked media are shown. Discord's own age check stays", live:true, start() {
    onMessage(m => {
        if (!read("bypassGatesSpoilers")) return true;
        if (typeof m.content === "string" && m.content.includes("||")) m.content = m.content.replace(/```[\s\S]*?```|`[^`\n]+`|\|\|([\s\S]+?)\|\|/g, (all, inside) => inside === undefined ? all : inside);
        (m.attachments || []).forEach(a => { if (/^SPOILER_/.test(a.filename || "")) a.filename = a.filename.slice(8); if (a.flags & 8) a.flags &= ~8; if (a.is_spoiler) a.is_spoiler = false; });
        return true;
    }, 60);
}});

const emojiKey = e => e.id ? e.name + ":" + e.id : e.name;
feature("whoReacted", {start() {
    messageAction({label:"Who reacted", icon:ICON("reaction"), order:35, visible:m => (m.reactions || []).length > 0, async run(m) {
        const found = (m.reactions || []).map(r => ({emoji:r.emoji, count:r.count, people:null}));
        openPage(tr("Who reacted"), () => found.map(r => section((r.emoji.id ? ":" + r.emoji.name + ":" : r.emoji.name) + " · " + r.count, r.people ? r.people.map(u => row({id:"reactor:" + u.id + emojiKey(r.emoji), title:nameOf(u), hint:"@" + u.username + " · " + u.id, press:() => copy(u.id)})) : [], r.people ? undefined : tr("Loading…"))));
        for (const r of found) {
            const people = [];
            try {
                while (people.length < 1000) {
                    const page = await apiPatiently("GET", "/channels/" + m.channel_id + "/messages/" + m.id + "/reactions/" + encodeURIComponent(emojiKey(r.emoji)) + "?limit=100" + (people.length ? "&after=" + people[people.length - 1].id : ""));
                    people.push(...page);
                    if (page.length < 100) break;
                }
            } catch (err) { warn("reactions", err); }
            r.people = people;
            redraw();
        }
    }});
}});

const SYSTEM = {hideSystemMessagesJoin:[7], hideSystemMessagesBoost:[8, 9, 10, 11], hideSystemMessagesPin:[6], hideSystemMessagesThread:[18, 21], hideSystemMessagesPoll:[46]};
feature("hideSystemMessages", {live:true, start() { onMessage(m => !Object.keys(SYSTEM).some(key => SYSTEM[key].includes(m.type) && read(key)), -10); }});

const embedText = e => [e.author && e.author.name, e.title && (e.url ? "[" + e.title + "](" + e.url + ")" : e.title), e.description].concat((e.fields || []).map(f => f.name + ": " + f.value), e.image && e.image.url, e.video && e.video.url, e.footer && e.footer.text).filter(Boolean).join("\n");
feature("copyEmbeds", {start() { messageAction({label:"Copy embed", icon:ICON("copy"), order:45, visible:m => (m.embeds || []).length > 0, run:m => copy(m.embeds.map(embedText).join("\n\n"))}); }});

feature("revealMaskedLinks", {start() {
    accessory({priority:20, render(ctx) {
        const found = Array.from(String(ctx.message && ctx.message.content || "").matchAll(/\[([^\]\n]+)\]\(<?(https?:\/\/[^\s)>]+)>?\)/g)).map(([, shown, url]) => ({shown, host:/^https?:\/\/([^/?#]+)/.exec(url)[1]})).filter(l => !l.shown.toLowerCase().includes(l.host.toLowerCase().replace(/^www\./, "")));
        return found.length ? {text:found.slice(0, 5).map(l => "🔗 " + ellipsis(l.shown, 40) + " → " + l.host).join("\n"), color:C.faint} : null;
    }});
}});

feature("confirmReactions", {live:true, start() {
    confirmRequest({method:"PUT", pathPrefix:"/channels/", pathIncludes:"/reactions/"}, asked => {
        const id = /\/messages\/(\d+)\/reactions\//.exec(asked.path);
        if (!id || read("confirmReactionsMode") === "old" && Date.now() - snowflakeMs(id[1]) < 21600000) return null;
        return {title:"Add this reaction?", message:tr("This message is {age} old.", {age:span(Date.now() - snowflakeMs(id[1]))}), yes:"React", done:"Reaction added"};
    });
}});

feature("keywordAlerts", {live:true, start() {
    accessory({priority:10, render(ctx) { const word = keywordAlertsMatch(ctx.message); return word ? {text:"🔔 " + word, color:C.brand, tint:argb("#8A93F8")} : null; }});
    gateway("messageCreate", {after(m) {
        if (!read("keywordAlertsToast") || !m.author || m.author.id === me() || m.channel_id === here().channelId) return;
        const word = keywordAlertsMatch(m);
        if (word) banner(m, nameOf(m.author) + " · " + word, ICON("bell"));
    }});
}});

feature("showMeYourName", {start() {
    accessory({placement:"header", priority:50, render(ctx) {
        const u = ctx.message && ctx.message.author;
        if (!u || !u.username) return null;
        const nick = ctx.message.member && ctx.message.member.nick || u.global_name || "";
        return nick && nick.toLowerCase() !== u.username.toLowerCase() || read("showMeYourNameSame") ? {text:"@" + u.username, color:C.faint} : null;
    }});
}});

const ENGINES = {lens:["Google Lens", u => "https://lens.google.com/uploadbyurl?url=" + u], saucenao:["SauceNAO", u => "https://saucenao.com/search.php?url=" + u], tineye:["TinEye", u => "https://tineye.com/search?url=" + u], iqdb:["IQDB", u => "https://iqdb.org/?url=" + u], yandex:["Yandex Images", u => "https://yandex.com/images/search?rpt=imageview&url=" + u]};
async function searchImage(url) {
    let engine = ENGINES[read("reverseImageEngine")];
    if (!engine) { const picked = await pick("Reverse image search", Object.values(ENGINES).map(e => ({label:e[0], engine:e}))); if (!picked) return; engine = picked.engine; }
    openUrl(engine[1](encodeURIComponent(url)));
}
feature("reverseImageSearch", {live:true, start() {
    const images = m => mediaOf(m).filter(x => x.image);
    messageAction({label:"Search this image", icon:ICON("magnifying_glass"), order:50, visible:m => images(m).length > 0, async run(m) { const all = images(m), picked = all.length > 1 ? await pick("Which image?", all.map((x, i) => ({label:i + 1 + ". " + x.name, x}))) : {x:all[0]}; if (picked) await searchImage(picked.x.url); }});
    profileButton({label:"Search this avatar", order:50, visible:u => !!u.avatar, run:u => searchImage(avatarUrl(u))});
}});

const notes = new Map();
async function loadNotes() { const all = await api("GET", "/users/@me/notes"); notes.clear(); Object.keys(all || {}).forEach(id => { if (all[id]) notes.set(id, all[id]); }); }
feature("noteIndicators", {start() {
    after("notes", loadNotes());
    gateway("userNoteUpdate", {after(event) { if (event.note) notes.set(event.id, event.note); else notes.delete(event.id); }});
    accessory({placement:"header", priority:30, render(ctx) { const note = ctx.message && ctx.message.author && notes.get(ctx.message.author.id); return note ? {text:"📝" + (read("noteIndicatorsPreview") ? " " + ellipsis(note.replace(/\s+/g, " "), 18) : ""), color:C.faint} : null; }});
}});

feature("quietHours", {live:true, part:"Silences what Bettercord shows and incoming messages' sounds. Discord's own banners follow your Do Not Disturb", page:() => [section(tr("Daily window (24-hour clock)"), [["quietHoursStart", "Start time"], ["quietHoursEnd", "End time"]].map(([key, title]) => row({id:key, title:tr(title),
    value:pad(Number(read(key)) || 0) + ":00", arrow:true, press:() => openPage(tr(title), () => [section("", Array.from({length:24}, (_, h) => checkRow({id:key + h, title:pad(h) + ":00", on:Number(read(key)) === h, press:() => setSetting(key, h)})))])})))],
skip:r => !!r.set && ("quietHoursStart" in r.set || "quietHoursEnd" in r.set) || r.type === "note", start() {
    onMessage((m, live) => { if (live === "messageCreate" && quietHoursActive() && m.author && m.author.id !== me()) m.flags = (m.flags || 0) | 4096; return true; }, 90);
}});

feature("shareAsQuote", {live:true, start() {
    messageAction({label:"Share as quote", icon:ICON("share"), order:55, visible:m => !!plainText(m), run(m) {
        const text = "“" + plainText(m) + "”" + (read("shareAsQuoteMeta") ? "\n— " + nameOf(m.author) + " (" + dateText(snowflakeMs(m.id)) + ")" : "");
        if (!shareText(text)) copy(text);
    }});
}});
const shareText = text => call("Share.text", {text});

const codeBlocks = text => Array.from(String(text || "").matchAll(/```(?:[a-zA-Z0-9+#-]{0,20}\n)?([\s\S]*?)```/g)).map(found => found[1].replace(/\n$/, "")).filter(Boolean);
feature("copyCodeBlocks", {start() {
    messageAction({label:"Copy code block", icon:ICON("angle_brackets"), order:15, visible:m => codeBlocks(m.content).length > 0, async run(m) {
        const all = codeBlocks(m.content), picked = all.length > 1 ? await pick("Copy code block", all.map((code, i) => ({label:i + 1 + ". " + ellipsis(code.split("\n")[0], 60), code})).concat({label:tr("Copy all"), code:all.join("\n\n")})) : {code:all[0]};
        if (picked) copy(picked.code);
    }});
}});

const MESSAGE_LINK = /https?:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/channels\/(\d+|@me)\/(\d+)\/(\d+)/;
feature("messageLinkPreview", {start() {
    messageAction({label:"Preview linked message", icon:ICON("eye"), order:18, visible:m => MESSAGE_LINK.test(m.content || ""), async run(m) {
        const [, guild, channel, id] = MESSAGE_LINK.exec(m.content);
        const found = (await jsonRows("SELECT CAST(v AS TEXT) AS v FROM messages WHERE k = ?", wide(channel) + ":" + wide(id)))[0] || (await api("GET", "/channels/" + channel + "/messages?limit=1&around=" + id))[0];
        if (!found || found.id !== id) { toast("That message is gone or you can't see it."); return; }
        const picked = await ui.showSheet({title:nameOf(found.author) + " · " + dateText(snowflakeMs(id)) + " " + clock(snowflakeMs(id)), text:plainText(found) || tr("Attachment"), options:[tr("Go to message"), tr("Copy text")]});
        if (picked === 0) jumpTo(guild === "@me" ? null : guild, channel, id); else if (picked === 1) copy(plainText(found));
    }});
}});

feature("wordFilter", {live:true, skip:r => r.type === "note" && /terms active/.test(r.text || r.title || ""), start() {
    onMessage(m => {
        if (!m.author || m.author.id === me() || !wordFilterMatch(m.content)) return true;
        wordFilterState.count++;
        if (read("wordFilterMode") === "hide") return false;
        if (!/^\|\|[\s\S]*\|\|$/.test(m.content)) m.content = "||" + m.content.replace(/\|\|/g, "") + "||";
        return true;
    }, 70);
}});

const saveReplies = all => setSetting("quickRepliesList", all.map(r => r.title.replace(/::|\n/g, " ") + "::" + r.body.replace(/\n/g, " ")).join("\n"));
async function useReply(r, m) {
    if (read("quickRepliesSend") || read("quickRepliesAction") === "send") await sendMessage(m.channel_id, r.body, {message_reference:{message_id:m.id, channel_id:m.channel_id}});
    else if (insertDraft(r.body)) toast("Added to the message box");
}
feature("quickReplies", {live:true, skip:() => true, page() {
    const all = quickRepliesParse();
    return [section(tr("When you pick one"), [["draft", "Put it in the message box"], ["send", "Send it right away"]].map(([v, l]) => checkRow({id:"reply-" + v, title:tr(l), on:(read("quickRepliesSend") || read("quickRepliesAction") === "send") === (v === "send"), press:() => setMany({quickRepliesSend:v === "send", quickRepliesAction:v})}))),
        section(tr("Saved snippets ({n})", {n:all.length}), all.map((r, i) => row({id:"snippet:" + i, title:r.title, hint:r.body, press:() => after("snippet", (async () => {
            const picked = await pick(r.title, [{label:tr("Edit snippet"), run:() => editReply(all, i)}, {label:tr("Remove snippet"), danger:true, run:() => saveReplies(all.filter((_, j) => j !== i))}]);
            if (picked) picked.run();
        })())}))),
        section("", [row({id:"snippet-add", title:tr("Add"), icon:ICON("plus_large"), press:() => editReply(all, all.length)}),
            row({id:"snippet-text", title:tr("Edit all as plain text"), hint:tr("Bulk import or edit Title::Message lines directly"), arrow:true, press:() => askText({id:"snippets", title:tr("Edit all as plain text"), value:String(read("quickRepliesList") || ""), multiline:true, save:text => { setSetting("quickRepliesList", text); }})})])];
}, start() {
    messageAction({label:"Quick reply", icon:ICON("chat_arrow_right"), order:28, async run(m) { const picked = await pick("Quick reply", quickRepliesParse().map(r => ({label:r.title, r}))); if (picked) await useReply(picked.r, m); }});
    composerTool({label:"Quick reply", order:60, async run() { const picked = await pick("Quick reply", quickRepliesParse().map(r => ({label:r.title, r}))); if (picked) insertDraft(picked.r.body); }});
}});
function editReply(all, i) {
    const old = all[i];
    askText({id:"snippet-title", title:tr("Short title"), value:old ? old.title : "", button:tr("Next"), save(title) {
        if (!title.trim()) return tr("Give it a title.");
        later(() => askText({id:"snippet-body", title:tr("Reply message"), value:old ? old.body : "", multiline:true, save(body) { if (!body.trim()) return tr("Write the message."); const next = all.slice(); next[i] = {title:title.trim(), body:body.trim()}; saveReplies(next); return undefined; }}), 300);
        return undefined;
    }});
}

async function exportChat(chat) {
    const scope = read("chatExportScope"), from = chatExportParseDateMs(read("chatExportFrom"), false), to = chatExportParseDateMs(read("chatExportTo"), true);
    let all;
    if (scope === "cached") all = await cached.messages(chat.id, 1000);
    else {
        all = [];
        toast("Collecting messages…");
        let before = scope === "range" && !Number.isNaN(to) ? String(BigInt(Math.max(0, to - 1420070400000)) << 22n) : "";
        while (all.length < 5000) {
            const page = await apiPatiently("GET", "/channels/" + chat.id + "/messages?limit=100" + (before ? "&before=" + before : ""));
            all.push(...page);
            if (page.length < 100 || scope === "range" && !Number.isNaN(from) && snowflakeMs(page[page.length - 1].id) < from) break;
            before = page[page.length - 1].id;
            await phoenix.sleep(300);
        }
    }
    all = all.filter(m => scope !== "range" || (Number.isNaN(from) || snowflakeMs(m.id) >= from) && (Number.isNaN(to) || snowflakeMs(m.id) <= to)).sort((a, b) => idAfter(a.id, b.id));
    if (!all.length) { toast("No messages to export"); return; }
    const text = read("chatExportFormat") === "html" ? "<!doctype html><meta charset=utf-8><title>" + chatExportEscapeHtml(chat.name) + "</title><body style=\"font:15px sans-serif;background:#313338;color:#dbdee1;padding:24px\"><h1>" + chatExportEscapeHtml(chat.name) + "</h1>" +
        all.map(m => "<p><b>" + chatExportEscapeHtml(nameOf(m.author)) + "</b> <small>" + dateText(snowflakeMs(m.id)) + " " + clock(snowflakeMs(m.id)) + "</small><br>" + chatExportEscapeHtml(plainText(m)).replace(/\n/g, "<br>") + (m.attachments || []).map(a => "<br><a href=\"" + chatExportEscapeHtml(a.url) + "\">" + chatExportEscapeHtml(a.filename) + "</a>").join("") + "</p>").join("\n") + "</body>"
        : chat.name + "\n\n" + all.map(m => "[" + dateText(snowflakeMs(m.id)) + " " + clock(snowflakeMs(m.id)) + "] " + nameOf(m.author) + ": " + plainText(m) + (m.attachments || []).map(a => "\n  " + a.url).join("")).join("\n");
    const picked = await pick(tr("{n} messages ready", {n:all.length}), [{label:tr("Copy"), run:() => copy(text)}, {label:tr("Share"), run:() => { if (!shareText(text.slice(0, 400000))) copy(text); }}]);
    if (picked) picked.run();
}
feature("chatExport", {live:true, part:"The transcript is copied or shared as text: plugins can't save files here", page:() => [section("", [row({id:"export-pick", title:tr("Export a chat"), icon:ICON("upload"), arrow:true, press:() => after("export", (async () => { const picked = await pickChat("Export a chat"); if (picked) await exportChat(picked.chat); })())})])],
start() { hubRows.add({title:"Export this chat", icon:ICON("upload"), order:20, async run() { const id = here().channelId, chat = id && (await chats()).find(c => c.id === id); if (chat) await exportChat(chat); else toast("Open a chat first."); }}); }});

const saveReminders = all => setSetting("messageRemindersList", JSON.stringify(all.slice(0, 50)));
const WAITS = [["In 15 minutes", 900000], ["In 1 hour", 3600000], ["In 3 hours", 10800000], ["Tomorrow", 86400000], ["In 3 days", 259200000], ["In a week", 604800000]];
feature("messageReminders", {live:true, page:() => { const all = messageRemindersParse(); return [section(tr("Reminders"), all.map(r => row({id:"reminder:" + r.id, title:r.author || tr("Message"), hint:ellipsis(r.preview || "", 120), value:r.fired ? tr("Done") : tr("in {time}", {time:span(r.dueAt - Date.now())}),
    press:() => after("reminder", (async () => { const picked = await pick("Reminder", [{label:tr("Go to message"), run:() => jumpTo(r.guildId, r.channelId, r.id)}, {label:tr("Remove"), danger:true, run:() => saveReminders(messageRemindersParse().filter(x => x.id !== r.id))}]); if (picked) picked.run(); })())})), all.length ? undefined : tr("No reminders yet"))]; },
start() {
    messageAction({label:"Remind me", icon:ICON("clock"), order:32, async run(m) {
        const picked = await pick("Remind me", WAITS.map(([label, ms]) => ({label:tr(label), ms})));
        if (!picked) return;
        saveReminders([{id:m.id, channelId:m.channel_id, guildId:await guildOf(m) || "@me", author:nameOf(m.author), preview:plainText(m).slice(0, 80), dueAt:Date.now() + picked.ms, fired:false}].concat(messageRemindersParse().filter(r => r.id !== m.id)));
        toast("Reminder set");
    }});
    const check = () => {
        const all = messageRemindersParse(), due = all.filter(r => !r.fired && r.dueAt <= Date.now());
        if (!due.length) return;
        due.forEach(r => { ui.notify({title:tr("Reminder") + (r.author ? " · " + r.author : ""), body:r.preview || "", icon:ICON("clock"), durationMs:12000, onPress:() => jumpTo(r.guildId, r.channelId, r.id)}); r.fired = true; });
        buzz("impactHeavy");
        saveReminders(all.filter(r => !r.fired || Date.now() - r.dueAt < 604800000));
    };
    check(); every(15000, check);
}});

feature("betterMessageMenu", {start() { menuChanged(); track(menuChanged); }});

const messageIsMine = m => !m.author || m.author.id === me();
feature("forceMobileNotifications", {live:true, part:"Banners inside Discord while it runs. Alerts from a closed app come from Discord itself", skip:r => r.type === "action" && r.title !== "Send test notification", actions:{"Send test notification":() => ui.notify({title:"Bettercord", body:tr("This is a test notification."), icon:ICON("bell")})},
start() {
    gateway("messageCreate", {after(m) {
        if (!read("forceNotifyThisDevice") || !read("forceNotifyMessages") || messageIsMine(m) || m.channel_id === here().channelId || m.flags & 4096 || running.has("dndBanners") && ownStatus === "dnd") return;
        after("notification", (async () => {
            const wanted = await wantsAttention(m);
            if (wanted) { banner(m, nameOf(m.author)); return; }
            if (read("forceNotifyScope") !== "all_unmuted" || !m.guild_id) return;
            const kind = await mutedGuild(m.guild_id), own = kind && (kind.channel_overrides || []).find(c => c.channel_id === m.channel_id);
            if (!(kind && kind.muted) && !(own && own.muted)) banner(m, nameOf(m.author));
        })());
    }});
    gateway("callCreate", {after(c) {
        if (!read("forceNotifyThisDevice") || !read("forceNotifyCalls") || !(c.ringing || []).includes(me())) return;
        after("call", (async () => { const dm = await cached.channel(c.channel_id); ui.notify({title:tr("Incoming call"), body:await chatTitle(dm), icon:ICON("phone_call"), durationMs:20000, onPress:() => jumpTo(null, c.channel_id)}); buzz("impactHeavy"); })());
    }});
}});

feature("jumpToTop", {part:"In a chat's header menu and in Bettercord's tools", start() {
    const go = async () => { const {channelId, guildId} = here(); if (!channelId) { toast("Open a chat first."); return; } jumpTo(guildId, channelId, String((BigInt(channelId) >> 22n) << 22n)); };
    track(ui.addHeaderButton({icon:ICON("arrow_large_up"), label:tr("Jump to first message"), onPress:() => after("jump", go())}));
    hubRows.add({title:"Jump to first message", icon:ICON("arrow_large_up"), run:go, order:10});
}});
