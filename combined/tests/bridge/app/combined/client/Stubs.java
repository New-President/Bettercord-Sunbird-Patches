package app.combined.client;

import android.content.Context;
import org.json.JSONObject;
import java.util.*;

final class Store {
    static final Map<String, JSONObject> saved = new HashMap<>();
    static JSONObject read(Context c, String key) { return saved.get(key); }
    static void write(Context c, String key, JSONObject value) { saved.put(key, value); }
}

final class Phone {
    static final List<Runnable> scheduled = new ArrayList<>();
    static void after(long ms, Runnable r) { scheduled.add(r); }
}

final class Picks {
    static final List<Class<?>> list = new ArrayList<>();
    static void from(Object host) {}
    static List<Class<?>> owners() { return list; }
}

final class Trace_ {
    static void see(byte[] frame) {}
}

final class Classic {
    static JSONObject editResult = new JSONObject();
    static JSONObject shrinkResult = new JSONObject();
    static JSONObject edit(String uri, boolean before) { return editResult; }
    static JSONObject shrink(Context c, String uri, String kind, long limit) { return shrinkResult; }
}

final class Commands {
    interface Handler { JSONObject handle(String cmd, JSONObject body) throws Exception; }
    static Handler handler = (cmd, body) -> new JSONObject().put("echo", cmd).put("body", body);
    static JSONObject run(Context c, String cmd, JSONObject body) throws Exception { return handler.handle(cmd, body); }
}
