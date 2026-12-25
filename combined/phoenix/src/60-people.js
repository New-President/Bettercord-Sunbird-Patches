// ---- People ----
const TAGS = [["staffTagAdmin", "Admin", ["ADMINISTRATOR"], "#F23F42"], ["staffTagManager", "Manager", ["MANAGE_GUILD", "MANAGE_ROLES", "MANAGE_CHANNELS"], "#F0B232"], ["staffTagMod", "Mod", ["KICK_MEMBERS", "BAN_MEMBERS", "MODERATE_MEMBERS", "MANAGE_MESSAGES"], "#23A55A"]];
const guildCache = new Map();
async function guildFor(channel) {
    if (!channelGuild.size) await learnChannels();
    const id = channelGuild.get(channel);
    if (!id) return null;
    const known = guildCache.get(id);
    if (known && Date.now() - known.at < 60000) return known.guild;
    const guild = cached.guild(id);
    guildCache.set(id, {at:Date.now(), guild});
    return guild;
}
function staffTagFor(guild, member, user) {
    const own = guild.properties || guild;
    if (read("staffTagOwner") && own.owner_id === user.id) return {text:(read("staffTagCrown") ? "👑 " : "") + tr("Owner"), color:argb("#F0B232")};
    const held = new Set(member && member.roles || []);
    let mask = 0n;
    for (const role of guild.roles || []) if (held.has(role.id)) mask |= bits(role.permissions);
    const found = TAGS.find(([key, , names]) => read(key) && names.some(name => mask >> BigInt(PERMISSIONS[name]) & 1n));
    return found ? {text:tr(found[1]), color:argb(found[3])} : null;
}
feature("staffTag", {start() {
    accessory({placement:"header", priority:70, async render(ctx) {
        const m = ctx.message;
        if (!m || !m.author || m.author.bot || m.webhook_id) return null;
        const guild = await guildFor(m.channel_id || ctx.channelId);
        if (!guild) return null;
        return staffTagFor(guild, m.member || await cached.member(guild.id || guild.properties.id, m.author.id), m.author);
    }});
}});

// Who is online, on what, and doing what, as Discord reports it from when it connects.
const presences = new Map(), presenceSeen = list();
function noPresence(p) { return !p || typeof p !== "object" || !(p.user && p.user.id || p.user_id); }
function takePresence(p, quiet) {
    if (noPresence(p)) return;
    const id = p.user && p.user.id || p.user_id, was = presences.get(id), now = {status:p.status || "offline", client:p.client_status || {}, activities:p.activities || []};
    presences.set(id, now);
    if (presences.size > 5000) presences.delete(presences.keys().next().value);
    presenceSeen.items.slice().forEach(item => guard("presence", () => item.run(id, now, was, quiet)));
}
const manyPresences = value => { if (Array.isArray(value)) value.forEach(manyPresences); else if (value && typeof value === "object") { if (noPresence(value)) Object.values(value).forEach(v => { if (Array.isArray(v)) manyPresences(v); }); else takePresence(value, true); } };
const watchPresences = () => {
    ["ready", "readySupplemental"].forEach(name => gateway(name, {after:event => { if (event) { manyPresences(event.presences); manyPresences(event.merged_presences); } }}));
    gateway("presencesReplace", {after:event => manyPresences(event.presences || event)});
    gateway("presenceUpdate", {after:event => takePresence(event, false)});
    gateway("guildMemberListUpdate", {after:event => (event.ops || []).forEach(op => (op.items || [op.item]).forEach(item => { if (item && item.member && item.member.presence) takePresence(Object.assign({user:item.member.user}, item.member.presence), true); }))});
};
watchPresences();
const DEVICES = {desktop:"🖥️", mobile:"📱", web:"🌐", embedded:"🎮", vr:"🥽"}, STATUS_COLORS = {online:"#23A55A", idle:"#F0B232", dnd:"#F23F42"};
const devicesOf = id => { const p = presences.get(id), on = p ? Object.keys(p.client).filter(k => DEVICES[k]) : []; return on.length ? {text:on.map(k => DEVICES[k]).join(""), color:argb(STATUS_COLORS[p.client[on[0]]] || "#80848E")} : null; };
feature("platformIndicators", {part:"Next to names in chat, in lists and on profiles", start() {
    const places = [];
    if (read("piDmHeader")) places.push(accessory({placement:"header", priority:60, render:ctx => ctx.message && ctx.message.author ? devicesOf(ctx.message.author.id) : null}));
    if (read("piUserList") && ui.addMemberDecoration) places.push(track(ui.addMemberDecoration({priority:60, render:ctx => devicesOf(ctx.userId)})));
    if (read("piProfile")) profileLine(id => { const p = presences.get(id), on = p ? Object.keys(p.client).filter(k => DEVICES[k]) : []; return on.length ? on.map(k => DEVICES[k] + " " + tr({desktop:"Desktop", mobile:"Mobile", web:"Web", embedded:"Console", vr:"VR"}[k])).join(" · ") : null; }, 5);
    presenceSeen.add({run(id, now, was) { if (JSON.stringify(now.client) !== JSON.stringify(was && was.client || {})) places.forEach((p, i) => { if (i && p.update) p.update(id); }); }});
}});

const connections = async type => { const all = await api("GET", "/users/@me/connections"); return (all || []).filter(c => c.type === type); };
const along = {user:null, song:null};
const songOf = id => { const p = presences.get(id); return p && p.activities.find(a => a.sync_id && a.timestamps && a.timestamps.start) || null; };
async function spotify(method, path, body) {
    if (!along.token || Date.now() - along.tokenAt > 45 * 60000) {
        const own = (await connections("spotify"))[0];
        if (!own) throw new Error(tr("Link your Spotify account in Discord's settings first."));
        const got = await api("GET", "/users/@me/connections/spotify/" + own.id + "/access-token");
        along.token = got.access_token; along.tokenAt = Date.now();
    }
    const reply = await phoenix.fetch("https://api.spotify.com/v1" + path, Object.assign({method, headers:{Authorization:"Bearer " + along.token, "Content-Type":"application/json"}}, body ? {body:JSON.stringify(body)} : null));
    if (reply.status === 401) { along.token = null; throw new Error(tr("Listen along couldn't reach Spotify. Try again.")); }
    const text = reply.text();
    if (/PREMIUM_REQUIRED/.test(text)) throw new Error(tr("Listen along needs Spotify Premium."));
    if (/NO_ACTIVE_DEVICE/.test(text)) throw new Error(tr("Open Spotify on your phone and play anything, then try again."));
    return text ? safeJsonParse(text, null) : null;
}
async function playSong(song) {
    const now = await spotify("GET", "/me/player"), device = now && now.device && now.device.id || (((await spotify("GET", "/me/player/devices")) || {}).devices || []).filter(d => d.type === "Smartphone").map(d => d.id)[0];
    if (!device) throw new Error(tr("Open Spotify on your phone and play anything, then try again."));
    const about = await spotify("GET", "/tracks/" + encodeURIComponent(song.sync_id));
    await spotify("PUT", "/me/player/play?device_id=" + encodeURIComponent(device), {context_uri:about.album.uri, offset:{uri:"spotify:track:" + song.sync_id}, position_ms:Math.max(0, Date.now() - song.timestamps.start + (Number(read("listenAlongOffset")) || 0) * 1000)});
    along.song = song.sync_id + ":" + song.timestamps.start;
}
feature("listenAlong", {live:true, start() {
    profileButton({label:"Listen along", order:10, visible:u => !!songOf(u.id) && u.id !== me() && along.user !== u.id, async run(u) { await playSong(songOf(u.id)); along.user = u.id; toast("Listening along"); redrawProfile(u.id); }});
    profileButton({label:"Stop listening along", order:10, visible:u => along.user === u.id, run(u) { along.user = null; toast("Stopped"); redrawProfile(u.id); }});
    presenceSeen.add({run(id) {
        if (along.user !== id) return;
        const song = songOf(id);
        if (song && song.sync_id + ":" + song.timestamps.start !== along.song) doing("listen along", () => playSong(song).catch(err => { along.user = null; throw err; }));
    }});
    track(() => { along.user = null; });
}});

