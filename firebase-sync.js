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
    setSyncStatus("Signed in");
    return res;
  },
  async signUp(email, password) {
    setSyncStatus("Creating account...");
    const res = await createUserWithEmailAndPassword(auth, email, password);
    setSyncStatus("Account created");
    return res;
  },
  async signInGoogle() {
    setSyncStatus("Opening Google sign-in...");
    const res = await signInWithPopup(auth, googleProvider);
    setSyncStatus("Signed in");
    return res;
  },
  async logout() {
    await signOut(auth);
    setSyncStatus("Signed out (using local storage)");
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
          setSyncStatus("Connected — ready to sync.");
          return null;
        }
        setSyncStatus("Connected — pushing initial data...");
        await this.pushState(current);
        return null;
      }
      const remotePayload = snap.data().payload;
      if (remotePayload) {
        window.db = remotePayload;
        saveLocalDb(remotePayload);
        refreshAppUi();
      }
      setSyncStatus("Synced with cloud");
      return remotePayload;
    } catch (err) {
      setSyncStatus("Pull failed — " + formatErr(err));
      return null;
    }
  },
  async pushState(payload) {
    const data = payload || window.db || getLocalDb();
    if (!data) {
      setSyncStatus("Nothing to push yet.");
      return false;
    }
    window.db = data;
    saveLocalDb(data);
    const user = auth.currentUser;
    if (!user) {
      setSyncStatus("Saved locally");
      return false;
    }
    setSyncStatus("Syncing to cloud...");
    try {
      await setDoc(
        doc(firestore, "users", user.uid, "state", "main"),
        { payload: data, updatedAt: new Date().toISOString() },
        { merge: true }
      );
      setSyncStatus("Synced at " + new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}));
      return true;
    } catch (err) {
      setSyncStatus("Push failed — " + formatErr(err));
      return false;
    }
  }
};

window.addEventListener("pagehide", () => {
  if (auth.currentUser && window.db) {
    window.RideLogCloud.pushState(window.db);
  }
});

onAuthStateChanged(auth, async (user) => {
  const signedOutBox = document.getElementById("cloudSignedOutBox");
  const signedInBox = document.getElementById("cloudSignedInBox");

  if (user) {
    if (signedOutBox) signedOutBox.classList.add("hidden");
    if (signedInBox) signedInBox.classList.remove("hidden");
    await window.RideLogCloud.pullState();
  } else {
    if (signedOutBox) signedOutBox.classList.remove("hidden");
    if (signedInBox) signedInBox.classList.add("hidden");
    setSyncStatus("Not signed in (entries saved on this device)");
  }
});

document.addEventListener("DOMContentLoaded", () => {
  const emailEl = document.getElementById("cloudEmail");
  const passEl = document.getElementById("cloudPassword");
  const showErr = (e) => setSyncStatus((e && e.message) ? e.message : "Sync error");

  document.getElementById("cloudLoginBtn")?.addEventListener("click", async () => {
    try { await window.RideLogCloud.signIn(emailEl.value.trim(), passEl.value); }
    catch (e) { showErr(e); }
  });
  document.getElementById("cloudSignUpBtn")?.addEventListener("click", async () => {
    try { await window.RideLogCloud.signUp(emailEl.value.trim(), passEl.value); }
    catch (e) { showErr(e); }
  });
  document.getElementById("cloudGoogleBtn")?.addEventListener("click", async () => {
    try { await window.RideLogCloud.signInGoogle(); }
    catch (e) { showErr(e); }
  });
  document.getElementById("cloudSyncNowBtn")?.addEventListener("click", async () => {
    try {
      await window.RideLogCloud.pushState(window.db);
      await window.RideLogCloud.pullState();
    } catch (e) { showErr(e); }
  });
  document.getElementById("cloudLogoutBtn")?.addEventListener("click", async () => {
    try { await window.RideLogCloud.logout(); }
    catch (e) { showErr(e); }
  });
});
