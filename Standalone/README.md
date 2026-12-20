# StudyLens Standalone 0.2.0

Read an English PDF, a slide deck and a worksheet in one Mac window. Hover over a term for a Chinese explanation and the translation of its sentence. Switch tabs without losing your page or pinned term.

[**Download for Apple silicon**](https://github.com/Ben-Jianming/studylens-wps/releases/download/standalone-v0.2.0/StudyLens-Standalone-0.2.0-arm64.zip) · [Release notes](https://github.com/Ben-Jianming/studylens-wps/releases/tag/standalone-v0.2.0) · [Checksum](https://github.com/Ben-Jianming/studylens-wps/releases/download/standalone-v0.2.0/SHA256SUMS.txt) · [WPS edition](../docs/Installation.md)

![The standalone reader showing a highlighted foreign key and a Chinese explanation alongside eight example tabs.](../docs/assets/reader-tabs.png)

*The app uses Simplified Chinese controls. This image was rendered from the reader using the built-in tutorial and generated examples.*

## Download and open

Use an Apple silicon Mac running **macOS 15.2 or later**. The ZIP contains `StudyLens.app` with a local Python runtime, translation model and four-page tutorial. No WPS account, API key or separate Python installation is required.

**Mac security** — This build has an ad-hoc signature and has not been notarized by Apple. macOS may prevent it from opening. Review the [source](Sources) and [Apple’s guidance](https://support.apple.com/en-us/102445) before deciding whether to run it. Keep macOS protections enabled.

1. Download **StudyLens-Standalone-0.2.0-arm64.zip** from the release assets. The automatic source archives are for developers.
2. To check the download, put `SHA256SUMS.txt` and the ZIP in the same directory and run `shasum -a 256 -c SHA256SUMS.txt` there.
3. Extract the ZIP and open **StudyLens.app**. In the tutorial, point to **foreign**. The reader should identify **foreign key** as **外键** and translate the sentence.

| Files | How the reader opens them |
| --- | --- |
| PDF | Uses embedded text first. For scanned pages or text inside an image, try **识别图片** (Recognize image). |
| PNG, JPEG, HEIC, TIFF, WebP | Uses macOS Vision locally. Multi-image files show their first image. |
| DOC, DOCX, PPT, PPTX | Requires an existing **LibreOffice.app** in `/Applications` or `~/Applications`. StudyLens creates a temporary PDF from a copy. Fonts, formulas and layouts can change. Animations and media do not play. If LibreOffice is unavailable, export a PDF in your usual editor. |

Check critical terms, formulas, numbers and code against the original. OCR, phrase matching and machine translation can make mistakes. An English–Chinese dictionary enabled in macOS Dictionary improves coverage for general vocabulary.

## Read a week of material

Choose **按周打开** (Open by week), select the parent folder and click **查看周次** (View weeks). Each row shows how many supported files were found per course. Choose the week to add those files to the current window.

```text
Courses/
  Computing/
    Week 2/
      Processors.pdf
  Databases/
    Week 2/
      Worksheet.docx
      Lecture.pdf
    Week 3/
      Keys.pptx
```

Selecting **Courses → Week 2** opens three tabs. You can also select a single course or an individual week directory. The reader checks the files directly in matching week folders and skips hidden files, temporary Office files, symbolic links and nested folders.

| Action | Control |
| --- | --- |
| Add several documents | **打开课件** (Open) or **⌘O**. Click the list, then use Shift-click, Command-click, **⌘A** or **全选** (Select all). You can also drop files into the reader. |
| Switch or search | Click a tab or use **Control-Tab** and **Control-Shift-Tab**. Open **课件** (Files) and search by file or course folder. Return selects the first match. |
| Pin a term | Click a word. Press **Esc** to release it. Hold **Shift** while hovering to look up a single word. |
| Review a page | **本页** (This page) lists key terms and offers paragraph translations. Click the bookmark to save a term in **生词本** (Vocabulary). |
| Reopen the tutorial | **⌘1** |
| Close or quit | **⌘W** closes the active tab. **⇧⌘W** closes the window while keeping the session available from the menu bar. **⌘Q** ends the session. |

Opening another file adds a tab. Opening an existing path selects that tab. Files with the same name in different folders stay separate. The welcome tutorial closes automatically on the first import.

Tabs keep page, zoom, subject, reading mode and pinned terms for the current session. The four most recently used documents stay loaded. Other tabs reopen from disk when selected, so keep the original files in place. Office conversion may take a few seconds. Tabs are cleared on quit.

## Privacy and permissions

- In-reader lookup, offline translation and OCR work without Screen Recording. The app sends text to the bundled worker through local pipes. No translation service or account is involved.
- **跨应用取词** (Lookup in other apps) is optional. It asks for macOS Screen Recording permission to recognize text near the pointer in a supported foreground reading window. It uses no microphone or audio capture. Hold right Option for a term and add Shift for its sentence. A new build may need fresh macOS authorization.
- The app keeps bookmarks, example sentences and source labels locally in `~/Library/Application Support/StudyLens/vocabulary.json`. All tabs share this list. Keep it private. The reader does not add annotations to original documents.
- To remove the reader, quit it and remove the app. Keep the vocabulary file if you want your saved words. You can revoke Screen Recording permission in System Settings.

## Build and test

From the repository root on an Apple silicon Mac, use the macOS 15.2 SDK or newer, Swift, the Xcode command line tools and Python 3.9+. The build verifies the [pinned runtime archives](../packaging/assets.lock.json) and caches them in `.build/downloads`. No package is installed globally.

```sh
make standalone
make standalone-test
make standalone-release
```

The app is written to `.build/standalone/StudyLens.app`. The release target tests the reader, packages the ZIP and checks its extracted signature and offline worker. Look in `dist/standalone-v0.2.0/` for the ZIP and checksum.

For the optional Office suite, `make standalone-office-test` requires LibreOffice and a Python environment with `python-docx` and `python-pptx`. To select tools for this test, set `STUDYLENS_FIXTURE_PYTHON` to the Python executable and `STUDYLENS_TEST_SOFFICE` to the LibreOffice executable. The distributed reader ignores these test overrides.

The test suite uses a temporary workspace and synthetic documents. It checks multi-selection settings, opening batches, filename collisions, tab switching, state restoration, out-of-order drops, cancellation, OCR and translation. The default test uses PDF stand-ins for Office documents. The optional suite generates real DOCX and PPTX fixtures. Tests render the app’s own views and do not record the desktop. The standalone checks do not establish that Gatekeeper will allow a download on another Mac.

[Usage and copyright](../NOTICE.md) · [Third-party notices](../docs/Third-party.md) · [Release history](../CHANGELOG.md)
