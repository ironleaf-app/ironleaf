// The line: one place to write, find or ask. It reads the words as they are typed (line/intent.ts) and says what Enter
// will do before it is pressed; everything else it could mean is a row above, one arrow away. Notes that only mention
// the words come in a moment later, from the full search.

import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { PeoplePart } from '../../../shared/contact-beat';
import type { OmniHit } from '../../../shared/entity-ref';
import { modulesOn, partOn } from '../../../shared/life-modules';
import { isoDay } from '../../../shared/days';
import type { PluginCommandView } from '../../../shared/plugins';
import type { FileKind, ListedFile } from '../../../shared/types';
import { Icon } from '../components/Icon';
import { dictate, fieldTarget } from '../lib/dictation';
import { hotkeyOf, available, COMMANDS, commandContext, listedCommands, noteCommandUsed, runCommand } from '../state/commands';
import { openArea, quietPath, useAreas } from '../state/areas';
import * as A from '../state/actions';
import { askOnly, attachFiles, noteBeside, sendChat, stopChat, useChat } from '../state/chat';
import { openEntity } from '../state/entityNav';
import { openAsk } from '../state/fit';
import { openPeople } from '../state/life';
import { getWorkspace, setWorkspace, useWorkspace } from '../state/layout';
import { openModule, useModules } from '../state/modules';
import { openNotesFolder, openTypePage, useNoteTypes } from '../state/noteTypes';
import { pluginCommands } from '../state/plugins';
import { showError, toast, useApp, usePrefs } from '../state/store';
import * as W from '../state/workspace';
import { formatHotkey } from '../lib/hotkeys';
import { roomOf, type TasksAsk } from '../lib/openRules';
import { settingsFor } from '../lib/settingsSearch';
import { intentWords, nameIn, readLine, type Intent, type LineCommand, type LineContext, type LineNote, type LinePlace, type LineSetting } from './line/intent';
import { useAnswered } from '../parts/find/answered';
import { takeItApart } from '../parts/heap/open';
import { readHeap } from '../parts/heap/read';
import { holds } from '../../../shared/heap/apart';
import { isHeap } from '../../../shared/heap/size';
import { seenWords, type Seen } from '../../../shared/noticed/money/seen';
import type { Answered } from '../../../shared/noticed/find/answer';
import { fullDay, plural } from '../../../shared/noticed/say';
import { Btn, Key, Pick } from './kit/parts';
import { PACK_CALLED, PAGE_PARTS } from './line/parts';
import { OPENERS, PLACES, SAME, SHEET } from './line/places';
import { AddTo, With } from './line/With';
import { heldOnce, keysBack } from './kit/keys';
import { onLineAsked } from './lineFocus';
import { saidTitle } from './work/notes';
import { opening } from '../../../shared/notes-list';
import { dayWords, placeWords, sayWords } from './words';
import { aiHere } from '../state/ai';

type Row = { intent: Intent; say?: string } | { hit: OmniHit } | { seen: Seen } | { told: Exclude<Answered, { is: 'seen' }> } | { holds: string };

/** A note under the name it is said by. What it is called on the disk finds it too. */
function lineNote(n: { path: string; title: string; label?: string; aliases?: string[]; mtime: number }): LineNote {
  const title = saidTitle(n.title, n.label);
  const day = /^\d{4}-\d{2}-\d{2}(?=.)/.exec(n.title)?.[0];
  return { path: n.path, title, aliases: [...(n.aliases ?? []), ...(title === n.title ? [] : [n.title])], folder: [placeWords(n.path.split('/').slice(0, -1).join('/')), ...(day ? [dayWords(day)] : [])].filter(Boolean).join(', '), at: n.mtime };
}

/** What else can be opened by its name: boards and dashboards, saved views, papers and pictures. */
const FILES: Partial<Record<FileKind, string>> = { canvas: 'Canvas', view: 'View', pdf: 'PDF', image: 'Picture', audio: 'Sound', video: 'Video' };
function lineFile(f: ListedFile): LineNote {
  const folder = f.rel.split('/').slice(0, -1);
  const kind = f.kind === 'canvas' && folder[0] === 'Dashboards' ? 'Dashboard' : FILES[f.kind]!;
  return { path: f.rel, title: saidTitle(f.rel.split('/').pop()!.replace(/(\.view)?\.[^.]+$/i, '')), aliases: [], folder: [kind, placeWords(folder.join('/'))].filter(Boolean).join(', '), at: f.mtime, ...(f.kind === 'canvas' || f.kind === 'view' ? {} : { after: true }) };
}

