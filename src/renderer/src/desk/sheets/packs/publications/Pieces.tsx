// The pieces: every story, table, picture and puzzle a publication has, each kept once with its source and where it ran,
// and the slip a new one is written on.

import { useState, type FormEvent } from 'react';
import type { EditionView, ItemView } from '../../../../../../main/publications';
import { wordsToRead } from '../../../../../../shared/pack-sums';
import { ITEM_KINDS, kindInfo } from '../../../../../../shared/publications';
import { plural } from '../../../../../../shared/words';
import { fileUrl } from '../../../../lib/resolve';
import { type Line, Lines } from '../../../kit/figures';
import { Btn, Field, Find, None, Part, Pick, PickOne, Slip, Tick } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { type Kind, useNarrow } from '../narrow';
import { startHere } from '../ph';
import { act, keepPiece, todayIso, type Cur } from './pub';
import { PieceTable } from './tables';

const PICTURED = ['story', 'image', 'cartoon'];
const FEW = 6;
/** What a section's pieces may come from, when a piece of this kind has to say. */
const mustSay = (cur: Cur, kind: string, section: string): string => (kind === 'story' || kind === 'brief' ? (cur.pub.sections.find((s) => s.name === section)?.sources ?? '') : '');

const tally = (of: readonly ItemView[], key: (i: ItemView) => string, n: (i: ItemView) => number): Line[] => {
  const by = new Map<string, { n: number; pieces: number }>();
  for (const i of of) if (key(i)) by.set(key(i), { n: (by.get(key(i))?.n ?? 0) + n(i), pieces: (by.get(key(i))?.pieces ?? 0) + 1 });
  return [...by].filter(([, x]) => x.n).sort((a, b) => b[1].n - a[1].n).map(([id, x]) => ({ id, name: id, n: x.n, say: x.n.toLocaleString('en-AU'), title: plural(x.pieces, 'piece') }));
};

export function Pieces({ cur, working }: { cur: Cur; working?: EditionView }) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [section, setSection] = useState('');
  const [source, setSource] = useState('');
  const kinds: Kind<ItemView>[] = [
    ...(working ? [{ id: 'this', label: `in ${working.label}`, is: (i: ItemView) => i.editions.includes(working.label) }] : []),
    { id: 'free', label: 'not in an edition yet', is: (i) => !i.editions.length },
    { id: 'lead', label: 'lead stories', one: 'lead story', is: (i) => i.lead },
    { id: 'unsaid', label: 'with no source', tone: 'soon', is: (i) => !i.source && !!mustSay(cur, i.kind, i.section) },
    { id: 'wrong', label: 'with something wrong', tone: 'late', is: (i) => i.problems.length > 0 },
  ];
  const { numbers, of, on } = useNarrow(kinds, cur.items, 'The pieces');
  const has = ITEM_KINDS.map((k) => ({ ...k, count: cur.items.filter((i) => i.kind === k.id).length })).filter((k) => k.count);
  if (!cur.items.length)
    return <None title="No pieces yet">A story, a brief, a weather table or a picture. Each is kept once and can run in any edition.</None>;
  const list = of.filter((i) => (!kind || i.kind === kind) && (on || ((!section || i.section === section) && (!source || i.source === source))) && `${i.headline} ${i.source} ${i.section} ${i.credit}`.toLowerCase().includes(q.trim().toLowerCase()));
  const words = tally(cur.items, (i) => i.section, (i) => wordsToRead([i]));
  const from = tally(cur.items, (i) => i.source, () => 1);
  const flip = (now: string, set: (next: string) => void) => (id: string) => set(id === now ? '' : id);
  return (
    <div>
      <div className="pk-top">{numbers}</div>
      {!on && (words.length > 1 || from.length > 1) && (
        <div className={words.length > 1 && from.length > 1 ? 'd-spread ps-two' : 'ps-two'}>
          {words.length > 1 && <Part name="Words in each section"><Lines name="Words in each section" of={words} value={section || undefined} onPick={flip(section, setSection)} /></Part>}
          {from.length > 1 && <Part name="Where they come from" count={from.length > FEW ? `the ${FEW} most used` : undefined}><Lines name="Where the pieces come from" of={from.slice(0, FEW)} value={source || undefined} onPick={flip(source, setSource)} /></Part>}
        </div>
      )}
      <Part
        name={on ? cap(kinds.find((k) => k.id === on)!.label) : [section, source && `from ${source}`].filter(Boolean).join(', ') || 'Every piece'}
        count={list.length}
        acts={
          <>
            <Find value={q} onChange={setQ} placeholder="Find a piece" />
            {has.length > 1 && <Pick name="Kind" menu={() => [{ label: 'Every kind', checked: !kind, run: () => setKind('') }, ...has.map((k) => ({ label: k.name, hint: String(k.count), checked: k.id === kind, run: () => setKind(k.id) }))]}>{kindInfo(kind)?.name ?? 'Every kind'}</Pick>}
          </>
        }
      >
        {list.length ? <PieceTable of={list} thumbs={kind === 'image' || kind === 'cartoon'} today={todayIso()} /> : <None title={q ? `Nothing matches “${q}”` : 'Nothing here'} />}
      </Part>
    </div>
  );
}

