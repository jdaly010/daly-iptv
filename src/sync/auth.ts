// Phones, tablets and TV boxes: stay signed in using the device's storage.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAuth, initializeAuth, type Auth } from 'firebase/auth';
import { firebaseApp } from './firebaseApp';

let instance: Auth | null = null;

export function firebaseAuth(): Auth {
  if (!instance) {
    try {
      // the React Native build of firebase/auth provides this
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getReactNativePersistence } = require('firebase/auth');
      instance = initializeAuth(firebaseApp(), { persistence: getReactNativePersistence(AsyncStorage) });
    } catch {
      instance = getAuth(firebaseApp());
    }
  }
  return instance;
}
