// One paper on its own page: its life from first day to last, its facts, and the copies kept of it.

import { DOCUMENT_KINDS } from '../../../../../../shared/module-records';
import type { IdDocument } from '../../../../../../shared/id-documents';
import { farOff } from '../../../../../../shared/pack-dates';
import { plural } from '../../../../../../shared/words';
import { useApp } from '../../../../state/store';
import type { TabState } from '../../../../state/workspace';
import { documentNumber, keepFileWith, renewDocument } from '../../../../views/modules/recordActions';
import { WholeLife } from '../../../kit/figures';
import { Facts, PackSheet } from '../../../kit/pack';
import { Btn, Part } from '../../../kit/parts';
import { Files } from '../files';
import { askDay, Change, day } from '../pw/parts';
import { askTold, paperIs, paperMenu, renews, save, toldOn } from './tables';

export function PaperPage({ tab, d, today }: { tab: TabState; d: IdDocument; today: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const cv = d.kind === 'CV';
  const change = (name: string, field: string, value: string | null, date = false) => <Change name={name} kind={date ? 'date' : 'text'} value={value ?? ''} shown={date && value ? day(value, today) : undefined} save={save(d, field)} />;
  const out = d.days !== null && d.days < 0;
  const told = toldOn(d);
  const life = d.issued && d.expires ? [
    { id: 'issued', name: 'Issued', iso: d.issued },
    ...(told && told > d.issued ? [{ id: 'told', name: told < today ? 'You were told' : 'You are told', iso: told }] : []),
    { id: 'expires', name: out ? 'Ran out' : 'Runs out', iso: d.expires },
  ] : [];
  return (
    <PackSheet
      tab={tab}
      record={{ title: d.name, from: 'overview', path: d.path }}
      lede={
        d.status === 'Renewed' ? 'It was renewed. This is the old copy, kept for reference.'
        : d.expires && d.days !== null ? <span className={out ? 'd-late' : undefined}>{out ? 'It ran out' : 'It runs out'} {life.length ? farOff(d.days) : `on ${day(d.expires, today)}, ${farOff(d.days)}`}.</span>
        : cv ? 'A version of your CV.' : 'It has no day it runs out.'
      }
      acts={canEdit && renews(d) && <Btn kind={d.status === 'Valid' ? undefined : 'main'} onClick={() => renewDocument(d)}>It has been renewed</Btn>}
      menu={() => paperMenu(d, canEdit).slice(renews(d) ? 1 : 0, -3)}
      top={life.length > 0 && <WholeLife name={`${d.name}, from the day it was issued to the day it runs out`} of={life} today={today} tone={paperIs(d)} onPick={canEdit ? (id) => (id === 'told' ? askTold(d) : askDay({ title: id === 'issued' ? 'Issued on' : 'Runs out on', value: (id === 'issued' ? d.issued : d.expires) ?? '', save: save(d, id) })) : undefined} />}
    >
      <div className="d-spread ps-two">
        <Part name="The paper">
          <Facts
            of={[
              ['Kind', <Change key="k" name="Kind" value={d.kind} of={DOCUMENT_KINDS} own save={save(d, 'doc_type')} />],
              ['Whose', change('Whose', 'holder', d.holder)],
              ['Issued by', change('Issued by', 'issuer', d.issuer)],
              [cv ? 'Written' : 'Issued on', change('Issued on', 'issued', d.issued, true)],
              cv ? ['Version', change('Version', 'version', d.version)] : ['Runs out', change('Runs out', 'expires', d.expires, true)],
              renews(d) && ['You are told', <Change key="r" name="Days before" kind="number" value={String(d.remind)} shown={`${plural(d.remind, 'day')} before`} save={save(d, 'remind')} />],
              !cv && ['Number', <button key="n" type="button" className="d-link" disabled={!canEdit && !d.secret} onClick={() => documentNumber(d)}>{d.secret ? 'Kept in Locked. Show it' : d.plainNumber ? <span className="d-late">Written in the note. Move it to Locked</span> : 'Keep it in Locked'}</button>],
            ]}
          />
        </Part>
        <Files of={d.files} keep={() => void keepFileWith(d.path, d.name)} none="A scan or a photo of it can be kept here." />
      </div>
    </PackSheet>
  );
}
