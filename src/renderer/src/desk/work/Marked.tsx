// Markdown as it reads, and what a pack answers: each of its lines ends with the file it is about, so the name in the
// line opens it instead.

import { useEffect, useMemo, useRef } from 'react';
import { hydrate } from '../../lib/hydrate';
import { renderMarkdown } from '../../lib/markdownRender';
import * as A from '../../state/actions';
import { saidTitle } from './notes';

/** A press on a link in it is for the page to follow (wikilinkFromClick). */
export function Marked({ text, from = '', piece }: { text: string; from?: string; /** Part of a page: a rule at its top is a rule, not properties. */ piece?: true }) {
  const ref = useRef<HTMLDivElement>(null);
  const html = useMemo(() => renderMarkdown(text, { from, ...(piece ? { propertiesAsText: true } : {}) }), [text, from, piece]);
  useEffect(() => void (ref.current && html && hydrate(ref.current, 1)), [html]);
  return <div ref={ref} className="markdown" dangerouslySetInnerHTML={{ __html: html }} />;
}

const linked = (text: string) =>
  text.replace(/^(\s*[-*] )?(.*?) ?\[([^[\]\n]+\.(?:md|canvas))\]/gm, (_, dot = '', said: string, path: string) => {
    const name = A.titleOf(path);
    const link = `[[${path}|${saidTitle(name)}]]`;
    return dot + (said.startsWith(name) ? link + said.slice(name.length) : `${said} ${link}`);
  });

export const Answered = ({ text }: { text: string }) => <Marked text={linked(text)} />;
