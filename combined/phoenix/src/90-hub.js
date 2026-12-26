// Bettercord's settings: every feature, option and hint is read from Bettercord's own pages when this plugin is built.
const byKey = new Map(SPEC.features.map(f => [f.key, f]));
const GROUP_ICONS = {messages:"chat", sending:"send_message", people:"friends", servers:"server", appearance:"paint_palette", quests:"quests", advanced:"settings"};
const CLASSIC = "Works in the classic client";
const isPorted = key => !!features[key];
// A feature that does less here than in the classic client may say so in its own words.
const nameOfFeature = f => tr(features[f.key] && features[f.key].title || f.title), hintOfFeature = f => tr(features[f.key] && features[f.key].hint || f.hint || "");
const statusOf = f => isPorted(f.key) ? features[f.key].part ? {text:tr(features[f.key].part), color:C.muted} : null : {text:tr(CLASSIC), color:C.brand};

// Settings Bettercord's pages don't show in a form a page here can be made from get a plain editor, so none is out of reach.
const NAMED = {quietHoursStart:"Starts at (hour)", quietHoursEnd:"Ends at (hour)"};
const HIDDEN = new Set(["hiddenFeatures", "pinnedFeatures", "recentFeatures", "customPresets", "masterPause", "language", "betaFeatures"]);
const sayName = (key, owner) => { if (NAMED[key]) return NAMED[key]; let rest = owner && key.startsWith(owner) ? key.slice(owner.length) : key; rest = rest.replace(/([a-z0-9])([A-Z])/g, "$1 $2").trim(); return rest ? rest[0].toUpperCase() + rest.slice(1).toLowerCase() : key; };
const keysIn = rows => rows.flatMap(r => (r.key ? [r.key] : []).concat(r.set ? Object.keys(r.set) : [], r.rows ? keysIn(r.rows) : []));
const extraKeys = new Map();
{
    const shown = new Set(SPEC.features.flatMap(f => f.sections.flatMap(s => keysIn(s.rows))));
    for (const key of allKeys) {
        if (featureKeys.has(key) || HIDDEN.has(key) || shown.has(key)) continue;
        const owner = ownerOf(key) || "";
        extraKeys.set(owner, (extraKeys.get(owner) || []).concat(key));
    }
}
const editorFor = key => { const value = SPEC.defaults[key]; return typeof value === "boolean" ? {type:"switch", key, title:sayName(key, ownerOf(key))} : typeof value === "number" ? {type:"number", key, title:sayName(key, ownerOf(key))}
    : {type:"text", key, title:sayName(key, ownerOf(key)), lines:4, secret:/ApiKey/.test(key)}; };

