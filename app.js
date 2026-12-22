const on = (id, ev, fn) => { const el = $(id); if (el) el[ev] = fn; };

on('exitCancelBtn', 'onclick', () => {
  const act = pendingExitAction;
  closeExitDialog();
  act?.resolve?.(false);
});
on('exitDiscardBtn', 'onclick', () => {
  $('exitStepPrimary')?.classList.add('hidden');
  $('exitStepConfirm')?.classList.remove('hidden');
});
on('confirmDiscardNo', 'onclick', () => {
  $('exitStepConfirm')?.classList.add('hidden');
  $('exitStepPrimary')?.classList.remove('hidden');
});
on('confirmDiscardYes', 'onclick', () => {
  const act = pendingExitAction;
  try {
    const snap = JSON.parse(localStorage.getItem(SNAP_KEY) || 'null');
    if (snap && Array.isArray(snap.vehicles)) {
      db = snap;
      window.db = db;
      localStorage.setItem(KEY, JSON.stringify(db));
      window.RideLogCloud?.clearDirty?.();
      renderAll();
    }
  } catch {}
  closeExitDialog();
  act?.resolve?.(true);
});
on('exitSaveBtn', 'onclick', async () => {
  const act = pendingExitAction;
  const ok = await (window.RideLogCloud?.pushState?.() ?? Promise.resolve(true));
  if (ok) captureCleanSnapshot();
  closeExitDialog();
  act?.resolve?.(true);
});
