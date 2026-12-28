// Every block there is, each alive: yours, then the ones that came with Ironleaf. What is pressed here is written nowhere.

import { useMemo, useState } from 'react';
import type { BlockFound, BlockNote } from '../../../../../shared/block-note';
import { READY_NAMES, startsNow } from '../../../../../shared/blocks-ready/names';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { Btn, Find, None, Part, Tool } from '../../../desk/kit/parts';
import { showError } from '../../../state/store';
import { wordsOf } from '../box';
import { forgetBlocks } from '../known';
import { openBlock } from '../open';
import { putInANote } from '../put';
import { Describe } from './Describe';
import { LiveBlock } from './LiveBlock';

const wordsFor = (b: BlockFound) => `${b.name} ${b.about} ${READY_NAMES.find((r) => r.name === b.name)?.keywords ?? ''}`.toLowerCase();

function Piece({ block }: { block: BlockFound }) {
  const source = useMemo(() => startsNow((block.ready && READY_NAMES.find((r) => r.name === block.name)?.show) || block.starts, new Date()), [block]);
  const put = () => void putInANote(block);
  const let_ = () => void window.nv.make.allow(block.code, block.name).then(forgetBlocks, showError);
  const menu = (): MenuItem[] => [
    { label: 'Put it in a note', icon: 'file', run: put },
    { label: 'See inside', icon: 'code', run: () => openBlock(block) },
    ...(block.may ? [] : [{ label: 'Let it run', icon: 'play', run: let_ } satisfies MenuItem]),
  ];
  return (
    <article className="x-make-piece" onContextMenu={(e) => (e.preventDefault(), openMenu(e, menu()))}>
      <header>
        <div>
          <h3><button type="button" onClick={() => openBlock(block)}>{block.name}</button></h3>
          {block.about && <p>{block.about}</p>}
        </div>
        <Btn kind="quiet" onClick={put}>Put it in a note</Btn>
        <Tool icon="code" name="See inside" onClick={() => openBlock(block)} />
      </header>
      {block.may ? (
        <LiveBlock name={block.name} code={block.code} source={source} ready={block.ready} />
      ) : (
        <div className="x-make-block" data-state="waits">
          <div ref={(at) => at?.replaceChildren(wordsOf(source))} />
          <p className="x-make-say">
            {block.known ? 'This block has changed since it last ran on this PC.' : 'This block hasn’t run on this PC.'}
            <Btn kind="quiet" onClick={() => openBlock(block)}>See what it does</Btn>
            <Btn kind="quiet" onClick={let_}>Let it run</Btn>
          </p>
        </div>
      )}
    </article>
  );
}

export function Gallery({ mine, ready, onKeep }: { mine: BlockFound[]; ready: BlockFound[]; onKeep(name: string, note: BlockNote): void }) {
  const [find, setFind] = useState('');
  const has = find.toLowerCase().split(/\s+/).filter(Boolean);
  const fits = (b: BlockFound) => has.every((h) => wordsFor(b).includes(h));
  const [yours, theirs] = [mine.filter(fits), ready.filter(fits)];
  const pieces = (of: BlockFound[]) => <div className="x-make-pieces">{of.map((b) => <Piece key={b.path ?? b.name} block={b} />)}</div>;
  return (
    <>
      <Describe onKeep={onKeep} />
      {yours.length > 0 && <Part name="Yours" count={yours.length} acts={<Find value={find} onChange={setFind} placeholder="Find a block" />}>{pieces(yours)}</Part>}
      {theirs.length > 0 && <Part name="Ready to use" count={theirs.length} acts={!yours.length && <Find value={find} onChange={setFind} placeholder="Find a block" />}>{pieces(theirs)}</Part>}
      {!yours.length && !theirs.length && <None title="No block like that" act={<Btn onClick={() => setFind('')}>Show them all</Btn>}>Make it with New block.</None>}
    </>
  );
}
