// What a pack's pages are made of, over the kit: the pack's sheet with its parts in a row, a record's own page, how an
// empty pack starts, the facts of a record, and what links to it.

import { openDesign } from '../sheets/design/tab';
import { openArrange } from '../sheets/arrange/tab';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { moduleInfo, partOn } from '../../../../shared/life-modules';
import { moduleById, moduleFolder } from '../../../../shared/module-records';
import type { LineContext } from '../../../../shared/types';
import { openMenu, type MenuItem } from '../../components/Menu';
import { unifiedShareMenuItems } from '../../components/ShareButton';
import * as A from '../../state/actions';
import { getAreas } from '../../state/areas';
import { moduleOfTab } from '../../state/module-tabs';
import { openModule, useModules } from '../../state/modules';
import { useApp } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { Crumbs } from '../../views/ViewHeader';
import { addFromFiles } from '../../views/modules/recordActions';
import { openTour } from '../../state/moduleFills';
import { setBare, setGlance } from '../glance';
import { type Sum, Tally } from './figures';
import { usePackNotes } from '../work/notes';
import { Btn, Keys, Part, PickOne, Row, Rows, SheetPage, Tool } from './parts';

export interface PackPart {
  id: string;
  label: string;
  count?: number;
}

const AtTab = createContext('');
/** Shows a note beside the page, for the line of a list the pointer or the keys are on. */
export function useNear(): (path?: string | null) => void {
  const tab = useContext(AtTab);
  return (path) => path && tab && setGlance(tab, { path });
}

export interface PackFrame {
  tab: TabState;
  title?: ReactNode;
  lede?: ReactNode;
  acts?: ReactNode;
  tools?: ReactNode;
  menu?(): MenuItem[];
  parts?: PackPart[];
  here?: string;
  record?: { title: ReactNode; from: string; path?: string };
  room?: 'wide' | 'narrow';
  top?: ReactNode;
  ways?: ReactNode;
  keys?: readonly (readonly [string, string])[] | false;
}
/** The keys a list answers to, and those of a page with a box to find in as well. */
export const LIST_KEYS = [['↑ ↓', 'move'], ['Enter', 'open'], ['Right click', 'everything else']] as const;
export const BOARD_KEYS = [['← →', 'move'], ['Enter', 'open'], ['Alt ← →', 'move it along'], ['Right click', 'everything else']] as const;
export const FIND_KEYS = [['/', 'find'], ...LIST_KEYS] as const;

/** A pack's page, or the page of one record in it. `here`: the part it is at. `top`: its numbers and its figure, across
 *  the whole page. `ways`: how the part is shown, at the end of the line of parts. `keys`: the ones that work on it, said at its foot. `record`: its name as the title, the part it
 *  belongs to for the way back, and its note, so it can be shared and shows what links to it. */
export function PackSheet({ tab, title, lede, acts, tools, menu, parts, here, record, room, top, ways, keys, children }: PackFrame & { children?: ReactNode }) {
  const id = moduleOfTab(tab) ?? '';
  const info = moduleInfo(id);
  const pack = moduleById(id);
  const canEdit = useApp((s) => s.canEdit);
  const of = parts ?? pack?.sections.map((s) => ({ id: s.id, label: s.label })) ?? [];
  const name = info?.name ?? pack?.name ?? '';
  const path = record?.path && /\.md$/i.test(record.path) ? record.path : undefined;
  // Beside a record: what lies near its note. Beside the pack: what changed in it lately.
  const few = usePackNotes(id).length < 2;
  useEffect(() => (setGlance(tab.id, path ? { path } : null), setBare(tab.id, !path && few)), [tab.id, path, few]);
  const all = (): MenuItem[] => {
    const own = menu?.() ?? [];
    return [
      ...own,
      ...(own.length ? [{ separator: true } as const] : []),
      ...(path
        ? [
            { label: 'Open its note', icon: 'notes', run: () => A.openPath(path, { where: 'tab' }) } as const,
            { label: 'Arrange its parts…', icon: 'layers', run: () => openArrange(path) } as const,
            { label: 'Design something from it…', icon: 'palette', run: () => openDesign(path) } as const,
            { separator: true } as const,
            { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(path).then((gone) => gone && openModule(id, record!.from)) } as const,
          ]
        : [
            ...(pack ? [{ label: 'Add from a file', ai: true, icon: 'files', disabled: !canEdit, run: () => void addFromFiles(name, moduleFolder(id, getAreas()?.areas ?? null), `add what they hold to ${name} as its own records (${pack.types.map((t) => t.plural.toLocaleLowerCase('en-AU')).join(', ')})`) } as const] : []),
            { label: `How ${name} works`, icon: 'help', run: () => openTour(id) } as const,
            { label: 'What it keeps', icon: 'settings', run: () => A.openSettings('packs', 'current', name) } as const,
          ]),
    ];
  };
  return (
    <SheetPage
      tab={tab}
      room={room}
      title={record?.title ?? title ?? name}
      lede={lede}
      acts={acts}
      tools={<>{tools}{path && <Tool icon="share" name="Share" onClick={(e) => openMenu(e.currentTarget, unifiedShareMenuItems(path))} />}</>}
      menu={all}
      crumb={record ? <Crumbs trail={[{ key: 'pack', label: name, onClick: () => openModule(id) }, ...(record.from !== 'overview' ? [{ key: record.from, label: of.find((p) => p.id === record.from)?.label ?? record.from, onClick: () => openModule(id, record.from) }] : [])]} /> : undefined}
    >
      {!record && of.length > 1 && (
        <div className="d-bar pk-parts">
          <PickOne name={`${name} pages`} value={here ?? 'overview'} onChange={(p) => openModule(id, p)} of={of} />
          {ways && <><span className="d-gap" />{ways}</>}
        </div>
      )}
      <AtTab value={tab.id}>
        {top && <div className="pk-top">{top}</div>}
        <div className="pk-body">
          {children}
          {path && <Linked path={path} />}
        </div>
        {keys && <Keys of={keys} />}
      </AtTab>
    </SheetPage>
  );
}

