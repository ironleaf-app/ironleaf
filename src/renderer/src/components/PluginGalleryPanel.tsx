// SPDX-License-Identifier: AGPL-3.0-or-later
// Curated 1-click offline Plugin Gallery panel rendered inside Settings -> Plugins.

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  PLUGIN_GALLERY,
  PLUGIN_GALLERY_CATEGORIES,
  type GalleryPluginStatus,
  type PluginGalleryCategory,
} from '../../../shared/plugin-gallery';
import { pluginPermissionWords, type PluginView } from '../../../shared/plugins';
import { refreshPlugins, usePlugins } from '../state/plugins';
import { showError, toast, useApp } from '../state/store';
import { Icon } from './Icon';

interface PluginGalleryBridge {
  list(): Promise<GalleryPluginStatus[]>;
  install(id: string): Promise<{ ok: true; plugin: GalleryPluginStatus; plugins: PluginView[] }>;
  uninstall(id: string): Promise<{ ok: true; plugins: PluginView[] }>;
}

function galleryBridge(): PluginGalleryBridge | undefined {
  return (window.nv as unknown as { pluginGallery?: PluginGalleryBridge } | undefined)?.pluginGallery;
}

function buildFallbackList(installed: PluginView[] | null): GalleryPluginStatus[] {
  const byId = new Map((installed ?? []).map((p) => [p.id, p]));
  return PLUGIN_GALLERY.map((entry) => {
    const live = byId.get(entry.id);
    return {
      id: entry.id,
      name: entry.name,
      version: entry.version,
      category: entry.category,
      summary: entry.summary,
      highlights: entry.highlights,
      author: entry.author,
      offline: entry.offline,
      permissions: entry.manifest.permissions,
      installed: Boolean(live && !live.error),
      enabled: Boolean(live && live.on && !live.error),
      ...(live?.version ? { installedVersion: live.version } : {}),
    };
  });
}

export function PluginGalleryPanel() {
  const canEdit = useApp((s) => s.canEdit);
  const installedPlugins = usePlugins();
  const [items, setItems] = useState<GalleryPluginStatus[]>(() => buildFallbackList(installedPlugins));
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | PluginGalleryCategory>('All');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadGallery = useCallback(async () => {
    const api = galleryBridge();
    if (!api) {
      setItems(buildFallbackList(installedPlugins));
      return;
    }
    try {
      const list = await api.list();
      setItems(list);
    } catch {
      setItems(buildFallbackList(installedPlugins));
    }
  }, [installedPlugins]);

  useEffect(() => {
    void loadGallery();
  }, [loadGallery]);

  const countsByCategory = useMemo(() => {
    const map: Record<string, number> = { All: items.length };
    for (const item of items) {
      map[item.category] = (map[item.category] ?? 0) + 1;
    }
    return map;
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.highlights.some((h) => h.toLowerCase().includes(q))
      );
    });
  }, [items, query, category]);

  const handleInstall = async (plugin: GalleryPluginStatus) => {
    const api = galleryBridge();
    if (!api) {
      toast('Plugin gallery installation becomes active once the desktop bridge is connected.');
      return;
    }
    setBusyId(plugin.id);
    try {
      await api.install(plugin.id);
      await refreshPlugins();
      await loadGallery();
      toast(`${plugin.name} installed and switched on.`);
    } catch (err) {
      showError(err);
    } finally {
      setBusyId(null);
    }
  };

  const handleUninstall = async (plugin: GalleryPluginStatus) => {
    const api = galleryBridge();
    if (!api) {
      toast('Plugin gallery uninstall becomes active once the desktop bridge is connected.');
      return;
    }
    setBusyId(plugin.id);
    try {
      await api.uninstall(plugin.id);
      await refreshPlugins();
      await loadGallery();
      toast(`${plugin.name} uninstalled. Its folder moved to the Bin.`);
    } catch (err) {
      showError(err);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="pg-panel" aria-labelledby="pg-gallery-heading">
      <header className="pg-head">
        <div>
          <h3 id="pg-gallery-heading" className="pg-title">Plugin gallery</h3>
          <p className="pg-sub">
            Audited first-party plugins that run 100% offline inside Ironleaf. Private notes and Secrets always stay out of reach.
          </p>
        </div>
        <span className="tag slate">{items.filter((x) => x.installed).length} of {items.length} installed</span>
      </header>

      <div className="pg-toolbar">
        <label className="searchbox pg-search">
          <Icon name="search" size={14} />
          <input
            type="search"
            value={query}
            placeholder="Search plugins"
            aria-label="Search plugins"
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="chips pg-chips" role="group" aria-label="Plugin categories">
          {PLUGIN_GALLERY_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`chip${category === cat ? ' on' : ''}`}
              aria-pressed={category === cat}
              onClick={() => setCategory(cat)}
            >
              <span>{cat}</span>
              <span className="n">{countsByCategory[cat] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="pg-empty">
          No plugins match that search. Try clearing the search box or choosing All.
        </div>
      ) : (
        <div className="pg-grid" role="list" aria-label="Curated plugins">
          {filtered.map((plugin) => {
            const isBusy = busyId === plugin.id;
            return (
              <article key={plugin.id} className="pg-card" role="listitem" data-plugin-id={plugin.id}>
                <div className="pg-card-top">
                  <div className="pg-card-title-row">
                    <h4 className="pg-card-name">{plugin.name}</h4>
                    <span className="tag slate">{plugin.category}</span>
                  </div>
                  <div className="pg-card-badges">
                    {plugin.installed ? (
                      <span className="pg-status is-installed">
                        <Icon name="check" size={12} />
                        Installed
                      </span>
                    ) : (
                      <span className="pg-status">Offline</span>
                    )}
                  </div>
                </div>

                <p className="pg-card-summary">{plugin.summary}</p>

                <ul className="pg-highlights">
                  {plugin.highlights.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>

                <div className="pg-card-foot">
                  <span className="pg-perms" title={plugin.permissions.map(pluginPermissionWords).join('; ')}>
                    {plugin.permissions.includes('write-notes') ? 'Reads and updates notes with Undo' : 'Reads notes only'}
                  </span>
                  <div className="pg-actions">
                    {plugin.installed ? (
                      <button
                        type="button"
                        className="btn small"
                        disabled={!canEdit || isBusy}
                        onClick={() => void handleUninstall(plugin)}
                      >
                        {isBusy ? 'Removing…' : 'Uninstall'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn pri small"
                        disabled={!canEdit || isBusy}
                        onClick={() => void handleInstall(plugin)}
                      >
                        {isBusy ? 'Installing…' : 'Install'}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
