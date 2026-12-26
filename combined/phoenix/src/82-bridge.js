// What only this project's own Java code can do, asked through an address that never leaves the phone (Bridge.java).
async function phone(what, body) {
    const reply = await phoenix.fetch("http://bettercord.invalid/" + what, {method:"POST", body:JSON.stringify(body || {})}), said = reply.json();
    if (!reply.ok) throw new Error(tr(String(said)));
    return said;
}

// Rules for what Phoenix sends: to Discord's connection ("identify", "presence", "voice") and to Android ("calls").
// Every feature adds its part, and all of them go to Java together. Java forgets rules that aren't confirmed after a
// start, so they are sent at every start even if there are none.
const ruleParts = new Map();
let rulesWaiting = false, ruleCount = 0;
function composeRules() {
    const out = {calls:{}};
    for (const {part, value} of ruleParts.values()) {
        if (part === "calls") for (const [method, rule] of value) (out.calls[method] = out.calls[method] || []).push(rule);
        else out[part] = Object.assign({}, out[part], value);
    }
    return out;
}
function rulesChanged() { if (!rulesWaiting) { rulesWaiting = true; later(() => { rulesWaiting = false; return phone("rules", composeRules()); }, 80); } }
// Adds a part and returns what changes it (null takes it away). It goes with the feature that added it.
function rule(part, value) {
    const id = ++ruleCount;
    const change = next => { if (next) ruleParts.set(id, {part, value:next}); else ruleParts.delete(id); rulesChanged(); };
    change(value);
    track(() => change(null));
    return change;
}
// A rule for one of Phoenix's calls to Android, in the numbers this Discord uses. "when", "set" and "scale" name fields.
function callRule(name, fields, about) {
    if (!host || !host[name]) return null;
    const numbers = values => { const out = {}; for (const key of Object.keys(values || {})) { if (host["=" + key] === undefined) return null; out[host["=" + key]] = values[key]; } return out; };
    const made = {when:numbers(about.when), set:numbers(about.set), scale:numbers(about.scale), decode:!!about.decode};
    if (about.answer) made.answer = about.answer;
    return made.when && made.set && made.scale ? [host[name][1], made] : null;
}
rulesChanged();
// The requests Java looks at: ones with a file for it to put in, and the device each of them names.
{ const files = callRule("Networking.request", {url:1}, {decode:true}); if (files) rule("calls", [files]); }

// ---- This phone's own call ----
// Discord doesn't tell plugins when you leave, and a call on your computer looks the same as one here. Java sees what this
// phone says about its own call.
const own = {channel:null, muted:false, deaf:false, seen:list()};
async function readCall() {
    const state = await phone("voice"), channel = state.channel_id || null, was = own.channel, before = own.muted + "," + own.deaf;
    own.muted = !!state.self_mute; own.deaf = !!state.self_deaf; own.channel = channel;
    if (was && !channel && voice.mine && voice.mine.channel === was) takeVoice({user_id:me(), channel_id:null, guild_id:voice.mine.guild}, null, false);
    if (was !== channel) own.seen.items.slice().forEach(item => guard("call", () => item.run({joined:!!channel && !was, left:!channel && !!was, channel, guild:state.guild_id || null})));
    else if (before !== own.muted + "," + own.deaf) own.seen.items.slice().forEach(item => guard("call", () => item.run({changed:true, channel})));
    return state;
}
let callAsked = false;
const callSoon = () => { if (!callAsked) { callAsked = true; later(async () => { try { await readCall(); } finally { callAsked = false; } }, 150); } };
voice.seen.add({run:e => { if (e.own) callSoon(); }});
let pollingCall = true;
phoenix.onUnload(() => { pollingCall = false; });
after("call", (async () => { while (pollingCall) { await phoenix.sleep(own.channel || voice.mine ? 1500 : 5000); if (!pollingCall) return; try { await readCall(); } catch (_) { return; } } })());
const inCall = () => { if (own.channel) return true; toast("Join a voice channel first"); return false; };
const pressCall = action => phone("voice", {action}).then(callSoon);

