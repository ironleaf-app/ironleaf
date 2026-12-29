// What a picture says, beside the picture: a payment for Money, a label's facts for the page of the thing it is on, or a list
// to take apart. All of it is shown first and can be put right, and nothing is written until it is pressed.

import { useEffect, useState } from 'react';
import { isoDay } from '../../../../shared/days';
import { SPEND_CATEGORIES } from '../../../../shared/module-records';
import type { PhotoIn } from '../../../../shared/noticed/find/photo';
import { fullDay, money } from '../../../../shared/noticed/say';
import type { PictureFact, PictureIs, PictureSays } from '../../../../shared/photo/what';
import { openMenu } from '../../components/Menu';
import { chooseNote } from '../../components/FilesMove';
import { WithAi } from '../../desk/kit/doors';
import { Btn, Field, Pick, PickOne, Slip, Tool } from '../../desk/kit/parts';
import { saidTitle } from '../../desk/work/notes';
import { saidName } from '../../lib/fileNames';
import { fileUrl } from '../../lib/resolve';
import { lifeChanged } from '../../state/life';
import { useModuleOn } from '../../state/modules';
import { getState, showError, toast, useApp } from '../../state/store';
import type { SlipOf } from '../noticed/slips';
import { takeItApart } from '../heap/open';
import { listed, photoIn, pictureSays, type PhotoWith } from './open';

const NOTHING: PictureSays = { is: null, text: '', who: '', total: null, day: null, facts: [] };
const amountOf = (s: string): number => Number(s.replace(/[^\d.]/g, ''));

