// SPDX-License-Identifier: AGPL-3.0-or-later
// A note made into something to hand over: a report, a one-pager, a proposal, a handout, a poster or slides, laid out in
// the person's brand kit by their own AI, printed, looked over and mended before it shows here. Then ask for changes in
// words, or save it as a file. The note itself is never changed.

import { useEffect, useRef, useState } from 'react';
import { DESIGN_FORMATS, DESIGN_KINDS, DESIGN_REFERENCES, designReference, type DesignFormat, type DesignKind, type DesignLayout, type DesignViewOut } from '../../../shared/design-doc';
import { Btn, Field, Pick, Slip, Tool, Wait } from '../desk/kit/parts';
import { Ask } from '../desk/sheets/places/Ask';
import { called } from '../desk/sheets/places/parts';
import { some } from '../desk/sheets/today/say';
import { errorMessage } from '../lib/errors';
import * as A from '../state/actions';
import { docs } from '../state/docs';
import { attachExportToNote, designInputFor, isKeepNote } from '../state/share';
import { showError, toast } from '../state/store';

const fileWords = (f: DesignFormat) => (f === 'pdf' ? 'a PDF' : `a ${DESIGN_FORMATS[f].name} file`);

/** The printed pages, one at a time: pressed, a page shows at its own size. */
function Pages({ of, at, onTurn }: { of: DesignViewOut; at: number; onTurn(page: number): void }) {
  const [drawn, setDrawn] = useState<Record<number, string>>({});
  const [wrong, setWrong] = useState('');
  const [big, setBig] = useState(false);
  const picture = of.shots[at - 1] ?? drawn[at];
  useEffect(() => setDrawn({}), [of]);
  useEffect(() => {
    if (picture || at > of.pages) return;
    let live = true;
    setWrong('');
    window.nv.design.previewPage(of.id, at).then((src) => live && setDrawn((d) => ({ ...d, [at]: src })), (err) => live && setWrong(errorMessage(err)));
    return () => void (live = false);
  }, [of, at, picture]);
  return (
    <section className="sl-pages" aria-label="The pages">
      <button type="button" className="d-scroll" data-big={big || undefined} aria-pressed={big} title={big ? 'Fit the page' : 'See it at its own size'} onClick={() => setBig(!big)}>
        {picture ? <img src={picture} alt={`Page ${at}`} /> : wrong ? <span role="alert">{wrong}</span> : <Wait lines={6} name="Drawing the page" />}
      </button>
      {of.pages > 1 && (
        <p>
          <Tool icon="back" name="The page before" disabled={at <= 1} onClick={() => onTurn(at - 1)} />
          <Pick name="Which page" menu={() => Array.from({ length: of.pages }, (_, i) => ({ label: of.pageHeadings[i]?.[0] ? `${i + 1}. ${of.pageHeadings[i][0]}` : `Page ${i + 1}`, checked: i + 1 === at, run: () => onTurn(i + 1) }))}>Page {at} of {of.pages}</Pick>
          <Tool icon="forward" name="The next page" disabled={at >= of.pages} onClick={() => onTurn(at + 1)} />
        </p>
      )}
    </section>
  );
}

