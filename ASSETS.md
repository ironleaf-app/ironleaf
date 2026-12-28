# Assets and their licences

Every file Ironleaf ships that isn't our own code, and every asset of our own, with where it came from. `npm test`
(tests/clean-room.test.mjs) fails when a file under `resources/` or `src/renderer/src/assets/` is missing from this list.

## Our own

| File | What it is | Source |
|---|---|---|
| `resources/icon.png`, `resources/icon.ico`, `resources/icon.icns`, `build-standalone/build/icon.ico` | Ironleaf's app icon (the leaf with its folded corner on the iron tile) for Windows, Linux and macOS | Drawn for Ironleaf by its brand kit (`ironleaf-brand (the brand kit, kept outside this repository)`), copied by `tools/make-icon.py` and `ironleaf-brand/src/build.py` |
| `build-standalone/build/installerSidebar.bmp`, `uninstallerSidebar.bmp` | The Windows installer's side picture | Drawn for Ironleaf: the leaf on a sheet of paper, with Besley and Source Serif 4 |
| `resources/tray/ironleaf-tray-white.ico`, `ironleaf-tray-dark.ico`, `ironleaf-tray-white.png`, `ironleaf-tray-dark.png`, `ironleaf-tray-white@2x.png`, `ironleaf-tray-dark@2x.png` | The tray icon (the leaf alone, one colour) | Drawn for Ironleaf by its brand kit, copied by `tools/make-tray-icons.py` |
| `extensions/clipper/icons/icon-16.png`, `icon-32.png`, `icon-48.png`, `icon-128.png` | The web clipper's icon in the browser's toolbar | `resources/icon.png`, made smaller |
| `phone/icon.svg`, `phone/public/icon-180.png`, `icon-192.png`, `icon-512.png` | The phone page's icon on a home screen | Drawn for Ironleaf by its brand kit |
| `src/renderer/src/desk/css/paper.webp`, `paper-dark.webp`, `phone/src/paper.webp`, `paper-dark.webp` | The grain of the paper and of the desk under it | Made for Ironleaf from computed noise |
| `src/renderer/src/components/Icon.tsx` | Every interface icon | Drawn for Ironleaf (24 × 24 line paths) |

## Fonts

