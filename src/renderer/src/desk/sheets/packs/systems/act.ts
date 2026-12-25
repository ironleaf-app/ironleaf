// What Systems does: the forms for a machine, a service, a runbook and a health note; logins linked from Locked, never
// written here; and what a check made, put back with one Undo.

import { MACHINE_KINDS, MACHINE_STATUSES, RUNBOOK_EVERY, SERVICE_KINDS, SERVICE_STATUSES } from '../../../../../../shared/life-records';
import type { SecretView } from '../../../../../../shared/secrets';
import { splitRowPath } from '../../../../../../shared/system-tables';
import type { SystemsModel } from '../../../../../../shared/systems';
import { plural } from '../../../../../../shared/words';
import * as A from '../../../../state/actions';
import { moduleChanged, openModule } from '../../../../state/modules';
import { showError, toast } from '../../../../state/store';
import { workCall, workDid } from '../../../../state/workModules';
import { openRecordForm, valueWords } from '../../../../views/modules/RecordForm';
import type { Conflict, Move } from '../pw/Lists';
import { wrote } from '../pw/parts';

export interface FoundGroup {
  machinePath: string;
  machineName: string;
  services: { name: string; kind: string; port: string }[];
  runbooks: { name: string; template: string; for: string }[];
}
export type SystemsView = SystemsModel & { folder: string; found?: FoundGroup[]; tablesClash?: string[]; conflicts?: (Conflict & { kind: string; path: string })[]; move?: Move };
export const openAt = (kind: 'machine' | 'service' | 'runbook' | 'run', rel: string) => openModule('systems', `${kind}:${encodeURIComponent(rel)}`);
export const set = (kind: string, path: string, field: string) => (value: string) => wrote(call('set-field', { kind, path, field, value }));
/** Its list, when it is only a line of one with no note of its own. */
export const listOf = (path: string) => splitRowPath(path)?.table;

export const call = <T,>(name: string, ...args: unknown[]) => workCall<T>('systems', name, ...args);
/** Something made that undoes together: every note and line from one press, back with one Undo. */
export async function didMake(job: Promise<{ words: string; created: string[] }>): Promise<void> {
  try {
    const r = await job;
    moduleChanged();
    toast(r.words, r.created.length ? { label: 'Undo', run: () => void workDid(call<{ words: string }>('undo-created', { paths: r.created }), (u) => u.words) } : undefined, r.created.length ? 9000 : 5000);
  } catch (err) {
    showError(err);
  }
}
const NEW_LOGIN = 'A new login';

/** A machine's login: one already in Locked, or a new one made there. It is never written in the note, and linking it
 *  checks the machine straight away when it has an address. */
export function addLoginFor(rel: string, name: string): void {
  void (async () => {
    const status = await window.nv.secrets.status().catch(() => null);
    if (!status?.unlocked) {
      toast(status?.exists ? 'Open Locked first: the login goes into the locked store.' : 'Set up Locked first.', { label: 'Locked', run: () => A.openLocked('secrets') });
      return;
    }
    const list = await window.nv.secrets.list().catch(() => []);
    openRecordForm({
      title: `Add a login for ${name}`,
      line: 'It is kept in Locked. The note holds only a link to it.',
      ok: 'Add its login',
      fields: [
        { key: 'login', label: 'Login', kind: 'choice', options: [...list.map((s) => s.name), NEW_LOGIN], value: list[0]?.name ?? NEW_LOGIN, required: true },
        { key: 'label', label: 'Call the new login', kind: 'text', placeholder: 'Admin login', show: (v) => valueWords(v, 'login') === NEW_LOGIN },
        { key: 'username', label: 'Username', kind: 'text', show: (v) => valueWords(v, 'login') === NEW_LOGIN },
        { key: 'value', label: 'Password or key', kind: 'secret', required: true, wide: true, hint: 'Goes straight into Locked.', show: (v) => valueWords(v, 'login') === NEW_LOGIN },
      ],
      submit: async (v) => {
        const choice = valueWords(v, 'login');
        if (choice === NEW_LOGIN) {
          const label = valueWords(v, 'label') || 'Admin login';
          const s = await window.nv.secrets.add({ name: `${name} ${label}`.slice(0, 80), kind: 'password', value: valueWords(v, 'value'), username: valueWords(v, 'username') || undefined, where: name });
          await workDid(call<string>('link-secret', rel, label, s.id));
          return;
        }
        const s = list.find((x) => x.name === choice);
        if (!s) throw new Error('Choose a login.');
        await workDid(call<string>('link-secret', rel, s.name, s.id));
      },
    });
  })();
}

