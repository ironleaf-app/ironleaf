// Starting a publication, and bringing in one written as a note before this pack: what was read from the note is shown
// first, and nothing is written until the person says. The note keeps every word; its PDFs stay where they are.

import { useEffect, useState } from 'react';
import { longDate, readSchedule, TEMPLATES, templateOf, type ImportPlan, type Section } from '../../../../../../shared/publications';
import { plural } from '../../../../../../shared/words';
import { showError } from '../../../../state/store';
import { openRecordForm, valueWords } from '../../../../views/modules/RecordForm';
import { Btn, Part, Row, Rows, Slip, Tick, Wait } from '../../../kit/parts';
import { listed } from '../ph';
import { act, choose, pagesWords } from './pub';

export function startPublication(): void {
  openRecordForm({
    title: 'Start a publication',
    icon: 'newspaper',
    line: 'It begins with a front page, news, sport and puzzles. Change its sections, their pages and where their pieces come from in Settings.',
    ok: 'Start it',
    fields: [
      { key: 'title', label: 'Name', kind: 'text', required: true, placeholder: 'The Harbour Gazette' },
      { key: 'motto', label: 'Motto', kind: 'text', placeholder: 'News from our house to yours' },
      { key: 'schedule', label: 'Comes out', kind: 'text', placeholder: 'Sat 08:00', hint: 'Days and a time, or nothing to send it when you choose.' },
      { key: 'template', label: 'Layout', kind: 'choice', options: TEMPLATES.map((t) => t.name), hint: 'How the pages look. Change it whenever you like.' },
    ],
    submit: async (v) => {
      const title = valueWords(v, 'title');
      const schedule = valueWords(v, 'schedule');
      if (schedule && !readSchedule(schedule)) throw new Error('Write when it comes out like “Mon, Fri 07:00”.');
      const rel = await window.nv.pub.create({ title, masthead: title, motto: valueWords(v, 'motto'), schedule, template: templateOf(valueWords(v, 'template')).id });
      choose(rel);
      await act(async () => rel, `Started ${title}.`);
    },
  });
}

export function ImportSlip({ path, onClose }: { path: string; onClose(): void }) {
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [sections, setSections] = useState<Section[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void window.nv.pub.importPlan(path).then((p) => {
      setPlan(p);
      setPicked(new Set(p.editions.flatMap((e, i) => (e.unlinked ? [] : [i]))));
      setSections(p.sections);
    }, showError);
  }, [path]);
  const flip = (i: number) => setPicked((p) => (p.has(i) ? new Set([...p].filter((x) => x !== i)) : new Set([...p, i])));
  const set = (i: number, patch: Partial<Section>) => setSections((all) => all.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const bring = async () => {
    setBusy(true);
    const done = await act(() => window.nv.pub.importApply(path, { editions: [...picked], sections }), (w) => w);
    setBusy(false);
    if (!done) return;
    choose(path);
    onClose();
  };
  return (
    <Slip wide name="Bring in a publication" onClose={() => !busy && onClose()}>
      <div className="d-slip-in">
        <h2>Bring in {plan?.title ?? 'the publication'}</h2>
        <p className="d-slip-say">This is what was read from the note. Change anything first. The note keeps every word, and its PDFs and pictures stay where they are.</p>
        {!plan ? <Wait lines={4} name="Reading the note" /> : (
          <>
            {plan.read.length > 0 && <ul className="ph-read">{plan.read.map((r) => <li key={r}>{r}</li>)}</ul>}
            <Part name="Sections" count={sections.length || undefined}>
              {!sections.length && <p className="d-said">None were found in the note, so it starts with a front page, news, sport and puzzles.</p>}
              {sections.length > 0 && (
                <div className="d-table-box">
                  <table className="d-table ph-bring" aria-label="Sections">
                    <thead><tr><th scope="col">Section</th><th scope="col">Pages</th><th scope="col">Sources</th><th scope="col">Rules</th></tr></thead>
                    <tbody>
                      {sections.map((s, i) => (
                        <tr key={i}>
                          <td><input className="d-inplace" value={s.name} onChange={(e) => set(i, { name: e.target.value })} aria-label="Section" /></td>
                          <td><input className="d-inplace ph-few" type="number" min={0.5} step={0.5} value={s.pages} onChange={(e) => set(i, { pages: Number(e.target.value) || 1 })} aria-label={`Pages for ${s.name}`} title={pagesWords(s.pages)} /></td>
                          <td><input className="d-inplace" value={s.sources} onChange={(e) => set(i, { sources: e.target.value })} aria-label={`Sources for ${s.name}`} /></td>
                          <td><input className="d-inplace" value={s.rules} onChange={(e) => set(i, { rules: e.target.value })} aria-label={`Rules for ${s.name}`} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Part>
            <Part name="Editions" count={plan.editions.length || undefined}>
              <Rows name="Editions" className="ph-choose">
                {plan.editions.map((e, i) => (
                  <Row
                    key={i}
                    tick={<Tick on={picked.has(i)} name={e.pdf} onChange={() => flip(i)} />}
                    on={picked.has(i)}
                    onOpen={() => flip(i)}
                    name={`${e.number ? `Number ${e.number}` : 'Edition'}${e.preview ? ', a preview' : ''}`}
                    say={e.lead}
                    facts={
                      <>
                        <span>{longDate(e.date) || 'No day found'}</span>
                        <span>{e.pdf.split('/').pop()}</span>
                        {e.pictures.length > 0 && <span>keeps {listed(e.pictures.map((p) => p.label))}</span>}
                        {e.sameAs ? <span className="d-late">Looks like the same file as {e.sameAs}</span> : e.unlinked && <span className="d-late">Found in the vault, not linked from the note</span>}
                      </>
                    }
                  />
                ))}
              </Rows>
            </Part>
          </>
        )}
        <div className="d-slip-acts">
          <Btn onClick={onClose} disabled={busy}>Not now</Btn>
          <Btn kind="main" disabled={!plan || busy} onClick={() => void bring()}>{busy ? 'Bringing it in' : `Bring it in with ${plural(picked.size, 'edition')}`}</Btn>
        </div>
      </div>
    </Slip>
  );
}
