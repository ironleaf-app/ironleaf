// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/community-star-prompt.test.mjs — verifies Community-only GitHub star prompt eligibility,
// cooldown/dismissal rules, zero-nag guarantees, and UI house-rule hygiene.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(path.join(tmpdir(), 'nv-star-prompt-'));
let S;

before(async () => {
  const { build } = await import(pathToFileURL(path.join(root, 'node_modules', 'rolldown', 'dist', 'index.mjs')).href);
  const outFile = path.join(work, 'star-prompt.mjs');
  await build({
    input: path.join(root, 'src/shared/star-prompt.ts'),
    platform: 'node',
    output: { file: outFile, format: 'esm' },
    logLevel: 'silent',
  });
  S = await import(pathToFileURL(outFile).href);
});

after(() => rmSync(work, { recursive: true, force: true }));

const DAY_1 = '2026-12-20';
const DAY_2 = '2026-12-21';
const DAY_3 = '2026-12-22';
const NOW = Date.parse('2026-12-23T08:00:00Z');

test('isCommunityStarEligible allows free Community users and excludes paid, Supporter, Team, licensed, and MDM users', () => {
  assert.equal(S.isCommunityStarEligible(null), true, 'signed-out free local user qualifies');
  assert.equal(S.isCommunityStarEligible({ status: 'signed-out', persistent: true }), true, 'explicit signed-out qualifies');
  assert.equal(
    S.isCommunityStarEligible({
      status: 'signed-in',
      persistent: true,
      me: { account: { id: 'a1', name: 'Free', email: 'a@example.test' }, plan: { id: 'community', name: 'Community' }, entitlements: [], devices: [] },
    }),
    true,
    'signed-in free Community user qualifies',
  );

  // Paid individual plans
  for (const planId of ['standard', 'plus', 'pro', 'sync', 'teams', 'teams_pro', 'enterprise']) {
    assert.equal(
      S.isCommunityStarEligible({
        status: 'signed-in',
        persistent: true,
        me: { account: { id: 'a1', name: 'Paid', email: 'p@example.test' }, plan: { id: planId, name: planId }, entitlements: [], devices: [] },
      }),
      false,
      `paid plan ${planId} must never see star prompt`,
    );
  }

  // Supporter entitlement
  assert.equal(
    S.isCommunityStarEligible({
      status: 'signed-in',
      persistent: true,
      me: { account: { id: 'a1', name: 'Sup', email: 's@example.test' }, plan: { id: 'community', name: 'Community' }, entitlements: ['supporter'], devices: [] },
    }),
    false,
    'Supporter must never see star prompt',
  );

  // Team member
  assert.equal(
    S.isCommunityStarEligible({
      status: 'signed-in',
      persistent: true,
      me: {
        account: { id: 'a1', name: 'Team', email: 't@example.test' },
        plan: { id: 'community', name: 'Community' },
        entitlements: [],
        devices: [],
        teams: [{ id: 't1', name: 'Studio', role: 'member' }],
      },
    }),
    false,
    'Team members must never see star prompt',
  );

  // Active commercial licence
  assert.equal(
    S.isCommunityStarEligible({
      status: 'signed-out',
      persistent: true,
      licence: { edition: 'enterprise', words: 'Enterprise', until: NOW + 100000, features: ['commercial-licence'], org: 'Acme' },
    }),
    false,
    'Licensed enterprise copies must never see star prompt',
  );

  // Managed MDM policy
  assert.equal(
    S.isCommunityStarEligible({ status: 'off', persistent: false, managed: 'Managed by IT policy' }),
    false,
    'MDM managed machines must never see star prompt',
  );
});

