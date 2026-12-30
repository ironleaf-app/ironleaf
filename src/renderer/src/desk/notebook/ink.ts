import type { BinderColorToken } from '../../../../shared/binder';

/** A section's colour, as the look in use draws it. */
export const INK: Record<BinderColorToken, string> = {
  blue: 'var(--draw-blue)',
  leaf: 'var(--draw-green)',
  amber: 'var(--tx-orange)',
  indigo: 'var(--draw-violet)',
  rose: 'var(--tx-pink)',
  teal: 'var(--nb-teal)',
  red: 'var(--draw-red)',
  slate: 'var(--tx-grey)',
};
