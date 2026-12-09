<p align="center">
  <a href="https://ironleaf.kaitiaki-it.com/"><img src="resources/icon.png" width="96" height="96" alt="Ironleaf"></a>
</p>

<h1 align="center">Ironleaf</h1>

<p align="center">
  <b>Meetings that turn into finished work.</b><br>
  Private notes, decisions and project updates in plain Markdown,<br>
  with your own AI or a local model. Windows and Linux, open source.
</p>

<p align="center">
  <a href="https://github.com/ironleaf-app/ironleaf/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/ironleaf-app/ironleaf?label=release&color=357553"></a>
  <a href="LICENSE"><img alt="Licence: AGPL-3.0-or-later" src="https://img.shields.io/badge/licence-AGPL--3.0--or--later-252A31"></a>
  <img alt="Windows and Linux" src="https://img.shields.io/badge/platforms-Windows%20%7C%20Linux-5D6570">
  <a href="https://github.com/ironleaf-app/ironleaf/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/ironleaf-app/ironleaf/actions/workflows/ci.yml/badge.svg?branch=main"></a>
</p>

<p align="center">
  <a href="https://ironleaf.kaitiaki-it.com/download/"><b>Download</b></a> ·
  <a href="https://ironleaf.kaitiaki-it.com/">Website</a> ·
  <a href="#how-a-meeting-becomes-work">How it works</a> ·
  <a href="#privacy-and-what-leaves-your-pc">Privacy</a> ·
  <a href="#build-from-source">Build from source</a> ·
  <a href="#contributing">Contributing</a>
</p>

<br>

<p align="center">
  <img src="docs/images/meeting-workspace.webp" width="920" alt="A Quarterly planning meeting in Ironleaf: the minutes, three decisions and four actions with owners, beside the timed transcript">
</p>

<p align="center"><sub>A meeting in Ironleaf: minutes, decisions and actions with owners, beside the transcript. Every screenshot uses a fictional sample vault.</sub></p>

<br>

## Why Ironleaf

- **Meetings turn into work.** Decisions and actions written in a meeting note appear on the project page, on Today and in the weekly update, each linked back to where it was said.
- **Plain Markdown files.** Your notes are ordinary `.md` files in a folder you choose. Open them in any editor, back them up like any other files, and leave whenever you like.
- **Your own AI, or none.** Use Anthropic, OpenAI, Google Gemini, Ollama or any OpenAI-compatible endpoint with your own key. Ironleaf works without a model too.
- **Built in, not bolted on.** Today, tasks, projects, people, meetings, dashboards, graph, canvas and 17 packs come with the app.
- **Private by default.** No account and no usage data. AI requests go straight to the provider you set up, and the MCP server is off until you turn it on.
- **Open source and free.** AGPL-3.0, free for personal use, and every update is free.

## How a meeting becomes work

| Step | What happens |
| --- | --- |
| **1. Prepare** | Schedule from the project or a meeting series. The prep view shows the agenda, recent decisions and open actions. |
| **2. Capture** | Record or import a transcript. Correct a timed line during playback and export timestamped text or WebVTT captions. Draft minutes with your configured model. |
| **3. Decide and assign** | Decisions and actions sit in the meeting note with owners and due dates. Tick one on Today and its line in the note is ticked too. |
| **4. It lands in the project** | Actions join the project's next steps and your Today. Decisions appear on the project page with the meeting they came from. |
| **5. Report back** | Review the Weekly update, save email drafts for each recipient, or turn the notes into a one-page brief, a handout or slides. Sending needs a connected mail host. |

