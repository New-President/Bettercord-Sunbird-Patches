// ---- What Java tells this plugin ----
// Java can't call the plugin, so one question waits there until something happens. It only runs while a feature listens.
const phoneNews = list();
let listening = false;
function onPhoneNews(run) {
    phoneNews.add({run});
    if (listening) return;
    listening = true;
    after("phone news", (async () => {
        try {
            while (phoneNews.items.length) {
                let said = null;
                try { said = await phone("wait", {seconds:20}); } catch (_) { await phoenix.sleep(15000); continue; }
                for (const news of said.all || []) phoneNews.items.slice().forEach(item => guard("phone news", () => item.run(news)));
            }
        } finally { listening = false; }
    })());
}

// ---- Sending a file of this phone's ----
async function sendFile(channel, file, name, extra, attachment) {
    const slot = ((await api("POST", "/channels/" + channel + "/attachments", {files:[{filename:name, file_size:file.size, id:"0"}]})).attachments || [])[0];
    if (!slot || !slot.upload_url) throw new Error("Discord didn't take the file");
    await phone("upload", {file:file.file, url:slot.upload_url});
    return sendMessage(channel, "", Object.assign({attachments:[Object.assign({id:"0", filename:name, uploaded_filename:slot.upload_filename}, attachment)]}, extra));
}

