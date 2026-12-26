// ---- Nitro themes ----
// Discord's servers drop a gradient from an account without Nitro. So it stays on this phone, in the same setting the
// classic client keeps it in, is left out of what is sent, and is put back into every copy of your settings that comes in.
const wholeNumber = (id, n) => varint(id << 3).concat(varint(n)), isBody = f => Array.isArray(f.value), rawOf = fields => fields.flatMap(f => f.raw || f);
const APPEARANCE = 13, LOOK = {theme:1, client:3, preset:2};
const gradients = {
    data() { const all = read("nitroThemeData"); return all && typeof all === "object" ? all : {}; },
    sharing:() => enabled("accountSwitcher") && !!read("accountSwitcherShare"),
    entry(user) { const all = gradients.data(); return (gradients.sharing() ? all.shared : all.users && all.users[user]) || null; },
    keep(user, entry) {
        const all = Object.assign({}, gradients.data()), clean = entry && (entry.preset != null || entry.theme != null) ? {preset:entry.preset == null ? null : entry.preset, theme:entry.theme == null ? null : entry.theme} : null;
        if (gradients.sharing()) { if (clean) all.shared = clean; else delete all.shared; }
        else { all.users = Object.assign({}, all.users); if (clean) all.users[user] = clean; else delete all.users[user]; }
        setSetting("nitroThemeData", all);
    },
    read(fields) {
        const theme = fields.find(f => f.id === LOOK.theme && !isBody(f)), client = fields.find(f => f.id === LOOK.client && isBody(f)), preset = client && fieldsOf(client.value).find(f => f.id === LOOK.preset && isBody(f));
        return {theme:theme ? Number(theme.value) : null, preset:preset ? Number((fieldsOf(preset.value).find(f => f.id === 1) || {value:0}).value) : null};
    },
    // The same settings with the look kept here. `whole` is false for a part that may leave the look out.
    show(text, whole, user) {
        if (typeof text !== "string") return null;
        const entry = gradients.entry(user), all = fieldsOf(toBytes(text)), at = all.findIndex(f => f.id === APPEARANCE && isBody(f));
        if (at < 0 && !whole) return null;
        gradients.theme = at < 0 ? null : gradients.read(fieldsOf(all[at].value)).theme;
        if (!entry) return null;
        const look = (at < 0 ? [] : fieldsOf(all[at].value)).filter(f => !(f.id === LOOK.client && entry.preset != null) && !(f.id === LOOK.theme && entry.theme != null));
        if (entry.theme != null) look.unshift(wholeNumber(LOOK.theme, entry.theme));
        if (entry.preset != null) look.push(field(LOOK.client, field(LOOK.preset, entry.preset ? wholeNumber(1, entry.preset) : [])));
        const made = field(APPEARANCE, rawOf(look));
        if (at < 0) all.push(made); else all[at] = made;
        gradients.shown = entry.preset != null;
        return fromBytes(rawOf(all));
    },
    // What goes to Discord: the look in it is kept here, and a gradient is taken out.
    send(text, user) {
        const all = fieldsOf(toBytes(text)), at = all.findIndex(f => f.id === APPEARANCE && isBody(f));
        if (at < 0) return null;
        const fields = fieldsOf(all[at].value), look = gradients.read(fields), had = gradients.entry(user);
        // Only taking a gradient off forgets it: a copy that never had one leaves what is kept alone.
        const preset = look.preset != null ? look.preset : gradients.shown ? null : had ? had.preset : null;
        gradients.shown = preset != null;
        gradients.keep(user, preset == null && !gradients.sharing() ? null : {preset, theme:look.theme});
        if (look.preset == null) return null;
        // Your other devices don't have the gradient, so they keep the theme they had too.
        const kept = fields.filter(f => f.id !== LOOK.client && (f.id !== LOOK.theme || gradients.theme == null));
        all[at] = field(APPEARANCE, rawOf(gradients.theme == null ? kept : [wholeNumber(LOOK.theme, gradients.theme)].concat(kept)));
        return fromBytes(rawOf(all));
    }, shown:false, theme:null // the theme Discord itself has for you
};
const SETTINGS_PATH = "/users/@me/settings-proto/1";
// Discord unlocks its picker by a list of single perks each account has. Only this phone's copy gets this one.
const THEME_PERK = 1n << 17n;
function themePerk(user, on) {
    const list = user.perks && user.perks.active_perks_bitmask;
    // An account whose plan alone decides keeps it that way: a list would take the plan's other perks away.
    if (!list && user.premium_type) return false;
    const now = BigInt(String(list && list[0] || 0)), next = on ? now | THEME_PERK : now & ~THEME_PERK;
    if (next === now) return false;
    user.perks = Object.assign({config_by_perk:{}, rules_version:null}, user.perks, {active_perks_bitmask:[String(next)].concat((list || []).slice(1))});
    return true;
}
feature("nitroThemes", {part:"Pick one in Discord's Appearance settings, under Theme. It shows on this phone only, and unlocks automatically", start() {
    let nitro = 0, active = true, nudging = false;
    track(() => { active = false; });
    const own = () => nitro === 2 ? null : me();
    const again = async () => {
        let user = await phoenix.discord.me();
        for (let i = 0; !user && active && i < 20; i++) {
            await phoenix.sleep(1500);
            user = await phoenix.discord.me();
        }
        nitro = user && user.premium_type || 0;
        if (!user || nitro === 2) return;
        const perkChanged = themePerk(user, running.has("nitroThemes"));
        if (perkChanged) phoenix.enqueue(phoenix.gateway.userUpdate, user);
        const hasGradient = !!gradients.entry(user.id);
        if (!perkChanged && !hasGradient) return;
        nudging = true;
        try {
            const settings = (await api("GET", SETTINGS_PATH)).settings;
            if (typeof settings !== "string") return;
            if (hasGradient) {
                const shown = running.has("nitroThemes") ? gradients.show(settings, true, user.id) : settings;
                phoenix.enqueue(phoenix.gateway.userSettingsProtoUpdate, {settings:{type:1, proto:shown || settings}, partial:false});
            }
            // phoenix.enqueue flushes before the next gateway event; echoing Discord's own appearance field prompts one at once.
            const appear = fieldsOf(toBytes(settings)).find(f => f.id === APPEARANCE && isBody(f));
            if (appear) await api("PATCH", SETTINGS_PATH, {settings:fromBytes(appear.raw)});
        } finally { nudging = false; }
    };
    track(phoenix.discord.onRequest({method:"PATCH", pathPrefix:SETTINGS_PATH}, asked => {
        if (nudging) return undefined;
        const user = own(), body = user && asked.json();
        if (!body || typeof body.settings !== "string") return undefined;
        const made = guard("nitro theme", () => gradients.send(body.settings, user));
        return made ? {body:Object.assign({}, body, {settings:made})} : undefined;
    }));
    const laid = reply => {
        if (nudging) return undefined;
        const user = own(), body = user && reply.status === 200 && reply.json();
        if (!body || typeof body.settings !== "string") return undefined;
        const made = guard("nitro theme", () => gradients.show(body.settings, true, user));
        return made ? {body:Object.assign({}, body, {settings:made})} : undefined;
    };
    track(phoenix.discord.onResponse({method:"GET", pathPrefix:SETTINGS_PATH}, laid));
    track(phoenix.discord.onResponse({method:"PATCH", pathPrefix:SETTINGS_PATH}, laid));
    gateway("userSettingsProtoUpdate", {before(payload) {
        const user = own(), settings = payload && payload.settings;
        if (!user || !settings || settings.type !== 1) return;
        const made = gradients.show(settings.proto, !payload.partial, user);
        if (made) settings.proto = made;
    }});
    gateway("userUpdate", {before(payload) { if (payload && payload.id === me() && payload.premium_type !== 2) themePerk(payload, true); }});
    gateway("ready", {before(payload) {
        const user = payload.user;
        if (!user || user.premium_type === 2) return;
        themePerk(user, true);
        const made = typeof payload.user_settings_proto === "string" && gradients.show(payload.user_settings_proto, true, user.id);
        if (made) payload.user_settings_proto = made;
    }});
    after("nitro themes", again());
    track(() => later(() => again(), 100));
}});

