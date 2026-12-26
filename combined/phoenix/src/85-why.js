// Why a feature stays in the classic client, in a line on its page.
const WHY = {};
const because = (text, ...keys) => keys.forEach(key => { WHY[key] = text; });
because("Discord only turns Krisp on in an app it signed itself, and a patched app never is.", "forceKrisp");
because("Not ported yet.", "noVoiceCancel");