const lineSettings = (words: string): LineSetting[] => settingsFor(words, aiHere()).map((x) => ({ id: `${x.section}\n${x.place === 'Settings' ? '' : x.name}`, name: x.name, place: x.place, named: x.named, whole: x.whole }));

function useContext(open: boolean, talking: boolean): LineContext {
  const notes = useApp((s) => s.notes);
  const files = useApp((s) => s.files);
  const folders = useApp((s) => s.folders);
  const canEdit = useApp((s) => s.canEdit);
  const canAsk = useApp((s) => s.settings?.ai.ready !== false);
  const ws = useWorkspace();
  const kinds = useNoteTypes();
  const modules = useModules();
  const packs = modulesOn(modules);
  const areas = useAreas()?.areas;
  const [added, setAdded] = useState<PluginCommandView[]>([]);
  useEffect(() => {
    if (open) void pluginCommands().then((l) => setAdded(l ?? []), () => undefined);
  }, [open]);
  const lined = useMemo<LineNote[]>(() => (open ? [...notes.filter((n) => !quietPath(n.path)).map(lineNote), ...files.filter((f) => FILES[f.kind] && !quietPath(f.rel)).map(lineFile)] : []), [notes, files, open]);
  const tags = useMemo(() => {
    const uses = new Map<string, number>();
    if (open) for (const n of notes) for (const t of n.tags) uses.set(t, (uses.get(t) ?? 0) + 1);
    return [...uses].sort((a, b) => b[1] - a[1]).map(([t]) => t.replace(/^#/, ''));
  }, [notes, open]);
  const commands = useMemo(() => {
    if (!open) return [];
    const ctx = commandContext();
    const seen = new Set<string>();
    return [...listedCommands(), ...COMMANDS.filter((c) => c.aliasOf)]
      .filter((c) => available(c, ctx) && !seen.has(c.name) && (seen.add(c.name), true))
      .map((c): LineCommand => ({ id: c.id, name: c.name, keys: hotkeyOf(c), words: c.keywords, place: SAME.has(c.id) }))
      .concat(added.map((c) => ({ id: `plugin:${c.pluginId}:${c.commandId}`, name: c.title, words: [c.pluginName, c.description].filter(Boolean).join(' ') })));
  }, [open, ws, added]);
  // A pack's page shows its kinds of note better than their plain lists do ("Sites", "Bills"): those come when it is off.
  const places = useMemo(() => {
    const all: LinePlace[] = [
      ...PLACES.filter(([id]) => OPENERS.has(id) || COMMANDS.some((c) => c.id === id && available(c))).map(([id, name, ...aliases]) => ({ id, name, aliases })),
      ...packs.filter((m) => m.id !== 'meetings').map((m) => ({ id: `pack:${m.id}`, name: m.name, aliases: [...(m.aliases ?? []), ...(PACK_CALLED[m.id] ?? [])] })),
      ...(areas ?? []).map((a) => ({ id: `area:${a.id}`, name: a.name })),
      ...PAGE_PARTS.filter(({ needs }) => !needs || (packs.some((m) => m.id === needs[0]) && (!needs[1] || partOn(modules, needs[0], needs[1])))).map((p) => ({ id: `part:${p.id}`, name: p.name, of: p.of, called: p.called })),
      ...kinds.filter((k) => !['project', 'meeting', 'person', 'note'].includes(k.id) && !packs.some((m) => m.id === roomOf(k.id)?.module)).map((k) => ({ id: `type:${k.id}`, name: k.plural })),
      ...(open ? folders : []).filter((f) => !quietPath(`${f}/a`)).map((f) => {
        const up = f.split('/').slice(0, -1).join('/');
        return { id: `folder:${f}`, name: f.split('/').pop()!, folder: up ? `Folder in ${placeWords(up)}` : 'Folder' };
      }),
    ];
    const names = new Set<string>();
    return all.filter((p) => {
      const first = !names.has(p.name);
      names.add(p.name);
      return first || !!p.of || !!p.folder?.startsWith('Folder in');
    });
    // The packs are a new list each time: what is on is read from the settings.
  }, [kinds, areas, modules, ws, folders, open]);
  return {
    notes: lined,
    places,
    commands,
    tags,
    recent: ws.recent,
    now: new Date(),
    canEdit,
    canAsk,
    talking,
    settings: lineSettings,
  };
}

async function jot(text: string): Promise<boolean> {
  try {
    const saved = await window.nv.capture.save({ kind: 'note', text, project: null, pictures: [], files: [], toAssets: false });
    toast(saved.words, saved.open ? { label: 'Open', run: () => A.openPath(saved.open!) } : undefined);
    return true;
  } catch (err) {
    showError(err);
    return false;
  }
}

/** Opens a page at one of its parts (line/parts.ts). */
function goPart(id: string, where: W.Where): void {
  const [page, part, of] = id.split('/') as [string, string, string | undefined];
  if (page === 'pack') openModule(part, of, where);
  else if (page === 'meetings') openModule('meetings', part, where);
  else if (page === 'people') openPeople(where, part as PeoplePart);
  else if (page === 'settings') A.openSettings(part, where, 'Version history');
  else if (page === 'projects') A.openProjects(where, part === 'board' || part === 'timeline' ? { look: part } : { filter: part as 'risk' });
  else if (part === 'others') A.openTasks(where, { ownership: 'others' });
  else if (part === 'person') A.openTasks(where, { ownership: 'everyone', by: 'person' });
  else if (part === 'board' || part === 'month') A.openTasks(where, { look: part });
  else A.openTasks(where, { when: part as TasksAsk['when'] });
}

/** Opens a place: on a clear desk, as the contents do, or beside what is there when asked. */
function go(place: string, where: W.Where): true {
  if (place.startsWith('part:')) goPart(place.slice(5), where);
  else if (place.startsWith('type:')) openTypePage(place.slice(5), where);
  else if (place.startsWith('pack:')) openModule(place.slice(5), undefined, where);
  else if (place.startsWith('folder:')) openNotesFolder(place.slice(7), where);
  else if (place.startsWith('area:')) openArea(place.slice(5), undefined, where);
  else if (OPENERS.has(place)) A.openPlace(place, '', where);
  else if (place === 'notices') runCommand('notices');
  else if (place === 'settings') A.openSettings(undefined, where);
  else if (place === 'private') A.openLocked('notes', where);
  else if (place === 'assets') A.openAssets(where);
  else setWorkspace((ws) => W.open(ws, { type: SHEET[place] ?? 'index' }, where));
  return true;
}

/** Does what the row says. True when the line can be cleared. */
async function run(i: Intent, where: W.Where): Promise<boolean> {
  switch (i.kind) {
    case 'open': A.openPath(i.path, { where }); return true;
    case 'go':
      return go(i.place, where === 'current' ? 'fresh' : where);
    case 'day': A.openDay(i.iso, where); return true;
    case 'tag': A.openTag(i.tag, where); return true;
    case 'do': {
      if (i.command.startsWith('plugin:')) {
        const [, plugin, command] = i.command.split(':');
        void window.nv.plugins.runCommand(plugin, command).then((r) => void (!r.ok && r.words && toast(r.words)), showError);
        return true;
      }
      const cmd = COMMANDS.find((c) => c.id === i.command);
      if (!cmd) return true;
      noteCommandUsed(cmd.id);
      // The note's own editor has the keys again before its command runs.
      setTimeout(() => void Promise.resolve(cmd.run(commandContext())).catch(showError), 0);
      return true;
    }
    case 'set': {
      const [section, row] = i.setting.split('\n');
      A.openSettings(section, where, row);
      return true;
    }
    case 'task': return A.fileTaskText(i.said);
    case 'jot': return jot(i.text);
    case 'find': setWorkspace((ws) => W.open(ws, { type: 'find', path: `find:${i.text}` }, where)); return true;
    case 'new': return (await A.newNote(undefined, where, '', i.title)) !== null;
    case 'ask': {
      const note = noteBeside(getWorkspace());
      setWorkspace((ws) => W.open(ws, { type: 'ask' }, 'beside'));
      void sendChat(i.text, note).catch(showError);
      return true;
    }
  }
}

/** An answer the notes give, in a line: the rest of it is on Find. */
function toldWords(t: Exclude<Answered, { is: 'seen' }>): { does: string; what: string; aside: string } {
  const today = isoDay(new Date());
  if (t.is === 'last') return { does: 'Last time', what: `What was done on ${fullDay(t.of.day, today)}`, aside: plural(t.of.steps.length, 'line') };
  return { does: 'Also as', what: t.of.b, aside: plural(t.of.lines.length, 'line') };
}
const keyOf = (r: Row) => ('holds' in r ? 'holds' : 'told' in r ? 'told' : 'seen' in r ? `seen:${r.seen.thing}` : 'hit' in r ? `hit:${JSON.stringify(r.hit.ref)}` : `${r.intent.kind}:${'path' in r.intent ? r.intent.path : 'command' in r.intent ? r.intent.command : 'setting' in r.intent ? r.intent.setting : 'place' in r.intent ? r.intent.place : 'tag' in r.intent ? r.intent.tag : ''}`);

/** Words that ask the line for a command or a tag, over a conversation too: a mark and a word or three, not a sentence. */
const isMarked = (words: string): boolean => /^(?:[>/]\s*(?:[^\s/]+(?:\s+\S+){0,3})?|#[\w-]*)$/.test(words.trim());

export function Line() {
  const ws = useWorkspace();
  const front = W.activeTab(ws);
  // With no AI set up yet, the line does over the chat what it does anywhere else.
  const canAsk = useApp((x) => x.settings?.ai.ready !== false);
  const [finding, setFinding] = useState(false);
  const talking = front.type === 'ask' && canAsk && !finding;
  const chat = useChat();
  const prefs = usePrefs();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState(0);
  const [hits, setHits] = useState<{ of: string; list: OmniHit[] }>({ of: '', list: [] });
  const [heard, setHeard] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const root = useRef<HTMLFormElement>(null);
  const back = useRef<HTMLElement | null>(null);
  /** Goes up when the line is asked for and when it is done with: what was still to follow the one before no longer does. */
  const turn = useRef(0);
  const ctx = useContext(open, talking);
  const typed = useDeferredValue(text);
  // In a conversation what is typed goes to it, and nothing comes up over the answer: only a mark in front asks for
  // something else (">" or "/" a command, "#" a tag), and Ctrl+K looks for things as it does anywhere.
  const showing = open && (!talking || isMarked(typed));

  useEffect(() => {
    const focus = (words?: string, find = false) => {
      setFinding(find);
      const at = document.activeElement as HTMLElement | null;
      if (at !== box.current) back.current = at;
      if (words !== undefined) setText(words);
      setOpen(true);
      const take = () => {
        box.current?.focus();
        box.current?.select();
      };
      // At once: letters typed right behind the keys would go to the page, or be selected here and typed over.
      take();
      const mine = ++turn.current;
      requestAnimationFrame(() => {
        if (mine !== turn.current) return;
        if (document.activeElement !== box.current) take();
        const end = box.current?.value.length ?? 0;
        if (words !== undefined) box.current?.setSelectionRange(end, end);
      });
    };
    return onLineAsked(focus);
  }, []);
  useEffect(() => {
    if (!open) return setFinding(false);
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [open]);

  const intents = useMemo(() => (showing ? readLine(typed, ctx) : []), [typed, ctx, showing]);
  const q = nameIn(typed.trim().replace(/^[?>/#]\s*/, ''));
  useEffect(() => {
    if (!showing || q.length < 2 || /^[>/#]/.test(typed.trim()) || typed.includes('\n')) return setHits({ of: '', list: [] });
    let live = true;
    const t = setTimeout(() => void window.nv.omni.quick(q, 16).then((list) => live && setHits({ of: q, list: Array.isArray(list) ? list : [] }), () => undefined), 70);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, typed, showing]);

  const [told] = useAnswered(showing ? typed : '', showing);
  // An email or a chat put here whole: what it holds, under what a line of that length would do anyway.
  const inIt = useMemo(() => (showing && isHeap(typed) ? holds(readHeap(typed)) : ''), [showing, typed]);
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = intents.map((intent) => ({ intent }));
    // Where a thing was last seen answers the words themselves: only a note, a page or a command of that very name comes
    // before it ("Gone by", though a note says somebody has gone).
    const [first] = intents;
    const byName = (first?.kind === 'open' ? first.title : first && 'name' in first ? first.name : '').toLowerCase() === q.toLowerCase();
    if (told?.is === 'seen') out.splice(byName ? 1 : 0, 0, ...told.of.slice(0, 2).map((s) => ({ seen: s })));
    // The other answers come second: what Enter does with the words stays as it is.
    else if (told) out.splice(1, 0, { told });
    if (inIt) out.splice(1, 0, { holds: inIt });
    if (hits.of !== q || !q) return out;
    // The same thing found two ways (a project, and the note it is written in) is offered once.
    const shown = new Set(intents.flatMap((i) => (i.kind === 'open' ? [i.path, i.title.toLowerCase()] : i.kind === 'go' ? [i.name.toLowerCase()] : [])));
    const more = hits.list.filter((h) => {
      const names = ['path' in h.ref && typeof h.ref.path === 'string' ? h.ref.path : '', h.title.toLowerCase()].filter(Boolean);
      if (names.some((n) => shown.has(n))) return false;
      names.forEach((n) => shown.add(n));
      return true;
    });
    // A file's whole name typed opens it, as a note's does; a page or a command of that name is still what is meant.
    const whole = first?.kind === 'open' || byName ? undefined : more.find((h) => (h.ref.kind === 'file' || h.ref.kind === 'pdf') && [h.title, h.ref.path?.split('/').pop() ?? ''].some((n) => n.toLowerCase() === q.toLowerCase()));
    const rest = more.filter((h) => h !== whole).slice(0, Math.max(3, 9 - out.length));
    return [...(whole ? [{ hit: whole }] : []), ...out, ...rest.map((hit) => ({ hit }))];
  }, [intents, hits, told, inIt, q]);
  useEffect(() => setOn(0), [typed]);
  const at = Math.min(on, Math.max(0, rows.length - 1));

  const leave = () => {
    turn.current++;
    setOpen(false);
    const to = back.current;
    back.current = null;
    if (to?.isConnected) keysBack(to);
    else box.current?.blur();
  };
  const done = () => {
    turn.current++;
    setText('');
    setOpen(false);
    back.current = null;
    box.current?.blur();
  };
  const pick = (row: Row | undefined, where: W.Where) => {
    if (!row) return;
    if ('intent' in row && row.intent.kind === 'ask') return ask();
    if ('seen' in row) {
      void A.openAtLine(row.seen.from.path, row.seen.from.line ?? 0, where);
      return done();
    }
    if ('told' in row) {
      void run({ kind: 'find', text: typed.trim() }, where);
      return done();
    }
    if ('holds' in row) {
      takeItApart({ text });
      return done();
    }
    if ('hit' in row) {
      openEntity(row.hit.ref, { event: { ctrlKey: where === 'beside' } });
      return done();
    }
    // The line is done with at once: the next thing is often begun while this one is still being saved. What is only
    // written down gives the keys back to where they were.
    const said = text;
    if (row.intent.kind === 'task' || row.intent.kind === 'jot') (setText(''), leave());
    else done();
    // Words that couldn't be saved come back, under any begun since.
    void run(row.intent, where).then((ok) => ok || setText((now) => [now, said].filter((x) => x.trim()).join('\n')));
  };
  const reading = chat.attachments.find((a) => !a.ready);
  const ask = () => {
    const words = text.trim().replace(/^\?\s*/, '');
    if (!words && !chat.attachments.length) return;
    if (reading) return toast(`Still reading “${reading.name}”.`);
    void run({ kind: 'ask', text: words }, 'beside');
    // The line keeps the keys: the next question often follows at once.
    setText('');
    setOpen(false);
    back.current = null;
    requestAnimationFrame(() => box.current?.focus());
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (text) setText('');
      else leave();
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (e.repeat) return;
      heldOnce('Enter');
      if (e.ctrlKey || e.metaKey) ask();
      // The rows follow a beat behind the typing: Enter means the words in the box now.
      else if (talking && !isMarked(text)) ask();
      else {
        const now = typed === text ? rows[at] : readLine(text, ctx)[0];
        pick(now && 'kind' in now ? { intent: now } : now, e.altKey ? 'beside' : 'current');
      }
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && rows.length && !(text.includes('\n') && !e.ctrlKey)) {
      e.preventDefault();
      setOpen(true);
      // The first row lies nearest the line: Up goes away from it.
      const step = e.key === 'ArrowUp' ? 1 : -1;
      setOn((n) => (Math.min(n, rows.length - 1) + step + rows.length) % rows.length);
    } else if (e.key === 'Tab' && !e.shiftKey && rows[at] && 'intent' in rows[at] && text) {
      const i = rows[at].intent;
      if (i.kind === 'open') {
        e.preventDefault();
        setText(i.title);
      }
    }
  };

  const first = rows[at];
  /** Something to ask is in the line. */
  const ready = !!text.trim() || (talking && chat.attachments.length > 0);
  const busy = talking && chat.requestId !== null;
  const beside = talking ? noteBeside(ws) : undefined;
  const only = !!beside && chat.only;
  return (
    <form ref={root} className="d-line" data-open={showing || undefined} role="search" aria-label={prefs.useAi ? 'Write, find or ask' : 'Write or find'} onSubmit={(e) => e.preventDefault()}>
      <div className="d-line-box">
        {showing && (rows.length > 0 || !!q) && (
          <div className="d-found d-scroll" id="d-found" role="listbox" aria-label="What this could be">
            {rows.map((row, i) => {
              const last = 'seen' in row ? seenWords(row.seen, isoDay(new Date())) : null;
              const words = last ? { does: 'Last seen', ...last } : 'intent' in row ? intentWords(row.intent) : 'hit' in row ? { does: '', what: saidTitle(row.hit.title), aside: placeWords(row.hit.subtitle) } : 'told' in row ? toldWords(row.told) : 'holds' in row ? { does: 'Take it apart', what: row.holds, aside: '' } : { does: '', what: '', aside: '' };
              const say = 'hit' in row && row.hit.ref.kind !== 'tag' ? opening(sayWords(row.hit.snippet ?? '', row.hit.title), 110) : '';
              return (
                <button key={keyOf(row)} type="button" id={`d-found-${i}`} role="option" aria-selected={i === at} tabIndex={-1} className="d-found-row" onPointerMove={() => setOn(i)} onClick={(e) => pick(row, e.ctrlKey || e.metaKey ? 'beside' : 'current')}>
                  <p>
                    {words.does && <em>{words.does}</em>}
                    {words.what}
                  </p>
                  {words.aside && <span>{'intent' in row && row.intent.kind === 'do' ? formatHotkey(words.aside) : words.aside}</span>}
                  {say && <span className="d-found-say">{say}</span>}
                </button>
              );
            })}
            {!rows.length && <p className="d-found-row d-said">Nothing by that name yet.</p>}
          </div>
        )}
        {talking && <With />}
        {talking && ctx.canAsk && ctx.canEdit && <span className="d-line-add"><AddTo then={() => box.current?.focus()} /></span>}
        <textarea
          ref={box}
          rows={1}
          value={text}
          role="combobox"
          aria-label={prefs.useAi ? 'Write, find or ask' : 'Write or find'}
          aria-expanded={showing}
          aria-controls="d-found"
          aria-activedescendant={showing && first ? `d-found-${at}` : undefined}
          placeholder={heard || (!talking ? (prefs.useAi ? 'Write, find or ask' : 'Write or find') : only ? `Ask about “${A.titleOf(beside)}”` : chat.messages.length ? 'Ask what comes next' : 'Ask about your notes')}
          spellCheck={text.length > 24}
          onFocus={(e) => {
            if (!back.current && e.relatedTarget instanceof HTMLElement) back.current = e.relatedTarget;
            setOpen(true);
          }}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          onPaste={(e) => {
            if (!talking || !e.clipboardData.files.length) return;
            e.preventDefault();
            attachFiles([...e.clipboardData.files]);
          }}
        />
        <div className="d-line-tools">
          {beside && !text && (
            <Pick
              name="What to answer from"
              menu={() => [
                { label: 'All my notes', checked: !only, run: () => askOnly(false) },
                { label: `Only “${A.titleOf(beside)}”`, checked: only, run: () => askOnly(true) },
              ]}
            >
              {only ? 'Only that note' : 'All my notes'}
            </Pick>
          )}
          {/* Asking is said by its button. */}
          {showing && first && text.trim() && !('intent' in first && first.intent.kind === 'ask') ? <span className="d-line-does">{'intent' in first ? intentWords(first.intent).does : 'Open'}</span> : null}
          {showing && text.trim() ? <Key keys="Enter" /> : !open && !text ? <Key keys="Mod+K" /> : null}
          {prefs.dictation && window.nv.dictation?.available && !busy && (
            <button type="button" className="d-tool" title={heard ?? 'Say it'} aria-label={heard ? 'Stop listening' : 'Say it'} aria-pressed={heard !== null} onClick={() => { box.current?.focus(); void dictate(fieldTarget(box.current!, setText), setHeard); }}>
              <Icon name="mic" size={17} />
            </button>
          )}
          {busy ? (
            <button type="button" className="d-tool" title="Stop" aria-label="Stop the answer" onClick={() => stopChat()}>
              <Icon name="stop" size={16} />
            </button>
          ) : prefs.useAi && (
            <Btn className="d-line-ask" kind={talking && ready ? 'main' : undefined} disabled={talking && !ready} title={ready && !talking ? 'Ask AI this' : `Ask AI (${formatHotkey('Mod+J')})`} onClick={() => (ready ? ask() : (setOpen(false), openAsk()))}>
              {talking ? 'Ask' : 'Ask AI'}
            </Btn>
          )}
        </div>
      </div>
    </form>
  );
}