| File | Font | Licence |
|---|---|---|
| `src/renderer/src/desk/fonts/besley.woff2`, `besley-italic.woff2` | Besley (The Besley Project Authors), the window's names and headings: the Latin files of `@fontsource-variable/besley`, unchanged | SIL Open Font License 1.1 (`OFL.txt`) |
| `src/renderer/src/desk/fonts/source-serif.woff2`, `source-serif-italic.woff2` | Source Serif 4 (Adobe), the window's sentences: the Latin files of `@fontsource-variable/source-serif-4`, unchanged | SIL Open Font License 1.1 (`OFL.txt`) |
| `src/renderer/src/desk/fonts/ia-quattro.woff2`, `ia-quattro-bold.woff2`, `ia-mono.woff2` | iA Writer Quattro and iA Writer Mono (Information Architects), the window's dates, counts, labels and code: the Latin files of `@fontsource/ia-writer-quattro` and `@fontsource/ia-writer-mono`, unchanged | SIL Open Font License 1.1 (`OFL.txt`) |
| `src/renderer/src/desk/fonts/besley-ext-italic.woff2`, `besley-ext.woff2` | Besley, the accents and macrons of the window's names: the Latin and Latin Extended files of `@fontsource-variable/besley`, unchanged | SIL Open Font License 1.1 (`OFL.txt`) |
| `src/renderer/src/desk/fonts/source-serif-ext-italic.woff2`, `source-serif-ext.woff2` | Source Serif 4, the accents and macrons of the window's sentences: the Latin and Latin Extended files of `@fontsource-variable/source-serif-4`, unchanged | SIL Open Font License 1.1 (`OFL.txt`) |
| `src/renderer/src/desk/fonts/instrument-sans-ext-italic.woff2`, `instrument-sans-ext.woff2`, `instrument-sans-italic.woff2`, `instrument-sans.woff2` | Instrument Sans, the letters of Daylight, Harbour and Blueprint: the Latin and Latin Extended files of `@fontsource-variable/instrument-sans`, unchanged | SIL Open Font License 1.1 (`OFL.txt`) |
| `src/renderer/src/desk/fonts/inclusive-sans-ext-italic.woff2`, `inclusive-sans-ext.woff2`, `inclusive-sans-italic.woff2`, `inclusive-sans.woff2` | Inclusive Sans, the letters of Clear: the Latin and Latin Extended files of `@fontsource-variable/inclusive-sans`, unchanged | SIL Open Font License 1.1 (`OFL.txt`) |
| `src/renderer/src/desk/fonts/vollkorn-ext-italic.woff2`, `vollkorn-ext.woff2`, `vollkorn-italic.woff2`, `vollkorn.woff2` | Vollkorn, the letters of Library and Red earth: the Latin and Latin Extended files of `@fontsource-variable/vollkorn`, unchanged | SIL Open Font License 1.1 (`OFL.txt`) |
| `src/renderer/src/desk/fonts/alegreya-sans-bold-italic.woff2`, `alegreya-sans-bold.woff2`, `alegreya-sans-ext-bold-italic.woff2`, `alegreya-sans-ext-bold.woff2`, `alegreya-sans-ext-italic.woff2`, `alegreya-sans-ext.woff2`, `alegreya-sans-italic.woff2`, `alegreya-sans.woff2` | Alegreya Sans, the small facts of Library and Red earth: the Latin and Latin Extended files of `@fontsource/alegreya-sans`, unchanged | SIL Open Font License 1.1 (`OFL.txt`) |
| `src/renderer/src/desk/fonts/caslon-condensed-ext-italic.woff2`, `caslon-condensed-ext.woff2`, `caslon-condensed-italic.woff2`, `caslon-condensed.woff2` | Libre Caslon Condensed, the headlines of Broadsheet: the Latin and Latin Extended files of `@fontsource-variable/libre-caslon-condensed`, unchanged | SIL Open Font License 1.1 (`OFL.txt`) |
| `src/renderer/src/desk/fonts/newsreader-ext-italic.woff2`, `newsreader-ext.woff2`, `newsreader-italic.woff2`, `newsreader.woff2` | Newsreader, the sentences of Broadsheet: the Latin and Latin Extended files of `@fontsource-variable/newsreader`, unchanged | SIL Open Font License 1.1 (`OFL.txt`) |
| `src/renderer/src/desk/fonts/sofia-sans-ext-italic.woff2`, `sofia-sans-ext.woff2`, `sofia-sans-italic.woff2`, `sofia-sans.woff2` | Sofia Sans, the small facts of Broadsheet: the Latin and Latin Extended files of `@fontsource-variable/sofia-sans`, unchanged | SIL Open Font License 1.1 (`OFL.txt`) |
| `src/renderer/src/desk/fonts/familjen-grotesk-ext-italic.woff2`, `familjen-grotesk-ext.woff2`, `familjen-grotesk-italic.woff2`, `familjen-grotesk.woff2` | Familjen Grotesk, the names of Blueprint: the Latin and Latin Extended files of `@fontsource-variable/familjen-grotesk`, unchanged | SIL Open Font License 1.1 (`OFL.txt`) |
| `src/renderer/src/desk/fonts/red-hat-mono-ext-italic.woff2`, `red-hat-mono-ext.woff2`, `red-hat-mono-italic.woff2`, `red-hat-mono.woff2` | Red Hat Mono, the small facts of Blueprint: the Latin and Latin Extended files of `@fontsource-variable/red-hat-mono`, unchanged | SIL Open Font License 1.1 (`OFL.txt`) |
| `src/renderer/src/desk/fonts/courier-prime-bold-italic.woff2`, `courier-prime-bold.woff2`, `courier-prime-ext-bold-italic.woff2`, `courier-prime-ext-bold.woff2`, `courier-prime-ext-italic.woff2`, `courier-prime-ext.woff2`, `courier-prime-italic.woff2`, `courier-prime.woff2` | Courier Prime, the letters of Manuscript: the Latin and Latin Extended files of `@fontsource/courier-prime`, unchanged | SIL Open Font License 1.1 (`OFL.txt`) |
| `src/renderer/src/desk/fonts/figtree-ext-italic.woff2`, `figtree-ext.woff2`, `figtree-italic.woff2`, `figtree.woff2` | Figtree, the letters of Dusk: the Latin and Latin Extended files of `@fontsource-variable/figtree`, unchanged | SIL Open Font License 1.1 (`OFL.txt`) |
| `src/renderer/src/desk/fonts/jetbrains-mono-ext-italic.woff2`, `jetbrains-mono-ext.woff2`, `jetbrains-mono-italic.woff2`, `jetbrains-mono.woff2` | JetBrains Mono, the letters of Carbon, and code in the plain looks: the Latin and Latin Extended files of `@fontsource-variable/jetbrains-mono`, unchanged | SIL Open Font License 1.1 (`OFL.txt`) |
| `src/renderer/src/desk/fonts/OFL.txt` | Their licence and copyright lines, shipped beside them | — |
| `extensions/clipper/fonts/besley.woff2`, `source-serif.woff2`, `ia-quattro.woff2`, `OFL.txt` | The same three fonts and their licence, for the web clipper's popup | SIL Open Font License 1.1 (`OFL.txt`) |
| `phone/public/fonts/besley.woff2`, `source-serif.woff2`, `source-serif-italic.woff2`, `ia-quattro.woff2`, `OFL.txt` | The same fonts and their licence, for the phone page | SIL Open Font License 1.1 (`OFL.txt`) |
| `resources/design-fonts/source-serif-4-latin.woff2` | Source Serif 4 (Adobe), the Design studio's serif: headlines and pull quotes on designed pages only, never the app's window | SIL Open Font License 1.1 (`SourceSerif4-OFL.txt`) |
| `resources/design-fonts/geist-latin.woff2` | Geist (Vercel), the Design studio's sans on designed pages | SIL Open Font License 1.1 (`Geist-OFL.txt`) |
| `resources/design-fonts/SourceSerif4-OFL.txt`, `Geist-OFL.txt` | The licences, shipped beside the fonts | — |
| KaTeX's fonts (bundled from `node_modules/katex/dist/fonts`) | Maths fonts | MIT (KaTeX) |

