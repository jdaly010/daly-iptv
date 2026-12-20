import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../ui/AppText';
import { useScreenAwake } from '../ui/keepAwake';
import { store, useApp, type Screen } from '../state/store';
import { catchupUrl } from '../core/catchup';
import { VideoSurface, type VideoControls } from '../player/VideoSurface';
import { Button, Focusable, Logo, ProgressBar, Row } from '../ui/components';
import { colors, font, fmtDay, fmtTime, isTV, s } from '../ui/theme';
import { useRemote } from '../ui/remote';
import { useBack } from '../ui/back';
import { ChannelMenu } from './ChannelMenu';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Channel } from '../types';

type PlayerScreen = Extract<Screen, { name: 'player' }>;

const isHlsUrl = (u: string) => /\.m3u8(\?|$)/i.test(u) || /\/hls\//i.test(u);

export function PlayerScreenView({ screen }: { screen: PlayerScreen }) {
  useScreenAwake();
  if (screen.mode === 'recording') return <RecordingPlayer recordingId={screen.recordingId} />;
  if (screen.mode === 'vod') return <VodPlayer screen={screen} />;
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
  const pip = useApp((st) => st.config.pipEnabled);
  const [inPip, setInPip] = useState(false);
  const P = Pressable as any;
  return (
    <View style={ps.root}>
      {uri && (
        <VideoSurface
          key={surfaceKey}
          uri={uri}
          isHls={isHlsUrl(uri)}
          userAgent={ua}
          onState={onVideoState}
          controlsRef={controlsRef}
          pip={pip}
          onPipChange={setInPip}
        />
      )}
      <P
        style={StyleSheet.absoluteFill}
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={600}
        focusable={anchorFocusable}
        hasTVPreferredFocus={anchorFocusable}
      />
      {!inPip && children}
    </View>
  );
}

function ChannelPlayer({ screen }: { screen: Extract<PlayerScreen, { mode: 'live' | 'catchup' }> }) {
  useApp((st) => st.epgVersion);
  const groupsAll = useApp((st) => st.groups);
  const favorites = useApp((st) => st.config.favorites);
  const [groupId, setGroupId] = useState(screen.groupId);
  const channels = useMemo(() => store.channelsIn(groupId), [groupId, groupsAll, favorites]);
  const [index, setIndex] = useState(() => Math.max(0, channels.findIndex((c) => c.key === screen.channelKey)));
  // for "previous channel" (Right on the remote, like TiviMate)
  const prev = useRef<{ groupId: string; key: string } | null>(null);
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
  const insets = useSafeAreaInsets();
  const edge = { paddingBottom: (isTV ? s(32) : s(16)) + insets.bottom, paddingLeft: (isTV ? s(32) : s(16)) + insets.left, paddingRight: (isTV ? s(32) : s(16)) + insets.right };

  // the home-screen preview picks up wherever you left off
  useEffect(() => {
    if (channel && !catchup) store.setLastChannel(channel.key, groupId);
  }, [channel?.key]);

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

  const resetStream = () => {
    setUseBackup(false);
    setRetries(0);
    setError(null);
  };

  const zap = (d: number) => {
    if (catchup || !channels.length) return;
    if (channel) prev.current = { groupId, key: channel.key };
    setIndex((i) => (i + d + channels.length) % channels.length);
    resetStream();
    poke();
  };

  /** Switch to a channel (possibly in another group), remembering where we were. */
  const goTo = (gid: string, key: string) => {
    if (channel && channel.key === key && gid === groupId) return;
    if (channel) prev.current = { groupId, key: channel.key };
    const list = store.channelsIn(gid);
    setGroupId(gid);
    setIndex(Math.max(0, list.findIndex((c) => c.key === key)));
    resetStream();
    poke();
  };

  const previousChannel = () => {
    const p = prev.current;
    if (p) goTo(p.groupId, p.key);
    else store.flash('No previous channel yet');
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
    // TiviMate: Back from live TV opens the TV guide
    if (isTV && !catchup) {
      store.replace({ name: 'guide' });
      return true;
    }
    return false;
  });

  useRemote(
    (k) => {
      if (menu) return;
      if (showList) return; // list items handle keys
      switch (k) {
        // TiviMate layout: Up/CH+ next channel, Down/CH- previous, OK list, Left list, Right last channel
        case 'up':
        case 'channelUp':
          if (catchup) setOffset((o) => o + 5 * 60000);
          else zap(1);
          break;
        case 'down':
        case 'channelDown':
          if (catchup) setOffset((o) => Math.max(0, o - 5 * 60000));
          else zap(-1);
          break;
        case 'left':
          if (catchup) controls.current?.seekBy(-30);
          else setShowList(true);
          poke();
          break;
        case 'right':
          if (catchup) controls.current?.seekBy(30);
          else previousChannel();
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
      onPress={() => {
        // TiviMate: OK while watching opens the channel list. On touch screens a tap shows the controls.
        if (isTV && !catchup) {
          setShowList(true);
          poke();
        } else if (showInfo) setShowInfo(false);
        else poke();
      }}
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
        <View style={[ps.banner, edge]} pointerEvents="box-none">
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
                : '▲ ▼ change channel · OK or ◀ channel list · ▶ last channel · Back for guide · hold OK for options'}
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
                  <Button label="▲ Next" onPress={() => zap(1)} />
                  <Button label="▼ Prev" onPress={() => zap(-1)} />
                  <Button label="Last" onPress={previousChannel} />
                  <Button label="Channels" onPress={() => setShowList(true)} />
                  <Button label="Options" onPress={() => setMenu(true)} />
                  {Platform.OS !== 'web' && <Button label="⧉ PiP" onPress={() => controls.current?.startPip?.()} />}
                </>
              )}
            </Row>
          )}
        </View>
      )}

      {showList && (
        <ChannelListOverlay
          groupId={groupId}
          currentKey={channel.key}
          insets={insets}
          onPick={(gid, key) => {
            goTo(gid, key);
            setShowList(false);
          }}
          onClose={() => setShowList(false)}
        />
      )}

      {menu && <ChannelMenu channel={channel} groupId={groupId} onClose={() => setMenu(false)} />}
    </Shell>
  );
}

