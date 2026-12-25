// Documents: passports, licences, policies and certificates by when each runs out, and each one's own page. A number is
// never written in a note: it is kept in Locked.

import { useMemo } from 'react';
import type { IdDocument } from '../../../../../shared/id-documents';
import { DOCUMENT_KINDS } from '../../../../../shared/module-records';
import { dueWords } from '../../../../../shared/finance';
import { documentRecords, EDITABLE, sectionViews } from '../../../../../shared/record-modules';
import type { DocumentsView } from '../../../../../shared/record-modules-api';
import { plural } from '../../../../../shared/words';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { openModule } from '../../../state/modules';
import { useDocuments } from '../../../state/recordModules';
import { showError, useApp } from '../../../state/store';
import type { TabState } from '../../../state/workspace';
import { addDocument, addFromFiles, documentNumber, documentOptions, keepFileWith, openDocument, renewDocument } from '../../../views/modules/recordActions';
import { Facts, PackSheet, PackStart } from '../../kit/pack';
import { Btn, None, Part, Pick, Wait } from '../../kit/parts';
import type { SheetProps } from '../../sheet';
import { cap } from '../today/Line';
import { many } from '../today/say';
import { Change, day, Files, Gone, Ledger, place, wrote } from './pw/parts';
import { Records } from './pw/Records';

const WAYS = { overview: 'As a list', expiry: 'As a timeline', all: 'As a table' } as const;
type Way = keyof typeof WAYS;

const inDays = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 0 ? `in ${n} days` : n === -1 ? 'yesterday' : `${-n} days ago`);
const save = (d: IdDocument, field: string) => (v: string) => wrote(window.nv.recmod.setField('document', d.path, field, v));
const renews = (d: IdDocument) => !!d.expires && d.status !== 'Renewed';

function runsOut(d: IdDocument, today: string) {
  if (d.status === 'Renewed') return 'Renewed, kept for reference';
  if (!d.expires || d.days === null) return 'Doesn’t run out';
  const words = dueWords(d.expires, today);
  return d.status === 'Expired' ? <span className="d-late">Ran out {words}</span> : d.status === 'Expires soon' ? <span className="d-state" data-tone="warn">{words}, {inDays(d.days)}</span> : words;
}

export function DocumentsPack({ tab }: SheetProps) {
  const { data: m, error, refreshing } = useDocuments();
  const canEdit = useApp((s) => s.canEdit);
  const at = place(tab);
  const records = useMemo(() => (m ? documentRecords(m) : []), [m]);
  if (!m) return <PackSheet tab={tab} parts={[]}>{error ? <None title="Your documents couldn’t be read.">{error}</None> : <Wait />}</PackSheet>;
  const doc = at.kind === 'doc' ? [...m.documents, ...m.cvs].find((d) => d.path === at.key) : undefined;
  if (doc) return <DocumentPage key={doc.path} tab={tab} d={doc} today={m.today} />;
  if (at.kind === 'doc') return <Gone tab={tab} opening={refreshing} all="All documents" />;

  const menu = (): MenuItem[] => [
    { label: 'New CV version', icon: 'doc', disabled: !canEdit, run: () => void addDocument({ kind: 'CV' }) },
    { label: 'When to remind me', icon: 'settings', disabled: !canEdit, run: () => documentOptions(m.remindDays) },
    { label: 'Open Locked', icon: 'key', run: () => A.openLocked('secrets') },
    { label: 'Show the folder', icon: 'folder', run: () => A.revealInExplorer(m.folder) },
  ];
  if (!m.documents.length)
    return (
      <PackSheet tab={tab} parts={[]} menu={menu}>
        <PackStart
          id="documents"
          title="Your papers, and when they run out."
          line="Passports, licences, certificates and policies, each brought up on Today before it runs out. Their numbers stay in Locked."
          starters={[
            { title: 'Add a passport or licence', line: 'Whose it is, and when it runs out.', run: () => void addDocument() },
            { title: 'Add an insurance policy', line: 'Its insurer and its renewal day.', run: () => void addDocument({ kind: 'Insurance policy' }) },
            { title: 'Add a CV', line: 'Each version kept, with the applications it went to.', run: () => void addDocument({ kind: 'CV' }) },
            { title: 'Add from a file', line: 'A scan, read into a document for you.', run: () => void addFromFiles('Papers', m.folder, 'add each document in them to Papers (what it is, whose it is, its issuer, and its issue and expiry dates) and keep each file with its document.') },
          ]}
        />
      </PackSheet>
    );

  const way = (at.part in WAYS ? at.part : 'overview') as Way;
  const papers = m.documents.filter((d) => d.kind !== 'CV').sort((a, b) => Number(a.status === 'Renewed') - Number(b.status === 'Renewed') || (a.expires ?? '9999').localeCompare(b.expires ?? '9999') || a.name.localeCompare(b.name));
  return (
    <PackSheet tab={tab} parts={[]} menu={menu} lede={<Says m={m} papers={papers} />} acts={canEdit && <Btn kind="main" onClick={() => void addDocument()}>Add a document</Btn>}>
      <Part name="Documents" count={papers.length} acts={<Pick name="Show them" menu={() => (Object.keys(WAYS) as Way[]).map((w) => ({ label: WAYS[w], checked: w === way, run: () => openModule('documents', w) }))}>{WAYS[way]}</Pick>}>
        {way !== 'overview' ? (
          <Records key={way} pack="documents" views={[{ key: `${way}:0`, first: sectionViews('documents', way, m.today)[0] }]} records={records} editable={(r) => EDITABLE[r.kind] ?? []} set={(r, field, value) => window.nv.recmod.setField(r.kind, r.path!, field, value)} open={(r) => openDocument(r.path!)} />
        ) : papers.length ? (
          <Ledger
            name="Documents"
            first="Document"
            of={papers}
            id={(d) => d.path}
            title={(d) => d.name}
            say={(d) => [d.kind, d.files.length ? plural(d.files.length, 'file') : 'no file yet'].join(', ')}
            done={(d) => d.status === 'Renewed'}
            open={(d) => openDocument(d.path)}
            menu={(d) => documentMenu(d, canEdit)}
            cols={[
              { name: 'Whose', wide: true, cell: (d) => <Change name="Whose" value={d.holder} save={save(d, 'holder')} /> },
              { name: 'Issued by', wide: true, cell: (d) => <Change name="Issued by" value={d.issuer} save={save(d, 'issuer')} /> },
              { name: 'Runs out', cell: (d) => <Change name="Runs out" kind="date" value={d.expires ?? ''} shown={runsOut(d, m.today)} none="Doesn’t run out" save={save(d, 'expires')} /> },
            ]}
          />
        ) : (
          <p className="d-said">Only CVs so far.</p>
        )}
      </Part>
      {m.cvs.length > 0 && way === 'overview' && (
        <Part name="CV versions" count={m.cvs.length}>
          <Ledger
            name="CV versions"
            first="Version"
            of={m.cvs}
            id={(d) => d.path}
            title={(d) => d.version || d.name}
            say={(d) => (d === m.cvs[0] ? 'The one in use' : undefined)}
            open={(d) => openDocument(d.path)}
            menu={(d) => documentMenu(d, canEdit)}
            cols={[
              { name: 'Written', cell: (d) => <Change name="Written" kind="date" value={d.issued ?? ''} shown={d.issued && dueWords(d.issued, m.today)} save={save(d, 'issued')} /> },
              { name: 'Files', n: true, cell: (d) => d.files.length || '' },
            ]}
          />
        </Part>
      )}
    </PackSheet>
  );
}

