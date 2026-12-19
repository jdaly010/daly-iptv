import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useScreenAwake } from '../ui/keepAwake';
import { store, useApp, type Screen } from '../state/store';
import { catchupUrl } from '../core/catchup';
import { VideoSurface, type VideoControls } from '../player/VideoSurface';
import { Button, Focusable, Logo, ProgressBar, Row } from '../ui/components';
import { colors, font, fmtDay, fmtTime, isTV, s } from '../ui/theme';
import { useRemote } from '../ui/remote';
import { useBack } from '../ui/back';
import { ChannelMenu } from './ChannelMenu';
import type { Channel } from '../types';

type PlayerScreen = Extract<Screen, { name: 'player' }>;

const isHlsUrl = (u: string) => /\.m3u8(\?|$)/i.test(u) || /\/hls\//i.test(u);

export function PlayerScreenView({ screen }: { screen: PlayerScreen }) {
  useScreenAwake();
  if (screen.mode === 'recording') return <RecordingPlayer recordingId={screen.recordingId} />;
  return <ChannelPlayer screen={screen} />;
}

/** Shared full-screen shell: video + tap/OK target + overlays. */
function Shell({
  uri,
  onVideoState,
  controlsRef,
  surfaceKey,
  onPress,
  onLongPress,
  anchorFocusable,
  children,
}: {
  uri: string | null;
  onVideoState: (st: 'loading' | 'playing' | 'error', msg?: string) => void;
  controlsRef: React.RefObject<VideoControls | null>;
  surfaceKey: string;
  onPress: () => void;
  onLongPress?: () => void;
  anchorFocusable: boolean;
  children: React.ReactNode;
}) {
  const ua = useApp((st) => st.config.userAgent);
  const P = Pressable as any;
  return (
    <View style={ps.root}>
      {uri && <VideoSurface key={surfaceKey} uri={uri} isHls={isHlsUrl(uri)} userAgent={ua} onState={onVideoState} controlsRef={controlsRef} />}
      <P
        style={StyleSheet.absoluteFill}
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={600}
        focusable={anchorFocusable}
        hasTVPreferredFocus={anchorFocusable}
      />
      {children}
    </View>
  );
}

