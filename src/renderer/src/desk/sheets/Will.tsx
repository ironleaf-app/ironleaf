// A will for your notes: for each person, the parts that are theirs, a letter they read first, and one press that seals it
// all in a file of its own. The words that open it go on a card to print. Ironleaf sends nothing and watches nothing.

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { isoOf, midDay, plainDay } from '../../../../shared/hub';
import { partsWords, type WillNow, type WillPart, type WillPerson } from '../../../../shared/will';
import { plural } from '../../../../shared/words';
import { openMenu } from '../../components/Menu';
import { useAreas } from '../../state/areas';
import { newId } from '../../state/comments';
import { showError, toast, useApp } from '../../state/store';
import { Btn, Field, Find, None, Part, SheetPage, Slip, Tick, Tool, Wait, Word } from '../kit/parts';
import { useReading } from '../kit/reading';
import type { SheetProps } from '../sheet';

const PLACES = 8;
const numbers = (n: { notes: number; files: number }) => [plural(n.notes, 'note'), n.files ? plural(n.files, 'file') : ''].filter(Boolean).join(' and ');
const same = (a: Pick<WillPart, 'is' | 'at'>, b: Pick<WillPart, 'is' | 'at'>) => a.is === b.is && a.at === b.at;

/** Who it is for, what is theirs, and what they read first. */
function Edit({ of, onClose }: { of: WillPerson | null; onClose(): void }) {
  const notes = useApp((s) => s.notes);
  const set = useAreas();
  const areas = useMemo(() => set?.areas ?? [], [set]);
  const [name, setName] = useState(of?.name ?? '');
  const [gets, setGets] = useState<WillPart[]>(of?.gets ?? []);
  const [letter, setLetter] = useState(of?.letter ?? '');
  const [find, setFind] = useState('');
  const [busy, setBusy] = useState(false);
  const got = useReading('will-count', [gets], () => window.nv.will.count(gets), 150);
  const all = gets.some((g) => g.is === 'all');
  // The parts of life as they are set up; without any, the folders the notes lie in.
  const parts = useMemo<WillPart[]>(() => {
    if (areas.length) return areas.map((a) => ({ is: 'area', at: a.id, name: a.name }));
    const top = new Set(notes.filter((n) => n.path.includes('/')).map((n) => n.path.slice(0, n.path.indexOf('/'))));
    return [...top].toSorted((a, b) => a.localeCompare(b)).map((f) => ({ is: 'folder', at: f, name: f }));
  }, [areas, notes]);
  const places = useMemo<WillPart[]>(() => {
    const folders = new Set(notes.flatMap((n) => { const s = n.path.split('/').slice(0, -1); return s.map((_, i) => s.slice(0, i + 1).join('/')); }));
    const projects = notes.filter((n) => n.props?.type === 'project');
    const own = new Set(projects.map((p) => p.path.split('/').slice(0, -1).join('/')));
    return [
      ...projects.map((p): WillPart => ({ is: 'project', at: p.path, name: p.title })),
      ...[...folders].filter((f) => !own.has(f) && !areas.some((a) => a.folder === f)).map((f): WillPart => ({ is: 'folder', at: f, name: f.split('/').pop()! })),
    ].toSorted((a, b) => a.name.localeCompare(b.name));
  }, [notes, areas]);
  const want = find.trim().toLowerCase();
  const found = want ? places.filter((p) => `${p.name} ${p.at}`.toLowerCase().includes(want) && !parts.some((x) => same(x, p))) : [];
  const chosen = gets.filter((g) => (g.is === 'project' || g.is === 'folder') && !parts.some((p) => same(p, g)));
  const listed = [...chosen, ...found.filter((p) => !chosen.some((c) => same(c, p))).slice(0, PLACES)];
  const turn = (p: WillPart, on: boolean) => setGets((g) => (on ? [...g.filter((x) => x.is !== 'all'), p] : g.filter((x) => !same(x, p))));
  const line = (p: WillPart, say?: string) => (
    <li key={`${p.is} ${p.at}`}><label><Tick on={gets.some((g) => same(g, p))} name={p.name} disabled={all && p.is !== 'all'} onChange={(on) => (p.is === 'all' ? setGets(on ? [p] : []) : turn(p, on))} /><span>{p.name}{say && <small className="d-facts">{say}</small>}</span></label></li>
  );
  const keep = () => {
    setBusy(true);
    void window.nv.will.save({ id: of?.id ?? newId(), name, gets, letter }).then(onClose, (err: unknown) => (setBusy(false), showError(err)));
  };
  return (
    <Slip wide onClose={onClose} name={of ? `What ${of.name} gets` : 'Add somebody'}>
      <form className="d-slip-in" onSubmit={(e) => { e.preventDefault(); if (name.trim() && !busy) keep(); }}>
        <h2>{of ? `What ${of.name} gets` : 'Add somebody'}</h2>
        <Field name="Their name"><input className="d-box" value={name} autoFocus={!of} onChange={(e) => setName(e.target.value)} placeholder="As the letter would say it" /></Field>
        <fieldset className="h-will-gets">
          <legend>What they get</legend>
          <ul>
            {line({ is: 'all', at: '', name: 'Everything' }, 'Every note that isn’t private')}
            {parts.map((p) => line(p))}
          </ul>
          {!all && (
            <>
              <Find value={find} onChange={setFind} placeholder="Or find one project or folder" />
              {listed.length > 0 && <ul>{listed.map((p) => line(p, p.is === 'project' ? 'Project' : `Folder: ${p.at.replaceAll('/', ' / ')}`))}</ul>}
              {want && !found.length && <p className="d-said">No project or folder is called that.</p>}
              {found.length > listed.length && <p className="d-said">{plural(found.length - listed.length, 'more', 'more')}. Type a little more of its name.</p>}
            </>
          )}
          <p className="d-said" role="status">{!gets.length ? 'Nothing chosen yet.' : got ? `${numbers(got)} as things stand.` : 'Counting…'}</p>
        </fieldset>
        <Field name="A letter they read first" help="Where things are, who to ring, what you would want done. Or just what you would like to say.">
          <textarea className="d-box h-will-letter" rows={7} value={letter} onChange={(e) => setLetter(e.target.value)} />
        </Field>
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={onClose}>Leave it</Btn>
          <Btn kind="main" type="submit" disabled={!name.trim() || busy}>Keep</Btn>
        </div>
      </form>
    </Slip>
  );
}