function Says({ m, papers }: { m: DocumentsView; papers: IdDocument[] }) {
  const out = papers.filter((d) => d.status === 'Expired');
  const soon = papers.filter((d) => d.status === 'Expires soon');
  const next = papers.find((d) => d.status === 'Valid' && d.expires);
  return (
    <>
      {out.length > 0 && <span data-tone="late">{out.length === 1 ? `${out[0].name} ran out ${inDays(out[0].days!)}.` : `${cap(many(out.length))} have run out.`} </span>}
      {soon.map((d) => `${d.name} runs out ${inDays(d.days!)}. `)}
      {next ? `${out.length || soon.length ? 'After that, ' : 'Nothing runs out soon. The next is '}${next.name}${out.length || soon.length ? ' is next' : ''}, on ${day(next.expires!, m.today)}.` : !out.length && !soon.length && 'Nothing runs out soon.'}
    </>
  );
}

function documentMenu(d: IdDocument, canEdit: boolean): MenuItem[] {
  return [
    ...(renews(d) ? [{ label: 'It has been renewed', icon: 'check' as const, disabled: !canEdit, run: () => renewDocument(d) }] : []),
    { label: 'Keep a file with it', icon: 'paperclip', disabled: !canEdit, run: () => void keepFileWith(d.path, d.name) },
    { label: 'Open its note', icon: 'notes', run: () => A.openPath(d.path, { where: 'tab' }) },
    { separator: true },
    { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(d.path).catch(showError) },
  ];
}

function DocumentPage({ tab, d, today }: { tab: TabState; d: IdDocument; today: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const cv = d.kind === 'CV';
  const change = (name: string, field: string, value: string | null, date = false) => <Change name={name} kind={date ? 'date' : 'text'} value={value ?? ''} shown={date && value ? day(value, today) : undefined} save={save(d, field)} />;
  const renew = canEdit && renews(d);
  return (
    <PackSheet
      tab={tab}
      record={{ title: d.name, from: 'overview', path: d.path }}
      lede={
        d.status === 'Renewed' ? 'It was renewed. This is the old copy, kept for reference.'
        : d.expires && d.days !== null ? <><span data-tone={d.days < 0 ? 'late' : undefined}>{d.days < 0 ? 'It ran out' : 'It runs out'} on {day(d.expires, today)}, {inDays(d.days)}.</span> {d.days > d.remind && `You are reminded ${plural(d.remind, 'day')} before.`}</>
        : cv ? 'A version of your CV.' : 'It has no day it runs out.'
      }
      acts={renew && <Btn kind={d.status === 'Valid' ? undefined : 'main'} onClick={() => renewDocument(d)}>It has been renewed</Btn>}
      menu={() => documentMenu(d, canEdit).slice(renews(d) ? 1 : 0, -3)}
    >
      <div className="d-spread pw-two">
        <Part name="The document">
          <Facts
            of={[
              ['Kind', <Change key="k" name="Kind" value={d.kind} of={DOCUMENT_KINDS} own save={save(d, 'doc_type')} />],
              ['Whose', change('Whose', 'holder', d.holder)],
              ['Issued by', change('Issued by', 'issuer', d.issuer)],
              [cv ? 'Written' : 'Issued on', change('Issued on', 'issued', d.issued, true)],
              cv ? ['Version', change('Version', 'version', d.version)] : ['Runs out', change('Runs out', 'expires', d.expires, true)],
              !cv && ['Number', <button key="n" type="button" className="d-link" disabled={!canEdit && !d.secret} onClick={() => documentNumber(d)}>{d.secret ? 'Kept in Locked. Show it' : d.plainNumber ? <span className="d-late">Written in the note. Move it to Locked</span> : 'Keep it in Locked'}</button>],
            ]}
          />
        </Part>
        <Files of={d.files} keep={() => void keepFileWith(d.path, d.name)} none="A scan or a photo of it can be kept here." />
      </div>
    </PackSheet>
  );
}
