package app.combined.client;

import android.content.Context;

import org.json.JSONException;
import org.json.JSONObject;

/** Small things the plugin asked to keep, for the time before it runs. */
final class Store {
    private Store() {}

    static JSONObject read(Context context, String name) {
        String text = context.getSharedPreferences("combined_bridge", Context.MODE_PRIVATE).getString(name, null);
        try {
            return text == null ? null : new JSONObject(text);
        } catch (JSONException broken) {
            return null;
        }
    }

    static void write(Context context, String name, JSONObject value) {
        context.getSharedPreferences("combined_bridge", Context.MODE_PRIVATE).edit().putString(name, value.length() == 0 ? null : value.toString()).apply();
    }
}
