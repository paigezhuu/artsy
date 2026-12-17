import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyDW4e6WkOllBTnxoDMo4aMes6fiOaBuCd4',
  authDomain: 'coda-77d07.firebaseapp.com',
  projectId: 'coda-77d07',
  storageBucket: 'coda-77d07.firebasestorage.app',
  messagingSenderId: '1068245453116',
  appId: '1:1068245453116:web:34d1bee1d10076a9c67639',
  measurementId: 'G-NCKMEL7YW1',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();
