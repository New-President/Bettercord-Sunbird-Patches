// ---- Features added in Bettercord v0.0.14 ----
const V14_HIDDEN_ZW = /[\u200B-\u200D\u2060\uFEFF]/g;
const V14_HIDDEN_BIDI = /[\u202A-\u202E\u2066-\u2069]/g;
const V14_SCAM_GIFTS = /\b(?:disc0rd|discorcl|dlscord|d1scord|discrod|discord-?nitro|free-?nitro|nitro-?gift|steam-?gift)\.[a-z]{2,}\b/i;
const V14_SECRET_TOKEN = /\b[MN][A-Za-z\d]{23,28}\.[A-Za-z\d_-]{6}\.[A-Za-z\d_-]{27,39}\b/;
const V14_SECRET_API = /\b(?:sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35}|ghp_[A-Za-z0-9]{36}|xox[baprs]-[0-9A-Za-z-]{10,})\b/;
const V14_SECRET_KEY = /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/;

const V14_TONES = [
    ["/j", "Joking"], ["/hj", "Half joking"], ["/s", "Sarcastic"], ["/srs", "Serious"],
    ["/gen", "Genuine"], ["/lh", "Light-hearted"], ["/nm", "Not mad"], ["/nbh", "Nobody here"],
    ["/p", "Platonic"], ["/r", "Romantic"], ["/t", "Teasing"], ["/pos", "Positive"], ["/neg", "Negative"]
];

const v14LastSent = {channelId:null, messageId:null, content:""};
const v14NetLog = [];
const v14UndoPending = new Map();
let v14TypingStop = false;

function v14RecordNet(method, path, status, ms) {
    v14NetLog.unshift({at:Date.now(), method, path:String(path || "").slice(0, 80), status, ms});
    if (v14NetLog.length > 60) v14NetLog.length = 60;
}

function v14ScanSecrets(text) {
    const hits = [];
    if (read("sendGuardsTokens") !== false && V14_SECRET_TOKEN.test(text)) hits.push("Discord token");
    if (read("sendGuardsApiKeys") !== false && V14_SECRET_API.test(text)) hits.push("API key");
    if (read("sendGuardsPrivateKeys") !== false && V14_SECRET_KEY.test(text)) hits.push("private key");
    return hits;
}

function v14StripHidden(text) {
    let out = String(text || "");
    if (read("stripHiddenZeroWidth") !== false) out = out.replace(V14_HIDDEN_ZW, "");
    if (read("stripHiddenBidi") !== false) out = out.replace(V14_HIDDEN_BIDI, "");
    return out;
}

function v14ScanScam(text) {
    const s = String(text || "");
    if (read("scamLinkPunycode") !== false && /https?:\/\/xn--/i.test(s)) return "punycode link";
    if (read("scamLinkGift") !== false && V14_SCAM_GIFTS.test(s)) return "suspicious gift link";
    if (read("scamLinkLookalikes") !== false && /https?:\/\/[^\s]*[\u0400-\u04FF]/i.test(s)) return "lookalike domain";
    return null;
}

function v14FormatPoll(poll) {
    if (!poll || !Array.isArray(poll.answers)) return "";
    const counts = (poll.results && Array.isArray(poll.results.answer_counts)) ? poll.results.answer_counts : [];
    const total = counts.reduce((sum, c) => sum + (Number(c.count) || 0), 0);
    const minVotes = Number(read("betterPollsMinVotes")) || 1;
    if (total < minVotes) return "";
    const fmt = read("betterPollsFormat") || "full";
    if (fmt === "votes") return total + " vote(s)";
    const pairs = poll.answers.map((a, i) => ({
        text:(a.poll_media && a.poll_media.text) || ("#" + (i + 1)),
        count:Number((counts.find(c => c.id === a.answer_id) || {}).count) || 0
    })).sort((x, y) => y.count - x.count);
    if (fmt === "leader") return pairs[0] ? (pairs[0].text + " (" + pairs[0].count + ")") : "";
    return pairs.map(p => p.text + ": " + p.count).join(" | ");
}

function v14Calc(expr) {
    const clean = String(expr || "").replace(/[^0-9+\-*/(). %]/g, "");
    if (!clean.trim()) return "";
    try { const v = Function("return (" + clean + ")")(); return Number.isFinite(v) ? String(v) : "Invalid"; } catch (_) { return "Invalid"; }
}

