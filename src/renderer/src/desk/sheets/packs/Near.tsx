// A pack's record beside a list it is in: the two days it runs between, drawn, then its facts, each changed there.

import { isFinished } from '../../../../../shared/finished';
import { daysApart } from '../../../../../shared/hub';
import { DEFAULT_REMIND, MODULE_TYPES, type ModuleField } from '../../../../../shared/module-records';
import { relationTargets } from '../../../../../shared/relation-links';
import { isoDay, todayDay } from '../../../../../shared/timeline';
import type { NoteMeta } from '../../../../../shared/types';
import { propWords } from '../../../../../shared/views';
import { linkName } from '../../../../../shared/work-text';
import { plural } from '../../../../../shared/words';
import { linkOf, siteOf } from '../../../lib/webLink';
import * as A from '../../../state/actions';
import { setProp } from '../../../state/savedViews';
import { moneyText } from '../../../views/workspace/recordParts';
import { type Tone, WholeLife } from '../../kit/figures';
import { type Fact, FactList, listed, shortDay, withUndo } from './ph';
import { askDay } from './pw/parts';

/** The first and last day of each kind that has two, and whether it is late once the last has gone. */
const RUNS: Record<string, readonly [from: string, to: string, late?: true]> = {
  'id-document': ['issued', 'expires', true],
  upkeep: ['last_done', 'next_due', true],
  contract: ['starts', 'ends', true],
  goal: ['started', 'by', true],
  'purchase-order': ['raised', 'delivery', true],
  quote: ['received', 'valid_until'],
  appliance: ['purchased', 'warranty'],
  device: ['purchased', 'warranty'],
  customer: ['since', 'renews'],
  campaign: ['starts', 'ends'],
  trip: ['starts', 'ends'],
};
const OVER = /^(cancelled|closed|delivered|ended|lapsed|left|lost|paused|received|renewed|replaced|retired|sold)/i;
const MONEY = /^(amount|balance|budget|cost|price|value)$/;
const DAY = /^\d{4}-\d\d-\d\d$/;

/** What the packs call a few of them. */
const WORDS: Record<string, string> = { as_of: 'As it stood on', vendor: 'Supplier', remind: 'First told' };
const called = (key: string) => WORDS[key] ?? propWords(key);

const said = (v: unknown): string => (Array.isArray(v) ? v.join(', ') : String(v ?? '')).trim();

export function NearRecord({ note }: { note: NoteMeta }) {
  const props = note.props ?? {};
  const type = said(props.type).toLowerCase();
  const kind = MODULE_TYPES.find((t) => t.id === type || t.aliases.includes(type));
  if (!kind) return null;
  const today = isoDay(todayDay());
  const save = async (field: string, value: string) => {
    const number = kind.fields.find((f) => f.key === field)?.kind === 'number' && value !== '' && Number.isFinite(Number(value));
    const words = DAY.test(value) ? shortDay(value, today) : value;
    await withUndo(note.path, async () => (await setProp(note.path, field, value === '' ? null : number ? Number(value) : value, { quiet: true }), ''), value ? `${called(field)} is ${words} now.` : `${called(field)} is taken out.`);
    return true;
  };
  const [from, to, late] = RUNS[kind.id] ?? [];
  const days = [from, to].filter((key): key is string => !!key && DAY.test(said(props[key])));
  const status = said(props.status);
  const left = days.length === 2 ? daysApart(today, said(props[to!])) : 0;
  const over = OVER.test(status) || isFinished(status);
  const told = (Number(props.remind) || DEFAULT_REMIND[kind.module] || 7) + (Number(props.notice_days) || 0);
  const tone: Tone = over ? 'none' : left < 0 ? (late ? 'bad' : 'none') : left <= told ? 'warn' : 'ok';
  const drawn = days.length === 2 && !(over && left < 0) ? days : [];
  const fact = ({ key, kind: as, options }: ModuleField): Fact | null => {
    const value = said(props[key]);
    if (!value || value === kind.name || drawn.includes(key)) return null;
    const own = { name: called(key), field: key, value };
    if (as === 'link' || as === 'links') return { ...own, shown: listed(relationTargets(props[key]).map(linkName)), go: (e) => void A.openLink(relationTargets(props[key])[0] ?? value, note.path, A.whereOf(e)) };
    const href = as === 'url' && linkOf(value);
    if (href) return { ...own, shown: siteOf(href), go: () => void window.open(href, '_blank') };
    if (key === 'remind' || key === 'notice_days') return { ...own, as: 'number', shown: `${plural(Number(value), 'day')} ${key === 'remind' ? 'before' : 'notice'}` };
    if (as === 'number') return { ...own, as: 'number', shown: MONEY.test(key) && Number.isFinite(Number(value)) ? moneyText(Number(value)).replace(/\.00$/, '') : value };
    return { ...own, as: as === 'date' ? 'day' : as === 'time' ? 'time' : 'words', shown: DAY.test(value) ? shortDay(value, today) : value, of: options, own: !!options };
  };
  return (
    <div className="pk-look">
      <p className="d-facts"><span>{kind.name}</span></p>
      {drawn.length > 0 && <WholeLife name={`${note.title}, ${called(from!).toLowerCase()} to ${called(to!).toLowerCase()}`} of={drawn.map((id) => ({ id, name: called(id), iso: said(props[id]) }))} today={today} tone={tone} onPick={(id) => askDay({ title: called(id), value: said(props[id]), save: (v) => save(id, v) })} />}
      <FactList of={kind.fields.map(fact)} save={save} />
    </div>
  );
}
