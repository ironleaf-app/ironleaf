// Notes published as a website, a question at a time: what goes in it, how it looks (with what stays out, and why), and
// where it goes: a folder, and one of the places on the web that are set up on this PC. A site is kept, so it can be
// published again or taken down.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { isProjectProps } from '../../../shared/project-file';
import type { SiteDef, SiteSource } from '../../../shared/site-publish';
import { plural } from '../../../shared/words';
import { Btn, Field, PickOne, Tool, Wait } from '../desk/kit/parts';
import { Ask } from '../desk/sheets/places/Ask';
import { called } from '../desk/sheets/places/parts';
import { some } from '../desk/sheets/today/say';
import { fuzzyFilter } from '../lib/fuzzy';
import * as A from '../state/actions';
import { docs } from '../state/docs';
import { getState, showError, toast, useApp } from '../state/store';
import { confirm } from './Dialogs';
import { pick, pickFile } from './Pickers';

type Kind = SiteSource['kind'];
type Draft = Pick<SiteDef, 'name' | 'description' | 'source'>;
type Built = { included: { path: string; title: string }[]; excluded: { path: string; title: string; reason: string }[]; url: string; warnings: string[] };
type Host = Awaited<ReturnType<Window['nv']['site']['hosts']>>['hosts'][number];

const KINDS: { id: Kind; label: string }[] = [{ id: 'page', label: 'One note' }, { id: 'project', label: 'A project' }, { id: 'folder', label: 'A folder' }, { id: 'tag', label: 'A tag' }, { id: 'list', label: 'Some notes' }];
const NONE: Record<Kind, SiteSource> = { page: { kind: 'page', path: '' }, project: { kind: 'project', path: '' }, folder: { kind: 'folder', folder: '' }, tag: { kind: 'tag', tag: '' }, list: { kind: 'list', paths: [] } };
const chosen = (s: SiteSource) => (s.kind === 'list' ? s.paths.length > 0 : s.kind === 'folder' ? true : s.kind === 'tag' ? !!s.tag : !!s.path);
const sourceWords = (s: SiteSource) => (s.kind === 'folder' ? s.folder.replaceAll('/', ' / ') || 'All your notes' : s.kind === 'tag' ? s.tag && `#${s.tag}` : s.kind === 'list' ? '' : s.path && A.titleOf(s.path));
const nameFrom = (s: SiteSource) => (!chosen(s) ? '' : s.kind === 'list' ? called(A.titleOf(s.paths[0])) : s.kind === 'folder' ? s.folder.split('/').pop() || 'My notes' : s.kind === 'tag' ? s.tag : called(A.titleOf(s.path)));