export function PhotoSlip({ with: given, onClose }: SlipOf) {
  const { path, says } = given as PhotoWith;
  const canEdit = useApp((s) => s.canEdit);
  const moneyOn = useModuleOn('finance');
  const name = saidName(path.split('/').pop()!);
  const [by, setBy] = useState<'pc' | 'ai' | 'none' | null>(says ? 'pc' : null);
  const [is, setIs] = useState<PictureIs>('list');
  const [who, setWho] = useState('');
  const [much, setMuch] = useState('');
  const [day, setDay] = useState('');
  const [under, setUnder] = useState('');
  const [picked, setPicked] = useState(false);
  const [twice, setTwice] = useState(false);
  const [facts, setFacts] = useState<PictureFact[]>([]);
  const [text, setText] = useState('');
  const [at, setAt] = useState<PhotoIn | null>(null);
  const [home, setHome] = useState<string | null>(null);
  const [sees, setSees] = useState(false);
  const [looking, setLooking] = useState(false);
  const [busy, setBusy] = useState(false);

  const lay = (s: PictureSays) => {
    setIs(s.is === 'receipt' && !moneyOn ? 'list' : s.is ?? 'list');
    setWho(s.who);
    setMuch(s.total ? s.total.toFixed(2) : '');
    setDay(s.day ?? '');
    setFacts(s.facts.length ? s.facts : [{ name: '', value: '' }]);
    setText(listed(s.text.split('\n')).replace(/^- /gm, ''));
    void photoIn(path, { ...s, is: s.facts.length ? 'label' : s.is }).then((p) => { setAt(p); setHome(p?.homes[0]?.path ?? null); }, () => undefined);
  };
  useEffect(() => {
    let live = true;
    if (says) lay(says);
    else void pictureSays(path).then((s) => { if (live) (setBy(s?.text ? 'pc' : 'none'), lay(s ?? NOTHING)); });
    void window.nv.photo.sees().then((ok) => live && setSees(ok), () => undefined);
    return () => { live = false; void window.nv.photo.stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  // What it would go under, as their other payments there do, and whether it is there already.
  const total = amountOf(much);
  useEffect(() => {
    if (is !== 'receipt' || !who.trim() || !(total > 0)) return;
    const t = setTimeout(() => void window.nv.recmod.receiptPreview(`${who}\nTotal $${total.toFixed(2)}\n${day}`).then((p) => { if (!picked) setUnder(p?.category ?? 'Other'); setTwice(!!day && !!p?.duplicate); }, () => undefined), 200);
    return () => clearTimeout(t);
  }, [is, who, total, day, picked]);

  const look = async () => {
    setLooking(true);
    try {
      const s = await window.nv.photo.look(path);
      lay(s);
      setPicked(false);
      setBy('ai');
    } catch (e) {
      showError(e);
    }
    setLooking(false);
  };

  const own = facts.filter((f) => f.name.trim() && f.value.trim());
  const ready = is === 'receipt' ? !!who.trim() && total > 0 && !!day && !twice : is === 'label' ? own.length > 0 : text.trim().length > 0;
  const put = async () => {
    if (is === 'list') {
      takeItApart({ text: listed(text.split('\n')), name, picture: path });
      return;
    }
    setBusy(true);
    try {
      if (is === 'receipt') {
        const r = await window.nv.recmod.receiptFile('', { path, inVault: true }, { merchant: who, total, date: day, category: under || 'Other', stays: at?.shown || !path.startsWith('Inbox/') });
        toast(`Put in Money: ${who.trim()}, ${money(total)}.${r.bill ? ` It looks like the ${r.bill.name} bill, which you can mark as paid there.` : ''}`, { label: 'Undo', run: () => void window.nv.recmod.undoReceipt(r.undo).then(() => (lifeChanged(), toast('Taken out of Money again.')), showError) }, 9000);
      } else {
        const r = await window.nv.head.put([], undefined, { ...(home ? { path: home } : { title: name }), picture: path, facts: own });
        toast(r.words, { label: 'Undo', run: () => void window.nv.head.undo(r.id).then(() => (lifeChanged(), toast('Taken out of your notes again.')), showError) }, 9000);
      }
      lifeChanged();
      onClose();
    } catch (e) {
      showError(e);
      setBusy(false);
    }
  };
  const title = (p: string) => saidTitle(getState().byPath.get(p)?.title ?? p.split('/').pop()!.replace(/\.md$/i, ''));

  return (
    <Slip wide name="What this picture says" className="gf-photo" onClose={onClose}>
      <div className="d-slip-in">
        <h2>What this picture says</h2>
        <p className="d-slip-say">{by === 'none' ? 'No words were found in it on this PC. Write down what it says yourself.' : `Read ${by === 'ai' ? 'by the AI you chose' : 'on this PC'}. Check it against the picture and put right what is wrong. Nothing is written until you press.`}</p>
        <div className="gf-photo-two">
          <img src={fileUrl(path)} alt={name} draggable={false} />
          <div>
            <PickOne<PictureIs> name="What it is" value={is} onChange={setIs} of={[...(moneyOn ? [{ id: 'receipt' as const, label: 'A receipt' }] : []), { id: 'label', label: 'A label' }, { id: 'list', label: 'Things to do' }]} />
            {is === 'receipt' ? (
              <>
                <Field name="Who was paid"><input className="d-box" value={who} spellCheck={false} onChange={(e) => setWho(e.target.value)} /></Field>
                <div className="gf-pair">
                  <Field name="How much"><input className="d-box" inputMode="decimal" value={much} onChange={(e) => setMuch(e.target.value)} /></Field>
                  <Field name="Which day"><input className="d-box" type="date" max={isoDay(new Date())} value={day} onChange={(e) => setDay(e.target.value)} /></Field>
                </div>
                <p className="gf-goes">Under <Pick name="Under" menu={() => SPEND_CATEGORIES.map((c) => ({ label: c, checked: c === under, run: () => (setUnder(c), setPicked(true)) }))}>{under || 'Other'}</Pick></p>
                {twice ? <p className="d-slip-say">This one is in Money already.</p> : !day && by !== null && <p className="d-slip-say">No day could be read on it.</p>}
              </>
            ) : is === 'label' ? (
              <>
                {facts.map((f, i) => (
                  <div key={i} className="gf-pair" data-fact>
                    <input className="d-box" value={f.name} placeholder="Serial number" aria-label="What it is called" onChange={(e) => setFacts(facts.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)))} />
                    <input className="d-box" value={f.value} placeholder="As printed" aria-label={f.name || 'What it says'} spellCheck={false} onChange={(e) => setFacts(facts.map((x, n) => (n === i ? { ...x, value: e.target.value } : x)))} />
                    <Tool icon="close" name={`Leave out ${f.name || 'this line'}`} onClick={() => setFacts(facts.filter((_, n) => n !== i))} />
                  </div>
                ))}
                <Btn kind="quiet" className="gf-rest" onClick={() => setFacts([...facts, { name: '', value: '' }])}>Another line</Btn>
                <p className="gf-goes">Goes on <button type="button" className="d-pick" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, [
                  ...(at?.homes ?? []).map((h) => ({ label: saidTitle(h.title), hint: h.why, checked: h.path === home, run: () => setHome(h.path) })),
                  { label: 'A page of its own, in the Inbox', checked: !home, run: () => setHome(null) },
                  { separator: true },
                  { label: 'Another page…', run: () => void chooseNote(path, 'Which page is about it?').then((p) => p && setHome(p)) },
                ])}>{home ? title(home) : 'a page of its own'}</button></p>
              </>
            ) : (
              <Field name="Its words, a line for each"><textarea className="d-box" value={text} onChange={(e) => setText(e.target.value)} /></Field>
            )}
          </div>
        </div>
        {is === 'receipt' && day && !twice && who.trim() && total > 0 && <p className="gf-will">{`A payment of ${money(total)} to ${who.trim()} on ${fullDay(day, isoDay(new Date()))}, with this picture as its receipt.`}</p>}
        <div className="d-slip-acts">
          {sees && <WithAi>{looking ? <><p role="status" className="gf-goes">Looking at it…</p><Btn kind="quiet" onClick={() => void window.nv.photo.stop()}>Stop</Btn></> : <Btn kind="quiet" title="The picture goes to the AI you chose, once" onClick={() => void look()}>{by === 'ai' ? 'Read it again with AI' : 'Read it with AI'}</Btn>}</WithAi>}
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          <Btn kind="main" disabled={busy || looking || !canEdit || !ready} onClick={() => void put()}>{is === 'receipt' ? 'Put it in Money' : is === 'label' ? 'Write it down' : 'Take it apart'}</Btn>
        </div>
      </div>
    </Slip>
  );
}
