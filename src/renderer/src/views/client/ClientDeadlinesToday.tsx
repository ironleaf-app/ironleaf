// SPDX-License-Identifier: AGPL-3.0-or-later
// Client deadlines on Today (4.0 client practice kit): every client's deadlines from their settings in the next
// fortnight, and any in the last week, for a practice that keeps Client pages. Nothing at all without clients.

import { useMemo, useState } from 'react';
import { CLIENT_TYPE, dayDue, deadlinesAcross } from '../../../../shared/client-practice';
import { Icon } from '../../components/Icon';
import * as A from '../../state/actions';
import { useClients, useClientNotes } from '../../state/clients';
import { openTypePage } from '../../state/noteTypes';
import { todayIso } from '../../state/starterTemplates';
import '../../styles/clients.css';

const SHOWN = 6;

export function ClientDeadlinesToday() {
  const notes = useClientNotes();
  if (!notes.length) return null;
  return <Deadlines />;
}

function Deadlines() {
  const clients = useClients();
  const today = todayIso();
  const [all, setAll] = useState(false);
  const due = useMemo(() => (clients ? deadlinesAcross(clients, today, 14) : []), [clients, today]);
  if (!due.length) return null;
  const shown = all ? due : due.slice(0, SHOWN);
  return (
    <section className="td-section rm-today" data-section="client-deadlines" aria-labelledby="td-h-client-deadlines">
      <header className="td-section-head">
        <h2 id="td-h-client-deadlines">
          Client deadlines
          <span className="td-count">{due.length}</span>
        </h2>
        <button type="button" className="td-section-link" onClick={() => openTypePage(CLIENT_TYPE)}>
          <Icon name="briefcase" size={13} /> Clients
        </button>
      </header>
      <ul className="rm-today-rows">
        {shown.map((d) => {
          const w = dayDue(d.date, today);
          return (
            <li key={`${d.path}:${d.id}`} className={`rm-today-row${d.date < today ? ' is-late' : ''}`}>
              <button type="button" className="rm-today-main" onClick={(e) => A.openPath(d.path, { where: A.whereOf(e) })}>
                <span className="rm-today-name">{d.client}</span>
                <span className="rm-today-sub">
                  {w.words} · {d.what}
                  {d.entity && d.entity !== d.client ? ` (${d.entity})` : ''}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {due.length > SHOWN && (
        <button type="button" className="td-more" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${due.length}`}
          <Icon name={all ? 'chevronDown' : 'chevron'} size={12} />
        </button>
      )}
    </section>
  );
}
