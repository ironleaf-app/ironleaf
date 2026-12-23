// Universal entity navigation router: opens any of the 15 canonical EntityRef kinds through one consistent path,
// honouring unified click/key modifiers (plain = current, Ctrl/Cmd = new tab, Alt = beside split, Shift = pop-out).

import type { EntityKind, EntityRef } from '../../../shared/entity-ref';
import { notebookTabPath } from '../../../shared/notebook';
import { pdfAnchor } from '../../../shared/pdf-highlights';
import { personTabPath } from '../../../shared/people';
import type { PopoutPlace } from '../../../shared/popout';
import type { IconName } from '../components/Icon';
import { whereOf } from '../lib/openRules';
import * as A from './actions';
import { openNotebook } from './notebook';
import { openPersonByName, openPersonPage } from './peek';
import * as W from './workspace';

export type EntityPlacement = W.Where | 'popout';

export interface EntityModifierEvent {
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}

export interface EntityNavIntent {
  where?: EntityPlacement;
  event?: EntityModifierEvent | null;
}

const KIND_LABELS: Record<EntityKind, string> = {
  note: 'Note',
  person: 'Person',
  client: 'Client',
  project: 'Project',
  meeting: 'Meeting',
  task: 'Task',
  canvas: 'Canvas',
  pdf: 'PDF',
  view: 'View',
  notebook: 'Notebook',
  tag: 'Tag',
  comment: 'Comment',
  file: 'File',
  'folder-file': 'File',
  day: 'Day',
};

const KIND_ICONS: Record<EntityKind, IconName> = {
  note: 'notes',
  person: 'person',
  client: 'briefcase',
  project: 'layers',
  meeting: 'calendar',
  task: 'task',
  canvas: 'canvas',
  pdf: 'pdf',
  view: 'views',
  notebook: 'book',
  tag: 'tag',
  comment: 'chat',
  file: 'file',
  'folder-file': 'folder',
  day: 'calendar',
};

/** Human-readable badge label for an EntityKind. */
export function entityKindLabel(kind: EntityKind): string {
  return KIND_LABELS[kind];
}

/** Line icon for an EntityKind. */
export function entityKindIcon(kind: EntityKind): IconName {
  return KIND_ICONS[kind];
}

/** Resolves where an entity should open from explicit placement or modifier keys. */
export function resolveEntityPlacement(intent?: EntityNavIntent): EntityPlacement {
  if (intent?.where) return intent.where;
  const ev = intent?.event;
  if (!ev) return 'current';
  if (ev.shiftKey) return 'popout';
  if (ev.altKey) return 'beside';
  return whereOf(ev);
}

