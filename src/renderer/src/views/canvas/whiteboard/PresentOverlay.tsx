// SPDX-License-Identifier: AGPL-3.0-or-later
// Full-screen Present mode: steps through frames cleanly with arrow keys / Space, Esc to exit.

import { useEffect } from 'react';
import type { CanvasNode } from '../../../../../shared/project-canvas';
import { Icon } from '../../../components/Icon';

export interface PresentOverlayProps {
  frames: CanvasNode[];
  index: number;
  boardTitle: string;
  onIndex(next: number): void;
  onExit(): void;
}

export function PresentOverlay({ frames, index, boardTitle, onIndex, onExit }: PresentOverlayProps) {
  const total = Math.max(1, frames.length);
  const current = frames[index];
  const label = current ? current.label || `Frame ${index + 1}` : boardTitle;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onExit();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        if (index < total - 1) onIndex(index + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        if (index > 0) onIndex(index - 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        onIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        onIndex(total - 1);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [index, total, onIndex, onExit]);

  return (
    <div className="wb-present-bar" role="toolbar" aria-label="Presentation controls" onPointerDown={(e) => e.stopPropagation()}>
      <button
        type="button"
        className="wb-present-btn"
        disabled={index <= 0}
        title="Previous frame (Left arrow)"
        aria-label="Previous frame"
        onClick={() => onIndex(Math.max(0, index - 1))}
      >
        <Icon name="back" size={16} />
      </button>
      <div className="wb-present-meta">
        <span className="wb-present-title">{label}</span>
        <span className="wb-present-count">
          {index + 1} of {total}
        </span>
      </div>
      <button
        type="button"
        className="wb-present-btn"
        disabled={index >= total - 1}
        title="Next frame (Right arrow)"
        aria-label="Next frame"
        onClick={() => onIndex(Math.min(total - 1, index + 1))}
      >
        <Icon name="forward" size={16} />
      </button>
      {frames.length > 1 && (
        <div className="wb-present-dots" role="tablist" aria-label="Frames">
          {frames.map((f, i) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={i === index}
              className={`wb-present-dot${i === index ? ' active' : ''}`}
              title={f.label || `Frame ${i + 1}`}
              aria-label={`Go to ${f.label || `Frame ${i + 1}`}`}
              onClick={() => onIndex(i)}
            />
          ))}
        </div>
      )}
      <button type="button" className="wb-present-exit" title="Leave presentation (Esc)" onClick={onExit}>
        Exit
      </button>
    </div>
  );
}
