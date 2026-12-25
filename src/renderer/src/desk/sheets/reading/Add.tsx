// A page to read later, or a site whose every new post comes to the list.

import { useState } from 'react';
import type { ReadingItem } from '../../../../../shared/feeds';
import { plural } from '../../../../../shared/words';
import { toast } from '../../../state/store';
import { Field, PickOne } from '../../kit/parts';
import { Ask } from '../places/Ask';

export function Add({ onClose, onDone }: { onClose(): void; onDone(item?: ReadingItem): void }) {
  const [url, setUrl] = useState('');
  const [how, setHow] = useState<'page' | 'site'>('page');
  const go = async () => {
    const at = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    if (!URL.canParse(at) || !new URL(at).hostname.includes('.')) throw new Error('That isn’t a web address. Copy all of it from the top of your browser.');
    if (how === 'page') return onDone(await window.nv.reading.addLink(at));
    const r = await window.nv.reading.follow(at);
    toast(`You follow ${r.title} now. ${plural(r.added, 'new post')} came in.`);
    onDone();
  };
  return (
    <Ask title="What do you want to read?" ok={how === 'page' ? 'Read it later' : 'Follow the site'} onGo={url.trim() ? go : undefined} onClose={onClose}>
      <Field name="Its address"><input className="d-box" inputMode="url" value={url} placeholder="https://" onChange={(e) => setUrl(e.target.value)} /></Field>
      <PickOne<'page' | 'site'> name="What comes here" value={how} onChange={setHow} of={[{ id: 'page', label: 'This page' }, { id: 'site', label: 'Every new post on the site' }]} />
    </Ask>
  );
}
