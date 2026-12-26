package app.combined.client;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.lang.ref.WeakReference;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;

/**
 * What Phoenix tells Discord's connection about you. Phoenix hands every such message to Java to send, through
 * GuestHost.invoke: 16 bytes of header, the call's arguments, then the message itself as JSON. A build of this project
 * passes each call through {@link #outgoing} first. What isn't one of the three messages below goes on untouched.
 *
 * The rules come from the plugin and stay on the phone: the first message of a start is sent before any plugin runs.
 */
public final class Gateway {
    private static final int HEADER = 16, CALL = 1;
    private static final int IDENTIFY = 2, PRESENCE = 3, VOICE = 4;
    /** Gone if the plugin doesn't confirm them after a start: it was turned off or removed. */
    private static final long CONFIRM_MS = 90_000;
    private static final byte[] OP = "\"op\":".getBytes(StandardCharsets.UTF_8);

    private static volatile JSONObject rules = new JSONObject();
    private static volatile JSONObject identify;
    private static volatile boolean confirmed;
    /** When the plugin first spoke, in milliseconds since the phone started. */
    static volatile long confirmedAt;
    private static volatile boolean hooked;
    private static WeakReference<Object> host;
    /** The start of the last call up to its message: where to send, for a message of our own. */
    private static byte[] address;
    private static JSONObject presence, voice;

    private Gateway() {}

    static void load(final Context context) {
        JSONObject saved = Store.read(context, "rules");
        if (saved == null || saved.length() == 0) return;
        take(saved);
        Phone.after(CONFIRM_MS, new Runnable() {
            @Override
            public void run() {
                if (!confirmed) set(context, new JSONObject());
            }
        });
    }

    static boolean seen() {
        return hooked;
    }

    static synchronized JSONObject lastVoice() {
        return voice;
    }

    static void set(Context context, JSONObject next) {
        JSONObject was = rules;
        if (!confirmed) confirmedAt = android.os.SystemClock.elapsedRealtime();
        confirmed = true;
        if (was.toString().equals(next.toString())) return;
        take(next);
        Store.write(context, "rules", next);
        if (!same(was, next, "presence")) again(PRESENCE);
        if (!same(was, next, "voice")) again(VOICE);
    }

    private static void take(JSONObject next) {
        rules = next;
        JSONObject device = next.optJSONObject("identify");
        identify = device != null && device.length() > 0 ? device : null;
        Calls.set(next.optJSONObject("calls"));
        Incoming.set(next.optJSONObject("files"));
        Incoming.setVoice(next.optJSONObject("voiceNote"));
    }

    private static boolean same(JSONObject a, JSONObject b, String key) {
        return String.valueOf(a.opt(key)).equals(String.valueOf(b.opt(key)));
    }

    /** Called at the start of every GuestHost.invoke. Must never throw, and must be quick. */
    public static byte[] outgoing(Object from, byte[] frame) {
        hooked = true;
        Picks.from(from);
        try {
            Trace_.see(frame);
            if (frame == null || frame.length < HEADER || frame[0] != CALL) return frame;
            int arguments = ByteBuffer.wrap(frame).order(ByteOrder.LITTLE_ENDIAN).getInt(12);
            int start = HEADER + arguments;
            if (arguments < 0 || start < 0 || start > frame.length) return frame;
            Incoming.outgoing(frame, arguments);
            byte[] call = Calls.change(frame, start, identify);
            if (call != null) return call;
            if (start + 12 > frame.length || frame[start] != '{' || !mentionsOp(frame, start)) return frame;
            byte[] changed = message(from, frame, start);
            return changed != null ? changed : frame;
        } catch (Throwable ignored) {
            return frame;
        }
    }

    /** Discord writes "op" first or last. */
    private static boolean mentionsOp(byte[] frame, int start) {
        return Bytes.find(frame, start, Math.min(frame.length, start + 24), OP) >= 0 || Bytes.find(frame, Math.max(start, frame.length - 24), frame.length, OP) >= 0;
    }

    private static synchronized byte[] message(Object from, byte[] frame, int start) throws JSONException {
        JSONObject message = new JSONObject(new String(frame, start, frame.length - start, StandardCharsets.UTF_8));
        JSONObject data = message.optJSONObject("d");
        if (data == null) return null;
        int op = message.optInt("op", -1);
        // Discord's voice servers number their messages differently, so each is also known by what it holds.
        if (op == IDENTIFY && data.has("token") && data.has("properties")) {
            remember(from, frame, start);
            JSONObject first = data.optJSONObject("presence");
            if (first != null) presence = copy(first);
            voice = null;
            boolean changed = first != null && presence(first);
            if (identify != null) {
                data.put("properties", properties(data.getJSONObject("properties"), identify));
                changed = true;
            }
            return changed ? build(frame, start, message) : null;
        }
        if (op == PRESENCE && data.has("status")) {
            remember(from, frame, start);
            presence = copy(data);
            return presence(data) ? build(frame, start, message) : null;
        }
        if (op == VOICE && data.has("self_mute") && data.has("channel_id")) {
            remember(from, frame, start);
            voice = copy(data);
            return voice(data) ? build(frame, start, message) : null;
        }
        return null;
    }