// ---- Smaller files, and the picture editor, on what you pick ----
const PICKED = numbersOf(["handle", "name", "mime", "size", "width", "height", "@picked", "@described"]);
// What Discord lets this account send here, in bytes.
const MB = 1048576;
async function uploadLimit() {
    const mine = await phoenix.discord.me(), guild = here().guildId, tier = guild ? Number(((await cached.guilds()).find(g => (g.id || g.properties.id) === guild) || {}).premium_tier || 0) : 0;
    const own = {1:50, 2:500, 3:50}[mine && mine.premium_type] || 10;
    return Math.max(own, tier >= 3 ? 100 : tier === 2 ? 50 : 0) * MB;
}
const filesRule = more => PICKED && Object.assign({events:[PICKED.picked, PICKED.described]}, PICKED, more);
feature("compressUploads", {part:"Photos and audio, as you pick them. A video too large is made smaller in the classic client", skip:r => r.key === "compressUploadsVideos", start() {
    const change = rule("files", null);
    let was = 0;
    const look = async () => { const limit = await uploadLimit(); if (limit === was) return; was = limit; change(filesRule({limit, photos:!!read("compressUploadsPhotos"), audio:!!read("compressUploadsAudio")})); };
    after("upload limit", look());
    every(5000, () => after("upload limit", look()));
    onPhoneNews(news => {
        if (news.what === "shrinking") toast("Making it smaller to fit\u2026");
        else if (news.what === "shrunk") ui.toast(tr("Made smaller: {from} to {to}", {from:fileSize(news.from), to:fileSize(news.to)}));
        else if (news.what === "refused") ui.toast(String(news.why));
    });
}});
async function editPicture(what) {
    const channel = here().channelId, made = await phone("edit", what);
    if (made.status !== "edited") { if (made.status === "error") ui.toast(String(made.error)); return; }
    const name = "bettercord-edit." + (/png/.test(made.type) ? "png" : "jpg");
    const picked = await pick("Edited image ready", [channel ? {label:tr("Send to this chat"), icon:ICON("send_message"), send:true} : null, {label:tr("Save to your photos"), icon:ICON("download"), save:true}].filter(Boolean));
    if (!picked) return;
    if (picked.send) await sendFile(channel, made, name); else { await phone("save", {file:made.file, type:made.type}); toast("Saved"); }
}
async function editMine() { const file = await phone("choose", {type:"image/*"}); if (file.file) await editPicture({file:file.file}); }
const stillPicture = m => mediaOf(m).filter(x => x.image && !/\.gif(?:$|\?)/i.test(x.url) && /^https:\/\/(?:cdn\.discordapp\.com|media\.discordapp\.net)\//.test(x.url));
feature("imageEditor", {live:true, actions:{"Pick & edit an image":() => editMine()}, start() {
    const change = rule("files", null), set = () => change(read("imageEditorBeforeUpload") ? filesRule({edit:true}) : null);
    set(); watchers.add(set); track(() => watchers.delete(set));
    messageAction({label:"Edit image", icon:ICON("pencil"), order:12, visible:m => !!read("imageEditorMessageMenu") && stillPicture(m).length > 0, run:async m => {
        const all = stillPicture(m), at = all.length > 1 ? await pick("Edit image", all.map(x => ({label:x.name, x}))) : {x:all[0]};
        if (at) await editPicture({url:at.x.url});
    }});
}});

// ---- Listening along on a free Spotify account ----
// Discord asks Spotify which plan you have, and offers it with Premium only. Turning repeat off fails without Premium too.
const HTTP = numbersOf(["@http", "id", "status"]);
feature("unlockSpotifyFree", {part:"From the next start of Discord. Spotify's own limits stay", start() {
    if (!HTTP) return;
    const how = more => Object.assign({event:HTTP.http, id:HTTP.id, status:HTTP.status}, more);
    rule("calls", [callRule("Networking.request", {url:1, method:1}, {when:{method:"GET", url:"https://api.spotify.com/v1/me"}, answer:how({product:"premium"})}),
        callRule("Networking.request", {url:1, method:1}, {when:{method:"PUT", url:"https://api.spotify.com/v1/me/player/repeat?*"}, answer:how({empty:true})})].filter(Boolean));
}});

// ---- Icon packs ----
const ICON_FOLDER = "design/components/Icon/native/redesign/generated/images/", ICON_OLD = "images/native/icons/", ICON_LISTS = "https://raw.githubusercontent.com/nexpid/ThemesPlus/iconpack-trees/";
const ownPacks = () => store.get("iconPacks") || [];
const allPacks = () => BUILTIN_ICONPACKS.concat(ownPacks());
const packIcon = id => "p" + String(id).replace(/[^\w-]/g, "_").slice(-70);
const looks = {asked:"", state:{}};
// The pack to show: the theme's own if it names one and you want that, otherwise the one you picked.
function wantedPack() {
    if (!running.has("iconPacks") && !enabled("iconPacks")) return null;
    const theme = read("iconPacksTheme") && enabled("customThemes") && activeTheme(), named = theme && theme.plus && String(theme.plus.iconpack || "").toLowerCase();
    return named && allPacks().find(p => p.id === (ICONPACK_ID_ALIASES[named] || named)) || allPacks().find(p => p.id === store.get("iconPack")) || null;
}
const looksOf = pack => { const out = {}; if (pack) out.icons = packIcon(pack.id); if (enabled("systemEmoji")) { out.emoji = true; out.font = read("systemEmojiSource") === "file"; } return out; };
const ICON_ALIAS = new Map(Object.keys(ICONPACK_NAME_ALIASES).map(name => [name.toLowerCase(), ICONPACK_NAME_ALIASES[name]]));
// A file's path the way Android names its pictures: small letters, and _ for each folder.
const pictureName = path => path.toLowerCase().replace(/\.\w+$/, "").replace(/\//g, "_").replace(/[^a-z0-9_]/g, "");
async function packFiles(pack) {
    const names = (await phone("looks", {names:true})).names, suffix = pack.suffix || "", from = path => pack.load + path.split("/").map(encodeURIComponent).join("/");
    const camel = name => name.slice(8).split("_").filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join("") + "Icon";
    const other = icon => (ICON_ALIAS.get(icon.toLowerCase()) || []).map(a => a[0] === "@" ? ICON_OLD + a.slice(1) + ".png" : a[0] === "#" ? a.slice(1) : ICON_FOLDER + a + ".png");
    const icons = Object.keys(names).filter(name => name.startsWith("ic_mana_") && !name.includes("__"));
    // A link has no list of its files, so only the icons are asked for, by the name Discord gives them.
    if (pack.custom) return icons.map(name => { const path = ICON_FOLDER + camel(name) + ".png"; return [name, from(suffix ? path.replace(/(\.\w+)$/, suffix + "$1") : path)]; });
    const reply = await phoenix.fetch(ICON_LISTS + encodeURIComponent(pack.id) + ".txt");
    if (!reply.ok) throw new Error("HTTP " + reply.status);
    const files = new Map(), end = pictureName(suffix);
    for (const line of reply.text().split(/\r?\n/)) {
        const path = line.trim(), name = pictureName(path);
        if (path && !files.has(name)) files.set(name, path);
        if (end && name.endsWith(end)) files.set(name.slice(0, -end.length), path);
    }
    const out = [];
    for (const name of Object.keys(names)) {
        const icon = name.startsWith("ic_mana_") && camel(name);
        const found = files.get(names[name]) || icon && [ICON_FOLDER + icon].concat(other(icon)).map(path => files.get(pictureName(path))).find(Boolean);
        if (found) out.push([name, from(found)]);
    }
    return out;
}
async function usePack(pack) {
    let state = await phone("looks", {use:looksOf(pack)});
    if (pack && !state.icons) {
        toast("Downloading the icons\u2026");
        const files = await packFiles(pack);
        if (!files.length) throw new Error(tr("That link has no icons Discord uses."));
        state = await phone("looks", {download:packIcon(pack.id), files});
        while (state.loading) { looks.state = state; redraw(); await phoenix.sleep(700); state = await phone("looks", {}); }
        if (wantedPack() !== pack) return;
        state = await phone("looks", {use:looksOf(pack)});
        if (!state.icons) throw new Error(tr("Couldn't download the icons. Try again in a moment."));
    }
    looks.state = state;
    redraw();
}
const packChanged = () => doing("icon pack", async () => { const pack = wantedPack(), key = pack ? pack.id : ""; if (looks.asked === key) return; looks.asked = key; try { await usePack(pack); } catch (err) { looks.asked = "?"; throw err; } });
async function addPack(text) {
    const url = text.trim().replace(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:blob|tree)\//, "https://raw.githubusercontent.com/$1/");
    if (!/^https:\/\/\S+$/.test(url)) return tr("The link has to start with https://");
    let about = {load:url};
    if (/\.json(?:[?#]|$)/i.test(url)) {
        try { const reply = await phoenix.fetch(url); if (!reply.ok) return "HTTP " + reply.status; about = reply.json(); } catch (err) { return err.message; }
        if (!about || typeof about.load !== "string" || !/^https:\/\//.test(about.load)) return tr("That JSON file has no icon pack load URL.");
    }
    const load = about.load.replace(/\/*$/, "/"), name = String(about.name || decodeURIComponent(load.split("/").filter(Boolean).pop())).slice(0, 80);
    const pack = {id:"custom:" + load.toLowerCase(), name, authors:"", load, suffix:typeof about.suffix === "string" ? about.suffix.slice(0, 16) : "", custom:true};
    store.set("iconPacks", [pack].concat(ownPacks().filter(p => p.id !== pack.id)).slice(0, 20)); store.set("iconPack", pack.id);
    packChanged(); redraw();
    return undefined;
}
const pickPack = id => { store.set("iconPack", id); packChanged(); redraw(); };
feature("iconPacks", {live:true, part:"New screens show them at once, the rest after a restart. An icon a pack lacks stays Discord's", skip:r => r.type !== "switch", actions:{}, page:() => {
    const now = store.get("iconPack") || "", s = looks.state, choice = (p, press) => checkRow({id:"pack:" + p.id, title:p.name, hint:p.authors ? tr("by {name}", {name:p.authors}) : undefined, on:now === p.id, press:press || (() => pickPack(p.id))});
    return [section(tr("Icon packs"), [choice({id:"", name:tr("Discord's icons")})].concat(allPacks().map(p => choice(p, p.custom && now === p.id ? () => doing("icon pack", async () => {
            const picked = await pick(p.name, [{label:tr("Remove"), danger:true}]); if (picked) { store.set("iconPacks", ownPacks().filter(x => x.id !== p.id)); pickPack(""); } }) : undefined))),
            s.loading ? tr("Downloading the icons\u2026") + " " + s.done + " / " + s.wanted : s.icons ? s.icons + " " + tr("icons") : undefined),
        section(tr("Add from link"), [row({id:"pack-link", title:tr("Icon pack link"), hint:tr("Paste a custom icon pack folder URL or config.json link."), icon:ICON("link"), arrow:true, press:() => askText({id:"pack-link", title:tr("Icon pack link"), placeholder:"https://.../pack/", button:tr("Add"), save:addPack})})]),
        section("", [row({id:"pack-restart", title:tr("Restart now"), icon:ICON("refresh"), press:restartDiscord})])];
}, start() {
    looks.asked = "?"; packChanged();
    watchers.add(packChanged);
    track(() => { watchers.delete(packChanged); later(packChanged, 100); });
}});

// ---- Your phone's emojis ----
const emojiChanged = () => doing("emojis", async () => { looks.state = await phone("looks", {use:looksOf(wantedPack())}); redraw(); });
feature("systemEmoji", {live:true, part:"New screens show them at once, the rest after a restart", skip:() => true, page:() => {
    const file = read("systemEmojiSource") === "file", use = source => { setSetting("systemEmojiSource", source); emojiChanged(); };
    return [section(tr("Emojis"), [checkRow({id:"emoji-phone", title:tr("Your phone's emojis"), on:!file, press:() => use("phone")}),
        checkRow({id:"emoji-file", title:tr("An emoji font you import"), hint:tr("Emojis the font doesn't have keep your phone's."), on:file, press:() => doing("emoji font", async () => { const made = await phone("font"); if (!made.file) return; use("file"); toast("Font imported"); })}),
        file ? row({id:"emoji-remove", title:tr("Remove the imported font"), icon:ICON("trash"), danger:true, press:() => doing("emoji font", async () => { await phone("font", {remove:true}); use("phone"); })}) : null]),
    section("", [row({id:"emoji-restart", title:tr("Restart now"), icon:ICON("refresh"), press:restartDiscord})])];
}, start() { emojiChanged(); track(() => later(emojiChanged, 100)); }});

// ---- Discord's experiments ----
feature("experiments", {part:"From the next start of Discord. Its Dev Tools are at the end of Discord's settings", start() {
    // Discord shows them to accounts with its staff mark, the first bit of an account's flags. Only this phone reads this copy.
    const mark = user => { if (user && user.id === me() || user && user.flags !== undefined) { user.flags = (Number(user.flags) || 0) | 1; user.public_flags = (Number(user.public_flags) || 0) | 1; } };
    gateway("ready", {before(payload) { mark(payload.user); }});
    gateway("userUpdate", {before(payload) { mark(payload.user || payload); }});
}});

// ---- Prevent voice note cancel ----
const VOICE_NOTE = numbersOf(["Voice.recordStop", "Voice.releaseFile", "@voice", "recordingId", "file", "durationSecs", "cancel", "waveform"]);
feature("noVoiceCancel", {part:"Offers to send a cancelled voice recording anyway", start() {
    if (!VOICE_NOTE) return;
    rule("voiceNote", {voiceEvent:VOICE_NOTE.voice, recordStop:VOICE_NOTE["Voice.recordStop"], releaseFile:VOICE_NOTE["Voice.releaseFile"],
        recordingId:VOICE_NOTE.recordingId, file:VOICE_NOTE.file, durationSecs:VOICE_NOTE.durationSecs, cancel:VOICE_NOTE.cancel, waveform:VOICE_NOTE.waveform});
    let sentAt = 0;
    track(phoenix.discord.onRequest({method:"POST", pathPrefix:"/channels/", pathSuffix:"/messages"}, asked => {
        const body = asked.json();
        if (body && ((Number(body.flags) || 0) & 8192)) sentAt = Date.now();
    }));
    onPhoneNews(news => {
        if (news.what !== "voiceCancelled" || !news.file) return;
        if (!news.cancelled && Date.now() - sentAt < 10000) return;
        const channel = here().channelId;
        if (!channel) return;
        doing("voice note", async () => {
            const secs = Math.max(0.1, Number(news.duration) || 1);
            if (!await ask({title:"Voice message cancelled", message:tr("Send it anyway? ({secs}s)", {secs:Math.max(1, Math.round(secs))}), yes:"Send"})) return;
            await sendFile(channel, news, "voice-message.ogg", {flags:8192}, {duration_secs:secs, waveform:news.waveform || "AAAAAAAAAAA="});
            toast("Voice message sent");
        });
    });
}});
