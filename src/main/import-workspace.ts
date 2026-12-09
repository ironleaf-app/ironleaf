import { isBasePath, readViewFile, rebaseViewFolders } from '../shared/base-file';
import { formulaProblem, simpleFilter } from '../shared/formula';
import { encodeLinkPath, replaceMarkdownLinks, replaceWikilinks } from '../shared/markdown';
import { folderOfPath, isRelativeTarget, joinPath, relativePath } from '../shared/paths';
import { readBoardText, relinkBoardFiles, relinkBoardText } from '../shared/project-canvas';
import { relinkPropsInText } from '../shared/relation-links';
import { VIEW_EXT, type ViewDef } from '../shared/views';

const PATH_FORMULA = /\bfile\s*\.\s*(?:inFolder|folder|path)\b/i;
const NOTE = /\.(?:md|markdown)$/i;
export const workspaceFile = (rel: string) => NOTE.test(rel) || /\.canvas$/i.test(rel) || isBasePath(rel) || rel.toLowerCase().endsWith(VIEW_EXT);

/** A plain folder import adds one level above its files. A link is kept exactly as written while it still reaches its
 *  imported copy in the vault it lands in (an import brings files in as they are); only a link that would then miss
 *  it is rebased to the copy: its path now leads nowhere or to a file of this vault, or its name now matches one of
 *  this vault's own files too. `here` is every file already in the vault (the import's own landing paths left out). */
