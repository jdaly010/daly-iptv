import { DecodeUTF8, Gunzip } from 'fflate';

/**
 * Bytes -> text, transparently un-gzipping .gz files (common for guides).
 */
export function textPipeline(onText: (s: string) => void) {
  let started = false;
  let gunzip: Gunzip | null = null;
  let pending: Uint8Array | null = null;
  const decoder = new DecodeUTF8((s) => {
    if (s) onText(s);
  });

  const start = (first: Uint8Array) => {
    started = true;
    if (first.length >= 2 && first[0] === 0x1f && first[1] === 0x8b) {
      gunzip = new Gunzip((data, final) => decoder.push(data, final));
    }
  };

  return {
    push(chunk: Uint8Array) {
      if (!started) {
        // need at least 2 bytes to detect gzip
        const merged: Uint8Array = pending ? concat(pending, chunk) : chunk;
        if (merged.length < 2) {
          pending = merged;
          return;
        }
        pending = null;
        start(merged);
        chunk = merged;
      }
      if (gunzip) gunzip.push(chunk);
      else decoder.push(chunk);
    },
    end() {
      if (!started) {
        if (pending) start(pending);
        else started = true;
        if (pending) {
          const p = pending;
          pending = null;
          if (gunzip) (gunzip as Gunzip).push(p);
          else decoder.push(p);
        }
      }
      if (gunzip) (gunzip as Gunzip).push(new Uint8Array(0), true);
      else decoder.push(new Uint8Array(0), true);
    },
  };
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}
