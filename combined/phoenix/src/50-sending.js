// ---- Sending ----
const customEmoji = /<(a?):(\w{1,64}):(\d{17,20})>/g;
let usableEmojis = {at:0, ids:null};
// The emojis this account may use in a server without Nitro: its own, still ones.
async function emojisOf(guild) { const row_ = guild ? (await jsonRows("SELECT CAST(v AS TEXT) AS v FROM guild_emojis WHERE k = ?", wide(guild)))[0] : null; return Array.isArray(row_) ? row_ : row_ && row_.emojis || []; }
const emojiHome = new Map();
async function learnEmojis() {
    const rows = await sql("SELECT CAST(k AS TEXT) AS k, CAST(v AS TEXT) AS v FROM guild_emojis");
    for (const r of rows) { const guild = String(r.k).replace(/^0+/, ""), all = safeJsonParse(r.v, []); for (const e of Array.isArray(all) ? all : all.emojis || []) emojiHome.set(e.id, {guild, animated:!!e.animated, available:e.available !== false}); }
}
const channelGuild = new Map();
async function learnChannels() { for (const r of await sql("SELECT CAST(k AS TEXT) AS k FROM channels")) { const [guild, id] = String(r.k).split(":"); channelGuild.set(id.replace(/^0+/, ""), guild.replace(/^0+/, "") || null); } }
let premium = 0;
after("account", phoenix.discord.me().then(user => { premium = user && user.premium_type || 0; }));
const emojiLink = (animated, name, id) => { const url = emojiUrl(id, !!animated, 48); return read("hyperlinks") ? "[" + name + "](" + url + ")" : url; };
feature("freeNitro", {live:true, start() {
    after("emojis", learnEmojis()); after("channels", learnChannels());
    gateway("guildEmojisUpdate", {after:() => after("emojis", learnEmojis())});
    gateway("guildCreate", {after:() => { after("emojis", learnEmojis()); after("channels", learnChannels()); }});
    onOutgoing((body, {channel}) => {
        if (!read("emojis") || premium || typeof body.content !== "string") return true;
        const guild = channelGuild.get(channel) || null;
        body.content = body.content.replace(/```[\s\S]*?```|`[^`\n]+`|<(a?):(\w{1,64}):(\d{17,20})>/g, (all, animated, name, id) => { if (!id) return all; const home = emojiHome.get(id); return !animated && home && home.guild === guild && home.available ? all : emojiLink(animated, name, id); });
        return true;
    }, 40);
    // Being asked at all makes Phoenix draw locked emojis as usable; the text goes in as the emoji itself and turns into a link when it's sent.
    track(phoenix.messages.onEmojiPick(id => { const home = emojiHome.get(id); return home && read("emojis") && !premium && (home.animated || home.guild !== here().guildId) ? "<" + (home.animated ? "a" : "") + ":" + (home.name || "emoji") + ":" + id + "> " : undefined; }));
    track(phoenix.messages.onStickerPick((id, ctx) => {
        if (!read("stickers") || premium) return undefined;
        doing("sticker", async () => {
            const sticker = await stickerById(id), channel = ctx.channelId || here().channelId;
            if (!sticker || sticker.format_type === 3) { toast("This sticker can't be sent as a picture."); return; }
            if (sticker.guild_id && sticker.guild_id === here().guildId && sticker.available !== false) { await sendMessage(channel, "", {sticker_ids:[id]}); return; }
            const url = "https://media.discordapp.net/stickers/" + id + (sticker.format_type === 4 ? ".gif" : ".png") + "?size=160";
            await sendMessage(channel, read("hyperlinks") ? "[" + sticker.name + "](" + url + ")" : url);
        });
        return true;
    }));
}});
async function stickerById(id) {
    for (const all of await jsonRows("SELECT CAST(v AS TEXT) AS v FROM guild_stickers WHERE CAST(v AS TEXT) LIKE ?", "%\"" + id + "\"%")) { const found = (Array.isArray(all) ? all : [all]).find(s => s.id === id); if (found) return found; }
    return api("GET", "/stickers/" + id).catch(() => null);
}

const FIX_LOOKS = {full:"Full post", gallery:"Media", text:"Text", media:"File"};
feature("fixEmbeds", {live:true, skip:() => true, page:() => [section(tr("Sites"), fixRows().map(line => { const site = fixSite(line[0]), service = fixService(site); return row({id:"site:" + site.id, title:site.name || line[1], value:service ? service.name || service.id : tr("Off"), arrow:true, press:() => openPage(site.name || line[1], () => {
    const now = fixService(site), o = fixOptions(site), styles = now && now.styles, languages = [["off", "Off"], ["discord", "Discord's language"], ["phone", "Your phone's language"]];
    return [section(tr("Service"), site.services.map(s => checkRow({id:"service:" + s.id, title:s.name, on:!!now && now.id === s.id, press:() => fixSetChoice(site.id, s.id)})).concat(checkRow({id:"service:off", title:tr("Leave these links alone"), on:!now, press:() => fixSetChoice(site.id, "off")}))),
        styles ? section(tr("Show"), FIX_STYLES.filter(style => style === "full" || owns(styles, style)).map(style => checkRow({id:"style:" + style, title:tr(FIX_LOOKS[style]), on:o.style === style, press:() => fixSetOption(site.id, "style", style)}))) : null,
        now && now.lang ? section(tr("Translate the post"), languages.map(([v, l]) => checkRow({id:"lang:" + v, title:tr(l), on:o.lang === v, press:() => fixSetOption(site.id, "lang", v)}))) : null,
        now ? section("", [switchRow({id:"fix-clean", title:tr("Clean tracking links"), on:!!o.clean, toggle:() => fixSetOption(site.id, "clean", !o.clean)}), now.dark ? switchRow({id:"fix-dark", title:tr("Dark preview"), on:!!o.dark, toggle:() => fixSetOption(site.id, "dark", !o.dark)}) : null]) : null];
})}); }), tr("Only the link changes, and only when you send or edit a message."))], start() {
    onOutgoing(body => { if (typeof body.content === "string") body.content = fixContent(body.content); return true; }, 20);
}});

const limitNow = () => premium === 2 ? 4000 : 2000;
feature("splitMessages", {live:true, start() {
    track(phoenix.messages.onSend((text, ctx) => {
        if (text.length <= limitNow()) return undefined;
        const parts = splitContent(text, limitNow());
        if (!parts || parts.length < 2) return undefined;
        if (parts.length > 10) { toast("That's too long: at most 10 parts are sent."); return false; }
        const channel = ctx.channelId || here().channelId, first = parts.shift();
        doing("split", async () => { for (const part of parts) { await phoenix.sleep(700); await sendMessage(channel, outgoing(part, channel)); } });
        return first;
    }));
}});
// Text this plugin sends itself goes through the same changes as typed text.
function outgoing(text, channel) {
    const body = {content:text};
    for (const rule of sendRules.items.slice()) if (!rule.run.onlyTyped && guard("send", () => rule.run(body, {channel, edit:false, path:"/channels/" + channel + "/messages"})) === false) return "";
    return body.content;
}

feature("noTyping", {start() { request({method:"POST", pathPrefix:"/channels/", pathSuffix:"/typing"}, () => false); }});

const renameFiles = (change, scope) => {
    // The name is asked for when the upload starts and again when the message goes out.
    request({method:"POST", pathPrefix:"/channels/", pathSuffix:"/attachments"}, asked => {
        const body = asked.json(), channel = asked.path.split("/")[2];
        if (!body || !Array.isArray(body.files) || !scope(channel)) return undefined;
        body.files.forEach(f => { f.filename = change(f.filename, f); });
        return {body};
    });
};
feature("anonFiles", {start() {
    const names = new Map(), rename = name => { if (!names.has(name)) names.set(name, anonFileName(name)); return names.get(name); };
    renameFiles(name => rename(name), () => true);
    onOutgoing(body => { (body.attachments || []).forEach(a => { if (names.has(a.filename)) { const old = a.filename; a.filename = names.get(old); names.delete(old); } }); return true; });
}});
const MEDIA_FILE = /\.(?:png|jpe?g|gif|webp|avif|heic|mp4|mov|webm|mkv|m4v)$/i;
const nsfwChannels = new Set();
feature("autoSpoilerUploads", {start() {
    after("channels", learnChannels());
    after("nsfw", jsonRows("SELECT CAST(v AS TEXT) AS v FROM channels").then(all => all.forEach(c => { if (c.nsfw) nsfwChannels.add(c.id); })));
    const scope = channel => { const wanted = read("autoSpoilerUploadsScope"); return wanted === "all" || wanted === "servers" && !!channelGuild.get(channel) || wanted === "nsfw" && nsfwChannels.has(channel); };
    onOutgoing((body, {channel}) => {
        if (scope(channel)) (body.attachments || []).forEach(a => { if (a.filename && !/^SPOILER_/.test(a.filename) && !(a.flags & 8192) && (!read("autoSpoilerUploadsMediaOnly") || MEDIA_FILE.test(a.filename))) { a.filename = "SPOILER_" + a.filename; a.is_spoiler = true; } });
        return true;
    }, 90);
}});

const authorsOf = new Map();
feature("quietReplies", {live:true, start() {
    onMessage(m => { if (m.author) { authorsOf.set(m.id, pingsMe(m, me())); if (authorsOf.size > 2000) authorsOf.delete(authorsOf.keys().next().value); } return true; }, -90);
    after("channels", learnChannels());
    onOutgoing((body, {channel, edit}) => {
        if (edit || !body.message_reference || body.message_reference.type === 1) return true;
        const guild = channelGuild.get(channel);
        if (!(guild ? read("quietRepliesGuilds") : read("quietRepliesGroups"))) return true;
        if (read("quietRepliesMentioned") && authorsOf.get(body.message_reference.message_id)) return true;
        body.allowed_mentions = Object.assign({parse:["users", "roles", "everyone"]}, body.allowed_mentions, {replied_user:false});
        return true;
    });
}});

feature("cleanLinks", {live:true, start() {
    onOutgoing(body => { if (read("cleanLinksSend") && typeof body.content === "string") body.content = cleanLinksText(body.content); return true; }, 10);
    messageAction({label:"Copy clean link", icon:ICON("link"), order:48, visible:m => read("cleanLinksCopy") && /https?:\/\//.test(m.content || ""), async run(m) {
        const all = Array.from(m.content.matchAll(/https?:\/\/[^\s<>|)]+/g)).map(x => cleanLinksUrl(x[0])), picked = all.length > 1 ? await pick("Copy clean link", all.map(url => ({label:ellipsis(url, 80), url}))) : {url:all[0]};
        if (picked) copy(picked.url);
    }});
    messageAction({label:"Open clean link", icon:ICON("link_external_medium"), order:49, visible:m => read("cleanLinksOpen") && /https?:\/\//.test(m.content || ""), async run(m) {
        const all = Array.from(m.content.matchAll(/https?:\/\/[^\s<>|)]+/g)).map(x => cleanLinksUrl(x[0])), picked = all.length > 1 ? await pick("Open clean link", all.map(url => ({label:ellipsis(url, 80), url}))) : {url:all[0]};
        if (picked) openUrl(picked.url);
    }});
}});

feature("silentMessages", {start() { onOutgoing((body, {edit}) => { if (!edit) body.flags = (body.flags || 0) | 4096; return true; }); }});

const TRANSFORMS = [["mock", "sPoNgEbOb MoCk"], ["spoiler", "Letter spoilers"], ["leet", "L33tspeak"], ["upper", "UPPERCASE"], ["code", "Code block"]];
feature("textTransforms", {live:true, start() {
    onOutgoing((body, {edit}) => { const mode = read("textTransformsAuto"); if (!edit && mode !== "none" && typeof body.content === "string" && !/https?:\/\/|<[@#:a]/.test(body.content)) body.content = applyTextTransform(body.content, mode); return true; }, 30);
    messageAction({label:"Transform and copy", icon:ICON("magic_wand"), order:58, visible:m => !!plainText(m), async run(m) { const picked = await pick("Transform and copy", TRANSFORMS.map(([mode, label]) => ({label:tr(label), hint:mode, mode}))); if (picked) copy(applyTextTransform(plainText(m), picked.mode)); }});
    composerTool({label:"Transform the message", order:50, async run() { if (!box.text) { toast("Type something first."); return; } const picked = await pick("Transform the message", TRANSFORMS.map(([mode, label]) => ({label:tr(label), mode}))); if (picked) setDraft(applyTextTransform(box.text, picked.mode)); }});
}});

feature("quoteForward", {start() {
    messageAction({label:"Quote & forward", icon:ICON("quote"), order:33, async run(m) {
        const target = await pickChat("Send to", c => c.type !== 2 && c.type !== 13 && c.type !== 15);
        if (!target) return;
        const text = [markdownQuote(plainText(m) || "").trim(), (m.attachments || []).map(a => a.url).join("\n"), "— " + nameOf(m.author)].filter(Boolean).join("\n");
        if (!await ask({title:tr("Send to {name}?", {name:target.title}), message:ellipsis(text, 300), yes:"Send"})) return;
        for (const part of splitContent(text, limitNow()) || [text.slice(0, limitNow())]) await sendMessage(target.id, part, {allowed_mentions:{parse:[]}});
        toast("Sent");
    }});
}});

feature("textMacros", {live:true, start() {
    onOutgoing(body => { if (typeof body.content === "string") body.content = textMacrosExpand(body.content); return true; }, 5);
}});

const TR_PREFIX = /^\/tr\s+([a-z]{2,3}(?:-[A-Za-z]{2})?)\s+([\s\S]+)$/;
feature("translateOutgoing", {live:true, start() {
    track(phoenix.messages.onSend((text, ctx) => {
        const asked = TR_PREFIX.exec(text), to = asked ? asked[1] : read("translateOutgoingMode") === "auto" ? read("translateOutgoingLang") : null, content = asked ? asked[2] : text;
        if (!to || !/\p{L}{2}/u.test(content.replace(/https?:\/\/\S+|<[^>]+>/g, ""))) return undefined;
        const channel = ctx.channelId || here().channelId;
        doing("translate", async () => {
            // Mentions, emojis, links and code come through as they were.
            const held = [], masked = content.replace(/```[\s\S]*?```|`[^`\n]+`|<a?:\w+:\d+>|<[@#][!&]?\d+>|<t:-?\d+(?::\w)?>|https?:\/\/\S+/g, all => { held.push(all); return " ⟦" + (held.length - 1) + "⟧ "; });
            let out;
            try { out = (await translateText(masked, to)).text.replace(/ *⟦\s*(\d+)\s*⟧ */g, (_, i) => " " + (held[Number(i)] || "") + " ").trim(); }
            catch (err) { insertDraft(content); throw new Error(tr("Couldn't translate. Your text is back in the message box.")); }
            await sendMessage(channel, outgoing(out, channel).slice(0, limitNow()));
        });
        return false;
    }));
}});

