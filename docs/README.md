# Guides

## Using Ironleaf

| Guide | What it covers |
| --- | --- |
| [Tasks](TASKS.md) | Writing tasks, and where they show up |
| [Documents and drawings](DOCUMENTS.md) | Design, drawings in a note, and moving its parts about |
| [Dashboards](DASHBOARDS.md) | Building a dashboard |
| [Packs](PACKS.md) | What is inside the 17 packs |
| [Projects](PROJECTS.md) | The file behind a project's page |
| [How a note is written](FORMAT.md) | What Ironleaf puts in your files for colours, tables, pictures and pages |
| [Blocks of your own](BLOCKS.md) | Small working things in a note, and how to write one |
| [Connect an AI](MCP.md) | Letting another AI app read and write your notes |
| [Plugins](PLUGINS.md) | Adding your own command or card |
| [The command line and links](CLI-AND-LINKS.md) | The `ironleaf` command and `ironleaf://` links |
| [Sync](SYNC.md) | How Ironleaf Sync works |
| [Editions](EDITIONS.md) | What is free and what is paid |

## Helping build it

Start with [CONTRIBUTING](../CONTRIBUTING.md), then:

| Guide | What it covers |
| --- | --- |
| [Design rules](DESIGN.md) | How Ironleaf looks, feels and reads |
| [Clean room](CLEAN-ROOM.md) | What may go into Ironleaf, and what may not |
| [Maintaining](MAINTAINING.md) | What happens to a pull request |
| [Releasing](RELEASING.md) | How a release is made |
| [Drawings](DRAWING-FORMAT.md) | The drawing file format |
| [The asset store](ASSETS-STORE.md) | How files and pictures are kept |

## Where things are in the code

Ironleaf has two sides. The **main side** reads and writes files. The **window** is what you see, and it has no way to
touch a file itself: it asks the main side through one bridge.

| Folder | What is in it |
| --- | --- |
| `src/main` | The main side: files, search, AI connections, updates |
| `src/preload` | The bridge: everything the window may ask for |
| `src/renderer/src` | The window, in React |
| `src/shared` | Rules both sides use, with no window and no files. The easiest place to start |
| `extensions/clipper` | The web clipper for Chrome and Edge |
| `tests` | One file for each thing tested |
| `tools` | Building and releasing |

Inside the window:

| Folder | What is in it |
| --- | --- |
| `desk` | The window itself: the desk, the line at the bottom, the contents, and one file in `desk/sheets` for each kind of page |
| `desk/kit` | The parts every page is made of: rows, parts, buttons, slips |
| `desk/css` | The look. Every colour, size and space is in `tokens.css` |
| `desk/map` | The map of how notes join up |
| `editor` | The note editor |
| `components`, `views` | Pieces used in more than one place, saved views, the canvas and the PDF reader |
| `state` | What the window remembers, and what each command does |

### Good places to look first

| To change | Look in |
| --- | --- |
| What a page looks like | `src/renderer/src/desk/sheets`, then [the design rules](DESIGN.md) |
| A look, or a new one | `src/shared/looks.ts`, then [what a look must pass](DESIGN.md#5-looks) |
| How a task line is read | `src/shared/find-tasks.ts`, `src/shared/note-task.ts` |
| How a project page is read and written | `src/shared/project-file.ts` |
| How a note's links are read | `src/shared/markdown.ts`, `src/main/indexer.ts` |
| What the line at the bottom can do | `src/renderer/src/state/commands.ts` |
| A ready-made template | `src/shared/template-gallery.ts` |
| A drawing, or a new kind of one | `src/shared/figure` |
| A kind of document, or a style | `src/shared/press/kinds.ts`, `src/shared/press/styles.ts` |
| How a page is taken apart and put back | `src/shared/mould` |
| What a plugin can do | `src/main/plugins.ts`, `src/shared/plugins.ts` |
| What a connected AI can do | `src/main/agent-access.ts` |

Most files start with a comment saying what they are for.