test('earned timing, active-day deduplication, snooze, permanent dismiss, and zero-nag lifecycle', () => {
  let st = S.parseStarState(null);
  assert.equal(S.shouldShowStarPrompt(st, { now: NOW, noteCount: 10, account: null }), false, 'never shows on day 0');

  st = S.recordActiveDay(st, DAY_1);
  st = S.recordActiveDay(st, DAY_1); // idempotent duplicate day
  st = S.recordActiveDay(st, DAY_2);
  assert.equal(st.activeDays.length, 2);
  assert.equal(S.shouldShowStarPrompt(st, { now: NOW, noteCount: 10, account: null }), false, 'waits for 3 distinct days');

  st = S.recordActiveDay(st, DAY_3);
  assert.equal(S.shouldShowStarPrompt(st, { now: NOW, noteCount: 2, account: null }), false, 'waits for >= 3 notes');
  assert.equal(S.shouldShowStarPrompt(st, { now: NOW, noteCount: 5, account: null, recording: true }), false, 'never interrupts recording');
  assert.equal(S.shouldShowStarPrompt(st, { now: NOW, noteCount: 5, account: null, hasModal: true }), false, 'never overlaps open modal');
  assert.equal(S.shouldShowStarPrompt(st, { now: NOW, noteCount: 5, account: null, popout: true }), false, 'never shows in pop-out');
  assert.equal(S.shouldShowStarPrompt(st, { now: NOW, noteCount: 5, account: null, frameless: true }), false, 'never shows when embedded');
  assert.equal(S.shouldShowStarPrompt(st, { now: NOW, noteCount: 5, account: null, automated: true }), false, 'never shows in automated runs');
  assert.equal(S.shouldShowStarPrompt(st, { now: NOW, noteCount: 5, account: null }), true, 'shows cleanly once earned');

  // First snooze hides for 30 days
  const snoozed1 = S.markSnoozed(st, NOW);
  assert.equal(S.shouldShowStarPrompt(snoozed1, { now: NOW + 1000, noteCount: 5, account: null }), false, 'hidden right after snooze');
  assert.equal(S.shouldShowStarPrompt(snoozed1, { now: NOW + S.STAR_SNOOZE_MS + 1, noteCount: 5, account: null }), true, 're-eligible after 30 days');

  // Second snooze permanently dismisses (zero nag)
  const snoozed2 = S.markSnoozed(snoozed1, NOW + S.STAR_SNOOZE_MS + 1);
  assert.ok(snoozed2.dismissedAt, 'second snooze permanently dismisses');
  assert.equal(S.shouldShowStarPrompt(snoozed2, { now: NOW + S.STAR_SNOOZE_MS * 10, noteCount: 5, account: null }), false);

  // Starred permanently suppresses
  const starred = S.markStarred(st, NOW);
  assert.equal(S.shouldShowStarPrompt(starred, { now: NOW + S.STAR_SNOOZE_MS * 10, noteCount: 5, account: null }), false);

  // Dismissed permanently suppresses
  const dismissed = S.markDismissed(st, NOW);
  assert.equal(S.shouldShowStarPrompt(dismissed, { now: NOW + S.STAR_SNOOZE_MS * 10, noteCount: 5, account: null }), false);

  // Round-trip persistence check
  const parsed = S.parseStarState(JSON.stringify(starred));
  assert.deepEqual(parsed.activeDays, [DAY_1, DAY_2, DAY_3]);
  assert.equal(parsed.starredAt, NOW);
});

test('CommunityStarToast component uses friendly star wording, points to ironleaf-app/ironleaf, and obeys house rules', () => {
  const comp = readFileSync(path.join(root, 'src/renderer/src/components/CommunityStarToast.tsx'), 'utf8');
  assert.ok(comp.includes('Like this? Help us with a star!'), 'exact friendly prompt headline present');
  assert.ok(comp.includes('Star on GitHub'), 'primary GitHub star CTA present');
  assert.ok(comp.includes('STAR_REPO_URL'), 'links via canonical repo URL constant');
  assert.equal(S.STAR_REPO_URL, 'https://github.com/ironleaf-app/ironleaf');
  assert.ok(!/—/.test(comp.replace(/\/\/.*$/gm, '')), 'zero em dashes in product words');

  const app = readFileSync(path.join(root, 'src/renderer/src/App.tsx'), 'utf8');
  assert.ok(app.includes('<CommunityStarToast'), 'mounted cleanly inside App.tsx');
});
