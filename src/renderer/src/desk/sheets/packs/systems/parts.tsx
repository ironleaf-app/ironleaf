// The parts a machine's and a service's page share: its health log, its logins (kept in Locked, only linked here), and
// one of two versions chosen when it was changed on two PCs.

import { useEffect, useState } from 'react';
import { dueWords } from '../../../../../../shared/finance';
import type { SecretsStatus, SecretView } from '../../../../../../shared/secrets';
import type { Credential, HealthNote } from '../../../../../../shared/systems';
import { unlockedPhrase } from '../../../../../../shared/prefs';
import { plural } from '../../../../../../shared/words';
import { withStepUp } from '../../../../lib/step-up';
import * as A from '../../../../state/actions';
import { showError, toast, useApp, usePrefs } from '../../../../state/store';
import { workDid } from '../../../../state/workModules';
import { Btn, Part, Row, Rows } from '../../../kit/parts';
import { TwoVersions } from '../pw/Lists';
import { Ledger, State } from '../pw/parts';
import { call, healthForm, keepLogin, linkLogin, listOf, moveToLocked, type SystemsView } from './act';
import { serviceTone } from './tables';

export function HealthLog({ rel, name, kind, status, health, today }: { rel: string; name: string; kind: 'machine' | 'service'; status: string; health: HealthNote[]; today: string }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Part name="Health log" count={health.length || undefined} acts={canEdit && <Btn kind="quiet" onClick={() => healthForm(rel, name, kind, status)}>Note what you saw</Btn>}>
      {health.length ? (
        <Ledger
          name="Health log"
          first="What was seen"
          of={health.toSorted((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))}
          cap={8}
          id={(h) => String(h.row)}
          title={(h) => <span className="pw-said">{h.note}</span>}
          menu={(h) => [{ label: 'Take it out', icon: 'trash', danger: true, disabled: !canEdit, run: () => void workDid(call<string>('remove-health', rel, h.row, h.date)) }]}
          cols={[
            { name: 'Then', wide: true, cell: (h) => h.status && <State tone={serviceTone(h.status)} words={h.status} /> },
            { name: 'Day', cell: (h) => (h.date ? dueWords(h.date, today) : '') },
          ]}
        />
      ) : (
        <p className="d-said">Disk space, an update, an outage: what you see when you check it goes here.</p>
      )}
    </Part>
  );
}

export function Logins({ rel, name, credentials, plain }: { rel: string; name: string; credentials: Credential[]; plain: number }) {
  const canEdit = useApp((s) => s.canEdit);
  const prefs = usePrefs();
  const [status, setStatus] = useState<SecretsStatus | null>(null);
  const [list, setList] = useState<SecretView[]>([]);
  const [turn, setTurn] = useState(0);
  const again = () => setTurn((n) => n + 1);
  useEffect(() => {
    let live = true;
    void window.nv.secrets.status().then(async (s) => {
      const of = s.unlocked ? await window.nv.secrets.list().catch(() => []) : [];
      if (live) (setStatus(s), setList(of));
    }, () => live && setStatus(null));
    return () => void (live = false);
  }, [turn]);
  const open = !!status?.unlocked;
  const copy = (id: string) => void withStepUp(() => window.nv.secrets.copy(id)).then((r) => toast(`Copied. It clears from the clipboard in ${plural(r.seconds, 'second')}.`), showError);
  return (
    <Part name="Logins" count={credentials.length || undefined} acts={canEdit && open && <>{list.length > 0 && <Btn kind="quiet" onClick={() => linkLogin(rel, name, list)}>Link one</Btn>}<Btn kind="quiet" onClick={() => keepLogin(rel, name, again)}>New login</Btn></>}>
      {plain > 0 && <p className="d-said"><span className="d-late">{plain === 1 ? 'A password is' : `${plain} passwords are`} written in this note, where anyone reading it can see {plain === 1 ? 'it' : 'them'}.</span> {canEdit && <button type="button" className="d-link" onClick={() => void moveToLocked(rel, name).then(again)}>Move {plain === 1 ? 'it' : 'them'} to Locked</button>}</p>}
      {credentials.length > 0 && (
        <Rows name="Logins">
          {credentials.map((c) => {
            const kept = list.find((s) => s.id === c.id);
            return (
              <Row
                key={c.id}
                name={c.label}
                say={open && (kept ? [kept.username, kept.masked].filter(Boolean).join(', ') : 'Not found in Locked')}
                onOpen={() => (open ? void import('../../../../components/SecretLink').then((x) => x.showSecret(c.id)) : A.openLocked('secrets'))}
                acts={open && <Btn onClick={() => copy(c.id)}>Copy</Btn>}
                menu={() => [
                  { label: 'Copy it', icon: 'copy', disabled: !open, run: () => copy(c.id) },
                  { label: 'Open Locked', icon: 'key', run: () => A.openLocked('secrets') },
                  { separator: true },
                  { label: 'Take the link off', icon: 'trash', danger: true, disabled: !canEdit, run: () => void workDid(call<string>('unlink-secret', rel, c.id)) },
                ]}
              />
            );
          })}
        </Rows>
      )}
      {status && (
        <p className="d-said">
          {open ? <>Open on this PC {unlockedPhrase(prefs.secretsKeepUnlocked, prefs.privateLockMinutes)}. <button type="button" className="d-link" onClick={() => void window.nv.private.lock().then(again, again)}>Lock now</button></> : <>{credentials.length ? 'Locked on this PC. ' : 'A login is kept in Locked, never in the note. '}<button type="button" className="d-link" onClick={() => A.openLocked('secrets')}>{status.exists ? 'Unlock' : 'Set up Locked'}</button></>}
        </p>
      )}
    </Part>
  );
}

const LABELS: Record<string, Record<string, string>> = {
  machine: { kind: 'Kind', role: 'What it does', os: 'System', address: 'Address', location: 'Where it is', status: 'Status', checked: 'Last checked', logins: 'Logins', note: 'Its note' },
  service: { kind: 'Kind', runsOn: 'Runs on', url: 'Address', port: 'Port', status: 'Status', dependsOn: 'Needs', runbook: 'Runbook', checked: 'Last checked', logins: 'Logins', note: 'Its note' },
  runbook: { for: 'For', every: 'How often', lastRun: 'Last run', pattern: 'Pattern', note: 'Its note' },
};
/** Only a record that lives in a list can disagree. */
export function Versions({ m, kind, x }: { m: SystemsView; kind: 'machine' | 'service' | 'runbook'; x: { name: string; path: string; rowPath?: string } }) {
  const conflict = (listOf(x.path) || x.rowPath) && m.conflicts?.find((c) => c.kind === kind && c.name.toLowerCase() === x.name.toLowerCase());
  return conflict ? <TwoVersions conflict={conflict} labels={LABELS[kind]} keep={(keep) => call('resolve-conflict', { kind, name: conflict.name, keep })} /> : null;
}
