// SPDX-License-Identifier: AGPL-3.0-or-later
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(rootDir, 'dist');

function copyPwaAssets(): Plugin {
  return {
    name: 'ironleaf-phone-pwa-assets',
    closeBundle() {
      mkdirSync(outDir, { recursive: true });
      for (const file of ['manifest.webmanifest', 'sw.js', 'icon.svg']) {
        const src = path.join(rootDir, file);
        if (existsSync(src)) copyFileSync(src, path.join(outDir, file));
      }
      // Keep manifest and icon linked at the PWA root so start_url "./" and scope "./" resolve to the app root.
      const indexFile = path.join(outDir, 'index.html');
      if (existsSync(indexFile)) {
        const html = readFileSync(indexFile, 'utf8')
          .replace(/href="\.\/assets\/manifest-[^"]+\.webmanifest"/g, 'href="./manifest.webmanifest"')
          .replace(/href="\.\/assets\/icon-[^"]+\.svg"/g, 'href="./icon.svg"');
        writeFileSync(indexFile, html);
      }
    },
  };
}

export default defineConfig({
  root: rootDir,
  base: './',
  plugins: [copyPwaAssets()],
  build: {
    outDir,
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
  },
});
