// Account sync: each person's settings live in their own Firestore record
// (users/<their id>), readable only by them. Changes made on one device show
// up on the others within seconds.
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, initializeFirestore, onSnapshot, setDoc, type Firestore } from 'firebase/firestore';
import { firebaseApp, syncConfigured } from './firebaseApp';
import { firebaseAuth } from './auth';

export { syncConfigured };

export interface CloudData {
  config?: string; // JSON
  layout?: string; // JSON
  resume?: string; // JSON
  updatedAt?: number;
  device?: string;
}

export interface SyncHandlers {
  /** Current local data to upload. */
  snapshot: () => { config: string; layout: string; resume: string };
  /** Apply data that changed on another device. */
  apply: (data: CloudData) => Promise<void>;
  onAccount: (email: string | null) => void;
  onStatus: (status: string) => void;
}

let db: Firestore | null = null;
const firestore = () => (db ??= initializeFirestore(firebaseApp(), { experimentalAutoDetectLongPolling: true }));

async function deviceId(): Promise<string> {
  let id = await AsyncStorage.getItem('lineup.deviceId');
  if (!id) {
    id = Math.random().toString(36).slice(2) + Date.now().toString(36);
    await AsyncStorage.setItem('lineup.deviceId', id);
  }
  return id;
}

export function friendlyAuthError(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  const map: Record<string, string> = {
    'auth/invalid-email': 'That email address doesn’t look right.',
    'auth/invalid-credential': 'Wrong email or password.',
    'auth/wrong-password': 'Wrong email or password.',
    'auth/user-not-found': 'No account with that email. Choose “Create account”.',
    'auth/email-already-in-use': 'There’s already an account with that email. Choose “Sign in”.',
    'auth/weak-password': 'Use a password with at least 6 characters.',
    'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
    'auth/network-request-failed': 'Couldn’t reach the sync service. Check the internet connection.',
  };
  return map[code] || (e instanceof Error ? e.message : String(e));
}

export class Sync {
  private user: User | null = null;
  private device = '';
  private unsubDoc: (() => void) | null = null;
  private pushTimer: ReturnType<typeof setTimeout> | null = null;
  private lastPushed = '';
  private applying = false;

  constructor(private h: SyncHandlers) {}

  async start() {
    if (!syncConfigured) return;
    this.device = await deviceId();
    onAuthStateChanged(firebaseAuth(), (u) => {
      this.user = u;
      this.h.onAccount(u?.email ?? null);
      this.unsubDoc?.();
      this.unsubDoc = null;
      if (u) this.listen(u);
    });
  }

  private ref(u: User) {
    return doc(firestore(), 'users', u.uid);
  }

  private listen(u: User) {
    this.unsubDoc = onSnapshot(
      this.ref(u),
      async (snap) => {
        const data = snap.data() as CloudData | undefined;
        if (!data) {
          // brand-new account: upload this device's setup
          await this.pushNow();
          return;
        }
        if (data.device === this.device && this.lastPushed) return; // our own write
        this.applying = true;
        try {
          await this.h.apply(data);
          this.lastPushed = JSON.stringify(this.pick(this.h.snapshot()));
          this.h.onStatus(`Synced ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`);
        } finally {
          this.applying = false;
        }
      },
      (err) => this.h.onStatus(`Sync problem: ${friendlyAuthError(err)}`),
    );
  }

  private pick(d: { config: string; layout: string; resume: string }) {
    return d;
  }

  /** Call after any local change; uploads a moment later (changes are batched). */
  schedulePush(delayMs = 1500) {
    if (!this.user || this.applying) return;
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => void this.pushNow(), delayMs);
  }

  async pushNow() {
    const u = this.user;
    if (!u) return;
    const snap = this.pick(this.h.snapshot());
    const key = JSON.stringify(snap);
    if (key === this.lastPushed) return;
    try {
      await setDoc(this.ref(u), { ...snap, updatedAt: Date.now(), device: this.device } satisfies CloudData);
      this.lastPushed = key;
      this.h.onStatus(`Synced ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`);
    } catch (e) {
      this.h.onStatus(`Couldn’t sync: ${friendlyAuthError(e)}`);
    }
  }

  /** Signs in. The account's saved setup replaces this device's. */
  async signIn(email: string, password: string) {
    this.lastPushed = '';
    await signInWithEmailAndPassword(firebaseAuth(), email.trim(), password);
  }

  /** Creates an account and uploads this device's current setup to it. */
  async createAccount(email: string, password: string) {
    this.lastPushed = '';
    await createUserWithEmailAndPassword(firebaseAuth(), email.trim(), password);
  }

  async resetPassword(email: string) {
    await sendPasswordResetEmail(firebaseAuth(), email.trim());
  }

  async signOut() {
    await this.pushNow();
    await signOut(firebaseAuth());
  }

  /** Checks the account once (used by "Sync now"). */
  async pullNow() {
    const u = this.user;
    if (!u) return;
    const snap = await getDoc(this.ref(u));
    const data = snap.data() as CloudData | undefined;
    if (data) {
      this.applying = true;
      try {
        await this.h.apply(data);
      } finally {
        this.applying = false;
      }
    }
    await this.pushNow();
  }
}
