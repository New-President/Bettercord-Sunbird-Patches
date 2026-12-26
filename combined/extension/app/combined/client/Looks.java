package app.combined.client;

import android.content.Context;
import android.content.res.AssetManager;
import android.content.res.Resources;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.drawable.BitmapDrawable;
import android.util.LruCache;
import android.widget.ImageView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Icon packs and the phone's own emojis in Phoenix, which draws both from pictures inside the app. This project's patch
 * asks here first. A pack's pictures are downloaded once, one file per icon of Discord's.
 */
public final class Looks {
    private static final String ICON = "res://", EMOJI = "emoji-", MANA = "ic_mana_", PNG = ".png";
    private static final int EMOJI_SIZE = 128, ICON_LIMIT = 512 * 1024;

    private static volatile Set<String> icons = Collections.emptySet();
    private static volatile File folder;
    private static volatile boolean emojis;
    private static volatile Typeface font;
    private static final LruCache<String, Bitmap> drawn = new LruCache<>(300);

    /** What the last download did. */
    private static volatile int wanted, failed;
    private static final AtomicInteger done = new AtomicInteger();
    private static volatile String loading = "";

    private Looks() {}

    static void load(Context context) {
        JSONObject saved = Store.read(context, "looks");
        if (saved != null) take(context, saved);
    }

    private static File packs(Context context) {
        return new File(context.getFilesDir(), "bettercord-icons");
    }

    static File fontFile(Context context) {
        // Where Bettercord keeps the emoji font it was given in the classic client, so both clients use the same one.
        return new File(context.getFilesDir(), "bettercord-files/emoji.ttf");
    }

    private static void take(Context context, JSONObject looks) {
        String pack = looks.optString("icons");
        File from = safe(pack) ? new File(packs(context), pack) : null;
        String[] names = from == null ? null : from.list();
        Set<String> found = new HashSet<>();
        if (names != null) for (String name : names) if (name.endsWith(PNG)) found.add(name.substring(0, name.length() - PNG.length()));
        folder = from;
        icons = found;
        drawn.evictAll();
        emojis = looks.optBoolean("emoji");
        font = null;
        File own = fontFile(context);
        if (emojis && looks.optBoolean("font") && own.isFile()) try { font = Typeface.createFromFile(own); } catch (RuntimeException broken) { font = null; }
    }

    private static boolean safe(String name) {
        return name.matches("[A-Za-z0-9_-]{1,80}");
    }

    static JSONObject set(final Context context, JSONObject asked) throws JSONException {
        if (asked.has("use")) {
            JSONObject use = asked.getJSONObject("use");
            Store.write(context, "looks", use);
            take(context, use);
        }
        if (asked.optBoolean("names")) return new JSONObject().put("names", names(context));
        if (asked.has("download")) download(context, asked.getString("download"), asked.getJSONArray("files"));
        return new JSONObject().put("icons", icons.size()).put("loading", loading).put("done", done.get()).put("wanted", wanted).put("failed", failed)
            .put("font", fontFile(context).isFile());
    }

    /**
     * Phoenix's name of each of its pictures, and the file it is. Discord ships a list of them for the pictures it shares
     * with the classic client; the icons it doesn't list have a file of their own, found by going through all pictures.
     */
    private static JSONObject names(Context context) throws JSONException {
        JSONObject found = new JSONObject();
        Resources resources = context.getResources();
        int any = resources.getIdentifier(MANA + "a", "drawable", context.getPackageName()), missing = 0;
        for (int id = any & 0xffff0000; any != 0 && missing < 200; id++) try {
            String name = resources.getResourceEntryName(id);
            missing = 0;
            if (name.startsWith(MANA)) found.put(name, "");
        } catch (Resources.NotFoundException end) {
            missing++;
        }
        try (java.util.Scanner list = new java.util.Scanner(context.getAssets().open("phoenix_fat_client_aliases.txt"), "UTF-8")) {
            while (list.hasNextLine()) {
                String[] line = list.nextLine().trim().split("\\s+");
                if (line.length == 3 && line[0].equals("drawable")) found.put(line[1], line[2]);
            }
        } catch (IOException none) {
            android.util.Log.w("Combined", "no list of pictures: " + none);
        }
        return found;
    }