/** The card, alone on a sheet of paper. */
function Card({ of, words, from }: { of: WillPerson; words: string; from: string }) {
  return createPortal(
    <div className="print-root h-will-card">
      <h1>For {of.name}</h1>
      <p>{from ? `${from} has` : 'You have been'} left you some notes, in a file called “{of.sealed?.file ?? `For ${of.name}.html`}”.</p>
      <ol>
        <li>Open that file in a web browser, on a computer. It needs no internet and nothing to install.</li>
        <li>Type these {words.split(' ').length} words, in this order.</li>
        <li>Press Open. “Save all of it” gives you every note and picture as plain files.</li>
      </ol>
      <ol className="h-will-words">{words.split(' ').map((w, i) => <li key={i}>{w}</li>)}</ol>
      <p>Keep this card apart from the file. Whoever has both can read it.</p>
    </div>,
    document.body,
  );
}

function Words({ of, words, from, said, onClose }: { of: WillPerson; words: string; from: string; said?: string; onClose(): void }) {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printing) return;
    document.body.classList.add('is-printing');
    void window.nv.exports.print(`For ${of.name}`, { w: 210, h: 297 }).catch(showError).finally(() => (document.body.classList.remove('is-printing'), setPrinting(false)));
    return () => document.body.classList.remove('is-printing');
  }, [printing, of.name]);
  return (
    <Slip onClose={onClose} name={`The words that open ${of.name}’s file`}>
      <div className="d-slip-in">
        <h2>The words that open it</h2>
        <p className="d-slip-say">{said}{said && ' '}Give {of.name} the file, and leave these words where they will be found: with your papers, or with somebody you trust. Never both in one place.</p>
        <ol className="h-will-words">{words.split(' ').map((w, i) => <li key={i}>{w}</li>)}</ol>
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={() => void navigator.clipboard.writeText(words).then(() => toast('The words are copied.'), showError)}>Copy them</Btn>
          <Btn onClick={onClose}>Done</Btn>
          <Btn kind="main" disabled={printing} onClick={() => setPrinting(true)}>Print the card</Btn>
        </div>
      </div>
      {printing && <Card of={of} words={words} from={from} />}
    </Slip>
  );
}