// ---- Fake deafen ----
const fake = {on:false, rule:null, mute:false};
async function setFake(on) {
    if (on === fake.on) return;
    if (on) {
        await readCall();
        if (!inCall()) return;
        if (own.deaf) { toast("You're already deafened"); return; }
        fake.mute = !!read("fakeDeafenMuteMic"); fake.wasMuted = own.muted; fake.on = true;
        fake.rule({self_deaf:true});
        if (fake.mute && !own.muted) await pressCall("mute");
    } else {
        fake.on = false;
        if (fake.rule) fake.rule(null);
        if (fake.mute && !fake.wasMuted && own.channel && own.muted) await pressCall("unmute");
    }
    toast(on ? "Others see you as deafened" : "Fake deafen is off");
    voicePanelChanged(); redraw();
}
const fakeRow = () => switchRow({id:"fake-now", title:tr("Fake deafen"), hint:own.channel ? tr("Look deafened to everyone else while you can still hear.") : tr("Join a voice channel first"), on:fake.on, off:!own.channel && !fake.on, toggle:() => doing("fake deafen", () => setFake(!fake.on))});
feature("fakeDeafen", {live:true, skip:r => r.type === "note", page:() => [section(tr("Now"), [fakeRow()], tr("Also in Better Voice Controls, on the bar of a call."))], start() {
    fake.rule = rule("voice", null);
    own.seen.add({run(e) {
        if (!fake.on) return;
        // Unmuting ends it when the mic was to stay muted, so you never talk while you look deafened.
        if (e.left || own.deaf || fake.mute && e.changed && !own.muted) { fake.wasMuted = true; after("fake deafen", setFake(false)); }
    }});
    hubRows.add({title:"Fake deafen", icon:ICON("headphones_deny"), order:40, value:() => tr(fake.on ? "On" : "Off"), run:() => setFake(!fake.on)});
    track(() => { if (fake.on) { fake.on = false; } });
}});

// ---- Mute or deafen on joining ----
feature("autoVoiceMute", {live:true, start() {
    own.seen.add({async run(e) {
        if (!e.joined || read("autoVoiceMuteServersOnly") && !e.guild) return;
        await phoenix.sleep(350);
        if (own.channel !== e.channel) return;
        if (read("autoVoiceMuteDeaf")) { if (!own.deaf) after("deafen", pressCall("deafen")); } else if (read("autoVoiceMuteMic") && !own.muted) after("mute", pressCall("mute"));
    }});
}});

// ---- Sleep timer ----
const sleeper = {ends:0, turn:0};
function stopSleeper(said) { if (!sleeper.ends) return; sleeper.ends = 0; sleeper.turn++; if (said) toast("Sleep timer cancelled"); voicePanelChanged(); redraw(); }
function startSleeper(minutes) {
    if (!inCall()) return;
    const mins = Math.max(1, Math.min(180, Number(minutes) || 30)), turn = ++sleeper.turn;
    sleeper.ends = Date.now() + mins * 60000;
    ui.toast(tr("Voice sleep timer set for {n} min", {n:mins}));
    voicePanelChanged(); redraw();
    after("sleep timer", (async () => {
        let warned = mins <= 1;
        while (turn === sleeper.turn) {
            const left = sleeper.ends - Date.now();
            if (left <= 0) break;
            if (!warned && left <= 60000) { warned = true; toast("Voice sleep timer: 1 minute left"); }
            await phoenix.sleep(Math.min(left, warned ? 60000 : left - 59900));
        }
        if (turn !== sleeper.turn) return;
        sleeper.ends = 0;
        if (own.channel) { await pressCall("hangup"); toast("Sleep timer disconnected you from voice"); }
        redraw();
    })());
}
const sleeperLeft = () => sleeper.ends ? Math.max(1, Math.ceil((sleeper.ends - Date.now()) / 60000)) : 0;
feature("voiceSleepTimer", {live:true, skip:r => r.type === "action", page:() => [section(tr("Controls"), [
    sleeper.ends ? row({id:"sleep-stop", title:tr("Cancel active sleep timer"), hint:tr("Disconnects your current voice call in about {n} min.", {n:sleeperLeft()}), danger:true, press:() => stopSleeper(true)})
        : row({id:"sleep-start", title:tr("Start sleep timer ({n} min)", {n:read("voiceSleepTimerMinutes")}), hint:tr("Starts the countdown for your current voice call."), press:() => startSleeper(read("voiceSleepTimerMinutes"))})])], start() {
    own.seen.add({run(e) { if (e.left) stopSleeper(false); }});
    track(() => stopSleeper(false));
    hubRows.add({title:"Voice call sleep timer", icon:ICON("clock"), order:41, value:() => sleeper.ends ? tr("{n} min left", {n:sleeperLeft()}) : tr("Off"), run() { if (sleeper.ends) stopSleeper(true); else startSleeper(read("voiceSleepTimerMinutes")); }});
}});

