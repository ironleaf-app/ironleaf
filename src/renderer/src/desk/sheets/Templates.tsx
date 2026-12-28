// Templates: the starting points for notes, docs, projects and reports, your own and the ready-made ones, each a small
// picture of the page it makes, and shown beside the others as it would be made today. Opened from a project, what is
// made goes in that project's folder.

import { type FocusEvent, type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { filterGallery, GALLERY_KINDS } from '../../../../shared/template-gallery';
import { bizHolds, lastUsed, madeFromEach, setHolds, type SetHolds } from '../../../../shared/template-makes';
import { filterTemplates, GROUPS, sortTemplatesByUsed, templateOutline, usedParticularly, type TemplateInfo } from '../../../../shared/templates';
import { BIZ_SETUPS } from '../../../../shared/biz-setups';
import { SET_GROUPS, STARTER_TEMPLATES } from '../../../../shared/starter-templates';
import { plural } from '../../../../shared/words';
import { confirm } from '../../components/Dialogs';
import type { MenuItem } from '../../components/Menu';
import { isDailyTemplate } from '../../lib/templateIdentity';
import * as A from '../../state/actions';
import { newDoc } from '../../state/docKind';
import { setWorkspace } from '../../state/layout';
import { openBizSetup } from '../../state/bizSetups';
import { openModal } from '../../state/modals';
import { todayIso } from '../../state/starterTemplates';
import { loadNotes, showError, toast, useApp } from '../../state/store';
import { newTemplate, startFromTemplate } from '../../state/templates';
import { readTemplateUsed } from '../../state/templateUsed';
import * as W from '../../state/workspace';
import { type Sum, Tally, Ways } from '../kit/figures';
import { Btn, Find, Keys, None, type Order, Pick, SheetPage, Wait, Word } from '../kit/parts';
import { Beside, idAt, opens } from './places/parts';
import { Look } from './templates/Look';
import { madeText } from './templates/made';
import { type Hand, inOrder, Lines, Pictures, type Point } from './templates/Wall';
import { many } from './today/say';
import { keep, kept } from './view/book';

const USE: Record<TemplateInfo['kind'], string> = { note: 'Start a note', doc: 'Start a doc', project: 'Start a project', report: '' };
/** Those in your notes, the ones among them that are your own or have been used, the ready-made ones and the sets. */
type Which = 'yours' | 'own' | 'used' | 'ready' | 'sets';
type Way = 'pictures' | 'lines';
const WAY_KEY = 'nv-templates-way';

let sets: { day: string; of: Point[] } | null = null;
/** Every whole set with its picture, worked out once a day: the everyday ones, then those for a business. */
function everySet(): Point[] {
  const day = todayIso();
  if (sets?.day === day) return sets.of;
  const text = (holds: SetHolds) => ('text' in holds.first ? holds.first.text : undefined);
  const point = (id: string, name: string, say: string, group: string, holds: SetHolds, go: () => void): Point => ({ id, name, say, group, use: 'Set it up', made: [], holds, text: text(holds), go });
  sets = { day, of: [
    ...STARTER_TEMPLATES.map((t) => point(t.id, t.name, t.words, t.group ?? 'Work', setHolds(t, day), () => openModal({ kind: 'starter-picker', template: t.id }))),
    ...BIZ_SETUPS.map((t) => point(`biz:${t.id}`, t.name, t.words, 'A business', bizHolds(t, day), () => openBizSetup(t.id))),
  ] };
  return sets.of;
}

export function TemplatesSheet({ tab }: { tab: W.TabState; focused: boolean }) {
  const revision = useApp((s) => s.revision);
  const canEdit = useApp((s) => s.canEdit);
  const project = tab.path;
  const projectName = useApp((s) => (project ? (s.byPath.get(project)?.title ?? A.titleOf(project)) : undefined));
  const [data, setData] = useState<{ folder: string; templates: TemplateInfo[] } | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [packs, setPacks] = useState<{ folder: string; count: number }[]>([]);
  const [which, setWhich] = useState<Which>('yours');
  const [kind, setKind] = useState('');
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const [way, setWay] = useState<Way>(() => kept<Way>(WAY_KEY, 'pictures'));
  const [order, setOrder] = useState<Order>();
  const find = useRef<HTMLInputElement>(null);
  const notes = useApp((s) => s.notes);

  useEffect(() => {
    let live = true;
    window.nv.templates.list().then((r) => live && setData({ folder: r.folder, templates: r.templates }), showError);
    window.nv.templates.missing().then((m) => live && setMissing(m), () => undefined);
    window.nv.waveB.packFolders().then((f) => live && setPacks(Array.isArray(f) ? f : []), () => undefined);
    return () => void (live = false);
  }, [revision]);

  // ── What there is ──
  const mine = useMemo((): Point[] => {
    const all = data?.templates ?? [];
    const made = madeFromEach(notes, all.map((t) => t.path));
    const here = readTemplateUsed();
    const used = Object.fromEntries(all.map((t) => [t.path, lastUsed(made.get(t.path)!, here[t.path])]));
    return sortTemplatesByUsed(all, used).map((t) => ({
      id: t.path,
      name: t.name,
      say: t.description || (usedParticularly(t) ? t.usedFor : templateOutline(t.text) || t.usedFor),
      group: GROUPS.find((g) => g.id === t.group)?.label ?? '',
      use: isDailyTemplate(t) && !project ? 'Open today’s note' : USE[t.kind],
      mine: t,
      text: madeText(t, projectName),
      made: made.get(t.path)!,
      used: used[t.path],
      go: () => (t.kind === 'doc' ? void newDoc(t.path) : t.kind === 'report' ? A.openPath(t.path) : void startFromTemplate(t, { project })),
    }));
  }, [data, notes, project, projectName]);
  const found = useMemo((): Point[] => {
    const words = query.trim().toLowerCase();
    if (which === 'sets')
      return everySet().filter((p) => `${p.name} ${p.say} ${p.group}`.toLowerCase().includes(words));
    if (which === 'ready')
      return filterGallery(query, 'all').map((g) => ({
        id: g.id,
        name: g.name,
        say: g.about,
        group: GALLERY_KINDS.find((k) => k.id === g.kind)?.label ?? '',
        use: 'Start a note',
        gallery: g,
        text: madeText({ kind: 'note', name: g.name, text: g.body }, projectName),
        made: [],
        go: async () => {
          try {
            // It joins your templates first, so it can be changed later.
            const path = await window.nv.waveB.galleryAdd(g.id);
            const added = (await window.nv.templates.list()).templates.find((t) => t.path === path);
            if (added) await startFromTemplate(added, { project });
            else toast(`“${g.name}” is with your templates now.`);
          } catch (err) {
            showError(err);
          }
        },
      }));
    const fits = new Set(filterTemplates(data?.templates ?? [], query));
    return mine.filter((p) => fits.has(p.mine!) && (which === 'own' ? !p.mine!.builtIn : which !== 'used' || p.made.length > 0 || !!p.used));
  }, [mine, data, which, query, project, projectName]);
  const every = [...new Set<string>((which === 'sets' ? SET_GROUPS : which === 'ready' ? GALLERY_KINDS.map((k) => k.label) : GROUPS.map((g) => g.label)))];
  const groups = every.filter((g) => !kind || g === kind).map((g) => [g, found.filter((p) => p.group === g)] as const).filter(([, of]) => of.length);
  const flat = groups.flatMap(([, of]) => of);
  const at = flat.find((p) => p.id === chosen) ?? (order && way === 'lines' ? inOrder(flat, order)[0] : flat[0]);

  // ── What can be done ──
  const restore = () => void window.nv.templates.restore().then((n) => toast(n ? `${plural(n, 'template')} brought back.` : 'They are all here.'), showError);
  const savePack = (folder: string) => void window.nv.waveB.packExport(folder).then((r) => r && toast(`${plural(r.count, 'template')} saved as one file.`), showError);
  const bringPack = async () => {
    try {
      const r = await window.nv.waveB.packRead();
      if (!r) return;
      const yes = await confirm(`Bring in “${r.name}”?`, {
        message: `${plural(r.files.length, 'template')} go in Templates / ${r.name}.${r.skipped ? ` ${plural(r.skipped, 'other file')} in it will be left out.` : ''} Nothing you have is changed.`,
        ok: 'Bring them in',
      });
      if (!yes) return;
      const done = await window.nv.waveB.packImport(r.token);
      await loadNotes();
      toast(`${plural(done.added, 'template')} brought in${done.kept ? `, and ${done.kept} you had already left as they were` : ''}.`);
    } catch (err) {
      showError(err);
    }
  };
  const menu = (): MenuItem[] => [
    ...(missing.length ? [{ label: `Bring back ${missing.length === 1 ? `“${missing[0]}”` : `${missing.length} you deleted`}`, icon: 'undo', disabled: !canEdit, run: restore } as MenuItem, { separator: true } as const] : []),
    { label: 'Save a folder of them to share', icon: 'download', disabled: !packs.length, submenu: packs.map((p) => ({ label: A.nameOf(p.folder), hint: String(p.count), run: () => savePack(p.folder) })) },
    { label: 'Bring in ones someone shared', icon: 'upload', disabled: !canEdit, run: () => void bringPack() },
    { separator: true },
    ...(data?.folder ? [{ label: 'Show the folder they are in', icon: 'folder', run: () => A.revealInExplorer(data.folder) } as MenuItem] : []),
    { label: 'Which folder they are in', icon: 'settings', run: () => openModal({ kind: 'settings', section: 'templates' }) },
  ];
  const n = data?.templates.length ?? 0;
  const inNotes = which !== 'ready' && which !== 'sets';
  const off = inNotes && data && !data.folder;
  const own = mine.filter((p) => !p.mine!.builtIn).length;
  const used = mine.filter((p) => p.made.length || p.used).length;
  const sums = ([
    { id: 'yours', n, label: 'in your notes' },
    { id: 'own', n: own, label: 'your own' },
    { id: 'used', n: used, label: 'used so far' },
    { id: 'ready', n: filterGallery('', 'all').length, label: 'more, ready made' },
    { id: 'sets', n: STARTER_TEMPLATES.length + BIZ_SETUPS.length, label: 'whole sets' },
  ] satisfies Sum<Which>[]).filter((s) => s.n);
  const show = (w: Which) => (setWhich(w), setKind(''), setChosen(null), setOrder(undefined));
  const change = (p: Point) => p.mine && A.openPath(p.mine.path, { where: 'tab' });
  const hand: Hand = {
    chosen: at,
    press: (e, p) => (opens(e) ? p.go() : setChosen(p.id)),
    menu: (p) => [
      ...(p.use ? [{ label: p.use, icon: 'plus', disabled: !canEdit, run: p.go } as MenuItem] : []),
      ...(p.mine
        ? ([
            { label: 'Change the template', icon: 'edit', run: () => change(p) },
            { separator: true },
            { label: 'Rename', icon: 'edit', disabled: !canEdit, run: () => void A.askRename(p.id) },
            { label: 'Make a copy', icon: 'copy', disabled: !canEdit, run: () => void A.duplicatePath(p.id) },
            { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(p.id) },
          ] as MenuItem[])
        : []),
    ],
  };
  const onFocus = (e: FocusEvent) => {
    const id = idAt(e);
    if (id) setChosen(id);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    const p = flat.find((x) => x.id === idAt(e));
    if (e.key === '/') find.current?.focus();
    else if (e.key.toLowerCase() === 'e' && p?.mine) change(p);
    else return;
    e.preventDefault();
  };
  return (
    <SheetPage
      tab={tab}
      room="wide"
      title="Templates"
      lede={projectName ? <>What you make here goes in {projectName}. <Word onClick={() => setWorkspace((ws) => W.updateTab(ws, tab.id, { path: undefined }))}>Make it where new notes go</Word></> : n ? `${many(n, true)} starting ${n === 1 ? 'point' : 'points'} for something new.` : undefined}
      className="lb-page"
      acts={<Btn kind={inNotes && data && !n ? undefined : 'main'} disabled={!canEdit || !data?.folder} onClick={() => void newTemplate()}>New template</Btn>}
      menu={menu}
    >
      {!!data?.folder && <div className="pl-sums"><Tally<Which> name="Templates in numbers" value={which} onChange={(id) => show(id === which ? 'yours' : id)} of={sums} /></div>}
      <div onKeyDown={onKeyDown} onFocus={onFocus}>
        <Beside name="As it would be made today" look={at && !off && <Look key={at.id} of={at} project={projectName} canEdit={canEdit} />}>
          <div className="d-bar">
            <Find value={query} onChange={setQuery} placeholder="Find a template" box={find} />
            {every.length > 1 && <Pick name="Which kind" menu={() => [{ label: 'Every kind', checked: !kind, run: () => setKind('') }, ...every.map((g) => ({ label: g, checked: g === kind, run: () => setKind(g === kind ? '' : g) }))]}>{kind || 'Every kind'}</Pick>}
            <span className="d-gap" />
            <Ways<Way> value={way} onChange={(w) => (setWay(w), keep(WAY_KEY, w))} of={[{ id: 'pictures', label: 'Pictures', icon: 'grid' }, { id: 'lines', label: 'List', icon: 'list' }]} />
          </div>
          {!data ? (
            <Wait name="Reading your templates" />
          ) : off ? (
            <None title="There is no folder for templates." act={<Btn kind="main" onClick={() => openModal({ kind: 'settings', section: 'templates' })}>Choose one</Btn>}>Choose a folder and the ready-made ones can go in it.</None>
          ) : inNotes && !n ? (
            <None title="No templates yet." act={<Btn kind="main" disabled={!canEdit} onClick={restore}>Add the ready-made ones</Btn>}>For meetings, updates, decisions, site visits, risks, project briefs, reports and more.</None>
          ) : way === 'pictures' ? (
            <Pictures groups={groups} hand={hand} />
          ) : (
            <Lines groups={groups} order={order} onOrder={setOrder} hand={hand} />
          )}
          {data && !off && query.trim() && !flat.length && <None title={`No template says “${query.trim()}”.`} act={inNotes && <Btn onClick={() => show('ready')}>Look in the ready-made ones</Btn>} />}
        </Beside>
        {flat.length > 0 && <Keys of={[['/', 'find'], [way === 'pictures' ? '← → ↑ ↓' : '↑ ↓', 'move'], ['Enter', 'start it'], ...(inNotes ? [['E', 'change the template'] as const] : []), ['Right click', 'everything else']]} />}
      </div>
    </SheetPage>
  );
}
