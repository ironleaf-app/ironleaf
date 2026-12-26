// Notes the way people really keep them, all made up: a status that is a whole paragraph, names that run over two lines,
// money and part numbers in code marks, addresses with nowhere to break, twenty decisions where the tidy ones have two.
// `messy(dir)` lengthens every note already in a folder of notes, then adds a programme of work, its people, its meetings
// and its files. For the window tests and for looking at a page by eye; not a test itself.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const TAILS = [
  'after the second survey found `6 rooms` instead of four and the landlord asked for drawings before anyone goes on site',
  '(order `LTH-2026-0419` approved, £41,360.75 of a £48,000 budget; the first 35% is payable before anything is made)',
  'which **Dana Whitcombe-Okonkwo** and the harbour office have to agree in writing first, see [[Lighthouse refit plan]]',
  'lead times: lamps 6-8 wks, control panels 50-60 days to make then 7-10 days by sea, brackets and cable from stock',
  'see https://files.example.com/shared/lighthouse-programme/2026/12/quotes/LTH-2026-0419-revision-7-final-signed.pdf',
  'confirmed by phone on 8 Dec, 2:40 pm; nobody has seen it in writing yet, so it stays here until the letter arrives',
];
const STATES = [
  '`LTH-2026-0419` approved and the order confirmed (`8 Dec`). Finance (`Viktor Halloran-Reyes`) cleared the first payment on 9 Dec, but no invoice has come yet; site preparation is booked for the week of 12 Jan and depends on it',
  'Still renting (`2400 × 2025 mm` against the `3600 × 2025 mm` quoted); no monthly figure or end date received yet and nobody owns the question. **Blocked** until the lease is signed',
  'Survey done, quote due 15 Jan',
  'On hold until 2028 unless money is found; the replacement was a change of maker with the same abilities, so what is there stays until it wears out',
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
  'North Point 2026 scope: the lamp room (from what is left of the works budget), the keeper’s rooms, both offices and the shared board within the £62K there is (the notes of the call say "26K"; put right as £62K by Dana on 12 Nov, 2:26 pm). The lamp (about £31K) is paid for by Works. Its heater and the second board move to 2028 unless money is found. (1:41)',
  'Harrow Bay’s 2026 work was put first to fit the £47K budget, with the rest left until 2028. (2:34)',
  'Auchtermuchty, Moorhaven and St Ives end-of-life replacements were put off to 2028-2029. (6:32)',
  'Jura: Dana raised a possible move in 2027 or 2028; if it moves, no work in 2027. To be confirmed, as the office moved in October 2026. (5:08)',
  'Cape Wrath replacements were doubted for 2028 if the offer was only a change of maker with the same abilities; otherwise keep to the end of its life (2029). (8:03)',
];
const PEOPLE = [['Dana Whitcombe-Okonkwo', 'Senior Regional Director, Coastal Property and Infrastructure Services'], ['Viktor Halloran-Reyes', 'Finance'], ['Ayla Farouk-Montgomery', 'Site and workplace manager, North Point and the outer islands'], ['Bartholomew Featherstonehaugh', 'Installer’s project manager'], ['Jo Li', ''], ['Maximiliana Oosterhuis-van der Berg', 'Head of procurement, Europe, Middle East and the islands']];
const SITES = [['North Point — 4 Keeper’s Rooms', 'LTH 224646'], ['North Point — Lamp Room', 'LTH 224647'], ['Harrow Bay', ''], ['Auchtermuchty and Moorhaven', 'LTH 224702'], ['Cape Wrath', ''], ['Jura (relocation)', 'unknown']];
const NAMES = ['Island and Coastal Lighthouse Refit Programme (Kelson)', 'North Point Updates', 'Lighthouse Programme Action Register and Timeline for the Harbour Office', 'Network Refresh, Sites 4 to 11', 'Keeper Onboarding & Offboarding Automation (Joiners, Movers, Leavers)', 'Visitor Wi-Fi', 'Radio licence renewal 2027-2031 for every station north of Harrow Bay', 'Move of the shared drive to the new archive', 'Supercalifragilisticexpialidocious-Lighthouse-Lamp-Controller-Replacement', 'Fog horn'];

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
tags: [lighthouse-programme-2026-2029, coastal-property-and-infrastructure, kelson]
---
# ${main}

