import type { RawChannel } from '../types';

/** True if an M3U entry is a movie or show episode rather than a live channel. */
export function vodKindOfUrl(url: string): 'movie' | 'series' | null {
  const u = url.toLowerCase();
  if (/\/(movie|movies|vod)\//.test(u)) return 'movie';
  if (/\/series\//.test(u)) return 'series';
  return null;
}

const ATTR_RE = /([A-Za-z0-9_-]+)="([^"]*)"/g;

function attrs(line: string): Record<string, string> {
  const out: Record<string, string> = {};
  ATTR_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ATTR_RE.exec(line)) !== null) out[m[1].toLowerCase()] = m[2];
  return out;
}

/** Display name = text after the first comma that is outside quotes. */
function displayName(info: string): string {
  let inQuotes = false;
  for (let i = 0; i < info.length; i++) {
    const c = info[i];
    if (c === '"') inQuotes = !inQuotes;
    else if (c === ',' && !inQuotes) return info.slice(i + 1).trim();
  }
  return '';
}

/**
 * Streaming M3U parser: feed it text in pieces (pushText) so huge playlists
 * never need to sit in memory as one string.
 */
export class M3uParser {
  channels: RawChannel[] = [];
  /** Movie and show entries are kept apart from live channels (Movies / Shows sections). */
  vodMovies: RawChannel[] = [];
  vodEpisodes: RawChannel[] = [];
  headerEpgUrls: string[] = [];
  private buf = '';
  private info: string | null = null;
  private extGroup: string | null = null;

  pushText(s: string) {
    this.buf += s;
    let start = 0;
    let idx: number;
    while ((idx = this.buf.indexOf('\n', start)) >= 0) {
      this.line(this.buf.slice(start, idx));
      start = idx + 1;
    }
    this.buf = this.buf.slice(start);
  }

  end() {
    if (this.buf) this.line(this.buf);
    this.buf = '';
  }

  private line(raw: string) {
    const line = raw.trim();
    if (!line) return;
    const upper = line.slice(0, 8).toUpperCase();
    if (upper.startsWith('#EXTM3U')) {
      const a = attrs(line);
      const urls = [a['x-tvg-url'], a['url-tvg'], a['tvg-url']]
        .filter(Boolean)
        .flatMap((u) => u.split(','))
        .map((u) => u.trim())
        .filter(Boolean);
      this.headerEpgUrls.push(...urls);
    } else if (upper.startsWith('#EXTINF')) {
      this.info = line;
      this.extGroup = null;
    } else if (upper.startsWith('#EXTGRP:')) {
      this.extGroup = line.slice(8).trim();
    } else if (line.startsWith('#')) {
      // other directives (#EXTVLCOPT etc.) are ignored
    } else {
      if (this.info) {
        const ch = this.build(this.info, line);
        const kind = vodKindOfUrl(ch.url);
        if (kind === 'movie') this.vodMovies.push(ch);
        else if (kind === 'series') this.vodEpisodes.push(ch);
        else this.channels.push(ch);
      }
      this.info = null;
      this.extGroup = null;
    }
  }

  private build(info: string, url: string): RawChannel {
    const a = attrs(info);
    const name = displayName(info) || a['tvg-name'] || 'Unknown';
    const group = (a['group-title'] || this.extGroup || '').trim() || 'Uncategorized';
    const days = parseInt(a['catchup-days'] || a['timeshift'] || a['tvg-rec'] || '', 10);
    const ch: RawChannel = {
      name,
      tvgId: (a['tvg-id'] || '').trim(),
      tvgName: (a['tvg-name'] || '').trim(),
      logo: (a['tvg-logo'] || a['logo'] || '').trim(),
      group,
      url: url.trim(),
    };
    if (a['catchup'] || a['catchup-type'] || days > 0) {
      ch.catchup = (a['catchup'] || a['catchup-type'] || 'default').toLowerCase();
      ch.catchupDays = days > 0 ? days : 7;
      if (a['catchup-source']) ch.catchupSource = a['catchup-source'];
    }
    return ch;
  }
}

export function parseM3uText(text: string) {
  const p = new M3uParser();
  p.pushText(text);
  p.end();
  return p;
}