const has = (key, token) => String(read(key) || "").split(",").map(t => t.trim()).includes(token);
function toggleToken(key, token) {
    const all = String(read(key) || "").split(",").map(t => t.trim()).filter(Boolean), at = all.indexOf(token);
    if (at >= 0) all.splice(at, 1); else all.push(token);
    setSetting(key, all.join(","));
}
const same = values => Object.keys(values).every(key => read(key) === values[key]);
const shownText = r => { const value = String(read(r.key) || ""); return !value ? tr("None") : r.secret ? "••••" : value.split("\n")[0]; };
function drawRow(r, f, title) {
    const off = !read(f.key) && r.key !== f.key, id = f.key + ":" + (r.key || r.title || r.id) + (r.value || "");
    const label = tr(r.title || r.key || ""), hint = r.hint ? tr(r.hint) : undefined;
    switch (r.type) {
    case "switch": { const on = !!read(r.key) !== !!r.reversed; return switchRow({id, title:label || sayName(r.key, f.key), hint, on, toggle:() => setSetting(r.key, on === !!r.reversed)}); }
    case "choice": return r.options.map(o => checkRow({id:id + ":" + o.v, title:tr(o.l), hint:o.d ? tr(o.d) : undefined, on:read(r.key) === o.v, press:() => setSetting(r.key, o.v)}));
    case "number": {
        const min = r.min === undefined ? 0 : r.min, max = r.max === undefined ? 999999 : r.max;
        return row({id, title:label || sayName(r.key, f.key), hint, value:read(r.key), arrow:true, press:() => askText({id, title:label || sayName(r.key, f.key), value:String(read(r.key)), number:min >= 0,
            about:max < 999999 ? min + " – " + max : undefined, save(text) { const n = Number(text); if (!text.trim() || !Number.isFinite(n) || n < min || n > max) return min + " – " + max; setSetting(r.key, r.step && r.step < 1 ? n : Math.round(n)); return undefined; }})});
    }
    case "text": case "list": {
        const long = r.type === "list" || (r.lines || 1) > 1 || (r.max || 0) > 300;
        return row({id, title:label || sayName(r.key, f.key), hint, value:shownText(r), arrow:true, press:() => askText({id, title:label || sayName(r.key, f.key), about:hint, value:String(read(r.key) || ""), placeholder:r.placeholder ? tr(r.placeholder) : "", multiline:long, secret:r.secret,
            save:text => { setSetting(r.key, text); }})});
    }
    case "set": return checkRow({id:id + JSON.stringify(r.set).slice(0, 40), title:label, hint, on:same(r.set), press:() => setMany(r.set)});
    case "member": return r.key && r.value ? switchRow({id, title:label, hint, on:has(r.key, r.value), toggle:() => toggleToken(r.key, r.value)}) : null;
    case "sheet": return r.rows && r.rows.length ? row({id, title:label, hint, arrow:true, press:() => openPage(label, () => [section("", drawRows(r.rows, f))])}) : null;
    case "action": { const known = features[f.key] && features[f.key].actions || {}, run = known[r.title]; return run ? row({id, title:label, hint, arrow:true, off, press:() => doing(f.key, () => run(r))}) : null; }
    case "note": case "info": return r.text || r.title ? column([small(tr(r.text || r.title), {fontSize:13, lineHeight:18})], {background:C.row, padding:[12, 10, 12, 10]}) : null;
    default: return null;
    }
}
// The option a page showed as chosen when it was read has no value of its own there: it is the setting's default.
const withDefaults = rows => rows.map((r, i) => { const next = rows[i + 1]; if (r.type !== "action" || !next || next.type !== "set") return r; const keys = Object.keys(next.set); return keys.length === 1 && keys[0] in SPEC.defaults ? {type:"set", title:r.title.replace(/^✓ /, ""), hint:r.hint, set:{[keys[0]]:SPEC.defaults[keys[0]]}} : r; });
const drawRows = (rows, f) => { const skip = features[f.key] && features[f.key].skip; return withDefaults(rows).filter(r => !skip || !skip(r)).flatMap(r => { const out = drawRow(r, f); return Array.isArray(out) ? out : [out]; }).filter(Boolean); };

