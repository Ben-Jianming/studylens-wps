# What StudyLens for WPS processes

For the standalone reader, see [local processing and permissions](../Standalone/README.md#privacy-and-permissions).

StudyLens uses local JavaScript add-ins in WPS and a menu bar app on your Mac. The add-ins do not call a hosted translation API. This description covers StudyLens itself. WPS Office and macOS have their own services and settings.

| Task | Data used | Where it goes |
| --- | --- | --- |
| Read and classify | Current page, file name, optional neighboring text | The WPS reading pane |
| Translate | Word or sentence and subject code | The local engine on IPv4 loopback |
| Locate English | A numeric document-name fingerprint, visible words, pointer position and window geometry | The pane and its paired local helper |
| Scan a PDF page | Selected embedded image data for the requested page | A bounded local Vision worker |
| Save a term | Word, meaning, original sentence and topic | WPS local storage for that component |

## Screen Recording

This is a broad macOS permission. StudyLens restricts its own window selection to the matching foreground WPS document. Presentation and PDF use window recognition. Writer tries the WPS range and position APIs first and can fall back to recognition. ScreenCaptureKit supplies individual window images for visible-word matching. The app processes them in memory and does not record audio, save screenshots or upload them.

You can decline Screen Recording and still read translations, hover inside the pane and use **Scan page**. Turn off document hover in settings or revoke the permission in macOS Privacy & Security. Changing windows, typing or scrolling clears visible marks. The marks are temporary overlays. The add-ins do not save, annotate or edit documents. Explicit navigation in Writer may move the insertion point.

## Pairing and storage

The app creates a local port and pairing values during installation. It listens on `127.0.0.1`. The add-in templates have networking disabled until setup adds the local endpoint. The translation cache lives in memory. After roughly three minutes without a translation request, the engine releases its model reference.

- `~/Library/Application Support/StudyLens for WPS/` holds local pairing data and registry backups.
- `~/Library/Containers/com.kingsoft.wpsoffice.mac/Data/.kingsoft/wps/jsaddons/` holds the installed add-ins and WPS registration.
- WPS controls the persistence of saved vocabulary and preferences. Clearing WPS data can remove them.

Keep those directories private. They may contain pairing values, paths or information about other add-ins. For issue reports, use a new synthetic document without names, student IDs or private material. Never attach `link.json`, `native-link.js` or `publish.xml`.

[Installation and removal](Installation.md) · [Implementation notes](Building.md)
