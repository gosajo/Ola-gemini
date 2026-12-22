RideLog V9 update
================

Upload/replace these four files in the root of your existing GitHub repository:
- index.html
- app.js
- firebase-sync.js
- sw.js

Do not delete or replace manifest.json, icon.svg, or your existing repository files.

IMPORTANT BACKUP
Before uploading, download/export a fresh RideLog JSON backup from Profile > Export > JSON. Do not clear browser data or uninstall the PWA. Your existing localStorage data is not changed by this code update.

What changed
------------
1. Cloud writes are manual: no timer, no live Firestore listener, and no automatic upload on each local edit. Press Profile > Sync Now to merge and sync.
2. Signing in no longer automatically pulls/pushes data. Press Sync Now on each device when you want to synchronize.
3. Sync first reads the cloud document and additively merges vehicle, ride, and maintenance records by their IDs (and matches default vehicle profiles by registration/name). This reduces accidental loss when a second device has a fresh empty local profile.
4. Save & Exit saves locally when signed out, or writes to Firestore when signed in. If cloud save fails, the dialog stays open and does not pretend the save succeeded.
5. Discard & Exit still requires the second confirmation and restores the last clean snapshot. Previously saved records remain intact.
6. Expense and reminder entries can now be edited or deleted. Expenses retain name, date, time, and amount. Reminders support a date and/or odometer target; either target makes it due first. Repeat intervals remain editable.
7. Ride history has numbered entries. The starting/base odometer remains editable in the ride entry and Profile.
8. Blue theme refresh and updated charging snapshot labels.

Firebase setup reminder
-----------------------
The Firebase configuration in firebase-sync.js points to the existing project ID: ridelog-cloud.
In Firebase Console > Firestore Database > Rules, use authenticated-user-only rules for this app:

rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/state/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}

Publish the rules. Keep Email/Password authentication enabled. Do not use public test rules.

After GitHub Pages finishes deploying
--------------------------------------
1. Open the app on the tablet and sign in to the same account.
2. Open Profile and press Sync Now. Wait for the success message.
3. Open the app on the phone, sign in to the exact same account, and press Sync Now.
4. Confirm the vehicle profiles, rides, expenses, and reminders appear on both devices.
5. Make a small test edit on one device, press Sync Now, then press Sync Now on the other device.

Important limitation
--------------------
Browsers do not allow a website to show its own custom blurred modal after the user closes the browser/tab/window. RideLog shows its custom Save/Discard confirmation for the in-app Sign Out action. For closing the tab/window, the browser displays its built-in unsaved-changes warning. The app also saves each edit locally immediately, so an accidental close does not erase the local copy.

Verification performed
----------------------
- JavaScript syntax checks passed for app.js, firebase-sync.js, and sw.js.
- HTML parser check found no duplicate IDs.
- All literal app.js element IDs were found in index.html.
- Checked that no periodic timer or Firestore live listener remains in the sync module.
- A live Firebase sign-in/Firestore sync test cannot be completed from this build environment; please perform the two-device test above after deployment.
