# How Ironleaf writes a note

A note is a Markdown file in a folder of yours. Open it in any text editor and every word is there. Whatever Markdown
has a mark for, Ironleaf writes with that mark. This page says how it writes the rest: colours, sizes, table widths,
pictures and pages.

Three rules hold for all of it:

1. **The words are always plain.** Take every tag away and nothing you wrote is gone.
2. **Nothing is written until you ask for it.** Opening a note never changes it. A note you never colour never has a tag.
3. **Only these tags are read.** Each is checked. Anything else in angle brackets stays the text it is, so a note
   somebody sends you can't put anything on your page but words and looks.

## How words look

| In Ironleaf | In the file |
| --- | --- |
| Bold, italic, struck out | `**words**`, `*words*`, `~~words~~` |
| Highlighted | `==words==`, and in another colour `<mark class="nv-blue">words</mark>` |
| Underlined | `<u>words</u>` |
| A colour | `<span style="color:#b3261e">words</span>` |
| A colour behind them | `<span style="background:#cfe3bd">words</span>` |
| A size | `<span style="font-size:22px">words</span>` |
| A font | `<span style="font-family:Georgia">words</span>` |
| Several at once | one tag: `<span style="color:#b3261e;font-size:22px">words</span>` |

Colours are written as `#rrggbb`. The seven on the bar (`#6b6455`, `#b3261e`, `#a8500a`, `#23694a`, `#1f5a94`, `#6a3d9a`,
`#a82c62`) are drawn lighter on a dark page, so they still read. So is any colour of your own.

Bold, links and the rest go on working inside a tag.

## Where a line stands

Something that belongs to the whole line goes round all of its words, after any `#`, `-` or `>` that starts it:

```markdown
## <span style="display:block;text-align:center">The opening</span>
- <span style="display:block;line-height:2">A line with more room</span>
```

`text-align` is `left`, `center`, `right` or `justify`. `line-height` is a number of lines.

A font and a size for the whole note are two of its details: `font: Georgia` and `text size: 18`.

## Tables

An ordinary Markdown table. The line above it, which no app shows, keeps what Markdown can't:

```markdown
<!-- table: widths 45 25 30; total 2 -->
| Job | Cost | Done |
| --- | ---: | --- |
| <span style="background:#f5d2ab">Wiring</span> | $4,200 | [ ] with Sam |
| Tiles<br>and grout | $1,850 | [x] |
| **Total** | **$6,050** | |
```

- `widths` is each column's share of the table, in hundredths.
- `total 2` says the last row adds up column 2. It can also be `average`, `count`, `smallest` or `largest`. The
  answer is written in the row itself, so every app shows it.
- A colour round all of a cell's words is the cell's colour.
- `<br>` is a new line in a cell, and `[ ]` or `[x]` at its start is a tick-box.

## Pictures

What a picture is, and how it stands, go after the bar:

```markdown
![[shopfront.jpg|The front in March|caption|center|320]]
![The front in March|caption|center|320](shopfront.jpg)
```

The words come first. `caption` also shows them under the picture. Its place is `left`, `center`, `right`, `beside-left`
or `beside-right` (beside: words run next to it). The number is its width in pixels. Pictures on one line stand side
by side.

Cropping or drawing on a picture writes a new file beside it, such as `shopfront (cropped).jpg`. The first is never touched.

A page of a PDF stands in a note as a picture as wide as the words: `![[Floor plan.pdf#page=2]]`, on a line of its own. Without
`#page=` the PDF stands in its frame, to be read. The PDF is never changed.

## Drawings

A drawing is a `figure` block. Its first word is the kind, and what is in it is an ordinary table or a list:

    ```figure bars
    title: Hours lost by branch
    | Branch | Hours |
    | --- | --- |
    | Orchard Lane | 62 |
    | Northfield | 44 |
    ```

Another app shows the words as they stand. The kinds, and what each of them reads, are in [Documents and drawings](DOCUMENTS.md).

## Parts of a page

