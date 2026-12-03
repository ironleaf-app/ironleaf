import { ABILITIES } from '../shared/abilities';
import { moduleInfo } from '../shared/life-modules';
import { moduleToolDef } from '../shared/module-tools';

interface GuideTool {
  name: string;
  title?: string;
  description?: string;
  terms?: string;
}

export function workflowGuide(tools: GuideTool[], query: string, offset: number, usage: string): string {
  const terms = query.trim().toLowerCase().split(/[\s_-]+/).filter(Boolean);
  const matches = (fields: (string | undefined)[]) => {
    const words = fields.join(' ').toLowerCase().replace(/[_-]/g, ' ');
    return terms.every((term) => words.includes(term));
  };
  const features = ABILITIES.filter((feature) => matches([feature.title, feature.id, feature.words, feature.group]));
  const relevant = tools.filter((tool) => matches([
    tool.name, tool.title, tool.description, tool.terms, moduleInfo(moduleToolDef(tool.name)?.module ?? '')?.name,
  ]));
  const end = offset + 20;
  return JSON.stringify({
    features: features.slice(offset, end),
    featureCount: features.length,
    tools: relevant.slice(offset, end).map(({ name, title }) => ({ name, title: title ?? name })),
    toolCount: relevant.length,
    nextOffset: Math.max(features.length, relevant.length) > end ? end : undefined,
    usage,
  });
}
