package app.combined.client;

import android.content.Context;
import android.net.Uri;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Tests Record, Bytes, Calls (including file insertion), Gateway, Incoming, and Bridge. */
public final class BridgeTest {
    public static final Map<Object, Object> FAKE_PICKS = new HashMap<>();

    public static final class FakeHost {
        final List<byte[]> sent = new ArrayList<>();
        public byte[] invoke(byte[] frame) {
            byte[] out = Gateway.outgoing(this, frame);
            sent.add(out);
            return out;
        }
    }

    private static void check(boolean ok, String msg) {
        if (!ok) throw new AssertionError(msg);
    }

    private static byte[] makeFrame(int kind, int module, int method, int id, byte[] args, byte[] body) {
        byte[] out = new byte[16 + args.length + body.length];
        ByteBuffer buf = ByteBuffer.wrap(out).order(ByteOrder.LITTLE_ENDIAN);
        buf.put(0, (byte) kind);
        buf.putShort(2, (short) module);
        buf.putShort(4, (short) method);
        buf.putInt(8, id);
        buf.putInt(12, args.length);
        System.arraycopy(args, 0, out, 16, args.length);
        System.arraycopy(body, 0, out, 16 + args.length, body.length);
        return out;
    }

    private static void testRecordAndBytes() {
        Record.Fields f = new Record.Fields();
        f.put(1, null);
        f.put(2, false);
        f.put(3, true);
        f.put(4, 42);
        f.put(5, 9876543210L);
        f.put(6, 0.75);
        f.put(7, "hello \u65e5");
        f.put(8, Arrays.asList("a", 1));
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("k", "v");
        f.put(9, m);
        byte[] raw = Record.write(f);
        Record.Fields back = (Record.Fields) Record.read(raw, 0, raw.length);
        check(back.get(1) == null && Boolean.FALSE.equals(back.get(2)) && Boolean.TRUE.equals(back.get(3)), "booleans/null");
        check(Integer.valueOf(42).equals(back.get(4)) && Long.valueOf(9876543210L).equals(back.get(5)), "numbers");
        check(Double.valueOf(0.75).equals(back.get(6)) && "hello \u65e5".equals(back.get(7)), "double/string");
        check(((List<?>) back.get(8)).size() == 2 && "v".equals(((Map<?, ?>) back.get(9)).get("k")), "list/map");

        byte[] hay = "abcdef".getBytes(StandardCharsets.UTF_8);
        check(Bytes.find(hay, 0, hay.length, "ab".getBytes(StandardCharsets.UTF_8)) == 0, "find start");
        check(Bytes.find(hay, 0, hay.length, "cd".getBytes(StandardCharsets.UTF_8)) == 2, "find mid");
        check(Bytes.find(hay, 0, hay.length, "ef".getBytes(StandardCharsets.UTF_8)) == 4, "find end");
        check(Bytes.find(hay, 0, hay.length, "zz".getBytes(StandardCharsets.UTF_8)) == -1, "find miss");
    }