/** Maps an EntityRef to a PopoutPlace when opening in a standalone window. */
export function popoutPlaceForEntity(ref: EntityRef): PopoutPlace | null {
  switch (ref.kind) {
    case 'note':
    case 'client':
    case 'project':
    case 'meeting':
    case 'task':
    case 'comment':
      return ref.path ? { type: 'note', path: ref.path } : null;
    case 'canvas':
      return ref.path ? { type: 'canvas', path: ref.path } : null;
    case 'pdf':
    case 'file':
      return ref.path ? { type: W.typeOf(ref.path), path: ref.path } : null;
    case 'view':
      return ref.path ? { type: 'view', path: ref.path } : null;
    case 'notebook':
      return { type: 'notebook', path: notebookTabPath(ref.folder ?? '') };
    case 'tag': {
      const name = (ref.tag ?? ref.title ?? '').replace(/^#+/, '').trim();
      return name ? { type: 'tag', path: `tag:${name}` } : null;
    }
    case 'person':
      if (ref.path) return { type: 'note', path: ref.path };
      if (ref.id) return { type: 'people', path: personTabPath(ref.id) };
      return null;
    case 'folder-file':
      return ref.path && ref.folderFile ? { type: 'project-file', path: `${ref.path}\n${ref.folderFile.replace(/\\/g, '/')}` } : null;
    case 'day':
      return { type: 'today' };
    default: {
      const exhaustive: never = ref.kind;
      return exhaustive;
    }
  }
}

export interface EntityNavDeps {
  openPath(path: string, options?: A.OpenOptions): void;
  openAtLine(path: string, line: number, where?: W.Where, navParams?: W.TabNavParams): void;
  openLink(target: string, from: string | undefined, where?: W.Where): void | Promise<void>;
  openPersonByName(name: string, where?: W.Where): void | Promise<void>;
  openPersonPage(id: string, where?: W.Where): void;
  openNotebook(folder: string, where?: W.Where): void;
  openTag(tag: string, where?: W.Where): void;
  openFolderFile(project: string, rel: string, where?: W.Where): void;
  openDay(iso: string, where?: W.Where): void;
  openToday(where?: W.Where): void;
  openPopout?: (place: PopoutPlace) => void | Promise<void>;
  now(): number;
}

function defaultDeps(): EntityNavDeps {
  const popoutOpen = typeof window !== 'undefined' ? window.nv?.popout?.open : undefined;
  return {
    openPath: A.openPath,
    openAtLine: A.openAtLine,
    openLink: A.openLink,
    openPersonByName,
    openPersonPage,
    openNotebook,
    openTag: A.openTag,
    openFolderFile: A.openFolderFile,
    openDay: A.openDay,
    openToday: A.openToday,
    openPopout: popoutOpen ? (place) => void popoutOpen(place) : undefined,
    now: () => Date.now(),
  };
}

/** Routes any EntityRef through injectable navigation dependencies (used by openEntity and unit tests). */
export function routeEntity(ref: EntityRef, intent: EntityNavIntent | undefined, deps: EntityNavDeps): void {
  const placement = resolveEntityPlacement(intent);
  if (placement === 'popout') {
    const place = popoutPlaceForEntity(ref);
    if (place && deps.openPopout) {
      void deps.openPopout(place);
      return;
    }
  }
  const where: W.Where = placement === 'popout' ? 'tab' : placement;

  switch (ref.kind) {
    case 'note':
    case 'client':
    case 'project':
    case 'meeting': {
      if (!ref.path) {
        if (ref.title) void deps.openLink(ref.title, undefined, where);
        return;
      }
      const heading = ref.heading ?? (ref.block ? `^${ref.block.replace(/^\^/, '')}` : undefined);
      const span = ref.line !== undefined && ref.endLine !== undefined ? Math.max(0, ref.endLine - ref.line) : undefined;
      const navParams: W.TabNavParams | undefined =
        ref.line !== undefined || ref.endLine !== undefined || heading
          ? {
              ...(ref.line !== undefined ? { line: ref.line } : {}),
              ...(ref.endLine !== undefined ? { endLine: ref.endLine } : {}),
              ...(heading ? { heading } : {}),
              nonce: deps.now(),
            }
          : undefined;
      if (ref.line !== undefined && !heading && ref.endLine === undefined) {
        deps.openAtLine(ref.path, ref.line, where);
        return;
      }
      deps.openPath(ref.path, {
        where,
        ...(ref.line !== undefined ? { line: ref.line } : {}),
        ...(span !== undefined ? { span } : {}),
        ...(heading ? { heading } : {}),
        ...(navParams ? { navParams } : {}),
        reuse: where === 'current',
      });
      return;
    }
    case 'task': {
      if (!ref.path) return;
      if (ref.line !== undefined) {
        deps.openAtLine(ref.path, ref.line, where);
      } else {
        deps.openPath(ref.path, { where, reuse: where === 'current' });
      }
      return;
    }
    case 'person': {
      if (ref.path) {
        deps.openPath(ref.path, {
          where,
          ...(ref.line !== undefined ? { line: ref.line } : {}),
          ...(ref.heading ? { heading: ref.heading } : {}),
          reuse: where === 'current',
        });
        return;
      }
      if (ref.id) {
        deps.openPersonPage(ref.id, where);
        return;
      }
      const name = (ref.name ?? ref.title ?? '').trim();
      if (name) void deps.openPersonByName(name, where);
      return;
    }
    case 'canvas': {
      if (!ref.path) return;
      const navParams: W.TabNavParams | undefined = ref.nodeId ? { nodeId: ref.nodeId, nonce: deps.now() } : undefined;
      deps.openPath(ref.path, {
        where,
        ...(ref.nodeId ? { card: ref.nodeId } : {}),
        ...(navParams ? { navParams } : {}),
        reuse: where === 'current',
      });
      return;
    }
    case 'comment': {
      if (!ref.path) return;
      const navParams: W.TabNavParams = {
        ...(ref.threadId ? { threadId: ref.threadId } : {}),
        ...(ref.line !== undefined ? { line: ref.line } : {}),
        nonce: deps.now(),
      };
      deps.openPath(ref.path, {
        where,
        ...(ref.line !== undefined ? { line: ref.line } : {}),
        navParams,
        reuse: where === 'current',
      });
      return;
    }
    case 'pdf': {
      if (!ref.path) return;
      const quote = ref.quote?.replace(/…$/, '');
      const heading = ref.page ? pdfAnchor(ref.page, undefined, quote) : ref.heading;
      const navParams: W.TabNavParams | undefined = heading ? { heading, nonce: deps.now() } : undefined;
      deps.openPath(ref.path, {
        where,
        ...(heading ? { heading } : {}),
        ...(navParams ? { navParams } : {}),
        reuse: where === 'current',
      });
      return;
    }
    case 'view': {
      if (!ref.path) return;
      deps.openPath(ref.path, {
        where,
        ...(ref.heading ? { heading: ref.heading } : {}),
        reuse: where === 'current',
      });
      return;
    }
    case 'notebook': {
      deps.openNotebook(ref.folder ?? '', where);
      return;
    }
    case 'tag': {
      const tag = (ref.tag ?? ref.title ?? '').replace(/^#+/, '').trim();
      if (tag) deps.openTag(tag, where);
      return;
    }
    case 'folder-file': {
      if (ref.path && ref.folderFile) {
        deps.openFolderFile(ref.path, ref.folderFile, where);
      } else if (ref.path) {
        deps.openPath(ref.path, { where });
      }
      return;
    }
    case 'file': {
      if (!ref.path) return;
      deps.openPath(ref.path, { where });
      return;
    }
    case 'day': {
      if (ref.date) deps.openDay(ref.date, where);
      else if (ref.path) deps.openPath(ref.path, { where });
      else deps.openToday(where);
      return;
    }
    default: {
      const exhaustive: never = ref.kind;
      return exhaustive;
    }
  }
}

/** Opens any canonical EntityRef using the active workspace router and modifier placement rules. */
export function openEntity(ref: EntityRef, intent?: EntityNavIntent): void {
  routeEntity(ref, intent, defaultDeps());
}
