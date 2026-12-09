// Changes waiting (10.0 Endless Tech, v2changes: "ask for several changes and review them once as a set"). Proposed
// change sets wait here as one: each file with its words before and after, Accept all, Accept this, Reject. Accepting
// writes through the guarded write; a file changed since it was proposed is left as it is. The sets live on disk, so
// what waits is still here after a restart. Styles: styles/changes.css (the diff rows reuse the earlier versions'
// own, styles/suggestions.css).

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ChangeSet, ChangeSetSummary } from '../../../shared/change-sets';
import { setAskWords, setFilesWords, staleWords } from '../../../shared/change-sets';
import { changeRows } from '../../../shared/note-diff';
import { plural } from '../../../shared/words';
import * as A from '../state/actions';
import { showError, toast, useApp } from '../state/store';
import type { TabState } from '../state/workspace';
import { EmptyState, LoadingRows } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { PageHead } from '../components/PageHead';
import { noticeWhen } from '../panels/NoticeBell';

/** The number of diff rows to render at a time. */
const MAX_ROWS = 240;

/** One file's before and after, line by line: lines taken out struck through, lines put in tinted. */
function FileDiff({ base, after }: { base: string | null; after: string }) {
  const [count, setCount] = useState(MAX_ROWS);
  const rows = useMemo(() => changeRows(base ?? '', after), [base, after]);
  const shown = rows.slice(0, count);
  const more = rows.length - shown.length;
  return (
    <div className="recovery-diff" role="list" aria-label="What would change">
      {base === null && <div className="recovery-diff-gap" role="listitem">A new file</div>}
      {shown.map((r, i) =>
        r.kind === 'gap' ? (
          <div key={i} className="recovery-diff-gap" role="listitem">
            {r.count === 1 ? '1 line the same' : `${r.count} lines the same`}
          </div>
        ) : (
          <div key={i} className={`recovery-diff-line is-${r.kind}`} role="listitem" aria-label={r.kind === 'add' ? 'Added' : r.kind === 'del' ? 'Taken out' : undefined}>
            <span className="recovery-diff-sign" aria-hidden="true">{r.kind === 'add' ? '+' : r.kind === 'del' ? '−' : ''}</span>
            <span className="recovery-diff-text">{r.text || ' '}</span>
          </div>
        ),
      )}
      {more > 0 && <div className="recovery-diff-gap" role="listitem">
        <button type="button" className="text-button" onClick={() => setCount((current) => current + MAX_ROWS)}>
          {more <= MAX_ROWS ? `Show the remaining ${plural(more, 'row')}` : `Show the next ${plural(MAX_ROWS, 'row')}`}
        </button>
      </div>}
    </div>
  );
}

const stateWords = (s: ChangeSetSummary['files'][number]['state']) => (s === 'accepted' ? 'Accepted' : s === 'rejected' ? 'Rejected, left as it is' : s === 'stale' ? 'Changed since' : 'Waiting');

