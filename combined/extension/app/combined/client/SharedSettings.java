package app.combined.client;

import android.content.Context;
import android.content.pm.PackageManager;
import android.system.ErrnoException;
import android.system.Os;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;

/**
 * Keeps one set of Bettercord settings for both clients. The classic client's file holds them. The Phoenix
 * plugin can't open files, so it finds a copy in its own storage ("base") and leaves what it changed there
 * ("outbox"). Both are settled here while neither client runs.
 */
final class SharedSettings {
    private static final String THEMES = "themesFile";
    /** Far beyond what either client writes. A file past it is left alone. */
    private static final long LIMIT = 32L * 1024 * 1024;

    private final Context context;
    private final File settings, settingsBackup, themes, storage;

    SharedSettings(Context context) {
        this.context = context;
        File files = context.getFilesDir();
        settings = new File(files, "bettercord-settings.json");
        settingsBackup = new File(files, "bettercord-settings.bak.json");
        themes = new File(files, "bettercord-themes.json");
        storage = new File(files, "phoenix/storage/Bettercord.json");  // Sunbird's folder on Android.
    }

    void sync(boolean phoenix) throws IOException, JSONException, PackageManager.NameNotFoundException {
        if (!phoenix && !storage.isFile()) return;
        JSONObject plugin = read(storage);
        if (plugin == null) plugin = new JSONObject();
        JSONObject outbox = plugin.optJSONObject("outbox");
        boolean changed = outbox != null && outbox.length() > 0;
        if (!phoenix && !changed) return;

        JSONObject shared = read(settings);
        // The classic client falls back to this one too.
        if (shared == null) shared = read(settingsBackup);
        if (shared == null) shared = new JSONObject();
        if (changed) {
            JSONObject newThemes = outbox.optJSONObject(THEMES);
            boolean any = false;
            for (Iterator<String> keys = outbox.keys(); keys.hasNext();) {
                String key = keys.next();
                if (THEMES.equals(key)) continue;
                shared.put(key, outbox.get(key));
                any = true;
            }
            // Both files are safe on disk before the only other copy of the changes goes.
            if (any) write(settings, shared);
            if (newThemes != null) write(themes, newThemes);
            plugin.put("outbox", new JSONObject());
        }
        if (phoenix) {
            JSONObject savedThemes = read(themes);
            if (savedThemes != null) shared.put(THEMES, savedThemes);
            plugin.put("base", shared);
            // Not the version code: a patch of Bettercord's changes that to keep the Play Store away.
            plugin.put("discord", context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName);
        }
        write(storage, plugin);
    }

    /** Null if there is no such file or it doesn't hold a JSON object. */
    private static JSONObject read(File file) throws IOException {
        if (!file.isFile()) return null;
        if (file.length() > LIMIT) throw new IOException(file.getName() + " is too large");
        byte[] content = new byte[(int) file.length()];
        int length = 0;
        try (FileInputStream in = new FileInputStream(file)) {
            for (int read; length < content.length && (read = in.read(content, length, content.length - length)) > 0;) length += read;
        }
        try {
            return new JSONObject(new String(content, 0, length, StandardCharsets.UTF_8));
        } catch (JSONException broken) {
            return null;
        }
    }

    /** All or nothing: a phone that dies halfway keeps the old file. */
    private static void write(File file, JSONObject value) throws IOException {
        File folder = file.getParentFile();
        if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("Can't create " + folder);
        File next = new File(folder, file.getName() + ".next");
        try (FileOutputStream out = new FileOutputStream(next)) {
            out.write(value.toString().getBytes(StandardCharsets.UTF_8));
            out.getFD().sync();
        }
        try {
            Os.rename(next.getPath(), file.getPath());
        } catch (ErrnoException failed) {
            throw new IOException("Can't replace " + file, failed);
        }
    }
}
