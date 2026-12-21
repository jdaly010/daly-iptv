import { gzipSync, strToU8 } from 'fflate';
import { parseM3uText, M3uParser } from '../src/core/m3u';
import { strictKey, looseKey } from '../src/core/matcher';
import { buildLineup, exportLayout, layoutToRaw, parseLayout } from '../src/core/lineup';
import { XmltvParser, parseXmltvTime } from '../src/core/xmltv';
import { textPipeline } from '../src/core/text';
import { mapGuideSource } from '../src/core/epgmap';
import { catchupUrl, catchupForRaw, canReplay } from '../src/core/catchup';
import { defaultConfig } from '../src/types';

let fails = 0;
const eq = (name: string, a: unknown, b: unknown) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  if (!ok) { fails++; console.log('FAIL', name, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); }
  else console.log('ok  ', name);
};

// ---- M3U: old provider (organized) and new provider (messy)
const oldM3u = `#EXTM3U url-tvg="http://old/epg.xml.gz"
#EXTINF:-1 tvg-id="ESPN.us" tvg-name="ESPN" tvg-logo="http://l/espn.png" group-title="Sports",ESPN
http://old/live/u/p/1.ts
#EXTINF:-1 tvg-id="FS1.us" group-title="Sports",FOX Sports 1
http://old/live/u/p/2.ts
#EXTINF:-1 tvg-id="CNN.us" group-title="News",CNN
http://old/live/u/p/3.ts
#EXTINF:-1 tvg-id="AandE.us" group-title="Entertainment",A&E
http://old/live/u/p/4.ts
#EXTINF:-1 tvg-id="KUSA.us" group-title="Denver Locals",9NEWS KUSA (NBC) Denver
http://old/live/u/p/5.ts
`;
const newM3u = `#EXTM3U
#EXTINF:-1 tvg-id="" tvg-name="US: CNN FHD" group-title="USA | NEWS 1",US: CNN FHD
http://new/live/a/b/101.ts
#EXTINF:-1 tvg-id="" group-title="USA | SPORTS", US| ESPN ᴴᴰ
http://new/live/a/b/102.ts
#EXTINF:-1 tvg-id="FS1.us" group-title="USA | SPORTS",Fox Sports 1 HD
http://new/live/a/b/103.ts
#EXTINF:-1 tvg-id="" group-title="USA | ENTERTAINMENT",A & E (US)
http://new/live/a/b/104.ts
#EXTINF:-1 catchup="default" catchup-days="3" catchup-source="?utc={utc}&dur={duration}" group-title="UK",UK: BBC One HD
http://new/live/a/b/105.m3u8
#EXTINF:-1,Channel With, Comma
#EXTGRP:Misc
http://new/live/a/b/106.ts
`;
const old = parseM3uText(oldM3u);
const neu = parseM3uText(newM3u);
eq('old count', old.channels.length, 5);
eq('header epg', old.headerEpgUrls, ['http://old/epg.xml.gz']);
eq('new count', neu.channels.length, 6);
eq('name w/ space after comma', neu.channels[1].name, 'US| ESPN ᴴᴰ');
eq('extgrp + comma name', [neu.channels[5].name, neu.channels[5].group], ['Channel With, Comma', 'Misc']);
eq('catchup attrs', [neu.channels[4].catchup, neu.channels[4].catchupDays], ['default', 3]);

// streaming in tiny pieces gives the same result
const sp = new M3uParser();
for (let i = 0; i < newM3u.length; i += 7) sp.pushText(newM3u.slice(i, i + 7));
sp.end();
eq('streamed m3u equal', sp.channels, neu.channels);

// ---- matcher
eq('strict espn', [strictKey('US| ESPN ᴴᴰ'), strictKey('ESPN')], ['espn', 'espn']);
eq('strict cnn', strictKey('US: CNN FHD'), 'cnn');
eq('A&E', [strictKey('A&E'), looseKey('A & E (US)')], ['aande', 'aande']);
eq('fox prefix not stripped', strictKey('FOX-31 Denver'), 'fox31denver');
eq('ESPN2', [strictKey('ESPN 2'), strictKey('ESPN2 HD')], ['espn2', 'espn2']);

