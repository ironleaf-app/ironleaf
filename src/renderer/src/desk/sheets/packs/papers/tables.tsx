// The papers, each drawn from the day it was issued to the day it runs out, and the versions of a CV.

import type { IdDocument } from '../../../../../../shared/id-documents';
import { farOff } from '../../../../../../shared/pack-dates';
import { addToDay } from '../../../../../../shared/personal-records';
import { plural } from '../../../../../../shared/words';
import type { MenuItem } from '../../../../components/Menu';
import * as A from '../../../../state/actions';
import { showError, useApp } from '../../../../state/store';
import { keepFileWith, openDocument, renewDocument } from '../../../../views/modules/recordActions';
import { openRecordForm, valueWords } from '../../../../views/modules/RecordForm';
import { Life, LifeDays, lifeOver, type Tone } from '../../../kit/figures';
import { Btn } from '../../../kit/parts';
import { type Col, Ledger } from '../ledger';
import type { Kind } from '../narrow';
import { shortDay } from '../ph';
import { Change, State, wrote } from '../pw/parts';

export const save = (d: IdDocument, field: string) => (v: string) => wrote(window.nv.recmod.setField('document', d.path, field, v));
export const renews = (d: IdDocument) => !!d.expires && d.status !== 'Renewed';
/** The day it is first said that it runs out. */
export const toldOn = (d: IdDocument) => (renews(d) ? addToDay(d.expires!, { days: -d.remind }) : null);
/** How many days before it runs out it is first said. */
export const askTold = (d: IdDocument) => openRecordForm({ title: `Before ${d.name} runs out`, icon: 'calendar', ok: 'Keep it', fields: [{ key: 'days', label: 'Tell me this many days before', kind: 'number', value: String(d.remind) }], submit: async (v) => void (await save(d, 'remind')(valueWords(v, 'days'))) });
export const paperIs = (d: IdDocument): Tone => (d.status === 'Expired' ? 'bad' : d.status === 'Expires soon' ? 'warn' : d.status === 'Valid' ? 'ok' : 'none');

export const PAPERS: Kind<IdDocument>[] = [
  { id: 'out', label: 'run out', tone: 'late', is: (d) => d.status === 'Expired' },
  { id: 'soon', label: 'running out soon', tone: 'soon', is: (d) => d.status === 'Expires soon' },
  { id: 'good', label: 'good for now', is: (d) => d.status === 'Valid' },
  { id: 'ever', label: 'with no last day', is: (d) => d.status === 'No expiry' },
  { id: 'bare', label: 'with no copy kept', is: (d) => d.status !== 'Renewed' && !d.files.length },
  { id: 'old', label: 'renewed since', is: (d) => d.status === 'Renewed' },
];

export function paperMenu(d: IdDocument, canEdit: boolean): MenuItem[] {
  return [
    ...(renews(d) ? [{ label: 'It has been renewed', icon: 'check' as const, disabled: !canEdit, run: () => renewDocument(d) }] : []),
    { label: 'Keep a file with it', icon: 'paperclip', disabled: !canEdit, run: () => void keepFileWith(d.path, d.name) },
    { label: 'Open its note', icon: 'notes', run: () => A.openPath(d.path, { where: 'tab' }) },
    { separator: true },
    { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(d.path).catch(showError) },
  ];
}

const howFar = (d: IdDocument) => (d.status === 'Renewed' ? 'Renewed since' : !d.expires || d.days === null ? 'Doesn’t run out' : d.days < 0 ? `ran out ${farOff(d.days)}` : farOff(d.days));
/** How many files are kept with it, or the way to keep the first. */
const Kept = (canEdit: boolean): Col<IdDocument> => ({
  name: 'Copy kept',
  from: 'l',
  w: 'minmax(88px, max-content)',
  by: (d) => d.files.length,
  under: (d) => d.files.length > 0 && `${plural(d.files.length, 'file')} kept`,
  cell: (d) => (d.files.length ? plural(d.files.length, 'file') : canEdit && d.status !== 'Renewed' && <button type="button" className="ph-set" onClick={() => void keepFileWith(d.path, d.name)}><i>Add one</i></button>),
});

