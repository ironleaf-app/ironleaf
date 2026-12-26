// Two made-up meetings to finish, for the tests and for looking at: a tidy one in a tidy project, and a long, messy one
// whose note never says which project it is for. With them, what a model would answer to each ask. Not a test itself.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const CAFE = 'Projects/Corner cafe fit-out/Corner cafe fit-out.md';
export const WALK = 'Meetings/Site walk.md';
export const DEPOT = 'Projects/Depot move and returns portal (phase 2, incl. label printing & the old racking)/Depot move and returns portal (phase 2, incl. label printing & the old racking).md';
export const LONG = 'Meetings/Thursday catch-up, depot + returns + whatever Bartholomew wants to add (moved from Tuesday).md';
export const LIST = 'Notes/Things to chase for the depot.md';

const said = (lines) => `## Transcript\n\n> [!quote]- Transcript\n${lines.map(([at, who, text]) => `> **${at}** *${who}:* ${text}`).join('\n')}\n`;

const WALK_SAID = [
  ['00:06', 'Tom Bradley', 'Right, first thing, the back wall is painted. Two coats, it went on yesterday and it looks great.'],
  ['00:21', 'Sam Okafor', 'Lovely. What about the menu boards, are they up?'],
  ['00:29', 'Priya Shah', 'Not yet. The signwriter is a week behind, so they slip a week, they will be up on Saturday the nineteenth.'],
  ['00:47', 'Tom Bradley', 'The council can only do the final inspection on the twenty-second of December now, not the sixteenth.'],
  ['01:05', 'Sam Okafor', 'That leaves no slack at all before Christmas, that worries me a bit.'],
  ['01:18', 'June Park', 'I will say the electrician wants another eighteen hundred dollars for the two extra power points.'],
  ['01:33', 'Sam Okafor', 'Can we split that with the landlord?'],
  ['01:41', 'June Park', 'I’ll ask the landlord on Monday.'],
  ['01:52', 'Tom Bradley', 'Overall I reckon we are about seventy per cent there.'],
  ['02:04', 'Sam Okafor', 'So agreed, the opening stays on the twelfth of February. Tom, can you confirm the joinery truck by Tuesday?'],
  ['02:16', 'Tom Bradley', 'Yep, I’ll confirm the truck by Tuesday.'],
  ['02:25', 'Priya Shah', 'And I’ll send the board layout to Sam tomorrow.'],
];

const people = ['Bartholomew Featherstonehaugh-Okonkwo', 'Siobhán Ní Dhomhnaill', 'Dev P.', 'Marguerite van der Westhuizen', 'Lee'];
const LONG_SAID = [
  ['00:03', people[2], 'Sorry, sorry, was on mute, can everyone, yep, okay, so um, the label printers, the label printers are installed, all four of them, installed and tested on Monday so that one is done.'],
  ['00:31', people[0], 'Fantastic. And the lease on the old place, I signed that back to the landlord on Wednesday, it’s signed, we’re out on the thirty-first of January.'],
  ['01:02', people[1], 'The returns portal, right, so the courier’s API is, well, it’s a mess honestly, and the go-live has to move out two weeks, there is just no way we make the date we had.'],
  ['01:40', people[3], 'I’ve still got to chase the racking quote, haven’t done it, will do it by next Friday.'],
  ['02:10', people[0], 'So we’re off track then, is what you’re telling me, because the portal was the whole point of phase two.'],
  ['02:31', people[1], 'Yeah. I’d say off track, honestly, until the courier fixes their end of it.'],
  ['03:02', people[3], 'Also the forklift licence for two of the casuals runs out in January and nobody has booked the renewal so we could have nobody who can legally drive it.'],
  ['03:40', people[2], 'And the insurer said they won’t cover stock in both sites at once after the end of January, so if the move drags we’re paying for a gap.'],
  ['04:12', people[0], 'Okay okay okay. Decisions. We keep the old racking, we are not buying new, and we do the stocktake before the move not after.'],
  ['04:44', people[4], 'I can do the stocktake sheet, I’ll have it round by Wednesday.'],
  ...Array.from({ length: 40 }, (_, i) => [`${String(5 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '40' : '10'}`, people[i % 5], `Yeah no I mean, the thing with bay ${i + 1} is it floods, not floods, it gets wet, when the wind is from the south, so whatever we put there wants to be on a pallet, that’s all I’m saying, we said this last time as well.`]),
];