## Fetched when the person asks, never shipped

| File | What it is | Licence |
|---|---|---|
| `encoder-model.int8.onnx`, `decoder_joint-model.int8.onnx`, `vocab.txt` | NVIDIA Parakeet TDT-CTC 110M (https://huggingface.co/nvidia/parakeet-tdt_ctc-110m), ClickUp's 8-bit ONNX export (https://huggingface.co/clickup/parakeet-tdt_ctc-110m-onnx, revision `0806479e`), unmodified: writes English speech down on this PC only. Downloaded from Settings › AI › Transcription, held to the checksums in `src/main/speech/store.ts` | CC-BY-4.0 (NVIDIA) |

## Files of others we ship unchanged

| File | What it is | Licence |
|---|---|---|
| `resources/models/all-MiniLM-L6-v2/onnx/model_quantized.onnx`, `config.json`, `tokenizer.json`, `tokenizer_config.json`, `special_tokens_map.json` | all-MiniLM-L6-v2 (sentence-transformers), quantized ONNX export from https://huggingface.co/Xenova/all-MiniLM-L6-v2, unmodified: on-device embeddings for finding notes by meaning (10.0). Checksums in `SOURCE.md` | Apache-2.0 |
| `resources/models/all-MiniLM-L6-v2/SOURCE.md` | Where the model came from, its licence and checksums | Ours |
| `resources/models/ms-marco-MiniLM-L-6-v2/onnx/model_quantized.onnx`, `config.json`, `tokenizer.json`, `tokenizer_config.json`, `special_tokens_map.json` | ms-marco-MiniLM-L6-v2 (cross-encoder), quantized ONNX export from https://huggingface.co/Xenova/ms-marco-MiniLM-L-6-v2, unmodified: on-device reranking of search results (10.0). Checksums in `SOURCE.md` | Apache-2.0 |
| `resources/models/ms-marco-MiniLM-L-6-v2/SOURCE.md` | Where the reranker came from, its licence and checksums | Ours |
| `resources/models/speaker/segmentation-3-0-int8.onnx` | pyannote/segmentation-3.0 (https://huggingface.co/pyannote/segmentation-3.0), sherpa-onnx export (https://github.com/k2-fsa/sherpa-onnx, release speaker-segmentation-models), unmodified: who speaks when in each 10-second window for telling meeting voices apart on this PC only. Checksums in `SOURCE.md` | MIT (CNRS) (`LICENSE-pyannote-segmentation-3.0`) |
| `resources/models/speaker/campplus-zh-en-advanced.onnx` | iic/speech_campplus_sv_zh_en_16k-common_advanced (https://www.modelscope.cn/models/iic/speech_campplus_sv_zh_en_16k-common_advanced/summary), sherpa-onnx export (release speaker-recongition-models), unmodified: what each voice sounds like for telling meeting voices apart on this PC only. Checksums in `SOURCE.md` | Apache-2.0 (3D-Speaker, Alibaba DAMO) (`LICENSE-Apache-2.0`) |
| `resources/models/speaker/SOURCE.md` | Where the speaker models came from, their licences and checksums | Ours |
| `resources/models/tesseract/eng.traineddata.gz` | Tesseract English language data (tessdata_best, integer LSTM), from the npm package @tesseract.js-data/eng 1.0.0 (folder 4.0.0_best_int), unmodified: reading the words in filed scans on this PC (3.1). Checksum in `SOURCE.md` | Apache-2.0 |
| `resources/models/tesseract/SOURCE.md` | Where the language data came from, its licence and checksum | Ours |
| `src/renderer/src/assets/pdfjs/pdf.min.mjs`, `pdf.worker.min.mjs` | PDF.js 6.3.289 (Mozilla, https://github.com/mozilla/pdf.js, from pdfjs-dist), unmodified except the source-map line. Draws a PDF's first page for the project Files grid, the Assets page and canvas cards (`src/renderer/src/lib/pdfThumb.ts`); reads PDFs' words for searching inside project files, in a worker thread on the main side (`src/main/doc-text.ts`, the same copy found beside the window's files) | Apache-2.0 (`PDFJS-LICENSE.txt`) |
| `src/renderer/src/assets/pdfjs/PDFJS-LICENSE.txt` | PDF.js's licence | — |

## Libraries bundled into the app

| Package | Used for | Licence |
|---|---|---|
| react, react-dom | The window's interface | MIT |
| @codemirror/*, @lezer/* | The note editor and Markdown parsing | MIT |
| markdown-it, markdown-it-footnote | Reading mode and previews | MIT |
| katex | Maths | MIT |
| mermaid (with its dependencies, including cytoscape and dompurify) | Diagrams | MIT (dompurify: MPL-2.0 or Apache-2.0) |
| d3-force, d3-contour | The Map: where notes sit, and the lines round each group of them | ISC |
| yjs | Two people writing in one note, and phones | MIT |
| echarts | Charts | Apache-2.0 |
| yaml | Properties (front matter) | ISC |
| @earendil-works/pi-ai | Model calls when Ironleaf runs on its own (development) | MIT |
| jose | Verifying Teams/Enterprise licence files and the signature on update descriptions (latest.json.sig) | MIT |

The full list of bundled packages, with licence texts, is THIRD_PARTY_NOTICES.md (`node tools/third-party-notices.mjs`).
