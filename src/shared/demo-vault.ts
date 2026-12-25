// The demo workspace (3.1, 9 Dec 2026, the first five minutes): a small, made-up design studio a new person can open
// in one click to see Ironleaf working before they bring anything of their own — Today with late, due and waiting
// work, two meetings today, three projects (one at risk), the people they involve, and notes that link it all up.
// Dated from the day it is made, so Today always has something to show. Everyone and everything here is fictional.
// Pure: src/main/app.ts writes these files into its own folder (vault:demo), never into the person's vault.

export interface DemoFile {
  path: string;
  text: string;
}

/** The folder name the demo lives in (inside Ironleaf's own data, never the person's notes). */
export const DEMO_FOLDER = 'Ironleaf demo';
/** The marker a demo folder carries, so making the demo again only ever replaces a folder the demo made. */
export const DEMO_MARKER = '.ironleaf-demo';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** Every demo file, dated from `now`. */
export function demoVaultFiles(now: Date = new Date()): DemoFile[] {
  const day = (offset: number) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    return { iso: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, words: `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` };
  };
  const t = day(0);
  const files: DemoFile[] = [];
  const add = (path: string, text: string) => files.push({ path, text: text.replace(/^\n/, '') });

  add(
    'Start here.md',
    `
---
tags: [demo]
---
# Welcome to the demo

This is **Fernhill Studio**, a small made-up design studio, so you can see Ironleaf working before you bring your own notes.
Nothing here is real, and nothing you do here touches your own vault.

## Try these
- Open **Today**, first in the contents on the left: what is late, due and waiting on others, and today's two meetings.
- Open [[Harbour Café fit-out]]: a project at risk, its next steps, key dates and the people in it.
- Open [[Priya Shah]]: everything that involves her, gathered on one page.
- Open the [[${t.iso} Harbour Café site walk|site walk]] meeting: its agenda, notes and the actions it made.
- Press **Ctrl+K** and type a few words: every note, task and command in one place.

When you are ready, leave the demo from the banner at the top of Today and start your own.
`,
  );

  add(
    'Projects/Harbour Café fit-out/Harbour Café fit-out.md',
    `
---
type: project
status: active
health: at risk
progress: 55
started: ${day(-24).iso}
due: ${day(18).iso}
tags: [client, hospitality]
---
# Harbour Café fit-out

## Summary

A new interior for [[Priya Shah]]'s café on the harbour: counter, seating, lighting and menu boards, open for the summer crowd.

## What’s next

- [ ] Send Priya the revised floor plan 📅 ${day(-2).iso}
- [ ] Confirm the joinery quote and lock the counter design 📅 ${t.iso}
- [ ] Pendant light samples back — [[Marcus Webb]] · by ${day(-1).words}
- [ ] Book the electrician for the first fix 📅 ${day(3).iso}
- [ ] Menu board artwork, first round — [[Lena Park]] · by ${day(6).words}
- [x] Measure the site and photograph the existing fit-out

## Key dates

| When | What | Status |
| --- | --- | --- |
| ${day(-24).words} | Brief signed | done |
| ${day(4).words} | Joinery ordered | planned |
| ${day(12).words} | Install week | planned |
| ${day(18).words} | Café reopens | planned |

## People

- [[Priya Shah]] — client, owner of the café
- [[Marcus Webb]] — lighting supplier
- [[Lena Park]] — menu boards and signage

## Risks and issues

- **High** — Joinery lead time is three weeks; if the quote slips past this week, opening moves (owner: the studio)
- **Medium** — The pendant lights are on back order with the supplier

## Decisions

- ${day(-10).words}: Warm oak counter, not the white stone. Priya liked the samples.
- ${day(-3).words}: Seating for 34, down from 40, to keep the aisle clear.

## Notes

The site walk today settles the counter position. See [[${t.iso} Harbour Café site walk]].
`,
  );

  add(
    'Projects/Studio website refresh/Studio website refresh.md',
    `
---
type: project
status: active
health: on track
progress: 35
started: ${day(-14).iso}
due: ${day(32).iso}
tags: [studio, marketing]
---
# Studio website refresh

## Summary

A faster, simpler website for Fernhill Studio, with five recent projects told as short case studies.

## What’s next

- [ ] Choose the five case studies 📅 ${day(1).iso}
- [ ] Homepage layout, two options — [[Lena Park]] · by ${day(2).words}
- [ ] Write the about page 📅 ${day(5).iso}
- [ ] Photograph the Harbour Café once it opens 📅 ${day(20).iso}

## Key dates

| When | What | Status |
| --- | --- | --- |
| ${day(9).words} | Design signed off | planned |
| ${day(32).words} | New site live | planned |

## People

- [[Lena Park]] — design and build

## Risks and issues

- **Low** — Case study photos depend on the café opening on time
`,
  );

  add(
    'Projects/Spring workshop series/Spring workshop series.md',
    `
---
type: project
status: planning
health: on track
progress: 10
due: ${day(60).iso}
tags: [studio, events]
---
# Spring workshop series

## Summary

Four Saturday workshops at the studio on small-space design for renters. Ideas in [[Workshop ideas]].

## What’s next

- [ ] Shortlist four topics 📅 ${day(8).iso}
- [ ] Ask the library about borrowing their hall 📅 ${day(14).iso}

## Key dates

| When | What | Status |
| --- | --- | --- |
| ${day(30).words} | Tickets on sale | planned |
| ${day(60).words} | First workshop | planned |
`,
  );

  add(
    'People/Priya Shah.md',
    `
---
type: person
role: Owner, Harbour Café
org: Harbour Café
email: priya@example.com
tags: [person, client]
---
# Priya Shah

Owns the Harbour Café. Decides quickly on samples she can touch; prefers a call to a long email.

## Working with Priya
- Best reached in the mornings before the lunch rush.
- Waiting on her: sign-off on the revised floor plan.

## Projects
[[Harbour Café fit-out]]
`,
  );

  add(
    'People/Marcus Webb.md',
    `
---
type: person
role: Lighting supplier
org: Webb Lighting
email: marcus@example.com
tags: [person, supplier]
---
# Marcus Webb

Supplies lighting for most studio projects. Reliable, but back orders run two to three weeks.

## Projects
[[Harbour Café fit-out]] · [[Spring workshop series]]
`,
  );

  add(
    'People/Lena Park.md',
    `
---
type: person
role: Freelance designer
email: lena@example.com
tags: [person, freelancer]
---
# Lena Park

Freelance graphic and web designer. Does the studio's signage, menus and the website.

## Projects
[[Harbour Café fit-out]] · [[Studio website refresh]]
`,
  );

  add(
    `Meetings/${t.iso} Harbour Café site walk.md`,
    `
---
type: meeting
date: ${t.iso}
time: "10:00"
people:
  - "[[Priya Shah]]"
project: "[[Harbour Café fit-out]]"
---
## Agenda

- [ ] Counter position and the queue line
- [ ] Where the pendant lights hang
- [ ] Opening date: still ${day(18).words}?

## Notes

- Priya wants the counter turned to face the door, so the queue forms inside.
- The back wall can take the menu boards; [[Lena Park]] to size them.

## Actions

- [ ] Redraw the counter facing the door 📅 ${day(1).iso}
- [ ] Size the menu boards for the back wall — [[Lena Park]] · by ${day(4).words}
`,
  );

  add(
    `Meetings/${t.iso} Website check-in with Lena.md`,
    `
---
type: meeting
date: ${t.iso}
time: "15:30"
people:
  - "[[Lena Park]]"
project: "[[Studio website refresh]]"
---
## Agenda

- [ ] Homepage options
- [ ] Which five case studies
`,
  );

  add(
    `Meetings/${day(-1).iso} Studio planning.md`,
    `
---
type: meeting
date: ${day(-1).iso}
time: "09:00"
people:
  - "[[Lena Park]]"
---
## Summary

Weekly planning. The café fit-out is the priority until it opens; the website waits on its photos. Workshops stay in planning until the new year.

## Decisions

- The café comes first until it reopens.
- Workshops: four Saturdays, small-space design for renters.

## Actions

- [x] Share the café mood board with Lena
- [ ] Draft the workshop topics 📅 ${day(7).iso}
`,
  );

  add(
    `Daily/${t.iso}.md`,
    `
# ${t.words}

- Site walk at 10 went well; counter turns to face the door.
- [ ] Call the joinery shop before 3 📅 ${t.iso}
- Idea: a small plant wall by the café window. Add to [[Workshop ideas]].
`,
  );

  add(
    'Notes/Workshop ideas.md',
    `
---
tags: [ideas]
---
# Workshop ideas

- Small kitchens that work harder
- Lighting a rented room without drilling
- A plant wall in a weekend
- Storage under the stairs, under the bed, everywhere

Linked to [[Spring workshop series]].
`,
  );

  add(
    'Notes/Supplier shortlist.md',
    `
---
tags: [suppliers]
---
# Supplier shortlist

| Supplier | For | Contact | Notes |
| --- | --- | --- | --- |
| Webb Lighting | Pendants, track lights | [[Marcus Webb]] | Back orders 2–3 weeks |
| Northside Joinery | Counters, shelving | — | Quote due this week |
| Paper & Pine | Menu boards | [[Lena Park]] prints here | Fast, good on oak |
`,
  );

  return files;
}