feature("charCounter", {part:"Shown above the message box", live:true, start() {
    const line = aboveComposer("bettercord-counter");
    const show = text => { const limit = limitNow(); line(text.length > 0 && text.length >= Number(read("charCounterThreshold")) ? text.length + " / " + limit : null, text.length > limit ? C.danger : text.length > limit * 0.9 ? argb("#F0B232") : C.faint, "end"); };
    box.seen.add({run:show});
    track(phoenix.messages.onSend(() => { later(() => show(""), 60); }));
}});

const STAMPS = [["R", "Relative (in 1 hour)"], ["t", "Short time"], ["T", "Long time"], ["d", "Short date"], ["D", "Long date"], ["f", "Short date & time"], ["F", "Full date & weekday"]];
const stamp = {at:null};
const stampAt = () => stamp.at || Date.now() + 3600000;
const stampTag = () => "<t:" + Math.floor(stampAt() / 1000) + ":" + read("timestampBuilderStyle") + ">";
const stampShown = (ms, style) => { const d = new Date(ms), text = dateText(ms); return style === "R" ? (ms > Date.now() ? tr("in {time}", {time:span(ms - Date.now())}) : tr("{time} ago", {time:span(Date.now() - ms)})) : style === "t" ? clock(ms) : style === "T" ? clock(ms, false, true) : style === "d" || style === "D" ? text : text + " " + clock(ms) + (style === "F" ? " (" + ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()] + ")" : ""); };
const stampPage = () => [section(tr("Time"), [row({id:"stamp-now", title:dateText(stampAt()) + " " + clock(stampAt(), false, true), hint:stampTag() + " · " + stampShown(stampAt(), read("timestampBuilderStyle")), press:() => copy(stampTag())}),
    row({id:"stamp-type", title:tr("Type a date and time"), arrow:true, press:() => askText({id:"stamp", title:tr("Date and time"), placeholder:"2026-12-31 23:59", value:dateText(stampAt()) + " " + clock(stampAt()), save(text) {
        const found = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text.trim());
        if (!found) return "2026-12-31 23:59";
        stamp.at = new Date(Number(found[1]), Number(found[2]) - 1, Number(found[3]), Number(found[4]), Number(found[5]), Number(found[6] || 0)).getTime(); redraw(); return undefined;
    }})})]),
    section(tr("Quick offset"), [["Now", 0], ["+15 minutes", 900000], ["+1 hour", 3600000], ["+1 day", 86400000], ["+1 week", 604800000]].map(([label, ms]) => row({id:"stamp:" + ms, title:tr(label), press() { stamp.at = Date.now() + ms; redraw(); }}))),
    section(tr("Style"), STAMPS.map(([v, l]) => checkRow({id:"stamp-style:" + v, title:tr(l), hint:stampShown(stampAt(), v), on:read("timestampBuilderStyle") === v, press:() => setSetting("timestampBuilderStyle", v)}))),
    button(tr("Copy timestamp tag"), () => copy(stampTag())), button(tr("Insert into live chat"), () => { if (insertDraft(stampTag())) toast("Added to the message box"); }, {quiet:true})];