export function ChangesView({ tab }: { tab: TabState }) {
  const canEdit = useApp((s) => s.canEdit);
  const [sets, setSets] = useState<ChangeSetSummary[] | null>(null);
  const [detail, setDetail] = useState<{ id: string; value: ChangeSet | null; failed?: boolean } | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // The open set: the one asked for (a Today card, the chat's set link) follows the tab; picking another stays.
  const [sel, setSel] = useState<string | null>(tab.path ?? null);
  useEffect(() => setSel(tab.path ?? null), [tab.path]);
  const selected = (sets?.find((set) => set.id === sel) ?? sets?.find((set) => set.waiting > 0) ?? sets?.[0])?.id;
  const active = detail?.id === selected ? detail : null;
  const full = active?.value;

  const loadList = useCallback(() => {
    void window.nv.changeSets
      .list()
      .then((l) => {
        setSets(l);
        setFailed(false);
      })
      .catch(() => {
        setFailed(true);
      });
  }, []);
  useEffect(() => {
    loadList();
    return window.nv.on.changeSets(() => {
      loadList();
      setRevision((current) => current + 1);
    });
  }, [loadList]);
  useEffect(() => {
    if (!selected) return;
    let current = true;
    void window.nv.changeSets.get(selected).then(
      (value) => { if (current) setDetail({ id: selected, value }); },
      () => { if (current) setDetail({ id: selected, value: null, failed: true }); },
    );
    return () => { current = false; };
  }, [selected, revision]);

  const run = (fn: () => Promise<{ words: string }>) => {
    if (busy) return;
    setBusy(true);
    void fn().then(
      (r) => {
        setBusy(false);
        toast(r.words);
        loadList();
        setRevision((current) => current + 1);
      },
      (err: unknown) => {
        setBusy(false);
        showError(err);
      },
    );
  };

  if (sets === null) {
    return (
      <div className="cs-page">
        <PageHead className="rm31-head rm-changes" icon="review" title="Changes waiting" />
        {failed ? <EmptyState icon="warning" title="The waiting changes couldn’t be read" action={{ label: 'Try again', run: loadList }} /> : <LoadingRows rows={3} />}
      </div>
    );
  }
  if (!sets.length) {
    return (
      <div className="cs-page">
        <PageHead className="rm31-head rm-changes" icon="review" title="Changes waiting" lead="Review proposed edits to your notes and projects." />
        <EmptyState icon="review" title="Nothing is waiting for review." line="When another AI app proposes changes, they wait here as one set." />
      </div>
    );
  }
  const waiting = sets.reduce((n, s) => n + s.waiting, 0);
  return (
    <div className="cs-page">
      <PageHead className="rm31-head rm-changes" icon="review" title="Changes waiting" lead={waiting === 0 ? 'Nothing left to decide.' : `${waiting} ${waiting === 1 ? 'file waits' : 'files wait'} for review${sets.length === 1 ? '' : ` in ${sets.length} sets`}.`} />
      <div className="cs-body">
        <nav className="cs-list" aria-label="Change sets">
          {sets.map((s) => (
            <button type="button" key={s.id} aria-current={selected === s.id ? 'true' : undefined} className={`cs-set${selected === s.id ? ' is-open' : ''}`} onClick={() => setSel(s.id)}>
              <span className="cs-set-ask">{setAskWords(s)}</span>
              <span className="cs-set-meta">
                {s.askedBy} · {setFilesWords(s.files.length)}
                {s.waiting > 0 ? ` · ${s.waiting} waiting` : ' · decided'} · {noticeWhen(s.at)}
              </span>
              {s.waiting > 0 && <span className="cs-dot" aria-label="Needs you" />}
            </button>
          ))}
        </nav>
        <div className="cs-detail">
          {!active ? <LoadingRows rows={3} /> : !full ? (
            active.failed ? <EmptyState icon="warning" title="Couldn’t read this change set" action={{ label: 'Try again', run: () => setRevision((current) => current + 1) }} /> : <p className="cs-failed">That change set isn’t here any more.</p>
          ) : (
            <>
              <div className="cs-detail-head">
                <div>
                  <h2 className="cs-ask">{setAskWords(full)}</h2>
                  <p className="cs-meta">
                    {full.askedBy} · {setFilesWords(full.entries.length)} · {noticeWhen(full.at)}
                  </p>
                </div>
                {(full.entries.some((e) => e.state === 'waiting' || e.state === 'stale')) && (
                  <div className="cs-actions">
                    <button type="button" className="button primary" disabled={!canEdit || busy} onClick={() => run(() => window.nv.changeSets.accept(full.id))}>
                      <Icon name="check" size={14} /> Accept all
                    </button>
                    <button type="button" className="button" disabled={!canEdit || busy} onClick={() => run(() => window.nv.changeSets.reject(full.id))}>
                      Reject
                    </button>
                  </div>
                )}
              </div>
              {full.entries.map((e) => (
                <article key={e.id} className={`cs-file is-${e.state}`} aria-label={`${e.name}: ${stateWords(e.state)}`}>
                  <header className="cs-file-head">
                    <button type="button" className="cs-file-name" title={`${e.path} (as it is now)`} onClick={() => A.openPath(e.path)}>
                      {e.name}
                    </button>
                    <span className={`cs-state is-${e.state}`}>{stateWords(e.state)}</span>
                    <span className="cs-file-space" />
                    {(e.state === 'waiting' || e.state === 'stale') && (
                      <>
                        <button type="button" className="button small primary" disabled={!canEdit || busy} onClick={() => run(() => window.nv.changeSets.accept(full.id, e.id))}>
                          Accept this
                        </button>
                        <button type="button" className="button small" disabled={!canEdit || busy} onClick={() => run(() => window.nv.changeSets.reject(full.id, e.id))}>
                          Reject
                        </button>
                      </>
                    )}
                  </header>
                  {e.state === 'stale' && <p className="cs-stale">{staleWords(e.name)}</p>}
                  {e.changes.length > 0 && (
                    <ul className="cs-changes">
                      {e.changes.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  )}
                  {(e.state === 'waiting' || e.state === 'stale') && <FileDiff base={e.base} after={e.after} />}
                </article>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
