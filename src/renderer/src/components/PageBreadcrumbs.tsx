// SPDX-License-Identifier: AGPL-3.0-or-later
// Compact page-hierarchy breadcrumb bar & subpage strip mounted inside NoteView.
// Traces `parent:` frontmatter links (cycle-safe) + vault folders via `src/shared/page-tree.ts`,
// routing every ancestor & child chip through universal `openEntity(ref, { event })`,
// plus a quiet `+ Subpage` button creating a child note pre-filled with `parent: "<Current Title>"`.

import { Fragment, useMemo } from 'react';
import { buildPageAncestors, directChildPages, subpageFrontmatter } from '../../../shared/page-tree';
import { isPrivatePath } from '../../../shared/private';
import { whereOf } from '../lib/openRules';
import * as A from '../state/actions';
import { openEntity } from '../state/entityNav';
import { openNotesFolder } from '../state/noteTypes';
import { useApp } from '../state/store';
import { Icon } from './Icon';

export interface PageBreadcrumbsProps {
  path: string;
  title: string;
  canEdit: boolean;
  /** When true, always renders even for unparented notes without subpages. */
  alwaysShow?: boolean;
}

export function PageBreadcrumbs({ path, title, canEdit, alwaysShow = false }: PageBreadcrumbsProps) {
  const notes = useApp((s) => s.notes);

  const ancestors = useMemo(() => buildPageAncestors(path, notes), [path, notes]);
  const children = useMemo(() => directChildPages(path, notes), [path, notes]);

  if (isPrivatePath(path)) return null;

  const hasHierarchy = ancestors.parentPages.length > 0 || children.length > 0;
  if (!hasHierarchy && !alwaysShow) return null;

  const createSubpage = () => {
    const folder = A.folderOf(path);
    const parentName = title.trim() || A.titleOf(path);
    void A.newNote(folder, 'current', subpageFrontmatter(parentName), 'Untitled');
  };

  return (
    <nav className="p5-breadcrumbs" aria-label="Page hierarchy">
      <div className="p5-bc-trail">
        <ol className="p5-bc-list">
          {ancestors.items.map((item, idx) => (
            <Fragment key={`${item.kind}:${item.path ?? item.folder ?? idx}`}>
              {idx > 0 && (
                <li className="p5-bc-sep" aria-hidden="true">
                  ›
                </li>
              )}
              <li className="p5-bc-item">
                {item.current ? (
                  <span className="p5-bc-current" aria-current="page" title={item.label}>
                    {item.label}
                  </span>
                ) : item.kind === 'note' && item.path ? (
                  <button
                    type="button"
                    className="p5-bc-crumb"
                    title={`Open ${item.label} (Ctrl+click for new tab, Alt+click for split)`}
                    onClick={(e) => openEntity({ kind: 'note', path: item.path, title: item.label }, { event: e })}
                  >
                    <Icon name="notes" size={12} />
                    <span>{item.label}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="p5-bc-crumb is-folder"
                    title={`Open ${item.label} in Notes (Ctrl+click for new tab)`}
                    onClick={(e) => openNotesFolder(item.folder ?? '', whereOf(e))}
                  >
                    <Icon name="folder" size={12} />
                    <span>{item.label}</span>
                  </button>
                )}
              </li>
            </Fragment>
          ))}
        </ol>

        {canEdit && (
          <button
            type="button"
            className="p5-bc-subpage-btn"
            title={`Create a new subpage under “${title || A.titleOf(path)}”`}
            onClick={createSubpage}
          >
            <Icon name="plus" size={12} />
            <span>Subpage</span>
          </button>
        )}
      </div>

      {children.length > 0 && (
        <div className="p5-bc-children" aria-label="Subpages">
          <span className="p5-bc-children-label">Subpages</span>
          <div className="p5-bc-chips">
            {children.map((child) => (
              <button
                key={child.path}
                type="button"
                className="p5-bc-child-chip"
                title={`Open ${child.title} (Ctrl+click for new tab, Alt+click for split)`}
                onClick={(e) => openEntity({ kind: 'note', path: child.path, title: child.title }, { event: e })}
              >
                <Icon name="notes" size={12} />
                <span>{child.title}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </nav>
  );
}
