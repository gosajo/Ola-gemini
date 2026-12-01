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
  apiKey: "AIzaSyCiPyOqTRr229Bc1nYzkjl5u9Y7cf3jjeg",
  authDomain: "ola-gemini.firebaseapp.com",
  projectId: "ola-gemini",
  storageBucket: "ola-gemini.firebasestorage.app",
  messagingSenderId: "743200372844",
  appId: "1:743200372844:web:42785b2896cf94c5004049"
};

const DB_KEY = "ridelog_v2";
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const firestore = getFirestore(app);
const googleProvider = new GoogleAuthProvider();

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

window.RideLogCloud = {
  getUser() {
    return auth.currentUser;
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
    setSyncStatus("Signed out (using local browser storage)");
  },
  async pullState() {
    const user = auth.currentUser;
    if (!user) return null;
    setSyncStatus("Pulling cloud data...");
    try {
      const snap = await getDoc(doc(firestore, "users", user.uid, "state", "main"));
      if (!snap.exists()) {
        const current = window.db || getLocalDb();
        if (!current) {
          setSyncStatus("Connected — no local ride data yet. Log a ride or tap Sync Now.");
          return null;
        }
        setSyncStatus("Connected — no cloud data yet, pushing local data...");
        await this.pushState(current);
        return null;
      }
      const remotePayload = snap.data().payload;
      if (remotePayload) {
        window.db = remotePayload;
        saveLocalDb(remotePayload);
        refreshAppUi();
      }
      setSyncStatus("Synced with cloud (" + user.email + ")");
      return remotePayload;
    } catch (err) {
      setSyncStatus("Pull failed — " + formatErr(err));
      return null;
    }
  },
  async pushState(payload) {
    const data = payload || window.db || getLocalDb();
    if (!data) {
      setSyncStatus("Nothing to push yet — save a ride or profile change first.");
      return false;
    }
    window.db = data;
    saveLocalDb(data);
    const user = auth.currentUser;
    if (!user) {
      setSyncStatus("Saved locally (sign in to sync across devices)");
      return false;
    }
    setSyncStatus("Syncing to cloud...");
    try {
      await setDoc(
        doc(firestore, "users", user.uid, "state", "main"),
        { payload: data, updatedAt: new Date().toISOString() },
        { merge: true }
      );
      setSyncStatus("Synced at " + new Date().toLocaleTimeString());
      return true;
    } catch (err) {
      setSyncStatus("Push failed — " + formatErr(err));
      return false;
    }
  }
};

const origSetItem = localStorage.setItem.bind(localStorage);
let syncTimer = null;
localStorage.setItem = function(key, value) {
  origSetItem(key, value);
  if ((key === DB_KEY || key === "ridelog_db") && auth.currentUser) {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      try {
        const parsed = JSON.parse(value);
        window.db = parsed;
        window.RideLogCloud.pushState(parsed);
      } catch (err) {
        setSyncStatus("Auto-sync error — " + formatErr(err));
      }
    }, 600);
  }
};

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
    setSyncStatus("Not signed in — entries stay on this device until you sign in");
  }
});


document.addEventListener('DOMContentLoaded', () => {
  const getVal = id => document.getElementById(id)?.value?.trim() || '';
  document.getElementById('cloudLoginBtn')?.addEventListener('click', () => {
    window.RideLogCloud.signIn(getVal('cloudEmail'), getVal('cloudPassword'));
  });
  document.getElementById('cloudSignUpBtn')?.addEventListener('click', () => {
    window.RideLogCloud.signUp(getVal('cloudEmail'), getVal('cloudPassword'));
  });
  document.getElementById('cloudGoogleBtn')?.addEventListener('click', () => {
    window.RideLogCloud.signInGoogle();
  });
  document.getElementById('cloudSyncNowBtn')?.addEventListener('click', () => {
    window.RideLogCloud.pushState();
  });
  document.getElementById('cloudLogoutBtn')?.addEventListener('click', () => {
    window.RideLogCloud.logout();
  });
});