// Friends and servers as they were last seen, to notice who is gone; saved the way the classic client does.
const seenBefore = () => { const seen = read("removedSeen"); return seen && seen.user === me() ? seen : null; };
async function seenNow() {
    const friends = {}, guilds = {}, [relationships, servers] = await Promise.all([cached.relationships(), cached.guilds()]), ids = relationships.filter(r => r.type === 1).map(r => r.user_id || r.id), users = await usersById(ids);
    ids.forEach(id => { friends[id] = nameOf(users.get(id)).slice(0, 80); });
    servers.forEach(g => { guilds[g.id || g.properties.id] = guildName(g).slice(0, 80); });
    return {user:me(), friends, guilds};
}
function removal(kind, name, count) {
    const old = seenBefore() || {history:[]}, text = kind === "f" ? tr("{name} removed you as a friend", {name}) : tr("You were removed from {name}", {name});
    ui.notify({title:tr("Removed"), body:text, icon:ICON(kind === "f" ? "user_minus" : "server"), durationMs:10000});
    setSetting("removedSeen", Object.assign({}, old, {history:[{k:kind, n:name, c:count || 0, t:Date.now()}].concat(old.history || []).slice(0, 50)}));
}
feature("removedAlerts", {live:true, skip:r => r.type === "info", part:"While Discord runs, and it catches up when it opens", page() {
    const history = (seenBefore() || {}).history || [];
    return [section(tr("Recent"), history.slice(0, 30).map((e, i) => row({id:"removed" + i, title:e.n || "?", hint:tr(e.k === "f" ? "Friend" : "Server") + " · " + dateText(e.t) + " " + clock(e.t)})), history.length ? undefined : tr("No removals yet"))];
}, start() {
    const left = new Set(), ended = new Set();
    track(phoenix.discord.onRequest({method:"DELETE", pathPrefix:"/users/@me/guilds/"}, asked => { left.add(asked.path.split("/").pop().split("?")[0]); }));
    track(phoenix.discord.onRequest({method:"DELETE", pathPrefix:"/users/@me/relationships/"}, asked => { ended.add(asked.path.split("/").pop().split("?")[0]); }));
    const remember_ = async () => { const now = await seenNow(), old = seenBefore() || {history:[]}; if (JSON.stringify([old.friends, old.guilds]) !== JSON.stringify([now.friends, now.guilds])) setSetting("removedSeen", Object.assign({}, old, now)); };
    const compare = async () => {
        await phoenix.sleep(12000);
        const old = seenBefore(), now = await seenNow();
        if (old && read("removedAlertsClosed") && Object.keys(now.guilds).length + Object.keys(now.friends).length > 0) {
            if (read("removedAlertsFriends") && old.friends && (Object.keys(now.friends).length || Object.keys(old.friends).length < 2)) Object.keys(old.friends).filter(id => !now.friends[id]).slice(0, 5).forEach(id => removal("f", old.friends[id]));
            if (read("removedAlertsServers") && old.guilds && Object.keys(now.guilds).length) Object.keys(old.guilds).filter(id => !now.guilds[id]).slice(0, 5).forEach(id => removal("g", old.guilds[id]));
        }
        await remember_();
    };
    after("friends and servers", compare());
    gateway("relationshipRemove", {after(r) { if ((r.type === 1 || r.type === undefined) && !ended.delete(r.id) && read("removedAlertsFriends")) { const old = seenBefore(); if (old && old.friends && old.friends[r.id]) removal("f", old.friends[r.id]); } later(() => after("friends", remember_()), 3000); }});
    gateway("guildDelete", {after(g) { if (g.unavailable) return; if (!left.delete(g.id) && read("removedAlertsServers")) { const old = seenBefore(); removal("g", old && old.guilds && old.guilds[g.id] || g.id); } later(() => after("servers", remember_()), 3000); }});
    ["guildCreate", "relationshipAdd"].forEach(name => gateway(name, {after:() => later(() => after("friends", remember_()), 5000)}));
}});

const pastel = (seed, lightness) => { let h = 0; for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; h %= 360; const s = 0.75, l = lightness, a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255; }; return rgbToHexStr(f(0), f(8), f(4)); };
feature("pastelize", {part:"Phoenix colors a name and its text together", start() {
    const all = read("pastelAll"), light = read("pastelContent") ? 0.8 : 0.7;
    accessory({priority:-90, async render(ctx) {
        const m = ctx.message;
        if (!m || !m.author) return null;
        if (!all) { const guild = await guildFor(m.channel_id || ctx.channelId), held = new Set(m.member && m.member.roles || []); if (guild && (guild.roles || []).some(role => held.has(role.id) && role.color)) return null; }
        return {text:"", tint:argb(pastel(m.author.id, light))};
    }});
}});

// ---- Profiles ----
const profileText = async id => { const p = await profileOf(id); return p && (p.guild_member_profile && p.guild_member_profile.bio || p.user_profile && p.user_profile.bio) || ""; };
feature("copyBios", {start() { profileButton({label:"Copy bio", order:30, async run(u) { const bio = await profileText(u.id); if (!bio) { toast("No bio"); return; } if (await ui.showSheet({title:tr("Bio"), text:bio, options:[tr("Copy")]}) === 0) copy(bio); }}); }});
feature("expandBios", {part:"The full bio is in Bettercord's tab on a profile", start() { profileBlock(async id => { const bio = await profileText(id); return bio ? [{type:"text", title:tr("Bio"), text:bio}] : []; }, 20); }});

feature("timeoutDuration", {start() {
    const left = member => { const until = member && Date.parse(member.communication_disabled_until || ""); return until > Date.now() ? {text:"⏳ " + span(until - Date.now()), color:C.danger} : null; };
    accessory({placement:"header", priority:65, async render(ctx) {
        const m = ctx.message;
        if (!m || !m.author) return null;
        const guild = await guildFor(m.channel_id || ctx.channelId);
        return guild ? left(await cached.member(guild.id || guild.properties.id, m.author.id)) : null;
    }});
}});

