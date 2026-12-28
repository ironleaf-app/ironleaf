// Packs: pages for a part of life or work, each on or off, with its parts. Then plugins, the same way.

import { useEffect, useState } from 'react';
import { LIFE_MODULES, moduleOn, partOn, type LifeModule } from '../../../../../shared/life-modules';
import { keyWordsFor } from '../../../../../shared/key-protection';
import { moduleById, moduleFolder, type ModuleOffer } from '../../../../../shared/module-records';
import { PLUGIN_GALLERY } from '../../../../../shared/plugin-gallery';
import { pluginPermissionWords, type PluginView } from '../../../../../shared/plugins';
import { plural } from '../../../../../shared/words';
import { confirm } from '../../../components/Dialogs';
import { useAreas } from '../../../state/areas';
import { openModule, setModule, useModules } from '../../../state/modules';
import { ensurePlugins, refreshPlugins, usePlugins } from '../../../state/plugins';
import { showError, useApp } from '../../../state/store';
import { Btn, Part, Switch } from '../../kit/parts';
import { Setting, useAct } from './parts';
import { useAi } from '../../../state/ai';

function Pack({ m, offer, onPutAway }: { m: LifeModule; offer?: ModuleOffer; onPutAway(): void }) {
  const ai = useAi();
  const switches = useModules();
  const canEdit = useApp((s) => s.canEdit);
  const areas = useAreas()?.areas ?? null;
  const on = moduleOn(switches, m.id);
  const flip = (next: boolean, part?: string) => void setModule(m.id, next, part).catch(showError);
  return (
    <Setting
      name={m.name}
      say={<>{m.words}{!on && offer && <> <b>{offer.why}</b> <button type="button" className="d-link" onClick={onPutAway}>Don’t suggest it</button></>}</>}
      below={m.parts.length > 0 && (
        <details className="set-parts">
          <summary>{plural(m.parts.length, 'part')}</summary>
          {m.parts.map((p) => (
            <Setting key={p.id} name={p.name} say={p.words}>
              <Switch on={partOn(switches, m.id, p.id)} name={p.name} disabled={!on || !canEdit} onChange={(next) => flip(next, p.id)} />
            </Setting>
          ))}
          <p className="d-said">{moduleById(m.id) && `Kept in ${moduleFolder(m.id, areas)}. `}{keyWordsFor(ai ? m.kept : m.kept.replace(/ Never sent to an assistant unless .*$/, ' Never sent anywhere.'), window.nv.window.platform)}</p>
        </details>
      )}
    >
      {on && <Btn kind="quiet" onClick={() => openModule(m.id)}>Open</Btn>}
      <Switch on={on} name={m.name} disabled={!canEdit} onChange={(next) => flip(next)} />
    </Setting>
  );
}

