// Shared rules for private and small-window AI connections (used by main and renderer).
// Plain words, no network calls, no Node APIs.

import type { ConnectionKind } from '../main/providers/types';

/** Models with a known context window at or below this size use the compact local-AI path. */
export const SMALL_MODEL_CONTEXT_LIMIT = 40_000;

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

/** Checks whether a host or URL points at this PC or a private office/home network. */
export function isPrivateOrLoopbackUrl(raw: string | undefined | null): boolean {
  const text = String(raw ?? '').trim();
  if (!text) return false;
  let hostname = '';
  try {
    hostname = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`).hostname;
  } catch {
    return false;
  }
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase().replace(/\.$/, '');
  if (!h) return false;
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (h === '::1' || h === '::' || h === '0:0:0:0:0:0:0:1') return true;
  if (h.startsWith('::ffff:')) return isPrivateIPv4(h.slice('::ffff:'.length));
  if (isPrivateIPv4(h)) return true;
  // IPv6 unique local (fc00::/7) and link-local (fe80::/10)
  if (/^(?:fc|fd)[0-9a-f]{2}:/i.test(h) || /^fe[89ab][0-9a-f]:/i.test(h)) return true;
  // Local/office DNS suffixes and single-label LAN hostnames (e.g. "office-ai")
  if (/\.(?:local|lan|internal|localdomain|home\.arpa)$/i.test(h)) return true;
  if (!h.includes('.') && !h.includes(':')) return true;
  return false;
}

/** Whether a connection talks to Ollama or a custom server on this PC or a private network. */
export function isLocalConnection(conn: { kind: ConnectionKind; baseURL?: string; host?: string } | null | undefined): boolean {
  if (!conn) return false;
  if (conn.kind === 'ollama') return true;
  if (conn.kind === 'custom') return isPrivateOrLoopbackUrl(conn.baseURL || conn.host);
  return false;
}

/**
 * Whether a connection + model should use the small-model way of working:
 * - Ollama connections
 * - Custom connections at a loopback or private-network address
 * - Any model whose known context window is 40,000 tokens or less
 */
export function isSmallModelMode(
  conn: { kind: ConnectionKind; baseURL?: string; host?: string } | null | undefined,
  knownContextWindow?: number | null,
): boolean {
  if (isLocalConnection(conn)) return true;
  if (typeof knownContextWindow === 'number' && Number.isFinite(knownContextWindow) && knownContextWindow > 0 && knownContextWindow <= SMALL_MODEL_CONTEXT_LIMIT) {
    return true;
  }
  return false;
}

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
