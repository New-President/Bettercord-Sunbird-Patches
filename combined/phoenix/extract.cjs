#!/usr/bin/env node
"use strict";
/**
 * Reads every Bettercord setting out of Bettercord's own runtime, for the Bettercord plugin on Phoenix.
 *
 *     node combined/phoenix/extract.cjs <bootstrap.js> <DiscordPatches.kt> <out.json>
 *
 * It boots the runtime on stand-ins for Discord's modules, draws each feature's page, then uses every control once
 * and sees which setting changed. So the plugin's pages follow Bettercord's releases without copying them by hand.
 */
const fs = require("node:fs");
const vm = require("node:vm");
// Some pages show the time or something random. The same release has to give the same settings every time.
process.env.TZ = "UTC";
const NOW = Date.UTC(2026, 0, 1, 12);
class StillDate extends Date { constructor(...given) { super(...(given.length ? given : [NOW])); } static now() { return NOW; } }
const StillMath = Object.create(Math, {random:{value:() => 0.5}});

const [bootstrapPath, patchesPath, outPath] = process.argv.slice(2);
const source = fs.readFileSync(bootstrapPath, "utf8");
const featureKeys = [...new Set([
    ...[...fs.readFileSync(patchesPath, "utf8").matchAll(/bundledPlugin\(\s*"([^"]+)"/g)].map(match => match[1]),
    ...[...source.matchAll(/\bfeatures\.([a-zA-Z0-9_]+)\b/g)].map(match => match[1]),
])];

// --- A small stand-in for React, React Native and Discord's components -------------------------------------------
const TEXT = Symbol("text");
let slots = null, cursor = 0, redraws = 0;
const state = init => {
    const store = slots, index = cursor++;
    if (store.length <= index) store[index] = typeof init === "function" ? init() : init;
    return [store[index], value => { const next = typeof value === "function" ? value(store[index]) : value; if (next !== store[index]) redraws++; store[index] = next; }];
};
class Component {
    constructor(props) { this.props = props || {}; this.state = {}; }
    setState(update) { this.state = Object.assign({}, this.state, typeof update === "function" ? update(this.state, this.props) : update); }
}
Component.prototype.isReactComponent = {};
const React = {
    Fragment: "Fragment", Component, PureComponent: Component,
    createElement: (type, props, ...children) => ({type, props: props || {}, children}),
    cloneElement: (node, props, ...children) => Object.assign({}, node, {props: Object.assign({}, node.props, props)}, children.length ? {children} : null),
    isValidElement: node => !!node && typeof node === "object" && "type" in node,
    Children: {toArray: value => [].concat(value).flat(9).filter(Boolean), map: (value, run) => [].concat(value).flat(9).map(run)},
    memo: type => type, forwardRef: render => props => render(props, null), createContext: value => ({Provider: "Provider", Consumer: "Consumer", value}),
    useState: init => state(init), useReducer: (reduce, init) => { const [value, set] = state(init); return [value, action => set(reduce(value, action))]; },
    useRef: value => state({current: value})[0], useMemo: make => make(), useCallback: fn => fn, useContext: context => context && context.value,
    useEffect: () => {}, useLayoutEffect: () => {}, useInsertionEffect: () => {}, useSyncExternalStore: (_, read) => read(), useId: () => "id", useTransition: () => [false, run => run()],
};
const animation = {start() {}, stop() {}, reset() {}};
function Value(value) { this._v = value; }
Object.assign(Value.prototype, {setValue(value) { this._v = value; }, interpolate: () => 1, addListener: () => "1", removeAllListeners() {}, stopAnimation() {}, setOffset() {}, flattenOffset() {}});
const RN = {
    View: "View", Text: "Text", Modal: "Modal", Pressable: "Pressable", TouchableOpacity: "Pressable", ScrollView: "ScrollView", Image: "Image", TextInput: "TextInput",
    FlatList: "FlatList", ActivityIndicator: "ActivityIndicator", StyleSheet: {create: styles => styles, flatten: style => Object.assign({}, ...[].concat(style).flat(9).filter(Boolean)), absoluteFill: {}, absoluteFillObject: {}, hairlineWidth: 1},
    Animated: {Value, View: "View", Text: "Text", Image: "Image", timing: () => animation, spring: () => animation, sequence: () => animation, parallel: () => animation, loop: () => animation, delay: () => animation, stagger: () => animation, event: () => () => {}, multiply: () => 1, add: () => 1},
    Easing: new Proxy({}, {get: () => () => () => 0}), LayoutAnimation: {configureNext() {}, create() {}, Types: {}, Properties: {}, Presets: {}}, PanResponder: {create: () => ({panHandlers: {}})},
    Share: {share: async () => {}}, Alert: {alert() {}}, Clipboard: {setString() {}}, Linking: {openURL: async () => {}, addEventListener: () => ({remove() {}})},
    Platform: {OS: "android", Version: 34, select: choices => choices.android || choices.default, constants: {}}, Dimensions: {get: () => ({width: 412, height: 900, scale: 3, fontScale: 1}), addEventListener: () => ({remove() {}})},
    AccessibilityInfo: {isReduceMotionEnabled: async () => false, addEventListener: () => ({remove() {}})}, AppState: {currentState: "active", addEventListener: () => ({remove() {}})},
    useWindowDimensions: () => ({width: 412, height: 900}), NativeModules: {}, DeviceEventEmitter: {addListener: () => ({remove() {}})}, Appearance: {getColorScheme: () => "dark"}, InteractionManager: {runAfterInteractions() {}}, Keyboard: {dismiss() {}, addListener: () => ({remove() {}})},
};
// Discord's own controls, kept by name in the drawn tree.
const CONTROLS = ["TableRow", "TableRowGroup", "TableSwitchRow", "TableRadioGroup", "TableRadioRow", "TableCheckboxRow", "TableRowIcon", "TableRowGroupTitle", "TextInput", "SearchBar", "Text", "Button", "IconButton", "FormSwitch", "Slider", "Stack", "Card",
    "PressableOpacity", "PressableHighlight", "SegmentedControl", "ContextMenu", "BottomSheetScrollView"];
/** Sheets and dialogs a handler opened, which hold settings of their own. */
const opened = [];
const SHEETS = {showSimpleActionSheet: sheet => opened.push({title: sheet.header && sheet.header.title, options: sheet.options}), showActionSheet: sheet => opened.push({content: sheet.content})};
const fallback = new Map();
function standIn() {
    return new Proxy({}, {
        get(_, name) {
            if (name === "default") return undefined;
            if (typeof name !== "string") return undefined;
            if (CONTROLS.includes(name) || name === "ActionSheet") return name;
            if (SHEETS[name]) return SHEETS[name];
            if (/Icon$/.test(name)) return "Icon";
            return undefined;
        },
        has: (_, name) => CONTROLS.includes(name),
    });
}

function boot() {
    const made = new Map(), factories = new Map();
    const sandbox = {
        __d: (factory, id) => factories.set(id, factory),
        __r: id => made.has(id) ? made.get(id).exports : (fallback.has(id) || fallback.set(id, standIn()), fallback.get(id)),
        nativeModuleProxy: {}, __turboModuleProxy: () => null,
        setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {}, requestAnimationFrame: () => 1, cancelAnimationFrame() {}, queueMicrotask() {},
        Promise, Object, Array, Set, Map, WeakMap, WeakSet, RegExp, Error, TypeError, Number, String, Boolean, JSON, Math:StillMath, Date:StillDate, Symbol, Proxy, Reflect, Uint8Array, Intl, BigInt, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent, URL, URLSearchParams, TextEncoder, TextDecoder,
        console: {log() {}, info() {}, warn() {}, error() {}, debug() {}},
    };
    sandbox.global = sandbox.globalThis = sandbox;
    // The one change to the runtime: a way in for this script.
    const probe = "{get settings() { return settings; }, defaultSettings, featureFor, setSetting, featureRiskMeta, featureHonestScope, FEATURE_ICONS, FEATURE_GROUPS, RISKY_FEATURES, BETA_FEATURES, RELOAD_REQUIRED_KEYS, PRESET_PROFILES, " +
        "status, featureSearch, get featureGroups() { return featureGroups; }, nativeRegistry}";
    const anchor = "    const REPO = \"https://github.com/";
    if (source.split(anchor).length !== 2) throw new Error("Bettercord's runtime changed: the line the settings are read from moved");
    const script = source.replace("/*__FEATURES__*/{}", JSON.stringify(Object.fromEntries(featureKeys.map(key => [key, true]))))
        .replace(anchor, `    global.__probe = () => (${probe});\n${anchor}`);
    vm.runInNewContext(script, sandbox, {filename: "bootstrap.js"});
    const files = new Map();
    const define = (id, factory) => {
        sandbox.__d(factory, id, []);
        const module = {exports: {}};
        made.set(id, module);
        factories.get(id)(sandbox, sandbox.__r, value => value, value => value, module, module.exports, []);
        return module.exports;
    };
    // React, React Native and the environment module are the ids Bettercord's own loader starts from.
    const ids = {react: Number(/(?:id === |case )(\d+)[^\n]*React = /.exec(source)?.[1] || 17), native: 19, environment: 120};
    define(ids.react, (g, r, i, a, m) => { m.exports = React; });
    define(ids.native, (g, r, i, a, m) => { m.exports = RN; });
    define(1149, (g, r, i, a, m, e) => {
        const api = {getConstants: () => ({DocumentsDirPath: "/docs"}), getSize: async () => 0, readFile: async path => files.get(path) || "", writeFile: async () => {}, fileExists: async () => false, clearFolder: async () => "{}", removeFile: async () => {}};
        e.default = api; Object.assign(e, api);
    });
    define(ids.environment, (g, r, i, a, m, e) => { e.default = () => {}; });
    made.get(ids.environment).exports.default();
    return sandbox.__probe();
}

// --- Drawing ------------------------------------------------------------------------------------------------------
const nameOf = type => typeof type === "function" ? type.displayName || type.name || "" : String(type);
/** Bettercord's own components that are controls by themselves. */
const OWN = new Set(["BettercordSegmented", "PresetOrCustom"]);
const SKIPPED = /Preview|Story|Sample|Wordmark|Shimmer|Skeleton/;

function draw(node, path, stores, out, depth = 0) {
    if (node == null || typeof node === "boolean" || depth > 60) return;
    if (typeof node === "string" || typeof node === "number") { out.push({kind: "text", text: String(node)}); return; }
    if (Array.isArray(node)) { node.forEach((kid, index) => draw(kid, `${path}/${kid && kid.props && kid.props.key || index}`, stores, out, depth + 1)); return; }
    if (typeof node !== "object" || !("type" in node)) return;
    const kids = node.children && node.children.length ? node.children : node.props.children;
    const name = nameOf(node.type);
    if (SKIPPED.test(name)) return;
    if (typeof node.type === "function" && !OWN.has(name)) {
        const props = Object.assign({}, node.props, kids === undefined ? null : {children: kids});
        const here = `${path}<${name}`;
        const [savedSlots, savedCursor] = [slots, cursor];
        if (!stores.has(here)) stores.set(here, []);
        slots = stores.get(here); cursor = 0;
        let drawn;
        try { drawn = node.type.prototype && node.type.prototype.isReactComponent ? new node.type(props).render() : node.type(props); }
        finally { slots = savedSlots; cursor = savedCursor; }
        draw(drawn, here, stores, out, depth + 1);
        return;
    }
    const entry = {kind: name, props: node.props, kids: []};
    out.push(entry);
    if (kids !== undefined && !OWN.has(name)) draw(kids, `${path}>${name}`, stores, entry.kids, depth + 1);
    for (const slot of ["label", "subLabel", "trailing", "header", "footer"]) {
        const value = node.props[slot];
        if (value && typeof value === "object") { const inner = []; draw(value, `${path}.${slot}`, stores, inner, depth + 1); entry[slot] = inner; }
    }
}
const words = value => typeof value === "string" || typeof value === "number" ? String(value) :
    Array.isArray(value) ? value.map(words).filter(Boolean).join(" ") :
    value && typeof value === "object" ? value.kind === "text" ? value.text : words(value.kids || []) : "";
const said = (entry, slot) => (typeof entry.props[slot] === "string" ? entry.props[slot] : words(entry[slot] || [])).trim() || undefined;


// --- Turning a drawn page into rows -----------------------------------------------------------------------------------
const core = boot();
core.status.storage = "ready";
const defaults = core.defaultSettings();
const registry = core.nativeRegistry({ACCOUNT: {IconComponent: () => null}});
const reset = () => { for (const key of Object.keys(defaults)) core.settings[key] = defaults[key]; };
/** Runs one of a page's handlers and returns the settings it changed, which are then put back. */
function changes(run) {
    const before = Object.assign({}, core.settings);
    opened.length = 0;
    try { run(); } catch (error) { if (process.env.DEBUG) console.error("handler:", error.message); }
    const changed = {};
    for (const key of Object.keys(before)) if (core.settings[key] !== before[key]) { changed[key] = core.settings[key]; core.settings[key] = before[key]; }
    return changed;
}
const only = changed => Object.keys(changed).length === 1 ? Object.entries(changed)[0] : null;
const same = list => list.length && list.every(key => key && key === list[0]) ? list[0] : null;

function* walk(list) { for (const entry of list) { if (entry.kind === "text") continue; yield entry; yield* walk(entry.kids); for (const slot of ["label", "subLabel", "trailing", "header", "footer"]) if (entry[slot]) yield* walk(entry[slot]); } }
const textOf = entry => said(entry, "label") || entry.props.accessibilityLabel || entry.props.placeholder || words(entry.kids) || undefined;
const compact = row => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined && value !== null && value !== ""));