function One({ of, today, onEdit, onSeal, onWords, sealing }: { of: WillNow; today: string; sealing: boolean; onEdit(): void; onSeal(): void; onWords(): void }) {
  const { sealed, now } = of;
  const old = !!sealed && now.changed > 0;
  const take = () => void window.nv.will.off(of.id).then(() => toast(`${of.name} is taken off. A file already sealed still opens.`, { label: 'Undo', run: () => void window.nv.will.back(of.id).catch(showError) }), showError);
  return (
    <li className="h-will-one">
      <div>
        <h3><Word plain onClick={onEdit}>{of.name}</Word></h3>
        <p>{of.gets.length ? partsWords(of.gets, 6) : 'Nothing chosen yet'}{of.letter.trim() ? of.gets.length ? ', and a letter' : ', but a letter is written' : ''}</p>
        <p className="d-facts">
          {(of.gets.length > 0 || !!now.notes) && <span>{numbers(now)}</span>}
          {sealed ? <span>{`Sealed ${midDay(plainDay(isoOf(new Date(sealed.at)), today)).replace(/^(?=\w+ \d)/, 'on ')}`}</span> : <span>Not sealed yet</span>}
          {old && <span data-late>{plural(now.changed, 'note has', 'notes have')} changed since</span>}
          {!!sealed?.left && <span>{plural(sealed.left, 'file was', 'files were')} too big to go in</span>}
        </p>
      </div>
      <div className="h-will-acts">
        <Btn kind={!sealed || old ? 'main' : undefined} disabled={sealing} onClick={onSeal}>{sealing ? 'Sealing…' : sealed ? 'Seal it again' : 'Seal it'}</Btn>
        <Tool icon="more" name={`More for ${of.name}`} onClick={(e) => openMenu(e.currentTarget, [
          { label: 'Change it', icon: 'pencil', run: onEdit },
          { label: 'The words that open it', icon: 'eye', disabled: !of.words || !sealed, run: onWords },
          { separator: true },
          { label: 'Take them off', icon: 'trash', danger: true, run: take },
        ])} />
      </div>
    </li>
  );
}

export function WillSheet({ tab }: SheetProps) {
  const revision = useApp((s) => s.revision);
  const [tick, setTick] = useState(0);
  useEffect(() => window.nv.will.onChanged(() => setTick((n) => n + 1)), []);
  const got = useReading('will', [revision, tick], () => window.nv.will.read(), 400);
  const [edit, setEdit] = useState<WillPerson | 'new' | null>(null);
  const [words, setWords] = useState<{ of: WillPerson; words: string; said?: string } | null>(null);
  const [sealing, setSealing] = useState('');
  const [from, setFrom] = useState<string | null>(null);
  const today = isoOf(Date.now());
  const seal = (of: WillNow) => {
    setSealing(of.id);
    void window.nv.will.seal(of.id).then((made) => {
      if (!made) return;
      const left = made.left.length ? ` Too big to go in: ${made.left.slice(0, 4).join(', ')}${made.left.length > 4 ? ` and ${made.left.length - 4} more` : ''}.` : '';
      setWords({
        of: { ...of, sealed: { at: '', notes: made.notes, files: made.files, left: made.left.length, file: made.file.split(/[\\/]/).pop()! } },
        words: made.words,
        said: `${numbers(made)} are sealed for ${of.name}.${left}${made.kept ? '' : ' This PC has nowhere safe to keep the words, so write them down now: they won’t be shown again, and sealing it again makes new ones.'}`,
      });
    }, showError).finally(() => setSealing(''));
  };
  const show = (of: WillNow) => void window.nv.will.words(of.id).then((w) => (w ? setWords({ of, words: w }) : toast('This PC no longer has those words. Seal it again for new ones.')), showError);
  const people = got?.people;
  return (
    <SheetPage
      tab={tab}
      title="A will for your notes"
      lede="If one day you can’t open them: who gets which part. Each person has one file, sealed with words only they are given, that opens in any web browser."
      acts={!!people?.length && <Btn kind="main" onClick={() => setEdit('new')}>Add somebody</Btn>}
    >
      {!got || !people ? <Wait /> : !people.length ? (
        <None title="Nobody yet" act={<Btn kind="main" onClick={() => setEdit('new')}>Add somebody</Btn>}>Say who gets what, and write them a letter if you want to. Nothing is sent to anybody: you give them the file yourself.</None>
      ) : (
        <Part name="Who gets what" count={people.length}>
          <ul className="h-will">{people.map((p) => <One key={p.id} of={p} today={today} sealing={sealing === p.id} onEdit={() => setEdit(p)} onSeal={() => seal(p)} onWords={() => show(p)} />)}</ul>
          <Field name="Whose notes the file says they are"><input className="d-box h-will-from" value={from ?? got.from} onChange={(e) => setFrom(e.target.value)} onBlur={() => from !== null && void window.nv.will.from(from).catch(showError)} placeholder="Your name" /></Field>
        </Part>
      )}
      <Part name="Before you rely on it">
        <ul className="h-will-know">
          <li><b>Ironleaf can’t tell that something has happened to you.</b> It sends nothing by itself. The file and the card are what they will have, so put each where it will be found.</li>
          <li><b>A sealed file never changes.</b> When your notes have moved on, seal it again and give them the new one. If this PC can keep them safe, the words stay the same.</li>
          <li><b>Private notes are never in it</b>, whatever you choose. Write what somebody will need from them in the letter, or say there how to open them.</li>
          <li><b>Nobody can open it without the words</b>, and that includes us. If the card is lost, seal it again and print a new one.</li>
        </ul>
      </Part>
      {edit && <Edit of={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {words && <Words {...words} from={from ?? got?.from ?? ''} onClose={() => setWords(null)} />}
    </SheetPage>
  );
}
