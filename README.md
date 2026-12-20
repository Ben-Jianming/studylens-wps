<p align="center">
  <img src="docs/assets/icon.png" width="92" height="92" alt="">
</p>

<h1 align="center">StudyLens for Mac</h1>

<p align="center">
  <strong>Read English course materials with Chinese explanations, entirely offline.</strong><br>
  Keep a week's readings in tabs or translate directly inside WPS Office.
</p>

<p align="center">
  <a href="https://github.com/Ben-Jianming/studylens-wps/releases/download/standalone-v0.2.0/StudyLens-Standalone-0.2.0-arm64.zip"><img src="docs/assets/download-standalone.svg" alt="Download standalone" width="236" height="48"></a>
  &nbsp;
  <a href="https://github.com/Ben-Jianming/studylens-wps/releases/download/v1.3.0-beta.1/StudyLens-for-WPS-1.3.0-beta.1-arm64.zip"><img src="docs/assets/download-wps.svg" alt="Download for WPS" width="236" height="48"></a>
</p>

<p align="center">
  Apple silicon · macOS 15.2+ · Both downloads include the translation model
</p>

| Choose your edition | Best for | Requirements |
| --- | --- | --- |
| [Standalone 0.2.0](Standalone/README.md) · [Release](https://github.com/Ben-Jianming/studylens-wps/releases/tag/standalone-v0.2.0) | Open several files, jump between tabs and collect the same week across courses. | Chinese interface. PDF and images work out of the box. Office documents require LibreOffice. |
| [WPS 1.3.0 Beta 1](docs/Installation.md) · [Release](https://github.com/Ben-Jianming/studylens-wps/releases/tag/v1.3.0-beta.1) | Read in WPS and follow underlined Chinese terms back to the English text. | WPS Office for Mac with local JavaScript add-ins. |

> Both builds are ad-hoc signed and have no Apple notarization. macOS may prevent them from opening. Review the [standalone](Standalone/README.md#download-and-open) or [WPS](docs/Installation.md#macos-security) installation notes.

## Standalone reader

Press **⌘O** and select multiple files, or choose **按周打开** (Open by week) to find all the Week 2 files across several courses. Click a tab or search the list by title or subject folder. Each tab keeps its own page, zoom, subject and pinned term during the session.

[![StudyLens standalone with eight sample tabs. The reader highlights foreign key in a practice PDF and explains the phrase in Chinese.](docs/assets/reader-tabs.png)](Standalone/README.md)

[Reader controls and examples](Standalone/README.md#read-a-week-of-material) · [Privacy](Standalone/README.md#privacy-and-permissions) · [Build and test](Standalone/README.md#build-and-test)

## Inside WPS Office

![Illustrated demo of the StudyLens pane. Hovering over foreign key shows 外键. Pointing to 主键 in the translation highlights the second occurrence of primary key in the handout.](docs/assets/reading.gif)

*The StudyLens pane beside a sample handout. The document view and pointer are simulated.*

### Try it on one page

1. Open the [practice PDF](WPSAddon/Verification/StudyLens-Reading.pdf) in WPS Office and choose **StudyLens → Read**.
2. Rest the pointer on **foreign**. The pane explains **foreign key** as **外键** and shows the sentence in both languages. No dragging or copying.
3. Move to **主键** in the Chinese sentence. The corresponding **primary key** lights up in the English. A green band marks the sentence. Yellow marks the matched phrase.
4. Click the bookmark to save the term with its sentence. Choose **Hide Chinese** to quiz yourself, then reveal one answer at a time.

For an [image-only PDF](WPSAddon/Verification/StudyLens-Scan.pdf), choose **Scan page** first. Repeat after turning the page. Zooming on the same page keeps the translation and updates the highlight.

### Why the subject matters

Try pages 2 and 5 of the practice PDF. Both say **“The domain is finite.”** The pages around them change what *domain* means.

| Context | Meaning | StudyLens translation |
| --- | --- | --- |
| Relational databases | Allowed values of an attribute | 值域是有限的。 |
| Discrete mathematics | Inputs of a function | 定义域是有限的。 |

StudyLens checks the sentence, current page, file name and optional text from neighboring pages. It uses that evidence to select terminology for databases, computer systems, Java, mathematics and statistics. Click the subject beside the page number to override it.

### Where it works

| WPS component | What you can read | Limits |
| --- | --- | --- |
| Presentation | Slide text, grouped shapes and tables | Use normal editing view. Slide shows and text inside pictures are unsupported. |
| Writer | Body paragraphs and visible words | Click a paragraph if WPS cannot report its page. Floating objects and complex layouts can be missed. |
| PDF | Selectable text and embedded page images | OCR is opt-in. Check small text, tables, numbers and code against the page. |

Keep the pane docked on the right for highlights in the document. When StudyLens cannot match a phrase confidently, it can show the sentence or just the bilingual pane. [See controls and limitations](docs/Reading.md) · [See test results](docs/Verification.md)

### What stays on your Mac

The WPS add-ins use a companion in the menu bar for translation, dictionary lookup and optional text recognition. The download includes the model. StudyLens needs no account, API key or remote translation service.

macOS Screen Recording is optional for locating text in the foreground WPS window. You can still use the pane, translate sentences and scan embedded PDF images without it. The add-ins do not write highlights, translations or annotations into your files. [How local processing works](docs/Privacy.md)

## Project

- [Installation and removal](docs/Installation.md) · [Build and test](docs/Building.md) · [Release history](CHANGELOG.md)
- [Report a problem](https://github.com/Ben-Jianming/studylens-wps/issues/new/choose) using a synthetic example. Keep private course material out of reports.
- [Usage and copyright](NOTICE.md) · [Third-party components](docs/Third-party.md)

StudyLens is an independent project. The source is public for inspection. The original work is not offered under an open-source license.