/** A page's numbers, those there is something to say about. One by itself is left to the page's own sentence. */
export function Numbers<T extends string>({ of, ...it }: { of: readonly (Sum<T> | false | null | undefined | 0 | '')[]; value?: T; onChange(id: T): void; name: string }) {
  const all = of.filter((x): x is Sum<T> => !!x);
  return all.length > 1 ? <Tally of={all} {...it} /> : null;
}

/** What links to a record, each a press away. Nothing when nothing does. */
export function Linked({ path }: { path: string }) {
  const [links, setLinks] = useState<LineContext[]>([]);
  useEffect(() => {
    let live = true;
    void window.nv.index.backlinks(path).then((b) => live && setLinks(b.filter((x) => x.source !== path)), () => live && setLinks([]));
    return () => void (live = false);
  }, [path]);
  const from = [...new Map(links.map((l) => [l.source, l])).values()];
  if (!from.length) return null;
  return (
    <Part name="Mentioned in" count={from.length}>
      <Rows name="Mentioned in">
        {from.map((l) => <Row key={l.source} name={l.sourceTitle} onOpen={(e) => A.openPath(l.source, { where: A.whereOf(e) })} />)}
      </Rows>
    </Part>
  );
}

/** The facts of a record: what, and its value, one under another. Empty ones are left out unless they can be filled in. */
export function Facts({ of }: { of: (readonly [string, ReactNode] | null | false | undefined)[] }) {
  return (
    <dl className="pk-facts">
      {of.map((f) => f && f[1] !== '' && f[1] !== null && f[1] !== undefined && (
        <div key={f[0]}>
          <dt>{f[0]}</dt>
          <dd>{f[1]}</dd>
        </div>
      ))}
    </dl>
  );
}

export interface PackStarter {
  title: string;
  line: string;
  run(): void;
}

/** A pack with nothing in it yet: what it is for, the ways to begin, how it fills itself, and what a record looks like. */
export function PackStart({ id, title, line, starters }: { id: string; title: string; line?: string; starters: PackStarter[] }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <div className="pk-start">
      <h2>{title}</h2>
      {line && <p className="d-said">{line}</p>}
      <Rows name="Ways to start">
        {starters.map((s) => <Row key={s.title} name={s.title} say={s.line} onOpen={canEdit ? s.run : undefined} />)}
      </Rows>
      <PackExample id={id} />
    </div>
  );
}

/** How a pack fills itself and what it looks like once it has, by its catalogue entry. */
function PackExample({ id }: { id: string }) {
  const info = moduleInfo(id);
  const on = useModules();
  if (!info) return null;
  const parts = (info.parts ?? []).filter((p) => partOn(on, id, p.id));
  return (
    <div className="d-spread pk-example">
      {info.example && (
        <Part name="What one looks like">
          <div className="pk-card">
            <b>{info.example.title}</b>
            {info.example.lines.map((l) => <p key={l}>{l}</p>)}
          </div>
          {info.fills && <p className="d-said">{info.fills}</p>}
        </Part>
      )}
      {parts.length > 1 && (
        <Part name={`What ${info.name} keeps`} acts={<Btn kind="quiet" onClick={() => A.openSettings('packs', 'current', info.name)}>Choose</Btn>}>
          <Facts of={parts.map((p) => [p.name, p.words] as const)} />
        </Part>
      )}
    </div>
  );
}
