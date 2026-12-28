// Records as a view draws them (desk/sheets/view/book.ts): how each value reads, where it can be changed, what can be
// done to a record.

import { useMemo, type ReactNode } from 'react';
import { dayLabel, isoDay } from '../../../../shared/days';
import { plainText } from '../../../../shared/plain-text';
import { valueOf, type RecordRun, type RecordViewDef } from '../../../../shared/record-views';
import { formulaName, isFormulaKey, isRollupKey, rollupName } from '../../../../shared/views';
import { meetingTimeWords } from '../../../../shared/work-meetings';
import type { FieldValue, WsRecord } from '../../../../shared/workspace-records';
import { MeetingLink, PersonLink, ProjectLink } from '../../components/LinkParts';
import { visibleWho } from '../../components/plan/plan';
import { Meter, Tick } from '../../desk/kit/parts';
import { briefly } from '../../desk/kit/words';
import { NUMERIC, type Book, type Kind } from '../../desk/sheets/view/book';
import { nameOf, worked } from '../../desk/sheets/view/values';
import * as A from '../../state/actions';
import { computedKind, isComputedKey, recordColumnLabel } from './recordColumns';
import { draggedRecord, isDoneRecord, moneyText, startDrag, toneOf, type RecordCtx } from './recordParts';

/** It is a note or a file of its own, so it can be deleted where it is seen: a line inside a project (an action, a risk)
 *  and the project itself never are, or deleting a row could take a project with it. */
export const ownsNote = (r: WsRecord): boolean => !!r.path && r.path !== r.project;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const TONE = { ok: 'ok', next: 'ok', warn: 'warn', bad: 'bad', none: undefined } as const;
/** The kinds whose `date` is a day to meet. On the rest it is when something happened, or happens, and is never late. */
const TO_MEET = new Set<WsRecord['kind']>(['milestone', 'due-date', 'patch', 'release']);
const met = (r: WsRecord): boolean => isDoneRecord(r) || toneOf(r.fields.status, 'status') === 'ok' || /^patched\b/i.test(String(r.fields.status ?? ''));
const day = (iso: string) => dayLabel(new Date(`${iso.slice(0, 10)}T12:00:00`));
const computedOf = (run: RecordRun, r: WsRecord, key: string): unknown => (isFormulaKey(key) ? run.computed?.[r.id]?.[formulaName(key)] : isRollupKey(key) ? run.rolled?.[r.id]?.[rollupName(key)] : undefined);