function Plugins() {
  const list = usePlugins();
  const canEdit = useApp((s) => s.canEdit);
  const [busy, act] = useAct();
  useEffect(() => {
    void ensurePlugins();
    return window.nv.on.vaultOpened(() => void ensurePlugins());
  }, []);
  const wants = (of: PluginView['permissions']) => (of.length ? of.map(pluginPermissionWords).join('; ') : 'nothing of yours');
  const run = (work: () => Promise<unknown>, done?: string) =>
    void act(async () => {
      try {
        await work();
      } finally {
        await refreshPlugins();
      }
    }, done);
  // A plugin runs only once the person has seen what it wants; one that has changed asks again.
  const flip = async (p: PluginView, on: boolean) => {
    if (on && !p.allowed && !(await confirm(`Allow ${p.name}?`, { message: `${p.description} It wants: ${wants(p.permissions)}. Private notes and Secrets stay out of its reach.`, ok: `Allow ${p.name}` }))) return;
    run(async () => {
      if (on && !p.allowed) await window.nv.plugins.allow(p.id);
      await window.nv.plugins.set(p.id, on);
    });
  };
  const remove = async (p: PluginView) => {
    if (await confirm(`Remove ${p.name}?`, { message: 'Its folder goes to Recently deleted, and what it added goes away.', ok: 'Remove', danger: true })) run(() => window.nv.plugins.remove(p.id), `${p.name} was removed. Its folder is in Recently deleted.`);
  };
  const have = new Set(list?.map((p) => p.id));
  return (
    <>
      <Setting name="Plugins" say="Small add-ons, each with a command of its own. Off until you switch them on.">
        <Btn onClick={() => void window.nv.plugins.openFolder().catch(showError)}>Open their folder</Btn>
      </Setting>
      {list?.map((p) => (
        <Setting key={p.id} name={p.name} say={p.error || `${p.description} It can reach ${wants(p.permissions)}.`}>
          <Btn kind="quiet" disabled={busy} onClick={() => void remove(p)}>Remove</Btn>
          <Switch on={p.on} name={p.name} disabled={busy || !!p.error} onChange={(on) => void flip(p, on)} />
        </Setting>
      ))}
      <details className="set-more" data-setting="Plugins to add">
        <summary>{plural(PLUGIN_GALLERY.filter((p) => !have.has(p.id)).length, 'more plugin')} to add</summary>
        <div>
          {PLUGIN_GALLERY.filter((p) => !have.has(p.id)).map((p) => (
            <Setting key={p.id} name={p.name} say={`${p.summary} ${p.manifest.permissions.includes('write-notes') ? 'Reads and changes notes, with Undo.' : 'Only reads notes.'}`}>
              <Btn disabled={!canEdit || busy} onClick={() => run(() => window.nv.pluginGallery.install(p.id), `${p.name} is added and on.`)}>Add</Btn>
            </Setting>
          ))}
        </div>
      </details>
    </>
  );
}

export function Packs() {
  const switches = useModules();
  const revision = useApp((s) => s.revision);
  const vault = useApp((s) => s.vault?.path);
  const canEdit = useApp((s) => s.canEdit);
  const [offers, setOffers] = useState<ModuleOffer[]>([]);
  const [busy, act] = useAct();
  // The packs these notes would use, though they are off: each says why until it is switched on or put away.
  useEffect(() => {
    let live = true;
    void window.nv.life.inbox
      .list()
      .then((r) => r.items.map((i) => i.words), () => [] as string[])
      .then((inbox) => window.nv.recmod.offers(inbox))
      .then((list) => live && setOffers(list), () => undefined);
    return () => {
      live = false;
    };
  }, [revision, vault, switches]);
  const putAway = (id: string) => void window.nv.recmod.setOptions(id, { dismissed: true }).then(() => setOffers((o) => o.filter((x) => x.module !== id)), showError);
  const wanted = LIFE_MODULES.filter((m) => !moduleOn(switches, m.id) && offers.some((o) => o.module === m.id));
  const list = (on: boolean) => LIFE_MODULES.filter((m) => moduleOn(switches, m.id) === on).map((m) => <Pack key={m.id} m={m} offer={offers.find((o) => o.module === m.id)} onPutAway={() => putAway(m.id)} />);
  const isOn = list(true);
  return (
    <>
      <p className="d-said set-managed" data-setting="Packs">Pages for a part of life or work. A switch here is for these notes on every PC. A pack you switch off goes from view, and what it holds is kept.</p>
      {canEdit && wanted.length > 1 && (
        <Setting name={`Your notes already use ${wanted.length} of these`} say={`${wanted.map((m) => m.name).join(', ')}.`}>
          <Btn kind="main" disabled={busy} onClick={() => void act(async () => { for (const m of wanted) await setModule(m.id, true); }, 'They’re on.')}>Turn on all {wanted.length}</Btn>
        </Setting>
      )}
      {isOn.length > 0 && <Part name="On">{isOn}</Part>}
      {isOn.length < LIFE_MODULES.length && <Part name="Off">{list(false)}</Part>}
      <Part name="Plugins"><Plugins /></Part>
    </>
  );
}
