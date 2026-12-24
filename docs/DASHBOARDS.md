# Dashboards

A dashboard is a page of figures, charts and lists that keeps itself up to date with your notes. It is saved in
`Dashboards/` as an ordinary JSON Canvas file, so it travels with your notes and other apps can open it.

## Start one

Type **Dashboards** in the line at the bottom of the window. The page lists the ones you keep, each with its first
figures on its line, and the ways to start another:

- **New dashboard** opens an empty page.
- **About one thing** lays one out for you from a project, a folder, a tag, a pack or a saved view.
- The ready-made ones are filled from your own notes. One that needs something you don't have yet says so.

A folder, a project or a saved view has the same thing in its own menu: **New dashboard about it**.

## Change it

- **Add a piece** asks what to show, where it comes from and how, and shows you the piece before you keep it.
- Drag a piece by its grip, or move it with the arrow keys once the grip has the keys.
- Its menu says how wide it is, makes a copy, or takes it off. Every change is kept as you make it, and Ctrl+Z takes
  it back.
- Press a figure or a bar to see the notes and tasks behind it, and open any of them from there.

The words at the top narrow every piece at once: the dates, whose, which project, which tag. A piece can be told not
to follow them.

## Show it

- **Show on a big screen** fills the screen with one page after another.
- **Print or save as a PDF** puts it on paper as it stands.
- **Open the app on this page** makes it the first thing you see.

## The older kind

A dashboard made of a pack or a budget is cards on a canvas. It opens as a page you can read, and **Open its cards on
a canvas** lets you move them about.

## With an assistant

Ask “Make a dashboard comparing the two projects” or “Add my Money figures to the planning one”. With write access the
assistant uses `dashboard_create` and `dashboard_add_sources`, then reads the result back. The chat in the app and
other assistants connected through MCP use the same tools. Whatever it makes can be undone.
