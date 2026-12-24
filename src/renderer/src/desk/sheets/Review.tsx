// The weekly review: project by project, what moved, what slipped and who to chase, drafted from the project files, with
// the changes to make. Tick them, change them, and make them in one go; a note of the week is kept in Reviews.

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { plural } from '../../../../shared/words';
import { longDay } from '../../../../shared/hub';
import { HEALTHS } from '../../../../shared/project-file';
import { isoDay, readDay, shortDay, todayDay } from '../../../../shared/timeline';
import type { ProjectReview, ReviewDraft, ReviewItem, ReviewProposal } from '../../../../shared/weekly-review';
import { tidyKindCountWords } from '../../../../shared/weekly-tidy';
import type { TidyStatus } from '../../../../main/weekly-tidy';
import { aiReadyOrSay } from '../../components/AiSetup';
import type { MenuItem } from '../../components/Menu';
import { errorMessage } from '../../lib/errors';
import { healthTone, whenAgo } from '../../lib/projectLook';
import * as A from '../../state/actions';
import { openPersonByName } from '../../state/openRef';
import { refreshReviewStanding } from '../../state/reviews';
import { showError, toast, useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { Btn, None, Part, Pick, Row, Rows, SheetPage, Tick, Tool, Wait } from '../kit/parts';
import { saidTitle } from '../work/notes';
import { dayMenu, plain, Write } from './projects/edit';
import { TidyAll } from './projects/slips';
import { many } from './today/say';

const cap = (s = '') => s.charAt(0).toLocaleUpperCase('en-AU') + s.slice(1);
/** Days written as numbers read as days. */
const said = (s: string) => plain(s).replace(/\b\d{4}-\d{2}-\d{2}\b/g, (iso) => longDay(iso, isoDay(todayDay())));
/** "was due 10 Dec (14 days ago)" as a line of its own. */
const detail = (s: string) => cap(said(s).replace(/ \(([^)]+)\)$/, ', $1'));
/** A note that only changed: said in one line with the others, never a row each. */
const justNote = (i: ReviewItem) => !!i.open && 'note' in i.open && !i.detail && !i.words.startsWith('Task: ');
const RUNS = [['changed', 'What moved'], ['slipped', 'What slipped'], ['chase', 'To chase']] as const;

/** A change to make: ticked, and changed where it stands. */
function Change({ x, health, today, set }: { x: ReviewProposal; health?: string; today: number; set(next: Partial<ReviewProposal>): void }) {
  const [writing, setWriting] = useState(false);
  const words = x.kind === 'update' || x.kind === 'next';
  const label = { health: 'How it is going', move: `Move ${plain(x.step ?? '')} to`, update: 'Say this week’s update', next: 'Add a next step', status: '' }[x.kind];
  return (
    <Row
      tick={<Tick on={x.accept} name={x.words} onChange={() => set({ accept: !x.accept })} />}
      name={
        x.kind === 'status' ? said(x.words) : x.kind === 'health' ? (
          <>Say it is <Pick name="How it is going" menu={(): MenuItem[] => HEALTHS.map((h) => ({ label: cap(h), checked: x.value === h, run: () => set({ value: h, accept: true, words: `Health: ${cap(health) || 'not set'} → ${cap(h)}` }) }))}>{x.value}</Pick></>
        ) : x.kind === 'move' ? (
          <>{label} <Pick name="Its new day" menu={() => dayMenu({ today: isoDay(today), had: x.value, set: (iso) => iso && set({ value: shortDay(readDay(iso, today)!, today), accept: true }) }).filter((i) => !('label' in i && i.label === 'No day'))}>{longDay(isoDay(readDay(x.value, today) ?? today), isoDay(today))}</Pick></>
        ) : label
      }
      say={words ? writing ? <Write value={x.value} name={label} lines={x.kind === 'update'} onDone={(v) => (setWriting(false), v && set({ value: v, accept: true, ...(x.kind === 'next' ? { words: `New next step: ${v}` } : {}) }))} /> : <button type="button" className="pj-cell" title="Change the words" onClick={() => setWriting(true)}>{said(x.value)}</button> : undefined}
      facts={<>{x.by === 'assistant' && <span className="d-pencil">Suggested</span>}{x.why && <span>{said(x.why).replace(/\.$/, '')}</span>}{x.kind === 'health' && health && <span>It says {health} now</span>}</>}
    />
  );
}

