// Media in notes (3.1 wave A, #21): a video or audio link on its own line plays in the note, and a time stamp like
// [12:34] under it jumps the player there. Which links are media, how their player is addressed, and the time stamps'
// words are here; the players themselves are drawn by src/renderer/src/editor/mediaEmbed.ts. Nothing loads from a
// video site until the person presses play.

export type MediaKind = 'youtube' | 'vimeo' | 'audio' | 'video';

export interface Media {
  kind: MediaKind;
  /** The link as written. */
  url: string;
  /** A video site's id. */
  id?: string;
  /** Where the link asks to start, in seconds. */
  start?: number;
}

const AUDIO = /\.(mp3|m4a|wav|ogg|oga|flac|aac|opus)(?:[?#].*)?$/i;
const VIDEO = /\.(mp4|webm|mov|m4v|ogv)(?:[?#].*)?$/i;

/** Seconds from a "t" or "start" value: 95, 95s, 1m35s, 1h2m3s. */
function seconds(value: string | null): number | undefined {
  if (!value) return undefined;
  if (/^\d+$/.test(value)) return Number(value);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);
  if (!m || !m[0]) return undefined;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

/** The media a link points at, or null for any other link. */
export function mediaOf(link: string): Media | null {
  const url = link.trim();
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\.|^m\./, '');
  if (u.protocol === 'https:' || u.protocol === 'http:') {
    if (host === 'youtu.be') {
      const id = u.pathname.slice(1).split('/')[0];
      if (/^[\w-]{6,20}$/.test(id)) return { kind: 'youtube', url, id, start: seconds(u.searchParams.get('t')) };
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
      const v = u.searchParams.get('v');
      const path = /^\/(?:embed|shorts|live)\/([\w-]{6,20})/.exec(u.pathname)?.[1];
      const id = v ?? path;
      if (id && /^[\w-]{6,20}$/.test(id)) return { kind: 'youtube', url, id, start: seconds(u.searchParams.get('t') ?? u.searchParams.get('start')) };
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const id = /\/(?:video\/)?(\d{5,12})(?:\/|$)/.exec(u.pathname)?.[1];
      if (id) return { kind: 'vimeo', url, id, start: seconds(/#t=(\w+)/.exec(u.hash)?.[1] ?? null) };
    }
  }
  // Web addresses only: a file plays from the notes folder (the editor resolves it there), never file:// from anywhere
  // on the computer (3.1 review).
  if (u.protocol === 'https:' || u.protocol === 'http:') {
    if (AUDIO.test(u.pathname)) return { kind: 'audio', url };
    if (VIDEO.test(u.pathname)) return { kind: 'video', url };
  }
  return null;
}

/** The player address for a video site, set up so the page can move it and read its time. */
export function playerUrl(m: Media, start?: number, origin = ''): string {
  const at = Math.max(0, Math.floor(start ?? m.start ?? 0));
  if (m.kind === 'youtube') return `https://www.youtube-nocookie.com/embed/${m.id}?enablejsapi=1&autoplay=1&rel=0${at ? `&start=${at}` : ''}${origin ? `&origin=${encodeURIComponent(origin)}` : ''}`;
  if (m.kind === 'vimeo') return `https://player.vimeo.com/video/${m.id}?api=1&autoplay=1&dnt=1${at ? `#t=${at}s` : ''}`;
  return m.url;
}

/** The link a line holds when the line is only that link: a bare address, <address>, or [words](address). */
export function lineLink(line: string): string | null {
  const t = line.trim();
  if (/^https?:\/\/\S+$/.test(t)) return t;
  const angle = /^<(https?:\/\/[^>\s]+)>$/.exec(t);
  if (angle) return angle[1];
  const md = /^!?\[[^\]]*\]\((\S+?)(?:\s+"[^"]*")?\)$/.exec(t);
  return md ? md[1] : null;
}

/** A time stamp as the note writes it: [m:ss], [mm:ss] or [h:mm:ss], never a link's words ([1:00](…)). */
export const STAMP = /\[((?:\d{1,2}:)?\d{1,2}:\d{2})\](?!\()/g;

/** A stamp's seconds ("1:02:03" → 3723), or null when it isn't one. */
export function stampSeconds(stamp: string): number | null {
  const parts = stamp.replace(/^\[|\]$/g, '').split(':').map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.slice(1).some((n) => n >= 60)) return null;
  return parts.reduce((total, n) => total * 60 + n, 0);
}

/** Seconds written as a stamp's words: 75 → "1:15", 3723 → "1:02:03". */
export function formatStamp(total: number): string {
  const s = Math.max(0, Math.floor(total));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** Words for the card before the player loads. */
export function mediaLabel(m: Media): string {
  if (m.kind === 'youtube' || m.kind === 'vimeo') return 'Video';
  if (m.kind === 'audio') return 'Audio';
  return 'Video';
}
