// Movies and shows (VOD): loaded from the provider's Xtream API, or from
// movie/series entries found in an M3U playlist.
import { fetchText } from './stream';
import { xtreamBase } from './xtream';
import type { PlaylistSource, RawChannel } from '../types';

export type VodKind = 'movie' | 'series';

export interface VodCategory {
  id: string;
  name: string;
}

export interface VodItem {
  id: string;
  kind: VodKind;
  name: string;
  poster: string;
  categoryId: string;
  rating?: string;
  year?: string;
  plot?: string;
  url?: string; // movies only
}

export interface Episode {
  id: string;
  season: number;
  episode: number;
  title: string;
  url: string;
  plot?: string;
  poster?: string;
  duration?: string;
}

export interface SeriesInfo {
  plot?: string;
  cast?: string;
  genre?: string;
  year?: string;
  poster?: string;
  seasons: { number: number; episodes: Episode[] }[];
}

const enc = (s: string) => encodeURIComponent(s.trim());
const str = (v: unknown) => (v == null ? '' : String(v)).trim();

function yearOf(...vals: unknown[]): string | undefined {
  for (const v of vals) {
    const m = /(19|20)\d\d/.exec(str(v));
    if (m) return m[0];
  }
  return undefined;
}

function json(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('The provider’s reply couldn’t be read.');
  }
}

/** A provider's movie and show library. */
export interface VodSource {
  categories(kind: VodKind): Promise<VodCategory[]>;
  items(kind: VodKind, categoryId: string): Promise<VodItem[]>;
  /** Everything, for search. */
  all(kind: VodKind): Promise<VodItem[]>;
  movieInfo(item: VodItem): Promise<{ plot?: string; cast?: string; genre?: string; duration?: string; year?: string }>;
  series(item: VodItem): Promise<SeriesInfo>;
}

// ---------------------------------------------------------------- Xtream API

export function xtreamVod(p: PlaylistSource, ua: string): VodSource {
  const base = xtreamBase(p.server);
  const user = p.username.trim();
  const pass = p.password.trim();
  const api = `${base}/player_api.php?username=${enc(user)}&password=${enc(pass)}`;
  const get = async (q: string) => json(await fetchText(`${api}&${q}`, ua, undefined, { connectTimeoutMs: 45000, stallTimeoutMs: 90000 }));

  return {
    async categories(kind) {
      const data = await get(`action=${kind === 'movie' ? 'get_vod_categories' : 'get_series_categories'}`);
      if (!Array.isArray(data)) return [];
      return data.map((c: any) => ({ id: str(c.category_id), name: str(c.category_name) || 'Other' }));
    },

    async all(kind) {
      return this.items(kind, '');
    },

    async items(kind, categoryId) {
      const action = kind === 'movie' ? 'get_vod_streams' : 'get_series';
      const data = await get(categoryId ? `action=${action}&category_id=${enc(categoryId)}` : `action=${action}`);
      if (!Array.isArray(data)) return [];
      return data.map((v: any): VodItem => {
        if (kind === 'movie') {
          const id = str(v.stream_id);
          const ext = str(v.container_extension) || 'mp4';
          return {
            id,
            kind,
            name: str(v.name) || `Movie ${id}`,
            poster: str(v.stream_icon || v.cover),
            categoryId: categoryId || str(v.category_id),
            rating: str(v.rating) || undefined,
            year: yearOf(v.year, v.releaseDate, v.name),
            url: `${base}/movie/${enc(user)}/${enc(pass)}/${id}.${ext}`,
          };
        }
        const id = str(v.series_id);
        return {
          id,
          kind,
          name: str(v.name) || `Show ${id}`,
          poster: str(v.cover || v.stream_icon),
          categoryId: categoryId || str(v.category_id),
          rating: str(v.rating) || undefined,
          year: yearOf(v.releaseDate, v.release_date, v.year, v.name),
          plot: str(v.plot) || undefined,
        };
      });
    },

    async movieInfo(item) {
      const data = await get(`action=get_vod_info&vod_id=${enc(item.id)}`);
      const i = data?.info ?? {};
      return {
        plot: str(i.plot || i.description) || undefined,
        cast: str(i.cast || i.actors) || undefined,
        genre: str(i.genre) || undefined,
        duration: str(i.duration) || undefined,
        year: yearOf(i.releasedate, i.release_date, i.year),
      };
    },

    async series(item) {
      const data = await get(`action=get_series_info&series_id=${enc(item.id)}`);
      const info = data?.info ?? {};
      const eps = data?.episodes ?? {};
      const seasons: SeriesInfo['seasons'] = [];
      const lists: [string, any[]][] = Array.isArray(eps) ? [['1', eps]] : Object.entries(eps);
      for (const [num, list] of lists) {
        if (!Array.isArray(list)) continue;
        const n = Number(num) || 0;
        seasons.push({
          number: n,
          episodes: list
            .map((e: any): Episode => {
              const id = str(e.id);
              const ext = str(e.container_extension) || 'mp4';
              return {
                id,
                season: Number(e.season) || n,
                episode: Number(e.episode_num) || 0,
                title: str(e.title) || `Episode ${e.episode_num}`,
                url: `${base}/series/${enc(user)}/${enc(pass)}/${id}.${ext}`,
                plot: str(e.info?.plot) || undefined,
                poster: str(e.info?.movie_image) || undefined,
                duration: str(e.info?.duration) || undefined,
              };
            })
            .sort((a, b) => a.episode - b.episode),
        });
      }
      seasons.sort((a, b) => a.number - b.number);
      return {
        plot: str(info.plot) || item.plot,
        cast: str(info.cast) || undefined,
        genre: str(info.genre) || undefined,
        year: yearOf(info.releaseDate, info.release_date) ?? item.year,
        poster: str(info.cover) || item.poster,
        seasons,
      };
    },
  };
}

