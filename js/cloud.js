/**
 * cloud.js — Real-Time Firebase Cloud Sync (Google & Email/Password Auth + Cloud Firestore).
 *
 * Architecture:
 * - Loads Firebase v10 modular SDK lazily ONLY when a valid Firebase config is present,
 *   so purely local/offline usage has zero network overhead.
 * - Stores core state at: users/{uid}/paceflow/state
 * - Splits Journal Photo of the Day blobs into: users/{uid}/photos/{dateKey}
 *   so Firestore's 1 MiB per-document limit is never hit even with 100+ diary photos!
 * - Real-time onSnapshot listener keeps laptop & phone automatically synced.
 */

import { DEFAULT_FIREBASE_CONFIG } from './firebase-config.js';

const FB_VER = '10.14.1';
const FB_ORIGIN = ['https:', '', 'www.gstatic.com', 'firebasejs', FB_VER].join('/');

let sdk = null;
let appInstance = null;
let auth = null;
let db = null;
let activeConfigKey = '';
let currentUser = null;
let unsubAuth = null;
let unsubStateSnap = null;
let pushTimer = null;
let isApplyingRemote = false;

const statusListeners = new Set();
let statusState = {
  configured: false,
  state: 'local', // 'local' | 'connecting' | 'signed_out' | 'syncing' | 'synced' | 'error'
  user: null,
  lastSyncedAt: null,
  error: ''
};

function notifyStatus(partial) {
  statusState = { ...statusState, ...partial };
  statusListeners.forEach((fn) => fn(statusState));
}

export function getCloudStatus() {
  return statusState;
}

export function subscribeCloudStatus(fn) {
  statusListeners.add(fn);
  fn(statusState);
  return () => statusListeners.delete(fn);
}

export function resolveFirebaseConfig(settingsConfig) {
  if (settingsConfig && settingsConfig.apiKey && settingsConfig.projectId) {
    return settingsConfig;
  }
  if (DEFAULT_FIREBASE_CONFIG && DEFAULT_FIREBASE_CONFIG.apiKey && DEFAULT_FIREBASE_CONFIG.projectId) {
    return DEFAULT_FIREBASE_CONFIG;
  }
  return null;
}

async function loadFirebaseSDK() {
  if (sdk) return sdk;
  const [appMod, authMod, fsMod] = await Promise.all([
    import(`${FB_ORIGIN}/firebase-app.js`),
    import(`${FB_ORIGIN}/firebase-auth.js`),
    import(`${FB_ORIGIN}/firebase-firestore.js`)
  ]);
  sdk = { appMod, authMod, fsMod };
  return sdk;
}

/**
 * Splits state into:
 *  - coreState (all logs/tasks/runs/spend/journal text WITHOUT photoDataUrl)
 *  - photosMap ({ [dateKey]: photoDataUrl })
 */
function splitStateAndPhotos(fullState) {
  const photosMap = {};
  const cleanLogs = {};
  const logs = fullState?.logs || {};

  Object.keys(logs).forEach((dateKey) => {
    const day = logs[dateKey];
    if (!day) return;
    if (day.journal && day.journal.photoDataUrl) {
      photosMap[dateKey] = day.journal.photoDataUrl;
      const { photoDataUrl, ...journalRest } = day.journal;
      cleanLogs[dateKey] = { ...day, journal: journalRest };
    } else {
      cleanLogs[dateKey] = day;
    }
  });

  const coreState = {
    version: fullState.version || 4,
    lastModifiedAt: fullState.lastModifiedAt || new Date().toISOString(),
    profile: fullState.profile || {},
    settings: {
      ...(fullState.settings || {}),
      // Never overwrite local device firebaseConfig with null from another device
      firebaseConfig: fullState.settings?.firebaseConfig || null
    },
    recurringTasks: Array.isArray(fullState.recurringTasks) ? fullState.recurringTasks : [],
    challenges: Array.isArray(fullState.challenges) ? fullState.challenges : [],
    logs: cleanLogs
  };

  return { coreState, photosMap };
}

function mergePhotosIntoState(coreState, photosMap) {
  const mergedLogs = {};
  const logs = coreState?.logs || {};
  Object.keys(logs).forEach((dateKey) => {
    const day = logs[dateKey];
    if (day?.journal && photosMap[dateKey]) {
      mergedLogs[dateKey] = {
        ...day,
        journal: { ...day.journal, photoDataUrl: photosMap[dateKey] }
      };
    } else {
      mergedLogs[dateKey] = day;
    }
  });
  return { ...coreState, logs: mergedLogs };
}

