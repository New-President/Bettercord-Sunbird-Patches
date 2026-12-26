package app.combined.client;

import android.content.Context;
import android.net.Uri;
import android.os.Looper;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * What Android tells Phoenix: answers to its calls, and events. GuestHost builds each as one array of bytes (see
 * {@link Gateway}), and a build of this project passes it through {@link #frame} before Phoenix gets it. The rules name
 * the numbers of the Discord they were made for.
 */
public final class Incoming {
    private static final int EVENT = 3;
    private static volatile Context app;
    /** Requests of Phoenix's whose answer is to be changed, by their id. */
    private static final Map<Integer, JSONObject> answers = new ConcurrentHashMap<>();
    /** {"events": [numbers], "handle", "name", "mime", "size", "width", "height": numbers, "limit", "photos", "audio", "edit"} */
    private static volatile JSONObject picked;
    /** {"voiceEvent", "recordStop", "releaseFile", "recordingId", "file", "durationSecs", "cancel", "waveform": numbers} */
    private static volatile JSONObject voice;
    private static final Map<String, VoiceRec> recordings = new ConcurrentHashMap<>();
    private static volatile long lastCancelledAt;

    private static final class VoiceRec {
        final String path, waveform;
        final double duration;
        VoiceRec(String path, double duration, String waveform) { this.path = path; this.duration = duration; this.waveform = waveform; }
    }

    private Incoming() {}

    static void load(Context context) {
        app = context;
    }

    static void set(JSONObject files) {
        picked = files;
    }

    static void setVoice(JSONObject rule) {
        voice = rule != null && rule.length() > 0 ? rule : null;
        if (voice == null) recordings.clear();
    }

    /** Tracks voice-note stop/cancel and copies a released recording before Phoenix deletes it. */
    static void outgoing(byte[] frame, int arguments) {
        JSONObject rule = voice;
        if (rule == null) return;
        try {
            int method = ByteBuffer.wrap(frame).order(ByteOrder.LITTLE_ENDIAN).getShort(4) & 0xffff;
            int stop = rule.optInt("recordStop", -1), release = rule.optInt("releaseFile", -1);
            if (method != stop && method != release) return;
            Object read = Record.read(frame, 16, arguments);
            if (!(read instanceof Record.Fields)) return;
            Record.Fields fields = (Record.Fields) read;
            if (method == stop) {
                if (Boolean.TRUE.equals(fields.get(rule.optInt("cancel", -1)))) lastCancelledAt = System.currentTimeMillis();
                return;
            }
            String file = stripFile(fields.get(rule.optInt("file", -1)));
            Object rid = fields.get(rule.optInt("recordingId", -1));
            VoiceRec rec = file != null ? recordings.remove(file) : null;
            if (rec == null && rid != null) rec = recordings.remove("id:" + rid);
            if (rec != null && rid != null) recordings.remove("id:" + rid);
            String path = rec != null ? rec.path : file;
            if (path == null || path.isEmpty()) return;
            File source = new File(path);
            if (!source.isFile() || source.length() <= 0 || app == null) return;
            File saved = copyVoice(app, source);
            boolean explicitCancel = System.currentTimeMillis() - lastCancelledAt < 5_000L;
            Happened.say("voiceCancelled", new JSONObject()
                .put("file", saved.getName())
                .put("size", saved.length())
                .put("duration", rec != null ? rec.duration : 1.0)
                .put("waveform", rec != null ? rec.waveform : "")
                .put("cancelled", explicitCancel));
        } catch (Throwable ignored) {}
    }

    private static String stripFile(Object raw) {
        if (!(raw instanceof String)) return null;
        String s = (String) raw;
        return s.startsWith("file://") ? s.substring(7) : s;
    }

    private static File copyVoice(Context context, File source) throws IOException {
        File folder = new File(context.getCacheDir(), "bettercord-files");
        if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("No room for files");
        File out = new File(folder, "voice-" + System.currentTimeMillis() + ".ogg");
        byte[] buf = new byte[16_384];
        try (FileInputStream in = new FileInputStream(source); FileOutputStream to = new FileOutputStream(out)) {
            for (int n; (n = in.read(buf)) > 0;) to.write(buf, 0, n);
        }
        return out;
    }

    private static void seeVoiceEvent(byte[] frame, int arguments, JSONObject rule) {
        Object read = Record.read(frame, 16, arguments);
        if (!(read instanceof Record.Fields)) return;
        Record.Fields fields = (Record.Fields) read;
        String path = stripFile(fields.get(rule.optInt("file", -1)));
        if (path == null || path.isEmpty()) return;
        Object durObj = fields.get(rule.optInt("durationSecs", -1));
        double dur = durObj instanceof Number ? ((Number) durObj).doubleValue() : 1.0;
        Object waveObj = fields.get(rule.optInt("waveform", -1));
        String wave = "";
        if (waveObj instanceof String) {
            wave = (String) waveObj;
        } else if (waveObj instanceof List) {
            List<?> list = (List<?>) waveObj;
            byte[] bytes = new byte[Math.min(list.size(), 256)];
            for (int i = 0; i < bytes.length; i++) if (list.get(i) instanceof Number) bytes[i] = (byte) ((Number) list.get(i)).intValue();
            wave = Base64.encodeToString(bytes, Base64.NO_WRAP);
        }
        VoiceRec rec = new VoiceRec(path, dur, wave);
        if (recordings.size() > 20) recordings.clear();
        recordings.put(path, rec);
        Object rid = fields.get(rule.optInt("recordingId", -1));
        if (rid != null) recordings.put("id:" + rid, rec);
    }

    /** {"event", "id", "status": numbers, "product": what to say, or "empty": true} */
    static void expect(int request, JSONObject how) {
        if (answers.size() < 64) answers.put(request, how);
    }

    /** Must never throw, and must be quick for everything that isn't changed. */
    public static byte[] frame(byte[] frame) {
        try {
            Trace_.see(frame);
            if (frame == null || frame.length < 16 || frame[0] != EVENT) return frame;
            JSONObject files = picked, voiceRule = voice;
            if (answers.isEmpty() && files == null && voiceRule == null) return frame;
            ByteBuffer head = ByteBuffer.wrap(frame).order(ByteOrder.LITTLE_ENDIAN);
            int event = head.getShort(4) & 0xffff, arguments = head.getInt(12);
            if (voiceRule != null && event == voiceRule.optInt("voiceEvent", -1)) seeVoiceEvent(frame, arguments, voiceRule);
            if (!answers.isEmpty()) for (JSONObject how : answers.values()) if (how.getInt("event") == event) return answer(frame, arguments);
            if (files != null && names(files.getJSONArray("events"), event)) return files(frame, arguments, files);
            return frame;
        } catch (Throwable unknown) {
            android.util.Log.w("Combined", "left as it is: " + unknown);
            return frame;
        }
    }

    private static boolean names(JSONArray events, int event) {
        for (int i = 0; i < events.length(); i++) if (events.optInt(i) == event) return true;
        return false;
    }

    private static byte[] answer(byte[] frame, int arguments) throws JSONException {
        Record.Fields fields = (Record.Fields) Record.read(frame, 16, arguments);
        for (Map.Entry<Integer, JSONObject> asked : answers.entrySet()) {
            JSONObject how = asked.getValue();
            Object id = fields.get(how.getInt("id"));
            if (!(id instanceof Number) || ((Number) id).intValue() != asked.getKey()) continue;
            answers.remove(asked.getKey());
            Object status = fields.get(how.getInt("status"));
            if (!(status instanceof Number) || ((Number) status).intValue() != 200) return frame;
            byte[] body;
            if (how.optBoolean("empty")) {
                fields.put(how.getInt("status"), 204);
                body = new byte[0];
            } else {
                JSONObject said = new JSONObject(new String(frame, 16 + arguments, frame.length - 16 - arguments, StandardCharsets.UTF_8));
                if (!said.has("product")) return frame;
                body = said.put("product", how.getString("product")).toString().getBytes(StandardCharsets.UTF_8);
            }
            return build(frame, Record.write(fields), body);
        }
        return frame;
    }

    static byte[] build(byte[] frame, byte[] arguments, byte[] body) {
        byte[] result = new byte[16 + arguments.length + body.length];
        System.arraycopy(frame, 0, result, 0, 12);
        ByteBuffer.wrap(result).order(ByteOrder.LITTLE_ENDIAN).putInt(12, arguments.length);
        System.arraycopy(arguments, 0, result, 16, arguments.length);
        System.arraycopy(body, 0, result, 16 + arguments.length, body.length);
        return result;
    }

    // ---- Files you picked ----

    /** Phoenix hears of them on a thread of the picker's own, so it can wait here until they are ready. */
    private static byte[] files(byte[] frame, int arguments, JSONObject how) throws JSONException {
        if (Looper.myLooper() == Looper.getMainLooper() || Thread.currentThread().getName().startsWith("wasm")) return frame;
        Object read = Record.read(frame, 16, arguments);
        boolean changed = false;
        for (Object value : ((Record.Fields) read).values()) {
            if (!(value instanceof List)) continue;
            List<?> files = (List<?>) value;
            for (Object file : files) if (file instanceof Record.Fields && file((Record.Fields) file, how, files.size() == 1)) changed = true;
        }
        return changed ? build(frame, Record.write(read), new byte[0]) : frame;
    }

    private static boolean file(Record.Fields file, JSONObject how, boolean only) throws JSONException {
        Object handle = file.get(how.getInt("handle")), type = file.get(how.getInt("mime")), size = file.get(how.getInt("size"));
        if (!(handle instanceof String) || !(type instanceof String) || !(size instanceof Number)) return false;
        boolean picture = ((String) type).startsWith("image/") && !"image/gif".equals(type), sound = ((String) type).startsWith("audio/");
        long limit = how.optLong("limit"), bytes = ((Number) size).longValue();
        boolean large = limit > 0 && bytes > limit && (picture ? how.optBoolean("photos") : sound && how.optBoolean("audio")), edit = picture && only && how.optBoolean("edit");
        if (!large && !edit) return false;
        Map<Object, Object> open = opened(handle);
        Object from = open == null ? null : open.get(handle);
        if (!(from instanceof Uri)) return false;
        Uri uri = (Uri) from;
        String kind = (String) type, extension = null;
        try {
            if (edit) {
                JSONObject said = Classic.edit(uri.toString(), true);
                if ("edited".equals(said.optString("status"))) {
                    uri = Uri.parse(said.getString("uri"));
                    kind = said.getString("mimeType");
                    extension = kind.endsWith("png") ? "png" : "jpg";
                    bytes = new File(uri.getPath()).length();
                    large = limit > 0 && bytes > limit && how.optBoolean("photos");
                }
            }
            if (large) {
                Happened.say("shrinking", null);
                JSONObject said = Classic.shrink(app, uri.toString(), picture ? "image" : "audio", limit);
                if (said.optBoolean("changed", true) && said.has("uri")) {
                    uri = Uri.parse(said.getString("uri"));
                    kind = said.getString("mimeType");
                    extension = said.getString("extension");
                    Happened.say("shrunk", new JSONObject().put("from", bytes).put("to", said.getLong("size")));
                    bytes = said.getLong("size");
                }
            }
        } catch (Exception refused) {
            Happened.say("refused", new JSONObject().put("why", String.valueOf(refused.getMessage())));
        }
        if (extension == null) return false;
        open.put(handle, uri);
        Object name = file.get(how.getInt("name"));
        file.put(how.getInt("name"), String.valueOf(name).replaceAll("\\.[^.]*$", "") + "." + extension);
        file.put(how.getInt("mime"), kind);
        file.put(how.getInt("size"), bytes);
        if (picture) {
            android.graphics.BitmapFactory.Options about = new android.graphics.BitmapFactory.Options();
            about.inJustDecodeBounds = true;
            android.graphics.BitmapFactory.decodeFile(uri.getPath(), about);
            if (about.outWidth > 0) { file.put(how.getInt("width"), about.outWidth); file.put(how.getInt("height"), about.outHeight); }
        }
        return true;
    }

    /** Where Phoenix keeps which file a name like picked://p1 stands for. Its class is whichever holds a map with that name. */
    @SuppressWarnings("unchecked")
    private static Map<Object, Object> opened(Object handle) {
        for (Class<?> type : Picks.owners()) {
            for (Field field : type.getDeclaredFields()) {
                if (!Modifier.isStatic(field.getModifiers()) || !Map.class.isAssignableFrom(field.getType())) continue;
                try {
                    field.setAccessible(true);
                    Object map = field.get(null);
                    if (map != null && ((Map<?, ?>) map).get(handle) instanceof Uri) return (Map<Object, Object>) map;
                } catch (IllegalAccessException | RuntimeException other) {
                    continue;
                }
            }
        }
        return null;
    }
}
