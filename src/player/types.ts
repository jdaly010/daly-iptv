import type React from 'react';

export interface VideoControls {
  seekBy: (seconds: number) => void;
  seekTo: (seconds: number) => void;
  togglePause: () => void;
  position: () => { current: number; duration: number };
  isPaused: () => boolean;
  /** Shrink to a floating window (phones and tablets). */
  startPip?: () => void;
}

export interface VideoSurfaceProps {
  uri: string;
  isHls: boolean;
  userAgent: string;
  onState: (state: 'loading' | 'playing' | 'error', message?: string) => void;
  controlsRef: React.Ref<VideoControls | null>;
  /** Keep playing in picture-in-picture when the user leaves the app. */
  pip?: boolean;
  onPipChange?: (active: boolean) => void;
}
