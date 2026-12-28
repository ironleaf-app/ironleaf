// What was said, under the note: who spoke, then every line with its time. Press a line to hear it from there.

import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { EditorView } from '@codemirror/view';
import { mergeVoiceInPart, correctTranscriptLine, exportTranscript, type TranscriptFormat } from '../../../../../shared/meeting-notes';
import { clearSpeakerName, clipRange, marksFromLines, mergeVoiceNames, mergeVoiceWords, parseSpeakerDisplay, setSpeakerName, type SpeakerNames } from '../../../../../shared/meeting-speakers';
import { speakerTalkShares } from '../../../../../shared/meeting-result';
import { isBusy, stamp, type TranscriptLine } from '../../../../../shared/recorder';
import { openMenu, type MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { docs } from '../../../state/docs';
import { editorsOf } from '../../../state/layout';
import { usePerson } from '../../../state/person';
import { useRecorder } from '../../../state/recorder';
import { showError, toast } from '../../../state/store';
import { workCall, workDid } from '../../../state/workModules';
import { Btn, Find, Part, Tool } from '../../kit/parts';
import { Only } from '../meetings/whose';
import { hearOnly, useOnly } from './only';
import { put, type MeetingNote, type SoundPart } from './note';
import { pause, play, useReached } from './sound';
import { NameSlip, voiceMenu, type Voices } from './voices';
import { nameVoices, tellApart } from './writing';

/** Lines drawn at first; the rest come when asked for. */
const FIRST = 60;

const Line = memo(function Line({ line, first, lit, editing, onPlay, onMenu, onWords }: { line: TranscriptLine; first: boolean; lit: boolean; editing: boolean; onPlay(): void; onMenu(at: HTMLElement | { clientX: number; clientY: number }): void; onWords(words: string | null): void }) {
  return (
    <li className="pp-line" data-lit={lit || undefined} data-first={first || undefined} onContextMenu={(e) => (e.preventDefault(), onMenu(e))}>
      {editing ? (
        <textarea
          className="d-box"
          autoFocus
          defaultValue={line.text}
          aria-label="The words as they were said"
          onBlur={(e) => onWords(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onWords(null);
            else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) (e.preventDefault(), e.currentTarget.blur());
          }}
        />
      ) : (
        <button type="button" onClick={onPlay}>
          <time>{stamp(line.at)}</time>
          <b>{first ? line.who : ''}</b>
          <span>{line.text}</span>
        </button>
      )}
      <Tool icon="more" name="More for this line" aria-haspopup="menu" onClick={(e) => onMenu(e.currentTarget)} />
    </li>
  );
});

