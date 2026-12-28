// Notes made into websites: what is in each, where it goes and when it last went.

import { useEffect } from 'react';
import { describeSource, type SiteDef } from '../../../../../shared/site-publish';
import { confirmFolderUnpublish } from '../../../lib/siteUnpublish';
import { titleOf } from '../../../state/actions';
import { openModal } from '../../../state/modals';
import { showError, toast } from '../../../state/store';
import { Btn, Row, Rows } from '../../kit/parts';
import { Setting, useAct, useRead, when } from './parts';

export function Websites() {
  const api = window.nv.site;
  const [sites, setSites] = useRead(() => api.list());
  const [busy, act] = useAct();
  useEffect(() => window.nv.on.siteChanged(() => void api.list().then(setSites, showError)), []);
  const takeDown = async (s: SiteDef) => {
    // A folder's site is asked about here, a host's in the publish slip.
    if (!(await confirmFolderUnpublish(s.id, s.name))) return;
    const r = await api.unpublish(s.id, true);
    if ('ask' in r) openModal({ kind: 'publish', siteId: s.id });
    else toast(r.words);
  };
  const send = (s: SiteDef) => void act(async () => { const r = await api.publish(s.id); if (r) toast(r.words); });
  return (
    <Setting
      name="Your sites"
      say={sites?.length ? undefined : 'Chosen notes as a finished website, in a folder or on your own host.'}
      below={
        !!sites?.length && (
          <Rows name="Your sites">
            {sites.map((s) => (
              <Row
                key={s.id}
                name={s.name}
                say={describeSource(s.source, titleOf)}
                facts={<><span className="set-path">{s.host ? s.host.id : s.folder || 'No folder chosen yet'}</span><span>{s.publishedAt ? `Last sent ${when(s.publishedAt)}` : 'Not sent yet'}</span></>}
                onOpen={() => openModal({ kind: 'publish', siteId: s.id })}
                acts={<Btn kind="quiet" disabled={busy} onClick={() => send(s)}>{s.publishedAt ? 'Send again' : 'Send it'}</Btn>}
                menu={() => [
                  ...(s.publishedAt ? [{ label: 'Look at it', run: () => void api.open(s.id).catch(showError) }, { label: 'Take it down', run: () => void act(() => takeDown(s)) }] : []),
                  { label: 'Forget this site', run: () => void act(async () => toast((await api.remove(s.id)).words)) },
                ]}
              />
            ))}
          </Rows>
        )
      }
    >
      <Btn onClick={() => openModal({ kind: 'publish' })}>New site…</Btn>
    </Setting>
  );
}