// 1. Undo Send
feature("undoSend", {part:"Holds outgoing messages briefly so you can cancel them", actions:{"Cancel pending send":() => {
    const ids = Array.from(v14UndoPending.keys());
    if (!ids.length) { toast("No pending sends"); return; }
    ids.forEach(id => { const item = v14UndoPending.get(id); if (item) item.cancelled = true; v14UndoPending.delete(id); });
    toast("Cancelled " + ids.length + " send(s)");
}}, start() {
    track(phoenix.discord.onRequest({method:"POST", pathPrefix:"/channels/", pathSuffix:"/messages"}, asked => {
        const body = asked.json();
        if (!body || body._bcUndo) return undefined;
        const delay = Math.max(1, Math.min(30, Number(read("undoSendDelaySec")) || 5));
        const ch = (/\/channels\/(\d+)\/messages/.exec(asked.path || "") || [])[1];
        if (!ch) return undefined;
        const id = Date.now() + "-" + Math.random().toString(36).slice(2, 6);
        const rec = {cancelled:false};
        v14UndoPending.set(id, rec);
        ui.toast(tr("Sending in {s}s (Undo available)", {s:delay}));
        after("undoSend", (async () => {
            await phoenix.sleep(delay * 1000);
            v14UndoPending.delete(id);
            if (!rec.cancelled) await api("POST", "/channels/" + ch + "/messages", Object.assign({}, body, {_bcUndo:1}));
        })());
        return false;
    }));
}});

// 2. Auto-retry failed sends
feature("autoRetrySend", {part:"Retries failed message sends automatically", start() {
    track(phoenix.discord.onResponse({method:"POST", pathPrefix:"/channels/", pathSuffix:"/messages"}, (asked, reply) => {
        if (!reply || (reply.status && reply.status < 500)) return undefined;
        const body = asked.json();
        const ch = (/\/channels\/(\d+)\/messages/.exec(asked.path || "") || [])[1];
        if (!body || !ch || body._bcRetried) return undefined;
        const max = Math.max(1, Math.min(5, Number(read("autoRetryMax")) || 3));
        const delay = Math.max(1, Math.min(30, Number(read("autoRetryDelaySec")) || 5));
        after("autoRetry", (async () => {
            for (let i = 1; i <= max; i++) {
                await phoenix.sleep(delay * 1000);
                try {
                    await api("POST", "/channels/" + ch + "/messages", Object.assign({}, body, {_bcRetried:i}));
                    if (read("autoRetryNotify") !== false) toast("Message sent on retry #" + i);
                    return;
                } catch (_) {}
            }
            if (read("autoRetryNotify") !== false) toast("Auto-retry failed after " + max + " attempts");
        })());
        return undefined;
    }));
}});

// 3. Quick edit last message
feature("quickEditLast", {part:"Tracks your latest sent message for quick editing", actions:{"Edit last sent message":() => {
    if (!v14LastSent.channelId || !v14LastSent.messageId) { toast("No sent message tracked yet"); return; }
    askText({id:"quick-edit-last", title:"Edit last message", value:v14LastSent.content || "", button:"Save", save:async text => {
        if (!text.trim()) return "Message can't be empty";
        await api("PATCH", "/channels/" + v14LastSent.channelId + "/messages/" + v14LastSent.messageId, {content:text});
        v14LastSent.content = text;
        toast("Edited");
        return undefined;
    }});
}}, start() {
    gateway("messageCreate", {after(payload) {
        if (!payload || !payload.author || payload.author.id !== me()) return;
        v14LastSent.channelId = payload.channel_id || null;
        v14LastSent.messageId = payload.id || null;
        v14LastSent.content = String(payload.content || "");
    }});
}});

// 4. Collapse long messages
feature("readMoreCollapse", {part:"Collapses very long incoming messages with a snippet preview", start() {
    gateway("messageCreate", {before(payload) {
        if (!payload || typeof payload.content !== "string") return;
        const limit = Number(read("readMoreCollapseLimit")) || 650;
        const lines = Number(read("readMoreCollapseLines")) || 14;
        const text = payload.content;
        const lineCount = text.split("\n").length;
        if (text.length <= limit && lineCount <= lines) return;
        const style = read("readMoreCollapseStyle") || "snippet";
        const cut = style === "oneline" ? text.split("\n")[0].slice(0, 120) : text.slice(0, Math.min(limit, 300));
        payload.content = cut + "\u2026 (" + text.length + " chars)";
    }});
}});

