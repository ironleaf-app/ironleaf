// Ironleaf Clipper background worker (Chrome, Edge, and Firefox MV3): reads the active tab, fetches its pictures,
// handles context-menu Highlight & Read-Later actions, sends clips to Ironleaf on 127.0.0.1, and queues clips while
// Ironleaf is closed. Nothing leaves the person's own PC.
import { ClipperApi } from './api.js';
import { prepareClipPayload } from './format.js';
import { createQueue } from './queue.js';

const ext = typeof browser !== 'undefined' ? browser : chrome;

const storage = {
  async get(k) {
    return (await ext.storage.local.get(k))[k];
  },
  async set(k, v) {
    await ext.storage.local.set({ [k]: v });
  },
  async remove(k) {
    await ext.storage.local.remove(k);
  },
};
const api = new ClipperApi({ storage });
const queue = createQueue(storage);
const IMAGE_MAX = 8 * 1024 * 1024;
const MENU_HIGHLIGHT = 'ironleaf-clip-highlight';
const MENU_READ_LATER = 'ironleaf-clip-read-later';

/** Fetch a page picture from the worker (carries the extension's host permission, never sends cookies). */
async function fetchImage(url) {
  const res = await fetch(url, { credentials: 'omit' });
  if (!res.ok) return null;
  const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!/^image\/(png|jpe?g|gif|webp)$/.test(type)) return null;
  const buf = new Uint8Array(await res.arrayBuffer());
  if (!buf.length || buf.length > IMAGE_MAX) return null;
  let bin = '';
  for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192));
  return { url, data: btoa(bin), type };
}

async function activeTab() {
  const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
  return tab ?? null;
}

/** Read the open page on demand (the content script is injected only when clipping, never left running). */
async function collect(tabId) {
  await ext.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
  const page = await ext.tabs.sendMessage(tabId, { kind: 'nvault-collect' });
  if (!page || page.error) throw new Error(page?.error || 'The page could not be read.');
  return page;
}

/** Brief toolbar badge feedback for context-menu clips. */
async function flashBadge(text, color) {
  if (!ext.action?.setBadgeText) return;
  try {
    await ext.action.setBadgeBackgroundColor({ color });
    await ext.action.setBadgeText({ text });
    setTimeout(() => {
      void ext.action.setBadgeText({ text: '' }).catch(() => undefined);
    }, 2600);
  } catch {
    // Badge API optional on some platforms.
  }
}

/** Queued clips sent in order; stops where Ironleaf stops answering (the rest wait). */
async function flush() {
  const waiting = await queue.all();
  let sent = 0;
  for (const item of waiting) {
    try {
      await api.clip(item.clip);
    } catch (err) {
      if (err.code === 'not-running') break;
      if (err.code === 'unpaired' || err.code === 'refused' || err.code === 'off') break;
      // A clip Ironleaf refuses is left waiting rather than silently dropped.
      break;
    }
    await queue.remove(item.id);
    sent += 1;
  }
  return { sent, waiting: await queue.count() };
}

/** Send a clip payload to Ironleaf or queue it when Ironleaf is closed. */
async function sendOrQueue(payload) {
  try {
    const done = await api.clip(payload);
    const after = await flush().catch(() => ({ sent: 0 }));
    return { done, flushed: after.sent };
  } catch (err) {
    if (err.code === 'not-running') {
      await queue.add(payload);
      return { queued: true, waiting: await queue.count() };
    }
    return { error: err.words || err.message, code: err.code };
  }
}

/** Build and deliver a clip of any supported kind (`article`, `highlight`, `selection`, `bookmark`, `screenshot`). */
async function performClip(tab, req) {
  let page;
  try {
    page = await collect(tab.id);
  } catch (err) {
    if (req.fallbackPage) {
      page = req.fallbackPage;
    } else {
      return { error: err.message || 'This page cannot be clipped. Try an ordinary web page.' };
    }
  }
  const kind = req?.kind;
  if (kind !== 'article' && kind !== 'highlight' && kind !== 'selection' && kind !== 'bookmark' && kind !== 'screenshot') {
    return { error: 'Pick what to clip first.' };
  }
  if (kind === 'highlight' && !page.selection?.text?.trim()) {
    return { error: 'Nothing is selected on the page. Select text to highlight first.' };
  }
  if (kind === 'selection' && !page.selection) {
    return { error: 'Nothing is selected on the page. Select what to clip first.' };
  }

  let places = null;
  if (req.readLater && !req.place) {
    places = await api.places().catch(() => null);
  }

  const payload = prepareClipPayload({
    kind,
    page,
    place: req.place ?? null,
    tags: req.tags ?? [],
    note: req.note ?? '',
    readLater: !!req.readLater,
    places,
  });

  if (kind === 'article') {
    payload.html = page.html;
    payload.images = [];
    for (const src of (page.images ?? []).slice(0, 30)) {
      const img = await fetchImage(src).catch(() => null);
      if (img) payload.images.push(img);
    }
  } else if (kind === 'selection') {
    payload.html = page.selection.html;
    payload.text = page.selection.text;
    payload.images = [];
    for (const src of (page.images ?? []).slice(0, 10)) {
      const img = await fetchImage(src).catch(() => null);
      if (img) payload.images.push(img);
      if (payload.images.length >= 10) break;
    }
  } else if (kind === 'bookmark') {
    if (page.image) {
      const img = await fetchImage(page.image).catch(() => null);
      if (img) payload.images = [img];
    }
  } else if (kind === 'screenshot') {
    const shot = await ext.tabs.captureVisibleTab(tab.windowId, { format: 'png' }).catch(() => null);
    if (!shot) return { error: 'The screenshot did not come through. Try again.' };
    payload.screenshot = { url: '', data: shot, type: 'image/png' };
  }
  // Note: `kind === 'highlight'` already populated `payload.html = ''` and `payload.text = '==...=='` in prepareClipPayload.

  return sendOrQueue(payload);
}