/** A set of choices from [label, hint, run] triples, when all of them set one and the same setting. */
function choice(title, hint, options) {
    const found = options.map(option => {
        const current = Object.assign({}, core.settings);
        let change = only(changes(option.run));
        if (!change) return {option};
        return {option, key: change[0], value: change[1], current: current[change[0]]};
    });
    const key = found.map(entry => entry.key).find(Boolean);
    if (!key || found.some(entry => entry.key && entry.key !== key)) return null;
    // The one option that changes nothing is the value already chosen.
    const items = found.map(entry => ({l: entry.option.label, d: entry.option.hint, v: entry.key ? entry.value : core.settings[key]})).filter(item => item.l && item.v !== undefined);
    if (items.length < 2 || new Set(items.map(item => item.v)).size !== items.length) return null;
    return compact({type: "choice", key, title, hint, options: items.map(compact)});
}

/** Everything on a drawn page that a tap can do something to, in order. */
function* taps(out) {
    for (const entry of walk(out)) {
        if (entry.props.key === "shell-bar" || entry.props.disabled) continue;
        if (entry.kind === "BettercordSegmented") for (const item of entry.props.items) yield [item.text || item.label, () => entry.props.onChange(item.value)];
        else if (entry.kind === "TableRadioGroup") for (const row of [...walk(entry.kids)].filter(item => item.kind === "TableRadioRow")) yield [textOf(row), () => entry.props.onChange(row.props.value)];
        else if (/^(TableRow|Pressable|Button)$/.test(entry.kind) && typeof entry.props.onPress === "function") yield [entry.props.text || textOf(entry), entry.props.onPress];
    }
}
const slug = text => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const MOST_STATES = 40, DEEPEST = 2;

