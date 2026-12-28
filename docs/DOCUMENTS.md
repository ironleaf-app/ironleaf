# Documents and drawings

**Design** makes a finished document from a note you already have. **Drawings** are small tables in a note that draw
themselves. **Arrange** moves the parts of a note about. None of the three needs an AI.

## Design

Open a note and press **Design**. Pick what it should be and how it should look, and change anything by hand.

| Shelf | Kinds |
| --- | --- |
| To read | Report, Proposal, Brief, Handout, Newsletter |
| To show | Slides, One-pager, Poster, Dashboard |
| For work | Status report, Project plan, Minutes, Decision record |
| Technical | Technical design, Runbook, Data sheet, Drawing sheet, Workbook |

There are fifteen styles, from Blueprint and Drafting table to Boardroom and Quiet, and your own colour can take the
place of a style's.

What it does with your note:

- Headings become parts. A heading that says summary, decision, plan, risks or next steps is put where that kind of
  document keeps it.
- A table with dates is drawn as a schedule, one with amounts as a chart, one with likelihood and impact as a risk map.
  Point at a drawing to have it another way, or as the plain table.
- `mermaid` diagrams that it knows are drawn again in the style of the document. Others keep their own look.
- Nothing is cut to fit. If a page can't hold a part, it goes on to the next one, or the page says so.
- Private notes and locked secrets never go in.

It saves as:

| File | What you can do with it |
| --- | --- |
| PDF | Print it or send it. Headings are bookmarks |
| Word | Change it: real headings, lists, tables, contents and page numbers |
| PowerPoint | Change it: real text, tables and charts, your full words in the notes |
| Excel | Every table on its own sheet, with formats, totals you can follow and charts |
| Picture | One page as a PNG |

With an AI connected, say who it is for and it writes a title, the short version and an order to match. Everything it
offers is shown as a change you can undo, and a number that is not in your note is left out.

## Drawings

Type `/drawing` in a note, or open a table's menu and choose **Show it as a drawing**. In the file it is a small block
any other app shows as text:

    ```figure gantt
    title: Every branch is moved before the lease ends

    | Work | Start | End | Who |
    | --- | --- | --- | --- |
    | Survey the cabling | 1 Feb 2027 | 12 Feb 2027 | Priya |
    | Old network off | 7 May 2027 |  | Tom |
    ```

The word after `figure` is the kind. `title:`, `sub:` and `source:` lines are optional. **A plain table** in the
drawing's menu takes it back to exactly the table it was.

| For | Kinds |
| --- | --- |
| Numbers | `numbers` `bars` `columns` `stacked` `share` `line` `area` `slope` `gap` `variance` `waterfall` `pareto` `spread` `scatter` `heat` `target` `tiles` `funnel` `small` `scorecard` |
| Plans and choices | `gantt` `timeline` `roadmap` `board` `steps` `risks` `raci` `decision` `compare` `quadrant` |
| How things fit together | `flow` `lanes` `network` `sequence` `layers` `tree` `cycle` `sankey` `rack` |

The third group is written as lines instead of a table: `Name: thing, thing` puts things in a group, `A -> B: words`
joins two of them, and `-->` is a dashed line.

    ```figure network
    Edge: Firewall A (active), Firewall B (standby)
    Core: Core switch

    Firewall A -> Core switch: 10 Gbps
    Firewall B --> Core switch
    ```

A drawing goes with the note: into print, PDF, Word, a page you send and a site you publish.

## Arrange

Press **Arrange** at the top of a note. Each part of the page is a card.

- **Move** a card by its heading, or with `Alt` and an arrow key.
- **Turn it into** something else: a list, things to do, steps, a table, two columns, a box or a drawing.
- **Add a part** that is ready to fill in, or name your own.
- **Make it into** a project, a programme, meeting notes, a report, a brief, a decision, a plan, a how-to, a technical
  design or a checklist. What you have goes where that kind of page keeps it, and what is missing is added empty.
- Send a part to another note, bring one in, or make it a note of its own.

- **Look over** says what would make the page hang together better: two parts with the same name, a heading or a point
  with nothing in it, bold lines standing in for headings, a next step that can't be ticked off, a paragraph too long to
  take in, a table that would read better as a drawing. Each has a button that does it, and one does them all. No AI needed.

Nothing is written until you press **Keep it**. The line beside that button counts the lines of your note and says if any
is gone. **Undo it** puts back every file it touched, unless one has been changed since: then it says so and leaves that
one alone.

## For AI apps

| Tool | What it does |
| --- | --- |
| `design_document` | Makes any of the kinds above from a note, in a style, as PDF, Word, PowerPoint or Excel |
| `note_arrange` | Moves, renames, turns and adds parts, or makes the page into another kind of page |

See [Connect an AI](MCP.md).
