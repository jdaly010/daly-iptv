import { useSyncExternalStore } from 'react';
import { buildLineup, exportLayout, layoutToRaw, parseLayout } from '../core/lineup';
import { M3uParser } from '../core/m3u';
import { XmltvParser } from '../core/xmltv';
import { mapGuideSource } from '../core/epgmap';
import { catchupForRaw, type XtreamContext } from '../core/catchup';
import { friendlyAuthError, Sync, syncConfigured, type CloudData } from '../sync/sync';
import { m3uVod, xtreamVod, type VodCategory, type VodItem, type VodKind, type VodSource, type SeriesInfo } from '../core/vod';
import { fetchText, hostOf, streamUrl, textPipeline } from '../core/stream';
import { guideUrlFor, loadXtream, playlistUrl, XtreamLoginError } from '../core/xtream';
import { clearCache, loadJson, removeJson, saveJson } from '../storage/cache';
import {
  getLastRefresh,
  loadResume,
  saveResume,
  type ResumeMap,
  loadConfig,
  loadRecordings,
  saveConfig,
  saveRecordings,
  setLastRefresh,
} from '../storage/kv';
import { deleteRecordingById, deleteRecordingFile, runRecording, RECORDING_SUPPORTED } from '../recording/recorder';
import {
  Channel,
  Config,
  defaultConfig,
  FAVORITES_ID,
  Group,
  LAYOUT_TEMPLATE_ID,
  Layout,
  PlaylistSource,
  Program,
  RawChannel,
  Recording,
} from '../types';

export type Screen =
  | { name: 'home' }
  | { name: 'guide' }
  | { name: 'settings'; page?: 'playlists' }
  | { name: 'recordings' }
  | { name: 'vod'; kind: VodKind }
  | { name: 'search' }
  | { name: 'series'; item: VodItem }
  | { name: 'player'; mode: 'live'; channelKey: string; groupId: string }
  | { name: 'player'; mode: 'catchup'; channelKey: string; groupId: string; program: Program }
  | { name: 'player'; mode: 'recording'; recordingId: string }
  | { name: 'player'; mode: 'vod'; url: string; title: string; subtitle?: string; poster?: string };

export interface AppState {
  ready: boolean;
  config: Config;
  groups: Group[]; // every group, hidden ones included
  loading: boolean;
  status: string;
  error: string | null;
  message: string | null;
  account: string | null; // signed-in email (sync)
  syncStatus: string;
  matchStats: string | null;
  epgVersion: number;
  screen: Screen;
  history: Screen[];
  recordings: Recording[];
  layout: Layout | null;
}

interface CachedPlaylist {
  channels: RawChannel[];
  headerEpgUrls: string[];
  vodMovies?: RawChannel[];
  vodEpisodes?: RawChannel[];
}

interface CachedGuide {
  sources: [string, string[]][][];
  programs: [string, Program[]][];
}

const REFRESH_EVERY_MS = 6 * 3600 * 1000;
const HOUR = 3600 * 1000;

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

class Store {
  private state: AppState = {
    ready: false,
    config: defaultConfig(),
    groups: [],
    loading: false,
    status: '',
    error: null,
    message: null,
    account: null,
    syncStatus: '',
    matchStats: null,
    epgVersion: 0,
    screen: { name: 'home' },
    history: [],
    recordings: [],
    layout: null,
  };
  private listeners = new Set<() => void>();
  private raw = new Map<string, CachedPlaylist>();
  private xtream: XtreamContext | null = null;
  private programs = new Map<string, Program[]>();
  private guideSources: Map<string, string[]>[] = [];
  private epgMap = new Map<string, string>();
  private loadChain: Promise<void> = Promise.resolve();
  private activeRecordings = new Map<string, AbortController>();
  private messageTimer: ReturnType<typeof setTimeout> | null = null;
  private sync: Sync | null = null;
  private started = false;

