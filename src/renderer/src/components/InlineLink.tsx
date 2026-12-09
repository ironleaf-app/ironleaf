// A room's value that names something (3.1 links, 9 Dec 2026): a traveller, a contact, an insurer, a project, an
// appliance. One click opens what it names (once the moment for a double-click has passed); a double-click, or E or F2,
// changes it where it is. Read-only, it still opens. Ctrl or Cmd opens in a new tab. The rooms' Inline fields
// (views/modules/personal/PersonalParts.tsx, views/modules/life/parts.tsx) take it as their `open` prop.

import { useEffect, useRef } from 'react';

export type InlineOpen = (e: { ctrlKey?: boolean; metaKey?: boolean; target: HTMLElement }) => void;

export function useInlineLink(value: string, canEdit: boolean, open: InlineOpen | undefined, edit: () => void) {
  const soon = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(soon.current), []);
  const on = !!open && !!value.trim();
  return {
    on,
    title: (label: string) => (canEdit ? `Open it · double-click or E to change the ${label.toLowerCase()}` : 'Open it'),
    click: (e: React.MouseEvent) => {
      if (!on) return edit();
      e.stopPropagation();
      const ev = { ctrlKey: e.ctrlKey, metaKey: e.metaKey, target: e.currentTarget as HTMLElement };
      window.clearTimeout(soon.current);
      if (!canEdit) return open!(ev);
      soon.current = window.setTimeout(() => open!(ev), 280);
    },
    double: (e: React.MouseEvent) => {
      if (!on || !canEdit) return;
      e.stopPropagation();
      window.clearTimeout(soon.current);
      edit();
    },
    key: (e: React.KeyboardEvent) => {
      if (!on || !canEdit || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'F2' || e.key === 'e' || e.key === 'E') {
        e.preventDefault();
        edit();
      }
    },
  };
}
