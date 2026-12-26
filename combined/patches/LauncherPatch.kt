package tools.sunbird.patches

import app.morphe.patcher.extensions.InstructionExtensions.addInstructions
import app.morphe.patcher.extensions.InstructionExtensions.addInstructionsWithLabels
import app.morphe.patcher.extensions.InstructionExtensions.replaceInstruction
import app.morphe.patcher.patch.PatchException
import app.morphe.patcher.patch.booleanOption
import app.morphe.patcher.patch.bytecodePatch
import app.morphe.patcher.patch.document
import app.morphe.patcher.patch.mutableClassDefBy
import app.morphe.patcher.patch.patch
import app.morphe.patcher.patch.stringOption
import com.android.tools.smali.dexlib2.AccessFlags
import com.android.tools.smali.dexlib2.Opcode
import com.android.tools.smali.dexlib2.iface.ClassDef
import com.android.tools.smali.dexlib2.iface.Method
import com.android.tools.smali.dexlib2.iface.instruction.FiveRegisterInstruction
import com.android.tools.smali.dexlib2.iface.instruction.OneRegisterInstruction
import com.android.tools.smali.dexlib2.iface.instruction.ReferenceInstruction
import com.android.tools.smali.dexlib2.iface.reference.MethodReference
import com.android.tools.smali.dexlib2.iface.reference.StringReference
import org.w3c.dom.Element

private const val PHOENIX_LAUNCH = "Lcom/discord/phoenix_launch/PhoenixLaunch;"
private const val SWITCH = "Lapp/combined/client/ClientSwitch;"
private const val SWITCH_ACTIVITY = "app.combined.client.ClientSwitchActivity"
private const val DEFAULT_META = "app.combined.client.default"

/** Same rule as Sunbird's own patcher (`crates/patcher/src/dex.rs`): it fits Stable and Alpha builds. */
private val LAUNCHER_PARAMETERS = setOf("Landroid/content/Context;", "Landroid/content/ContextWrapper;")

private fun Method.picksPhoenix() =
    returnType == "Z" && parameterTypes.singleOrNull()?.toString() in LAUNCHER_PARAMETERS &&
        implementation?.instructions?.any {
            ((it as? ReferenceInstruction)?.reference as? StringReference)?.string == "phoenix"
        } == true

private const val GUEST_HOST = "Lcom/discord/nativeapp/leyline/bridge/GuestHost;"
private const val MEDIA_HOST = "Lcom/discord/media/MobileMediaHost;"
private const val ENGINE = "Lapp/combined/client/Engine;"
private const val GATEWAY = "Lapp/combined/client/Gateway;"
private const val PHONE = "Lapp/combined/client/Phone;"
private const val INCOMING = "Lapp/combined/client/Incoming;"
private const val LOOKS = "Lapp/combined/client/Looks;"
private const val AUDIO = "Landroid/media/AudioManager;"
private const val BITMAP = "Landroid/graphics/Bitmap;"
private const val OPEN_ASSET = "Landroid/content/res/AssetManager;->open(Ljava/lang/String;)Ljava/io/InputStream;"

/** Phoenix's own code, which picks how a call reaches your headphones. The classic client's is Bettercord's to change. */
private val PHOENIX_CODE = listOf("Lcom/discord/media/audio/", "Lcom/discord/nativeapp/")
private val AUDIO_CALLS = mapOf(
    "$AUDIO->setMode(I)V" to "$PHONE->setMode(${AUDIO}I)V",
    "$AUDIO->startBluetoothSco()V" to "$PHONE->startBluetoothSco($AUDIO)V",
    "$AUDIO->setCommunicationDevice(Landroid/media/AudioDeviceInfo;)Z" to
        "$PHONE->setCommunicationDevice(${AUDIO}Landroid/media/AudioDeviceInfo;)Z",
)

private val Method.isStatic get() = AccessFlags.STATIC.isSet(accessFlags)
private fun Method.takes(vararg types: String) = parameterTypes.map(CharSequence::toString) == types.toList()

/** Shows one of Phoenix's icons in a view, and says whether it knew the icon. */
private fun Method.showsIcon() = isStatic && returnType == "Z" && takes("Landroid/widget/ImageView;", "Ljava/lang/String;", "Z")

/** Makes a picture of one of Phoenix's icons. */
private fun Method.drawsIcon() = isStatic && returnType == BITMAP && takes("I", "Ljava/lang/String;")

