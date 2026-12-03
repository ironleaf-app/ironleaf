<h1 align="center">Ironleaf</h1>

<p align="center"><b>A local Markdown workspace for projects, meetings and the documents you share.</b></p>

<p align="center">
  <a href="https://github.com/ironleaf-app/ironleaf/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/ironleaf-app/ironleaf/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="Licence: AGPL-3.0-or-later" src="https://img.shields.io/badge/licence-AGPL--3.0--or--later-blue"></a>
  <a href="https://github.com/ironleaf-app/ironleaf/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/ironleaf-app/ironleaf?label=release"></a>
  <img alt="Windows and Linux" src="https://img.shields.io/badge/platforms-Windows%20%7C%20Linux-lightgrey">
</p>

<p align="center">
  <a href="https://ironleaf.kaitiaki-it.com/download/"><b>Download Ironleaf</b></a> ·
  <a href="https://ironleaf.kaitiaki-it.com/">Product tour</a> ·
  <a href="#build-a-dashboard">Dashboard Studio</a> ·
  <a href="docs/MCP.md">Connect an AI</a> ·
  <a href="#build-from-source">Build from source</a> ·
  <a href="#how-ironleaf-is-funded">How it is funded</a>
</p>

![The Today dashboard in Ironleaf with due tasks, scheduled meetings and enabled packs in the sidebar](docs/images/today.webp)

Ironleaf is a free, open-source workspace for Windows and Linux. Choose a folder and keep your notes as
ordinary Markdown files on your computer. From the same files, Ironleaf brings together your day, projects,
meetings and the people you work with. You can use the personal app without an account.

A meeting decision can become a task with an owner, appear on the project page and supply the evidence for a report. Open the linked note when you need the original wording.

## What you can do

- **Plan and capture**. See due tasks and upcoming meetings in Today, tick tasks without opening each note,
  and send quick captures to the Inbox for filing.
- **Run projects**. Keep next steps, people, risks, dates and decisions together. Open the source note from a
  linked task or meeting decision.
- **Take a meeting from prep to follow-up**. Schedule from the project, prepare the agenda, record and transcribe,
  capture decisions and assigned tasks, then review a Weekly update or save individual email drafts.
  Correct a timed line during playback and export timestamped text or WebVTT captions. AI-generated minutes
  require a configured model. Sending requires a connected mail host.
