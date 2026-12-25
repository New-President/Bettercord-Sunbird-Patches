package app.combined.client;

import android.content.Context;

import org.json.JSONObject;

import java.nio.file.Files;
import java.nio.file.Path;

/** Moves settings between the two clients' files the way a phone would. */
public final class SharedSettingsTest {
    private static Path files, classic, backup, themes, plugin;

    private static void fresh() throws Exception {
        files = Files.createTempDirectory("switch");
        classic = files.resolve("bettercord-settings.json");
        backup = files.resolve("bettercord-settings.bak.json");
        themes = files.resolve("bettercord-themes.json");
        plugin = files.resolve("phoenix/storage/Bettercord.json");
    }

    private static void put(Path file, String json) throws Exception {
        Files.createDirectories(file.getParent());
        Files.writeString(file, json);
    }

    private static void sync(boolean phoenix) throws Exception {
        new SharedSettings(new Context(files.toFile())).sync(phoenix);
    }

    private static void same(Path file, String json) throws Exception {
        String found = Files.exists(file) ? Files.readString(file) : null;
        if (found == null ? json != null : json == null || !new JSONObject(found).similar(new JSONObject(json)))
            throw new AssertionError(file.getFileName() + "\n is     " + found + "\n not    " + json);
    }

    public static void main(String[] args) throws Exception {
        // The classic client alone: nothing appears.
        fresh();
        sync(false);
        same(classic, null); same(plugin, null);

        // Phoenix alone, before Bettercord ever saved anything.
        sync(true);
        same(classic, null); same(plugin, "{\"base\":{},\"discord\":\"359.24 - Stable\"}");

        // Classic to Phoenix, themes included. The plugin's own keys stay.
        fresh();
        put(classic, "{\"a\":true,\"text\":\"\u00e9 \u65e5\",\"list\":[1,2.5,null],\"reviewAuth\":{\"account\":\"1\"}}");
        put(themes, "{\"version\":1,\"active\":\"x\",\"themes\":[]}");
        put(plugin, "{\"wp\":1,\"base\":{\"old\":1}}");
        sync(true);
        same(plugin, "{\"wp\":1,\"discord\":\"359.24 - Stable\",\"base\":{\"a\":true,\"text\":\"\u00e9 \u65e5\",\"list\":[1,2.5,null],"
            + "\"reviewAuth\":{\"account\":\"1\"},\"themesFile\":{\"version\":1,\"active\":\"x\",\"themes\":[]}}}");

        // Back again: what changed there is merged, once, and nothing else is touched.
        put(plugin, "{\"wp\":1,\"base\":{\"a\":true},\"outbox\":{\"a\":false,\"n\":null,\"themesFile\":{\"version\":1,\"active\":\"y\",\"themes\":[]}}}");
        sync(false);
        same(classic, "{\"a\":false,\"n\":null,\"text\":\"\u00e9 \u65e5\",\"list\":[1,2.5,null],\"reviewAuth\":{\"account\":\"1\"}}");
        same(themes, "{\"version\":1,\"active\":\"y\",\"themes\":[]}");
        same(plugin, "{\"wp\":1,\"base\":{\"a\":true},\"outbox\":{}}");
        put(classic, "{\"a\":true}");
        sync(false);
        same(classic, "{\"a\":true}");

        // Phoenix twice in a row: its own changes reach the file and come back as the base.
        put(plugin, "{\"outbox\":{\"b\":2}}");
        sync(true);
        same(classic, "{\"a\":true,\"b\":2}");
        same(plugin, "{\"outbox\":{},\"discord\":\"359.24 - Stable\",\"base\":{\"a\":true,\"b\":2,\"themesFile\":{\"version\":1,\"active\":\"y\",\"themes\":[]}}}");

        // A damaged settings file: the classic client's own backup counts.
        put(classic, "{\"a\":tr");
        put(backup, "{\"a\":true,\"kept\":1}");
        put(plugin, "{\"outbox\":{\"b\":3}}");
        sync(false);
        same(classic, "{\"a\":true,\"kept\":1,\"b\":3}");

        // Only a theme changed: the settings file isn't written.
        fresh();
        put(plugin, "{\"outbox\":{\"themesFile\":{\"version\":1,\"active\":\"\",\"themes\":[]}}}");
        sync(false);
        same(classic, null); same(themes, "{\"version\":1,\"active\":\"\",\"themes\":[]}");

        // A damaged plugin file is replaced, not a reason to lose the settings.
        put(classic, "{\"a\":1}"); put(plugin, "nonsense");
        sync(true);
        same(classic, "{\"a\":1}");
        System.out.println("shared settings ok");
    }
}
