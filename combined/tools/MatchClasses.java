import com.android.tools.smali.dexlib2.DexFileFactory;
import com.android.tools.smali.dexlib2.Opcodes;
import com.android.tools.smali.dexlib2.iface.ClassDef;
import com.android.tools.smali.dexlib2.iface.Method;
import com.android.tools.smali.dexlib2.iface.instruction.Instruction;
import com.android.tools.smali.dexlib2.iface.instruction.OffsetInstruction;
import com.android.tools.smali.dexlib2.iface.instruction.ReferenceInstruction;
import com.android.tools.smali.dexlib2.iface.instruction.SwitchElement;
import com.android.tools.smali.dexlib2.iface.instruction.SwitchPayload;
import com.android.tools.smali.dexlib2.iface.instruction.WideLiteralInstruction;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Pattern;

/**
 * Follows classes with shrunk names from one Discord build to another, for port.py. Discord's shrinker hands
 * out short names anew for each build, so a name that still exists can belong to another class.
 *
 *     java -cp morphe.jar MatchClasses.java old.apk new.apk descriptors.txt
 *
 * Prints "class old new how", "absent old" for what the old build doesn't have either, "lost old", and for
 * lambdas the shrinker merged into one class "case class old new".
 */
public class MatchClasses {
    /** A whole descriptor, so that the L in "ArrayList;" doesn't start one. */
    private static final Pattern TYPE = Pattern.compile("L((?:[\\w$-]+/)*)([\\w$-]+);");
    private static final Pattern SHRUNK = Pattern.compile("[a-z][a-z0-9]{0,2}(?:\\$[a-z0-9]{1,3})?");

    public static void main(String[] args) throws Exception {
        var before = read(args[0]);
        var after = read(args[1]);
        var votes = votes(before, after);
        var byContents = new HashMap<List<String>, TreeSet<String>>();
        after.values().stream().filter(type -> isShrunk(type.getType()))
            .forEach(type -> byContents.computeIfAbsent(describe(type), any -> new TreeSet<>()).add(type.getType()));
        for (String name : new TreeSet<>(Files.readAllLines(Path.of(args[2])))) {
            var old = before.get(name);
            if (old == null) { System.out.println("absent " + name); continue; }
            if (!isShrunk(name)) {
                System.out.println(after.containsKey(name) ? "class " + name + " " + name + " kept" : "lost " + name);
                continue;
            }
            var equal = byContents.getOrDefault(describe(old), new TreeSet<>());
            var voted = votes.getOrDefault(name, Map.of()).entrySet().stream()
                .sorted(Map.Entry.<String, Integer>comparingByValue(Comparator.reverseOrder())).toList();
            boolean clear = !voted.isEmpty() && (voted.size() == 1 || voted.get(0).getValue() > 4 * voted.get(1).getValue());
            if (clear && (equal.isEmpty() || equal.contains(voted.get(0).getKey()))) {
                System.out.println("class " + name + " " + voted.get(0).getKey() + (equal.isEmpty() ? " used" : " equal") + " " + voted.get(0).getValue());
                if (equal.isEmpty() && after.containsKey(voted.get(0).getKey()))
                    cases(old, after.get(voted.get(0).getKey())).forEach((from, to) -> System.out.println("case " + name + " " + from + " " + to));
            } else if (voted.isEmpty() && equal.size() == 1) System.out.println("class " + name + " " + equal.first() + " equal 0");
            else {
                var like = mostAlike(old, after);
                if (like == null) System.out.println("lost " + name + " equal=" + equal + " used=" + voted);
                else {
                    System.out.println("class " + name + " " + like.getType() + " alike");
                    cases(old, like).forEach((from, to) -> System.out.println("case " + name + " " + from + " " + to));
                }
            }
        }
    }

    static Map<String, ClassDef> read(String apk) throws Exception {
        var classes = new HashMap<String, ClassDef>();
        var container = DexFileFactory.loadDexContainer(new File(apk), Opcodes.getDefault());
        for (String dex : container.getDexEntryNames())
            for (ClassDef type : container.getEntry(dex).getDexFile().getClasses()) classes.putIfAbsent(type.getType(), type);
        return classes;
    }

    static boolean isShrunk(String descriptor) {
        var match = TYPE.matcher(descriptor);
        return match.matches() && SHRUNK.matcher(match.group(2)).matches();
    }

    static String clean(String text) {
        return TYPE.matcher(text).replaceAll(match -> SHRUNK.matcher(match.group(2)).matches() ? "L?;" : java.util.regex.Matcher.quoteReplacement(match.group()));
    }

    static List<String> shrunk(String text) {
        return TYPE.matcher(text).results().map(match -> match.group()).filter(MatchClasses::isShrunk).toList();
    }

    static String code(Iterable<? extends Instruction> instructions) {
        var code = new StringBuilder();
        for (Instruction instruction : instructions) {
            code.append(instruction.getOpcode().name);
            if (instruction instanceof ReferenceInstruction reference) code.append(' ').append(reference.getReference());
            // Resource numbers move with every build.
            if (instruction instanceof WideLiteralInstruction literal && (literal.getWideLiteral() >>> 24) != 0x7f)
                code.append(' ').append(literal.getWideLiteral());
            code.append('\n');
        }
        return code.toString();
    }

