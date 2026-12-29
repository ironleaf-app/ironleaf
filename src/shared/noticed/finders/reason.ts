// A decision whose reason has changed: the price it was made on, the day, or somebody named in it. Only what the notes say plainly: the reason in its own words, and the line that no longer agrees.

import { plainOnly } from '../../day-words';
import { saidDates } from '../../said-dates';
import { decisionsOf } from '../../project-ways/decisions';
import { goneFrom } from '../gone';
import { noteName, rareIn, thingsIn } from '../alike';
import { amountIn } from '../money/said';
import { briefly, fullDay, plainDay, quote } from '../say';
import { addDays } from '../../hub';
import type { All, Finder, From, Noticed, SeenProject } from '../types';
import type { Decision } from '../../project-ways/decisions';

const MONEY = /(?:(?:A|AU|NZ|US)?\$|£|€)\s?\d+(?:,\d{3})*(?:\.\d{1,2})?(?:k\b)?/g;
/** An amount that is a part of a price, or no price now. */
const NOT_A_PRICE = /\?|~~|\b(?:deposit|paid|payment|instal\w*|refund\w*|bond|each|per|an? (?:hour|day|week|month|metre|sheet)|budget|limit|save[ds]?|saving|discount|off|if|would|could|might|was|were|used to|instead|no longer|owe[ds]?|extra|another|plus|between)\b/i;
const HAS_LEFT = /\b(?:left|leaving|gone|retir\w+|died|away|no longer)\b/i;

/** `key` is what it is now: the same thing said again on another day is no news. */
interface Turned { key: string; say: string; day: string; from: From; label: string }

function price(all: All, p: SeenProject, d: Decision): Turned | null {
  const was = d.why.match(MONEY) ?? [];
  if (was.length !== 1) return null;
  const about = rareIn(all).all(d.why.replace(MONEY, ' ')).filter((w) => !thingsIn(p.name).includes(w));
  if (!about.length) return null;
  const before = amountIn(was[0]);
  const later = all.notes.filter((n) => n.project === p.path && n.path !== p.path && n.day > d.day && n.day <= all.today).toSorted((a, b) => b.day.localeCompare(a.day) || a.path.localeCompare(b.path));
  for (const n of later) {
    const lines = n.text.split(/\r?\n/);
    for (const [line, l] of lines.entries()) {
      const now = l.length < 400 ? l.match(MONEY) : null;
      if (now?.length !== 1 || NOT_A_PRICE.test(l)) continue;
      const v = amountIn(now[0]);
      // The same thing, at a price of the same kind: three times as much is another thing by the same name.
      const things = new Set([...thingsIn(l), ...(n.is === 'letter' ? thingsIn(String(n.props.subject ?? '')) : [])]);
      if (v === before || v > before * 3 || v < before / 3 || !about.some((w) => things.has(w))) continue;
      return { key: `${n.path} ${v}`, say: `${quote(noteName(n.title), 60)} said ${now[0]} on ${fullDay(n.day, all.today)}.`, day: n.day, from: { path: n.path, line, title: noteName(n.title), words: l.trim() }, label: 'Open the new price' };
    }
  }
  return null;
}
function day(all: All, p: SeenProject, d: Decision): Turned | null {
  const said = saidDates(plainOnly(d.why), { from: d.day, to: d.day }).filter((x) => !x.month).map((x) => x.day);
  const story = said.length ? all.plan(p.path) : null;
  if (!story) return null;
  const end = story.dueOff.findLast((o) => said.includes(o.from) && o.on > d.day);
  if (end && p.due && !said.includes(p.due)) return { key: `due ${p.due}`, say: `The last day is now ${plainDay(p.due, all.today)}.`, day: end.on, from: { path: p.path, title: p.name }, label: 'Open the project' };
  const about = new Set(thingsIn(d.why));
  for (const j of all.jobs) {
    if (j.project !== p.path || j.done || !j.due || said.includes(j.due) || !thingsIn(j.words).some((w) => about.has(w))) continue;
    const off = all.putOff(j).findLast((o) => said.includes(o.from) && o.on > d.day);
    if (off) return { key: `${j.key} ${j.due}`, say: `${quote(j.words, 60)} is now for ${plainDay(j.due, all.today)}.`, day: off.on, from: { path: j.path, line: j.line, title: p.name, words: j.words }, label: 'Open the step' };
  }
  return null;
}
function person(all: All, d: Decision): Turned | null {
  if (HAS_LEFT.test(d.why)) return null;
  const gone = [...goneFrom(all)].sort().find((n) => new RegExp(`(?<!\\p{L})${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`, 'u').test(d.why));
  const card = gone && all.notes.find((n) => n.is === 'person' && n.title === gone);
  return card ? { key: card.path, say: `Your notes say ${gone} isn’t there any more.`, day: card.changed, from: { path: card.path, title: gone }, label: `Open ${gone}` } : null;
}

export const reason: Finder = {
  id: 'reason',
  name: 'Decisions whose reason has changed',
  find(all) {
    return all.projects.filter((p) => !p.over && !p.resting).flatMap((p) => decisionsOf(all, p.path).flatMap((d): Noticed[] => {
      if (!d.why || !d.day) return [];
      const now = price(all, p, d) ?? day(all, p, d) ?? person(all, d);
      if (!now) return [];
      return [{
        key: `${p.path}\n${d.key}\n${now.key}`,
        words: `The reason for ${quote(d.words, 80)} has changed`,
        say: `It was because ${briefly(d.why, 140).replace(/[.]+$/, '')}. ${now.say}`,
        rank: now.day >= addDays(all.today, -14) ? 0.55 : 0.4,
        on: ['today', 'project'],
        about: [p.path],
        from: [{ path: d.path, ...(d.line === undefined ? {} : { line: d.line }), title: d.title, words: d.words }, now.from],
        acts: [{ is: 'open', label: now.label, path: now.from.path, ...(now.from.line === undefined ? {} : { line: now.from.line }) }, { is: 'open', label: 'Open the decision', path: d.path, ...(d.line === undefined ? {} : { line: d.line }) }],
      }];
    }));
  },
};
