import type React from 'react';

export interface VideoControls {
  seekBy: (seconds: number) => void;
  togglePause: () => void;
  position: () => { current: number; duration: number };
  isPaused: () => boolean;
}

export interface VideoSurfaceProps {
  uri: string;
  isHls: boolean;
  userAgent: string;
  onState: (state: 'loading' | 'playing' | 'error', message?: string) => void;
  controlsRef: React.Ref<VideoControls | null>;
}
