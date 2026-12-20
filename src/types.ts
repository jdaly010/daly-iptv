// Shared data types for Daly IPTV.

export type SourceType = 'm3u' | 'xtream';

export interface PlaylistSource {
  id: string;
  name: string;
  type: SourceType;
  url: string; // M3U link (type m3u)
  server: string; // Xtream server, e.g. http://host:8080 (type xtream)
  username: string;
  password: string;
  epgUrl: string; // optional guide (XMLTV) link; Xtream builds one automatically
}

/** A channel exactly as it appears in a provider's playlist. */
export interface RawChannel {
  name: string;
  tvgId: string;
  tvgName: string;
  logo: string;
  group: string;
  url: string;
  catchup?: string; // catchup mode from the M3U (default, append, shift, flussonic, xc)
  catchupDays?: number;
  catchupSource?: string;
  displayName?: string; // set for layout entries: the name to show instead of the provider's
}

export type CatchupMode = 'xc' | 'default' | 'append' | 'shift' | 'flussonic';

export interface CatchupInfo {
  mode: CatchupMode;
  days: number;
  source?: string;
}

/** A channel in the final lineup (after the template/layout is applied). */
export interface Channel {
  key: string; // stable id used for favorites, overrides and recordings
  name: string;
  logo: string;
  group: string; // group id it is shown in
  url: string;
  backupUrl?: string; // same channel from the template provider, tried if the main stream fails
  epgIds: string[];
  matched: boolean;
  originalGroup: string;
  catchup?: CatchupInfo;
}

export interface Program {
  start: number; // epoch ms
  end: number;
  title: string;
  desc?: string;
}

export interface Group {
  id: string; // original group name (before renaming)
  title: string; // shown name
  hidden: boolean;
  channels: Channel[];
}

/** A shareable channel layout: groups and channel names only, no links or logins. */
export interface Layout {
  version: 1;
  name: string;
  groups: LayoutGroup[];
}

export interface LayoutGroup {
  name: string;
  channels: string[];
  // Optional, parallel to `channels` (filled when importing a Lineup Studio lineup.json):
  tvgIds?: string[]; // guide ids, the most reliable way to match across providers
  aliases?: string[][]; // other names the channel goes by (e.g. fixes made in Lineup Studio)
  showNames?: boolean; // show the layout's channel names instead of the provider's
}

export const LAYOUT_TEMPLATE_ID = '__layout__';
export const FAVORITES_ID = '__favorites__';
export const UNMATCHED_PREFIX = 'Other · ';
export const DEFAULT_USER_AGENT = 'VLC/3.0.20 LibVLC/3.0.20';

export interface Config {
  playlists: PlaylistSource[];
  sourceId: string | null; // playlist whose streams are played
  templateId: string | null; // playlist id, LAYOUT_TEMPLATE_ID, or null
  hideUnmatched: boolean;
  useBackupStreams: boolean;
  extraEpgUrls: string[];
  hiddenGroups: string[];
  groupRenames: Record<string, string>;
  groupOrder: string[];
  channelOverrides: Record<string, string>; // channel key -> group id
  favorites: string[]; // channel keys
  userAgent: string;
  recordPaddingBeforeMin: number;
  recordPaddingAfterMin: number;
  pipEnabled: boolean; // keep playing in a small window when you leave the app
  vodSourceId: string | null; // playlist for Movies & Shows (null = the streams playlist)
  lastChannelKey: string | null; // channel shown in the home-screen preview
  lastGroupId: string | null;
}

export const defaultConfig = (): Config => ({
  playlists: [],
  sourceId: null,
  templateId: null,
  hideUnmatched: false,
  useBackupStreams: true,
  extraEpgUrls: [],
  hiddenGroups: [],
  groupRenames: {},
  groupOrder: [],
  channelOverrides: {},
  favorites: [],
  userAgent: DEFAULT_USER_AGENT,
  recordPaddingBeforeMin: 1,
  recordPaddingAfterMin: 3,
  pipEnabled: true,
  vodSourceId: null,
  lastChannelKey: null,
  lastGroupId: null,
});

export type RecordingStatus = 'scheduled' | 'recording' | 'done' | 'failed' | 'cancelled';

export interface Recording {
  id: string;
  channelKey: string;
  channelName: string;
  title: string;
  start: number; // planned start (ms), padding already applied
  end: number; // planned end (ms)
  url: string;
  backupUrl?: string;
  status: RecordingStatus;
  file?: string; // file uri on the device
  bytes?: number;
  error?: string;
}