- **Turn on the Packs you need**. Enabled packs appear in the sidebar and link back to their own settings.
  See [the complete pack list](#packs) below.
- **Write and find**. Use links, properties, tags and Live Preview, find notes by text or meaning, or arrange
  them in the graph, timeline and JSON Canvas boards. Follow a graph connection to the exact passage
  that created it. Open the quick switcher (Ctrl+O) or find every command (Ctrl+K).
- **Use an assistant on your terms**. Ask questions with sources, look up decisions and work across enabled
  packs. Run built-in Pack actions locally, even without a model. With approval enabled, review and edit a
  proposed action before applying it. Connect a compatible external assistant through MCP if you choose.

<table>
  <tr>
    <td width="50%"><img alt="Bakery kick-off meeting with assigned tasks and decisions" src="docs/images/meeting-minutes.webp"></td>
    <td width="50%"><img alt="A project page with its status, next steps and linked people" src="docs/images/projects.webp"></td>
  </tr>
  <tr>
    <td align="center">Meetings, through to follow-up</td>
    <td align="center">Project status and next steps</td>
  </tr>
  <tr>
    <td width="50%"><img alt="Packs settings and enabled packs in the sidebar" src="docs/images/packs.png"></td>
    <td width="50%"><img alt="The assistant shows editable fields for a meeting before applying the proposed action" src="docs/images/assistant.png"></td>
  </tr>
  <tr>
    <td align="center">Choose the packs that appear in your workspace</td>
    <td align="center">Review a proposed pack action in the assistant</td>
  </tr>
</table>

[Follow a written connection in the graph](docs/images/graph-connections-3-0.webp) · [Correct a timed transcript line](docs/images/transcript-correction-3-0.webp)

All screenshots use fictional sample vaults. The assistant example uses a scripted demo model.

## Build a dashboard

Open **Dashboards › Build a dashboard** to combine projects, notes, folders, tags and enabled packs. Choose a briefing, comparison or sequence. Preview the reading layout and the Canvas arrangement before saving. You can also start from a project’s menu or ask a connected assistant to build a dashboard from named sources. [See the builder](docs/images/dashboard-builder.png)

![A workshop dashboard highlights an overdue project action and a budget that needs attention](docs/images/dashboard-live.png)

In the workshop fitout example, the team can open the exact overdue action or review the payments behind an over-budget category. The dashboard reads its sources as they change. Open any panel on Canvas to see its position and linked cards. **View dashboard** takes you back to that panel. [See the same panel on Canvas](docs/images/dashboard-live-canvas.png)

## From workshop notes to a decision brief

![A one-page workshop brief open in the native PDF reader, showing pilot attendance, a revised session plan and action owners](docs/images/document-reader.webp)

The pilot filled 24 of 30 places. In the brief, the organiser can see the evidence, the decision to repeat the workshop and who needs to book the room. Open the [one-page PDF](https://ironleaf.kaitiaki-it.com/examples/workshop-brief.pdf), [facilitator handout](https://ironleaf.kaitiaki-it.com/examples/workshop-handout.pdf) or [editable slides](https://ironleaf.kaitiaki-it.com/examples/workshop-slides.pptx).

Design with AI supports reports, proposals, one-pagers, handouts, posters and slides. Choose a page, inspect it at actual size and ask for a change with that page in context. Reports and proposals keep headings with their evidence and repeat table headings across continuation pages. Ironleaf checks for cut-off content before saving the PDF. Word exports keep the composed headings and tables editable, and PowerPoint exports preserve the slide layout. The native reader fits PDFs to the whole page, displays Word content and workbook sheets, and offers a text view of each PowerPoint slide.

## Packs

[See all 17 packs in action](docs/PACK-WORKFLOWS.md), including a bill lookup, a project-linked meeting and a weekly handover. Every pack has a worked example and a screenshot from the running app.

| For | Packs |
| --- | --- |
| Daily life | Health, Family, Money, Papers, House, Cars, Trips, Goals, Lists |
| Work | Career, Meetings, Weekly, Sites, Suppliers, Business, Systems, Publications |

Choose packs under **Settings › Packs**. Turning a pack off hides its workspace and keeps its files.
From an enabled pack, open **Pack settings** for its own controls or **Pack actions** for the assistant.

## Download

Download the free Community build for Windows or Linux from the
[Community release on GitHub](https://github.com/ironleaf-app/ironleaf/releases/tag/v3.0.2-bridge).
Official updates are included with a paid plan. Sign in under **Settings › Account and plan** to receive updates
in the app. Older installations receive a one-time compatibility update automatically.
Paid users can also get an installer from their [Ironleaf account](https://ironleaf.kaitiaki-it.com/account/billing/#updates).
[GitHub releases](https://github.com/ironleaf-app/ironleaf/releases) carry the release notes and corresponding source.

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

## Run the tests

```bash
npm run test:fast      # the unit checks that need no window: what CI runs on Linux and Windows
npm test               # everything, including the UI walks that start the built app (Linux: under xvfb-run)
```

## Design a document

Open a note and choose **Design with AI**. Choose a report, proposal, one-pager, handout, poster or slide deck. The studio offers 84 visual references adapted from [Awesome Design MD](https://github.com/VoltAgent/awesome-design-md). Your brand kit supplies its colours and fonts first. Review the rendered pages before saving a PDF or an available Office format.

## Connect an AI over MCP

The built-in assistant supports Anthropic, OpenAI, Google Gemini, Ollama and compatible endpoints.
Choose a provider in **Settings › AI**. Note privacy controls and chat scope limit the context sent to that provider.

For external assistants, use **Settings › Connect an AI**. The MCP server starts disabled and defaults
to read-only when enabled. Clients can connect using the `ironleaf mcp` command or a token-protected
loopback URL. Read-and-write access is optional. Private notes and secrets are excluded.
See the [MCP setup and tool reference](docs/MCP.md) for supported clients, permissions and activity history.

## How Ironleaf is funded

Ironleaf is made by Kaitiaki IT Pty Ltd (Melbourne, Australia). The app is free and open source, and everything one
person needs on their own computer stays free. Development is paid for by:

- **Supporter**: an optional one-off purchase that says thank you and shows a Supporter mark in the app.
- **Ironleaf Sync**: end-to-end encrypted sync of your notes across your PCs (the server never sees names or contents).
- **Ironleaf Teams**: shared team vaults, members and roles, and a team policy applied on every member's PC.
- **Enterprise licence**: a commercial licence (no AGPL obligations), managed deployment, governance and support for
  organisations. See [docs/EDITIONS.md](docs/EDITIONS.md).

Signing in is optional and only needed for these; your notes never need an account.

## How it is put together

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

Security: the window runs sandboxed with context isolation and no Node; every request is checked to come from
Ironleaf's own window; paths cannot leave the notes folder (symlinks included); deleting goes to the Recycle Bin; raw
HTML in notes and answers is never run; the packaged window has a strict Content Security Policy; web links open in
the browser.

Ironleaf is not affiliated with or endorsed by the makers of other notes apps.

## Licence and trademarks

The code is licensed under **AGPL-3.0-or-later** ([LICENSE](LICENSE)); bundled third-party software keeps its own
licences ([THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), [ASSETS.md](ASSETS.md)). If you run a modified Ironleaf
for others over a network, the AGPL asks you to offer them its source. Organisations that cannot accept the AGPL can
get a commercial licence ([docs/EDITIONS.md](docs/EDITIONS.md)).

"Ironleaf" and the leaf logo are trademarks of Kaitiaki IT Pty Ltd. The licence covers the code, not the name or
logo: a fork you distribute must use another name and icon. See [TRADEMARKS.md](TRADEMARKS.md).

## Contributing

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Contributors sign the
[Contributor Licence Agreement](CLA.md) once, on their first pull request (a bot asks). Please follow the
[Code of Conduct](CODE_OF_CONDUCT.md).

**Built with AI assistance.** Kaitiaki IT builds Ironleaf with AI coding assistants, under human review: every change
is read, tested and merged by a maintainer, and the same checks (typecheck, build and the test suite in CI) apply to
all code, whoever or whatever wrote it.

## Security

Please report vulnerabilities privately to **security@kaitiaki-it.com** or through
[GitHub private vulnerability reporting](https://github.com/ironleaf-app/ironleaf/security/advisories/new),
never in a public issue. See [SECURITY.md](SECURITY.md).