/** Typed in a hurry, with no heading and no recording: the way most people take a meeting down. */
export const JOTTED = 'Meetings/Cafe, jotted down.md';
const JOTTED_NOTE = `---
type: meeting
date: 2026-12-12
project: "[[Corner cafe fit-out]]"
---
# Cafe, jotted down

roster done, its on the wall
boards now sat 19th, sign bloke is behind
ask June re the power points
`;

export function meetingNotes(dir) {
  const w = (rel, text) => {
    const p = path.join(dir, ...rel.split('/'));
    mkdirSync(path.dirname(p), { recursive: true });
    writeFileSync(p, text);
  };
  w(JOTTED, JOTTED_NOTE);
  w(CAFE, `---
type: project
status: active
health: on track
started: 2026-10-20
due: 2027-02-12
---
# Corner cafe fit-out

## Summary

A thirty-seat cafe on the corner, opening 12 February.

## What's next

- [x] Confirm the lease — June Park
- [x] Choose the counter timber — Priya Shah
- [x] Approve the joinery drawings — Tom Bradley
- [x] Order the second machine
- [ ] Paint the back wall — Tom Bradley — due 2026-12-10
- [ ] Hang the menu boards — Priya Shah — due 2026-12-12
- [ ] Book the opening-day coffee — Mia Tran
- [ ] Set the opening weekend roster — Sam Okafor — due 2026-12-18

## Key dates

| When | What | Status |
|---|---|---|
| 14 Nov 2026 | Lease signed | done |
| 16 Dec 2026 | Final council inspection | planned |
| 12 Feb 2027 | Opening day | planned |

## Risks

- **High** — Joinery runs late and pushes install week past Christmas (owner: Tom Bradley)

## Updates

- 2026-12-04: Tiles chosen, machine ordered.
`);
  w(WALK, `---
type: meeting
date: 2026-12-11
time: "10:00"
people:
  - "[[Tom Bradley]]"
  - "[[Sam Okafor]]"
  - "[[Priya Shah]]"
  - "[[June Park]]"
project: "[[Corner cafe fit-out]]"
---
# Site walk

${said(WALK_SAID)}`);
  for (const [name, email] of [['Tom Bradley', 'tom.bradley@example.com'], ['Sam Okafor', 'sam.okafor@example.com'], ['Priya Shah', 'priya.shah@example.com'], ['June Park', '']])
    w(`People/${name}.md`, `---\ntype: person\n${email ? `email: ${email}\n` : ''}---\n# ${name}\n`);
  w(DEPOT, `---
type: project
status: active
health: at risk
due: 2027-02-26
---
# Depot move and returns portal (phase 2, incl. label printing & the old racking)

## What's next

- [ ] get the 4 label printers in and actually TESTED this time (not like at the old place, see the email from the vendor about the driver problem) — Dev P. — due 2026-12-08
- [ ] Chase the racking quote — Marguerite van der Westhuizen — due 2026-12-04
- [ ] portal copy

## Key dates

- 2026-01-15: kick off (done)
- 2027-01-29: Returns portal go-live, soft launch for the wholesale customers first and then everybody else (milestone)
- 2027-02-26: everything out

## Risks

- the courier
`);
  w(LIST, `---
project: "[[Depot move and returns portal (phase 2, incl. label printing & the old racking)]]"
---
# Things to chase for the depot

random list, some of this is old

- [ ] sign the old lease back to the landlord 📅 2026-12-05
- [ ] skip bins??
`);
  w(LONG, `---
type: meeting
date: 2026-12-10
people: [${people.join(', ')}]
---
# Thursday catch-up, depot + returns + whatever Bartholomew wants to add (moved from Tuesday)

${said(LONG_SAID)}`);
}

const none = { present: [], absent: [], named: [], figures: [], topics: [] };
/** What the write-up of each comes back as. */
export const minutesOf = (transcript) =>
  /back wall is painted/.test(transcript)
    ? {
        ...none,
        present: ['Tom Bradley', 'Sam Okafor', 'Priya Shah', 'June Park'],
        summary: 'The back wall is painted and the opening stays on 12 February. The menu boards slip a week and the council can only inspect on 22 December, which leaves no slack before Christmas.',
        decisions: ['The opening stays on 12 February.'],
        actions: [
          { what: 'Ask the landlord to split the cost of the extra power points', who: 'June Park', due: '2026-12-14' },
          { what: 'Confirm the joinery truck', who: 'Tom Bradley', due: '2026-12-15' },
          { what: 'Send the board layout to Sam', who: 'Priya Shah', due: '2026-12-12' },
        ],
        questions: [{ what: 'Will the landlord pay for half of the extra power points?', askedBy: 'Sam Okafor', owner: 'June Park' }],
      }
    : {
        ...none,
        present: people,
        summary: 'The label printers are in and the old lease is signed back, but the returns portal has to move out two weeks while the courier fixes its side of the connection, so the depot move is off track.',
        decisions: ['Keep the old racking rather than buy new.', 'Do the stocktake before the move, not after it, so that nothing is counted twice or lost between the two sites while both of them are still open.'],
        actions: [
          { what: 'Chase the racking quote', who: people[3], when: 'next Friday' },
          { what: 'Send round the stocktake sheet', who: people[4], due: '2026-12-16' },
          { what: 'Book the forklift licence renewals for the two casuals before they run out in January, or find somebody else who can legally drive it' },
        ],
        questions: [],
      };

