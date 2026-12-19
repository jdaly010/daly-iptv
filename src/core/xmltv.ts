import type { Program } from '../types';

/** XMLTV time like "20261219183000 +0000" -> epoch ms. */
export function parseXmltvTime(s: string | undefined): number | null {
  if (!s) return null;
  const t = s.trim();
  if (t.length < 12) return null;
  const y = +t.slice(0, 4);
  const mo = +t.slice(4, 6);
  const d = +t.slice(6, 8);
  const h = +t.slice(8, 10);
  const mi = +t.slice(10, 12);
  const sec = t.length >= 14 && /\d\d/.test(t.slice(12, 14)) ? +t.slice(12, 14) : 0;
  if ([y, mo, d, h, mi, sec].some((n) => Number.isNaN(n))) return null;
  let ms = Date.UTC(y, mo - 1, d, h, mi, sec);
  const rest = t.slice(Math.min(14, t.length)).trim();
  const m = /^([+-])(\d\d):?(\d\d)/.exec(rest);
  if (m) {
    const sign = m[1] === '-' ? -1 : 1;
    ms -= sign * (+m[2] * 3600000 + +m[3] * 60000);
  }
  return ms;
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodeXml(s: string): string {
  let out = s;
  if (out.includes('<![CDATA[')) out = out.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  if (!out.includes('&')) return out.trim();
  return out
    .replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (all, e: string) => {
      if (e[0] === '#') {
        const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : all;
      }
      return ENT[e] ?? all;
    })
    .trim();
}

function attr(tag: string, name: string): string | undefined {
  const re = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`);
  const m = re.exec(tag);
  if (!m) return undefined;
  return decodeXml(m[2] ?? m[3] ?? '');
}

function firstChild(body: string, tag: string): string | undefined {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`);
  const m = re.exec(body);
  return m ? decodeXml(m[1]) : undefined;
}

function allChildren(body: string, tag: string): string[] {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g');
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) out.push(decodeXml(m[1]));
  return out;
}

export interface XmltvOptions {
  from: number; // keep programmes ending after this
  to: number; // ...and starting before this
  /** Called once, when the first programme appears: return the channel ids to keep. */
  resolve: (channels: Map<string, string[]>) => Set<string>;
  /** Earliest start to keep for a given channel id (lets catch-up channels keep older shows). */
  fromFor?: (id: string) => number;
  maxDesc?: number;
}

/**
 * Streaming XMLTV parser: feed text with pushText(). Keeps only programmes
 * for wanted channels inside the time window, so 100MB+ guides stay small.
 */
export class XmltvParser {
  channels = new Map<string, string[]>();
  programs = new Map<string, Program[]>();
  private buf = '';
  private wanted: Set<string> | null = null;

  constructor(private opts: XmltvOptions) {}

  pushText(s: string) {
    this.buf += s;
    this.drain(false);
  }

  end() {
    this.drain(true);
    this.buf = '';
    for (const list of this.programs.values()) list.sort((a, b) => a.start - b.start);
  }

  private drain(final: boolean) {
    let pos = 0;
    const buf = this.buf;
    // cached search results: -2 = not searched yet, -1 = not in this buffer
    let ci = -2;
    let pi = -2;
    for (;;) {
      if (ci !== -1 && ci < pos) ci = buf.indexOf('<channel', pos);
      if (pi !== -1 && pi < pos) pi = buf.indexOf('<programme', pos);
      let start: number;
      let isProg: boolean;
      if (ci < 0 && pi < 0) {
        // keep a short tail in case a tag name is split across chunks
        pos = Math.max(pos, buf.length - 16);
        break;
      }
      if (pi < 0 || (ci >= 0 && ci < pi)) {
        start = ci;
        isProg = false;
      } else {
        start = pi;
        isProg = true;
      }
      const openEnd = buf.indexOf('>', start);
      if (openEnd < 0) {
        pos = start;
        break;
      }
      const openTag = buf.slice(start, openEnd + 1);
      const nameEnd = isProg ? 10 : 8;
      const nextChar = openTag[nameEnd];
      if (nextChar !== ' ' && nextChar !== '>' && nextChar !== '\t' && nextChar !== '\n' && nextChar !== '\r' && nextChar !== '/') {
        // e.g. <channels> wrapper: not an element we care about
        pos = start + nameEnd;
        continue;
      }
      const selfClosing = openTag.endsWith('/>');
      let elemEnd: number;
      let body = '';
      if (selfClosing) {
        elemEnd = openEnd + 1;
      } else {
        const closeTag = isProg ? '</programme>' : '</channel>';
        const ce = buf.indexOf(closeTag, openEnd);
        if (ce < 0) {
          pos = start;
          break;
        }
        elemEnd = ce + closeTag.length;
        body = buf.slice(openEnd + 1, ce);
      }
      if (isProg) this.programme(openTag, body);
      else this.channel(openTag, body);
      pos = elemEnd;
    }
    this.buf = final ? '' : buf.slice(pos);
  }

  private channel(openTag: string, body: string) {
    const id = attr(openTag, 'id');
    if (!id) return;
    const names = allChildren(body, 'display-name').filter((n) => n);
    const prev = this.channels.get(id);
    this.channels.set(id, prev ? prev.concat(names) : names);
  }

  private programme(openTag: string, body: string) {
    if (!this.wanted) this.wanted = this.opts.resolve(this.channels);
    const ch = attr(openTag, 'channel');
    if (!ch || !this.wanted.has(ch)) return;
    const start = parseXmltvTime(attr(openTag, 'start'));
    if (start == null) return;
    const end = parseXmltvTime(attr(openTag, 'stop')) ?? start + 3600000;
    const from = this.opts.fromFor ? this.opts.fromFor(ch) : this.opts.from;
    if (end <= from || start >= this.opts.to) return;
    const title = firstChild(body, 'title') || 'Untitled';
    let desc = firstChild(body, 'desc');
    const max = this.opts.maxDesc ?? 280;
    if (desc && desc.length > max) desc = desc.slice(0, max - 1) + '…';
    const p: Program = { start, end, title };
    if (desc) p.desc = desc;
    const list = this.programs.get(ch);
    if (list) list.push(p);
    else this.programs.set(ch, [p]);
  }
}
