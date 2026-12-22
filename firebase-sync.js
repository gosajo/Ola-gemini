import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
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
  apiKey: "AIzaSyCiPyOqTRr229Bc1nYzkjl5u9Y7cf3jjeg",
  authDomain: "ola-gemini.firebaseapp.com",
  projectId: "ola-gemini",
  storageBucket: "ola-gemini.firebasestorage.app",
  messagingSenderId: "743200372844",
  appId: "1:743200372844:web:42785b2896cf94c5004049"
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
    try {
      const res = await signInWithEmailAndPassword(auth, email, password);
      setSyncStatus("Signed in as " + res.user.email);
      return res;
    } catch (err) {
      setSyncStatus("Sign in failed — " + formatErr(err));
      return null;
    }
  },
  async signUp(email, password) {
    setSyncStatus("Creating account...");
    try {
      const res = await createUserWithEmailAndPassword(auth, email, password);
      setSyncStatus("Account created for " + res.user.email);
      return res;
    } catch (err) {
      setSyncStatus("Sign up failed — " + formatErr(err));
      return null;
    }
  },
  async signInGoogle() {
    setSyncStatus("Opening Google sign-in...");
    try {
      const res = await signInWithPopup(auth, googleProvider);
      setSyncStatus("Signed in as " + res.user.email);
      return res;
    } catch (err) {
      const code = err?.code || "";
      if (code === "auth/popup-blocked" || code === "auth/cancelled-popup-request") {
        setSyncStatus("Popup blocked — redirecting to Google sign-in...");
        await signInWithRedirect(auth, googleProvider);
        return null;
      }
      if (code === "auth/popup-closed-by-user") {
        setSyncStatus("Google sign-in closed before finishing. Tap Continue with Google again.");
        return null;
      }
      if (code === "auth/unauthorized-domain") {
        setSyncStatus("Domain not authorized in Firebase Console → Authentication → Settings → Authorized domains.");
        return null;
      }
      setSyncStatus("Google sign-in failed — " + formatErr(err));
      return null;
    }
  },
  async logout() {
    const meta = readMeta();
    if (meta.dirty && auth.currentUser) {
      await this.pushState();
    }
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
        setSyncStatus("Connected — uploading local progress...");
        await this.pushState(localData);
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
    if (!base) {
      setSyncStatus("Nothing to sync yet.");
      return false;
    }
    const meta = readMeta();
    const nextRev = Math.max(Number(base?.__meta?.rev || 0), Number(meta.rev || 0)) + 1;
    const stamped = stampPayload(base, nextRev);

    window.db = stamped;
    saveLocalDb(stamped);

    const user = auth.currentUser;
    if (!user) {
      writeMeta({ dirty: false, rev: nextRev, syncedRev: nextRev, lastSavedLocalAt: new Date().toISOString() });
      setSyncStatus("Saved locally (sign in to sync to cloud)");
      return true;
    }

    setSyncStatus("Syncing to cloud...");
    try {
      const updatedAt = new Date().toISOString();
      await setDoc(
        doc(firestore, "users", user.uid, "state", "main"),
        { payload: stamped, rev: nextRev, updatedAt },
        { merge: true }
      );
      writeMeta({ dirty: false, rev: nextRev, syncedRev: nextRev, lastSyncedAt: updatedAt });
      setSyncStatus("Synced at " + new Date().toLocaleTimeString());
      return true;
    } catch (err) {
      writeMeta({ dirty: true, rev: nextRev, lastError: formatErr(err) });
      setSyncStatus("Sync failed (local progress preserved) — " + formatErr(err));
      return false;
    }
  }
};

getRedirectResult(auth)
  .then((res) => {
    if (res?.user) setSyncStatus("Signed in as " + res.user.email);
  })
  .catch((err) => {
    if (err) setSyncStatus("Google redirect failed — " + formatErr(err));
  });

// Manual-only cloud sync: localStorage writes NEVER trigger background Firestore pushes.
onAuthStateChanged(auth, async (user) => {
  const signedOutBox = document.getElementById("cloudSignedOutBox");
  const signedInBox = document.getElementById("cloudSignedInBox");
  const emailLabel = document.getElementById("cloudUserEmail");

  if (user) {
    if (signedOutBox) signedOutBox.classList.add("hidden");
    if (signedInBox) signedInBox.classList.remove("hidden");
    if (emailLabel) emailLabel.textContent = user.email || "Signed in";
    await window.RideLogCloud.pullState();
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
    window.RideLogCloud.pushState();
  });
  document.getElementById("cloudLogoutBtn")?.addEventListener("click", async () => {
    if (typeof window.requestExitGuard === "function") {
      const ok = await window.requestExitGuard("logout");
      if (!ok) return;
    }
    window.RideLogCloud.logout();
  });
});