    private static void testCallsAndFileInsertion() throws Exception {
        JSONObject rules = new JSONObject()
            .put("256", new JSONArray().put(new JSONObject()
                .put("when", new JSONObject().put("394", "user_*"))
                .put("scale", new JSONObject().put("516", 0.5))
                .put("set", new JSONObject().put("517", "muted"))))
            .put("300", new JSONArray().put(new JSONObject().put("decode", true)));
        Calls.set(rules);

        // Scale & set on matching call
        Record.Fields sound = new Record.Fields();
        sound.put(394, "user_join");
        sound.put(516, 1.0);
        byte[] f = makeFrame(1, 10, 256, 1, Record.write(sound), new byte[0]);
        byte[] out = Calls.change(f, 16 + Record.write(sound).length, null);
        check(out != null, "sound rule matched");
        int argLen = ByteBuffer.wrap(out).order(ByteOrder.LITTLE_ENDIAN).getInt(12);
        Record.Fields back = (Record.Fields) Record.read(out, 16, argLen);
        check(Double.valueOf(0.5).equals(back.get(516)) && "muted".equals(back.get(517)), "scaled and set");

        // File insertion + x-super-properties rewrite
        byte[] png = new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A};
        Calls.kept = png;
        List<Object> headers = new ArrayList<>();
        headers.add(new ArrayList<>(Arrays.asList("x-combined-file", "1")));
        String sp = Base64.encodeToString("{\"os\":\"Android\",\"browser\":\"Discord Android\",\"client_version\":\"359\"}".getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
        headers.add(new ArrayList<>(Arrays.asList("x-super-properties", sp)));
        Record.Fields req = new Record.Fields();
        req.put(10, headers);
        byte[] args = Record.write(req);
        byte[] body = "BEFORE[[combined-file]]AFTER".getBytes(StandardCharsets.UTF_8);
        byte[] reqFrame = makeFrame(1, 11, 300, 2, args, body);
        JSONObject idRule = new JSONObject().put("keep", new JSONArray().put("client_version")).put("set", new JSONObject().put("os", "Windows").put("browser", "Discord Client"));
        byte[] reqOut = Calls.change(reqFrame, 16 + args.length, idRule);
        check(reqOut != null && Calls.kept == null, "file inserted and kept cleared");
        int outArgLen = ByteBuffer.wrap(reqOut).order(ByteOrder.LITTLE_ENDIAN).getInt(12);
        Record.Fields reqBack = (Record.Fields) Record.read(reqOut, 16, outArgLen);
        List<?> hBack = (List<?>) reqBack.get(10);
        check(hBack.size() == 1, "x-combined-file header stripped");
        String spAfter = new String(Base64.decode((String) ((List<?>) hBack.get(0)).get(1), Base64.DEFAULT), StandardCharsets.UTF_8);
        JSONObject spJson = new JSONObject(spAfter);
        check("Windows".equals(spJson.getString("os")) && "359".equals(spJson.getString("client_version")), "x-super-properties rewritten");
        byte[] bodyOut = Arrays.copyOfRange(reqOut, 16 + outArgLen, reqOut.length);
        check(Bytes.find(bodyOut, 0, bodyOut.length, png) == 6 && bodyOut.length == 6 + png.length + 5, "binary file spliced");
    }

    private static void testGateway() throws Exception {
        Context ctx = new Context();
        FakeHost host = new FakeHost();
        JSONObject rules = new JSONObject()
            .put("identify", new JSONObject().put("set", new JSONObject().put("browser", "Discord Client")))
            .put("presence", new JSONObject()
                .put("idleMinutes", 15)
                .put("status", "online")
                .put("activities", new JSONArray().put(new JSONObject().put("name", "MyGame").put("type", 0))))
            .put("voice", new JSONObject().put("self_deaf", true));
        Gateway.set(ctx, rules);

        // OP 2 IDENTIFY
        String idJson = new JSONObject().put("op", 2).put("d", new JSONObject()
            .put("token", "t")
            .put("properties", new JSONObject().put("os", "Android").put("browser", "Discord Android"))
            .put("presence", new JSONObject().put("status", "online").put("activities", new JSONArray()))).toString();
        byte[] idOut = Gateway.outgoing(host, makeFrame(1, 1, 2, 1, new byte[0], idJson.getBytes(StandardCharsets.UTF_8)));
        JSONObject idParsed = new JSONObject(new String(idOut, 16, idOut.length - 16, StandardCharsets.UTF_8)).getJSONObject("d");
        check("Discord Client".equals(idParsed.getJSONObject("properties").getString("browser")), "identify browser");
        check("MyGame".equals(idParsed.getJSONObject("presence").getJSONArray("activities").getJSONObject(0).getString("name")), "identify rpc");

        // OP 3 PRESENCE (idle held back)
        String presJson = new JSONObject().put("op", 3).put("d", new JSONObject()
            .put("status", "idle").put("since", System.currentTimeMillis() - 60_000).put("afk", true).put("activities", new JSONArray())).toString();
        byte[] presOut = Gateway.outgoing(host, makeFrame(1, 1, 2, 2, new byte[0], presJson.getBytes(StandardCharsets.UTF_8)));
        JSONObject presParsed = new JSONObject(new String(presOut, 16, presOut.length - 16, StandardCharsets.UTF_8)).getJSONObject("d");
        check("online".equals(presParsed.getString("status")) && !presParsed.getBoolean("afk"), "idle suppressed");
        check(!Phone.scheduled.isEmpty(), "idle timer scheduled");

        // OP 4 VOICE (fake deafen)
        String voiceJson = new JSONObject().put("op", 4).put("d", new JSONObject()
            .put("guild_id", "1").put("channel_id", "2").put("self_mute", true).put("self_deaf", false)).toString();
        byte[] voiceOut = Gateway.outgoing(host, makeFrame(1, 1, 2, 3, new byte[0], voiceJson.getBytes(StandardCharsets.UTF_8)));
        JSONObject voiceParsed = new JSONObject(new String(voiceOut, 16, voiceOut.length - 16, StandardCharsets.UTF_8)).getJSONObject("d");
        check(voiceParsed.getBoolean("self_deaf"), "fake deafen applied");
        check("2".equals(Gateway.lastVoice().getString("channel_id")), "lastVoice tracked");

        // Changing voice rule triggers again(VOICE) on remembered host
        int before = host.sent.size();
        Gateway.set(ctx, new JSONObject(rules.toString()).put("voice", JSONObject.NULL));
        check(host.sent.size() == before + 1, "again(VOICE) re-sent");
    }