## Summary

Lamps, boards, radios and keeper’s rooms for eleven stations over four years, bought through one supplier (\`Kelson Maritime Integrated Services Ltd\`). 2026 est. \`£103k\` (North Point, Harrow Bay); 2027 est. \`£212k\` (St Ives L15, balance of Harrow Bay, Jura relocation); 2029 est. \`£479k\` (Auchtermuchty, Moorhaven, Cape Wrath end-of-life refresh).

## What's next

${Array.from({ length: 14 }, (_, i) => `- [${i % 5 === 4 ? 'x' : ' '}] ${said(-i)}${i % 3 ? '' : ' 15:00'}: ${['Bartholomew Featherstonehaugh (Kelson) gave lead times (rooms 6-8 wks; lamp 50-60 days to make + 7-10 days by sea, controllers and brackets 6-8 wks, outer islands 8-10 wks; weeks 1-10 delivery, weeks after that unknown); promised to fill in the quarterly report file and send it', 'No proforma invoice or site-preparation reply from Kelson yet, and no filled quarterly report file received from Ayla yet', 'Ring Viktor', 'Chase `LTH-2026-0419` with [[Maximiliana Oosterhuis-van der Berg]], copy https://portal.example.com/requests/2026/12/LTH-2026-0419?view=all&sort=newest'][i % 4]}${i % 2 ? ` — ${PEOPLE[i % 6][0]}` : ''}${i % 4 === 0 ? ` — due ${day(i - 4)}` : ''}${i % 5 === 4 ? ` ✅ ${day(-i)}` : ''}`).join('\n')}

## Stations & Current Status by Site (${said(0)})

| Site | Owner | Scope / Budget | Current Status |
|---|---|---|---|
${SITES.map(([s, ref], i) => `| **${s}** ${ref && `(\`${ref}\`)`} | ${PEOPLE[i % 6][0]}${i % 2 ? ` / ${PEOPLE[(i + 1) % 6][0]}` : ''} | **P${i + 1}** ${i % 2 ? '(**Works-funded**) — split and duct work, ' : '— v3.0 (24 Nov): '}\`£59,495.41\` per schedule (notes also show \`£59,495.42 / US$77,784.30\` vs \`US$82.5k\` budget); prelims \`£21,078.76\` (35%, incl. \`£2,025\` design). Bring-your-own and table touch screens removed. | ${STATES[i % 4]} |`).join('\n')}

## Equipment

| Part | Maker | Model number | Rooms | Each | Status | Ordered | Arrives | Notes |
|---|---|---|---|---|---|---|---|---|
| Lamp | Kelson | KLS-LED-3600x2025-P1.8-INDOOR-EU | 1 | £31,240.00 | ordered | ${day(-3)} | ${day(60)} | ${TAILS[3]} |
| Controller | Barco | BC-CSE-200-PLUS-EU | 4 | £1,120.00 | on track | ${day(-3)} | ${day(44)} | |
| Bracket | | | 12 | £84.50 | ${STATES[1]} | | | from stock |

## People & Contacts

${PEOPLE.map(([p, r]) => `- **[[${p}]]** — ${r || 'no role written down'}, ${p.toLowerCase().replace(/[^a-z]+/g, '.')}@coastal-property-and-infrastructure.example.com, +44 20 7946 0958`).join('\n')}

## Key Decisions

1. **Buy through one supplier.** ${DECIDED[0]}
   - Nested: ${TAILS[2]}
     - And again: ${TAILS[4]}
2. ${DECIDED[4]}

