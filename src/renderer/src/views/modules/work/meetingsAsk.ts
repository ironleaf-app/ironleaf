// The Meetings room opened on one project's meetings (3.1 links, 9 Dec 2026): a project's Meetings tile asks, the
// room's list reads the ask once when it starts, or hears it when it is already open.

let projectAsk: string | null = null;

export function askMeetingsProject(path: string): void {
  projectAsk = path;
  window.dispatchEvent(new CustomEvent('nv-meetings-project'));
}

export function takeMeetingsProject(): string | null {
  const p = projectAsk;
  projectAsk = null;
  return p;
}