/** The rows of a page, in each state its tabs and "more" buttons lead to. */
function rowsOf(render, feature, seen, depth) {
    const sections = [], known = new Set(), queue = [[]];
    const drawAt = path => {
        const stores = new Map(); let out = [];
        const again = () => { out = []; draw(render(), "", stores, out); return out; };
        again();
        for (const step of path) { const tap = [...taps(out)][step]; if (!tap) return null; changes(tap[1]); again(); }
        return {out, again};
    };
    for (let states = 0; queue.length && states < MOST_STATES; states++) {
        const path = queue.shift(), page = drawAt(path);
        if (!page) continue;
        const look = JSON.stringify([...walk(page.out)].map(entry => [entry.kind, entry.props.key, textOf(entry)]));
        if (known.has(look)) continue;
        known.add(look);
        sections.push(...readPage(page.out, () => drawAt(path), feature, seen, depth));
        if (path.length >= DEEPEST) continue;
        const count = [...taps(page.out)].length;
        for (let index = 0; index < count; index++) {
            const fresh = drawAt(path), tap = [...taps(fresh.out)][index];
            if (!tap) continue;
            redraws = 0;
            const changed = changes(tap[1]);
            if (redraws && !Object.keys(changed).length && !opened.length) queue.push([...path, index]);
        }
    }
    return sections;
}

