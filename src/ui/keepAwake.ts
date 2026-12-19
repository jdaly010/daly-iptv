import { useKeepAwake } from 'expo-keep-awake';

/** Keeps the TV/phone screen on while video plays. */
export const useScreenAwake = () => useKeepAwake();
