// Main-process universal source importer for Notebook mode (Phase 4A):
//   - Open-web pages via Ironleaf's existing SSRF-safe, DNS-pinned `webGet` (src/main/web-read.ts).
//   - YouTube videos with metadata + public caption track extraction into timestamped Markdown.
// Saves portable Markdown notes into `<folder>/Notebook/Sources/<slug>.md` and auto-ticks them in `Sources.md`.

import { pageWords, readCapped, systemLookup, titleOfHtml, webGet, type HostLookup } from './web-read';
import {
  classifySourceUrl,
  formatWebSourceMarkdown,
  formatYouTubeTranscriptMarkdown,
  notebookSourcesDir,
  parseCaptionXmlOrJson,
  sourceSlug,
  type CaptionCue,
  type NotebookUrlImportResult,
  type WebSourceKind,
} from '../shared/notebook-sources';
import type { SourcesChoice } from '../shared/notebook';

const MAX_WEB_BYTES = 3_000_000;
const MAX_WEB_CHARS = 40_000;
const MAX_CAPTION_BYTES = 2_000_000;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Ironleaf';

export interface FetchUrlOptions {
  fetchImpl?: typeof fetch;
  lookup?: HostLookup;
  capturedIso: string;
}

export interface FetchedSourceDoc {
  kind: WebSourceKind;
  url: string;
  title: string;
  slug: string;
  markdown: string;
  hasTranscript?: boolean;
}

