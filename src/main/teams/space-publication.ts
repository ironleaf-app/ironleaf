// SPDX-License-Identifier: AGPL-3.0-or-later
import { realpathSync } from 'node:fs';
import path from 'node:path';
import type { SitePublishDeps } from '../site-publish';
import { inSpace, spaceExclusions } from './space-paths';

export function personalPublication(data: string, site: SitePublishDeps): SitePublishDeps {
  const allowed = (root: string, rel: string) => !spaceExclusions(data, root).some((folder) => inSpace(rel, folder));
  const allowedFile = (root: string, rel: string): boolean => {
    if (!allowed(root, rel)) return false;
    try {
      const realRoot = realpathSync(root);
      const physical = path.relative(realRoot, realpathSync(path.join(root, rel)));
      return physical !== '..' && !physical.startsWith(`..${path.sep}`) && !path.isAbsolute(physical) && allowed(root, physical);
    } catch {
      return false;
    }
  };
  return {
    ...site,
    notes() {
      const root = site.root();
      if (!root) return [];
      const excluded = spaceExclusions(data, root);
      return site.notes().filter((note) => !excluded.some((folder) => inSpace(note.path, folder)));
    },
    resolve(target, from) {
      const root = site.root();
      const rel = site.resolve(target, from);
      return root && rel && allowed(root, rel) ? rel : null;
    },
    readText(rel) {
      const root = site.root();
      if (!root || !allowedFile(root, rel)) throw new Error('Team notes cannot be published from your personal library.');
      return site.readText(rel);
    },
    readFile(rel) {
      const root = site.root();
      if (!root || !allowedFile(root, rel)) return null;
      return site.readFile(rel);
    },
  };
}
