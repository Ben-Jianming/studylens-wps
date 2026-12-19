"""End-to-end packaging checks with fake WPS objects and a temporary Mac home."""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
import time

from build import APP, WPS


def verify(app):
    res = app / "Contents/Resources"
    python = res / "python/bin/python3.12"
    env = dict(os.environ)
    env.pop("STUDYLENS_PANE", None)
    for key in ("NODE_OPTIONS", "PYTHONPATH", "PYTHONHOME", "STUDYLENS_ADDINS", "STUDYLENS_SCAN_TEST"):
        env.pop(key, None)
    env["STUDYLENS_OUTPUT"] = str(app)

    def run(*cmd, **kwargs):
        return subprocess.run(cmd, env=env, cwd=WPS, check=True, **kwargs)

    def setup(op):
        return run(python, "-IBS", res / "Setup.py", op, stdout=subprocess.PIPE).stdout.strip()

    run("codesign", "--verify", "--deep", "--strict", app)
    with TemporaryDirectory(prefix="studylens-test-") as folder:
        home = Path(folder).resolve() / "Example Home"
        base = home / "Library/Containers/com.kingsoft.wpsoffice.mac/Data/.kingsoft/wps"
        base.mkdir(parents=True)
        addins = base / "jsaddons"
        env.update(HOME=str(home), STUDYLENS_ADDINS=str(addins))
        if setup("check") != b"setup" or setup("install") != b"ok" or setup("check") != b"ready":
            raise RuntimeError("Fresh installation failed")
        conf = home / "Library/Application Support/StudyLens for WPS/link.json"
        config = json.loads(conf.read_text())
        print("Three WPS add-ins paired in an isolated home", flush=True)
        run(python, "-IBS", "tests/setup_test.py", "-v")
        run("node", "--test", *sorted((WPS / "tests").glob("*.test.cjs")))
        png = home / "scan.png"
        run("node", "tests/scan-reverse.cjs", png)
        env["STUDYLENS_SCAN_TEST"] = str(png)
        run(python, "-IBS", "tests/native.py", "-v")
        visible = home / "visible-words"
        run("swiftc", "-O", "-swift-version", "5", "-target", "arm64-apple-macos15.2",
            "native/ReadingBridge.swift", "native/Highlight.swift", "native/WordMap.swift",
            "tests/VisibleWords.swift", "-o", visible)
        run(visible, res / "Examples/StudyLens-Reading.pdf")
        engine = subprocess.Popen([python, "-IBS", res / "Server.py"], env=env, stdin=subprocess.DEVNULL)
        try:
            for attempt in range(100):
                if engine.poll() is not None:
                    raise RuntimeError("Engine exited")
                try:
                    with socket.create_connection(("127.0.0.1", config["port"]), timeout=0.5):
                        break
                except OSError:
                    time.sleep(0.05)
            else:
                raise RuntimeError("Engine did not start")
            run("node", "tests/bridge.cjs")
            run("node", "tests/document-bridge.cjs")
        finally:
            if engine.poll() is None:
                engine.terminate()
            engine.wait(timeout=10)
        if setup("remove") != b"ok" or conf.exists() or list(addins.glob("StudyLens*")):
            raise RuntimeError("Uninstall failed")
    run("codesign", "--verify", "--deep", "--strict", app)
    print("Release verification passed. The installed copy of WPS was not accessed.")


if __name__ == "__main__":
    verify(Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else APP)
