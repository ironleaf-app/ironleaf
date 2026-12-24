# Ironleaf's design system

One way to draw everything in Ironleaf, for people and coding agents ([AGENTS.md](../AGENTS.md)). If a page needs
something that isn't here, add it here and to the kit first, then use it. Never style round the system.

The picture: **notes are sheets of paper lying on a desk.** Ink on paper, ruled lines, names in a book's type. No tabs,
panes, ribbons, banners or tiles. The bar: it looks considered at 1000, 1440 and 2560 px, light and dark, and works
from the keyboard alone.

Everything lives in `src/renderer/src/desk/`: tokens in `css/tokens.css`, parts in `kit/parts.tsx` with
`css/kit.css`, one file per page in `sheets/`.

## 1. The frame

| Part | What it is |
|---|---|
| **Contents** | The left column, like a book's contents page. Where you go. Under 1060 px it folds away and opens over the desk. |
| **Sheets** | A page is a sheet. A link opens the next sheet beside it; when they no longer fit, the earlier ones fold to a spine you can read. |
| **Nearby** | Spare desk beside a sheet: what a note is linked to, the row under the pointer in a list, what changed lately. A page never stretches to fill a wide window. |
| **The line** | One line at the foot to write, find or ask. It says what Enter will do before you press it. |

On a wide desk the spare room holds something useful, never blank paper. A page on its own sits in the middle. A list
has the note under the pointer beside it, then what that note is linked to. A pack's page stands two abreast, with what
changed lately beside it. The Index runs in as many columns as fit.

`desk/lay.ts` decides widths. Each kind of sheet has a room (`min`, `ideal`, `max`): under its `min` a sheet folds
rather than squashing. Inside a sheet use **container queries** (`@container sheet (width >= 900px)`), never media
queries.

## 2. Three voices

| Voice | Token | For |
|---|---|---|
| Names | `--head` Besley | titles, names of things, words you press |
| Prose | `--prose` Source Serif | anything read as a sentence, and what you write |
| Facts | `--fact` iA Quattro | dates, counts, places, labels, table heads. `--mono` is for code only |

Eight sizes, `--f-0` 12 to `--f-7` 38. Body prose is `--f-3`, facts `--f-1`, a page's name `--f-7`, a part's name
`--f-4`. Hierarchy comes from the voice and the size, not from boxes, bold everywhere, capitals or colour.

## 3. Space

Eight steps: `--s-0` 2, `--s-1` 4, `--s-2` 8, `--s-3` 12, `--s-4` 18, `--s-5` 28, `--s-6` 44, `--s-7` 72.

- **Nothing cramped.** A line of a list is at least `--row` (44 px) tall. Parts stand `--s-6` apart, things inside a
  part `--s-3` or `--s-4`. When it doesn't fit, show less, not smaller.
- **Nothing empty for its own sake.** Two columns of a spread (`d-spread`) on a wide sheet, one on a narrow one.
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

No gradients, glows, tinted panels, coloured pills, or icons in coloured circles. A shadow means "this lies on top":
sheets `--lift`, slips and menus `--lift-2`, a card on the desk `--lift-0`. Corners are 2, 3 or 4 px.

## 5. The parts

All from `desk/kit/parts.tsx`. There is one of each.

| Part | Use |
|---|---|
| `SheetPage` | every page: `title`, `lede` (one sentence of what matters), `acts` (one main button, two others at most), `tools` (small drawings in the head), `menu` (everything else), `room` `'wide'` for tables and boards, `'narrow'` for settings and words |
| `Part` | a part of a page: its name over a rule, a count, what can be done to all of it |
| `Rows`, `Row` | every list. `name`, `say` (prose), `facts` (where, whose), `aside` (when or how much), `tick`, `lead`, `menu`, `onNear` (shows it in Nearby), `acts` (buttons that show under the pointer or the keys; with `always`, all the time, for a list that is there for its buttons) |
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

## 6. Patterns

- **Say numbers, don't tile them.** "Three late. Two for today." in the `lede`, never a row of boxes with big numbers.
- **Counts agree.** A count is always what you see when you press it.
- **One main action.** The rest is in the menu, the row's menu (also on right click and the Menu key), or the line.
- **Lists show the next thing beside them.** Give rows `onNear` with `setGlance(tab.id, { path, line })`.
- **Change it where it stands.** Edit a name or a date in place before opening a dialog. A dialog is for a question
  that has to be answered first.
- **Undo, don't ask.** Do it and offer Undo. Ask first only when it can't be undone.
- **Pencil.** Whatever the assistant writes is in `--pencil` and the facts voice (`.d-pencil`) with Keep and Rub out
  beside it, until it is kept. Then it is ink like any other words.
- **Tick marks.** `[ ]` is an empty box, `[x]` a ticked one, `[/]` half filled, `[-]` a dash. Any other mark is drawn as
  itself.
- **What a note is joined to** is one list at its foot: what is above and below it, what links here, what names it
  without a link, and what is on the same subject.
- **Motion** says where something came from: a sheet slides in, a slip lands. `transform` and `opacity` only,
  `--fast` or `--slow`, and none of it under `prefers-reduced-motion`.

## 7. Words

- Plain Australian English, sentence case, short. Say what happens: "Move to Recently deleted", not "Delete item?".
- Call a thing by its name: a day is "Thursday 24 December", never `2026-12-24`; "2 days late", not "overdue".
- No full stop on a button. No exclamation marks. No "please", "successfully", "oops".
- Facts stand apart by space, not by dots, bars or dashes between them.
- One name for each thing, everywhere: Recently deleted (and the button Delete), Bookmark, Tidy up, Earlier versions,
  Backup and sync, the contents (the list on the left), Open beside, suppliers. A note opens for Writing, Reading or
  Source. A task is To do, Doing or Done.
- A folder inside another reads "Work / Clients". A page never repeats its own name in its lists.
- An error says what happened and what to do next, in the place it happened.

## 8. Keyboard and screen readers

- Everything works without a mouse. Lists walk with the arrows (`Rows` does it), Escape closes or clears, `/` goes to
  the page's find box.
- `Ctrl+K` is the line: write, find or ask, every command, and every setting by its name. Over a chat plain words are
  asked; `Ctrl+O` still opens what they name.
- Real elements: `button`, `a`, `label`, `table`, `dialog`. One `h1` a page (`SheetPage` draws it).
- Focus is always visible, and goes somewhere sensible when what had it goes away.
- Ink on paper is at least 4.5 to 1; `--ink-4` is for marks, not words.

## 9. Before it counts as done

1. No raw colours, font names or shadows outside `css/tokens.css`; sizes and space from the scales.
2. Seen at 1000 light, 1440 light and 2560 dark, with real-looking notes, nothing off the page or cut off.
3. Used once with the keyboard alone, including the menus.
4. Empty, loading, many (200 rows) and long names all looked at.
5. `npm run typecheck` and `npm run test:fast` pass. The counts in `tests/ui-ratchet.json` only go down.