const openStamps = () => { stamp.at = null; openPage(tr("Discord timestamp builder"), stampPage); };
feature("timestampBuilder", {live:true, skip:() => true, page:() => [section("", [row({id:"stamp-open", title:tr("Open the builder"), icon:ICON("timer"), arrow:true, press:openStamps})])].concat(stampPage()), start() {
    composerTool({label:"Insert a timestamp", order:20, run:openStamps});
    hubRows.add({title:"Discord timestamp builder", icon:ICON("timer"), run:openStamps, order:30});
}});

const SHORTENERS = {tinyurl:u => "https://tinyurl.com/api-create.php?url=" + u, isgd:u => "https://is.gd/create.php?format=simple&url=" + u, vgd:u => "https://v.gd/create.php?format=simple&url=" + u};
async function shorten(url) {
    const reply = await phoenix.fetch((SHORTENERS[read("linkShortenerProvider")] || SHORTENERS.tinyurl)(encodeURIComponent(url))), text = reply.text().trim();
    if (!reply.ok || !/^https?:\/\/\S+$/.test(text)) throw new Error(tr("The link couldn't be shortened."));
    return text;
}
const firstLink = text => { const found = /https?:\/\/[^\s<>|)]+/.exec(text || ""); return found ? found[0] : null; };
feature("linkShortener", {live:true, start() {
    track(phoenix.messages.onSend((text, ctx) => {
        const found = /^([\s\S]*?)\/shorten:?\s+(https?:\/\/\S+)([\s\S]*)$/.exec(text);
        if (!found) return undefined;
        const channel = ctx.channelId || here().channelId;
        doing("shorten", async () => { let short; try { short = await shorten(found[2]); } catch (err) { insertDraft(found[1] + found[2] + found[3]); throw err; } await sendMessage(channel, outgoing(found[1] + short + found[3], channel)); });
        return false;
    }));
    messageAction({label:"Shorten link", icon:ICON("link_plus"), order:52, visible:m => !!firstLink(m.content), run:async m => copy(await shorten(firstLink(m.content)), "Short link copied")});
    composerTool({label:"Shorten the link", order:40, run:shortenDraft});
}});
async function shortenDraft() { const link = firstLink(box.text); if (!link) { toast("There's no link in your message."); return; } const short = await shorten(link); setDraft(box.text.replace(link, () => short)); }