export function ReviewSheet({ tab }: { tab: TabState; focused: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const today = todayDay();
  const [draft, setDraft] = useState<(ReviewDraft & { last: number | null }) | null>(null);
  const [failed, setFailed] = useState('');
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<'' | 'apply' | 'look'>('');
  const [note, setNote] = useState('');
  const [done, setDone] = useState<{ words: string; note: string; id: string } | null>(null);
  const [toTidy, setToTidy] = useState(0);
  const [tidying, setTidying] = useState(false);
  const [weekly, setWeekly] = useState<TidyStatus | null>(null);
  const load = useCallback(() => {
    (setFailed(''), setDraft(null), setDone(null), setLeft(new Set()), setNote(''));
    window.nv.reviews.draft().then(setDraft, (e) => setFailed(errorMessage(e)));
  }, []);
  const count = useCallback(() => void window.nv.projects.tidyAllPreview().then((rows) => setToTidy(rows.length), () => undefined), []);
  useEffect(() => {
    load();
    count();
    void window.nv.tidy.status().then(setWeekly, () => undefined);
    return window.nv.on.tidyChanged(setWeekly);
  }, [load, count]);

  const active = draft?.projects.filter((p) => !p.quiet) ?? [];
  const quiet = draft?.projects.filter((p) => p.quiet) ?? [];
  /** How many have nothing to compare with: said once, at the top. */
  const blind = active.filter((p) => p.since === 'none').length;
  const n = useMemo(() => {
    const all = active.flatMap((p) => p.proposals);
    return { moved: active.filter((p) => p.changed.length).length, slipped: active.reduce((t, p) => t + p.slipped.length, 0), chase: active.reduce((t, p) => t + p.chase.length, 0), changes: all.length, chosen: all.filter((x) => x.accept).length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);
  const set = (path: string, id: string, next: Partial<ReviewProposal>) => setDraft((d) => d && { ...d, projects: d.projects.map((p) => (p.path === path ? { ...p, proposals: p.proposals.map((x) => (x.id === id ? { ...x, ...next } : x)) } : p)) });
  const leave = (...ids: string[]) => setLeft((was) => { const next = new Set(was); const back = ids.every((id) => was.has(id)); for (const id of ids) back ? next.delete(id) : next.add(id); return next; });
  const leaver = (...ids: string[]) => { const out = ids.every((id) => left.has(id)); return <Tool icon={out ? 'undo' : 'close'} name={out ? 'Keep it in the note' : 'Leave it out of the note'} size={14} onClick={() => leave(...ids)} />; };
  const attempt = async (what: 'apply' | 'look', run: () => Promise<void>) => {
    if (busy) return;
    setBusy(what);
    await run().catch(showError);
    setBusy('');
  };
  const apply = () => attempt('apply', async () => {
    const keep = (list: ReviewItem[]) => list.filter((i) => !left.has(i.id));
    setDone(await window.nv.reviews.apply({ from: draft!.from, to: draft!.to, title: draft!.title, projects: draft!.projects.map((p) => ({ ...p, changed: keep(p.changed), slipped: keep(p.slipped), chase: keep(p.chase) })) }));
    void refreshReviewStanding();
  });
  const lookOver = () => aiReadyOrSay() && attempt('look', async () => {
    const r = await window.nv.reviews.lookOver(draft!);
    if (r.error) return setNote(r.error);
    setDraft({ ...r.draft, last: draft!.last });
    setNote(`${r.added ? `The assistant suggested ${plural(r.added, 'change')}. Each is marked, and off until you tick it.` : 'The assistant had nothing to add.'}${r.left ? ` ${r.left.words}` : ''}`);
  });
  const undo = () => void window.nv.reviews.undo(done!.id).then((words) => (toast(words), void refreshReviewStanding(), load()), showError);
  const open = (r: ProjectReview, i: ReviewItem) => (e: React.MouseEvent) => {
    const where = A.whereOf(e);
    if (!i.open) return;
    if ('note' in i.open) A.openPath(i.open.note, { where });
    else if ('file' in i.open) A.openFolderFile(r.path, i.open.file, where);
    else if (i.open.item) A.openProjectAt(r.path, i.open.item, where);
    else A.openPath(r.path, { where, mode: 'page' });
  };

  const tidyWords = toTidy ? `${many(toTidy, true)} ${toTidy === 1 ? 'project has' : 'projects have'} finished work to put away.` : weekly && weekly.waiting > 0 ? `The weekly tidy is ready: ${tidyKindCountWords(weekly.byKind)}.` : '';
  const lede = draft && draft.projects.length > 0 && !done ? (
    <>
      {longDay(draft.from, draft.to)} to {longDay(draft.to, draft.to)}. {n.moved ? `${many(n.moved, true)} ${n.moved === 1 ? 'project' : 'projects'} moved` : 'Nothing moved'}{n.slipped ? <>, <span data-tone="late">{many(n.slipped)} {n.slipped === 1 ? 'thing' : 'things'} slipped</span></> : ', nothing slipped'}{n.chase ? `, and there ${n.chase === 1 ? 'is one thing' : `are ${many(n.chase)} things`} to chase` : ''}. {draft.last ? `The last review was ${whenAgo(draft.last)}.` : 'This is your first.'}
    </>
  ) : undefined;

  return (
    <SheetPage
      tab={tab}
      title="Weekly review"
      className="pj-review"
      lede={lede}
      acts={draft && !done && draft.projects.length > 0 && <Btn disabled={!!busy || !canEdit} title="The assistant reads the draft and the project files and suggests what it missed. Nothing it suggests is ticked for you." onClick={() => void lookOver()}>{busy === 'look' ? 'Looking it over' : 'Ask for a second look'}</Btn>}
      menu={() => [
        { label: 'Go over it again', icon: 'refresh', run: load },
        { label: 'Tidy the projects', icon: 'sparkle', disabled: !canEdit, hint: toTidy ? String(toTidy) : undefined, run: () => setTidying(true) },
        { label: 'Tidy up', icon: 'history', run: () => A.openTidy() },
        { label: 'Projects', icon: 'layers', run: () => A.openProjects() },
      ]}
    >
      {(note || (tidyWords && !failed) || (blind > 0 && !done)) && (
        <div className="pj-review-says">
          {note && <p className="d-said" role="status">{note}</p>}
          {blind > 0 && !done && <p className="d-said">{blind === active.length ? 'There are no copies from the start of the week yet, so this comes' : `${many(blind, true)} ${blind === 1 ? 'project has' : 'projects have'} no copy from the start of the week yet, so what is said there comes`} from dated lines, notes and files.</p>}
          {tidyWords && <p className="d-said">{tidyWords} <button type="button" className="d-link" onClick={() => (toTidy ? setTidying(true) : A.openTidy())}>Go through it</button></p>}
        </div>
      )}
      {failed ? <None title="The week couldn’t be drafted" act={<Btn onClick={load}>Try again</Btn>}>{failed}</None>
        : !draft ? <Wait lines={9} name="Going over the week in every project" />
        : done ? (
          <None title="That is the week done" act={<div className="pj-acts"><Btn kind="main" onClick={() => A.openPath(done.note)}>Open its note</Btn><Btn onClick={() => A.openProjects()}>Projects</Btn><Btn kind="quiet" onClick={undo}>Undo it</Btn></div>}>{done.words}</None>
        ) : !draft.projects.length ? <None title="No projects to go over yet" act={<Btn onClick={() => A.openProjects()}>Projects</Btn>}>Once a week this goes over every project: what moved, what slipped and who to chase.</None>
        : (
          <div onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && canEdit && (e.preventDefault(), void apply())}>
            {!active.length && <p className="d-said">Every project was quiet this week.</p>}
            {active.map((r) => (
              <Part key={r.path} name={<button type="button" className="pj-name" onClick={(e) => A.openPath(r.path, { where: A.whereOf(e), mode: 'page' })}>{r.name}</button>} acts={(r.health || r.status) && <span className="d-state" data-tone={healthTone(r.health) === 'none' ? undefined : healthTone(r.health)}>{cap(r.health ?? r.status)}{r.health && r.status && !/^active$/i.test(r.status) ? `, ${r.status.toLocaleLowerCase('en-AU')}` : ''}</span>}>
                <div className="pj-review-in">
                  <div>
                  {RUNS.filter(([k]) => r[k].length).map(([k, name]) => {
                    const notes = k === 'changed' ? r[k].filter(justNote) : [];
                    return (
                    <section key={k}>
                      <h3>{name}</h3>
                      <Rows name={`${r.name}: ${name}`} className="pj-words">
                        {r[k].filter((i) => !notes.includes(i)).map((i) => (
                          <Row
                            key={i.id}
                            name={said(i.words)}
                            facts={i.detail?.split(' · ').map((d) => <span key={d}>{detail(d)}</span>)}
                            done={left.has(i.id)}
                            onOpen={i.open ? open(r, i) : undefined}
                            menu={() => [{ label: left.has(i.id) ? 'Keep it in the note' : 'Leave it out of the note', icon: left.has(i.id) ? 'undo' : 'close', run: () => leave(i.id) }, ...(i.who ? [{ label: `Open ${i.who}`, icon: 'person' as const, run: () => openPersonByName(i.who!) }] : [])]}
                            acts={leaver(i.id)}
                          />
                        ))}
                        {notes.length > 0 && <Row name={`${many(notes.length, true)} ${notes.length === 1 ? 'note' : 'notes'} changed`} say={notes.map((i, x) => <Fragment key={i.id}>{x > 0 && ', '}<button type="button" className="d-link" onClick={open(r, i)}>{saidTitle(i.words)}</button></Fragment>)} done={notes.every((i) => left.has(i.id))} acts={leaver(...notes.map((i) => i.id))} />}
                      </Rows>
                    </section>
                    );
                  })}
                  </div>
                  {r.proposals.length > 0 && (
                    <section>
                      <h3>To change</h3>
                      <Rows name={`${r.name}: to change`} className="pj-words">{r.proposals.map((x) => <Change key={x.id} x={x} health={r.health} today={today} set={(next) => set(r.path, x.id, next)} />)}</Rows>
                    </section>
                  )}
                </div>
              </Part>
            ))}
            {quiet.length > 0 && <Part name="Quiet this week" count={quiet.length}><Rows name="Quiet this week">{quiet.map((r) => <Row key={r.path} name={r.name} facts={r.health ? <span className="d-state" data-tone={healthTone(r.health)}>{cap(r.health)}</span> : undefined} onOpen={(e) => A.openPath(r.path, { where: A.whereOf(e) })} />)}</Rows></Part>}
            <div className="pj-review-end">
              <p>{n.changes ? `${many(n.chosen, true)} of ${many(n.changes)} ${n.changes === 1 ? 'change' : 'changes'} ticked.` : 'Nothing to change.'} The week’s note goes in Reviews.</p>
              <Btn kind="main" disabled={!canEdit || !!busy} title="Ctrl+Enter" aria-keyshortcuts="Control+Enter" onClick={() => void apply()}>{busy === 'apply' ? 'Making them' : n.chosen ? `Make ${n.chosen === 1 ? 'it' : 'them'} and finish` : 'Finish the week'}</Btn>
            </div>
          </div>
        )}
      {tidying && <TidyAll onClose={() => setTidying(false)} onDone={count} />}
    </SheetPage>
  );
}
