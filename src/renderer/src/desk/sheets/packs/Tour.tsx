// How a pack works, on a slip: what it keeps, how it fills itself, and what one of its records looks like.

import { moduleInfo, moduleOn } from '../../../../../shared/life-modules';
import { getWorkspace } from '../../../state/layout';
import { moduleOfTab, openModule, setModule, useModules } from '../../../state/modules';
import { activeTab } from '../../../state/workspace';
import { Ask } from '../places/Ask';

export function PackTour({ id, onClose }: { id: string; onClose(): void }) {
  const info = moduleInfo(id);
  const on = moduleOn(useModules(), id);
  if (!info) return null;
  const go = async () => {
    if (!on) await setModule(info.id, true);
    onClose();
    openModule(info.id);
  };
  const ok = !on ? `Switch on ${info.name}` : moduleOfTab(activeTab(getWorkspace())) !== info.id ? `Open ${info.name}` : undefined;
  return (
    <Ask title={`How ${info.name} works`} say={info.words} ok={ok} onGo={go} no="Got it" onClose={onClose}>
      <p className="d-said">{info.fills}</p>
      <div className="pk-card" aria-label="An example">
        <b>{info.example.title}</b>
        {info.example.lines.map((l) => <p key={l}>{l}</p>)}
      </div>
    </Ask>
  );
}