    private static void remember(Object from, byte[] frame, int start) {
        host = new WeakReference<>(from);
        address = new byte[start];
        System.arraycopy(frame, 0, address, 0, start);
    }

    private static JSONObject copy(JSONObject value) throws JSONException {
        return new JSONObject(value.toString());
    }

    /** The device to appear as. With "keep", only what it names stays of Discord's own; without it, everything does. */
    static JSONObject properties(JSONObject own, JSONObject rule) throws JSONException {
        JSONArray keep = rule.optJSONArray("keep");
        JSONObject result = keep == null ? copy(own) : new JSONObject(), set = rule.optJSONObject("set");
        if (keep != null) for (int i = 0; i < keep.length(); i++) if (own.has(keep.getString(i))) result.put(keep.getString(i), own.get(keep.getString(i)));
        if (set != null) for (Iterator<String> keys = set.keys(); keys.hasNext();) { String key = keys.next(); result.put(key, set.get(key)); }
        return result;
    }

    private static boolean presence(JSONObject data) throws JSONException {
        JSONObject rule = rules.optJSONObject("presence");
        if (rule == null) return false;
        boolean changed = false;
        // Idle that Discord set by itself comes with the time you were last active. The one you pick doesn't.
        double since = data.optDouble("since", 0);
        if (rule.has("idleMinutes") && "idle".equals(data.optString("status")) && since > 0) {
            int minutes = rule.getInt("idleMinutes");
            long left = minutes <= 0 ? Long.MAX_VALUE : (long) since + minutes * 60_000L - System.currentTimeMillis();
            if (left > 0) {
                data.put("status", rule.optString("status", "online"));
                data.put("since", 0);
                data.put("afk", false);
                changed = true;
                if (minutes > 0) sendIdleIn(left);
            }
        }
        JSONArray extra = rule.optJSONArray("activities");
        if (extra != null && extra.length() > 0 && shows(data, rule)) {
            JSONArray all = new JSONArray(), own = data.optJSONArray("activities");
            for (int i = 0; i < extra.length(); i++) all.put(extra.get(i));
            if (own != null) for (int i = 0; i < own.length(); i++) all.put(own.get(i));
            data.put("activities", all);
            changed = true;
        }
        return changed;
    }

    /** Whether the activity of the plugin's belongs next to what you are doing. */
    private static boolean shows(JSONObject data, JSONObject rule) throws JSONException {
        String status = data.optString("status");
        JSONArray only = rule.optJSONArray("only"), own = data.optJSONArray("activities");
        if ("invisible".equals(status) || only != null && only.length() > 0 && !only.toString().contains("\"" + status + "\"")) return false;
        // Discord's kind 4 is a custom status, which isn't doing anything.
        if (rule.optBoolean("yield") && own != null) for (int i = 0; i < own.length(); i++) if (own.getJSONObject(i).optInt("type", 4) != 4) return false;
        return true;
    }

    /** The status Discord last sent, as it meant it. */
    static synchronized String status() {
        return presence == null ? "" : presence.optString("status");
    }

    private static long idleTurn;

    /** Sends the idle that was held back once its time has come, if Discord hasn't said anything else since. */
    private static void sendIdleIn(long wait) {
        final long turn = ++idleTurn;
        Phone.after(Math.min(wait, 24 * 3_600_000L) + 500, new Runnable() {
            @Override
            public void run() {
                if (turn == idleTurn) again(PRESENCE);
            }
        });
    }

    private static boolean voice(JSONObject data) throws JSONException {
        JSONObject rule = rules.optJSONObject("voice");
        if (rule == null || data.isNull("channel_id")) return false;
        boolean changed = false;
        for (Iterator<String> keys = rule.keys(); keys.hasNext();) {
            String key = keys.next();
            if (!key.startsWith("self_")) continue;
            data.put(key, rule.get(key));
            changed = true;
        }
        return changed;
    }

    private static byte[] build(byte[] frame, int start, JSONObject message) {
        byte[] body = message.toString().getBytes(StandardCharsets.UTF_8);
        byte[] result = new byte[start + body.length];
        System.arraycopy(frame, 0, result, 0, start);
        System.arraycopy(body, 0, result, start, body.length);
        return result;
    }

    /** Tells Discord again what Phoenix said last, for new rules to show at once. */
    private static void again(int op) {
        Object to;
        byte[] call;
        synchronized (Gateway.class) {
            JSONObject last = op == PRESENCE ? presence : voice;
            to = host == null ? null : host.get();
            if (to == null || address == null || last == null || op == VOICE && last.isNull("channel_id")) return;
            try {
                call = build(address, address.length, new JSONObject().put("op", op).put("d", copy(last)));
            } catch (JSONException impossible) {
                return;
            }
        }
        try {
            to.getClass().getMethod("invoke", byte[].class).invoke(to, (Object) call);
        } catch (Exception gone) {
            android.util.Log.w("Combined", "couldn't send again: " + gone);
        }
    }
}