function readPage(drawn, drawAgain, feature, seen, depth) {
    const sections = [{rows: []}];
    const current = () => sections[sections.length - 1];
    const push = row => {
        if (!row) return false;
        const id = JSON.stringify(row.key && row.type !== "set" && row.type !== "member" ? row.key : row.type === "set" ? row.set : row.type === "member" ? [row.key, row.value, row.title] : [row.type, row.title, row.text]);
        if (seen.has(id)) return true;
        seen.add(id); current().rows.push(row); return true;
    };
    const section = title => { if (current().rows.length) sections.push({rows: []}); current().title = title; };

    /** A box's text can go straight to a setting, or wait for its button. */
    function textRow(entry, index) {
        const {props} = entry, about = `${props.placeholder} ${props.label} ${props.accessibilityLabel}`, number = /pad|numeric/.test(props.keyboardType || "");
        const probes = number ? ["7"] : [/#[0-9a-f]{6}/i.test(`${about} ${props.value}`) ? "#123456" : /\bID\b|12345/.test(about) ? "123456789012345678" : /url|link|http/i.test(about) ? "https://example.com/a.png" : /\d{4}-\d\d/.test(about) ? "2026-02-03" : "probe", "{\"os\":\"probe\"}", "a=probe"];
        const type = (target, text) => (target.props.onChange || target.props.onChangeText)(text);
        const base = {title: props.label || props.accessibilityLabel || (props.placeholder && props.placeholder.length < 60 ? props.placeholder : current().title), placeholder: props.placeholder, max: props.maxLength, lines: props.multiline ? 1 : undefined, number: number ? 1 : undefined, secret: props.secureTextEntry ? 1 : undefined};
        for (const probe of probes) {
            const direct = only(changes(() => type(entry, probe)));
            if (direct) return compact(Object.assign({type: "text", key: direct[0]}, base));
            const page = drawAgain(), box = [...walk(page.out)].filter(item => item.kind === "TextInput")[index];
            if (!box) return null;
            changes(() => type(box, probe));
            const after = [...walk(page.again())], typed = after.filter(item => item.kind === "TextInput")[index];
            const buttons = [typed && typed.props.onSubmitEditing, ...after.filter(item => /^(Button|Pressable|TableRow)$/.test(item.kind) && item.props.onPress && !item.props.disabled).map(item => item.props.onPress)].filter(Boolean);
            for (const press of buttons) {
                const change = Object.entries(changes(press)).find(([key, value]) => key !== feature && String(value).includes(probe));
                if (change) return compact(Object.assign({type: String(change[1]) === probe ? "text" : "list", key: change[0]}, base));
            }
        }
        return compact(Object.assign({type: "input"}, base));
    }

    const boxes = [];
    function visit(list) {
        for (let index = 0; index < list.length; index++) {
            const entry = list[index];
            if (entry.kind === "text") continue;
            const {props} = entry;
            if (props.key === "shell-bar") continue;
            switch (entry.kind) {
            case "TableRowGroup": section(said(entry, "title")); visit(entry.kids); if (said(entry, "description")) push({type: "note", text: said(entry, "description")}); section(); continue;
            case "TableRowGroupTitle": section(props.title); continue;
            case "TableSwitchRow": case "FormSwitch": case "TableCheckboxRow": {
                const value = entry.kind === "TableCheckboxRow" ? props.checked : props.value;
                const changed = changes(() => entry.kind === "TableCheckboxRow" ? props.onPress() : props.onValueChange(!value));
                const change = only(changed);
                if (feature in changed) continue;
                push(compact(change && typeof change[1] === "boolean" ? {type: "switch", key: change[0], title: textOf(entry), hint: said(entry, "subLabel"), reversed: change[1] === value ? 1 : undefined} :
                    {type: "member", key: change && change[0], title: textOf(entry), hint: said(entry, "subLabel"), value: change && change[1]}));
                continue;
            }
            case "TableRadioGroup": {
                const rows = [...walk(entry.kids)].filter(item => item.kind === "TableRadioRow");
                push(choice(props.title || props.accessibilityLabel, said(entry, "description"), rows.map(row => ({label: textOf(row), hint: said(row, "subLabel"), run: () => props.onChange(row.props.value)}))));
                continue;
            }
            case "BettercordSegmented": push(choice(current().title || props.accessibilityLabel, undefined, props.items.map(item => ({label: item.text || item.label, run: () => props.onChange(item.value)})))); continue;
            case "PresetOrCustom": {
                const key = same(props.presets.filter(item => item.value !== props.value).map(item => (only(changes(() => props.onChange(item.value))) || [])[0]));
                if (key) push(compact({type: "number", key, title: props.title, hint: props.hint, min: props.min, max: props.max, options: props.presets.map(item => ({l: item.label, v: item.value}))}));
                continue;
            }
            case "Slider": {
                const change = only(changes(() => props.onValueChange(props.value === props.maximumValue ? props.minimumValue : props.maximumValue)));
                if (change) push(compact({type: "number", key: change[0], title: textOf(entry) || current().title, min: props.minimumValue, max: props.maximumValue, step: props.step}));
                continue;
            }
            case "TextInput": boxes.push(entry); push(textRow(entry, boxes.length - 1)); continue;
            case "SearchBar": continue;
            }
            // Pills and color dots: neighbours that each set one setting to one value.
            const choices = [...walk(entry.kids)].filter(item => item.kind === "Pressable" && /^(radio|tab)$/.test(item.props.accessibilityRole || ""));
            if (choices.length > 1 && (props.accessibilityRole === "radiogroup" || props.accessibilityRole === "tablist" || !entry.kids.some(kid => kid.kids && [...walk([kid])].filter(item => choices.includes(item)).length > 1))) {
                const row = choice(props.accessibilityLabel || current().title, undefined, choices.map(item => ({label: item.props.accessibilityLabel || words(item.kids), run: item.props.onPress})));
                if (row) { push(row); continue; }
            }
            if ((entry.kind === "TableRow" || entry.kind === "Pressable" || entry.kind === "Button") && typeof props.onPress === "function") {
                const changed = changes(props.onPress), sheet = opened.splice(0), change = only(changed), title = props.text || textOf(entry), hint = said(entry, "subLabel");
                if (title) {
                    if (sheet.length && depth < 2) {
                        for (const item of sheet) {
                            if (item.options) { const row = choice(title, item.title && item.title !== title ? item.title : undefined, item.options.map(option => ({label: option.label, hint: option.subLabel, run: option.onPress}))); push(row || compact({type: "action", id: slug(title), title, hint, options: item.options.map(option => option.label)})); }
                            else if (item.content) { const inner = rowsOf(() => item.content, feature, seen, depth + 1).flatMap(part => part.rows); if (inner.some(row => row.key)) push({type: "sheet", title, hint, rows: inner}); else push(compact({type: "action", id: slug(title), title, hint})); }
                        }
                    } else if (change && typeof change[1] === "boolean" && change[0] !== feature) push(compact({type: "switch", key: change[0], title, hint}));
                    else if (feature in changed) { /* the feature's own switch */ }
                    else if (Object.keys(changed).length) push(compact({type: "set", title, hint, set: changed}));
                    else push(compact({type: "action", id: slug(title), title, hint}));
                }
                visit(entry.kids.filter(kid => kid.kind !== "text")); for (const slot of ["trailing"]) if (entry[slot]) visit(entry[slot]);
                continue;
            }
            if (entry.kind === "TableRow" && textOf(entry)) { push(compact({type: "info", title: textOf(entry), hint: said(entry, "subLabel")})); if (entry.trailing) visit(entry.trailing); continue; }
            if (entry.kind === "Text" && /text-(xs|sm)/.test(props.variant || "") && words(entry.kids).length > 24) { push({type: "note", text: words(entry.kids)}); continue; }
            visit(entry.kids);
        }
    }
    visit(drawn);
    return sections.filter(part => part.rows.length);
}

const spec = {version: undefined, defaults, groups: core.FEATURE_GROUPS.map(([id, title]) => ({id, title})), features: []};
for (const row of core.featureSearch.rows) {
    const id = row.id.replace(/_ROW$/, ""), node = registry[id], risk = core.featureRiskMeta(row.key);
    const group = Object.keys(core.featureGroups).find(name => core.featureGroups[name].includes(row.key));
    const entry = compact({key: row.key, title: row.title, hint: row.hint, group, risk: risk.level === "local" ? undefined : risk.level, warning: core.RISKY_FEATURES[row.key] && core.RISKY_FEATURES[row.key](),
        scope: core.featureHonestScope(row.key), beta: core.BETA_FEATURES.has(row.key) ? 1 : undefined});
    if (node && node.screen) {
        reset(); core.settings[row.key] = true;
        const Page = node.screen.getComponent();
        entry.sections = rowsOf(() => ({type: Page, props: {}, children: []}), row.key, new Set(), 0);
        if (!entry.sections.length) delete entry.sections;
    }
    spec.features.push(entry);
}
reset();
const keysIn = rows => rows.flatMap(row => [row.key, ...(row.rows ? keysIn(row.rows) : [])]).filter(Boolean);
const shown = new Set(spec.features.flatMap(feature => [feature.key, ...keysIn((feature.sections || []).flatMap(part => part.rows))]));
spec.hidden = Object.keys(defaults).filter(key => !shown.has(key));
fs.writeFileSync(outPath, JSON.stringify(spec, null, 1) + "\n");
const kinds = {}; const count = rows => rows.forEach(row => { kinds[row.type] = (kinds[row.type] || 0) + 1; if (row.rows) count(row.rows); });
spec.features.forEach(feature => (feature.sections || []).forEach(part => count(part.rows)));
console.log(`${spec.features.length} features, ${shown.size} of ${Object.keys(defaults).length} settings on their pages`, JSON.stringify(kinds));
console.log("not on a page:", spec.hidden.join(" "));