/** Puts together what GuestHost hands to Phoenix: a header, the arguments, and a body. */
private fun Method.framesBefore(): List<Int> {
    val insns = implementation?.instructions?.toList().orEmpty()
    val helper = insns.withIndex().filter { (_, call) ->
        val built = (call as? ReferenceInstruction)?.reference as? MethodReference
        call.opcode == Opcode.INVOKE_STATIC && built != null && built.returnType == "[B" && built.parameterTypes.size == 3 &&
            built.parameterTypes.drop(1).all { it.toString() == "[B" }
    }.map { it.index + 1 }
    if (helper.isNotEmpty()) return helper
    // In some builds R8 inlines that helper into ByteBuffer.put([B) + ByteBuffer.array()[B.
    return insns.withIndex().filter { (_, call) ->
        val built = (call as? ReferenceInstruction)?.reference as? MethodReference
        call.opcode == Opcode.INVOKE_VIRTUAL && built?.toString() == "Ljava/nio/ByteBuffer;->array()[B"
    }.map { it.index + 1 }
}

/**
 * What Bettercord's plugin can't reach through Sunbird: what Phoenix tells Discord's connection about you, and how
 * calls sound. Discord starts and works without either, so a build where they moved only loses the settings that need
 * them; the plugin says so on their pages, and `combined/tools/verify.py` fails for the builds this project supports.
 */
private val phoenixHooks = bytecodePatch {
    execute {
        val callers = mutableListOf<ClassDef>()
        var pictures: ClassDef? = null
        var host = false
        var media = false
        classDefForEach { type ->
            if (type.type == GUEST_HOST) host = true
            if (type.type == MEDIA_HOST) media = true
            if (type.type.startsWith("Lcom/discord/nativeapp/") && type.methods.any { it.showsIcon() } && type.methods.any { it.drawsIcon() }) pictures = type
            if (PHOENIX_CODE.any(type.type::startsWith) && type.methods.any { method ->
                    method.implementation?.instructions?.any { (it as? ReferenceInstruction)?.reference?.toString() in AUDIO_CALLS } == true
                }
            ) callers += type
        }
        if (host) {
            mutableClassDefBy(GUEST_HOST).methods
                .singleOrNull { it.name == "invoke" && it.returnType == "[B" && it.parameterTypes.map(CharSequence::toString) == listOf("[B") }
                ?.addInstructions(
                    0,
                    """
                        invoke-static/range { p0 .. p1 }, $GATEWAY->outgoing(Ljava/lang/Object;[B)[B
                        move-result-object p1
                    """,
                )
            for (method in mutableClassDefBy(GUEST_HOST).methods) {
                for (at in method.framesBefore().asReversed()) {
                    val result = method.implementation!!.instructions[at]
                    if (result.opcode != Opcode.MOVE_RESULT_OBJECT) continue
                    val frame = (result as OneRegisterInstruction).registerA
                    method.addInstructions(
                        at + 1,
                        """
                            invoke-static/range { v$frame .. v$frame }, $INCOMING->frame([B)[B
                            move-result-object v$frame
                        """,
                    )
                }
            }
        }
        if (media) {
            for (method in mutableClassDefBy(MEDIA_HOST).methods.filter { it.name == "<init>" }) {
                val end = method.implementation!!.instructions.indexOfLast { it.opcode == Opcode.RETURN_VOID }
                method.addInstructions(end, "invoke-static/range { p0 .. p0 }, $ENGINE->created(Ljava/lang/Object;)V")
            }
        }
        pictures?.let { found ->
            for (method in mutableClassDefBy(found).methods) {
                method.implementation?.instructions?.toList()?.forEachIndexed { at, call ->
                    if (call.opcode != Opcode.INVOKE_VIRTUAL || (call as ReferenceInstruction).reference.toString() != OPEN_ASSET) return@forEachIndexed
                    call as FiveRegisterInstruction
                    method.replaceInstruction(at, "invoke-static { v${call.registerC}, v${call.registerD} }, $LOOKS->open(Landroid/content/res/AssetManager;Ljava/lang/String;)Ljava/io/InputStream;")
                }
                if (method.showsIcon()) {
                    method.addInstructionsWithLabels(
                        0,
                        """
                            invoke-static/range { p0 .. p1 }, $LOOKS->icon(Landroid/widget/ImageView;Ljava/lang/String;)Z
                            move-result v0
                            if-eqz v0, :discord
                            return v0
                            :discord
                            nop
                        """,
                    )
                }
                if (method.drawsIcon()) {
                    method.addInstructionsWithLabels(
                        0,
                        """
                            invoke-static/range { p0 .. p1 }, $LOOKS->icon(ILjava/lang/String;)$BITMAP
                            move-result-object v0
                            if-eqz v0, :discord
                            return-object v0
                            :discord
                            nop
                        """,
                    )
                }
            }
        }
        for (caller in callers) {
            for (method in mutableClassDefBy(caller).methods) {
                method.implementation?.instructions?.toList()?.forEachIndexed { at, call ->
                    val instead = AUDIO_CALLS[(call as? ReferenceInstruction)?.reference?.toString()]
                    if (instead == null || call.opcode != Opcode.INVOKE_VIRTUAL) return@forEachIndexed
                    call as FiveRegisterInstruction
                    val registers = listOf(call.registerC, call.registerD).take(call.registerCount)
                    method.replaceInstruction(at, "invoke-static { ${registers.joinToString { "v$it" }} }, $instead")
                }
            }
        }
    }
}

