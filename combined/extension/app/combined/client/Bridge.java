package app.combined.client;

import android.content.Context;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.MalformedURLException;
import java.net.Proxy;
import java.net.URL;
import java.net.URLConnection;
import java.net.URLStreamHandler;
import java.net.URLStreamHandlerFactory;
import java.nio.charset.StandardCharsets;

/**
 * Lets Bettercord's plugin for Phoenix ask this app's own Java code for what Sunbird has no function for. Sunbird's
 * `phoenix.fetch` opens its addresses with java.net.URL and only takes web addresses, so one that can't exist on the
 * internet (.invalid is kept free for that) is answered right here: `http://bettercord.invalid/voice` with a JSON body.
 * Nothing leaves the phone and no port is opened. Every other http address goes to Android's own code, and https,
 * which is all that Discord uses, never comes here.
 */
final class Bridge {
    static final String HOST = "bettercord.invalid";
    private static final String PROTOCOL = "http";

    private Bridge() {}

    static void install(final Context context) throws MalformedURLException {
        // A URL keeps the handler it was made with, and one made from it for the same protocol takes that over.
        final URL android = new URL(PROTOCOL, HOST, "/");
        URL.setURLStreamHandlerFactory(new URLStreamHandlerFactory() {
            @Override
            public URLStreamHandler createURLStreamHandler(String protocol) {
                return PROTOCOL.equals(protocol) ? new Handler(context, android) : null;
            }
        });
    }

    private static final class Handler extends URLStreamHandler {
        private final Context context;
        private final URL android;

        Handler(Context context, URL android) {
            this.context = context;
            this.android = android;
        }

        @Override
        protected URLConnection openConnection(URL url) throws IOException {
            return HOST.equals(url.getHost()) ? new Answer(url, context) : new URL(android, url.toExternalForm()).openConnection();
        }

        @Override
        protected URLConnection openConnection(URL url, Proxy proxy) throws IOException {
            return HOST.equals(url.getHost()) ? new Answer(url, context) : new URL(android, url.toExternalForm()).openConnection(proxy);
        }

        @Override
        protected int getDefaultPort() {
            return 80;
        }
    }

    /** One question and its answer, shaped like the HTTP that Sunbird's fetch reads. */
    private static final class Answer extends HttpURLConnection {
        private final Context context;
        private final ByteArrayOutputStream question = new ByteArrayOutputStream();
        private byte[] answer;

        Answer(URL url, Context context) {
            super(url);
            this.context = context;
        }

        @Override
        public void connect() {
            if (connected) return;
            connected = true;
            try {
                Context app = context.getApplicationContext();
                String asked = new String(question.toByteArray(), StandardCharsets.UTF_8);
                JSONObject said = Commands.run(app != null ? app : context, url.getPath().substring(1), asked.isEmpty() ? new JSONObject() : new JSONObject(asked));
                answer = said.toString().getBytes(StandardCharsets.UTF_8);
                responseCode = 200;
            } catch (Throwable failed) {
                String why = failed.getMessage() != null ? failed.getMessage() : failed.getClass().getSimpleName();
                answer = JSONObject.quote(why).getBytes(StandardCharsets.UTF_8);
                responseCode = 500;
            }
        }

        @Override
        public OutputStream getOutputStream() {
            return question;
        }

        @Override
        public int getResponseCode() {
            connect();
            return responseCode;
        }

        @Override
        public InputStream getInputStream() throws IOException {
            connect();
            if (responseCode >= 400) throw new IOException("failed");
            return new ByteArrayInputStream(answer);
        }

        @Override
        public InputStream getErrorStream() {
            connect();
            return responseCode >= 400 ? new ByteArrayInputStream(answer) : null;
        }

        @Override
        public String getHeaderFieldKey(int n) {
            return n == 0 ? "content-type" : null;
        }

        @Override
        public String getHeaderField(int n) {
            return n == 0 ? "application/json" : null;
        }

        @Override
        public void disconnect() {}

        @Override
        public boolean usingProxy() {
            return false;
        }
    }
}
