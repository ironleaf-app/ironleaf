// Slide-over drill-down drawer (native <dialog>) showing the exact notes or tasks behind any
// clicked bar, slice, number tile, progress bar or person workload row.

import { useEffect, useRef } from 'react';
import { friendlyRelativeDate, type DashDrillItem } from '../../../../shared/dash-query';
import { plural } from '../../../../shared/words';
import { Icon } from '../../components/Icon';
import { openPath, whereOf } from '../../state/actions';
import { showError, toast, useApp } from '../../state/store';

export interface DrillRequest {
  heading: string;
  subtitle?: string;
  totalText?: string;
  items: DashDrillItem[];
}

export function DashDrillDrawer({
  request,
  onClose,
  onTaskChanged,
}: {
  request: DrillRequest | null;
  onClose(): void;
  onTaskChanged(): void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canEdit = useApp((s) => s.canEdit);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (request && !el.open) {
      el.showModal();
    } else if (!request && el.open) {
      el.close();
    }
  }, [request]);

  async function toggleTask(item: DashDrillItem) {
    if (!canEdit || item.kind !== 'task' || item.line === undefined || !item.taskText) return;
    const nextDone = !item.done;
    try {
      await window.nv.tasks.tick(item.path, item.line, item.taskText, nextDone);
      onTaskChanged();
      toast(nextDone ? `Ticked “${item.title}”.` : `Reopened “${item.title}”.`, {
        label: 'Undo',
        run: () => {
          void window.nv.tasks.tick(item.path, item.line!, item.taskText!, !nextDone).then(() => onTaskChanged(), showError);
        },
      });
    } catch (err) {
      showError(err);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="biz-dash-drawer"
      aria-labelledby="biz-dash-drawer-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      {request && (
        <div className="biz-dash-drawer-inner">
          <header className="biz-dash-drawer-head">
            <div>
              <h2 id="biz-dash-drawer-title">{request.heading}</h2>
              <p className="biz-dash-drawer-meta">
                {request.totalText ? `${request.totalText} · ` : ''}
                {plural(request.items.length, request.items[0]?.kind === 'task' ? 'task' : 'item')}
                {request.subtitle ? ` · ${request.subtitle}` : ''}
              </p>
            </div>
            <button type="button" className="icon-button" aria-label="Close details" onClick={onClose}>
              <Icon name="close" size={16} />
            </button>
          </header>
          <div className="biz-dash-drawer-body">
            {request.items.length === 0 ? (
              <p className="biz-dash-empty">No matching items right now.</p>
            ) : (
              <ul className="biz-dash-drill-list">
                {request.items.map((item) => {
                  const dueLabel = item.due ? friendlyRelativeDate(item.due) : '';
                  const meta = [item.owner, item.project, item.status, dueLabel].filter(Boolean);
                  return (
                    <li key={item.id} className="biz-dash-drill-row">
                      {item.kind === 'task' && (
                        <button
                          type="button"
                          className={`check biz-dash-check-btn${item.done ? ' done' : ''}`}
                          role="checkbox"
                          aria-checked={!!item.done}
                          disabled={!canEdit}
                          aria-label={`Mark ${item.title} ${item.done ? 'open' : 'done'}`}
                          onClick={() => void toggleTask(item)}
                        >
                          {item.done ? <Icon name="check" size={11} /> : null}
                        </button>
                      )}
                      <button
                        type="button"
                        className="biz-dash-drill-open"
                        onClick={(e) => {
                          openPath(item.path, { where: whereOf(e), ...(item.line !== undefined ? { line: item.line } : {}), reuse: true });
                          onClose();
                        }}
                      >
                        <span className={`biz-dash-drill-title${item.done ? ' is-done' : ''}`}>{item.title}</span>
                        {meta.length > 0 && <span className="biz-dash-drill-sub">{meta.join(' · ')}</span>}
                        {item.sources && item.sources.length > 1 && (
                          <span className="biz-dash-drill-sources">Also in: {item.sources.slice(1).join(', ')}</span>
                        )}
                      </button>
                      <Icon name="forward" size={14} />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
