# Projects: the file behind the page

A project is one Markdown note with `type: project` at the top. The page draws what is written in it and writes your
changes back to the same file, so it reads well in any editor and nothing about it is hidden.

## At the top

```yaml
---
type: project
status: active        # idea, planning, active, on hold or done
health: on track      # on track, at risk or off track
progress: 40          # 0 to 100
owner: Tom Bradley
started: 2026-11-12
due: 2027-02-12
folder: C:\Work\Harbour Street
tags: [cafe]
---
```

All of it is optional except `type`. Any other property you add (`budget:`, `address:`, `sponsor:`) shows under Facts.
`folder:` ties the project to a folder on this PC, so its files are listed on the page.

## How it is going

The page works these out from the file, and draws only what it knows:

- **How far along** it is: the part of its tasks that are done, or `progress:` where you set it yourself. The small mark
  beside it is where it would be by today if the work went evenly from `started:` to `due:`.
- **What was done over time**, from the day each task was ticked (`✅ 2026-12-09`), and where that pace leads. It says so
  only once at least three are done.
- **Its days on one line**: key dates, `started:` and `due:`. Drag one to move it, or stand on it and press Alt with the
  left or right arrow.
- **Who has what**: open tasks by person, the late ones first.

- **What decides the finish**: the few steps the last day hangs on, from the days on them, what waits on what, and how late
  or early things with each person have usually been. It says when it is likely to end, and which step would bring that
  forward most. A step with no day isn’t counted, and it says so.
- **What your finished ones had**: steps that finished projects like this one had and it doesn’t, with the day each would
  fall on. It needs two finished projects with several of the same steps. **Add it** writes the step; **Not here** puts it
  out of sight for this project.

When a day changes, Ironleaf looks for lines in other notes that still say the old one for the same thing, and offers to
carry the new day through. You see each line before it changes.

**Projects** lists them all with the same figures, as a list, a board, cards or over time.

## Sections

Each is a second-level heading. A part of the page is there when its section holds something; the rest are under Add.

| Heading | What it holds |
| --- | --- |
| `## Summary` | What the project is about, in sentences |
| `## What's next` | Tasks: `- [ ] Paint the back wall — Tom Bradley — due 2026-12-10` |
| `## Key dates` | A table, `\| Date \| Milestone \| Status \|`, or a list that starts with days |
| `## People` | Who is on it, and what for |
| `## Risks and issues` | A table, `\| Risk \| Impact \| Owner \| Status \|`, or a list |
| `## Decisions` | One line each, newest first |
| `## Updates` | `- 2026-12-09: Tiles chosen, warm white` |
| `## Documents` | Links to files and pages |
| `## Notes` | Your own words, kept as you write them |

Any other section is kept as it is written and shown under its own name. A table in one can be edited on the page: press
a cell to change it, and rows can be added, moved and taken out.

Tasks that name the project in other notes, and what its meetings decided, are gathered on the page too. They stay
written where they are.

## A log

For something measured day by day, keep a note with `type: log` and `project: <the project's title>`. Each day is a
heading, and each figure is a line:

```markdown
---
type: log
project: Run forty mornings
fields: [Distance, Felt]
units: { Distance: km }
---

## 2026-12-09
- Distance: 4.2 km
- Felt: easy
```

The project's page shows the latest days and has a form for today's.

## Stages

`stage:` is `idea`, `planning`, `active`, `closing` or `done`; without it the stage follows `status`. A project can keep
its own checks for a stage under `## Stage checklist`, with a `### Active` (or any other stage) and tick boxes under it.

## Templates

`Templates/Projects` holds a start for a programme, a site or event, a register, a tracker, a habit and a venture. They
are ordinary notes: change them, or add your own.
