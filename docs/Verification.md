# What was tested

This page separates earlier live WPS checks from verification of the English beta. The sample PDFs contain synthetic examples. No personal lectures, screenshots or local settings are distributed.

## The packaged Mac beta

The ZIP was extracted into a temporary directory and tested with a clean home on an Apple silicon Mac running macOS 27.0.1. The release checks used the bundled Python runtime, real translation weights, macOS Vision, the local dictionary and JavaScript stand-ins for WPS document objects.

| Check | Result |
| --- | --- |
| Add-in logic, translation, context, navigation and matching | 43 checks passed |
| Setup, upgrade, removal, failure recovery and conflicts | 6 checks passed |
| Native local engine and OCR | 8 checks passed |
| Text PDF word locations | 22 of 22 selected points matched |
| Image-only PDF reverse matching | 70 of 70 expected term boxes matched at five sizes |
| Three packaged add-ins | The presentation bridge handled 19 terminology examples. Writer and PDF covered sentence translation, PDF image recognition, literal SQL and subject changes. |

The maximum edge difference in the 70 offline scan checks was one PDF point. These checks used fixed translations to test alignment. Separate bridge tests exercised the translation model.

The English beta's new first-run installer has not been tested against a second Mac's live WPS installation. The tests do not cover every WPS distribution, language setting, macOS security prompt or document layout. [Run the checks](Building.md)

## Earlier live WPS measurements

The original local build was tested in WPS Office for Mac 12.1.29697. The same recognition and alignment code is used in this distribution. With the [two-page image-only example](../WPSAddon/Verification/StudyLens-Scan.pdf), the pointer was placed on translated terms and the highlighted English area was compared to the character bounds in WPS window coordinates.

| Target group | 100% | 150% | 260% |
| --- | --- | --- | --- |
| Two instances of *primary key* and one *foreign key* | 3/3 | 3/3 | 3/3 |
| *Critical section* in prose and in a diagram, *holds the lock*, *mutual exclusion* and *shared resource* | 5/5 | 5/5 | 5/5 |

Eleven more readings at 110%, 120%, 130%, 140% and 226.34% brought the total to 35. After redraw, all 35 yellow boxes covered the intended phrase. The largest observed center differences were 0.5 horizontal and 1 vertical window pixel. A separate *Lock* example under a mismatched subject produced only a green label highlight.

These values describe two clear sample pages. They do not predict performance on blurry scans, handwriting, skewed pages or repeated table layouts. During zoom, highlights can briefly disappear or move before settling.

[Overview](../README.md) · [Try the sample pages](Reading.md)