const HOUSES = [["Bravery", 1, 64], ["Brilliance", 2, 128], ["Balance", 3, 256]];
let house = null;
feature("hypeSquad", {live:true, skip:() => true, page() {
    if (house === null) { house = 0; phoenix.discord.me().then(user => { house = (HOUSES.find(h => (user && (user.public_flags || user.flags) || 0) & h[2]) || [0, 0])[1]; redraw(); }).catch(() => {}); }
    const set = id => doing("house", async () => {
        if (!await ask({title:id ? tr("Join {name}?", {name:HOUSES[id - 1][0]}) : "Leave your house?", yes:id ? "Join" : "Leave", danger:!id})) return;
        await api(id ? "POST" : "DELETE", "/hypesquad/online", id ? {house_id:id} : undefined);
        house = id; toast("Done"); redraw();
    });
    return [section(tr("Pick a house"), HOUSES.map(([name, id]) => checkRow({id:"house" + id, title:tr(name), on:house === id, press:() => set(id)})).concat(house ? row({id:"house0", title:tr("Leave your house"), danger:true, press:() => set(0)}) : []), tr("Discord limits how often you can change house."))];
}, start() {}});

feature("mutualGroupDMs", {start() {
    profileBlock(async id => {
        const groups = (await cached.dms()).filter(d => d.type === 3 && ((d.recipient_ids || []).includes(id) || (d.recipients || []).some(u => (u.id || u) === id)));
        const users = await usersById(groups.flatMap(d => d.recipient_ids || (d.recipients || []).map(u => u.id || u)));
        return groups.map(d => ({type:"entry", title:d.name || (d.recipient_ids || (d.recipients || []).map(u => u.id || u)).map(x => nameOf(users.get(x))).join(", "), subtitle:tr("Mutual group DM"), text:"", actions:[{label:tr("Open"), onPress:() => jumpTo(null, d.id)}]}));
    }, 40);
}});

feature("silentLeave", {start() {
    after("channels", learnChannels());
    const groups = new Set();
    after("groups", cached.dms().then(all => all.forEach(d => { if (d.type === 3) groups.add(d.id); })));
    gateway("channelCreate", {after(c) { if (c.type === 3) groups.add(c.id); }});
    request({method:"DELETE", pathPrefix:"/channels/"}, asked => { const found = /^\/channels\/(\d+)(\?.*)?$/.exec(asked.path); return found && groups.has(found[1]) && !/silent=true/.test(asked.path) ? {path:"/channels/" + found[1] + "?silent=true"} : undefined; });
}});

const bannerUrl = (id, hash) => "https://cdn.discordapp.com/banners/" + id + "/" + hash + (hash.startsWith("a_") ? ".gif" : ".png") + "?size=4096";
async function assetsOf(user) {
    const p = await profileOf(user.id).catch(() => null), u = p && p.user || user, guild = here().guildId, member = p && p.guild_member;
    const all = [{label:tr("Profile picture"), url:avatarUrl(u)}];
    if (u.banner) all.push({label:tr("Banner"), url:bannerUrl(u.id, u.banner)});
    if (member && member.avatar) all.push({label:tr("Server profile picture"), url:"https://cdn.discordapp.com/guilds/" + guild + "/users/" + u.id + "/avatars/" + member.avatar + (member.avatar.startsWith("a_") ? ".gif" : ".png") + "?size=4096"});
    return all;
}
async function saveAsset(all) {
    const picked = all.length > 1 ? await pick("Which one?", all) : all[0];
    if (!picked) return;
    const how = await pick(picked.label, [{label:tr("Open in the browser to save"), url:true}, {label:tr("Copy link")}]);
    if (how) { if (how.url) download(picked.url); else copy(picked.url); }
}
feature("saveMediaAssets", {start() {
    profileButton({label:"Save avatar or banner", order:35, run:async u => saveAsset(await assetsOf(u))});
    serverTool({label:"Save icon or banner", icon:ICON("download"), order:30, run(g) { const p = g.properties || g, all = []; if (guildIcon(g)) all.push({label:tr("Icon"), url:guildIcon(g)}); if (p.banner) all.push({label:tr("Banner"), url:bannerUrl(p.id, p.banner)}); if (p.splash) all.push({label:tr("Invite background"), url:"https://cdn.discordapp.com/splashes/" + p.id + "/" + p.splash + ".png?size=4096"}); return all.length ? saveAsset(all) : toast("This server has no icon or banner."); }});
}});

async function roleOf(guild, role) {
    const id = guild.id || guild.properties.id, members = (await jsonRows("SELECT CAST(v AS TEXT) AS v FROM members WHERE k LIKE ?", wide(id) + ":%")).filter(m => (m.roles || []).includes(role.id)), users = await usersById(members.map(m => m.user_id));
    const color = "#" + (role.color || 0).toString(16).padStart(6, "0").toUpperCase();
    infoPage(role.name, () => [section("", [infoRow("ID", role.id), infoRow(tr("Color"), role.color ? color : tr("None")), infoRow(tr("Shown separately"), tr(role.hoist ? "Yes" : "No")), infoRow(tr("Can be mentioned"), tr(role.mentionable ? "Yes" : "No"))]),
        section(tr("Permissions"), Object.keys(PERMISSIONS).filter(name => bits(role.permissions) >> BigInt(PERMISSIONS[name]) & 1n).map(name => row({id:"perm:" + name, title:permissionName(name)}))),
        section(tr("Members Discord has loaded ({n})", {n:members.length}), members.slice(0, 100).map(m => row({id:"member:" + m.user_id, title:m.nick || nameOf(users.get(m.user_id)), hint:"@" + (users.get(m.user_id) || {}).username, press:() => copy(m.user_id)})))]);
}
const permissionName = name => tr(name.toLowerCase().replace(/_/g, " ").replace(/^./, c => c.toUpperCase()));
feature("roleMembers", {start() {
    profileButton({label:"Roles", order:20, visible:() => !!here().guildId, async run(u) {
        const guild = await cached.guild(here().guildId), p = await profileOf(u.id).catch(() => null), member = await cached.member(here().guildId, u.id) || p && p.guild_member, held = new Set(member && member.roles || []);
        const roles = (guild && guild.roles || []).filter(r => held.has(r.id)).sort((a, b) => b.position - a.position);
        if (!roles.length) { toast("No roles"); return; }
        openPage(tr("Roles"), () => [section(nameOf(u), roles.map(r => row({id:"role:" + r.id, title:r.name, hint:r.color ? "#" + r.color.toString(16).padStart(6, "0").toUpperCase() : undefined, arrow:true, press:() => doing("role", () => roleOf(guild, r))})))]);
    }});
    serverTool({label:"Roles", icon:ICON("shield_user"), order:22, run(g) { openPage(tr("Roles"), () => [section(guildName(g), (g.roles || []).slice().sort((a, b) => b.position - a.position).map(r => row({id:"role:" + r.id, title:r.name, arrow:true, press:() => doing("role", () => roleOf(g, r))})))]); }});
}});

