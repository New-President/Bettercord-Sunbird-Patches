package app.combined.client;

import android.app.Application;
import android.content.ComponentCallbacks2;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Debug;
import android.os.Process;
import android.os.SystemClock;
import android.util.Base64;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** What the plugin can ask for through {@link Bridge}. */
final class Commands {
    /** Phoenix's own receiver for the buttons of its call window. */
    private static final String CALL_BUTTONS = "com.discord.nativeapp.voice.VoicePipActionReceiver";
    private static final int PICTURE_LIMIT = 4 * 1024 * 1024;

    private static final long FILE_LIMIT = 100L * 1024 * 1024;

    private Commands() {}

    static JSONObject run(Context context, String name, JSONObject asked) throws Exception {
        JSONObject said = new JSONObject();
        switch (name) {
            case "about":
                return said.put("gateway", Gateway.seen()).put("android", Build.VERSION.SDK_INT).put("device", Build.MODEL);
            case "rules":
                Gateway.set(context, asked);
                return said;
            case "phone":
                return Phone.set(context, asked);
            case "voice":
                return voice(context, asked.optString("action"));
            case "picture":
                return picture(asked.getString("url"), asked.optBoolean("keep"));
            case "engine":
                return said.put("said", asked.has("conn") ? Engine.call(asked.getLong("conn"), asked.getString("op")) : Engine.call(asked.getString("op")));
            case "trace":
                return Trace_.take(asked);
            case "open":
                // Asked for this app by name: with another Discord on the phone, Android would ask which one is meant.
                context.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(asked.getString("url"))).setPackage(context.getPackageName()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return said;
            case "looks":
                return Looks.set(context, asked);
            case "font":
                return font(context, asked.optBoolean("remove"));
            case "wait":
                return Happened.wait(asked.optInt("seconds", 20));
            case "choose":
                return Files.choose(context, asked.optString("type", "*/*"), FILE_LIMIT);
            case "edit":
                return edit(context, asked);
            case "upload":
                Files.upload(Files.named(context, asked.getString("file")), asked.getString("url"));
                return said;
            case "save":
                Files.save(context, Files.named(context, asked.getString("file")), asked.getString("type"));
                return said;
            case "start":
                return start();
            case "sound":
                Phone.play(asked.getString("url"), (float) asked.optDouble("volume", 1));
                return said;
            case "trim":
                if (context instanceof Application) ((Application) context).onTrimMemory(ComponentCallbacks2.TRIM_MEMORY_COMPLETE);
                Runtime.getRuntime().gc();
                return start();
            default:
                throw new IllegalArgumentException("unknown command " + name);
        }
    }

    /** Presses a button of the call you are in, and tells how you stood in it before. */
    private static JSONObject voice(Context context, String action) throws JSONException {
        JSONObject last = Gateway.lastVoice(), said = new JSONObject().put("status", Gateway.status());
        if (last != null) for (String key : new String[] {"channel_id", "guild_id", "self_mute", "self_deaf"}) said.put(key, last.opt(key));
        if (action.isEmpty()) return said;
        switch (action) {
            case "mute": case "unmute": case "deafen": case "undeafen": case "hangup": break;
            default: throw new IllegalArgumentException("unknown button " + action);
        }
        context.sendBroadcast(new Intent().setClassName(context, CALL_BUTTONS).putExtra("action", action));
        return said;
    }

    /** A picture from Discord as text, which is all the plugin can read, or kept for its next request. */
    private static JSONObject picture(String address, boolean keep) throws IOException, JSONException {
        URL url = new URL(address);
        String host = url.getHost();
        if (!"https".equals(url.getProtocol()) || !("cdn.discordapp.com".equals(host) || "media.discordapp.net".equals(host))) {
            throw new IOException("Not a picture of Discord's");
        }
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(15_000);
        connection.setReadTimeout(15_000);
        try (InputStream in = connection.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] part = new byte[16_384];
            for (int read; (read = in.read(part)) > 0;) {
                out.write(part, 0, read);
                if (out.size() > PICTURE_LIMIT) throw new IOException("The picture is too large");
            }
            JSONObject said = new JSONObject().put("type", connection.getContentType());
            if (keep) Calls.kept = out.toByteArray(); else said.put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
            return said;
        } finally {
            connection.disconnect();
        }
    }

    /** Bettercord's picture editor, for a file of the plugin's or a picture of Discord's. */
    private static JSONObject edit(Context context, JSONObject asked) throws Exception {
        String url = asked.optString("url");
        File file = asked.has("file") ? Files.named(context, asked.getString("file")) : Files.fresh(context, "img");
        if (!asked.has("file")) {
            String host = new URL(url).getHost();
            if (!("cdn.discordapp.com".equals(host) || "media.discordapp.net".equals(host))) throw new IOException("Not a picture of Discord's");
            Files.write(file, Files.download(url, 24 * 1024 * 1024));
        }
        JSONObject said = Classic.edit(Uri.fromFile(file).toString(), false);
        if (!"edited".equals(said.optString("status"))) return said;
        File made = new File(Uri.parse(said.getString("uri")).getPath()), kept = Files.fresh(context, said.getString("mimeType").endsWith("png") ? "png" : "jpg");
        if (!made.renameTo(kept)) throw new IOException("Couldn't keep the picture");
        return Files.about(kept, said.getString("mimeType")).put("status", "edited");
    }

    /** An emoji font of yours, kept where the classic client looks for it too. */
    private static JSONObject font(Context context, boolean remove) throws Exception {
        File to = Looks.fontFile(context);
        if (remove) { to.delete(); return new JSONObject(); }
        JSONObject picked = Files.choose(context, "*/*", 64L * 1024 * 1024);
        if (!picked.has("file")) return picked;
        File from = Files.named(context, picked.getString("file"));
        android.graphics.Typeface font;
        try { font = android.graphics.Typeface.createFromFile(from); } catch (RuntimeException broken) { font = null; }
        if (font == null || font.equals(android.graphics.Typeface.DEFAULT)) { from.delete(); throw new IOException("That file isn't a font Android can read"); }
        if (!to.getParentFile().isDirectory() && !to.getParentFile().mkdirs()) throw new IOException("No room for the font");
        try (InputStream in = new java.io.FileInputStream(from); java.io.OutputStream out = new java.io.FileOutputStream(to)) { Files.copy(in, out, Long.MAX_VALUE); }
        from.delete();
        Files.write(new File(to.getParentFile(), "emoji.name"), picked.getString("name").getBytes(java.nio.charset.StandardCharsets.UTF_8));
        return picked;
    }

    private static JSONObject start() throws JSONException {
        Runtime java = Runtime.getRuntime();
        return new JSONObject()
            .put("sinceStart", SystemClock.elapsedRealtime() - Process.getStartElapsedRealtime())
            .put("untilLoaded", loadedAt - Process.getStartElapsedRealtime())
            .put("untilPlugin", Gateway.confirmedAt - Process.getStartElapsedRealtime())
            .put("javaUsed", java.totalMemory() - java.freeMemory())
            .put("nativeUsed", Debug.getNativeHeapAllocatedSize())
            .put("total", Debug.getPss() * 1024);
    }

    /** When this code first ran: Discord's own code had been loaded by then. */
    static long loadedAt;
}
