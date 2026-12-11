import { useNotices } from '../../panels/NoticeBell';
import { openAtLine } from '../../state/actions';
import { showError } from '../../state/store';
import { useTeams, peopleInSpace } from './TeamEntry';

export function TeamInbox() {
  useTeams();
  const notices = useNotices();
  const items = notices.items.filter((item) => (item.kind === 'team-task' || item.kind === 'team-mention') && item.note && peopleInSpace(item.note).some((person) => person.me));
  if (!items.length) return null;
  return <section className="biz-team-inbox" aria-label="From your team">
    <h2>From your team</h2>
    <ul>
      {items.map((item) => <li key={item.id}>
        <button className="button" type="button" onClick={() => {
          openAtLine(item.note!, item.line ?? 0);
          void window.nv.notices.read(item.id).catch(showError);
        }}>{item.title} <span>{item.body}</span>{!item.read && <span>Unread</span>}</button>
      </li>)}
    </ul>
  </section>;
}
