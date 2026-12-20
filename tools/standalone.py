"""Build, test and package the standalone reader separately from the WPS add-ins."""
import argparse
import json
import os
from pathlib import Path
import platform
import plistlib
import shutil
import stat
import subprocess
import tempfile
import zipfile

from build import sign
from runtime import ROOT, sha256, unpack_python, unpack_translation

PROJECT = ROOT / "Standalone"
SOURCES = PROJECT / "Sources"
TESTS = PROJECT / "Tests"
WORK = ROOT / ".build/standalone"
APP = WORK / "StudyLens.app"
INFO = plistlib.loads((PROJECT / "Info.plist").read_bytes())
VERSION = INFO["CFBundleShortVersionString"]
SWIFT = ["/usr/bin/xcrun", "swiftc", "-swift-version", "5", "-target", "arm64-apple-macos15.2"]


def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def compile_app(app, qa=False):
    sources = sorted(SOURCES.glob("*.swift"))
    options = ["-O", "-whole-module-optimization"]
    info = INFO.copy()
    if qa:
        options = ["-Onone", "-D", "QA"]
        sources += [TESTS / "Auditor.swift", TESTS / "WorkspaceTests.swift"]
        info["CFBundleIdentifier"] += ".Tests"
    (app / "Contents/Info.plist").write_bytes(plistlib.dumps(info))
    executable = app / "Contents/MacOS/StudyLens"
    run(*SWIFT, "-module-name", "StudyLens", *options, *sources, "-o", executable)
    sign(app)
    run("/usr/bin/codesign", "--verify", "--deep", "--strict", app)


def build():
    if platform.system() != "Darwin" or platform.machine() != "arm64":
        raise SystemExit("This build requires an Apple silicon Mac and the Xcode command line tools.")
    WORK.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=WORK) as tmp:
        app = Path(tmp) / APP.name
        res = app / "Contents/Resources"
        res.mkdir(parents=True)
        (app / "Contents/MacOS").mkdir()
        # Only the locked runtime, original tutorial and explicit support files ship.
        unpack_python(res)
        unpack_translation(res)
        for name in ("Terms.txt", "Offline/engine.py", "Offline/LICENSE-CTranslate2.txt",
                     "Offline/LICENSE-sentencepiece.txt", "Offline/NOTICE.txt"):
            shutil.copyfile(ROOT / "Resources" / name, res / name)
        shutil.copyfile(PROJECT / "Resources/Tutorial.pdf", res / "Tutorial.pdf")
        licenses = res / "Licenses"
        licenses.mkdir()
        for file in [ROOT / "NOTICE.md", ROOT / "docs/Third-party.md",
                     *sorted((ROOT / "packaging/licenses").glob("LICENSE.*.txt"))]:
            shutil.copyfile(file, licenses / file.name)
        run("/usr/bin/xcrun", "swift", ROOT / "tools/Icon.swift", cwd=tmp)
        run("/usr/bin/iconutil", "-c", "icns", ".build/StudyLens.iconset",
            "-o", res / "StudyLens.icns", cwd=tmp)
        for path in res.rglob("*"):
            if path.is_file() and (path.suffix in (".so", ".dylib") or path.name == "python3.12"):
                sign(path)
        compile_app(app)
        if APP.exists():
            shutil.rmtree(APP)
        app.rename(APP)
    print("Built", APP.name, VERSION, flush=True)


def verify(app):
    run("/usr/bin/codesign", "--verify", "--deep", "--strict", app)
    if plistlib.loads((app / "Contents/Info.plist").read_bytes()) != INFO:
        raise RuntimeError("Unexpected application metadata")
    res = app / "Contents/Resources"
    if sha256(res / "Tutorial.pdf") != sha256(PROJECT / "Resources/Tutorial.pdf"):
        raise RuntimeError("Unexpected tutorial")
    runtime = res / "python/bin/python3.12"
    with tempfile.TemporaryDirectory(dir=WORK) as home:
        env = dict(HOME=home, PATH="/usr/bin:/bin", LANG="en_US.UTF-8",
                   VECLIB_MAXIMUM_THREADS="4", OMP_NUM_THREADS="4")
        run(runtime, "-IBS", TESTS / "EngineTests.py", cwd=res, env=env, timeout=90)
        query = {"texts": ["A foreign key references the primary key of another table."], "domain": "db"}
        worker = run(runtime, "-IBS", res / "Offline/engine.py", input=json.dumps(query) + "\n",
                     text=True, stdout=subprocess.PIPE, cwd=home, env=env, timeout=60)
        translated = json.loads(worker.stdout)["texts"][0]
        if "外键" not in translated or "主键" not in translated:
            raise RuntimeError("Offline worker failed")
        print("Bundled Python and English-to-Chinese worker OK:", translated, flush=True)
    run("/usr/bin/codesign", "--verify", "--deep", "--strict", app)