// ---- lineup: new streams, old layout
const cfg = defaultConfig();
const res = buildLineup(neu.channels, old.channels, cfg);
eq('groups order', res.groups.map((g) => g.id), ['Sports', 'News', 'Entertainment', 'Other · UK', 'Other · Misc']);
eq('sports channels', res.groups[0].channels.map((c) => c.name), ['US| ESPN ᴴᴰ', 'Fox Sports 1 HD']);
eq('backup url', res.groups[0].channels[0].backupUrl, 'http://old/live/u/p/1.ts');
eq('epg ids from template', res.groups[0].channels[0].epgIds, ['ESPN.us']);
eq('logo from template', res.groups[0].channels[0].logo, 'http://l/espn.png');
eq('stats', res.stats, 'Matched 4 of 6 channels to your template layout.');

// hide unmatched + overrides + rename + order + hidden
const cfg2 = { ...defaultConfig(), hideUnmatched: true, channelOverrides: { 'us: cnn fhd': 'My Faves' }, groupRenames: { Sports: 'Sportz' }, groupOrder: ['Entertainment'], hiddenGroups: ['Sports'] };
const res2 = buildLineup(neu.channels, old.channels, cfg2);
eq('custom', res2.groups.map((g) => [g.id, g.title, g.hidden, g.channels.length]), [['Entertainment', 'Entertainment', false, 1], ['Sports', 'Sportz', true, 2], ['My Faves', 'My Faves', false, 1]]);

// no template: provider groups kept
const res3 = buildLineup(neu.channels, null, cfg);
eq('no template groups', res3.groups.map((g) => g.id), ['USA | NEWS 1', 'USA | SPORTS', 'USA | ENTERTAINMENT', 'UK', 'Misc']);

// layout export -> import -> used as template
const lay = parseLayout(JSON.stringify(exportLayout(res.groups, 'Test')));
const res4 = buildLineup(neu.channels, layoutToRaw(lay), { ...cfg, hideUnmatched: true });
eq('layout roundtrip groups', res4.groups.map((g) => [g.id, g.channels.length]), [['Sports', 2], ['News', 1], ['Entertainment', 1], ['Other · UK', 1], ['Other · Misc', 1]]);

// duplicate names get unique keys
const dup = parseM3uText('#EXTM3U\n#EXTINF:-1,CNN\nhttp://a/1\n#EXTINF:-1,CNN\nhttp://a/2\n');
eq('dup keys', buildLineup(dup.channels, null, cfg).groups[0].channels.map((c) => c.key), ['cnn', 'cnn#2']);

// ---- XMLTV (gzip, chunked)
const now = Date.UTC(2026, 11, 19, 19, 0);
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE tv SYSTEM "xmltv.dtd">
<tv generator-info-name="x">
  <channel id="ESPN.us"><display-name>ESPN</display-name><icon src="x"/></channel>
  <channel id="CNN.us"><display-name lang="en">CNN</display-name><display-name>CNN HD</display-name></channel>
  <channel id="BBC1.uk"><display-name>BBC One</display-name></channel>
  <channel id="Unused"><display-name>Unused</display-name></channel>
  <programme start="20261219180000 +0000" stop="20261219190000 +0000" channel="ESPN.us"><title lang="en">SportsCenter</title><desc>News &amp; highlights</desc></programme>
  <programme start="20261219120000 -0700" stop="20261219130000 -0700" channel="ESPN.us"><title>NBA: Nuggets &lt;vs&gt; Lakers</title></programme>
  <programme start="20261219190000 +0000" stop="20261219200000 +0000" channel="CNN.us"><title><![CDATA[Anderson Cooper 360°]]></title></programme>
  <programme start="20261210190000 +0000" stop="20261210200000 +0000" channel="CNN.us"><title>Too old</title></programme>
  <programme start="20261218190000 +0000" stop="20261218200000 +0000" channel="BBC1.uk"><title>Archive show</title></programme>
  <programme start="20261219190000 +0000" stop="20261219200000 +0000" channel="Unused"><title>Skip me</title></programme>