/** What goes in, asked for by its kind. */
async function choose(s: SiteSource): Promise<SiteSource | null> {
  const { notes, folders } = getState();
  if (s.kind === 'folder') {
    const id = await pick({ placeholder: 'Which folder?', items: (q) => fuzzyFilter(['', ...folders], q, (f) => f || 'all your notes').map((f) => ({ id: `in:${f}`, label: f ? f.replaceAll('/', ' / ') : 'All your notes', icon: 'folder' })) });
    return id === null ? null : { kind: 'folder', folder: id.slice(3) };
  }
  if (s.kind === 'tag') {
    const tags = [...new Set(notes.flatMap((n) => n.tags ?? []))].sort((a, b) => a.localeCompare(b));
    const tag = await pick({ placeholder: 'Which tag?', items: (q) => fuzzyFilter(tags, q.trim().replace(/^#/, ''), (t) => t).map((t) => ({ id: t, label: t, icon: 'hash' })) });
    return tag === null ? null : { kind: 'tag', tag };
  }
  const paths = notes.filter((n) => n.path.endsWith('.md') && (s.kind !== 'project' || isProjectProps(n.props)) && !(s.kind === 'list' && s.paths.includes(n.path))).map((n) => n.path);
  const path = await pickFile(s.kind === 'project' ? 'Which project?' : 'Which note?', paths, A.titleOf);
  return !path ? null : s.kind === 'list' ? { kind: 'list', paths: [...s.paths, path] } : { kind: s.kind, path };
}

/** One of the places on the web: signed in to, then what it needs to know. */
function Place({ host, settings, set, onIn }: { host: Host; settings: Record<string, unknown>; set(k: string, v: string): void; onIn(): Promise<void> }) {
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [options, setOptions] = useState<Awaited<ReturnType<Window['nv']['site']['options']>> | null>(null);
  const text = (k: string) => (typeof settings[k] === 'string' ? (settings[k] as string) : '');
  const load = useCallback((account?: string) => void window.nv.site.options(host.id, account).then(setOptions, showError), [host.id]);
  useEffect(() => {
    if (host.connected !== false && (host.id === 'github' || host.id === 'ssh')) load(text('accountId') || undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once a place
  }, [host.id, host.connected]);
  const box = (k: string, name: string, more: { placeholder?: string; type?: string } = {}) => <Field name={name}><input className="d-box" value={text(k)} spellCheck={false} autoComplete="off" {...more} onChange={(e) => set(k, e.target.value)} /></Field>;
  const pickFrom = (k: string, name: string, of: { id: string; label: string }[], then?: (v: string) => void, none = 'Choose') => (
    <Field name={name}>
      <select className="d-box" value={text(k)} onChange={(e) => (set(k, e.target.value), then?.(e.target.value))}>
        <option value="">{none}</option>
        {of.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </Field>
  );
  if (host.connected === false)
    return (
      <>
        <p className="d-said">{host.help}</p>
        {host.keys.map((k) => <Field key={k.id} name={k.label}><input className="d-box" type={k.secret ? 'password' : 'text'} value={keys[k.id] ?? ''} spellCheck={false} autoComplete="off" onChange={(e) => setKeys((d) => ({ ...d, [k.id]: e.target.value }))} /></Field>)}
        {host.keys.length > 0 && <p><Btn onClick={() => void window.nv.site.connect(host.id, Object.fromEntries(host.keys.map((k) => [k.id, keys[k.id]?.trim() ?? '']))).then((r) => void (r.connected && onIn()), showError)}>Connect {host.name}</Btn></p>}
      </>
    );
  return (
    <>
      {box('name', 'Its name there')}
      {host.id === 'netlify' && box('password', 'A password to open it (paid Netlify plans)', { type: 'password' })}
      {host.id === 'github' && (
        <>
          {pickFrom('accountId', 'Account', (options?.accounts ?? []).map((a) => ({ id: a.id, label: `${a.label}${a.needsSignIn ? ' (sign in again)' : ''}` })), (v) => (set('repository', ''), load(v)))}
          {pickFrom('repository', 'Repository', (options?.repositories ?? []).map((r) => ({ id: r.fullName, label: `${r.fullName}${r.private ? ' (private)' : ''}` })))}
          {box('newRepository', 'Or a new one', { placeholder: 'my-site' })}
        </>
      )}
      {host.id === 'ssh' && (
        <>
          {pickFrom('computer', 'Computer', options?.computers ?? [])}
          {box('folder', 'Folder on it', { placeholder: '/var/www/my-site' })}
          {pickFrom('server', 'Web server', [{ id: 'nginx', label: 'Nginx' }, { id: 'apache', label: 'Apache' }, { id: 'caddy', label: 'Caddy' }], undefined, 'None yet')}
          {box('address', 'Its web address, when it has one', { placeholder: 'https://…' })}
        </>
      )}
    </>
  );
}

export function PublishDialog({ siteId, source: first, onClose }: { siteId?: string; source?: SiteSource; onClose(): void }) {
  const [step, setStep] = useState<'what' | 'look' | 'where' | 'done'>('what');
  const [site, setSite] = useState<SiteDef | null>(null);
  const [source, setSource] = useState<SiteSource>(first ?? NONE.page);
  /** Its name, until the person writes one, is the name of what goes in. */
  const [named, setNamed] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [built, setBuilt] = useState<{ of: Draft; is: Built } | null>(null);
  const [folder, setFolder] = useState('');
  const [hosts, setHosts] = useState<Host[] | null>(null);
  const [hostId, setHostId] = useState('');
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const [said, setSaid] = useState({ words: '', url: '' });
  useApp((s) => s.revision);

  const readHosts = useCallback(() => window.nv.site.hosts().then((h) => setHosts(h.available ? h.hosts : []), () => setHosts([])), []);
  useEffect(() => void readHosts(), [readHosts]);
  useEffect(() => {
    if (!siteId) return;
    window.nv.site.list().then((all) => {
      const s = all.find((x) => x.id === siteId);
      if (!s) return toast('That website isn’t kept any more.'), onClose();
      setSite(s);
      setNamed(s.name);
      setDescription(s.description);
      setSource(s.source);
      setFolder(s.folder);
      setHostId(s.host?.id ?? '');
      setSettings(s.host?.settings ?? {});
    }, showError);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, [siteId]);

  const name = named ?? nameFrom(source);
  const draft = useMemo<Draft>(() => ({ name: name.trim() || 'My notes', description: description.trim(), source }), [name, description, source]);
  const is = built?.of === draft ? built.is : null;
  const host = hosts?.find((h) => h.id === hostId);
  const live = !!site?.publishedAt;

  const look = async () => {
    await docs.settle();
    const found = await window.nv.site.resolve(draft);
    if (!found.included.length) throw new Error(found.excluded.length ? `Nothing here can be published. ${found.excluded[0].reason}` : 'There is nothing in it yet.');
    setBuilt({ of: draft, is: await window.nv.site.preview(draft) });
    setStep('look');
  };
  const publish = async () => {
    await docs.settle();
    const kept = await window.nv.site.save({ ...(site ? { id: site.id } : {}), ...draft, folder, accent: site?.accent ?? '', host: hostId ? { id: hostId, settings } : null });
    setSite(kept);
    const r = await window.nv.site.publish(kept.id);
    if (!r) return;
    setSite(r.site);
    setFolder(r.site.folder);
    setSaid({ words: r.words, url: r.host?.url ?? '' });
    setStep('done');
  };
  const takeDown = async () => {
    let r = await window.nv.site.unpublish(site!.id, false);
    if ('ask' in r) {
      if (!(await confirm(r.ask.title, { message: r.ask.text, ok: r.ask.confirm, danger: true }))) return;
      r = await window.nv.site.unpublish(site!.id, true);
    }
    if ('ask' in r) return;
    onClose();
    toast(r.words);
  };
  const again = (s: SiteSource) => void choose(s).then((next) => next && setSource(next));

  if (step === 'done')
    return (
      <Ask title={`“${draft.name}” is published`} say={said.words} more={<Btn onClick={() => void window.nv.site.open(site!.id).catch(showError)}>Open the one in the folder</Btn>} onClose={onClose}>
        {said.url && <p><button type="button" className="d-link" onClick={() => window.open(said.url, '_blank', 'noopener')}>{said.url}</button></p>}
      </Ask>
    );
  if (step === 'look' && is)
    return (
      <Ask wide className="sl-site" title="This is how it looks" say={`${some(is.included.length, 'page', 'pages', true)}. ${is.excluded.length ? `${some(is.excluded.length, 'stays', 'stay', true)} out.` : 'Nothing is left out.'}`} ok="Choose where it goes" onGo={() => setStep('where')} more={<Btn kind="quiet" onClick={() => setStep('what')}>Back</Btn>} onClose={onClose}>
        {is.excluded.length > 0 && (
          <details className="pl-more">
            <summary>What stays out</summary>
            <ul className="pl-names">{is.excluded.map((e) => <li key={e.path}>{e.title}<small>{e.reason}</small></li>)}</ul>
          </details>
        )}
        {is.warnings.map((w) => <p key={w} className="d-said">{w}</p>)}
        {/* Held apart, so its pages never reach the app; its links to the web still open outside. */}
        <iframe title="The website" src={is.url} sandbox="allow-scripts allow-popups" />
      </Ask>
    );
  if (step === 'where')
    return (
      <Ask title="Where does it go?" say={hosts?.length ? 'It is always written to a folder on this PC. It can go on the web as well.' : 'It is written to a folder on this PC, ready to put anywhere.'} ok={live ? 'Publish it again' : 'Publish it'} onGo={host?.connected === false ? undefined : publish} more={<><Btn kind="quiet" onClick={() => setStep('look')}>Back</Btn>{live && <Btn kind="danger" onClick={() => void takeDown().catch(showError)}>Take it down</Btn>}</>} onClose={onClose}>
        <p className="sl-chosen"><span><small>Folder</small>{folder || 'Asked when you publish'}</span><Btn onClick={() => void window.nv.site.pickFolder().then((f) => f && setFolder(f), showError)}>{folder ? 'Change' : 'Choose'}</Btn></p>
        {!hosts ? <Wait lines={2} name="Looking for places on the web" /> : hosts.length > 0 && (
          <div className="sl-ways" role="radiogroup" aria-label="On the web">
            {[{ id: '', name: 'Not on the web', free: 'The website stays in its folder.', connected: null, account: '' }, ...hosts].map((h) => (
              <label key={h.id}>
                <input type="radio" name="host" checked={hostId === h.id} onChange={() => (setHostId(h.id), setSettings(h.id ? { name: draft.name } : {}))} />
                <b>{h.name}</b>
                <span>{h.free}</span>
                {h.connected && <small>Connected{h.account ? ` as ${h.account}` : ''}</small>}
              </label>
            ))}
          </div>
        )}
        {host && <Place key={host.id} host={host} settings={settings} set={(k, v) => setSettings((s) => ({ ...s, [k]: v }))} onIn={readHosts} />}
      </Ask>
    );
  return (
    <Ask title={site ? `What goes on “${site.name}”?` : 'What goes on the website?'} say="Private notes, secrets and health never go on it. You see all of it before anything is published." ok="See how it looks" onGo={chosen(source) && (!siteId || site) ? look : undefined} onClose={onClose}>
      <PickOne<Kind> name="What goes in" of={KINDS} value={source.kind} onChange={(k) => (setSource(NONE[k]), k !== 'folder' && again(NONE[k]))} />
      {source.kind === 'list' ? (
        <>
          <ul className="pl-names">{source.paths.map((p) => <li key={p} className="sl-chosen"><span>{called(A.titleOf(p))}</span><Tool icon="close" size={14} name={`Take “${A.titleOf(p)}” out`} onClick={() => setSource({ kind: 'list', paths: source.paths.filter((x) => x !== p) })} /></li>)}</ul>
          <p><Btn onClick={() => again(source)}>Add a note</Btn></p>
        </>
      ) : <p className="sl-chosen"><span>{sourceWords(source) || 'Nothing chosen yet'}</span><Btn data-first={chosen(source) ? undefined : ''} onClick={() => again(source)}>{sourceWords(source) ? 'Change' : 'Choose'}</Btn></p>}
      <Field name="Its name"><input className="d-box" value={name} maxLength={80} spellCheck={false} placeholder="My notes" onChange={(e) => setNamed(e.target.value)} /></Field>
      <Field name="A line about it" help="Under the name, on the first page."><input className="d-box" value={description} maxLength={300} spellCheck onChange={(e) => setDescription(e.target.value)} /></Field>
      {source.kind === 'list' && source.paths.length > 0 && <p className="d-said">{plural(source.paths.length, 'note')} so far.</p>}
    </Ask>
  );
}
