package app.combined.client;
import java.util.*; import java.nio.*; import org.json.*;
final class Trace_ {
    static final ArrayDeque<String> all = new ArrayDeque<>(); static volatile Set<Integer> on = new HashSet<>();
    static synchronized void see(byte[] f) {
        if (on.isEmpty() || f == null || f.length < 16 || f[0] < 1 || f[0] > 4) return;
        ByteBuffer b = ByteBuffer.wrap(f).order(ByteOrder.LITTLE_ENDIAN); int mod = b.getShort(2) & 0xffff, m = b.getShort(4) & 0xffff, n = b.getInt(12);
        if (!on.contains(mod)) return;
        String s; try { s = String.valueOf(Record.read(f, 16, n)); if (!Arrays.equals(Record.write(Record.read(f, 16, n)), Arrays.copyOfRange(f, 16, 16 + n))) s = "NOT-SAME " + s; } catch (Throwable t) { s = "?" + t; }
        int rest = f.length - 16 - n; String body = rest > 0 ? new String(f, 16 + n, Math.min(rest, 600), java.nio.charset.StandardCharsets.UTF_8) : "";
        all.add(System.currentTimeMillis() % 1000000 + " k" + f[0] + " " + m + " " + s.substring(0, Math.min(900, s.length())) + " +" + rest + " " + body); while (all.size() > 300) all.poll();
    }
    static synchronized JSONObject take(JSONObject a) throws JSONException { if (a.has("on")) { Set<Integer> s = new HashSet<>(); JSONArray l = a.getJSONArray("on"); for (int i = 0; i < l.length(); i++) s.add(l.getInt(i)); on = s; } JSONObject o = new JSONObject().put("all", new JSONArray(all)); all.clear(); return o; }
}