// ---- Louder calls ----
// Phoenix plays calls with its own code, so this makes the phone's sound louder while you are in one, everyone alike.
const boost = {now:100, wanted:null};
async function setBoost(percent) {
    if (percent === boost.now) return;
    await phone("phone", {boost:percent / 100});
    boost.now = percent; voicePanelChanged(); redraw();
}
const boostSteps = () => [100, 150, 200, 300, 400, 500].filter(n => n <= Number(read("voiceVolumeBoostMax")));
async function pickBoost() { const picked = await pick("Call volume", boostSteps().map(n => ({label:n + "%" + (n === boost.now ? " ✓" : ""), n}))); if (picked) { boost.wanted = picked.n; if (own.channel) await setBoost(picked.n); else redraw(); } }
feature("voiceVolumeBoost", {live:true, part:"Everyone in the call gets louder together", skip:r => r.type === "action" || r.type === "note", page:() => [section(tr("Manage"), [
    row({id:"boost-now", title:tr("Call volume"), hint:tr("Applies while you are in a call. Your phone's volume keys still work."), value:(own.channel ? boost.now : boost.wanted || read("voiceVolumeBoostDefault")) + "%", arrow:true, press:() => doing("boost", pickBoost)})])], start() {
    const wanted = () => boost.wanted || Number(read("voiceVolumeBoostDefault")) || 100;
    own.seen.add({run(e) { if (e.joined) after("boost", setBoost(wanted())); if (e.left) after("boost", setBoost(100)); }});
    if (own.channel) after("boost", setBoost(wanted()));
    track(() => { if (boost.now !== 100) after("boost", setBoost(100)); });
}});

// ---- Voice channel options ----
const DEFAULT_SOUNDS = "DEFAULT", soundLists = new Map();
async function soundsOf(guild) {
    if (soundLists.has(guild)) return soundLists.get(guild);
    const reply = await api("GET", guild === DEFAULT_SOUNDS ? "/soundboard-default-sounds" : "/guilds/" + guild + "/soundboard-sounds"), all = (Array.isArray(reply) ? reply : reply && reply.items || []).filter(s => s.available !== false);
    soundLists.set(guild, all);
    return all;
}
const playSound = sound => phone("sound", {url:"https://cdn.discordapp.com/soundboard-sounds/" + sound.sound_id, volume:sound.volume === undefined ? 1 : sound.volume});
const sendSound = (guild, sound) => api("POST", "/channels/" + own.channel + "/send-soundboard-sound", Object.assign({sound_id:sound.sound_id, emoji_id:sound.emoji_id || null, emoji_name:sound.emoji_name || null}, guild === DEFAULT_SOUNDS ? null : {source_guild_id:guild}));
async function pickSoundServer(title) {
    const rows = (await cached.guilds()).map(guild => ({id:guild.id || guild.properties.id, title:guildName(guild)})).sort((a, b) => a.title.localeCompare(b.title));
    return pickFrom(tr(title), [{id:DEFAULT_SOUNDS, title:tr("Default sounds")}].concat(rows));
}
const soundTitle = sound => (sound.emoji_name && !sound.emoji_id ? sound.emoji_name + " " : "") + sound.name;
async function pickExitSound() {
    const from = await pickSoundServer("Goodbye sound");
    if (!from) return;
    const picked = await pickFrom(from.title, (await soundsOf(from.id)).map(sound => ({id:sound.sound_id, title:soundTitle(sound), sound})));
    if (!picked) return;
    setSetting("voiceOptionsExitSound", from.id + ":" + picked.id);
    store.set("exitSound", {id:from.id + ":" + picked.id, name:picked.title + ", " + from.title});
    await playSound(picked.sound);
}
const exitName = () => { const id = String(read("voiceOptionsExitSound") || ""), saved = store.get("exitSound"); return !id ? tr("None") : saved && saved.id === id ? saved.name : id; };
feature("voiceOptions", {part:"The set volume is your phone's call volume", page:() => [section(tr("When you leave"), [
    row({id:"exit-sound", title:tr("Sound"), value:exitName(), arrow:true, press:() => doing("sound", pickExitSound)}),
    read("voiceOptionsExitSound") ? row({id:"exit-none", title:tr("Remove the sound"), danger:true, press:() => setSetting("voiceOptionsExitSound", "")}) : null])], start() {
    own.seen.add({async run(e) {
        if (!e.joined) return;
        if (read("voiceOptionsVolume")) after("volume", phone("phone", {volume:Number(read("voiceOptionsVolumeLevel")) / 100}));
        const to = {speaker:"speaker", earpiece:"earpiece", bluetooth:"bluetooth", wired:"headset"}[read("voiceOptionsOutput")];
        // The call takes a moment to connect, and Phoenix picks a device itself then.
        if (to) for (const wait of [1500, 2500]) { await phoenix.sleep(wait); if (own.channel !== e.channel) return; call("Voice.setAudioRoute", {route:to}); }
    }});
    const chime = [["user_join", "voiceOptionsJoinSound"], ["user_leave", "voiceOptionsLeaveSound"]].map(([name, key]) => { const level = !read(key) ? 0 : Math.min(100, Number(read("voiceOptionsSoundVolume"))) / 100; return level < 1 ? callRule("Voice.playBundledSound", {name:1, volume:1}, {when:{name}, scale:{volume:level}}) : null; }).filter(Boolean);
    if (chime.length) rule("calls", chime);
    onPress("panel-leave", through => {
        const [guild, sound] = String(read("voiceOptionsExitSound") || "").split(":");
        if (!read("voiceOptionsExit") || !sound || !own.channel) { through(); return; }
        // Leaving waits for the sound, but never long.
        let left = false;
        const leave = () => { if (!left) { left = true; through(); } };
        after("goodbye sound", sendSound(guild, {sound_id:sound}).finally(leave));
        later(leave, 1200);
    });
}});

