// Turns channel names from different providers into comparable keys,
// so "US: ESPN FHD", "ESPN ᴴᴰ" and "ESPN (US)" all line up.

const PREFIX_RE = /^\s*\|?\s*(?:[[(]\s*[a-z]{2,4}\s*[\])]|[a-z]{2,4}\s*[:|]|[a-z]{2,4}\s+-\s+)\s*/;
const NON_ALNUM_RE = /[^a-z0-9]+/;
const MARKS_RE = /[\u0300-\u036f]/g;

const NOISE = new Set([
  'hd', 'fhd', 'uhd', 'sd', 'hq', 'lq', '4k', '8k', 'hevc', 'h264', 'h265', 'x264', 'x265',
  '1080p', '1080i', '720p', '2160p', '1080', '720', '50fps', '60fps', 'fps', 'backup', 'vip',
  'raw', 'tv', 'channel', 'hdr',
]);

const COUNTRIES = new Set([
  'us', 'usa', 'uk', 'gb', 'ca', 'au', 'nz', 'ie', 'de', 'fr', 'es', 'it', 'nl', 'be', 'pt',
  'mx', 'br', 'ar', 'in', 'pk', 'za', 'int', 'en', 'eng', 'latino', 'lat',
]);

function tokens(name: string): string[] {
  let s = name;
  try {
    s = s.normalize('NFKD').replace(MARKS_RE, '');
  } catch {
    // engines without Unicode normalization: odd characters are stripped below anyway
  }
  s = s.toLowerCase();
  s = s.replace(/&/g, ' and ').replace(/\+/g, ' plus ');
  s = s.replace(PREFIX_RE, '');
  return s.split(NON_ALNUM_RE).filter((t) => t.length > 0 && !NOISE.has(t));
}

/** Strict key: quality tags and punctuation removed. */
export function strictKey(name: string): string {
  return tokens(name).join('');
}

/** Loose key: also drops country tags like "US", "UK". */
export function looseKey(name: string): string {
  return tokens(name)
    .filter((t) => !COUNTRIES.has(t))
    .join('');
}
