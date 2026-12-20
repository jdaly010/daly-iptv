// PC / browser video surface: hls.js for .m3u8 streams, mpegts.js for raw .ts streams.
import React, { useEffect, useImperativeHandle, useRef } from 'react';
import Hls from 'hls.js';
import mpegts from 'mpegts.js';
import type { VideoSurfaceProps } from './types';

export type { VideoControls, VideoSurfaceProps } from './types';

export function VideoSurface({ uri, isHls, onState, controlsRef }: VideoSurfaceProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    onState('loading');
    let hls: Hls | null = null;
    let ts: mpegts.Player | null = null;
    const onPlaying = () => onState('playing');
    const onWaiting = () => onState('loading');
    const onError = () => onState('error', 'This stream could not be played.');
    video.addEventListener('playing', onPlaying);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('error', onError);

    const isFile = /\.(mp4|m4v|mov|webm|mkv|avi)(\?|$)/i.test(uri);
    if (isFile) {
      video.src = uri; // movies and episodes: the browser plays these itself
    } else if (isHls && Hls.isSupported()) {
      hls = new Hls({ lowLatencyMode: false });
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) onState('error', `Stream error: ${data.details}`);
      });
      hls.loadSource(uri);
      hls.attachMedia(video);
    } else if (isHls && video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = uri; // Safari
    } else if (mpegts.isSupported()) {
      ts = mpegts.createPlayer({ type: 'mpegts', isLive: true, url: uri }, { enableStashBuffer: true, liveBufferLatencyChasing: false });
      ts.on(mpegts.Events.ERROR, () => onState('error', 'This stream could not be played.'));
      ts.attachMediaElement(video);
      ts.load();
    } else {
      video.src = uri;
    }
    video.play().catch(() => {
      // autoplay may need a click on some browsers
    });

    return () => {
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('error', onError);
      hls?.destroy();
      if (ts) {
        ts.pause();
        ts.unload();
        ts.detachMediaElement();
        ts.destroy();
      }
      video.removeAttribute('src');
      video.load();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri, isHls]);

  useImperativeHandle(
    controlsRef,
    () => ({
      seekBy: (sec: number) => {
        const v = videoRef.current;
        if (v) v.currentTime = Math.max(0, v.currentTime + sec);
      },
      seekTo: (sec: number) => {
        const v = videoRef.current;
        if (v) v.currentTime = Math.max(0, sec);
      },
      togglePause: () => {
        const v = videoRef.current;
        if (!v) return;
        if (v.paused) void v.play();
        else v.pause();
      },
      position: () => {
        const v = videoRef.current;
        return { current: v?.currentTime ?? 0, duration: Number.isFinite(v?.duration) ? v!.duration : 0 };
      },
      isPaused: () => !!videoRef.current?.paused,
    }),
    [],
  );

  return React.createElement('video', {
    ref: videoRef,
    autoPlay: true,
    playsInline: true,
    style: { position: 'absolute', inset: 0, width: '100%', height: '100%', backgroundColor: '#000', objectFit: 'contain' },
  });
}
