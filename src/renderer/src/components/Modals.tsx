// The quick switcher (Ctrl+O), the command list (Ctrl+K), and the screen shown when no folder of notes is open.

import { FirstRunTeams } from './teams/TeamEntry';
import { useEffect, useMemo, useRef, useState } from 'react';
import { entityRefKey, type EntityRef, type OmniHit } from '../../../shared/entity-ref';
import type { PluginCommandView } from '../../../shared/plugins';
import { fileHitsSection } from './FileHits';
import { Icon, type IconName } from './Icon';
import { openMenu } from './Menu';
import { fuzzyFilter, fuzzyFilterLower, pagesFirst, strongerFirst } from '../lib/fuzzy';
import { matchFindCommands } from '../../../shared/find-words';
import { formatHotkey } from '../lib/hotkeys';
import * as A from '../state/actions';
import { draftInChat, sendChat } from '../state/chat';
import { available, COMMANDS, type Command, commandContext, hotkeyOf, listedCommands, noteCommandUsed, recentCommands } from '../state/commands';
import { entityKindIcon, entityKindLabel, openEntity } from '../state/entityNav';
import { showSide } from '../state/fit';
import { getWorkspace } from '../state/layout';
import { omniQuick } from '../state/omni';
import { showError, toast, useApp } from '../state/store';
import { pluginCommands } from '../state/plugins';
import { Picker, type PickerItem } from './Picker';
import { DemoInside, ImportApps, PathCard, type ImportApp } from './FirstRun';
import { VaultMark } from '../panels/Places';
import { DOCS_FOLDER, isDocNote } from '../../../shared/doc-file';
import { modulesOn } from '../../../shared/life-modules';
import { openTypePage, newNoteOfType, useNoteTypes } from '../state/noteTypes';
import { openModule, useModules } from '../state/modules';
import { packPaletteRows, typePaletteRows } from '../lib/paletteRows';
import { isProjectProps } from '../../../shared/project-file';
import { PROJECT_TABS } from '../views/project/memory';
import { requestSearch } from '../state/modals';
import { isPrivatePath } from '../../../shared/private';
import { isViewPath, viewName } from '../../../shared/views';
import { quietPath } from '../state/areas';

/** Derives a canonical EntityRef for a local note entry in Quick Open. */
function noteEntityRef(n: { path: string; title: string; props?: Record<string, unknown> }): EntityRef {
  if (isProjectProps(n.props)) return { kind: 'project', path: n.path, title: n.title };
  const t = String(n.props?.type ?? '').trim().toLowerCase();
  if (t === 'client') return { kind: 'client', path: n.path, title: n.title };
  if (t === 'person' || t === 'organisation' || t === 'organization') return { kind: 'person', path: n.path, title: n.title };
  if (t === 'meeting' || t === 'meeting-series') return { kind: 'meeting', path: n.path, title: n.title };
  return { kind: 'note', path: n.path, title: n.title };
}

/** Derives a canonical EntityRef for a local non-note vault file. */
function fileEntityRef(f: { rel: string; kind: string }): EntityRef {
  if (f.kind === 'canvas' || /\.canvas$/i.test(f.rel)) return { kind: 'canvas', path: f.rel, title: A.titleOf(f.rel) };
  if (/\.pdf$/i.test(f.rel)) return { kind: 'pdf', path: f.rel, title: A.nameOf(f.rel) };
  if (isViewPath(f.rel)) return { kind: 'view', path: f.rel, title: viewName(f.rel) };
  return { kind: 'file', path: f.rel, title: A.nameOf(f.rel) };
}

