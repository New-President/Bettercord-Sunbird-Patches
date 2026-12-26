package app.combined.client;

import android.app.Activity;
import android.content.Context;

import org.json.JSONException;
import org.json.JSONObject;

import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Bettercord's own Android code, written for the classic client but in this app too: its picture editor and what makes
 * files smaller. A build without Bettercord has neither. Both answer later, so each call here waits: never on the main thread.
 */
final class Classic {
    private static final String EDITOR = "app.bettercord.diag.ImageEditorDialog", COMPRESSOR = "app.bettercord.compress.MediaCompressor";
    private static final AtomicInteger jobs = new AtomicInteger();

    private Classic() {}

    /** {"status": "edited" | "skipped" | "cancelled" | "error", "uri", "mimeType"} */
    static JSONObject edit(String address, boolean skippable) throws Exception {
        Activity screen = Screen.now();
        Answer answer = new Answer();
        Class<?> callback = Class.forName(EDITOR + "$Callback");
        String asked = new JSONObject().put("uri", address).put("allowSkip", skippable).toString();
        Class.forName(EDITOR).getMethod("open", Activity.class, String.class, callback).invoke(null, screen, asked, answer.as(callback));
        return new JSONObject(answer.await(6 * 3600));
    }

    /** {"changed", "uri", "size", "mimeType", "extension", "width", "height"}. kind is "image" or "audio". */
    static JSONObject shrink(Context context, String address, String kind, long limit) throws Exception {
        Answer answer = new Answer();
        Class<?> promise = Class.forName("com.facebook.react.bridge.Promise");
        String asked = "bettercord-compress-v1:" + new JSONObject().put("action", "prepare").put("id", "phoenix" + jobs.incrementAndGet()).put("uri", address)
            .put("kind", kind).put("limit", limit).put("budget", (long) (limit * 0.97));
        Class.forName(COMPRESSOR).getMethod("dispatch", String.class, promise, Context.class).invoke(null, asked, answer.as(promise), context);
        return new JSONObject(answer.await(300));
    }

    /** What stands in for the promises and callbacks these take. */
    private static final class Answer implements InvocationHandler {
        private final CountDownLatch given = new CountDownLatch(1);
        private volatile String value, error;

        Object as(Class<?> type) {
            return Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type}, this);
        }

        @Override
        public Object invoke(Object proxy, Method method, Object[] said) {
            if (method.getDeclaringClass() == Object.class) return "hashCode".equals(method.getName()) ? (Object) System.identityHashCode(proxy) : "equals".equals(method.getName()) ? (Object) (proxy == said[0]) : "answer";
            if ("reject".equals(method.getName())) {
                error = "Couldn't do it";
                if (said != null) for (Object part : said) if (part instanceof String) error = (String) part;
            } else value = said == null || said.length == 0 ? null : String.valueOf(said[0]);
            given.countDown();
            return null;
        }

        String await(int seconds) throws InterruptedException, JSONException {
            if (!given.await(seconds, TimeUnit.SECONDS)) throw new IllegalStateException("No answer");
            if (error != null) throw new IllegalStateException(error);
            return value;
        }
    }
}
