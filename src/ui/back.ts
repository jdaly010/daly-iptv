// A small stack of "back" handlers so overlays (channel list, dialogs) close
// before the screen itself goes back.
import { useEffect, useRef } from 'react';

type Handler = () => boolean;
const stack: { fn: { current: Handler } }[] = [];

export function handleBack(): boolean {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (stack[i].fn.current()) return true;
  }
  return false;
}

/** Registers a handler while mounted; return true if it consumed the back press. */
export function useBack(handler: Handler) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const entry = { fn: ref };
    stack.push(entry);
    return () => {
      const i = stack.indexOf(entry);
      if (i >= 0) stack.splice(i, 1);
    };
  }, []);
}
