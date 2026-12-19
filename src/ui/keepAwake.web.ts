import { useEffect } from 'react';

/** Browser version: uses the Screen Wake Lock API when available, quietly. */
export function useScreenAwake() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request('screen').then((l) => (lock = l), () => {});
    return () => {
      lock?.release().catch(() => {});
    };
  }, []);
}
