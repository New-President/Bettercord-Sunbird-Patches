package app.combined.client;

import android.content.Context;
import android.content.SharedPreferences;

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
    /** Written into the APK by Bettercord's runtime patch, so it tells whether Bettercord is in this build. */
    private static final String BETTERCORD_MARKER = "bettercord/injection.json";

    private ClientSwitch() {}

    /** Called in place of Discord's own launcher decision, on every process start. Must never throw. */
    public static boolean usePhoenix(Context context, String buildDefault) {
        try {
            return PHOENIX.equals(current(context, buildDefault));
        } catch (Throwable ignored) {
            // Sunbird's own behaviour, unless this build asks for the React Native client.
            return !CLASSIC.equals(buildDefault);
        }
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

    private static SharedPreferences prefs(Context context) {
        // Null while the application is still attaching.
        Context app = context.getApplicationContext();
        return (app != null ? app : context).getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