function setFeature(f, on) {
    const recent = String(read("recentFeatures") || "").split(",").filter(k => k && k !== f.key);
    if (on && f.risk && !store.get("agreed:" + f.key)) {
        after("warning", ask({title:f.title, message:f.warning || f.risk, yes:"Turn on", danger:true}).then(yes => { if (yes) { store.set("agreed:" + f.key, true); setFeature(f, true); } }));
        return;
    }
    setMany({[f.key]:on, recentFeatures:[f.key].concat(recent).slice(0, 12).join(",")});
}
const hasPage = f => f.sections.some(s => s.rows.length) || extraKeys.has(f.key) || !!(features[f.key] && (features[f.key].page || features[f.key].part)) || !isPorted(f.key);
function featureRow(f) {
    const status = statusOf(f);
    return switchRow({id:f.key, title:nameOfFeature(f), hint:hintOfFeature(f), tag:status && status.text, tagColor:status && status.color, on:!!read(f.key), toggle:() => setFeature(f, !read(f.key)),
        press:hasPage(f) ? () => openFeature(f) : undefined});
}
function openFeature(f) {
    return openPage(nameOfFeature(f), () => {
        const about = features[f.key], status = statusOf(f);
        const extra = (extraKeys.get(f.key) || []).map(editorFor);
        const own = about && about.page ? guard(f.key, () => about.page()) || [] : [];
        return [
            section("", [switchRow({id:f.key, title:nameOfFeature(f), hint:hintOfFeature(f), on:!!read(f.key), toggle:() => setFeature(f, !read(f.key))})],
                [status && status.text + ".", f.scope && tr(f.scope)].filter(Boolean).join("\n")),
            !isPorted(f.key) ? small(tr(WHY[f.key] || "Phoenix gives plugins no way to do this. These settings are the classic client's own and apply there."), {fontSize:13, lineHeight:18}) : null,
            read("masterPause") ? small(tr("Bettercord is paused."), {color:C.danger}) : null,
        ].concat(own, f.sections.map(s => { const rows = drawRows(s.rows, f); return rows.length ? section(s.title ? tr(s.title) : "", rows) : null; }),
            extra.length ? [section(tr("More options"), drawRows(extra, f))] : [],
            [f.sections.length || extra.length ? button(tr("Reset this feature to defaults"), () => after("reset", ask({title:"Reset this feature to defaults", yes:"Reset", danger:true}).then(yes => {
                if (!yes) return;
                const values = {};
                allKeys.forEach(key => { if (key !== f.key && ownerOf(key) === f.key) values[key] = SPEC.defaults[key]; });
                setMany(values);
            })), {quiet:true}) : null]);
    });
}
const findFeatures = text => {
    const parts = text.toLowerCase().split(/\s+/).filter(Boolean);
    return parts.length ? SPEC.features.filter(f => { const all = (f.title + " " + tr(f.title) + " " + f.hint + " " + tr(f.hint || "") + " " + f.key + " " + (f.words || "")).toLowerCase(); return parts.every(p => all.includes(p)); }).slice(0, 30) : [];
};
function openGroup(group) {
    return openPage(tr(group.title), () => {
        const all = SPEC.features.filter(f => f.group === group.id);
        const here_ = all.filter(f => isPorted(f.key)), classic = all.filter(f => !isPorted(f.key));
        return [section(classic.length ? tr("In this client") : "", here_.map(featureRow)), classic.length ? section(tr("In the classic client"), classic.map(featureRow), tr("Set them up here; they run when you switch to the classic client.")) : null];
    });
}

const LANGUAGE_NAMES = {bg:"Български", cs:"Čeština", da:"Dansk", de:"Deutsch", el:"Ελληνικά", en:"English", es:"Español", fi:"Suomi", fr:"Français", hi:"हिन्दी", hr:"Hrvatski", hu:"Magyar", id:"Indonesia", it:"Italiano", ja:"日本語", ko:"한국어", lt:"Lietuvių",
    nl:"Nederlands", no:"Norsk", pl:"Polski", "pt-BR":"Português (Brasil)", ro:"Română", ru:"Русский", sv:"Svenska", th:"ไทย", tr:"Türkçe", uk:"Українська", vi:"Tiếng Việt", "zh-CN":"简体中文", "zh-TW":"繁體中文"};