| In Ironleaf | In the file |
| --- | --- |
| A section that folds away | `> [!toggle]- Its title`, then each line under it starting `> `. `+` for one that starts open |
| A list of what is in the note | `[TOC]` on a line of its own |
| A new page, when printed | `<div style="page-break-after: always"></div>` |
| Columns | `<!-- columns:2 -->`, `<!-- column -->` between them, `<!-- end columns -->` |
| A line's own name, for a link to it | ` ^k3x9` at the end of the line |
| Tabs | `<!-- tabs -->`, then for each one `<!-- tab -->` with its name in bold on the next line, and `<!-- /tabs -->` at the end |

```markdown
<!-- tabs -->

<!-- tab -->
**Thursday**

Pick up the van by ten.

<!-- tab -->
**Friday**

Rock pools before the tide turns.

<!-- /tabs -->
```

Another app shows every part, one under another, each under its name. A name inside the marker (`<!-- tab: Thursday -->`) is read as well. Which tab is open is not in the file. Tabs that are not finished, or have words outside any tab, are left as plain words.

## Free pages

A page laid out freely is still one note with one set of words. Its details say `page: free`, and each box on it starts with a line that
says where it stands: from the left, from the top, and how wide.

```markdown
---
page: free
---

<!-- box 72 150 378 -->
### What people see first

- The bread, not the till

<!-- box 528 150 578 -->
![[Shop front.png|499]]
```

- What follows a mark is in that box, up to the next one. The numbers are pixels at the usual size of the letters. How tall a box is comes
  from what is in it.
- The boxes are written in the order they are read: from the top down, and from left to right where two are level. Any other program shows
  them one under another and hides the marks.
- Ticks, links, tags and headings in a box are the note's own, so tasks, search and links work as on any page.
- Words with no mark before them are put in a box of their own. A mark shown inside code has a second space after `<!--`, so it is only words.
- **Make it an ordinary page** takes the marks and `page: free` away and leaves the words in the order they are read.

## Notebooks

A notebook is a folder. Each folder in it is a section, drawn as a coloured tab, and the notes and canvases in a section are its pages. A
page under another names it: `parent: "[[Floor plan]]"`. Nothing is written in a page for being in a notebook.

What the app has to remember is beside the pages, in a small file called `.section.json`:

```json
{ "version": 1, "color": "blue", "sectionOrder": 1, "order": ["Floor plan.md", "Paint and tiles.md"] }
```

- `notebook` is `true` on the folder that is the notebook, and `false` on one you said is only a folder.
- `color` is `blue`, `leaf`, `amber`, `indigo`, `rose`, `teal`, `red` or `slate`. Without it a section gets a colour its neighbours haven't.
- `sectionOrder` is the tab's place, and `order` the pages in theirs. A page that isn't named there comes after those that are.

Take the file away and the notebook has its pages by name again. Nothing else is lost. It goes with the folder when it is moved, copied or
kept in step with another computer.

## Paper

A note laid out as pages says so in its details:

```yaml
paper: A4, sideways, narrow margins
paper top: "| | {title}"
paper bottom: "Harbour Coffee | | Page {page} of {pages}"
```

The words along the top and the foot are in three parts: left, middle and right. `{page}`, `{pages}`, `{title}` and `{date}` are filled in on each page.

Lines and a colour on the paper are two more details, and apply whether or not the note is shown as pages:

```yaml
paper lines: ruled      # ruled, narrow ruled, squared, dotted; left out for plain
paper colour: cream     # cream, yellow, green, blue, grey; left out for white
```

## Buttons

A block of plain lines. Each button starts at its `label`:

````markdown
```button
label: New job
template: Job sheet
task: Ring the supplier
set: status = Started
```
````

A line is a thing it does: `run` (a command), `open`, `template`, `task`, `line`, or `set` (a detail of the note). `to`
under a task or a line says which note it goes in.

## What a detail holds

A detail (a line at the top of a note, such as `status: Draft`) is always plain words. What it can be, and the colour of
each choice, is in one file beside your notes, `.neuralvault/properties.json`:

```json
{ "version": 1, "properties": [{ "name": "status", "holds": "choice", "choices": [{ "name": "Draft", "colour": "grey" }] }] }
```

Without that file `status: Draft` is still `status: Draft`.

## Working numbers

An ordinary number with a comment straight after it, which no app shows. The number in the note is always the last answer, so the note reads right anywhere:

