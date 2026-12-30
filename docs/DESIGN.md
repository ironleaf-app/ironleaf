# Ironleaf's design system

One way to draw everything in Ironleaf, for people and coding agents ([AGENTS.md](../AGENTS.md)). If a page needs
something that isn't here, add it here and to the kit first, then use it. Never style round the system.

The picture: **notes are sheets of paper lying on a desk.** Ink on paper, ruled lines, names in a book's type, and what
a page knows **drawn on it** the way a good ledger or an old engineering drawing does it: figures in the same ink, that
can be read at a glance and pressed. No banners or boxes that come uninvited. The bar: it looks considered at 1000, 1440
and 2560 px, light and dark, works from the keyboard alone, and nobody has to read a list to find out how things are
going.

Everything lives in `src/renderer/src/desk/`: tokens in `css/tokens.css`, parts in `kit/parts.tsx` with
`css/kit.css`, one file per page in `sheets/`.

## 1. The frame

| Part | What it is |
|---|---|
| **Contents** | The left column, like a book's contents page. Where you go. Under 1060 px it folds away and opens over the desk. |
| **Sheets** | A page is a sheet, and the one in front leads: it has the desk to itself. A link opens the next sheet over it, and the one it came from folds to a spine you can read. Two lie side by side when somebody asks for two. |
| **Beside a page** | One column, and only where there is room: what a note is linked to, the row under the pointer in a list, what changed lately. It can be put away, and comes back with one press. |
| **The line** | One line at the foot to write, find or ask. It says what Enter will do before you press it. |

**The page leads.** Nothing on the desk is ever as big as the page you are on, whatever the page and whatever the
window. In `desk/lay.ts`, held to it by `tests/desk-lay.test.mjs`:

- On its own, a page has all the desk but one column. That column is at most 27% of it and 380 px (600 for a note being
  read there), and is not there at all on a desk too small for both.
- Two sheets lie open together only when it was asked for (Ctrl and a press, "Open beside", Ask AI about a note). Each has
  half, or as near to it as what each needs allows. Never three, never a sheet and a column, and never two rows of a
  notebook's tabs.
- Pushed out (`desk/push.ts`), a page has all of it, whatever it is: no column beside it, and its words run the whole way
  across. A page that can gain by it has the button at its top.
- Every page has the same frame, so going from one to the next moves nothing. How wide its words run is the page's own
  affair: `--measure` for prose, `.d-page` for lists.

**No strips.** Words are never set a few letters to a line. A row puts what stands at its end under its words before it
squeezes them; a table shows each row as a thing with its facts under its name; a list folds its columns away. The check in
`tests/desk-lint.mjs` ("squeezed") reads every page at three widths for it. A link inside a sentence is a `Word`, not a
button: a button is a box, and leaves the full stop after it on a line of its own ("stray mark").

Each kind of sheet has a room (`min`, `ideal`): under its `min` a sheet folds rather than squashing. Inside a sheet use
**container queries** (`@container sheet (width >= 900px)`), never media queries. A `Ledger` shows its columns from three
widths of its own column: `m` 800, `l` 1000, `xl` 1300. A small chart inside a number of a `Tally` is left out under 880, where the
number and its words need the room.

**What is beside it is the thing itself.** Beside a list stands what the row under the pointer is: a project's pace and who has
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

A look is the same window in other clothes. `shared/looks.ts` holds the twenty-eight that come with Ironleaf and everything a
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
| `Dates` | the days that matter on one line, from its start to its end. Where they crowd, those nearest today are named and the rest are marks. Where somebody's record speaks for a day it says how sure it is, in a word and in its mark: solid is sure, hatched likely, dotted doubtful |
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


### New in 10.3

- **A drawing in a note** (`parts/figure/`, `.x-fig`): a `figure` block or a table shown as one of the drawings in
  `src/shared/figure`. It is drawn in the look's own ink and faces, its name stands over it in the head face, and its two
  tools (another way to show it, its words) come when it is pointed at or has the keys. What a drawing can't hold is said
  under it, never dropped.
- **A page of parts** (`sheets/arrange/`): each part of a note is a card with its name and its first words. A card is
  moved by its heading, or with Alt and an arrow; where it would land is a 2 px leaf line. The count of lines stands beside
  the button that keeps it.
