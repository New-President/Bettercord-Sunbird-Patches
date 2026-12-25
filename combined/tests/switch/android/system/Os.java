package android.system;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

public class Os {
    public static void rename(String from, String to) throws ErrnoException {
        try {
            Files.move(Path.of(from), Path.of(to), StandardCopyOption.REPLACE_EXISTING);
        } catch (java.io.IOException failed) {
            throw new ErrnoException();
        }
    }
}