/** Extracts a balanced JSON object literal starting after `marker` inside a script tag. */
function extractJsonAfter(html: string, marker: string): unknown | null {
  const idx = html.indexOf(marker);
  if (idx < 0) return null;
  const start = html.indexOf('{', idx + marker.length);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < html.length && i < start + 1_500_000; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function metaTagContent(html: string, name: string): string {
  const tag = new RegExp(`<meta\\b[^>]*(?:property|name)=["']${name}["'][^>]*>`, 'i').exec(html)?.[0];
  return tag ? /content=(["'])((?:(?!\1)[\s\S])*)\1/i.exec(tag)?.[2]?.trim() ?? '' : '';
}

interface CaptionTrackCandidate {
  baseUrl: string;
  lang: string;
  auto: boolean;
}

/** Extracts title, channel, short description and ranked caption track URLs from a YouTube watch page. */
export function extractYouTubePageData(html: string): {
  title: string;
  channel?: string;
  description?: string;
  captionUrls: string[];
} {
  const player = (extractJsonAfter(html, 'ytInitialPlayerResponse =') ??
    extractJsonAfter(html, 'ytInitialPlayerResponse=')) as {
    videoDetails?: { title?: string; author?: string; shortDescription?: string };
    captions?: {
      playerCaptionsTracklistRenderer?: {
        captionTracks?: { baseUrl?: string; languageCode?: string; kind?: string }[];
      };
    };
  } | null;

  const rawTitle =
    player?.videoDetails?.title ||
    titleOfHtml(html).replace(/\s*-\s*YouTube\s*$/i, '') ||
    metaTagContent(html, 'og:title');
  const title = rawTitle.replace(/\s+/g, ' ').trim().slice(0, 180);
  const channel =
    player?.videoDetails?.author?.trim() ||
    /<link\b[^>]*itemprop=["']name["'][^>]*content=["']([^"']+)["']/i.exec(html)?.[1]?.trim() ||
    undefined;
  const description = player?.videoDetails?.shortDescription?.trim() || metaTagContent(html, 'og:description') || undefined;

  const tracks: CaptionTrackCandidate[] = [];
  const rawTracks = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  for (const t of rawTracks) {
    if (typeof t?.baseUrl === 'string' && /^https?:\/\//i.test(t.baseUrl)) {
      tracks.push({
        baseUrl: t.baseUrl.replace(/\\u0026/g, '&'),
        lang: String(t.languageCode ?? '').toLowerCase(),
        auto: t.kind === 'asr',
      });
    }
  }

  // Prefer human-authored English captions, then auto-generated English, then other manual captions, then anything.
  const rankTrack = (t: CaptionTrackCandidate) => {
    const isEn = t.lang === 'en' || t.lang.startsWith('en-');
    if (isEn && !t.auto) return 0;
    if (isEn && t.auto) return 1;
    if (!t.auto) return 2;
    return 3;
  };
  tracks.sort((a, b) => rankTrack(a) - rankTrack(b));

  return {
    title,
    ...(channel ? { channel } : {}),
    ...(description ? { description } : {}),
    captionUrls: tracks.map((t) => t.baseUrl),
  };
}

/** Fetches a public web page safely (SSRF-protected via `webGet`) and formats it as a portable Markdown source. */
export async function fetchWebSource(rawUrl: unknown, opts: FetchUrlOptions): Promise<FetchedSourceDoc> {
  const classified = classifySourceUrl(rawUrl);
  const lookup = opts.lookup ?? systemLookup;
  const res = await webGet(classified.url, {
    fetchImpl: opts.fetchImpl,
    lookup,
    timeoutMs: 20_000,
    headers: {
      accept: 'text/html,text/plain,text/markdown,application/xhtml+xml;q=0.9,*/*;q=0.5',
      'user-agent': USER_AGENT,
    },
  });
  const type = res.headers.get('content-type') ?? '';
  const readable = /text\/html|text\/plain|text\/markdown|application\/xhtml/i.test(type);
  if (!res.ok || !readable) await res.body?.cancel().catch(() => {});
  if (!res.ok) throw new Error(`${classified.host} answered ${res.status}: the page couldn’t be read.`);
  if (!readable) throw new Error('That address points to a binary file, not a readable web page.');

  const body = (await readCapped(res, MAX_WEB_BYTES)).text;
  const finalUrl = res.url || classified.url;
  const isPlain = /text\/plain|text\/markdown/i.test(type);
  const extracted = isPlain ? { title: '', text: body.trim() } : pageWords(body);
  const title = (isPlain ? '' : titleOfHtml(body)) || extracted.title || classified.host;
  const cut = extracted.text.length > MAX_WEB_CHARS;
  const text = extracted.text.slice(0, MAX_WEB_CHARS);
  const markdown = formatWebSourceMarkdown({
    title,
    url: finalUrl,
    text,
    capturedIso: opts.capturedIso,
    cut,
  });

  return {
    kind: 'web',
    url: finalUrl,
    title,
    slug: sourceSlug(title || classified.host, 'web-source'),
    markdown,
  };
}

/** Fetches a YouTube video's metadata and public captions (when available) via SSRF-safe `webGet`. */
export async function fetchYouTubeSource(rawUrl: unknown, opts: FetchUrlOptions): Promise<FetchedSourceDoc> {
  const classified = classifySourceUrl(rawUrl);
  if (classified.kind !== 'youtube' || !classified.youtubeId) {
    throw new Error('That isn’t a YouTube video address.');
  }
  const lookup = opts.lookup ?? systemLookup;
  const res = await webGet(classified.url, {
    fetchImpl: opts.fetchImpl,
    lookup,
    timeoutMs: 20_000,
    headers: {
      accept: 'text/html,application/xhtml+xml;q=0.9',
      'accept-language': 'en-AU,en;q=0.9',
      'user-agent': USER_AGENT,
    },
  });
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw new Error(`YouTube answered ${res.status}: the video page couldn’t be read.`);
  }
  const html = (await readCapped(res, MAX_WEB_BYTES)).text;
  const page = extractYouTubePageData(html);
  const title = page.title || `YouTube video ${classified.youtubeId}`;

  let cues: CaptionCue[] = [];
  for (const trackUrl of page.captionUrls.slice(0, 3)) {
    try {
      // Every caption track URL goes through the same open-web classifier & SSRF-safe pinned fetch!
      classifySourceUrl(trackUrl);
      const u = new URL(trackUrl);
      if (!u.searchParams.has('fmt')) u.searchParams.set('fmt', 'json3');
      const capRes = await webGet(u.href, {
        fetchImpl: opts.fetchImpl,
        lookup,
        timeoutMs: 12_000,
        headers: { accept: 'application/json,text/xml,application/xml,*/*;q=0.5', 'user-agent': USER_AGENT },
      });
      if (!capRes.ok) {
        await capRes.body?.cancel().catch(() => {});
        continue;
      }
      const rawCap = (await readCapped(capRes, MAX_CAPTION_BYTES)).text;
      const parsed = parseCaptionXmlOrJson(rawCap);
      if (parsed.length) {
        cues = parsed;
        break;
      }
    } catch {
      // Try next track or gracefully fall back to metadata + pasteable slot.
    }
  }

  const markdown = formatYouTubeTranscriptMarkdown({
    title,
    url: classified.url,
    videoId: classified.youtubeId,
    channel: page.channel,
    description: page.description,
    cues,
    capturedIso: opts.capturedIso,
  });

  return {
    kind: 'youtube',
    url: classified.url,
    title,
    slug: sourceSlug(title, `youtube-${classified.youtubeId}`),
    markdown,
    hasTranscript: cues.length > 0,
  };
}

/** Imports a Web URL or YouTube link into `<folder>/Notebook/Sources/<slug>.md` and auto-ticks it in `Sources.md`. */
export async function importNotebookUrlSource(o: {
  folder: string;
  url: unknown;
  today: string;
  freeName(folder: string, base: string, ext: string): Promise<string>;
  writeNote(rel: string, text: string): Promise<void>;
  readChoice(folder: string): Promise<SourcesChoice>;
  writeChoice(folder: string, choice: SourcesChoice): Promise<void>;
  fetchImpl?: typeof fetch;
  lookup?: HostLookup;
}): Promise<NotebookUrlImportResult> {
  const classified = classifySourceUrl(o.url);
  const fetched =
    classified.kind === 'youtube'
      ? await fetchYouTubeSource(classified.url, { fetchImpl: o.fetchImpl, lookup: o.lookup, capturedIso: o.today })
      : await fetchWebSource(classified.url, { fetchImpl: o.fetchImpl, lookup: o.lookup, capturedIso: o.today });

  const rel = await o.freeName(notebookSourcesDir(o.folder), fetched.slug, '.md');
  await o.writeNote(rel, fetched.markdown);

  const choice = await o.readChoice(o.folder);
  const added = choice.added.includes(rel) ? choice.added : [...choice.added, rel];
  const off = choice.off.filter((p) => p !== rel);
  await o.writeChoice(o.folder, { added, off });

  return {
    path: rel,
    title: fetched.title,
    kind: fetched.kind,
    url: fetched.url,
    ...(fetched.hasTranscript !== undefined ? { hasTranscript: fetched.hasTranscript } : {}),
  };
}
