// Who else has a shared page open, what was changed on it last, and whether it has reached everyone: one quiet line.

import { useMemo } from 'react';
import { relativeWhen } from '../../../../../shared/biz-team-helpers';
import { peopleInSpace, useTeams } from '../../../components/teams/TeamEntry';
import { liveDocs, useLiveActivity, useLiveStatus, useRoomCursors } from '../../../state/biz-live';
import { Face } from '../team/Face';

const fold = (p: string) => p.replace(/\\/g, '/').toLocaleLowerCase('en-AU');
const list = (names: readonly string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** What keeps it from being in step with everyone, or nothing. */
const wrongWords = (s: ReturnType<typeof useLiveStatus>, shared: boolean): string => (s.accessRemoved ? 'No longer shared with you' : s.readOnly ? 'You can read this one' : shared && !s.connected ? 'Offline, it will catch up' : '');

/** Above a note's words. Pressing a name goes to where they are writing. */
export function Here({ path }: { path: string }) {
  const peers = useRoomCursors(path);
  const status = useLiveStatus(path);
  const { changes } = useLiveActivity();
  const teams = useTeams();
  const among = useMemo(() => peopleInSpace(path), [path, teams]); // eslint-disable-line react-hooks/exhaustive-deps
  const shared = among.length > 0 || status.hasRoom;
  if (!peers.length && !shared) return null;
  const at = fold(path);
  const space = teams?.vaults.find((v) => v.folder && at.startsWith(`${fold(v.folder)}/`))?.name;
  const last = changes.find((c) => !c.deleted && fold(c.path) === at);
  const by = last?.who && last.who !== 'Someone' ? last.who : '';
  const wrong = wrongWords(status, shared);
  return (
    <div className="n-here" role="group" aria-label="Who else is here">
      {peers.length ? (
        peers.map(({ id, name, head }) => (
          <button key={id} type="button" disabled={head === null} title={head === null ? undefined : `Go to where ${name} is writing`} onClick={() => liveDocs.jumpToPeer(path, id)}>
            <Face who={{ name }} among={among} here /> {name} is here
          </button>
        ))
      ) : (
        <span>Shared in {space ?? 'a team’s space'}{among.length > 1 && ` with ${among.length - 1 > 3 ? `${among.length - 1} others` : list(among.slice(0, 4).map((m) => m.name ?? m.email).filter(Boolean) as string[])}`}</span>
      )}
      {last && <span>{by ? `Changed by ${by} ` : 'Changed '}{relativeWhen(last.at).toLocaleLowerCase('en-AU')}</span>}
      <span role="status" data-tone={wrong ? 'soon' : undefined}>{wrong || (status.sending ? 'Saving for everyone' : 'Saved for everyone')}</span>
    </div>
  );
}

/** The same said beside a board's or a list's name: who is here, or why it isn't in step with them. */
export function HereNow({ path }: { path: string }) {
  const names = [...new Set(useRoomCursors(path).map((p) => p.name))];
  const status = useLiveStatus(path);
  const words = (status.hasRoom && wrongWords(status, true)) || (names.length > 3 ? `${names.length} others are here` : names.length ? `${list(names)} ${names.length === 1 ? 'is' : 'are'} here` : '');
  return words ? <span className="n-now" role="status">{words}</span> : null;
}
