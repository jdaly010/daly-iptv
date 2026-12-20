// Firebase project settings come from the build (GitHub secrets → EXPO_PUBLIC_* variables).
import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';

export const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? '',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? '',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID ?? '',
};

/** False when this build has no Firebase project set up: sync is simply hidden. */
export const syncConfigured = !!(firebaseConfig.apiKey && firebaseConfig.projectId);

export function firebaseApp(): FirebaseApp {
  return getApps()[0] ?? initializeApp(firebaseConfig);
}