/** Find a note, person, client, project, canvas, view, notebook, tag, comment or file; plain = here, Ctrl/Cmd = tab, Alt = beside, Shift = pop-out. */
export function QuickSwitcher({ onClose }: { onClose(): void }) {
  const notes = useApp((s) => s.notes);
  const files = useApp((s) => s.files);
  const canEdit = useApp((s) => s.canEdit);
  const recent = getWorkspace().recent;
  const fileHits = useMemo(() => fileHitsSection(), []);
  const [query, setQuery] = useState('');
  const [omni, setOmni] = useState<{ query: string; hits: OmniHit[] }>({ query: '', hits: [] });
  const refById = useRef<Map<string, EntityRef>>(new Map());

  // Query the unified omni-index (debounced ~60ms) to surface people without notes, clients by ABN/entity,
  // canvas card matches, comments, saved views, notebooks and tags alongside instant local note filtering.
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setOmni({ query: '', hits: [] });
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      void omniQuick(q, 24).then((hits) => {
        if (alive) setOmni({ query: q, hits });
      });
    }, 60);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query]);

  // The matching words once per notes change (t102, 9 Nov 2026): each keystroke rebuilt them for
  // every row. The open rows and the quiet ones part here too, never filtered per keystroke.
  const entries = useMemo(() => {
    // Notes opened lately first (newest first), then the rest by when they last changed.
    const rank = (p: string) => {
      const at = recent.indexOf(p);
      return at < 0 ? Infinity : at;
    };
    const byTime = [...notes].sort((a, b) => rank(a.path) - rank(b.path) || b.mtime - a.mtime);
    // 3.2: every row carries the same icon slot, and a doc's words stay one clamped line.
    const list: { id: string; label: string; detail?: string; match: string; icon?: IconName; quiet?: boolean; ref: EntityRef }[] = [];
    for (const n of byTime) {
      const ref = noteEntityRef(n);
      // Templates and the Library's things (Wave 4) wait at the end, found only when their name is typed.
      if (quietPath(n.path)) {
        list.push({ id: n.path, label: n.title, detail: `Library · ${n.path.includes('/') ? n.path.slice(0, n.path.lastIndexOf('/')) : ''}`, match: n.title.toLowerCase(), icon: 'bookmark', quiet: true, ref });
        continue;
      }
      const folder = n.path.includes('/') ? n.path.slice(0, n.path.lastIndexOf('/')) : undefined;
      const icon: IconName = ref.kind === 'note' ? 'doc' : entityKindIcon(ref.kind);
      // A doc says it is one, with its line on what it is (src/shared/doc-file.ts).
      if (isDocNote(n.path, n.props, DOCS_FOLDER)) {
        const about = typeof n.props?.about === 'string' ? n.props.about.split('\n')[0].trim() : '';
        list.push({ id: n.path, label: n.title, detail: about ? `Doc · ${about}` : 'Doc', match: `${n.title} doc ${about ? `Doc · ${about}` : 'Doc'}`.toLowerCase(), icon: 'doc', ref });
      } else list.push({ id: n.path, label: n.title, detail: folder, match: (folder ? `${n.title} ${folder}` : `${n.title} `).toLowerCase(), icon, ref });
      for (const alias of n.aliases) list.push({ id: `${n.path}\u0000${alias}`, label: alias, detail: `→ ${n.title}`, match: `${alias} → ${n.title}`.toLowerCase(), icon, ref });
    }
    for (const f of files) {
      if (f.kind === 'note') continue;
      const ref = fileEntityRef(f);
      list.push({ id: f.rel, label: A.nameOf(f.rel), detail: f.rel.includes('/') ? f.rel.slice(0, f.rel.lastIndexOf('/')) : undefined, match: (f.rel.includes('/') ? `${A.nameOf(f.rel)} ${f.rel.slice(0, f.rel.lastIndexOf('/'))}` : `${A.nameOf(f.rel)} `).toLowerCase(), icon: f.kind === 'canvas' ? 'canvas' : entityKindIcon(ref.kind), ref });
    }
    return { open: list.filter((e) => !e.quiet), quiet: list.filter((e) => e.quiet) };
  }, [notes, files]);
  return (
    <Picker
      placeholder="Find notes, people, clients, canvases, tags…"
      shiftCreatesExtra={false}
      onQueryChange={setQuery}
      items={(q) => {
        const trimmed = q.trim();
        const local = [...fuzzyFilterLower(entries.open, q, (e) => e.match, 60), ...(trimmed ? fuzzyFilterLower(entries.quiet, q, (e) => e.match, 8) : [])];
        const map = new Map<string, EntityRef>();
        const seenKeys = new Set<string>();
        const seenWholePaths = new Set<string>();
        const rows: PickerItem[] = [];

        for (const e of local) {
          const k = entityRefKey(e.ref);
          seenKeys.add(k);
          if (e.ref.path) seenWholePaths.add(e.ref.path);
          map.set(e.id, e.ref);
          rows.push({
            id: e.id,
            label: e.label,
            detail: e.detail,
            ...(e.icon ? { icon: e.icon } : {}),
            ...(e.ref.kind !== 'note' ? { hint: <span className="tag slate">{entityKindLabel(e.ref.kind)}</span> } : {}),
          });
        }

        if (trimmed && omni.query === trimmed && omni.hits.length) {
          for (const hit of omni.hits) {
            const k = entityRefKey(hit.ref);
            if (seenKeys.has(k)) continue;
            const specific = !!(hit.ref.nodeId || hit.ref.threadId || hit.ref.line !== undefined || hit.ref.page !== undefined);
            if (!specific && hit.ref.path && seenWholePaths.has(hit.ref.path)) continue;
            seenKeys.add(k);
            if (!specific && hit.ref.path) seenWholePaths.add(hit.ref.path);
            const id = `omni:${k}`;
            map.set(id, hit.ref);
            const badge = hit.ref.kind === 'notebook' ? 'Research Notebook' : entityKindLabel(hit.ref.kind);
            rows.push({
              id,
              label: hit.title,
              detail: hit.subtitle || undefined,
              sub: hit.snippet || undefined,
              icon: entityKindIcon(hit.ref.kind),
              hint: <span className="tag slate">{badge}</span>,
            });
          }
        }

        refById.current = map;
        return rows;
      }}
      more={fileHits.more}
      onPick={(item, { shift, mod, alt }) => {
        onClose();
        if (fileHits.pick(item.id, mod)) return;
        const ref = refById.current.get(item.id) ?? { kind: 'note' as const, path: item.id.split('\u0000')[0] };
        openEntity(ref, { event: { ctrlKey: mod, altKey: alt, shiftKey: shift } });
      }}
      extraRow={(q) => {
        const name = q.trim();
        if (!name || !canEdit || notes.some((n) => n.title.toLowerCase() === name.toLowerCase())) return null;
        return {
          label: `Make a note called “${name}”`,
          run: () => {
            onClose();
            void newNoteOfType(undefined, { folder: name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : undefined, title: name.split('/').pop(), ask: false });
          },
        };
      }}
      footer={
        <span style={{ display: 'flex', gap: 16, width: '100%', alignItems: 'center' }}>
          <span><kbd>↑↓</kbd> move</span> <span><kbd>↵</kbd> open</span> <span><kbd>alt</kbd> beside</span> <span><kbd>shift</kbd> pop out</span> <span><kbd>esc</kbd> close</span>
          <span style={{ marginLeft: 'auto' }}>Ctrl+K lists every command</span>
        </span>
      }
      onClose={onClose}
    />
  );
}

