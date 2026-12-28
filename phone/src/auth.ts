// SPDX-License-Identifier: AGPL-3.0-or-later
// Signing in on the phone: OpenID Connect, authorization code with PKCE, against the same issuer and the same public
// client as the website's account pages (the settings come from <meta name="ironleaf-signin"> in the page, so no
// address lives in a script and a test server can point it at a stand-in). The phone asks for a refresh token
// (offline_access) so it can keep syncing between visits; when the client gives none, the phone signs in again only
// when it next needs to sync. Tokens are kept wrapped by the phone's device key (sync/idb.ts), never in plain storage.

import { fromUtf8, utf8 } from './sync/bytes';
import { dropWrapped, getWrapped, putWrapped } from './sync/idb';

export interface SigninConfig {
  issuer: string;
  client: string;
  project: string;
  /** Where Kaitiaki ID sends the person back: this app's own address, or a page of the same site that passes answers
   *  whose state starts with `phone.` on to it (data-redirect). */
  redirect: string;
  /** The cloud API base (default: this site's /api/v1). */
  api: string;
}

export function signinConfig(doc: Document = document, loc: Location = location): SigninConfig | null {
  const meta = doc.querySelector('meta[name="ironleaf-signin"]');
  const issuer = meta?.getAttribute('data-issuer') ?? '';
  const client = meta?.getAttribute('data-client') ?? '';
  if (!issuer || !client) return null;
  const base = new URL('./', loc.href);
  return {
    issuer: issuer.replace(/\/$/, ''),
    client,
    project: meta?.getAttribute('data-project') ?? '',
    redirect: new URL(meta?.getAttribute('data-redirect') || base.pathname, loc.origin).href,
    api: new URL(meta?.getAttribute('data-api') || '/api/v1', loc.origin).href.replace(/\/$/, ''),
  };
}

interface Tokens {
  access: string;
  refresh?: string;
  expiresAt: number;
  email?: string;
  sub?: string;
}

const REQ = 'il.phone.signin';
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n: number) => b64url(crypto.getRandomValues(new Uint8Array(n)));

function claimsOf(jwt: string): Record<string, unknown> {
  const part = String(jwt || '').split('.')[1];
  if (!part) throw new Error('The sign-in answer had no ID token.');
  let s = part.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return JSON.parse(fromUtf8(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)))) as Record<string, unknown>;
}

export class Auth {
  private tokens: Tokens | null = null;
  private loaded = false;
  private refreshing: Promise<string | null> | null = null;

  constructor(readonly cfg: SigninConfig) {}

  private async load() {
    if (this.loaded) return;
    this.loaded = true;
    const raw = await getWrapped('tokens').catch(() => null);
    if (raw) {
      try {
        this.tokens = JSON.parse(fromUtf8(raw)) as Tokens;
      } catch {
        this.tokens = null;
      }
    }
  }

  private async save(t: Tokens | null) {
    this.tokens = t;
    if (t) await putWrapped('tokens', utf8(JSON.stringify(t)));
    else await dropWrapped('tokens');
  }

  async signedIn(): Promise<boolean> {
    await this.load();
    return !!this.tokens && (!!this.tokens.refresh || this.tokens.expiresAt > Date.now() + 30_000);
  }

  async email(): Promise<string> {
    await this.load();
    return this.tokens?.email ?? '';
  }

