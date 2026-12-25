"""Runs the client switch's settings code on a computer, with stand-ins for the parts of Android it uses."""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "tools"))
from common import TOOLS, classpath, download  # noqa: E402

# Android has org.json built in.
JSON = ("https://repo.maven.apache.org/maven2/org/json/json/20250517/json-20250517.jar", "3ea61b2a06e31edf1c91134fe9106b0ebb16628be169f3db75bc7a2b06b45796")


class SharedSettings(unittest.TestCase):
    def test_settings_move_between_the_clients(self):
        library = download(JSON[0], TOOLS / "org.json.jar", JSON[1])
        with tempfile.TemporaryDirectory() as classes:
            sources = [*(HERE / "switch").rglob("*.java"), HERE.parent / "extension/app/combined/client/SharedSettings.java"]
            subprocess.run(["javac", "-encoding", "UTF-8", "-cp", str(library), "-d", classes, *map(str, sources)], check=True)
            result = subprocess.run(["java", "-cp", classpath(library, classes), "app.combined.client.SharedSettingsTest"],
                                    capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)


if __name__ == "__main__":
    unittest.main()
