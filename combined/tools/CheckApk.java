import com.android.tools.smali.dexlib2.DexFileFactory;
import com.android.tools.smali.dexlib2.Opcode;
import com.android.tools.smali.dexlib2.Opcodes;
import com.android.tools.smali.dexlib2.iface.ClassDef;
import com.android.tools.smali.dexlib2.iface.Method;
import com.android.tools.smali.dexlib2.iface.instruction.Instruction;
import com.android.tools.smali.dexlib2.iface.instruction.ReferenceInstruction;
import com.android.tools.smali.dexlib2.iface.instruction.formats.Instruction21c;
import com.android.tools.smali.dexlib2.iface.reference.StringReference;

import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.TreeSet;

/** Prints what a patched APK's code does about the client choice, for verify.py to compare. */
public class CheckApk {
    public static void main(String[] args) throws Exception {
        var apk = DexFileFactory.loadDexContainer(new File(args[0]), Opcodes.getDefault());
        var wanted = new TreeSet<String>();
        for (String dex : apk.getDexEntryNames()) {
            for (ClassDef type : apk.getEntry(dex).getDexFile().getClasses()) {
                if (type.getType().startsWith("Lapp/combined/client/")) wanted.add(type.getType());
                if (!type.getType().equals("Lcom/discord/phoenix_launch/PhoenixLaunch;")) continue;
                for (Method method : type.getMethods()) {
                    if (method.getImplementation() == null) continue;
                    List<Instruction> code = new ArrayList<>();
                    method.getImplementation().getInstructions().forEach(code::add);
                    if (code.size() < 4 || !(code.get(1) instanceof ReferenceInstruction call)
                        || !call.getReference().toString().startsWith("Lapp/combined/client/ClientSwitch;->usePhoenix")) continue;
                    String choice = code.get(0) instanceof Instruction21c text && text.getReference() instanceof StringReference value
                        ? value.getString() : "?";
                    boolean returns = code.get(2).getOpcode() == Opcode.MOVE_RESULT && code.get(3).getOpcode() == Opcode.RETURN;
                    System.out.println("launcher " + method.getParameterTypes() + " default=" + choice + " returns=" + returns);
                }
            }
        }
        System.out.println("switch classes " + wanted.contains("Lapp/combined/client/ClientSwitch;")
            + " " + wanted.contains("Lapp/combined/client/ClientSwitchActivity;")
            + " " + wanted.contains("Lapp/combined/client/SharedSettings;"));
    }
}
