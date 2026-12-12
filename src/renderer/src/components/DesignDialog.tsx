// SPDX-License-Identifier: AGPL-3.0-or-later
// The Design studio (22 Nov 2026, phase 1): a note designed into a finished PDF by the person's own AI, in their brand
// kit. Choose what to make (a report, a one-pager, a proposal, a handout, a poster, slides) and say anything it should
// know; the AI lays the pages out, Ironleaf prints and measures them and the AI fixes what is wrong (and, when the
// model sees pictures, looks the printed pages over), then the pages show here. Ask for changes in words, try another
// kind, or save the PDF (a meeting's or project's PDF can be kept with the note). The note itself is never changed.

import { useEffect, useRef, useState } from 'react';
import { designReference, DESIGN_REFERENCES, DESIGN_FORMATS, DESIGN_KINDS, type DesignFormat, type DesignKind, type DesignLayout, type DesignViewOut } from '../../../shared/design-doc';
import { errorMessage } from '../lib/errors';
import { useEscape } from '../lib/useEscape';
import * as A from '../state/actions';
import { openModal } from '../state/modals';
import { attachExportToNote, designInputFor, isKeepNote } from '../state/share';
import { docs } from '../state/docs';
import { Icon, type IconName } from './Icon';

const KIND_ICONS: Record<DesignKind, IconName> = { report: 'doc', 'one-pager': 'file', proposal: 'briefcase', handout: 'newspaper', poster: 'image', slides: 'present' };
const FORMAT_ICONS: Record<DesignFormat, IconName> = { pdf: 'pdf', pptx: 'present', docx: 'doc', xlsx: 'table' };

type Stage = 'choose' | 'working' | 'result';