feature("quickBlockIgnore", {part:"Adds one-tap Block and Ignore to Bettercord's tab on a profile", start() {
    const status = u => restricted.blocked.has(u.id);
    after("blocked people", loadRestricted());
    profileButton({label:"Block now", danger:true, order:90, visible:u => u.id !== me() && !status(u), async run(u) { await api("PUT", "/users/@me/relationships/" + u.id, {type:2}); restricted.blocked.add(u.id); toast("Blocked"); redrawProfile(u.id); }});
    profileButton({label:"Unblock now", order:90, visible:status, async run(u) { await api("DELETE", "/users/@me/relationships/" + u.id); restricted.blocked.delete(u.id); toast("Unblocked"); redrawProfile(u.id); }});
    profileButton({label:"Ignore now", danger:true, order:91, visible:u => u.id !== me() && !restricted.ignored.has(u.id), async run(u) { await api("PUT", "/users/@me/relationships/" + u.id + "/ignore"); restricted.ignored.add(u.id); toast("Ignored"); redrawProfile(u.id); }});
    profileButton({label:"Stop ignoring", order:91, visible:u => restricted.ignored.has(u.id), async run(u) { await api("DELETE", "/users/@me/relationships/" + u.id + "/ignore"); restricted.ignored.delete(u.id); toast("Done"); redrawProfile(u.id); }});
}});

const withAge = (ms, relative) => dateText(ms) + (relative ? " (" + tr("{time} ago", {time:span(Date.now() - ms)}) + ")" : "");
async function friendsSince(id) { const all = await cached.relationships(), found = all.find(r => (r.user_id || r.id) === id && r.type === 1); return found && found.since ? Date.parse(found.since) : null; }
feature("creationDate", {start() {
    profileLine(async id => {
        const relative = read("creationDateRelative"), since = read("creationDateFriendSince") ? await friendsSince(id) : null;
        return tr("Account created") + ": " + withAge(snowflakeMs(id), relative) + (since ? "\n" + tr("Friends since") + ": " + withAge(since, relative) : "");
    }, 10);
    serverTool({label:"Creation date", icon:ICON("calendar"), order:40, run:g => ui.toast(guildName(g) + ": " + withAge(snowflakeMs(g.id || g.properties.id), true))});
}});

feature("friendInvites", {live:true, actions:{"Create & copy friend invite link":async () => { const made = await api("POST", "/users/@me/invites", {}); if (!made || !made.code) throw new Error(tr("Discord gave no link.")); copy("https://discord.gg/" + made.code, "Invite link copied"); },
    "Revoke all active friend links":async () => { if (await ask({title:"Revoke all active friend links?", yes:"Revoke", danger:true})) { await api("DELETE", "/users/@me/invites"); toast("Links revoked"); } }}, start() {}});

feature("copyProfileDetails", {start() {
    profileButton({label:"Copy profile details", order:31, async run(u) {
        const p = await profileOf(u.id).catch(() => null), user = p && p.user || u, about = p && p.user_profile || {};
        const rows = [[tr("Username"), user.username], [tr("Display name"), user.global_name], ["ID", user.id], [tr("Mention"), "<@" + user.id + ">"], [tr("Pronouns"), about.pronouns], [tr("Bio"), about.bio], [tr("Account created"), dateText(snowflakeMs(user.id))]]
            .concat((p && p.connected_accounts || []).map(c => [c.type, c.name])).filter(([, value]) => value);
        infoPage(nameOf(user), () => [section("", rows.map(([title, value]) => infoRow(title, value)))], () => rows.map(([title, value]) => title + ": " + value).join("\n"));
    }});
}});

feature("friendConfirm", {part:"Asks before a friend is removed, or adds Remove friend now", start() {
    if (read("friendConfirmMode") === "skip") {
        const friends = new Set();
        after("friends", cached.relationships().then(all => all.forEach(r => { if (r.type === 1) friends.add(r.user_id || r.id); })));
        profileButton({label:"Remove friend now", danger:true, order:92, visible:u => friends.has(u.id), async run(u) { await api("DELETE", "/users/@me/relationships/" + u.id); friends.delete(u.id); toast("Removed"); redrawProfile(u.id); }});
        return;
    }
    const kinds = new Map();
    after("friends", cached.relationships().then(all => all.forEach(r => kinds.set(r.user_id || r.id, r.type))));
    gateway("relationshipAdd", {after(r) { kinds.set(r.id, r.type); }});
    gateway("relationshipRemove", {after(r) { kinds.delete(r.id); }});
    confirmRequest({method:"DELETE", pathPrefix:"/users/@me/relationships/"}, asked => { const id = asked.path.split("/")[4]; return kinds.get(id) === 1 ? {title:"Remove this friend?", yes:"Remove", danger:true, done:"Removed"} : null; });
}});

