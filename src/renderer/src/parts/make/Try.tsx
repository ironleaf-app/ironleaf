// The page New in 10: one block, alive, and beside it the few plain lines it keeps, changing as it is played with.

import { useState } from 'react';
import { readyBlock } from '../../../../shared/blocks-ready';
import { Btn, PickOne } from '../../desk/kit/parts';
import { CodeBox } from './page/CodeBox';
import { LiveBlock } from './page/LiveBlock';

const SCORE = readyBlock('Score')!;
const START = 'Nadia: 12\nRavi: 9\nPlay to: 21';

export function MakeTry() {
  const [source, setSource] = useState(START);
  const [part, setPart] = useState<'lines' | 'script'>('lines');
  return (
    <div className="x-make-try">
      <LiveBlock name="Score" code={SCORE} source={source} ready onSource={setSource} />
      <div>
        <div className="x-make-parts">
          <PickOne name="What to look at" value={part} onChange={setPart} of={[{ id: 'lines', label: 'In the note' }, { id: 'script', label: 'See inside' }]} />
          {source !== START && <Btn kind="quiet" onClick={() => setSource(START)}>Start again</Btn>}
        </div>
        {part === 'lines' ? <pre className="x-make-plain">{`\`\`\`block Score\n${source}\n\`\`\``}</pre> : <CodeBox kind="javascript" name="The script of Score" value={SCORE.js} readOnly />}
      </div>
    </div>
  );
}
