// Where asking lands while nobody is there to answer: who could, each connected where it stands. Never an error, never a
// dead button.

import type { ModelsView } from '../../../shared/types';
import { openModal } from '../state/modals';
import { getState, setState, showError, toast } from '../state/store';
import { Btn, Part } from '../desk/kit/parts';
import { focusLine } from '../desk/lineFocus';
import { Connect, NOT_YOURS, useKinds } from '../desk/sheets/settings/connect';
import { useIronleafAi } from '../lib/ironleafAi';
import { signInFromAnywhere } from './account/accountState';

export const AI_SETUP_TITLE = 'Add an AI connection';
export const AI_SETUP_LINE = 'Nothing is sent until you connect one. Then what you ask goes straight from this PC to them.';
/** Signed out, where Ironleaf AI is offered: signing in comes first, your own key or a model on this PC after. */
export const AI_SIGN_IN_TITLE = 'Sign in to use Ironleaf AI';
export const AI_SIGN_IN_LINE = 'Ironleaf AI comes with an Ironleaf plan: nothing to set up. Nothing is sent until you choose.';

/** Settings › AI, opened. */
export const openAiSettings = (): void => openModal({ kind: 'settings', section: 'models' });

/** What to do when no assistant is set up: said in full on a page, in one line where there is little room. */
export function AiSetup({ compact, why }: { compact?: boolean; why?: string | null }) {
  const kinds = useKinds();
  // A connection is there but its key or model is missing: the settings' own words say which.
  const own = why && !why.startsWith(AI_SETUP_TITLE) ? why : null;
  // Signed out where Ironleaf AI is offered: the easiest way in comes first.
  const signIn = useIronleafAi()?.status === 'signed-out' && !own;
  if (compact)
    return (
      <p className="ai-setup is-compact" role="status">
        {signIn ? `${AI_SIGN_IN_TITLE}. ` : `${own ?? `${AI_SETUP_TITLE} to use this.`} `}
        {signIn && <><button type="button" className="d-link" onClick={signInFromAnywhere}>Sign in</button>, or </>}
        <button type="button" className="d-link" onClick={openAiSettings}>{signIn ? 'use your own key' : 'Open Settings › AI'}</button>
      </p>
    );
  if (own)
    return (
      <div className="d-none ai-setup" role="status" aria-label={own}>
        <p>{own}</p>
        <Btn kind="main" onClick={openAiSettings}>Open Settings › AI</Btn>
      </div>
    );
  // One with no model of its own to start with (Ollama, a server) has its list to choose from in Settings.
  const added = async (view: ModelsView, id: string) => {
    const conn = view.connections.find((c) => c.id === id);
    if (!conn?.models.length) return openAiSettings();
    const r = await window.nv.models.test(id, view.effective?.provider === id ? view.effective.model : conn.models[0].id);
    setState({ settings: await window.nv.settings.get() });
    if (!r.ok) openAiSettings();
    else focusLine();
    toast(r.ok ? `${conn.name} will answer. Ask it something.` : r.words);
  };
  return (
    <>
      {signIn && (
        <div className="d-none ai-setup" role="status" aria-label={AI_SIGN_IN_TITLE}>
          <b>{AI_SIGN_IN_TITLE}</b>
          <p>{AI_SIGN_IN_LINE}</p>
          <Btn kind="main" onClick={signInFromAnywhere}>Sign in</Btn>
        </div>
      )}
      <Part name={signIn ? 'Or use one of your own' : 'Choose who answers'}>
        <p className="d-said">{kinds.length ? AI_SETUP_LINE : NOT_YOURS}</p>
        {kinds.length > 0 && <Connect kinds={kinds} onAdded={(view, id) => void added(view, id).catch(showError)} />}
      </Part>
    </>
  );
}

/** Before an action that needs the assistant (make the minutes, look over the review): true when it can answer;
 *  otherwise one calm line with the button to Settings › AI, and false. Never an error. */
export function aiReadyOrSay(): boolean {
  const ai = getState().settings?.ai;
  if (!ai || ai.ready) return true;
  const own = ai.note && !ai.note.startsWith(AI_SETUP_TITLE) ? ai.note : null;
  toast(own ?? `${AI_SETUP_TITLE} to use this.`, { label: 'Open Settings › AI', run: openAiSettings });
  return false;
}
