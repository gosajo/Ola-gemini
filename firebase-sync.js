import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDzRnm7jiAu6pfaKthhj4lu4eHIK-8bKzM",
  authDomain: "ridelog-cloud.firebaseapp.com",
  projectId: "ridelog-cloud",
  storageBucket: "ridelog-cloud.firebasestorage.app",
  messagingSenderId: "16031252526",
  appId: "1:16031252526:web:5a8e51f5c4c91c39c9dfbf"
};

const DB_KEY = "ridelog_v2";
const META_KEY = "ridelog_sync_meta_v1";
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const firestore = getFirestore(app);
const googleProvider = new GoogleAuthProvider();

function readMeta() {
  try {
    return JSON.parse(localStorage.getItem(META_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function writeMeta(patch) {
  try {
    const next = { ...readMeta(), ...patch };
    localStorage.setItem(META_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("ridelog:dirty-change", { detail: next }));
    return next;
  } catch {
    return {};
  }
}

function getLocalDb() {
  try {
    return JSON.parse(localStorage.getItem(DB_KEY) || localStorage.getItem("ridelog_db") || "null");
  } catch {
    return null;
  }
}

function saveLocalDb(data) {
  try {
    const raw = JSON.stringify(data);
    localStorage.setItem(DB_KEY, raw);
    window.db = data;
  } catch {}
}

function refreshAppUi() {
  if (typeof window.applyCloudDb === "function") window.applyCloudDb(window.db);
  else if (typeof window.renderAll === "function") window.renderAll();
  else if (typeof render === "function") render();
}

function setSyncStatus(msg) {
  const el = document.getElementById("syncStatusText");
  if (el) el.textContent = msg;
}

function formatErr(err) {
  if (!err) return "Unknown sync error";
  return err.code ? `${err.code}: ${err.message}` : (err.message || String(err));
}

function stampPayload(data, rev) {
  return {
    ...data,
    __meta: {
      rev,
      updatedAt: new Date().toISOString()
    }
  };
}

window.RideLogCloud = {
  getUser() {
    return auth.currentUser;
  },
  isDirty() {
    return Boolean(readMeta().dirty);
  },
  markDirty(reason = "edit") {
    const meta = readMeta();
    const rev = (Number(meta.rev) || 0) + 1;
    writeMeta({ dirty: true, rev, lastDirtyReason: reason, lastDirtyAt: new Date().toISOString() });
  },
  clearDirty(syncedAt) {
    const meta = readMeta();
    writeMeta({
      dirty: false,
      syncedRev: Number(meta.rev) || 0,
      lastSyncedAt: syncedAt || new Date().toISOString()
    });
  },
  async signIn(email, password) {
    setSyncStatus("Signing in...");
    const res = await signInWithEmailAndPassword(auth, email, password);
    setSyncStatus("Signed in as " + res.user.email);
    return res;
  },
  async signUp(email, password) {
    setSyncStatus("Creating account...");
    const res = await createUserWithEmailAndPassword(auth, email, password);
    setSyncStatus("Account created for " + res.user.email);
    return res;
  },
  async signInGoogle() {
    setSyncStatus("Opening Google sign-in...");
    const res = await signInWithPopup(auth, googleProvider);
    setSyncStatus("Signed in as " + res.user.email);
    return res;
  },
  async logout() {
    await signOut(auth);
    setSyncStatus("Signed out (local progress kept on this device)");
  },
  async pullState(options = {}) {
    const { force = false } = options;
    const user = auth.currentUser;
    if (!user) return null;

    const localData = window.db || getLocalDb();
    const meta = readMeta();

    setSyncStatus("Checking cloud state...");
    try {
      const snap = await getDoc(doc(firestore, "users", user.uid, "state", "main"));
      if (!snap.exists()) {
        if (!localData) {
          setSyncStatus("Connected — no local or cloud data yet.");
          return null;
        }
        setSyncStatus("Connected — no cloud copy yet. Tap Sync Now to save this device's data.");
        return localData;
      }

      const remotePayload = snap.data()?.payload;
      const remoteRev = Number(remotePayload?.__meta?.rev || snap.data()?.rev || 0);
      const localRev = Number(localData?.__meta?.rev || meta.rev || 0);

      if (!force && meta.dirty && localRev >= remoteRev && localData) {
        setSyncStatus("Unsaved local edits kept — tap Sync Now to upload.");
        return localData;
      }

      if (remotePayload && (!localData || remoteRev >= localRev || force)) {
        const cleanRemote = { ...remotePayload };
        window.db = cleanRemote;
        saveLocalDb(cleanRemote);
        writeMeta({ dirty: false, rev: remoteRev, syncedRev: remoteRev, lastSyncedAt: snap.data()?.updatedAt || new Date().toISOString() });
        refreshAppUi();
        setSyncStatus("Synced with cloud (" + user.email + ")");
        return cleanRemote;
      }

      if (localData && localRev > remoteRev) {
        setSyncStatus("Local progress is newer — tap Sync Now to push.");
        return localData;
      }

      setSyncStatus("Up to date with cloud (" + user.email + ")");
      return remotePayload || localData;
    } catch (err) {
      setSyncStatus("Pull failed — " + formatErr(err));
      return null;
    }
  },
  async pushState(payload) {
    const base = payload || window.db || getLocalDb();
    if (!base) { setSyncStatus("Nothing to sync yet."); return false; }
    const user = auth.currentUser;
    if (!user) {
      // Save & Exit must still protect data when the user is offline or signed out.
      try {
        const localStamp = stampPayload(base, Math.max(Number(base?.__meta?.rev || 0), Number(readMeta().rev || 0)) + 1);
        saveLocalDb(localStamp);
        writeMeta({ dirty: false, rev: localStamp.__meta.rev, syncedRev: localStamp.__meta.rev, lastSavedLocalAt: new Date().toISOString() });
        setSyncStatus("Saved on this device. Sign in and tap Sync Now to copy it to the cloud.");
        return true;
      } catch (err) { setSyncStatus("Local save failed — " + formatErr(err)); return false; }
    }
    const meta = readMeta();
    setSyncStatus("Checking saved cloud data...");
    try {
      const ref = doc(firestore, "users", user.uid, "state", "main");
      const snap = await getDoc(ref);
      let safeBase = JSON.parse(JSON.stringify(base));
      if (snap.exists()) {
        const remote = snap.data()?.payload;
        if (remote && Array.isArray(remote.vehicles)) {
          // Additive merge protects records that exist only on the other device.
          const localVehicles = safeBase.vehicles || [];
          const usedLocalIds = new Set();
          for (const rv of remote.vehicles) {
            let lv = localVehicles.find(x => x.id === rv.id);
            if (!lv) {
              const remoteReg = String(rv.reg || '').trim().toUpperCase();
              const remoteName = String(rv.name || '').trim().toLowerCase();
              lv = localVehicles.find(x => !usedLocalIds.has(x.id) && (
                (remoteReg && String(x.reg || '').trim().toUpperCase() === remoteReg) ||
                (!remoteReg && String(x.name || '').trim().toLowerCase() === remoteName)
              ));
            }
            if (!lv) { localVehicles.push(rv); continue; }
            usedLocalIds.add(lv.id);
            const localIsBlank = !(lv.rides || []).length && !(lv.services || []).length && !Number(lv.baseOdo) && !String(lv.reg || '').trim();
            if (localIsBlank) {
              const at = localVehicles.indexOf(lv);
              localVehicles[at] = rv;
              if (safeBase.selected === lv.id) safeBase.selected = rv.id;
              continue;
            }
            const mergeRecords = (localRows, remoteRows) => {
              const map = new Map((remoteRows || []).map(x => [x.id, x]));
              (localRows || []).forEach(x => map.set(x.id, x));
              return [...map.values()];
            };
            lv.rides = mergeRecords(lv.rides, rv.rides);
            lv.services = mergeRecords(lv.services, rv.services);
          }
          safeBase.vehicles = localVehicles;
        }
      }
      const nextRev = Math.max(Number(safeBase?.__meta?.rev || 0), Number(meta.rev || 0), Number(snap.data()?.rev || 0)) + 1;
      const stamped = stampPayload(safeBase, nextRev);
      const updatedAt = new Date().toISOString();
      // Persist locally first. If cloud write fails, never clear dirty state.
      saveLocalDb(stamped);
      window.db = stamped;
      if (typeof window.applyMergedLocalDb === "function") window.applyMergedLocalDb(stamped);
      await setDoc(ref, { payload: stamped, rev: nextRev, updatedAt }, { merge: true });
      writeMeta({ dirty: false, rev: nextRev, syncedRev: nextRev, lastSyncedAt: updatedAt, lastError: null });
      setSyncStatus("Synced successfully at " + new Date().toLocaleTimeString());
      if (typeof window.applyCloudDb === "function") window.applyCloudDb(stamped);
      return true;
    } catch (err) {
      writeMeta({ dirty: true, lastError: formatErr(err) });
      setSyncStatus("Sync failed — local progress preserved. " + formatErr(err));
      return false;
    }
  }
};

// Manual-only cloud sync: localStorage writes NEVER trigger background Firestore pushes.
onAuthStateChanged(auth, async (user) => {
  const signedOutBox = document.getElementById("cloudSignedOutBox");
  const signedInBox = document.getElementById("cloudSignedInBox");
  const emailLabel = document.getElementById("cloudUserEmail");

  if (user) {
    if (signedOutBox) signedOutBox.classList.add("hidden");
    if (signedInBox) signedInBox.classList.remove("hidden");
    if (emailLabel) emailLabel.textContent = user.email || "Signed in";
    setSyncStatus("Signed in. Cloud data changes only when you tap Sync Now.");
  } else {
    if (signedOutBox) signedOutBox.classList.remove("hidden");
    if (signedInBox) signedInBox.classList.add("hidden");
    if (emailLabel) emailLabel.textContent = "";
    setSyncStatus("Manual sync only — tap Sync Now when signed in");
  }
});

document.addEventListener("DOMContentLoaded", () => {
  const getVal = id => document.getElementById(id)?.value?.trim() || "";
  document.getElementById("cloudLoginBtn")?.addEventListener("click", () => {
    window.RideLogCloud.signIn(getVal("cloudEmail"), getVal("cloudPassword"));
  });
  document.getElementById("cloudSignUpBtn")?.addEventListener("click", () => {
    window.RideLogCloud.signUp(getVal("cloudEmail"), getVal("cloudPassword"));
  });
  document.getElementById("cloudGoogleBtn")?.addEventListener("click", () => {
    window.RideLogCloud.signInGoogle();
  });
  document.getElementById("cloudSyncNowBtn")?.addEventListener("click", () => {
    window.RideLogCloud.pushState().then(ok => { if (!ok) setSyncStatus("Not synced. Your local data is safe; retry after checking connection."); });
  });
  document.getElementById("cloudLogoutBtn")?.addEventListener("click", async () => {
    if (typeof window.requestExitGuard === "function") {
      const ok = await window.requestExitGuard("logout");
      if (!ok) return;
    }
    await window.RideLogCloud.logout();
  });
});
