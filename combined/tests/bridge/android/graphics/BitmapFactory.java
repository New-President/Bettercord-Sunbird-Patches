package android.graphics;

public class BitmapFactory {
    public static class Options {
        public boolean inJustDecodeBounds;
        public int outWidth, outHeight;
    }
    public static Object decodeFile(String path, Options opts) {
        if (opts != null) { opts.outWidth = 640; opts.outHeight = 480; }
        return null;
    }
}
