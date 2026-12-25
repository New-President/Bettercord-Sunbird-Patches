// ---- Start ----
Object.keys(features).forEach(sync);
after("language", loadLanguage());
phoenix.onUnload(() => Array.from(running.keys()).forEach(stop));
phoenix.log.info("Bettercord " + SPEC.version + ": " + Object.keys(features).length + " features here, " + running.size + " on");
