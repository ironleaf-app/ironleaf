// The templates gallery (3.1 wave B, #23): ready-made note templates bundled with Ironleaf, by kind, each with a
// preview and one-click Use (it is added to the Templates folder, then a note is made from it as any template is).
// Template packs: a folder of templates kept as a .zip to share and bring back in (main/template-pack.ts). Local
// only. Pure; tests in tests/template-gallery-31.test.mjs.

export type GalleryKind = 'days' | 'work' | 'projects' | 'life' | 'learning' | 'writing';

export const GALLERY_KINDS: { id: GalleryKind; label: string }[] = [
  { id: 'days', label: 'Days and journal' },
  { id: 'work', label: 'Work' },
  { id: 'projects', label: 'Projects' },
  { id: 'life', label: 'Home and life' },
  { id: 'learning', label: 'Learning' },
  { id: 'writing', label: 'Writing' },
];

export interface GalleryTemplate {
  id: string;
  name: string;
  kind: GalleryKind;
  about: string;
  body: string;
}

const t = (id: string, name: string, kind: GalleryKind, about: string, body: string): GalleryTemplate => ({ id, name, kind, about, body: body.replace(/^\n/, '') });

export const GALLERY: GalleryTemplate[] = [
  t('journal-day', 'Journal day', 'days', 'A day with a prompt, a mood and one win.', `
---
description: A day with a prompt, a mood and one win
tags: [journal]
---
# {{date:dddd D MMMM}}

mood:: {{prompt:Mood out of 5|3}}
energy:: {{prompt:Energy out of 5|3}}

## What is on your mind?
{{cursor}}

## One win
win::

## Grateful for
-
`),
  t('weekly-review', 'Weekly review', 'days', 'Look back, tidy up and plan the week ahead.', `
---
description: Look back, tidy up and plan the week ahead
tags: [review]
---
# Week of {{date:D MMM YYYY}}

## What went well
-

## What didn't
-

## Still open
\`\`\`query
from tasks
not done
due before next week
show list
\`\`\`

## Next week's three things
- [ ]
- [ ]
- [ ]
`),
  t('habit-tracker', 'Habit tracker', 'days', 'A month of habits as fields you can chart.', `
---
description: A month of habits as fields you can chart
tags: [habits]
---
# Habits for {{date:MMMM YYYY}}

- habit:: Walk [goal:: 30 min]
- habit:: Read [goal:: 20 pages]
- habit:: No phone after 9 [goal:: daily]

## Log
- {{date:D MMM}} [walk:: yes] [read:: no]
`),
  t('meeting', 'Meeting notes', 'work', 'Who came, what was decided and who does what.', `
---
description: Who came, what was decided and who does what
type: meeting
---
# {{prompt:What the meeting is about}}

when:: {{date:YYYY-MM-DD HH:mm}}
who:: {{prompt:Who came}}

## Notes
{{cursor}}

## Decisions
- decision::

## Actions
- [ ]
`),
  t('one-on-one', 'One-on-one', 'work', 'A standing catch-up with someone, kept in one place.', `
---
description: A standing catch-up with someone
type: meeting
---
# 1:1 with {{prompt:Who}} — {{date:D MMM}}

## How are things?
{{cursor}}

## Their topics
-

## My topics
-

## Follow-ups
- [ ]
`),
  t('decision-record', 'Decision record', 'work', 'The choice, the options and why, for later.', `
---
description: The choice, the options and why
type: decision
---
# Decision: {{prompt:What is being decided}}

decided:: {{date}}
status:: proposed

## The question
{{cursor}}

## Options
1.
2.

## What we chose and why
decision::

## What it means
-
`),
  t('project-brief', 'Project brief', 'projects', 'Why, what done looks like, and the first steps.', `
---
description: Why, what done looks like, and the first steps
type: project
status: active
---
# {{title}}

## Why
{{cursor}}

## Done looks like
-

## First steps
- [ ] 🆔 step1
- [ ] ⛔ step1

## Risks
- risk::
`),
  t('launch-plan', 'Launch plan', 'projects', 'Steps that wait on each other, up to the day.', `
---
description: Steps that wait on each other, up to the day
type: project
---
# Launch: {{prompt:What is launching}}

launch:: {{date+14d}}

## Steps
- [ ] Final copy written 🆔 copy
- [ ] Pictures ready 🆔 pics
- [ ] Page built ⛔ copy,pics 🆔 page
- [ ] Tell people ⛔ page

## Board
\`\`\`query
from tasks
path includes {{title}}
show board
\`\`\`
`),
  t('home-project', 'Home project', 'life', 'A job around the house: costs, trades and steps.', `
---
description: A job around the house
tags: [home]
---
# {{prompt:The job}}

budget:: {{prompt:Budget|500}}

## Ideas
- idea::

## Quotes
| Who | Price | Notes |
| --- | --- | --- |
|  |  |  |

## Steps
- [ ]
  - [ ]
`),
  t('trip', 'Trip planner', 'life', 'Where, when, bookings and a packing list.', `
---
description: Where, when, bookings and a packing list
tags: [travel]
---
# {{prompt:Where to}}

leave:: {{prompt:Leaving (YYYY-MM-DD)}}
back::

## Bookings
-

## Packing
- [ ] Passport
- [ ] Chargers
- [ ]
`),
  t('recipe', 'Recipe', 'life', 'Ingredients, method and how it went.', `
---
description: Ingredients, method and how it went
type: recipe
---
# {{prompt:Dish}}

serves:: 4
time:: 45 min

## Ingredients
-

## Method
1.

## Notes
quote::
`),
  t('book-notes', 'Book notes', 'learning', 'Quotes, ideas and what to do with them.', `
---
description: Quotes, ideas and what to do with them
type: resource
---
# {{prompt:Book title}}

author:: {{prompt:Author}}
status:: reading

## Quotes
- quote::

## Ideas
- idea::

## What I will do with it
- [ ]
`),
  t('course', 'Course notes', 'learning', 'One lesson a heading, questions kept as lines.', `
---
description: One lesson a heading, questions kept as lines
tags: [learning]
---
# {{prompt:Course}}

## Lesson 1
{{cursor}}

## Questions
- question::
`),
  t('article-draft', 'Article draft', 'writing', 'A hook, three points and a close.', `
---
description: A hook, three points and a close
status: draft
---
# {{prompt:Working title}}

## Hook
{{cursor}}

## Point one

## Point two

## Point three

## Close
`),
  t('idea-capture', 'Idea', 'writing', 'One idea, why it matters and the next step.', `
---
description: One idea, why it matters and the next step
type: idea
---
# {{title}}

idea:: {{prompt:The idea in a line}}

## Why it matters
{{cursor}}

## Next step
- [ ]
`),
];

