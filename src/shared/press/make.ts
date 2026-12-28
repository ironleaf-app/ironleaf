// SPDX-License-Identifier: AGPL-3.0-or-later
// A note's story and a recipe, made into finished pages, and looked over before anybody sees them. Pure: the same words and
// the same choices always make the same pages.

import { contrast } from '../looks';
import { flowPages, wantsContents } from './flow';
import type { Around } from './frame';
import { kindOf } from './kinds';
import type { Check, Made, MakeExtra, Page, Recipe } from './made';
import { planOf } from './plan';
import { Setter } from './set';
import { sheetPages } from './sheets';
import { slidePages } from './slides';
import { dayIn, type Story } from './story';
import { dressed, styleOf } from './styles';

/** The last page holds a line or two and nothing else. */
function straggles(pages: Page[]): boolean {
  if (pages.length < 2) return false;
  const p = pages.at(-1)!;
  const low = Math.max(0, ...p.ink.map((i) => (i.k === 'rich' && i.y < p.h - 74 ? i.y + i.lines.length * i.size * i.lead : i.k === 'table' || i.k === 'figure' ? i.y + i.h : 0)));
  return low < p.h * 0.3;
}

export function makePages(story: Story, recipe: Recipe, given: MakeExtra = {}): Made {
  // A note about a day is dated that day, not the day it is printed.
  const extra = { ...given, today: dayIn(story) || given.today };
  const kind = kindOf(recipe.kind);
  const style = styleOf(recipe.style);
  const skin = dressed(style, { accent: recipe.brand ? extra.accent : null, day: recipe.day, office: extra.office, scale: kind.scale });
  const plan = planOf(story, kind, recipe);
  const label = kind.label;
  const a: Around = { title: plan.title, label, foot: story.foot, style, kind, recipe, extra };
  let pages: Page[];
  let left: string[] = [];
  let least = 99;
  let wrong: string[] = [];
  if (kind.family === 'sheet') {
    const s = sheetPages(style, skin, story, plan, a, extra);
    [pages, left, least, wrong] = [s.pages, s.left, s.least, s.wrong];
  } else {
    let set = new Setter(skin, style);
    if (kind.family === 'slides') ({ pages, left } = slidePages(set, story, plan, a, extra));
    else {
      pages = flowPages(set, story, plan, a, extra);
      const contents = pages[1]?.name !== 'Contents' || wantsContents(pages);
      if (!contents) {
        set = new Setter(skin, style);
        pages = flowPages(set, story, plan, a, extra, false);
      }
      // A few lines alone on a last page: everything a shade smaller, when that brings them back.
      if (straggles(pages)) for (const k of [0.97, 0.94, 0.91]) {
        const less = new Setter({ ...skin, scale: skin.scale * k }, style);
        const again = flowPages(less, story, plan, a, extra, contents);
        if (again.length >= pages.length) continue;
        [set, pages] = [less, again];
        break;
      }
      // A page or two under a cover, with the last of them nearly empty: the title goes at the head of the words instead.
      if (kind.cover && pages.length < 5 && straggles(pages)) {
        const open = new Setter(skin, style);
        const again = flowPages(open, story, plan, a, extra, contents, false);
        if (again.length < pages.length && !straggles(again)) [set, pages] = [open, again];
      }
    }
    least = set.least * set.skin.scale;
    wrong = set.wrong;
  }
  return { kind, style, skin, title: plan.title, pages, left, checks: checksOf(pages, kind.family === 'slides' ? 9 : 5.4, least, wrong, left, skin) };
}

/** What a careful person would look for, looked for. */
function checksOf(pages: Page[], floor: number, least: number, wrong: string[], left: string[], skin: Made['skin']): Check[] {
  const off = pages.findIndex((p) => p.ink.some((i) => {
    if (i.k === 'rich') return i.y < -1 || i.y + i.lines.length * i.size * i.lead > p.h + 2 || i.lines.some((l) => i.x + l.w > p.w + 1) || i.lines.some((l) => l.w > i.w * 1.03 + 2);
    if (i.k === 'words') return i.y < -1 || i.y > p.h || i.x < -1 || i.x > p.w;
    return i.k === 'box' && (i.x + i.w > p.w + 1 || i.y + i.h > p.h + 1);
  }));
  const bare = pages.findIndex((p) => !p.ink.some((i) => i.k === 'rich' || i.k === 'words' || i.k === 'picture'));
  return [
    { ok: off < 0, say: off < 0 ? 'Everything is on its page' : `Something runs off page ${off + 1}` },
    { ok: bare < 0, say: bare < 0 ? 'No empty pages' : `Page ${bare + 1} is empty` },
    { ok: least >= floor, say: least >= floor ? `The smallest words are ${Math.round(Math.min(least, 99) * 10) / 10} points` : `Some words are only ${Math.round(least * 10) / 10} points` },
    { ok: contrast(skin.ink, skin.paper) >= 7 && contrast(skin.muted, skin.paper) >= 4.4, say: 'The words stand out from the paper' },
    { ok: !wrong.length, say: wrong.length ? wrong[0] : 'Every label fits its figure' },
    ...(left.length ? [{ ok: true, say: `Not on it for want of room: ${left.join(', ')}` }] : []),
  ];
}
