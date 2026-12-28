// Shared rules for private and small-window AI connections (used by main and renderer).
// Plain words, no network calls, no Node APIs.

import type { ConnectionKind } from '../main/providers/types';

/** Assumed context window (in tokens) when a local server does not report one. */
export const DEFAULT_LOCAL_CONTEXT = 8_192;

/** First-word wait allowance for a local model that may still be loading on this PC. */
export const LOCAL_FIRST_WORD_MS = 180_000;

/** Chat working-line status while a local model is loading on this PC. */
export const LOCAL_STARTING_WORDS = 'Starting the AI on your PC…';

/** Quiet privacy line shown in Settings › AI for private/local connections. */
export const LOCAL_PRIVACY_LINE = 'Private: answers come from a computer you choose.';

/** Checks whether an IPv4 address belongs to loopback, private LAN, link-local, or CGNAT space. */
function isPrivateIPv4(host: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b, c, d] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if ([a, b, c, d].some((n) => n < 0 || n > 255)) return false;
  if (a === 127 || a === 10 || a === 0) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 169 && b === 254) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

/** Where a connection's AI runs, going by its address: this PC, or a computer on the home or office network. */
export type AiPlace = 'this-pc' | 'network';
export const PLACE_WORDS: Record<AiPlace, string> = { 'this-pc': 'On this PC', network: 'On your network' };

/** Where a host or URL points: this PC, a private office/home network, or (null) out on the internet. */
export function placeOfAddress(raw: string | undefined | null): AiPlace | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  let hostname = '';
  try {
    hostname = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`).hostname;
  } catch {
    return null;
  }
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase().replace(/\.$/, '');
  if (!h) return null;
  if (h === 'localhost' || h.endsWith('.localhost')) return 'this-pc';
  if (h === '::1' || h === '::' || h === '0:0:0:0:0:0:0:1') return 'this-pc';
  // An IPv4 address written as an IPv6 one, which a URL turns into two hexadecimal numbers.
  const mapped = /^::ffff:(?:([\d.]+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/.exec(h);
  const v4 = !mapped ? h : (mapped[1] ?? [mapped[2], mapped[3]].map((part) => parseInt(part, 16)).flatMap((n) => [n >> 8, n & 255]).join('.'));
  if (isPrivateIPv4(v4)) return /^(?:127|0)\./.test(v4) ? 'this-pc' : 'network';
  // IPv6 unique local (fc00::/7) and link-local (fe80::/10)
  if (/^(?:fc|fd)[0-9a-f]{2}:/i.test(h) || /^fe[89ab][0-9a-f]:/i.test(h)) return 'network';
  // Local/office DNS suffixes and single-label LAN hostnames (e.g. "office-ai")
  if (/\.(?:local|lan|internal|localdomain|home\.arpa)$/i.test(h)) return 'network';
  if (!h.includes('.') && !h.includes(':')) return 'network';
  return null;
}

/** Checks whether a host or URL points at this PC or a private office/home network. */
export const isPrivateOrLoopbackUrl = (raw: string | undefined | null): boolean => placeOfAddress(raw) !== null;

/** A connection, as far as where it goes is concerned. */
type Reaches = { kind: ConnectionKind; baseURL?: string; restBase?: string; host?: string } | null | undefined;

/** Where a connection's AI runs. The address decides, whatever kind it is: an Ollama somewhere else is somewhere else. */
export const placeOf = (conn: Reaches): AiPlace | null => (conn && conn.kind !== 'ironleaf' ? placeOfAddress(conn.baseURL || conn.restBase || conn.host) : null);

/** Whether what is asked through a connection stays on this PC or a private network. */
export const isLocalConnection = (conn: Reaches): boolean => placeOf(conn) !== null;

/** Whether an Ollama model runs on Ollama's own servers rather than where Ollama itself does (its cloud models). */
export const runsAway = (conn: Reaches, modelId: string): boolean => conn?.kind === 'ollama' && /[:-]cloud$/i.test(modelId);

/** A server of the person's own: Ollama wherever it is, or an OpenAI-compatible one on this PC or a private network. Its
 *  models are smaller, and may have to be loaded before they answer. */
export const isOwnServer = (conn: Reaches): boolean => conn?.kind === 'ollama' || (conn?.kind === 'custom' && isLocalConnection(conn));

/**
 * Describes how much room a model has in plain words with no jargon (approximate pages of notes at once).
 * About 500 tokens corresponds to one typical page of notes (~350–400 words).
 */
export function localRoomWords(tokens: number | undefined | null, known = true): string {
  const effective = typeof tokens === 'number' && Number.isFinite(tokens) && tokens > 0 ? tokens : DEFAULT_LOCAL_CONTEXT;
  const rawPages = Math.max(1, Math.round(effective / 500));
  const pages = rawPages >= 100 ? Math.round(rawPages / 10) * 10 : rawPages;
  const amount = `about ${pages.toLocaleString('en-AU')} ${pages === 1 ? 'page' : 'pages'} of notes at once`;
  return known && typeof tokens === 'number' && tokens > 0
    ? `Room for ${amount}.`
    : `Room for ${amount} (default until it runs).`;
}