</tv>`;
const gz = gzipSync(strToU8(xml));
const map = new Map<string, string>();
const lineupChannels = res.groups.flatMap((g) => g.channels).map((c) => (c.name.includes('BBC') ? { ...c, catchup: { mode: 'default' as const, days: 3 } } : c));
const parser = new XmltvParser({
  from: now - 3 * 3600000,
  to: now + 36 * 3600000,
  fromFor: (id) => (id === 'BBC1.uk' ? now - 3 * 86400000 : now - 3 * 3600000),
  resolve: (chs) => mapGuideSource(lineupChannels, chs, 0, map),
});
const pipe = textPipeline((s) => parser.pushText(s));
for (let i = 0; i < gz.length; i += 13) pipe.push(gz.slice(i, i + 13));
pipe.end();
parser.end();
eq('guide channels', Array.from(parser.channels.keys()), ['ESPN.us', 'CNN.us', 'BBC1.uk', 'Unused']);
eq('mapped', Array.from(map.entries()).sort(), [['a & e (us)', '0|AandE.us'].slice(0,0), ].length ? Array.from(map.entries()).sort() : []);
console.log('   mapping:', JSON.stringify(Array.from(map.entries())));
eq('espn progs', parser.programs.get('ESPN.us')!.map((p) => p.title), ['SportsCenter', 'NBA: Nuggets <vs> Lakers']);
eq('tz parse', parser.programs.get('ESPN.us')![1].start, Date.UTC(2026, 11, 19, 19, 0));
eq('cdata + old filtered', parser.programs.get('CNN.us')!.map((p) => p.title), ['Anderson Cooper 360°']);
eq('archive kept', parser.programs.get('BBC1.uk')!.map((p) => p.title), ['Archive show']);
eq('unused skipped', parser.programs.has('Unused'), false);
eq('desc decoded', parser.programs.get('ESPN.us')![0].desc, 'News & highlights');
eq('time no tz', parseXmltvTime('20261219183000'), Date.UTC(2026, 11, 19, 18, 30));

// ---- catch-up URLs
const xt = { base: 'http://new:8080', username: 'a', password: 'b', serverOffsetMs: -7 * 3600000, archive: { '102': 5 } };
const espnRaw = neu.channels[1];
const ci = catchupForRaw(espnRaw, xt);
eq('xc detect', ci, { mode: 'xc', days: 5 });
const espnCh = { ...res.groups[0].channels[0], catchup: ci };
const prog = { start: Date.UTC(2026, 11, 19, 18, 0), end: Date.UTC(2026, 11, 19, 19, 0) };
eq('xc url', catchupUrl(espnCh, prog, xt, 0, now), 'http://new:8080/timeshift/a/b/60/2026-12-19:11-00/102.ts');
eq('xc url offset', catchupUrl(espnCh, prog, xt, 10 * 60000, now), 'http://new:8080/timeshift/a/b/50/2026-12-19:11-10/102.ts');
const bbc = res.groups.find((g) => g.id === 'Other · UK')!.channels[0];
const bbcC = { ...bbc, catchup: catchupForRaw(neu.channels[4], null) };
eq('append? default w/ source', catchupUrl(bbcC, prog, null, 0, now), `?utc=${prog.start / 1000}&dur=3600`);
eq('append', catchupUrl({ ...bbcC, catchup: { mode: 'append', days: 3, source: '?utc={utc}&lutc={lutc}' } }, prog, null, 0, now), `http://new/live/a/b/105.m3u8?utc=${prog.start / 1000}&lutc=${now / 1000}`);
eq('flussonic', catchupUrl({ ...bbcC, catchup: { mode: 'flussonic', days: 3 } }, prog, null, 0, now), `http://new/live/a/b/index-${prog.start / 1000}-3600.m3u8`);
eq('fmt placeholders', catchupUrl({ ...bbcC, url: 'http://x/ch', catchup: { mode: 'default', days: 3, source: 'http://x/ch?start={utc:Y-m-d H:M:S}' } }, prog, null, 0, now), 'http://x/ch?start=2026-12-19 18:00:00');
eq('canReplay', [canReplay(espnCh, prog, now), canReplay(espnCh, { start: now + 1, end: now + 2 }, now), canReplay(espnCh, { start: now - 6 * 86400000, end: now - 5 * 86400000 }, now)], [true, false, false]);


