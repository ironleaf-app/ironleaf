// One bundle of the chat's parts for the tests, so the classes in it are the same ones throughout.
export { AiService } from '../src/main/ai';
export { AssistantMemory } from '../src/main/assistant-memory';
export { Sensitivity } from '../src/main/sensitivity';
export { TOOLS } from '../src/main/agent';
export { gateIndex, gateNotes, makeGate } from '../src/main/agent-gate';
export { MarkStream, Seen } from '../src/main/ai/cite';
export { withFootnotes, withoutMarks } from '../src/shared/ask-marks';
export { cleanTurns, pastFor, tokens } from '../src/main/ai/history';
export { journalStore, mayKeep, pencilStore, waitingStore } from '../src/main/ai/keep';
export { KNOWN, kindOf, mustWait } from '../src/main/ai/kinds';
export { lastWords } from '../src/main/ai/loop';
export { rules, shortRules, plainRules } from '../src/main/ai/rules';
export { GUIDES, guidesMeant } from '../src/main/ai/guides';
export { VaultIndex } from '../src/main/indexer';
export { NoteSuggestions } from '../src/main/suggestions';
export { MODULE_TOOLS } from '../src/shared/module-tools';
export { VAULT_TOOLS, catalogueFor, OWN } from '../src/shared/vault-tools';
export { linksIn } from '../src/main/web-read';