export function DesignDialog({ path, onClose }: { path: string; onClose(): void }) {
  const title = A.titleOf(path);
  const [step, setStep] = useState<'choose' | 'making' | 'made'>('choose');
  const [kind, setKind] = useState<DesignKind>('report');
  const [look, setLook] = useState('');
  const [layout, setLayout] = useState<DesignLayout>('template');
  const [brief, setBrief] = useState('');
  const [ai, setAi] = useState<{ model: string | null; pictures: boolean } | null>(null);
  const [steps, setSteps] = useState<string[]>([]);
  const [made, setMade] = useState<DesignViewOut | null>(null);
  const [page, setPage] = useState(1);
  const [change, setChange] = useState('');
  const [wrong, setWrong] = useState('');
  const [saved, setSaved] = useState<{ file: string; keep: boolean } | null>(null);
  const request = useRef('');

  useEffect(() => {
    window.nv.design.ready().then(setAi, () => setAi({ model: null, pictures: false }));
    const off = window.nv.on.designStep((e) => e.requestId === request.current && setSteps((s) => (s.at(-1) === e.words ? s : [...s, e.words])));
    return () => {
      off();
      if (request.current) void window.nv.design.cancel(request.current);
    };
  }, []);

  const make = async (go: (id: string) => Promise<DesignViewOut>) => {
    const id = `design-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    request.current = id;
    setSteps([]);
    setWrong('');
    setStep('making');
    try {
      const v = await go(id);
      if (request.current !== id) return;
      setMade(v);
      setPage((p) => Math.max(1, Math.min(p, v.pages)));
      setStep('made');
    } catch (err) {
      if (request.current !== id) return;
      const words = errorMessage(err);
      setWrong(/^Stopped\.?$/.test(words) ? '' : words);
      setStep(made ? 'made' : 'choose');
    }
    request.current = '';
  };
  const start = async () => {
    await docs.settle();
    const input = await designInputFor(path, kind, brief);
    if (!input) return;
    setPage(1);
    setSaved(null);
    await make((id) => window.nv.design.start(id, { ...input, reference: look, layout }));
  };
  const alter = () => {
    if (!made || !change.trim()) return;
    const headings = made.pageHeadings[page - 1];
    const words = made.pages > 1 ? `Preview is showing page ${page} of ${made.pages}.${headings?.length ? ` Its printed headings are ${JSON.stringify(headings)}.` : ''}\nRequest: ${change}` : change;
    setChange('');
    setSaved(null);
    void make((id) => window.nv.design.change(id, made.id, words));
  };
  const save = async (format: DesignFormat) => {
    const file = await window.nv.design.save(made!.id, title, format);
    if (file) setSaved({ file, keep: isKeepNote(path, docs.text(path) ?? (await window.nv.notes.read(path).catch(() => ''))) });
  };

  if (step === 'making')
    return (
      <Slip onClose={() => undefined} name="Making it">
        <div className="d-slip-in">
          <h2>Making it</h2>
          <p className="d-slip-say">A good one takes a minute or two. It is written, printed, looked over and mended before you see it.</p>
          <ol className="sl-steps" aria-live="polite">{(steps.length ? steps : ['Starting']).map((s, i, all) => <li key={`${i}${s}`} data-now={i === all.length - 1 || undefined}>{s}</li>)}</ol>
          <div className="d-slip-acts"><Btn autoFocus onClick={() => void window.nv.design.cancel(request.current)}>Stop</Btn></div>
        </div>
      </Slip>
    );
  if (step === 'made' && made) {
    const formats: DesignFormat[] = made.formats?.length ? made.formats : ['pdf'];
    const main = formats.includes('pptx') ? 'pptx' : 'pdf';
    return (
      <Ask
        wide
        className="sl-design"
        title={`“${called(title)}” as ${made.kind === 'slides' ? 'slides' : `a ${DESIGN_KINDS.find((k) => k.id === made.kind)?.name.toLowerCase()}`}`}
        say={saved ? <>Saved as {saved.file.split(/[\\/]/).pop()}.</> : <>{some(made.pages, 'page', 'pages', true)}, looked over{made.rounds ? ` and mended ${made.rounds === 1 ? 'once' : made.rounds === 2 ? 'twice' : `${made.rounds} times`}` : ''}{made.score ? `. It scores ${made.score.mean} out of 100 for its design` : ''}.</>}
        ok={saved ? undefined : `Save it as ${fileWords(main)}`}
        onGo={() => save(main)}
        no="Close"
        more={
          saved ? (
            <>
              <Btn onClick={() => void window.nv.exports.reveal(saved.file).catch(showError)}>Show it in its folder</Btn>
              {saved.keep && <Btn onClick={() => void attachExportToNote(path, saved.file).then((ok) => (ok ? (setSaved({ ...saved, keep: false }), toast('Kept with the note.')) : undefined), showError)}>Keep it with the note</Btn>}
            </>
          ) : formats.length > 1 && <Pick name="Another kind of file" menu={() => formats.filter((f) => f !== main).map((f) => ({ label: `Save it as ${fileWords(f)}`, run: () => void save(f).catch(showError) }))}>Another kind of file</Pick>
        }
        onClose={onClose}
      >
        <div className="sl-made">
          <Pages of={made} at={page} onTurn={setPage} />
          <div>
            {wrong && <p className="sl-wrong" role="alert">{wrong}</p>}
            <Field name="What should be different?"><textarea className="d-box" rows={4} value={change} placeholder="Put the key figures first. Fewer words on this page." onChange={(e) => setChange(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && alter()} /></Field>
            <p className="pl-acts"><Btn disabled={!change.trim()} onClick={alter}>Change it</Btn><Btn kind="quiet" onClick={() => (setWrong(''), setStep('choose'))}>Start again</Btn></p>
            {made.left && <p className="d-said">{made.left.words}</p>}
            {made.problems.length > 0 && (
              <details className="pl-more" open>
                <summary>{some(made.problems.length, 'thing', 'things', true)} to look at</summary>
                <ul className="pl-names">
                  {made.problems.map((p) => {
                    const on = Number(/^Page (\d+):/.exec(p)?.[1]);
                    return <li key={p}>{on >= 1 && on <= made.pages ? <button type="button" className="d-link" onClick={() => setPage(on)}>{p}</button> : p}</li>;
                  })}
                </ul>
              </details>
            )}
          </div>
        </div>
      </Ask>
    );
  }
  const none = ai && !ai.model;
  return (
    <Ask
      wide
      title={`What should “${called(title)}” become?`}
      say={none ? <>This needs an AI. <button type="button" className="d-link" onClick={() => (onClose(), A.openSettings('models'))}>Connect one</button></> : `Your AI lays it out in your brand, then looks it over and mends it. The note stays as it is.${ai ? ` ${ai.model} does the work${ai.pictures ? ', and checks the printed pages' : ''}.` : ''}`}
      ok="Make it"
      onGo={ai?.model ? start : undefined}
      onClose={onClose}
    >
      <div className="sl-ways" role="radiogroup" aria-label="What it becomes" data-two>
        {DESIGN_KINDS.map((k) => (
          <label key={k.id}>
            <input type="radio" name="kind" checked={kind === k.id} onChange={() => setKind(k.id)} />
            <b>{k.name}</b>
            <span>{k.line}</span>
          </label>
        ))}
      </div>
      <Field name="Anything it should know?"><textarea className="d-box" rows={2} value={brief} placeholder="It is for the landlord. Lead with the dates." onChange={(e) => setBrief(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && ai?.model && void start()} /></Field>
      <details className="pl-more">
        <summary>How it looks</summary>
        <div className="pl-form">
          <Field name="Its look" help={designReference(look)?.line ?? 'Serif headlines, a calm column to read, and your brand’s colours.'}>
            <select className="d-box" value={look} onChange={(e) => setLook(e.target.value)}>
              <option value="">Ironleaf’s own</option>
              {DESIGN_REFERENCES.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Field>
          <Field name="Who lays it out" help={layout === 'template' ? 'Made by hand, and filled with words from your note.' : 'Slower, and less predictable.'}>
            <select className="d-box" value={layout} onChange={(e) => setLayout(e.target.value as DesignLayout)}>
              <option value="template">Ironleaf’s pages</option>
              <option value="custom">The AI, from nothing</option>
            </select>
          </Field>
        </div>
      </details>
      {wrong && <p className="sl-wrong" role="alert">{wrong}</p>}
    </Ask>
  );
}
