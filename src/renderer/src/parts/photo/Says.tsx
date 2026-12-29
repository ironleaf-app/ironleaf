// Under a picture that is plainly a receipt, a label or a list of things to do: what it says, and one press to put it where
// it goes. A picture of anything else says nothing.

import { useCallback, useEffect, useState } from 'react';
import { photoKey } from '../../../../shared/noticed/find/photo';
import { isPrivatePath } from '../../../../shared/private';
import { Btn, Tool } from '../../desk/kit/parts';
import { showError, useApp } from '../../state/store';
import { useLifeTick } from '../../state/life';
import { offerOf, openPicture } from './open';

export function PhotoSays({ path }: { path: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const revision = useApp((s) => s.revision);
  const life = useLifeTick();
  const [offer, setOffer] = useState<Awaited<ReturnType<typeof offerOf>>>(null);
  const read = useCallback(() => {
    if (isPrivatePath(path)) return () => undefined;
    let live = true;
    void offerOf(path).then((o) => live && setOffer(o), () => live && setOffer(null));
    return () => void (live = false);
  }, [path]);
  useEffect(read, [read, revision, life]);
  // Its words may still be being read when it is first opened.
  useEffect(() => {
    let was = '';
    return window.nv.on.ocrStatus((s) => { const now = `${s.busy} ${s.withWords}`; if (now !== was) read(); was = now; });
  }, [read]);
  if (!offer || !canEdit) return null;
  return (
    <div className="n-bar x-below gf-under" role="status">
      <p>{offer.says}</p>
      <Btn onClick={() => openPicture(path, offer.of)}>{offer.press}</Btn>
      <Tool icon="close" name="Leave it as a picture" onClick={() => (setOffer(null), void window.nv.noticed.not(photoKey(path)).catch(showError))} />
    </div>
  );
}