// ---- Stay in a call you are alone in ----
// Phoenix leaves a private call after 3 minutes alone, unless an experiment of Discord's turns that off. Accounts get
// their experiments as they sign in, as [hash of the name, variant, flags, revision]; variant 1 of this one stays.
const STAY = {hash:2819528729, variant:1}; // murmur3 of "2026-10-camp-in-dm"
feature("noBandwidthKick", {part:"From the next time Discord signs in, which is some minutes after you close it", start() {
    gateway("ready", {before(payload) {
        const all = payload.apex_experiments, user = payload.user && payload.user.id;
        if (!all || !all.assignments || !user) return;
        const users = all.assignments[1] || (all.assignments[1] = {}), mine = users[user] || (users[user] = {evaluation_id:null, assignments:[]});
        mine.assignments = (mine.assignments || []).filter(entry => entry[0] !== STAY.hash).concat([[STAY.hash, STAY.variant, 0, 1]]);
    }});
}});

// ---- Quests: see, accept and collect ----
// Nothing here reports time you didn't watch or play. The classic client does that, with its own warning about it.
const QUEST_PAGE = 12, questNews = {all:null, at:0, error:"", busy:false, wait:0};
const questTasks = q => { const t = q.config && (q.config.task_config_v2 || q.config.task_config); return Object.values(t && t.tasks || {}).filter(x => Number(x.target) > 0); };
const questReward = q => ((q.config.rewards_config || {}).rewards || [])[0] || {};
const questTitle = q => String((q.config.messages || {}).quest_name || (q.config.messages || {}).game_title || tr("Quest"));
const onPhone = task => /VIDEO|MOBILE/.test(task.type || "");
const QUEST_KINDS = [[/VIDEO/, "Watch a video"], [/STREAM/, "Stream a game"], [/ACTIVITY/, "Play an Activity"], [/PLAY/, "Play a game"]];
const questSkipped = () => new Set(String(read("questsSkippedIds") || "").split(",").map(s => s.trim()).filter(Boolean));
function questState(q) {
    const s = q.user_status || {}, tasks = questTasks(q), done = Math.max(0, ...tasks.map(t => Math.min(1, Number(((s.progress || {})[t.type] || {}).value || 0) / t.target)));
    return s.claimed_at ? "claimed" : s.completed_at ? "claim" : Date.parse(q.config.expires_at) <= Date.now() ? "over" : s.enrolled_at ? {done} : "new";
}
const QUEST_ORDER = {expiring:q => Date.parse(q.config.expires_at) || Infinity, fastest:q => Math.min(...questTasks(q).map(t => t.target)), rewards:q => -(questReward(q).orb_quantity || 0)};
const shownQuests = () => { const by = QUEST_ORDER[read("questsPriority")] || QUEST_ORDER.expiring; return (questNews.all || []).filter(q => !/^(claimed|over)$/.test(questState(q))).sort((a, b) => (questState(b) === "claim") - (questState(a) === "claim") || by(a) - by(b)); };
async function loadQuests() {
    try { const reply = await api("GET", "/quests/@me"); questNews.all = (reply && reply.quests || []).filter(q => q && q.id && q.config); questNews.error = ""; }
    catch (err) { questNews.error = err.message; }
    questNews.at = Date.now();
    redraw();
}
const openQuest = q => openUrl("discord://quests/" + q.id);
async function acceptQuest(q, own) {
    try { await quietly(() => api("POST", "/quests/" + q.id + "/enroll", {location:QUEST_PAGE, metadata_sealed:null, traffic_metadata_sealed:q.traffic_metadata_sealed || null})); }
    catch (err) {
        questNews.wait = Date.now() + Math.max(3600000, (err.retry || 0) * 1000);
        if (own) { toast("Discord wants you to accept this one on its own page"); openQuest(q); }
        return;
    }
    ui.toast(tr("Accepted: {name}", {name:questTitle(q)}));
    await loadQuests();
}
async function claimQuest(q, own) {
    try { await quietly(() => api("POST", "/quests/" + q.id + "/claim-reward", {platform:0, location:QUEST_PAGE, metadata_sealed:null, traffic_metadata_sealed:q.traffic_metadata_sealed || null})); }
    catch (err) {
        questNews.wait = Date.now() + 3600000;
        if (own) { toast("Discord wants you to claim this one on its own page"); openQuest(q); }
        return;
    }
    ui.toast(tr("Claimed reward for {name}", {name:questTitle(q)}));
    await loadQuests();
}
async function questMenu(q) {
    const state = questState(q), skipped = questSkipped(), off = skipped.has(q.id);
    const picked = await pick(questTitle(q), [state === "claim" ? {label:tr("Claim reward"), run:() => claimQuest(q, true)} : null, state === "new" ? {label:tr("Accept Quest"), run:() => acceptQuest(q, true)} : null,
        {label:tr("Open in Discord"), run:() => openQuest(q)}, {label:tr(off ? "Stop skipping" : "Skip this Quest"), run:() => { if (off) skipped.delete(q.id); else skipped.add(q.id); setSetting("questsSkippedIds", Array.from(skipped).join(",")); redraw(); }}].filter(Boolean));
    if (picked) await picked.run();
}
const questRow = q => {
    const state = questState(q), tasks = questTasks(q), kind = tasks.map(t => { const k = QUEST_KINDS.find(k => k[0].test(t.type)); return tr(k ? k[1] : "Quest") + (onPhone(t) ? "" : " (" + tr("on a computer") + ")"); });
    const left = Date.parse(q.config.expires_at) - Date.now(), days = Math.floor(left / 86400000);
    return row({id:"quest:" + q.id, title:questTitle(q), hint:Array.from(new Set(kind)).join(", ") + " · " + String(questReward(q).messages && questReward(q).messages.name || tr("Reward")) + " · " + (days > 0 ? tr("{n} days left", {n:days}) : tr("{n} hours left", {n:Math.max(0, Math.floor(left / 3600000))})),
        value:questSkipped().has(q.id) ? tr("Skipped") : state === "claim" ? tr("Ready to claim") : state === "new" ? tr("New") : Math.round(state.done * 100) + "%", arrow:true, press:() => doing("quests", () => questMenu(q))});
};
const QUEST_ROWS = new Set(["questsEnroll", "questsEnrollScope", "questsPriority", "questsAutoClaim", "questsNotifyDone"]);
feature("quests", {live:true, title:"Quests", hint:"Your Quests, how far you are, and their rewards.", part:"You watch or play them yourself. Finishing them without you stays in the classic client",
    skip:r => !QUEST_ROWS.has(r.key), page:() => {
        if (!questNews.busy && Date.now() - questNews.at > 60000) { questNews.busy = true; after("quests", loadQuests().finally(() => { questNews.busy = false; })); }
        const all = shownQuests();
        return [section(tr("Available Quests ({n})", {n:all.length}), all.map(questRow), questNews.error || (questNews.all ? all.length ? undefined : tr("No active Quests loaded") : tr("Loading\u2026"))),
            section("", [row({id:"quest-refresh", title:tr("Refresh Quests list"), icon:ICON("refresh"), press:() => doing("quests", loadQuests)})])];
    }, start() {
        let known = null;
        const look = async () => {
            await loadQuests();
            if (questNews.error || !questNews.all) return;
            const ready = questNews.all.filter(q => questState(q) === "claim"), skipped = questSkipped();
            if (known && read("questsNotifyDone")) ready.filter(q => !known.has(q.id)).forEach(q => ui.toast(tr("Quest finished: {name}", {name:questTitle(q)})));
            known = new Set(ready.map(q => q.id));
            if (Date.now() < questNews.wait) return;
            if (read("questsAutoClaim") && ready.length) { await claimQuest(ready[0], false); return; }
            const open = shownQuests();
            // One at a time: the next is accepted once the last one is done.
            if (!read("questsEnroll") || open.some(q => typeof questState(q) === "object")) return;
            const next = open.find(q => questState(q) === "new" && !skipped.has(q.id) && (read("questsEnrollScope") === "all" || questTasks(q).some(onPhone)));
            if (next) await acceptQuest(next, false);
        };
        after("quests", (async () => { await phoenix.sleep(8000); if (running.has("quests")) await look(); })());
        every(900000, () => after("quests", look()));
    }});

