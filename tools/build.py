"""Build the menu bar companion and unpaired WPS add-in templates."""
from pathlib import Path
import json
import platform
import re
import shutil
import subprocess
import sys
from xml.etree import ElementTree as ET

from runtime import ROOT, prepare

APP = ROOT / ".build/StudyLens for WPS.app"
WPS = ROOT / "WPSAddon"
NATIVE = WPS / "native"
SRC = WPS / "src"
RES = APP / "Contents/Resources"
COMPONENTS = (("WPP", "wpp", "Presentation"), ("Writer", "wps", "Writer"), ("PDF", "pdf", "PDF"))
ASSETS = ("main.js", "host.js", "native.js", "panel.js", "panel.css", "language.js", "linkage.js", "lens.png")


def replace(text, before, after):
    if before not in text:
        raise ValueError("Template is missing: " + before[:60])
    return text.replace(before, after)


def addin(component, role, label):
    out = RES / "AddIns" / ("StudyLens" + component)
    (out / "icons").mkdir(parents=True)
    for name in ASSETS:
        shutil.copyfile(SRC / name, out / name)
    for icon in (WPS / "vendor/icons").glob("*.svg"):
        (out / "icons" / icon.name).write_text(icon.read_text().replace("currentColor", "#12695d"))
    shutil.copyfile(WPS / "vendor/Phosphor-MIT.txt", out / "Phosphor-MIT.txt")
    entries = [line.split("|") for line in (RES / "Terms.txt").read_text().splitlines()
               if line and not line.startswith("#")]
    (out / "terms.js").write_text("window.StudyTerms=" + json.dumps(entries, ensure_ascii=False) + ";\n")
    content = {k: (SRC / k).read_text() for k in ("index.html", "panel.html", "manifest.xml", "ribbon.xml")}
    if role != "wpp":
        shutil.copyfile(WPS / "hosts/document.js", out / "document.js")
        (out / "component.js").write_text("window.StudyLensComponent=" + json.dumps(role) + ";\n")
        include = '<script src="component.js"></script>'
        content["index.html"] = replace(content["index.html"], '<script src="main.js">',
                                         include + '<script src="main.js">')
        content["manifest.xml"] = content["manifest.xml"].replace("StudyLensWPP", "StudyLens" + component).replace("Presentation", label)
        content["ribbon.xml"] = replace(content["ribbon.xml"], "slWpp", "sl" + component)
        pane = replace(content["panel.html"], '<script src="terms.js">', include + '<script src="terms.js">')
        pane = replace(pane, '<script src="native-link.js">', '<script src="document.js"></script><script src="native-link.js">')
        for source, dest in (("Open with presentations", "Open with " + ("PDFs" if role == "pdf" else "documents")),
                             ("Previous slide", "Previous page"), ("Next slide", "Next page"),
                             ("Reading slide", "Reading page"), ("Hover here or click a word on the slide", "Hover over English"),
                             ("Hover over English or click a word on the slide", "Hover over English")):
            pane = pane.replace(source, dest)
        help_text = ("Choose Scan page for images. You can also double-click selectable English." if role == "pdf" else
                     "Hover over a visible page or click inside an English paragraph.")
        pane = replace(pane, "Hover over English on a slide, or click inside a text box.", help_text)
        if role == "pdf":
            pane = replace(pane, '<button id="reload"',
                           '<button id="scan" class="tiny" title="Read embedded images on this page locally">Scan page</button><button id="reload"')
            pane = replace(pane, '<div id="helper"', '<p id="scanState" role="status" hidden></p><div id="helper"')
        content["panel.html"] = pane
    for name, text in content.items():
        if name.endswith(".xml"):
            ET.fromstring(text)
        (out / name).write_text(text)
    if "connect-src 'none'" not in content["panel.html"]:
        raise ValueError("Distribution templates must be unpaired")
    for name in re.findall(r'(?:href|src)="([^"]+)"', content["panel.html"] + content["index.html"]):
        if name != "native-link.js" and not (out / name).is_file():
            raise ValueError("Missing add-in file: " + name)


def compile_swift(names, out):
    subprocess.run(["/usr/bin/xcrun", "swiftc", "-O", "-swift-version", "5", "-target", "arm64-apple-macos15.2",
                    *[str(NATIVE / (n + ".swift")) for n in names], "-o", str(out)], check=True)


def sign(path):
    subprocess.run(["/usr/bin/codesign", "--force", "--sign", "-", "--timestamp=none", str(path)],
                   check=True, stderr=subprocess.PIPE)


def build():
    if sys.platform != "darwin" or platform.machine() != "arm64":
        raise SystemExit("Build on an Apple silicon Mac with the Xcode command line tools.")
    if APP.exists():
        shutil.rmtree(APP)
    for name in ("Helpers", "MacOS", "Resources"):
        (APP / "Contents" / name).mkdir(parents=True)
    prepare(RES)
    subprocess.run(["/usr/bin/xcrun", "swift", "tools/Icon.swift"], cwd=ROOT, check=True)
    subprocess.run(["/usr/bin/iconutil", "-c", "icns", ".build/StudyLens.iconset",
                    "-o", str(RES / "StudyLens.icns")], cwd=ROOT, check=True)
    shutil.copyfile(NATIVE / "Info.plist", APP / "Contents/Info.plist")
    for name in ("Server.py", "Setup.py"):
        shutil.copyfile(NATIVE / name, RES / name)
    for component in COMPONENTS:
        addin(*component)
    (RES / "Examples").mkdir()
    for pdf in ("StudyLens-Reading.pdf", "StudyLens-Scan.pdf"):
        shutil.copyfile(WPS / "Verification" / pdf, RES / "Examples" / pdf)
    shutil.copytree(ROOT / "packaging/licenses", RES / "Licenses")
    for file in ("NOTICE.md", "docs/Third-party.md", "WPSAddon/vendor/Phosphor-MIT.txt"):
        shutil.copyfile(ROOT / file, RES / "Licenses" / Path(file).name)
    for helper in ("Dictionary", "ReadImage"):
        dest = APP / "Contents/Helpers" / ("StudyLens" + helper)
        compile_swift([helper], dest)
        sign(dest)
    compile_swift(["main", "WordMap", "ReadingBridge", "Highlight"], APP / "Contents/MacOS/StudyLensEngine")
    # Sign nested native libraries before sealing the outer bundle.
    for p in RES.rglob("*"):
        if p.suffix in (".dylib", ".so") or p.name == "python3.12" and p.is_file():
            sign(p)
        if p.name in ("native-link.js", "link.json", "publish.xml") or p.is_symlink():
            raise RuntimeError(f"Unexpected private or linked file: {p.name}")
    sign(APP)
    subprocess.run(["/usr/bin/codesign", "--verify", "--deep", "--strict", str(APP)], check=True)
    print("Verified ad-hoc signature:", APP.name)


if __name__ == "__main__":
    build()
