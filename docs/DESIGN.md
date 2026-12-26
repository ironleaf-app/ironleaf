# Ironleaf's design system

One way to draw everything in Ironleaf, for people and coding agents ([AGENTS.md](../AGENTS.md)). If a page needs
something that isn't here, add it here and to the kit first, then use it. Never style round the system.

The picture: **notes are sheets of paper lying on a desk.** Ink on paper, ruled lines, names in a book's type, and what
a page knows **drawn on it** the way a good ledger or an old engineering drawing does it: figures in the same ink, that
can be read at a glance and pressed. No ribbons, banners or floating boxes. The bar: it looks considered at 1000, 1440
and 2560 px, light and dark, works from the keyboard alone, and nobody has to read a list to find out how things are
going.

Everything lives in `src/renderer/src/desk/`: tokens in `css/tokens.css`, parts in `kit/parts.tsx` with
`css/kit.css`, one file per page in `sheets/`.

## 1. The frame

| Part | What it is |
|---|---|
| **Contents** | The left column, like a book's contents page. Where you go. Under 1060 px it folds away and opens over the desk. |
| **Sheets** | A page is a sheet. A link opens the next sheet beside it; when they no longer fit, the earlier ones fold to a spine you can read. |
| **Nearby** | Spare desk beside a sheet: what a note is linked to, the row under the pointer in a list, what changed lately. A page of words never stretches to fill a wide window. |
| **The line** | One line at the foot to write, find or ask. It says what Enter will do before you press it. |

On a wide desk the spare room holds something useful, never blank paper. A page on its own sits in the middle. A list
has the note under the pointer beside it, then what that note is linked to. A pack's page stands two abreast, with what
changed lately beside it. The Index runs in as many columns as fit. A look at a note is read at up to 640 px: past that
the list takes the room, or what lies near that note stands there as well. A search that finds nothing keeps the page
as wide as it was.

`desk/lay.ts` decides widths. Each kind of sheet has a room (`min`, `ideal`, `max`): under its `min` a sheet folds
rather than squashing. Inside a sheet use **container queries** (`@container sheet (width >= 900px)`), never media
queries. A `Ledger` shows its columns from three widths of sheet: `m` 720, `l` 920, `xl` 1120. A small chart inside a
number of a `Tally` is left out under 880, where the number and its words need the room.

**Nearby shows the thing itself.** Beside a list stands what the row under the pointer is: a project's pace and who has
what, a person and what each of you owes, a meeting and what was agreed. `desk/looks.tsx` says which kind of row shows
what; a new kind of page adds its own there. It is there to act on, so a tick, a day and a state can be changed in it.

**Always in reach**, on every page and at every width: `Ask AI`, `Design` and `Look` in the contents, and `Ask AI` at the
end of the line. A note, a project and a pack carry `Ask AI` and `Design` in words at the top (`kit/doors.tsx`), and a
note has its first three questions on a slip beside it. Never put any of them behind a drawing alone, or only in a menu.

## 2. Three voices

| Voice | Token | For |
|---|---|---|
| Names | `--head` Besley | titles, names of things, words you press |
| Prose | `--prose` Source Serif | anything read as a sentence, and what you write |
| Facts | `--fact` iA Quattro | dates, counts, places, labels, table heads. `--mono` is for code only |

These are the house letters; a look may set others (part 5). Eight sizes, `--f-0` 12 to `--f-7` 38. Body prose is `--f-3`, facts `--f-1`, a page's name `--f-7`, a part's name
`--f-4`. Hierarchy comes from the voice and the size, not from boxes, bold everywhere, capitals or colour.

## 3. Space

Eight steps: `--s-0` 2, `--s-1` 4, `--s-2` 8, `--s-3` 12, `--s-4` 18, `--s-5` 28, `--s-6` 44, `--s-7` 72.

- **Nothing cramped.** A line of a list is at least `--row` (44 px) tall. Parts stand `--s-6` apart, things inside a
  part `--s-3` or `--s-4`. When a column doesn't fit, it moves under the name if it is words, and folds away if it is a
  figure or a number the page says elsewhere; it is never squeezed.
