// A publication's settings: what is printed across the top, when it comes out, its sections with their pages, sources
// and rules, its type and colour, and how it goes out. Each is saved in the publication's own note as it is changed.

import { useEffect, useState, type ReactNode } from 'react';
import type { PubState } from '../../../../../../main/publications';
import type { PrinterInfo } from '../../../../../../main/edition-print';
import { scheduleText, scheduleWords, TEMPLATES, templateOf, type Section } from '../../../../../../shared/publications';
import { openMenu } from '../../../../components/Menu';
import * as A from '../../../../state/actions';
import { showError, useApp } from '../../../../state/store';
import { Facts } from '../../../kit/pack';
import { Btn, Part, Pick, Switch, Tool } from '../../../kit/parts';
import { fileName } from '../files';
import { InPlace } from '../ph';
import { act, pagesWords, saveSections, type Cur } from './pub';

const said = (value: ReactNode, help?: ReactNode) => <>{value}{help && <small className="ph-help">{help}</small>}</>;

function Sections({ cur }: { cur: Cur }) {
  const canEdit = useApp((s) => s.canEdit);
  const all = cur.pub.sections;
  const set = (i: number, patch: Partial<Section>) => saveSections(cur, all.map((s, k) => (k === i ? { ...s, ...patch } : s))).then(() => true);
  const move = (i: number, by: number) => {
    const next = [...all];
    next.splice(i + by, 0, ...next.splice(i, 1));
    void saveSections(cur, next);
  };
  return (
    <Part name="Sections" count={all.length} acts={canEdit && <Btn kind="quiet" onClick={() => void saveSections(cur, [...all, { name: `Section ${all.length + 1}`, pages: 1, sources: '', rules: '' }], 'Added a section. Give it a name.')}>Add</Btn>}>
      <p className="d-said ph-over">In the order they print. Sources say where a section’s pieces may come from; rules are your words for whoever writes it, the assistant included.</p>
      <div className="d-table-box">
        <table className="d-table ph-ledger" aria-label="Sections">
          <thead><tr><th scope="col">Section</th><th scope="col">Pages</th><th scope="col">Sources</th><th scope="col">Rules</th>{canEdit && <th aria-label="More" />}</tr></thead>
          <tbody>
            {all.map((s, i) => (
              <tr key={`${i}:${s.name}`}>
                <td><InPlace name="Section" value={s.name} save={(v) => (v ? set(i, { name: v }) : Promise.resolve(false))} /></td>
                <td><InPlace name={`Pages for ${s.name}`} as="number" value={String(s.pages)} shown={pagesWords(s.pages)} save={(v) => set(i, { pages: Math.min(40, Math.max(0.5, Number(v) || 1)) })} /></td>
                <td><InPlace name={`Sources for ${s.name}`} value={s.sources} empty="Anywhere" save={(v) => set(i, { sources: v })} /></td>
                <td><InPlace name={`Rules for ${s.name}`} as="long" value={s.rules} empty="None" save={(v) => set(i, { rules: v })} /></td>
                {canEdit && (
                  <td>
                    <Tool
                      icon="more"
                      name={`More for ${s.name}`}
                      aria-haspopup="menu"
                      onClick={(e) =>
                        openMenu(e.currentTarget, [
                          { label: 'Move up', disabled: i === 0, run: () => move(i, -1) },
                          { label: 'Move down', disabled: i === all.length - 1, run: () => move(i, 1) },
                          { separator: true },
                          { label: 'Take it out', icon: 'close', disabled: all.length === 1, run: () => void saveSections(cur, all.filter((_, k) => k !== i), `Took ${s.name} out of the publication. Its pieces are kept.`) },
                        ])
                      }
                    />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Part>
  );
}

export function Settings({ state, cur }: { state: PubState; cur: Cur }) {
  const canEdit = useApp((s) => s.canEdit);
  const [printers, setPrinters] = useState<PrinterInfo[] | null>(null);
  useEffect(() => void window.nv.pub.printers().then(setPrinters, () => setPrinters([])), []);
  const p = cur.pub;
  // A refusal (an email that isn't one, a schedule that can't be read) is said by the engine and the old value stays.
  const set = (patch: Record<string, unknown>) => act(() => window.nv.pub.set(p.path, patch).then(() => true)).then((ok) => !!ok);
  const onOff = (name: string, prop: string, on: boolean, disabled?: boolean) => <Switch on={on} name={name} disabled={!canEdit || disabled} onChange={(v) => void set({ [prop]: v })} />;
  const file = (name: string, prop: string, value: string, kind: 'picture' | 'font', none: string) =>
    said(
      <span className="ph-goes">
        {value ? <button type="button" className="d-link" onClick={() => A.revealInExplorer(value)}>{fileName(value)}</button> : none}
        {canEdit && <Btn kind="quiet" aria-label={`Choose the ${name.toLowerCase()}`} onClick={() => void window.nv.pub.pickFile(p.path, kind).then((r) => r && void set({ [prop]: r }), showError)}>Choose</Btn>}
        {canEdit && value && <Btn kind="quiet" onClick={() => void set({ [prop]: '' })}>Use the usual</Btn>}
      </span>,
    );
  const printer = printers?.find((x) => x.name === p.delivery.printer || x.displayName === p.delivery.printer);
  return (
    <>
      <Part name="The publication">
        <Facts
          of={[
            ['Masthead', <InPlace key="m" name="Masthead" value={p.masthead} save={(v) => set({ masthead: v })} />],
            ['Motto', <InPlace key="o" name="Motto" value={p.motto} save={(v) => set({ motto: v })} />],
            ['Comes out', said(<InPlace name="Comes out" value={scheduleText(p.schedule)} shown={scheduleWords(p.schedule)} empty="When you send it" save={(v) => set({ schedule: v })} />, 'Days and a time, like “Mon, Fri 07:00” or “Weekdays 6:30”.')],
            ['Layout', said(<InPlace name="Layout" value={p.template.name} of={TEMPLATES.map((t) => t.name)} save={(v) => set({ template: templateOf(v).id })} />, p.template.words)],
          ]}
        />
      </Part>
      <Sections cur={cur} />
      <div className="d-spread ph-beside">
        <Part name="Type and colour">
          <Facts
            of={[
              ['Masthead type', file('Masthead type', 'masthead_font', p.style.mastheadFont, 'font', 'Ironleaf’s own')],
              ['Body type', file('Body type', 'body_font', p.style.bodyFont, 'font', 'Ironleaf’s own')],
              ['Crest or logo', file('Crest or logo', 'crest', p.style.crest, 'picture', 'None')],
              ['Ink', <input key="i" type="color" className="ph-ink" value={p.style.ink} disabled={!canEdit} onChange={(e) => void set({ ink: e.target.value })} aria-label="Ink" />],
              ['Pictures in black and white', onOff('Pictures in black and white', 'greyscale', p.style.greyscale)],
              ['Straight on both edges', onOff('Straight on both edges', 'justify', p.style.justify)],
            ]}
          />
        </Part>
        <Part name="How it goes out">
          <Facts
            of={[
              ['Email to', said(<InPlace name="Email to" value={p.delivery.email.join(', ')} save={(v) => set({ email: v })} />, state.canSend ? 'The PDF is attached.' : 'Sending isn’t set up on this PC. Until it is, the addresses are kept.')],
              ['Printer', said(<Pick name="Printer" disabled={!canEdit} menu={() => [{ label: 'No printer', checked: !p.delivery.printer, run: () => void set({ printer: '' }) }, ...(printers ?? []).map((x) => ({ label: x.displayName || x.name, checked: x === printer, run: () => void set({ printer: x.displayName || x.name }) }))]}>{p.delivery.printer || 'No printer'}</Pick>, printers === null ? 'Looking for printers.' : !printers.length ? 'This PC has no printers set up.' : p.delivery.printer && !printer ? 'That printer isn’t on this PC. It prints only on the PC that has it.' : undefined)],
              p.delivery.printer ? ['Copies', <InPlace key="c" name="Copies" as="number" value={String(p.delivery.copies)} save={(v) => set({ copies: Number(v) || 1 })} />] : null,
              ['Go out by itself', said(onOff('Go out by itself', 'print', p.delivery.print, !p.delivery.printer), !state.deliveryOn ? <>Going out on a schedule is switched off. <button type="button" className="d-link" onClick={() => A.openSettings('packs', 'current', 'Publications')}>Switch it on</button></> : p.schedule ? `${scheduleWords(p.schedule)}. The day’s edition is built if it isn’t yet, then printed and sent.` : 'Say when it comes out first.')],
            ]}
          />
        </Part>
      </div>
    </>
  );
}
