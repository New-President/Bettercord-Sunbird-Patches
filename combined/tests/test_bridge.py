"""Runs the Phoenix Java bridge, gateway, call, record, and incoming-frame code on a computer."""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "tools"))
from common import TOOLS, classpath, download  # noqa: E402
from test_switch import JSON  # noqa: E402

EXTENSION = HERE.parent / "extension/app/combined/client"
PRODUCTION = ("Bridge.java", "Bytes.java", "Calls.java", "Gateway.java", "Happened.java", "Incoming.java", "Record.java")


class BridgeAndGateway(unittest.TestCase):
    def test_bridge_gateway_calls_record_and_incoming(self):
        library = download(JSON[0], TOOLS / "org.json.jar", JSON[1])
        with tempfile.TemporaryDirectory() as classes:
            sources = [*(HERE / "bridge").rglob("*.java"), *(EXTENSION / name for name in PRODUCTION)]
            subprocess.run(["javac", "-encoding", "UTF-8", "-cp", str(library), "-d", classes, *map(str, sources)], check=True)
            result = subprocess.run(["java", "-cp", classpath(library, classes), "app.combined.client.BridgeTest"],
                                    capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()
