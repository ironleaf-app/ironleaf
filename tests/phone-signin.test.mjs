// SPDX-License-Identifier: AGPL-3.0-or-later
// Signing in on the phone, against a stand-in for the sign-in service: what is asked for, what comes back through the
// site's own page, and every answer that has to be turned away.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { pathToFileURL } from 'node:url';

const root = path.join(import.meta.dirname, '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-phone-signin-'));
const SITE = 'https://notes.example';
const ID = 'https://id.example';
let A;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  // The phone's locked storage, kept in memory here.
  const kept = { name: 'kept', resolveId: (id) => (id.endsWith('/idb') ? '\0kept' : null), load: (id) => (id === '\0kept' ? 'const m = globalThis.__kept; export const getWrapped = async (k) => m.get(k) ?? null; export const putWrapped = async (k, v) => void m.set(k, v); export const dropWrapped = async (k) => void m.delete(k);' : null) };
  await build({ input: path.join(root, 'phone/src/auth.ts'), plugins: [kept], logLevel: 'silent', output: { file: path.join(work, 'auth.mjs'), format: 'esm' } });
  globalThis.__kept = new Map();
  A = await import(pathToFileURL(path.join(work, 'auth.mjs')).href);
});
after(() => rmSync(work, { recursive: true, force: true }));

const page = (attrs) => ({ querySelector: () => ({ getAttribute: (k) => attrs[k] ?? null }) });
const SET = { 'data-issuer': `${ID}/`, 'data-client': 'client-1', 'data-project': '77', 'data-redirect': '/account/callback' };
const here = new URL(`${SITE}/phone/`);
const jwt = (claims) => ['h', Buffer.from(JSON.stringify(claims)).toString('base64url'), 's'].join('.');

let gone, asked;
beforeEach(() => {
  globalThis.__kept.clear();
  gone = asked = null;
  const s = new Map();
  globalThis.sessionStorage = { getItem: (k) => s.get(k) ?? null, setItem: (k, v) => void s.set(k, String(v)), removeItem: (k) => void s.delete(k) };
  globalThis.location = { assign: (u) => (gone = new URL(u)) };
});
/** The sign-in service's answer to the code, made to fit the nonce it was asked with. */
const answers = (over = {}, reply = {}) => {
  globalThis.fetch = async (url, { body }) => {
    asked = { url, body: Object.fromEntries(body) };
    const claims = { iss: ID, aud: ['client-1'], nonce: gone.searchParams.get('nonce'), exp: Date.now() / 1000 + 600, email: 'sam@saltbush.example', sub: 'u1', ...over };
    return new Response(JSON.stringify({ access_token: 'at-1', refresh_token: 'rt-1', id_token: jwt(claims), expires_in: 3600, ...reply }), { status: reply.status ?? 200 });
  };
};
const back = (over = {}) => new URL(`${SITE}/phone/?${new URLSearchParams({ code: 'c-1', state: gone.searchParams.get('state'), ...over })}`);

test('a page with nothing filled in can’t sign in, and says so by having no settings', () => {
  assert.equal(A.signinConfig(page({ 'data-issuer': '', 'data-client': '' }), here), null);
  assert.equal(A.signinConfig(page({ ...SET, 'data-redirect': '' }), here).redirect, `${SITE}/phone/`, 'with no other page named, it comes back to the phone page');
});

test('it asks with PKCE, comes back through the site’s page, and keeps who signed in', async () => {
  const cfg = A.signinConfig(page(SET), here);
  assert.deepEqual([cfg.issuer, cfg.redirect, cfg.api], [ID, `${SITE}/account/callback`, `${SITE}/api/v1`]);
  const auth = new A.Auth(cfg);
  await auth.signIn();
  const q = gone.searchParams;
  assert.equal(gone.origin + gone.pathname, `${ID}/oauth/v2/authorize`);
  assert.ok(q.get('state').startsWith('phone.'), 'the page it comes back to can tell it from its own');
  assert.equal(q.get('code_challenge_method'), 'S256');
  const { verifier } = JSON.parse(sessionStorage.getItem('il.phone.signin'));
  assert.equal(q.get('code_challenge'), createHash('sha256').update(verifier).digest('base64url'));

  answers();
  assert.equal(A.Auth.returning(back()), true);
  await auth.complete(back());
  assert.deepEqual([asked.url, asked.body.redirect_uri, asked.body.code_verifier], [`${ID}/oauth/v2/token`, `${SITE}/account/callback`, verifier], 'the same address and proof it asked with');
  assert.equal(await auth.token(), 'at-1');
  assert.equal(await auth.email(), 'sam@saltbush.example');
  await assert.rejects(auth.complete(back()), /somewhere else/, 'an answer is used once');
});

test('an answer that isn’t ours is turned away', async () => {
  for (const [say, over, from] of [
    [/somewhere else/, {}, { state: 'phone.another' }],
    [/didn’t check out/, { nonce: 'other' }],
    [/didn’t check out/, { iss: 'https://elsewhere.example' }],
    [/didn’t check out/, { aud: ['client-2'] }],
    [/didn’t check out/, { exp: Date.now() / 1000 - 3600 }],
  ]) {
    const auth = new A.Auth(A.signinConfig(page(SET), here));
    await auth.signIn();
    answers(over);
    await assert.rejects(auth.complete(back(from)), say);
    assert.equal(await auth.signedIn(), false);
  }
});

test('cancelling says so, and a refused refresh asks to sign in again while being offline doesn’t', async () => {
  const auth = new A.Auth(A.signinConfig(page(SET), here));
  await auth.signIn();
  await assert.rejects(auth.complete(back({ error: 'access_denied' })), /cancelled/);

  await auth.signIn();
  answers({}, { expires_in: 1 });
  await auth.complete(back());
  globalThis.fetch = async () => { throw new TypeError('offline'); };
  assert.equal(await auth.token(), null);
  assert.equal(await auth.signedIn(), true, 'kept for when the connection is back');
  answers({}, { status: 400 });
  assert.equal(await auth.token(), null);
  assert.equal(await auth.signedIn(), false);
});