def test(office):
    verify(APP)
    with tempfile.TemporaryDirectory(dir=WORK) as tmp:
        work = Path(tmp)
        core = work / "CoreTests"
        swift = ["Lexicon", "TextLayout", "Documents", "Offline", "ScreenLens", "WindowText"]
        run(*SWIFT, "-O", *[SOURCES / (n + ".swift") for n in swift], TESTS / "CoreTests.swift", "-o", core)
        run(core, cwd=APP / "Contents", timeout=120)
        qa = work / "Reader Tests.app"
        shutil.copytree(APP, qa)
        compile_app(qa, qa=True)
        fixtures = work / "Fixtures"
        fixtures.mkdir()
        example = PROJECT / "Resources/Tutorial.pdf"
        shutil.copyfile(example, fixtures / "Reading Lab.pdf")
        if office:
            runner = os.environ.get("STUDYLENS_FIXTURE_PYTHON", "python3")
            run(runner, "-B", TESTS / "OfficeFixtures.py", fixtures, timeout=45)
        else:
            for name in ("Slides.pdf", "Workbook.pdf"):
                shutil.copyfile(example, fixtures / name)
        output = work / "Verification"
        output.mkdir()
        for flags, success in [([], "QA OK"), (["--tabs"] + (["--office"] if office else []), "Workspace QA OK")]:
            result = subprocess.run([qa / "Contents/MacOS/StudyLens", "--verify", *flags],
                                    cwd=work, text=True, stdout=subprocess.PIPE, timeout=300)
            print(result.stdout, flush=True)
            result.check_returncode()
            if success not in result.stdout.splitlines():
                raise RuntimeError("Reader tests did not complete")
        shutil.copytree(output, WORK / "Verification", dirs_exist_ok=True)


def package():
    name = f"StudyLens-Standalone-{VERSION}-arm64.zip"
    destination = ROOT / "dist" / ("standalone-v" + VERSION)
    destination.mkdir(parents=True, exist_ok=True)
    blocked = {".DS_Store", "native-link.js", "link.json", "publish.xml", "vocabulary.json"}
    with tempfile.TemporaryDirectory(dir=WORK) as tmp:
        path = Path(tmp) / name
        with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            for source in sorted(APP.rglob("*")):
                if source.is_symlink() or source.name in blocked or source.suffix.lower() in (
                        ".log", ".pyc", ".doc", ".docx", ".ppt", ".pptx", ".zip", ".bak"):
                    raise RuntimeError("Unexpected file: " + source.name)
                if not source.is_file():
                    continue
                if source.suffix.lower() == ".pdf" and source != APP / "Contents/Resources/Tutorial.pdf":
                    raise RuntimeError("Unexpected document")
                data = source.read_bytes()
                if os.fsencode(Path.home()) + b"/" in data:
                    raise RuntimeError("A local path was found in " + source.name)
                entry = zipfile.ZipInfo(source.relative_to(WORK).as_posix())
                entry.create_system = 3
                entry.external_attr = (stat.S_IFREG | (0o755 if source.stat().st_mode & 0o111 else 0o644)) << 16
                archive.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
        unpacked = Path(tmp) / "Unpacked release"
        run("/usr/bin/ditto", "-x", "-k", path, unpacked)
        verify(unpacked / APP.name)
        dst = destination / name
        path.replace(dst)
        digest = sha256(dst)
        (destination / "SHA256SUMS.txt").write_text(f"{digest}  {name}\n", encoding="ascii")
        print(f"{name} ({dst.stat().st_size:,} bytes)\nSHA-256 {digest}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("build", "verify", "test", "package"))
    parser.add_argument("--office", action="store_true", help="Run tab tests with generated DOCX and PPTX files")
    args = parser.parse_args()
    if args.action == "build":
        build()
    elif args.action == "verify":
        verify(APP)
    elif args.action == "test":
        test(args.office)
    else:
        package()