type AskMode = 'ask' | 'find' | 'do';

// A change time's day words, kept (the date words never change for one mtime). One formatter, not one
// per row (t102, 9 Nov 2026): toLocaleDateString builds its formatter on every call, and six rows cost
// each keystroke two thirds of its time.
const dayFmt = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short' });
const dayWords = new Map<number, string>();

/** Every command id, for the find-words synonyms (setups): ids from other workers wait quietly. */
const ALL_COMMAND_IDS: string[] = COMMANDS.map((c) => c.id);

export function CommandPalette({ onClose }: { onClose(): void }) {
  const ctx = commandContext();
  // Read once (t102, 9 Nov 2026): the lists below do not follow the typed words, but every keystroke rebuilt
  // them — each command asked whether it shows, each type resolved. The palette closes on any action, so the
  // tab behind it cannot change while it stands.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const recent = useMemo(() => recentCommands(), []);
  const files = useApp(s => s.files);
  const linkedFiles = useMemo(() => files.filter((file) => (file.kind === 'canvas' || isViewPath(file.rel)) && !quietPath(file.rel) && !isPrivatePath(file.rel)), [files]);
  const notes = useApp((s) => s.notes);
  const canEdit = useApp((s) => s.canEdit);
  // Ask, Find and Do with the scope (4 Nov 2026): the middle Ask box's bar, kept in the header bar's
  // panel in the same words. Find lists BOTH live OmniIndex hits AND matching Commands in one bar.
  const [mode, setMode] = useState<AskMode>('find');
  const [source, setSource] = useState<string | null>(null);
  const [filing, setFiling] = useState(false);
  const [query, setQuery] = useState('');
  const [omni, setOmni] = useState<{ query: string; hits: OmniHit[] }>({ query: '', hits: [] });
  const entityRefById = useRef<Map<string, EntityRef>>(new Map());

  // Live OmniIndex search inside Ctrl+K (debounced ~55ms) so typing ANY query returns notes,
  // clients/ABNs, people, whiteboard cards, comments, PDFs, Research Notebooks, and tags alongside Commands.
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setOmni({ query: '', hits: [] });
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      void omniQuick(q, 24).then((hits) => {
        if (alive) setOmni({ query: q, hits });
      });
    }, 55);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query]);
  // Aliases stay out of the browsing lists (8 Nov 2026, the quiet More): each survivor is found once. With
  // words typed they answer by their own names (t21: each New kind answers in Ctrl+K — search finding the door,
  // not a second door), ranked with everything else.
  const usable = useMemo(() => listedCommands().filter((c) => available(c, ctx)), [ctx.tab, ctx.path, ctx.view, notes, canEdit]);
  // The types and packs More used to list (8 Nov 2026, the quiet More): each answers here by its own name,
  // ranked WITH the commands in the one sort, so an exact kind or pack wins over a weak command match.
  // Projects, Meetings, People and Notes are the bar's own rows, so they are not repeated.
  const noteTypes = useNoteTypes();
  const switches = useModules();
  const typeRows = useMemo(() => typePaletteRows(noteTypes.filter((t) => !['project', 'meeting', 'person', 'note'].includes(t.id))), [noteTypes]);
  const packRows = useMemo(() => packPaletteRows(modulesOn(switches).filter((m) => m.id !== 'meetings')), [switches]);
  type MatchRow = { kind: 'command'; cmd: Command } | { kind: 'kind' | 'pack'; id: string; name: string; icon: IconName; detail?: string };
  const matchable: MatchRow[] = useMemo(
    () => [
      ...usable.map((cmd): MatchRow => ({ kind: 'command', cmd })),
      // An exact shared name opens the enabled pack first. Both destinations are still listed.
      ...packRows.map((r): MatchRow => ({ kind: 'pack', id: r.id, name: r.label, icon: r.icon, detail: 'Pack' })),
      ...typeRows.map((r): MatchRow => ({ kind: 'kind', id: r.id, name: r.label, icon: r.icon, detail: r.detail })),
    ],
    [usable, typeRows, packRows],
  );
  // The aliases by their own names, for typed words only (t21): each New kind answers in Ctrl+K, ranked with
  // everything else. The browsing lists above keep the survivor once.
  const aliasRows: MatchRow[] = useMemo(() => COMMANDS.filter((c) => c.aliasOf && available(c, ctx)).map((cmd): MatchRow => ({ kind: 'command', cmd })), [ctx.tab, ctx.path, ctx.view, notes, canEdit]);
  // Plugins' commands (8.9), read fresh each time the palette opens. A host that knows no plugins answers
  // nothing at all, and the list below reads an array: nothing still means no commands, never a crash.
  const [extra, setExtra] = useState<PluginCommandView[]>([]);
  useEffect(() => {
    void pluginCommands().then((r) => setExtra(r ?? []), () => setExtra([]));
  }, []);
  // With nothing typed, the commands used lately come first, then the rest, then the kinds and packs.
  const matchableOrdered: MatchRow[] = useMemo(
    () => [
      ...usable.filter((c) => recent.includes(c.id)).sort((a, b) => recent.indexOf(a.id) - recent.indexOf(b.id)).map((cmd): MatchRow => ({ kind: 'command', cmd })),
      ...usable.filter((c) => !recent.includes(c.id)).map((cmd): MatchRow => ({ kind: 'command', cmd })),
      ...matchable.filter((r) => r.kind !== 'command'),
    ],
    [usable, matchable, recent],
  );
  // Pages under the commands (8.7 wave 1 polish, 30 Oct 2026, command-palette.png's COMMANDS / PAGES): the notes
  // opened lately with nothing typed, else the notes whose name matches. Project files stay in Open a note.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const recentPaths = useMemo(() => getWorkspace().recent.filter((p) => !p.includes(':')), []);
  // The open notes once (t102, 9 Nov 2026): each keystroke asked every note whether it hides,
  // then rebuilt and lowered every matching line. The lowered line waits here instead.
  const openNotes = useMemo(() => notes.filter((n) => !quietPath(n.path)).map((n) => ({ n, match: `${n.title} ${n.path}`.toLowerCase() })), [notes]);
  const byPath = useApp((s) => s.byPath);
  // Go to a tab of the open project page (t255, 13 Nov 2026): Ctrl+K still finds each section.
  const goRows = (q: string): PickerItem[] => {
    const onProject = ctx.tab.type === 'note' && ctx.path && ctx.tab.mode === 'page' && isProjectProps(byPath.get(ctx.path)?.props);
    if (!onProject || !ctx.path) return [];
    return fuzzyFilter(PROJECT_TABS, q, (t) => `Go to ${t.title}`, 13).map((t) => ({ id: `pjgoto:${t.id}`, section: 'Go to', label: `Go to ${t.title}`, icon: 'forward' as const, hint: '↵ open' }));
  };
  const pageLookupRef = useRef<{ refs: Map<string, EntityRef>; seenKeys: Set<string>; seenWholePaths: Set<string> }>({
    refs: new Map(),
    seenKeys: new Set(),
    seenWholePaths: new Set(),
  });
  const pages = (q: string): PickerItem[] => {
    const refs = new Map<string, EntityRef>();
    const seenKeys = new Set<string>();
    const seenWholePaths = new Set<string>();
    const day = (mtime: number) => {
      const had = dayWords.get(mtime);
      if (had !== undefined) return had;
      const out = dayFmt.format(new Date(mtime));
      if (dayWords.size > 2000) dayWords.clear();
      dayWords.set(mtime, out);
      return out;
    };
    const row = (n: (typeof openNotes)[number]['n']): PickerItem => {
      const ref = noteEntityRef(n);
      const id = `page:${n.path}`;
      const k = entityRefKey(ref);
      seenKeys.add(k);
      seenWholePaths.add(n.path);
      refs.set(id, ref);
      const folder = n.path.includes('/') ? n.path.slice(0, n.path.lastIndexOf('/')) : '';
      return {
        id,
        section: 'Pages',
        label: n.title,
        detail: folder ? `${folder} · ${day(n.mtime)}` : day(n.mtime),
        icon: entityKindIcon(ref.kind),
        hint: <span className="tag slate">{entityKindLabel(ref.kind)}</span>,
      };
    };
    const open = openNotes;
    const rows = !q.trim()
      ? recentPaths
          .map((p) => open.find((e) => e.n.path === p))
          .filter((e): e is (typeof open)[number] => !!e)
          .slice(0, 4)
          .map((e) => row(e.n))
      : fuzzyFilterLower(open, q, (e) => e.match, 8).map((e) => row(e.n));
    pageLookupRef.current = { refs, seenKeys, seenWholePaths };
    return rows;
  };
  // The typed words as the mode's own action, first: Ask puts them to the helper over the scope, Do
  // files them as a task. Find keeps the list as it was, into the full search below. Whole words:
  // palette rows wrap (t207 pass 2).
  const short = (q: string) => q.trim();
  const modeRows = (q: string): PickerItem[] => {
    const words = q.trim();
    if (!words) return [];
    if (mode === 'ask') return [{ id: `ask:${words}`, label: `Ask the assistant about “${short(q)}”`, detail: source ? A.titleOf(source) : 'All notes', icon: 'chat' }];
    if (mode === 'do' && canEdit) return [{ id: `do:${words}`, label: `File “${short(q)}” as a task`, icon: 'task' }];
    return [];
  };
  return (
    <Picker
      placeholder="Ask or find anything…"
      shiftCreatesExtra={false}
      onQueryChange={setQuery}
      items={(q) => {
        const trimmed = q.trim();
        // What people call things (setups, shared/find-words.ts): a synonym names its command even when
        // the name match misses it ("kanban" never matches "New board of notes…" by letters), and the
        // same command is never named twice. Ids no command has yet are skipped.
        const matched = fuzzyFilter(q.trim() ? [...matchable, ...aliasRows] : matchableOrdered, q, (r) => (r.kind === 'command' ? (r.cmd.keywords ? `${r.cmd.name} ${r.cmd.keywords}` : r.cmd.name) : r.name), 80);
        const matchedIds = new Set(matched.filter((r): r is { kind: 'command'; cmd: Command } => r.kind === 'command').map((r) => r.cmd.id));
        const synonymRows: PickerItem[] = trimmed
          ? matchFindCommands(q, ALL_COMMAND_IDS).flatMap((id) => {
            if (matchedIds.has(id)) return [];
            const cmd = COMMANDS.find((c) => c.id === id);
            if (!cmd || !available(cmd, ctx)) return [];
            const keys = hotkeyOf(cmd);
            return [{ id: cmd.id, section: 'Commands', label: cmd.name, icon: cmd.icon, hint: keys ? <kbd>{formatHotkey(keys)}</kbd> : undefined }];
          })
          : [];
        const commandRows: PickerItem[] = [
          // The table's matches read first, in the same list: what the words name outranks letter matches.
          ...synonymRows,
          ...matched.map((r) => {
            if (r.kind !== 'command') return { id: r.id, section: 'Commands', label: r.name, icon: r.icon, detail: r.detail, hint: '↵ open' };
            const keys = hotkeyOf(r.cmd);
            // 3.2: lately used commands stand under their own heading, not tagged one by one on every row.
            const lately = !trimmed && recent.includes(r.cmd.id);
            return { id: r.cmd.id, section: lately ? 'Used lately' : 'Commands', label: r.cmd.name, icon: r.cmd.icon, hint: keys ? <kbd>{formatHotkey(keys)}</kbd> : undefined };
          }),
          ...fuzzyFilter(extra, q, (c) => `${c.title} ${c.pluginName}`, 20).map((c) => ({ id: `plugin:${c.pluginId}:${c.commandId}`, section: 'Commands', label: c.title, icon: 'command' as const, detail: c.pluginName })),
          ...goRows(q),
        ];

        const linkedMatches = trimmed ? fuzzyFilter(linkedFiles, q, (file) => file.rel, 6) : [];
        const linkedRows: PickerItem[] = linkedMatches.map((file): PickerItem => {
          const ref = fileEntityRef(file);
          const saved = isViewPath(file.rel);
          return {
            id: `page:${file.rel}`,
            section: saved ? 'Saved views' : 'Dashboards and canvases',
            icon: entityKindIcon(ref.kind),
            label: saved ? viewName(file.rel) : file.rel.split('/').pop()!.replace(/\.canvas$/i, ''),
            detail: file.rel,
            hint: <span className="tag slate">{entityKindLabel(ref.kind)}</span>,
          };
        });
        const mergedLocal = strongerFirst(q, pages(q), linkedRows, (row) => String(row.label));
        const { refs, seenKeys, seenWholePaths } = pageLookupRef.current;
        for (const file of linkedMatches) {
          const ref = fileEntityRef(file);
          seenKeys.add(entityRefKey(ref));
          seenWholePaths.add(file.rel);
          refs.set(`page:${file.rel}`, ref);
        }

        // Live OmniIndex hits: notes, clients/ABNs, people, whiteboard cards, comments, PDFs, notebooks, tags.
        const omniRows: PickerItem[] = [];
        if (trimmed && omni.query === trimmed && omni.hits.length) {
          for (const hit of omni.hits) {
            const k = entityRefKey(hit.ref);
            if (seenKeys.has(k)) continue;
            const specific = !!(hit.ref.nodeId || hit.ref.threadId || hit.ref.line !== undefined || hit.ref.page !== undefined);
            if (!specific && hit.ref.path && seenWholePaths.has(hit.ref.path)) continue;
            seenKeys.add(k);
            if (!specific && hit.ref.path) seenWholePaths.add(hit.ref.path);
            const id = `omni:${k}`;
            refs.set(id, hit.ref);
            const badge = hit.ref.kind === 'notebook' ? 'Research Notebook' : entityKindLabel(hit.ref.kind);
            omniRows.push({
              id,
              section: 'Matches',
              label: hit.title,
              detail: hit.subtitle || undefined,
              sub: hit.snippet || undefined,
              icon: entityKindIcon(hit.ref.kind),
              hint: <span className="tag slate">{badge}</span>,
            });
          }
        }

        entityRefById.current = refs;
        const pageRows = [...mergedLocal, ...omniRows];
        const label = (row: PickerItem) => (typeof row.label === 'string' ? row.label : '');
        // The table's matches stand above entities; an exactly-named entity still outranks weak letter command matches.
        const commandsFirst = synonymRows.length > 0 || !pagesFirst(q, commandRows.map(label), pageRows.map(label));
        return [...modeRows(q), ...(commandsFirst ? [...commandRows, ...pageRows] : [...pageRows, ...commandRows])];
      }}
      extraRow={(q) => {
        // Joined to the search (8.7 w2c): the typed words jump into full search.
        const words = q.trim();
        if (words.length < 2) return null;
        return {
          label: `Search inside notes for “${words}”`,
          run: () => {
            onClose();
            requestSearch(words);
          },
        };
      }}
      onPick={(item, { shift, mod, alt }) => {
        if (item.id.startsWith('ask:')) {
          onClose();
          const q = item.id.slice('ask:'.length);
          // The right chat panel is the one place to ask (4 Nov 2026, p9-one-ask): the words ask there, in the open.
          showSide('right', 'chat');
          void sendChat(q, source ?? undefined).catch(() => draftInChat(q, source ?? undefined));
          return;
        }
        if (item.id.startsWith('do:')) {
          // The panel stays open until the words are filed (as the box kept them): a failure speaks
          // and the words stay for another try, instead of vanishing with the panel.
          if (filing) return;
          const text = item.id.slice('do:'.length);
          setFiling(true);
          void A.fileTaskText(text).then((filed) => {
            setFiling(false);
            if (filed) onClose();
          });
          return;
        }
        onClose();
        if (item.id.startsWith('pjgoto:')) {
          if (ctx.path) window.dispatchEvent(new CustomEvent('pj-goto', { detail: { path: ctx.path, section: item.id.slice('pjgoto:'.length) } }));
          return;
        }
        const entityRef = entityRefById.current.get(item.id);
        if (entityRef) {
          openEntity(entityRef, { event: { ctrlKey: mod, altKey: alt, shiftKey: shift } });
          return;
        }
        if (item.id.startsWith('page:')) {
          openEntity({ kind: 'note', path: item.id.slice('page:'.length) }, { event: { ctrlKey: mod, altKey: alt, shiftKey: shift } });
          return;
        }
        if (item.id.startsWith('type:')) {
          openTypePage(item.id.slice('type:'.length), mod ? 'tab' : 'current');
          return;
        }
        if (item.id.startsWith('pack:')) {
          openModule(item.id.slice('pack:'.length));
          return;
        }
        if (item.id.startsWith('plugin:')) {
          const [, pluginId, commandId] = item.id.split(':');
          if (pluginId && commandId) void window.nv.plugins.runCommand(pluginId, commandId).then((r) => (r.ok || !r.words ? undefined : toast(r.words))).catch(showError);
          return;
        }
        const cmd = COMMANDS.find((c) => c.id === item.id);
        if (!cmd) return;
        noteCommandUsed(cmd.id);
        void Promise.resolve(cmd.run(commandContext()));
      }}
      footer={
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
          <div className="picker-modes">
            <div className="seg" role="tablist" aria-label="What to do with the words">
              {(['ask', 'find', 'do'] as const).map((m) => (
                <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} title={m === 'ask' ? 'Ask the assistant' : m === 'find' ? 'Find it in your notes' : 'File it as a task'} onClick={() => setMode(m)}>
                  {m === 'ask' ? 'Ask' : m === 'find' ? 'Find' : 'Do'}
                </button>
              ))}
            </div>
            <button
              className="src"
              title={mode === 'ask' ? 'Which notes the assistant reads' : 'The assistant reads these when Asking'}
              aria-haspopup="menu"
              onClick={(e) =>
                openMenu(e.currentTarget, [
                  { label: 'All notes', icon: 'notes', checked: !source, run: () => setSource(null) },
                  ...(recentPaths.length ? [{ separator: true } as const] : []),
                  ...recentPaths.slice(0, 6).map((p) => ({ label: A.titleOf(p), icon: 'doc' as const, checked: source === p, run: () => setSource(p) })),
                ])
              }
            >
              {source ? A.titleOf(source) : 'All notes'} <Icon name="chevronDown" size={12} />
            </button>
          </div>
          <span style={{ display: 'flex', gap: 12, width: '100%', alignItems: 'center', flexWrap: 'wrap' }}>
            <span><kbd>↑↓</kbd> move</span> <span><kbd>↵</kbd> open</span> <span><kbd>ctrl+↵</kbd> tab</span> <span><kbd>alt+↵</kbd> beside</span> <span><kbd>shift+↵</kbd> pop out</span> <span><kbd>esc</kbd> close</span>
            <span style={{ marginLeft: 'auto' }}>Ctrl+K or Ctrl+O anywhere</span>
          </span>
        </div>
      }
      onClose={onClose}
    />
  );
}