    /** Each file is a name and where to get it, best first. The pack counts once every file was tried and most came. */
    private static synchronized void download(Context context, final String pack, final JSONArray files) throws JSONException {
        if (!safe(pack) || !loading.isEmpty()) return;
        final File to = new File(packs(context), pack), part = new File(packs(context), pack + ".part");
        clear(part);
        if (!part.mkdirs()) return;
        loading = pack; wanted = files.length(); failed = 0; done.set(0);
        final AtomicInteger missing = new AtomicInteger();
        ExecutorService threads = Executors.newFixedThreadPool(6);
        for (int i = 0; i < files.length(); i++) {
            final JSONArray file = files.getJSONArray(i);
            threads.execute(new Runnable() {
                @Override
                public void run() {
                    String name = file.optString(0);
                    boolean got = false;
                    for (int at = 1; at < file.length() && !got && safe(name); at++) try {
                        byte[] picture = Files.download(file.optString(at), ICON_LIMIT);
                        BitmapFactory.Options size = new BitmapFactory.Options();
                        size.inJustDecodeBounds = true;
                        BitmapFactory.decodeByteArray(picture, 0, picture.length, size);
                        if (size.outWidth > 0 && size.outWidth <= 1024 && size.outHeight <= 1024) { Files.write(new File(part, name + PNG), picture); got = true; }
                    } catch (IOException | RuntimeException none) {
                        got = false;
                    }
                    if (!got) missing.incrementAndGet();
                    if (done.incrementAndGet() < wanted) return;
                    failed = missing.get();
                    if (failed * 2 < wanted) { clear(to); if (!part.renameTo(to)) failed = wanted; } else clear(part);
                    loading = "";
                }
            });
        }
        threads.shutdown();
    }

    private static void clear(File folder) {
        File[] files = folder.listFiles();
        if (files != null) for (File file : files) file.delete();
        folder.delete();
    }

    private static Bitmap picture(String name) {
        if (!icons.contains(name)) return null;
        Bitmap known = drawn.get(name);
        if (known == null && (known = BitmapFactory.decodeFile(new File(folder, name + PNG).getPath())) != null) drawn.put(name, known);
        return known;
    }

    /** Phoenix is about to show one of its icons in a view. True if the pack's was shown instead. */
    public static boolean icon(ImageView view, String address) {
        if (icons.isEmpty() || address == null || !address.startsWith(ICON)) return false;
        try {
            Bitmap picture = picture(address.substring(ICON.length()));
            if (picture == null) return false;
            view.setImageDrawable(new BitmapDrawable(view.getResources(), picture));
            return true;
        } catch (Throwable broken) {
            return false;
        }
    }

    /** Phoenix wants one of its icons as a picture, no larger than this. Null for its own. */
    public static Bitmap icon(int size, String name) {
        if (icons.isEmpty() || name == null) return null;
        try {
            Bitmap picture = picture(name);
            float scale = picture == null ? 1 : Math.min(1f, (float) size / Math.max(picture.getWidth(), picture.getHeight()));
            // A copy: Discord may recycle what it is given.
            return picture == null ? null : scale < 1 ? Bitmap.createScaledBitmap(picture, Math.max(1, (int) (picture.getWidth() * scale)), Math.max(1, (int) (picture.getHeight() * scale)), true) : picture.copy(Bitmap.Config.ARGB_8888, false);
        } catch (Throwable broken) {
            return null;
        }
    }

    /** Stands in for AssetManager.open where Phoenix reads its emojis. */
    public static InputStream open(AssetManager assets, String name) throws IOException {
        if (emojis && name.startsWith(EMOJI) && name.endsWith(PNG)) try {
            byte[] own = emoji(name.substring(EMOJI.length(), name.length() - PNG.length()));
            if (own != null) return new ByteArrayInputStream(own);
        } catch (Throwable broken) {
            android.util.Log.w("Combined", "emoji " + name + ": " + broken);
        }
        return assets.open(name);
    }

    /** The emoji as this phone draws it, or null if its font has none. Its name is its characters in hex, like 1f44d-1f3fd. */
    private static byte[] emoji(String name) {
        StringBuilder text = new StringBuilder();
        for (String point : name.split("-")) text.appendCodePoint(Integer.parseInt(point, 16));
        String emoji = text.toString();
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        if (font != null) paint.setTypeface(font);
        paint.setTextSize(EMOJI_SIZE * 0.8f);
        paint.setTextAlign(Paint.Align.CENTER);
        // Discord's names leave out the mark that asks for a picture instead of a letter, which ❤ and © need.
        if (emoji.codePointCount(0, emoji.length()) == 1 && emoji.charAt(0) < 0x3300) emoji += "\ufe0f";
        if (!paint.hasGlyph(emoji)) return null;
        float width = paint.measureText(emoji);
        if (width > EMOJI_SIZE) paint.setTextSize(paint.getTextSize() * EMOJI_SIZE / width);
        Paint.FontMetrics line = paint.getFontMetrics();
        Bitmap bitmap = Bitmap.createBitmap(EMOJI_SIZE, EMOJI_SIZE, Bitmap.Config.ARGB_8888);
        new Canvas(bitmap).drawText(emoji, EMOJI_SIZE / 2f, EMOJI_SIZE / 2f - (line.ascent + line.descent) / 2, paint);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, out);
        bitmap.recycle();
        return out.toByteArray();
    }
}