    private static void testIncoming() throws Exception {
        // Spotify product rewrite
        Incoming.expect(77, new JSONObject().put("event", 500).put("id", 1).put("status", 2).put("product", "premium"));
        Record.Fields sp = new Record.Fields();
        sp.put(1, 77); sp.put(2, 200);
        byte[] spFrame = makeFrame(3, 1, 500, 0, Record.write(sp), "{\"product\":\"free\"}".getBytes(StandardCharsets.UTF_8));
        byte[] spOut = Incoming.frame(spFrame);
        int spArg = ByteBuffer.wrap(spOut).order(ByteOrder.LITTLE_ENDIAN).getInt(12);
        JSONObject spBody = new JSONObject(new String(spOut, 16 + spArg, spOut.length - 16 - spArg, StandardCharsets.UTF_8));
        check("premium".equals(spBody.getString("product")), "spotify premium rewrite");

        // Spotify repeat 204 empty rewrite
        Incoming.expect(78, new JSONObject().put("event", 500).put("id", 1).put("status", 2).put("empty", true));
        Record.Fields rep = new Record.Fields();
        rep.put(1, 78); rep.put(2, 200);
        byte[] repOut = Incoming.frame(makeFrame(3, 1, 500, 0, Record.write(rep), "{\"error\":1}".getBytes(StandardCharsets.UTF_8)));
        int repArg = ByteBuffer.wrap(repOut).order(ByteOrder.LITTLE_ENDIAN).getInt(12);
        Record.Fields repBack = (Record.Fields) Record.read(repOut, 16, repArg);
        check(Integer.valueOf(204).equals(repBack.get(2)) && repOut.length == 16 + repArg, "spotify 204 empty");

        // Picked file shrink
        Picks.list.add(BridgeTest.class);
        FAKE_PICKS.put("picked://p1", Uri.parse("file:///tmp/big.png"));
        Classic.shrinkResult = new JSONObject().put("changed", true).put("uri", "file:///tmp/small.jpg").put("mimeType", "image/jpeg").put("extension", "jpg").put("size", 500_000L);
        Incoming.set(new JSONObject().put("events", new JSONArray().put(600)).put("handle", 1).put("name", 2).put("mime", 3).put("size", 4).put("width", 5).put("height", 6).put("limit", 1_000_000L).put("photos", true));
        Record.Fields item = new Record.Fields();
        item.put(1, "picked://p1"); item.put(2, "big.png"); item.put(3, "image/png"); item.put(4, 5_000_000L); item.put(5, 2000); item.put(6, 1500);
        Record.Fields ev = new Record.Fields();
        ev.put(9, Collections.singletonList(item));
        byte[] picOut = Incoming.frame(makeFrame(3, 2, 600, 0, Record.write(ev), new byte[0]));
        int picArg = ByteBuffer.wrap(picOut).order(ByteOrder.LITTLE_ENDIAN).getInt(12);
        Record.Fields evBack = (Record.Fields) Record.read(picOut, 16, picArg);
        Record.Fields itemBack = (Record.Fields) ((List<?>) evBack.get(9)).get(0);
        check("big.jpg".equals(itemBack.get(2)) && "image/jpeg".equals(itemBack.get(3)) && Long.valueOf(500_000L).equals(itemBack.get(4)), "picked file rewritten");
        check(Integer.valueOf(640).equals(itemBack.get(5)) && "file:///tmp/small.jpg".equals(FAKE_PICKS.get("picked://p1").toString()), "dims and map updated");
        JSONArray news = Happened.wait(0).getJSONArray("all");
        check(news.length() >= 2 && "shrunk".equals(news.getJSONObject(news.length() - 1).getString("what")), "Happened news emitted");

        // Voice note cancel rescue
        java.nio.file.Path tmp = java.nio.file.Files.createTempDirectory("bc-voice-test");
        java.nio.file.Path recFile = tmp.resolve("recording-0.ogg");
        java.nio.file.Files.write(recFile, new byte[]{0x4F, 0x67, 0x67, 0x53, 1, 2, 3, 4});
        Incoming.load(new Context(tmp.toFile()));
        Incoming.setVoice(new JSONObject().put("voiceEvent", 376).put("recordStop", 264).put("releaseFile", 265)
            .put("recordingId", 935).put("file", 427).put("durationSecs", 941).put("cancel", 939).put("waveform", 2563));
        Record.Fields ve = new Record.Fields();
        ve.put(935, "rec-1"); ve.put(427, recFile.toString()); ve.put(941, 3.5); ve.put(2563, "AQID");
        Incoming.frame(makeFrame(3, 61, 376, 0, Record.write(ve), new byte[0]));
        Record.Fields stop = new Record.Fields();
        stop.put(939, true);
        Incoming.outgoing(makeFrame(1, 61, 264, 1, Record.write(stop), new byte[0]), Record.write(stop).length);
        Record.Fields rel = new Record.Fields();
        rel.put(427, recFile.toString());
        Incoming.outgoing(makeFrame(1, 61, 265, 2, Record.write(rel), new byte[0]), Record.write(rel).length);
        JSONArray vNews = Happened.wait(0).getJSONArray("all");
        check(vNews.length() >= 1 && "voiceCancelled".equals(vNews.getJSONObject(0).getString("what")), "voiceCancelled emitted");
        JSONObject vc = vNews.getJSONObject(0);
        check(vc.getBoolean("cancelled") && vc.getLong("size") == 8 && Math.abs(vc.getDouble("duration") - 3.5) < 0.01 && "AQID".equals(vc.getString("waveform")), "voiceCancelled fields");
        check(java.nio.file.Files.isRegularFile(tmp.resolve("bettercord-files").resolve(vc.getString("file"))), "voice file copied to cache");
    }