/** Register right-click context menus for Highlight and Read-Later clipping. */
function registerContextMenus() {
  if (!ext.contextMenus?.create) return;
  try {
    ext.contextMenus.removeAll(() => {
      ext.contextMenus.create({
        id: MENU_HIGHLIGHT,
        title: 'Clip highlight to Ironleaf',
        contexts: ['selection'],
      });
      ext.contextMenus.create({
        id: MENU_READ_LATER,
        title: 'Save to Ironleaf Read Later',
        contexts: ['page', 'link'],
      });
    });
  } catch {
    // Ignore if browser disallows menu registration in test contexts.
  }
}

ext.runtime.onMessage.addListener((msg, _sender, send) => {
  (async () => {
    if (!msg || typeof msg !== 'object') return { error: 'Nothing asked.' };
    // How things stand: Ironleaf status, where a clip can land, and how many clips wait.
    if (msg.kind === 'state') {
      try {
        const status = await api.status();
        let places = null;
        if (status.paired && status.enabled) places = await api.places().catch(() => null);
        return { status, places, queued: await queue.count() };
      } catch (err) {
        return { status: null, error: err.words || err.message, code: err.code, queued: await queue.count() };
      }
    }
    // The open page, read for the popup (its title, selected text, and images).
    if (msg.kind === 'page') {
      const tab = await activeTab();
      if (!tab?.id) return { error: 'No page is open to clip.' };
      try {
        const page = await collect(tab.id);
        return { page: { ...page, html: undefined, images: page.images } };
      } catch (err) {
        return { error: err.message || 'This page cannot be clipped. Try an ordinary web page.' };
      }
    }
    // Paired once with the code Ironleaf Settings shows; waiting clips go straight away.
    if (msg.kind === 'pair') {
      try {
        await api.pair(msg.code);
        const after = await flush().catch(() => ({ sent: 0, waiting: 0 }));
        return { paired: true, flushed: after.sent };
      } catch (err) {
        return { error: err.words || err.message, code: err.code };
      }
    }
    // A clip sent (kept waiting when Ironleaf is not running).
    if (msg.kind === 'clip') {
      const tab = await activeTab();
      if (!tab?.id) return { error: 'No page is open to clip.' };
      return performClip(tab, msg.clip ?? {});
    }
    // Waiting clips sent now.
    if (msg.kind === 'flush') {
      try {
        return await flush();
      } catch (err) {
        return { error: err.words || err.message };
      }
    }
    return { error: 'Nothing asked.' };
  })()
    .then(send)
    .catch((err) => send({ error: err.words || err.message || 'Something went wrong. Try again.' }));
  return true;
});

if (ext.contextMenus?.onClicked) {
  ext.contextMenus.onClicked.addListener((info, tab) => {
    void (async () => {
      if (!tab?.id) return;
      if (info.menuItemId === MENU_HIGHLIGHT) {
        const fallbackText = String(info.selectionText ?? '').trim();
        const fallbackPage = fallbackText
          ? {
              url: info.pageUrl || tab.url || '',
              title: tab.title || '',
              site: '',
              images: [],
              selection: { text: fallbackText, html: '' },
            }
          : null;
        const res = await performClip(tab, { kind: 'highlight', fallbackPage });
        if (res?.done) await flashBadge('✓', '#357553');
        else if (res?.queued) await flashBadge('…', '#8a5e0d');
        else await flashBadge('!', '#b3372a');
        return;
      }
      if (info.menuItemId === MENU_READ_LATER) {
        if (info.linkUrl && /^https?:\/\//i.test(info.linkUrl)) {
          const places = await api.places().catch(() => null);
          const payload = prepareClipPayload({
            kind: 'bookmark',
            page: { url: info.linkUrl, title: info.linkText || info.linkUrl, site: '', images: [] },
            readLater: true,
            places,
          });
          const res = await sendOrQueue(payload);
          if (res?.done) await flashBadge('✓', '#357553');
          else if (res?.queued) await flashBadge('…', '#8a5e0d');
          else await flashBadge('!', '#b3372a');
          return;
        }
        const res = await performClip(tab, { kind: 'article', readLater: true });
        if (res?.done) await flashBadge('✓', '#357553');
        else if (res?.queued) await flashBadge('…', '#8a5e0d');
        else await flashBadge('!', '#b3372a');
      }
    })();
  });
}

// Waiting clips go when Ironleaf runs again (checked every few minutes, and whenever the popup opens).
ext.runtime.onStartup.addListener(() => {
  registerContextMenus();
  void flush().catch(() => undefined);
});
ext.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'nvault-flush') void flush().catch(() => undefined);
});
ext.runtime.onInstalled.addListener(() => {
  registerContextMenus();
  Promise.resolve(ext.alarms.create('nvault-flush', { periodInMinutes: 5 })).catch(() => undefined);
});
