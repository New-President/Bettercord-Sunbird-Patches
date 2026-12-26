package android.content;

import java.io.File;

public class Context {
    private final File cache;
    public Context() { this(new File(System.getProperty("java.io.tmpdir"))); }
    public Context(File cache) { this.cache = cache; }
    public Context getApplicationContext() { return this; }
    public File getCacheDir() { return cache; }
}
