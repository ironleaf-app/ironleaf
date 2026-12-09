# Tasks in Ironleaf

A task is any tick-box line in a note. Ironleaf gathers every one of them, open and done, into the Tasks view
(the side bar's Tasks, or "Open Tasks" in the command list). Nothing is kept anywhere but the notes themselves.

## Writing a task

```
- [ ] Send the quote to [[Sam Okafor]] #work 📅 2026-10-24
- [ ] Ring the mill 📅 2026-10-24 15:00
- [x] Book the van
```

- `- [ ]` is open; `- [x]` is done (`[-]` and other marks count as done too).
- `#tags` on the line are the task's own tags; the note's tags count for its tasks as well.
- A link to a People note (`[[Sam Okafor]]`, or `@Sam` which writes the link) names the person the task is for.
- A task belongs to the project its note belongs to (the project's folder, or a `project:` property naming it). A
  project's own next steps are tasks of that project.

## The due day: one plain way

Ironleaf writes a due day as **`📅 YYYY-MM-DD`**, and with a time as **`📅 YYYY-MM-DD HH:MM`** (24-hour). The Tasks
view's calendar button writes it for you, so you never need to type the mark.

Other ways people and other apps write it are read too, so imported notes just work:

| Written | Read as |
| --- | --- |
| `due:: 2026-10-24`, `[due:: 2026-10-24]`, `due:2026-10-24` | 24 Oct 2026 |
| `@due(2026-10-24 15:00)` | 24 Oct 2026 at 3 pm |
| `— by 24 Oct 2026`, `(due Fri 24 Oct)`, `— by 24 Oct 2026 at 3pm` | 24 Oct 2026 (at 3 pm) |
| `[[2026-10-24]]` (a link to the day's note) | 24 Oct 2026 (the link stays in the words) |
| `⏰ 2026-10-24 09:00` (a reminder) | 24 Oct 2026 at 9 am |

Words like "by Friday" are not read as a day: written on some earlier day, they no longer say which Friday.

Marks other apps add — done (`✅ 2026-10-20`), scheduled (`⏳`), start (`🛫`), made (`➕`), cancelled (`❌`), priority
(`🔺 ⏫ 🔼 🔽 ⏬`) and repeats (`🔁 every week`) — are kept in the note but left out of the words shown.

## Filters

- **Open / Done / All.**
- **When:** Any time, Today, Overdue (open and its day has passed), This week (Monday to Sunday of the week today is in),
  No date.
- **Project, Person, Tag** (a tag keeps the tags below it: `#work` keeps `#work/clients`), and words to find.
- **Order:** by due day (soonest first, then by time; no date last), by note, or the notes changed lately first.

## Ticking, days and reminders

- The box ticks the task in its note (with Undo). A repeating reminder ticked moves on to its next time.
- The calendar button sets the day (Today, Tomorrow, Next Monday, In a week, or any day), adds a time, or takes the day
  off, always in the one plain way above.
- A task with a day can become a reminder: its due mark becomes the reminders' own `⏰ 2026-10-24 15:00` (9:00 am when no
  time was written), and Ironleaf reminds you then.
- Overdue tasks and the ones due today and this week show on Today under Due.

## Planning marks (3.1)

A task line can carry a few more marks, written in the common community task format so a note reads the same in other
apps (src/shared/task-plan.ts):

| Mark | Meaning |
| --- | --- |
| `🔁 every week` | Repeats. Also `every weekday`, `every 2 days`, `every Monday`, `every month on the 1st`, and `… when done` to count from the day it is ticked. Ticking it writes the next one on the line above with its days moved on, and marks this one `✅ <today>`. Undo takes the next one away again. |
| `🛫 2026-12-20` | Starts that day: kept off Today and Late until then (Tasks shows it under Starts later). |
| `⏳ 2026-12-09` | Planned for that day. Plan my day writes it; a task planned for today shows under Today even with no due day. |
| `#someday` | Some day, not now: kept off Today. Tasks has a Someday chip. |
| `⏱ 45m` | A rough length (`1h`, `1h30m`). Plan my day adds them up and says when the day is too full. |
| `[spent:: 25m]` | Time spent. The focus timer adds to it when it ends or is stopped. |

Quick capture reads a repeat in plain words: "Water the plants every Monday" becomes `Water the plants 🔁 every Monday`.

A task row's menu (Tasks, and the ⋯ on Today's rows) has Plan for today, Someday, Starts on…, Repeat…, How long… and
Start focus. Tasks filters by priority (⏫ 🔼 🔽) as well.

**Plan my day** and **Shut down** sit in Today's header (and the command list). Plan my day offers late, due, planned,
Someday and loose tasks to tick for today, each with a rough length, and lays the day out as time blocks from now.
Shut down ticks what got done and moves the rest to tomorrow or Someday.

**Find tasks in this note** (command list; on a selection it reads only the selection) and **Find tasks in pasted
text** list the jobs the words hold, each to keep, change or drop before any is written under a `## Tasks` heading.
"Ask AI for more" adds what the assistant finds, unticked.
