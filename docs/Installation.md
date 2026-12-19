# Install StudyLens for WPS

[Download the Mac beta](https://github.com/Ben-Jianming/studylens-wps/releases/download/v1.3.0-beta.1/StudyLens-for-WPS-1.3.0-beta.1-arm64.zip) · [Release notes and checksum](https://github.com/Ben-Jianming/studylens-wps/releases/tag/v1.3.0-beta.1) · [Back to the overview](../README.md)

## Before you start

Use an Apple silicon Mac running macOS 15.2 or later and a desktop version of WPS Office that supports local JavaScript add-ins. The host integration was developed against WPS Office for Mac 12.1.29697, bundle ID `com.kingsoft.wpsoffice.mac`. Windows, Intel Macs, Microsoft Office and WPS on the web are outside this beta.

Open WPS at least once so it creates its settings folder. If your institution disables local add-ins, check with its administrator. For broader single-word coverage, enable an English–Chinese dictionary in the macOS Dictionary app. The bundled translation model works independently of the system dictionary.

## macOS security

The beta is ad-hoc signed. It has no Apple Developer ID signature or Apple notarization. Gatekeeper may prevent it from launching. Review the source and the [Apple guide to opening downloaded software](https://support.apple.com/en-us/102445) before deciding whether to run it. If you are unsure, leave it closed. Keep macOS security protections enabled.

To compare the downloaded ZIP with the published checksum, put the ZIP and [SHA256SUMS.txt](https://github.com/Ben-Jianming/studylens-wps/releases/download/v1.3.0-beta.1/SHA256SUMS.txt) in the same folder. In that folder, run the following command.

```sh
shasum -a 256 -c SHA256SUMS.txt
```

A matching checksum checks file integrity. It does not establish the identity of the publisher.

## Set up the reading pane

1. Save your work and **quit WPS Office** with ⌘Q. Closing the document window can leave WPS running.
2. Extract the ZIP and move **StudyLens for WPS.app** to Applications. Keep the app intact.
3. Open the app and choose **Install add-ins**. If macOS asks for access to WPS data, setup needs its add-in folder. The installer backs up an existing registration file before changing it.
4. Look for the book icon in the menu bar. Keep the helper running. Open WPS and approve the three StudyLens add-ins if asked. Open a document and select **StudyLens → Read**.
5. For optional document hover, click the book icon and choose **Check Screen Recording**. macOS may ask you to reopen StudyLens. To try the pane without this permission, point to a word inside the pane instead.

Use **Open example folder** in the menu bar to find the two practice PDFs. The app includes Python, the translation model and the add-in files. It does not install developer tools or configure a login item. To start it automatically, add it to Login Items in macOS System Settings.

## Troubleshooting

| Symptom | What to try |
| --- | --- |
| No StudyLens tab | Check your WPS build and local add-in policy. Quit WPS fully, then choose **Repair WPS add-ins** in the menu bar. Reopen WPS and allow the add-ins. |
| The pane asks you to reconnect | Start the copy in Applications. Quit duplicate copies. Repair the add-ins if they were copied from another Mac or the local port is in use. |
| Setup cannot access WPS | Open WPS once, quit it and run setup again. If prompted to select a directory, select the WPS settings folder shown by the app. If macOS or an administrator denies access, setup cannot continue. |
| Setup reports an existing version | An unrecognized StudyLens registration or directory is protected from replacement. Keep using that installation or remove it using its original instructions. Avoid combining two builds. |
| The pane works but the page does not highlight | Use the **Read** tab in a docked pane, unpin the term and check the hover toggle. Check macOS Screen Recording for the copy you actually launched. Zoom in for small type. |
| A scan shows page 1 after turning to page 2 | Both pages may fit in the window. Temporarily turn off continuous reading in WPS, navigate to the desired page and choose **Scan page** again. |

## Update or remove

Quit WPS and the old copy of StudyLens before replacing the app. Open the replacement. If setup does not appear, choose **Repair WPS add-ins** to regenerate the local files. Check the screen permission after replacing an ad-hoc build.

To remove this release, quit WPS and choose **Remove WPS add-ins** from the book menu. Then move the app to the Trash and remove any login item you added. WPS-managed settings and saved vocabulary may remain. Private registration backups remain in `~/Library/Application Support/StudyLens for WPS/`. Do not share this directory.

[Reading controls](Reading.md) · [Privacy](Privacy.md) · [Build locally](Building.md)
