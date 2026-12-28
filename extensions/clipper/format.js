// Pure formatting helpers for Ironleaf Clipper v2 (shared by background.js, popup.js, and unit tests).
// Keeps highlight clips aligned with Ironleaf's Highlights Library (`==selected text==` per line) and
// read-later clips cleanly tagged (`#read-later`), filed into Reading List / Inbox, with `read_later: true`.

export const READ_LATER_TAG = 'read-later';
export const HIGHLIGHT_TAG = 'highlight';
export const READ_LATER_FOLDERS = ['Reading List', 'Inbox'];

/** Deduplicate tags case-insensitively while stripping leading `#` markers. */
export function mergeTags(...lists) {
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const tag = String(raw ?? '').trim().replace(/^#+/, '');
      if (!tag) continue;
      const key = tag.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(tag);
    }
  }
  return out;
}

/** Pick the best Reading List / Inbox destination folder from Ironleaf's places list. */
export function resolveReadLaterPlace(places, explicitPlace = null) {
  if (explicitPlace) return explicitPlace;
  const folders = Array.isArray(places?.folders) ? places.folders : [];
  for (const preferred of READ_LATER_FOLDERS) {
    const match = folders.find((f) => String(f).toLowerCase() === preferred.toLowerCase());
    if (match) return { kind: 'folder', path: match };
  }
  const suffixMatch = folders.find((f) => /(?:^|\/)(?:reading list|inbox)$/i.test(String(f)));
  if (suffixMatch) return { kind: 'folder', path: suffixMatch };
  return { kind: 'folder', path: READ_LATER_FOLDERS[0] };
}

/**
 * Format selected web text as clean Ironleaf Markdown highlights (`==selected text==`) with source title & URL.
 * Each non-empty line/paragraph is wrapped cleanly with no interior edge whitespace so Ironleaf's Highlights
 * Library (`src/shared/highlights-index.ts`) indexes every line as a web clip highlight.
 */
export function formatHighlightMarkdown(selectedText, title, url) {
  const lines = String(selectedText ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim().replace(/^=+|=+$/g, '').trim())
    .filter(Boolean);
  if (!lines.length) return '';
  const marks = lines.map((line) => `==${line}==`);
  const safeTitle = String(title ?? '').replace(/[\[\]\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  const safeUrl = String(url ?? '').trim();
  if (safeUrl) {
    const label = safeTitle || safeUrl;
    marks.push(`Source: [${label}](${safeUrl})`);
  } else if (safeTitle) {
    marks.push(`Source: ${safeTitle}`);
  }
  return marks.join('\n\n');
}

/**
 * Build the wire payload sent to Ironleaf's local clipper server (`/clip`).
 * - `kind: 'highlight'` maps to wire `kind: 'selection'` with empty `html` and `==selected text==` Markdown
 *   so Ironleaf keeps the highlight syntax verbatim in its Highlights Library.
 * - `readLater: true` adds `read-later` tag, sets `read_later: true` frontmatter metadata, and routes
 *   default destination to Reading List / Inbox.
 */
export function prepareClipPayload({ kind, page, place = null, tags = [], note = '', readLater = false, places = null }) {
  const isHighlight = kind === 'highlight';
  const wireKind = isHighlight ? 'selection' : kind;
  const mergedTags = mergeTags(
    tags,
    isHighlight ? [HIGHLIGHT_TAG] : [],
    readLater ? [READ_LATER_TAG] : [],
  );
  const resolvedPlace = readLater ? resolveReadLaterPlace(places, place) : place;

  const payload = {
    kind: wireKind,
    url: page.url,
    title: page.title || '',
    ...(page.description ? { description: page.description } : {}),
    ...(page.author ? { author: page.author } : {}),
    ...(page.published ? { published: page.published } : {}),
    ...(page.site ? { site: page.site } : {}),
    ...(resolvedPlace ? { place: resolvedPlace } : {}),
    ...(mergedTags.length ? { tags: mergedTags } : {}),
    ...(note ? { note } : {}),
    ...(readLater ? { read_later: true, frontmatter: { read_later: true } } : {}),
    ...(isHighlight ? { highlight: true } : {}),
  };

  if (isHighlight) {
    const rawText = page.selection?.text || '';
    const md = formatHighlightMarkdown(rawText, page.title || page.site || '', page.url);
    payload.html = '';
    payload.text = md;
  }

  return payload;
}