  // ---------- subscription ----------
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getState = () => this.state;
  private set(patch: Partial<AppState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  // ---------- startup ----------
  async start() {
    if (this.started) return;
    this.started = true;
    const [config, recordings, layout] = await Promise.all([
      loadConfig(),
      loadRecordings(),
      loadJson<Layout>('layout'),
    ]);
    this.set({ config, recordings, layout, ready: true });
    this.recoverRecordings();
    this.startSync();
    setInterval(() => this.tickRecordings(), 10_000);
    await this.load(false);
    const last = await getLastRefresh();
    if (Date.now() - last > REFRESH_EVERY_MS) await this.load(true);
  }

  // ---------- navigation ----------
  navigate(screen: Screen) {
    this.set({ history: [...this.state.history, this.state.screen], screen });
  }
  /** Returns false when already on the home screen (lets the app exit). */
  back(): boolean {
    const h = this.state.history;
    if (!h.length) return false;
    this.set({ screen: h[h.length - 1], history: h.slice(0, -1) });
    return true;
  }
  /** Swaps the current screen without adding a back step (Back from live TV → guide, like TiviMate). */
  replace(screen: Screen) {
    this.set({ screen });
  }
  /** Tab-bar style switch: go straight to a top-level screen (Back then returns home). */
  goTo(screen: Screen) {
    if (JSON.stringify(screen) === JSON.stringify(this.state.screen)) return;
    this.set({ screen, history: [{ name: 'home' }] });
  }
  goHome() {
    this.set({ screen: { name: 'home' }, history: [] });
  }

  flash(message: string) {
    if (this.messageTimer) clearTimeout(this.messageTimer);
    this.set({ message });
    this.messageTimer = setTimeout(() => this.set({ message: null }), 4000);
  }

  // ---------- roles ----------
  roles(cfg = this.state.config) {
    const src = cfg.playlists.find((p) => p.id === cfg.sourceId) ?? cfg.playlists[0] ?? null;
    const tplPlaylist =
      cfg.templateId && cfg.templateId !== LAYOUT_TEMPLATE_ID && cfg.templateId !== src?.id
        ? cfg.playlists.find((p) => p.id === cfg.templateId) ?? null
        : null;
    const useLayout = cfg.templateId === LAYOUT_TEMPLATE_ID;
    return { src, tplPlaylist, useLayout };
  }

  // ---------- loading ----------
  refresh() {
    return this.load(true);
  }

  /** Queued so loads never overlap. network=false uses cached copies when present. */
  load(network: boolean): Promise<void> {
    this.loadChain = this.loadChain.then(() => this.doLoad(network)).catch(() => {});
    return this.loadChain;
  }

  private async doLoad(network: boolean) {
    const cfg = this.state.config;
    const { src, tplPlaylist } = this.roles(cfg);
    if (!src) {
      this.set({ groups: [], status: '', matchStats: null });
      return;
    }
    this.set({ loading: true, error: null });
    const errors: string[] = [];
    try {
      for (const p of [src, tplPlaylist].filter((x): x is PlaylistSource => !!x)) {
        let cached = network ? null : await loadJson<CachedPlaylist>(`pl_${p.id}`);
        if (!cached) {
          try {
            cached = await this.downloadPlaylist(p, cfg.userAgent);
            await saveJson(`pl_${p.id}`, cached);
          } catch (e) {
            const msg = errText(e);
            errors.push(msg.startsWith(p.name) ? msg : `${p.name}: ${msg}`);
            cached = await loadJson<CachedPlaylist>(`pl_${p.id}`);
          }
        }
        if (cached) this.raw.set(p.id, cached);
      }

      // catch-up info for the stream provider (saved by the Xtream load above)
      this.xtream = src.type === 'xtream' ? await loadJson<XtreamContext>(`xt_${src.id}`) : null;

      this.rebuild();
      await this.loadGuide(network, errors);
      if (network && !errors.length) await setLastRefresh(Date.now());
    } catch (e) {
      errors.push(errText(e));
    } finally {
      this.set({ loading: false, status: '', error: errors.length ? errors.join('\n') : null });
    }
  }

  private async downloadPlaylist(p: PlaylistSource, ua: string): Promise<CachedPlaylist> {
    if (p.type === 'xtream') {
      try {
        const res = await loadXtream(p, ua, (status) => this.set({ status }));
        if (!res.channels.length) throw new Error('The provider returned no live channels.');
        await saveJson(`xt_${p.id}`, res.context);
        if (res.expires && res.expires - Date.now() < 7 * 86400000 && res.expires > Date.now()) {
          this.flash(`${p.name} subscription expires ${new Date(res.expires).toLocaleDateString()}`);
        }
        return { channels: res.channels, headerEpgUrls: [] };
      } catch (e) {
        // a rejected login won't work the other way either
        if (e instanceof XtreamLoginError) throw e;
        this.set({ status: `${p.name}: API didn’t work (${errText(e)}). Trying the M3U download…` });
      }
    }
    return this.downloadM3u(p, ua);
  }

  private async downloadM3u(p: PlaylistSource, ua: string): Promise<CachedPlaylist> {
    const parser = new M3uParser();
    const pipe = textPipeline((s) => parser.pushText(s));
    let bytes = 0;
    let lastUpdate = -1;
    this.set({ status: `Downloading ${p.name}… (some providers take a minute to start)` });
    await streamUrl(playlistUrl(p), {
      userAgent: ua,
      connectTimeoutMs: 120000,
      onChunk: (c) => {
        pipe.push(c);
        bytes += c.length;
        if (bytes - lastUpdate > 250_000) {
          lastUpdate = bytes;
          this.set({ status: `Downloading ${p.name}… ${(bytes / 1e6).toFixed(1)} MB, ${parser.channels.length} channels` });
        }
      },
    });
    pipe.end();
    parser.end();
    if (!parser.channels.length && !parser.vodMovies.length && !parser.vodEpisodes.length) {
      throw new Error('No channels found. Check the link or login.');
    }
    return {
      channels: parser.channels,
      headerEpgUrls: parser.headerEpgUrls,
      vodMovies: parser.vodMovies,
      vodEpisodes: parser.vodEpisodes,
    };
  }

  /** Rebuilds the lineup from cached playlists (no network). */
  rebuild() {
    const cfg = this.state.config;
    const { src, tplPlaylist, useLayout } = this.roles(cfg);
    const source = src ? this.raw.get(src.id)?.channels : undefined;
    if (!source) {
      this.set({ groups: [], matchStats: null });
      return;
    }
    let template: RawChannel[] | null = null;
    if (tplPlaylist) template = this.raw.get(tplPlaylist.id)?.channels ?? null;
    else if (useLayout && this.state.layout) template = layoutToRaw(this.state.layout);
    const xt = this.xtream;
    const result = buildLineup(source, template, cfg, (rc) => catchupForRaw(rc, xt));
    this.state = { ...this.state, groups: result.groups, matchStats: result.stats };
    this.remapGuide();
    this.set({ epgVersion: this.state.epgVersion + 1 });
  }

  // ---------- guide ----------
  private guideUrls(): string[] {
    const cfg = this.state.config;
    const { src, tplPlaylist } = this.roles(cfg);
    const urls: string[] = [];
    for (const p of [src, tplPlaylist]) {
      if (!p) continue;
      const u = guideUrlFor(p);
      if (u) urls.push(u);
      else urls.push(...(this.raw.get(p.id)?.headerEpgUrls ?? []));
    }
    urls.push(...cfg.extraEpgUrls);
    return Array.from(new Set(urls.map((u) => u.trim()).filter(Boolean)));
  }

  /** Channels whose guide data is worth keeping: visible groups and favorites. */
  private guideChannels(): Channel[] {
    const cfg = this.state.config;
    const fav = new Set(cfg.favorites);
    const out: Channel[] = [];
    for (const g of this.state.groups) {
      for (const c of g.channels) if (!g.hidden || fav.has(c.key)) out.push(c);
    }
    return out;
  }

  private async loadGuide(network: boolean, errors: string[]) {
    if (!network) {
      const cached = await loadJson<CachedGuide>('epg');
      if (cached) {
        this.guideSources = cached.sources.map((entries) => new Map(entries));
        this.programs = new Map(cached.programs);
        this.remapGuide();
        this.set({ epgVersion: this.state.epgVersion + 1 });
        return;
      }
    }
    const urls = this.guideUrls();
    if (!urls.length) return;
    const channels = this.guideChannels();
    const now = Date.now();
    const mapping = new Map<string, string>();
    const programs = new Map<string, Program[]>();
    const sources: Map<string, string[]>[] = [];
    const ua = this.state.config.userAgent;

    for (let i = 0; i < urls.length; i++) {
      this.set({ status: `Downloading guide${urls.length > 1 ? ` ${i + 1} of ${urls.length}` : ''}… (channels already work)` });
      const archiveFrom = new Map<string, number>();
      const parser = new XmltvParser({
        from: now - 3 * HOUR,
        to: now + 36 * HOUR,
        maxDesc: 280,
        fromFor: (id) => archiveFrom.get(id) ?? now - 3 * HOUR,
        resolve: (guideCh) => {
          const wanted = mapGuideSource(channels, guideCh, i, mapping);
          for (const c of channels) {
            if (!c.catchup) continue;
            const v = mapping.get(c.key);
            if (v && v.startsWith(`${i}|`)) {
              const id = v.slice(String(i).length + 1);
              archiveFrom.set(id, now - Math.min(c.catchup.days, 7) * 24 * HOUR);
            }
          }
          return wanted;
        },
      });
      const pipe = textPipeline((s) => parser.pushText(s));
      try {
        let bytes = 0;
        let last = 0;
        await streamUrl(urls[i], {
          userAgent: ua,
          connectTimeoutMs: 180000,
          stallTimeoutMs: 120000,
          onChunk: (c) => {
            pipe.push(c);
            bytes += c.length;
            if (bytes - last > 1_000_000) {
              last = bytes;
              this.set({ status: `Reading guide… ${(bytes / 1e6).toFixed(0)} MB (channels already work)` });
            }
          },
        });
        pipe.end();
        parser.end();
      } catch (e) {
        errors.push(`Guide (${hostOf(urls[i])}): ${errText(e)}`);
      }
      sources.push(parser.channels);
      for (const [id, list] of parser.programs) programs.set(`${i}|${id}`, list);
    }
    this.guideSources = sources;
    this.programs = programs;
    this.remapGuide();
    this.set({ epgVersion: this.state.epgVersion + 1, status: 'Saving guide…' });
    await saveJson('epg', {
      sources: sources.map((m) => Array.from(m.entries())),
      programs: Array.from(programs.entries()),
    } satisfies CachedGuide);
  }

  private remapGuide() {
    const map = new Map<string, string>();
    const channels = this.state.groups.flatMap((g) => g.channels);
    this.guideSources.forEach((src, i) => mapGuideSource(channels, src, i, map));
    this.epgMap = map;
  }

  programsFor(c: Channel): Program[] {
    const k = this.epgMap.get(c.key);
    return (k && this.programs.get(k)) || [];
  }

  nowNext(c: Channel, t = Date.now()): { now?: Program; next?: Program } {
    const list = this.programsFor(c);
    const i = list.findIndex((p) => p.start <= t && p.end > t);
    if (i >= 0) return { now: list[i], next: list[i + 1] };
    return { next: list.find((p) => p.start > t) };
  }

  // ---------- lineup helpers ----------
  visibleGroups(): Group[] {
    const { groups, config } = this.state;
    const vis = groups.filter((g) => !g.hidden);
    if (!config.favorites.length) return vis;
    const all = new Map(groups.flatMap((g) => g.channels).map((c) => [c.key, c] as const));
    const favs = config.favorites.map((k) => all.get(k)).filter((c): c is Channel => !!c);
    return favs.length ? [{ id: FAVORITES_ID, title: '★ Favorites', hidden: false, channels: favs }, ...vis] : vis;
  }

  channelsIn(groupId: string): Channel[] {
    const g = this.visibleGroups().find((x) => x.id === groupId) ?? this.state.groups.find((x) => x.id === groupId);
    return g ? g.channels : this.state.groups.flatMap((x) => x.channels);
  }

  findChannel(key: string): Channel | undefined {
    for (const g of this.state.groups) for (const c of g.channels) if (c.key === key) return c;
    return undefined;
  }

  groupTitle(id: string): string {
    if (id === FAVORITES_ID) return '★ Favorites';
    return this.state.config.groupRenames[id] || id;
  }

  xtreamContext() {
    return this.xtream;
  }

  // ---------- config changes ----------
  async updateConfig(fn: (c: Config) => Config, reload: 'none' | 'rebuild' | 'load' = 'rebuild') {
    const config = fn(this.state.config);
    this.set({ config });
    await saveConfig(config);
    this.sync?.schedulePush();
    if (reload === 'rebuild') this.rebuild();
    else if (reload === 'load') await this.load(false);
  }

  async savePlaylist(p: PlaylistSource) {
    await removeJson(`pl_${p.id}`);
    await removeJson(`xt_${p.id}`);
    await removeJson('epg');
    this.raw.delete(p.id);
    await this.updateConfig((c) => {
      const exists = c.playlists.some((x) => x.id === p.id);
      const playlists = exists ? c.playlists.map((x) => (x.id === p.id ? p : x)) : [...c.playlists, p];
      return { ...c, playlists, sourceId: c.sourceId ?? p.id };
    }, 'load');
  }

  async deletePlaylist(id: string) {
    await removeJson(`pl_${id}`);
    await removeJson(`xt_${id}`);
    await removeJson('epg');
    this.raw.delete(id);
    await this.updateConfig(
      (c) => ({
        ...c,
        playlists: c.playlists.filter((p) => p.id !== id),
        sourceId: c.sourceId === id ? null : c.sourceId,
        templateId: c.templateId === id ? null : c.templateId,
      }),
      'load',
    );
  }

  async setRoles(sourceId: string | null, templateId: string | null) {
    await removeJson('epg');
    await this.updateConfig((c) => ({ ...c, sourceId, templateId }), 'load');
  }

  /** Remembers the channel last watched (shown in the home preview). */
  setLastChannel(key: string, groupId: string) {
    const c = this.state.config;
    if (c.lastChannelKey === key && c.lastGroupId === groupId) return;
    void this.updateConfig((x) => ({ ...x, lastChannelKey: key, lastGroupId: groupId }), 'none');
  }

  toggleFavorite(key: string) {
    void this.updateConfig(
      (c) => ({
        ...c,
        favorites: c.favorites.includes(key) ? c.favorites.filter((k) => k !== key) : [...c.favorites, key],
      }),
      'none',
    );
  }

  moveChannel(key: string, groupId: string | null) {
    void this.updateConfig((c) => {
      const channelOverrides = { ...c.channelOverrides };
      if (groupId == null) delete channelOverrides[key];
      else channelOverrides[key] = groupId;
      return { ...c, channelOverrides };
    });
  }

  setGroupHidden(id: string, hidden: boolean) {
    void this.updateConfig((c) => ({
      ...c,
      hiddenGroups: hidden ? Array.from(new Set([...c.hiddenGroups, id])) : c.hiddenGroups.filter((g) => g !== id),
    }));
  }

  /** Hides every group whose shown name passes the test; returns how many. */
  hideGroupsMatching(test: (title: string) => boolean): number {
    const ids = this.state.groups.filter((g) => !g.hidden && test(g.title)).map((g) => g.id);
    if (ids.length) {
      void this.updateConfig((c) => ({ ...c, hiddenGroups: Array.from(new Set([...c.hiddenGroups, ...ids])) }));
    }
    return ids.length;
  }

  showAllGroups() {
    void this.updateConfig((c) => ({ ...c, hiddenGroups: [] }));
  }

  hideAllGroupsExcept(keep: string[]) {
    const keepSet = new Set(keep);
    void this.updateConfig((c) => ({
      ...c,
      hiddenGroups: this.state.groups.map((g) => g.id).filter((id) => !keepSet.has(id)),
    }));
  }

  renameGroup(id: string, title: string) {
    void this.updateConfig((c) => {
      const groupRenames = { ...c.groupRenames };
      if (!title.trim() || title.trim() === id) delete groupRenames[id];
      else groupRenames[id] = title.trim();
      return { ...c, groupRenames };
    });
  }

  moveGroup(id: string, delta: number | 'top') {
    const order = this.state.groups.map((g) => g.id);
    const i = order.indexOf(id);
    if (i < 0) return;
    order.splice(i, 1);
    const j = delta === 'top' ? 0 : Math.max(0, Math.min(order.length, i + delta));
    order.splice(j, 0, id);
    void this.updateConfig((c) => ({ ...c, groupOrder: order }));
  }

  resetCustomizations() {
    void this.updateConfig((c) => ({
      ...c,
      hiddenGroups: [],
      groupRenames: {},
      groupOrder: [],
      channelOverrides: {},
    }));
  }

  // ---------- layouts (share your organization with family) ----------
  currentLayout(name: string): Layout {
    return exportLayout(this.state.groups, name);
  }

  async importLayoutText(text: string) {
    const layout = parseLayout(text);
    await saveJson('layout', layout);
    this.set({ layout });
    await this.updateConfig((c) => ({ ...c, templateId: LAYOUT_TEMPLATE_ID }));
    this.sync?.schedulePush();
    this.flash(`Using layout “${layout.name}”`);
  }

  async importLayoutUrl(url: string) {
    const text = await fetchText(directDownloadLink(url), this.state.config.userAgent);
    await this.importLayoutText(checkNotWebPage(text));
  }

  async importSettingsUrl(url: string) {
    const text = await fetchText(directDownloadLink(url), this.state.config.userAgent);
    await this.importSettings(checkNotWebPage(text));
  }

  // ---------- settings backup ----------
  exportSettings(): string {
    return JSON.stringify({ lineupBackup: 1, config: this.state.config, layout: this.state.layout }, null, 2);
  }

  async importSettings(text: string) {
    const obj = JSON.parse(text);
    if (!obj || obj.lineupBackup !== 1 || !obj.config) throw new Error('This is not a Daly IPTV backup file.');
    const config: Config = { ...defaultConfig(), ...obj.config };
    if (obj.layout) {
      await saveJson('layout', obj.layout);
      this.set({ layout: obj.layout });
    }
    await clearCache();
    this.raw.clear();
    this.set({ config });
    await saveConfig(config);
    await this.load(true);
    this.flash('Settings restored');
  }

  async clearAllCaches() {
    await clearCache();
    this.raw.clear();
    this.programs.clear();
    await this.load(true);
  }

  // ---------- movies & shows ----------
  private vod: { sourceKey: string; source: VodSource } | null = null;
  private vodCache = new Map<string, Promise<unknown>>();
  private resume: ResumeMap | null = null;

  /** The playlist used for Movies & Shows. */
  vodPlaylist(): PlaylistSource | null {
    const cfg = this.state.config;
    return cfg.playlists.find((p) => p.id === cfg.vodSourceId) ?? this.roles(cfg).src;
  }

  vodAvailable(): boolean {
    const p = this.vodPlaylist();
    if (!p) return false;
    if (p.type === 'xtream') return true;
    const c = this.raw.get(p.id);
    return !!(c?.vodMovies?.length || c?.vodEpisodes?.length);
  }

  private vodSource(): VodSource | null {
    const p = this.vodPlaylist();
    if (!p) return null;
    const key = JSON.stringify([p.id, p.type, p.server, p.username, p.password, p.url, this.raw.has(p.id)]);
    if (this.vod?.sourceKey !== key) {
      this.vodCache.clear();
      const c = this.raw.get(p.id);
      const source =
        p.type === 'xtream'
          ? xtreamVod(p, this.state.config.userAgent)
          : m3uVod(c?.vodMovies ?? [], c?.vodEpisodes ?? []);
      this.vod = { sourceKey: key, source };
    }
    return this.vod.source;
  }

  private cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    let p = this.vodCache.get(key) as Promise<T> | undefined;
    if (!p) {
      p = load();
      this.vodCache.set(key, p);
      p.catch(() => this.vodCache.delete(key));
    }
    return p;
  }