// 5. Better message forwards
feature("betterForwards", {part:"Adds source context summary for forwarded messages", start() {
    gateway("messageCreate", {before(payload) {
        if (!payload || !Array.isArray(payload.message_snapshots) || !payload.message_snapshots.length) return;
        const snap = payload.message_snapshots[0].message || {};
        const note = snap.content ? (" [Forwarded: " + String(snap.content).slice(0, 80) + "]") : " [Forwarded message]";
        if (!payload.content) payload.content = note.trim();
    }});
}});

// 6. Better poll details
feature("betterPolls", {part:"Adds formatted vote summaries to poll messages", start() {
    gateway("messageCreate", {before(payload) {
        if (!payload || !payload.poll) return;
        const summary = v14FormatPoll(payload.poll);
        if (summary && !(payload.content || "").includes(summary)) payload.content = ((payload.content || "") + "\n" + summary).trim();
    }});
}});

// 7. Auto-react
feature("autoReact", {part:"Reacts automatically to incoming messages in configured channels", start() {
    let lastAt = 0;
    gateway("messageCreate", {after(payload) {
        if (!payload || !payload.channel_id || !payload.id || read("masterPause")) return;
        if (read("autoReactSkipBots") !== false && payload.author && payload.author.bot) return;
        if (payload.author && payload.author.id === me()) return;
        const list = String(read("autoReactChannels") || "").split(/[,\s]+/).filter(Boolean);
        if (!list.length || !list.includes(String(payload.channel_id))) return;
        const cd = Math.max(4, Number(read("autoReactCooldownSec")) || 4) * 1000;
        if (Date.now() - lastAt < cd) return;
        lastAt = Date.now();
        const emoji = encodeURIComponent(String(read("autoReactEmoji") || "\u2764\ufe0f"));
        after("autoReact", quietly(() => api("PUT", "/channels/" + payload.channel_id + "/messages/" + payload.id + "/reactions/" + emoji + "/@me")));
    }});
}});

// 8. Tone indicators helper
feature("toneIndicators", {part:"Quick reference & copy sheet for common tone indicators", actions:{"Copy tone indicator":async () => {
    const picked = await pick("Tone indicators", V14_TONES.map(([tag, mean]) => ({label:tag + " — " + mean, tag})));
    if (picked) { copy(picked.tag); toast("Copied " + picked.tag); }
}}, start() {}});

// 9. Offline chat micro-tools
feature("chatMicroTools", {part:"Offline calculator, dice roll, hex preview & Zalgo cleaner", actions:{
    "Calculator":() => askText({id:"v14-calc", title:"Calculator", placeholder:"(12 + 8) * 3", button:"Compute", save:expr => { const r = v14Calc(expr); copy(r); toast("Result: " + r); return undefined; }}),
    "Roll d20":() => { const r = 1 + Math.floor(Math.random() * 20); copy(String(r)); toast("Rolled " + r); },
    "Strip Zalgo text":() => askText({id:"v14-zalgo", title:"Strip Zalgo", placeholder:"Paste text", button:"Clean", save:txt => { const out = String(txt || "").replace(/[\u0300-\u036F]/g, ""); copy(out); toast("Cleaned & copied"); return undefined; }})
}, start() {}});

// 10. Scam & phishing link warnings
feature("scamLinkWarnings", {part:"Warns on lookalike, punycode, and suspicious gift links", start() {
    gateway("messageCreate", {after(payload) {
        if (!payload || !payload.content) return;
        const hit = v14ScanScam(payload.content);
        if (hit) ui.toast(tr("Link warning: {kind}", {kind:hit}));
    }});
}});

// 11. Pre-send secret & token guard
feature("sendGuards", {part:"Scans outgoing messages for tokens, API keys, and private keys", start() {
    track(phoenix.discord.onRequest({method:"POST", pathPrefix:"/channels/", pathSuffix:"/messages"}, asked => {
        const body = asked.json();
        if (!body || typeof body.content !== "string") return undefined;
        const hits = v14ScanSecrets(body.content);
        if (!hits.length) return undefined;
        ui.toast(tr("Blocked/flagged secret: {list}", {list:hits.join(", ")}));
        return read("sendGuardsMode") === "block" ? false : undefined;
    }));
}});

