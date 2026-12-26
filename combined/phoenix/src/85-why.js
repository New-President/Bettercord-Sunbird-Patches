// Why a feature stays in the classic client, in a line on its page.
const WHY = {};
const because = (text, ...keys) => keys.forEach(key => { WHY[key] = text; });
because("Discord only turns Krisp on in an app it signed itself, and a patched app never is.", "forceKrisp");
because("JPEG EXIF stripping on upload needs the classic client's file pipeline.", "exifStrip");
because("Bettercord's EQ voice changer uses the classic client's native audio DSP hook.", "voiceChanger");
because("Biometric and Keyguard app lock needs the classic client's Activity lifecycle hook.", "bettercordLock");
