import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Image, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text, TextInput } from '../ui/AppText';
import { errText, store, useApp } from '../state/store';
import { Button, Dialog, Focusable, Row } from '../ui/components';
import { colors, font, isTV, s } from '../ui/theme';
import { Screen } from '../ui/Screen';
import { st as homeSt, TopBar } from './Home';
import type { Episode, SeriesInfo, VodCategory, VodItem, VodKind } from '../core/vod';

export function Poster({ uri, name, width }: { uri: string; name: string; width: number }) {
  const [failed, setFailed] = useState(false);
  const h = Math.round(width * 1.5);
  if (!uri || failed) {
    return (
      <View style={[vs.posterBox, { width, height: h }]}>
        {width < s(70) ? (
          <Text style={[vs.posterText, { fontSize: font.heading }]}>{name.trim().charAt(0).toUpperCase()}</Text>
        ) : (
          <Text style={vs.posterText} numberOfLines={4}>
            {name}
          </Text>
        )}
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={{ width, height: h, borderRadius: 8, backgroundColor: colors.panelAlt }}
      resizeMode="cover"
      onError={() => setFailed(true)}
    />
  );
}

const fmtClock = (sec: number) => {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const x = Math.floor(sec % 60);
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(x).padStart(2, '0')}`;
};

/** Movies or Shows: categories on the left, posters on the right. */
export function VodScreen({ kind }: { kind: VodKind }) {
  const config = useApp((st) => st.config);
  const [cats, setCats] = useState<VodCategory[] | null>(null);
  const [catId, setCatId] = useState<string | null>(null);
  const [items, setItems] = useState<VodItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [gridW, setGridW] = useState(0);
  const [selected, setSelected] = useState<VodItem | null>(null);
  const { width } = useWindowDimensions();
  const wide = width >= 700;

  useEffect(() => {
    let live = true;
    setCats(null);
    setError(null);
    store
      .vodCategories(kind)
      .then((c) => {
        if (!live) return;
        setCats(c);
        setCatId((cur) => cur ?? c[0]?.id ?? null);
      })
      .catch((e) => live && setError(errText(e)));
    return () => {
      live = false;
    };
  }, [kind, config.vodSourceId, config.sourceId, config.playlists]);

  useEffect(() => {
    if (!catId) return;
    let live = true;
    setItems(null);
    store
      .vodItems(kind, catId)
      .then((list) => live && setItems(list))
      .catch((e) => live && setError(errText(e)));
    return () => {
      live = false;
    };
  }, [kind, catId]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q && items ? items.filter((i) => i.name.toLowerCase().includes(q)) : items;
  }, [items, query]);

  const cardW = isTV ? s(150) : wide ? s(140) : s(110);
  const cols = gridW ? Math.max(2, Math.floor(gridW / (cardW + s(12)))) : 0;

  const open = (item: VodItem) => {
    if (kind === 'series') store.navigate({ name: 'series', item });
    else setSelected(item);
  };

  const catList = (
    <FlatList
      data={cats ?? []}
      keyExtractor={(c) => c.id}
      horizontal={!wide}
      showsHorizontalScrollIndicator={false}
      style={wide ? undefined : { flexGrow: 0, marginBottom: s(8) }}
      renderItem={({ item, index }) => (
        <Focusable
          selected={item.id === catId}
          preferred={isTV && index === 0}
          onPress={() => setCatId(item.id)}
          onFocus={isTV ? () => setCatId(item.id) : undefined}
          style={wide ? homeSt.groupRow : homeSt.groupChip}
        >
          {(f) => (
            <Text style={[homeSt.groupText, f && { color: '#fff' }]} numberOfLines={wide ? 2 : 1}>
              {item.name}
            </Text>
          )}
        </Focusable>
      )}
    />
  );

  const grid = (
    <View style={{ flex: 1 }} onLayout={(e) => setGridW(e.nativeEvent.layout.width)}>
      {!isTV && (
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={`Search this category`}
          placeholderTextColor={colors.textDim}
          style={vs.search}
          autoCorrect={false}
        />
      )}
      {!shown ? (
        <View style={homeSt.center}>
          <ActivityIndicator color={colors.text} />
        </View>
      ) : !shown.length ? (
        <Text style={homeSt.welcomeSub}>{query ? 'Nothing matches.' : 'Nothing in this category.'}</Text>
      ) : cols > 0 ? (
        <FlatList
          key={`${cols}-${catId}`}
          data={shown}
          numColumns={cols}
          keyExtractor={(i) => i.id}
          initialNumToRender={cols * 3}
          windowSize={5}
          renderItem={({ item }) => (
            <Focusable onPress={() => open(item)} style={[vs.card, { width: cardW + s(8) }]}>
              {(f) => (
                <View>
                  <Poster uri={item.poster} name={item.name} width={cardW} />
                  <Text style={[vs.cardTitle, f && { color: '#fff' }]} numberOfLines={2}>
                    {item.name}
                  </Text>
                  {(item.year || item.rating) && (
                    <Text style={[vs.cardMeta, f && { color: '#dfe8f5' }]}>
                      {[item.year, item.rating ? `★ ${Number(item.rating).toFixed(1).replace(/\.0$/, '')}` : ''].filter(Boolean).join('  ')}
                    </Text>
                  )}
                </View>
              )}
            </Focusable>
          )}
        />
      ) : null}
    </View>
  );

  return (
    <Screen>
      <TopBar title={kind === 'movie' ? 'Movies' : 'Shows'} />
      {error ? (
        <View style={homeSt.center}>
          <Text style={homeSt.welcomeSub}>{error}</Text>
          <Button label="Try again" preferred onPress={() => setCatId((c) => (c ? `${c}` : c))} />
        </View>
      ) : !cats ? (
        <View style={homeSt.center}>
          <ActivityIndicator color={colors.text} />
          <Text style={homeSt.welcomeSub}>Loading {kind === 'movie' ? 'movies' : 'shows'}…</Text>
        </View>
      ) : !cats.length ? (
        <Text style={homeSt.welcomeSub}>
          Your provider doesn’t list any {kind === 'movie' ? 'movies' : 'shows'} for this playlist.
        </Text>
      ) : wide ? (
        <Row style={{ flex: 1, alignItems: 'stretch' }}>
          <View style={{ width: Math.min(s(260), width * 0.22), marginRight: s(12) }}>{catList}</View>
          {grid}
        </Row>
      ) : (
        <View style={{ flex: 1 }}>
          {catList}
          {grid}
        </View>
      )}
      {selected && <MovieDialog item={selected} onClose={() => setSelected(null)} />}
    </Screen>
  );
}

export function MovieDialog({ item, onClose }: { item: VodItem; onClose: () => void }) {
  const [info, setInfo] = useState<{ plot?: string; cast?: string; genre?: string; duration?: string; year?: string } | null>(null);
  const [resume, setResume] = useState<number | null>(null);
  useEffect(() => {
    void store.movieInfo(item).then(setInfo, () => setInfo({}));
    if (item.url) void store.resumeFor(item.url).then((r) => setResume(r ? r.pos : null));
  }, [item.id]);
  const play = (fromStart: boolean) => {
    if (!item.url) return;
    if (fromStart) store.saveResumePoint(item.url, 0, 0);
    onClose();
    store.navigate({ name: 'player', mode: 'vod', url: item.url, title: item.name, poster: item.poster });
  };
  return (
    <Dialog visible title={item.name} onClose={onClose} width={720}>
      <Row style={{ alignItems: 'flex-start', gap: s(14) }}>
        <Poster uri={item.poster} name={item.name} width={s(130)} />
        <View style={{ flex: 1 }}>
          <Text style={vs.meta}>
            {[info?.year ?? item.year, info?.genre, info?.duration, item.rating ? `★ ${item.rating}` : ''].filter(Boolean).join(' · ')}
          </Text>
          {info == null ? (
            <ActivityIndicator color={colors.text} style={{ marginTop: s(10) }} />
          ) : (
            <Text style={vs.plot} numberOfLines={8}>
              {info.plot || 'No description.'}
            </Text>
          )}
          {!!info?.cast && (
            <Text style={vs.meta} numberOfLines={2}>
              Cast: {info.cast}
            </Text>
          )}
        </View>
      </Row>
      <Row style={{ gap: s(8), marginTop: s(14), flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        <Button label="Close" onPress={onClose} />
        {resume != null && <Button label="Start over" onPress={() => play(true)} />}
        <Button label={resume != null ? `Resume from ${fmtClock(resume)}` : 'Play'} kind="primary" preferred onPress={() => play(false)} />
      </Row>
    </Dialog>
  );
}

/** One show: seasons and episodes. */
export function SeriesScreen({ item }: { item: VodItem }) {
  const [info, setInfo] = useState<SeriesInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [season, setSeason] = useState<number | null>(null);
  const { width } = useWindowDimensions();
  const wide = width >= 700;

  useEffect(() => {
    store.seriesInfo(item).then(
      (i) => {
        setInfo(i);
        setSeason(i.seasons[0]?.number ?? null);
      },
      (e) => setError(errText(e)),
    );
  }, [item.id]);

  const eps: Episode[] = info?.seasons.find((x) => x.number === season)?.episodes ?? [];
  const play = (e: Episode) =>
    store.navigate({
      name: 'player',
      mode: 'vod',
      url: e.url,
      title: `${item.name}  S${e.season} E${e.episode}`,
      subtitle: e.title,
      poster: e.poster ?? item.poster,
    });

  return (
    <Screen>
      <TopBar title="Shows" />
      <ScrollView contentContainerStyle={{ paddingBottom: s(30) }}>
        <Row style={{ alignItems: 'flex-start', gap: s(16) }}>
          {wide && <Poster uri={info?.poster || item.poster} name={item.name} width={s(150)} />}
          <View style={{ flex: 1 }}>
            <Text style={vs.showTitle}>{item.name}</Text>
            <Text style={vs.meta}>{[info?.year ?? item.year, info?.genre, item.rating ? `★ ${item.rating}` : ''].filter(Boolean).join(' · ')}</Text>
            {!!(info?.plot || item.plot) && (
              <Text style={vs.plot} numberOfLines={wide ? 5 : 4}>
                {info?.plot || item.plot}
              </Text>
            )}
          </View>
        </Row>
        {error && <Text style={[homeSt.welcomeSub, { marginTop: s(16) }]}>{error}</Text>}
        {!info && !error && <ActivityIndicator color={colors.text} style={{ marginTop: s(20) }} />}
        {info && !info.seasons.length && <Text style={[homeSt.welcomeSub, { marginTop: s(16) }]}>No episodes listed for this show.</Text>}
        {info && info.seasons.length > 0 && (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: s(12) }}>
              {info.seasons.map((x) => (
                <Focusable key={x.number} selected={x.number === season} onPress={() => setSeason(x.number)} style={homeSt.groupChip}>
                  {(f) => <Text style={[homeSt.groupText, f && { color: '#fff' }]}>Season {x.number}</Text>}
                </Focusable>
              ))}
            </ScrollView>
            {eps.map((e, i) => (
              <Focusable key={e.id} preferred={isTV && i === 0} onPress={() => play(e)} style={vs.epRow}>
                {(f) => (
                  <Row style={{ alignItems: 'flex-start', gap: s(10) }}>
                    <Text style={[vs.epNum, f && { color: '#fff' }]}>{e.episode}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[vs.epTitle, f && { color: '#fff' }]} numberOfLines={1}>
                        {e.title}
                        {e.duration ? `  ·  ${e.duration}` : ''}
                      </Text>
                      {!!e.plot && (
                        <Text style={[vs.meta, f && { color: '#dfe8f5' }]} numberOfLines={2}>
                          {e.plot}
                        </Text>
                      )}
                    </View>
                  </Row>
                )}
              </Focusable>
            ))}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const vs = StyleSheet.create({
  posterBox: { borderRadius: 8, backgroundColor: colors.panelAlt, alignItems: 'center', justifyContent: 'center', padding: s(8) },
  posterText: { color: colors.textDim, fontSize: font.small, textAlign: 'center', fontWeight: '700' },
  card: { padding: s(4), margin: s(2) },
  cardTitle: { color: colors.text, fontSize: font.small, fontWeight: '600', marginTop: s(6) },
  cardMeta: { color: colors.textDim, fontSize: font.tiny, marginTop: 2 },
  search: {
    backgroundColor: colors.panel,
    color: colors.text,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: s(12),
    paddingVertical: s(8),
    fontSize: font.body,
    marginBottom: s(8),
  },
  meta: { color: colors.textDim, fontSize: font.small, marginTop: s(4) },
  plot: { color: colors.text, fontSize: font.small, marginTop: s(8), lineHeight: font.small * 1.4 },
  showTitle: { color: colors.text, fontSize: font.title, fontWeight: '800' },
  epRow: { paddingHorizontal: s(12), paddingVertical: s(10), marginBottom: s(4), backgroundColor: colors.panel },
  epNum: { color: colors.textDim, fontSize: font.heading, fontWeight: '800', width: s(32) },
  epTitle: { color: colors.text, fontSize: font.body, fontWeight: '600' },
});
