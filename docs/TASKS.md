# Tasks in Ironleaf

A task is any tick-box line in a note. Ironleaf gathers every one of them, open and done, onto the Tasks page
(type "Tasks" in the line at the bottom, or press it in the contents). Nothing is kept anywhere but the notes themselves.

## Writing a task

```
- [ ] Send the quote to [[Sam Okafor]] #work 📅 2026-10-24
- [ ] Ring the mill 📅 2026-10-24 15:00
- [x] Book the van
```

- `- [ ]` is to do, `- [/]` is under way and `- [x]` is done. `- [-]` is one you dropped, and counts as done. Any other
  mark another app wrote stays open.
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

## The Tasks page

- The numbers at the top are what is late, for today, in the next seven days and later. Press one to see just those.
- **The next fortnight** is under them: a brick for each task on its day, and a pile for what is late. Press a day to see
  it, or drop a task on it to move the task there. By keyboard, stand on a task and press Alt with the left or right
  arrow.
- See them as a **List**, a **Board** of To do, Doing and Done, or a **Month**. The list runs by day, by project or by
  person, soonest first, and what has no day comes last.
- **Whose:** yours, other people's or everyone's. **Where:** a project, a name or a tag (a tag keeps the tags below it:
  `#work` keeps `#work/clients`).
- Beside the list is the task you are on: its day, who has it, how pressing it is, its parts, and what waits on it. All of
  it can be changed there.

## Now and Ahead

- **Now**, at the top of Today, is the one thing to do next: something that is late or close to its last day, that fits the
  time before your next meeting. It says why. **Something else** offers the next best.
- **Ahead** lays every task with a day into the hours you have, for six weeks. Meetings, public holidays, weekends and days
  you are away take their time out first. A task that is too long for one day is spread over several.
- **How long a task takes** is the length on its line (`⏱ 45m`). With none, it is what the same sort of work took you
  before, once three of them have time on them, or else a usual length: 15 minutes for a call, 90 for a repair.
- **How much you do in a day** is worked out from what you finished in the last eight weeks. Press it at the top of Ahead to
  say it yourself, and which days you work.
- Colours say what is in good time, what is on the last day it can start, and what won’t be done in time. Drag a task to
  another day, or stand on it and press Alt with the left or right arrow.
- **Keep this week** writes the days as `⏳` on each task. One Undo takes them off.
- **Going away** takes the days you pick out of Ahead, and sorts what falls in them: before you go, for somebody else, or
  once you are back. It writes the note for the others.

## Empty your head

Type **Empty your head** in the line at the bottom, then a line for each thing. Beside each is what it is and where it will
go: a task, a reminder, something to ask or buy, a question, an idea or a note. Naming a project or a person sends it to
theirs. Press what it says to change it. Nothing is written until **Put all away**, and one Undo takes it all back.

## Ticking, days and reminders

- The box ticks the task in its note, and Undo puts it back. A repeating one ticked writes the next.
- A task's menu sets its day (Today, Tomorrow, Next Monday, In a week or another day), how far along it is, how
  pressing, who does it and what it waits on. In the note, press the day at the end of the line.
- **Remind me** makes a task with a day a reminder: its due mark becomes `⏰ 2026-10-24 15:00` (9 am when no time was
  written), and Ironleaf reminds you then.
- What is late or due shows on Today.
- Work you tick again and again in step, at least four times and with no repeat written on it, is offered on Today when it
  is about due.

## Planning marks

A task line can carry a few more marks, written in the common community task format so a note reads the same in other
apps (src/shared/task-plan.ts):

| Mark | Meaning |
| --- | --- |
| `🔁 every week` | Repeats. Also `every weekday`, `every 2 days`, `every Monday`, `every month on the 1st`, and `… when done` to count from the day it is ticked. Ticking it writes the next one on the line above with its days moved on, and marks this one `✅ <today>`. Undo takes the next one away again. |
| `🛫 2026-12-20` | Starts that day: kept off Today and Late until then (Tasks has them under Starting later). |
| `⏳ 2026-12-09` | Planned for that day. Plan my day writes it; a task planned for today shows under Today even with no due day. |
| `#someday` | Some day, not now: kept off Today. Tasks has them under Some day. |
| `⏱ 45m` | A rough length (`1h`, `1h30m`). Plan my day adds them up and says when the day is too full. |
| `[spent:: 25m]` | Time spent. The focus timer adds to it when it ends or is stopped. |

Quick capture reads a repeat in plain words: "Water the plants every Monday" becomes `Water the plants 🔁 every Monday`.

**Plan my day** shows what is late, due, planned, for some day or without a day. Tick what you will do, say roughly how
long each takes, and it lays the day out from now and says when that is too much. **Finish the day** ticks what got done
and moves the rest to tomorrow or some day. Both are in the Tasks page's menu, and typing their names in the line at the
bottom runs them.

**Find tasks in this note** lists the jobs a note's words hold (only the words you chose, when you chose some), and
**Find tasks in pasted text** does the same for an email or anything else. Keep, change or drop each one before any is
written under a `## Tasks` heading. **Ask the assistant for more** adds what it finds, without a tick.
