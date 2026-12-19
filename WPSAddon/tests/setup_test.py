"""Exercise setup against temporary homes only. Nothing here opens WPS."""
import importlib.util
import json
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import patch
from xml.etree import ElementTree

SOURCE = Path(__file__).resolve().parents[1] / "native"
spec = importlib.util.spec_from_file_location("setup", SOURCE / "Setup.py")
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)

BASE = (b'<?xml version="1.0" encoding="utf-8"?>\n<jsplugins><!-- keep this -->\n'
        b'  <jsplugin name="AnotherPlugin" type="wps" url="other" enable="disable" />\n</jsplugins>\n')


class Install(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name) / "Home with spaces"
        self.target = self.home / setup.CONTAINER / "jsaddons"
        self.target.mkdir(parents=True)
        self.xml = self.target / "publish.xml"
        self.xml.write_bytes(BASE)
        self.support = self.home / setup.SUPPORT
        self.resources = Path(tmp.name) / "App.app/Contents/Resources"
        self.resources.mkdir(parents=True)
        shutil.copyfile(SOURCE / "Info.plist", self.resources.parent / "Info.plist")
        for name in setup.HOSTS:
            folder = self.resources / "AddIns" / name
            folder.mkdir(parents=True)
            (folder / "panel.html").write_text("connect-src 'none';")

    def install(self):
        setup.change(self.home, self.resources)
        return setup.read_state(self.support)

    def test_install_repair_remove(self):
        first = self.install()
        second = self.install()
        for key in ("key", "proof", "install"):
            self.assertNotEqual(first[key], second[key])
        registry = ElementTree.parse(self.xml).getroot()
        self.assertEqual(len(registry), 4)
        self.assertEqual(registry[0].attrib["enable"], "disable")
        for reg in registry[1:]:
            folder = self.target / reg.attrib["url"]
            link = folder / "native-link.js"
            self.assertEqual(link.stat().st_mode & 0o777, 0o600)
            parsed = json.loads(link.read_text().split("=", 1)[1].strip().rstrip(";"))
            self.assertEqual(parsed["key"], second["key"])
            self.assertEqual(parsed["proof"], second["proof"])
            self.assertEqual(parsed["endpoint"], "http://127.0.0.1:" + str(second["port"]))
            self.assertIn(parsed["endpoint"], (folder / "panel.html").read_text())
        self.assertEqual((self.support / "link.json").stat().st_mode & 0o777, 0o600)
        setup.change(self.home, self.resources, remove=True)
        self.assertEqual(self.xml.read_bytes(), BASE)
        self.assertEqual(list(self.target.iterdir()), [self.xml])
        self.assertIsNone(setup.read_state(self.support))
        self.assertIn(BASE, [p.read_bytes() for p in self.support.glob("*.bak")])

    def test_upgrade_across_versions(self):
        prior = self.install()["version"]
        p = self.resources.parent / "Info.plist"
        p.write_text(p.read_text().replace(prior, "20.0.0"))
        new = self.install()
        self.assertEqual(new["version"], "20.0.0")
        self.assertEqual(len(list(self.target.glob("StudyLens*"))), 3)
        self.assertNotIn(prior, self.xml.read_text())

    def test_fresh_and_empty_roots(self):
        for data in [None, b"<jsplugins/>", b"<jsplugins attr='yes' />\n", b"<jsplugins></jsplugins>"]:
            xml = setup.merge(data, None, "1.0.0")
            self.assertEqual(len(ElementTree.fromstring(xml)), 3)
            restored = setup.merge(xml, "1.0.0", None)
            self.assertEqual(len(ElementTree.fromstring(restored)), 0)

    def test_corrupt_or_unmanaged_installation_is_untouched(self):
        for data in [b"<broken/>", b"<jsplugins>", b"<!DOCTYPE x><jsplugins/>",
                     b'<jsplugins><jsplugin name="StudyLensPDF" url="other"/></jsplugins>']:
            self.xml.write_bytes(data)
            with self.assertRaises(setup.SetupError):
                self.install()
            self.assertEqual(self.xml.read_bytes(), data)
            self.assertEqual(list(self.target.iterdir()), [self.xml])

    def test_does_not_replace_or_follow_an_unknown_folder(self):
        dest = self.target / ("StudyLensWPP_" + setup.version(self.resources))
        dest.symlink_to(self.resources, target_is_directory=True)
        with self.assertRaises(setup.SetupError):
            self.install()
        self.assertTrue(dest.is_symlink())
        self.assertEqual(self.xml.read_bytes(), BASE)
        dest.unlink()
        dest.mkdir()
        with self.assertRaises(setup.SetupError):
            self.install()
        self.assertEqual(self.xml.read_bytes(), BASE)

    def test_registry_write_failure_rolls_back_pairing_and_folders(self):
        first = self.install()
        before = {p: p.read_bytes() for p in self.target.rglob("*") if p.is_file()}
        write = setup.private_write

        def fail_registry(path, data):
            if path == self.xml:
                raise OSError("simulated full disk")
            write(path, data)

        with patch.object(setup, "private_write", fail_registry):
            with self.assertRaises(OSError):
                self.install()
            with self.assertRaises(OSError):
                setup.change(self.home, self.resources, remove=True)
        self.assertEqual(first, setup.read_state(self.support))
        self.assertEqual(before, {p: p.read_bytes() for p in self.target.rglob("*") if p.is_file()})


if __name__ == "__main__":
    unittest.main()