export function newMachine(): void {
  void (async () => {
    const status = await window.nv.secrets.status().catch(() => null);
    const list = status?.unlocked ? await window.nv.secrets.list().catch(() => []) : [];
    openRecordForm({
      title: 'New machine',
      line: 'What runs on it is kept under it, and its login is kept in Locked.',
      ok: 'Add the machine',
      fields: [
        { key: 'name', label: 'Name', kind: 'text', required: true, wide: true, placeholder: 'Media box' },
        { key: 'kind', label: 'Kind', kind: 'choice', options: [...MACHINE_KINDS], value: 'Server' },
        { key: 'role', label: 'What it does', kind: 'text', placeholder: 'Media and backups' },
        { key: 'address', label: 'Address', kind: 'text', placeholder: '192.168.1.20 or nas.local' },
        { key: 'os', label: 'System', kind: 'text', placeholder: 'Debian 12' },
        { key: 'location', label: 'Where it is', kind: 'text', placeholder: 'Garage rack' },
              { key: 'login', label: 'Its login', kind: 'choice', options: ['Add it later', ...list.map((s) => s.name), ...(status?.unlocked ? [NEW_LOGIN] : [])], value: 'Add it later', hint: status?.unlocked ? 'With its address and login, it is checked straight away.' : 'Locked is shut, so add its login afterwards from its page.' },
        { key: 'label', label: 'Call the new login', kind: 'text', placeholder: 'Admin login', show: (v) => valueWords(v, 'login') === NEW_LOGIN },
        { key: 'username', label: 'Username', kind: 'text', show: (v) => valueWords(v, 'login') === NEW_LOGIN },
        { key: 'value', label: 'Password or key', kind: 'secret', required: true, wide: true, hint: 'Goes straight into Locked.', show: (v) => valueWords(v, 'login') === NEW_LOGIN },
      ],
      submit: async (v) => {
        const name = valueWords(v, 'name');
        const rel = await call<string>('add-machine', Object.fromEntries(['name', 'kind', 'role', 'address', 'os', 'location'].map((k) => [k, valueWords(v, k)])));
        const choice = valueWords(v, 'login');
        if (choice && choice !== 'Add it later') {
          await workDid((async () => {
            if (choice === NEW_LOGIN) {
              const label = valueWords(v, 'label') || 'Admin login';
              const s = await window.nv.secrets.add({ name: `${name} ${label}`.slice(0, 80), kind: 'password', value: valueWords(v, 'value'), username: valueWords(v, 'username') || undefined, where: name });
              return call<string>('link-secret', rel, label, s.id);
            }
            const s = list.find((x) => x.name === choice);
            if (!s) throw new Error('Choose a login.');
            return call<string>('link-secret', rel, s.name, s.id);
          })(), undefined, { label: 'Open', run: () => openAt('machine', rel) });
          return;
        }
        await workDid(Promise.resolve(rel), `Added ${name}.`, { label: 'Open', run: () => openAt('machine', rel) });
      },
    });
  })();
}

export function newService(m: SystemsView | null, prefill: { runs_on?: string } = {}): void {
  openRecordForm({
    title: 'New service',
    line: 'Something that runs on a machine: a web app, a database, backups.',
    ok: 'Add the service',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true, wide: true, placeholder: 'Photo library' },
      { key: 'kind', label: 'Kind', kind: 'choice', options: [...SERVICE_KINDS], value: 'Web app' },
      { key: 'runs_on', label: 'Runs on', kind: 'choice', options: ['', ...(m?.machines.map((x) => x.name) ?? [])], value: prefill.runs_on ?? '' },
      { key: 'url', label: 'Address', kind: 'text', placeholder: 'http://media.local:2342' },
      { key: 'port', label: 'Port', kind: 'text', placeholder: '2342' },
      { key: 'depends_on', label: 'Depends on', kind: 'text', placeholder: 'Database, Reverse proxy', hint: 'Other services it needs, separated by commas.' },
    ],
    submit: async (v) => {
      const rel = await call<string>('add-service', Object.fromEntries(['name', 'kind', 'runs_on', 'url', 'port', 'depends_on'].map((k) => [k, valueWords(v, k)])));
      await workDid(Promise.resolve(rel), `Added ${valueWords(v, 'name')}.`, { label: 'Open', run: () => openAt('service', rel) });
    },
  });
}