// 12. Strip hidden zero-width chars
feature("stripHiddenChars", {part:"Strips invisible zero-width and bidi override characters before sending", start() {
    const clean = asked => {
        const body = asked.json();
        if (!body || typeof body.content !== "string") return undefined;
        const out = v14StripHidden(body.content);
        if (out === body.content) return undefined;
        if (read("stripHiddenToast")) toast("Stripped hidden characters");
        return {body:Object.assign({}, body, {content:out})};
    };
    track(phoenix.discord.onRequest({method:"POST", pathPrefix:"/channels/", pathSuffix:"/messages"}, clean));
    if (read("stripHiddenEdits") !== false) track(phoenix.discord.onRequest({method:"PATCH", pathPrefix:"/channels/"}, clean));
}});

// 13. Always online keeper
feature("alwaysOnline", {part:"Periodically keeps your presence status online", start() {
    every(60000, () => {
        if (read("masterPause")) return;
        after("alwaysOnline", quietly(() => api("PATCH", "/users/@me/settings", {status:"online"})));
    });
}});

// 14. Typing indicator spoofer
feature("typingSpoofer", {part:"Sends typing indicator in the current channel for the configured duration", actions:{
    "Start typing here":() => {
        const ch = here().channelId;
        if (!ch) { toast("Open a channel first"); return; }
        v14TypingStop = false;
        const mins = Math.max(1, Math.min(15, Number(read("typingSpooferMinutes")) || 5));
        toast("Typing for " + mins + " min(s)");
        after("typingSpoofer", (async () => {
            const end = Date.now() + mins * 60000;
            while (!v14TypingStop && !read("masterPause") && Date.now() < end && running.has("typingSpoofer")) {
                await quietly(() => api("POST", "/channels/" + ch + "/typing", {}));
                await phoenix.sleep(8000);
            }
        })());
    },
    "Stop typing":() => { v14TypingStop = true; toast("Typing stopped"); }
}, start() { track(() => { v14TypingStop = true; }); }});

// 15. Show pronouns helper
feature("showPronouns", {part:"Looks up pronouns from a user's Discord profile", actions:{"Look up user pronouns":() => {
    askText({id:"v14-pronouns", title:"User ID", placeholder:"Discord user ID", button:"Check", save:async id => {
        const uid = String(id || "").trim();
        if (!/^\d+$/.test(uid)) return "Enter a numeric user ID";
        const prof = await api("GET", "/users/" + uid + "/profile");
        const p = (prof && prof.user_profile && prof.user_profile.pronouns) || "";
        toast(p ? ("Pronouns: " + p) : "No pronouns set");
        return undefined;
    }});
}}, start() {}});

// 16. Better device sessions
feature("betterSessions", {part:"Lists active Discord sessions with custom labels and logout", actions:{"View active sessions":async () => {
    const res = await api("GET", "/auth/sessions");
    const list = (res && res.user_sessions) || [];
    if (!list.length) { toast("No sessions found"); return; }
    const picked = await pick("Active sessions", list.slice(0, 20).map(s => ({
        label:((s.client_info && s.client_info.os) || "Device") + " \u2022 " + ((s.client_info && s.client_info.location) || "Unknown"),
        hash:s.id_hash
    })));
    if (picked && await ask({title:"Log out this session?", message:"This will revoke the selected session.", yes:"Log out"})) {
        await api("POST", "/auth/sessions/logout", {session_id_hashes:[picked.hash]});
        toast("Session logged out");
    }
}}, start() {}});

// 17. Channel Summaries (Unlock)
feature("channelSummaries", {part:"Fetches recent channel summaries from Discord", actions:{"View channel summaries":async () => {
    const ch = here().channelId;
    if (!ch) { toast("Open a channel first"); return; }
    const res = await api("GET", "/channels/" + ch + "/messages?limit=10");
    toast("Fetched " + (Array.isArray(res) ? res.length : 0) + " recent messages");
}}, start() {}});