export function rehomeWorkspace(into: string, files: string[], here: readonly string[] = []) {
  const paths = new Map<string, string | null>();
  const names = new Map<string, string | null>();
  const folders = new Map<string, string>();
  for (const file of files) {
    const key = file.toLowerCase();
    paths.set(key, paths.has(key) ? null : file);
    const name = key.split('/').pop()!;
    for (const alias of new Set([name, name.replace(NOTE, '')])) names.set(alias, names.has(alias) ? null : file);
    let folder = folderOfPath(file);
    while (folder && !folders.has(folder.toLowerCase())) {
      folders.set(folder.toLowerCase(), folder);
      folder = folderOfPath(folder);
    }
  }
  // The vault after the import, read the way the app reads links (src/main/indexer.ts resolve, renderer lib/resolve.ts):
  // a path from the top, else from the note's folder; a bare name by note name (the same folder winning a tie) or file name.
  const landed = new Map<string, string>();
  const noteNames = new Map<string, string[]>();
  const fileNames = new Map<string, string[]>();
  for (const rel of [...here, ...files.map((file) => `${into}/${file}`)]) {
    landed.set(rel.toLowerCase(), rel);
    const name = rel.toLowerCase().split('/').pop()!;
    const list = NOTE.test(rel) ? noteNames : fileNames;
    const key = NOTE.test(rel) ? name.replace(NOTE, '') : name;
    list.set(key, [...(list.get(key) ?? []), rel]);
  }
  const landedAt = (path: string, wiki: boolean) => landed.get(path.toLowerCase()) ?? (wiki ? landed.get(`${path.toLowerCase()}.md`) ?? landed.get(`${path.toLowerCase()}.markdown`) ?? null : null);
  /** Where a link written in the imported file `from` leads once it lands; null when nowhere or not one file. */
  const reaches = (target: string, wiki: boolean, from: string, note: boolean): string | null => {
    const written = target.replace(/\\/g, '/').trim();
    if (written.includes('/')) {
      const top = !isRelativeTarget(written) && joinPath('', written);
      const relative = !written.startsWith('/') && joinPath(folderOfPath(from), written);
      // A path that no longer leads to its file reaches it only by luck of its name: rebase it.
      return (top && landedAt(top, wiki)) || (relative && landedAt(relative, wiki)) || null;
    }
    const key = written.toLowerCase();
    const found = note ? noteNames.get(key.replace(NOTE, '')) : fileNames.get(key);
    if (found?.length === 1) return found[0];
    if (!note || !found?.length) return null;
    const dir = folderOfPath(from).toLowerCase();
    return found.find((rel) => folderOfPath(rel).toLowerCase() === dir) ?? null;
  };
  const find = (path: string, wiki: boolean) => paths.has(path.toLowerCase()) ? paths.get(path.toLowerCase()) : wiki ? paths.get(`${path.toLowerCase()}.md`) ?? paths.get(`${path.toLowerCase()}.markdown`) : null;
  const moveFolder = (value: string) => {
    const old = value.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    const actual = folders.get(old.toLowerCase());
    return actual ? `${into}/${actual}` : old ? null : into;
  };
  return (rel: string, text: string): { text: string; review: string[] } => {
    const folder = folderOfPath(rel);
    const ambiguous = new Set<string>();
    const findFile = (target: string, wiki: boolean) => {
      if (!target || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target)) return null;
      const top = !isRelativeTarget(target) && joinPath('', target);
      const relative = !target.startsWith('/') && joinPath(folder, target);
      const matched = (top && find(top, wiki)) || (relative && find(relative, wiki));
      if (matched || !wiki || /[/\\]/.test(target)) return matched || null;
      const name = names.get(target.toLowerCase());
      if (name === null) ambiguous.add(target);
      return name ?? null;
    };
    const targetFor = (target: string, wiki: boolean) => {
      const file = findFile(target, wiki);
      if (!file) return null;
      // Still reaching its imported copy as written: left exactly as it came (c05ffba7, an import never rewrites).
      if (reaches(target, wiki, `${into}/${rel}`, NOTE.test(file))?.toLowerCase() === `${into}/${file}`.toLowerCase()) return null;
      return wiki ? `${into}/${NOTE.test(target) ? file : file.replace(NOTE, '')}` : relativePath(folder, file);
    };
    const linkReview = () => ambiguous.size ? [`More than one imported file matches ${[...ambiguous].map((name) => `“${name}”`).join(', ')}. Specify the folder in these links.`] : [];
    if (NOTE.test(rel)) {
      let next = relinkPropsInText(text, (target) => targetFor(target, true));
      next = replaceWikilinks(next, (link, raw, embed) => {
        const to = targetFor(link.target, true);
        return to ? `${embed ? '!' : ''}[[${to}${link.heading ? `#${link.heading}` : ''}${link.alias ? `|${link.alias}` : ''}]]` : raw;
      });
      next = replaceMarkdownLinks(next, (target, fragment, raw, embed, label) => {
        const to = targetFor(target, false);
        return to ? `${embed ? '!' : ''}[${label}](${encodeLinkPath(to)}${fragment})` : raw;
      });
      return { text: next, review: linkReview() };
    }
    if (/\.canvas$/i.test(rel)) {
      if (readBoardText(text).damaged) return { text, review: ['Ironleaf couldn’t read this canvas. Its original file was kept.'] };
      const next = relinkBoardFiles(text, (target) => {
        const file = findFile(target, false);
        return file ? `${into}/${file}` : null;
      });
      return { text: relinkBoardText(next, targetFor), review: linkReview() };
    }
    const view = readViewFile(rel, text);
    if (view.problem) return { text, review: ['Ironleaf couldn’t read this saved view. Its original file was kept.'] };
    const base = isBasePath(rel);
    const moved = rebaseViewFolders(rel, text, moveFolder);
    const review = new Set(view.notes);
    for (const name of moved.missing) review.add(`The folder “${name}” wasn’t in the import. Check this view’s filters and source.`);
    for (let i = 0; i < Math.max(view.views.length, 1); i++) {
      const { def, where, notes } = i === 0 ? view : readViewFile(rel, text, i);
      for (const note of notes) review.add(note);
      const formulaFilters = [...where, ...def.filters.filter((filter) => filter.op === 'matches').map((filter) => filter.value ?? '')];
      checkFormulas(def, formulaFilters, review, base);
    }
    return { text: moved.text, review: [...review] };
  };
}

function checkFormulas(def: ViewDef, filters: string[], review: Set<string>, base: boolean): void {
  for (const filter of filters) {
    const simple = simpleFilter(filter.replace(/^\s*(?:!|not\s+)\s*/i, ''));
    if (PATH_FORMULA.test(filter) && !(base && simple?.kind === 'folder')) {
      review.add('Check folder paths in this view’s formula filters. Ironleaf kept those expressions as written.');
    }
  }
  for (const [name, formula] of Object.entries(def.formulas)) {
    const problem = formulaProblem(formula);
    if (problem) review.add(`Check the “${name}” formula. ${problem}`);
    else if (PATH_FORMULA.test(formula)) review.add(`Check the folder paths in the “${name}” formula.`);
  }
}