export function useRecordBook(ctx: RecordCtx, def: RecordViewDef, run: RecordRun): Book<WsRecord> {
  return useMemo(() => {
    const kinds = new Map<string, Kind>(ctx.fields.map((f) => [f.key, f.type]));
    const kind = (col: string): Kind => {
      if (!kinds.has(col)) kinds.set(col, isComputedKey(col) ? computedKind(run.rows.slice(0, 40).map((r) => computedOf(run, r, col))) : 'text');
      return kinds.get(col)!;
    };
    const today = isoDay(new Date());
    const dated = def.layout === 'calendar' || def.layout === 'timeline' || def.fields.some((c) => kind(c) === 'date');
    const late = (r: WsRecord, col: string) => {
      const v = r.fields[col];
      return (col === 'due' || (col === 'date' && TO_MEET.has(r.kind))) && typeof v === 'string' && v < today && !met(r);
    };
    const who = (names: string, near?: boolean): ReactNode => {
      const all = names.split(/,\s*/).map((n) => visibleWho(n, ctx.me)).filter(Boolean);
      if (!all.length) return null;
      const shown = all.slice(0, near ? 2 : 3);
      return (
        <span className="rc-who" title={all.length > shown.length ? all.join(', ') : undefined}>
          {shown.map((n) => <PersonLink key={n} name={n} />)}
          {all.length > shown.length && <span>and {all.length - shown.length} more</span>}
        </span>
      );
    };

    const draw = (r: WsRecord, col: string, near?: boolean): ReactNode => {
      if (isComputedKey(col)) return worked(computedOf(run, r, col));
      const v = valueOf(r, col);
      if (v === null || v === '') return null;
      const words = plainText(String(v));
      if (col === 'time' && r.kind === 'meeting') return meetingTimeWords(String(v)) || null;
      if (col === 'project') return <ProjectLink path={r.project} name={String(v)} />;
      // A meeting's actions, decisions and questions name the meeting they came from.
      if (col === 'meeting' && r.path && /\.md$/i.test(r.path) && r.kind !== 'meeting') return <MeetingLink path={r.path}>{nameOf(words)}</MeetingLink>;
      // An open one says nothing about its state beside other values: only late, due and done do.
      if (near && col === 'status' && (r.kind === 'action' || r.kind === 'risk') && /^open$/i.test(words)) return null;
      if (col === 'progress' && typeof v === 'number') return <Meter done={v} of={100} say={`${v}%`} />;
      if (col === 'answered' && r.kind === 'question') return <span className="d-state" data-tone={v ? 'ok' : undefined}>{v ? 'Answered' : 'Open'}</span>;
      switch (kind(col)) {
        case 'bool':
          return v ? (near ? recordColumnLabel(col) : 'Yes') : near ? null : <span className="rc-none">No</span>;
        case 'date':
          return /^\d{4}-\d{2}-\d{2}/.test(words) ? <span className="d-when" data-tone={late(r, col) ? 'late' : undefined}>{day(words)}</span> : words;
        case 'status': {
          const tone = TONE[toneOf(v, col)];
          return tone || /status|stage|phase|health/.test(col) ? <span className="d-state" data-tone={tone} title={words.length > 48 ? words : undefined}>{cap(briefly(words, 48))}</span> : cap(words);
        }
        case 'person':
          return who(words, near);
        case 'number':
          return typeof v === 'number' ? v.toLocaleString('en-AU') : words;
        case 'money':
          return typeof v === 'number' ? moneyText(v) : words;
        default:
          return col === 'people' ? who(words, near) : words;
      }
    };

    const set = (r: WsRecord, col: string, next: string | boolean | null) => {
      const t = kind(col);
      const n = typeof next === 'string' && NUMERIC.has(t) ? Number(next.replace(/[^\d.-]/g, '')) : NaN;
      if (typeof next === 'string' && NUMERIC.has(t) && Number.isNaN(n)) return;
      const value: FieldValue = next === null ? '' : NUMERIC.has(t) ? n : next;
      if (col === 'title' && !value) return;
      void ctx.setField(r, col, value);
    };
    const bin = (these: WsRecord[]) => {
      if (!ctx.canEdit) return;
      if (ctx.removeRecord) these.forEach(ctx.removeRecord);
      else void A.trashPaths(these.filter(ownsNote).map((r) => r.path!));
    };
    return {
      nameKey: 'title',
      id: (r) => r.id,
      name: (r) => nameOf(r.title, dated),
      label: recordColumnLabel,
      kind,
      draw,
      words: (r, col) => {
        const v = valueOf(r, col);
        return v === null || v === undefined || v === false ? '' : v === true ? 'Yes' : String(v);
      },
      day: (r, col) => {
        const v = isComputedKey(col) ? computedOf(run, r, col) : r.fields[col];
        return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;
      },
      can: (r, col) => ctx.canEdit && !isComputedKey(col) && ctx.editable(r).includes(col),
      set,
      used: (col, r) => {
        if (kind(col) === 'person') return ctx.people;
        const usual = col === 'status' && r?.kind === 'action' ? ['Open', 'Done'] : col === 'status' && r?.kind === 'risk' ? ['Open', 'Closed'] : col === 'impact' ? ['High', 'Medium', 'Low'] : [];
        const seen = ctx.fields.find((f) => f.key === col)?.values ?? [];
        // Overdue and due today are worked out from the day; nobody sets them.
        return [...new Set([...usual, ...seen.map(cap)])].filter((v) => !(r?.kind === 'action' && col === 'status' && /^(overdue|due today)$/i.test(v)));
      },
      open: (r, e) => ctx.open(r, e),
      menu: (r) => [
        { label: 'Open', icon: 'sidebarRight', run: () => ctx.open(r) },
        ...(r.path ? [{ label: 'Open on its own sheet', icon: 'external' as const, run: () => A.openPath(r.path!) }] : []),
        ...(ownsNote(r) ? [{ separator: true as const }, { label: 'Delete', icon: 'trash' as const, danger: true, disabled: !ctx.canEdit, run: () => bin([r]) }] : []),
      ],
      owns: (r) => ctx.canEdit && ownsNote(r),
      bin,
      done: isDoneRecord,
      late,
      lead: (r) => r.kind === 'action' && <Tick on={r.fields.done === true} name={r.fields.done === true ? `Put “${r.title}” back` : `Tick off “${r.title}”`} disabled={!ctx.canEdit || !ctx.editable(r).includes('done')} onChange={(v) => void ctx.setField(r, 'done', v)} />,
      lift: startDrag,
      held: draggedRecord,
      onto: (held, r) => {
        const p = ctx.plan(held, { record: r });
        return p && { words: p.words, run: () => ctx.drop(held, { record: r }) };
      },
      money: moneyText,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, run, def.kinds]);
}
