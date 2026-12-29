// The colours of every paper in use, put on the page once, and the slip one is chosen from: each drawn as this window
// with that page in it, so it is chosen by sight.

import { useLayoutEffect } from 'react';
import { pageColours } from '../../../../shared/life-paper';
import { LOOKS, SHELVES, partsOf, type Look } from '../../../../shared/looks';
import { Slip } from '../../desk/kit/parts';
import { Small } from '../../desk/sheets/look/Small';
import { wornAgain } from '../../lib/wear';
import { useDark, useLook } from '../../desk/sheets/look/worn';
import { choosePaper, donePaper, lookOfPart, partName, putOnPaper, useChoosing, useWornPapers } from './worn';

const rules = new CSSStyleSheet();

/** Drawn once, by the desk. */
export function Papers() {
  const looks = useWornPapers();
  const dark = useDark();
  useLayoutEffect(() => {
    if (!document.adoptedStyleSheets.includes(rules)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, rules];
    rules.replaceSync(looks.map((l) => `.d-sheet[data-paper="${l.id}"] { ${Object.entries(pageColours(l.parts, dark)).map(([n, v]) => `${n}: ${v};`).join(' ')} }`).join('\n'));
    wornAgain();
  }, [looks, dark]);
  const of = useChoosing();
  return of ? <Choose key={of.is === 'area' ? of.id : of.path} of={of} /> : null;
}

function Choose({ of }: { of: Parameters<typeof choosePaper>[0] }) {
  const { looks, ...now } = useLook();
  const dark = useDark();
  const on = lookOfPart(of);
  const mine = partsOf({ look: now.look, lookChanges: now.lookChanges, looks });
  const pick = (id: string | undefined) => (donePaper(), putOnPaper(of, id));
  const card = (l: Look) => (
    <div key={l.id} className="lk-look">
      <button type="button" role="radio" aria-checked={l.id === on} onClick={() => pick(l.id)}>
        <Small parts={mine} page={l.parts} dark={dark} />
        <b>{l.name}</b>
      </button>
    </div>
  );
  const name = partName(of);
  return (
    <Slip wide onClose={donePaper} name={`A paper for ${name}`}>
      <div className="d-slip-in h-papers">
        <h2>A paper for {name}</h2>
        <p className="d-slip-say">{of.is === 'area' ? 'Every page in it' : 'Its page, and every note in its folder'} wears the colours you choose. The desk around it stays as it is.</p>
        <div className="lk-looks" role="radiogroup" aria-label={`A paper for ${name}`}>
          <div className="lk-look">
            <button type="button" role="radio" aria-checked={!on} onClick={() => pick(undefined)}>
              <Small parts={mine} dark={dark} />
              <b>Like the rest of the window</b>
            </button>
          </div>
          {looks.map(card)}
          {SHELVES.flatMap((s) => LOOKS.filter((l) => (l.shelf ?? 'paper') === s.id)).map(card)}
        </div>
      </div>
    </Slip>
  );
}