// ---- Soundboard: every server's sounds ----
async function openSoundboard() {
    const from = await pickSoundServer("Soundboard");
    if (!from) return;
    const sounds = await soundsOf(from.id);
    openPage(from.title, () => [small(tr("Tap a sound to hear it on this phone. In a call, it can also be played for everyone."), {fontSize:13, lineHeight:18}), sounds.length ? section("", sounds.map(sound => row({id:"sound:" + sound.sound_id, title:soundTitle(sound), icon:ICON("soundboard"),
        press:() => doing("soundboard", async () => {
            if (!own.channel) { await playSound(sound); return; }
            const picked = await pick(sound.name, [{label:tr("Listen on this phone"), here:true}, {label:tr("Play for everyone in the call")}]);
            if (!picked) return;
            if (picked.here) { await playSound(sound); return; }
            try { await sendSound(from.id, sound); } catch (err) {
                await playSound(sound);
                copy("https://cdn.discordapp.com/soundboard-sounds/" + sound.sound_id, "Discord didn't play it for the others. A link to the sound was copied.");
            }
        })}))) : small(tr("Nothing found"), {fontSize:14})]);
}
feature("unlockSoundboard", {live:true, part:"On a page of its own. Discord still checks what you play for others", page:() => [section("", [row({id:"soundboard", title:tr("Open the soundboard"), icon:ICON("soundboard"), arrow:true, press:() => doing("soundboard", openSoundboard)})])], start() {
    hubRows.add({title:"Soundboard", icon:ICON("soundboard"), order:42, run:openSoundboard});
}});