// ---- Status: Discord keeps it in a settings blob; only the status part is read and written back. ----
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const toBytes = text => { const clean = String(text || "").replace(/=+$/, ""), out = []; for (let i = 0; i < clean.length; i += 4) { const n = [0, 1, 2, 3].map(j => i + j < clean.length ? B64.indexOf(clean[i + j]) : -1); out.push(n[0] << 2 | n[1] >> 4); if (n[2] >= 0) out.push((n[1] & 15) << 4 | n[2] >> 2); if (n[3] >= 0) out.push((n[2] & 3) << 6 | n[3]); } return out; };
const fromBytes = bytes => { let out = ""; for (let i = 0; i < bytes.length; i += 3) { const [a, b, c] = [bytes[i], bytes[i + 1], bytes[i + 2]]; out += B64[a >> 2] + B64[(a & 3) << 4 | (b || 0) >> 4] + (b === undefined ? "=" : B64[(b & 15) << 2 | (c || 0) >> 6]) + (c === undefined ? "=" : B64[c & 63]); } return out; };
const varint = n => { const out = []; let v = BigInt(n); while (v > 127n) { out.push(Number(v & 127n) | 128); v >>= 7n; } out.push(Number(v)); return out; };
const utf8 = text => Array.from(unescape(encodeURIComponent(text)), c => c.charCodeAt(0));
const field = (number, bytes) => varint(number << 3 | 2).concat(varint(bytes.length), bytes);
const fixed64 = (number, value) => { const out = varint(number << 3 | 1); let v = BigInt(value); for (let i = 0; i < 8; i++) { out.push(Number(v & 255n)); v >>= 8n; } return out; };
function fieldsOf(bytes) {
    const out = [];
    let at = 0;
    const number = () => { let v = 0n, shift = 0n; for (;;) { const b = bytes[at++]; if (b === undefined) throw new Error("cut short"); v |= BigInt(b & 127) << shift; if (!(b & 128)) return v; shift += 7n; } };
    while (at < bytes.length) {
        const from = at, tag = Number(number()), kind = tag & 7, id = tag >> 3;
        let value;
        if (kind === 0) value = number(); else if (kind === 1) { value = bytes.slice(at, at + 8); at += 8; } else if (kind === 5) { value = bytes.slice(at, at + 4); at += 4; } else if (kind === 2) { const size = Number(number()); value = bytes.slice(at, at + size); at += size; } else throw new Error("odd field");
        if (at > bytes.length) throw new Error("cut short");
        out.push({id, value, raw:bytes.slice(from, at)});
    }
    return out;
}
const STATUS_FIELD = 11;
// `change` gets the status part's fields by number and returns what to put there: bytes, or null to clear one.
async function changeStatus(change) {
    const now = await api("GET", "/users/@me/settings-proto/1"), old = fieldsOf(toBytes(now.settings)).find(f => f.id === STATUS_FIELD), parts = old ? fieldsOf(old.value) : [], next = change(parts);
    const kept_ = parts.filter(f => !(f.id in next)).flatMap(f => f.raw), added = Object.keys(next).flatMap(id => next[id] ? field(Number(id), next[id]) : []);
    await api("PATCH", "/users/@me/settings-proto/1", {settings:fromBytes(field(STATUS_FIELD, kept_.concat(added)))});
}
const statusBytes = status => field(1, utf8(status));
const CLEAR_AFTER = {MINUTES_30:1800000, HOURS_1:3600000, HOURS_4:14400000, HOURS_24:86400000};
function customStatus(text, emoji, clearAfter) {
    const end = new Date(); end.setHours(24, 0, 0, 0);
    const until = clearAfter === "TODAY" ? end.getTime() : CLEAR_AFTER[clearAfter] ? Date.now() + CLEAR_AFTER[clearAfter] : 0;
    return (text ? field(1, utf8(text.slice(0, 128))) : []).concat(emoji ? field(3, utf8(emoji)) : [], until ? fixed64(4, until) : []);
}
const PRESENCES = [["online", "Online"], ["idle", "Idle"], ["dnd", "Do Not Disturb"], ["invisible", "Invisible"]];
async function usePreset(p) { await changeStatus(() => Object.assign({2:customStatus(p.text || p.label, p.emoji, p.clearAfter)}, p.presence ? {1:statusBytes(p.presence)} : null)); if (p.presence) ownStatus = p.presence; toast("Status set"); }
const clearStatus = async () => { await changeStatus(() => ({2:null})); toast("Status cleared"); };
const presetRow = (p, i, own) => row({id:"preset:" + i + p.label, title:(p.emoji ? p.emoji + " " : "") + p.label, hint:[p.text, p.presence].filter(Boolean).join(" · "), press:() => doing("status", async () => {
    if (!own) { await usePreset(p); return; }
    const picked = await pick(p.label, [{label:tr("Use this status"), run:() => usePreset(p)}, {label:tr("Remove"), danger:true, run:() => setSetting("statusPresetsList", JSON.stringify(statusPresetsParse().filter((_, j) => j !== i)))}]);
    if (picked) await picked.run();
})});
const presetPage = () => { const own = statusPresetsParse(); return [section(tr("Your saved presets"), own.map((p, i) => presetRow(p, i, true)), own.length ? undefined : tr("None yet")), section(tr("Built-in status presets"), STATUS_PRESETS_DEFAULTS.map((p, i) => presetRow(p, i, false)).concat(row({id:"preset-clear", title:tr("Clear custom status"), danger:true, press:() => doing("status", clearStatus)}))),
    button(tr("Add a preset"), () => askText({id:"preset-text", title:tr("Status text"), button:tr("Next"), save(text) {
        if (!text.trim()) return tr("Write something.");
        doing("preset", async () => {
            await phoenix.sleep(300);
            const presence = await pick("Go", PRESENCES.map(([value, label]) => ({label:tr(label), value})).concat({label:tr("Leave as it is"), value:""})), clear = presence && await pick("Clear after", [["DONT_CLEAR", "Never"], ["MINUTES_30", "30 minutes"], ["HOURS_1", "1 hour"], ["HOURS_4", "4 hours"], ["TODAY", "Today"]].map(([value, label]) => ({label:tr(label), value})));
            if (!clear) return;
            const found = /^(\p{Extended_Pictographic}\uFE0F?)\s*/u.exec(text), rest = found ? text.slice(found[0].length).trim() : text.trim();
            setSetting("statusPresetsList", JSON.stringify(statusPresetsParse().concat({label:ellipsis(rest || text.trim(), 40), emoji:found ? found[1] : "", text:rest, presence:presence.value, clearAfter:clear.value}).slice(-20)));
        });
        return undefined;
    }}))]; };
feature("statusPresets", {live:true, skip:() => true, page:presetPage, start() { hubRows.add({title:"Custom status presets", icon:ICON("user_circle"), order:35, run:() => openPage(tr("Custom status presets"), presetPage)}); }});

const spotifySong = id => { const p = presences.get(id), a = p && p.activities.find(x => x.sync_id || /^spotify:/.test(x.party && x.party.id || "")); return a ? {name:a.details || a.name, artist:a.state, url:a.sync_id ? "https://open.spotify.com/track/" + a.sync_id : null, cover:a.assets && /^spotify:/.test(a.assets.large_image || "") ? "https://i.scdn.co/image/" + a.assets.large_image.slice(8) : null} : null; };
feature("spotifyShare", {start() {
    profileButton({label:"Spotify song", order:12, visible:u => !!spotifySong(u.id), async run(u) {
        const song = spotifySong(u.id), picked = await pick(song.name + (song.artist ? " · " + song.artist : ""), [{label:tr("Copy song and artist"), text:song.name + (song.artist ? " - " + song.artist : "")}, song.url && {label:tr("Copy link"), text:song.url}, song.url && {label:tr("Open in Spotify"), open:song.url}, song.cover && {label:tr("Open the cover"), open:song.cover}].filter(Boolean));
        if (picked) { if (picked.open) openUrl(picked.open); else copy(picked.text); }
    }});
}});

const privacy = {activity:null};
const privacyPage = () => {
    if (privacy.activity === null) { privacy.activity = true; api("GET", "/users/@me/settings-proto/1").then(now => { const old = fieldsOf(toBytes(now.settings)).find(f => f.id === STATUS_FIELD), show = old && fieldsOf(old.value).find(f => f.id === 3); privacy.activity = !show || (fieldsOf(show.value).find(f => f.id === 1) || {value:0n}).value === 1n; redraw(); }).catch(err => warn("privacy", err)); }
    const stealth = !!read("noTyping") && ownStatus === "invisible";
    return [section(tr("Presence status"), PRESENCES.map(([value, label]) => checkRow({id:"presence:" + value, title:tr(label), on:ownStatus === value, press:() => doing("status", async () => { await changeStatus(() => ({1:statusBytes(value)})); ownStatus = value; redraw(); })}))),
        section(tr("Live privacy controls"), [switchRow({id:"share-activity", title:tr("Share current activity"), on:!!privacy.activity, toggle:() => doing("activity", async () => { const next = !privacy.activity; await changeStatus(() => ({3:next ? varint(8).concat(1) : [8, 0]})); privacy.activity = next; redraw(); })}),
            switchRow({id:"hide-typing", title:tr("Hide typing indicator"), on:!!read("noTyping"), toggle:() => setSetting("noTyping", !read("noTyping"))})]),
        button(tr(stealth ? "Leave Stealth Mode" : "Enable Stealth Mode"), () => doing("stealth", async () => { const value = stealth ? "online" : "invisible"; await changeStatus(() => ({1:statusBytes(value)})); ownStatus = value; setSetting("noTyping", !stealth); redraw(); }))];
};
feature("privacyQuickPanel", {live:true, skip:() => true, page:privacyPage, start() { hubRows.add({title:"Quick privacy toggles", icon:ICON("eye_slash"), order:36, run:() => openPage(tr("Quick privacy toggles"), privacyPage)}); }});