    static String code(Method method) {
        return method.getImplementation() == null ? "" : code(method.getImplementation().getInstructions());
    }

    static List<String> describe(ClassDef type) {
        var lines = new ArrayList<String>();
        lines.add("extends " + clean(type.getSuperclass() + " " + type.getInterfaces()));
        type.getFields().forEach(field -> lines.add("field " + field.getAccessFlags() + " " + clean(field.toString())));
        for (Method method : type.getMethods())
            lines.add("method " + method.getAccessFlags() + " " + clean(method.toString()) + " " + clean(code(method)).hashCode());
        lines.sort(null);
        return lines;
    }

    /** Methods of classes that kept their name and code name the same classes at the same places. */
    static Map<String, Map<String, Integer>> votes(Map<String, ClassDef> before, Map<String, ClassDef> after) {
        var votes = new HashMap<String, Map<String, Integer>>();
        for (ClassDef old : before.values()) {
            var now = after.get(old.getType());
            if (now == null || isShrunk(old.getType())) continue;
            var methods = unique(now);
            unique(old).forEach((key, method) -> {
                var other = methods.get(key);
                if (other == null) return;
                String left = method + "\n" + code(method), right = other + "\n" + code(other);
                if (!clean(left).equals(clean(right))) return;
                var from = shrunk(left);
                var to = shrunk(right);
                for (int i = 0; i < from.size(); i++) votes.computeIfAbsent(from.get(i), any -> new HashMap<>()).merge(to.get(i), 1, Integer::sum);
            });
        }
        return votes;
    }

    static Map<String, Method> unique(ClassDef type) {
        var methods = new HashMap<String, Method>();
        var twice = new HashSet<String>();
        for (Method method : type.getMethods()) if (methods.put(clean(method.toString()), method) != null) twice.add(clean(method.toString()));
        methods.keySet().removeAll(twice);
        return methods;
    }

    static ClassDef mostAlike(ClassDef old, Map<String, ClassDef> after) {
        var wanted = references(old);
        if (wanted.size() < 20) return null;
        String shape = shape(old);
        ClassDef best = null;
        double first = 0, second = 0;
        for (ClassDef type : after.values()) {
            if (!isShrunk(type.getType()) || !shape(type).equals(shape)) continue;
            var found = references(type);
            var both = new HashSet<>(found);
            both.retainAll(wanted);
            double score = both.size() / (double) (found.size() + wanted.size() - both.size());
            if (score > first) { second = first; first = score; best = type; }
            else second = Math.max(second, score);
        }
        return first > 0.5 && first > 2 * second ? best : null;
    }

    static String shape(ClassDef type) {
        var fields = new TreeSet<String>();
        type.getFields().forEach(field -> fields.add(clean(field.toString())));
        return type.getInterfaces() + " " + clean(type.getInterfaces().toString()) + fields;
    }

    static Set<String> references(ClassDef type) {
        var found = new HashSet<String>();
        for (Method method : type.getMethods())
            for (String line : code(method).split("\n")) if (line.contains("->") && line.contains(";") && !clean(line).equals("L?;")) found.add(clean(line));
        return found;
    }

    /** Which case of a merged class went where, by the code each one runs. */
    static Map<Integer, Integer> cases(ClassDef old, ClassDef now) {
        var from = bodies(old);
        var to = bodies(now);
        var moved = new TreeMap<Integer, Integer>();
        from.forEach((key, body) -> {
            var same = to.entrySet().stream().filter(entry -> entry.getValue().equals(body)).map(Map.Entry::getKey).toList();
            if (same.size() == 1) moved.put(key, same.get(0));
        });
        return moved;
    }

    static Map<Integer, String> bodies(ClassDef type) {
        var bodies = new TreeMap<Integer, String>();
        for (Method method : type.getMethods()) {
            if (method.getImplementation() == null || !method.getName().equals("invoke")) continue;
            var at = new TreeMap<Integer, Instruction>();
            int offset = 0;
            for (Instruction instruction : method.getImplementation().getInstructions()) { at.put(offset, instruction); offset += instruction.getCodeUnits(); }
            // The first switch is the one over the merged lambdas.
            for (var entry : at.entrySet()) {
                if (!entry.getValue().getOpcode().name.endsWith("-switch")) continue;
                var payload = (SwitchPayload) at.get(entry.getKey() + ((OffsetInstruction) entry.getValue()).getCodeOffset());
                var starts = new TreeSet<Integer>();
                for (SwitchElement element : payload.getSwitchElements()) starts.add(entry.getKey() + element.getOffset());
                for (SwitchElement element : payload.getSwitchElements()) {
                    int start = entry.getKey() + element.getOffset();
                    Integer end = starts.higher(start);
                    bodies.put(element.getKey(), clean(code(at.subMap(start, end == null ? offset : end).values())));
                }
                return bodies;
            }
        }
        return bodies;
    }
}
