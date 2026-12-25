// What switched-on plugins have to say today, each under its own name.

import * as A from '../../../state/actions';
import { usePluginCards } from '../../../state/plugins';
import { Part, Row, Rows } from '../../kit/parts';

export function Plugins() {
  const cards = usePluginCards() ?? [];
  return (
    <>
      {cards.filter((c) => c.failed || c.lines.length || c.rows?.length).map((c) => (
        <Part key={`${c.pluginId}:${c.cardId}`} name={c.title || c.pluginName}>
          {c.failed ? (
            <p className="d-said">{c.pluginName} couldn’t show this just now. <button type="button" className="d-link" onClick={() => A.openSettings('packs')}>See your plugins</button></p>
          ) : (
            <>
              {c.subtitle && <p className="d-said">{c.subtitle}</p>}
              <Rows name={c.title || c.pluginName}>
                {c.lines.map((line, i) => <Row key={`l${i}`} name={line} />)}
                {c.rows?.map((r, i) => <Row key={`r${i}`} name={r.label} facts={r.badge ? <span>{r.badge}</span> : undefined} aside={r.value} onOpen={r.path ? (e) => A.openPath(r.path!, { where: A.whereOf(e) }) : undefined} />)}
              </Rows>
            </>
          )}
        </Part>
      ))}
    </>
  );
}
