# Build and test StudyLens for WPS on Apple silicon

To build the independent macOS reader, follow the [standalone build instructions](../Standalone/README.md#build-and-test).

The official ZIP includes the offline runtime. These steps are for inspecting and reproducing the build.

## Prerequisites

Use an Apple silicon Mac with the macOS 15.2 SDK or newer, Xcode or compatible Command Line Tools, Python 3.9+ for the build scripts and Node.js 22.15+ for verification. The initial build retrieves the four archives pinned in [assets.lock.json](../packaging/assets.lock.json) over HTTPS and verifies their SHA-256 digests. No global Python or npm packages are installed.

```sh
git clone https://github.com/Ben-Jianming/studylens-wps.git
cd studylens-wps
make release
```

The signed application is built under `.build/`. The verified archive and checksum are written to `dist/`. The default build signs locally with an ad-hoc identity and does not contact a notarization service.

| Command | Purpose |
| --- | --- |
| `make test` | Run the source-level JavaScript and installer checks. The packaged-model test runs only in the full verification environment. |
| `make app` | Compile the companion and the two native workers, then assemble the three unpaired add-in templates. |
| `make verify` | Build and run the packaged app checks in a temporary home. |
| `make release` | Build, package, extract, verify the extracted bundle and write a SHA-256 file. |

Full verification expects an English–Chinese dictionary with British pronunciations enabled in macOS Dictionary. It uses Vision on the synthetic PDFs, without Screen Recording permission or a running WPS instance. The first build needs a network connection. Cached archives live in `.build/downloads/`. To build offline, prepopulate that folder with the exact files in the lock file.

## Project map

| Location | Responsibility |
| --- | --- |
| [WPSAddon/src](../WPSAddon/src) | Ribbon, docked pane, slide access, subject inference and phrase alignment |
| [WPSAddon/hosts/document.js](../WPSAddon/hosts/document.js) | Writer and PDF integration, including page geometry and embedded images |
| [WPSAddon/native](../WPSAddon/native) | Menu bar, setup, paired loopback service, window filtering, OCR and highlights |
| [Resources](../Resources) | Course glossary, translation post-processing and model attribution |
| [tools](../tools) | Application assembly, tests and clean ZIP packaging |
| [WPSAddon/tests](../WPSAddon/tests) | Host fixtures, installation checks and offline regression tests |

The WPS components use the `wpp`, `wps` and `pdf` host APIs. All three use the bundled native companion on macOS. No duplicate WebAssembly model or standalone document reader is required. Each user's endpoint is generated outside the signed app.

Never publish the installed add-in directories or your application support folder. They contain machine-specific pairing information.

[Privacy](Privacy.md) · [Third-party notices](Third-party.md) · [Usage terms](../NOTICE.md)