```markdown
The van is $18,500<!-- van -->, the fit-out $4,200<!-- fit-out 2000..8000 -->, so we need **$22,700**<!-- need = van + fit-out -->.
A year of it is $5,149<!-- = [[Van plan]].repayment * 12 -->.
```

| In the comment | What it means |
| --- | --- |
| `van` | A number you set, by a name. A name starts with a letter and has letters, numbers, spaces and hyphens, 40 at most; capitals don't matter |
| `fit-out 2000..8000` | The same, with its least and most |
| `= van + fit-out` | An answer, worked out from numbers with a name in this note |
| `need = van + fit-out` | An answer with a name of its own, for other sums to use |
| `[[Van plan]].van` in a sum | The number called `van` in another note |
| `= sum above`, `= average above` | In a table's cell: the numbers over it in its column. `min`, `max` and `count` work the same way |
| `= round(van / 12, 2)` | `sum`, `average`, `min`, `max`, `count`, `round`, `if`, `abs` and `sqrt` |

- Nothing may stand between the number and the comment but the marks that close bold, italic, strikethrough, a highlight, an underline or a colour.
- Sums have `+ - * / ^ ( )`, percentages, and the measures already understood by the line (kg, km, hours). They are read by Ironleaf's own reader; nothing in a note is ever run.
- The number keeps the way it was written: `$`, `£`, `€`, `NZ$`, thousands commas, places after the point, `%`, `k` and `m`.
- Any other comment is left alone, and so is anything in code.
- When a sum can't be worked out (no such name, two numbers of one name, a circle, a note that has gone) the last answer stays as it is written.

A graph, or an equation solved with its steps, is a block:

````markdown
```graph
y = a*x*(12 - x) - 20
y = 2x + b
a = 1.5 from 0 to 5
b = 3
x from 0 to 12
```

```graph
x^2 - 5x + 6 = 0
```
````

A line with `y =` is a curve, a letter with a number is one that slides (`from … to …` is how far), `x from … to …` and `y from … to …` say what is on show, and an equation in `x` is solved. A line starting `#` is ignored.

The code is in `src/shared`: `sums.ts`, `expression.ts`, `number-look.ts`, `number-names.ts`, `sum-tables.ts`, `napkin.ts`, `plot.ts`, `plot-draw.ts` and `solve.ts`. None has a window or a file.

## Ink

What you draw on a note is never in the note. It is in a file beside it with the note's name, `Sunday lunch (ink).json`, which is
plain text and is there only while there is ink. It is moved, renamed, copied, deleted and restored with its note, and goes with it
when folders are kept in step. A private note can't be drawn on, so none of its words are ever in such a file.

```json
{"ironleaf":"ink","version":1,"groups":[
{"line":8,"words":"Eight of us, one o'clock, and the lamb needs to be in by half past nine.","on":"words","from":57,"to":72,"said":"half past nine.","before":"","after":"- Shoulder of lamb, garlic, rosemary","wide":676,"at":"2026-12-10T22:41:20.219Z","strokes":[
{"pen":"red","wide":11,"at":0,"took":620,"mark":"ring","points":[205,-72,50,167,-5,0,160,11,0]}
]}
]}
```

- A **group** is what was drawn together. It is tied to a line: `line` is its place, counted from 1; `words` is how it begins; `before`
  and `after` are the lines with words on either side. `from` and `to` are the letters under the ink, and `said` is what they say. If the
  note is changed in another app, Ironleaf looks for the words again, and leaves the ink by its old neighbours when they are gone.
- `on` is what the ink is measured from: `words`, `left` or `right` (the edge of the words, for the margins), `lines` (ink across many
  lines) or `picture`. A bracket stands beside `lines` lines.
- On a free page ink can be on the paper itself. `on` is then `page`, none of the rest is there, and the points are told from the page's top
  left corner. A file with ink like that says `"version":2`.
- A **stroke** is `pen` or `highlighter` with its ink (`ink`, `grey`, `red`, `orange`, `green`, `blue`, `purple`, `pink`; a highlighter is
  `yellow`, `green`, `blue`, `pink`, `purple`, `orange` or `grey`), how `wide` it is, how long after the group began it was drawn and how
  long it `took`, in thousandths of a second.
