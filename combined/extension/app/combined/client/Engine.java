package app.combined.client;

import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.Arrays;

/** Phoenix's sound engine, which plays calls. It takes orders as JSON; this project's patch hands it over once it is made. */
public final class Engine {
    private static volatile Object host;

    private Engine() {}

    /** Called at the end of MobileMediaHost's constructor. */
    public static void created(Object made) {
        host = made;
    }

    static boolean ready() {
        return host != null;
    }

    /** An order for the whole engine. Answers null when it was taken, and what is wrong otherwise. */
    static String call(String order) throws ReflectiveOperationException {
        return (String) method(String.class).invoke(host, order);
    }

    /** An order for one call. */
    static String call(long connection, String order) throws ReflectiveOperationException {
        return (String) method(long.class, String.class).invoke(host, connection, order);
    }

    /** Discord shortens the names of these two; what they take stays the same. */
    private static Method method(Class<?>... takes) {
        if (host == null) throw new IllegalStateException("Join a voice channel first");
        for (Method method : host.getClass().getDeclaredMethods()) {
            if (!Modifier.isStatic(method.getModifiers()) && method.getReturnType() == String.class && Arrays.equals(method.getParameterTypes(), takes)) {
                method.setAccessible(true);
                return method;
            }
        }
        throw new IllegalStateException("This Discord's sound engine is unknown");
    }
}
