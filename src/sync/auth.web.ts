// PC version: the browser keeps you signed in.
import { getAuth, type Auth } from 'firebase/auth';
import { firebaseApp } from './firebaseApp';

export function firebaseAuth(): Auth {
  return getAuth(firebaseApp());
}
