// Notes the way people really keep them, all made up: a status that is a whole paragraph, names that run over two lines,
// money and part numbers in code marks, addresses with nowhere to break, twenty decisions where the tidy ones have two.
// `messy(dir)` lengthens every note already in a folder of notes, then adds a programme of work, its people, its meetings
// and its files. For the window tests and for looking at a page by eye; not a test itself.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const TAILS = [
  'after the second climb found `9 ladders` instead of seven and the council asked for photographs before anyone goes up',
  '(order `LTH-2026-0419` agreed, £27,418.30 of the £33,500 grant; the first 20% is due before the boat is loaded)',
  'which **Dana Whitcombe-Okonkwo** and the harbour office have to agree in writing first, see [[Lighthouse refit plan]]',
  'waiting times: ropes 3-4 wks, railings 25-30 days to weld and then 2-3 days by boat, bolts and paint from the store',
  'see https://files.example.com/shared/lighthouse-programme/2026/12/quotes/LTH-2026-0419-revision-7-final-signed.pdf',
  'agreed by radio on 2 Dec, 9:20 am; nobody has seen it in writing yet, so it stays here until the letter arrives',
];
const STATES = [
  '`LTH-2026-0419` agreed and the boat booked (`3 Dec`). The treasurer (`Viktor Halloran-Reyes`) signed the grant form on 5 Dec, but the council has not stamped it yet; the scaffolding goes up in the week of 19 Jan and waits for that stamp',
  'Still borrowed (`1850 × 940 mm` against the `2700 × 1160 mm` on the drawing); no day to give it back and no price agreed with the harbour. **Blocked** until the loan paper is signed',
  'Climb done, drawing due 21 Jan',
  'On hold until 2030 unless a grant comes; the new engine was the old one in another colour, so what is there stays until it stops for good',
];
const n = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const simple = (s) => !s.trim() || /^[-–—\s:|]+$/.test(s) || /^[$£€]?[\d\s.,:/%+-]+(am|pm|kg|g|ml|l|km|h|min)?$/i.test(s.trim()) || /\d{4}-\d{2}-\d{2}|^\d{1,2} \w{3,9}( \d{4})?$/.test(s.trim()) || /^(true|false|yes|no|done|planned|open|high|medium|low|paid|weekly|monthly|quarterly|yearly|annual(ly)?)$/i.test(s.trim()) || /@|\]\]|https?:|^\+?\d/.test(s);

