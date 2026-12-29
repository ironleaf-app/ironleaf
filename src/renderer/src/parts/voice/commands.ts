// How you write: what the line and the keys run.

import { docs } from '../../state/docs';
import type { Command } from '../../state/commands';
import { showError, toast } from '../../state/store';
import { changeNote } from '../before/on';
import { putMyWay } from './state';
import { openWay } from './Way';

async function putPage(path: string): Promise<void> {
  if (!(await window.nv.voice.get()).words.trim()) return openWay();
  const was = await docs.acquire(path);
  docs.release(path);
  toast('Putting this page your way…');
  const got = await putMyWay(was, path);
  if (!got) return;
  if (!got.put) return void toast('It reads the way you write already. Nothing was changed.');
  const did = await changeNote(path, (now) => (now === was ? got.text : null), 'Put your way. The facts are the same.');
  if (!did) toast('The page changed meanwhile, so it was left as it is.');
}
export const VOICE_COMMANDS: Command[] = [
  { id: 'put-my-way', name: 'Put this page my way', keywords: 'voice style tone sound like me rewrite how i write draft letter', icon: 'pencil', note: true, ai: true, run: ({ path }) => path && void putPage(path).catch(showError) },
  { id: 'how-you-write', name: 'How you write', keywords: 'voice style tone learn my letters settings', icon: 'pencil', ai: true, run: openWay },
];
