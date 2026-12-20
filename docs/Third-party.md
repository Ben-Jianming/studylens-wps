# Third-party notices

The reader and WPS add-ins share a translation model, tokenizer and runtime. The following components are provided under their respective licenses. The StudyLens notice applies only to original work.

| Component | Use | Source and notice |
| --- | --- | --- |
| English → Chinese OPUS-MT, Argos package 1.9 | Local sentence translation | [Argos model](https://argos-net.com/v1/translate-en_zh-1_9.argosmodel) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) as stated in the distributed model README |
| CTranslate2 4.9.4 | Inference on Apple silicon | [OpenNMT](https://github.com/OpenNMT/CTranslate2) · [MIT](../Resources/Offline/LICENSE-CTranslate2.txt) |
| SentencePiece 0.2.1 | Tokenization | [Google](https://github.com/google/sentencepiece) · [Apache 2.0](../Resources/Offline/LICENSE-sentencepiece.txt) |
| CPython 3.12.16 | Local runtime | [python-build-standalone 20261215](https://github.com/astral-sh/python-build-standalone/releases/tag/20261215) · [PSF license](https://docs.python.org/3.12/license.html) and [bundled notices](../packaging/licenses/) |
| Phosphor Icons 2.1.1 | WPS pane controls only, recolored | [Phosphor](https://github.com/phosphor-icons/core) · [MIT](../WPSAddon/vendor/Phosphor-MIT.txt) |

Jörg Tiedemann and Santhosh Thottingal (2020). [OPUS-MT — Building open translation services for the World](https://aclanthology.org/2020.eamt-1.61/). Proceedings of the 22nd Annual Conference of the European Association for Machine Translation, Lisbon, Portugal.

StudyLens retains the model weights and tokenizer unchanged. It omits Stanza, splits sentences locally and applies subject-specific terms in its own translation code. The runtime omits package installers, development files and unused libraries. The build signs the executable files locally. The archive versions and SHA-256 digests live in [assets.lock.json](../packaging/assets.lock.json).

Inside the app, see `Contents/Resources/Licenses`, `Contents/Resources/python/lib/python3.12/LICENSE.txt` and `Contents/Resources/Offline` for notices and the original model README.

The standalone reader can call an existing local copy of [LibreOffice](https://www.libreoffice.org/) to render a temporary PDF. LibreOffice is distributed separately.

The interaction design took inspiration from [Hover Translate](https://github.com/Kianzzz/hover-translate), [Verso](https://github.com/MrCroxx/Verso) and [Easydict](https://github.com/tisfeng/Easydict). No installation of these applications is required.
