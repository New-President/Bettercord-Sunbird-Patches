package app.combined.client;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The arguments of a call from Phoenix to Android, and back into bytes. Every value starts with its kind; an object
 * has numbers for names. Kinds: 0 null, 1 false, 2 true, 3 int, 4 long, 5 double, 6 text, 7 list, 8 object, 10 map.
 */
final class Record {
    /** An object: its fields by number. A map of Phoenix's, which has text for names, is a plain LinkedHashMap. */
    static final class Fields extends LinkedHashMap<Integer, Object> {}

    private Record() {}

    static Object read(byte[] from, int start, int length) {
        if (length == 0) return new Fields();
        ByteBuffer in = ByteBuffer.wrap(from, start, length).order(ByteOrder.LITTLE_ENDIAN);
        Object value = value(in);
        if (in.hasRemaining()) throw new IllegalArgumentException("more than one value");
        return value;
    }

    private static Object value(ByteBuffer in) {
        int kind = in.get();
        switch (kind) {
            case 0: return null;
            case 1: return false;
            case 2: return true;
            case 3: return in.getInt();
            case 4: return in.getLong();
            case 5: return in.getDouble();
            case 6: return text(in);
            case 7: {
                int count = in.getInt();
                List<Object> list = new ArrayList<>();
                for (int i = 0; i < count; i++) list.add(value(in));
                return list;
            }
            case 8: {
                int count = in.getInt();
                Fields fields = new Fields();
                for (int i = 0; i < count; i++) { int name = in.getShort() & 0xffff; fields.put(name, value(in)); }
                return fields;
            }
            case 10: {
                int count = in.getInt();
                Map<String, Object> map = new LinkedHashMap<>();
                for (int i = 0; i < count; i++) { String name = text(in); map.put(name, value(in)); }
                return map;
            }
            default: throw new IllegalArgumentException("unknown kind " + kind);
        }
    }

    private static String text(ByteBuffer in) {
        byte[] bytes = new byte[in.getInt()];
        in.get(bytes);
        return new String(bytes, StandardCharsets.UTF_8);
    }

    static byte[] write(Object value) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        write(out, value);
        return out.toByteArray();
    }

    private static void write(ByteArrayOutputStream out, Object value) {
        if (value == null) out.write(0);
        else if (value instanceof Boolean) out.write((Boolean) value ? 2 : 1);
        else if (value instanceof Integer) { out.write(3); number(out, (Integer) value, 4); }
        else if (value instanceof Long) { out.write(4); number(out, (Long) value, 8); }
        else if (value instanceof Number) { out.write(5); number(out, Double.doubleToRawLongBits(((Number) value).doubleValue()), 8); }
        else if (value instanceof String) { out.write(6); text(out, (String) value); }
        else if (value instanceof List) {
            out.write(7);
            number(out, ((List<?>) value).size(), 4);
            for (Object item : (List<?>) value) write(out, item);
        } else if (value instanceof Fields) {
            out.write(8);
            number(out, ((Fields) value).size(), 4);
            for (Map.Entry<Integer, Object> field : ((Fields) value).entrySet()) { number(out, field.getKey(), 2); write(out, field.getValue()); }
        } else if (value instanceof Map) {
            out.write(10);
            number(out, ((Map<?, ?>) value).size(), 4);
            for (Map.Entry<?, ?> field : ((Map<?, ?>) value).entrySet()) { text(out, (String) field.getKey()); write(out, field.getValue()); }
        } else throw new IllegalArgumentException("can't send " + value.getClass());
    }

    private static void text(ByteArrayOutputStream out, String value) {
        byte[] bytes = value.getBytes(StandardCharsets.UTF_8);
        number(out, bytes.length, 4);
        out.write(bytes, 0, bytes.length);
    }

    private static void number(ByteArrayOutputStream out, long value, int bytes) {
        for (int i = 0; i < bytes; i++) out.write((int) (value >>> 8 * i));
    }
}
