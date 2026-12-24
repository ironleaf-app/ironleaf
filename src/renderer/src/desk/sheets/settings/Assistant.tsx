// The assistant: which model answers, the connections it is reached by, what it may do, its voice and its skills. Other
// AI apps that use the notes are in AiApps.tsx. A key is kept encrypted on this PC and never shown again.

import { useEffect, useState, type ReactNode } from 'react';
import { isLocalConnection, LOCAL_PRIVACY_LINE, localRoomWords, PLACE_WORDS } from '../../../../../shared/biz-local-ai';
import { dueDayWords, isoOf } from '../../../../../shared/hub';
import { aiCan, IRONLEAF_AI_ID, PLANS_LINE, remainingPlainWords } from '../../../../../shared/ironleaf-ai';
import { skillText } from '../../../../../shared/skills';
import type { ModelChoice, ModelConnectionKind, ModelConnectionView, ModelsView, Think } from '../../../../../shared/types';
import { plural } from '../../../../../shared/words';
import { confirm } from '../../../components/Dialogs';
import { errorMessage } from '../../../lib/errors';
import { openUsage, setReadAloudMode, useIronleafAi } from '../../../lib/ironleafAi';
import * as A from '../../../state/actions';
import { setState, showError, toast, useApp, usePrefs } from '../../../state/store';
import { Btn, Find, Part, PickOne, Row, Rows, Switch, Tick, Wait } from '../../kit/parts';
import { AiApps } from './AiApps';
import { usePolicyAllows } from './Managed';
import { Ask, Box, Choice, set, Setting, useRead, type AskBox } from './parts';

type OwnKind = Exclude<ModelConnectionKind, 'ironleaf'>;
type Show = { view: ModelsView; onView(v: ModelsView): void };
const KINDS: { kind: OwnKind; name: string; say: string; url: string; key?: string; typed?: boolean }[] = [
  { kind: 'anthropic', name: 'Anthropic', say: 'Claude, with your Anthropic key.', url: 'https://api.anthropic.com', key: 'sk-ant-…' },
  { kind: 'openai', name: 'OpenAI', say: 'OpenAI’s models, with your OpenAI key.', url: 'https://api.openai.com/v1', key: 'sk-…' },
  { kind: 'google', name: 'Google Gemini', say: 'Gemini, with your Google AI Studio key.', url: 'https://generativelanguage.googleapis.com/v1beta', key: 'Your Gemini key' },
  { kind: 'ollama', name: 'Ollama', say: 'Models running on this PC. No key.', url: 'http://127.0.0.1:11434/v1', typed: true },
  { kind: 'custom', name: 'Another address', say: 'Anything that speaks OpenAI’s language: a server of your own, OpenRouter, Groq.', url: '', key: 'Empty for a server on this PC', typed: true },
];
const THINKS: { id: Think; label: string }[] = [{ id: 'quick', label: 'Quick' }, { id: 'normal', label: 'Normal' }, { id: 'deep', label: 'Deep' }];
/** Where what is sent to a connection goes. */
const goes = (c: ModelConnectionView): string => (c.place ? PLACE_WORDS[c.place] : '');
const KEY: Record<ModelConnectionView['key'], string> = { here: 'Key saved.', missing: 'Needs its key.', 'not-needed': 'No key needed.', account: 'Comes with your plan.' };
const HEARS = ['gpt-4o-transcribe', 'gpt-4o-mini-transcribe', 'whisper-1', 'whisper-large-v3'];