export function Welcome({ recent, onPick, onOpenRecent, onDemo, onBring, onTeams, error }: { onTeams(): void; recent: string[]; onPick(): void; onOpenRecent(path: string): void; onDemo(): void; onBring(app: ImportApp, at: HTMLElement): void; error: string | null }) {
  // Choosing, not failing (t156, 9 Nov 2026): with no reason known there is no failure to claim — the person
  // picks their folder, or makes a new one in the window (its picker allows it). 3.1 (9 Dec 2026, the first five
  // minutes): three ways in, side by side — see the demo, bring notes from the app used now, or start with a folder.
  return (
    <div className="welcome fr-welcome">
      <header className="fr-welcome-head">
        <span className="fr-welcome-mark" aria-hidden="true"><VaultMark size={64} /></span>
        <h1>Ironleaf</h1>
        <p className="fr-welcome-tag">Notes, projects, meetings and people in one calm place. Plain files on this PC, yours for good.</p>
      </header>
      {error && (
        <div className="fr-welcome-error" role="alert">
          <p>Ironleaf couldn’t open your notes folder.</p>
          <p className="notice">{error}</p>
        </div>
      )}
      <div className="fr-paths is-welcome">
        <PathCard tone="demo" icon="sparkle" step="See it first" title="Try the demo" words="A small studio’s week, ready in a second: Today, a project at risk, two meetings and the people in them.">
          <DemoInside />
          <button type="button" className="button primary large" onClick={onDemo}>Open the demo</button>
        </PathCard>
        <PathCard tone="bring" icon="download" step="Move in" title="Bring my notes" words="From the app you use now. Links, folders and tasks come with them, and you see what comes in first.">
          <ImportApps compact onPick={onBring} />
          <button type="button" className="button" onClick={(e) => onBring({ id: 'vault', name: 'Markdown vault', mark: 'Md', what: 'A notes folder, links and all' }, e.currentTarget)}>Open a notes folder where it is</button>
        </PathCard>
        <PathCard tone="start" icon="folder" step="Start fresh" title="Start with a folder" words="Your notes live in a folder on this PC. Choose one you have, or make a new one in the window that opens.">
          <ul className="fr-path-points">
            <li><Icon name="check" size={13} /> Any folder of Markdown notes works as it is</li>
            <li><Icon name="check" size={13} /> No account needed; sync and teams only if you want them</li>
            <li><Icon name="check" size={13} /> Any text editor can still open every note</li>
          </ul>
          <button type="button" className="button primary large" onClick={onPick}>Choose a folder of notes</button>
        </PathCard>
      </div>
      <FirstRunTeams openLibrary={onTeams} />
      {recent.length > 0 && (
        <div className="recent">
          <h3>Opened before</h3>
          {recent.map((v) => (
            <button key={v} className="tree-row" onClick={() => onOpenRecent(v)} title={v}>
              <Icon name="folder" size={14} /> {v}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
