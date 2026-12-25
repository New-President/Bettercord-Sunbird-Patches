// Discord's own settings look: the sizes and colours are the ones Sunbird's pages take from Phoenix.
const C = {page:0xFF242429, row:0x14979CFF >>> 0, press:0x13000000, title:0xFFFAFAFB, muted:0xFFABACB2, faint:0xFF96979E, line:0x1F97979F, brand:0xFF5865F2, danger:0xFFF23F42, good:0xFF23A55A};
C.row = 345479071; C.press = 318767103; C.title = 4294704123; C.muted = 4289440946; C.faint = 4288059294; C.line = 530028447; C.page = 4280558633;
const ICON = name => "res://ic_mana_" + name;
const node = (kind, props, children, press) => { const out = {kind, props}; if (children) out.children = children.filter(Boolean); if (press) out.onPress = press; return out; };
const words = (text, props) => node("text", Object.assign({text:String(text), color:C.title, fontSize:16, fontWeight:500, lineHeight:20, lineHeightExact:true, includeFontPadding:true}, props));
const small = (text, props) => words(text, Object.assign({color:C.muted, fontSize:12, lineHeight:16}, props));
const column = (children, props) => node("view", Object.assign({direction:"column", width:"fill", align:"stretch"}, props), children);

const lineBetween = inset => node("view", {padding:[inset, 0, 0, 0], margin:[0, -1, 0, 0], width:"fill", height:1, align:"stretch"},
    [node("view", {width:"fill", height:1, background:C.line, align:"stretch"})]);
function section(title, rows, about) {
    const shown = rows.filter(Boolean);
    if (!shown.length && !about) return null;
    const group = [];
    shown.forEach((row, i) => { if (i) group.push(lineBetween(16)); group.push(row); });
    return column([title ? words(title, {color:C.muted, margin:[0, 0, 0, 8], role:"header"}) : null,
        shown.length ? node("view", {direction:"column", width:"fill", align:"start", radius:12, clip:true}, group) : null,
        about ? small(about, {margin:[4, 8, 4, 0]}) : null]);
}
function row(o) {
    const press = o.off ? null : o.press;
    return node("view", Object.assign({direction:"column", width:"fill", background:C.row, align:"stretch", accessibilityLabel:[o.title, o.hint, o.value].filter(Boolean).join(", "),
        accessibilityId:"bettercord:" + (o.id || o.title), role:o.role || (press ? "button" : "text")}, o.checked === undefined ? null : {accessibilityChecked:!!o.checked}, press ? {activeBackground:C.press} : null,
        o.off ? {opacity:0.5} : null), [
        node("view", {direction:"row", padding:[12, 12, 12, 12], width:"fill", minHeight:56, align:"center"}, [
            o.icon ? node("image", {uri:o.icon, margin:[4, 4, 16, 4], width:24, height:24, tint:o.danger ? C.danger : C.title, scale:"fit"}) : null,
            node("view", {direction:"column", flex:1, align:"stretch"}, [
                words(o.title, {color:o.danger ? C.danger : C.title}),
                o.hint ? small(o.hint, {margin:[0, 2, 0, 0]}) : null, o.tag ? small(o.tag, {color:o.tagColor || C.brand, margin:[0, 2, 0, 0]}) : null]),
            o.value !== undefined ? node("view", {margin:[12, 0, 0, 0], align:"end", maxWidth:170}, [words(ellipsis(String(o.value), 60), {color:C.faint, fontSize:14, lineHeight:18, maxLines:2})]) : null,
            o.end || null,
            o.arrow ? node("image", {uri:ICON("chevron_small_right"), margin:[8, 0, 0, 0], width:12, height:24, tint:C.muted}) : null])], press);
}
function track_(on, press, label) {
    return node("view", {margin:[18, 0, 0, 0], align:"stretch"}, [
        node("view", {direction:"row", padding:[4, 4, 4, 4], width:56, height:28, background:on ? C.brand : 520093696, radius:16, borderColor:on ? C.line : 865572767, borderWidth:1, pressFeedback:"none", align:"stretch",
            role:"switch", accessibilityLabel:label, accessibilityChecked:on, accessibilityId:"bettercord-switch:" + label},
            [node("view", {direction:"row", width:20, height:20, align:"center", justify:"center", background:4294967295, radius:9999, translateX:on ? 28 : 0})], press)]);
}
const switchRow = o => row(Object.assign({role:"switch", checked:o.on, end:track_(o.on, o.off ? null : o.toggle, o.title)}, o, {press:o.press || o.toggle}));
const checkRow = o => row(Object.assign({role:"radio", checked:o.on, end:o.on ? node("image", {uri:ICON("checkmark_large"), margin:[12, 0, 0, 0], width:20, height:20, tint:C.brand}) : null}, o));
const button = (label, press, o) => node("view", Object.assign({direction:"row", width:"fill", minHeight:44, align:"center", justify:"center", radius:12, padding:[16, 10, 16, 10],
    background:o && o.danger ? C.danger : o && o.quiet ? 0x33979CA5 : C.brand, role:"button", accessibilityLabel:label, accessibilityId:"bettercord:" + label}), [words(label, {color:4294967295})], press);

