// A view over every project's records: their actions, their meetings, their people, or every file. Each is a file kept with
// the notes, so it goes where they go. The view itself is views/workspace/RecordView.tsx.

import { useEffect, useMemo, useRef, useState } from 'react';
import { daysBetween, isoDay, spanWords } from '../../../../shared/days';
import type { Project, ProjectEdit } from '../../../../shared/project-file';
import { dropPlan, editableFields, recordEdit } from '../../../../shared/project-workspace';
import { fieldsOf, runRecordView, type RecordViewDef } from '../../../../shared/record-views';
import { KIND_WORDS, type WsRecord } from '../../../../shared/workspace-records';
import { prompt } from '../../components/Dialogs';
import { chooseNote, openFilesMove } from '../../components/FilesMove';
import type { MenuItem } from '../../components/Menu';
import { errorMessage } from '../../lib/errors';
import { openAssets } from '../../state/actions';
import { openRecord, runEditBatch, setElsewhere, useVaultRecords } from '../../state/projectWorkspace';
import { loadRecordsView, newRecordsView, openRecordsView, PRESETS, RECORDS_TAB, recordsTitle, saveRecordsView } from '../../state/recordsTab';
import { showError, useApp, useReading } from '../../state/store';
import { addFilesTo, linkFileTo } from '../../state/vaultFiles';
import { isDoneRecord, RecordContext, type RecordCtx } from '../../views/workspace/recordParts';
import { RecordView } from '../../views/workspace/RecordView';
import type { SheetProps } from '../sheet';
import { Btn, Find, None, PickOne, SheetPage, Wait } from '../kit/parts';
import { many } from './today/say';