- `points` go in threes: across, down, and how hard it was pressed (0 to 100), each told from the point before it. Lengths are
  hundredths of the height of the line's own letters, so ink grows with the words.
- `mark` is `ring`, `underline`, `strike`, `mark` (a highlighter run along the words) or `bracket`: drawn from where the words stand now,
  so it still fits when they wrap.
- `heard` is there when the note was being recorded: when the recording `began`, and the `second` of it.

A page of handwriting is about 150 KB. A file written by a later Ironleaf is shown and never written over.

## A place to fill in

A note can hold places for somebody else to fill in. In the file each is plain words in square brackets, with a space inside both brackets:

```markdown
Your name and number: [ name and phone number ]
Anything we should know? [ anything else… ]
[ number: how many are coming ]
[ day: when you could start ]
Is that price fixed? [ yes / no ]
You will bring [ salad / bread / drinks ]
You can also do [ any: gas / painting / tiling ]
```

| What is written | What it asks for |
| --- | --- |
| `[ words ]` | a few words, with those words as the hint |
| `[ words… ]` | many lines |
| `[ number: words ]` | a number |
| `[ day: words ]` | a day |
| `[ yes / no ]` | yes or no |
| `[ this / that / other ]` | one of several |
| `[ any: this / that / other ]` | any of several |

The two spaces are what make it a place to fill in: `[x](page)`, `[[a link]]`, `[ ]` and `[^1]` are what they always were. A `\` before the bracket makes it plain words. Two things need no mark at all: a line of underscores (`____`, three or more), and an empty cell in a table. Another program shows all of these as the words they are.

A line in a table that is empty all the way across is a row to sign: each person who answers takes the next empty one, and a row is added when they run out.

What is not in the note: what was sent, to whom, and the answers that came back are kept in Ironleaf's own folder on the PC (`sends/<library>/<id>.json`), with the note's words as they were sent, and cleared after 400 days. A private note is never sent, and a note that is made private loses what was kept of it. An answer is written in the note only when it is kept, and then as plain words: brackets, HTML, `%%` and anything else that would do something are escaped.

## The file that is sent

One `.html` file. The words of the note are in it as HTML, so it reads with scripts off. What an answer is read from is one piece of JSON between `<script type="application/json" id="ironleaf-sent">` and `</script>`: `{ ironleaf: "sent", v: 1, id, title, to, ask, ticks, answers }`, where `answers` is `{ name, at, gaps, ticks, words, remarks }`. Ironleaf reads only that part, as text, up to 1 MB of it from a file of up to 30 MB, and never opens or draws the page. Its policy is `default-src 'none'`: it asks for nothing from anywhere, and its one script is allowed by its own fingerprint.

The code is in `src/shared/send-*.ts`: `send-gaps` (the marks), `send-note` (a note read for what is asked), `send-page` with `send-look` and `send-run` (the file), `send-answers` (reading one back), `send-safe` (making its words only words), `send-lay` (laying it on the note as it is now) and `send-say` (what is said about it, and the answers side by side).

## Blocks of your own


In a note, a block is its name and a few plain lines:

````markdown
```block Countdown
What: Long weekend
Day: 2026-12-24
```
````

The block changes only these lines. Another app shows them as they are.

What draws it is a note too, `Blocks/Countdown.md`, in a folder called `Blocks` beside the note, above it, or at the top of your notes:

`````markdown
# Countdown

How many days there are until something.

```block
What:
Day: 2026-12-24
```

```html
<h2 id="what"></h2>
<output id="days"></output>
```

```css
#days { font: 600 var(--f-7)/1 var(--head); color: var(--leaf); }
```

