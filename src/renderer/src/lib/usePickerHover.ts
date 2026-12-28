import { useEffect, useRef, type RefObject } from 'react';

/** Pointer selection leaves a partially visible row in place. Keyboard selection brings it into view. */
export function usePickerHover(list: RefObject<HTMLElement | null>, selector: string, selected: number, select: (row: number) => void) {
  const pointerRow = useRef<number | null>(null);
  useEffect(() => {
    if (pointerRow.current !== selected) list.current?.querySelector(selector)?.scrollIntoView({ block: 'nearest' });
    pointerRow.current = null;
  }, [list, selector, selected]);
  return (row: number) => {
    if (row === selected) return;
    pointerRow.current = row;
    select(row);
  };
}
