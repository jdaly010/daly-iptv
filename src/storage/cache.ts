// Native (Android/iOS) cache: JSON blobs saved as files in the app's storage.
import { Directory, File, Paths } from 'expo-file-system';

const dir = () => {
  const d = new Directory(Paths.document, 'cache');
  if (!d.exists) d.create({ idempotent: true, intermediates: true });
  return d;
};

export async function saveJson(name: string, value: unknown): Promise<void> {
  const f = new File(dir(), `${name}.json`);
  f.create({ overwrite: true });
  f.write(JSON.stringify(value));
}

export async function loadJson<T>(name: string): Promise<T | null> {
  try {
    const f = new File(dir(), `${name}.json`);
    if (!f.exists) return null;
    return JSON.parse(await f.text()) as T;
  } catch {
    return null;
  }
}

export async function removeJson(name: string): Promise<void> {
  try {
    const f = new File(dir(), `${name}.json`);
    if (f.exists) f.delete();
  } catch {
    // ignore
  }
}

export async function clearCache(): Promise<void> {
  try {
    const d = new Directory(Paths.document, 'cache');
    if (d.exists) d.delete();
  } catch {
    // ignore
  }
}