export function newRunbook(m: SystemsView | null, prefill: { for?: string } = {}): void {
  openRecordForm({
    title: 'New runbook',
    line: 'The steps of a job you do now and then, so it goes the same way each time.',
    ok: 'Add the runbook',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true, wide: true, placeholder: 'Update the NAS' },
      { key: 'for', label: 'For', kind: 'choice', options: ['', ...(m ? [...m.machines.map((x) => x.name), ...m.services.map((x) => x.name)] : [])], value: prefill.for ?? '', own: true },
      { key: 'every', label: 'How often', kind: 'choice', options: [...RUNBOOK_EVERY], value: 'On demand' },
      { key: 'steps', label: 'Steps', kind: 'text', wide: true, placeholder: 'Back up the config; Install updates; Restart; Check the shares', hint: 'Separate them with ;, or add them on its page one by one.' },
    ],
    submit: async (v) => {
      const rel = await call<string>('add-runbook', { name: valueWords(v, 'name'), for: valueWords(v, 'for'), every: valueWords(v, 'every'), steps: valueWords(v, 'steps').split(/\s*;\s*/).filter(Boolean) });
      await workDid(Promise.resolve(rel), `Added the runbook ${valueWords(v, 'name')}.`, { label: 'Open', run: () => openAt('runbook', rel) });
    },
  });
}

export function healthForm(rel: string, name: string, kind: 'machine' | 'service', status: string): void {
  openRecordForm({
    title: `Health note for ${name}`,
    line: 'The day is today unless you change it.',
    ok: 'Add the note',
    fields: [
      { key: 'status', label: 'Status now', kind: 'segment', options: kind === 'machine' ? [...MACHINE_STATUSES].filter((s) => s !== 'Retired') : [...SERVICE_STATUSES], value: status },
      { key: 'date', label: 'Day', kind: 'date' },
      { key: 'note', label: 'What you saw', kind: 'text', wide: true, required: true, placeholder: 'Disk at 92%; cleared old logs' },
    ],
    submit: async (v) => {
      await workDid(call<string>('health-note', rel, { status: valueWords(v, 'status'), date: valueWords(v, 'date'), note: valueWords(v, 'note') }));
    },
  });
}

export async function moveToLocked(rel: string, name: string): Promise<void> {
  const found = await workDid(call<{ fp: string; name: string }[]>('findings', rel), '');
  if (!found?.length) return void toast(`Nothing in ${name} looks like a password any more.`);
  const status = await window.nv.secrets.status().catch(() => null);
  if (!status?.unlocked) {
    toast(status?.exists ? 'Open Locked first: the values go into the locked store.' : 'Set up Locked first.', { label: 'Locked', run: () => A.openLocked('secrets') });
    return;
  }
  await workDid(
    window.nv.scan.move(found.map((f) => ({ path: rel, fp: f.fp, name: f.name }))),
    (r) => `Moved ${plural(r.moved, 'password')} into Locked. ${name} holds only links to them now.`,
  );
}

/** A login that is already in Locked, linked to this record under a name of its own. */
export function linkLogin(rel: string, name: string, list: SecretView[]): void {
  openRecordForm({
    title: `Link a login to ${name}`,
    line: 'It stays in Locked. The note holds only a link to it.',
    ok: 'Link it',
    fields: [
      { key: 'secret', label: 'The login', kind: 'choice', options: list.map((s) => s.name), required: true },
      { key: 'label', label: 'Call it', kind: 'text', placeholder: 'Admin login' },
    ],
    submit: async (v) => {
      const s = list.find((x) => x.name === valueWords(v, 'secret'));
      if (!s) throw new Error('Choose a login.');
      await workDid(call<string>('link-secret', rel, valueWords(v, 'label') || s.name, s.id));
    },
  });
}

/** A new login, kept in Locked and linked here. */
export function keepLogin(rel: string, name: string, again: () => void): void {
  openRecordForm({
    title: `New login for ${name}`,
    line: 'Kept in Locked, where no assistant can read it. The note holds only a link to it.',
    ok: 'Keep it in Locked',
    fields: [
      { key: 'label', label: 'What it is', kind: 'text', required: true, placeholder: 'Admin login' },
      { key: 'username', label: 'Username', kind: 'text' },
      { key: 'value', label: 'Password or key', kind: 'secret', required: true, wide: true, hint: 'Goes straight into Locked.' },
    ],
    submit: async (v) => {
      const label = valueWords(v, 'label');
      const s = await window.nv.secrets.add({ name: `${name} ${label}`.slice(0, 80), kind: 'password', value: valueWords(v, 'value'), username: valueWords(v, 'username') || undefined, where: name });
      await workDid(call<string>('link-secret', rel, label, s.id));
      again();
    },
  });
}