const setLanguage = code => { setSetting("language", code); after("language", loadLanguage()); };
const backupText = () => { const out = {}; allKeys.forEach(key => { if (!/ApiKey/.test(key)) out[key] = read(key); }); return JSON.stringify(out, null, 1); };
function restore(text) {
    const data = safeJsonParse(text.trim(), null), from = data && (data.settings || data);
    if (!from || typeof from !== "object" || Array.isArray(from)) return tr("That isn't a Bettercord backup.");
    const values = {};
    allKeys.forEach(key => { if (key in from && typeof from[key] === typeof SPEC.defaults[key]) values[key] = from[key]; });
    if (!Object.keys(values).length) return tr("That isn't a Bettercord backup.");
    setMany(values);
    toast("Settings restored");
    return undefined;
}
function openGeneral() {
    const about = {key:"", sections:[]};
    return openPage(tr("Bettercord settings"), () => [
        section("", [switchRow({title:tr("Pause Bettercord"), hint:tr("Turns every feature off until you switch this back."), on:!!read("masterPause"), toggle:() => setSetting("masterPause", !read("masterPause"))}),
            switchRow({title:tr("Beta features"), on:!!read("betaFeatures"), toggle:() => setSetting("betaFeatures", !read("betaFeatures"))})]),
        section(tr("Language"), [row({title:tr("Language"), value:LANGUAGE_NAMES[read("language")] || tr("Same as Discord"), arrow:true, press:() => openPage(tr("Language"), () => [
            section("", ["auto", "en"].concat(SPEC.languages).map(code => checkRow({id:"language:" + code, title:code === "auto" ? tr("Same as Discord") : LANGUAGE_NAMES[code] || code, on:read("language") === code, press:() => setLanguage(code)})),
                tr("Translations are the classic client's. The one you pick is downloaded once from Bettercord's GitHub."))])})]),
        section(tr("Backup"), [
            row({title:tr("Copy a backup"), hint:tr("Every setting, as text. API keys are left out."), press:() => copy(backupText(), "Backup copied")}),
            row({title:tr("Restore a backup"), hint:tr("Paste a backup made here or in the classic client."), arrow:true, press:() => { askText({id:"restore", title:tr("Restore a backup"), multiline:true, button:tr("Restore"), save:restore}); }}),
            row({title:tr("Reset everything"), danger:true, press:() => after("reset", ask({title:"Reset everything", message:"Every Bettercord setting goes back to how it started, in both clients.", yes:"Reset", danger:true}).then(yes => { if (yes) setMany(Object.assign({}, SPEC.defaults)); }))})]),
        section(tr("Troubleshooting"), drawRows((extraKeys.get("") || []).map(editorFor), about).map(r => r), tr("These belong to the classic client's own log and crash screen.")),
        small("Bettercord " + SPEC.version + " · " + SPEC.features.filter(f => isPorted(f.key)).length + "/" + SPEC.features.length)]);
}

// The choice is a tiny screen outside Discord's process: it has to be able to end this one.
const SWITCH_LINK = "combined-client://switch";
async function switchClient(to) {
    if (!openSwitcher(to)) toast("Couldn't open the client switch. Hold Discord's icon on your home screen and pick Switch client.");
}
const openSwitcher = to => openUrl(SWITCH_LINK + (to ? "?to=" + to : ""));

function openHub() {
    forgetInput("search");
    return openPage(brand(), () => {
        const search = inputText("search").trim();
        const box = input({id:"search", placeholder:tr("Search"), search:true, live:redraw});
        if (search) {
            const found = findFeatures(search);
            return [box, found.length ? section("", found.map(featureRow)) : small(tr("Nothing found"), {fontSize:14})];
        }
        const on = SPEC.features.filter(f => read(f.key)).length;
        return [box, running.has("inAppBranding") && read("inAppBrandingSub") ? small(read("inAppBrandingSub"), {fontSize:14}) : null,
            read("masterPause") ? section("", [switchRow({title:tr("Pause Bettercord"), on:true, toggle:() => setSetting("masterPause", false)})]) : null,
            section(tr("Client"), [row({id:"switch-client", title:tr("Switch client"), hint:tr("Now: Sunbird (Phoenix). Switch to Bettercord in the classic client."), icon:ICON("refresh"), arrow:true, press:() => after("switch", switchClient("classic"))})]),
            section(tr("Features"), SPEC.groups.map(group => { const all = SPEC.features.filter(f => f.group === group.id); return row({id:"group:" + group.id, title:tr(group.title), icon:ICON(GROUP_ICONS[group.id] || "a"), arrow:true,
                value:all.filter(f => read(f.key)).length + " / " + all.length, press:() => openGroup(group)}); }), pl(on, "{n} feature on", "{n} features on")),
            hubRows.items.length ? section(tr("Tools"), hubRows.items.map(item => row({title:tr(item.title), icon:item.icon, value:item.value && item.value(), arrow:true, press:() => doing(item.title, () => item.run())}))) : null,
            section("", [row({title:tr("Bettercord settings"), hint:tr("Language, backup, pause and reset"), icon:ICON("wrench"), arrow:true, press:openGeneral})])];
    });
}
const pl = (n, one, many) => tr(n === 1 ? one : many, {n});

let entry = null;
function drawEntry() { if (entry) guard("settings row", entry); entry = ui.addSettingsEntry({label:brand(), icon:ICON("puzzle_piece_plus"), onPress:() => guard("hub", openHub)}); }
drawEntry();
