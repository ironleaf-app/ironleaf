// A sheet's head: where the page sits (its folders, or the place it belongs to) and what can be done with it. The
// page's own title is on the page, never here twice.

import { daysSaid } from '../desk/words';
import { useMemo, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { moduleInfo } from '../../../shared/life-modules';
import { moduleById } from '../../../shared/module-records';
import { pagesAbove, type PageNote } from '../../../shared/page-tree';
import { isPrivatePath } from '../../../shared/private';
import { openMenu, type MenuItem } from '../components/Menu';
import { AskAi } from '../desk/kit/doors';
import { Tool } from '../desk/kit/parts';
import { saidTitle } from '../desk/work/notes';
import { openPath, openPrivate, titleOf } from '../state/actions';
import { askAboutPack } from '../state/chat';
import { moduleOfTab, partOfTab } from '../state/module-tabs';
import { openModule } from '../state/modules';
import { openNotesFolder } from '../state/noteTypes';
import { getState, useApp } from '../state/store';
import type { TabState } from '../state/workspace';

interface Props {
  tab: TabState;
  title?: string;
  children?: ReactNode;
  menu?: () => MenuItem[];
  /** The page says where it sits itself. */
  crumb?: ReactNode;
  hideName?: boolean;
  /** Its name is the page's heading: a file has no other. */
  heads?: boolean;
  hideCrumb?: boolean;
}

/** One step of the way to a page: a folder or a place, usually a button back to it. */
export interface CrumbStep {
  key: string;
  label: ReactNode;
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void;
  title?: string;
}

export function Crumbs({ trail, here }: { trail: CrumbStep[]; here?: ReactNode }) {
  return (
    <>
      {trail.map((s, i) => (
        <span key={s.key} className="d-crumb-step">
          <button type="button" disabled={!s.onClick} title={s.title} onClick={s.onClick}>{typeof s.label === 'string' ? daysSaid(s.label) : s.label}</button>
          {(here || i < trail.length - 1) && <i aria-hidden="true">/</i>}
        </span>
      ))}
      {here}
    </>
  );
}

function wayTo(tab: TabState, above: PageNote[]): CrumbStep[] {
  const mod = moduleOfTab(tab);
  const info = mod ? moduleInfo(mod) : null;
  if (info) return partOfTab(tab) ? [{ key: 'pack', label: info.name, onClick: () => openModule(info.id) }] : [];
  // Two notes side by side stand in no one folder.
  if (!tab.path || /^[a-z-]+:|\n/.test(tab.path)) return [];
  if (above.length) return above.slice(-3).map((n) => ({ key: n.path, label: saidTitle(n.title), title: `Open ${saidTitle(n.title)}`, onClick: (e) => openPath(n.path, { where: e.ctrlKey || e.metaKey ? 'beside' : 'current' }) }));
  const parts = tab.path.split('/');
  let folders = parts.slice(0, -1);
  // A folder's own note shows its folder once.
  if (folders.length && folders[folders.length - 1] === titleOf(tab.path)) folders = folders.slice(0, -1);
  return folders.slice(-3).map((name, i, shown) => {
    const upTo = folders.slice(0, folders.length - shown.length + i + 1).join('/');
    return { key: upTo, label: name, title: `Open ${name}`, onClick: (e) => (isPrivatePath(folders[0]) ? openPrivate() : openNotesFolder(upTo, e.ctrlKey || e.metaKey ? 'beside' : 'current')) };
  });
}

export function ViewHeader({ tab, title, children, menu, crumb, hideName, hideCrumb, heads }: Props) {
  const canEdit = useApp((s) => s.canEdit);
  const meta = useApp((s) => (tab.path ? s.byPath.get(tab.path) : undefined));
  const above = useMemo(() => (meta?.props?.parent ? pagesAbove(meta.path, getState().notes) : []), [meta]);
  const mod = moduleOfTab(tab);
  const info = mod ? moduleInfo(mod) : null;
  // Meetings turns to another of its parts in place, and says which on the page.
  const turns = tab.type === 'meetings';
  const part = info && !turns ? partOfTab(tab) : undefined;
  const here = part ? moduleById(info!.id)?.sections.find((s) => s.id === part)?.label : hideName ? undefined : title;
  const trail = turns ? [] : wayTo(tab, above);
  // How long the name it ends with is: the head finds room for a long one.
  const end = here ?? trail.at(-1)?.label;
  const long = !crumb && typeof end === 'string' && end.length > 24 ? end.length : undefined;
  return (
    <header className="d-head">
      {!hideCrumb && <nav className="d-crumb" aria-label="Where this is" data-long={long} style={long ? { '--long': long } as CSSProperties : undefined}>{crumb ?? <Crumbs trail={trail} here={here ? heads ? <h1 title={typeof here === 'string' ? here : undefined}>{here}</h1> : <b>{here}</b> : undefined} />}</nav>}
      <span className="d-head-gap" />
      {info && canEdit && <Tool icon="grid" name="Build a dashboard from this pack" onClick={() => void import('../state/dashboardBuilder').then((m) => m.buildDashboard(`pack:${info.id}`))} />}
      {info && <AskAi about={info.name} onPress={() => askAboutPack(info.id)} />}
      {children}
      {menu && <Tool icon="more" name="More" onClick={(e) => openMenu(e.currentTarget, menu())} />}
    </header>
  );
}
