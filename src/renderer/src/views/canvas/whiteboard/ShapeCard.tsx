// SPDX-License-Identifier: AGPL-3.0-or-later
// Renders whiteboard shapes (all 12 kinds with fill, outline, text size & alignment) and free text,
// with inline editing and wrap-then-shrink text fitting so text never vanishes inside a shape.

import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CanvasNode } from '../../../../../shared/project-canvas';
import { isEnterKey } from '../../../lib/enterKey';
import { isFreeText, nodeMeta, type TextAlign, type TextSize } from './model';
import { shapeGeometry } from './shapes';

const PRESET_VARS: Record<string, string> = {
  '1': 'var(--canvas-1)',
  '2': 'var(--canvas-2)',
  '3': 'var(--canvas-3)',
  '4': 'var(--canvas-4)',
  '5': 'var(--canvas-5)',
  '6': 'var(--canvas-6)',
};

function tokenOf(key?: string): string | undefined {
  if (!key) return undefined;
  return PRESET_VARS[key];
}

const SIZE_CLASS: Record<TextSize, string> = {
  s: 'wb-ts-s',
  m: 'wb-ts-m',
  l: 'wb-ts-l',
  xl: 'wb-ts-xl',
};

const BASE_PX: Record<TextSize, number> = {
  s: 13,
  m: 15,
  l: 17,
  xl: 20,
};

const ALIGN_CLASS: Record<TextAlign, string> = {
  left: 'wb-ta-left',
  centre: 'wb-ta-centre',
  right: 'wb-ta-right',
};

const MIN_FIT_PX = 9.5;

export interface ShapeCardProps {
  node: CanvasNode;
  editing: boolean;
  onChangeText(text: string, contentHeight: number): void;
  onFinishEdit(text: string): void;
}

export const ShapeCard = memo(function ShapeCard({ node, editing, onChangeText, onFinishEdit }: ShapeCardProps) {
  const meta = nodeMeta(node);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const freeText = isFreeText(node);
  const sizeKey: TextSize = meta?.textSize ?? (freeText ? 'l' : 'm');
  const [fitPx, setFitPx] = useState<number | null>(null);

  useEffect(() => {
    if (!editing) return;
    const focusNow = () => {
      const el = inputRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      el.setSelectionRange(el.value.length, el.value.length);
    };
    focusNow();
    const raf = requestAnimationFrame(focusNow);
    return () => cancelAnimationFrame(raf);
  }, [editing]);

  // Wrap first, then shrink font size step by step if text overflows the shape's safe area so words never vanish.
  useLayoutEffect(() => {
    if (freeText || editing) {
      setFitPx(null);
      return;
    }
    const wrap = wrapRef.current;
    const textEl = textRef.current;
    if (!wrap || !textEl) return;
    const base = BASE_PX[sizeKey];
    const availH = wrap.clientHeight;
    const availW = wrap.clientWidth;
    if (availH <= 4 || availW <= 4) return;
    textEl.style.fontSize = `${base}px`;
    if (textEl.scrollHeight <= availH + 1 && textEl.scrollWidth <= availW + 1) {
      setFitPx(null);
      return;
    }
    let next = base;
    for (;;) {
      if (next <= MIN_FIT_PX) break;
      next = Math.max(MIN_FIT_PX, Math.round((next - 1) * 10) / 10);
      textEl.style.fontSize = `${next}px`;
      if (textEl.scrollHeight <= availH + 1 && textEl.scrollWidth <= availW + 1) break;
    }
    setFitPx(next === base ? null : next);
  }, [freeText, editing, node.text, node.width, node.height, sizeKey, meta?.shape]);

  const sizeCls = SIZE_CLASS[sizeKey];
  const alignCls = ALIGN_CLASS[meta?.textAlign ?? (freeText ? 'left' : 'centre')];

  if (freeText) {
    const textColour = tokenOf(node.color);
    return (
      <div
        className={`wb-freetext ${sizeCls} ${alignCls}${meta?.bold ? ' is-bold' : ''}`}
        style={textColour ? { color: textColour } : undefined}
      >
        {editing ? (
          <textarea
            ref={inputRef}
            className="wb-inline-textarea wb-freetext-input"
            value={node.text ?? ''}
            placeholder="Type text"
            aria-label="Free text"
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => {
              const h = Math.max(node.height, e.target.scrollHeight + 12);
              onChangeText(e.target.value, h);
            }}
            onBlur={(e) => onFinishEdit(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape' || (isEnterKey(e) && (e.ctrlKey || e.metaKey))) {
                e.preventDefault();
                onFinishEdit((e.target as HTMLTextAreaElement).value);
              }
            }}
          />
        ) : (
          <div className={`wb-freetext-read${!(node.text ?? '').trim() ? ' is-empty' : ''}`}>
            {(node.text ?? '').trim() ? node.text : 'Double-click to type'}
          </div>
        )}
      </div>
    );
  }

  const shape = meta?.shape ?? 'rectangle';
  const geom = shapeGeometry(shape, node.width, node.height, 2);
  const fillKey = meta?.fill ?? 'surface';
  const fillMode = meta?.fillMode ?? 'soft';
  const strokeKey = meta?.stroke ?? 'default';
  const strokeToken = strokeKey === 'none' ? 'none' : tokenOf(strokeKey) ?? 'var(--canvas-card-border)';
  const fillToken = tokenOf(fillKey);
  const fillClass =
    fillMode === 'none' || fillKey === 'none'
      ? 'fill-none'
      : fillToken
        ? fillMode === 'solid'
          ? 'fill-solid'
          : 'fill-soft'
        : 'fill-surface';

  const padStyle = {
    paddingTop: `${Math.round(node.height * geom.inset.top)}px`,
    paddingRight: `${Math.round(node.width * geom.inset.right)}px`,
    paddingBottom: `${Math.round(node.height * geom.inset.bottom)}px`,
    paddingLeft: `${Math.round(node.width * geom.inset.left)}px`,
  };

  return (
    <div
      className={`wb-shape ${fillClass} ${sizeCls} ${alignCls}`}
      style={{
        ...(fillToken ? { ['--wb-fill' as string]: fillToken } : {}),
        ['--wb-stroke' as string]: strokeToken,
      }}
    >
      <svg className="wb-shape-svg" viewBox={`0 0 ${Math.max(20, node.width)} ${Math.max(20, node.height)}`} aria-hidden="true">
        <path
          className={`wb-shape-path${meta?.strokeStyle === 'dashed' ? ' is-dashed' : ''}`}
          d={geom.body}
        />
        {geom.detail && (
          <path
            className={`wb-shape-detail${meta?.strokeStyle === 'dashed' ? ' is-dashed' : ''}`}
            d={geom.detail}
          />
        )}
      </svg>
      <div className="wb-shape-text-wrap" style={padStyle}>
        <div ref={wrapRef} className="wb-shape-text-inner">
          {editing ? (
            <textarea
              ref={inputRef}
              className="wb-inline-textarea"
              value={node.text ?? ''}
              placeholder="Type here"
              aria-label="Shape text"
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => onChangeText(e.target.value, node.height)}
              onBlur={(e) => onFinishEdit(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Escape' || (isEnterKey(e) && (e.ctrlKey || e.metaKey))) {
                  e.preventDefault();
                  onFinishEdit((e.target as HTMLTextAreaElement).value);
                }
              }}
            />
          ) : (
            <div
              ref={textRef}
              className="wb-shape-text"
              style={fitPx !== null ? { fontSize: `${fitPx}px` } : undefined}
            >
              {node.text ?? ''}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
