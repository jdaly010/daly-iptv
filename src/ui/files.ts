// Share a text file (layout / backup) and pick one back. Native version.
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';

export async function shareTextFile(name: string, text: string): Promise<string> {
  const f = new File(Paths.cache, name);
  f.create({ overwrite: true });
  f.write(text);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(f.uri, { mimeType: 'application/json', dialogTitle: name });
    return 'shared';
  }
  throw new Error('Sharing isn’t available on this device. Use a phone or PC to share files.');
}

/** Returns the picked file's text, or null if cancelled. */
export async function pickTextFile(): Promise<string | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.length) return null;
  return new File(res.assets[0].uri).text();
}
