import { looseKey, strictKey } from './matcher';
import type { Channel } from '../types';

/**
 * Maps lineup channels to guide channel ids in one XMLTV source.
 * Results go into `result` as channelKey -> "sourceIndex|guideId".
 * Returns the guide ids that are needed from this source.
 */
export function mapGuideSource(
  channels: Channel[],
  guideChannels: Map<string, string[]>,
  sourceIndex: number,
  result: Map<string, string>,
): Set<string> {
  const idLower = new Map<string, string>();
  const byStrict = new Map<string, string>();
  const byLoose = new Map<string, string>();
  for (const [id, names] of guideChannels) {
    if (!idLower.has(id.toLowerCase())) idLower.set(id.toLowerCase(), id);
    for (const n of names) {
      const s = strictKey(n);
      if (s && !byStrict.has(s)) byStrict.set(s, id);
      const l = looseKey(n);
      if (l && !byLoose.has(l)) byLoose.set(l, id);
    }
  }
  const wanted = new Set<string>();
  for (const c of channels) {
    if (result.has(c.key)) continue;
    let id: string | undefined;
    for (const e of c.epgIds) {
      id = idLower.get(e.toLowerCase());
      if (id) break;
    }
    if (!id) {
      const s = strictKey(c.name);
      if (s) id = byStrict.get(s);
    }
    if (!id) {
      const l = looseKey(c.name);
      if (l) id = byLoose.get(l);
    }
    if (id) {
      result.set(c.key, `${sourceIndex}|${id}`);
      wanted.add(id);
    }
  }
  return wanted;
}
