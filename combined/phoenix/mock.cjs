// A stand-in for Sunbird's `phoenix` object, for tests: it keeps what the plugin registers and refuses what the real one refuses.
"use strict";
const fs = require("fs"), path = require("path");
function props() {
    const file = process.env.PHOENIX_PROPS;
    if (!file || !fs.existsSync(file)) return null;
    const about = JSON.parse(fs.readFileSync(file, "utf8"));
    return Object.assign(new Set(about.props), {kinds:new Set(about.viewKinds)});
}
const RESOURCES = {test:uri => /^res:\/\/[a-z0-9_]+$/.test(uri) && (!icons() || icons().has(uri.slice("res://ic_mana_".length)))};
// The icons Discord's newest build has: one that is missing draws nothing.
let iconNames;
function icons() { if (iconNames === undefined) { const file = process.env.PHOENIX_ICONS; iconNames = file && fs.existsSync(file) ? new Set(fs.readFileSync(file, "utf8").split(/\s+/)) : null; } return iconNames; }
function mock(options = {}) {
    const known = props(), state = {storage:JSON.parse(JSON.stringify(options.storage || {})), pages:[], settings:[], hooks:{}, before:[], requests:[], responses:[], events:{}, actions:[], accessories:[], commands:[], sections:[], tabs:[], composer:[], header:[], decorations:[],
        messageHeader:[], hidden:new Set(), toasts:[], copied:[], sent:[], calls:[], local:[], notes:[], sends:[], emojis:[], stickers:[], warnings:[], answers:[], css:null, fetched:[], bridge:[], opened:[], waits:[], rules:null, unload:[], mounts:[], patched:[], watched:[], heldProps:[], updated:[]};
    const remover = (list, item) => { list.push(item); const remove = () => { const i = list.indexOf(item); if (i >= 0) list.splice(i, 1); }; remove.update = () => {}; return remove; };
    const check = view => {
        if (!view || typeof view !== "object") throw new Error("not a view: " + view);
        if (known && !known.kinds.has(view.kind)) throw new Error("unknown Phoenix view " + view.kind);
        for (const [key, value] of Object.entries(view.props || {})) {
            if (known && !known.has(key)) throw new Error("unknown Phoenix prop " + key);
            if (value !== undefined && typeof value === "number" && !Number.isFinite(value)) throw new Error("bad number for " + key);
        }
        if (view.props && view.props.uri && view.props.uri.startsWith("res:") && !RESOURCES.test(view.props.uri)) throw new Error("bad icon " + view.props.uri);
        for (const child of view.children || []) check(child);
        return view;
    };
    const filterHits = (filter, method, target) => { const bare = target.split("?")[0]; return (!filter.method || filter.method === method) && (!filter.pathPrefix || bare.startsWith(filter.pathPrefix)) && (!filter.pathSuffix || bare.endsWith(filter.pathSuffix)) && (!filter.pathIncludes || target.includes(filter.pathIncludes)); };
    const reply = (status, body) => ({status, ok:status >= 200 && status < 300, text:() => typeof body === "string" ? body : JSON.stringify(body), json:() => typeof body === "string" ? JSON.parse(body) : body});
    const jsonOf = body => () => { try { return JSON.parse(body); } catch (_) { return null; } };
    const phoenix = {
        platform:"android",
        gateway:new Proxy({}, {get:(_, name) => typeof name === "string" && !(options.missing || []).includes(name) ? name : undefined}),
        hook(sig, hooks) { if (!sig) throw new Error("hook on nothing"); (state.hooks[sig] = state.hooks[sig] || []).push(hooks); },
        on(sig, run) { if (!sig) throw new Error("on nothing"); (state.hooks[sig] = state.hooks[sig] || []).push({after:run}); },
        enqueue(sig, payload) { state.local.push({enqueue:sig, payload}); return true; },
        here:() => options.here || {channelId:"200000000000000001", guildId:"100000000000000001", userId:"300000000000000001"},
        storage:{get:key => state.storage[key], set(key, value) { state.storage[key] = JSON.parse(JSON.stringify(value)); }, delete(key) { delete state.storage[key]; }, keys:() => Object.keys(state.storage)},
        settings:{define:() => ({}), requestRestart() {}},
        log:{debug() {}, info() {}, warn(...all) { state.warnings.push(all.join(" ")); }, error(...all) { state.warnings.push(all.join(" ")); }},
        sleep:ms => new Promise(resolve => { if (ms > 2000) { (state.timers = state.timers || []).push({ms, resolve}); return; } setTimeout(resolve, Math.min(ms, 1)); }),
        fetch(url, init) {
            if (typeof url === "string" && url.startsWith("http://bettercord.invalid/")) {
                const cmd = url.slice("http://bettercord.invalid/".length), body = init && init.body ? JSON.parse(init.body) : {};
                if (cmd === "wait") return new Promise(resolve => { state.waits.push(resolve); });
                state.bridge.push({cmd, body});
                return Promise.resolve().then(() => {
                    const custom = options.bridge && options.bridge(cmd, body);
                    if (custom !== undefined) return reply(typeof custom.status === "number" ? custom.status : 200, custom.body !== undefined ? custom.body : custom);
                    if (cmd === "open") { state.opened.push(body.url); return reply(200, {ok:true}); }
                    if (cmd === "rules") { state.rules = body; return reply(200, {ok:true}); }
                    if (cmd === "looks") return reply(200, {names:{}, icons:body.use && body.use.icons ? 10 : 0});
                    if (cmd === "font") return reply(200, {file:"test.ttf"});
                    if (cmd === "start" || cmd === "trim") return reply(200, {untilLoaded:100, untilPlugin:200, sinceStart:5000, total:104857600, nativeUsed:52428800, javaUsed:52428800});
                    if (cmd === "picture") return reply(200, {type:"image/png", data:"iVBORw0KGgo="});
                    if (cmd === "choose") return reply(200, {file:"/tmp/pic.png"});
                    if (cmd === "edit") return reply(200, {status:"cancelled"});
                    return reply(200, {});
                });
            }
            state.fetched.push({url, init}); return Promise.resolve().then(() => { const out = options.fetch && options.fetch(url, init); if (out === undefined) throw new Error("no answer for " + url); return reply(out.status || 200, out.body !== undefined ? out.body : out); });
        },
        stores:{sql:(query, ...args) => Promise.resolve(options.sql ? options.sql(query, args) || [] : [])},
        onUnload(run) { state.unload.push(run); }, onAccountSwitch() {},
        messages:{addLocal(channel, content, o) { state.local.push({channel, content, o}); return "1"; }, updateLocal(message) { state.local.push({update:message}); return true; }, deleteLocal(channel, id) { state.local.push({remove:id}); return true; },
            onSend:run => remover(state.sends, run), onEmojiPick:run => remover(state.emojis, run), onStickerPick:run => remover(state.stickers, run)},
        discord:{me:() => Promise.resolve({id:"300000000000000001", locale:options.locale || "en-US", username:"me"}), authorize:() => Promise.resolve("https://example.invalid/?code=1"),
            onRequest:(filter, run) => remover(state.requests, {filter, run}), onResponse:(filter, run) => remover(state.responses, {filter, run}),
            request(target, init) {
                const method = init && init.method || "GET", raw = init && init.body, body = raw === undefined ? "" : typeof raw === "string" ? raw : JSON.stringify(raw);
                const went = state.request(method, target, body);
                if (went.dropped) return Promise.reject(new Error("dropped"));
                state.sent.push({method, path:went.path, body:went.body ? JSON.parse(went.body) : undefined});
                const out = options.api && options.api(method, went.path, went.body ? JSON.parse(went.body) : undefined);
                return Promise.resolve(reply(out && out.status || 200, out && out.status ? out.body : out === undefined ? {} : out));
            }},
        themes:{supported:() => true, list:() => options.themes || [], apply(id) { state.css = "file:" + id; }, setCss(css) { state.css = css; return true; }, clear() { state.css = null; }, quickCss:() => "", reload:() => true},
        commands:{register:command => remover(state.commands, command), list:() => state.commands},
        bridge:{invoke(module, method, args) { for (const key of Object.keys(args || {})) if (!/^\d+$/.test(key)) throw new Error("field " + key); state.calls.push({module, method, args}); return true; }},
        ui:{
            addSettingsEntry:o => remover(state.settings, o), addHeaderButton:o => remover(state.header, o), addComposerButton:o => remover(state.composer, o), addMessageAccessory:o => remover(state.accessories, o),
            addMemberDecoration:o => remover(state.decorations, o), addMessageHeaderDecoration:o => remover(state.messageHeader, o), addMessageAction(o) { if (o.icon && !RESOURCES.test(o.icon)) throw new Error("bad icon"); if (typeof o.onPress !== "function") throw new Error("no onPress"); return remover(state.actions, o); },
            addProfileSection:o => remover(state.sections, o), addProfileTab:o => remover(state.tabs, o),
            openPage(o) { if (!o.sections) check(o.view); const page = {title:o.title, view:o.view, sections:o.sections, onClose:o.onClose, draws:1}; state.pages.push(page);
                return {close() { const i = state.pages.indexOf(page); if (i < 0) return; state.pages.splice(i, 1); if (page.onClose) page.onClose(); }, update(view) { check(view); page.view = view; page.draws++; }}; },
            openSheet(view) { check(view); return () => {}; }, mount(...all) { if (all.length > 2 && all[2] === undefined) throw new Error("undefined isn't an object"); check(all[1]); const item = {parent:all[0], view:all[1]}; state.mounts.push(item); return () => { const i = state.mounts.indexOf(item); if (i >= 0) state.mounts.splice(i, 1); }; },
            choose(o) { state.asked = o; const answer = state.answers.length ? state.answers.shift() : -1; return Promise.resolve(typeof answer === "string" ? (o.options || []).findIndex(x => (x.label || x) === answer) : answer); },
            showSheet(o) { state.sheet = o; return Promise.resolve(state.answers.length ? state.answers.shift() : -1); },
            hide(id) { state.hidden.add(id); return () => state.hidden.delete(id); },
            onEvent(event, run, o) { if (event === "press" && o && o.intercept) throw new Error("intercepting presses stops every plugin's buttons"); return remover(state.events[event] = state.events[event] || [], {run, intercept:!!(o && o.intercept)}); }, onNode:(match, run) => remover(state.watched, {match, run}), patchProps:(match, props) => remover(state.patched, {match, props}), holdProps:(id, props) => remover(state.heldProps, {id, props}),
            dispatch(id, event, payload) { state.calls.push({dispatch:id, event, payload}); return true; }, find:match => options.find ? options.find(match) || [] : [], findDown:() => null, node:id => options.node ? options.node(id) || null : null, root:() => 1, update(id, props) { state.updated.push({id, props}); },
            notify(o) { state.notes.push(o); return () => {}; }, toast(text) { state.toasts.push(String(text)); }, copy(text) { state.copied.push(String(text)); },
            disableHaptics:() => () => {}, remapColors:() => () => {}, importFont:() => Promise.resolve(true), setDefaultFont(kind) { state.font = kind; return Promise.resolve(true); }, restart() { state.restarted = true; }, unlockStreamQuality:() => () => {}, addUserPanel(panel) { state.panel = panel; const remove = () => { state.panel = null; }; remove.update = next => { state.panel = next; }; return remove; }},
    };
    // What the real app would do with the plugin's hooks.
    state.request = (method, target, body) => {
        for (const {filter, run} of state.requests.slice()) {
            if (!filterHits(filter, method, target)) continue;
            const out = run({method, path:target, body, json:jsonOf(body)});
            if (out === false) return {dropped:true};
            if (out && out.path) target = out.path;
            if (out && out.body !== undefined) body = typeof out.body === "string" ? out.body : JSON.stringify(out.body);
        }
        return {path:target, body};
    };
    state.response = async (method, target, body) => {
        let text = JSON.stringify(body);
        for (const {filter, run} of state.responses.slice()) { if (!filterHits(filter, method, target)) continue; const out = await run({method, path:target, status:200, body:text, json:jsonOf(text)}); if (out && out.body !== undefined) text = typeof out.body === "string" ? out.body : JSON.stringify(out.body); }
        return JSON.parse(text);
    };
    state.gateway = (event, payload) => {
        for (const hooks of state.hooks[event] || []) { if (!hooks.before) continue; const out = hooks.before(payload); if (out === false) return false; if (out) payload = out; }
        for (const hooks of state.hooks[event] || []) if (hooks.after) hooks.after(payload, true);
        return payload;
    };
    // A view with this id comes up.
    state.appear = (id, accessibilityId) => state.watched.slice().forEach(({match, run}) => { if (match === accessibilityId || match.exact === accessibilityId || match.prefix && accessibilityId.startsWith(match.prefix)) run({id, accessibilityId, on:[], children:[], parent:null}); });
    state.event = (event, data) => (state.events[event] || []).some(({run, intercept}) => run(Object.assign({event, node:1, payload:null}, data)) !== false && intercept);
    state.news = item => { const all = Array.isArray(item) ? item : [item]; state.waits.splice(0).forEach(resolve => resolve(reply(200, {all}))); };
    state.walk = (visit, page = state.pages[state.pages.length - 1]) => { const go = view => { visit(view); (view.children || []).forEach(go); }; if (page && page.view) go(page.view); };
    state.texts = page => { const out = []; state.walk(view => { if (view.kind === "text") out.push(view.props.text); }, page); return out; };
    state.byId = id => { let found = null; state.walk(view => { if (!found && view.props && view.props.accessibilityId === id) found = view; }); return found; };
    state.press = id => { const view = state.byId(id); if (!view) throw new Error("nothing called " + id + " on the page"); if (!view.onPress) throw new Error(id + " can't be pressed"); view.onPress(); };
    state.type = (id, text) => { if (!state.byId("bettercord-input:" + id)) throw new Error("no box " + id); state.event("changeText", {accessibilityId:null, payload:{text, eventCount:1}}); };
    return {phoenix, state};
}
const load = (file, options) => { const made = mock(options); 
    // The engine on a phone has none of these.
    new Function("phoenix", "Intl", "console", "setTimeout", "setInterval", "process", "require", JSON.parse(fs.readFileSync(file, "utf8")).Bettercord)(made.phoenix); return made; };
const settle = (ms = 30) => new Promise(resolve => setTimeout(resolve, ms));
module.exports = {mock, load, settle};
