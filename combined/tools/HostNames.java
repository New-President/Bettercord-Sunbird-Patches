import com.android.tools.smali.dexlib2.DexFileFactory;
import com.android.tools.smali.dexlib2.Opcodes;
import com.android.tools.smali.dexlib2.iface.ClassDef;
import com.android.tools.smali.dexlib2.iface.Method;
import com.android.tools.smali.dexlib2.iface.instruction.FiveRegisterInstruction;
import com.android.tools.smali.dexlib2.iface.instruction.Instruction;
import com.android.tools.smali.dexlib2.iface.instruction.OneRegisterInstruction;
import com.android.tools.smali.dexlib2.iface.instruction.ReferenceInstruction;
import com.android.tools.smali.dexlib2.iface.instruction.RegisterRangeInstruction;
import com.android.tools.smali.dexlib2.iface.reference.StringReference;
import java.io.File;
import java.util.HashMap;
import java.util.Map;

/**
 * Prints the numbers Phoenix gives its host calls and fields in one Discord build, one "name number" a line. They
 * change between builds, and a plugin can only call a host method by number. Same rule as Sunbird's own reader
 * (crates/patcher/src/dex.rs): one method joins string constants, in the order of a filled-new-array, and a name's
 * number is its line. Usage: HostNames base.apk
 */
public final class HostNames {
    private static final String ANCHOR = "\nLinking.openURL\n";

    public static void main(String[] args) throws Exception {
        var container = DexFileFactory.loadDexContainer(new File(args[0]), Opcodes.getDefault());
        for (String entry : container.getDexEntryNames()) {
            for (ClassDef type : container.getEntry(entry).getDexFile().getClasses()) {
                for (Method method : type.getMethods()) {
                    String table = table(method);
                    if (table == null) continue;
                    String[] lines = table.split("\n", -1);
                    StringBuilder out = new StringBuilder();
                    for (int i = 0; i < lines.length; i++) if (!lines[i].isEmpty()) out.append(lines[i]).append(' ').append(i).append('\n');
                    System.out.print(out);
                    return;
                }
            }
        }
        System.err.println("no host name table in this build");
        System.exit(1);
    }

    private static String table(Method method) {
        if (method.getImplementation() == null) return null;
        Map<Integer, String> held = new HashMap<>();
        String alone = null;
        boolean anchored = false;
        for (Instruction instruction : method.getImplementation().getInstructions()) {
            if (instruction instanceof ReferenceInstruction && ((ReferenceInstruction) instruction).getReference() instanceof StringReference
                && instruction instanceof OneRegisterInstruction) {
                String text = ((StringReference) ((ReferenceInstruction) instruction).getReference()).getString();
                held.put(((OneRegisterInstruction) instruction).getRegisterA(), text);
                if (text.contains(ANCHOR)) { anchored = true; if (alone == null) alone = text; }
                continue;
            }
            switch (instruction.getOpcode()) {
                case FILLED_NEW_ARRAY: case FILLED_NEW_ARRAY_RANGE: break;
                default: continue;
            }
            if (!anchored) continue;
            StringBuilder joined = new StringBuilder();
            boolean whole = true;
            for (int register : registers(instruction)) {
                String part = held.get(register);
                if (part == null) { whole = false; break; }
                joined.append(part);
            }
            if (whole && joined.indexOf(ANCHOR) >= 0) return joined.toString();
        }
        return alone;
    }

    private static int[] registers(Instruction instruction) {
        if (instruction instanceof RegisterRangeInstruction) {
            RegisterRangeInstruction range = (RegisterRangeInstruction) instruction;
            int[] out = new int[range.getRegisterCount()];
            for (int i = 0; i < out.length; i++) out[i] = range.getStartRegister() + i;
            return out;
        }
        FiveRegisterInstruction five = (FiveRegisterInstruction) instruction;
        int[] all = {five.getRegisterC(), five.getRegisterD(), five.getRegisterE(), five.getRegisterF(), five.getRegisterG()};
        return java.util.Arrays.copyOf(all, five.getRegisterCount());
    }
}