- **Nothing empty for its own sake.** A page of things (projects, tasks, people) uses the whole width of its sheet, its
  facts in columns that line up. Two columns of a spread (`d-spread`) on a wide sheet, one on a narrow one. Wide blank
  margins either side of a list are as wrong as a squeezed one.
- Prose stays under about 70 characters a line.
- **Nothing cut off with dots.** Wrap it. If it must stop somewhere, `max-height: 2lh; overflow: hidden`, and
  `desk/whole.ts` shows all of it while the pointer is on it.

## 4. Colour

Paper and ink carry the page. Colour is a word with a meaning:

| Token | Means |
|---|---|
| `--ink`, `--ink-2`, `--ink-3`, `--ink-4` | said, said quietly, a fact, barely there (never words that matter) |
| `--leaf`, `--wash` | you can press it; you are here; it is chosen |
| `--red` | late, wrong, or gone for good |
| `--amber` | soon, or needs a look |
| `--pencil` | the assistant wrote it and you haven't kept it yet |
| `--hi-*` | your own highlighter |

No gradients, glows, tinted panels, coloured pills, or icons in coloured circles. In a figure (part 7) a colour comes
with a shape or a word, never alone. A shadow means "this lies on top":
sheets `--lift`, slips and menus `--lift-2`, a card on the desk `--lift-0`. Corners are `--r-1`, `--r-2` and `--r-3`
(2, 3 and 4 px in the house look).

## 5. Looks

A look is the same window in other clothes. `shared/looks.ts` holds the twelve that come with Ironleaf and everything a
person can change: paper, desk, ink and the colour to press, by day and after dark; the letters; the corners; the room
around things; the desk's cloth; and whether sheets are lifted or flat. A person's own look is one of those with their
changes, and it travels as a small file.

- **Four colours in, forty out.** `lookColours` works out every token from the four. Words are moved until they read at
  least 4.5 to 1, late stays red and never close to the colour you press, and a sheet always shows where it ends.
- **What lies on the desk has inks of its own** (`--desk-ink`, `--desk-rule`, `--desk-leaf` and the rest), because a desk
  may be dark by day. Anything drawn straight on the desk uses those, never `--ink`.
- **Say nothing about a look in a page.** No page asks which one is worn. If something only works in the house look, it
  has a raw colour, font, corner or space in it: use the token.
- **Pictures and pages that leave the window** (a design, a PDF, a printed page) keep their own colours, not the look's.
- To add one: give it a name, one line, four colours by day and night, and `tests/looks.test.mjs` says what doesn't read.

## 6. The parts

All from `desk/kit/parts.tsx`. There is one of each.