\`\`\`
ssh keeper@lamp-controller-01.north-point.lighthouse.example.com -p 2222 "systemctl restart lamp-controller.service && journalctl -u lamp-controller.service --since today"
\`\`\`

## Documents & Vault Notes

- [[Lighthouse refit plan]] — ${TAILS[0]}
- https://files.example.com/shared/lighthouse-programme/2026/12/quotes/LTH-2026-0419-revision-7-final-signed.pdf
- \`\\\\fileserver01.coastal-property.example.com\\Programmes\\Lighthouse\\2026\\Quotes\\Final\\LTH-2026-0419 rev 7 (signed).pdf\`

## Key dates

| When | What | Status |
|---|---|---|
${[-20, -2, 9, 33, 60, 121].map((d, i) => `| ${said(d)} | ${['Order confirmed with Kelson and copied to Works, Finance and the harbour office', 'Quarterly report', 'First payment due (35%, `£21,078.76`), depends on the proforma invoice', 'Site preparation, North Point: power, data, brackets and a cleared lamp room', 'Lamp leaves the factory', 'Handover'][i]} | ${d < 0 ? 'done' : 'planned'} |`).join('\n')}

## Decisions

${Array.from({ length: 20 }, (_, i) => `- ${said(-28 - i)}: ${DECIDED[i % 5]}`).join('\n')}

## Risks

${['High', 'High', 'Medium', 'Medium', 'Low'].map((l, i) => `- **${l}** — ${['No proforma invoice yet, so the first payment and every date after it move', TAILS[3], 'The lamp room is `2400 mm` wide and the lamp quoted is `3600 mm`', TAILS[0], 'Exchange rate'][i]} (owner: ${PEOPLE[i][0]})`).join('\n')}

## Updates

${Array.from({ length: 7 }, (_, i) => `- ${day(-i * 6)}: ${[STATES[0], 'Quiet week.', TAILS[1], DECIDED[2]][i % 4]}`).join('\n')}
`);
  NAMES.slice(1).forEach((name, i) => w(`Projects/${name}/${name}.md`, `---
type: project
status: ${['active', 'waiting on finance; order confirmed but not paid', 'planning', 'on hold', 'active'][i % 5]}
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
org: ${i % 2 ? 'Kelson Maritime Integrated Services Ltd' : 'Coastal Property and Infrastructure Services (Europe, Middle East and the islands)'}
email: ${p.toLowerCase().replace(/[^a-z]+/g, '.')}@coastal-property-and-infrastructure.example.com
---
# ${p}

${DECIDED[i % 5]}

- [ ] ${TAILS[i]}
- [ ] Ask about ${TAILS[(i + 1) % 6]}, Waiting on [[${p}]]
`));
  for (let i = 0; i < 9; i++) {
    const d = day(i * 4 - 24);
    const name = `${d} ${['Dana 1-2-1', 'Lighthouse Programme fortnightly review with Kelson, Works, Finance and the harbour office', 'North Point: lamp room, keeper’s rooms and who pays for which'][i % 3]}`;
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
| Lamp room | ${PEOPLE[2][0]} | ${STATES[1]} | ${DECIDED[0]} |
| Keeper’s rooms | ${PEOPLE[3][0]} | ${STATES[0]} | ${TAILS[1]} |
`);
  }
  w('Notes/Lighthouse refit plan.md', `# Lighthouse refit plan, version 7, as handed to Dana on Friday 13 November with the finished survey and the supplier’s own drawings

Part of [[${main}]]. ${TAILS[4]}

| Site | Owner | Scope / Budget | Current Status | Next | Paid by | Year |
|---|---|---|---|---|---|---|
${SITES.map(([s], i) => `| **${s}** | ${PEOPLE[i][0]} | ${TAILS[1]} | ${STATES[i % 4]} | ${TAILS[i % 6]} | Works | 202${6 + (i % 4)} |`).join('\n')}

- [ ] ${TAILS[4]}
- [ ] ${TAILS[0]} 📅 ${day(3)}
- Averyveryverylongwordwithnowhereatalltobreakthatsomebodypastedinfromsomewhereelsewithoutlookingatwhatitwaswhentheydidit
`);
  for (let i = 0; i < 12; i++) w(`Projects/${main}/Files/LTH-2026-0${419 + i} North Point lamp room quote revision ${i} (signed by Works and Finance, supplier copy) FINAL.txt`, 'A quote.\n');
  w('Inbox.md', `${(() => { try { return readFileSync(path.join(dir, 'Inbox.md'), 'utf8'); } catch { return ''; } })()}\n${TAILS.map((t) => `- ${t}`).join('\n')}\n- [ ] ${DECIDED[0]}\n`);
}

if (process.argv[1]?.endsWith('messy-notes.mjs')) messy(process.argv[2], process.argv[3]);