const ROW_H = s(58);

const clock = (sec: number) => {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const x = Math.floor(sec % 60);
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(x).padStart(2, '0')}`;
};

/** Movies and episodes: skip with ◀ ▶, resume where you left off. */
function VodPlayer({ screen }: { screen: Extract<PlayerScreen, { mode: 'vod' }> }) {
  const controls = useRef<VideoControls | null>(null);
  const insets = useSafeAreaInsets();
  const [state, setState] = useState<'loading' | 'playing' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [showInfo, setShowInfo] = useState(true);
  const [tick, setTick] = useState(0);
  const [pos, setPos] = useState({ current: 0, duration: 0 });
  const [resumeOffer, setResumeOffer] = useState<number | null>(null);
  const resumed = useRef(false);
  const url = screen.url;
  const pip = useApp((st) => st.config.pipEnabled);
  const [inPip, setInPip] = useState(false);

  useEffect(() => {
    void store.resumeFor(url).then((r) => {
      if (r && r.pos > 30) setResumeOffer(r.pos);
    });
  }, [url]);

  useEffect(() => {
    const t = setInterval(() => {
      const c = controls.current;
      if (!c) return;
      const p = c.position();
      setPos(p);
      if (p.current > 0) store.saveResumePoint(url, p.current, p.duration);
    }, 5000);
    return () => clearInterval(t);
  }, [url]);

  useEffect(() => {
    const t = setInterval(() => controls.current && setPos(controls.current.position()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!showInfo || resumeOffer != null) return;
    const t = setTimeout(() => setShowInfo(false), 5000);
    return () => clearTimeout(t);
  }, [showInfo, tick, resumeOffer]);

  // jump to the saved spot as soon as the video starts
  useEffect(() => {
    if (state === 'playing' && resumeOffer != null && !resumed.current) {
      resumed.current = true;
      controls.current?.seekTo(resumeOffer);
      store.flash(`Resumed at ${clock(resumeOffer)} · press ⏪ or ◀◀ to start over`);
      setResumeOffer(null);
    }
  }, [state, resumeOffer]);

  const onVideoState = useCallback((st: 'loading' | 'playing' | 'error', msg?: string) => {
    setState(st);
    if (st === 'error') setError(msg || 'This video could not be played.');
  }, []);

  const poke = () => {
    setShowInfo(true);
    setTick((t) => t + 1);
  };

  useBack(() => {
    const c = controls.current;
    if (c) {
      const p = c.position();
      if (p.current > 0) store.saveResumePoint(url, p.current, p.duration);
    }
    return false;
  });

  useRemote((k) => {
    const c = controls.current;
    if (!c) return;
    switch (k) {
      case 'left':
        c.seekBy(-10);
        break;
      case 'right':
        c.seekBy(10);
        break;
      case 'rewind':
        c.seekBy(-30);
        break;
      case 'fastForward':
        c.seekBy(30);
        break;
      case 'up':
        c.seekBy(300);
        break;
      case 'down':
        c.seekBy(-300);
        break;
      case 'playPause':
      case 'play':
      case 'pause':
        c.togglePause();
        break;
      case 'info':
        break;
      default:
        return;
    }
    poke();
  });

  const P = Pressable as any;
  return (
    <View style={ps.root}>
      <VideoSurface
        uri={url}
        isHls={/\.m3u8(\?|$)/i.test(url)}
        userAgent={store.getState().config.userAgent}
        onState={onVideoState}
        controlsRef={controls}
        pip={pip}
        onPipChange={setInPip}
      />
      {!inPip && (
      <P
        style={StyleSheet.absoluteFill}
        focusable
        hasTVPreferredFocus
        onPress={() => {
          // OK pauses/plays like TiviMate's VOD player; taps show the controls
          if (isTV) controls.current?.togglePause();
          poke();
        }}
      />
      )}
      {state === 'loading' && !error && (
        <View style={ps.centerFill} pointerEvents="none">
          <ActivityIndicator size="large" color="#fff" />
        </View>
      )}
      {!!error && (
        <View style={ps.centerFill} pointerEvents="box-none">
          <View style={ps.errBox}>
            <Text style={ps.err}>{error}</Text>
            <Button label="Back" preferred onPress={() => store.back()} />
          </View>
        </View>
      )}
      {showInfo && !inPip && (
        <View
          style={[ps.banner, { paddingBottom: s(16) + insets.bottom, paddingLeft: s(16) + insets.left, paddingRight: s(16) + insets.right }]}
          pointerEvents="box-none"
        >
          <Text style={ps.chTitle} numberOfLines={1}>
            {screen.title}
          </Text>
          {!!screen.subtitle && (
            <Text style={ps.progTitle} numberOfLines={1}>
              {screen.subtitle}
            </Text>
          )}
          <Text style={ps.dim}>
            {clock(pos.current)}
            {pos.duration ? ` / ${clock(pos.duration)}` : ''}
            {controls.current?.isPaused() ? '  ·  Paused' : ''}
          </Text>
          {pos.duration > 0 && <ProgressBar value={pos.current / pos.duration} />}
          {isTV ? (
            <Text style={ps.hint}>◀ ▶ 10 s · ⏪ ⏩ 30 s · ▲ ▼ 5 min · OK pause · Back to exit (resumes later)</Text>
          ) : (
            <Row style={{ gap: s(8), marginTop: s(12), flexWrap: 'wrap' }}>
              <Button label="Back" onPress={() => store.back()} />
              <Button label="−30s" onPress={() => controls.current?.seekBy(-30)} />
              <Button label="−10s" onPress={() => controls.current?.seekBy(-10)} />
              <Button label="⏯" onPress={() => controls.current?.togglePause()} />
              <Button label="+10s" onPress={() => controls.current?.seekBy(10)} />
              <Button label="+30s" onPress={() => controls.current?.seekBy(30)} />
              {Platform.OS !== 'web' && <Button label="⧉ PiP" onPress={() => controls.current?.startPip?.()} />}
            </Row>
          )}
        </View>
      )}
    </View>
  );
}

/** TiviMate-style side list over the video: groups on the left (press ◀), channels on the right. */
function ChannelListOverlay({
  groupId,
  currentKey,
  insets,
  onPick,
  onClose,
}: {
  groupId: string;
  currentKey: string;
  insets: { top: number; left: number; bottom: number };
  onPick: (groupId: string, key: string) => void;
  onClose: () => void;
}) {
  const groupsAll = useApp((st) => st.groups);
  const config = useApp((st) => st.config);
  const groups = useMemo(() => store.visibleGroups(), [groupsAll, config]);
  const [listGroup, setListGroup] = useState(groupId);
  const channels = useMemo(() => store.channelsIn(listGroup), [listGroup, groups]);
  const current = channels.findIndex((c) => c.key === currentKey);
  const now = Date.now();
  return (
    <View style={[ps.list, { paddingTop: s(10) + insets.top, paddingLeft: s(10) + insets.left, paddingBottom: s(10) + insets.bottom }]}>
      <Row style={{ flex: 1, alignItems: 'stretch' }}>
        <View style={{ width: isTV ? '34%' : '38%', marginRight: s(8) }}>
          <FlatList
            data={groups}
            keyExtractor={(g) => g.id}
            renderItem={({ item }) => (
              <Focusable
                selected={item.id === listGroup}
                style={ps.groupRow}
                onFocus={isTV ? () => setListGroup(item.id) : undefined}
                onPress={() => setListGroup(item.id)}
              >
                {(f) => (
                  <Text style={[ps.groupName, f && { color: '#fff' }]} numberOfLines={2}>
                    {item.title}
                  </Text>
                )}
              </Focusable>
            )}
          />
        </View>
        <View style={{ flex: 1 }}>
          <FlatList
            key={listGroup}
            data={channels}
            keyExtractor={(c) => c.key}
            initialScrollIndex={Math.max(0, (current >= 0 ? current : 0) - 3)}
            getItemLayout={(_d, i) => ({ length: ROW_H, offset: ROW_H * i, index: i })}
            renderItem={({ item, index: i }) => {
              const np = store.nowNext(item, now).now;
              const isCurrent = item.key === currentKey;
              return (
                <Focusable
                  preferred={listGroup === groupId ? isCurrent : i === 0}
                  selected={isCurrent}
                  style={ps.listRow}
                  onPress={() => onPick(listGroup, item.key)}
                >
                  {(f) => (
                    <Row>
                      <Text style={[ps.listNum, f && { color: '#fff' }]}>{isCurrent ? '▶' : i + 1}</Text>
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
        </View>
      </Row>
      {!isTV && <Button label="Close" onPress={onClose} />}
    </View>
  );
}

function RecordingPlayer({ recordingId }: { recordingId: string }) {
  const rec = useApp((st) => st.recordings.find((r) => r.id === recordingId));
  const controls = useRef<VideoControls | null>(null);
  const [state, setState] = useState<'loading' | 'playing' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [showInfo, setShowInfo] = useState(true);
  const [pos, setPos] = useState({ current: 0, duration: 0 });
  const insets = useSafeAreaInsets();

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
        <View
          style={[ps.banner, { paddingBottom: s(16) + insets.bottom, paddingLeft: s(16) + insets.left, paddingRight: s(16) + insets.right }]}
          pointerEvents="box-none"
        >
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
    width: isTV ? '55%' : '92%',
    maxWidth: 820,
    backgroundColor: 'rgba(13,17,23,0.94)',
    padding: s(10),
  },
  listRow: { height: ROW_H - 4, marginBottom: 4, justifyContent: 'center', paddingHorizontal: s(10) },
  groupRow: { paddingVertical: s(10), paddingHorizontal: s(10), marginBottom: 3 },
  groupName: { color: colors.text, fontSize: font.small, fontWeight: '600' },
  listNum: { color: colors.textDim, width: s(36), fontSize: font.small },
  listName: { color: colors.text, fontSize: font.body, fontWeight: '600' },
});