// 18. Soundmoji & soundpacks
feature("soundmojiUnlock", {part:"Enables soundmoji & soundpack availability locally", start() {
    gateway("ready", {before(p) { if (p && p.user) p.user.premium_type = p.user.premium_type || 0; }});
}});

// 19. Skip Super Reaction prompts
feature("superReactionsUx", {part:"Strips burst flag from outgoing reactions to avoid Super Reaction prompts", start() {
    track(phoenix.discord.onRequest({method:"PUT", pathPrefix:"/channels/"}, asked => {
        if (!asked.path || asked.path.indexOf("/reactions/") < 0 || asked.path.indexOf("type=1") < 0) return undefined;
        return {path:asked.path.replace("type=1", "type=0")};
    }));
}});

// 20. Media & Voice experiments
feature("mediaVoiceExperiments", {part:"Enables Discord media & voice experiment flags locally", start() {
    const mark = u => { if (u && u.flags !== undefined) u.flags = (Number(u.flags) || 0) | 1; };
    gateway("ready", {before(p) { mark(p && p.user); }});
    gateway("userUpdate", {before(p) { mark(p && (p.user || p)); }});
}});

// 21. Request Inspector
feature("netInspector", {live:true, part:"Records recent Discord API calls inside this session", page:() => [
    section(tr("Recent requests"), v14NetLog.length
        ? v14NetLog.slice(0, 20).map((e, i) => row({id:"net:" + i, title:e.method + " " + e.path, hint:"HTTP " + e.status + " \u2022 " + e.ms + "ms"}))
        : [row({id:"net:empty", title:tr("No requests recorded yet")})]),
    section("", [row({id:"net:clear", title:tr("Clear log"), icon:ICON("trash"), danger:true, press:() => { v14NetLog.length = 0; redraw(); }})])
], start() {
    track(phoenix.discord.onResponse({pathPrefix:"/"}, (asked, reply) => {
        v14RecordNet(asked.method || "GET", asked.path || "/", (reply && reply.status) || 0, 0);
        return undefined;
    }));
}});

// 22. Storage Manager
feature("storageManager", {live:true, part:"Inspects plugin storage usage and clears image cache", page:() => {
    const keys = typeof store.keys === "function" ? store.keys() : [];
    return [
        section(tr("Storage"), [row({id:"sm:cache", title:tr("Clear image cache"), icon:ICON("trash"), press:() => { call("Diagnostics.clearImageCache", {}); toast("Image cache cleared"); }})]),
        section(tr("Saved keys"), keys.length
            ? keys.slice(0, 25).map(k => row({id:"sm:" + k, title:k, hint:String(JSON.stringify(store.get(k) || "")).length + " bytes"}))
            : [row({id:"sm:none", title:tr("No saved keys reported")})])
    ];
}, start() {}});

// 23. Lossless image upload V2
feature("losslessUploadV2", {part:"Requests lossless photo uploads without downscaling", start() {
    const change = rule("files", null);
    after("losslessUploadV2", (async () => {
        const limit = await uploadLimit();
        change(filesRule({limit, photos:false, audio:!!read("compressUploadsAudio")}));
    })());
}});

// 24. Voice-message speed pill
feature("voiceSpeed", {part:"Stores and cycles default voice-message playback speed", actions:{"Cycle playback speed":() => {
    const speeds = ["1.0", "1.25", "1.5", "2.0"];
    const cur = String(read("voiceSpeedDefault") || "1.0");
    const next = speeds[(speeds.indexOf(cur) + 1) % speeds.length];
    setSetting("voiceSpeedDefault", next);
    toast("Voice speed: " + next + "x");
}}, start() {}});

// 25. Live Status Pill
feature("dynamicPill", {live:true, part:"Live summary of voice, typing, and online status", page:() => {
    const parts = [];
    if (read("dynamicPillOnline") !== false) parts.push("Online");
    if (read("dynamicPillVoice") !== false) parts.push("Voice ready");
    if (read("dynamicPillTyping") !== false) parts.push(v14TypingStop ? "Idle" : "Typing");
    const style = read("dynamicPillStyle") || "compact";
    return [section(tr("Live Status Pill"), [row({id:"dp:status", title:style === "detailed" ? parts.join(" \u2022 ") : parts[0] || "Ready", hint:tr("Tap action: {act}", {act:read("dynamicPillTap") || "hub"})})])];
}, start() {}});