| Part | Use |
|---|---|
| `SheetPage` | every page: `title`, `lede` (one sentence of what matters), `acts` (one main button, two others at most), `tools` (small drawings in the head), `menu` (everything else), `room` `'wide'` for anything with columns or figures, `'narrow'` for settings and words |
| `Part` | a part of a page: its name over a rule, a count, what can be done to all of it |
| `Ledger`, `Cell` | a list whose facts stand in columns, with headings that put it in order. `cols` says how wide each is and from what width of sheet it shows; below that its fact goes under the name (`data-below`) |
| `Rows`, `Row` | every other list. `name`, `say` (prose), `facts` (where, whose), `aside` (when or how much), `tick`, `lead`, `menu`, `onNear` (shows it in Nearby), `acts` (buttons that show under the pointer or the keys; with `always`, all the time, for a list that is there for its buttons) |
| `useMore` | a long list draws 60 rows and the rest as you reach them |
| `Btn` | words you press. `main` once a page, `quiet` for most, `danger` and `danger-main` for what can't be undone |
| `Tool` | a drawing you press; its name is always given |
| `Pick`, `PickOne` | a choice that opens a menu; one of a few in a row |
| `Find` | a box that narrows what is below it |
| `Field`, `.d-box`, `.d-form` | forms |
| `Tick`, `Switch`, `Meter`, `Key` | done or not; on or off; how far along; a key |
| `.d-table`, `.d-board`, `.d-week`, `.d-state` | a ruled table; lanes of tickets; seven days; a state in words with a small square |
| `None`, `Wait` | nothing here yet, with the one thing to do about it as its `main` button; ruled lines while it loads |
| `Slip` | a question on a slip of paper (the platform's own dialog). Its words go in `.d-slip-in`, and its buttons last, in `.d-slip-acts`: `quiet` Cancel, then the `main` one. A long slip scrolls under them |

## 7. Drawn figures

Words say what matters; a figure shows how things are going before a word is read. All of them are in
`desk/kit/figures.tsx` with `css/figures.css`, and the sums behind them in `shared/pace.ts`. There is one of each.

**What the ink means**, the same in every figure:

- **Solid is done. A hatch is what should be done by now and isn't. An outline is still to come.** A small mark across a
  bar or a ring is where it should be today.
- `--leaf` is done, going well, or today; `--amber` at risk; `--red` late; ink is everything else. A state has a shape of
  its own as well (`Shape`), so it reads without the colour.
- **Never more than is known.** No per cent where there are no tasks. No weeks drawn before the first day anything was
  written down. No "at this pace" from fewer than three finished tasks. A figure with nothing to say isn't drawn.
- **A figure is a way in.** Press part of it and the page shows just that part; press it again for all of it. Where the
  thing can be changed (how far along, a day, who has it), it is changed on the figure: dragged, or with the arrow keys.
- Every figure says itself in words too (`name`), for a screen reader and for the pointer.
- **A colour that sorts things has a key.** On the Map a colour is an area of life or a kind of note, always named in
  the list beside it. Red is never one of them: it stays for what is late.

| Figure | Says |
|---|---|
| `Tally` | the two to six numbers a page is about, ruled like the foot of a ledger, under the title. Each narrows the page |
| `Ring`, `Run` | how far along, and where it should be by now: round in a row, long on a page. `Run` with `onSet` is dragged; with `was` the part a change would add is hatched, until it is kept |
| `State` | how something stands, by shape and word. Press it to change it |
| `Legs` | the stages something goes through: those behind it filled, the one it is in outlined and part filled, the rest to come. Press one to read it, or to move there |
| `Bricks` | a count of small things, one mark each: done, late, still to do. Beside a name, never on its own |
| `Weeks`, `EachDay` | how much each week, or each day, this one last: small, beside the number it belongs to |
| `Squares` | a run of days, a square each: kept or missed |
| `Days` | the next fortnight: a brick for each task, the late in a pile at the left. Press a day, or drop a task on it |
| `Hours` | one day as a ruler: what is on, what is free, and now |
| `Dates` | the days that matter on one line, from its start to its end. Where they crowd, those nearest today are named and the rest are marks |
| `Climb` | what is done over time, when it is due, and where this pace leads |
| `Load`, `Shares` | who has how much. In `Shares` every task is a brick that can be handed on: late, this week, later |
| `Split` | one whole shared between a few, each name under its own piece |
| `Shelf` | what a list is made of, the biggest first. Press one to see just that |
| `Beat`, `Rhythm` | how often, week by week; each time on its own day, and when the next would be |
| `Turns` | the turns of something that comes round, and what came of each |
| `Steps` | how far through a few set steps, or 4 out of 5 |
| `Stood` | how something stood each time it was asked |
| `Life`, `WholeLife` | what runs for a time, from its first day to its last: a contract, a warranty, a licence |
| `Trail` | a measure's last days or weeks, as a line beside its name |
| `Who`, `Whos` | a person's initials; the first few of several, and how many more |
| `Leaf` | a day, as a leaf off a calendar: what stands before a meeting or anything else with one day |
| `Bars`, `Curve`, `Lines` | money by month; a measure over time; the biggest to the smallest |

**No page is only words.** Where Ironleaf already knows how something is going (how much is done, what is late, who has
it, what it costs, how long it has left), the page draws it. A list of names under a sentence isn't finished: it leaves
the reader to work out what the app knows. Before a figure or a fact is taken off a page, say where else it can be seen.

**Every place works the same way**, from the top:

1. Its name, one sentence, and one main button.
2. Its `Tally`.
3. Its figure, where it has one of its own: Today its hours, Tasks its fortnight, House what is due along a line.
4. The bar: `Find`, how it is grouped, and at the right end `Ways` to see it (List, Board, Cards, Table, Month, Over
   time). The way last chosen is remembered.
5. The things themselves. In a list, facts stand in columns, headings put it in order, and a fact is changed where it
   stands: tick the next step, press the state, press the day.
6. The keys that work there, in one line at the foot.

## 8. Patterns

- **Say it and draw it.** The `lede` says the one thing that matters in a sentence; the figures show the rest. A number
  is said once in words and once drawn, never three times.
- **Counts agree.** A count is always what you see when you press it.
- **A board keeps its lanes.** A lane is never cut off or squeezed: one with nothing in it folds to its name, and opens
  when something is dragged over it.
- **One main action.** The rest is in the menu, the row's menu (also on right click and the Menu key), or the line.
- **Lists show the next thing beside them.** Give rows `onNear` with `setGlance(tab.id, { path, line })`.
- **Change it where it stands.** Edit a name or a date in place before opening a dialog. A dialog is for a question
  that has to be answered first.
- **Undo, don't ask.** Do it and offer Undo. Ask first only when it can't be undone.
- **Pencil.** Whatever the assistant writes is in `--pencil` and the facts voice (`.d-pencil`) with Keep and Rub out
  beside it, until it is kept. Then it is ink like any other words.
- **One job, one Keep.** Where the assistant does a whole job, everything it would change waits together under one bar
  that stays in sight: how much of each, Rub it out, Keep it all. Each change is a line with a tick to leave it out, what
  it was and what it becomes (pressed to change it), and the words it rests on with the time they were said. Nothing is
  written anywhere until Keep, one Undo takes all of it back, and nothing is ever sent. A meeting is the first
  (`sheets/meeting/After.tsx`).
- **Tick marks.** `[ ]` is an empty box, `[x]` a ticked one, `[/]` half filled, `[-]` a dash. Any other mark is drawn as
  itself.
- **What a note is joined to** is one list at its foot: what is above and below it, what links here, what names it
  without a link, and what is on the same subject.
- **Motion** says where something came from: a sheet slides in, a slip lands. `transform` and `opacity` only,
  `--fast` or `--slow`, and none of it under `prefers-reduced-motion`.

## 9. Words

- Plain Australian English, sentence case, short. Say what happens: "Move to Recently deleted", not "Delete item?".
- Call a thing by its name: a day is "Thursday 24 December", never `2026-12-24`; "2 days late", not "overdue".
- No full stop on a button. No exclamation marks. No "please", "successfully", "oops".
- Facts stand apart by space, not by dots, bars or dashes between them.
- One name for each thing, everywhere: Recently deleted (and the button Delete), Bookmark, Tidy up, Earlier versions,
  Backup and sync, the contents (the list on the left), Open beside, suppliers. A note opens for Writing, Reading or
  Source. A task is To do, Doing or Done.
- A folder inside another reads "Work / Clients". A page never repeats its own name in its lists.
- An error says what happened and what to do next, in the place it happened.

## 10. Keyboard and screen readers

- Everything works without a mouse. Lists walk with the arrows (`Rows` does it), Escape closes or clears, `/` goes to
  the page's find box.
- `Ctrl+K` is the line: write, find or ask, every command, every setting by its name, and every part of every page by the
  words people have for it (`desk/line/parts.ts`: a new part of a page goes in there). Over a chat plain words are
  asked; `Ctrl+O` still opens what they name.
- Real elements: `button`, `a`, `label`, `table`, `dialog`. One `h1` a page (`SheetPage` draws it).
- Focus is always visible, and goes somewhere sensible when what had it goes away.
- Ink on paper is at least 4.5 to 1; `--ink-4` is for marks, not words.

## 11. Before it counts as done

1. No raw colours, font names or shadows outside `css/tokens.css`; sizes and space from the scales.
2. Seen at 1000 light, 1440 light and 2560 dark, with real-looking notes, nothing off the page or cut off, and in
   Library (a dark desk by day), Blueprint and Manuscript as well as the house look.
3. Used once with the keyboard alone, including the menus.
4. Empty, loading, many (200 rows) and long names all looked at.
5. `npm run typecheck` and `npm run test:fast` pass. The counts in `tests/ui-ratchet.json` only go down.
