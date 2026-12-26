package app.combined.client;

import android.animation.ValueAnimator;
import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.audiofx.LoudnessEnhancer;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;

import org.json.JSONException;
import org.json.JSONObject;

/** What the plugin changes about sound and motion on this phone. The state is kept, for calls that start before it runs. */
public final class Phone {
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    /** Headphones stay on their music link in calls, like Bettercord's "Keep Bluetooth audio clear in calls". */
    private static volatile boolean clearBluetooth;
    static volatile boolean routed;
    private static LoudnessEnhancer booster;

    private Phone() {}

    static void after(long wait, Runnable run) {
        MAIN.postDelayed(run, wait);
    }

    static void load(Context context) {
        JSONObject saved = Store.read(context, "phone");
        if (saved != null) clearBluetooth = saved.optBoolean("bluetooth");
    }

    /** Changes only what is named. */
    static JSONObject set(Context context, JSONObject asked) throws JSONException, ReflectiveOperationException {
        JSONObject said = new JSONObject();
        if (asked.has("bluetooth")) {
            clearBluetooth = asked.getBoolean("bluetooth");
            Store.write(context, "phone", clearBluetooth ? new JSONObject().put("bluetooth", true) : new JSONObject());
        }
        if (asked.has("animation")) said.put("animation", animation(context, asked.getDouble("animation")));
        if (asked.has("volume")) said.put("volume", volume(context, asked.getDouble("volume")));
        if (asked.has("boost")) said.put("boost", boost(asked.getDouble("boost")));
        return said;
    }

    /** How long this app's animations take, times the phone's own setting. */
    private static double animation(Context context, double factor) throws ReflectiveOperationException {
        float phone = Settings.Global.getFloat(context.getContentResolver(), Settings.Global.ANIMATOR_DURATION_SCALE, 1f);
        final float scale = (float) (phone * factor);
        final java.lang.reflect.Method set = ValueAnimator.class.getMethod("setDurationScale", float.class);
        MAIN.post(new Runnable() {
            @Override
            public void run() {
                try {
                    set.invoke(null, scale);
                } catch (ReflectiveOperationException refused) {
                    android.util.Log.w("Combined", "animation speed: " + refused);
                }
            }
        });
        return scale;
    }

    /** The phone's volume for calls. Discord's own scale ends at 200%, which is as loud as the phone goes. */
    private static int volume(Context context, double level) {
        AudioManager manager = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
        int stream = manager.getMode() == AudioManager.MODE_IN_COMMUNICATION ? AudioManager.STREAM_VOICE_CALL : AudioManager.STREAM_MUSIC;
        int volume = (int) Math.round(manager.getStreamMaxVolume(stream) * Math.max(0, Math.min(level / 2, 1)));
        manager.setStreamVolume(stream, volume, 0);
        return volume;
    }

    /** Plays one of Discord's sounds on this phone only. */
    static void play(String address, final float volume) throws java.io.IOException {
        if (!address.startsWith("https://cdn.discordapp.com/")) throw new java.io.IOException("Not a sound of Discord's");
        final MediaPlayer player = new MediaPlayer();
        player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build());
        player.setDataSource(address);
        player.setVolume(volume, volume);
        player.setOnPreparedListener(new MediaPlayer.OnPreparedListener() { @Override public void onPrepared(MediaPlayer ready) { ready.start(); } });
        player.setOnCompletionListener(new MediaPlayer.OnCompletionListener() { @Override public void onCompletion(MediaPlayer done) { done.release(); } });
        player.setOnErrorListener(new MediaPlayer.OnErrorListener() { @Override public boolean onError(MediaPlayer failed, int what, int extra) { failed.release(); return true; } });
        player.prepareAsync();
    }

    /** Louder than the phone's volume goes, for everything it plays: Phoenix plays calls without telling Java which sound is theirs. */
    private static synchronized double boost(double factor) {
        if (factor <= 1) {
            if (booster != null) booster.release();
            booster = null;
            return 1;
        }
        if (booster == null) booster = new LoudnessEnhancer(0);
        booster.setTargetGain((int) Math.round(2000 * Math.log10(Math.min(factor, 5))));  // In hundredths of a decibel.
        booster.setEnabled(true);
        if (!booster.getEnabled()) throw new IllegalStateException("This phone doesn't allow it");
        return factor;
    }

    // ---- Discord's own calls to AudioManager, which this project's patch sends here ----

    public static void setMode(AudioManager manager, int mode) {
        routed = true;
        manager.setMode(mode == AudioManager.MODE_IN_COMMUNICATION && keepsMusicLink(manager) ? AudioManager.MODE_NORMAL : mode);
    }

    @SuppressWarnings("deprecation")
    public static void startBluetoothSco(AudioManager manager) {
        if (!keepsMusicLink(manager)) manager.startBluetoothSco();
    }

    public static boolean setCommunicationDevice(AudioManager manager, AudioDeviceInfo device) {
        int type = device.getType();
        if ((type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO || type == AudioDeviceInfo.TYPE_BLE_HEADSET) && keepsMusicLink(manager)) return false;
        return Build.VERSION.SDK_INT >= 31 && manager.setCommunicationDevice(device);
    }

    private static boolean keepsMusicLink(AudioManager manager) {
        if (!clearBluetooth) return false;
        try {
            for (AudioDeviceInfo device : manager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
                if (device.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP) return true;
            }
        } catch (RuntimeException refused) {
            // Then calls sound as Discord wants them to.
        }
        return false;
    }
}