// ---------------------------------------------------------------- M3U playlists

const EP_RE = /^(.*?)[\s._-]*S(\d{1,2})\s*[._-]?\s*E(\d{1,3})\b(.*)$/i;

/** Builds a library from movie/series entries that were in an M3U file. */
export function m3uVod(movies: RawChannel[], episodes: RawChannel[]): VodSource {
  const cats = (list: RawChannel[]) => {
    const seen = new Map<string, VodCategory>();
    for (const r of list) if (!seen.has(r.group)) seen.set(r.group, { id: r.group, name: r.group });
    return Array.from(seen.values());
  };

  // group episodes into shows: "Show Name S01 E02 Title"
  const shows = new Map<string, { item: VodItem; eps: Episode[] }>();
  episodes.forEach((r, i) => {
    const m = EP_RE.exec(r.name);
    const show = (m ? m[1] : r.name).trim() || r.name;
    const key = `${r.group}\u0000${show.toLowerCase()}`;
    let entry = shows.get(key);
    if (!entry) {
      entry = {
        item: { id: key, kind: 'series', name: show, poster: r.logo, categoryId: r.group, year: yearOf(show) },
        eps: [],
      };
      shows.set(key, entry);
    }
    entry.eps.push({
      id: `${key}#${i}`,
      season: m ? Number(m[2]) : 1,
      episode: m ? Number(m[3]) : entry.eps.length + 1,
      title: (m ? m[4].replace(/^[\s._-]+/, '') : '') || (m ? `Episode ${Number(m[3])}` : r.name),
      url: r.url,
      poster: r.logo || undefined,
    });
  });

  return {
    async categories(kind) {
      return kind === 'movie' ? cats(movies) : cats(episodes);
    },
    async items(kind, categoryId) {
      if (kind === 'movie') {
        return movies
          .filter((r) => r.group === categoryId)
          .map((r, i) => ({
            id: `${categoryId}#${i}`,
            kind,
            name: r.name,
            poster: r.logo,
            categoryId,
            year: yearOf(r.name),
            url: r.url,
          }));
      }
      return Array.from(shows.values())
        .filter((s) => s.item.categoryId === categoryId)
        .map((s) => s.item);
    },
    async movieInfo() {
      return {};
    },
    async all(kind) {
      if (kind === 'movie') {
        return movies.map((r, i) => ({ id: `${r.group}#all${i}`, kind, name: r.name, poster: r.logo, categoryId: r.group, year: yearOf(r.name), url: r.url }));
      }
      return Array.from(shows.values()).map((x) => x.item);
    },
    async series(item) {
      const s = shows.get(item.id);
      const bySeason = new Map<number, Episode[]>();
      for (const e of s?.eps ?? []) {
        const list = bySeason.get(e.season);
        if (list) list.push(e);
        else bySeason.set(e.season, [e]);
      }
      return {
        poster: item.poster,
        seasons: Array.from(bySeason.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([number, eps]) => ({ number, episodes: eps.sort((a, b) => a.episode - b.episode) })),
      };
    },
  };
}