function ChannelPlayer({ screen }: { screen: Extract<PlayerScreen, { mode: 'live' | 'catchup' }> }) {
  useApp((st) => st.epgVersion);
  const groupsAll = useApp((st) => st.groups);
  const favorites = useApp((st) => st.config.favorites);
  const channels = useMemo(() => store.channelsIn(screen.groupId), [screen.groupId, groupsAll, favorites]);
  const [index, setIndex] = useState(() => Math.max(0, channels.findIndex((c) => c.key === screen.channelKey)));
  const channel: Channel | undefined = channels[Math.min(index, channels.length - 1)] ?? store.findChannel(screen.channelKey);
  const catchup = screen.mode === 'catchup' ? screen.program : null;

  const [useBackup, setUseBackup] = useState(false);
  const [retries, setRetries] = useState(0);
  const [videoState, setVideoState] = useState<'loading' | 'playing' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [showInfo, setShowInfo] = useState(true);
  const [infoTick, setInfoTick] = useState(0);
  const [showList, setShowList] = useState(false);
  const [menu, setMenu] = useState(false);
  const [offset, setOffset] = useState(0); // catch-up: ms into the show
  const controls = useRef<VideoControls | null>(null);

  const uri = useMemo(() => {
    if (!channel) return null;
    if (catchup) return catchupUrl(channel, catchup, store.xtreamContext(), offset);
    return useBackup && channel.backupUrl ? channel.backupUrl : channel.url;
  }, [channel, catchup, offset, useBackup]);

  const poke = () => {
    setShowInfo(true);
    setInfoTick((t) => t + 1);
  };

  useEffect(() => {
    if (!showInfo) return;
    const t = setTimeout(() => setShowInfo(false), 5000);
    return () => clearTimeout(t);
  }, [showInfo, infoTick]);

  const zap = (d: number) => {
    if (catchup || !channels.length) return;
    setIndex((i) => (i + d + channels.length) % channels.length);
    setUseBackup(false);
    setRetries(0);
    setError(null);
    poke();
  };

  // latest values for the stable video callback
  const live = useRef({ retries, useBackup, channel, catchup });
  live.current = { retries, useBackup, channel, catchup };
  const onVideoState = useCallback((st: 'loading' | 'playing' | 'error', msg?: string) => {
    setVideoState(st);
    if (st !== 'error') {
      if (st === 'playing') setError(null);
      return;
    }
    const cur = live.current;
    if (cur.retries < 1) {
      setTimeout(() => setRetries((r) => r + 1), 1500);
    } else if (!cur.catchup && !cur.useBackup && cur.channel?.backupUrl) {
      setUseBackup(true);
      setRetries(0);
      store.flash('Main stream failed, switched to the backup provider');
    } else {
      setError(msg || 'This channel could not be played.');
    }
  }, []);

  useBack(() => {
    if (menu) return false; // the dialog handles itself
    if (showList) {
      setShowList(false);
      return true;
    }
    return false;
  });

  useRemote(
    (k) => {
      if (menu) return;
      if (showList) return; // list items handle keys
      switch (k) {
        case 'up':
        case 'channelUp':
          if (catchup) setOffset((o) => o + 5 * 60000);
          else zap(-1);
          break;
        case 'down':
        case 'channelDown':
          if (catchup) setOffset((o) => Math.max(0, o - 5 * 60000));
          else zap(1);
          break;
        case 'left':
          if (catchup) controls.current?.seekBy(-30);
          else setShowList(true);
          poke();
          break;
        case 'right':
          if (catchup) controls.current?.seekBy(30);
          else poke();
          break;
        case 'rewind':
          controls.current?.seekBy(-30);
          poke();
          break;
        case 'fastForward':
          controls.current?.seekBy(30);
          poke();
          break;
        case 'playPause':
        case 'play':
        case 'pause':
          controls.current?.togglePause();
          poke();
          break;
        case 'info':
          setShowInfo((v) => !v);
          break;
        case 'menu':
        case 'longSelect':
          setMenu(true);
          break;
      }
    },
    true,
  );

  if (!channel) {
    return (
      <View style={[ps.root, { alignItems: 'center', justifyContent: 'center' }]}>
        <Text style={ps.err}>Channel not found.</Text>
        <Button label="Back" preferred onPress={() => store.back()} />
      </View>
    );
  }

  const { now: prog, next } = store.nowNext(channel);
  const t = Date.now();

  return (
    <Shell
      uri={uri}
      surfaceKey={`${uri}#${retries}`}
      onVideoState={onVideoState}
      controlsRef={controls}
      onPress={() => (showInfo ? setShowInfo(false) : poke())}
      onLongPress={() => setMenu(true)}
      anchorFocusable={!showList && !menu}
    >
      {videoState === 'loading' && !error && (
        <View style={ps.centerFill} pointerEvents="none">
          <ActivityIndicator size="large" color="#fff" />
        </View>
      )}
      {!!error && (
        <View style={ps.centerFill} pointerEvents="box-none">
          <View style={ps.errBox}>
            <Text style={ps.err}>{error}</Text>
            <Row style={{ gap: s(8), marginTop: s(10) }}>
              <Button
                label="Try again"
                preferred
                onPress={() => {
                  setError(null);
                  setUseBackup(false);
                  setRetries((r) => Math.max(1, r + 1));
                }}
              />
              <Button label="Back" onPress={() => store.back()} />
            </Row>
          </View>
        </View>
      )}

      {showInfo && (
        <View style={ps.banner} pointerEvents="box-none">
          <Row>
            <Logo uri={channel.logo} size={s(56)} name={channel.name} />
            <View style={{ marginLeft: s(14), flex: 1 }}>
              <Text style={ps.chTitle} numberOfLines={1}>
                {catchup ? '' : `${index + 1}  `}
                {channel.name}
                {catchup ? '  ·  CATCH-UP' : ''}
                {useBackup ? '  ·  backup stream' : ''}
              </Text>
              {catchup ? (
                <>
                  <Text style={ps.progTitle} numberOfLines={1}>
                    {catchup.title}
                  </Text>
                  <Text style={ps.dim}>
                    {fmtDay(catchup.start)} {fmtTime(catchup.start)}–{fmtTime(catchup.end)} · started{' '}
                    {Math.round(offset / 60000)} min in
                  </Text>
                </>
              ) : prog ? (
                <>
                  <Text style={ps.progTitle} numberOfLines={1}>
                    {prog.title}{' '}
                    <Text style={ps.dim}>
                      {fmtTime(prog.start)}–{fmtTime(prog.end)}
                    </Text>
                  </Text>
                  <ProgressBar value={(t - prog.start) / (prog.end - prog.start)} />
                  {next && (
                    <Text style={ps.dim} numberOfLines={1}>
                      Next: {fmtTime(next.start)} {next.title}
                    </Text>
                  )}
                </>
              ) : (
                <Text style={ps.dim}>{store.groupTitle(channel.group)}</Text>
              )}
            </View>
          </Row>
          {isTV ? (
            <Text style={ps.hint}>
              {catchup
                ? '◀ ▶ skip 30s · ▲ ▼ jump 5 min · ⏯ pause · Back to exit'
                : '▲ ▼ change channel · ◀ channel list · hold OK or ☰ for options'}
            </Text>
          ) : (
            <Row style={{ gap: s(8), marginTop: s(12), flexWrap: 'wrap' }}>
              <Button label="Back" onPress={() => store.back()} />
              {catchup ? (
                <>
                  <Button label="−30s" onPress={() => controls.current?.seekBy(-30)} />
                  <Button label="⏯" onPress={() => controls.current?.togglePause()} />
                  <Button label="+30s" onPress={() => controls.current?.seekBy(30)} />
                  <Button label="+5 min" onPress={() => setOffset((o) => o + 5 * 60000)} />
                </>
              ) : (
                <>
                  <Button label="▲ Prev" onPress={() => zap(-1)} />
                  <Button label="▼ Next" onPress={() => zap(1)} />
                  <Button label="Channels" onPress={() => setShowList(true)} />
                  <Button label="Options" onPress={() => setMenu(true)} />
                </>
              )}
            </Row>
          )}
        </View>
      )}

      {showList && (
        <View style={ps.list}>
          <FlatList
            data={channels}
            keyExtractor={(c) => c.key}
            initialScrollIndex={Math.max(0, index - 3)}
            getItemLayout={(_d, i) => ({ length: ROW_H, offset: ROW_H * i, index: i })}
            renderItem={({ item, index: i }) => {
              const np = store.nowNext(item).now;
              return (
                <Focusable
                  preferred={i === index}
                  selected={i === index}
                  style={ps.listRow}
                  onPress={() => {
                    if (i !== index) {
                      setIndex(i);
                      setUseBackup(false);
                      setRetries(0);
                      setError(null);
                    }
                    setShowList(false);
                    poke();
                  }}
                >
                  {(f) => (
                    <Row>
                      <Text style={[ps.listNum, f && { color: '#fff' }]}>{i + 1}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={[ps.listName, f && { color: '#fff' }]} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <Text style={[ps.dim, f && { color: '#dfe8f5' }]} numberOfLines={1}>
                          {np ? np.title : ' '}
                        </Text>
                      </View>
                    </Row>
                  )}
                </Focusable>
              );
            }}
          />
          {!isTV && <Button label="Close" onPress={() => setShowList(false)} />}
        </View>
      )}

      {menu && <ChannelMenu channel={channel} groupId={screen.groupId} onClose={() => setMenu(false)} />}
    </Shell>
  );
}

