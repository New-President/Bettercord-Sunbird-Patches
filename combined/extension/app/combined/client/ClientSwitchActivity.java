package app.combined.client;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.AlertDialog;
import android.content.ComponentName;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.os.Bundle;
import android.os.Process;
import android.widget.Toast;

import java.util.List;

/**
 * The "Switch client" launcher icon. It has its own process and icon so that it still opens when the
 * client in use fails to start.
 */
public final class ClientSwitchActivity extends Activity {
    static final String DEFAULT_META = "app.combined.client.default";

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        final String[] clients = {ClientSwitch.CLASSIC, ClientSwitch.PHOENIX};
        final String[] labels = {
            ClientSwitch.hasBettercord(this)
                ? "Bettercord (classic Discord)" : "Classic Discord (Bettercord isn't in this build)",
            "Sunbird (Discord's new Phoenix client)",
        };
        final int now = ClientSwitch.PHOENIX.equals(ClientSwitch.current(this, buildDefault())) ? 1 : 0;
        new AlertDialog.Builder(this)
            .setTitle("Start Discord with")
            .setSingleChoiceItems(labels, now, new DialogInterface.OnClickListener() {
                @Override
                public void onClick(DialogInterface dialog, int which) {
                    dialog.dismiss();
                    start(clients[which]);
                }
            })
            .setNegativeButton(android.R.string.cancel, new DialogInterface.OnClickListener() {
                @Override
                public void onClick(DialogInterface dialog, int which) {
                    finishAndRemoveTask();
                }
            })
            .setOnCancelListener(new DialogInterface.OnCancelListener() {
                @Override
                public void onCancel(DialogInterface dialog) {
                    finishAndRemoveTask();
                }
            })
            .show();
    }

    private void start(String client) {
        if (!ClientSwitch.choose(this, client)) {
            Toast.makeText(this, "Couldn't save the choice", Toast.LENGTH_LONG).show();
            finishAndRemoveTask();
            return;
        }
        endOtherProcesses();
        Intent discord = discordIntent();
        if (discord != null) startActivity(discord);
        finishAndRemoveTask();
    }

    /** The client is picked once per process, so a running Discord has to end first. */
    private void endOtherProcesses() {
        ActivityManager manager = (ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
        List<ActivityManager.RunningAppProcessInfo> running = manager.getRunningAppProcesses();
        if (running == null) return;
        for (ActivityManager.RunningAppProcessInfo process : running) {
            if (process.uid == Process.myUid() && process.pid != Process.myPid()) Process.killProcess(process.pid);
        }
    }

    /** Discord's launcher entry. getLaunchIntentForPackage could answer with this activity instead. */
    private Intent discordIntent() {
        Intent query = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setPackage(getPackageName());
        for (ResolveInfo entry : getPackageManager().queryIntentActivities(query, 0)) {
            if (!getClass().getName().equals(entry.activityInfo.name)) {
                return Intent.makeRestartActivityTask(new ComponentName(getPackageName(), entry.activityInfo.name));
            }
        }
        return null;
    }

    private String buildDefault() {
        try {
            Bundle meta = getPackageManager()
                .getActivityInfo(getComponentName(), PackageManager.GET_META_DATA).metaData;
            String value = meta == null ? null : meta.getString(DEFAULT_META);
            return value == null ? ClientSwitch.AUTO : value;
        } catch (PackageManager.NameNotFoundException impossible) {
            return ClientSwitch.AUTO;
        }
    }
}