feature("stickerConfirm", {start() {
    track(phoenix.messages.onStickerPick((id, ctx) => {
        if (sendingOwn) return undefined;
        doing("sticker", async () => {
            const sticker = await stickerById(id);
            if (!await ask({title:tr("Send {name}?", {name:sticker ? sticker.name : tr("this sticker")}), yes:"Send"})) return;
            const channel = ctx.channelId || here().channelId, guild = here().guildId;
            const link = running.has("freeNitro") && read("stickers") && !premium && sticker && sticker.format_type !== 3 && !(sticker.guild_id && sticker.guild_id === guild);
            if (link) await sendMessage(channel, "[" + sticker.name + "](https://media.discordapp.net/stickers/" + id + (sticker.format_type === 4 ? ".gif" : ".png") + "?size=160)");
            else await sendMessage(channel, "", {sticker_ids:[id]});
        });
        return true;
    }));
}});

const wrapped = (text, mark) => text.startsWith(mark) && text.endsWith(mark) && text.length >= mark.length * 2 ? text.slice(mark.length, -mark.length) : mark + text + mark;
const needDraft = run => () => { if (!box.text) { toast("Type something first."); return; } run(); };
feature("betterComposer", {part:"One button in the message box opens these tools", start() {
    const tools = [["betterComposerTimestamps", "Insert a timestamp", 20, openStamps], ["betterComposerSilent", "@silent", 10, () => setDraft(/^@silent\s/.test(box.text) ? box.text.replace(/^@silent\s+/, "") : "@silent " + (box.text || ""))],
        ["betterComposerShorten", "Shorten the link", 40, shortenDraft], ["betterComposerSpoiler", "Spoiler", 11, needDraft(() => setDraft(wrapped(box.text, "||")))],
        ["betterComposerCode", "Code block", 12, needDraft(() => setDraft(/^```[\s\S]*```$/.test(box.text) ? box.text.replace(/^```\n?|\n?```$/g, "") : "```\n" + box.text + "\n```"))],
        ["betterComposerQuote", "Quote", 13, needDraft(() => setDraft(markdownQuote(box.text).trim()))], ["betterComposerClear", "Clear the message box", 90, () => setDraft("")]];
    for (const [key, label, order, run] of tools) if (read(key) && !composerTools.items.some(t => t.label === label)) composerTool({label, order, run});
}});
// ---- AI replies: the person's own key or their own server. Nothing is sent to a chat by itself. ----
const AI_MODELS = {gemini:"gemini-2.5-flash", groq:"llama-3.3-70b-versatile", openai:"gpt-4o-mini", deepseek:"deepseek-chat", local:"", custom:""};
const aiModel = provider => { const all = safeJsonParse(read("aiReplyModelMap") || "{}", {}) || {}; return String(all[provider] || read("aiReplyModel") || AI_MODELS[provider] || "").trim(); };
async function askModel(system, prompt) {
    let provider = read("aiReplyProvider");
    if (provider === "nano") {
        provider = read("aiReplyAutoFallback") ? ["gemini", "groq", "openai", "deepseek"].find(p => safeJsonParse(read("aiReplyApiKeyMap") || "{}", {})[p]) || (read("aiReplyEndpoint") ? "custom" : null) : null;
        if (!provider) throw new Error(tr("Gemini Nano only works in the classic client. Pick another engine here."));
    }
    if (!["local", "custom"].includes(provider) && !aiReplyGetKeyFor(provider)) throw new Error(tr("Add an API key first."));
    const temperature = {precise:0.3, balanced:0.7, creative:1}[read("aiReplyTemp")];
    const asked = aiReplyBuildPayload(provider, aiModel(provider), system, prompt, {maxTokens:Number(read("aiReplyMaxTokens")) || 240, temperature});
    const reply = await phoenix.fetch(asked.url, {method:"POST", headers:asked.headers, body:asked.body});
    if (!reply.ok) throw new Error("AI: HTTP " + reply.status);
    const text = aiReplyCleanDraftText(aiReplyExtractText(provider, reply.json()), null);
    if (!text) throw new Error(tr("The AI gave no answer."));
    return text;
}
async function conversation(channel, count) {
    const all = (await cached.messages(channel, count)).filter(m => m.content && m.author).sort((a, b) => idAfter(a.id, b.id)), mine = me();
    return all.map(m => (m.author.id === mine ? "ME" : read("aiReplyBetaIdentity") ? nameOf(m.author) : "THEM") + ": " + ellipsis(m.content, 500)).join("\n");
}
const aiSystem = () => [read("aiReplySystemPrompt"), AI_TONE_INSTRUCTIONS[read("aiReplyTone")], read("aiReplyLang") === "match" ? "Answer in the language of the conversation." : read("aiReplyLang") === "app" ? "Answer in " + language + "." : "Answer in " + read("aiReplyLang") + ".",
    "Write only the message ME would send next, with no name or quotes around it.", read("aiReplyLearnStyle") && read("aiReplyStyleProfile") ? "How ME writes: " + read("aiReplyStyleProfile") : ""].filter(Boolean).join(" ");
