package app.combined.client;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/** What the plugin should hear of. It can't be called from here, so it asks, and its question waits for the next thing. */
final class Happened {
    private static final LinkedBlockingQueue<JSONObject> queue = new LinkedBlockingQueue<>(50);

    private Happened() {}

    static void say(String what, JSONObject about) {
        try {
            queue.offer((about == null ? new JSONObject() : about).put("what", what));
        } catch (JSONException impossible) {
            throw new IllegalArgumentException(impossible);
        }
    }

    static JSONObject wait(int seconds) throws InterruptedException, JSONException {
        JSONArray all = new JSONArray();
        JSONObject next = queue.poll(Math.max(0, Math.min(seconds, 25)), TimeUnit.SECONDS);
        for (; next != null; next = queue.poll()) all.put(next);
        return new JSONObject().put("all", all);
    }
}
