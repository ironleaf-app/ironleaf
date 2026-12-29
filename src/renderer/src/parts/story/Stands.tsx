// A line an AI wrote, opened to the lines of yours it stands on. With none, it says so: that is the one to check.

import { useEffect, useState } from 'react';
import { unsaid, type Standing } from '../../../../shared/stood';
import { inWords, quote } from '../../../../shared/noticed/say';
import { handOf, plainLine } from '../../../../shared/line-said';
import type { LineStory } from '../../../../shared/line-story';
import { nameInLine } from '../../../../shared/notes-list';
import { joinNames } from '../../../../shared/words';
import { Word } from '../../desk/kit/parts';
import * as A from '../../state/actions';
import { closeLine, tried } from './state';

/** The wordings of a line that are an AI's, as it reads now first; none when it never had a hand in it. */
export function itsWordings(s: LineStory | null, now: string): string[] {
  if (!s) return [];
  const words = s.changes.filter((c) => c.kind === 'words');
  const all = [{ by: s.before ? undefined : s.by, says: words[0]?.was ?? now }, ...words.map((c, i) => ({ by: c.by, says: words[i + 1]?.was ?? now }))];
  const its = all.filter((x) => handOf(x.by) === 'ai').map((x) => x.says).toReversed();
  // Words you put in its place are yours: what it stood on is of the ones it wrote.
  return its;
}

/** What a line stands on: null when that isn't asked, undefined until it is known. */
export function useStanding(path: string, wordings: readonly string[] | null): Standing | null | undefined {
  const [got, setGot] = useState<{ key: string; is: Standing | null } | null>(null);
  const key = wordings?.length ? wordings.join('\n') : '';
  useEffect(() => {
    if (!key) return;
    let live = true;
    void tried(window.nv.story.stands(path, key.split('\n'))).then((is) => live && setGot({ key, is }));
    return () => void (live = false);
  }, [path, key]);
  return !key ? null : got?.key === key ? got.is : undefined;
}

/** What is said above the lines, and under them. */
function saidOf(s: Standing, line: string): { top: string; foot?: string } {
  const many = s.on.length;
  if (many) {
    const not = unsaid(line, s.on.map((o) => o.words));
    const top = s.found ? `What it was given wasn’t kept. ${many === 1 ? 'This line of yours says' : `These ${inWords(many)} lines of yours say`} the same:` : `It stands on ${many === 1 ? 'this line' : `these ${inWords(many)} lines`} of yours:`;
    return { top, ...(not.length && { foot: `${joinNames(not.map((f) => `“${f}”`))} ${not.length === 1 ? 'isn’t' : 'aren’t'} in ${many === 1 ? 'it' : 'them'}.` }) };
  }
  if (s.changed.length) return { top: `It stood on ${s.changed.length === 1 ? 'a line' : 'lines'} of yours that ${s.changed.length === 1 ? 'has' : 'have'} changed since, in` };
  if (s.own) return { top: 'It was made from the words of this note that it took the place of.' };
  if (s.given) return { top: 'It says something the AI was given that is in none of your notes: what was asked for, a file or a web page.' };
  if (s.found) return { top: 'No line of yours says the same, and what the AI was given wasn’t kept.' };
  return { top: 'It stands on no line of yours. Nothing the AI was given says this, so check it before you lean on it.' };
}

export function Stands({ path, wordings, now, got }: { path: string; wordings: readonly string[]; /** The line as it reads. */ now: string; got: Standing }) {
  const { top, foot } = saidOf(got, wordings[got.of] ?? now);
  const open = (to: string, line?: number) => (closeLine(), A.openPath(to, { where: 'beside', ...(line !== undefined && { line, span: 0 }) }));
  return (
    <div className="x-stands">
      {wordings[got.of] !== now && <p>As the AI wrote it:</p>}
      <p>{top}{!got.on.length && got.changed.length > 0 && got.changed.map((c, i) => <span key={c.path}>{i ? ', ' : ' '}<Word onClick={() => open(c.path)}>{nameInLine(c.title)}</Word></span>)}</p>
      {got.on.length > 0 && (
        <ul>
          {got.on.map((o) => (
            <li key={`${o.path}:${o.line}`}><q>{quote(plainLine(o.words), 260).replace(/^[“"]|[”"]$/g, '')}</q> <Word onClick={() => open(o.path, o.line)} title="Open it there">{o.path === path ? 'In this note' : nameInLine(o.title)}</Word></li>
          ))}
        </ul>
      )}
      {foot && <p>{foot}</p>}
    </div>
  );
}
