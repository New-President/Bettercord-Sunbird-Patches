package app.combined.client;

import android.app.Activity;
import android.app.Fragment;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.provider.OpenableColumns;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.atomic.AtomicInteger;

/** Files the plugin works with. It only ever sees their names; all of them are in one folder of Discord's cache. */
final class Files {
    private static final String FOLDER = "bettercord-files";
    private static final long OLD = 24 * 3_600_000L;
    private static final AtomicInteger count = new AtomicInteger();

    private Files() {}

    static File folder(Context context) throws IOException {
        File folder = new File(context.getCacheDir(), FOLDER);
        if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("No room for files");
        File[] all = folder.listFiles();
        if (all != null) for (File file : all) if (System.currentTimeMillis() - file.lastModified() > OLD) file.delete();
        return folder;
    }

    static File named(Context context, String name) throws IOException {
        File file = new File(folder(context), name);
        if (!name.matches("[A-Za-z0-9._-]{1,100}") || !file.isFile()) throw new IOException("That file is gone");
        return file;
    }

    static File fresh(Context context, String extension) throws IOException {
        return new File(folder(context), System.currentTimeMillis() + "-" + count.incrementAndGet() + "." + (extension.matches("[a-z0-9]{1,8}") ? extension : "bin"));
    }

    static void write(File file, byte[] content) throws IOException {
        try (OutputStream out = new FileOutputStream(file)) { out.write(content); }
    }

    static long copy(InputStream in, OutputStream out, long limit) throws IOException {
        byte[] part = new byte[65_536];
        long all = 0;
        for (int read; (read = in.read(part)) > 0;) {
            all += read;
            if (all > limit) throw new IOException("The file is too large");
            out.write(part, 0, read);
        }
        return all;
    }

    static byte[] download(String address, int limit) throws IOException {
        URL url = new URL(address);
        if (!"https".equals(url.getProtocol())) throw new IOException("Not a secure address");
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setConnectTimeout(15_000);
        connection.setReadTimeout(15_000);
        try (InputStream in = connection.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            copy(in, out, limit);
            return out.toByteArray();
        } finally {
            connection.disconnect();
        }
    }

    /** Sends a file to the address Discord gave for it. */
    static void upload(File file, String address) throws IOException {
        URL url = new URL(address);
        String host = url.getHost();
        if (!"https".equals(url.getProtocol()) || !(host.endsWith(".googleapis.com") || host.endsWith(".discord.com") || host.endsWith(".discordapp.com") || host.endsWith(".discordapp.net"))) throw new IOException("Not an address of Discord's");
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setRequestMethod("PUT");
        connection.setDoOutput(true);
        connection.setConnectTimeout(20_000);
        connection.setReadTimeout(120_000);
        connection.setRequestProperty("Content-Type", "application/octet-stream");
        connection.setFixedLengthStreamingMode(file.length());
        try {
            try (InputStream in = new FileInputStream(file); OutputStream out = connection.getOutputStream()) { copy(in, out, Long.MAX_VALUE); }
            if (connection.getResponseCode() >= 300) throw new IOException("The upload failed: " + connection.getResponseCode());
        } finally {
            connection.disconnect();
        }
    }

    /** Puts a picture where the phone's other pictures are. */
    static void save(Context context, File file, String type) throws IOException {
        if (Build.VERSION.SDK_INT < 29) throw new IOException("This needs Android 10");
        ContentValues about = new ContentValues();
        about.put(MediaStore.MediaColumns.DISPLAY_NAME, file.getName());
        about.put(MediaStore.MediaColumns.MIME_TYPE, type);
        about.put(MediaStore.MediaColumns.RELATIVE_PATH, "Pictures/Discord");
        ContentResolver resolver = context.getContentResolver();
        Uri made = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, about);
        if (made == null) throw new IOException("Android refused the picture");
        try (InputStream in = new FileInputStream(file); OutputStream out = resolver.openOutputStream(made)) { copy(in, out, Long.MAX_VALUE); }
    }

    /** Asks for a file with Android's own picker and copies it here. {} if nothing was picked. */
    static JSONObject choose(final Context context, final String type, long limit) throws Exception {
        final Activity screen = Screen.now();
        final BlockingQueue<Uri[]> picked = new ArrayBlockingQueue<>(1);
        screen.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Picker picker = new Picker();
                picker.type = type;
                picker.picked = picked;
                screen.getFragmentManager().beginTransaction().add(picker, "bettercord-picker").commitAllowingStateLoss();
            }
        });
        Uri uri = picked.take()[0];
        if (uri == null) return new JSONObject();
        ContentResolver resolver = context.getContentResolver();
        String name = "file";
        try (Cursor about = resolver.query(uri, new String[] {OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (about != null && about.moveToFirst() && about.getString(0) != null) name = about.getString(0);
        }
        int dot = name.lastIndexOf('.');
        File file = fresh(context, dot < 0 ? "" : name.substring(dot + 1).toLowerCase(java.util.Locale.ROOT));
        try (InputStream in = resolver.openInputStream(uri); OutputStream out = new FileOutputStream(file)) { copy(in, out, limit); }
        return about(file, resolver.getType(uri)).put("name", name);
    }

    static JSONObject about(File file, String type) throws JSONException {
        return new JSONObject().put("file", file.getName()).put("size", file.length()).put("type", type == null ? "application/octet-stream" : type);
    }

    /** Android answers a picker only to the screen that opened it, or to a part of that screen, like this one. */
    @SuppressWarnings("deprecation")
    public static final class Picker extends Fragment {
        String type;
        BlockingQueue<Uri[]> picked;

        @Override
        public void onCreate(Bundle state) {
            super.onCreate(state);
            // Android made this one anew with a new screen: whoever waited is gone.
            if (picked == null) { end(); return; }
            try {
                startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type), 1);
            } catch (RuntimeException none) {
                answer(null);
            }
        }

        @Override
        public void onActivityResult(int request, int result, Intent data) {
            answer(result == Activity.RESULT_OK && data != null ? data.getData() : null);
        }

        private void answer(Uri uri) {
            if (picked != null) picked.offer(new Uri[] {uri});
            end();
        }

        private void end() {
            getFragmentManager().beginTransaction().remove(this).commitAllowingStateLoss();
        }
    }
}