- **Pages beside their choices** (`sheets/design/`): the finished pages lead and the one side column holds the choices,
  under three names: what's on it, how it looks, its words. The buttons that save stay at its foot.
- **What is on a designed page never comes from this file.** Pages made in Design have their own system, in
  `src/shared/press`: kinds, styles, a measured grid, and a check that nothing is cut off or too small. A style is one entry in
  `styles.ts`; `tests/press-sweep.test.mjs` tries every kind of page in every one.
- **Looks with ruled paper** (`src/shared/looks.ts`, `src/shared/look-covers.ts`): squares, dots or lines lie on the desk and never under a page's words.

### New in 10

- **A scale of stops** (`parts/lean/scale.tsx`): a hairline with a tick and its name at each stop, filled in leaf up to a small upright hand. It stands anywhere between the stops when dragged; a press on a name goes to it. It is a slider: a stop at a time with the arrows, the ends with Home and End.
- **A resting mark** (`x-lean-mark`): where something is folded away, how much, in the small fact voice on `--sheet-3`: "+3" inside a paragraph, "4 sentences and 1 job" after one. A press opens just that and the mark says "Fold".
- **A word that knows more than it says** has the finest dotted line (`x-days-word`), and says it on rest, on the caret, or on the keys. Words have a dotted line only for this; the one other thing that has it is a number that works.
- **Ink and pencil on a plan** (`parts/trial/Drawing.tsx`): the real thing is solid; pushed in pencil, it shrinks to a thin line where it was, and a hatched outline stands where it would be, with how far beside it in words. The same three drawings (solid, thin, hatched) are used for money and for a person's days.
- **Better and worse** are a shape and a word (a round for better, a square for worse), then a colour that agrees. A figure that changed is written old → new, the old one struck out.
- **Dragging always has another way**: arrows a day, Shift a week, Alt for the end, or press the row and type the days. What is pressed is at least 26 px, however thin what is drawn.
- **A strip over a sheet** (`x-trial-strip`): what you were about to do, and what changed since. It stands above any kind of sheet and goes when it is done with.
- **Tabs in a note** are names on a hairline, the open one in the leaf colour with a 2 px line under it: the same as the parts of a page. Never boxes. Its tools show when the row is pointed at or has the keys.
- **A thing that comes from outside waits as its words**: what it says as a small list, one line saying what it is waiting for, and the two things to press. Never a grey box where it would have been.
- **An answer over a table** is one row of tools and one line of figures above it. A column that is asked about has its name in the leaf colour, underlined. What is only for looking at says so: "only to look at".
- **A place to fill in** (`x-send-ask`) is a dashed line under its words in `--ink-3`. With the cursor in it, a row of seven plain buttons under it chooses what it asks for.
- **Pencil from a file** is the same pencil as any other suggestion (`cm-nv-sg-*`), with Keep and Rub out beside it. "Use this" is said in place of Keep where the note says something else by now, and the old words are struck beside it. A table is drawn whole, so its answers stand under it, a row each.
- **The page that is sent** has its own small stylesheet (`src/shared/send-look.ts`), made from the app's tokens. It is the one place media queries are right: it is a page in somebody's browser and not a sheet. Its fonts travel inside it, only the parts of them the note uses scripts for. The page is 820 wide, or 1240 when a table has more than five columns; with no room for a table it is told a row at a time, each cell under its column's name.
- **A bar that takes the place of another.** While a pen is out its bar stands exactly where the tools for writing were, as tall as they
  were, so the words don't move.
- **Ink is lighter by night, and by day's colours on a picture.** Ink on a photo or a page of a PDF keeps the inks of the day, because the
  picture does.
- **Ruled paper sits under the words.** Rules are drawn from the measured line the letters stand on, never from a repeating background, and
  every line of words takes a whole number of rules.
- **A scale of days** (`parts/story/Scale.tsx`): one bar for each day, as high as the square root of what was written; days to come are the pale ones; a leaf line with the day on it is the hand. It is a slider: a day with the arrows, a week with Page Up and Page Down, the ends with Home and End. What is above it stays the same height as it is dragged.
- **A band down the left of a note** (`x-story-mark`): who wrote a line is a line style as well as a colour (whole, double, dashed, dotted, hairline), so it reads without the colour, and an older line is paler.

