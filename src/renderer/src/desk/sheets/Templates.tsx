// Templates: the starting points for notes, docs, projects and reports, your own and the ready-made ones, each shown
// beside the list as it would be made today. Opened from a project, what is made goes in that project's folder.

import { useEffect, useMemo, useState } from 'react';
import { filterGallery, GALLERY_KINDS, type GalleryTemplate } from '../../../../shared/template-gallery';
import { filterTemplates, GROUPS, sortTemplatesByUsed, templateOutline, usedParticularly, type TemplateInfo } from '../../../../shared/templates';
import { STARTER_TEMPLATES, type StarterTemplate } from '../../../../shared/starter-templates';
import { plural } from '../../../../shared/words';
import { confirm } from '../../components/Dialogs';
import type { MenuItem } from '../../components/Menu';
import { isDailyTemplate } from '../../lib/templateIdentity';
import * as A from '../../state/actions';
import { newDoc } from '../../state/docKind';
import { setWorkspace } from '../../state/layout';
import { openModal } from '../../state/modals';
import { loadNotes, showError, toast, useApp } from '../../state/store';
import { newTemplate, startFromTemplate } from '../../state/templates';
import { readTemplateUsed } from '../../state/templateUsed';
import * as W from '../../state/workspace';
import { Btn, Find, None, Part, PickOne, Row, Rows, SheetPage, Wait } from '../kit/parts';
import { Beside, called, Fact, Facts, inWords, opens } from './places/parts';
import { madeFrom, plainWords } from './templates/made';
import { many } from './today/say';

/** One line of the list, whoever's template it is. */
interface Point {
  id: string;
  name: string;
  say: string;
  group: string;
  use: string;
  go(): void;
  mine?: TemplateInfo;
  gallery?: GalleryTemplate;
  set?: StarterTemplate;
}
const USE: Record<TemplateInfo['kind'], string> = { note: 'Start a note', doc: 'Start a doc', project: 'Start a project', report: '' };

function MadeOf({ path }: { path: string }) {
  const notes = useApp((s) => s.notes);
  const made = useMemo(() => {
    const want = path.replace(/\.md$/i, '').toLowerCase();
    return notes
      .filter((n) => {
        const from = String(n.props?.made_from ?? '').toLowerCase().replace(/^\[\[|\]\]$/g, '').split('|')[0].trim();
        return !!from && (from === want || from === want.split('/').pop());
      })
      .sort((a, b) => b.mtime - a.mtime);
  }, [notes, path]);
  if (!made.length) return null;
  return (
    <Fact name="Made from it">
      <span className="pl-labels">{made.slice(0, 6).map((n) => <button key={n.path} type="button" className="d-link" onClick={(e) => A.openPath(n.path, { where: A.whereOf(e) })}>{called(n.title)}</button>)}</span>
      {made.length > 6 && <small>and {made.length - 6} more</small>}
    </Fact>
  );
}

function Look({ of, project, canEdit }: { of: Point; project?: string; canEdit: boolean }) {
  const page = useMemo(() => (of.set ? null : madeFrom(of.mine ?? { kind: 'note', name: of.name, text: of.gallery!.body }, project)), [of, project]);
  return (
    <>
      <h2>{plainWords(of.name)}</h2>
      <p className="d-facts">{[of.group, of.mine && !of.mine.builtIn && 'Yours'].filter(Boolean).map((f) => <span key={String(f)}>{f}</span>)}</p>
      <div className="pl-acts">
        {of.use && <Btn kind="main" disabled={!canEdit} onClick={of.go}>{of.use}</Btn>}
        {of.mine && <Btn onClick={() => A.openPath(of.mine!.path, { where: 'tab' })}>Change the template</Btn>}
      </div>
      <p className="pl-about">{plainWords(of.mine ? [of.mine.description, of.mine.usedFor].filter(Boolean).join('. ').replaceAll('..', '.') : of.say)}</p>
      <Facts>
        {page?.facts.map(([k, v]) => <Fact key={k} name={k}>{inWords(v)}</Fact>)}
        {of.mine && <MadeOf path={of.mine.path} />}
      </Facts>
      {page && <div className="markdown pl-leafed" inert dangerouslySetInnerHTML={{ __html: page.html }} />}
    </>
  );
}

