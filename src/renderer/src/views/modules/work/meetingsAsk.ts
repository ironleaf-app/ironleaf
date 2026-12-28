// The Meetings room opened on one project's meetings (3.1 links, 9 Dec 2026): a project's Meetings tile asks, the
// room's list reads the ask once when it starts, or hears it when it is already open.

let projectAsk: string | null = null;

export function takeMeetingsProject(): string | null {
  const p = projectAsk;
  projectAsk = null;
  return p;
}

let fresh: { project?: string } | null = null;

/** A new meeting, asked for from somewhere else: the Meetings page opens with the form on it. */
export function askNewMeeting(project?: string): void {
  fresh = { project };
  window.dispatchEvent(new CustomEvent('nv-meetings-project'));
}

export function takeNewMeeting(): { project?: string } | null {
  const f = fresh;
  fresh = null;
  return f;
}