/** One line of a note, longer: its task marks, dates and links stay as they were. */
function stretched(line, state) {
  if (/^\s*\|/.test(line)) {
    const cells = line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/);
    return `| ${cells.map((c, i) => (simple(c) ? c.trim() : state === i ? STATES[n(line) % STATES.length] : i > 0 && n(line + i) % 3 === 0 ? `${c.trim()} ${TAILS[n(line + i) % 5]}` : c.trim())).join(' | ')} |`;
  }
  const item = /^(\s*[-*+] (?:\[[ xX]\] )?)(.{12,}?)(( — | – | \(|, Waiting on | ✅ | 🆔 | ⛔ | 🔼 | 🔽 | ⏫ | 📅 | 🔁 | #|\s*\[\[).*)?$/u.exec(line);
  if (item && n(line) % 2 === 0) return `${item[1]}${item[2]}, ${TAILS[n(line) % 6]}${item[3] ?? ''}`;
  return line;
}

function lengthen(text) {
  const [, head = '', body = text] = /^(---\r?\n[\s\S]*?\r?\n---\r?\n)([\s\S]*)$/.exec(text) ?? [];
  let state = -1, inCode = false, ruled = false;
  return head + body.split('\n').map((line) => {
    if (/^\s*```/.test(line)) inCode = !inCode;
    if (inCode) return line;
    if (/^\s*\|/.test(line)) {
      if (!ruled) { ruled = true; state = line.trim().replace(/^\||\|$/g, '').split('|').findIndex((c) => /^\s*(status|state|health)\s*$/i.test(c)); return line; }
      return stretched(line, state);
    }
    ruled = false;
    return stretched(line, -1);
  }).join('\n');
}

const DECIDED = [
  'North Point this season: the gallery railing (from what the painting left over), the two stores, the jetty steps and the spare boat, all inside the £58K there is (the minutes say "85K"; put right as £58K by Dana on 4 Nov, 10:15 am). The railing (about £19K) is paid for by the trust. Its lights and the second ladder wait until 2030 unless a grant comes. (3:12)',
  'Harrow Bay was painted first, to use the £36K grant before it lapsed, and its steps wait until 2030. (4:05)',
  'New boats for Auchtermuchty, Moorhaven and St Ives were put off until 2030-2031. (7:20)',
  'Jura: Dana thought the old quay may close in 2029; if it closes, nothing is mended there first. Still to be asked, as the ferry timetable changed in May 2026. (2:47)',
  'Cape Wrath’s new engine was turned down for 2030 if the offer was only the same engine in another colour; if so, the old one runs until it stops (2032). (9:16)',
];
const PEOPLE = [['Dana Whitcombe-Okonkwo', 'Warden-in-chief, Trust for the Old Lights of the Northern Coast'], ['Viktor Halloran-Reyes', 'Treasurer'], ['Ayla Farouk-Montgomery', 'Boats and moorings, North Point and the outer islands'], ['Bartholomew Featherstonehaugh', 'Foreman at the forge'], ['Jo Li', ''], ['Maximiliana Oosterhuis-van der Berg', 'Grants and letters, the mainland and the islands']];
const SITES = [['North Point — 2 Stores and Steps', 'LTH 518302'], ['North Point — Gallery Railing', 'LTH 518303'], ['Harrow Bay', ''], ['Auchtermuchty and Moorhaven', 'LTH 518377'], ['Cape Wrath', ''], ['Jura (the old quay)', 'unknown']];
const NAMES = ['Island and Coastal Lighthouse Refit Programme (Kelson)', 'North Point Updates', 'Everything the Harbour Office Asked for and the Day It Was Promised by the Trust', 'Path Lamps, Stations 4 to 11', 'Volunteer Rota & Boat Licence Renewals (Skippers, Crew, Shore Hands)', 'Visitors’ book', 'Radio licence renewal 2027-2031 for every station north of Harrow Bay', 'Move of the shared drive to the new archive', 'Supercalifragilisticexpialidocious-Lighthouse-Lamp-Controller-Replacement', 'Fog horn'];

/** @param {string} dir a folder of notes  @param {string} [today] the day it is being read on, as 2026-12-10 */
export function messy(dir, today = new Date().toISOString().slice(0, 10)) {
  const day = (d) => { const t = new Date(`${today}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); };
  const said = (d) => new Date(`${day(d)}T12:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  for (const f of readdirSync(dir, { recursive: true }).map(String)) {
    if (!f.endsWith('.md') || /(^|[\\/])(\.|Templates[\\/])/.test(f)) continue;
    const at = path.join(dir, f);
    writeFileSync(at, lengthen(readFileSync(at, 'utf8')));
  }
  const w = (rel, text) => { const at = path.join(dir, ...rel.split('/')); mkdirSync(path.dirname(at), { recursive: true }); writeFileSync(at, text); };
  const main = NAMES[0];
  w(`Projects/${main}/${main}.md`, `---
type: project
status: active
health: at risk
owner: Dana Whitcombe-Okonkwo / Viktor Halloran-Reyes
started: ${day(-120)}
due: ${day(200)}
tags: [lighthouse-programme-2027-2031, trust-for-the-old-lights-of-the-coast, kelson]
---
# ${main}

## Summary

Railings, ladders, ropes and new paint for eleven stations over five summers, all from one forge (\`Kelson Maritime Forge and Chandlery Ltd\`). 2027 about \`£58k\` (North Point, Harrow Bay); 2028 about \`£134k\` (St Ives, the rest of Harrow Bay, the old quay on Jura); 2031 about \`£290k\` (Auchtermuchty, Moorhaven, new boats and the Cape Wrath engine).

## What's next

${Array.from({ length: 14 }, (_, i) => `- [${i % 5 === 4 ? 'x' : ' '}] ${said(-i)}${i % 3 ? '' : ' 15:00'}: ${['Bartholomew Featherstonehaugh (Kelson) said how long each takes (ropes 3-4 wks; railing 25-30 days to weld + 2-3 days by boat, ladders and bolts 4-5 wks, outer islands 6-7 wks; no crossing in a north wind, so any day after that is a guess); he will write up the tide readings and post them', 'No stamped grant form or word about the moorings from Kelson yet, and Ayla has not sent her tide readings for the autumn either', 'Ring Viktor', 'Chase `LTH-2026-0419` with [[Maximiliana Oosterhuis-van der Berg]], copy https://portal.example.com/requests/2026/12/LTH-2026-0419?view=all&sort=newest'][i % 4]}${i % 2 ? ` — ${PEOPLE[i % 6][0]}` : ''}${i % 4 === 0 ? ` — due ${day(i - 4)}` : ''}${i % 5 === 4 ? ` ✅ ${day(-i)}` : ''}`).join('\n')}

## Stations, and How Each One Stands (${said(0)})

| Station | Keeper | Work and Money | Its Status |
|---|---|---|---|
${SITES.map(([s, ref], i) => `| **${s}** ${ref && `(\`${ref}\`)`} | ${PEOPLE[i % 6][0]}${i % 2 ? ` / ${PEOPLE[(i + 1) % 6][0]}` : ''} | **P${i + 1}** ${i % 2 ? '(**Trust-paid**) — rope and pulley work, ' : '— v1.4 (6 Nov): '}\`£18,204.65\` per drawing (letters also show \`£18,204.66 / US$23,915.10\` vs \`US$31.5k\` set aside); deposit \`£3,640.93\` (20%, incl. \`£870\` survey). The spare boat and the second ladder were left out. | ${STATES[i % 4]} |`).join('\n')}

## Equipment

| Part | Maker | Model number | Rooms | Each | Status | Ordered | Arrives | Notes |
|---|---|---|---|---|---|---|---|---|
| Railing | Kelson | KLS-RAIL-2700x1160-G4-OUTDOOR-UK | 1 | £19,380.00 | ordered | ${day(-3)} | ${day(60)} | ${TAILS[3]} |
| Winch | Corrie | CR-WIN-450-MARINE-UK | 4 | £1,265.00 | on track | ${day(-3)} | ${day(44)} | |
| Pulley | | | 12 | £73.20 | ${STATES[1]} | | | from stock |

## People & Contacts

${PEOPLE.map(([p, r]) => `- **[[${p}]]** — ${r || 'no role written down'}, ${p.toLowerCase().replace(/[^a-z]+/g, '.')}@trust-for-the-old-lights-of-the-coast.example.com, +44 20 7946 0958`).join('\n')}

## Key Decisions

1. **Buy through one supplier.** ${DECIDED[0]}
   - Nested: ${TAILS[2]}
     - And again: ${TAILS[4]}
2. ${DECIDED[4]}

\`\`\`
ssh keeper@tide-gauge-03.north-point.lighthouse.example.com -p 2222 "systemctl restart tide-gauge.service && journalctl -u tide-gauge.service --since yesterday"
\`\`\`

## Documents & Vault Notes

- [[Lighthouse refit plan]] — ${TAILS[0]}
- https://files.example.com/shared/lighthouse-programme/2026/12/quotes/LTH-2026-0419-revision-7-final-signed.pdf
- \`\\\\boathouse01.old-lights-trust.example.com\\Programmes\\Lighthouse\\2026\\Quotes\\Final\\LTH-2026-0419 rev 7 (signed).pdf\`

## Key dates

| When | What | Status |
|---|---|---|
${[-20, -2, 9, 33, 60, 121].map((d, i) => `| ${said(d)} | ${['Boat booked with Kelson and a letter sent to the trust, the treasurer and the harbour office', 'Autumn tide readings', 'Deposit due (20%, `£3,640.93`), once the grant form is stamped', 'Scaffolding, North Point: ropes, boards, netting and an empty gallery', 'Railing leaves the forge', 'Open day'][i]} | ${d < 0 ? 'done' : 'planned'} |`).join('\n')}

## Decisions

${Array.from({ length: 20 }, (_, i) => `- ${said(-28 - i)}: ${DECIDED[i % 5]}`).join('\n')}

## Risks

${['High', 'High', 'Medium', 'Medium', 'Low'].map((l, i) => `- **${l}** — ${['The grant form is not stamped yet, so the deposit and every day after it move', TAILS[3], 'The gallery is `1850 mm` wide and the railing on the drawing is `2700 mm`', TAILS[0], 'North wind'][i]} (owner: ${PEOPLE[i][0]})`).join('\n')}

## Updates

${Array.from({ length: 7 }, (_, i) => `- ${day(-i * 6)}: ${[STATES[0], 'Quiet week.', TAILS[1], DECIDED[2]][i % 4]}`).join('\n')}
`);
  NAMES.slice(1).forEach((name, i) => w(`Projects/${name}/${name}.md`, `---
type: project
status: ${['active', 'waiting on the council; boat booked but not paid', 'planning', 'on hold', 'active'][i % 5]}
health: ${['on track', 'at risk', 'off track'][i % 3]}
owner: ${PEOPLE[i % 6][0]}
due: ${day(i * 13 - 20)}
---
# ${name}

## Summary

${i % 3 ? `${DECIDED[i % 5]} ${TAILS[i % 6]}` : ''}

## What's next

${Array.from({ length: (i * 3) % 8 }, (_, k) => `- [${k % 3 ? ' ' : 'x'}] ${k % 2 ? 'Ring' : 'Agree with'} ${PEOPLE[k % 6][0]} ${TAILS[(i + k) % 6]}${k % 2 ? ` — due ${day(k * 2 - 5)}` : ''}`).join('\n')}

## Risks

- **High** — ${TAILS[i % 6]} (owner: ${PEOPLE[(i + 2) % 6][0]})
`));
  PEOPLE.forEach(([p, role], i) => w(`People/${p}.md`, `---
type: person
role: ${role}
org: ${i % 2 ? 'Kelson Maritime Forge and Chandlery Ltd' : 'Trust for the Old Lights of the Northern Coast (the mainland, the skerries and the islands)'}
email: ${p.toLowerCase().replace(/[^a-z]+/g, '.')}@trust-for-the-old-lights-of-the-coast.example.com
---
# ${p}

${DECIDED[i % 5]}

- [ ] ${TAILS[i]}
- [ ] Ask about ${TAILS[(i + 1) % 6]}, Waiting on [[${p}]]
`));
  for (let i = 0; i < 9; i++) {
    const d = day(i * 4 - 24);
    const name = `${d} ${['Dana 1-2-1', 'Lighthouse Programme Tuesday walk with Kelson, the trust, the treasurer and the harbour office', 'North Point: gallery, stores, jetty steps and who pays for which'][i % 3]}`;
    w(`Meetings/${name}.md`, `---
type: meeting
date: ${d}
time: "${9 + (i % 7)}:30"
attendees: [${PEOPLE.slice(0, 2 + (i % 5)).map(([p]) => `"[[${p}]]"`).join(', ')}]
project: "[[${main}]]"
---
# ${name.slice(11)}

## Decisions

${DECIDED.map((x) => `- ${x}`).join('\n')}

## Actions

${TAILS.map((x, k) => `- [${k % 2 ? 'x' : ' '}] ${PEOPLE[k % 6][0]} to settle it ${x}${k % 3 ? '' : ` — due ${day(k + 1)}`}`).join('\n')}

## Notes

| Item | Who | Status | What was said |
|---|---|---|---|
| Gallery | ${PEOPLE[2][0]} | ${STATES[1]} | ${DECIDED[0]} |
| Jetty steps | ${PEOPLE[3][0]} | ${STATES[0]} | ${TAILS[1]} |
`);
  }
  w('Notes/Lighthouse refit plan.md', `# Lighthouse refit plan, version 7, as handed to Dana on Friday 13 November with the finished survey and the supplier’s own drawings

Part of [[${main}]]. ${TAILS[4]}

| Station | Keeper | Work and Money | Its Status | Next | Paid by | Year |
|---|---|---|---|---|---|---|
${SITES.map(([s], i) => `| **${s}** | ${PEOPLE[i][0]} | ${TAILS[1]} | ${STATES[i % 4]} | ${TAILS[i % 6]} | Works | 202${6 + (i % 4)} |`).join('\n')}

- [ ] ${TAILS[4]}
- [ ] ${TAILS[0]} 📅 ${day(3)}
- Averyveryverylongwordwithnowhereatalltobreakthatsomebodypastedinfromsomewhereelsewithoutlookingatwhatitwaswhentheydidit
`);
  for (let i = 0; i < 12; i++) w(`Projects/${main}/Files/LTH-2026-0${419 + i} North Point gallery drawing number ${i} (signed by the trust and the treasurer, forge copy) FINAL.txt`, 'A quote.\n');
  // Two papers whose names are the same until the very end.
  for (const how of ['Expedited', 'Saver']) w(`Projects/${main}/Files/DIRECT QUOTE_Harbourline Freight_1201_Worldwide ${how}.pdf`, 'Not really a PDF.\n');
  w('Inbox.md', `${(() => { try { return readFileSync(path.join(dir, 'Inbox.md'), 'utf8'); } catch { return ''; } })()}\n${TAILS.map((t) => `- ${t}`).join('\n')}\n- [ ] ${DECIDED[0]}\n`);

  // A day's note as people really fill one in: marks inside marks, a path with nowhere to break, and lines under a task
  // that begin wherever the space bar left them. It is read in half a page on Today (10.0.2).
  // (The app's day is this computer's, which is not always the one in London.)
  const here = new Date().toLocaleDateString('sv-SE');
  for (const d of new Set([day(0), here])) w(`Daily/${d}.md`, `The boat came back ~4:00 from **North Point (\`skiff-north-02\`), Harrow Bay (\`skiff-harrow-05\`)**, \`/mnt/boathouse\`, and a look at the tide table (\`05:52 AEST\`). The page before this one is in \`g:\\Lighthouse Drive\\Programme\\old pages\\${day(0)}-before-the-boat\\\`.

## What the Keeper Has to Settle Before the Tide Turns

- [x] **Mended \`${day(9)} 05:00 UTC\` bell rope tangle:** Untied Harrow Bay’s \`Ring twice at low water\` (\`bq7hw2zmt904s1pvxdj8nfra3\`)
      North Point keeps both its bells.
- [ ] **Ask about the \`£218.60\` for paint (${said(-9)})** when nobody ordered any (letter of ${said(-13)}) + find who took the tins (\`192.0.2.55\`).
- [ ] **Mooring fee letter (\`204418350076612\`):** Deadline **${said(1)}**

      hand back the outer buoy before **${said(4)}** if the harbour is silent, and tell \`skiff-north-02\`.
- [ ] **Find whose lamp was left on** (\`keeper.harrow@lighthouse.example.com\`, 40" window on the stairs, ${said(-1)} ~05:15).
   see **${main}** and \`LTH-2026-0419\`
- [ ] **Count the oil again** for **Lamp Saver**, **Tin Lantern**, **Fog Plus** to the last litre & see whether **Buoy Ultra** \`£64.35\` came ${said(-1)}.
	- the first *part* of it, **by hand**
- [ ] **Mend the \`3.2.0\` tide gauge** (reading \`f71c0a2\`, North & Harrow, https://files.example.com/shared/lighthouse-programme/2026/12/gauges/tide-gauge-3-2-0-stopped.txt)
- [ ] **Crane hire bill (\`QH-508213\`):** Deadline **${said(1)}** — hand back the outer buoy before **${said(4)}** if the harbour is silent.
- [ ] **Photograph of the gallery (\`LTH-2026-0420\`):** wanted by **~${said(7)}** — ring Dana (\`0400 000 000\`) and look for the North Point one (never by post, two were soaked on the way); then tell the trust.
- [x] **Put the bells in order:** untied three ropes (\`bq7hw2zmt904s1pvxdj8nfra4\`) — North Point keeps & rings all 5 of them.

> [!WARNING] The keeper has to say
> 1. **The chandler asked for \`£218.60\` (${said(-9)})** and nobody ordered paint: send the tins back.
> 2. **Mooring fee letter (\`204418350076612\`):** the deadline is **tomorrow (${said(1)})**.
`);
  // A project kept by a machine: section names with marks and server names in them, and its tasks under a heading of their own.
  w('Projects/Tide desk move.md', `---
type: project
status: active
health: at risk
phase: 3 gauges answering, 6 tables (bells sorted), 52 harbours, 9 charts drawn (${said(0)})
owner: Dana Whitcombe-Okonkwo
updated: "${day(0)}"
progress: 40
---
# Tide desk move

Moves the tide desk to Harrow Bay. Read by itself from \`skiff-north-02\` (\`~/tides/printed/board.md\`, \`gauges.json\`) at **${said(0)} (06:20)**.

## Newest readings from the gauges (${said(-6)}, by \`skiff-north-02\`)

- **\`GAUGE7\` (\`gauge7/READING.md\`):** Harrow Bay prints its **whole table** from it; fine to move once the cable is long enough.

## 1. Gauges (\`tide.example\`) — 3 answering

| Gauge | Number | State |
| --- | --- | --- |
| \`north-point-gauge\` | \`h2Zq8vRb5XnTc1Lw9\` | **MISSING** |
| \`harrow-bay-gauge\` | \`m6Ks3dYp0JfUe7Go4\` | live |

## 5. For the keeper and nobody else

- [ ] Stands in Viktor’s list of spare desks (${said(-7)}) as *"nobody has sat at it since spring"* — ask Viktor who has the key.
- [ ] Hang \`charts/tide-desk.png\` by the desk’s door (the hook is there, the picture isn’t).
- [x] Put the bells in order.
`);
}

if (process.argv[1]?.endsWith('messy-notes.mjs')) messy(process.argv[2], process.argv[3]);
