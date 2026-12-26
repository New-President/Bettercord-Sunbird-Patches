// Puts the Phoenix plugin together: this folder's sources, the functions lifted from Bettercord, every setting read from
// Bettercord's own pages, and the numbers Phoenix gives its host calls in the Discord builds this project supports.
// node bundle.cjs <bettercord source> <spec.json> <discord version>=<host-names.txt>[,...] <packs url> <version> <out.json>
// The first build has to have every host call the plugin uses. In the others, a missing one is only not made.
"use strict";
const fs = require("fs"), path = require("path");
const {lift} = require("./lift.cjs");
const [,, source, specFile, hostFiles, packs, version, out] = process.argv;

// The host calls and fields the plugin names in its source.
const sources = fs.readdirSync(path.join(__dirname, "src")).filter(name => name.endsWith(".js")).sort().map(name => fs.readFileSync(path.join(__dirname, "src", name), "utf8"));
const own = sources.join("\n");
const hosts = {};
hostFiles.split(",").forEach((entry, at) => {
    const cut = entry.indexOf("="), discord = entry.slice(0, cut), host = hosts[discord] = {};
    const numbers = new Map(fs.readFileSync(entry.slice(cut + 1), "utf8").split("\n").filter(Boolean).map(line => { const end = line.lastIndexOf(" "); return [line.slice(0, end), Number(line.slice(end + 1))]; }));
    for (const [, name] of own.matchAll(/\bcall(?:Rule)?\("([A-Z]\w+\.\w+)"/g)) {
        const module = name.split(".")[0];
        if (numbers.has(name) && numbers.has(module)) host[name] = [numbers.get(module), numbers.get(name)];
        else if (!at) throw new Error("Discord " + discord + " has no " + name);
    }
    for (const [, fields] of own.matchAll(/\bcall(?:Rule)?\("[A-Z]\w+\.\w+", \{([^}]*)\}/g))
        for (const [, field] of fields.matchAll(/(?:^|, )(\w+)/g)) if (numbers.has(field)) host["=" + field] = numbers.get(field);
});

// Names it asks for by themselves: numbersOf(["name", "@event"]).
for (const [, names] of own.matchAll(/\bnumbersOf\(\[([^\]]*)\]/g)) for (const [, name] of names.matchAll(/"([^"]+)"/g)) hostFiles.split(",").forEach((entry, at) => {
    const cut = entry.indexOf("="), line = fs.readFileSync(entry.slice(cut + 1), "utf8").split("\n").find(l => l.startsWith(name + " "));
    if (line) hosts[entry.slice(0, cut)]["=" + name] = Number(line.slice(name.length + 1));
    else if (!at) throw new Error("Discord " + entry.slice(0, cut) + " has no " + name);
});

const spec = JSON.parse(fs.readFileSync(specFile, "utf8"));
const i18n = path.join(source, "patches/src/main/resources/bettercord/i18n");
spec.languages = fs.readdirSync(i18n).filter(name => name.endsWith(".json")).map(name => name.slice(0, -5));
spec.version = version;
delete spec.hidden;
for (const f of spec.features) f.sections = f.sections || [];
// Only the words this plugin shows are kept from a downloaded language.
const known = Object.keys(JSON.parse(fs.readFileSync(path.join(i18n, "de.json"), "utf8")).strings), used = new Set();
const collect = value => { if (typeof value === "string") used.add(value); else if (value && typeof value === "object") Object.values(value).forEach(collect); };
collect(spec.features); collect(spec.groups);
for (const [, text] of own.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)) try { used.add(JSON.parse('"' + text + '"')); } catch (_) { void _; }
spec.words = known.filter(word => used.has(word));

const [head, ...rest] = sources;
const text = head.replace("VERSION", version) + "// @license EUPL-1.2 (Sunbird's plugin interface) and Bettercord's own license for the parts taken from it\n\"use strict\";\n(function () {\n"
    + "const SPEC_JSON = " + JSON.stringify(JSON.stringify(spec)) + ";\nconst HOST_JSON = " + JSON.stringify(JSON.stringify(hosts)) + ";\nconst PACKS_URL = " + JSON.stringify(packs) + ";\n"
    + rest[0] + "\n// ---- Taken from Bettercord ----\n" + lift(path.join(source, "patches/src/main/js")) + "\n" + rest.slice(1).join("\n") + "\n})();\n";
new Function("phoenix", text);
fs.writeFileSync(out, JSON.stringify({Bettercord:text}));
console.log("Bettercord for Phoenix: " + spec.features.length + " features, " + Object.keys(spec.defaults).length + " settings, " + Math.round(text.length / 1024) + " KB");