/**
 * Stands in for Sunbird's own `launcherPatch`, which makes Discord always start Phoenix. Bettercord's
 * patches run in the React Native client, so in a build with both, that would leave Bettercord unreachable.
 */
@Suppress("unused")
val launcherPatch = patch(
    name = "Client switcher",
    description = "Adds \"Switch client\" to Bettercord's settings in both clients, and to the menu when Discord's icon is " +
        "held: it picks between Bettercord (classic Discord) and Sunbird (Discord's Phoenix client). The two can't " +
        "run at the same time, and share one set of Bettercord settings. Always applied with Sunbird.",
    default = true,
) {
    compatibleWith(Constants.COMPATIBILITY_DISCORD)
    dependsOn(phoenixHooks)
    extendWith("extensions/client-switch.mpe")

    val defaultClient = stringOption(
        key = "defaultClient",
        default = "auto",
        values = mapOf(
            "Automatic (Bettercord if it's in the build, otherwise Sunbird)" to "auto",
            "Bettercord (classic Discord)" to "classic",
            "Sunbird (Phoenix)" to "phoenix",
        ),
        title = "First start",
        description = "The client Discord starts with until you pick one with Switch client.",
        required = true,
    ) { it in setOf("auto", "classic", "phoenix") }

    val launcherIcon = booleanOption(
        key = "launcherIcon",
        default = false,
        title = "Separate icon",
        description = "Also puts a \"Switch client\" icon next to Discord's in the app list.",
        required = true,
    )

    execute {
        val client = defaultClient.value ?: "auto"
        val launcher = mutableClassDefBy(PHOENIX_LAUNCH).methods.filter { it.picksPhoenix() }
        if (launcher.size != 1) {
            throw PatchException("Expected one Phoenix launcher method in this Discord build, found ${launcher.size}.")
        }
        val method = launcher.single()
        if (method.implementation!!.registerCount !in 3..16) {
            throw PatchException("Unexpected register count in Discord's Phoenix launcher method.")
        }
        method.addInstructions(
            0,
            """
                const-string v0, "$client"
                invoke-static { p0, v0 }, $SWITCH->usePhoenix(Landroid/content/Context;Ljava/lang/String;)Z
                move-result v0
                return v0
            """,
        )

        document("AndroidManifest.xml").use { manifest ->
            fun element(tag: String, parent: Element, vararg attributes: Pair<String, String>) =
                manifest.createElement(tag).also { child ->
                    attributes.forEach { (name, value) -> child.setAttribute("android:$name", value) }
                    parent.appendChild(child)
                }

            val application = manifest.getElementsByTagName("application").item(0) as Element
            val activity = element(
                "activity", application,
                "name" to SWITCH_ACTIVITY,
                "label" to "Switch client",
                "process" to ":client_switch",
                "taskAffinity" to "",
                "theme" to "@android:style/Theme.Translucent.NoTitleBar",
                "excludeFromRecents" to "true",
                "exported" to "true",
            )
            element("meta-data", activity, "name" to DEFAULT_META, "value" to client)
            // Reached from inside both clients. Not browsable, so no website can open it.
            val link = element("intent-filter", activity)
            element("action", link, "name" to "android.intent.action.VIEW")
            element("category", link, "name" to "android.intent.category.DEFAULT")
            element("data", link, "scheme" to "combined-client", "host" to "switch")
            if (launcherIcon.value == true) {
                val filter = element("intent-filter", activity)
                element("action", filter, "name" to "android.intent.action.MAIN")
                element("category", filter, "name" to "android.intent.category.LAUNCHER")
            }
        }
    }
}