/** What the assistant says each changed, from what it was shown. The last two of each are wrong on purpose. */
export function jobAnswer(words) {
  // The email's opening is asked for by itself, once the rest is settled. The last sentence of the first is wrong on purpose.
  if (/^The meeting was called: /m.test(words))
    return {
      opening: /Site walk/.test(words)
        ? 'Thanks for coming out to the site. The back wall is painted, and the menu boards now go up on Saturday 19 December. The council comes the Monday after.'
        : /Bartholomew|Thursday catch-up|depot/i.test(words)
          ? 'Thanks for a long one. The old lease is signed back, and the portal now goes live on Friday 12 February.'
          : 'Thanks for your time.',
    };
  const id = (re) => words.split('\n').find((l) => /^[TD]\d+ /.test(l) && re.test(l))?.split(' ')[0] ?? 'T99';
  if (/sign bloke is behind/.test(words))
    return {
      tasks: [
        { task: id(/roster/), at: '0:01', quote: 'roster done, its on the wall', now: 'done' },
        { task: id(/menu boards/), at: '0:02', quote: 'boards now sat 19th, sign bloke is behind', now: 'moved', day: '2026-12-19' },
      ],
      dates: [], health: {}, progress: {}, risks: [], update: 'The roster is done and the boards go up on the 19th.',
    };
  if (/back wall is painted/.test(words))
    return {
      tasks: [
        { task: id(/Paint the back wall/), now: 'done', quote: 'the back wall is painted. Two coats' },
        { task: id(/roster/), now: 'done', quote: 'the roster is finished and up on the wall' },
        { task: id(/menu boards/), now: 'moved', day: '2026-12-19', quote: 'they will be up on Saturday the nineteenth' },
      ],
      dates: [
        { date: id(/council inspection/), now: 'moved', day: '2026-12-22', quote: 'The council can only do the final inspection on the twenty-second of December now' },
        { date: id(/Opening day/), now: 'moved', day: '2027-02-19', quote: 'the opening stays on the twelfth of February' },
      ],
      health: { to: 'at risk', why: 'No slack is left before Christmas.', quote: 'That leaves no slack at all before Christmas' },
      progress: { to: '70', quote: 'I reckon we are about seventy per cent there' },
      risks: [{ what: 'Two extra power points add $1,800 nobody has agreed to pay', level: 'medium', quote: 'the electrician wants another eighteen hundred dollars' }],
      update: 'The back wall is painted. The menu boards and the council inspection both slip to the week before Christmas, and the opening stays on 12 February.',
    };
  return {
    tasks: [
      { task: id(/label printers/), now: 'done', quote: 'the label printers are installed, all four of them' },
      { task: id(/old lease/), now: 'done', quote: 'I signed that back to the landlord on Wednesday' },
      { task: id(/racking quote/), now: 'done', quote: 'I’ve still got to chase the racking quote' },
    ],
    dates: [{ date: id(/go-live/), now: 'moved', day: '2027-02-12', quote: 'the go-live has to move out two weeks' }],
    health: { to: 'off track', why: 'The returns portal can’t go live until the courier fixes its end of the connection.', quote: 'I’d say off track, honestly, until the courier fixes their end of it' },
    progress: { to: '', quote: '' },
    risks: [
      { what: 'Two forklift licences run out in January and nobody has booked the renewal, so there may be nobody who can legally drive it', level: 'high', quote: 'the forklift licence for two of the casuals runs out in January and nobody has booked the renewal' },
      { what: 'The insurer won’t cover stock in both sites at once after the end of January', level: 'medium', quote: 'they won’t cover stock in both sites at once after the end of January' },
    ],
    update: 'The label printers are in and the old lease is signed back. The returns portal moves out two weeks because of the courier’s connection, which puts the move off track until they fix their end.',
  };
}