const newRequest = () => `design-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function DesignProof({ view, page, onPage }: { view: DesignViewOut; page: number; onPage(page: number): void }) {
  const [atSize, setAtSize] = useState(false);
  const [image, setImage] = useState<{ view: DesignViewOut; page: number; source?: string; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  const selectedThumbnail = useRef<HTMLButtonElement>(null);
  const cached = view.shots[page - 1];
  const current = image?.view === view && image.page === page ? image : undefined;
  const source = cached ?? current?.source;
  useEffect(() => {
    const selected = selectedThumbnail.current;
    if (selected?.getClientRects().length) selected.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [page]);
  useEffect(() => {
    if (cached || page > view.pages) return;
    let active = true;
    void window.nv.design.previewPage(view.id, page).then((source) => {
      if (active) setImage({ view, page, source });
    }).catch((error: unknown) => {
      if (active) setImage({ view, page, error: errorMessage(error) });
    });
    return () => { active = false; };
  }, [view, page, cached, attempt]);
  return (
    <section className="ds-proof" aria-label="Document preview">
      <div className="ds-proof-toolbar" role="group" aria-label="Preview controls">
        <button type="button" className="button" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}><Icon name="back" size={15} /></button>
        <select className="select" aria-label="Preview page" value={page} onChange={(event) => onPage(Number(event.currentTarget.value))}>
          {Array.from({ length: view.pages }, (_, index) => <option key={index + 1} value={index + 1}>Page {index + 1} of {view.pages}</option>)}
        </select>
        <button type="button" className="button" aria-label="Next page" disabled={page >= view.pages} onClick={() => onPage(page + 1)}><Icon name="forward" size={15} /></button>
        <button type="button" className="button ds-proof-zoom" aria-pressed={atSize} onClick={() => setAtSize((size) => !size)}>Actual size</button>
      </div>
      <div className="ds-proof-layout">
        {view.pages > 1 && (
          <div className="ds-proof-thumbnails" role="group" aria-label="Page thumbnails">
            {Array.from({ length: view.pages }, (_, index) => {
              const number = index + 1;
              const selected = number === page;
              const thumbnail = view.shots[index] || (selected ? source : undefined);
              return (
                <button type="button" key={number} ref={selected ? selectedThumbnail : undefined} aria-label={`Page ${number}`} aria-current={selected ? 'page' : undefined} onClick={() => onPage(number)}>
                  <span className="ds-proof-thumb" data-layout={view.kind === 'slides' ? 'wide' : 'portrait'}>
                    {thumbnail ? <img src={thumbnail} alt="" /> : <Icon name="doc" size={18} />}
                  </span>
                  <span>{number}</span>
                </button>
              );
            })}
          </div>
        )}
        <div className="ds-proof-page" data-actual-size={atSize} tabIndex={0} role="region" aria-label={`Page ${page} preview`}>
          {source ? <img src={source} alt={`Page ${page} of the design`} /> : current?.error ? (
            <div className="ds-proof-status">
              <p role="alert">{current.error}</p>
              <button type="button" className="button" onClick={() => { setImage(undefined); setAttempt((n) => n + 1); }}>Try again</button>
            </div>
          ) : <p className="ds-proof-status" role="status">{view.pages ? 'Drawing the page…' : 'This design has no pages.'}</p>}
        </div>
      </div>
    </section>
  );
}

export function DesignDialog({ path, onClose }: { path: string; onClose(): void }) {
  const title = A.titleOf(path);
  const [stage, setStage] = useState<Stage>('choose');
  const [kind, setKind] = useState<DesignKind>('report');
  const [reference, setReference] = useState('');
  const [layout, setLayout] = useState<DesignLayout>('template');
  const [brief, setBrief] = useState('');
  const [ready, setReady] = useState<{ model: string | null; pictures: boolean } | null>(null);
  const [steps, setSteps] = useState<string[]>([]);
  const [view, setView] = useState<DesignViewOut | null>(null);
  const [page, setPage] = useState(1);
  const [change, setChange] = useState('');
  const [failed, setFailed] = useState<string | null>(null);
  const [saving, setSaving] = useState<DesignFormat | null>(null);
  const [saved, setSaved] = useState<{ file: string; name: string; canKeep: boolean; kept?: boolean }>();
  const [saveError, setSaveError] = useState('');
  const [keeping, setKeeping] = useState(false);
  const request = useRef<string>('');
  useEscape(() => {
    if (stage !== 'working') onClose();
  });

  useEffect(() => {
    let live = true;
    window.nv.design
      .ready()
      .then((r) => live && setReady(r))
      .catch(() => live && setReady({ model: null, pictures: false }));
    const off = window.nv.on.designStep((e) => {
      if (e.requestId === request.current) setSteps((s) => (s[s.length - 1] === e.words ? s : [...s, e.words]));
    });
    return () => {
      live = false;
      off();
      if (request.current) void window.nv.design.cancel(request.current);
    };
  }, []);

  const run = async (go: (id: string) => Promise<DesignViewOut>) => {
    const id = newRequest();
    request.current = id;
    setSteps([]);
    setFailed(null);
    setStage('working');
    try {
      const v = await go(id);
      if (request.current !== id) return;
      setView(v);
      setPage((current) => Math.max(1, Math.min(current, v.pages)));
      setStage('result');
    } catch (err) {
      if (request.current !== id) return;
      const words = errorMessage(err);
      setFailed(/^Stopped\.?$/.test(words) ? null : words);
      setStage(view ? 'result' : 'choose');
    } finally {
      if (request.current === id) request.current = '';
    }
  };

  const start = async () => {
    await docs.settle();
    const input = await designInputFor(path, kind, brief);
    if (!input) return;
    setPage(1);
    await run((id) => window.nv.design.start(id, { ...input, reference, layout }));
  };

  const ask = async () => {
    if (!view || !change.trim() || saving || keeping) return;
    const headings = view.pageHeadings[page - 1];
    const context = headings?.length ? ` Its printed headings are ${JSON.stringify(headings)}.` : '';
    const words = view.pages > 1 ? `Preview is showing page ${page} of ${view.pages}.${context}\nRequest: ${change}` : change;
    setChange('');
    await run((id) => window.nv.design.change(id, view.id, words));
  };

  const stop = () => {
    if (request.current) void window.nv.design.cancel(request.current);
  };

  const save = async (format: DesignFormat) => {
    if (!view || saving || keeping) return;
    setSaveError('');
    setSaving(format);
    try {
      const file = await window.nv.design.save(view.id, title, format);
      if (!file) return;
      const name = file.split(/[\\/]/).pop() || DESIGN_FORMATS[format].name;
      const text = docs.text(path) ?? await window.nv.notes.read(path).catch(() => '');
      setSaved({ file, name, canKeep: isKeepNote(path, text) });
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setSaving(null);
    }
  };

  const keep = async () => {
    if (!saved?.canKeep || saved.kept || saving || keeping) return;
    setSaveError('');
    setKeeping(true);
    try {
      if (await attachExportToNote(path, saved.file)) setSaved({ ...saved, kept: true });
      else setSaveError('This file is already being added to the note.');
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setKeeping(false);
    }
  };

  const saveStatus = saving ? `Saving ${DESIGN_FORMATS[saving].name}…`
    : keeping ? 'Adding the file to the note…'
    : saveError || (saved ? `Saved ${saved.name}.${saved.kept ? ' Kept with this note.' : ''}` : '');

  const info = DESIGN_KINDS.find((k) => k.id === (view?.kind ?? kind)) ?? DESIGN_KINDS[0];
  const selectedReference = designReference(reference);
  const noModel = ready && !ready.model;
  const mainFormat: DesignFormat = view?.formats?.includes('pptx') ? 'pptx' : 'pdf';

  return (
    <div className="overlay" onMouseDown={() => stage !== 'working' && onClose()}>
      <div className={`dialog ds-dialog is-${stage}`} role="dialog" aria-modal="true" aria-label="Design with AI" onMouseDown={(e) => e.stopPropagation()}>
        <div className="ds-head">
          <span className="ds-mark">
            <Icon name="palette" size={18} />
          </span>
          <div className="ds-head-words">
            <h2>Design with AI</h2>
            <p className="hint">
              {stage === 'result' && view
                ? `${info.name} of “${title}” · ${view.pages} ${view.pages === 1 ? 'page' : 'pages'}${view.rounds ? ` · checked and improved ${view.rounds === 1 ? 'once' : `${view.rounds} times`}` : ' · checked'}${view.score ? ` · design score ${view.score.mean} of 100` : ''}`
                : `Your AI lays out “${title}” in your brand kit, checks every page and fixes what is wrong. Save it as a PDF, PowerPoint, Word or Excel file. The note itself is never changed.`}
            </p>
          </div>
          <button className="icon-button ds-close" aria-label="Close" disabled={stage === 'working'} onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </div>

        {stage === 'choose' && (
          <div className="ds-body ds-choose">
            <div className="ds-label">Make</div>
            <div className="ds-kinds" role="radiogroup" aria-label="What to make">
              {DESIGN_KINDS.map((k) => (
                <button key={k.id} role="radio" aria-checked={kind === k.id} className={`ds-kind${kind === k.id ? ' active' : ''}`} onClick={() => setKind(k.id)} onDoubleClick={() => !noModel && void start()}>
                  <span className="ds-kind-icon">
                    <Icon name={KIND_ICONS[k.id]} size={16} />
                  </span>
                  <span className="ds-kind-name">{k.name}</span>
                  <span className="ds-kind-words">{k.line}</span>
                </button>
              ))}
            </div>
            <div className="ds-fields">
              <label className="ds-field">
                <span className="ds-label">Art direction</span>
                <select className="select" value={reference} onChange={(event) => setReference(event.target.value)}>
                  <option value="">Ironleaf’s default</option>
                  {DESIGN_REFERENCES.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                </select>
                <small className="hint">{selectedReference ? `${selectedReference.line} Your brand colours and fonts come first.` : 'Serif headlines, a calm reading column, and your brand colours when you have a kit.'}</small>
              </label>
              <label className="ds-field">
                <span className="ds-label">Layout</span>
                <select className="select" value={layout} onChange={(event) => setLayout(event.target.value === 'custom' ? 'custom' : 'template')}>
                  <option value="template">Ironleaf’s layout (recommended)</option>
                  <option value="custom">Custom layout by the AI</option>
                </select>
                <small className="hint">{layout === 'template' ? 'Hand-made pages; the AI writes the words from your note.' : 'The AI lays every page out itself. Slower, and less predictable.'}</small>
              </label>
            </div>
            <label className="ds-field">
              <span className="ds-label">Anything it should know? (optional)</span>
              <textarea
                rows={3}
                value={brief}
                placeholder="For example: for the board, lead with the budget, keep it formal and calm."
                onChange={(e) => setBrief(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !noModel) void start();
                }}
              />
            </label>
            {failed && (
              <p className="ds-failed" role="alert">
                <Icon name="warning" size={13} /> {failed}
              </p>
            )}
            <div className="ds-foot">
              <span className="ds-model">
                {noModel ? (
                  <>
                    Designing needs an AI.{' '}
                    <button type="button" className="text-button" onClick={() => openModal({ kind: 'settings', section: 'models' })}>
                      Connect one
                    </button>
                  </>
                ) : ready ? (
                  `On ${ready.model}${ready.pictures ? ', which also looks over the printed pages' : ''}.`
                ) : (
                  ''
                )}
              </span>
              <span className="ds-space" />
              <button className="button" onClick={onClose}>
                Cancel
              </button>
              <button className="button primary" disabled={!!noModel || !ready} onClick={() => void start()}>
                Design it
              </button>
            </div>
          </div>
        )}

        {stage === 'working' && (
          <div className="ds-body ds-working" aria-live="polite">
            <div className="ds-spinner" aria-hidden="true" />
            <ol className="ds-steps">
              {(steps.length ? steps : ['Starting']).map((s, i, all) => (
                <li key={`${i}-${s}`} className={i === all.length - 1 ? 'is-now' : 'is-done'}>
                  {i === all.length - 1 ? <span className="ds-dot" /> : <Icon name="check" size={12} />}
                  {s}
                </li>
              ))}
            </ol>
            <p className="hint">A good design takes a minute or two: your AI writes the pages, then checks and fixes them.</p>
            <button className="button" onClick={stop}>
              Stop
            </button>
          </div>
        )}

        {stage === 'result' && view && (
          <div className="ds-body ds-result">
            <DesignProof view={view} page={page} onPage={setPage} />
            <aside className="ds-side">
              <section className="ds-export" aria-label="Export design">
                <div className="ds-label">Save as</div>
                <div className="ds-saves" role="group" aria-label="Save as">
                  {(view.formats?.length ? view.formats : (['pdf'] as DesignFormat[])).map((f) => (
                    <button type="button" key={f} className={`button${f === mainFormat ? ' primary' : ''}`} aria-disabled={Boolean(saving || keeping)} title={`Save as ${DESIGN_FORMATS[f].name === 'PDF' ? 'a PDF' : `a ${DESIGN_FORMATS[f].name} file`}`} onClick={() => void save(f)}>
                      <Icon name={saving === f ? 'refresh' : FORMAT_ICONS[f]} size={13} /> {DESIGN_FORMATS[f].name}
                    </button>
                  ))}
                </div>
                <div className="ds-save-feedback" data-error={Boolean(saveError)} role="status">{saveStatus}</div>
                {saved && (
                  <div className="ds-save-actions">
                    <button type="button" className="button" onClick={() => {
                      setSaveError('');
                      void window.nv.exports.reveal(saved.file).catch((err: unknown) => setSaveError(errorMessage(err)));
                    }}>Show in folder</button>
                    {saved.canKeep && <button type="button" className="button" aria-disabled={Boolean(saved.kept || saving || keeping)} onClick={() => void keep()}>Keep with this note</button>}
                  </div>
                )}
              </section>
              {view.problems.length > 0 && (
                <details className="ds-left" open>
                  <summary className="ds-label">{view.problems.length} {view.problems.length === 1 ? 'layout note' : 'layout notes'}</summary>
                  <ul>
                    {view.problems.map((problem, index) => {
                      const target = Number(problem.match(/^Page (\d+):/)?.[1]);
                      return <li key={index}>{target >= 1 && target <= view.pages
                        ? <button type="button" className="text-button" onClick={() => setPage(target)}>{problem}</button>
                        : problem}</li>;
                    })}
                  </ul>
                </details>
              )}
              {failed && (
                <p className="ds-failed" role="alert">
                  <Icon name="warning" size={13} /> {failed}
                </p>
              )}
              <label className="ds-field">
                <span className="ds-label">Ask for a change</span>
                <textarea
                  rows={4}
                  value={change}
                  placeholder="For example: bolder cover, put the key figures first, fewer words on page 2."
                  onChange={(e) => setChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void ask();
                  }}
                />
              </label>
              <button className="button" disabled={!change.trim() || Boolean(saving || keeping)} onClick={() => void ask()}>
                <Icon name="sparkle" size={13} /> Change it
              </button>
              <button
                className="button ds-again"
                disabled={Boolean(saving || keeping)}
                onClick={() => {
                  setFailed(null);
                  setSaved(undefined);
                  setSaveError('');
                  setStage('choose');
                }}
              >
                Make something else
              </button>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