function Recording({ m, index, part, find, who }: { m: MeetingNote; index: number; part: SoundPart; find: string; /** Only what these said; nobody named, everyone. */ who: readonly string[] }) {
  const me = usePerson() ?? undefined;
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const reached = useReached(part.rel, part.shown);
  const shares = useMemo(() => speakerTalkShares(part.lines, part.names, me), [part, me]);
  const marks = useMemo(() => marksFromLines(part.lines, 'mix'), [part]);
  const named = part.shown.some((l) => l.who);
  const want = find.trim().toLowerCase();
  const theirs = who.map((x) => x.toLowerCase());
  const narrow = !!want || theirs.length > 0;
  const found = part.shown.map((line, i) => ({ line, i })).filter(({ line }) => (!theirs.length || theirs.includes((line.who || 'Speaker').toLowerCase())) && (!want || `${line.who ?? ''} ${line.text}`.toLowerCase().includes(want)));
  const shown = all || narrow ? found : found.slice(0, Math.max(FIRST, reached + 5));

  // The line being heard stays in sight while the person is following it.
  useEffect(() => {
    const lit = list.current?.querySelector<HTMLElement>('[data-lit]');
    const was = lit?.previousElementSibling?.getBoundingClientRect();
    if (!lit || !was) return;
    const sheet = lit.closest('.d-scroll, .cm-scroller')?.getBoundingClientRect();
    if (sheet && was.top >= sheet.top && was.bottom <= sheet.bottom && lit.getBoundingClientRect().bottom > sheet.bottom) lit.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [reached]);

  const change = (names: SpeakerNames, words: string, text?: string) => void nameVoices(m.path, part.key, names, words, text).catch(showError);
  const voices: Voices = {
    names: part.names,
    known: m.known,
    all: marks.map((v) => v.id),
    ...(part.rel && {
      hear: (voice) => {
        const { at, len } = clipRange(marks.find((v) => v.id === voice)!, 1e9);
        play(part.rel!, at);
        setTimeout(pause, len * 1000);
      },
    }),
    call: (voice, who) => change(setSpeakerName(part.names, voice, who), `That voice is ${who}.`),
    ask: setAsking,
    forget: (voice) => change(clearSpeakerName(part.names, voice), 'Forgot the name.'),
    same: (voice, as) => void docs.readThrough(m.path).then((text) => {
      const names = mergeVoiceNames(part.names, voice, as);
      change(names, mergeVoiceWords(voice, as, names[as]), mergeVoiceInPart(text, index, voice, as).text);
    }, showError),
  };
  const hear = (i: number) => {
    if (part.rel) play(part.rel, part.shown[i].at);
    else toast('The recording wasn’t kept, so there is nothing to hear.');
  };
  const lineMenu = (i: number): MenuItem[] => {
    const line = part.shown[i];
    const voice = part.lines[i].who ? parseSpeakerDisplay(part.lines[i].who!) : null;
    return [
      { label: 'Hear it from here', icon: 'play', run: () => hear(i), disabled: !part.rel },
      { label: 'Copy the words', icon: 'copy', run: () => void navigator.clipboard.writeText(`${line.who ? `${line.who} ` : ''}(${stamp(line.at)}): ${line.text}`).then(() => toast('Copied.'), showError) },
      ...(m.canEdit
        ? [
            { label: 'Correct the words', icon: 'pencil' as const, run: () => setEditing(i) },
            { label: 'Make it a task', icon: 'task' as const, run: () => void workDid(workCall('meetings', 'add-item', m.path, 'action', line.text), 'Added to the tasks above.') },
            ...(voice ? [{ separator: true as const }, ...voiceMenu(voice, { ...voices, hear: undefined })] : []),
          ]
        : []),
    ];
  };
  const correct = async (i: number, words: string | null) => {
    setEditing(null);
    if (words === null || words.trim() === part.lines[i].text) return;
    const r = correctTranscriptLine(await docs.readThrough(m.path), index, i, part, words);
    if ('error' in r) throw new Error(r.error);
    await put(m.path, r.text, 'Corrected.');
  };
  const save = (format: TranscriptFormat) =>
    void window.nv.exports.transcript(`${A.titleOf(m.path)}${part.heading ? ` – ${part.heading}` : ''} – Transcript`, format, exportTranscript(part.shown, format)).then((file) => {
      if (file) toast('Saved what was said.', { label: 'Show', run: () => void window.nv.exports.reveal(file).catch(showError) });
    }, showError);
  const partMenu = (): MenuItem[] => [
    { label: 'Save it as text…', icon: 'file', run: () => save('txt') },
    { label: 'Save it as captions…', icon: 'file', run: () => save('vtt') },
    ...(part.rel
      ? [
          { separator: true as const },
          { label: 'Open the recording', icon: 'file' as const, run: () => A.openPath(part.rel!, { where: 'tab' }) },
          ...(m.canEdit ? [{ label: 'Tell the voices apart again', icon: 'people' as const, run: () => void tellApart(m, index) }] : []),
        ]
      : []),
  ];
  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step || e.target instanceof HTMLTextAreaElement) return;
    const rows = [...list.current!.querySelectorAll<HTMLElement>('.pp-line > button:first-child')];
    const next = rows[rows.findIndex((r) => r.parentElement!.contains(document.activeElement)) + step];
    if (!next) return;
    e.preventDefault();
    next.focus();
  };

  if (narrow && !found.length) return null;
  return (
    <>
      <div className="pp-voices">
        {part.heading && <b>{part.heading}</b>}
        {!named && part.lines.length > 0 && <span>The voices weren’t told apart</span>}
        {named && shares.map((s) => {
          const voice = marks.find((v) => v.id === s.id)?.id;
          const words = <>{s.name} {shares.length > 1 && <small>{s.percent}%</small>}</>;
          return voice && m.canEdit ? <button key={s.name} type="button" aria-haspopup="menu" title="Say who this is" onClick={(e) => openMenu(e.currentTarget, voiceMenu(voice, voices))}>{words}</button> : <span key={s.name}>{words}</span>;
        })}
        {part.lines.length > 0 && <Tool icon="more" name="More for this recording" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, partMenu())} />}
      </div>
      {part.lines.length ? (
        <ol ref={list} className="pp-lines" data-named={named || undefined} aria-label="What was said" onKeyDown={onKeyDown}>
          {shown.map(({ line, i }, n) => (
            <Line key={i} line={line} first={!!want || shown[n - 1]?.line.who !== line.who} lit={i === reached} editing={i === editing} onPlay={() => hear(i)} onMenu={(at) => openMenu(at, lineMenu(i))} onWords={(words) => void correct(i, words).catch(showError)} />
          ))}
        </ol>
      ) : (
        <p className="d-say">Nothing was written down from this recording.</p>
      )}
      {shown.length < found.length && <Btn kind="quiet" onClick={() => setAll(true)}>Show the other {found.length - shown.length} lines</Btn>}
      {asking && <NameSlip voice={asking} was={part.names[asking]} known={m.known} onName={(who) => voices.call(asking, who)} onClose={() => setAsking(null)} />}
    </>
  );
}

export function Transcript({ m }: { m: MeetingNote }) {
  const [find, setFind] = useState('');
  const { live } = useRecorder();
  const only = useOnly(m.path);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!only) return;
    // While writing, the foot of the note is drawn only near its end: go there, then to the words themselves.
    if (!box.current?.isConnected) for (const ed of editorsOf(m.path)) ed.view()?.dispatch({ effects: EditorView.scrollIntoView(ed.view()!.state.doc.length) });
    let tries = 0;
    const show = () => {
      if (!box.current?.isConnected) return void (tries++ < 30 && (frame = requestAnimationFrame(show)));
      box.current.scrollIntoView({ block: 'start' });
      box.current.querySelector<HTMLElement>('.pp-line > button')?.focus({ preventScroll: true });
    };
    let frame = requestAnimationFrame(show);
    return () => cancelAnimationFrame(frame);
  }, [only, m.path]);
  if (!m.parts.length || (live.note === m.path && isBusy(live))) return null;
  const lines = m.parts.reduce((n, p) => n + p.lines.length, 0);
  return (
    <div className="pp-transcript" ref={box}>
      <Part name="What was said" acts={lines > 12 && <Find value={find} onChange={setFind} placeholder="Find words" />}>
        {!!only?.who.length && <Only all={() => hearOnly(null)}>Only what {only.name} said.</Only>}
        {m.parts.map((part, i) => <Recording key={part.key} m={m} index={i} part={part} find={find} who={only?.who ?? []} />)}
      </Part>
    </div>
  );
}