  vodCategories(kind: VodKind): Promise<VodCategory[]> {
    const src = this.vodSource();
    if (!src) return Promise.resolve([]);
    return this.cached(`c:${kind}`, () => src.categories(kind));
  }

  vodItems(kind: VodKind, categoryId: string): Promise<VodItem[]> {
    const src = this.vodSource();
    if (!src) return Promise.resolve([]);
    return this.cached(`i:${kind}:${categoryId}`, () => src.items(kind, categoryId));
  }

  vodAll(kind: VodKind): Promise<VodItem[]> {
    const src = this.vodSource();
    if (!src) return Promise.resolve([]);
    return this.cached(`all:${kind}`, () => src.all(kind));
  }

  movieInfo(item: VodItem) {
    const src = this.vodSource();
    if (!src) return Promise.resolve({});
    return this.cached(`m:${item.id}`, () => src.movieInfo(item));
  }

  seriesInfo(item: VodItem): Promise<SeriesInfo> {
    const src = this.vodSource();
    if (!src) return Promise.resolve({ seasons: [] });
    return this.cached(`s:${item.id}`, () => src.series(item));
  }

  async resumeFor(url: string): Promise<{ pos: number; dur: number } | null> {
    if (!this.resume) this.resume = await loadResume();
    return this.resume[url] ?? null;
  }

