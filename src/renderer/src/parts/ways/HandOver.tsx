// A project handed to somebody else: the page they are given, drawn up from the notes, to read through before it is made.
// Any line can be left out; what is touchy is only ever in the person's own words.

import { Fragment, useState } from 'react';
import { plural } from '../../../../shared/words';
import { handOverNote, type HandOver, type Told } from '../../../../shared/project-ways/hand-over';
import { prompt } from '../../components/Dialogs';
import type { MenuItem } from '../../components/Menu';
import { Btn, Field, Pick, Slip, Switch, Tick, Word } from '../../desk/kit/parts';
import * as A from '../../state/actions';
import { loadNotes, showError, toast, useApp } from '../../state/store';
import type { SlipOf } from '../noticed/slips';

export function HandOverSlip({ with: given, onClose }: SlipOf) {
  const h = given as HandOver;
  const canEdit = useApp((s) => s.canEdit);
  const [to, setTo] = useState('');
  const [out, setOut] = useState<ReadonlySet<string>>(new Set());
  const [touchy, setTouchy] = useState('');
  const [owner, setOwner] = useState(true);
  const [busy, setBusy] = useState(false);
  const all = h.parts.flatMap((p) => p.of);
  const kept = all.filter((t) => !out.has(t.key)).length;
  const turn = (t: Told) => setOut((o) => { const n = new Set(o); if (!n.delete(t.key)) n.add(t.key); return n; });
  const go = (t: Told) => { onClose(); void (t.from.line === undefined ? A.openPath(t.from.path, { where: 'current' }) : A.openAtLine(t.from.path, t.from.line, 'current')); };
  const other = async () => { const name = await prompt('Who is it going to?', { value: to, ok: 'Use it' }); if (name?.trim()) setTo(name.trim().slice(0, 80)); };
  const people = (): MenuItem[] => [...h.people.slice(0, 14).map((name) => ({ label: name, checked: name === to, run: () => setTo(name) })), { separator: true }, { label: 'Somebody else', icon: 'person', run: () => void other() }];
  const gives = !!to && owner && to.toLowerCase() !== h.owner.toLowerCase();
  const make = async () => {
    setBusy(true);
    try {
      const n = handOverNote(h, { to, out, touchy, day: h.today });
      const path = await window.nv.files.create(A.folderOf(h.path), n.title, '.md', n.text);
      if (gives) await window.nv.projects.edit(h.path, { kind: 'set', field: 'owner', value: to });
      await loadNotes();
      onClose();
      A.openPath(path, { where: 'current' });
      const undo = async () => { if (gives) await window.nv.projects.undo(h.path); await window.nv.files.trash(path); await loadNotes(); toast('Taken back.'); };
      toast(`${gives ? `${h.name} is ${to}’s now, and the page is kept in it.` : `Kept in ${h.name}.`} Read it through before you send it.`, { label: 'Undo', run: () => void undo().catch(showError) });
    } catch (e) {
      showError(e);
      setBusy(false);
    }
  };
  const row = (t: Told) => (
    <li key={t.key} data-out={out.has(t.key) || undefined}>
      <Tick on={!out.has(t.key)} name={`${out.has(t.key) ? 'Put in' : 'Leave out'} ${t.lead ? `${t.lead}: ` : ''}${t.words}`} onChange={() => turn(t)} />
      <p>{t.lead && <b>{t.lead} </b>}{t.words}{t.from.path !== h.path && t.key !== `note ${t.from.path}` && <>{' '}<Word title={`Where ${t.from.title} says it`} onClick={() => go(t)}>{t.from.title}</Word></>}</p>
    </li>
  );
  const mine = (
    <section key="touchy">
      <h3 className="d-sub">What is touchy</h3>
      <Field name="Only you know this, so nothing is written here for you">
        <textarea className="d-box" rows={3} maxLength={4000} value={touchy} placeholder="Who likes a call before an email. What somebody was promised. What not to bring up yet." onChange={(e) => setTouchy(e.target.value)} />
      </Field>
    </section>
  );
  // It stands with the people, before what was tried and decided.
  const after = h.parts.findLastIndex((p) => ['stands', 'next', 'who'].includes(p.id));
  return (
    <Slip wide name="Hand it over" onClose={onClose}>
      <div className="d-slip-in">
        <h2>Hand over {h.name}</h2>
        <p className="d-slip-say">What you know about it, on one page for whoever has it next. Every line is from its notes; take out what they don’t need.</p>
        <div className="x-ways-bar">
          <Pick name="Who is it going to?" menu={people}>{to || 'Who is it going to?'}</Pick>
          {to && to.toLowerCase() !== h.owner.toLowerCase() && <label className="x-hand-owner"><Switch on={owner} name={`Make ${to} its owner`} onChange={setOwner} /><span>Make {to} its owner</span></label>}
        </div>
        <div className="x-hand">
          {after < 0 && mine}
          {h.parts.map((p, i) => (
            <Fragment key={p.id}>
              <section>
                <h3 className="d-sub">{p.name}</h3>
                <ul>{p.of.map(row)}</ul>
                {p.more && <small>{p.more}</small>}
              </section>
              {i === after && mine}
            </Fragment>
          ))}
        </div>
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          <Btn kind="main" disabled={!canEdit || busy || !to || !(kept || touchy.trim())} title={to ? `Makes a note in ${h.name}. Nothing is sent` : 'Say who it is going to first'} onClick={() => void make()}>Make the page with {plural(kept, 'line')}</Btn>
        </div>
      </div>
    </Slip>
  );
}