// Badges and flair are part of the author on every message, so they are taken off on the way in.
const plainAuthor = (user, {tags, plates, fonts, decorations}) => { if (!user) return; if (tags) user.primary_guild = null; if (plates) user.collectibles = null; if (fonts) user.display_name_styles = null; if (decorations) user.avatar_decoration_data = null; };
const flairRules = new Map();
function plainAuthors(key, what) {
    flairRules.set(key, what);
    const go = (user, member) => { const wanted = Object.assign({}, ...Array.from(flairRules.values()).map(rule => { const w = rule(), out = {}; Object.keys(w).forEach(k => { if (w[k]) out[k] = true; }); return out; })); plainAuthor(user, wanted); plainAuthor(member, wanted); };
    onMessage(m => { go(m.author, m.member); if (m.referenced_message) go(m.referenced_message.author, null); return true; }, 80);
    gateway("guildMemberListUpdate", {before:event => { (event.ops || []).forEach(op => (op.items || [op.item]).forEach(item => { if (item && item.member) go(item.member.user, item.member); })); }});
    track(phoenix.discord.onResponse({method:"GET", pathPrefix:"/users/", pathIncludes:"/profile"}, reply => { const p = reply.json(); if (!p || !p.user) return undefined; go(p.user, p.guild_member); if (what().effects) { if (p.user_profile) p.user_profile.profile_effect = null; if (p.guild_member_profile) p.guild_member_profile.profile_effect = null; } return {body:p}; }));
    track(() => flairRules.delete(key));
}
feature("cleanUsernames", {live:true, part:"In chats as they load, member lists and profiles", start() { plainAuthors("cleanUsernames", () => ({tags:read("cleanUsernamesTags"), plates:read("cleanUsernamesFlair"), fonts:read("cleanUsernamesFlair")})); }});

const nicknames = () => parseUserMapSetting(read("localNicknamesMap")), zones = () => parseUserMapSetting(read("userTimezonesMap"));
const askNickname = u => askText({id:"nick:" + u.id, title:tr("Nickname for {name}", {name:nameOf(u)}), value:nicknames()[u.id] || "", about:tr("Only you see it. Leave it empty to remove it."), save(text) { saveUserMapEntry("localNicknamesMap", u.id, text.trim()); redrawProfile(u.id); }});
const mapPage = (title, map, edit) => { const all = map(), ids = Object.keys(all); if (!mapPage.users) mapPage.users = new Map(); if (ids.some(id => !mapPage.users.has(id))) usersById(ids).then(found => { ids.forEach(id => mapPage.users.set(id, found.get(id) || {id, username:id})); redraw(); }).catch(() => {});
    return [section(tr(title), ids.map(id => row({id:"entry:" + id, title:nameOf(mapPage.users.get(id) || {id}), hint:all[id], arrow:true, press:() => edit(mapPage.users.get(id) || {id, username:id})}))), section("", [row({id:"entry-add", title:tr("Pick DM or friend..."), icon:ICON("user_plus"), arrow:true, press:() => doing("pick", async () => { const picked = await pickPerson("Pick DM or friend..."); if (picked) edit(picked.user || {id:picked.id, username:picked.id}); })})])]; };
feature("localNicknames", {live:true, part:"Shown next to the name, in chat and on profiles", skip:() => true, page:() => mapPage("Local friend nicknames", nicknames, askNickname), start() {
    accessory({placement:"header", priority:95, render(ctx) { const nick = ctx.message && ctx.message.author && nicknames()[ctx.message.author.id]; return nick ? {text:"“" + nick + "”", color:C.brand} : null; }});
    if (ui.addMemberDecoration) track(ui.addMemberDecoration({priority:95, render:ctx => { const nick = nicknames()[ctx.userId]; return nick ? {text:"“" + nick + "”", color:C.brand} : null; }}));
    profileButton({label:"Local nickname", order:40, run:askNickname});
    if (!running.has("betterProfile")) profileLine(id => nicknames()[id] ? tr("Nickname") + ": " + nicknames()[id] : null, 1);
}});

// Offsets of the zones people pick from, with Europe's and North America's summer time.
const ZONES = [["Pacific/Honolulu", -600], ["America/Anchorage", -540, "us"], ["America/Los_Angeles", -480, "us"], ["America/Phoenix", -420], ["America/Denver", -420, "us"], ["America/Mexico_City", -360], ["America/Chicago", -360, "us"], ["America/Bogota", -300], ["America/New_York", -300, "us"], ["America/Halifax", -240, "us"], ["America/Sao_Paulo", -180], ["America/Argentina/Buenos_Aires", -180], ["Atlantic/Azores", -60, "eu"], ["UTC", 0],
    ["Europe/London", 0, "eu"], ["Europe/Lisbon", 0, "eu"], ["Africa/Lagos", 60], ["Europe/Paris", 60, "eu"], ["Europe/Berlin", 60, "eu"], ["Europe/Madrid", 60, "eu"], ["Europe/Rome", 60, "eu"], ["Europe/Warsaw", 60, "eu"], ["Europe/Stockholm", 60, "eu"], ["Africa/Cairo", 120], ["Africa/Johannesburg", 120], ["Europe/Athens", 120, "eu"], ["Europe/Kyiv", 120, "eu"], ["Europe/Istanbul", 180], ["Europe/Moscow", 180],
    ["Asia/Riyadh", 180], ["Asia/Tehran", 210], ["Asia/Dubai", 240], ["Asia/Karachi", 300], ["Asia/Kolkata", 330], ["Asia/Dhaka", 360], ["Asia/Jakarta", 420], ["Asia/Bangkok", 420], ["Asia/Ho_Chi_Minh", 420], ["Asia/Shanghai", 480], ["Asia/Singapore", 480], ["Asia/Manila", 480], ["Asia/Taipei", 480], ["Australia/Perth", 480], ["Asia/Tokyo", 540], ["Asia/Seoul", 540], ["Australia/Brisbane", 600], ["Australia/Sydney", 600, "au"], ["Pacific/Auckland", 720, "nz"]];
