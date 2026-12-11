// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test tests/biz-team-place.test.mjs — Team place helpers, wiring, accessibility and house rules.

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const work = mkdtempSync(path.join(tmpdir(), 'ironleaf-team-place-'));
let H;

before(async () => {
  const { build } = await import(new URL('../node_modules/rolldown/dist/index.mjs', import.meta.url));
  const entry = path.join(work, 'entry.ts');
  writeFileSync(
    entry,
    `export * from ${JSON.stringify(path.join(repo, 'src/shared/biz-team-helpers.ts'))};\n`
    + `export * from ${JSON.stringify(path.join(repo, 'src/shared/team-people.ts'))};\n`
    + `export { readSpaceStyle, writeSpaceStyle, readTeamNoticePath, writeTeamNoticePath } from ${JSON.stringify(path.join(repo, 'src/main/teams/space-paths.ts'))};\n`,
  );
  const bundle = path.join(work, 'helpers.mjs');
  await build({ input: entry, platform: 'node', output: { file: bundle, format: 'esm' }, logLevel: 'silent' });
  H = await import(pathToFileURL(bundle).href);
});

after(() => rmSync(work, { recursive: true, force: true }));

const read = (rel) => readFileSync(path.join(repo, rel), 'utf8');
const UUID = '12345678-1234-4234-8234-123456789abc';

// ── 1. Invite extraction (one box for link or message with code) ────────────────────────────────────