class CloudSyncManager {
  constructor() {
    this.storeRef = null;
  }

  attachStore(storeInstance) {
    this.storeRef = storeInstance;
  }

  async init(config) {
    const valid = resolveFirebaseConfig(config);
    if (!valid) {
      this.teardownListeners();
      notifyStatus({ configured: false, state: 'local', user: null, error: '' });
      return false;
    }

    const cfgKey = `${valid.projectId}:${valid.apiKey}`;
    if (cfgKey === activeConfigKey && auth && db) {
      return true;
    }

    notifyStatus({ configured: true, state: 'connecting', error: '' });

    try {
      const { appMod, authMod, fsMod } = await loadFirebaseSDK();
      this.teardownListeners();

      const existing = appMod.getApps().find((a) => a.name === 'paceflow');
      if (existing) {
        await appMod.deleteApp(existing);
      }

      appInstance = appMod.initializeApp(valid, 'paceflow');
      auth = authMod.getAuth(appInstance);
      db = fsMod.getFirestore(appInstance);
      activeConfigKey = cfgKey;

      unsubAuth = authMod.onAuthStateChanged(auth, async (user) => {
        currentUser = user;
        if (!user) {
          this.stopRealtimeListener();
          notifyStatus({
            configured: true,
            state: 'signed_out',
            user: null,
            error: ''
          });
          return;
        }

        notifyStatus({
          configured: true,
          state: 'syncing',
          user: {
            uid: user.uid,
            email: user.email || '',
            displayName: user.displayName || user.email || 'Account'
          },
          error: ''
        });

        await this.startRealtimeSync(user.uid);
      });

      return true;
    } catch (err) {
      console.error('Firebase init failed:', err);
      notifyStatus({
        configured: true,
        state: 'error',
        error: err?.message || 'Could not initialize Firebase. Check your config.'
      });
      return false;
    }
  }

  teardownListeners() {
    this.stopRealtimeListener();
    if (unsubAuth) {
      unsubAuth();
      unsubAuth = null;
    }
  }

  stopRealtimeListener() {
    if (unsubStateSnap) {
      unsubStateSnap();
      unsubStateSnap = null;
    }
  }

  async startRealtimeSync(uid) {
    if (!db || !sdk || !this.storeRef) return;
    this.stopRealtimeListener();
    const { fsMod } = sdk;
    const stateDocRef = fsMod.doc(db, 'users', uid, 'paceflow', 'state');

    // Initial reconciliation: check if remote exists
    try {
      const snap = await fsMod.getDoc(stateDocRef);
      const localState = this.storeRef.state;
      const localHasData = Object.keys(localState.logs || {}).length > 0 || Boolean(localState.profile?.name);

      if (!snap.exists()) {
        if (localHasData) {
          await this.pushNow();
        } else {
          notifyStatus({ state: 'synced', lastSyncedAt: new Date().toISOString(), error: '' });
        }
      } else {
        const remoteCore = snap.data();
        const remoteTs = remoteCore.lastModifiedAt ? Date.parse(remoteCore.lastModifiedAt) : 0;
        const localTs = localState.lastModifiedAt ? Date.parse(localState.lastModifiedAt) : 0;

        if (!localHasData || remoteTs >= localTs) {
          await this.pullNow();
        } else {
          await this.pushNow();
        }
      }
    } catch (err) {
      console.error('Initial sync error:', err);
      notifyStatus({ state: 'error', error: err?.message || 'Firestore read failed. Check Firestore rules.' });
      return;
    }

    // Live real-time listener for changes from other devices
    unsubStateSnap = fsMod.onSnapshot(
      stateDocRef,
      async (snap) => {
        if (!snap.exists() || snap.metadata.hasPendingWrites) return;
        const remoteCore = snap.data();
        const remoteTs = remoteCore.lastModifiedAt ? Date.parse(remoteCore.lastModifiedAt) : 0;
        const localTs = this.storeRef.state.lastModifiedAt
          ? Date.parse(this.storeRef.state.lastModifiedAt)
          : 0;

        if (remoteTs > localTs) {
          await this.applyRemoteCore(uid, remoteCore);
        }
      },
      (err) => {
        console.error('Realtime snapshot error:', err);
        notifyStatus({ state: 'error', error: err?.message || 'Realtime sync interrupted.' });
      }
    );
  }

