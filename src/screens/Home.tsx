import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '../ui/AppText';
import { store, useApp } from '../state/store';
import { Button, Focusable, Logo, ProgressBar, Row } from '../ui/components';
import { colors, font, fmtTime, isTV, s } from '../ui/theme';
import { ChannelMenu } from './ChannelMenu';
import { GroupMenu } from './GroupMenu';
import { useMobileNav } from '../ui/nav';
import { useBack } from '../ui/back';
import { PreviewPlayer, NowInfo } from './Preview';
import { Screen } from '../ui/Screen';
import type { Channel, Group } from '../types';

export function useNow(intervalMs = 30000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function TopBar({ title }: { title: string }) {
  const loading = useApp((st) => st.loading);
  const status = useApp((st) => st.status);
  const message = useApp((st) => st.message);
  const error = useApp((st) => st.error);
  const recordings = useApp((st) => st.recordings);
  const screen = useApp((st) => st.screen.name);
  useApp((st) => st.groups);
  const vod = store.vodAvailable();
  const { width } = useWindowDimensions();
  const compact = width < 700;
  const mobileNav = useMobileNav();
  const recCount = recordings.filter((r) => r.status === 'recording').length;
  const info = message || (loading ? status || 'Updating…' : error ? `⚠ ${error.split('\n')[0]}` : '');
  return (
    <View style={{ marginBottom: s(10) }}>
      <Row style={{ gap: s(8), flexWrap: 'wrap' }}>
        {title === 'Daly IPTV' ? (
          <Row style={{ marginRight: s(8) }}>
            <Image source={require('../../assets/images/mark.png')} style={{ width: s(34), height: s(34), marginRight: s(6) }} />
            <Text style={st.appTitle}>
              DALY <Text style={{ color: colors.accent }}>IPTV</Text>
            </Text>
          </Row>
        ) : (
          <Text style={st.appTitle}>{title}</Text>
        )}
        {recCount > 0 && <Text style={st.recBadge}>● REC {recCount}</Text>}
        <View style={{ flex: 1 }} />
        {!mobileNav && (
          <>
        {screen !== 'home' && <Button label={compact ? 'Live' : 'Live TV'} onPress={() => store.goHome()} />}
        {screen !== 'guide' && <Button label="Guide" onPress={() => store.navigate({ name: 'guide' })} />}
        {vod && <Button label="Movies" onPress={() => store.navigate({ name: 'vod', kind: 'movie' })} />}
        {vod && <Button label="Shows" onPress={() => store.navigate({ name: 'vod', kind: 'series' })} />}
        {store.recordingSupported && screen !== 'recordings' && (
          <Button label={compact ? 'Recs' : 'Recordings'} onPress={() => store.navigate({ name: 'recordings' })} />
        )}
        {screen !== 'search' && <Button label="Search" onPress={() => store.navigate({ name: 'search' })} />}
        {screen !== 'settings' && <Button label={compact ? '⚙' : 'Settings'} onPress={() => store.navigate({ name: 'settings' })} />}
          </>
        )}
      </Row>
      {!!info && (
        <Text style={[st.status, !!error && !loading && !message && { color: colors.warn }]} numberOfLines={2}>
          {info}
        </Text>
      )}
    </View>
  );
}

function ChannelRow({
  c,
  number,
  now,
  fav,
  preferred,
  playing,
  compact,
  onPress,
  onLongPress,
}: {
  c: Channel;
  number: number;
  now: number;
  fav: boolean;
  preferred?: boolean;
  playing?: boolean;
  compact?: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { now: prog, next } = store.nowNext(c, now);
  return (
    <Focusable onPress={onPress} onLongPress={onLongPress} preferred={preferred} selected={playing} style={st.channelRow}>
      {(f) => (
        <>
          {(!compact || playing) && (
            <Text style={[st.num, compact && { width: s(16), marginRight: s(4) }, f && st.onAccent, playing && !f && { color: colors.live }]}>
              {playing ? '▶' : number}
            </Text>
          )}
          <Logo uri={c.logo} size={compact ? s(32) : s(44)} name={c.name} />
          <View style={{ flex: 1, marginLeft: compact ? s(8) : s(12) }}>
            <Row>
              <Text style={[st.chName, f && st.onAccent, { flexShrink: 1 }]} numberOfLines={compact ? 2 : 1}>
                {c.name}
              </Text>
              {fav && <Text style={st.icon}> ★</Text>}
              {!!c.catchup && <Text style={[st.icon, { color: f ? '#fff' : colors.good }]}> ⟲</Text>}
            </Row>
            {prog ? (
              <>
                <Text style={[st.prog, f && st.onAccentDim]} numberOfLines={1}>
                  {prog.title}
                  {next && !compact ? `  ·  Next ${fmtTime(next.start)} ${next.title}` : ''}
                </Text>
                <ProgressBar value={(now - prog.start) / (prog.end - prog.start)} color={f ? '#fff' : colors.accent} />
              </>
            ) : (
              <Text style={[st.prog, f && st.onAccentDim]} numberOfLines={1}>
                {next ? `Next ${fmtTime(next.start)} ${next.title}` : ' '}
              </Text>
            )}
          </View>
        </>
      )}
    </Focusable>
  );
}

export function HomeScreen() {
  const groupsAll = useApp((st) => st.groups);
  const config = useApp((st) => st.config);
  const ready = useApp((st) => st.ready);
  const loading = useApp((st) => st.loading);
  useApp((st) => st.epgVersion);
  const groups: Group[] = useMemo(() => store.visibleGroups(), [groupsAll, config]);
  const [selectedId, setSelectedId] = useState<string | null>(config.lastGroupId);
  const selected = groups.find((g) => g.id === selectedId) ?? groups[0];
  const [menuFor, setMenuFor] = useState<Channel | null>(null);
  const [groupMenu, setGroupMenu] = useState<Group | null>(null);
  // phones: the left side shows either the group list or one group's channels
  const [pane, setPane] = useState<'groups' | 'channels'>('channels');
  const exitArmed = useRef(0);
  const now = useNow();
  const { width, height } = useWindowDimensions();
  const wide = width >= 700 && width > height * 1.1;

  // Back: channels → groups list → "press again to exit" (like TiviMate / Televizo)
  useBack(() => {
    if (menuFor || groupMenu) return false;
    if (!wide && pane === 'channels') {
      setPane('groups');
      return true;
    }
    if (Date.now() - exitArmed.current < 2500) return false;
    exitArmed.current = Date.now();
    store.flash('Press back again to exit');
    return true;
  });
  const favs = useMemo(() => new Set(config.favorites), [config.favorites]);
  const previewChannel = config.lastChannelKey ? store.findChannel(config.lastChannelKey) : undefined;
  const previewGroup = config.lastGroupId ?? selected?.id ?? '';

  if (ready && !config.playlists.length) {
    return (
      <Screen>
        <TopBar title="Daly IPTV" />
        <View style={st.center}>
          <Text style={st.welcome}>Welcome to Daly IPTV</Text>
          <Text style={st.welcomeSub}>
            Add your IPTV playlist (an M3U link or Xtream Codes login from your provider) to get started.
          </Text>
          <Button label="Add a playlist" kind="primary" preferred onPress={() => store.navigate({ name: 'settings', page: 'playlists' })} />
        </View>
      </Screen>
    );
  }

  const fullscreen = () => {
    if (previewChannel) store.navigate({ name: 'player', mode: 'live', channelKey: previewChannel.key, groupId: previewGroup });
  };

  /** First press previews the channel; pressing the channel that's already playing goes full screen. */
  const pick = (c: Channel, groupId: string) => {
    if (previewChannel?.key === c.key) fullscreen();
    else store.setLastChannel(c.key, groupId);
  };

  const groupItem = (g: Group, index: number) => (
    <Focusable
      key={g.id}
      selected={g.id === selected?.id}
      preferred={index === 0 && isTV}
      onPress={() => setSelectedId(g.id)}
      onLongPress={() => setGroupMenu(g)}
      onFocus={isTV ? () => setSelectedId(g.id) : undefined}
      style={wide ? st.groupRow : st.groupChip}
    >
      {(f) => (
        <Row>
          <Text style={[st.groupText, f && st.onAccent, wide && { flexShrink: 1 }]} numberOfLines={1}>
            {g.title}
          </Text>
          {wide && <Text style={[st.count, f && st.onAccentDim]}> {g.channels.length}</Text>}
        </Row>
      )}
    </Focusable>
  );

  const channelList = selected ? (
    <FlatList
      data={selected.channels}
      keyExtractor={(c) => c.key}
      initialNumToRender={14}
      windowSize={7}
      extraData={`${previewChannel?.key}-${now}`}
      renderItem={({ item, index }) => (
        <ChannelRow
          c={item}
          number={index + 1}
          now={now}
          fav={favs.has(item.key)}
          playing={previewChannel?.key === item.key}
          compact={!wide}
          onPress={() => pick(item, selected.id)}
          onLongPress={() => setMenuFor(item)}
        />
      )}
    />
  ) : (
    <View style={st.center}>
      <Text style={st.welcomeSub}>{loading ? 'Loading channels…' : 'No channels yet. Check Settings › Playlists.'}</Text>
    </View>
  );

  const hint = isTV
    ? 'OK plays a channel in the preview · OK again for full screen · hold OK for options'
    : 'Tap to preview · tap again or tap the video for full screen · long-press for options';

  return (
    <Screen>
      <TopBar title="Daly IPTV" />
      {wide ? (
        <Row style={{ flex: 1, alignItems: 'stretch' }}>
          <View style={{ width: Math.min(s(230), width * 0.2), marginRight: s(10) }}>
            <FlatList data={groups} keyExtractor={(g) => g.id} renderItem={({ item, index }) => groupItem(item, index)} />
          </View>
          <View style={{ flex: 1, marginRight: s(12) }}>{channelList}</View>
          <View style={{ width: Math.min(s(620), width * 0.4) }}>
            <PreviewPlayer channel={previewChannel} onFullscreen={fullscreen} />
            <NowInfo channel={previewChannel} now={now} />
            <Text style={[st.hint, { textAlign: 'left', marginTop: s(10) }]}>{hint}</Text>
          </View>
        </Row>
      ) : (
        <View style={{ flex: 1 }}>
          <Row style={{ flex: 1, alignItems: 'flex-start' }}>
            <View style={{ flex: 1, alignSelf: 'stretch', marginRight: s(8) }}>
              {pane === 'groups' ? (
                <FlatList
                  data={groups}
                  keyExtractor={(g) => g.id}
                  renderItem={({ item }) => (
                    <Focusable
                      selected={item.id === selected?.id}
                      style={st.groupRow}
                      onPress={() => {
                        setSelectedId(item.id);
                        setPane('channels');
                      }}
                      onLongPress={() => setGroupMenu(item)}
                    >
                      {(f) => (
                        <Row>
                          <Text style={[st.groupText, f && st.onAccent, { flex: 1 }]} numberOfLines={2}>
                            {item.title}
                          </Text>
                          <Text style={[st.count, f && st.onAccentDim]}> {item.channels.length}</Text>
                        </Row>
                      )}
                    </Focusable>
                  )}
                />
              ) : (
                <>
                  <Focusable onPress={() => setPane('groups')} style={st.paneHeader}>
                    {(f) => (
                      <Text style={[st.paneHeaderText, f && st.onAccent]} numberOfLines={1}>
                        ‹ {selected?.title ?? 'Groups'}
                      </Text>
                    )}
                  </Focusable>
                  {channelList}
                </>
              )}
            </View>
            <View style={{ width: Math.round(width * 0.5) }}>
              <PreviewPlayer channel={previewChannel} onFullscreen={fullscreen} />
              <NowInfo channel={previewChannel} now={now} compact />
            </View>
          </Row>
        </View>
      )}
      {groupMenu && <GroupMenu group={groupMenu} onClose={() => setGroupMenu(null)} />}
      {menuFor && selected && <ChannelMenu channel={menuFor} groupId={selected.id} onClose={() => setMenuFor(null)} />}
    </Screen>
  );
}

export const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, padding: isTV ? s(28) : s(12), paddingTop: isTV ? s(20) : s(12) },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: s(24), gap: s(14) },
  appTitle: { color: colors.text, fontSize: font.title, fontWeight: '900', letterSpacing: 1, marginRight: s(8) },
  recBadge: { color: colors.live, fontSize: font.small, fontWeight: '800' },
  status: { color: colors.textDim, fontSize: font.small, marginTop: s(6) },
  welcome: { color: colors.text, fontSize: font.title, fontWeight: '800' },
  welcomeSub: { color: colors.textDim, fontSize: font.body, textAlign: 'center', maxWidth: 520 },
  groupRow: { paddingHorizontal: s(12), paddingVertical: s(10), marginBottom: 2 },
  groupChip: { paddingHorizontal: s(12), paddingVertical: s(8), marginRight: s(6), backgroundColor: colors.panel },
  groupText: { color: colors.text, fontSize: font.body, fontWeight: '600' },
  count: { color: colors.textDim, fontSize: font.small },
  channelRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(10), paddingVertical: s(8), marginBottom: 2 },
  num: { color: colors.textDim, width: s(38), fontSize: font.small, textAlign: 'right', marginRight: s(10) },
  chName: { color: colors.text, fontSize: font.body, fontWeight: '600' },
  prog: { color: colors.textDim, fontSize: font.small, marginTop: 2 },
  icon: { color: colors.warn, fontSize: font.small },
  onAccent: { color: colors.accentText },
  onAccentDim: { color: '#dfe8f5' },
  paneHeader: { paddingHorizontal: s(10), paddingVertical: s(8), marginBottom: s(4), backgroundColor: colors.panel },
  paneHeaderText: { color: colors.text, fontSize: font.body, fontWeight: '700' },
  hint: { color: colors.textDim, fontSize: font.tiny, marginTop: s(6), textAlign: 'center' },
});
