import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore
} from "firebase/firestore";
import { getAuth, type Auth } from "firebase/auth";

import firebaseConfig from '../../firebase-applet-config.json';

// 1. Primary Firebase Instance: Health Department / Clinic System (bgp-cms)
const app: FirebaseApp = initializeApp(firebaseConfig);
const dbId = (firebaseConfig as any).firestoreDatabaseId || "(default)";

let firestoreDb: Firestore;
try {
  firestoreDb = initializeFirestore(
    app,
    {
      experimentalAutoDetectLongPolling: true,
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager()
      })
    },
    dbId
  );
} catch {
  firestoreDb = getFirestore(app, dbId);
}

export const db: Firestore = firestoreDb;
export const auth: Auth = getAuth(app);

// 2. Secondary Read-Only Firebase Instance: Police Digital ID Registry (bg-police-id-system)
const metaEnv: Record<string, string | undefined> = (import.meta as any)?.env || {};
const policeIdFirebaseConfig = {
  apiKey: metaEnv.VITE_POLICE_ID_FIREBASE_API_KEY || "AIzaSyCM1WAt9B_9oq69F0N2Uhzz5gcV2w3PG40",
  authDomain: metaEnv.VITE_POLICE_ID_FIREBASE_AUTH_DOMAIN || "bg-police-id-system.firebaseapp.com",
  projectId: metaEnv.VITE_POLICE_ID_FIREBASE_PROJECT_ID || "bg-police-id-system",
  storageBucket: metaEnv.VITE_POLICE_ID_FIREBASE_STORAGE_BUCKET || "bg-police-id-system.firebasestorage.app",
  messagingSenderId: metaEnv.VITE_POLICE_ID_FIREBASE_MESSAGING_SENDER_ID || "754188638677",
  appId: metaEnv.VITE_POLICE_ID_FIREBASE_APP_ID || "1:754188638677:web:d50e94dbc8a4aacdb9c55c",
  measurementId: metaEnv.VITE_POLICE_ID_FIREBASE_MEASUREMENT_ID || "G-E4XG6QYRVR"
};

const policeIdApp: FirebaseApp = initializeApp(policeIdFirebaseConfig, "police-id-source");
let secondaryDb: Firestore;
try {
  secondaryDb = initializeFirestore(
    policeIdApp,
    { experimentalAutoDetectLongPolling: true },
    "(default)"
  );
} catch {
  secondaryDb = getFirestore(policeIdApp, "(default)");
}

export const policeIdDb: Firestore = secondaryDb;
export const policeIdAuth: Auth = getAuth(policeIdApp);
export default app;
