// The ways to catch something, for an Inbox with nothing in it: what each does, and its key.

import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../../components/Icon';
import * as A from '../../../state/actions';
import { CAPTURE_COMMANDS, captureTo } from '../../../state/captureFlows';
import { landFiles } from '../../../state/intake';
import { showError, usePrefs } from '../../../state/store';
import { Key, Part, Row, Rows } from '../../kit/parts';

export const catchIt = () => void window.nv.capture.show().catch(showError);
const settings = (row?: string) => A.openSettings('capture', 'current', row);

export function Catch() {
  const { captureKey, hotkeys } = usePrefs();
  const [phone, setPhone] = useState<boolean | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => void window.nv.phoneCapture.status().then((s) => setPhone(!!s?.on), () => undefined), []);
  const [toPlace] = CAPTURE_COMMANDS;
  const ways = [
    { icon: 'pencil', name: 'Write it down from anywhere', say: 'A small box over whatever you’re doing, for a note, a task or a picture of the screen.', key: captureKey.replace('Control', 'Ctrl'), run: catchIt },
    { icon: 'send', name: 'Send a line to a project or a note', say: 'It is added with the time on it, and you stay where you are.', key: hotkeys[toPlace.id] || toPlace.hotkey, run: () => void captureTo() },
    { icon: 'image', name: 'From your phone', say: 'A small page on your own Wi-Fi for a note, a task or a photo. No app to install.', aside: phone === null ? '' : phone ? 'On' : 'Off', run: () => settings('Capture from your phone') },
    { icon: 'mail', name: 'An email or a PDF', say: 'Drop it on this page, or press here to choose it. An email keeps who sent it and what came with it.', aside: 'Choose a file', run: () => file.current?.click() },
  ] as const;
  return (
    <Part name="Ways to catch something">
      <Rows name="Ways to catch something" className="pp-ways">
        {ways.map((w) => <Row key={w.name} lead={<Icon name={w.icon} size={22} />} name={w.name} say={w.say} aside={'key' in w ? w.key && <Key keys={w.key} /> : w.aside} onOpen={w.run} />)}
      </Rows>
      <p className="d-said">A mailbox of its own and pages from your browser are set up in <button type="button" className="d-link" onClick={() => settings()}>Settings</button>.</p>
      <input ref={file} type="file" hidden multiple accept=".eml,.msg,.pdf" onChange={(e) => (void landFiles([...(e.target.files ?? [])]), (e.target.value = ''))} />
    </Part>
  );
}
