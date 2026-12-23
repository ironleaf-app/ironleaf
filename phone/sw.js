// SPDX-License-Identifier: AGPL-3.0-or-later
// Ironleaf Phone PWA service worker: caches static application shell assets only.
// Security invariant: NEVER caches decrypted vault data, NEVER caches /api/ requests, NEVER caches auth/OIDC callbacks,
// and NEVER stores private or no-store responses in the Cache API. Encrypted vault content lives solely in IndexedDB
// wrapped under the vault key (phone/src/sync/idb.ts).

const CACHE_NAME = 'ironleaf-phone-shell-v1';
const SHELL_ASSETS = ['./', './index.html', './manifest.webmanifest', './icon.svg'];
const STATIC_ASSET_RE = /\.(?:html|js|mjs|css|svg|png|webp|ico|webmanifest|woff2?)$/i;

/** Returns true only for same-origin static app-shell GET requests (never API, auth, or vault data). */
function isCacheableShellRequest(request, origin) {
  if (!request || request.method !== 'GET') return false;
  if (request.headers && request.headers.has('authorization')) return false;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return false;
  }
  if (url.origin !== origin) return false;
  const pathname = url.pathname;
  // Never cache any API route, sync endpoint, blob, or OIDC callback.
  if (pathname.startsWith('/api/') || pathname.includes('/api/v1/') || pathname.includes('/oauth/') || pathname.includes('/oidc/')) {
    return false;
  }
  if (url.searchParams.has('code') || url.searchParams.has('state') || url.searchParams.has('ticket')) {
    return false;
  }
  if (request.mode === 'navigate') return true;
  if (pathname.endsWith('/')) return true;
  return STATIC_ASSET_RE.test(pathname);
}

/** Ensures a response is safe to keep in the shell cache (never private/no-store or non-basic). */
function isCacheableShellResponse(response) {
  if (!response || !response.ok) return false;
  if (response.type !== 'basic' && response.type !== 'default') return false;
  const cc = (response.headers.get('cache-control') || '').toLowerCase();
  if (cc.includes('no-store') || cc.includes('private')) return false;
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('application/octet-stream') || ct.includes('application/json')) return false;
  return true;
}

if (typeof self !== 'undefined' && typeof self.addEventListener === 'function') {
  self.addEventListener('install', (event) => {
    event.waitUntil(
      caches
        .open(CACHE_NAME)
        .then((cache) => cache.addAll(SHELL_ASSETS))
        .then(() => self.skipWaiting()),
    );
  });

  self.addEventListener('activate', (event) => {
    event.waitUntil(
      caches
        .keys()
        .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
        .then(() => self.clients.claim()),
    );
  });

  self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (!isCacheableShellRequest(req, self.location.origin)) return;

    if (req.mode === 'navigate') {
      event.respondWith(
        fetch(req)
          .then((res) => {
            if (isCacheableShellResponse(res)) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy)).catch(() => {});
            }
            return res;
          })
          .catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./'))),
      );
      return;
    }

    event.respondWith(
      caches.match(req).then((cached) => {
        const fetched = fetch(req)
          .then((res) => {
            if (isCacheableShellResponse(res)) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || fetched;
      }),
    );
  });
}
