package android.content;

/** The little of Android that SharedSettings uses. */
public class Context {
    private final java.io.File files;
    public Context(java.io.File files) { this.files = files; }
    public java.io.File getFilesDir() { return files; }
    public String getPackageName() { return "com.discord"; }
    public android.content.pm.PackageManager getPackageManager() { return new android.content.pm.PackageManager(); }
}