/** Work on one connection, with what came of it said beside it. */
function useSaid(): { busy: boolean; said: ReactNode; say(ok: boolean, words: string): void; run(work: () => Promise<void>): Promise<void> } {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; words: string } | null>(null);
  const say = (ok: boolean, words: string) => setSaid({ ok, words });
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setSaid(null);
    try {
      await work();
    } catch (err) {
      say(false, errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return { busy, said: said && <p className={said.ok ? 'd-said' : 'set-wrong'} role="status">{said.words}</p>, say, run };
}

/** The model for a connection's small jobs: titles, summaries, properties. */
function Small({ conn, onView }: { conn: ModelConnectionView; onView(v: ModelsView): void }) {
  const { small } = conn;
  const own = conn.kind === 'ironleaf' ? [] : conn.models;
  if (!small && own.length < 2) return null;
  const nameOf = (id?: string) => conn.models.find((m) => m.id === id)?.name ?? id;
  const now = small?.set === false ? 'chat' : small?.set ? `m:${small.set}` : '';
  const put = (v: string) => void window.nv.models.setSmall(conn.id, v === '' ? null : v === 'chat' ? false : v.slice(2)).then(onView, showError);
  return (
    <Setting name="Small jobs" find={`${conn.name}: small jobs`} say="Titles, summaries and properties. A small model does them as well, sooner and for less.">
      <Choice name={`${conn.name}: small jobs`} value={now} of={[['', small?.auto ? `Ironleaf chooses: ${nameOf(small.auto)}` : 'Ironleaf chooses'], ...own.map((m) => [`m:${m.id}`, m.name] as const), ['chat', 'The same model as the chat']]} onChange={put} />
    </Setting>
  );
}

function Connection({ conn, onView }: { conn: ModelConnectionView; onView(v: ModelsView): void }) {
  const api = window.nv.models;
  const { busy, said, say, run } = useSaid();
  const [open, setOpen] = useState(conn.key === 'missing' || !conn.models.length);
  const [offered, setOffered] = useState<{ id: string; name: string }[] | null>(null);
  const [filter, setFilter] = useState('');
  const [trying, setTrying] = useState('');
  const chosen = conn.models.map((m) => m.id);
  const keep = (models: string[]) => run(async () => onView(await api.updateConnection(conn.id, { models })));
  const look = () =>
    run(async () => {
      const list = await api.listRemote(conn.id);
      setOffered(list);
      if (!list.length) say(false, `${conn.name} lists no models. Type a model’s name instead.`);
    });
  // One with no models yet asks its provider for the list as it opens.
  useEffect(() => {
    if (open && !conn.models.length && conn.key !== 'missing' && !offered) void look();
  }, [open, conn.key]);
  const test = () =>
    run(async () => {
      const r = await api.test(conn.id, chosen.includes(trying) ? trying : chosen[0]);
      say(r.ok, r.ok ? `It works. ${r.words}` : r.words);
    });
  const remove = async () => {
    if (await confirm(`Remove ${conn.name}?`, { message: 'Its saved key goes from this PC too. Your notes are not touched.', ok: 'Remove' })) void run(async () => onView(await api.removeConnection(conn.id)));
  };
  const all: { id: string; name: string; away?: true }[] = [...conn.models, ...(offered ?? []).filter((m) => !chosen.includes(m.id))].filter((m) => `${m.id} ${m.name}`.toLowerCase().includes(filter.trim().toLowerCase()));
  const room = conn.models.find((m) => m.id === trying && m.contextWindow) ?? conn.models.find((m) => m.contextKnown) ?? conn.models[0];
  return (
    <Setting
      name={conn.name}
      say={<>{conn.models.length ? conn.models.map((m) => m.name).join(', ') : 'No model chosen yet'}. {KEY[conn.key]} {(conn.local ?? isLocalConnection(conn)) && !conn.models.every((m) => m.away) && `${goes(conn)}. ${LOCAL_PRIVACY_LINE} ${localRoomWords(room?.contextWindow, room?.contextKnown)}`}</>}
      below={
        <>
          {said}
          {open && (
            <div className="set-inside">
              {conn.key !== 'not-needed' && (
                <Ask ok="Save key" boxes={[{ id: 'key', name: 'Key', secret: true, placeholder: conn.key === 'here' ? 'Saved. Paste a new one to replace it.' : '', help: 'Kept encrypted on this PC and never shown again.' }]} run={async (t) => { onView(await api.setKey(conn.id, t.key)); say(true, 'Key saved.'); }}>
                  {conn.key === 'here' && <Btn kind="quiet" disabled={busy} onClick={() => void run(async () => { onView(await api.setKey(conn.id, null)); say(true, 'Key removed.'); })}>Remove the key</Btn>}
                </Ask>
              )}
              {conn.editableURL && <Setting name="Address"><Box name={`${conn.name} address`} value={conn.baseURL} onSave={(baseURL) => void run(async () => onView(await api.updateConnection(conn.id, { baseURL })))} /></Setting>}
              <Setting name="Models" find={`${conn.name}: models`} say="The ones to offer in the chat." below={
                <>
                  {(offered?.length ?? 0) > 8 && <Find value={filter} onChange={setFilter} placeholder="Find a model" />}
                  <div className="set-ticks set-models">{all.map((m) => <label key={m.id} title={m.id}><Tick on={chosen.includes(m.id)} name={m.name} disabled={busy} onChange={(on) => void keep(on ? [...chosen, m.id] : chosen.filter((id) => id !== m.id))} /><span>{m.name || m.id}{m.away && <small>Runs on Ollama’s servers</small>}</span></label>)}</div>
                  <Ask ok="Add" boxes={[{ id: 'model', name: 'Or add one by its name' }]} run={(t) => keep([...chosen, t.model.trim()])} />
                </>
              }>
                <Btn disabled={busy || conn.key === 'missing'} onClick={() => void look()}>Ask {conn.name} for its list</Btn>
              </Setting>
              <Small conn={conn} onView={onView} />
              <div className="set-ask-acts">
                {conn.models.length > 1 && <Choice name="Model to test" value={chosen.includes(trying) ? trying : chosen[0]} of={conn.models.map((m) => [m.id, `Test ${m.name}`] as const)} onChange={setTrying} />}
                <Btn kind="danger" disabled={busy} onClick={() => void remove()}>Remove this connection</Btn>
              </div>
            </div>
          )}
        </>
      }
    >
      <Btn kind="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Change…'}</Btn>
      <Btn disabled={busy || !conn.models.length || conn.key === 'missing'} onClick={() => void test()}>Test</Btn>
    </Setting>
  );
}

/** The AI that comes with a plan: no key, no address. */
function Included({ conn, onView }: { conn: ModelConnectionView; onView(v: ModelsView): void }) {
  const u = useIronleafAi()?.usage;
  const { busy, said, say, run } = useSaid();
  const test = () =>
    run(async () => {
      const r = await window.nv.models.test(conn.id, 'ironleaf-lite');
      say(r.ok, r.ok ? `It works. ${r.words}` : r.words);
      onView(await window.nv.models.view());
    });
  return (
    <Setting name={conn.name} say={`Comes with your plan: the chat, meeting notes, dictation and reading aloud. ${u ? `${remainingPlainWords(u)}.` : ''}`} below={said}>
      <Btn kind="quiet" onClick={openUsage}>See what’s left</Btn>
      <Btn disabled={busy} onClick={() => void test()}>Test</Btn>
    </Setting>
  );
}

function Add({ onView, first }: { onView(v: ModelsView): void; first: boolean }) {
  // Only the kinds the organisation's or team's policy allows (src/main/policy.ts › assertCanAddConnection).
  const allows = usePolicyAllows();
  const kinds = allows.personalKeys ? KINDS.filter((k) => !allows.providers || allows.providers.includes(k.kind)) : [];
  const [choosing, setChoosing] = useState(first);
  const [kind, setKind] = useState<OwnKind | null>(null);
  const k = KINDS.find((x) => x.kind === kind);
  const boxes: AskBox[] = k
    ? [
        ...(k.kind === 'custom' ? [{ id: 'name', name: 'What to call it', optional: true, placeholder: 'OpenRouter, or My server' }] : []),
        ...(k.typed ? [{ id: 'url', name: 'Address', value: k.url, placeholder: 'http://127.0.0.1:1234/v1' }] : []),
        ...(k.key ? [{ id: 'key', name: 'Key', secret: true, optional: k.kind === 'custom', placeholder: k.key, help: 'Kept encrypted on this PC and never shown again.' }] : []),
      ]
    : [];
  const add = async (t: Record<string, string>) => {
    const key = t.key?.trim();
    const { view } = await window.nv.models.addConnection({ kind: k!.kind, ...(t.name?.trim() ? { name: t.name.trim() } : {}), ...(k!.typed ? { baseURL: t.url.trim() } : {}), ...(k!.kind === 'custom' ? { noAuth: !key } : {}), ...(key ? { key } : {}) });
    onView(view);
    setKind(null);
    setChoosing(false);
  };
  return (
    <Setting
      name="Add connection"
      say={kinds.length ? (first ? 'Nothing is connected yet. Choose who answers. What you ask goes straight from this PC to them.' : k ? `${k.name}: ${k.say}` : undefined) : 'Your organisation decides the connections here, so you can’t add your own.'}
      below={k ? <Ask key={k.kind} ok={`Add ${k.name}`} boxes={boxes} run={add}><Btn kind="quiet" data-esc-cancel onClick={() => setKind(null)}>Back</Btn></Ask> : choosing && <Rows name="Kinds of connection">{kinds.map((x) => <Row key={x.kind} name={x.name} say={x.say} onOpen={() => setKind(x.kind)} />)}</Rows>}
    >
      {!choosing && kinds.length > 0 && <Btn onClick={() => setChoosing(true)}>Add…</Btn>}
    </Setting>
  );
}

function Answers({ view, setView }: { view: ModelsView; setView(v: ModelsView): void }) {
  const settings = useApp((s) => s.settings)!;
  const choice = settings.model;
  const save = async (model: ModelChoice | null) => {
    try {
      setState({ settings: await window.nv.settings.update({ model }) });
      setView(await window.nv.models.view());
    } catch (err) {
      showError(err);
    }
  };
  const using = view.connections.find((c) => c.id === view.effective?.provider)?.models.find((m) => m.id === view.effective?.model);
  const valid = !!choice && !view.choiceGone && view.connections.some((c) => c.id === choice.provider && c.models.some((m) => m.id === choice.model));
  if (!view.connections.some((c) => c.models.length)) return null;
  const small = view.connections.find((c) => c.kind === 'ironleaf' && c.small);
  return (
    <>
      <Setting name="Model for chat" say={view.choiceGone ? <span className="set-wrong">{view.choiceGone}</span> : (settings.ai.note ?? 'It answers in the chat, in Ask and in the notes.')}>
        {view.choiceGone && <Btn onClick={() => void save(null)}>Use the usual one</Btn>}
        <select className="d-box set-box" aria-label="Model for chat" value={valid ? `${choice.provider}\u0000${choice.model}` : view.choiceGone ? 'gone' : ''} onChange={(e) => { const [provider, model] = e.target.value.split('\u0000'); void save(e.target.value ? { provider, model, ...(choice?.think ? { think: choice.think } : {}) } : null); }}>
          {view.choiceGone && <option value="gone" disabled>Choose one</option>}
          <option value="">{!choice && using ? `The usual, ${using.name}` : 'The usual'}</option>
          {view.connections.filter((c) => c.models.length).map((c) => <optgroup key={c.id} label={c.name}>{c.models.map((m) => <option key={m.id} value={`${c.id}\u0000${m.id}`}>{m.name}</option>)}</optgroup>)}
        </select>
      </Setting>
      {view.effective && using?.think && (
        <Setting name="Thinking" say="Quick answers sooner. Deep works longer at hard questions, and costs more.">
          <PickOne<Think> name="Thinking" value={view.effective.think ?? 'normal'} of={THINKS} onChange={(think) => void save({ provider: view.effective!.provider, model: view.effective!.model, think })} />
        </Setting>
      )}
      {small && <Small conn={small} onView={setView} />}
    </>
  );
}

function Voice({ view, onView }: Show) {
  const ai = useIronleafAi();
  const included = view.connections.some((c) => c.kind === 'ironleaf');
  const able = view.connections.filter((c) => c.kind !== 'ironleaf' && (c.api === 'openai-completions' || c.api === 'openai-responses'));
  const now = view.transcription;
  const own = now && now.connection !== IRONLEAF_AI_ID ? now : null;
  const hear = (choice: ModelsView['transcription']) => void window.nv.models.setTranscription(choice).then(onView, showError);
  return (
    <>
      <Setting name="Transcription" say={view.transcriptionGone ? <span className="set-wrong">{view.transcriptionGone}</span> : `Writes down recordings and dictation. ${able.length || included ? '' : 'Needs OpenAI, or a Whisper server of your own added as another address. Until then recordings are kept, not written down.'}`}>
        {view.transcriptionGone && <Btn onClick={() => hear(null)}>{included ? 'Use Ironleaf AI' : 'Do without'}</Btn>}
        {(able.length > 0 || included) && <Choice name="Transcription" value={own?.connection ?? ''} of={[['', included ? 'Ironleaf AI' : 'Nothing'], ...able.map((c) => [c.id, c.name] as const)]} onChange={(connection) => hear(connection ? { connection, model: own?.model ?? HEARS[0] } : null)} />}
        {own && <Box name="Transcription model" value={own.model} list="set-hears" onSave={(model) => model && hear({ connection: own.connection, model })} />}
        <datalist id="set-hears">{HEARS.map((m) => <option key={m} value={m} />)}</datalist>
      </Setting>
      {aiCan(ai, 'speak') && (
        <Setting name="Read aloud" say="A note or the words you select. Ironleaf AI’s voice uses about 18 credits a minute.">
          <Choice name="Read aloud" value={ai!.readAloud} of={[['ironleaf', 'Ironleaf AI’s voice'], ['pc', 'This PC’s own voice']]} onChange={(v) => void setReadAloudMode(v)} />
        </Setting>
      )}
    </>
  );
}

/** What it remembers about the person: every fact in plain sight, to take out, and what changed lately, to put back. */
function Remembers() {
  const [view, setView] = useRead(() => window.nv.memory.view(), useApp((s) => s.revision));
  if (!view) return null;
  const today = isoOf(Date.now());
  const back = (id: string) => void window.nv.memory.undo(id).then((r) => (setView(r.view), r.ok ? undefined : toast(r.words)), showError);
  const drop = (fact: string) =>
    void window.nv.memory.forget(fact).then((r) => {
      setView(r.view);
      toast(r.words, r.change ? { label: 'Undo', run: () => back(r.change!.id) } : undefined);
    }, showError);
  const lately = view.changes.filter((c) => !c.undone).slice(0, 8);
  return (
    <>
      {view.facts.length ? (
        <Rows name="What it remembers">{view.facts.map((f) => <Row key={f.fact} name={f.fact} aside={dueDayWords(f.updated, today)} acts={<Btn kind="quiet" onClick={() => drop(f.fact)}>Forget</Btn>} />)}</Rows>
      ) : (
        <p className="d-said">Nothing yet. Tell it something in the chat, such as “remember I work Tuesdays”, and it is kept here, on this PC.</p>
      )}
      {lately.length > 0 && (
        <details className="set-more">
          <summary>What changed lately</summary>
          <Rows name="What changed lately">{lately.map((c) => <Row key={c.id} name={c.words} acts={<Btn kind="quiet" onClick={() => back(c.id)}>Undo</Btn>} />)}</Rows>
        </details>
      )}
    </>
  );
}

const NEW_SKILL = '# What this skill does\n\n1. The first step, as you do it.\n2. The next step.\n\n## What good looks like\n- …\n\n## What to avoid\n- …\n';

function Skills() {
  const [turn, setTurn] = useState(0);
  // One changed in the notes, or from another PC, is off again until it has been read, so the list keeps up with them.
  const revision = useApp((s) => s.revision);
  const [view, setView] = useRead(() => window.nv.skills.list(), `${turn} ${revision}`);
  if (!view) return null;
  const open = (path: string) => A.openPath(path, { where: 'tab' });
  const write = async (name: string, text: string) => open(await window.nv.notes.create(`${view.home}/${name}/SKILL.md`, text));
  const flip = (s: { name: string; version: string }, on: boolean) => void window.nv.skills.setOn(s.name, on, s.version).then(setView, (err) => (showError(err), setTurn((n) => n + 1)));
  const free = (name: string) => {
    let now = name;
    for (let i = 2; view.skills.some((s) => s.name === now); i++) now = `${name}-${i}`;
    return now;
  };
  // A skill that came with Ironleaf keeps its name to itself, so a copy has one of its own.
  const copyName = (name: string) => free(`my-${name}`);
  const fresh = () => {
    const name = free('my-skill');
    void write(name, skillText(name, 'What it does, and when to use it: the words you would say when you want it.', NEW_SKILL)).catch(showError);
  };
  const add = async () => {
    const r = await window.nv.skills.add();
    if (!r) return;
    toast(`Added ${r.name}. Read it through, then switch it on.${r.skipped.length ? ` ${plural(r.skipped.length, 'file')} left out: programs, hidden files or too big.` : ''}`);
    setTurn((n) => n + 1);
  };
  const list = view.skills.toSorted((a, b) => a.title.localeCompare(b.title));
  const row = (s: (typeof list)[number], act: ReactNode) => (
    <Setting key={s.path ?? s.name} name={s.title} say={<>{s.why && <span className="set-first">{s.why} </span>}{s.about}{s.source === 'notes' && s.from && <small>{s.from}</small>}</>}>
      {act}
      <Switch on={s.on} name={`Use ${s.title}`} onChange={(on) => flip(s, on)} />
    </Setting>
  );
  const came = list.filter((s) => s.source === 'built-in');
  return (
    <>
      <Setting name="Skills" say="How you like a job done, written once. The assistant reads the one it needs when the job comes up.">
        <Btn kind="quiet" onClick={() => void add().catch(showError)}>Add one from a file…</Btn>
        <Btn onClick={fresh}>Write one</Btn>
      </Setting>
      {list.filter((s) => s.source === 'notes').map((s) => row(s, <Btn kind={s.state === 'new' || s.state === 'changed' ? undefined : 'quiet'} onClick={() => open(s.path!)}>{s.state === 'new' || s.state === 'changed' ? 'Read it' : 'Open'}</Btn>))}
      {view.problems.map((p) => <Setting key={p.path} name={p.path.split('/').at(-2) ?? p.path} say={<span className="set-wrong">Not used: {p.problem}</span>}><Btn onClick={() => open(p.path)}>Mend it</Btn></Setting>)}
      <details className="set-more" data-setting="Skills that came with Ironleaf">
        <summary>{plural(came.length, 'skill')} that came with Ironleaf</summary>
        <div>{came.map((s) => row(s, <Btn kind="quiet" title="A copy in your notes, under a name of its own, to change as you like" onClick={() => void window.nv.skills.text(s.name).then((text) => (text ? write(copyName(s.name), text) : undefined)).catch(showError)}>Make it mine</Btn>))}</div>
      </details>
    </>
  );
}

export function Assistant() {
  const { askBeforeChanges } = usePrefs();
  const settings = useApp((s) => s.settings);
  const ai = useIronleafAi();
  const [view, setView] = useRead(() => window.nv.models.view());
  useEffect(() => window.nv.on.modelsChanged(setView), []);
  // A change here can make the assistant ready or not, so the settings that say so are read again.
  const onView = (v: ModelsView) => {
    setView(v);
    void window.nv.settings.get().then((s) => setState({ settings: s }), () => undefined);
  };
  if (!view || !settings) return <Wait lines={6} name="Reading your connections" />;
  const connections = (
    <Part name="Connections">
      {view.connections.map((c) => (c.kind === 'ironleaf' ? <Included key={c.id} conn={c} onView={onView} /> : <Connection key={c.id} conn={c} onView={onView} />))}
      {ai?.status === 'no-plan' && <Setting name="Ironleaf AI" say={PLANS_LINE.settings}><Btn kind="quiet" onClick={() => A.openSettings('account', 'current', 'Upgrade')}>See the plans</Btn></Setting>}
      <Add key={String(!view.connections.length)} onView={onView} first={!view.connections.length} />
    </Part>
  );
  const none = !view.connections.length;
  return (
    <>
      {none && connections}
      <Answers view={view} setView={setView} />
      <Setting name="Ask before the assistant changes a note" say={askBeforeChanges ? 'Its words stand in the note in pencil, each to keep or rub out. New notes are made straight away, with Undo.' : 'Its changes go in straight away, with Undo.'}>
        <Switch on={askBeforeChanges} name="Ask before the assistant changes a note" onChange={(on) => set({ askBeforeChanges: on, askBeforeChangesChosen: true })} />
      </Setting>
      <Setting name="What it may read" say="Every note has a level, and you say which levels the assistant reads.">
        <Btn onClick={() => A.openSettings('privacy', 'current', 'Who may read what')}>Choose levels</Btn>
      </Setting>
      {!none && connections}
      <Part name="Listening and reading aloud"><Voice view={view} onView={onView} /></Part>
      <Part name="What it remembers about you"><Remembers /></Part>
      <Part name="Skills"><Skills /></Part>
      <Part name="Other AI apps"><AiApps /></Part>
    </>
  );
}
