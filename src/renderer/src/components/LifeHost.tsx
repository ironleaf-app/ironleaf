// The slips about areas, tags and people, one at a time over any page, and the vault's areas read again when a vault
// opens or the window comes back: another PC may have changed them.

import { useEffect } from 'react';
import { loadAreas } from '../state/areas';
import { closeLife, useLifeModal } from '../state/life';
import { useApp } from '../state/store';
import { Areas, MoveIntoAreas } from './life/Areas';
import { MakeCards, SamePeople } from './life/People';
import { Tags } from './life/Tags';

export function LifeHost() {
  const vault = useApp((s) => s.vault?.path ?? null);
  const modal = useLifeModal();
  useEffect(() => void loadAreas(true), [vault]);
  useEffect(() => {
    const again = () => void loadAreas(true);
    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, []);
  if (modal?.kind === 'migration') return <MoveIntoAreas onClose={closeLife} />;
  if (modal?.kind === 'areas') return <Areas onClose={closeLife} />;
  if (modal?.kind === 'tags') return <Tags onClose={closeLife} start={modal.tag} />;
  if (modal?.kind === 'make-cards') return <MakeCards onClose={closeLife} area={modal.area} />;
  if (modal?.kind === 'same-people') return <SamePeople onClose={closeLife} />;
  return null;
}
