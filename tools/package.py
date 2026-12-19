"""Create and verify a clean single-app ZIP. Do not package an installed copy."""
import os
from pathlib import Path
import plistlib
import stat
import subprocess
import tempfile
import zipfile

from build import APP, ROOT, RES
from runtime import sha256
from verify import verify


def archive():
    release = (ROOT / "packaging/version.txt").read_text().strip()
    info = plistlib.loads((APP / "Contents/Info.plist").read_bytes())
    if release.split("-")[0] != info["CFBundleShortVersionString"]:
        raise RuntimeError("The version file and Info.plist disagree")
    out = ROOT / "dist"
    out.mkdir(exist_ok=True)
    filename = f"StudyLens-for-WPS-{release}-arm64.zip"
    names = {"native-link.js", "link.json", "publish.xml", ".DS_Store", ".studylens-owner"}
    with tempfile.TemporaryDirectory(dir=ROOT / ".build") as work:
        zip_path = Path(work) / filename
        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
            for path in sorted(APP.rglob("*")):
                if path.is_symlink() or path.name in names or path.suffix in (".log", ".bak", ".pyc"):
                    raise RuntimeError("Unexpected local file " + path.name)
                if not path.is_file():
                    continue
                public = path.relative_to(APP.parent).as_posix()
                data = path.read_bytes()
                if os.fsencode(Path.home()) + b"/" in data:
                    raise RuntimeError("A local home directory is embedded in " + public)
                entry = zipfile.ZipInfo(public)
                entry.create_system = 3
                entry.external_attr = (stat.S_IFREG | (0o755 if path.stat().st_mode & 0o111 else 0o644)) << 16
                zf.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
        target = Path(work) / "unpacked"
        subprocess.run(["/usr/bin/ditto", "-x", "-k", zip_path, target], check=True)
        verify(target / APP.name)
        dst = out / filename
        os.replace(zip_path, dst)
        digest = sha256(dst)
        checksums = out / "SHA256SUMS.txt"
        checksums.write_text(f"{digest}  {filename}\n", encoding="ascii")
        print(f"{filename} ({dst.stat().st_size:,} bytes)\nSHA-256 {digest}")


if __name__ == "__main__":
    archive()
