# Tesseract English language data (LSTM, integer)

Read words in filed scans on this PC (3.1, plan row #6; src/main/ocr-scan.ts). Nothing is downloaded at run time:
tesseract.js reads this file from the app's own folder.

- File: eng.traineddata.gz, 2,952,873 bytes, sha256 45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91
- Source: the npm package @tesseract.js-data/eng 1.0.0, folder 4.0.0_best_int (the tessdata_best English model,
  converted to integer weights, gzipped), as published for tesseract.js.
- Upstream: the Tesseract project's tessdata_best. Licence: Apache-2.0.