const WORDS: Record<string, { name: string; hint: string }> = {
  story: { name: 'The story', hint: 'A paragraph per line. Keep to what the source says.' },
  brief: { name: 'Words', hint: 'Two or three sentences.' },
  weather: { name: 'The table', hint: '| Place | Today | Tomorrow |\n| --- | --- | --- |\n| Port Arden | 21° Sunny | 18° Showers |' },
  sports: { name: 'The table', hint: '| Team | P | W | L | Pts |\n| --- | --- | --- | --- | --- |\n| Arden Hawks | 8 | 6 | 2 | 12 |' },
  image: { name: 'Caption', hint: 'What the picture shows.' },
  cartoon: { name: 'Captions, one per panel', hint: '1. What happens in the first panel\n2. The second\n3. The punchline' },
  quote: { name: 'Words', hint: 'As they were said.' },
  onthisday: { name: 'Words', hint: '- **1969:** What happened\n- **1990:** Something else' },
};

/** Writing a new piece. `into`: the edition it is for. */
export function PieceForm({ cur, section, into, onClose }: { cur: Cur; section?: string; into?: EditionView; onClose(): void }) {
  const [v, setV] = useState({ kind: 'story', section: section ?? cur.pub.sections[0]?.name ?? '', headline: '', deck: '', body: '', source: '', sourceUrl: '', credit: '', who: '', image: '', lead: false, date: todayIso() });
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof v>) => setV((x) => ({ ...x, ...patch }));
  const rule = cur.pub.sections.find((s) => s.name === v.section);
  const needsSource = !!mustSay(cur, v.kind, v.section);
  const words = WORDS[v.kind]!;
  const spoken = v.kind === 'quote' || v.kind === 'onthisday';
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const kept = await keepPiece(cur, v, into);
    setBusy(false);
    if (kept) onClose();
  };
  return (
    <Slip wide name="Write a piece" onClose={onClose}>
      <form className="d-slip-in" onSubmit={(e) => void submit(e)}>
        <h2>Write a piece</h2>
        <PickOne name="Kind of piece" value={v.kind} onChange={(kind) => set({ kind })} of={ITEM_KINDS.filter((k) => !k.puzzle).map((k) => ({ id: k.id, label: k.name, title: k.words }))} />
        <div className="d-form">
          <label className="d-field" data-wide>
            <span>{v.kind === 'quote' ? 'A few words to know it by' : v.kind === 'image' || v.kind === 'cartoon' ? 'Title' : 'Headline'}</span>
            <input className="d-box" value={v.headline} onChange={(e) => set({ headline: e.target.value })} required ref={startHere} />
          </label>
          {v.kind === 'story' && (
            <label className="d-field" data-wide>
              <span>Standfirst, if it has one</span>
              <input className="d-box" value={v.deck} onChange={(e) => set({ deck: e.target.value })} placeholder="One line under the headline that says why it matters" />
            </label>
          )}
          <label className="d-field" data-wide>
            <span>{words.name}</span>
            <textarea className="d-box" rows={v.kind === 'story' ? 9 : 5} value={v.body} onChange={(e) => set({ body: e.target.value })} placeholder={words.hint} spellCheck />
          </label>
          <Field name="Section" help={rule?.rules}>
            <select className="d-box" value={v.section} onChange={(e) => set({ section: e.target.value })}>{cur.pub.sections.map((s) => <option key={s.name}>{s.name}</option>)}</select>
          </Field>
          {!into && <Field name="Day"><input className="d-box" type="date" value={v.date} onChange={(e) => set({ date: e.target.value })} /></Field>}
          {!spoken && (
            <>
              <Field name="Source" help={needsSource ? `${v.section} takes its pieces from ${rule!.sources}.` : undefined}><input className="d-box" value={v.source} onChange={(e) => set({ source: e.target.value })} placeholder="Where it came from" required={needsSource} /></Field>
              <Field name="Source link"><input className="d-box" type="url" value={v.sourceUrl} onChange={(e) => set({ sourceUrl: e.target.value })} placeholder="https://" /></Field>
            </>
          )}
          {v.kind === 'quote' && <Field name="Who said it"><input className="d-box" value={v.who} onChange={(e) => set({ who: e.target.value })} /></Field>}
          {PICTURED.includes(v.kind) && (
            <>
              <div className="d-field">
                <span>{v.kind === 'cartoon' ? 'The strip' : 'Picture'}</span>
                <div className="ph-picture">
                  {v.image && <img className="ph-thumb" src={fileUrl(v.image)} alt="" />}
                  <Btn onClick={() => void act(() => window.nv.pub.pickPicture(cur.pub.path)).then((r) => r && set({ image: r }))}>{v.image ? 'Choose another' : 'Choose a picture'}</Btn>
                  {v.image && <Btn kind="quiet" onClick={() => set({ image: '' })}>No picture</Btn>}
                </div>
              </div>
              <Field name="Credit"><input className="d-box" value={v.credit} onChange={(e) => set({ credit: e.target.value })} placeholder="Photo by" /></Field>
            </>
          )}
          {v.kind === 'story' && (
            <div className="ph-check" data-wide>
              <Tick on={v.lead} name="The lead story" onChange={(lead) => set({ lead })} />
              <span>The lead story: across the top of the front page, with a big headline.</span>
            </div>
          )}
        </div>
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={onClose} disabled={busy}>Cancel</Btn>
          <Btn kind="main" type="submit" disabled={busy || !v.headline.trim() || (needsSource && !v.source.trim())}>Keep it</Btn>
        </div>
      </form>
    </Slip>
  );
}

