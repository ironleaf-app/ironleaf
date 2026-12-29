// A paper for each part of life: an area, or one project, can wear the colours of another look, so home and work are told
// apart before a word is read. Only the page wears it: the desk, the letters and the room around things stay the window's.
//
// An area keeps its choice with the areas (`look` in .neuralvault/areas.json), a project in its own note (`look: wash`).
// A project's own comes before its area's. A look this PC doesn't have changes nothing.

import { cleanLook, projectDirs } from './areas';
import { lookColours, type LookParts } from './looks';
import { isProjectProps } from './project-file';

/** What the page wears: every colour of the look but the desk's own, and never the shadows the page throws on the desk. */
export function pageColours(parts: LookParts, dark: boolean): Record<string, string> {
  return Object.fromEntries(Object.entries(lookColours(parts, dark)).filter(([name]) => !/^--(desk|lift|grain)/.test(name)));
}

interface Noted { path: string; props?: Record<string, unknown> }
export interface PaperOwner { path: string; dir: string | null; look: string }

/** The projects that have a paper of their own, each with the folder that is its alone. */
export function ownedPapers(notes: readonly Noted[]): PaperOwner[] {
  const own = notes.flatMap((n) => {
    const look = isProjectProps(n.props) ? cleanLook(n.props?.look) : undefined;
    return look ? [{ path: n.path, look }] : [];
  });
  if (!own.length) return [];
  const dirs = projectDirs(notes);
  return own.map((o) => ({ ...o, dir: dirs.get(o.path) ?? null })).toSorted((a, b) => (b.dir?.length ?? 0) - (a.dir?.length ?? 0) || a.path.localeCompare(b.path));
}

/** The look a note or file is on: its project's, or its area's. */
export function lookAt(path: string, owners: readonly PaperOwner[], area: { look?: string } | undefined): string | undefined {
  const low = path.toLowerCase();
  return (owners.find((o) => o.path.toLowerCase() === low) ?? owners.find((o) => o.dir && low.startsWith(`${o.dir.toLowerCase()}/`)))?.look ?? cleanLook(area?.look);
}