const ROW_H = s(58);

function RecordingPlayer({ recordingId }: { recordingId: string }) {
  const rec = useApp((st) => st.recordings.find((r) => r.id === recordingId));
  const controls = useRef<VideoControls | null>(null);
  const [state, setState] = useState<'loading' | 'playing' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [showInfo, setShowInfo] = useState(true);
  const [pos, setPos] = useState({ current: 0, duration: 0 });

  useEffect(() => {
    const t = setInterval(() => controls.current && setPos(controls.current.position()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!showInfo) return;
    const t = setTimeout(() => setShowInfo(false), 5000);
    return () => clearTimeout(t);
  }, [showInfo, pos.current > 0]);

  const onVideoState = useCallback((st: 'loading' | 'playing' | 'error', msg?: string) => {
    setState(st);
    if (st === 'error') setError(msg || 'This recording could not be played.');
  }, []);

  useRemote((k) => {
    const c = controls.current;
    if (!c) return;
    if (k === 'left' || k === 'rewind') c.seekBy(-30);
    else if (k === 'right' || k === 'fastForward') c.seekBy(30);
    else if (k === 'up') c.seekBy(300);
    else if (k === 'down') c.seekBy(-300);
    else if (k === 'playPause' || k === 'play' || k === 'pause') c.togglePause();
    else return;
    setShowInfo(true);
  });

  if (!rec?.file) {
    return (
      <View style={[ps.root, ps.centerFill]}>
        <Text style={ps.err}>Recording file not found.</Text>
        <Button label="Back" preferred onPress={() => store.back()} />
      </View>
    );
  }
  const mmss = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const x = Math.floor(sec % 60);
    return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(x).padStart(2, '0')}`;
  };
  return (
    <Shell
      uri={rec.file}
      surfaceKey={rec.file}
      onVideoState={onVideoState}
      controlsRef={controls}
      onPress={() => setShowInfo((v) => !v)}
      anchorFocusable
    >
      {state === 'loading' && !error && (
        <View style={ps.centerFill} pointerEvents="none">
          <ActivityIndicator size="large" color="#fff" />
        </View>
      )}
      {!!error && (
        <View style={ps.centerFill}>
          <Text style={ps.err}>{error}</Text>
        </View>
      )}
      {showInfo && (
        <View style={ps.banner} pointerEvents="box-none">
          <Text style={ps.chTitle}>{rec.title}</Text>
          <Text style={ps.dim}>
            {rec.channelName} · {fmtDay(rec.start)} {fmtTime(rec.start)} · {mmss(pos.current)}
            {pos.duration ? ` / ${mmss(pos.duration)}` : ''}
          </Text>
          {pos.duration > 0 && <ProgressBar value={pos.current / pos.duration} />}
          {isTV ? (
            <Text style={ps.hint}>◀ ▶ skip 30s · ▲ ▼ skip 5 min · ⏯ pause · Back to exit</Text>
          ) : (
            <Row style={{ gap: s(8), marginTop: s(12) }}>
              <Button label="Back" onPress={() => store.back()} />
              <Button label="−30s" onPress={() => controls.current?.seekBy(-30)} />
              <Button label="⏯" onPress={() => controls.current?.togglePause()} />
              <Button label="+30s" onPress={() => controls.current?.seekBy(30)} />
            </Row>
          )}
        </View>
      )}
    </Shell>
  );
}

const ps = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  centerFill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  errBox: { backgroundColor: 'rgba(13,17,23,0.92)', padding: s(20), borderRadius: 12, maxWidth: 560, alignItems: 'center' },
  err: { color: colors.text, fontSize: font.body, textAlign: 'center' },
  banner: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: isTV ? s(32) : s(16),
    backgroundColor: 'rgba(5,8,12,0.82)',
  },
  chTitle: { color: '#fff', fontSize: font.heading, fontWeight: '800' },
  progTitle: { color: '#fff', fontSize: font.body, fontWeight: '600', marginTop: 2 },
  dim: { color: '#b7c2cd', fontSize: font.small, marginTop: 2 },
  hint: { color: '#8b97a3', fontSize: font.tiny, marginTop: s(10) },
  list: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: isTV ? '38%' : '80%',
    maxWidth: 520,
    backgroundColor: 'rgba(13,17,23,0.94)',
    padding: s(10),
  },
  listRow: { height: ROW_H - 4, marginBottom: 4, justifyContent: 'center', paddingHorizontal: s(10) },
  listNum: { color: colors.textDim, width: s(36), fontSize: font.small },
  listName: { color: colors.text, fontSize: font.body, fontWeight: '600' },
});
