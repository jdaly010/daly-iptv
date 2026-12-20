import AsyncStorage from '@react-native-async-storage/async-storage';
import { Config, defaultConfig, Recording } from '../types';

const CONFIG_KEY = 'lineup.config.v1';
const RECORDINGS_KEY = 'lineup.recordings.v1';
const REFRESH_KEY = 'lineup.lastRefresh';

export async function loadConfig(): Promise<Config> {
  try {
    const text = await AsyncStorage.getItem(CONFIG_KEY);
    if (!text) return defaultConfig();
    return { ...defaultConfig(), ...JSON.parse(text) };
  } catch {
    return defaultConfig();
  }
}

export async function saveConfig(c: Config): Promise<void> {
  await AsyncStorage.setItem(CONFIG_KEY, JSON.stringify(c));
}

export async function loadRecordings(): Promise<Recording[]> {
  try {
    const text = await AsyncStorage.getItem(RECORDINGS_KEY);
    return text ? JSON.parse(text) : [];
  } catch {
    return [];
  }
}

export async function saveRecordings(r: Recording[]): Promise<void> {
  await AsyncStorage.setItem(RECORDINGS_KEY, JSON.stringify(r));
}

export async function getLastRefresh(): Promise<number> {
  const v = await AsyncStorage.getItem(REFRESH_KEY);
  return v ? Number(v) : 0;
}

export async function setLastRefresh(t: number): Promise<void> {
  await AsyncStorage.setItem(REFRESH_KEY, String(t));
}

const RESUME_KEY = 'lineup.resume.v1';
export type ResumeMap = Record<string, { pos: number; dur: number; at: number }>;

export async function loadResume(): Promise<ResumeMap> {
  try {
    const t = await AsyncStorage.getItem(RESUME_KEY);
    return t ? JSON.parse(t) : {};
  } catch {
    return {};
  }
}

export async function saveResume(m: ResumeMap): Promise<void> {
  // keep the 300 most recent
  const entries = Object.entries(m).sort((a, b) => b[1].at - a[1].at).slice(0, 300);
  await AsyncStorage.setItem(RESUME_KEY, JSON.stringify(Object.fromEntries(entries)));
}