// What is typed comes through ui.onEvent. The loader doesn't say which box of a plugin it was, so a page has at most one:
// typing belongs to the box of the page on top.
const typed = new Map();
const textOf = payload => typeof payload === "string" ? payload : payload && typeof payload === "object" ? String(payload.text !== undefined ? payload.text : payload.value !== undefined ? payload.value : "") : "";
let typing = false, drawing = null;
function listenForTyping() {
    if (typing) return;
    typing = true;
    const boxOf = event => { const top = pages[pages.length - 1]; return event.accessibilityId || !top ? null : top.box; };
    ui.onEvent("changeText", event => { const box = boxOf(event); if (!box) return; typed.set(box.id, textOf(event.payload)); if (box.live) guard("typing", () => box.live(typed.get(box.id))); });
    ui.onEvent("submit", event => { const box = boxOf(event); if (box && box.submit) after("submit", (async () => box.submit(typed.has(box.id) ? typed.get(box.id) : box.value))()); });
}
function input(o) {
    listenForTyping();
    if (drawing) drawing.box = o;
    const id = "bettercord-input:" + o.id, value = typed.has(o.id) ? typed.get(o.id) : o.value || "";
    return node("view", {direction:"column", padding:[1, 1, 1, 1], width:"fill", minHeight:o.multiline ? 140 : 40, align:"stretch", background:520093696, radius:8, borderColor:865572767, borderWidth:1}, [
        node("input", Object.assign({width:"fill", padding:[12, 10, 12, 10], minHeight:o.multiline ? 138 : 38, placeholderColor:4287598743, placeholder:o.placeholder || "", autoCorrect:false, autoCapitalize:"none",
            value, color:4293914609, fontSize:16, fontWeight:400, accessibilityId:id, accessibilityLabel:o.label || o.placeholder || "", on:["changeText", "submit"]},
            o.multiline ? {multiline:true, textAlignVertical:"top"} : {returnKey:o.search ? "search" : "done"}, o.number ? {keyboard:"number"} : null, o.secret ? {secure:true} : null))]);
}
const inputText = (id, fallback) => typed.has(id) ? typed.get(id) : fallback || "";
const forgetInput = id => typed.delete(id);

// Pages, newest last. Only the one on top is drawn again when something changes; the others catch up when it closes.
const pages = [];
const drawn = sections => node("scroll", {width:"fill", height:"fill", flex:1, background:C.page, keyboardShouldPersistTaps:"always", accessibilityId:"bettercord-page"},
    [node("view", {direction:"column", padding:[16, 24, 16, 48], width:"fill", gap:24, align:"start"}, sections.filter(Boolean))]);
function openPage(title, render, onClose) {
    const page = {render, dirty:false, box:null};
    const view = () => { page.box = null; drawing = page; try { return drawn(render()); } catch (err) { warn("page " + title, err); return drawn([small(String(err && err.message || err), {color:C.danger})]); } finally { drawing = null; } };
    page.draw = () => { page.dirty = false; if (page.handle && page.handle.update) page.handle.update(view()); };
    page.close = () => page.handle && page.handle.close();
    pages.push(page);
    page.handle = ui.openPage({title, view:view(), onClose() {
        const at = pages.indexOf(page);
        if (at >= 0) pages.splice(at, 1);
        if (onClose) guard("close", onClose);
        const top = pages[pages.length - 1];
        if (top && top.dirty) top.draw();
    }});
    return page;
}
let redrawing = false;
function redraw() {
    if (redrawing || !pages.length) return;
    redrawing = true;
    later(() => { redrawing = false; pages.forEach((page, i) => { if (i === pages.length - 1) page.draw(); else page.dirty = true; }); });
}
watchers.add(redraw);

// A page that asks for one text. `save` returns a message when the text isn't right.
function askText(o) {
    forgetInput(o.id);
    let problem = "";
    const page = openPage(o.title, () => [
        o.about ? small(o.about, {fontSize:14, lineHeight:18}) : null,
        column([input({id:o.id, value:o.value, placeholder:o.placeholder, multiline:o.multiline, number:o.number, secret:o.secret, submit:o.multiline ? null : done})]),
        problem ? small(problem, {color:C.danger}) : null,
        button(o.button || tr("Save"), done)]);
    async function done() {
        const said = await o.save(inputText(o.id, o.value));
        if (typeof said === "string") { problem = said; page.draw(); return; }
        page.close();
    }
    return page;
}
const ask = async o => (await ui.choose({title:tr(o.title), message:o.message ? tr(o.message) : " ", options:[{label:tr(o.yes || "Continue"), danger:!!o.danger}, tr("Cancel")]})) === 0;
async function pick(title, options) {
    const at = await ui.choose({title:tr(title), options:options.map(o => ({label:o.label, icon:o.icon, danger:!!o.danger}))});
    return at >= 0 ? options[at] : null;
}