// ---- One button in the call for all of these ----
let panelButtons = [];
function voicePanelChanged() { if (running.has("betterVoicePanel")) guard("voice panel", drawVoicePanel); }
async function openVoiceSheet() {
    await readCall();
    const options = [];
    if (running.has("fakeDeafen") && read("betterVoicePanelShowDeafen")) options.push({label:tr(fake.on ? "Disable Fake Deafen" : "Enable Fake Deafen"), icon:ICON("headphones_deny"), run:() => setFake(!fake.on)});
    if (running.has("voiceSleepTimer") && read("betterVoicePanelShowSleep")) {
        if (sleeper.ends) options.push({label:tr("Cancel Sleep Timer ({n}m left)", {n:sleeperLeft()}), icon:ICON("clock"), danger:true, run:() => stopSleeper(true)});
        else {
            options.push({label:tr("Start Sleep Timer ({n} min)", {n:read("voiceSleepTimerMinutes")}), icon:ICON("clock"), run:() => startSleeper(read("voiceSleepTimerMinutes"))});
            options.push({label:tr("Quick Sleep: 15 min / 60 min"), icon:ICON("clock"), async run() { const picked = await pick("Voice call sleep timer", [15, 30, 45, 60, 90, 120].map(n => ({label:tr("{n} minutes", {n}), n}))); if (picked) startSleeper(picked.n); }});
        }
    }
    if (running.has("voiceVolumeBoost") && read("betterVoicePanelShowVolume")) options.push({label:tr("Call volume") + ": " + boost.now + "%", icon:ICON("voice_normal"), run:pickBoost});
    if (running.has("unlockSoundboard")) options.push({label:tr("Soundboard"), icon:ICON("soundboard"), run:openSoundboard});
    if (options.length && read("betterVoicePanelShowJump")) options.push({label:tr("Open Quick Jump"), icon:ICON("magnifying_glass"), run:openHub});
    options.push({label:tr("Better Voice Panel Settings"), icon:ICON("wrench"), run:() => openFeature(byKey.get("betterVoicePanel"))});
    const picked = await pick("Better Voice Controls", options);
    if (picked) { await phoenix.sleep(250); await picked.run(); }
}
function drawVoicePanel() {
    panelButtons.forEach(remove => guard("voice panel", remove)); panelButtons = [];
    const active = fake.on || !!sleeper.ends || boost.now > 100;
    for (const at of ui.find({exact:"panel-header-right"})) panelButtons.push(ui.mount(at, node("view", {width:40, height:40, radius:20, align:"center", justify:"center", background:active ? C.brand : 0x33000000, activeBackground:C.press, role:"button", accessibilityLabel:tr("Better Voice Controls"), accessibilityId:"bettercord-voice"},
        [node("image", {uri:ICON("sparkles"), width:20, height:20, tint:4294967295, scale:"fit"})], () => doing("voice controls", openVoiceSheet)), {before:"start"}));
}
feature("betterVoicePanel", {live:true, skip:r => r.type === "note", start() {
    ui.onNode && track(ui.onNode({exact:"panel-header-right"}, () => later(voicePanelChanged, 60)));
    later(voicePanelChanged);
    hubRows.add({title:"Better Voice Controls", icon:ICON("voice_normal"), order:39, run:openVoiceSheet});
    track(() => { panelButtons.forEach(remove => guard("voice panel", remove)); panelButtons = []; });
}});

// ---- Sound, motion and memory of this phone ----
feature("noHandsfree", {start() { after("bluetooth", phone("phone", {bluetooth:true})); track(() => after("bluetooth", phone("phone", {bluetooth:false}))); }});

feature("smoothAnimations", {part:"Everything that moves follows one speed", skip:r => r.type === "note" || r.type === "info" || r.type === "action" || r.key === "smoothAnimationsLayout" || r.set && "smoothAnimationsFeel" in r.set, page:() => [section(tr("Animation speed"), [
    checkRow({id:"speed-half", title:tr("Snappy (0.5x)"), hint:tr("Twice as fast while keeping smooth visual feedback."), on:String(read("smoothAnimationsScale")) === "0.5", press:() => setSetting("smoothAnimationsScale", "0.5")})])], start() {
    const scale = Number(read("smoothAnimationsScale"));
    after("animation speed", phone("phone", {animation:Number.isFinite(scale) ? scale : 1}));
    track(() => after("animation speed", phone("phone", {animation:1})));
}});

const measured = {now:null, asked:false};
const megabytes = n => Math.round(n / 1048576) + " MB";
const measure = what => phone(what).then(said => { measured.now = said; redraw(); return said; });
feature("startupTimings", {live:true, skip:() => true, page() {
    if (!measured.asked) { measured.asked = true; after("measure", measure("start")); }
    const m = measured.now;
    return [section(tr("Memory & Profiling"), [
        row({id:"measure", title:tr("Refresh telemetry"), icon:ICON("refresh"), press:() => doing("measure", () => measure("start"))}),
        row({id:"trim", title:tr("Trim memory & image cache now"), icon:ICON("trash"), press:() => doing("trim", async () => { const was = m && m.total, now = await measure("trim"); call("Diagnostics.clearImageCache", {}); ui.toast(tr("Memory trimmed") + (was && now.total < was ? ": " + megabytes(was - now.total) : "")); })})]),
    m ? section(tr("Measured Startup Marks ({n})", {n:3}), [infoRow(tr("Discord's code loaded"), m.untilLoaded + " ms"), infoRow(tr("Bettercord started"), m.untilPlugin ? m.untilPlugin + " ms" : "?"), infoRow(tr("Open for"), span(m.sinceStart))]) : null,
    m ? section(tr("Memory"), [infoRow(tr("In total"), megabytes(m.total)), infoRow(tr("Phoenix and pictures"), megabytes(m.nativeUsed)), infoRow(tr("Android's part"), megabytes(m.javaUsed))]) : null];
}, start() { measured.asked = false; }});
