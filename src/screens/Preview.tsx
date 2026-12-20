import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../ui/AppText';
import { store, useApp } from '../state/store';
import { VideoSurface, type VideoControls } from '../player/VideoSurface';
import { ProgressBar } from '../ui/components';
import { colors, font, fmtTime, isTV, s } from '../ui/theme';
import type { Channel } from '../types';

const isHlsUrl = (u: string) => /\.m3u8(\?|$)/i.test(u) || /\/hls\//i.test(u);

/** Small live preview, like TiviMate's: plays the selected channel next to the list. */
export function PreviewPlayer({ channel, onFullscreen }: { channel?: Channel; onFullscreen: () => void }) {
  const ua = useApp((st) => st.config.userAgent);
  const pip = useApp((st) => st.config.pipEnabled);
  const [useBackup, setUseBackup] = useState(false);
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<'loading' | 'playing' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const controls = useRef<VideoControls | null>(null);

  useEffect(() => {
    setUseBackup(false);
    setRetry(0);
    setError(null);
  }, [channel?.key]);

  const live = useRef({ retry, useBackup, channel });
  live.current = { retry, useBackup, channel };
  const onState = useCallback((st: 'loading' | 'playing' | 'error', msg?: string) => {
    setState(st);
    if (st !== 'error') {
      if (st === 'playing') setError(null);
      return;
    }
    const cur = live.current;
    if (cur.retry < 1) setTimeout(() => setRetry((r) => r + 1), 1500);
    else if (!cur.useBackup && cur.channel?.backupUrl) {
      setUseBackup(true);
      setRetry(0);
    } else setError(msg || 'This channel could not be played.');
  }, []);

  const uri = channel ? (useBackup && channel.backupUrl ? channel.backupUrl : channel.url) : null;
  const P = Pressable as any;

  return (
    <P style={pv.box} onPress={onFullscreen} focusable={false} disabled={!channel}>
      {uri ? (
        <VideoSurface
          key={`${uri}#${retry}`}
          uri={uri}
          isHls={isHlsUrl(uri)}
          userAgent={ua}
          onState={onState}
          controlsRef={controls}
          pip={pip}
        />
      ) : (
        <View style={pv.center}>
          <Text style={pv.placeholder}>{isTV ? 'Press OK on a channel to preview it' : 'Tap a channel to preview it'}</Text>
        </View>
      )}
      {!!uri && state === 'loading' && !error && (
        <View style={pv.center} pointerEvents="none">
          <ActivityIndicator color="#fff" />
        </View>
      )}
      {!!error && (
        <View style={pv.center} pointerEvents="none">
          <Text style={pv.err}>{error}</Text>
        </View>
      )}
      {!!uri && !isTV && (
        <View style={pv.fsHint} pointerEvents="none">
          <Text style={pv.fsText}>⤢</Text>
        </View>
      )}
    </P>
  );
}

/** Name, current show and what's next, shown under the preview. */
export function NowInfo({ channel, now, compact }: { channel?: Channel; now: number; compact?: boolean }) {
  useApp((st) => st.epgVersion);
  if (!channel) return null;
  const { now: p, next } = store.nowNext(channel, now);
  return (
    <View style={{ marginTop: s(8) }}>
      <Text style={pv.chName} numberOfLines={1}>
        {channel.name}
      </Text>
      {p ? (
        <>
          <Text style={pv.title} numberOfLines={compact ? 1 : 2}>
            {p.title}
          </Text>
          <Text style={pv.meta}>
            {fmtTime(p.start)}–{fmtTime(p.end)} · {Math.max(0, Math.round((p.end - now) / 60000))} min left
          </Text>
          <ProgressBar value={(now - p.start) / (p.end - p.start)} />
          {!compact && !!p.desc && (
            <Text style={pv.desc} numberOfLines={isTV ? 3 : 4}>
              {p.desc}
            </Text>
          )}
        </>
      ) : (
        <Text style={pv.meta}>No guide information</Text>
      )}
      {!!next && (
        <Text style={pv.meta} numberOfLines={1}>
          Next: {fmtTime(next.start)} {next.title}
        </Text>
      )}
    </View>
  );
}

const pv = StyleSheet.create({
  box: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000', borderRadius: 10, overflow: 'hidden' },
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: s(12) },
  placeholder: { color: colors.textDim, fontSize: font.small, textAlign: 'center' },
  err: { color: colors.text, fontSize: font.small, textAlign: 'center' },
  fsHint: { position: 'absolute', right: 8, bottom: 6, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 6, paddingHorizontal: 6 },
  fsText: { color: '#fff', fontSize: font.body },
  chName: { color: colors.text, fontSize: font.heading, fontWeight: '800' },
  title: { color: colors.text, fontSize: font.body, fontWeight: '600', marginTop: 2 },
  meta: { color: colors.textDim, fontSize: font.small, marginTop: 2 },
  desc: { color: colors.text, fontSize: font.small, marginTop: s(6), opacity: 0.9 },
});