    private static void testBridge() throws Exception {
        Bridge.install(new Context());
        HttpURLConnection ok = (HttpURLConnection) new URL("http://bettercord.invalid/ping").openConnection();
        ok.setDoOutput(true);
        try (OutputStream o = ok.getOutputStream()) { o.write("{\"n\":1}".getBytes(StandardCharsets.UTF_8)); }
        check(ok.getResponseCode() == 200, "bridge 200");
        try (InputStream i = ok.getInputStream()) {
            JSONObject got = new JSONObject(new String(i.readAllBytes(), StandardCharsets.UTF_8));
            check("ping".equals(got.getString("echo")) && got.getJSONObject("body").getInt("n") == 1, "bridge echo");
        }

        Commands.handler = (cmd, body) -> { throw new IllegalStateException("boom"); };
        HttpURLConnection err = (HttpURLConnection) new URL("http://bettercord.invalid/fail").openConnection();
        check(err.getResponseCode() == 500, "bridge 500");
        try (InputStream e = err.getErrorStream()) {
            check("\"boom\"".equals(new String(e.readAllBytes(), StandardCharsets.UTF_8)), "bridge error json");
        }
    }

    public static void main(String[] args) throws Exception {
        testRecordAndBytes();
        testCallsAndFileInsertion();
        testGateway();
        testIncoming();
        testBridge();
        System.out.println("bridge tests ok");
    }
}