test('extractInvite picks link and code out of bare links and pasted messages in any wording', () => {
  const full = H.extractInvite(`ironleaf://join?invite=${UUID}#4K7M-9P2Q-W8XY`);
  assert.equal(full.hasLink, true);
  assert.equal(full.needsCode, false);
  assert.equal(full.pair, false);
  assert.equal(full.code, '4K7M-9P2Q-W8XY');

  const missingCode = H.extractInvite(`ironleaf://join?invite=${UUID}`);
  assert.equal(missingCode.hasLink, true);
  assert.equal(missingCode.needsCode, true);
  assert.equal(missingCode.code, '');

  const pairing = H.extractInvite(`ironleaf://join?pair=${UUID}#4k7m9p2qw8xy`);
  assert.equal(pairing.hasLink, true);
  assert.equal(pairing.pair, true);
  assert.equal(pairing.needsCode, false);
  assert.equal(pairing.code, '4K7M-9P2Q-W8XY');

  const pastedMessage = H.extractInvite(
    `Hi Sam,\nJoin Harbour Workshop in Ironleaf!\n`
    + `Here is the link: https://invites.example.invalid/invite?invite=${UUID}.\n`
    + `Your join code is 4k7m-9p2q-w8oy (paste both in Team).\n`,
  );
  assert.equal(pastedMessage.hasLink, true);
  assert.equal(pastedMessage.needsCode, false);
  assert.equal(pastedMessage.link, `https://invites.example.invalid/invite?invite=${UUID}`);
  // O normalises to 0 in Crockford base32
  assert.equal(pastedMessage.code, '4K7M-9P2Q-W80Y');

  const signedNoCode = H.extractInvite('Our organisation sent https://invites.example.invalid/invite#MTIzNDU2Nzg5MDEyMzQ1Njc4OTA.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
  assert.equal(signedNoCode.hasLink, true);
  assert.equal(signedNoCode.needsCode, true);

  const signedWithCodeInProse = H.extractInvite(
    'Open https://invites.example.invalid/invite#MTIzNDU2Nzg5MDEyMzQ1Njc4OTA.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA and use code 2345 6789 ABCD',
  );
  assert.equal(signedWithCodeInProse.hasLink, true);
  assert.equal(signedWithCodeInProse.needsCode, false);
  assert.equal(signedWithCodeInProse.code, '2345-6789-ABCD');

  const none = H.extractInvite('just some random words');
  assert.equal(none.hasLink, false);
  assert.equal(none.needsCode, false);
});

// ── 2. Invite dialog address parsing, messages & failure fixes ──────────────────────────────────────

test('parseInviteAddresses marks invalid, duplicate, existing members and open invites before sending', () => {
  const members = [{ email: 'already@example.invalid' }];
  const invites = [{ email: 'invited@example.invalid', accepted: false }];
  const input = 'Sam <sam@example.invalid>, bad-one, sam@example.invalid\nalready@example.invalid; invited@example.invalid\npat@example.invalid';
  const rows = H.parseInviteAddresses(input, members, invites);

  assert.equal(rows.length, 6);
  assert.equal(rows[0].ok, true);
  assert.equal(rows[0].email, 'sam@example.invalid');
  assert.equal(rows[1].ok, false);
  assert.match(rows[1].reason, /@/);
  assert.equal(rows[2].ok, false);
  assert.match(rows[2].reason, /twice/i);
  assert.equal(rows[3].ok, false);
  assert.match(rows[3].reason, /Already in this team/);
  assert.equal(rows[4].ok, false);
  assert.match(rows[4].reason, /Already invited/);
  assert.equal(rows[5].ok, true);
  assert.equal(rows[5].email, 'pat@example.invalid');
});

test('formatInviteMessage includes link, join code and two steps to join; failure advice gives a fix', () => {
  const msg = H.formatInviteMessage({
    teamName: 'Harbour Workshop',
    email: 'sam@example.invalid',
    website: `https://invites.example.invalid/invite?invite=${UUID}`,
    code: '4K7M-9P2Q-W8XY',
  });
  assert.match(msg, /Harbour Workshop/);
  assert.match(msg, /4K7M-9P2Q-W8XY/);
  assert.match(msg, /1\./);
  assert.match(msg, /2\./);
  assert.match(msg, /sam@example\.invalid/);

  assert.match(H.inviteFailureWithFix('All seats are taken'), /Settings/);
  assert.match(H.inviteFailureWithFix('That person is already in the team.'), /People/);
  assert.match(H.inviteFailureWithFix('Ironleaf Cloud could not be reached.'), /internet/i);
});

// ── 3. People table & owner role invariants ─────────────────────────────────────────────────────────

test('buildPeopleRows never shows the owner as Member and blocks changing own or owner role', () => {
  const base = {
    status: 'ready',
    notes: [],
    teams: [{ id: 't1', name: 'Harbour Workshop' }],
    team: { id: 't1', name: 'Harbour Workshop', role: 'owner', seats: 5, seatsUsed: 3, sso: false, canAdmin: true, isOwner: true },
    members: [
      // Even if a buggy payload labelled the owner account as member while team.isOwner is true, effective role is owner.
      { accountId: 'a-owner', name: 'Morgan', email: 'morgan@example.invalid', role: 'member', me: true },
      { accountId: 'a-admin', name: 'Taylor', email: 'taylor@example.invalid', role: 'admin', me: false },
      { accountId: 'a-wait', name: 'Jamie', email: 'jamie@example.invalid', role: 'member', me: false, waiting: true },
    ],
    invites: [
      { id: 'i-accepted', email: 'jamie@example.invalid', role: 'member', expires: Date.now() + 86_400_000, accepted: true, code: '4K7M-9P2Q-W8XY', link: `ironleaf://join?invite=${UUID}#4K7M-9P2Q-W8XY` },
      { id: 'i-open', email: 'casey@example.invalid', role: 'viewer', expires: Date.parse('2026-12-18T00:00:00Z'), code: '2345-6789-ABCD', link: `ironleaf://join?invite=${UUID}#2345-6789-ABCD` },
    ],
    vaults: [{ id: 'v1', name: 'Workshop', epoch: 1, rotationNeeded: false, hasKey: true, here: true, folder: 'Team/Workshop' }],
    here: { notesOpen: true, syncOn: true, teamVault: 'v1' },
    policy: { applied: false, words: [], updatedAt: null },
    audit: { on: false, waiting: 0, sent: 0 },
    keyProtected: true,
  };

  const rows = H.buildPeopleRows(base);
  // Accepted invite merged into Jamie's row, so 3 members + 1 open invite = 4 rows
  assert.equal(rows.length, 4);

  const ownerRow = rows.find((r) => r.accountId === 'a-owner');
  assert.equal(ownerRow.role, 'owner', 'owner never shows as Member');
  assert.equal(ownerRow.canChangeRole, false, 'owner cannot change their own role');
  assert.equal(ownerRow.canRemove, false, 'owner cannot be removed');
  assert.equal(ownerRow.canLeave, false, 'owner cannot leave directly');
  assert.equal(ownerRow.canPairDevice, true, 'owner row offers Add another of your PCs');

  const adminRow = rows.find((r) => r.accountId === 'a-admin');
  assert.equal(adminRow.canChangeRole, true);
  assert.equal(adminRow.canRemove, true);

  const waitingRow = rows.find((r) => r.accountId === 'a-wait');
  assert.equal(waitingRow.statusText, 'Waiting');
  assert.ok(waitingRow.inviteMessage, 'waiting member carries Copy invite message');

  const inviteRow = rows.find((r) => r.inviteId === 'i-open');
  assert.equal(inviteRow.kind, 'invite');
  assert.match(inviteRow.statusText, /^Invited, expires 18 Dec/);
  assert.equal(inviteRow.canWithdraw, true);
  assert.equal(inviteRow.canChangeRole, false);

  // Member viewing the team cannot change anyone's role or remove anyone, but can leave themselves.
  const asMember = {
    ...base,
    team: { ...base.team, role: 'member', canAdmin: false, isOwner: false },
    members: [
      { accountId: 'a-owner', name: 'Morgan', email: 'morgan@example.invalid', role: 'owner', me: false },
      { accountId: 'a-me', name: 'Jamie', email: 'jamie@example.invalid', role: 'member', me: true },
    ],
    invites: [],
  };
  const memberViewRows = H.buildPeopleRows(asMember);
  assert.equal(memberViewRows.every((r) => !r.canChangeRole), true);
  assert.equal(memberViewRows.find((r) => r.accountId === 'a-owner').canRemove, false);
  assert.equal(memberViewRows.find((r) => r.accountId === 'a-me').canLeave, true);
});

// ── 4. Team policy form round-trip (preserving unknown keys) ────────────────────────────────────────

test('mergeTeamPolicy maps plain controls to policy.ts fields and keeps unknown parts untouched', () => {
  const original = {
    ai: {
      managedConnections: [{ id: 'corp', name: 'Corp AI', kind: 'openai', models: ['gpt-4o'] }],
      allowPersonalKeys: true,
      extraAiFlag: 'keep-me',
    },
    mcp: { allowed: true, maxLevel: 'edit', customMcp: 42 },
    telemetry: 'none',
    vendorExtension: { nested: true },
  };

  const form = H.policyDocToForm(original);
  assert.equal(form.restrictProviders, false);
  assert.equal(form.allowPersonalKeys, true);
  assert.equal(form.mcpAllowed, true);
  assert.equal(form.mcpMaxLevel, 'edit');
  assert.equal(form.askBeforeChanges, false);
  assert.equal(form.recordAiAccess, false);

  const updated = H.mergeTeamPolicy(original, {
    restrictProviders: true,
    allowedProviders: ['anthropic', 'ollama'],
    allowPersonalKeys: false,
    mcpAllowed: true,
    mcpMaxLevel: 'read',
    askBeforeChanges: true,
    recordAiAccess: true,
  });

  assert.deepEqual(updated.ai.allowedProviders, ['anthropic', 'ollama']);
  assert.equal(updated.ai.allowPersonalKeys, false);
  assert.deepEqual(updated.ai.managedConnections, original.ai.managedConnections, 'managedConnections kept');
  assert.equal(updated.ai.extraAiFlag, 'keep-me', 'unknown ai key kept');
  assert.equal(updated.mcp.maxLevel, 'read');
  assert.equal(updated.mcp.customMcp, 42, 'unknown mcp key kept');
  assert.deepEqual(updated.askBeforeChanges, { forceOn: true });
  assert.deepEqual(updated.audit, { uploadAgentAccess: true });
  assert.equal(updated.telemetry, 'none', 'top-level telemetry kept');
  assert.deepEqual(updated.vendorExtension, { nested: true }, 'unknown top-level key kept');
});

// ── 5. Relative timestamps, space stats, team tasks for me, join progress ───────────────────────────

test('relativeWhen, spaceSummary, teamTasksForMe and joinProgressSteps work accurately', () => {
  const now = Date.parse('2026-12-11T12:00:00Z');
  assert.equal(H.relativeWhen(now - 20_000, now), 'Just now');
  assert.equal(H.relativeWhen(now - 10 * 60_000, now), '10 minutes ago');
  assert.equal(H.relativeWhen(now - 3 * 3600_000, now), '3 hours ago');
  assert.equal(H.relativeWhen(now - 26 * 3600_000, now), 'Yesterday');

  const vault = { id: 'v1', name: 'Workshop', epoch: 1, rotationNeeded: false, hasKey: true, here: true, folder: 'Team/Workshop' };
  const notes = [
    { path: 'Team/Workshop/Plan.md', title: 'Plan', label: 'Plan', mtime: now - 600_000, size: 100, links: [], propLinks: [], tags: [], headings: [], aliases: [], props: {} },
    { path: 'Team/Workshop/Notes.md', title: 'Notes', label: 'Notes', mtime: now - 300_000, size: 100, links: [], propLinks: [], tags: [], headings: [], aliases: [], props: {} },
    { path: 'Personal/Diary.md', title: 'Diary', label: 'Diary', mtime: now - 10_000, size: 100, links: [], propLinks: [], tags: [], headings: [], aliases: [], props: {} },
  ];
  const stats = H.spaceSummary(vault, notes);
  assert.equal(stats.noteCount, 2);
  assert.equal(stats.lastChanged, now - 300_000);

  const meId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const otherId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const members = [
    { accountId: meId, name: 'Riley', email: 'riley@example.invalid', role: 'member', me: true },
    { accountId: otherId, name: 'Morgan', email: 'morgan@example.invalid', role: 'owner', me: false },
  ];
  const tasks = [
    { key: '1', path: 'Team/Workshop/Plan.md', title: 'Plan', line: 2, done: false, mark: ' ', text: `Order timber — Riley <!-- team-owner:${meId} -->`, words: 'Order timber — Riley', due: null, time: null, reminder: false, repeats: false, tags: [], project: null, projectName: null, people: [], allTags: [], mtime: now },
    { key: '2', path: 'Team/Workshop/Plan.md', title: 'Plan', line: 3, done: false, mark: ' ', text: `Call supplier — Morgan <!-- team-owner:${otherId} -->`, words: 'Call supplier — Morgan', due: null, time: null, reminder: false, repeats: false, tags: [], project: null, projectName: null, people: [], allTags: [], mtime: now },
    { key: '3', path: 'Team/Workshop/Plan.md', title: 'Plan', line: 4, done: true, mark: 'x', text: `Finished task — Riley <!-- team-owner:${meId} -->`, words: 'Finished task — Riley', due: null, time: null, reminder: false, repeats: false, tags: [], project: null, projectName: null, people: [], allTags: [], mtime: now },
    { key: '4', path: 'Personal/Diary.md', title: 'Diary', line: 1, done: false, mark: ' ', text: `Personal task — Riley <!-- team-owner:${meId} -->`, words: 'Personal task — Riley', due: null, time: null, reminder: false, repeats: false, tags: [], project: null, projectName: null, people: [], allTags: [], mtime: now },
  ];
  const mine = H.teamTasksForMe(tasks, [vault], members);
  assert.deepEqual(mine.map((t) => t.key), ['1']);

  const joiningView = {
    status: 'ready',
    joining: true,
    team: { id: 't1', name: 'Harbour Workshop', role: 'member', seats: 5, seatsUsed: 2, sso: false, canAdmin: false, isOwner: false },
    members,
    vaults: [{ ...vault, hasKey: false, here: false }],
  };
  const prog = H.joinProgressSteps(joiningView);
  assert.equal(prog.active, true);
  assert.equal(prog.waitingForInviter, true);
  assert.equal(prog.steps[0].state, 'done');
  assert.equal(prog.steps[1].state, 'done');
  assert.equal(prog.steps[2].state, 'active');
  assert.match(prog.steps[2].label, /Morgan’s PC/);
  assert.equal(prog.steps[3].state, 'pending');
});

// ── 6. Wiring, UX details & Ironleaf house rules ────────────────────────────────────────────────────

test('Team place is wired as a real tab, commands and join links land on it, and Settings > Teams keeps one row', () => {
  assert.match(read('src/renderer/src/state/workspace.ts'), /'team'/);
  assert.match(read('src/renderer/src/state/tabSync.ts'), /case 'team': return 'Team';/);
  assert.match(read('src/renderer/src/state/actions.ts'), /export function openTeam\(/);
  assert.match(read('src/renderer/src/views/Workspace.tsx'), /tab\.type === 'team'/);

  const commands = read('src/renderer/src/state/commands.ts');
  assert.match(commands, /id: 'open-team'.*A\.openTeam\(\)/);
  assert.match(commands, /id: 'start-team'.*A\.openTeam\('start'\)/);
  assert.match(commands, /id: 'join-team'.*A\.openTeam\('join'\)/);

  const app = read('src/renderer/src/App.tsx');
  assert.match(app, /if \(section === 'teams'\)[\s\S]*A\.openTeam/);

  const settings = read('src/renderer/src/components/TeamsSettings.tsx');
  assert.match(settings, /seatsUsed\} of \$\{team\.seats\} seats used/);
  assert.match(settings, /Open Team/);
  assert.equal((settings.match(/<Row\b/g) ?? []).length, 1, 'Settings > Teams keeps only one row');

  const entry = read('src/renderer/src/components/teams/TeamEntry.tsx');
  assert.match(entry, /This finishes when the person who invited you next opens Ironleaf\./);
  assert.match(entry, /A\.openTeam/);

  const sso = read('src/renderer/src/components/teams/CompanySignIn.tsx');
  assert.match(sso, /Prove your email domain/);
  assert.match(sso, /Connect Microsoft, Google or another provider/);
  assert.match(sso, /Test and require it/);
  assert.match(sso, /A TXT record is a line your website company adds; send them these two values\./);
  assert.match(sso, /Microsoft Entra admin centre/);
  assert.match(sso, /Google Cloud console/);

  const inviteDlg = read('src/renderer/src/components/teams/TeamInviteDialog.tsx');
  assert.match(inviteDlg, /<dialog/);
  assert.match(inviteDlg, /Who do you want to invite\?/);
  assert.match(inviteDlg, /Copy message/);
  assert.match(inviteDlg, /Copy all/);
});

test('Team CSS and TSX files obey Ironleaf house rules (tokens, no !important, no ellipsis, no toUpperCase)', () => {
  const css = read('src/renderer/src/styles/biz-teams.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(\s*[\d.]/.test(css), false, 'no colour literals in biz-teams.css');
  assert.equal(/!important/.test(css), false, 'no !important in biz-teams.css');
  assert.equal(/text-overflow\s*:\s*ellipsis/.test(css), false, 'nothing cut off with ellipsis in biz-teams.css');
  const rawShadows = [...css.matchAll(/\bbox-shadow\s*:\s*([^;}]*)/g)]
    .filter((m) => !/^\s*(?:none|var\(--[\w-]+\))\s*$/.test(m[1]));
  assert.deepEqual(rawShadows.map((m) => m[0]), [], 'shadows only use elevation tokens');
  assert.match(css, /prefers-reduced-motion/, 'honours prefers-reduced-motion');
  assert.match(css, /overscroll-behavior:\s*contain/, 'native dialog blocks background scroll');

  const spacingMatches = [...css.matchAll(/\b(?:padding|margin|gap|row-gap|column-gap)(?:-[a-z-]+)?\s*:\s*([^;}]*)/g)]
    .filter((m) => /(?<![\w.-])(?:\d*\.)?[1-9]\d*(?:\.\d+)?px\b/.test(m[1]));
  assert.deepEqual(spacingMatches.map((m) => m[0]), [], 'no raw pixel spacing in biz-teams.css');

  const tsxFiles = [
    'src/renderer/src/views/TeamPage.tsx',
    'src/renderer/src/components/TeamsSettings.tsx',
    'src/renderer/src/components/BizLiveNotes.tsx',
    'src/renderer/src/components/CommentsPanel.tsx',
    'src/renderer/src/components/teams/TeamAvatar.tsx',
    'src/renderer/src/components/teams/TeamEntry.tsx',
    'src/renderer/src/components/teams/TeamDialogs.tsx',
    'src/renderer/src/components/teams/TeamInviteDialog.tsx',
    'src/renderer/src/components/teams/TeamHomeTab.tsx',
    'src/renderer/src/components/teams/TeamPeopleTab.tsx',
    'src/renderer/src/components/teams/TeamSettingsTab.tsx',
    'src/renderer/src/components/teams/CompanySignIn.tsx',
    'src/shared/biz-team-helpers.ts',
  ];
  for (const rel of tsxFiles) {
    const src = read(rel);
    assert.equal(src.includes('.toUpperCase('), false, `no .toUpperCase() in ${rel}`);
    const badClickable = [...src.matchAll(/<(?:div|span|li)\b((?:[^>"'{}]|"[^"]*"|'[^']*'|\{[^{}]*\})*?)\bonClick=/g)]
      .filter((m) => !/\brole=/.test(m[1]));
    assert.deepEqual(badClickable, [], `no clickable div/span/li without role in ${rel}`);
  }
});

// ── 7. Avatars, consistent colours, error normalisation & task board helpers ────────────────────────

test('personInitials returns 1 letter for single names and first+last for full names', () => {
  assert.equal(H.personInitials('Avery').toLowerCase(), 'a');
  assert.equal(H.personInitials('Blair').toLowerCase(), 'b');
  assert.equal(H.personInitials('Avery Chen').toLowerCase(), 'ac');
  assert.equal(H.personInitials('Farah Al-Mansoor').toLowerCase(), 'fa');
  assert.equal(H.personInitials('', 'sam@example.invalid').toLowerCase(), 's');
  assert.equal(H.personInitials('', ''), '?');
});

test('memberTone gives collision-free distinct colours to up to 6 members and matches by id, full name, email and unique first name', () => {
  const roster = [
    { accountId: 'acc-1', name: 'Avery Chen', email: 'avery@example.invalid', role: 'owner', me: true },
    { accountId: 'acc-2', name: 'Blair Patel', email: 'blair@example.invalid', role: 'admin', me: false },
    { accountId: 'acc-3', name: 'Casey Wu', email: 'casey@example.invalid', role: 'member', me: false },
    { accountId: 'acc-4', name: 'Devon Brooks', email: 'devon@example.invalid', role: 'member', me: false },
    { accountId: 'acc-5', name: 'Elliot Nair', email: 'elliot@example.invalid', role: 'member', me: false },
    { accountId: 'acc-6', name: 'Farah Sato', email: 'farah@example.invalid', role: 'viewer', me: false },
  ];
  const tones = roster.map((m) => H.memberTone(m, roster));
  assert.equal(new Set(tones).size, 6, 'first 6 members receive 6 distinct tones');

  // Consistent across id, full name, email, and unique @First mention
  const blairTone = H.memberTone(roster[1], roster);
  assert.equal(H.memberTone('Blair Patel', roster), blairTone);
  assert.equal(H.memberTone('blair@example.invalid', roster), blairTone);
  assert.equal(H.memberTone('Blair', roster), blairTone);
  assert.equal(H.memberTone('Casey', roster), H.memberTone(roster[2], roster));
});

test('expired sign-in and offline errors normalise to calm plain English', () => {
  assert.equal(H.isExpiredSignInError('Access token is not valid (wrong issuer)'), true);
  assert.equal(H.isExpiredSignInError('invalid_token: jwt expired'), true);
  assert.equal(H.cleanTeamError('Access token is not valid'), 'Your sign-in has run out.');
  assert.equal(H.isOfflineError('Could not be reached (ECONNREFUSED)'), true);
  assert.equal(H.isOfflineError('Network didn’t answer'), true);
});

test('taskAssignee, cleanTaskWords, reassignTaskLine and board helpers handle @Name, unique first names and dates', () => {
  const members = [
    { accountId: '11111111-1111-4111-8111-111111111111', name: 'Avery Chen', email: 'avery@example.invalid', role: 'owner', me: true },
    { accountId: '22222222-2222-4222-8222-222222222222', name: 'Blair Patel', email: 'blair@example.invalid', role: 'member', me: false },
    { accountId: '33333333-3333-4333-8333-333333333333', name: 'Casey Wu', email: 'casey@example.invalid', role: 'member', me: false },
  ];
  const vaults = [
    { id: 'v1', name: 'Front counter', epoch: 1, rotationNeeded: false, hasKey: true, here: true, folder: 'Front counter' },
    { id: 'v2', name: 'Workshop', epoch: 1, rotationNeeded: false, hasKey: true, here: true, folder: 'Workshop' },
  ];
  const mkTask = (key, pathRel, text, words, due) => ({
    key, path: pathRel, title: 'Note', line: 1, done: false, mark: ' ', text, words, due,
    time: null, reminder: false, repeats: false, tags: [], project: null, projectName: null, people: [], allTags: [], mtime: Date.now(),
  });

  const t1 = mkTask('1', 'Front counter/List.md', 'Send drawings @Blair @due(2026-12-09)', 'Send drawings @Blair', '2026-12-09');
  const t2 = mkTask('2', 'Workshop/Plan.md', 'Sharpen knives @Casey Wu @due(2026-12-12)', 'Sharpen knives @Casey Wu', '2026-12-12');
  const t3 = mkTask('3', 'Workshop/Plan.md', 'Order timber', 'Order timber', '2026-12-11');

  assert.equal(H.taskAssignee(t1, members)?.accountId, members[1].accountId);
  assert.equal(H.taskAssignee(t2, members)?.accountId, members[2].accountId);
  assert.equal(H.taskAssignee(t3, members), null);

  assert.equal(H.cleanTaskWords('Send drawings @Blair', members[1]), 'Send drawings');
  assert.equal(H.cleanTaskWords('Sharpen knives @Casey Wu', members[2]), 'Sharpen knives');

  const moved = H.reassignTaskLine('- [ ] Send drawings @Blair @due(2026-12-09)', members[0], members);
  assert.equal(moved, '- [ ] Send drawings @Avery Chen @due(2026-12-09)');
  const unassigned = H.reassignTaskLine(moved, null, members);
  assert.equal(unassigned, '- [ ] Send drawings @due(2026-12-09)');

  const open = H.teamOpenTasks([t2, t3, t1], vaults, members, '2026-12-11');
  assert.deepEqual(open.map((x) => x.task.key), ['1', '3', '2'], 'late first, then soonest due date');

  const cols = H.teamTasksByPerson(open, members);
  assert.equal(cols.find((c) => c.member?.accountId === members[1].accountId)?.tasks.length, 1);
  assert.equal(cols.find((c) => c.member === null)?.tasks.length, 1);

  const week = H.teamWeekSchedule(open, new Date('2026-12-11T09:00:00'));
  assert.equal(week.length, 7);
  assert.equal(week[0].isToday, true);
  assert.equal(week[0].tasks.length, 1);
  assert.equal(week[1].tasks.length, 1);

  const sentence = H.teamDaySummary({ openTasks: open, changedThisWeek: 4, spaceCount: 2, members });
  assert.match(sentence, /1 task is late/);
});

test('defaultSpaceColour and space style / pinned notice persistence work cleanly', async () => {
  assert.equal(H.defaultSpaceColour('Front counter'), 'teal');
  assert.equal(H.defaultSpaceColour('Workshop'), 'ochre');
  assert.equal(H.defaultSpaceColour('Handbook'), 'sky');

  const vaultDir = path.join(work, 'vault-one');
  const dataDir = path.join(work, 'sync-meta');
  await H.writeSpaceStyle(vaultDir, 'Team/Handbook', { icon: 'book', colour: 'plum' });
  assert.deepEqual(H.readSpaceStyle(vaultDir, 'Team/Handbook'), { icon: 'book', colour: 'plum' });

  await H.writeTeamNoticePath(dataDir, vaultDir, 'team-1', 'Team/Handbook/Christmas hours.md');
  assert.equal(H.readTeamNoticePath(dataDir, vaultDir, 'team-1'), 'Team/Handbook/Christmas hours.md');
  await H.writeTeamNoticePath(dataDir, vaultDir, 'team-1', null);
  assert.equal(H.readTeamNoticePath(dataDir, vaultDir, 'team-1'), null);
});
