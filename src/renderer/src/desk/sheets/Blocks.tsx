// Blocks of your own: every one there is, alive, or one of them with its code beside it.

import { useEffect, useState } from 'react';
import type { BlockFound, BlockNote } from '../../../../shared/block-note';
import { BLOCKS_FOLDER, blockOfPath } from '../../../../shared/block-note';
import { prompt } from '../../components/Dialogs';
import type { MenuItem } from '../../components/Menu';
import { onBlocks } from '../../parts/make/known';
import { blockPath, openBlock } from '../../parts/make/open';
import { Gallery } from '../../parts/make/page/Gallery';
import { OneBlock } from '../../parts/make/page/OneBlock';
import { STARTER } from '../../parts/make/page/starter';
import * as A from '../../state/actions';
import { showError, useApp } from '../../state/store';
import { Btn, None, SheetPage, Wait } from '../kit/parts';
import type { SheetProps } from '../sheet';

async function make(name: string, note: BlockNote): Promise<void> {
  try {
    const path = await window.nv.make.save(null, name, note);
    openBlock({ path, name: A.titleOf(path) });
  } catch (e) {
    showError(e);
  }
}
export async function newBlock(note: BlockNote = STARTER, called = ''): Promise<void> {
  const name = await prompt('A new block', { message: 'What is it called? Notes will ask for it by this name.', value: called, placeholder: 'Coffees', ok: 'Make it' });
  if (name?.trim()) await make(name.trim(), note);
}

export function BlocksSheet({ tab }: SheetProps) {
  const [all, setAll] = useState<{ mine: BlockFound[]; ready: BlockFound[] } | null>(null);
  const canEdit = useApp((s) => s.canEdit);
  useEffect(() => {
    let here = true;
    const look = () => void window.nv.make.all().then((a) => here && setAll(a), showError);
    look();
    const off = onBlocks(look);
    return () => ((here = false), off());
  }, []);
  useEffect(() => {
    if (tab.path !== 'new') return;
    openBlock(null);
    void newBlock();
  }, [tab.path]);

  const every = all ? [...all.mine, ...all.ready] : [];
  // One that came with Ironleaf becomes yours at the first change to it: the same page, whichever address it has by then.
  const one = tab.path ? (every.find((b) => blockPath(b) === tab.path) ?? every.find((b) => tab.path!.startsWith('ready:') ? b.path === `${BLOCKS_FOLDER}/${tab.path!.slice(6)}.md` : b.ready && !b.path && b.name === blockOfPath(tab.path!))) : undefined;
  // Not among them: it may have been made this moment, so they are asked for once more before it is said to be gone.
  const [gone, setGone] = useState('');
  const lost = !!all && !!tab.path && tab.path !== 'new' && !one;
  useEffect(() => {
    if (lost) void window.nv.make.all().then((a) => (setAll(a), setGone(tab.path!)), showError);
  }, [lost, tab.path]);
  const menu = (): MenuItem[] => [
    { label: 'Make a copy…', icon: 'copy', run: () => void newBlock({ about: one!.about, starts: one!.starts, ...one!.code }, `${one!.name} two`) },
    ...(one!.path ? [{ label: 'Open its note', icon: 'file', run: () => A.openPath(one!.path!, { where: 'beside' }) } satisfies MenuItem, { separator: true } as MenuItem, { label: 'Put it in the Bin', icon: 'trash', danger: true, run: () => void A.trashPath(one!.path!).then((gone) => gone && openBlock(null)) } satisfies MenuItem] : []),
  ];
  const fresh = canEdit && <Btn kind={one ? undefined : 'main'} onClick={() => void newBlock()}>New block</Btn>;
  if (tab.path && tab.path !== 'new' && all && (one || gone === tab.path)) {
    return (
      <SheetPage tab={tab} title={one?.name ?? 'Not here any more'} lede={one?.about} menu={one && menu} acts={<><Btn kind="quiet" onClick={() => openBlock(null)}>All blocks</Btn>{fresh}</>}>
        {one ? <OneBlock key={`${one.name}${one.may}`} block={one} onKept={(path) => openBlock({ path, name: one.name })} /> : <None title="That block isn’t in your notes any more">It may be in the Bin.</None>}
      </SheetPage>
    );
  }
  return (
    <SheetPage tab={tab} room="wide" title="Blocks of your own" lede="Small working things to stand in a note. Each is a plain note in your Blocks folder, runs sealed, and keeps what you do in it as a few readable lines." acts={fresh}>
      {all && !lost ? <Gallery {...all} onKeep={(name, note) => void make(name, note)} /> : <Wait />}
    </SheetPage>
  );
}
