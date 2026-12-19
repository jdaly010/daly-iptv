// Remote-control keys on Android TV / Fire TV / onn / Apple TV.
import { useRef } from 'react';
import { useTVEventHandler } from 'react-native';

export type RemoteKey =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'select'
  | 'longSelect'
  | 'playPause'
  | 'play'
  | 'pause'
  | 'rewind'
  | 'fastForward'
  | 'channelUp'
  | 'channelDown'
  | 'info'
  | 'menu';

const KNOWN = new Set<string>([
  'up', 'down', 'left', 'right', 'select', 'longSelect', 'playPause', 'play', 'pause', 'rewind',
  'fastForward', 'channelUp', 'channelDown', 'info', 'menu',
]);

/** Calls handler once per key press (on key release). */
export function useRemote(handler: (key: RemoteKey) => void, enabled = true) {
  const ref = useRef(handler);
  ref.current = handler;
  const on = useRef(enabled);
  on.current = enabled;
  useTVEventHandler((evt) => {
    if (!on.current || !evt || !KNOWN.has(evt.eventType)) return;
    // Android sends key-down (0) and key-up (1); tvOS sends one event (-1/undefined).
    if (evt.eventKeyAction === 0) return;
    ref.current(evt.eventType as RemoteKey);
  });
}
