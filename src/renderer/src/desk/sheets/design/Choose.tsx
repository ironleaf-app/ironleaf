// Choosing by sight: the note as every kind of page there is, in one of the styles, what suits it best first.

import { fitsFor, KIND_SHELVES, KINDS, kindOf, savesAs, styleOf, FILES, type DocKind, type Recipe } from '../../../../../shared/press';
import { Btn, Part, Pick, SheetPage, Word } from '../../kit/parts';
import * as A from '../../../state/actions';
import type { TabState } from '../../../state/workspace';
import { openBrandKit } from '../../../views/assets/insert';
import type { From } from './from';
import { Small } from './Drawn';
import { Styles } from './Styles';

export function Choose({ tab, from, name, style, onStyle, onNote, onKind, ai, back }: { tab: TabState; from: From | null; name?: string; style: string; onStyle(id: string): void; onNote(): void; onKind(kind: string): void; ai: { ready: boolean; busy: boolean; wrong: string; go(): void; stop(): void }; back?: { kind: string; go(): void } }) {
  const recipe = (kind: string): Recipe => ({ kind, style, ...(from?.input.accent ? { brand: true } : {}) });
  const fits = from && !from.sample ? fitsFor(from.story) : [];
  const card = (k: DocKind, why?: string) => {
    const saves = from ? savesAs(k, from.story) : [];
    const none = from && !saves.length;
    return (
      <button key={k.id} type="button" disabled={!!none} onClick={() => onKind(k.id)}>
        <Small from={from} recipe={recipe(k.id)} />
        <b>{k.name}</b>
        <span>{none ? 'There is no table or number in this note to put in one.' : (why ?? k.line)}</span>
        {!why && saves.length > 0 && <small>{saves.map((f) => FILES[f].name).join(', ')}</small>}
      </button>
    );
  };
  return (
    <SheetPage
      tab={tab}
      room="wide"
      title="Design"
      lede="Your note, made into something to hand over. Every page here is drawn from its own words, tables and numbers."
      acts={
        <>
          {back && <Btn kind="main" onClick={back.go}>Back to your {kindOf(back.kind).name.toLowerCase()}</Btn>}
          <Btn onClick={openBrandKit}>{from?.input.accent ? 'Your brand' : 'Set up your brand'}</Btn>
        </>
      }
    >
      <div className="dn-bar">
        <p><span>Made from</span> <Pick name="Which note" menu={() => []} onClick={onNote}>{name ?? 'Choose a note'}</Pick></p>
        {name && (
          <p>
            {ai.busy ? <>Reading it and choosing. <Word onClick={ai.stop}>Stop</Word></> : ai.ready ? <>Not sure? <Word onClick={ai.go}>Let your AI choose and write it</Word></> : <>Want it written for you as well? <Word onClick={() => A.openSettings('models')}>Connect an AI</Word></>}
          </p>
        )}
      </div>
      {ai.wrong && <p className="sl-wrong" role="alert">{ai.wrong}</p>}
      <Styles value={style} accent={null} onChange={onStyle} />
      <p className="dn-line"><b>{styleOf(style).name}.</b> {styleOf(style).line}.{!name && ' These have made-up words until you choose a note.'}</p>
      {fits.length > 0 && (
        <Part name="What this note is ready to be">
          <div className="dn-pages" data-first>{fits.map((f) => card(kindOf(f.kind), f.why))}</div>
        </Part>
      )}
      {KIND_SHELVES.map((shelf) => (
        <Part key={shelf} name={shelf}>
          <div className="dn-pages">{KINDS.filter((k) => k.shelf === shelf).map((k) => card(k))}</div>
        </Part>
      ))}
    </SheetPage>
  );
}
