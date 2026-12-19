"""Pair this user's three WPS add-ins without changing the signed application."""
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import secrets
import shutil
import socket
import sys
from tempfile import TemporaryDirectory
import xml.parsers.expat as xml

BUNDLE = Path(__file__).resolve().parent
HOSTS = {"StudyLensWPP": "wpp", "StudyLensWriter": "wps", "StudyLensPDF": "pdf"}
SUPPORT = Path("Library/Application Support/StudyLens for WPS")
CONTAINER = Path("Library/Containers/com.kingsoft.wpsoffice.mac/Data/.kingsoft/wps")
EMPTY = b'<?xml version="1.0" encoding="UTF-8"?>\n<jsplugins>\n</jsplugins>\n'
STAMP = ".studylens-owner"


class SetupError(Exception):
    pass


def require(condition, message):
    if not condition:
        raise SetupError(message)


def version(resources):
    data = plistlib.loads((resources.parent / "Info.plist").read_bytes())
    value = data["CFBundleShortVersionString"]
    require(re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", value), "Invalid StudyLens build number.")
    return value


def pairing(release):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return dict(version=release, port=sock.getsockname()[1], key=secrets.token_hex(32),
                    proof=secrets.token_hex(32), install=secrets.token_hex(16))


def read_state(folder):
    state = folder / "link.json"
    require(not state.is_symlink(), "Expected a local StudyLens configuration file.")
    if not state.exists():
        return None
    value = json.loads(state.read_text(encoding="utf-8"))
    require(isinstance(value, dict) and isinstance(value.get("port"), int)
            and 1024 <= value["port"] <= 65535
            and re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", str(value.get("version")))
            and all(re.fullmatch(r"[0-9a-f]{64}", str(value.get(k))) for k in ("key", "proof"))
            and re.fullmatch(r"[0-9a-f]{32}", str(value.get("install"))),
            "StudyLens could not read its pairing information.")
    return value


def registrations(release):
    return b"".join((f'  <jsplugin name="{name}" type="{kind}" url="{name}_{release}" '
                     f'version="{release}" enable="enable_dev" install="null" customDomain=""/>\n')
                    .encode() for name, kind in HOSTS.items())


def merge(raw, previous, release):
    """Splice only owned entries. Preserve comments, unknown tags and plugin order."""
    data = raw if raw is not None else EMPTY
    message = "The WPS add-in list is invalid or uses an unsupported format. No changes made."
    require(len(data) <= 4 * 1024 * 1024 and b"\0" not in data, message)
    try:
        data.decode("utf-8")
    except UnicodeError:
        raise SetupError(message)
    parser = xml.ParserCreate(encoding="UTF-8")
    stack, spans, seen = [], [], set()
    root = {}
    conflict = "A different StudyLens installation is registered. Remove it using its own instructions first."

    def start(tag, attrs):
        pos = parser.CurrentByteIndex
        if not stack:
            require(tag == "jsplugins", message)
            root["start"] = pos
        is_ours = False
        name = attrs.get("name", "")
        if len(stack) == 1 and tag == "jsplugin":
            if name.casefold() in {n.casefold() for n in HOSTS}:
                expected = f"{name}_{previous}"
                require(previous and name in HOSTS and name not in seen and attrs.get("type") == HOSTS[name]
                        and attrs.get("url") == expected and attrs.get("version") == previous, conflict)
                seen.add(name)
                is_ours = True
            elif any(attrs.get("url", "").casefold().startswith(n.casefold() + "_") for n in HOSTS):
                raise SetupError(conflict)
        stack.append((pos, is_ours))

    def end(tag):
        pos = parser.CurrentByteIndex
        first, is_ours = stack.pop()
        if not stack:
            root["end"] = pos
        if is_ours:
            last = pos if data[first:pos].endswith(b"/>") else data.index(b">", pos) + 1
            if first >= 2 and data[first-2:first] == b"  " and data[last:last+1] == b"\n":
                first -= 2
                last += 1
            spans.append((first, last))

    def reject(*_):
        raise SetupError(message)

    parser.StartDoctypeDeclHandler = reject
    parser.StartElementHandler = start
    parser.EndElementHandler = end
    try:
        parser.Parse(data, True)
    except (xml.ExpatError, ValueError):
        raise SetupError(message)
    close = root["end"]
    if data[:close].endswith(b"/>") and not data[close:].startswith(b"</jsplugins"):
        # The root itself was self-closing.
        data = data[:close-2] + b">\n</jsplugins>" + data[close:]
    chunk = registrations(release) if release else b""
    for a, b in reversed(spans):
        data = data[:a] + data[b:]
        close -= b - a
    return data[:close] + chunk + data[close:]


def prepare(resources, folder, conf):
    """Generate local endpoints here, never in the public distribution."""
    address = "http://127.0.0.1:" + str(conf["port"])
    link = dict(endpoint=address, key=conf["key"], proof=conf["proof"])
    for name in HOSTS:
        target = folder / (name + "_" + conf["version"])
        shutil.copytree(resources / "AddIns" / name, target)
        target.chmod(0o700)
        pane = target / "panel.html"
        html = pane.read_text(encoding="utf-8")
        require(html.count("connect-src 'none'") == 1, "Invalid StudyLens network policy.")
        pane.write_text(html.replace("connect-src 'none'", "connect-src " + address), encoding="utf-8")
        (target / STAMP).write_text(conf["install"])
        js = target / "native-link.js"
        js.write_text("window.StudyLensLink=" + json.dumps(link, separators=(",", ":")) + ";\n")
        js.chmod(0o600)


def private_write(path, data):
    with TemporaryDirectory(dir=path.parent) as stage:
        new = Path(stage) / "pending"
        new.write_bytes(data)
        new.chmod(0o600)
        os.replace(new, path)


def load(path):
    require(not path.is_symlink(), "Expected a regular file in the WPS add-in folder.")
    return path.read_bytes() if path.exists() else None


def restore(path, old):
    if old is None:
        path.unlink(missing_ok=True)
    else:
        private_write(path, old)


def change(home, resources, remove=False):
    """Use same-volume staged directories and restore the prior files on a write error."""
    support, base = home / SUPPORT, home / CONTAINER
    require(base.is_dir(), "Open WPS Office once, quit it, then try again.")
    target = base / "jsaddons"
    require(not target.is_symlink() and not support.is_symlink(), "Unexpected symbolic link in the installation path.")
    old = read_state(support)
    if remove:
        require(old, "No managed StudyLens installation was found.")
    previous = old["version"] if old else None
    release = None if remove else version(resources)
    registry = target / "publish.xml"
    raw = load(registry)
    updated = merge(raw, previous, release)
    owned = []
    for name in HOSTS:
        if old:
            folder = target / (name + "_" + previous)
            if folder.exists() or folder.is_symlink():
                require(not folder.is_symlink() and folder.is_dir() and
                        load(folder / STAMP) == old["install"].encode(),
                        "An existing StudyLens folder is not managed by this installation.")
                owned.append(folder)
        if release:
            path = target / (name + "_" + release)
            require(not path.is_symlink() and (not path.exists() or path in owned),
                    "A StudyLens folder already exists. It was left untouched.")
    conf = None if remove else pairing(release)
    target.mkdir(mode=0o700, exist_ok=True)
    support.mkdir(mode=0o700, parents=True, exist_ok=True)
    support.chmod(0o700)
    state = support / "link.json"
    old_state = load(state)
    with TemporaryDirectory(dir=target, prefix=".studylens-") as tmp:
        tmp = Path(tmp)
        if conf:
            prepare(resources, tmp, conf)
        require(load(registry) == raw and load(state) == old_state,
                "WPS changed during setup. Quit WPS and retry.")
        if raw is not None:
            digest = hashlib.sha256(raw).hexdigest()[:16]
            private_write(support / ("publish-" + digest + ".xml.bak"), raw)
        moved, added = [], []
        try:
            for folder in owned:
                dest = tmp / ("previous-" + folder.name)
                folder.rename(dest)
                moved.append((folder, dest))
            if conf:
                for name in HOSTS:
                    path = target / (name + "_" + release)
                    (tmp / path.name).rename(path)
                    added.append(path)
            if conf:
                private_write(state, json.dumps(conf).encode())
            else:
                state.unlink()
            # The registry is the final atomic change.
            private_write(registry, updated)
        except Exception:
            for path in added:
                path.rename(tmp / path.name)
            for path, original in moved:
                original.rename(path)
            restore(state, old_state)
            raise


def run():
    os.umask(0o077)
    home = Path.home()
    action = sys.argv[1] if len(sys.argv) == 2 else ""
    if action == "check":
        conf = read_state(home / SUPPORT)
        print("ready" if conf and conf["version"] == version(BUNDLE) else "setup")
    elif action in ("install", "remove"):
        change(home, BUNDLE, remove=action == "remove")
        print("ok")
    else:
        raise SetupError("Expected check, install or remove.")


if __name__ == "__main__":
    try:
        run()
    except SetupError as error:
        print(error)
        sys.exit(1)
    except PermissionError:
        print("macOS blocked access to the WPS add-in folder. Approve access to the WPS container and retry.")
        sys.exit(2)
    except (OSError, ValueError, TypeError):
        print("Setup failed. Check available disk space, WPS folder permissions and the local pairing file.")
        sys.exit(1)