async function draftReply() {
    const {channelId, guildId} = here();
    if (!channelId) { toast("Open a chat first."); return; }
    if (guildId && read("aiReplyScope") === "dms") { toast("AI replies are set to DMs only."); return; }
    toast("Thinking…");
    const said = await conversation(channelId, Number(read("aiReplyContextCount")) || 8), text = await askModel(aiSystem(), said + (read("aiReplyIncludeDraft") && box.text ? "\nME has started to type: " + box.text : ""));
    if (here().channelId !== channelId) { copy(text); return; }
    setDraft((read("aiReplyPrefix") ? "[AI] " : "") + text);
}
const aiTools = async () => {
    const picked = await pick("AI", [{label:tr("Draft a reply"), run:draftReply}, {label:tr("Summarize this chat"), run:async () => { toast("Thinking…"); const text = await askModel("Summarize this chat in a few short points.", await conversation(here().channelId, 60)); if (await ui.showSheet({title:tr("Summary"), text, options:[tr("Copy")]}) === 0) copy(text); }},
        {label:tr("Polish my message"), run:async () => { if (!box.text) { toast("Type something first."); return; } toast("Thinking…"); setDraft(await askModel("Fix the spelling and grammar of this message and make it read well. Keep its meaning, tone and language. Answer with the message alone.", box.text)); }},
        {label:tr("Ask AI Anything"), run:() => { askText({id:"ask-ai", title:tr("Ask AI Anything"), multiline:true, button:tr("Ask"), save(text) { if (!text.trim()) return tr("Write a question."); doing("AI", async () => { toast("Thinking…"); const out = await askModel("Answer briefly and clearly.", text); if (await ui.showSheet({title:tr("Answer"), text:out, options:[tr("Copy")]}) === 0) copy(out); }); return undefined; }}); }}]);
    if (picked) await picked.run();
};
feature("aiReply", {live:true, part:"With your own API key or your own server. Gemini Nano on the phone needs the classic client", skip:r => r.type === "info" || r.type === "action" || r.type === "note" && /Nano|Scanning/.test(r.text || r.title || ""),
    page() {
        const provider = read("aiReplyProvider"), keys = safeJsonParse(read("aiReplyApiKeyMap") || "{}", {}) || {};
        return provider === "nano" ? [] : [section(tr("Engine"), [["local", "custom"].includes(provider) ? null : row({id:"ai-key", title:tr("API key"), value:keys[provider] ? "••••" : tr("None"), arrow:true, press:() => askText({id:"ai-key", title:tr("API key"), about:tr("Kept on this phone and only sent to the service itself."), secret:true, save(text) { setSetting("aiReplyApiKeyMap", JSON.stringify(Object.assign({}, keys, {[provider]:text.trim()}))); }})}),
            row({id:"ai-model", title:tr("Model"), value:aiModel(provider) || tr("None"), arrow:true, press:() => askText({id:"ai-model", title:tr("Model"), value:aiModel(provider), save(text) { setSetting("aiReplyModelMap", JSON.stringify(Object.assign({}, safeJsonParse(read("aiReplyModelMap") || "{}", {}), {[provider]:text.trim()}))); }})}),
            row({id:"ai-test", title:tr("Test Live Reply"), press:() => doing("AI", async () => { toast("Thinking…"); const out = await askModel(aiSystem(), "THEM: Hey, how was your day?"); await ui.showSheet({title:tr("Answer"), text:out}); })})])];
    },
    start() {
        composerTool({label:"AI", order:5, run:aiTools});
        hubRows.add({title:"AI", icon:ICON("sparkles"), run:aiTools, order:40});
    }});
