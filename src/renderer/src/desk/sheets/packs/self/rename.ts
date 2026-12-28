// A record's name is its note's name: change it there, then open the page under the new one.

import type { MenuItem } from '../../../../components/Menu';
import * as A from '../../../../state/actions';
import { getState } from '../../../../state/store';

export const renameItem = (path: string, name: string, open: (path: string) => void): MenuItem => ({
  label: 'Rename',
  icon: 'pencil',
  disabled: !getState().canEdit,
  run: async () => {
    const { prompt } = await import('../../../../components/Dialogs');
    const said = (await prompt(`Rename ${name}`, { value: name, ok: 'Rename' }))?.trim();
    const to = said && said !== name && (await A.renamePath(path, said));
    if (to) open(to);
  },
});