export function RecordsSheet({ tab }: SheetProps) {
  const name = tab.path?.startsWith(RECORDS_TAB) ? tab.path.slice(RECORDS_TAB.length) : '';
  const canEdit = useApp((s) => s.canEdit);
  const attachments = useApp((s) => s.settings?.prefs.attachmentsFolder ?? 'Attachments');
  const revision = useApp((s) => s.revision);
  const reading = useReading();
  const [def, setDef] = useState<RecordViewDef | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [views, setViews] = useState<{ name: string; title: string }[]>([]);
  const [projects, setProjects] = useState<Map<string, Project>>(new Map());
  const find = useRef<HTMLInputElement>(null);
  const isFiles = def?.kinds.length === 1 && def.kinds[0] === 'file';
  const { records, ready, failed, reload } = useVaultRecords({ files: !!def?.kinds.includes('file') });

  useEffect(() => {
    let live = true;
    loadRecordsView(name).then((v) => live && setDef(v.def), (e) => live && setError(errorMessage(e)));
    return () => void (live = false);
  }, [name]);
  useEffect(() => void window.nv.recordViews.list().then((l) => setViews(l.map((v) => ({ name: v.name, title: v.title }))), () => undefined), [name, def?.title]);
  useEffect(() => void window.nv.projects.all().then((l) => setProjects(new Map(l.map((p) => [p.path, p.project])))), [revision]);

  const ctx: RecordCtx = useMemo(() => {
    const projectOf = (r: WsRecord) => (r.project ? projects.get(r.project) : undefined);
    /** A change goes to the record's own project file, one batch, with Undo. */
    const editIn = async (project: string | undefined, edits: ProjectEdit[], words?: string) => {
      if (!project || !edits.length) return false;
      const undoOne = () => window.nv.projects.undo(project);
      return runEditBatch({
        edits,
        words,
        apply: async (e) => (await window.nv.projects.edit(project, e)).words,
        rollbackOne: undoOne,
        // One at a time, last first.
        undoAll: () => void (async () => { for (const _ of edits) await undoOne(); })().catch(showError),
      });
    };
    return {
      canEdit,
      fields: fieldsOf(records),
      editable: (r) => (projectOf(r) ? editableFields(r) : []),
      setField: async (r, field, value) => {
        if (r.ref?.at === 'elsewhere') return setElsewhere(r, field, value);
        const p = projectOf(r);
        const e = p ? recordEdit(p, r, field, value) : null;
        return e ? editIn(r.project, [e]) : false;
      },
      open: openRecord,
      // Nothing is moved between projects, only within a record's own.
      plan: (r, target) => {
        const p = projectOf(r);
        return p && target.record && target.record.project === r.project ? dropPlan(p, r, target) : null;
      },
      drop: (r, target) => {
        const p = projectOf(r);
        const plan = p ? dropPlan(p, r, target) : null;
        if (plan) void editIn(r.project, plan.edits, `${plan.words}: done.`);
      },
      byId: new Map(records.map((r) => [r.id, r])),
      people: [...new Set(records.filter((r) => r.kind === 'person').map((r) => r.title))].sort(),
    };
  }, [records, canEdit, projects]);

  const change = (next: RecordViewDef) => {
    setDef(next);
    void saveRecordsView(name, next).catch(showError);
  };
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? records.filter((r) => `${r.title} ${Object.values(r.fields).join(' ')}`.toLowerCase().includes(q)) : records;
  }, [records, query]);
  const lede = useMemo(() => {
    if (!def || !ready || reading) return ' ';
    if (isFiles) return 'What each file is for, where it came from and its versions.';
    const { rows } = runRecordView(records, def);
    const from = new Set(rows.map((r) => r.project).filter(Boolean)).size;
    const late = def.kinds.includes('action') ? rows.filter((r) => !isDoneRecord(r) && typeof r.fields.due === 'string' && r.fields.due < isoDay(new Date())).map((r) => String(r.fields.due)).sort() : [];
    return <>{from ? `From ${many(from)} ${from === 1 ? 'project' : 'projects'}.` : 'From every project and note.'}{late.length > 0 && <> <span data-tone="late">{many(late.length, true)} {late.length === 1 ? 'is' : 'are'} late</span>, {late.length > 1 && 'the oldest '}by {spanWords(daysBetween(new Date(`${late[0]}T12:00:00`), new Date()))}.</>}</>;
  }, [def, records, ready, isFiles, reading]);

  const rename = async () => {
    const title = (await prompt('Rename this view', { value: def!.title, ok: 'Rename' }))?.trim();
    if (title) change({ ...def!, title });
  };
  const menu = (): MenuItem[] => [
    { label: 'New view', icon: 'plus', disabled: !canEdit, run: () => void newRecordsView() },
    { label: 'Rename this view', icon: 'pencil', disabled: !def || !canEdit, run: () => void rename() },
    ...(isFiles ? [
      { separator: true as const },
      { label: 'Add files to a note', icon: 'plus' as const, disabled: !canEdit, run: () => void chooseNote('the files', 'Which note? They’re kept beside it, in its Files folder').then((to) => (to ? addFilesTo(to) : null)) },
      { label: 'Link a file on this PC', icon: 'link' as const, disabled: !canEdit, run: () => void chooseNote('the file', 'Which note? Nothing is copied').then((to) => (to ? linkFileTo(to) : null)) },
      { label: 'Pictures and assets', icon: 'assets' as const, run: () => openAssets() },
    ] : []),
  ];
  const all = [...Object.entries(PRESETS).map(([id, v]) => ({ id, label: views.find((x) => x.name === id)?.title ?? v.title })), ...views.filter((v) => !PRESETS[v.name]).map((v) => ({ id: v.name, label: v.title }))];
  // Files still in the one flat folder every note shared.
  const loose = isFiles && attachments && !attachments.startsWith('./') ? records.filter((r) => r.kind === 'file' && r.path?.toLowerCase().startsWith(`${attachments.toLowerCase()}/`)).length : 0;

  return (
    <SheetPage tab={tab} room="wide" title={def?.title ?? recordsTitle(tab.path)} lede={error ? undefined : lede} menu={menu}>
      <div onKeyDown={(e) => e.key === '/' && !(e.target as HTMLElement).closest('input, textarea') && (e.preventDefault(), find.current?.focus())}>
        <div className="d-bar">
          <PickOne name="Views" value={name} onChange={(id) => openRecordsView(id)} of={all} />
          <span className="d-gap" />
          <Find value={query} onChange={setQuery} box={find} placeholder={def?.kinds.length === 1 ? `Find in these ${KIND_WORDS[def.kinds[0]].many.toLowerCase()}` : 'Find'} />
        </div>
        {error ? <None title="This view can’t be shown">{error}</None>
          : failed ? <None title="The records could not be read" act={<Btn onClick={reload}>Try again</Btn>} />
          : !def || !ready || reading ? <Wait lines={9} />
          : (
            <RecordContext.Provider value={ctx}>
              {loose > 0 && <p className="d-said rc-loose">{many(loose, true)} {loose === 1 ? 'file is' : 'files are'} still loose in {attachments}, not beside the notes they belong to. <button type="button" className="d-link" onClick={openFilesMove}>See where each one goes</button></p>}
              {query.trim() && !shown.some((r) => def.kinds.includes(r.kind)) ? <None title={`Nothing here says “${query.trim()}”.`} act={<Btn onClick={() => setQuery('')}>Show them all</Btn>} /> : <RecordView def={def} records={shown} onChange={change} />}
            </RecordContext.Provider>
          )}
      </div>
    </SheetPage>
  );
}
