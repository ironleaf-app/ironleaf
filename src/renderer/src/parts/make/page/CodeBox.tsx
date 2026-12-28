// The code of a block, to read and to change. What is wrong with it is marked on its own line.

import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, indentOnInput, LanguageDescription, syntaxHighlighting } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { Compartment, EditorState, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, keymap, lineNumbers, type DecorationSet } from '@codemirror/view';
import { classHighlighter } from '@lezer/highlight';
import { useEffect, useRef } from 'react';

const setBad = StateEffect.define<number>();
const bad = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    let next = value.map(tr.changes);
    for (const e of tr.effects) if (e.is(setBad)) next = e.value > 0 && e.value <= tr.newDoc.lines ? Decoration.set([Decoration.line({ class: 'x-make-bad' }).range(tr.newDoc.line(e.value).from)]) : Decoration.none;
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export function CodeBox({ kind, name, value, onChange, badLine = 0, readOnly }: { kind: 'html' | 'css' | 'javascript'; name: string; value: string; onChange?(next: string): void; badLine?: number; readOnly?: boolean }) {
  const at = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView>(null);
  const change = useRef(onChange);
  const first = useRef(value);
  change.current = onChange;
  first.current = value;

  useEffect(() => {
    const language = new Compartment();
    const v = new EditorView({
      parent: at.current!,
      state: EditorState.create({
        doc: first.current,
        extensions: [
          lineNumbers(), history(), indentOnInput(), bracketMatching(), closeBrackets(), language.of([]), syntaxHighlighting(classHighlighter), bad,
          keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
          EditorView.lineWrapping, EditorState.readOnly.of(!!readOnly), EditorView.contentAttributes.of({ 'aria-label': name, spellcheck: 'false' }),
          EditorView.updateListener.of((u) => u.docChanged && change.current?.(u.state.doc.toString())),
        ],
      }),
    });
    view.current = v;
    let here = true;
    void LanguageDescription.matchLanguageName(languages, kind)?.load().then((l) => here && v.dispatch({ effects: language.reconfigure(l) }));
    return () => ((here = false), v.destroy());
  }, [kind, name, readOnly]);
  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
  }, [value]);
  useEffect(() => view.current?.dispatch({ effects: setBad.of(badLine) }), [badLine]);
  return <div ref={at} className="x-make-code" />;
}
