// A form, a box at a time in its own order: what the notes say to each and where that is written, to be put right before a
// filled copy is made. What isn't in the notes is empty, and what only the person can give says so. A PDF with no boxes of
// its own can't be written in, so its answers are a list to copy.

import { useEffect, useMemo, useRef, useState } from 'react';
import { leftWords, type FormBox } from '../../../../shared/form-fill/fields';
import type { FormAnswer, FormAsk } from '../../../../shared/noticed/find/form';
import { inWords, joinNames, plural } from '../../../../shared/noticed/say';
import { WithAi } from '../../desk/kit/doors';
import { Btn, Pick, Slip, Tool, Wait, Word } from '../../desk/kit/parts';
import { saidTitle } from '../../desk/work/notes';
import { openAtLine } from '../../state/actions';
import * as A from '../../state/actions';
import { getState, showError, toast, useApp } from '../../state/store';
import type { SlipOf } from '../noticed/slips';
import type { FormWith } from './open';
import { answersFor, askOf, filled, readForm, type FormRead } from './read';

type Asked = FormAsk & { box?: FormBox };

export function FormSlip({ with: given, onClose }: SlipOf) {
  const { path, read: had } = given as FormWith;
  const canEdit = useApp((s) => s.canEdit);
  const [read, setRead] = useState<FormRead | null>(had ?? null);
  const [said, setSaid] = useState<Record<string, FormAnswer>>({});
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [ready, setReady] = useState(false);
  const [looking, setLooking] = useState<'' | 'now' | 'done'>('');
  const [busy, setBusy] = useState(false);
  const top = useRef<HTMLHeadingElement>(null);

  const asked = useMemo((): Asked[] => (read ? (read.boxes.length ? read.boxes.filter((b) => !b.left).map((b) => ({ key: b.key, label: b.label, under: b.under, options: b.options, most: b.most, box: b })) : read.asks.map((label) => ({ key: label, label, under: '' }))) : []), [read]);
  useEffect(() => {
    let live = true;
    void (async () => {
      const got = had ?? (await readForm(path));
      const ask = got.boxes.length ? got.boxes.filter((b) => !b.left && !b.value) : got.asks.map((label) => ({ key: label, label, under: '' }));
      const answers = ask.length ? await answersFor(ask, got.about) : {};
      if (live) (setRead(got), setSaid(answers), setReady(true));
    })().catch((e) => { if (live) (showError(e), onClose()); });
    return () => { live = false; void window.nv.forms.stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  const valueOf = (a: Asked): string => typed[a.key] ?? (a.box?.value || said[a.key]?.value || '');
  const boxes = !!read?.boxes.length;
  const full = asked.filter((a) => valueOf(a).trim());
  const change = asked.filter((a) => a.box && valueOf(a) !== a.box.value);
  const empty = asked.filter((a) => !valueOf(a).trim() && !said[a.key]);
  const left = read ? leftWords(read.boxes, inWords, joinNames) : '';

  const look = async () => {
    setLooking('now');
    try {
      const more = await window.nv.forms.look(askOf(empty.map(({ box: _, ...a }) => a), read!.about));
      setSaid((s) => ({ ...s, ...Object.fromEntries(Object.entries(more).filter(([k]) => !s[k])) }));
      setLooking('done');
      if (!Object.keys(more).length) toast('Nothing in your notes answers the rest.');
    } catch (e) {
      showError(e);
      setLooking('');
    }
  };
  const save = async () => {
    setBusy(true);
    try {
      const to = await window.nv.forms.save(path, await filled(path, new Map(change.map((a) => [a.box!, valueOf(a).trim()]))));
      onClose();
      A.openPath(to, { where: 'tab' });
      toast('A filled copy is beside the form. Read it through before you sign it.', { label: 'Undo', run: () => void A.trashPath(to, { quiet: true, sure: true }).then(() => toast('The filled copy is gone.'), showError) }, 9000);
    } catch (e) {
      showError(e);
      setBusy(false);
    }
  };
  const copy = (words: string, did: string) => void navigator.clipboard.writeText(words).then(() => toast(did), showError);

  const say = !read || !ready ? '' : !asked.length ? 'It has no boxes to write in, and nothing on it reads as a question.'
    : `${full.length ? `${boxes ? 'Filled in' : 'Answered'} from your notes: ${full.length === asked.length ? 'all of it' : `${inWords(full.length)} of ${inWords(asked.length)}`}.` : 'Your notes don’t say any of it.'} ${boxes ? 'Read each one, and put right what is wrong. The form you were sent isn’t touched: a filled copy is made beside it.' : 'This PDF has no boxes of its own, so nothing can be written in it here. Copy each answer to where it goes.'}`;
  return (
    <Slip wide name="Fill it in from your notes" className="gf-form" onClose={onClose}>
      <div className="d-slip-in">
        <h2 ref={top}>{boxes || !ready ? 'Fill it in from your notes' : 'What it asks, and what your notes say'}</h2>
        {!ready ? <Wait name="Reading the form" /> : <p className="d-slip-say">{say}</p>}
        {ready && asked.length > 0 && (
          <ul className="gf-pieces" aria-label="What the form asks">
            {asked.map((a, i) => {
              const s = said[a.key];
              const mine = a.key in typed || !!a.box?.value;
              const head = a.under && a.under !== asked[i - 1]?.under ? a.under : '';
              return (
                <li key={a.key} data-form={boxes ? '' : 'flat'}>
                  {head && <h3>{head}</h3>}
                  <label>
                    <span>{a.label || 'A box with no name'}</span>
                    {a.options ? (
                      <Pick name={a.label || 'Choose one'} menu={() => [{ label: 'Leave it empty', checked: !valueOf(a), run: () => setTyped({ ...typed, [a.key]: '' }) }, { separator: true }, ...a.options!.map((o) => ({ label: o.says, checked: o.says === valueOf(a), run: () => setTyped({ ...typed, [a.key]: o.says }) }))]}>{valueOf(a) || 'Not chosen'}</Pick>
                    ) : (
                      <textarea rows={1} className="d-box" maxLength={a.most} value={valueOf(a)} aria-label={a.label || 'A box with no name'} spellCheck={false} onChange={(e) => setTyped({ ...typed, [a.key]: a.box?.long ? e.target.value : e.target.value.replace(/\n/g, ' ') })} />
                    )}
                    {!boxes && valueOf(a) && <Tool icon="copy" name={`Copy “${valueOf(a)}”`} onClick={(e) => (e.preventDefault(), copy(valueOf(a), 'Copied.'))} />}
                  </label>
                  <small>
                    {s?.value && !mine && s.from && <span>{s.from.path ? <>From <Word onClick={() => (onClose(), void openAtLine(s.from!.path, s.from!.line ?? 0, 'tab'))}>{saidTitle(getState().byPath.get(s.from.path)?.title ?? s.from.title)}</Word></> : `From ${s.from.title}`}</span>}
                    {!!s?.or.length && !mine && <span>Your notes say {inWords(s.or.length)} different things. <Pick name="Choose one" menu={() => s.or.map((o) => ({ label: o.value, hint: saidTitle(o.from.title), run: () => setTyped({ ...typed, [a.key]: o.value }) }))}>Choose one</Pick></span>}
                    {!valueOf(a) && !s && <span>Not in your notes</span>}
                  </small>
                </li>
              );
            })}
          </ul>
        )}
        {left && <p className="gf-goes">Left for you: {left}.</p>}
        <div className="d-slip-acts">
          {ready && empty.length > 0 && looking !== 'done' && <WithAi>{looking ? <><p role="status" className="gf-goes">Looking for the rest…</p><Btn kind="quiet" onClick={() => void window.nv.forms.stop()}>Stop</Btn></> : <Btn kind="quiet" title="It reads the few lines of your notes most like each question" onClick={() => void look()}>Look for the rest with AI</Btn>}</WithAi>}
          <span className="d-gap" />
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          {boxes ? <Btn kind="main" disabled={busy || !canEdit || !change.length} onClick={() => void save()}>{change.length ? `Make a copy with ${plural(change.length, 'answer')} in it` : 'Make a filled copy'}</Btn>
            : full.length > 0 && <Btn kind="main" onClick={() => copy(full.map((a) => `${a.label}: ${valueOf(a)}`).join('\n'), 'All of it is copied.')}>Copy all of it</Btn>}
        </div>
      </div>
    </Slip>
  );
}
