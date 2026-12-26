package app.combined.client;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Finds Phoenix's module for picked files, whose class has another name in every Discord. */
final class Picks {
    private static volatile Object host;
    private static volatile List<Class<?>> owners;

    private Picks() {}

    static void from(Object guestHost) {
        if (host == null) host = guestHost;
    }

    /** GuestHost keeps its modules in a map; one of them, and nothing else there, says it is "MediaPicker". */
    static List<Class<?>> owners() {
        if (owners != null) return owners;
        List<Class<?>> found = new ArrayList<>();
        Object from = host;
        if (from != null) for (Field field : from.getClass().getDeclaredFields()) {
            if (!Map.class.isAssignableFrom(field.getType())) continue;
            try {
                field.setAccessible(true);
                Map<?, ?> modules = (Map<?, ?>) field.get(from);
                if (modules != null) for (Object module : new ArrayList<>(modules.values())) if (module != null && picks(module)) found.add(module.getClass());
            } catch (IllegalAccessException | RuntimeException other) {
                continue;
            }
        }
        if (!found.isEmpty()) owners = found;
        return found;
    }

    private static boolean picks(Object module) {
        try {
            return "MediaPicker".equals(module.getClass().getMethod("getName").invoke(module));
        } catch (ReflectiveOperationException other) {
            return false;
        }
    }
}