export function TemplatesSheet({ tab }: { tab: W.TabState; focused: boolean }) {
  const revision = useApp((s) => s.revision);
  const canEdit = useApp((s) => s.canEdit);
  const project = tab.path;
  const projectName = useApp((s) => (project ? (s.byPath.get(project)?.title ?? A.titleOf(project)) : undefined));
  const [data, setData] = useState<{ folder: string; templates: TemplateInfo[] } | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [packs, setPacks] = useState<{ folder: string; count: number }[]>([]);
  const [which, setWhich] = useState<'yours' | 'ready' | 'sets'>('yours');
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    window.nv.templates.list().then((r) => live && setData({ folder: r.folder, templates: r.templates }), showError);
    window.nv.templates.missing().then((m) => live && setMissing(m), () => undefined);
    window.nv.waveB.packFolders().then((f) => live && setPacks(Array.isArray(f) ? f : []), () => undefined);
    return () => void (live = false);
  }, [revision]);

  const points = useMemo((): Point[] => {
    const words = query.trim().toLowerCase();
    if (which === 'sets') return STARTER_TEMPLATES.filter((t) => `${t.name} ${t.words}`.toLowerCase().includes(words)).map((t) => ({ id: t.id, name: t.name, say: t.words, group: 'Notes, views and examples that work together', use: 'Set it up', set: t, go: () => openModal({ kind: 'starter-picker', template: t.id }) }));
    if (which === 'ready')
      return filterGallery(query, 'all').map((g) => ({
        id: g.id,
        name: g.name,
        say: g.about,
        group: GALLERY_KINDS.find((k) => k.id === g.kind)?.label ?? '',
        use: 'Start a note',
        gallery: g,
        go: async () => {
          try {
            // It joins your templates first, so it can be changed later.
            const path = await window.nv.waveB.galleryAdd(g.id);
            const mine = (await window.nv.templates.list()).templates.find((t) => t.path === path);
            if (mine) await startFromTemplate(mine, { project });
            else toast(`“${g.name}” is with your templates now.`);
          } catch (err) {
            showError(err);
          }
        },
      }));
    return sortTemplatesByUsed(filterTemplates(data?.templates ?? [], query), readTemplateUsed()).map((t) => ({
      id: t.path,
      name: t.name,
      say: t.description || (usedParticularly(t) ? t.usedFor : templateOutline(t.text) || t.usedFor),
      group: GROUPS.find((g) => g.id === t.group)?.label ?? '',
      use: isDailyTemplate(t) && !project ? 'Open today’s note' : USE[t.kind],
      mine: t,
      go: () => (t.kind === 'doc' ? void newDoc(t.path) : t.kind === 'report' ? A.openPath(t.path) : void startFromTemplate(t, { project })),
    }));
  }, [data, which, query, project]);
  const groups = [...new Set((which === 'yours' ? GROUPS : which === 'ready' ? GALLERY_KINDS : [{ label: points[0]?.group ?? '' }]).map((g) => g.label))].map((g) => [g, points.filter((p) => p.group === g)] as const).filter(([, of]) => of.length);
  const flat = groups.flatMap(([, of]) => of);
  const at = flat.find((p) => p.id === chosen) ?? flat[0];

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
  const off = which === 'yours' && data && !data.folder;
  return (
    <SheetPage
      tab={tab}
      room="wide"
      title="Templates"
      lede={projectName ? <>What you make here goes in {projectName}. <button type="button" className="d-link" onClick={() => setWorkspace((ws) => W.updateTab(ws, tab.id, { path: undefined }))}>Make it where new notes go</button></> : n ? `${many(n, true)} starting ${n === 1 ? 'point' : 'points'} for something new.` : undefined}
      acts={<Btn kind={which === 'yours' && data && !n ? undefined : 'main'} disabled={!canEdit || !data?.folder} onClick={() => void newTemplate()}>New template</Btn>}
      menu={menu}
    >
      <Beside name="As it would be made today" look={at && !off && <Look key={at.id} of={at} project={projectName} canEdit={canEdit} />}>
        <div className="d-bar">
          <Find value={query} onChange={setQuery} placeholder="Find a template" />
          <PickOne<'yours' | 'ready' | 'sets'> name="Whose" value={which} onChange={(w) => (setWhich(w), setChosen(null))} of={[{ id: 'yours', label: 'In your notes', count: n || undefined }, { id: 'ready', label: 'Ready made', count: filterGallery('', 'all').length }, { id: 'sets', label: 'Whole sets', count: STARTER_TEMPLATES.length }]} />
        </div>
        {!data ? (
          <Wait name="Reading your templates" />
        ) : off ? (
          <None title="There is no folder for templates." act={<Btn kind="main" onClick={() => openModal({ kind: 'settings', section: 'templates' })}>Choose one</Btn>}>Choose a folder and the ready-made ones can go in it.</None>
        ) : which === 'yours' && !n ? (
          <None title="No templates yet." act={<Btn kind="main" disabled={!canEdit} onClick={restore}>Add the ready-made ones</Btn>}>For meetings, updates, decisions, site visits, risks, project briefs, reports and more.</None>
        ) : (
          groups.map(([name, of]) => (
            <Part key={name} name={name}>
              <Rows name={name}>
                {of.map((p) => (
                  <Row
                    key={p.id}
                    name={plainWords(p.name)}
                    say={plainWords(p.say)}
                    facts={p.mine && !p.mine.builtIn && <span>Yours</span>}
                    on={p === at}
                    onOpen={(e) => (opens(e) ? p.go() : setChosen(p.id))}
                    menu={() => [
                      ...(p.use ? [{ label: p.use, icon: 'plus', disabled: !canEdit, run: p.go } as MenuItem] : []),
                      ...(p.mine ? [{ label: 'Change the template', icon: 'edit', run: () => A.openPath(p.mine!.path, { where: 'tab' }) } as MenuItem] : []),
                    ]}
                  />
                ))}
              </Rows>
            </Part>
          ))
        )}
        {data && !off && query.trim() && !flat.length && <None title={`No template says “${query.trim()}”.`} act={which === 'yours' && <Btn onClick={() => setWhich('ready')}>Look in the ready-made ones</Btn>} />}
      </Beside>
    </SheetPage>
  );
}
