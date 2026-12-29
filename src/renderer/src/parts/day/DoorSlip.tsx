// The door of the focus timer, looked at: who knocked, each to open, and who may come in. Once the time is up it is the
// list of who came meanwhile.

import { useState } from 'react';
import { clockAt, inWords, quote, upper } from '../../../../shared/noticed/say';
import type { UnifiedNotification } from '../../../../shared/notifications';
import { focusLeft } from '../../../../shared/focus-timer';
import { cleanTaskWords } from '../../components/plan/plan';
import { Btn, Field, Part, Row, Rows, Slip, Tick } from '../../desk/kit/parts';
import { noticeName, openNotice, wordsOf } from '../../desk/Notices';
import { useJobs } from '../../desk/work/jobs';
import { doneLooking, letIn, openDoor, useDoor } from '../../state/focus';
import { readNotifications } from '../../state/notifications';

const at = (ms: number) => { const d = new Date(ms); return clockAt(d.getHours() * 60 + d.getMinutes()); };

/** Somebody who was let in, on the strip. */
export function Guest({ of, onPut }: { of: UnifiedNotification; onPut(): void }) {
  return (
    <div className="pp-float" role="status">
      <p>{noticeName(of)}</p>
      <Btn kind="quiet" onClick={onPut}>Later</Btn>
      <Btn onClick={(e) => (onPut(), openNotice(of, e))}>Open it</Btn>
    </div>
  );
}

export function DoorSlip({ came, onClose }: { came: readonly UnifiedNotification[]; onClose(): void }) {
  const d = useDoor();
  const { data, me } = useJobs();
  const known = data?.known ?? [];
  const [who, setWho] = useState('');
  const c = d.clock;
  const names = [...new Set([...d.soon.map((s) => s.name), ...d.soon.flatMap((s) => s.people), ...d.let])].filter((x) => x !== me);
  const about = (name: string) => { const s = d.soon.find((x) => x.name === name); const m = d.soon.find((x) => x.people.includes(name)); return s ? `Today at ${at(s.at)}` : m ? `In ${quote(m.name)} at ${at(m.at)}` : undefined; };
  const turn = (name: string, on: boolean) => letIn(on ? [...new Set([...d.let, name])] : d.let.filter((x) => x !== name));
  const add = () => who.trim() && (turn(who.trim(), true), setWho(''));
  const leave = () => (onClose(), !c && doneLooking());
  const list = came.length > 0 && (
    <Rows name="Who knocked">
      {came.map((n) => { const w = wordsOf(n); return <Row key={n.id} name={noticeName(n)} say={w.say.replace(/^\d{1,2}(?::\d\d)? [ap]m, /, '') || undefined} aside={at(n.at)} onOpen={(e) => (onClose(), openNotice(n, e))} />; })}
    </Rows>
  );
  const count = came.length === 1 ? 'One thing' : `${upper(inWords(came.length))} things`;
  if (!c)
    return (
      <Slip wide name="Who knocked" onClose={onClose}>
        <div className="d-slip-in">
          <h2>Who knocked</h2>
          <p className="d-slip-say">{d.over ? `${count} came while you worked on ${quote(cleanTaskWords(d.over.words))}, from ${at(d.over.from)} to ${at(d.over.to)}.` : 'Nobody is waiting.'}</p>
          <div className="dy-list">{list}</div>
          <div className="d-slip-acts">
            <span className="d-gap" />
            {came.length > 0 && <Btn kind="quiet" title="They stay in the notices, read" onClick={() => (void readNotifications(came), leave())}>Mark {came.length === 1 ? 'it' : 'them'} read</Btn>}
            <Btn kind="main" onClick={leave}>Done</Btn>
          </div>
        </div>
      </Slip>
    );
  return (
    <Slip wide name="The door" onClose={onClose}>
      <div className="d-slip-in">
        <h2>{d.open ? 'The door is open' : 'The door is shut'}</h2>
        <p className="d-slip-say">{d.open ? 'Notices come in as they arrive.' : c.pausedAt === null ? `Notices wait until ${at(Date.now() + focusLeft(c, Date.now()))}. Your own reminders, and a meeting about to begin, are always said.` : 'While you are paused, notices come in as they arrive.'}</p>
        <div className="dy-list">
          {list && <Part name="Who knocked">{list}</Part>}
          <Part name="Who may come in">
            {names.length > 0 && <Rows name="Who may come in" choices={2}>{names.map((name) => <Row key={name} tick={<Tick on={d.let.includes(name)} name={`Let ${name} in`} onChange={(on) => turn(name, on)} />} name={name} facts={about(name)} />)}</Rows>}
            <datalist id="door-known">{known.filter((k) => !names.includes(k)).map((k) => <option key={k} value={k} />)}</datalist>
            <form className="dy-add" onSubmit={(e) => (e.preventDefault(), add())}>
              <Field name={names.length ? 'Somebody else' : 'A person or a meeting, by name'}><input className="d-box" list="door-known" value={who} onChange={(e) => setWho(e.target.value)} /></Field>
              <Btn type="submit" disabled={!who.trim()}>Let in</Btn>
            </form>
          </Part>
        </div>
        <div className="d-slip-acts">
          <Btn kind="quiet" onClick={() => openDoor(!d.open)}>{d.open ? 'Shut the door' : 'Open the door'}</Btn>
          <span className="d-gap" />
          <Btn kind="main" onClick={onClose}>Back to it</Btn>
        </div>
      </div>
    </Slip>
  );
}
