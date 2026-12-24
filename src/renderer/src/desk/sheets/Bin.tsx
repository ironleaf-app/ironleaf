// Recently deleted: what was taken out in the last 30 days, by anyone, newest first. Pressing a line puts it back where
// it was; nothing goes for good before its days are up unless you say so.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { plural } from '../../../../shared/words';
import { confirm } from '../../components/Dialogs';
import { errorMessage } from '../../lib/errors';
import { noticeWhen } from '../../lib/noticeWhen';
import * as A from '../../state/actions';
import { showError, toast } from '../../state/store';
import type { TabState } from '../../state/workspace';
import { Btn, Find, None, Part, PickOne, Row, Rows, SheetPage, Wait, useMore } from '../kit/parts';
import { called } from './places/parts';
import { many, some } from './today/say';

interface Gone {
  type: string;
  id: string;
  kind: string;
  kindWords?: string;
  title: string;
  detail?: string;
  /** Where in the notes it was. */
  where?: string;
  deletedAt: number;
  daysLeft: number;
}
type Kind = 'notes' | 'conversations' | 'automations' | 'agents';
const KINDS: Record<Kind, string> = { notes: 'Notes and files', conversations: 'Conversations', automations: 'Automations', agents: 'Agents and skills' };
const kindOf = (g: Gone): Kind => (g.type === 'conversation' ? 'conversations' : ['automation', 'routine'].includes(g.kind) ? 'automations' : ['agent', 'skill'].includes(g.kind) ? 'agents' : 'notes');
const nameOf = (g: Gone) => called(g.title) || g.kindWords || 'Something with no name';
const call = (g: Gone, action: 'restore' | 'purge') => window.nv.bin.call(g.type === 'conversation' ? { action, sessionId: g.id } : { action, id: g.id, type: g.type });
const forGood = (g: Gone) => call(g, 'purge').then((r) => r !== false && (r as { forgotten?: boolean } | null)?.forgotten !== false, () => false);
/** Where it was and who took it out, said once each. */
const facts = (g: Gone) => {
  const by = /taken out by ([^·]+)/.exec(g.detail ?? '')?.[1].trim();
  const folder = g.where?.split('/').slice(0, -1).join(' / ');
  return [g.kind !== 'note' && g.kindWords, g.where ? folder && `From ${folder}` : g.detail !== g.kindWords && g.detail, by && `Taken out by ${by}`].filter(Boolean).map((f) => <span key={String(f)}>{f}</span>);
};
const DAY = 86400000;

