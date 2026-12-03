import { useEffect } from 'react';

/** Escape closes this window over the app, wherever the focus is. */
export function useEscape(onClose: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // A menu, picker or small question on top closes first.
      if (document.querySelector('.menu, .dialog.small, .picker-overlay:not([inert] *)')) return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
}