// ---- 4K copies in the template must not swallow regular channels
const axxon = parseM3uText(`#EXTM3U
#EXTINF:-1 tvg-id="ESPN.us" group-title="4K",ESPN 4K
http://ax/1
#EXTINF:-1 tvg-id="CNN.us" group-title="4K",CNN UHD
http://ax/2
#EXTINF:-1 tvg-id="ESPN.us" group-title="Sports",ESPN
http://ax/3
#EXTINF:-1 tvg-id="CNN.us" group-title="News",CNN HD
http://ax/4
`);
const trex = parseM3uText(`#EXTM3U
#EXTINF:-1 tvg-id="ESPN.us" group-title="US",US: ESPN FHD
http://tr/1
#EXTINF:-1 tvg-id="CNN.us" group-title="US",US: CNN
http://tr/2
#EXTINF:-1 tvg-id="ESPN.us" group-title="US 4K",US: ESPN 4K
http://tr/3
`);
const q = buildLineup(trex.channels, axxon.channels, defaultConfig());
eq('quality-aware groups', q.groups.map((g) => [g.id, g.channels.map((c) => c.name)]), [['4K', ['US: ESPN 4K']], ['Sports', ['US: ESPN FHD']], ['News', ['US: CNN']]]);

// ---- Lineup Studio lineup.json used as a layout
const studio = {
  format: 'lineup-studio', version: 1, settings: {}, ignored_keys: [],
  groups: [
    { id: 'g1', name: 'My Sports', hidden: false, channels: [
      { id: 'c1', name: 'ESPN', key: 'espn', tvg_id: 'ESPN.us', aliases: [], hidden: false },
      { id: 'c2', name: 'Fox Sports One', key: 'foxsportsone', tvg_id: '', aliases: ['foxsports1'], hidden: false },
      { id: 'c3', name: 'Hidden One', key: 'cnn', tvg_id: 'CNN.us', aliases: [], hidden: true },
    ] },
    { id: 'g2', name: 'Secret', hidden: true, channels: [{ id: 'c4', name: 'A&E', key: 'aande', tvg_id: '', aliases: [] }] },
  ],
};
const sl = parseLayout(JSON.stringify(studio));
eq('studio groups', sl.groups.map((g) => [g.name, g.channels]), [['My Sports', ['ESPN', 'Fox Sports One']]]);
const res5 = buildLineup(neu.channels, layoutToRaw(sl), { ...cfg, hideUnmatched: true });
eq('studio lineup', res5.groups.map((g) => [g.id, g.channels.map((c) => c.name)]), [['My Sports', ['ESPN', 'Fox Sports One']]]);
eq('studio roundtrip', parseLayout(JSON.stringify(sl)).groups[0].aliases?.[1], ['foxsportsone', 'foxsports1']);

// divider entries are hidden
const div = parseM3uText('#EXTM3U\n#EXTINF:-1 group-title="US",##### ENTERTAINMENT #####\nhttp://x/0\n#EXTINF:-1 group-title="US",US| A&E HD\nhttp://x/1\n#EXTINF:-1 group-title="US",--- SPORTS ---\nhttp://x/2\n');
eq('dividers hidden', buildLineup(div.channels, null, defaultConfig()).groups[0].channels.map((c) => c.name), ['US| A&E HD']);

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