  /** Goes to Kaitiaki ID; the page comes back to `complete()`. */
  async signIn(): Promise<void> {
    const verifier = random(48);
    const state = 'phone.' + random(24);
    const nonce = random(24);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(verifier)));
    try {
      sessionStorage.setItem(REQ, JSON.stringify({ state, nonce, verifier, at: Date.now() }));
    } catch {
      throw new Error('Your browser is blocking this site’s storage, which signing in needs for a moment.');
    }
    const q = new URLSearchParams({
      client_id: this.cfg.client,
      redirect_uri: this.cfg.redirect,
      response_type: 'code',
      scope: ['openid', 'profile', 'email', 'offline_access', ...(this.cfg.project ? [`urn:zitadel:iam:org:project:id:${this.cfg.project}:aud`] : []), 'urn:zitadel:iam:user:resourceowner'].join(' '),
      state,
      nonce,
      code_challenge: b64url(digest),
      code_challenge_method: 'S256',
    });
    location.assign(`${this.cfg.issuer}/oauth/v2/authorize?${q}`);
  }

  /** True when the address holds a sign-in answer to finish. */
  static returning(loc: Location = location): boolean {
    const q = new URLSearchParams(loc.search);
    return !!q.get('state') && (!!q.get('code') || !!q.get('error'));
  }

  async complete(loc: Location = location): Promise<void> {
    const q = new URLSearchParams(loc.search);
    let saved: { state: string; nonce: string; verifier: string; at: number } | null = null;
    try {
      saved = JSON.parse(sessionStorage.getItem(REQ) ?? 'null');
      sessionStorage.removeItem(REQ);
    } catch {}
    if (!saved || q.get('state') !== saved.state) throw new Error('That sign-in was started somewhere else. Sign in again.');
    if (q.get('error')) throw new Error(q.get('error') === 'access_denied' ? 'Signing in was cancelled.' : 'Kaitiaki ID didn’t sign you in. Try again.');
    if (Date.now() - saved.at > 30 * 60_000) throw new Error('That sign-in took too long. Start again.');
    const body = new URLSearchParams({ grant_type: 'authorization_code', code: q.get('code') ?? '', redirect_uri: this.cfg.redirect, client_id: this.cfg.client, code_verifier: saved.verifier });
    const t = await this.tokenCall(body);
    const c = claimsOf(t.id_token);
    const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
    if (c.iss !== this.cfg.issuer || !aud.includes(this.cfg.client) || c.nonce !== saved.nonce || !(Number(c.exp) > Date.now() / 1000 - 60)) throw new Error('The sign-in answer didn’t check out. Sign in again.');
    await this.save({ access: t.access_token, ...(t.refresh_token ? { refresh: t.refresh_token } : {}), expiresAt: Date.now() + (Number(t.expires_in) || 3600) * 1000, email: typeof c.email === 'string' ? c.email : '', sub: typeof c.sub === 'string' ? c.sub : '' });
  }

  private async tokenCall(body: URLSearchParams): Promise<{ access_token: string; refresh_token?: string; id_token: string; expires_in?: number }> {
    let r: Response;
    try {
      r = await fetch(`${this.cfg.issuer}/oauth/v2/token`, { method: 'POST', body, headers: { accept: 'application/json' }, credentials: 'omit', cache: 'no-store' });
    } catch {
      throw new Error('Kaitiaki ID couldn’t be reached. Check the phone’s connection.');
    }
    const t = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; id_token?: string; expires_in?: number };
    if (!r.ok || !t.access_token) throw Object.assign(new Error('Kaitiaki ID didn’t finish signing in.'), { status: r.status });
    return t as { access_token: string; refresh_token?: string; id_token: string; expires_in?: number };
  }

  /** A current access token, refreshed when it can be; null when the phone must sign in again. */
  async token(): Promise<string | null> {
    await this.load();
    const t = this.tokens;
    if (!t) return null;
    if (t.expiresAt > Date.now() + 30_000) return t.access;
    if (!t.refresh) return null;
    this.refreshing ??= (async () => {
      try {
        const r = await this.tokenCall(new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh!, client_id: this.cfg.client }));
        await this.save({ ...t, access: r.access_token, refresh: r.refresh_token ?? t.refresh, expiresAt: Date.now() + (Number(r.expires_in) || 3600) * 1000 });
        return r.access_token;
      } catch (err) {
        // Refused (revoked, expired): sign in again. Offline: try later with what's kept.
        if ((err as { status?: number }).status) await this.save(null);
        return null;
      } finally {
        this.refreshing = null;
      }
    })();
    return this.refreshing;
  }

  /** The token was refused by the cloud: forget it (a refresh token stays for the next try). */
  async refused(): Promise<void> {
    await this.load();
    if (this.tokens) await this.save({ ...this.tokens, expiresAt: 0 });
  }

  async signOut(): Promise<void> {
    await this.save(null);
  }
}