<table>
  <tr>
    <td width="50%"><img alt="A kick-off meeting with three tasks, their owners and a due date, and two recorded decisions" src="docs/images/meeting-minutes.webp"></td>
    <td width="50%"><img alt="The Website rebuild project with your next tasks, who you are waiting on and the latest decisions from a meeting" src="docs/images/projects.webp"></td>
  </tr>
  <tr>
    <td align="center"><sub>Tasks with owners, and the decisions, in the meeting note</sub></td>
    <td align="center"><sub>The same work on the project page</sub></td>
  </tr>
  <tr>
    <td width="50%"><img alt="Correcting a speaker's words at 0:06 in a meeting transcript" src="docs/images/transcript-correction-3-0.webp"></td>
    <td width="50%"><img alt="A one-page workshop decision brief open in Ironleaf's PDF reader" src="docs/images/document-reader.webp"></td>
  </tr>
  <tr>
    <td align="center"><sub>Correct a timed transcript line</sub></td>
    <td align="center"><sub>A decision brief made from the notes</sub></td>
  </tr>
</table>

## A tour

### Today and tasks

![Today with a late task, the next task, the day's meeting and a weekly update that is due](docs/images/today.webp)

Today shows the week, the day's meetings, what is due across your notes and what changed. Every tick-box line is
gathered into Late, Today, This week, Later and No date. Tick a task on Today and the line in its note is ticked too,
with Undo. Quick capture sends a thought to today's note or the Inbox.
Open the quick switcher (Ctrl+O) or find every command (Ctrl+K).

### Projects and people

Keep next steps, people, risks, dates and decisions together on the project page. Open the source note from a linked
task or meeting decision. People cards are built from the names already in your projects and meetings: Owes you,
You owe and Met recently.

### Dashboards, graph and canvas

![A workshop dashboard highlights an overdue project action and a budget that needs attention](docs/images/dashboard-live.png)

Open **Dashboards › Build a dashboard** to combine projects, notes, folders, tags and enabled packs. Choose a briefing,
comparison or sequence, and preview the reading layout and the Canvas arrangement before saving. Open the exact overdue
action or the payments behind an over-budget category; **View dashboard** takes you back to the same panel.
[See the builder](docs/images/dashboard-builder.png) · [The same panel on Canvas](docs/images/dashboard-live-canvas.png) ·
[Dashboard guide](docs/DASHBOARDS.md)

Follow a graph connection to the exact passage that created it
([screenshot](docs/images/graph-connections-3-0.webp)), arrange notes on JSON Canvas boards, and drag dated notes on the
timeline to move their date.

### Documents

Open a note and choose **Design with AI**. Choose a report, proposal, one-pager, handout, poster or slide deck. The
studio offers 84 visual references adapted from [Awesome Design MD](https://github.com/VoltAgent/awesome-design-md), and
your brand kit supplies its colours and fonts first. Review each page at actual size and ask for a change with that page
in context. Reports and proposals keep headings with their evidence and repeat table headings across continuation pages.
Ironleaf checks for cut-off content before saving the PDF. Word exports keep headings and tables editable, and PowerPoint
exports keep the slide layout.

Open the examples: [one-page PDF](https://ironleaf.kaitiaki-it.com/examples/workshop-brief.pdf) ·
[facilitator handout](https://ironleaf.kaitiaki-it.com/examples/workshop-handout.pdf) ·
[editable slides](https://ironleaf.kaitiaki-it.com/examples/workshop-slides.pptx). The native reader fits PDFs to the
whole page, displays Word content and workbook sheets, and offers a text view of each PowerPoint slide.

### Packs

Choose packs under **Settings › Packs**. Enabled packs appear in the sidebar; turning one off hides its workspace and
keeps its files. From an enabled pack, open **Pack settings** for its own controls or **Pack actions** for the assistant.
[See all 17 packs in action](docs/PACK-WORKFLOWS.md), each with a worked example and a screenshot from the running app.

| For | Packs |
| --- | --- |
| Daily life | Health, Family, Money, Papers, House, Cars, Trips, Goals, Lists |
| Work | Career, Meetings, Weekly, Sites, Suppliers, Business, Systems, Publications |

### Bring your notes

Open any folder of Markdown as a vault, or import an export from Notion, Evernote, Google Keep, Readwise, Logseq or
Roam. A repeat import does not make copies.

## AI, your way

The built-in assistant answers questions with sources, looks up decisions and works across enabled packs. With approval
on, it shows the proposed fields so you can edit them before an action is applied. Built-in Pack actions run locally,
even without a model.

Choose a provider in **Settings › AI**: Anthropic, OpenAI, Google Gemini, Ollama or any OpenAI-compatible endpoint. Note
privacy controls and chat scope limit the context sent to that provider.

For external assistants, use **Settings › Connect an AI**. The MCP server starts disabled and defaults to read-only when
enabled. Clients connect with the `ironleaf mcp` command or a token-protected loopback URL. Read-and-write access is
optional. Private notes and secrets are excluded. See the [MCP setup and tool reference](docs/MCP.md) for supported
clients (including Claude Desktop, Claude Code, Cursor and VS Code), permissions and activity history.

## How it compares

Good tools, different jobs. This is where Ironleaf fits.

| | Ironleaf | Obsidian | Notion | Logseq |
| --- | --- | --- | --- | --- |
| Where your notes live | Markdown files in a folder you choose | Markdown files on your device | Notion's servers | On your device |
| Source code | Open source, AGPL-3.0 | Closed source | Closed source | Open source, AGPL-3.0 |
| Meetings into tasks, decisions and project updates | Built in | Community plugins | Templates and Notion AI | By hand or plugins |
| AI | Your key or a local model, built in | Community plugins | Notion AI (Notion's service) | Community plugins |
| Account needed | No | No | Yes | No |
| Runs on | Windows, Linux | Windows, macOS, Linux, iOS, Android | Web, desktop, mobile | Windows, macOS, Linux, iOS, Android |

<sub>From each product's public information, December 2026. Obsidian, Notion and Logseq are trademarks of their owners.
Ironleaf is not affiliated with or endorsed by the makers of other notes apps.</sub>

Ironleaf has no Mac or phone app. Your notes are plain files, so another Markdown app on your phone can read them.

## Privacy and what leaves your PC

| What | Where it goes |
| --- | --- |
| **Your notes** | Nowhere, unless you send them. They are Markdown files in a folder you choose. |
| **Usage data** | None. The app does not send your notes, file names or what you do in your vault. |
| **Update checks** | A small signed release list from the website. New versions download from GitHub and are checked against the signed size and SHA-256 before they install. |
| **AI requests** | Directly to the provider you configure, limited by note privacy and chat scope. A local model keeps them on your PC. |
| **MCP** | Off until you enable it, read-only by default, private notes and secrets excluded. A connected client may send what it reads to its own service. |
| **Sync (optional)** | End-to-end encrypted; the server never sees note names or contents. |

Security in the app: the window runs sandboxed with context isolation and no Node; every request is checked to come
from Ironleaf's own window; paths cannot leave the notes folder (symlinks included); deleting goes to the Recycle Bin;
raw HTML in notes and answers is never run; the packaged window has a strict Content Security Policy; web links open in
the browser. See the [privacy policy](https://ironleaf.kaitiaki-it.com/privacy/).

## Download

Ironleaf is free, and so is every update. Get the Windows installer or the Linux AppImage from the
[latest GitHub release](https://github.com/ironleaf-app/ironleaf/releases/latest) or the
[Ironleaf website](https://ironleaf.kaitiaki-it.com/download/). Installed copies update themselves inside the app:
they read a small signed release list from the website and download the files from GitHub, checking each against the
signed size and SHA-256.

- **Windows**: Windows 10 and 11, 64-bit. If SmartScreen shows "Windows protected your PC", check the file came from the
  official release before choosing More info and Run anyway.
- **Linux**: an AppImage for 64-bit distributions. Make it executable, then open it.

On first start, pick an empty folder for a new vault or open a folder of Markdown you already have.

## Plans

Everything one person needs on their own computer is free. Signing in is optional and only needed for these; your
notes never need an account. Prices are in Australian dollars, GST included.

| Plan | Price | What it adds |
| --- | --- | --- |
| Community | Free | Every personal feature and every update |
| Supporter | A$49 once | Says thank you and shows a Supporter mark in the app |
| Ironleaf Sync | A$6 a month or A$60 a year | End-to-end encrypted sync across your PCs |
| Ironleaf Teams | A$14 per person a month, from 3 | Shared team vaults, members and roles, a team policy on every member's PC |
| Enterprise | [Talk to us](https://ironleaf.kaitiaki-it.com/enterprise/) | Commercial licence (no AGPL obligations), managed deployment, governance and support |

See [pricing](https://ironleaf.kaitiaki-it.com/pricing/) and [docs/EDITIONS.md](docs/EDITIONS.md). Paid plans pay for
development; they are never needed for updates.

## Build from source

Needs Node.js 22 or later and git. On Linux the app needs the usual Electron libraries; the UI walks need `xvfb-run`.

```bash
git clone https://github.com/ironleaf-app/ironleaf.git
cd ironleaf
npm ci                 # also applies the small patch in tools/pi-ai-patches (postinstall)
npm run dev            # the app, with hot reload
npm run typecheck
npm run build          # main, preload and window into out/
npm start              # the built app
```

Installers (AppImage, Windows NSIS) are made by `tools/release.mjs`; see [docs/RELEASING.md](docs/RELEASING.md).
Official builds are signed by Kaitiaki IT; a build you make yourself only updates from where you point it.

### Run the tests

```bash
npm run test:fast      # the unit checks that need no window: what CI runs on Linux and Windows
npm test               # everything, including the UI walks that start the built app (Linux: under xvfb-run)
```

### How it is put together

```
src/
  main/       the window, the notes folder (vault.ts: every path kept inside it; atomic writes; watching), the index
              (links, backlinks, graph, search, retrieval), file recovery, settings, AI providers, the local MCP
              server, the tray, signed updates, the optional account, Sync and Teams clients
  preload/    the only calls the window can make
  renderer/   the window: workspace (tabs, splits, sidebars), the editor (CodeMirror 6 with Live Preview), pages
              (Today, Projects, People, Meetings, Tasks), canvas, graph, settings
  shared/     types, preferences, Markdown helpers, search, properties and dates used by both sides
```

## Contributing

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Contributors sign the
[Contributor Licence Agreement](CLA.md) once, on their first pull request (a bot asks). Please follow the
[Code of Conduct](CODE_OF_CONDUCT.md).

**Built with AI assistance.** The Ironleaf team builds Ironleaf with AI coding assistants, under human review: every
change is read, tested and merged by a maintainer, and the same checks (typecheck, build and the test suite in CI) apply
to all code, whoever or whatever wrote it.

## Security

Please report vulnerabilities privately to **security@kaitiaki-it.com** or through
[GitHub private vulnerability reporting](https://github.com/ironleaf-app/ironleaf/security/advisories/new),
never in a public issue. See [SECURITY.md](SECURITY.md).

## Licence and trademarks

The code is licensed under **AGPL-3.0-or-later** ([LICENSE](LICENSE)); bundled third-party software keeps its own
licences ([THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), [ASSETS.md](ASSETS.md)). If you run a modified Ironleaf
for others over a network, the AGPL asks you to offer them its source. Organisations that cannot accept the AGPL can
get a commercial licence ([docs/EDITIONS.md](docs/EDITIONS.md)).

"Ironleaf" and the leaf logo are trademarks of Kaitiaki IT Pty Ltd, the publisher of Ironleaf (Melbourne, Australia).
The licence covers the code, not the name or logo: a fork you distribute must use another name and icon. See
[TRADEMARKS.md](TRADEMARKS.md).
