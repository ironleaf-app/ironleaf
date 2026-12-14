// SPDX-License-Identifier: AGPL-3.0-or-later
// Signing in to Microsoft 365 or Google for the calendar connections (src/main/connect/config.ts): OAuth 2.0
// authorisation code with PKCE, the same pieces Ironleaf's own account sign-in uses (src/main/account/oidc.ts: the
// verifier, its challenge, the state, the loopback answer), against each provider's token endpoint. Pure: every network
// call goes through the fetch it is handed, so the checks run it against stand-in servers.
//
// No ID token is asked for or trusted here: who is signed in is read from the API itself afterwards (Graph's /me,
// Google's primary calendar), with the access token this exchange gave.

import { challengeOf, makeVerifier, randomToken, SignInError } from '../account/oidc';
import type { ProviderConfig } from './config';

/** The fetch this needs (Electron's net.fetch, or Node's in the checks). */
export type ConnectFetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string | Uint8Array; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; headers?: { get(name: string): string | null }; text(): Promise<string>; arrayBuffer(): Promise<ArrayBuffer> }>;

export interface ConnectTokens {
  accessToken: string;
  refreshToken?: string;
  /** When the access token stops working (ms since 1970). */
  expiresAt: number;
}

export interface PendingAuth {
  verifier: string;
  state: string;
  redirectUri: string;
  url: string;
}

/** Everything one sign-in needs, and the address to open in the person's browser. */
export function beginAuth(cfg: ProviderConfig, redirectUri: string): PendingAuth {
  const verifier = makeVerifier();
  const state = randomToken();
  const u = new URL(cfg.endpoints.authorize);
  const q = u.searchParams;
  q.set('client_id', cfg.clientId);
  q.set('response_type', 'code');
  q.set('redirect_uri', redirectUri);
  q.set('scope', cfg.scope);
  q.set('state', state);
  q.set('code_challenge', challengeOf(verifier));
  q.set('code_challenge_method', 'S256');
  if (cfg.provider === 'microsoft') {
    q.set('response_mode', 'query');
    q.set('prompt', 'select_account');
  } else {
    // A refresh token, and the consent screen each time so one is always given.
    q.set('access_type', 'offline');
    q.set('prompt', 'consent');
  }
  return { verifier, state, redirectUri, url: u.toString() };
}

const FORM = { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' };
const form = (fields: Record<string, string | undefined>) => new URLSearchParams(Object.entries(fields).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1] !== '')).toString();
const who = (cfg: ProviderConfig) => (cfg.provider === 'microsoft' ? 'Microsoft' : 'Google');

async function tokenAnswer(cfg: ProviderConfig, res: Awaited<ReturnType<ConnectFetch>>, what: string): Promise<Record<string, unknown>> {
  const text = await res.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {}
  if (!res.ok) {
    const e = body && typeof body === 'object' ? (body as Record<string, unknown>).error : undefined;
    const code = typeof e === 'string' ? e : '';
    if (code === 'invalid_grant' || res.status === 401) throw new SignInError(`${who(cfg)} has ended this sign-in. Sign in again.`, 'denied');
    throw new SignInError(`${what} at ${who(cfg)} didn’t work (${res.status}${code ? `, ${code.slice(0, 60)}` : ''}).`, 'token');
  }
  if (!body || typeof body !== 'object') throw new SignInError(`${who(cfg)} answered with something that isn’t JSON.`, 'token');
  return body as Record<string, unknown>;
}

function tokensFrom(cfg: ProviderConfig, body: Record<string, unknown>, now: number, previous?: ConnectTokens): ConnectTokens {
  if (typeof body.access_token !== 'string' || !body.access_token) throw new SignInError(`${who(cfg)} gave no access token.`, 'token');
  const life = typeof body.expires_in === 'number' && body.expires_in > 0 ? body.expires_in : Number(body.expires_in) > 0 ? Number(body.expires_in) : 3600;
  const refreshToken = typeof body.refresh_token === 'string' && body.refresh_token ? body.refresh_token : previous?.refreshToken;
  return { accessToken: body.access_token, ...(refreshToken ? { refreshToken } : {}), expiresAt: now + life * 1000 };
}

/** Trades the browser's code for tokens, with this sign-in's PKCE verifier. */
export async function exchangeCode(o: { cfg: ProviderConfig; pending: PendingAuth; code: string; fetch: ConnectFetch; now?: number }): Promise<ConnectTokens> {
  let res;
  try {
    res = await o.fetch(o.cfg.endpoints.token, {
      method: 'POST',
      headers: FORM,
      body: form({ grant_type: 'authorization_code', code: o.code, redirect_uri: o.pending.redirectUri, client_id: o.cfg.clientId, client_secret: o.cfg.clientSecret, code_verifier: o.pending.verifier, ...(o.cfg.provider === 'microsoft' ? { scope: o.cfg.scope } : {}) }),
    });
  } catch {
    throw new SignInError(`${who(o.cfg)} couldn’t be reached to finish signing in.`, 'network');
  }
  return tokensFrom(o.cfg, await tokenAnswer(o.cfg, res, 'Finishing sign-in'), o.now ?? Date.now());
}

/** A fresh access token from the refresh token (quietly, before the old one runs out). A refusal means the sign-in is
 *  over: SignInError 'denied'. Microsoft hands back a new refresh token each time; Google keeps the one it gave. */
export async function refreshAuth(o: { cfg: ProviderConfig; tokens: ConnectTokens; fetch: ConnectFetch; now?: number }): Promise<ConnectTokens> {
  if (!o.tokens.refreshToken) throw new SignInError(`This ${who(o.cfg)} sign-in can’t be renewed. Sign in again.`, 'denied');
  let res;
  try {
    res = await o.fetch(o.cfg.endpoints.token, {
      method: 'POST',
      headers: FORM,
      body: form({ grant_type: 'refresh_token', refresh_token: o.tokens.refreshToken, client_id: o.cfg.clientId, client_secret: o.cfg.clientSecret, ...(o.cfg.provider === 'microsoft' ? { scope: o.cfg.scope } : {}) }),
    });
  } catch {
    throw new SignInError(`${who(o.cfg)} couldn’t be reached.`, 'network');
  }
  if (res.status === 400 || res.status === 401) {
    await res.text().catch(() => '');
    throw new SignInError(`${who(o.cfg)} has ended this sign-in. Sign in again.`, 'denied');
  }
  return tokensFrom(o.cfg, await tokenAnswer(o.cfg, res, 'Renewing the sign-in'), o.now ?? Date.now(), o.tokens);
}

/** Revokes the refresh token where the provider offers it (Google). Best effort: never throws. */
export async function revokeAuth(o: { cfg: ProviderConfig; tokens: ConnectTokens; fetch: ConnectFetch }): Promise<boolean> {
  const at = o.cfg.endpoints.revoke;
  const token = o.tokens.refreshToken || o.tokens.accessToken;
  if (!at || !token) return false;
  try {
    const res = await o.fetch(at, { method: 'POST', headers: FORM, body: form({ token }) });
    return res.ok;
  } catch {
    return false;
  }
}