  saveResumePoint(url: string, pos: number, dur: number) {
    if (!this.resume) return;
    // finished (or barely started) shows don't need a resume point
    // treat the last 2 minutes (or last 5% of something short) as finished
    if (pos < 30 || (dur > 0 && dur - pos < Math.min(120, dur * 0.05))) delete this.resume[url];
    else this.resume[url] = { pos, dur, at: Date.now() };
    void saveResume(this.resume);
    this.sync?.schedulePush(30000);
  }

  // ---------- account sync ----------
  get syncAvailable() {
    return syncConfigured;
  }

  private startSync() {
    if (!syncConfigured) return;
    this.sync = new Sync({
      snapshot: () => {
        // what follows you between devices (not which channel each screen is on)
        const { lastChannelKey: _a, lastGroupId: _b, ...shared } = this.state.config;
        return {
          config: JSON.stringify(shared),
          layout: this.state.layout ? JSON.stringify(this.state.layout) : '',
          resume: JSON.stringify(this.resume ?? {}),
        };
      },
      apply: (data) => this.applyCloud(data),
      onAccount: (account) => this.set({ account }),
      onStatus: (syncStatus) => this.set({ syncStatus }),
    });
    void this.sync.start();
  }

  private async applyCloud(data: CloudData) {
    if (data.config) {
      const remote = { ...defaultConfig(), ...JSON.parse(data.config) } as Config;
      const local = this.state.config;
      const config: Config = { ...remote, lastChannelKey: local.lastChannelKey, lastGroupId: local.lastGroupId };
      const sourcesChanged =
        JSON.stringify([local.playlists, local.sourceId, local.templateId, local.extraEpgUrls]) !==
        JSON.stringify([config.playlists, config.sourceId, config.templateId, config.extraEpgUrls]);
      if (data.layout) {
        try {
          const layout = JSON.parse(data.layout) as Layout;
          await saveJson('layout', layout);
          this.set({ layout });
        } catch {
          // ignore a damaged layout
        }
      }
      if (data.resume) {
        try {
          const remoteResume = JSON.parse(data.resume) as ResumeMap;
          if (!this.resume) this.resume = await loadResume();
          for (const [k, v] of Object.entries(remoteResume)) {
            if (!this.resume[k] || this.resume[k].at < v.at) this.resume[k] = v;
          }
          await saveResume(this.resume);
        } catch {
          // ignore
        }
      }
      this.set({ config });
      await saveConfig(config);
      if (sourcesChanged) {
        await removeJson('epg');
        await this.load(false);
      } else {
        this.rebuild();
      }
    }
  }

