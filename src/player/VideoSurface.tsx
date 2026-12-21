// Android / iOS / TV video surface (ExoPlayer on Android via expo-video).
import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEventListener } from 'expo';
import type { VideoSurfaceProps } from './types';

export type { VideoControls, VideoSurfaceProps } from './types';

export function VideoSurface({ uri, isHls, userAgent, onState, controlsRef, pip, onPipChange }: VideoSurfaceProps) {
  const player = useVideoPlayer(null);
  const viewRef = useRef<VideoView | null>(null);

  useEffect(() => {
    // with picture-in-picture on, sound and video carry on when you switch apps
    player.staysActiveInBackground = !!pip;
  }, [player, pip]);

  useEffect(() => {
    let cancelled = false;
    onState('loading');
    const isFile = uri.startsWith('file:');
    player
      .replaceAsync({
        uri,
        contentType: isHls ? 'hls' : 'progressive',
        headers: isFile ? undefined : { 'User-Agent': userAgent },
      })
      .then(() => {
        if (!cancelled) player.play();
      })
      .catch((e: unknown) => {
        if (!cancelled) onState('error', e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri, isHls, userAgent, player]);

  useEventListener(player, 'statusChange', ({ status, error }) => {
    if (status === 'error') onState('error', error?.message);
    else if (status === 'loading') onState('loading');
    else if (status === 'readyToPlay') onState('playing');
  });

  useImperativeHandle(
    controlsRef,
    () => ({
      seekBy: (sec: number) => player.seekBy(sec),
      seekTo: (sec: number) => {
        player.currentTime = sec;
      },
      togglePause: () => (player.playing ? player.pause() : player.play()),
      position: () => ({ current: player.currentTime || 0, duration: player.duration || 0 }),
      isPaused: () => !player.playing,
      startPip: () => {
        void viewRef.current?.startPictureInPicture().catch(() => {});
      },
    }),
    [player],
  );

  // On TV boxes the video itself must never take the remote's focus (it shows no
  // highlight, so the cursor would seem to vanish): block focus for it and its children.
  const NoFocusView = View as any;
  return (
    <NoFocusView style={StyleSheet.absoluteFill} tvFocusable={false} focusable={false} pointerEvents="none">
    <VideoView
      ref={viewRef}
      player={player}
      style={StyleSheet.absoluteFill}
      nativeControls={false}
      contentFit="contain"
      allowsPictureInPicture={!!pip}
      startsPictureInPictureAutomatically={!!pip}
      onPictureInPictureStart={() => onPipChange?.(true)}
      onPictureInPictureStop={() => onPipChange?.(false)}
    />
    </NoFocusView>
  );
}