```js
block.onChange(() => {
  document.getElementById('what').textContent = block.get('What', 'Something');
  document.getElementById('days').textContent = Math.ceil((new Date(block.get('Day')) - new Date()) / 864e5);
});
```
`````

The words above the first ``` say what it is for. ```` ```block ```` holds the lines a new one starts with; `{today}` and `{today+14}` become a day (2026-12-24), `{day+14}` is Thu 24 Dec 2026, and `{week}` is the Monday this week began on. `html`, `css` and `js` may each be left out.

What a script has:

| | |
| --- | --- |
| `block.get('Day', 'otherwise')` | What a line says, as words |
| `block.set('Day', '2026-12-24')` | Changes a line, or adds it at the end; `null` takes it away |
| `block.rename('Us', 'Reds')` | The same line under another name, in the same place |
| `block.lines()` | All of them, as `[name, value]` |
| `block.onChange(fn)` | Runs `fn` now, and after every change, whoever made it |
| `block.canEdit`, `block.locale`, `block.dark`, `block.calm` | Whether the note may be changed, the language, the dark look, and less movement |

Its height follows what is in it (up to 1,600 px). The app's colours, letters and spaces are there under their own names (`var(--ink)`, `var(--leaf)`, `var(--head)`, `var(--s-3)`), and so are its buttons (`class="main"`, `"quiet"`) and boxes (`"plain"`). A narrow page is `@container block (width < 480px)`.

A block has no network, no pictures but `data:` ones, no storage, no forms, no links out, no other window, and no way to a note. It runs only when it came with Ironleaf, was written on this PC, or was let in by you. A print of the code of each one let in is kept in Ironleaf's own folder (`blocks-allowed.json`), never beside the notes: change one letter outside Ironleaf and it asks again.

The code is in `src/shared`: `page-tabs.ts`, `block-note.ts`, `block-frame.ts`, `blocks-ready/`, `make-given.ts` and `table-asks.ts`.

## Checked until

A note marked as right says so in its own details:

```yaml
checked: 2026-12-10
checked by: Ada Wren
check again: 2027-03-10
```

`checked` is the day it was checked. `checked by` is there when Ironleaf knows your name. `check again` is the day to look at it again; without it the note is right for good. A note somebody has said is wrong has `out of date: 2026-12-10` until it is checked again. All four are plain days and words, and taking them out takes the mark off.

## A day written in

"Write the day in" puts the day in brackets after the words, and touches nothing else:

```markdown
I'll ring her tomorrow (Fri 20 Nov), and the proofs are due by Monday (23 Nov).
Last week (Mon 9 to Sun 15 Nov) was slow. In three weeks (about Thu 10 Dec) we open.
```

## A line that has gone by

"It happened" adds `, done` at the end of the sentence, with the day when the line didn't say it (`goes up tomorrow, done Fri 20 Nov`), or ticks the box of a task. "It's over" adds `, ended`. "Still to come" changes the day in the way it was written: `4 December` becomes `11 December`, `tomorrow` becomes `on Fri 11 Dec`.

What isn't in the file: when each line was written, which lines were put aside, and the words a note had when it was checked are kept in Ironleaf's own folder on the PC (`days/<library>.json`), never in the notes, and never for a private note.

The code is in `src/shared`: `day-words.ts`, `day-count.ts`, `own-lines.ts`, `written-on.ts`, `said-dates.ts`, `gone-by.ts`, `day-acts.ts` and `checked.ts`.

## The short version of a note

Leaning back writes nothing: it only shows less of what is there. "Put the short version at the top" writes one callout, under the note's name (under its details when it has no name in the page):

```markdown
# Why the bus loop runs late

> [!summary] In short, Thu 10 Dec 2026
> **What we found › The loop as a whole**
> - Total: Timetable 42 min, Mornings 51 min, Late by 9 min
>
> **What we recommend**
> - The board needs to approve the $210,000 at its meeting on 17 February, or the April holidays will be missed.
> - Send the stop application to the council — due 2027-01-29
```

- Every line in it is one of the note's own, in the note's order, in a list under the headings it stands under. The headings are bold words, so the list of what is in the note stays as it was.
- A table's row is one line, with its columns' names.
- A job is a plain line, so it isn't counted twice. The job itself stays where it was.
- The day is the one it was made on. Made again, it takes the place of the first callout called "In short".

The code is in `src/shared`: `lean-cut.ts` cuts a note into sentences, lines and rows, `lean.ts` weighs them, `lean-short.ts` writes the callout.

## Where a line came from

Nothing is written in a note for its story, for who wrote what or for Rewind: all three are read from the earlier versions Ironleaf already keeps on the PC. One button writes in the note, and only when it is pressed. "Add the source", on a line that was copied from a page, gives it an ordinary footnote:

```markdown
Magnesium pulls the flavour out, calcium holds it back.[^1]

