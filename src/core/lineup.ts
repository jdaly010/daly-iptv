import { looseKey, strictKey } from './matcher';
import {
  CatchupInfo,
  Channel,
  Config,
  Group,
  Layout,
  RawChannel,
  UNMATCHED_PREFIX,
} from '../types';

interface Hit {
  group: string;
  order: number;
  url: string;
  tvgId: string;
  logo: string;
}

/** Index of the well-organized "template" playlist (or a shared layout). */
export class TemplateIndex {
  readonly groupRank = new Map<string, number>();
  private byStrict = new Map<string, Hit>();
  private byId = new Map<string, Hit>();
  private byLoose = new Map<string, Hit>();

  constructor(template: RawChannel[]) {
    template.forEach((rc, i) => {
      if (!this.groupRank.has(rc.group)) this.groupRank.set(rc.group, this.groupRank.size);
      const hit: Hit = { group: rc.group, order: i, url: rc.url, tvgId: rc.tvgId, logo: rc.logo };
      const put = (m: Map<string, Hit>, k: string) => {
        if (k && !m.has(k)) m.set(k, hit);
      };
      put(this.byStrict, strictKey(rc.name));
      if (rc.tvgName) put(this.byStrict, strictKey(rc.tvgName));
      if (rc.tvgId) put(this.byId, rc.tvgId.toLowerCase());
      put(this.byLoose, looseKey(rc.name));
    });
  }

  find(rc: RawChannel): Hit | undefined {
    const s = strictKey(rc.name);
    if (s && this.byStrict.has(s)) return this.byStrict.get(s);
    if (rc.tvgName) {
      const t = strictKey(rc.tvgName);
      if (t && this.byStrict.has(t)) return this.byStrict.get(t);
    }
    if (rc.tvgId && this.byId.has(rc.tvgId.toLowerCase())) return this.byId.get(rc.tvgId.toLowerCase());
    const l = looseKey(rc.name);
    if (l && this.byLoose.has(l)) return this.byLoose.get(l);
    return undefined;
  }
}

export interface BuildResult {
  groups: Group[];
  stats: string | null;
}

export function layoutToRaw(layout: Layout): RawChannel[] {
  const out: RawChannel[] = [];
  for (const g of layout.groups) {
    for (const name of g.channels) {
      out.push({ name, tvgId: '', tvgName: '', logo: '', group: g.name, url: '' });
    }
  }
  return out;
}

/**
 * Builds the lineup: streams come from `source`; groups and order come from
 * `template` when given; then the user's own edits (moves, renames, order,
 * hidden groups) are applied on top.
 */
export function buildLineup(
  source: RawChannel[],
  template: RawChannel[] | null,
  cfg: Config,
  catchupFor: (rc: RawChannel) => CatchupInfo | undefined = () => undefined,
): BuildResult {
  const index = template && template.length ? new TemplateIndex(template) : null;
  const sourceGroupRank = new Map<string, number>();
  for (const rc of source) if (!sourceGroupRank.has(rc.group)) sourceGroupRank.set(rc.group, sourceGroupRank.size);

  const usedKeys = new Map<string, number>();
  const entries: { ch: Channel; a: number; b: number }[] = [];
  let matched = 0;

  source.forEach((rc, i) => {
    const base = rc.name.trim().toLowerCase();
    const n = (usedKeys.get(base) ?? 0) + 1;
    usedKeys.set(base, n);
    const key = n === 1 ? base : `${base}#${n}`;

    const hit = index ? index.find(rc) : undefined;
    if (hit) matched++;
    let natural: string | null;
    if (hit) natural = hit.group;
    else if (!index) natural = rc.group;
    else if (cfg.hideUnmatched) natural = null;
    else natural = UNMATCHED_PREFIX + rc.group;

    const override = cfg.channelOverrides[key];
    const groupId = override ?? natural;
    if (groupId == null) return;

    const ch: Channel = {
      key,
      name: rc.name,
      logo: rc.logo || hit?.logo || '',
      group: groupId,
      url: rc.url,
      backupUrl: cfg.useBackupStreams && hit?.url && hit.url !== rc.url ? hit.url : undefined,
      epgIds: Array.from(new Set([rc.tvgId, hit?.tvgId ?? ''].filter((x) => x))),
      matched: !!hit,
      originalGroup: rc.group,
      catchup: catchupFor(rc),
    };
    const a = override != null ? 2_000_000_000 : hit ? hit.order : 1_000_000 + i;
    entries.push({ ch, a, b: i });
  });

  const customRank = new Map<string, number>();
  cfg.groupOrder.forEach((g, i) => customRank.set(g, i));
  const groupRank = (id: string): number => {
    const custom = customRank.get(id);
    if (custom != null) return -10_000_000 + custom;
    if (index) {
      const t = index.groupRank.get(id);
      if (t != null) return t;
      if (id.startsWith(UNMATCHED_PREFIX)) {
        const s = sourceGroupRank.get(id.slice(UNMATCHED_PREFIX.length));
        if (s != null) return 1_000_000 + s;
      }
    } else {
      const s = sourceGroupRank.get(id);
      if (s != null) return s;
    }
    return 5_000_000;
  };

  const byGroup = new Map<string, { ch: Channel; a: number; b: number }[]>();
  for (const e of entries) {
    const list = byGroup.get(e.ch.group);
    if (list) list.push(e);
    else byGroup.set(e.ch.group, [e]);
  }

  const hidden = new Set(cfg.hiddenGroups);
  const groups: Group[] = Array.from(byGroup.entries())
    .map(([id, list]) => ({ id, list }))
    .sort((x, y) => groupRank(x.id) - groupRank(y.id) || x.id.localeCompare(y.id))
    .map(({ id, list }) => ({
      id,
      title: cfg.groupRenames[id] || id,
      hidden: hidden.has(id),
      channels: list.sort((p, q) => p.a - q.a || p.b - q.b).map((e) => e.ch),
    }));

  const stats = index
    ? `Matched ${matched} of ${source.length} channels to your template layout.`
    : null;
  return { groups, stats };
}

/** Exports the current lineup as a shareable layout (no links, no logins). */
export function exportLayout(groups: Group[], name: string): Layout {
  return {
    version: 1,
    name,
    groups: groups
      .filter((g) => !g.hidden)
      .map((g) => ({ name: g.title, channels: g.channels.map((c) => c.name) })),
  };
}

export function parseLayout(text: string): Layout {
  const obj = JSON.parse(text);
  if (!obj || !Array.isArray(obj.groups)) throw new Error('This is not a Daly IPTV layout file.');
  return {
    version: 1,
    name: String(obj.name || 'Shared layout'),
    groups: obj.groups.map((g: any) => ({
      name: String(g.name),
      channels: Array.isArray(g.channels) ? g.channels.map(String) : [],
    })),
  };
}