export const galleryById = (id: string): GalleryTemplate | undefined => GALLERY.find((g) => g.id === id);

/** The template's words without its properties, its fields shown as ‹Name› (for a preview). */
export function galleryPreview(body: string): string {
  return body
    .replace(/^---\n[\s\S]*?\n---\n?/, '')
    .replace(/\{\{prompt:([^}|]+)(?:\|[^}]*)?\}\}/g, '‹$1›')
    .replace(/\{\{cursor\}\}/g, '')
    .replace(/\{\{(date[^}]*|title)\}\}/g, (_m, w: string) => (w === 'title' ? '‹Name›' : '‹date›'))
    .trim();
}

/** The gallery filtered by words and kind. */
export function filterGallery(q: string, kind: GalleryKind | 'all'): GalleryTemplate[] {
  const w = q.trim().toLowerCase();
  return GALLERY.filter((g) => (kind === 'all' || g.kind === kind) && (!w || `${g.name} ${g.about} ${g.body}`.toLowerCase().includes(w)));
}

/** A pack's name made safe for a folder: never a dot-only or hidden name (a pack called "...zip" once named the folder
 *  "..", outside Templates; 3.1 review, 9 Dec 2026). */
export function packFolderName(name: string): string {
  return (
    name
      .replace(/\.zip$/i, '')
      .replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .slice(0, 80)
      .replace(/^[. ]+|[. ]+$/g, '') || 'Template pack'
  );
}

/**
 * A pack file's place inside the pack, or null when it doesn't come in: Markdown and views only, both slashes read as
 * folders (a zip made on Windows may use \), and no empty, dot, step-up, hidden or drive-letter part (3.1 review:
 * "a\..\..\x.md" was one part to the old check and climbed out of the pack's folder on Windows).
 */
export function packEntryPath(name: string): string | null {
  if (!name || name.includes('\0')) return null;
  const clean = name.replace(/\\/g, '/');
  if (clean.startsWith('/') || clean.endsWith('/')) return null;
  const parts = clean.split('/');
  if (parts.some((p) => p === '' || p === '.' || p === '..' || p.startsWith('.') || /[:*?"<>|\u0000-\u001f]/.test(p) || /[. ]$/.test(p))) return null;
  return /\.(md|view\.json)$/i.test(clean) ? clean : null;
}

/** Whether a pack file comes in (packEntryPath says where). */
export function packEntryOk(name: string): boolean {
  return packEntryPath(name) !== null;
}
