package tools.sunbird.patches

import app.morphe.patcher.extensions.InstructionExtensions.addInstructions
import app.morphe.patcher.patch.PatchException
import app.morphe.patcher.patch.document
import app.morphe.patcher.patch.mutableClassDefBy
import app.morphe.patcher.patch.patch
import app.morphe.patcher.patch.stringOption
import com.android.tools.smali.dexlib2.iface.Method
import com.android.tools.smali.dexlib2.iface.instruction.ReferenceInstruction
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

/**
 * Stands in for Sunbird's own `launcherPatch`, which makes Discord always start Phoenix. Bettercord's
 * patches run in the React Native client, so in a build with both, that would leave Bettercord unreachable.
 */
@Suppress("unused")
val launcherPatch = patch(
    name = "Client switcher",
    description = "Adds a \"Switch client\" icon that picks what Discord starts with: Bettercord (classic Discord) " +
        "or Sunbird (Discord's Phoenix client). The two can't run at the same time. Always applied with Sunbird.",
    default = true,
) {
    compatibleWith(Constants.COMPATIBILITY_DISCORD)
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
        description = "The client Discord starts with until you pick one with the Switch client icon.",
        required = true,
    ) { it in setOf("auto", "classic", "phoenix") }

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
                "theme" to "@android:style/Theme.DeviceDefault.Dialog.NoActionBar",
                "excludeFromRecents" to "true",
                "exported" to "true",
            )
            element("meta-data", activity, "name" to DEFAULT_META, "value" to client)
            val filter = element("intent-filter", activity)
            element("action", filter, "name" to "android.intent.action.MAIN")
            element("category", filter, "name" to "android.intent.category.LAUNCHER")
        }
    }
}
