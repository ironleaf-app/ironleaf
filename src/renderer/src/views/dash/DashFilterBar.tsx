// Whole-dashboard filter bar: one slim row, no enclosing box, compact content-sized
// controls with aria-labels, tinted active controls with inline clear buttons,
// and the active date range shown inside the date control.

import { resolveDateRange, type DashSnapshot } from '../../../../shared/dash-query';
import { DASH_DATE_PRESETS, EMPTY_DASH_FILTERS, type DashDatePreset, type DashFilterBarState } from '../../../../shared/dash-widgets';
import { Icon } from '../../components/Icon';

export function DashFilterBar({
  filters,
  snapshot,
  onChange,
}: {
  filters: DashFilterBarState;
  snapshot: DashSnapshot;
  onChange(next: DashFilterBarState): void;
}) {
  const weekRange = resolveDateRange({ datePreset: 'week' }, snapshot.now);
  const fyRange = resolveDateRange({ datePreset: 'fy' }, snapshot.now);
  const monthRange = resolveDateRange({ datePreset: 'month' }, snapshot.now);
  const quarterRange = resolveDateRange({ datePreset: 'quarter' }, snapshot.now);

  const dateActive = filters.datePreset !== 'all';
  const personActive = !!filters.person;
  const projectActive = !!filters.project;
  const tagActive = !!filters.tag;
  const activeCount = Number(dateActive) + Number(personActive) + Number(projectActive) + Number(tagActive);

  function presetOptionLabel(id: DashDatePreset, fallback: string): string {
    if (id === 'week') return `This week (${weekRange.label})`;
    if (id === 'month') return `This month (${monthRange.label})`;
    if (id === 'quarter') return `This quarter (${quarterRange.label})`;
    if (id === 'fy') return `${fyRange.label} (Jul–Jun)`;
    return fallback;
  }

  return (
    <section className="biz-dash-filters" aria-label="Dashboard filters">
      <div className={`biz-dash-filter-ctl${dateActive ? ' is-active' : ''}`}>
        <select
          className="biz-dash-filter-select"
          aria-label="Date range"
          value={filters.datePreset}
          onChange={(e) => {
            const preset = e.currentTarget.value as DashDatePreset;
            onChange({
              ...filters,
              datePreset: preset,
              ...(preset !== 'custom' ? { dateFrom: undefined, dateTo: undefined } : {}),
            });
          }}
        >
          {DASH_DATE_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {presetOptionLabel(p.id, p.label)}
            </option>
          ))}
        </select>
        {dateActive && (
          <button
            type="button"
            className="biz-dash-filter-x"
            aria-label="Clear date range filter"
            title="Show all dates"
            onClick={() => onChange({ ...filters, datePreset: 'all', dateFrom: undefined, dateTo: undefined })}
          >
            <Icon name="close" size={12} />
          </button>
        )}
      </div>

      {filters.datePreset === 'custom' && (
        <div className="biz-dash-filter-custom">
          <input
            type="date"
            className="biz-dash-filter-date"
            aria-label="Filter from date"
            value={filters.dateFrom ?? ''}
            onChange={(e) => onChange({ ...filters, dateFrom: e.currentTarget.value || undefined })}
          />
          <span className="biz-dash-filter-sep" aria-hidden="true">–</span>
          <input
            type="date"
            className="biz-dash-filter-date"
            aria-label="Filter to date"
            value={filters.dateTo ?? ''}
            onChange={(e) => onChange({ ...filters, dateTo: e.currentTarget.value || undefined })}
          />
        </div>
      )}

      <div className={`biz-dash-filter-ctl${personActive ? ' is-active' : ''}`}>
        <select
          className="biz-dash-filter-select"
          aria-label="Filter by person"
          value={filters.person ?? ''}
          onChange={(e) => onChange({ ...filters, person: e.currentTarget.value || undefined })}
        >
          <option value="">Everyone</option>
          {snapshot.peopleOptions.map((person) => (
            <option key={person} value={person}>
              {person}
            </option>
          ))}
        </select>
        {personActive && (
          <button
            type="button"
            className="biz-dash-filter-x"
            aria-label="Clear person filter"
            title="Show everyone"
            onClick={() => onChange({ ...filters, person: undefined })}
          >
            <Icon name="close" size={12} />
          </button>
        )}
      </div>

      <div className={`biz-dash-filter-ctl${projectActive ? ' is-active' : ''}`}>
        <select
          className="biz-dash-filter-select"
          aria-label="Filter by project"
          value={filters.project ?? ''}
          onChange={(e) => onChange({ ...filters, project: e.currentTarget.value || undefined })}
        >
          <option value="">All projects</option>
          {snapshot.projectOptions.map((p) => (
            <option key={p.path} value={p.path}>
              {p.name}
            </option>
          ))}
        </select>
        {projectActive && (
          <button
            type="button"
            className="biz-dash-filter-x"
            aria-label="Clear project filter"
            title="Show all projects"
            onClick={() => onChange({ ...filters, project: undefined })}
          >
            <Icon name="close" size={12} />
          </button>
        )}
      </div>

      <div className={`biz-dash-filter-ctl${tagActive ? ' is-active' : ''}`}>
        <select
          className="biz-dash-filter-select"
          aria-label="Filter by tag"
          value={filters.tag ?? ''}
          onChange={(e) => onChange({ ...filters, tag: e.currentTarget.value || undefined })}
        >
          <option value="">All tags</option>
          {snapshot.tagOptions.map((tag) => (
            <option key={tag} value={tag}>
              #{tag}
            </option>
          ))}
        </select>
        {tagActive && (
          <button
            type="button"
            className="biz-dash-filter-x"
            aria-label="Clear tag filter"
            title="Show all tags"
            onClick={() => onChange({ ...filters, tag: undefined })}
          >
            <Icon name="close" size={12} />
          </button>
        )}
      </div>

      {activeCount >= 2 && (
        <button
          type="button"
          className="text-button biz-dash-filter-reset"
          onClick={() => onChange({ ...EMPTY_DASH_FILTERS })}
        >
          Clear all
        </button>
      )}
    </section>
  );
}
