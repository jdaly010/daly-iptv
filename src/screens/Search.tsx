import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../ui/AppText';
import { store, useApp } from '../state/store';
import { Focusable, Logo, Row, SectionLabel } from '../ui/components';
import { colors, font, fmtTime, isTV, s } from '../ui/theme';
import { Screen } from '../ui/Screen';
import { TopBar } from './Home';
import { MovieDialog, Poster } from './Vod';
import type { Channel } from '../types';
import type { VodItem } from '../core/vod';

type ResultRow =
  | { type: 'header'; key: string; title: string }
  | { type: 'channel'; key: string; channel: Channel; groupId: string; match: string }
  | { type: 'vod'; key: string; item: VodItem }
  | { type: 'note'; key: string; text: string };

const norm = (t: string) =>
  t
    .toLowerCase()
    .normalize?.('NFKD')
    .replace(/[\u0300-\u036f]/g, '') ?? t.toLowerCase();

/** Searches channel names, what's on now, movies and shows. */
export function SearchScreen() {
  const groups = useApp((st) => st.groups);
  const config = useApp((st) => st.config);
  useApp((st) => st.epgVersion);
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [movies, setMovies] = useState<VodItem[] | null>(null);
  const [shows, setShows] = useState<VodItem[] | null>(null);
  const [vodLoading, setVodLoading] = useState(false);
  const [movie, setMovie] = useState<VodItem | null>(null);
  const vod = store.vodAvailable();
  const loadedVod = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  // the movie & show libraries load once, the first time you search
  useEffect(() => {
    if (!vod || debounced.length < 2 || loadedVod.current) return;
    loadedVod.current = true;
    setVodLoading(true);
    Promise.allSettled([store.vodAll('movie'), store.vodAll('series')]).then(([m, sh]) => {
      setMovies(m.status === 'fulfilled' ? m.value : []);
      setShows(sh.status === 'fulfilled' ? sh.value : []);
      setVodLoading(false);
    });
  }, [vod, debounced]);

  const rows: ResultRow[] = useMemo(() => {
    const term = norm(debounced);
    if (term.length < 2) return [];
    const words = term.split(/\s+/).filter(Boolean);
    const hit = (text: string) => {
      const t = norm(text);
      return words.every((w) => t.includes(w));
    };
    const out: ResultRow[] = [];
    const fav = new Set(config.favorites);

    // channels: by name first, then by what's on now
    const byName: ResultRow[] = [];
    const byShow: ResultRow[] = [];
    const seen = new Set<string>();
    for (const g of groups) {
      if (g.hidden) continue;
      for (const c of g.channels) {
        if (seen.has(c.key)) continue;
        if (hit(c.name)) {
          seen.add(c.key);
          byName.push({ type: 'channel', key: `c-${c.key}`, channel: c, groupId: g.id, match: '' });
        } else {
          const { now } = store.nowNext(c);
          if (now && hit(now.title)) {
            seen.add(c.key);
            byShow.push({ type: 'channel', key: `c-${c.key}`, channel: c, groupId: g.id, match: `On now: ${now.title} · until ${fmtTime(now.end)}` });
          }
        }
      }
    }
    byName.sort((a, b) => Number(fav.has((b as any).channel.key)) - Number(fav.has((a as any).channel.key)));
    const channels = [...byName, ...byShow].slice(0, 60);
    out.push({ type: 'header', key: 'h-ch', title: `Live channels (${channels.length}${byName.length + byShow.length > 60 ? '+' : ''})` });
    if (channels.length) out.push(...channels);
    else out.push({ type: 'note', key: 'n-ch', text: 'No channels match.' });

    if (vod) {
      for (const [list, label, kind] of [
        [movies, 'Movies', 'movie'],
        [shows, 'Shows', 'series'],
      ] as const) {
        if (!list) {
          out.push({ type: 'header', key: `h-${kind}`, title: label });
          out.push({ type: 'note', key: `n-${kind}`, text: vodLoading ? `Loading ${label.toLowerCase()}… (first search only)` : '' });
          continue;
        }
        const found = list.filter((i) => hit(i.name)).slice(0, 60);
        out.push({ type: 'header', key: `h-${kind}`, title: `${label} (${found.length}${found.length === 60 ? '+' : ''})` });
        if (found.length) out.push(...found.map((item): ResultRow => ({ type: 'vod', key: `${kind}-${item.id}`, item })));
        else out.push({ type: 'note', key: `n-${kind}`, text: `No ${label.toLowerCase()} match.` });
      }
    }
    return out;
  }, [debounced, groups, config.favorites, movies, shows, vod, vodLoading]);

  const firstResult = rows.findIndex((r) => r.type === 'channel' || r.type === 'vod');

  return (
    <Screen>
      <TopBar title="Search" />
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder={vod ? 'Channels, shows on now, movies, series…' : 'Channels and shows on now…'}
        placeholderTextColor={colors.textDim}
        autoFocus={!isTV}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        style={ss.input}
      />
      {debounced.length < 2 ? (
        <Text style={ss.tip}>Type at least 2 letters. Tip: search a show name to find which channel has it on now.</Text>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.key}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item: r, index }) => {
            if (r.type === 'header') return <SectionLabel text={r.title} />;
            if (r.type === 'note') return r.text ? <Text style={ss.note}>{r.text}</Text> : <ActivityIndicator color={colors.textDim} />;
            if (r.type === 'channel') {
              const c = r.channel;
              return (
                <Focusable
                  preferred={isTV && index === firstResult}
                  style={ss.row}
                  onPress={() => {
                    store.setLastChannel(c.key, r.groupId);
                    store.navigate({ name: 'player', mode: 'live', channelKey: c.key, groupId: r.groupId });
                  }}
                >
                  {(f) => (
                    <Row>
                      <Logo uri={c.logo} size={s(36)} name={c.name} />
                      <View style={{ flex: 1, marginLeft: s(10) }}>
                        <Text style={[ss.title, f && { color: '#fff' }]} numberOfLines={1}>
                          {c.name}
                        </Text>
                        <Text style={[ss.sub, f && { color: '#dfe8f5' }]} numberOfLines={1}>
                          {r.match || store.groupTitle(r.groupId)}
                        </Text>
                      </View>
                    </Row>
                  )}
                </Focusable>
              );
            }
            const it = r.item;
            return (
              <Focusable
                preferred={isTV && index === firstResult}
                style={ss.row}
                onPress={() => (it.kind === 'series' ? store.navigate({ name: 'series', item: it }) : setMovie(it))}
              >
                {(f) => (
                  <Row>
                    <Poster uri={it.poster} name={it.name} width={s(36)} />
                    <View style={{ flex: 1, marginLeft: s(10) }}>
                      <Text style={[ss.title, f && { color: '#fff' }]} numberOfLines={1}>
                        {it.name}
                      </Text>
                      <Text style={[ss.sub, f && { color: '#dfe8f5' }]} numberOfLines={1}>
                        {[it.kind === 'movie' ? 'Movie' : 'Show', it.year, it.rating ? `★ ${it.rating}` : ''].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                  </Row>
                )}
              </Focusable>
            );
          }}
        />
      )}
      {movie && <MovieDialog item={movie} onClose={() => setMovie(null)} />}
    </Screen>
  );
}

const ss = StyleSheet.create({
  input: {
    backgroundColor: colors.panel,
    color: colors.text,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: s(14),
    paddingVertical: s(10),
    fontSize: font.body,
    marginBottom: s(6),
  },
  tip: { color: colors.textDim, fontSize: font.small, marginTop: s(10) },
  note: { color: colors.textDim, fontSize: font.small, marginLeft: s(6), marginBottom: s(6) },
  row: { paddingHorizontal: s(10), paddingVertical: s(8), marginBottom: 3, backgroundColor: colors.panel },
  title: { color: colors.text, fontSize: font.body, fontWeight: '600' },
  sub: { color: colors.textDim, fontSize: font.small, marginTop: 2 },
});
