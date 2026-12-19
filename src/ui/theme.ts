import { Platform } from 'react-native';

export const isTV = !!Platform.isTV;
export const isWeb = Platform.OS === 'web';

// TV screens are read from across the room: scale type and spacing up.
const k = isTV ? 1.15 : 1;
export const s = (n: number) => Math.round(n * k);

export const colors = {
  bg: '#0d1117',
  panel: '#161b22',
  panelAlt: '#1f2630',
  border: '#2a3240',
  text: '#e6edf3',
  textDim: '#9aa6b2',
  accent: '#3d8bfd',
  accentText: '#ffffff',
  live: '#e5484d',
  good: '#2ea043',
  warn: '#d29922',
  selected: '#243042',
};

export const font = {
  title: s(24),
  heading: s(18),
  body: s(15),
  small: s(13),
  tiny: s(11),
};

export function fmtTime(ms: number): string {
  const d = new Date(ms);
  let h = d.getHours();
  const m = d.getMinutes();
  const ap = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return `${h}:${String(m).padStart(2, '0')}${ap}`;
}

export function fmtDay(ms: number): string {
  const d = new Date(ms);
  const today = new Date();
  const y = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return `${days[d.getDay()]} ${d.getMonth() + 1}/${d.getDate()}`;
}

export function fmtBytes(b?: number): string {
  if (!b) return '0 MB';
  if (b > 1e9) return `${(b / 1e9).toFixed(1)} GB`;
  return `${Math.round(b / 1e6)} MB`;
}
