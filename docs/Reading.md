# Reading in WPS

Open a file in the desktop app, select **StudyLens → Read** and keep the reading pane docked on the right. Presentation, Writer and PDF have separate settings.

## Learn a phrase

- Hover over **foreign** in *foreign key*. The default delay is 430 ms. The first match can take longer while local recognition starts.
- Choose **Single word** to look up one word. You can also hold Shift while pointing to an English word in the pane.
- Point to an underlined Chinese term to find the matching English. Green identifies the sentence and yellow identifies a phrase. If only the sentence can be located, zoom in to try a closer match.
- Click a word in the pane to pin it. Press Esc in the pane, click the word again or use the pin button to resume tracking.
- Use **Key terms** to see the current glossary. The bookmark saves the word and an example sentence in **Saved**. Each component stores up to 500 entries locally.
- Use **Hide Chinese** and reveal one translation at a time for recall practice.

## Keep the subject in view

Select the subject beside the page number to choose **Auto**, **Databases**, **Computer systems**, **Java**, **Math and statistics** or **General English**. A manual choice stays in effect across documents in the same component.

Auto can use the file name, text on the page and the sentence itself. With **Use adjacent pages for context** enabled, it also considers up to 1,500 characters from the end of the previous page and the start of the next when available. These clues select a subject. The neighboring pages are not appended to the sentence sent to the model. Adjacent images are never scanned automatically.

A glossary and translation checks help protect domain terminology, literal code, identifiers and numbers. For example, the SQL command `SELECT name FROM Students;` can stay in English. Check all formulas, dates, negations, identifiers and assessment wording against the original.

## Scanned PDFs

Choose **Scan page** for an image-only page. This is local OCR of embedded images. The original PDF stays unchanged. Use **Text layer** to return to selectable text. Changing pages clears the previous scan. Resizing or zooming on the same page updates the visible marks without discarding the translation.

The scan checks the first 36 image objects and selects up to six large candidates, with a 6 MiB limit per image. Image tiles, protected material, handwriting, skewed text and complicated columns may not work. WPS may report the first page when multiple pages fully fit in continuous view. Use single-page mode if needed.

## When hover pauses

Pinning a term, switching to **Saved** or **Key terms**, opening settings or leaving WPS pauses document tracking. The pop-out reader supports hover within the pane. Document highlights require the docked pane. Use the menu bar icon to pause all document hover, or disable it per component in **Reading settings**.

[Overview](../README.md) · [Troubleshooting](Installation.md#troubleshooting) · [Test coverage](Verification.md)