A **number that works** (`x-sums-n`):

- A number you set has a fine dotted line under it, an answer a solid one, in `--ink-4`; the leaf green only while the pointer or the keys are on it. Nothing else marks it, so a page full of them still reads as a page.
- It is pulled sideways (`ew-resize`). What follows from it is tinted `--wash` and says its change beside it ("+$1,200") in the fact face, after, over or under the number, wherever no words are; with no free place there is only the tint. It goes after a second and a half.
- Trouble is said once, in words, small and red, at the first number it stops. The number keeps its last answer.
- A page being read says what is being tried in a strip over the top of the page, with "Put it back" and "Keep this". The strip never moves the page.
- A slip opened from something in a page follows it as the page scrolls, and closes when it is out of sight.

## 9. Writing

A note is written on the sheet itself. What it needs is where someone who has used a word processor would look for it.

- **Tools stand along the top of the note**, in one line that never moves the words. What doesn't fit goes under More,
  a group at a time. A person can take tools off, or the whole bar. No other page has one.
- **A tool shows what is true where the cursor is**: the size, the font, bold pressed in.
- **Every tool has more than one way in**: the bar, a right click, `/`, Ctrl+K in plain words, and a key where most
  programs have one. They run the same command.
- **Markdown's marks stay out of sight** until the cursor is on them. Settings can keep them in sight.
- **A thing on the page carries its own tools.** A table's grips and a picture's bar show while the pointer or the cursor
  is on it, and never cover the words above.
- **Drag it, or do it from the keys.** Whatever can be dragged (a column's edge, a row, a picture's corner, a line) can
  also be done from a menu.
- **What is written goes by [FORMAT.md](FORMAT.md)**, and nowhere else decides it. A new look needs a place there, a way
  to be read on paper, in Word, on a website, on the phone and in a shared link, and nothing lost in another app.
- **The page on paper** (`Pages`) is the same note, drawn the size it prints.

## 10. With the AI off

One switch hides all of it. Then no page, menu, command, key or sentence mentions it, and no gap is left where it was. A
command that needs the AI says `ai: true`, a page asks `useAi()`, and `tests/no-ai.test.mjs` holds both.

## 11. Words

- Plain Australian English, sentence case, short. Say what happens: "Move to Recently deleted", not "Delete item?".
- Call a thing by its name: a day is "Thursday 24 December", never `2026-12-24`; "2 days late", not "overdue".
- No full stop on a button. No exclamation marks. No "please", "successfully", "oops".
- Facts stand apart by space, not by dots, bars or dashes between them.
- One name for each thing, everywhere: Recently deleted (and the button Delete), Bookmark, Tidy up, Earlier versions,
  Backup and sync, the contents (the list on the left), Open beside, suppliers. A note opens for Writing, Reading or
  Source. A task is To do, Doing or Done.
- A folder inside another reads "Work / Clients". A page never repeats its own name in its lists.
- An error says what happened and what to do next, in the place it happened.

## 12. Keyboard and screen readers

- Everything works without a mouse. Lists walk with the arrows (`Rows` does it), Escape closes or clears, `/` goes to
  the page's find box.
- `Ctrl+K` is the line: write, find or ask, every command, every setting by its name, and every part of every page by the
  words people have for it (`desk/line/parts.ts`: a new part of a page goes in there). Over a chat plain words are
  asked; `Ctrl+O` still opens what they name.
- Real elements: `button`, `a`, `label`, `table`, `dialog`. One `h1` a page (`SheetPage` draws it).
- Focus is always visible, and goes somewhere sensible when what had it goes away.
- Ink on paper is at least 4.5 to 1; `--ink-4` is for marks, not words.

## 13. Before it counts as done

1. No raw colours, font names or shadows outside `css/tokens.css`; sizes and space from the scales.
2. Seen at 1000 light, 1440 light and 2560 dark, with real-looking notes, nothing off the page or cut off, and in
   Library (a dark desk by day), Blueprint and Manuscript as well as the house look.
3. Used once with the keyboard alone, including the menus.
4. Empty, loading, many (200 rows) and long names all looked at.
5. `npm run typecheck` and `npm run test:fast` pass. The counts in `tests/ui-ratchet.json` only go down.
