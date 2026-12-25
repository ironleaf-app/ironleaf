// The one calm place every AI entry point lands while no AI connection is set up (20 Nov 2026): "Add an AI
// connection", one line, and the button that opens Settings › AI. Never an error, never a dead button.

import { openModal } from '../state/modals';
import { getState, toast } from '../state/store';
import { Btn } from '../desk/kit/parts';
import { useIronleafAi } from '../lib/ironleafAi';
import { signInFromAnywhere } from './account/accountState';

export const AI_SETUP_TITLE = 'Add an AI connection';
export const AI_SETUP_LINE = 'Use your own key (Anthropic, OpenAI, Google Gemini) or a model on this PC (Ollama or another local server). Nothing is sent until you add one.';
/** Signed out, where Ironleaf AI is offered: signing in comes first, your own key or a model on this PC after. */
export const AI_SIGN_IN_TITLE = 'Sign in to use Ironleaf AI';
export const AI_SIGN_IN_LINE = 'Ironleaf AI comes with an Ironleaf plan: nothing to set up. Nothing is sent until you choose.';
export const AI_OWN_KEY = 'Or use your own key or a model on this PC';

/** Settings › AI, opened. */
export const openAiSettings = (): void => openModal({ kind: 'settings', section: 'models' });

/** What to do when no assistant is set up: said in full on a page, in one line where there is little room. */
export function AiSetup({ compact, why }: { compact?: boolean; why?: string | null }) {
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
  return (
    <div className="d-none ai-setup" role="status" aria-label={signIn ? AI_SIGN_IN_TITLE : AI_SETUP_TITLE}>
      <b>{signIn ? AI_SIGN_IN_TITLE : AI_SETUP_TITLE}</b>
      <p>{signIn ? AI_SIGN_IN_LINE : (own ?? AI_SETUP_LINE)}</p>
      {signIn && <Btn kind="main" onClick={signInFromAnywhere}>Sign in</Btn>}
      <Btn kind={signIn ? 'quiet' : 'main'} onClick={openAiSettings}>{signIn ? AI_OWN_KEY : 'Open Settings › AI'}</Btn>
    </div>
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
