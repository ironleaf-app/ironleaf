import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';

// Strict Content Security Policy for the packaged renderer. It is only added to
// production builds because Vite's dev server injects inline scripts for hot reload.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  // Pictures, PDFs, sound and video among the notes are shown from the notes folder itself (file:).
  "img-src 'self' data: blob: file:",
  "media-src 'self' blob: file:",
  // A PDF among the notes (file:), and pages shown sandboxed at their own address (src/main/frame-files.ts).
  "frame-src file: nv-frame:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function productionCsp(): Plugin {
  return {
    name: 'neuralvault-production-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
    },
  };
}

// Find and replace's worker (tools/build-replace-worker.mjs) laid beside the main bundle whenever it is written, in
// `electron-vite dev` too: without it the matching runs on the main thread, where a slow pattern can't be stopped
// (3.1 review, 9 Dec 2026). `npm run build` still runs the tool afterwards; this makes every build carry it.
function replaceWorker(): Plugin {
  return {
    name: 'ironleaf-replace-worker',
    writeBundle(options) {
      const dir = options.dir ?? (options.file ? resolve(options.file, '..') : resolve(__dirname, 'out/main'));
      execFileSync(process.execPath, [resolve(__dirname, 'tools/build-replace-worker.mjs'), '--to', dir], { stdio: 'inherit' });
      // The meaning and speaker workers too (3.1 QA, 10 Dec 2026): a plain `electron-vite build` or `dev` left out
      // meaning-worker.cjs, so the embedding model ran on the main thread and every save waited behind it (a note's
      // words took 10 s or more to reach the disk while a library was being read for meaning).
      execFileSync(process.execPath, [resolve(__dirname, 'tools/build-meaning-worker.mjs'), '--to', dir], { stdio: 'inherit' });
      execFileSync(process.execPath, [resolve(__dirname, 'tools/build-speaker-worker.mjs'), '--to', dir], { stdio: 'inherit' });
      execFileSync(process.execPath, [resolve(__dirname, 'tools/build-speech-worker.mjs'), '--to', dir], { stdio: 'inherit' });
    },
  };
}

// The shipped bundle is minified and carries no comments at all: the source's comments stay in the source. Third-party
// licence texts ship in THIRD_PARTY_NOTICES.md (tools/third-party-notices.mjs), so no licence header is needed inline.
const STRIPPED = { comments: { legal: false, annotation: false, jsdoc: false } } as const;

export default defineConfig({
  main: {
    plugins: [replaceWorker()],
    // Outlook and Google app IDs for a release build (src/main/connect/config.ts); empty in a plain build.
    define: { __NV_CONNECT_APPS__: JSON.stringify(process.env.NV_CONNECT_APPS ?? '') },
    build: { minify: true, rollupOptions: { output: STRIPPED } },
  },
  preload: {
    // A sandboxed preload can't load modules from node_modules, so bundle everything.
    build: { externalizeDeps: false, minify: true, rollupOptions: { output: STRIPPED } },
  },
  renderer: {
    plugins: [react(), productionCsp()],
    // The window, and Quick capture's box (src/main/capture.ts) as a small page of its own.
    build: {
      minify: true,
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/renderer/index.html'), capture: resolve(__dirname, 'src/renderer/capture.html') },
        output: STRIPPED,
      },
    },
  },
});
