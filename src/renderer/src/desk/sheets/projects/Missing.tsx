// Steps this project doesn't have and the finished ones like it did: which of them had it, how long before the end it was
// done, and one press to have it here too.

import { Fragment, useState } from 'react';
import type { Usual } from '../../../../../preload/parts/usual';
import { dayWords } from '../../../../../shared/days';
import { dateOf } from '../../../../../shared/hub';
import { plainText } from '../../../../../shared/plain-text';
import { wantedBy } from '../../../../../shared/usual';
import { lookForMissing, notHere } from '../../../parts/usual/usual';
import * as A from '../../../state/actions';
import { many } from '../today/say';
import { WithAi } from '../../kit/doors';
import { Btn, Part, Row, Rows } from '../../kit/parts';

const ago = (n: number): string => (n < 2 ? 'right at the end' : n < 11 ? `${n} days before the end` : `about ${Math.round(n / 7)} weeks before the end`);
/** Which had it, said against the ones named above: all of them, or the one that didn't. */
const hadBy = (u: Usual, like: readonly { path: string; name: string }[]): string => {
  const not = like.filter((p) => !u.in.some((x) => x.path === p.path));
  return !not.length ? (like.length === 2 ? 'Both had it' : `All ${many(like.length)} had it`) : not.length === 1 ? `All but ${plainText(not[0].name)} had it` : `${many(u.in.length, true)} of them had it`;
};

/** The AI compares the steps with every finished project's: it knows a job put in other words. */
export function LookHarder({ path, looking, words }: { path: string; looking: boolean; words: string }) {
  return <WithAi><Btn kind="quiet" title="The AI compares its steps with your finished projects" onClick={() => void lookForMissing(path)}>{looking ? 'Stop looking' : words}</Btn></WithAi>;
}

export function Missing({ path, found, looking, due, today, onAdd }: { path: string; looking: boolean; found: readonly Usual[]; due: string | null; today: string; onAdd(words: string, day: string | null): Promise<unknown> }) {
  const [busy, setBusy] = useState('');
  const like = [...new Map(found.flatMap((u) => u.in.map((p) => [p.path, p]))).values()];
  return (
    <Part name="Your finished ones had these too" count={found.length} acts={<LookHarder path={path} looking={looking} words="Have AI look" />}>
      <p className="pj-like">
        Next to{' '}
        {like.slice(0, 4).map((p, i, all) => <Fragment key={p.path}>{i > 0 && (i === all.length - 1 && like.length <= 4 ? ' and ' : ', ')}<button type="button" className="d-link" onClick={(e) => A.openPath(p.path, { where: A.whereOf(e) })}>{plainText(p.name)}</button></Fragment>)}
        {like.length > 4 && ` and ${like.length - 4} more`}.
      </p>
      <Rows name="Your finished ones had these too">
        {found.map((u) => {
          const by = wantedBy(u, due, today);
          const add = async () => {
            setBusy(u.key);
            await onAdd(u.words, by);
            setBusy('');
          };
          return (
            <Row
              key={u.key}
              name={plainText(u.words)}
              say={`${hadBy(u, like)}${u.before === undefined ? '' : `, ${ago(u.before)}`}.`}
              facts={by ? <span>Here that is {dayWords(dateOf(by))}</span> : undefined}
              onOpen={(e) => A.openPath(u.in[0].path, { where: A.whereOf(e) })}
              always
              acts={<><Btn kind="quiet" onClick={() => void notHere(path, u.key)}>Not here</Btn><Btn disabled={busy === u.key} onClick={() => void add()}>Add it</Btn></>}
              menu={() => u.in.map((p) => ({ label: `Open ${plainText(p.name)}`, icon: 'forward' as const, run: () => A.openPath(p.path, { where: 'beside' }) }))}
            />
          );
        })}
      </Rows>
    </Part>
  );
}
