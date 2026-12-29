// Send it to be filled in: what they may do, who it is for, a line from you and a day, with the page beside it as they
// will have it, and what stays behind said before anything is made.

import { plural } from '../../../../shared/words';
import { useEffect, useMemo, useRef, useState } from 'react';
import { suggestionsOf } from '../../state/suggestions';
import { loadComments } from '../../state/comments';
import { showError, toast } from '../../state/store';
import { getPerson } from '../../state/person';
import { ticksIn } from '../../../../shared/send-note';
import { letterFor, type SendMade } from '../../../../shared/send-say';
import { Btn, Field, Pick, PickOne, Slip, Tick } from '../../desk/kit/parts';
import { makeAll, namesIn, pageFor, readyNote, type Choices, type Ready } from './made';
import { heard } from './state';
import { copyWords, today } from './Strip';
import { beforeItGoes } from '../before/open';

/** What people chose last, for the rest of the day's sending. */
let usual: Pick<Choices, 'may' | 'gaps'> = { may: { ticks: true, words: false, remarks: true }, gaps: { blanks: true, cells: true, colons: false } };

export function Make({ path, onClose }: { path: string; onClose(): void }) {
  const [c, setC] = useState<Choices>(() => ({ ...usual, names: '', from: getPerson() ?? '', says: '', by: '', embeds: false }));
  const [ready, setReady] = useState<Ready | null>(null);
  const [remarks, setRemarks] = useState(0);
  const [made, setMade] = useState<SendMade | null>(null);
  const [busy, setBusy] = useState(false);
  // Read again when it was changed on its way out.
  const [again, setAgain] = useState(0);
  const pictures = useRef<Ready['pictures']>({});
  const who = useRef<HTMLTextAreaElement>(null);
  const set = (next: Partial<Choices>): void => setC((was) => ({ ...was, ...next }));
  const { gaps, embeds } = c;

  useEffect(() => who.current?.focus(), []);
  useEffect(() => {
    let live = true;
    void readyNote(path, { gaps, embeds }, pictures.current).then((r) => {
      if (!live) return;
      pictures.current = r.pictures;
      setReady(r);
    }, showError);
    return () => void (live = false);
  }, [path, gaps, embeds, again]);
  useEffect(() => void loadComments(path).then((n) => setRemarks(n.threads.filter((t) => !t.resolved).length)), [path]);

  if (made) return <Made made={made} from={c.from} onClose={onClose} />;
  const names = namesIn(c.names);
  const ticks = ready ? ticksIn(ready.note).length : 0;
  const could = ready?.note.could;
  const total = ready?.note.gaps.length ?? 0;
  const nothing = !!ready && !total && !(c.may.ticks && ticks) && !c.may.words && !c.may.remarks;
  const heavy = ready ? Object.values(ready.pictures).reduce((n, p) => n + p.src.length, 0) : 0;
  const make = async (): Promise<void> => {
    if (!ready) return;
    setBusy(true);
    try {
      const got = await window.nv.send.make(await makeAll(path, ready, c));
      if (got) {
        usual = { may: c.may, gaps: c.gaps };
        heard(got.record);
        setMade(got);
      }
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Slip wide onClose={onClose} name="Send it to be filled in" className="x-send-slip">
      <div className="x-send-make">
        <div className="x-send-form">
          <h2>Send it to be filled in</h2>
          <p className="x-send-lede">This makes a page that opens in any browser. They fill it in and send it back, with nothing to install or sign in to.</p>
          <fieldset className="x-send-may">
            <legend>What they can do</legend>
            <Can on={total > 0} fixed name="Fill in the gaps" say={!ready ? '' : total ? plural(total, 'place') : 'none in this note yet'} />
            {could && (could.cell > 0 || could.blank > 0 || could.colon > 0) && (
              <div className="x-send-which">
                {could.cell > 0 && <Can on={c.gaps.cells} name="Empty cells in tables" say={String(could.cell)} onChange={(cells) => set({ gaps: { ...c.gaps, cells } })} />}
                {could.blank > 0 && <Can on={c.gaps.blanks} name="Lines of underscores" say={String(could.blank)} onChange={(blanks) => set({ gaps: { ...c.gaps, blanks } })} />}
                {could.colon > 0 && <Can on={c.gaps.colons} name="Lines that end in a colon" say={String(could.colon)} onChange={(colons) => set({ gaps: { ...c.gaps, colons } })} />}
              </div>
            )}
            {ticks > 0 && <Can on={c.may.ticks} name="Tick boxes" say={plural(ticks, 'box', 'boxes')} onChange={(v) => set({ may: { ...c.may, ticks: v } })} />}
            <Can on={c.may.words} name="Change the words" onChange={(words) => set({ may: { ...c.may, words } })} />
            <Can on={c.may.remarks} name="Leave remarks" onChange={(v) => set({ may: { ...c.may, remarks: v } })} />
          </fieldset>
          <Field name="Who it is for, one name a line" help={names.length ? (names.length === 1 ? `One file, with ${names[0]}’s name in it.` : `${names.length} files, each with a name in it, so you know who is back.`) : 'With no names, one file that anybody can fill in. It asks for their name.'}>
            <textarea ref={who} className="d-box" value={c.names} rows={3} placeholder={'Sam Whitlock\nPriya Nair'} onChange={(e) => set({ names: e.target.value })} />
          </Field>
          <Field name="A line from you, at the top">
            <textarea className="d-box x-send-says" value={c.says} rows={2} maxLength={1200} placeholder="A rough figure is fine for now." onChange={(e) => set({ says: e.target.value })} />
          </Field>
          <div className="x-send-two">
            <Field name="Needed by"><input className="d-box" type="date" min={today()} value={c.by} onChange={(e) => set({ by: e.target.value })} /></Field>
            <Field name="From"><input className="d-box" type="text" value={c.from} maxLength={60} placeholder="Your name" onChange={(e) => set({ from: e.target.value })} /></Field>
          </div>
          {ready && <Stays ready={ready} remarks={remarks} pencils={suggestionsOf(path)?.hunks.length ?? 0} embeds={c.embeds} onEmbeds={(v) => set({ embeds: v })} />}
          {heavy > 10_000_000 && <p className="x-send-warn">Its pictures make this about {Math.round(heavy / 1_000_000)} MB. Some e-mail won’t carry more than 20.</p>}
        </div>
        <Look path={path} ready={ready} c={c} to={names[0] ?? ''} />
      </div>
      <div className="d-slip-acts x-send-foot">
        {nothing && <p>There is nothing here to fill in. Type / and choose “A place to fill in”, or let them leave remarks.</p>}
        <Btn kind="quiet" onClick={() => beforeItGoes(path, () => setAgain((n) => n + 1))}>Before it goes</Btn>
        <Btn onClick={onClose}>Cancel</Btn>
        <Btn kind="main" disabled={!ready || busy || nothing} onClick={() => void make()}>{names.length > 1 ? `Make ${names.length} files` : 'Make the file'}</Btn>
      </div>
    </Slip>
  );
}

function Can({ on, name, say, fixed, onChange }: { on: boolean; name: string; say?: string; fixed?: boolean; onChange?(next: boolean): void }) {
  return (
    <label className="x-send-can">
      <Tick on={on} name={name} disabled={fixed} onChange={onChange} />
      <span>{name}</span>
      {say && <small>{say}</small>}
    </label>
  );
}

/** What doesn't travel, said before it is made. */
function Stays({ ready, remarks, pencils, embeds, onEmbeds }: { ready: Ready; remarks: number; pencils: number; embeds: boolean; onEmbeds(next: boolean): void }) {
  const { left } = ready.note;
  const live = [...new Set(left.live)];
  const out = [
    left.details && 'the note’s details',
    left.hidden > 0 && plural(left.hidden, 'hidden remark'),
    remarks > 0 && plural(remarks, 'comment'),
    pencils > 0 && `${plural(pencils, 'change')} still in pencil`,
    left.live.length > 0 && `${plural(left.live.length, 'block')} that only ${left.live.length === 1 ? 'works' : 'work'} in Ironleaf (${live.join(', ')})`,
    ready.lost > 0 && `${plural(ready.lost, 'picture')} that couldn’t be put inside`,
    left.embeds > 0 && !embeds && plural(left.embeds, 'note shown inside it', 'notes shown inside it'),
  ].filter((x): x is string => !!x);
  const links = /(?:^|[^!])\[\[|(?:^|[^!])\[[^\]\n]{1,300}\]\(/m.test(ready.note.text);
  if (!out.length && !links && !left.embeds) return null;
  return (
    <div className="x-send-stays">
      <p>{out.length ? `Left out: ${out.length > 1 ? `${out.slice(0, -1).join(', ')} and ${out.at(-1)}` : out[0]}. ` : ''}{links && 'The words of a link go, but not where it leads.'}</p>
      {left.embeds > 0 && <Can on={embeds} name={left.embeds === 1 ? 'Put in the words of the note shown inside it' : 'Put in the words of the notes shown inside it'} onChange={onEmbeds} />}
    </div>
  );
}

type Size = 'phone' | 'wide';

/** The page itself, as it will be, in a phone or on a computer. Nothing in it runs here. */
function Look({ path, ready, c, to }: { path: string; ready: Ready | null; c: Choices; to: string }) {
  const [size, setSize] = useState<Size>('phone');
  const [html, setHtml] = useState('');
  const letters = useMemo(() => import('./letters').then((m) => m.lettersFor(ready?.note.text ?? '')), [ready?.note.text]);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    const t = setTimeout(() => void letters.then((l) => pageFor(path, ready, c, to, 'preview', { preview: true, letters: l })).then((h) => live && setHtml(h), showError), html ? 180 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ready, c, to, letters]);
  return (
    <div className="x-send-look" data-size={size}>
      <PickOne name="Show it on" value={size} of={[{ id: 'phone', label: 'On a phone' }, { id: 'wide', label: 'On a computer' }]} onChange={setSize} />
      <div className="x-send-frame">{html && <iframe title="The page as they will see it" sandbox="" srcDoc={html} tabIndex={-1} />}</div>
    </div>
  );
}

/** It is made. Ironleaf sends nothing, so: where it is, a way to pick it up, and words to go with it. */
function Made({ made: { record, copies }, from, onClose }: { made: SendMade; from: string; onClose(): void }) {
  const names = record.people.filter((p) => p.name).map((p) => p.name);
  const [to, setTo] = useState(names.length === 1 ? names[0] : '');
  const letter = letterFor(record, from, today(), to);
  const many = record.people.length > 1;
  return (
    <Slip wide onClose={onClose} name="It’s ready to send">
      <div className="d-slip-in">
        <h2>{many ? `${plural(record.people.length, 'file')} are ready to send` : 'It’s ready to send'}</h2>
        <p className="d-slip-say">Put {many ? 'each person’s file' : 'the file'} in an e-mail or a message yourself: Ironleaf sends nothing. When {many ? 'one comes' : 'it comes'} back, drop it anywhere on Ironleaf and the answers stand in pencil on the note.</p>
        <p className="x-send-where">{record.people[0].file}{many && <small> and {plural(record.people.length - 1, 'more', 'more')} beside it</small>}</p>
        <div className="x-send-take">
          <Btn onClick={() => void window.nv.send.show(record.id).catch(showError)}>Show {many ? 'them' : 'it'} in {many ? 'their' : 'its'} folder</Btn>
          {copies && <Btn onClick={() => void window.nv.send.copy(record.id).then(() => toast(many ? 'The files are copied, ready to paste.' : 'The file is copied, ready to paste.'), showError)}>Copy the {many ? 'files' : 'file'}</Btn>}
        </div>
        <div className="x-send-letter">
          <header>
            <span>Words for the e-mail{names.length > 1 && <>, to <Pick name="Who the e-mail is to" menu={() => [{ label: 'everyone', checked: !to, run: () => setTo('') }, ...names.map((n) => ({ label: n, checked: n === to, run: () => setTo(n) }))]}>{to || 'everyone'}</Pick></>}</span>
            <Btn kind="quiet" onClick={() => copyWords(letter.subject, 'The subject is copied.')}>Copy the subject</Btn>
            <Btn kind="quiet" onClick={() => copyWords(letter.body, 'The e-mail’s words are copied.')}>Copy the words</Btn>
          </header>
          <b>{letter.subject}</b>
          <p>{letter.body}</p>
        </div>
        <div className="d-slip-acts"><Btn kind="main" onClick={onClose}>Done</Btn></div>
      </div>
    </Slip>
  );
}