export function PaperTable({ of, today }: { of: readonly IdDocument[]; today: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const dated = of.filter((d) => d.expires);
  const over = lifeOver(dated.map((d) => ({ from: d.issued, to: d.expires })), today, 900, 1300);
  const due = canEdit && of.some((d) => d.status === 'Expired' || d.status === 'Expires soon');
  return (
    <Ledger
      name="Papers"
      first="Paper"
      of={of}
      id={(d) => d.path}
      title={(d) => d.name}
      say={(d) => (d.kind !== 'Other' && !d.name.toLowerCase().includes(d.kind.toLowerCase()) ? d.kind : undefined)}
      past={(d) => d.status === 'Renewed'}
      near={(d) => d.path}
      open={(d) => openDocument(d.path)}
      menu={(d) => paperMenu(d, canEdit)}
      cols={[
        { name: 'Whose', from: 'l', w: 'minmax(84px, .8fr)', by: (d) => d.holder, cell: (d) => <Change name="Whose" value={d.holder} save={save(d, 'holder')} /> },
        { name: 'Issued by', from: 'xl', w: 'minmax(96px, 1fr)', under: 'from', by: (d) => d.issuer, cell: (d) => <Change name="Issued by" value={d.issuer} save={save(d, 'issuer')} /> },
        ...(dated.length ? [{ name: 'From first day to last', head: <LifeDays today={today} over={over} />, from: 'm' as const, under: false as const, w: 'minmax(180px, 2fr)', cell: (d: IdDocument) => d.expires && <Life from={d.issued} to={d.expires} mark={toldOn(d)} today={today} over={over} tone={paperIs(d)} name={[d.issued && `Issued ${shortDay(d.issued, today)}`, `runs out ${shortDay(d.expires, today)}`, renews(d) && `you are told ${plural(d.remind, 'day')} before`].filter(Boolean).join(', ')} /> }] : []),
        { name: 'Runs out', w: 'minmax(108px, max-content)', by: (d) => d.expires, cell: (d) => <Change name="Runs out" kind="date" value={d.expires ?? ''} shown={shortDay(d.expires, today)} none="Add a day" save={save(d, 'expires')} /> },
        { name: 'How far off', w: 'minmax(112px, max-content)', by: (d) => (d.status === 'Renewed' ? null : (d.days ?? 99999)), cell: (d) => <State tone={paperIs(d)} words={howFar(d)} /> },
        Kept(canEdit),
        ...(due ? [{ name: 'Once it is done', head: <span />, from: 'm' as const, under: false as const, w: 'max-content', cell: (d: IdDocument) => (d.status === 'Expired' || d.status === 'Expires soon') && <Btn kind="quiet" onClick={() => renewDocument(d)}>Renewed</Btn> }] : []),
      ]}
    />
  );
}

export function CvTable({ of, today }: { of: readonly IdDocument[]; today: string }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="CV versions"
      first="Version"
      of={of}
      id={(d) => d.path}
      title={(d) => d.version || d.name}
      say={(d) => (d === of[0] && of.length > 1 ? 'The one in use' : undefined)}
      past={(d) => d !== of[0]}
      near={(d) => d.path}
      open={(d) => openDocument(d.path)}
      menu={(d) => paperMenu(d, canEdit)}
      cols={[
        { name: 'Written', w: 'minmax(120px, max-content)', by: (d) => d.issued, cell: (d) => <Change name="Written" kind="date" value={d.issued ?? ''} shown={shortDay(d.issued, today)} save={save(d, 'issued')} /> },
        { ...Kept(canEdit), from: undefined },
      ]}
    />
  );
}
