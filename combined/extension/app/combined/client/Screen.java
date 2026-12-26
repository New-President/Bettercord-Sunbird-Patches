package app.combined.client;

import android.app.Activity;
import android.app.Application;
import android.content.Context;
import android.os.Bundle;

import java.lang.ref.WeakReference;

/** The screen of Discord's that is open, for what Android only does from one. */
final class Screen {
    private static volatile WeakReference<Activity> open = new WeakReference<>(null);

    private Screen() {}

    static Activity now() {
        Activity activity = open.get();
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) throw new IllegalStateException("Open Discord first");
        return activity;
    }

    static void watch(final Context context) {
        // The app itself doesn't exist yet when this runs.
        Phone.after(0, new Runnable() {
            @Override
            public void run() {
                Context app = context.getApplicationContext() != null ? context.getApplicationContext() : context;
                if (app instanceof Application) ((Application) app).registerActivityLifecycleCallbacks(new Watcher());
            }
        });
    }

    private static final class Watcher implements Application.ActivityLifecycleCallbacks {
        @Override public void onActivityCreated(Activity activity, Bundle state) { open = new WeakReference<>(activity); }
        @Override public void onActivityStarted(Activity activity) {}
        @Override public void onActivityResumed(Activity activity) { open = new WeakReference<>(activity); }
        @Override public void onActivityPaused(Activity activity) {}
        @Override public void onActivityStopped(Activity activity) {}
        @Override public void onActivitySaveInstanceState(Activity activity, Bundle state) {}
        @Override public void onActivityDestroyed(Activity activity) {}
    }
}