  private async accountAction(fn: (s: Sync) => Promise<void>) {
    if (!this.sync) throw new Error('Sync isn’t set up in this version of the app.');
    try {
      await fn(this.sync);
    } catch (e) {
      throw new Error(friendlyAuthError(e));
    }
  }

  signIn(email: string, password: string) {
    return this.accountAction((s) => s.signIn(email, password));
  }
  createAccount(email: string, password: string) {
    return this.accountAction((s) => s.createAccount(email, password));
  }
  resetPassword(email: string) {
    return this.accountAction((s) => s.resetPassword(email));
  }
  signOut() {
    return this.accountAction((s) => s.signOut());
  }
  syncNow() {
    return this.accountAction((s) => s.pullNow());
  }

  // ---------- recordings ----------
  get recordingSupported() {
    return RECORDING_SUPPORTED;
  }

  private async setRecordings(recordings: Recording[]) {
    this.set({ recordings });
    await saveRecordings(recordings);
  }

  private patchRecording(id: string, patch: Partial<Recording>) {
    void this.setRecordings(this.state.recordings.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  scheduleRecording(c: Channel, title: string, start: number, end: number) {
    const cfg = this.state.config;
    const rec: Recording = {
      id: uid(),
      channelKey: c.key,
      channelName: c.name,
      title,
      start: start - cfg.recordPaddingBeforeMin * 60000,
      end: end + cfg.recordPaddingAfterMin * 60000,
      url: c.url,
      backupUrl: c.backupUrl,
      status: 'scheduled',
    };
    void this.setRecordings([...this.state.recordings, rec]).then(() => this.tickRecordings());
    this.flash(start <= Date.now() ? `Recording ${title}` : `Scheduled: ${title}`);
  }

  isScheduled(c: Channel, p: Program): Recording | undefined {
    return this.state.recordings.find(
      (r) =>
        r.channelKey === c.key &&
        (r.status === 'scheduled' || r.status === 'recording') &&
        r.start <= p.start &&
        r.end >= p.end,
    );
  }

  stopRecording(id: string) {
    const ac = this.activeRecordings.get(id);
    if (ac) {
      this.patchRecording(id, { end: Date.now() });
      ac.abort();
    } else {
      this.patchRecording(id, { status: 'cancelled' });
    }
  }

  deleteRecording(id: string) {
    const r = this.state.recordings.find((x) => x.id === id);
    const active = this.activeRecordings.get(id);
    active?.abort();
    deleteRecordingFile(r?.file);
    // an in-progress file is still open for a moment after stopping
    if (active) setTimeout(() => deleteRecordingById(id), 2000);
    else deleteRecordingById(id);
    void this.setRecordings(this.state.recordings.filter((x) => x.id !== id));
  }

  /** After a restart: resume recordings still in progress, close out missed ones. */
  private recoverRecordings() {
    const now = Date.now();
    const recordings = this.state.recordings.map((r): Recording => {
      if (r.status === 'recording' && now >= r.end) {
        return { ...r, status: r.bytes ? 'done' : 'failed', error: r.bytes ? r.error : 'The app was closed.' };
      }
      if (r.status === 'recording') return { ...r, status: 'scheduled' };
      if (r.status === 'scheduled' && now >= r.end) {
        return { ...r, status: 'failed', error: 'The app was not running at the scheduled time.' };
      }
      return r;
    });
    void this.setRecordings(recordings);
  }

  private tickRecordings() {
    if (!RECORDING_SUPPORTED) return;
    const now = Date.now();
    for (const r of this.state.recordings) {
      if (r.status === 'scheduled' && r.start <= now && now < r.end && !this.activeRecordings.has(r.id)) {
        this.startRecording(r);
      } else if (r.status === 'scheduled' && now >= r.end) {
        this.patchRecording(r.id, { status: 'failed', error: 'The app was not running at the scheduled time.' });
      }
    }
  }

  private startRecording(r: Recording) {
    const ac = new AbortController();
    this.activeRecordings.set(r.id, ac);
    this.patchRecording(r.id, { status: 'recording' });
    const stopAt = setTimeout(() => ac.abort(), Math.max(0, r.end - Date.now()));
    runRecording(r, this.state.config.userAgent, ac.signal, (bytes) => this.patchRecording(r.id, { bytes }))
      .then(({ file, bytes }) => {
        const current = this.state.recordings.find((x) => x.id === r.id);
        if (current) this.patchRecording(r.id, { status: 'done', file, bytes });
        this.flash(`Recorded: ${r.title}`);
      })
      .catch((e) => {
        const current = this.state.recordings.find((x) => x.id === r.id);
        if (current) this.patchRecording(r.id, { status: 'failed', error: errText(e) });
      })
      .finally(() => {
        clearTimeout(stopAt);
        this.activeRecordings.delete(r.id);
      });
  }
}

/** Turns Google Drive / Dropbox share links into direct file downloads. */
export function directDownloadLink(url: string): string {
  const u = url.trim();
  const drive = /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([A-Za-z0-9_-]{10,})/.exec(u);
  if (drive) return `https://drive.usercontent.google.com/download?id=${drive[1]}&export=download&confirm=t`;
  if (/dropbox\.com\//.test(u)) return u.replace(/([?&])dl=0/, '$1dl=1').replace(/^(?!.*[?&]dl=1)(.*)$/, (m) => m + (m.includes('?') ? '&dl=1' : '?dl=1'));
  return u;
}

function checkNotWebPage(text: string): string {
  if (/^\s*</.test(text)) {
    throw new Error('That link opened a web page instead of the file. Make sure the file is shared as “Anyone with the link”, then try again.');
  }
  return text;
}

export function errText(e: unknown): string {
  if (e instanceof Error) return e.message;
  return String(e);
}

export const store = new Store();

export function useApp<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(store.subscribe, () => selector(store.getState()), () => selector(store.getState()));
}

export function newPlaylistId() {
  return uid();
}
