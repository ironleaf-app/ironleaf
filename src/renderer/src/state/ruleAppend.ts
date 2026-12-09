// A rule's line for a note open here (3.1 wave B2; src/main/rules.ts): the main side asks before it writes the file.
// Open in a tab: the line goes on the end of the editor's own words (typing not yet saved and all) and is saved by the
// editor's guarded save, so nothing races and nothing conflicts. Not open, or asked too late: refused, and the main
// side writes the file itself, guarded. Read and claimed in one step, so typing can't slip in between.

import { appendRuleLine } from '../../../shared/rules';
import { docs } from './docs';

let installed = false;

export function installRuleAppend(): void {
  if (installed || typeof window === 'undefined' || !window.nv?.waveB2) return;
  installed = true;
  window.nv.waveB2.onRuleAppend(({ id, path, line, until }) => {
    const now = docs.text(path);
    // A note waiting on a conflict or gone from disk is never saved by its editor until the person chooses, so the
    // line would sit only here: refused, and the main side writes the file, guarded (3.1 review).
    if (now === undefined || Date.now() > until || docs.notice(path) !== null) {
      void window.nv.waveB2.ruleAppendClaim(id, false).catch(() => undefined);
      return;
    }
    void window.nv.waveB2.ruleAppendClaim(id, true).catch(() => undefined);
    docs.update(path, appendRuleLine(now, line), 'rule');
  });
}