// ---- Badges: how far you are ----
const badgeNews = {all:null, at:0, error:""};
async function loadBadges() {
    try { badgeNews.all = (await api("GET", "/users/@me/badges")).badges || []; badgeNews.error = ""; } catch (err) { badgeNews.error = err.message; }
    badgeNews.at = Date.now();
    redraw();
}
const badgeRow = b => {
    const p = (b.progress || [])[0], tier = key => ((b.tiers || []).find(t => t.key === key) || {}).name;
    const unit = p && /^[a-z]+$/.test(p.unit || "") ? " " + tr(p.unit) : "";
    const now = p && p.current != null ? (p.threshold ? tr("{current} of {goal}", {current:p.current, goal:p.threshold}) : p.current) + unit : b.info_label || "";
    return row({id:"badge:" + b.badge_id, title:b.name + (tier(b.current_tier) ? " · " + tier(b.current_tier) : ""), hint:b.next_tier ? tr("Next: {name}", {name:tier(b.next_tier)}) + (p && p.progress_helper_text ? " · " + p.progress_helper_text : "") : tr("Top level reached"), value:now});
};
feature("badges", {live:true, title:"Badges", hint:"How far you are with each badge.", part:"Reporting games you aren't playing stays in the classic client", skip:() => true, page:() => {
    if (Date.now() - badgeNews.at > 60000) { badgeNews.at = Date.now(); after("badges", loadBadges()); }
    const all = (badgeNews.all || []).filter(b => (b.progress || []).length);
    return [section(tr("Badge progress"), all.map(badgeRow), badgeNews.error || (badgeNews.all ? undefined : tr("Loading\u2026"))),
        section("", [row({id:"badge-refresh", title:tr("Refresh badge progress"), hint:tr("Discord can take a day or two to add new play time."), icon:ICON("refresh"), press:() => doing("badges", loadBadges)})])];
}});