const nthSunday = (year, month, n) => { const first = new Date(Date.UTC(year, month, 1)).getUTCDay(), days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate(); let day = 1 + (7 - first) % 7 + (n - 1) * 7; if (n === 5) { day = 1 + (7 - first) % 7; while (day + 7 <= days) day += 7; } return day; };
function zoneOffset(name, ms) {
    const plain = /^(?:UTC|GMT)?([+-])(\d{1,2})(?::?(\d{2}))?$/i.exec(name);
    if (plain) return (plain[1] === "-" ? -1 : 1) * (Number(plain[2]) * 60 + Number(plain[3] || 0));
    try { const parts = new Intl.DateTimeFormat("en-US", {timeZone:name, hour12:false, year:"numeric", month:"numeric", day:"numeric", hour:"numeric", minute:"numeric"}).formatToParts(new Date(ms)), get = type => Number(parts.find(p => p.type === type).value); return Math.round((Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute")) - ms) / 60000); } catch (_) { void _; }
    const zone = ZONES.find(z => z[0].toLowerCase() === String(name).toLowerCase());
    if (!zone) return null;
    const [, minutes, rule] = zone, year = new Date(ms).getUTCFullYear(), local = ms + minutes * 60000, at = (month, n, hour) => Date.UTC(year, month, nthSunday(year, month, n), hour);
    if (rule === "eu") return minutes + (ms >= at(2, 5, 1) && ms < at(9, 5, 1) ? 60 : 0);
    if (rule === "us") return minutes + (local >= at(2, 2, 2) && local < at(10, 1, 1) ? 60 : 0);
    if (rule === "au") return minutes + (local >= at(9, 1, 2) || local < at(3, 1, 2) ? 60 : 0);
    if (rule === "nz") return minutes + (local >= at(8, 5, 2) || local < at(3, 1, 2) ? 60 : 0);
    return minutes;
}
function timeFor(id, difference) {
    const name = zones()[id], now = Date.now(), offset = name ? zoneOffset(name, now) : null;
    if (offset === null) return null;
    const theirs = new Date(now + offset * 60000), h = theirs.getUTCHours(), text = read("userTimezones24h") ? pad(h) + ":" + pad(theirs.getUTCMinutes()) : (h % 12 || 12) + ":" + pad(theirs.getUTCMinutes()) + (h < 12 ? " AM" : " PM");
    const apart = (offset + new Date(now).getTimezoneOffset()) / 60;
    return text + (difference ? " (" + (apart >= 0 ? "+" : "") + Math.round(apart * 10) / 10 + "h)" : "");
}
const askZone = u => doing("timezone", async () => {
    const picked = await pickFrom(tr("Timezone for {name}", {name:nameOf(u)}), [{id:"none", title:tr("No timezone")}].concat(ZONES.map(([name]) => ({id:name, title:name.replace(/_/g, " "), hint:"UTC" + (zoneOffset(name, Date.now()) >= 0 ? "+" : "") + zoneOffset(name, Date.now()) / 60}))));
    if (picked) { saveUserMapEntry("userTimezonesMap", u.id, picked.id === "none" ? "" : picked.id); redrawProfile(u.id); }
});
feature("userTimezones", {live:true, page:() => mapPage("Contacts & Timezones", zones, askZone), skip:r => r.type === "action", start() {
    accessory({placement:"header", priority:20, render(ctx) { const text = ctx.message && ctx.message.author && timeFor(ctx.message.author.id, read("userTimezonesChatDiff")); return text ? {text:"🕒 " + text, color:C.faint} : null; }});
    profileButton({label:"Timezone", order:41, run:askZone});
    profileLine(id => { const text = timeFor(id, read("userTimezonesShowDiff")); return text ? tr("Local time") + ": " + text : null; }, 2);
}});

feature("betterProfile", {start() {
    profileLine(async id => {
        const out = [];
        if (read("betterProfileShowBadges")) { if (nicknames()[id] && !running.has("localNicknames")) out.push(tr("Nickname") + ": " + nicknames()[id]); if (zones()[id] && !running.has("userTimezones")) out.push(tr("Local time") + ": " + timeFor(id, true)); }
        if (!running.has("creationDate")) { if (read("betterProfileShowAge")) out.push(tr("Account created") + ": " + withAge(snowflakeMs(id), true)); if (read("betterProfileShowFriends")) { const since = await friendsSince(id); if (since) out.push(tr("Friends since") + ": " + withAge(since, true)); } }
        return out.join("\n");
    }, 3);
    if (read("betterProfileShowActions")) {
        profileButton({label:"Copy ID", order:60, run:u => copy(u.id)});
        profileButton({label:"Copy username", order:61, run:u => copy(u.username)});
        profileButton({label:"Copy avatar link", order:62, run:u => copy(avatarUrl(u))});
        if (!enabled("localNicknames")) profileButton({label:"Local nickname", order:63, run:askNickname});
        if (!enabled("userTimezones")) profileButton({label:"Timezone", order:64, run:askZone});
    }
    if (read("betterProfileShowMutuals")) profileButton({label:"Mutual groups", order:65, async run(u) {
        const groups = (await cached.dms()).filter(d => d.type === 3 && (d.recipient_ids || (d.recipients || []).map(x => x.id || x)).includes(u.id));
        if (!groups.length) { toast("No mutual groups"); return; }
        const names = await chats(), picked = await pick("Mutual groups", groups.map(d => ({label:(names.find(c => c.id === d.id) || {name:d.id}).name, d})));
        if (picked) jumpTo(null, picked.d.id);
    }});
}});

// ---- ReviewDB ----
const REVIEWS = "https://manti.vendicated.dev/api/reviewdb";
const reviewToken = () => { const own = read("reviewAuth"); return own && own.account === me() ? own.token : null; };
async function reviewCall(path, method, body) {
    const token = method && method !== "GET" ? reviewToken() : null;
    const reply = await phoenix.fetch(REVIEWS + path, Object.assign({method:method || "GET", headers:Object.assign({accept:"application/json", "content-type":"application/json"}, token ? {authorization:token} : null)}, body ? {body:JSON.stringify(body)} : null));
    const out = guard("reviews", () => reply.json());
    if (!reply.ok || !out || out.success === false) throw new Error(out && out.message || "ReviewDB: HTTP " + reply.status);
    return out;
}
async function reviewSignIn() {
    const back = await phoenix.discord.authorize({clientId:"915703782174752809", redirectUri:REVIEWS + "/auth", scopes:["identify"], responseType:"code"}), code = /[?&]code=([^&#]+)/.exec(String(back || ""));
    if (!code || !String(back).startsWith(REVIEWS + "/auth")) { toast("Not signed in"); return; }
    const reply = await phoenix.fetch(REVIEWS + "/auth?code=" + encodeURIComponent(decodeURIComponent(code[1])) + "&returnType=json&clientMod=vendetta"), out = reply.json();
    if (!reply.ok || !out.success || !out.token) throw new Error(out && out.message || tr("ReviewDB did not return a token"));
    setSetting("reviewAuth", {account:me(), token:out.token});
    toast("Signed in to ReviewDB");
}
async function reviewBlocks(id, again) {
    const out = await reviewCall("/users/" + id + "/reviews"), all = (out.reviews || []).filter(r => r && r.sender && typeof r.comment === "string").slice(0, 50), blocks = [], mine = me();
    if (read("reviewWarning")) blocks.push({type:"text", title:tr("Reviews"), text:tr("Be respectful. ReviewDB's moderators remove hateful reviews and ban their authors.")});
    blocks.push({type:"input", placeholder:tr(reviewToken() ? "Write a review" : "Sign in to ReviewDB in Bettercord's settings to write"), sendButton:true, onSubmit:text => doing("review", async () => {
        if (!text.trim()) return;
        if (!reviewToken()) { await reviewSignIn(); if (!reviewToken()) return; }
        await reviewCall("/users/" + id + "/reviews", "PUT", {comment:text.trim().slice(0, 1000)}); toast("Review saved"); again();
    })});
    if (!all.length) blocks.push({type:"text", text:tr("No reviews yet")});
    for (const r of all) if (r.type !== 3) blocks.push({type:"entry", avatar:r.sender.profilePhoto, title:r.sender.username || "?", subtitle:r.timestamp ? dateText(r.timestamp * 1000) : undefined, text:r.comment, actions:[r.sender.discordID === mine && reviewToken() ? {label:tr("Delete"), danger:true, onPress:() => doing("review", async () => { await reviewCall("/users/" + id + "/reviews", "DELETE", {reviewid:r.id}); toast("Deleted"); again(); })}
        : {label:tr("Report"), danger:true, onPress:() => doing("review", async () => { if (!reviewToken()) { toast("Sign in to ReviewDB first."); return; } if (await ask({title:"Report this review?", yes:"Report", danger:true})) { await reviewCall("/reports", "PUT", {reviewid:r.id}); toast("Reported"); } })}]});
    return blocks;
}
feature("reviewDB", {live:true, actions:{"Sign in to ReviewDB":reviewSignIn}, page:() => reviewToken() ? [section(tr("Account"), [row({id:"review-out", title:tr("Sign out of ReviewDB"), danger:true, press:() => setSetting("reviewAuth", null)})])] : [], start() {
    const tab = track(ui.addProfileTab({title:tr("Reviews"), async render(ctx) { if (!ctx.userId) return []; try { return await reviewBlocks(ctx.userId, () => tab.update && tab.update(ctx.userId)); } catch (err) { return [{type:"text", text:String(err.message)}]; } }}));
    serverTool({label:"Reviews", icon:ICON("thumbs_up"), order:50, async run(g) {
        const id = g.id || g.properties.id, out = await reviewCall("/users/" + id + "/reviews"), all = (out.reviews || []).filter(r => r && r.sender && r.type !== 3);
        openPage(tr("Reviews"), () => [button(tr("Write a review"), () => askText({id:"review:" + id, title:tr("Write a review"), multiline:true, save(text) { if (!text.trim()) return tr("Write something."); doing("review", async () => { if (!reviewToken()) await reviewSignIn(); if (!reviewToken()) return; await reviewCall("/users/" + id + "/reviews", "PUT", {comment:text.trim().slice(0, 1000)}); toast("Review saved"); }); return undefined; }})),
            all.length ? section(guildName(g), all.slice(0, 60).map(r => row({id:"review" + r.id, title:r.sender.username || "?", hint:r.comment}))) : small(tr("No reviews yet"), {fontSize:14})]);
    }});
}});

// ---- Activity notifications ----
const people = {friends:new Set(), log:store.get("activity") || [], typing:new Map()};
const watched = id => id !== me() && (read("userNotifFriends") ? people.friends.has(id) : (read("userNotifIds") || []).includes(id));
const STATUS_WORDS = {online:"is online", idle:"is idle", dnd:"is on Do Not Disturb", offline:"went offline"};
async function activity(id, kind, text, open) {
    if (read({status:"userNotifStatus", message:"userNotifMessages", typing:"userNotifTyping"}[kind]) && !quietNow()) { const u = await cached.user(id); ui.notify({title:nameOf(u) + (kind === "message" ? "" : " " + text), body:kind === "message" ? text : "", image:u ? avatarUrl(u).replace("size=4096", "size=128") : undefined, imageShape:"circle", icon:ICON("user"), onPress:open}); }
    if (read({status:"userNotifLogStatus", message:"userNotifLogMessages", typing:"userNotifLogTyping"}[kind])) { people.log.push({id, kind, text:ellipsis(text, 300), at:Date.now()}); people.log.splice(0, Math.max(0, people.log.length - 500)); store.set("activity", people.log); }
}
function openActivity() {
    const names = new Map();
    usersById(people.log.map(e => e.id)).then(found => { found.forEach((u, id) => names.set(id, u)); redraw(); }).catch(() => {});
    openPage(tr("Activity log"), () => [people.log.length ? section("", people.log.slice(-150).reverse().map((e, i) => row({id:"activity" + i, title:nameOf(names.get(e.id) || {id:e.id}) + " " + (e.kind === "message" ? "" : e.text), hint:dateText(e.at) + " " + clock(e.at) + (e.kind === "message" ? "\n" + e.text : "")}))) : small(tr("Nothing logged yet"), {fontSize:14}),
        people.log.length ? button(tr("Clear the log"), () => { people.log = []; store.set("activity", []); redraw(); }, {danger:true}) : null]);
}
feature("userNotif", {live:true, part:"While Discord runs", actions:{"Activity log":openActivity}, skip:r => r.type === "input" || r.type === "action" && r.title === "Add", page() {
    if (read("userNotifFriends")) return [];
    const all = read("userNotifIds") || [];
    if (all.some(id => !people["u" + id])) usersById(all).then(found => { all.forEach(id => { people["u" + id] = found.get(id) || {id, username:id}; }); redraw(); }).catch(() => {});
    return [section(tr("People I pick"), all.map(id => row({id:"watch:" + id, title:nameOf(people["u" + id] || {id}), hint:tr("Tap to remove"), press:() => setSetting("userNotifIds", (read("userNotifIds") || []).filter(x => x !== id))})).concat(row({id:"watch-add", title:tr("Add someone"), icon:ICON("user_plus"), arrow:true, press:() => doing("pick", async () => { const picked = await pickPerson("Add someone"); if (picked) setSetting("userNotifIds", Array.from(new Set((read("userNotifIds") || []).concat(picked.id))).slice(0, 500)); })})))];
}, start() {
    const load_ = () => cached.relationships().then(all => { people.friends = new Set(all.filter(r => r.type === 1).map(r => r.user_id || r.id)); });
    after("friends", load_());
    gateway("relationshipAdd", {after:() => later(() => after("friends", load_()), 3000)});
    presenceSeen.add({run(id, now, was, quiet) { if (quiet || !was || was.status === now.status || !watched(id)) return; after("activity", activity(id, "status", tr(STATUS_WORDS[now.status] || "went offline"))); }});
    gateway("messageCreate", {after(m) { if (m.author && watched(m.author.id) && m.channel_id !== here().channelId) after("activity", activity(m.author.id, "message", plainText(m) || tr("Attachment"), () => doing("open", () => goTo(m)))); }});
    gateway("typingStart", {after(t) { const key = t.user_id + t.channel_id; if (!watched(t.user_id) || Date.now() - (people.typing.get(key) || 0) < 60000) return; people.typing.set(key, Date.now()); after("activity", activity(t.user_id, "typing", tr("is typing"), () => jumpTo(t.guild_id, t.channel_id))); }});
}});
