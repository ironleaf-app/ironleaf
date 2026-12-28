// What's new: one made-up note, as three kinds of document in the style that is pressed.

import { useState } from 'react';
import { kindOf } from '../../../../../shared/press';
import { Small } from './Drawn';
import { useFrom } from './from';
import { Styles } from './Styles';

export function DesignTry() {
  const [style, setStyle] = useState('blueprint');
  const from = useFrom(undefined);
  return (
    <div className="dn-try">
      <div className="dn-try-pages">
        {['one-pager', 'dashboard', 'slides'].map((kind) => <figure key={kind}><Small from={from} recipe={{ kind, style }} /><figcaption>{kindOf(kind).name}</figcaption></figure>)}
      </div>
      <Styles value={style} accent={null} onChange={setStyle} />
    </div>
  );
}
