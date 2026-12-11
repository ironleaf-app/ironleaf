// One card on a kanban board (business release): the note's name, its cover, and the small
// quiet chips it has (owner, due, priority, labels, tasks, comments). A plain click opens the
// note beside the board; Ctrl picks it; Shift picks a range; the menu holds the rest.

import type { BoardCard } from '../../../../../shared/board';
import { friendlyDue, ownerInitials } from '../../../../../shared/board';
import type { BoardGroup } from '../../../../../shared/views';
import { Icon } from '../../../components/Icon';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { hashTint } from '../../../lib/projectLook';

export type CardCover = { kind: 'picture'; src: string } | { kind: 'colour'; colour: string } | null;

interface Props {
  card: BoardCard;
  fields: string[];
  cover: CardCover;
  progress: { done: number; total: number } | null;
  commentCount?: number;
  selected: boolean;
  draggable: boolean;
  dropLine: 'before' | 'after' | null;
  columns: BoardGroup[];
  colKey: string;
  onOpen(): void;
  onOpenTab(): void;
  onTogglePick(): void;
  onRangePick(): void;
  onKeys(e: React.KeyboardEvent<HTMLButtonElement>): void;
  onMoveTo(to: BoardGroup): void;
  onMoveBoard(): void;
  onRemove(): void;
  onDragStart(e: React.DragEvent<HTMLButtonElement>): void;
  onDragEnd(e: React.DragEvent<HTMLElement>): void;
  onDragOverCard(e: React.DragEvent): void;
  onDropCard(e: React.DragEvent): void;
}

export function CardButton({
  card,
  fields,
  cover,
  progress,
  commentCount,
  selected,
  draggable,
  dropLine,
  columns,
  colKey,
  onOpen,
  onOpenTab,
  onTogglePick,
  onRangePick,
  onKeys,
  onMoveTo,
  onMoveBoard,
  onRemove,
  onDragStart,
  onDragEnd,
  onDragOverCard,
  onDropCard,
}: Props) {
  const due = friendlyDue(card.due);
  const show = (f: string) => fields.includes(f);
  const items: MenuItem[] = [
    { heading: 'Move to' },
    ...columns.map(
      (g): MenuItem => ({ label: g.label, icon: 'forward', checked: g.key === colKey, run: () => onMoveTo(g) }),
    ),
    { separator: true } as const,
    { label: 'Move to another board', icon: 'layers', run: onMoveBoard },
    { separator: true } as const,
    { label: 'Open in a tab', icon: 'external', run: onOpenTab },
    { label: selected ? 'Unpick the card' : 'Pick the card (Ctrl picks several)', icon: 'plus', run: onTogglePick },
    { label: 'Delete the card', icon: 'trash', danger: true, run: onRemove },
  ];
  return (
    <button
      type="button"
      data-path={card.path}
      aria-pressed={selected}
      aria-label={`${card.title}${due.words ? `, ${due.words}` : ''}`}
      className={`biz-card${selected ? ' is-picked' : ''}${dropLine === 'before' ? ' is-drop-before' : ''}${dropLine === 'after' ? ' is-drop-after' : ''}`}
      draggable={draggable}
      title={`${card.title} · opens beside the board, Alt and an arrow key moves it`}
      onClick={(e) => {
        if (e.shiftKey) {
          e.preventDefault();
          onRangePick();
          return;
        }
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          onTogglePick();
          return;
        }
        onOpen();
      }}
      onAuxClick={(e) => {
        if (e.button === 1) {
          e.preventDefault();
          onOpenTab();
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          if (e.ctrlKey || e.metaKey) onOpenTab();
          else onOpen();
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          (document.querySelector('.biz-scroll') as HTMLElement | null)?.focus?.();
          return;
        }
        if ((e.key === 'Delete' || (e.key === 'Backspace' && (e.ctrlKey || e.metaKey))) && !e.nativeEvent.isComposing) {
          e.preventDefault();
          onRemove();
          return;
        }
        onKeys(e);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        openMenu(e, items);
      }}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragOver={onDragOverCard}
      onDrop={onDropCard}
    >
      {cover?.kind === 'picture' && <img className="biz-cover" src={cover.src} alt="" loading="lazy" draggable={false} />}
      {cover?.kind === 'colour' && <span className={`biz-cover is-${cover.colour}`} aria-hidden="true" />}
      <span className="biz-card-top">
        <span className="biz-card-title">{card.title}</span>
        <span className="biz-card-hover" aria-hidden="true">
          <Icon name="more" size={13} />
        </span>
      </span>
      <span className="biz-card-foot">
        <span className="biz-card-meta">
          {show('due') && due.words && <span className={due.late ? 'biz-due is-late' : due.today ? 'biz-due is-today' : 'biz-due'}>{due.words}</span>}
          {show('priority') && card.priority && <span className={`biz-priority is-${card.priority.toLowerCase()}`}>{card.priority}</span>}
          {show('labels') && card.labels.map((l) => <span key={l} className="biz-label">{l}</span>)}
          {show('tasks') && progress && (
            <span className="biz-progress" title={`${progress.done} of ${progress.total} tasks ticked`}>
              <Icon name="check" size={11} /> {progress.done}/{progress.total}
            </span>
          )}
          {show('comments') && typeof commentCount === 'number' && commentCount > 0 && (
            <span className="biz-comments" title={`${commentCount} ${commentCount === 1 ? 'comment' : 'comments'}`}>
              <Icon name="chat" size={11} /> {commentCount}
            </span>
          )}
        </span>
        {show('owner') && card.owner && (
          <span className="biz-owner" title={card.owner}>
            <span className={`biz-face ${hashTint(card.owner)}`} aria-hidden="true">
              {ownerInitials(card.owner)}
            </span>
          </span>
        )}
      </span>
    </button>
  );
}
