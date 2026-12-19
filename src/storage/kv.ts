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