  async applyRemoteCore(uid, remoteCore) {
    if (!db || !sdk || !this.storeRef) return;
    const { fsMod } = sdk;
    notifyStatus({ state: 'syncing', error: '' });

    try {
      const photosCol = fsMod.collection(db, 'users', uid, 'photos');
      const photoSnaps = await fsMod.getDocs(photosCol);
      const photosMap = {};
      photoSnaps.forEach((docSnap) => {
        const data = docSnap.data();
        if (data?.dataUrl) photosMap[docSnap.id] = data.dataUrl;
      });

      const merged = mergePhotosIntoState(remoteCore, photosMap);
      isApplyingRemote = true;
      this.storeRef.applyRemoteState(merged);
      isApplyingRemote = false;

      notifyStatus({ state: 'synced', lastSyncedAt: new Date().toISOString(), error: '' });
    } catch (err) {
      isApplyingRemote = false;
      console.error('Failed to apply remote state:', err);
      notifyStatus({ state: 'error', error: err?.message || 'Failed to pull cloud data.' });
    }
  }

  async pullNow() {
    if (!currentUser || !db || !sdk) return false;
    const { fsMod } = sdk;
    notifyStatus({ state: 'syncing', error: '' });
    try {
      const stateDocRef = fsMod.doc(db, 'users', currentUser.uid, 'paceflow', 'state');
      const snap = await fsMod.getDoc(stateDocRef);
      if (!snap.exists()) {
        notifyStatus({ state: 'synced', lastSyncedAt: new Date().toISOString(), error: '' });
        return false;
      }
      await this.applyRemoteCore(currentUser.uid, snap.data());
      return true;
    } catch (err) {
      notifyStatus({ state: 'error', error: err?.message || 'Pull failed.' });
      return false;
    }
  }

  schedulePush() {
    if (isApplyingRemote || !currentUser || !db) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      this.pushNow();
    }, 900);
  }

  async pushNow() {
    if (!currentUser || !db || !sdk || !this.storeRef) return false;
    const { fsMod } = sdk;
    notifyStatus({ state: 'syncing', error: '' });

    try {
      const uid = currentUser.uid;
      const { coreState, photosMap } = splitStateAndPhotos(this.storeRef.state);
      const stateDocRef = fsMod.doc(db, 'users', uid, 'paceflow', 'state');
      await fsMod.setDoc(stateDocRef, coreState);

      // Sync journal photos subcollection (only write present photos, delete removed ones)
      const photosCol = fsMod.collection(db, 'users', uid, 'photos');
      const existingSnaps = await fsMod.getDocs(photosCol);
      const existingIds = new Set();
      existingSnaps.forEach((d) => existingIds.add(d.id));

      const ops = [];
      Object.entries(photosMap).forEach(([dateKey, dataUrl]) => {
        ops.push(
          fsMod.setDoc(fsMod.doc(db, 'users', uid, 'photos', dateKey), {
            dataUrl,
            updatedAt: coreState.lastModifiedAt
          })
        );
      });
      existingIds.forEach((dateKey) => {
        if (!photosMap[dateKey]) {
          ops.push(fsMod.deleteDoc(fsMod.doc(db, 'users', uid, 'photos', dateKey)));
        }
      });

      if (ops.length > 0) {
        await Promise.all(ops);
      }

      notifyStatus({ state: 'synced', lastSyncedAt: new Date().toISOString(), error: '' });
      return true;
    } catch (err) {
      console.error('Cloud push failed:', err);
      notifyStatus({ state: 'error', error: err?.message || 'Push failed. Check Firestore rules.' });
      return false;
    }
  }

  async signInWithGoogle() {
    if (!auth || !sdk) throw new Error('Firebase is not configured yet.');
    const { authMod } = sdk;
    const provider = new authMod.GoogleAuthProvider();
    try {
      await authMod.signInWithPopup(auth, provider);
    } catch (err) {
      if (err?.code === 'auth/popup-blocked' || err?.code === 'auth/operation-not-supported-in-this-environment') {
        await authMod.signInWithRedirect(auth, provider);
      } else {
        throw err;
      }
    }
  }

  async signInWithEmail(email, password) {
    if (!auth || !sdk) throw new Error('Firebase is not configured yet.');
    const { authMod } = sdk;
    await authMod.signInWithEmailAndPassword(auth, email, password);
  }

  async signUpWithEmail(email, password) {
    if (!auth || !sdk) throw new Error('Firebase is not configured yet.');
    const { authMod } = sdk;
    await authMod.createUserWithEmailAndPassword(auth, email, password);
  }

  async signOutUser() {
    if (!auth || !sdk) return;
    const { authMod } = sdk;
    this.stopRealtimeListener();
    await authMod.signOut(auth);
  }
}

export const cloudSync = new CloudSyncManager();
