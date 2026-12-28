// One page frame (8.0 U6): every page of Ironleaf draws its title through the one page header (PageHead, or the
// .nv-page-title class inside a .nv-page-head), never its own <h1>, so every title has the former host app's size
// and place. Exceptions: the note's own title (DocHead, a document heading), the lock and set-up cards of Private
// notes and Secrets (a card in the middle of the page, not a page head), and Home's greeting (a greeting, not a
// title: Home's title is in the top bar). The 8.7 wave-2a screens (Projects, project, Tasks, Inbox) draw the
// mock-ups' own title shape instead (30 Oct 2026): one shared .w2a-title class, so those titles still share one size
// and place and never their own <h1> each. The 8.7 w4a screens (Secrets, Private notes, Recently deleted, Import,
// Earlier versions) draw the mock-ups' own title shape instead (30 Oct 2026): one shared .w4a-title class, so those
// titles still share one size and place and never their own <h1> each. Secrets' lock and set-up cards draw the
// mock-ups' lock card (.lockwrap) instead of the old pv-card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const views = path.join(import.meta.dirname, '..', 'src', 'renderer', 'src', 'views');
const files = [];
const walk = (d) => { for (const n of readdirSync(d)) { const p = path.join(d, n); if (statSync(p).isDirectory()) walk(p); else if (n.endsWith('.tsx')) files.push(p); } };
walk(views);

test('every page title is the one page header', () => {
  const bad = [];
  for (const f of files) {
    // The page header itself: a file's name in it is the heading of the file's page.
    if (path.basename(f) === 'ViewHeader.tsx') continue;
    const text = readFileSync(f, 'utf8');
    for (const m of text.matchAll(/<h1(\s[^>]*)?>/g)) {
      const attrs = m[1] ?? '';
      if (/nv-page-title|doc-head-title|w2a-title|w4a-title|vtitle/.test(attrs)) continue;
      const before = text.slice(Math.max(0, m.index - 400), m.index);
      if (/className="pv-card|pv-card sx-lock|lockwrap/.test(before)) continue;
      bad.push(`${path.relative(views, f)}: ${m[0]}`);
    }
  }
  assert.deepEqual(bad, []);
});
