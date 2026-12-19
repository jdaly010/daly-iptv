import { fetchText } from './stream';
import type { XtreamContext } from './catchup';
import type { PlaylistSource, RawChannel } from '../types';

export function xtreamBase(server: string): string {
  const s = server.trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(s) ? s : `http://${s}`;
}

const enc = (s: string) => encodeURIComponent(s.trim());

export function playlistUrl(p: PlaylistSource): string {
  if (p.type === 'xtream') {
    return `${xtreamBase(p.server)}/get.php?username=${enc(p.username)}&password=${enc(p.password)}&type=m3u_plus&output=ts`;
  }
  return p.url.trim();
}

export function guideUrlFor(p: PlaylistSource): string {
  if (p.epgUrl.trim()) return p.epgUrl.trim();
  if (p.type === 'xtream') {
    return `${xtreamBase(p.server)}/xmltv.php?username=${enc(p.username)}&password=${enc(p.password)}`;
  }
  return '';
}

/** The provider said no: wrong login, expired, banned. Retrying another way won't help. */
export class XtreamLoginError extends Error {}

function parseJson(text: string, what: string): any {
  const t = text.trim();
  if (!t) throw new Error(`The provider sent an empty reply for ${what}.`);
  try {
    return JSON.parse(t);
  } catch {
    if (/<html|<!doctype/i.test(t.slice(0, 200))) {
      throw new Error(`The provider sent a web page instead of ${what}. Check the server address (include the port, e.g. :8080).`);
    }
    throw new Error(`The provider's reply for ${what} couldn't be read.`);
  }
}

function clockOffset(si: any): number {
  if (si?.time_now && si?.timestamp_now) {
    const local = Date.parse(String(si.time_now).replace(' ', 'T') + 'Z');
    if (!Number.isNaN(local)) {
      // round to the nearest 15 minutes: time zones are whole quarter hours
      const raw = local - Number(si.timestamp_now) * 1000;
      return Math.round(raw / 900000) * 900000;
    }
  }
  return 0;
}

export interface XtreamLoad {
  channels: RawChannel[];
  context: XtreamContext;
  expires?: number; // ms
}

/**
 * Loads live channels through the Xtream Codes API (player_api.php), the way
 * TiviMate and most players do. Faster than the M3U download, which many
 * providers throttle or switch off.
 */
export async function loadXtream(
  p: PlaylistSource,
  userAgent: string,
  onStatus: (s: string) => void = () => {},
): Promise<XtreamLoad> {
  const base = xtreamBase(p.server);
  const user = p.username.trim();
  const pass = p.password.trim();
  const auth = `username=${enc(user)}&password=${enc(pass)}`;
  const api = `${base}/player_api.php?${auth}`;

  onStatus(`Logging in to ${p.name}…`);
  const info = parseJson(await fetchText(api, userAgent), 'the login check');
  const ui = info?.user_info;
  if (!ui || Number(ui.auth) === 0) throw new XtreamLoginError(`${p.name}: the provider rejected the username or password.`);
  const status = String(ui.status || 'Active');
  if (status.toLowerCase() !== 'active') throw new XtreamLoginError(`${p.name}: account status is “${status}” (it may have expired).`);
  const expires = ui.exp_date ? Number(ui.exp_date) * 1000 : undefined;

  onStatus(`Loading ${p.name} categories…`);
  const cats = parseJson(await fetchText(`${api}&action=get_live_categories`, userAgent), 'the category list');
  const catName = new Map<string, string>();
  const catRank = new Map<string, number>();
  if (Array.isArray(cats)) {
    cats.forEach((c: any, i: number) => {
      catName.set(String(c.category_id), String(c.category_name ?? 'Uncategorized').trim() || 'Uncategorized');
      catRank.set(String(c.category_id), i);
    });
  }

  onStatus(`Loading ${p.name} channels…`);
  const streams = parseJson(
    await fetchText(`${api}&action=get_live_streams`, userAgent, undefined, { stallTimeoutMs: 90000 }),
    'the channel list',
  );
  if (!Array.isArray(streams)) throw new Error(`${p.name}: the provider didn’t return a channel list.`);

  const archive: Record<string, number> = {};
  const rows = streams
    .filter((s: any) => s && s.stream_id != null && (s.stream_type == null || s.stream_type === 'live' || s.stream_type === 'created_live'))
    .map((s: any) => {
      const id = String(s.stream_id);
      const cat = String(s.category_id ?? (Array.isArray(s.category_ids) ? s.category_ids[0] : '') ?? '');
      if (Number(s.tv_archive) === 1) archive[id] = Number(s.tv_archive_duration) || 3;
      const ch: RawChannel = {
        name: String(s.name ?? '').trim() || `Channel ${id}`,
        tvgId: String(s.epg_channel_id ?? '').trim(),
        tvgName: '',
        logo: String(s.stream_icon ?? '').trim(),
        group: catName.get(cat) ?? 'Uncategorized',
        url: `${base}/live/${enc(user)}/${enc(pass)}/${id}.ts`,
      };
      return { ch, rank: catRank.get(cat) ?? 1e9, num: Number(s.num) || 0 };
    });
  rows.sort((a, b) => a.rank - b.rank || a.num - b.num);

  return {
    channels: rows.map((r) => r.ch),
    context: { base, username: user, password: pass, serverOffsetMs: clockOffset(info?.server_info), archive },
    expires,
  };
}
