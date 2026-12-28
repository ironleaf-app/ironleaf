// Today's line for papers that have run out, or soon will.

import { joinNames } from '../../../../../../shared/words';
import { openModule, useModuleOn } from '../../../../state/modules';
import { useDocuments } from '../../../../state/recordModules';
import { openDocument } from '../../../../views/modules/recordActions';
import { cap, Line } from '../../today/Line';
import { many } from '../../today/say';

export function DocumentsLine() {
  const on = useModuleOn('documents');
  const { data: m } = useDocuments(on);
  if (!on || !m?.expiring.length) return null;
  const d = m.expiring[0];
  const out = m.expiring.filter((x) => x.status === 'Expired').length;
  if (m.expiring.length > 1) return <Line say={`${cap(many(m.expiring.length))} documents to renew.`} more={`${joinNames(m.expiring.slice(0, 4).map((x) => x.name))}.`} late={out ? `${out} run out` : undefined} open={() => openModule('documents')} />;
  return <Line say={out ? `${d.name} has run out.` : `${d.name} runs out ${d.days === 0 ? 'today' : d.days === 1 ? 'tomorrow' : `in ${d.days} days`}.`} open={() => openDocument(d.path)} />;
}