[^1]: [beanjournal.example](https://beanjournal.example/water), copied on Thu 3 Dec 2026
```

The number is the next free one, a line's own name (`^k3x9`) and a table's last bar stay last, and the note's own line ends are kept.

What isn't in the file: where a paste was copied from is kept in Ironleaf's own folder on the PC (`story/<library>/pastes.json`), beside a light index of the earlier versions (`story/<library>/copies.json`) that lets any day be shown at once. The index holds nothing the copies don't and is made again when it is lost. Neither is ever kept for a private note.

The code is in `src/shared`: `line-story.ts`, `line-said.ts`, `line-source.ts` and `rewind.ts`.

## A plan tried in pencil, and work put down

Nothing about either is written in a note. A try changes the project's file only when you press Keep this, and then only in ways the project's own page would: a step's days, its start (`🛫 2026-12-21`), who has it, its length (`⏱ 6h`), a key date's day, an amount in the money table and the totals that already added up. It is one change, with one Undo.

```markdown
- [ ] Rough in the wiring 🆔 wiring 🛫 2026-12-21 ⏱ 24h — Dev Nair · by 2026-12-23
- [ ] Sheet the walls 🆔 walls ⛔ wiring 🛫 2026-12-24 — Tom Bradley · by 2026-12-25
```

`⛔` with another step's `🆔` is what "so does what waits on it" follows. A key date can wait on a step too: `Building inspection (after: Waterproof the floor)`.

What isn't in the file: the tries wait in Ironleaf's own folder on the PC (`trials/<library>.json`, by the project's path). What you have put down is there too (`put-down/<library>/list.json`), with a copy of what each open note said (`put-down/<library>/<id>.json`), which is how it can say what changed. Neither ever holds anything of a private note. Both follow a note that is renamed or moved.

The code is in `src/shared`: `trial*.ts`, `put-down*.ts` and `holidays.ts`.

## The back of a page

The back is the end of the same file, from its own heading on:

```markdown
# Wholesale terms for Corner Crumb

- 12 kg a week at $34.00 a kilo

## Back of the page

- We could take 5% off if they take 20 kg
```

Everything from that heading down is the back, whatever the heading's level. It is left out of every share, sent page, print, export and AI question. When it isn't clear which side a line is on, it counts as the back. Another app shows the whole file, back and all, so send a page from Ironleaf when the back matters.

What isn't in the file: notes written in the margin of a line. They are kept with the note's comments, follow their line when it moves, and are in no share or export.

The code is in `src/shared`: `page-back.ts` and `margins.ts`.

## What people say of a decision, and who does what

These are plain lines you can write by hand. Ironleaf reads them, and writes them the same way:

```markdown
- Warm white for the back wall — for Mia and Tom; against Ana (too dear)
- Warm white for the back wall (instead of “grey”, settled on 1 December in [[Harbour Street planning]])
```

In a family calendar, under a heading called `Who does what`:

```markdown
- Mon and Wed: Wren does pick-up
- Fri: Dad has the car
```

A step is taken to be an outside job by its words, or by `#outside` on its line. On somebody's page, the lines under `How they like it` are shown when you write to them.

The code is in `src/shared`: `meets/stood.ts`, `meets/instead.ts`, `duties.ts`, `weather.ts` and `theirs/`.

## In other apps

| | What it shows |
| --- | --- |
| Any text editor | Every word, with the tags round some of them |
| GitHub | The words, the tables, and pictures written the second way. It takes colours, sizes and centring off, and a fold is a quote |
| Apps that allow HTML in Markdown | The words with their looks |

GitHub was tried. Other Markdown apps were checked by reading how they say they treat these tags, not by running them.

The code is in `src/shared`: `text-style.ts`, `table-edit.ts`, `picture.ts`, `page-parts.ts`, `page-columns.ts`,
`paper.ts`, `buttons.ts` and `prop-book.ts`. Each has no window and no files, so another program can use it as it is.