export function BinSheet({ tab }: { tab: TabState; focused: boolean }) {
  const [all, setAll] = useState<Gone[] | null>(null);
  const [wrong, setWrong] = useState('');
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [query, setQuery] = useState('');
  const asked = useRef(0);
  const load = useCallback(async () => {
    const mine = ++asked.current;
    try {
      const v = (await window.nv.bin.call({ action: 'list' })) as { items?: Omit<Gone, 'type' | 'kind'>[]; others?: Gone[] };
      if (mine !== asked.current) return;
      setAll([...(v.items ?? []).map((c) => ({ ...c, type: 'conversation', kind: 'conversation', kindWords: 'Conversation' })), ...(v.others ?? [])].sort((a, b) => b.deletedAt - a.deletedAt));
      setWrong('');
    } catch (err) {
      if (mine === asked.current) (setAll([]), setWrong(errorMessage(err)));
    }
  }, []);
  useEffect(() => {
    void load();
    return window.nv.on.filesChanged(() => void load());
  }, [load]);

  const back = async (g: Gone) => {
    setAll((l) => l?.filter((x) => x !== g) ?? null);
    try {
      const r = (await call(g, 'restore')) as { restored?: string; renamed?: boolean; filesLeftBehind?: string; attachmentsLeftBehind?: string } | null;
      const path = r?.restored;
      toast(
        `${r?.renamed && path ? `It is back as “${A.titleOf(path)}”, beside the one already there.` : `“${nameOf(g)}” is back.`}${r?.filesLeftBehind || r?.attachmentsLeftBehind ? ' Some of its files could not be put back and are still kept here.' : ''}`,
        path ? { label: g.kind === 'folder' ? 'Show it' : 'Open', run: () => (g.kind === 'folder' ? A.revealInExplorer(path) : A.openPath(path, { reuse: true })) } : undefined,
      );
    } catch (err) {
      showError(err);
    }
    void load();
  };
  const remove = async (these: Gone[]) => {
    const one = these.length === 1 ? nameOf(these[0]) : '';
    if (!(await confirm(one ? `Delete “${one}” for good?` : `Delete all ${these.length} for good?`, { message: 'There is no way back from this.', ok: 'Delete for good', danger: true }))) return;
    let gone = 0;
    for (const g of these) if (await forGood(g)) gone++;
    await load();
    toast(gone < these.length ? `${plural(these.length - gone, 'thing')} could not be deleted.` : one ? `“${one}” is gone for good.` : `${plural(gone, 'thing')} gone for good.`);
  };

  const kinds = useMemo(() => (Object.keys(KINDS) as Kind[]).filter((k) => all?.some((g) => kindOf(g) === k)), [all]);
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    return (all ?? []).filter((g) => (kind === 'all' || !kinds.includes(kind) || kindOf(g) === kind) && (!words || `${nameOf(g)} ${g.where ?? ''}`.toLowerCase().includes(words)));
  }, [all, kind, kinds, query]);
  const [most, foot] = useMore(shown.length, `${kind}${query}`);
  const drawn = shown.slice(0, most);
  const midnight = new Date().setHours(0, 0, 0, 0);
  const parts: [string, Gone[]][] = [
    ['Today', drawn.filter((g) => g.deletedAt >= midnight)],
    ['This week', drawn.filter((g) => g.deletedAt < midnight && g.deletedAt >= midnight - 6 * DAY)],
    ['Before that', drawn.filter((g) => g.deletedAt < midnight - 6 * DAY)],
  ];
  const first = Math.min(...(all ?? []).map((g) => g.daysLeft));
  return (
    <SheetPage
      tab={tab}
      title="Recently deleted"
      lede={all?.length ? `${some(all.length, 'thing is', 'things are', true)} kept here, each for 30 days. ${first <= 1 ? 'The first goes for good tomorrow.' : first < 30 ? `The first goes for good in ${many(first)} days.` : ''}` : undefined}
      menu={() => [
        { label: 'Earlier versions of notes', icon: 'history', run: () => A.openVersions() },
        { separator: true },
        { label: 'Delete them all for good', icon: 'trash', danger: true, disabled: !all?.length, run: () => void remove(all ?? []) },
      ]}
    >
      {!all ? (
        <Wait name="Looking" />
      ) : wrong ? (
        <None title="What was deleted can’t be shown just now." act={<Btn onClick={() => void load()}>Try again</Btn>}>{wrong}</None>
      ) : !all.length ? (
        <None title="Nothing has been deleted lately." act={<Btn onClick={() => A.openVersions()}>Earlier versions</Btn>}>What you delete waits here for 30 days, so it can come back. Older copies of a note you still have are in Earlier versions.</None>
      ) : (
        <>
          {(all.length > 8 || kinds.length > 1) && (
            <div className="d-bar">
              {all.length > 8 && <Find value={query} onChange={setQuery} placeholder="Find something you deleted" />}
              {kinds.length > 1 && <PickOne<Kind | 'all'> name="What kind" value={kind} onChange={setKind} of={[{ id: 'all', label: 'All' }, ...kinds.map((k) => ({ id: k, label: KINDS[k], count: all.filter((g) => kindOf(g) === k).length }))]} />}
            </div>
          )}
          {parts.map(([name, of]) => of.length > 0 && (
            <Part key={name} name={name}>
              <Rows name={`Deleted: ${name.toLowerCase()}`}>
                {of.map((g) => (
                  <Row
                    key={`${g.type}:${g.id}`}
                    name={nameOf(g)}
                    facts={[...facts(g), <span key="when">{noticeWhen(g.deletedAt)}</span>]}
                    aside={g.daysLeft <= 1 ? 'Last day' : `${g.daysLeft} days left`}
                    late={g.daysLeft <= 3}
                    always
                    acts={<Btn kind="quiet" onClick={() => void back(g)}>Put back</Btn>}
                    menu={() => [
                      { label: 'Put it back', icon: 'undo', run: () => void back(g) },
                      { label: 'Delete it for good', icon: 'trash', danger: true, run: () => void remove([g]) },
                    ]}
                  />
                ))}
              </Rows>
            </Part>
          ))}
          {foot}
          {!shown.length && <None title={query.trim() ? `Nothing deleted lately says “${query.trim()}”.` : 'None of those.'} />}
        </>
      )}
    </SheetPage>
  );
}
