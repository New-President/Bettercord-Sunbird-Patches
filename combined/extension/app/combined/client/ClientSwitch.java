package app.combined.client;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.SystemClock;
import android.util.Log;

import java.io.FileInputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/**
 * Which Discord client this app starts: the React Native one, where Bettercord's patches run, or
 * Phoenix, where Sunbird runs. One process can only ever hold one of them.
 */
public final class ClientSwitch {
    public static final String CLASSIC = "classic";
    public static final String PHOENIX = "phoenix";
    static final String AUTO = "auto";

    private static final String PREFS = "combined_client";
    private static final String KEY = "client";
    private static final String SHORTCUT = "combined-switch-client";
    /** Written into the APK by Bettercord's runtime patch, so it tells whether Bettercord is in this build. */
    private static final String BETTERCORD_MARKER = "bettercord/injection.json";
    private static boolean started;

    private ClientSwitch() {}

    /** Called in place of Discord's own launcher decision, on every process start. Must never throw. */
    public static boolean usePhoenix(Context context, String buildDefault) {
        boolean phoenix;
        try {
            phoenix = PHOENIX.equals(current(context, buildDefault));
        } catch (Throwable ignored) {
            // Sunbird's own behaviour, unless this build asks for the React Native client.
            phoenix = !CLASSIC.equals(buildDefault);
        }
        try {
            starting(context, phoenix);
        } catch (Throwable ignored) {
            // Discord has to start whatever happens to the settings.
        }
        return phoenix;
    }

    /** Once per start of Discord itself, before either client has read its settings. */
    private static synchronized void starting(final Context context, boolean phoenix) throws Exception {
        if (started || !context.getPackageName().equals(processName())) return;
        started = true;
        if (phoenix) {
            Commands.loadedAt = SystemClock.elapsedRealtime();
            try {
                Bridge.install(context);
                Phone.load(context);
                Gateway.load(context);
                Looks.load(context);
                Incoming.load(context);
                Screen.watch(context);
            } catch (Throwable failed) {
                // An Error if Discord ever answers addresses itself. The plugin tells what doesn't work then.
                Log.w("Combined", "no bridge: " + failed);
            }
        }
        try {
            new SharedSettings(context).sync(phoenix);
        } finally {
            Thread thread = new Thread(new Runnable() {
                @Override
                public void run() {
                    try {
                        offerShortcut(context);
                    } catch (Throwable ignored) {
                        // Before the first unlock, or on a launcher without shortcuts.
                    }
                }
            }, "client-switch");
            thread.setDaemon(true);
            thread.start();
        }
    }

    /** "Switch client" when Discord's icon is held: the way out if a client doesn't start. */
    private static void offerShortcut(Context context) {
        ShortcutManager manager = (ShortcutManager) context.getSystemService(Context.SHORTCUT_SERVICE);
        if (manager == null) return;
        manager.addDynamicShortcuts(Collections.singletonList(new ShortcutInfo.Builder(context, SHORTCUT)
            .setShortLabel("Switch client")
            .setLongLabel("Switch client")
            .setIcon(Icon.createWithResource(context, context.getApplicationInfo().icon))
            .setIntent(new Intent(Intent.ACTION_VIEW, Uri.parse("combined-client://switch"))
                .setClassName(context.getPackageName(), ClientSwitchActivity.class.getName())
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK))
            .build()));
    }

    static String current(Context context, String buildDefault) {
        String chosen = prefs(context).getString(KEY, null);
        if (CLASSIC.equals(chosen) || PHOENIX.equals(chosen)) return chosen;
        if (CLASSIC.equals(buildDefault) || PHOENIX.equals(buildDefault)) return buildDefault;
        return hasBettercord(context) ? CLASSIC : PHOENIX;
    }

    /** Saved before returning: the caller ends the process that reads it next. */
    static boolean choose(Context context, String client) {
        return prefs(context).edit().putString(KEY, client).commit();
    }

    static boolean hasBettercord(Context context) {
        try {
            context.getAssets().open(BETTERCORD_MARKER).close();
            return true;
        } catch (java.io.IOException missing) {
            return false;
        }
    }

    /** Application.getProcessName is newer than the oldest Android that Discord runs on. */
    private static String processName() throws java.io.IOException {
        try (InputStreamReader in = new InputStreamReader(new FileInputStream("/proc/self/cmdline"), StandardCharsets.UTF_8)) {
            StringBuilder name = new StringBuilder();
            for (int c = in.read(); c > 0; c = in.read()) name.append((char) c);
            return name.toString();
        }
    }

    private static SharedPreferences prefs(Context context) {
        // Null while the application is still attaching.
        Context app = context.getApplicationContext();
        return (app != null ? app : context).getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
