// Keyboard shortcuts for the PC version (arrow keys work like a remote).
import { useEffect, useRef } from 'react';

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

const MAP: Record<string, RemoteKey> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Enter: 'select',
  ' ': 'playPause',
  PageUp: 'channelUp',
  PageDown: 'channelDown',
  i: 'info',
  m: 'menu',
  ContextMenu: 'menu',
};

export function useRemote(handler: (key: RemoteKey) => void, enabled = true) {
  const ref = useRef(handler);
  ref.current = handler;
  const on = useRef(enabled);
  on.current = enabled;
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      const k = MAP[e.key];
      if (!k || !on.current) return;
      ref.current(k);
    };
    window.addEventListener('keyup', listener);
    return () => window.removeEventListener('keyup', listener);
  }, []);
}
