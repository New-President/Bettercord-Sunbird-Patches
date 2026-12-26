package app.combined.client;

import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

/**
 * Rules for Phoenix's calls to Android, by the number of the call. The plugin knows the numbers of the Discord it runs in:
 * `{"256": [{"when": {"394": "user_join"}, "scale": {"516": 0.5}}]}` plays one sound at half its volume.
 */
final class Calls {
    /** On a request with a mark in its body where the kept file belongs. */
    static final String FILE = "x-combined-file";
    private static final byte[] MARK = FILE.getBytes(StandardCharsets.UTF_8), HERE = "[[combined-file]]".getBytes(StandardCharsets.UTF_8);
    /** The picture the plugin asked for last, for its next request. */
    static volatile byte[] kept;
    private static final String DEVICE = "x-super-properties";
    private static volatile Map<Integer, JSONArray> rules = Collections.emptyMap();

    private Calls() {}

    static void set(JSONObject all) {
        Map<Integer, JSONArray> next = new HashMap<>();
        if (all != null) for (Iterator<String> names = all.keys(); names.hasNext();) {
            String name = names.next();
            JSONArray list = all.optJSONArray(name);
            if (list != null && list.length() > 0) next.put(Integer.parseInt(name), list);
        }
        rules = next;
    }

    /** The call as it should go out, or null if nothing changes. */
    static byte[] change(byte[] frame, int start, JSONObject identify) throws JSONException {
        JSONArray list = rules.get(ByteBuffer.wrap(frame).order(ByteOrder.LITTLE_ENDIAN).getShort(4) & 0xffff);
        if (list == null) return null;
        byte[] body = null;
        Object read = null;
        boolean changed = false;
        for (int i = 0; i < list.length(); i++) {
            JSONObject rule = list.getJSONObject(i);
            boolean request = rule.optBoolean("decode");
            // Requests are many and rarely need a change.
            if (request && identify == null && Bytes.find(frame, 16, start, MARK) < 0) continue;
            if (read == null) read = Record.read(frame, 16, start - 16);
            if (!(read instanceof Record.Fields)) return null;
            Record.Fields fields = (Record.Fields) read;
            if (request) {
                List<Object> headers = headersOf(fields);
                if (headers == null) continue;
                if (take(headers, FILE)) {
                    body = withFile(frame, start);
                    changed = true;
                }
                if (identify != null && device(headers, identify)) changed = true;
                continue;
            }
            if (!fits(fields, rule.optJSONObject("when"))) continue;
            JSONObject answer = rule.optJSONObject("answer");
            if (answer != null && fields.get(answer.getInt("id")) instanceof Number) Incoming.expect(((Number) fields.get(answer.getInt("id"))).intValue(), answer);
            JSONObject set = rule.optJSONObject("set"), scale = rule.optJSONObject("scale");
            if (set != null) for (Iterator<String> names = set.keys(); names.hasNext();) {
                String name = names.next();
                fields.put(Integer.parseInt(name), set.isNull(name) ? null : set.get(name));
                changed = true;
            }
            if (scale != null) for (Iterator<String> names = scale.keys(); names.hasNext();) {
                String name = names.next();
                Object was = fields.get(Integer.parseInt(name));
                if (was instanceof Number) { fields.put(Integer.parseInt(name), ((Number) was).doubleValue() * scale.getDouble(name)); changed = true; }
            }
        }
        if (!changed) return null;
        byte[] arguments = Record.write(read);
        int rest = body != null ? body.length : frame.length - start;
        byte[] result = new byte[16 + arguments.length + rest];
        System.arraycopy(frame, 0, result, 0, 12);
        ByteBuffer.wrap(result).order(ByteOrder.LITTLE_ENDIAN).putInt(12, arguments.length);
        System.arraycopy(arguments, 0, result, 16, arguments.length);
        System.arraycopy(body != null ? body : frame, body != null ? 0 : start, result, 16 + arguments.length, rest);
        return result;
    }

    /** The body with the kept file in place of the mark. */
    private static byte[] withFile(byte[] frame, int start) {
        byte[] file = kept;
        int at = Bytes.find(frame, start, frame.length, HERE);
        if (file == null || at < 0) return null;
        kept = null;
        byte[] body = new byte[frame.length - start - HERE.length + file.length];
        System.arraycopy(frame, start, body, 0, at - start);
        System.arraycopy(file, 0, body, at - start, file.length);
        System.arraycopy(frame, at + HERE.length, body, at - start + file.length, frame.length - at - HERE.length);
        return body;
    }

    private static boolean fits(Record.Fields fields, JSONObject when) throws JSONException {
        if (when != null) for (Iterator<String> names = when.keys(); names.hasNext();) {
            String name = names.next();
            String wanted = String.valueOf(when.get(name)), is = String.valueOf(fields.get(Integer.parseInt(name)));
            if (wanted.endsWith("*") ? !is.startsWith(wanted.substring(0, wanted.length() - 1)) : !is.equals(wanted)) return false;
        }
        return true;
    }

    /** A request's headers: the one field that is a list of names and values. */
    @SuppressWarnings("unchecked")
    private static List<Object> headersOf(Record.Fields fields) {
        for (Object value : fields.values()) {
            if (!(value instanceof List) || ((List<?>) value).isEmpty()) continue;
            Object first = ((List<?>) value).get(0);
            if (first instanceof List && ((List<?>) first).size() == 2 && ((List<?>) first).get(0) instanceof String) return (List<Object>) value;
        }
        return null;
    }

    private static boolean take(List<Object> headers, String name) {
        for (int i = 0; i < headers.size(); i++) if (name.equalsIgnoreCase(String.valueOf(((List<?>) headers.get(i)).get(0)))) { headers.remove(i); return true; }
        return false;
    }

    /** The device every request names is the one Discord's connection was told about. */
    @SuppressWarnings("unchecked")
    private static boolean device(List<Object> headers, JSONObject identify) {
        for (Object header : headers) {
            List<Object> pair = (List<Object>) header;
            if (!DEVICE.equalsIgnoreCase(String.valueOf(pair.get(0)))) continue;
            try {
                JSONObject own = new JSONObject(new String(Base64.decode(String.valueOf(pair.get(1)), Base64.DEFAULT), StandardCharsets.UTF_8));
                pair.set(1, Base64.encodeToString(Gateway.properties(own, identify).toString().getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP));
                return true;
            } catch (JSONException | IllegalArgumentException unknown) {
                return false;
            }
        }
        return false;
    }
}
