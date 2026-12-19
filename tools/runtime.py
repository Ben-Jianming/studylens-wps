"""Assemble the offline runtime from four pinned upstream archives."""
import hashlib
import json
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import tarfile
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".build" / "downloads"
ASSETS = json.loads((ROOT / "packaging/assets.lock.json").read_text())


def sha256(path):
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for buf in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(buf)
    return h.hexdigest()


def asset(name):
    record = ASSETS[name]
    path = CACHE / record["name"]
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
            download = Path(tmp) / "download"
            print("Fetching", path.name, flush=True)
            subprocess.run(["/usr/bin/curl", "-fLsS", "--retry", "3", "--connect-timeout", "25",
                            "--max-time", "900", "--proto", "=https", "--proto-redir", "=https",
                            "-o", str(download), record["url"]], check=True)
            if sha256(download) != record["sha256"]:
                raise ValueError("Checksum mismatch for " + path.name)
            download.rename(path)
    if sha256(path) != record["sha256"]:
        raise ValueError("Invalid cached archive " + path.name)
    return path


def unpack_python(resources):
    # Keep only the framework-free interpreter, standard library and license.
    # Exclude installers, GUI bindings and optional extensions unused by the app.
    omit = {"site-packages", "ensurepip", "idlelib", "tkinter", "turtledemo",
            "test", "tests", "__pycache__", "lib2to3", "venv"}
    unused = {"_tkinter", "_sqlite3", "readline", "_curses", "_curses_panel", "_dbm",
              "_crypt", "_scproxy", "_xxinterpchannels", "_xxsubinterpreters", "_xxtestfuzz"}
    with tarfile.open(asset("python"), "r:gz") as tf:
        for member in tf:
            path = PurePosixPath(member.name)
            if not member.isfile() or path.is_absolute() or ".." in path.parts:
                continue
            if member.name not in ("python/bin/python3.12", "python/lib/libpython3.12.dylib"):
                if path.parts[:3] != ("python", "lib", "python3.12") or omit.intersection(path.parts):
                    continue
                if path.name.split(".")[0] in unused or path.suffix not in (".py", ".so", ".txt"):
                    continue
            out = resources / path
            out.parent.mkdir(parents=True, exist_ok=True)
            with tf.extractfile(member) as src, out.open("wb") as dst:
                shutil.copyfileobj(src, dst)
            out.chmod(0o755 if member.mode & 0o111 else 0o644)
    for path in ("bin/python3.12", "lib/libpython3.12.dylib", "lib/python3.12/LICENSE.txt"):
        if not (resources / "python" / path).is_file():
            raise RuntimeError("Missing Python runtime file " + path)


def unpack_translation(resources):
    offline = resources / "Offline"
    for name in ("ctranslate2", "sentencepiece"):
        with zipfile.ZipFile(asset(name)) as zf:
            for member in zf.namelist():
                p = PurePosixPath(member)
                if (not p.parts or p.parts[0] != name or ".." in p.parts or
                        p.suffix not in (".dylib", ".so", ".py", ".bin")):
                    continue
                if "specs" in p.parts or "converters" in p.parts:
                    continue
                zf.extract(member, offline / "lib")
    with zipfile.ZipFile(asset("model")) as zf:
        for name in ("metadata.json", "README.md", "sentencepiece.model",
                     "model/config.json", "model/model.bin", "model/shared_vocabulary.json"):
            out = offline / "en-zh" / name
            out.parent.mkdir(parents=True, exist_ok=True)
            with zf.open("translate-en_zh-1_9/" + name) as src, out.open("wb") as dst:
                shutil.copyfileobj(src, dst)


def prepare(resources):
    unpack_python(resources)
    unpack_translation(resources)
    shutil.copytree(ROOT / "Resources", resources, dirs_exist_ok=True, ignore=shutil.ignore_patterns(".*", "__pycache__"))
