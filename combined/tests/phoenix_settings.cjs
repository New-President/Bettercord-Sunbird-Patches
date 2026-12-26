// Opens every page of the Phoenix plugin and uses every control on it: node phoenix_settings.cjs <plugins.json> <spec.json>
// The groups are walked at the same time, a few processes at once; <group> as a third argument walks just that one.
"use strict";
const assert = require("assert"), fs = require("fs"), {spawn} = require("child_process"), {load, settle} = require("../phoenix/mock.cjs");
const only = process.argv[4], EASY = ["masterPause", "language", "hiddenFeatures", "pinnedFeatures", "customPresets",
    // Filled from a person's or a status page: phoenix_features.cjs does that.
    "statusPresetsList", "localNicknamesMap",
    // Deliberately classic-only: quest/badge time-faking automation, video compression, per-part animations, native player/account options.
    "questsSafeMode", "questsVideo", "questsPlay", "questsActivity", "questsSkippedIds", "questsWebSimultaneous", "questsWebAutoEnroll",
    "questsHumanMode", "questsHumanBreakPreset", "questsHumanBreakMinSec", "questsHumanBreakMaxSec", "questsHumanBreakEvery", "questsHumanPacing",
    "badgesGameTime", "badgesUniqueGames", "badgesCycleMinutes", "badgesGamesAtOnce", "badgesHideNsfw", "badgesPinnedGame", "badgesExcludedGames",
    "accountSwitcherNotify", "backgroundMediaAudio", "backgroundMediaVideo", "backgroundMediaSkip", "backgroundMediaVideoMode",
    "compressUploadsVideos", "smoothAnimationsLayout", "smoothAnimationsFeel"];
async function together() {
    const spec = JSON.parse(fs.readFileSync(process.argv[3], "utf8")), jobs = spec.groups.map(g => "bettercord:group:" + g.id).concat("rest"), changed = new Set();
    let bad = false, pages = 0;
    const next = async () => { for (let job; job = jobs.shift();) await new Promise(done => { const run = spawn(process.execPath, [__filename, process.argv[2], process.argv[3], job]); let out = ""; run.stdout.on("data", d => out += d); run.stderr.on("data", d => out += d);
        run.on("close", code => { const found = /^@(.*)$/m.exec(out), said = out.replace(/^@.*\n?/m, "").trim(); if (found) { const data = JSON.parse(found[1]); pages += data.pages; data.changed.forEach(key => changed.add(key)); } if (code) bad = true; if (said) console.log(job + ": " + said); done(); }); }); };
    await Promise.all([next(), next(), next(), next()]);
    const all = Object.keys(spec.defaults), left = all.filter(key => !changed.has(key) && !EASY.includes(key));
    console.log(pages + " pages, " + all.filter(key => changed.has(key)).length + " of " + all.length + " settings changed from a page");
    if (left.length) console.log("not reached: " + left.join(", "));
    process.exit(bad || left.length ? 1 : 0);
}
if (!only) together(); else
(async () => {
    const spec = JSON.parse(fs.readFileSync(process.argv[3], "utf8")), {state} = load(process.argv[2]);
    assert.equal(state.settings.length, 1, "one row in Discord's settings");
    state.settings[0].onPress();
    assert.equal(state.pages.length, 1);
    const base = 1, changed = new Set(), outbox = () => state.storage.outbox || {};
    const seen = new Set();
    async function walk(depth) {
        const title = state.pages.map(p => p.title).join(" > ");
        if (seen.has(title) || depth > 6) return;
        seen.add(title);
        const ids = [];
        state.walk(view => { if (view.onPress && view.props.accessibilityId) ids.push(view.props.accessibilityId); });
        // "Off" hides the options below it, so it goes last.
        ids.sort((a, b) => /:off$/.test(a) - /:off$/.test(b));
        for (const id of ids) {
            if (/^bettercord:(?:switch-client|Reset|Copy a backup|Restore|Pause|language:|Language$)/.test(id)) continue;
            if (depth === 0 && (only === "rest" ? /^bettercord:group:/.test(id) : id !== only)) continue;
            if (!state.byId(id)) continue;
            const before = JSON.stringify(outbox()), pages = state.pages.length;
            state.answers = [0, 0];
            state.press(id);
            await settle(4);
            Object.keys(outbox()).forEach(key => { if (JSON.stringify(outbox()[key]) !== JSON.stringify(JSON.parse(before)[key])) changed.add(key); });
            if (state.pages.length > pages) {
                let box = null;
                state.walk(view => { if (view.kind === "input") box = view; });
                const boxId = box && box.props.accessibilityId.slice("bettercord-input:".length);
                if (box && boxId !== "search") {
                    const mark = JSON.stringify(outbox());
                    for (const text of box.props.keyboard === "number" ? ["1", "3", "7", "12", "24", "60", "0"] : ["#123456 test", "3"]) {
                        state.type(boxId, text); if (!state.byId("bettercord:Save")) break; state.press("bettercord:Save"); await settle(3);
                        if (JSON.stringify(outbox()) !== mark || state.pages.length === pages) break;
                    }
                    Object.keys(outbox()).forEach(key => { if (JSON.stringify(outbox()[key]) !== JSON.stringify(JSON.parse(mark)[key])) changed.add(key); });
                } else await walk(depth + 1);
                while (state.pages.length > pages) { const page = state.pages[state.pages.length - 1]; state.pages.pop(); page.onClose && page.onClose(); }
                await settle(3);
            }
        }
    }
    await walk(0);
    console.log("@" + JSON.stringify({pages:seen.size, changed:Array.from(changed)}));
    if (state.warnings.length) console.log(Array.from(new Set(state.warnings)).slice(0, 20).join("\n"));
    assert.equal(state.warnings.length, 0, "no warnings");
    process.exit(0);
})().catch(err => { console.error(err); process.exit(1); });
