const $ = id => document.getElementById(id);
const KEY = 'ridelog_v2';
const SNAP_KEY = 'ridelog_last_clean_snapshot_v1';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const blankVehicle = (name, reg = '', baseOdo = 0, startMonth = '') => ({
  id: uid(),
  name,
  reg,
  baseOdo: Math.max(0, Number(baseOdo) || 0),
  startMonth: startMonth || '',
  petrolRate: 105,
  electricRate: 8.5,
  petrolMileage: 40,
  batteryCapacity: /punch/i.test(name) ? 40 : 4,
  maxRange: /punch/i.test(name) ? 450 : 180,
  chargeEfficiency: 90,
  rides: [],
  services: []
});

let db = JSON.parse(localStorage.getItem(KEY) || 'null');
if (!db) db = { profileName: 'Gowtham', mobile: '', vehicles: [blankVehicle('Ola S1 X')], selected: null, theme: 'light', savedChargers: [{ name: 'Zeon', rate: 30 }], savedContacts: [], savedCustomTags: [] };
if (!db.profileName) db.profileName = 'Gowtham';
if (!Array.isArray(db.savedChargers)) db.savedChargers = [{ name: 'Zeon', rate: 30 }];
if (!Array.isArray(db.savedContacts)) db.savedContacts = [];
if (!Array.isArray(db.savedCustomTags)) db.savedCustomTags = [];
if (!db.vehicles?.length) db.vehicles = [blankVehicle('Ola S1 X')];
db.vehicles.forEach(x => {
  x.baseOdo = Math.max(0, Number(x.baseOdo) || 0);
  if (typeof x.startMonth !== 'string') x.startMonth = '';
  if (!Array.isArray(x.services)) x.services = [];
  if (!Array.isArray(x.rides)) x.rides = [];
  if (/punch/i.test(x.name)) {
    if (!x.batteryCapacity || x.batteryCapacity === 4) x.batteryCapacity = 40;
    if (!x.maxRange || x.maxRange === 180) x.maxRange = 450;
  } else if (!x.maxRange) x.maxRange = 180;
});
if (!db.selected || !db.vehicles.some(vItem => vItem.id === db.selected)) db.selected = db.vehicles[0].id;

let v = () => (db && Array.isArray(db.vehicles) && (db.vehicles.find(x => x.id === db.selected) || db.vehicles[0])) || blankVehicle('Ola S1 X');
window.db = db;

function captureCleanSnapshot() {
  try { localStorage.setItem(SNAP_KEY, JSON.stringify(db)); } catch {}
}
if (!localStorage.getItem(SNAP_KEY)) captureCleanSnapshot();

function updateSyncBadges() {
  const dirty = Boolean(window.RideLogCloud?.isDirty?.());
  ['homeSyncBadge', 'profileSyncBadge'].forEach(id => {
    const el = $(id);
    if (!el) return;
    el.textContent = dirty ? 'Unsaved edits' : 'Synced';
    el.classList.toggle('clean', !dirty);
  });
}
window.addEventListener('ridelog:dirty-change', updateSyncBadges);

const persist = (markUnsaved = true) => {
  window.db = db;
  localStorage.setItem(KEY, JSON.stringify(db));
  if (markUnsaved && window.RideLogCloud?.markDirty) window.RideLogCloud.markDirty('local-update');
  updateSyncBadges();
};

window.applyCloudDb = nextDb => {
  if (!nextDb || !Array.isArray(nextDb.vehicles)) return;
  db = nextDb;
  if (!db.profileName) db.profileName = 'Gowtham';
  window.db = db;
  if (!db.selected || !db.vehicles.some(x => x.id === db.selected)) db.selected = db.vehicles[0]?.id || null;
  captureCleanSnapshot();
  initChargeDate();
  renderAll();
};

const fmt = n => '₹' + (Number(n) || 0).toFixed(2);
const val = id => Number($(id)?.value || 0);
const estimatedEnergy = (from, to) => {
  const drop = Math.max(0, Number(from) - Number(to));
  const capacity = Number(v().batteryCapacity) || 4;
  const efficiency = Math.min(100, Math.max(1, Number(v().chargeEfficiency) || 90));
  return (drop / 100 * capacity) / (efficiency / 100);
};
const currentOdo = () => {
  const base = Number(v().baseOdo) || 0;
  const maxRide = v().rides.length ? Math.max(...v().rides.map(r => Number(r.odo) || 0)) : 0;
  return Math.max(base, maxRide);
};
const sorted = () => [...v().rides].sort((a, b) => a.date.localeCompare(b.date) || Number(a.odo) - Number(b.odo));
const kmRide = (r, i) => {
  const s = sorted();
  const prev = i > 0 ? (Number(s[i - 1].odo) || 0) : (Number(v().baseOdo) || 0);
  return Math.max(0, (Number(r.odo) || 0) - prev);
};

let selectedRideIds = new Set();

function showTab(t) {
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('hidden', x.id !== t));
  document.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('active', x.dataset.tab === t));
  if (t === 'stats') renderStats();
  if (t === 'service') renderServices();
  if (t === 'profile') renderProfile();
  if (t === 'rides') renderRides();
  window.scrollTo(0, 0);
}
window.showTab = showTab;
document.querySelectorAll('[data-tab]').forEach(b => (b.onclick = () => showTab(b.dataset.tab)));

window.toggleProfileSection = (bodyId, chevId) => {
  const body = $(bodyId);
  const chev = $(chevId);
  if (!body) return;
  const hidden = body.classList.toggle('hidden');
  if (chev) chev.classList.toggle('open', !hidden);
};

$('themeToggle').onclick = () => {
  db.theme = db.theme === 'dark' ? 'light' : 'dark';
  applyTheme();
  persist(true);
};
function applyTheme() {
  document.documentElement.dataset.theme = db.theme || 'light';
  $('themeToggle').textContent = db.theme === 'dark' ? '☀' : '☾';
}

let pendingExitAction = null;
function openExitDialog(action) {
  pendingExitAction = action;
  $('exitStepPrimary').classList.remove('hidden');
  $('exitStepConfirm').classList.add('hidden');
  $('unsavedExitModal').classList.remove('hidden');
}
function closeExitDialog() {
  $('unsavedExitModal').classList.add('hidden');
  pendingExitAction = null;
}

window.requestExitGuard = async function(reason = 'exit') {
  if (!window.RideLogCloud?.isDirty?.()) return true;
  return new Promise(resolve => {
    openExitDialog({ reason, resolve });
  });
};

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

window.addEventListener('beforeunload', e => {
  if (window.RideLogCloud?.isDirty?.()) {
    e.preventDefault();
    e.returnValue = '';
  }
});

window.openVehiclePicker = () => {
  const list = $('vehiclePickerList');
  if (!list) return;
  list.innerHTML = db.vehicles.map(vItem => {
    const active = vItem.id === db.selected;
    return `<button type="button" class="btn" style="width:100%;text-align:left;display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-radius:14px;${active ? 'background:var(--accent2);border-color:var(--accent);font-weight:800;' : ''}" onclick="selectVehicleModal('${vItem.id}')">
      <div>
        <div style="font-weight:700;font-size:15px;color:var(--ink);">${esc(vItem.name)}</div>
        <div style="font-size:12px;color:var(--muted);">${esc(vItem.reg || 'No registration')} · Odo ${Math.round(Number(vItem.baseOdo) || 0).toLocaleString()} base</div>
      </div>
      ${active ? '<span style="color:var(--accent-strong);font-weight:800;">✓ Active</span>' : ''}
    </button>`;
  }).join('');
  $('vehiclePickerModal').classList.remove('hidden');
};
window.closeVehiclePicker = () => $('vehiclePickerModal').classList.add('hidden');
window.selectVehicleModal = id => {
  db.selected = id;
  selectedRideIds.clear();
  persist(true);
  renderAll();
  closeVehiclePicker();
};
$('vehicleSwitch').onclick = () => window.openVehiclePicker();

window.openOdoOverrideModal = () => {
  $('baseOdoModalInput').value = Math.round(currentOdo());
  $('odoOverrideModal').classList.remove('hidden');
};
window.closeOdoOverrideModal = () => $('odoOverrideModal').classList.add('hidden');
window.saveBaseOdoFromModal = () => {
  const next = Math.max(0, Math.round(Number($('baseOdoModalInput').value) || 0));
  v().baseOdo = next;
  persist(true);
  closeOdoOverrideModal();
  configureOdoSlider(next, true);
  renderHome();
  renderServices();
};

function latestRide() {
  return [...v().rides].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (Number(b.odo) || 0) - (Number(a.odo) || 0))[0];
}
function getRideCost(r) {
  const energy = Number(r.energy) || 0;
  if (r.chargeSource === 'Home Solar' || r.chargeSource === 'Office / Free') return 0;
  if (r.chargeSource === 'Public Fast') {
    if (Number(r.publicChargerFlatCost) > 0) return Number(r.publicChargerFlatCost);
    if (Number(r.publicChargerRate) > 0) return energy * Number(r.publicChargerRate);
  }
  const rate = Number(r.electricRate) || Number(v().electricRate) || 0;
  return energy * rate;
}
function formatReadableDate(iso) {
  if (!iso) return '—';
  const parts = String(iso).split('-').map(Number);
  if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
    return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  return iso;
}

function requestNotificationPermission() {
  if (!('Notification' in window)) { alert('Browser does not support notifications.'); return; }
  Notification.requestPermission().then(p => {
    if (p === 'granted') { alert('Smart Push Notifications Enabled! 🔔'); triggerNotifications(); }
    else alert('Permission not granted.');
  });
}
window.requestNotificationPermission = requestNotificationPermission;

const sentAlertKeys = new Set();
function isServiceDue(s, odo, now) {
  const kmHit = s.atOdo && odo >= Number(s.atOdo);
  const dateHit = s.dueDate && s.dueDate <= now;
  return Boolean(kmHit || dateHit);
}

function triggerNotifications() {
  const odo = currentOdo();
  const now = new Date().toISOString().slice(0, 10);
  const reminders = v().services.filter(s => s.kind === 'reminder' || s.atOdo || s.dueDate);
  const dueServices = reminders.filter(s => isServiceDue(s, odo, now));
  const last = latestRide();
  const lowBattery = last && Number(last.bTo) <= 20;

  const alerts = [];
  if (lowBattery) alerts.push({ key: `bat-${last.id}-${Number(last.bTo)}`, msg: `⚠️ Battery low (${last.bTo}%). Time to charge!` });
  dueServices.forEach(s => {
    const label = s.category || s.name;
    alerts.push({
      key: `srv-${s.id}-${s.atOdo || ''}-${s.dueDate || ''}`,
      msg: `⏰ Due: ${label} (${s.dueDate ? 'by ' + s.dueDate : ''}${s.atOdo ? ' · ' + Number(s.atOdo).toLocaleString() + ' km' : ''})`
    });
  });

  const listEl = $('smartNotificationsList');
  if (alerts.length) {
    listEl.innerHTML = alerts.map(a => `<div style="padding:6px 0;border-bottom:1px solid var(--line)">${esc(a.msg)}</div>`).join('');
    if ('Notification' in window && Notification.permission === 'granted') {
      alerts.forEach(a => {
        if (sentAlertKeys.has(a.key)) return;
        sentAlertKeys.add(a.key);
        try { new Notification('RideLog Alert ⚡', { body: a.msg, icon: 'icon.svg' }); } catch {}
      });
    }
  } else {
    listEl.innerHTML = 'All clear! Battery level and maintenance reminders are on track. 👍';
  }
}

function renderHome() {
  const nameStr = (db.profileName || 'Gowtham').trim() || 'Gowtham';
  if ($('homeProfileName')) $('homeProfileName').textContent = nameStr;
  if ($('headerGreeting')) $('headerGreeting').textContent = 'Welcome ' + nameStr;
  updateSyncBadges();

  const rides = sorted(), last = latestRide(), odo = currentOdo();
  let dist = 0, units = 0, cost = 0, totalUsedPct = 0;
  rides.forEach((r, i) => {
    dist += kmRide(r, i);
    units += Number(r.energy) || 0;
    cost += getRideCost(r);
    totalUsedPct += Math.max(0, (Number(r.bFrom) || 0) - (Number(r.bTo) || 0));
  });
  const avg = units ? dist / units : 0;
  const avgKmPct = totalUsedPct > 0 ? dist / totalUsedPct : 0;
  const lastIndex = last ? rides.findIndex(r => r.id === last.id) : -1;
  const lastDist = last && lastIndex >= 0 ? kmRide(last, lastIndex) : 0;
  const bFrom = last ? Math.max(0, Math.min(100, Math.round(Number(last.bFrom) || 0))) : 0;
  const battery = last ? Math.max(0, Math.min(100, Math.round(Number(last.bTo) || 0))) : 0;
  const used = last ? Math.max(0, Math.min(100 - battery, bFrom - battery)) : 0;

  $('batteryFromText').textContent = last ? bFrom + '%' : '—%';
  $('batteryText').textContent = last ? battery + '%' : '—%';
  $('batteryRing').style.setProperty('--charged', battery + '%');
  $('batteryRing').style.setProperty('--total', (battery + used) + '%');
  $('lastChargeDate').textContent = last ? formatReadableDate(last.date) : '—';
  $('homeChargeSource').textContent = last ? (last.chargeSource || 'Home Grid') : '—';
  $('homeChargeDelta').textContent = last ? `${bFrom}% → ${battery}%` : '—';
  $('homeLastEff').textContent = last && used > 0 ? `${(lastDist / used).toFixed(2)} km/%` : '—';
  $('homeTripCategory').textContent = last ? (last.tag || 'City') : '—';

  $('homeOdo').textContent = odo ? Math.round(odo).toLocaleString() + ' km' : '— km';
  $('homeDistance').textContent = last ? lastDist.toFixed(1) + ' km' : '— km';
  $('homeEfficiency').textContent = avg ? avg.toFixed(2) + ' km/kWh' : '— km/kWh';
  if ($('homeEfficiencyPct')) $('homeEfficiencyPct').textContent = avgKmPct ? avgKmPct.toFixed(2) + ' km/%' : '— km/%';
  $('homeCostKm').textContent = dist ? fmt(cost / dist) : '—';
  $('homeUnits').textContent = last ? (Number(last.energy) || 0).toFixed(2) + ' kWh' : '— kWh';
  $('homeCost').textContent = last ? fmt(getRideCost(last)) : '—';
  $('rideCount').textContent = rides.length + ' entries';

  const now = new Date().toISOString().slice(0, 10);
  const due = v().services.filter(s => isServiceDue(s, odo, now));
  const upcoming = v().services.find(s => s.kind === 'reminder' || s.atOdo || s.dueDate);
  $('nextService').textContent = due.length
    ? due.map(s => (s.category || s.name) + ' · DUE').join(' | ')
    : (upcoming ? `${upcoming.category || upcoming.name} · ${upcoming.dueDate ? upcoming.dueDate : ''}${upcoming.atOdo ? ' @ ' + Number(upcoming.atOdo).toLocaleString() + ' km' : ''}` : 'No reminders set.');

  triggerNotifications();
}

function previewCalc() {
  const prev = Math.round(currentOdo());
  const now = Math.round(val('currentOdo'));
  const distance = now - prev;
  const energy = estimatedEnergy(val('batteryFrom'), val('batteryTo'));
  const rate = val('electricRate');
  const src = $('chargeSource').value;
  const flatCost = Number($('publicChargerFlatCost')?.value) || 0;
  const pubRate = Number($('publicChargerRate')?.value) || 0;
  const cRate = (src === 'Home Solar' || src === 'Office / Free') ? 0 : (src === 'Public Fast' && pubRate > 0 ? pubRate : rate);
  const calcTotalCost = (src === 'Public Fast' && flatCost > 0) ? flatCost : (energy * cRate);
  const bFrom = Math.round(val('batteryFrom'));
  const bTo = Math.round(val('batteryTo'));
  const usedPct = Math.max(0, bFrom - bTo);
  $('energy').value = energy.toFixed(2);
  $('batteryFromValue').textContent = String(bFrom);
  $('batteryToValue').textContent = String(bTo);
  $('currentOdoValue').textContent = now.toLocaleString();
  if ($('currentOdoInput') && document.activeElement !== $('currentOdoInput')) {
    $('currentOdoInput').value = String(now);
  }
  $('calcDistance').textContent = distance >= 0 ? distance + ' km' : 'Check odometer';
  $('calcEfficiency').textContent = usedPct > 0 && distance >= 0 ? (distance / usedPct).toFixed(2) + ' km/%' : '—';
  $('calcCost').textContent = fmt(calcTotalCost);
  $('calcCostKm').textContent = distance > 0 ? fmt(calcTotalCost / distance) : '—';
}

let lastChargeSource = 'Home Grid';
function syncRideExtraVisibility() {
  const src = $('chargeSource')?.value || 'Home Grid';
  if (src === 'Public Fast' && lastChargeSource !== 'Public Fast') {
    $('publicChargerModal')?.classList.remove('hidden');
  }
  lastChargeSource = src;
  if (src === 'Public Fast' && $('publicChargerCompany')) {
    const match = (db.savedChargers || []).find(c => c.name.toLowerCase() === $('publicChargerCompany').value.trim().toLowerCase());
    if (match && (!$('publicChargerRate').value || Number($('publicChargerRate').value) === 0)) {
      $('publicChargerRate').value = String(match.rate);
    }
  }
}
window.closePublicChargerModal = () => {
  $('publicChargerModal')?.classList.add('hidden');
  previewCalc();
};
function renderChargerAndContactLists() {
  const dl = $('savedPublicChargersList');
  if (dl) dl.innerHTML = (db.savedChargers || []).map(c => `<option value="${esc(c.name)}"></option>`).join('');
  const cl = $('savedPersonsList');
  if (cl) cl.innerHTML = (db.savedContacts || []).map(p => `<option value="${esc(p)}"></option>`).join('');
  const tl = $('savedCustomTagsList');
  if (tl) tl.innerHTML = (db.savedCustomTags || []).map(t => `<option value="${esc(t)}"></option>`).join('');
}
window.saveCurrentPublicCharger = () => {
  const name = ($('publicChargerCompany')?.value || '').trim();
  const rate = Number($('publicChargerRate')?.value) || 0;
  if (!name) { alert('Enter a charger company name first.'); return; }
  const ix = (db.savedChargers || []).findIndex(c => c.name.toLowerCase() === name.toLowerCase());
  const item = { name, rate: rate > 0 ? rate : 30 };
  if (ix >= 0) db.savedChargers[ix] = item; else db.savedChargers.push(item);
  persist(true);
  renderChargerAndContactLists();
  alert(`Saved ${item.name} (₹${item.rate}/unit)`);
};
['currentOdo', 'batteryFrom', 'batteryTo', 'electricRate', 'chargeSource', 'publicChargerRate', 'rideTag'].forEach(id => {
  $(id)?.addEventListener('input', () => { syncRideExtraVisibility(); previewCalc(); });
  $(id)?.addEventListener('change', () => { syncRideExtraVisibility(); previewCalc(); });
});
$('publicChargerCompany')?.addEventListener('input', () => { syncRideExtraVisibility(); previewCalc(); });

$('rideOptionalsToggleBtn')?.addEventListener('click', () => {
  const box = $('rideOptionalsBox');
  const btn = $('rideOptionalsToggleBtn');
  if (!box || !btn) return;
  const hidden = box.classList.toggle('hidden');
  btn.classList.toggle('open', !hidden);
});

$('currentOdoInput').addEventListener('input', () => {
  const slider = $('currentOdo');
  const raw = Math.max(0, Math.round(Number($('currentOdoInput').value) || 0));
  if (raw > Number(slider.max)) slider.max = String(raw + 100);
  slider.value = String(raw);
  previewCalc();
});

window.stepVal = (id, delta, min, max) => {
  const el = $(id);
  el.value = String(Math.min(max, Math.max(min, Math.round(Number(el.value) || 0) + delta)));
  previewCalc();
};
window.stepOdo = delta => {
  const slider = $('currentOdo');
  const min = Math.round(Number(slider.min) || 0);
  const max = Math.round(Number(slider.max) || min);
  slider.value = String(Math.min(max, Math.max(min, Math.round(Number(slider.value) || 0) + delta)));
  previewCalc();
};

function configureOdoSlider(value = currentOdo(), editing = false) {
  const slider = $('currentOdo');
  const base = Math.round(currentOdo());
  const range = Math.round(Number(v().maxRange) || (/punch/i.test(v().name) ? 450 : 180));
  const valNum = Math.round(Number(value) || 0);
  slider.min = editing ? Math.max(0, valNum - range) : base;
  slider.max = Math.max(valNum + range, base + range, range);
  slider.step = '1';
  slider.value = String(valNum);
  $('odoRangeHint').textContent = `Slide from ${Number(slider.min).toLocaleString()} to ${Number(slider.max).toLocaleString()}`;
  previewCalc();
}

const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function setChargeDate(iso) {
  const parts = String(iso || new Date().toISOString().slice(0, 10)).split('-').map(Number);
  const y = parts[0] || new Date().getFullYear(), m = parts[1] || 1, d = parts[2] || 1;
  $('chargeYear').value = String(y);
  $('chargeMonth').value = String(m);
  populateChargeDays();
  $('chargeDay').value = String(Math.min(d, new Date(y, m, 0).getDate()));
  syncChargeDate();
}
function populateChargeDays() {
  const y = Number($('chargeYear').value) || new Date().getFullYear(), m = Number($('chargeMonth').value) || 1;
  const max = new Date(y, m, 0).getDate(), day = $('chargeDay').value || '1';
  $('chargeDay').innerHTML = Array.from({ length: max }, (_, i) => `<option value="${i + 1}">${String(i + 1).padStart(2, '0')}</option>`).join('');
  $('chargeDay').value = String(Math.min(Number(day) || 1, max));
}
function syncChargeDate() {
  const y = Number($('chargeYear').value), m = Number($('chargeMonth').value), d = Number($('chargeDay').value);
  if (y && m && d) $('chargeDate').value = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
function initChargeDate() {
  const now = new Date(), year = now.getFullYear();
  const years = new Set(Array.from({ length: 21 }, (_, i) => year - 15 + i));
  db.vehicles.flatMap(x => x.rides || []).forEach(r => { const y = Number(String(r.date || '').slice(0, 4)); if (y >= 1900) years.add(y); });
  $('chargeYear').innerHTML = [...years].sort((a, b) => a - b).map(y => `<option value="${y}">${y}</option>`).join('');
  $('chargeMonth').innerHTML = monthNames.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');
  setChargeDate(`${year}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`);
  if (!window.__rideLogDateBound) {
    $('chargeDay').onchange = syncChargeDate;
    $('chargeMonth').onchange = () => { populateChargeDays(); syncChargeDate(); };
    $('chargeYear').onchange = () => { populateChargeDays(); syncChargeDate(); };
    window.__rideLogDateBound = true;
  }
}

$('rideForm').onsubmit = e => {
  e.preventDefault();
  const oldId = $('rideId').value;
  const odo = Math.round(val('currentOdo'));
  const previous = Math.round(currentOdo());
  if (odo < previous && !oldId) { alert('Current odometer cannot be lower than the current odometer. Use "Set Starting / Base Odo" if switching.'); return; }
  const bFrom = Math.round(val('batteryFrom')), bTo = Math.round(val('batteryTo'));
  const r = {
    id: oldId || uid(),
    date: $('chargeDate').value,
    bFrom, bTo, odo,
    energy: estimatedEnergy(bFrom, bTo),
    petrolRate: val('petrolRate'),
    electricRate: val('electricRate'),
    tag: $('rideTag').value,
    customTag: ($('rideCustomTag')?.value || '').trim(),
    chargeSource: $('chargeSource').value,
    publicChargerCompany: ($('publicChargerCompany')?.value || '').trim(),
    publicChargerRate: Number($('publicChargerRate')?.value) || 0,
    publicChargerFlatCost: Number($('publicChargerFlatCost')?.value) || 0,
    amountReceived: Number($('rideAmountReceived')?.value) || 0,
    labelKm: Math.max(0, Number($('rideLabelKm')?.value) || 0),
    startLoc: ($('rideStartLoc')?.value || '').trim(),
    endLoc: ($('rideEndLoc')?.value || '').trim(),
    notes: ($('rideNotes')?.value || '').trim()
  };
  if (r.chargeSource === 'Public Fast' && r.publicChargerCompany) {
    const rateVal = r.publicChargerRate || Number(v().electricRate) || 30;
    const ixC = db.savedChargers.findIndex(c => c.name.toLowerCase() === r.publicChargerCompany.toLowerCase());
    if (ixC >= 0) db.savedChargers[ixC] = { name: r.publicChargerCompany, rate: rateVal };
    else db.savedChargers.push({ name: r.publicChargerCompany, rate: rateVal });
  }
  if (r.customTag && !db.savedCustomTags.some(t => t.toLowerCase() === r.customTag.toLowerCase())) {
    db.savedCustomTags.push(r.customTag);
  }
  const ix = v().rides.findIndex(x => x.id === r.id);
  if (ix >= 0) v().rides[ix] = r; else v().rides.push(r);
  v().petrolRate = r.petrolRate;
  v().electricRate = r.electricRate;
  persist(true);
  resetRide();
  renderAll();
  showTab('home');
};

function resetRide() {
  $('rideForm').reset();
  $('rideId').value = '';
  $('rideFormTitle').textContent = 'Log ride / charge';
  $('rideSave').textContent = 'Save Ride';
  $('rideCancel').classList.add('hidden');
  setChargeDate(new Date().toISOString().slice(0, 10));
  $('petrolRate').value = v().petrolRate;
  $('electricRate').value = v().electricRate;
  $('rideTag').value = 'City';
  if ($('rideCustomTag')) $('rideCustomTag').value = '';
  $('chargeSource').value = 'Home Grid';
  if ($('publicChargerCompany')) $('publicChargerCompany').value = '';
  if ($('publicChargerRate')) $('publicChargerRate').value = '';
  if ($('publicChargerFlatCost')) $('publicChargerFlatCost').value = '';
  lastChargeSource = 'Home Grid';
  if ($('rideAmountReceived')) $('rideAmountReceived').value = '';
  if ($('rideLabelKm')) $('rideLabelKm').value = '';
  $('rideOptionalsBox')?.classList.add('hidden');
  $('rideOptionalsToggleBtn')?.classList.remove('open');
  renderChargerAndContactLists();
  syncRideExtraVisibility();
  configureOdoSlider(currentOdo(), false);
  previewCalc();
}
$('rideCancel').onclick = resetRide;

function editRates() {
  const p = prompt('Petrol rate (₹/L)', v().petrolRate); if (p === null) return;
  const el = prompt('Electricity rate (₹/kWh)', v().electricRate); if (el === null) return;
  if (Number(p) < 0 || Number(el) < 0 || p === '' || el === '') { alert('Enter valid non-negative rates.'); return; }
  v().petrolRate = Number(p);
  v().electricRate = Number(el);
  $('petrolRate').value = p;
  $('electricRate').value = el;
  persist(true);
  previewCalc();
}
window.editRates = editRates;

function updateBulkControls(visibleRides) {
  const validIds = new Set(v().rides.map(r => r.id));
  selectedRideIds.forEach(id => { if (!validIds.has(id)) selectedRideIds.delete(id); });
  const bar = $('rideBulkBar');
  if (!v().rides.length) { bar.classList.add('hidden'); return; }
  bar.classList.remove('hidden');
  const selBtn = $('deleteSelectedRides');
  selBtn.textContent = `Delete Selected (${selectedRideIds.size})`;
  selBtn.disabled = selectedRideIds.size === 0;
  selBtn.style.opacity = selectedRideIds.size === 0 ? '0.5' : '1';
  $('selectAllRides').checked = visibleRides.length > 0 && visibleRides.every(r => selectedRideIds.has(r.id));
}
window.toggleRideSelect = (id, checked) => {
  if (checked) selectedRideIds.add(id); else selectedRideIds.delete(id);
  const q = $('rideSearch').value.toLowerCase();
  const visible = [...v().rides].filter(r => (r.date + ' ' + r.notes + ' ' + (r.tag || '') + ' ' + (r.chargeSource || '') + ' ' + (r.startLoc || '') + ' ' + (r.endLoc || '')).toLowerCase().includes(q));
  updateBulkControls(visible);
};
$('selectAllRides').onchange = e => {
  const q = $('rideSearch').value.toLowerCase();
  const visible = [...v().rides].filter(r => (r.date + ' ' + r.notes + ' ' + (r.tag || '') + ' ' + (r.chargeSource || '') + ' ' + (r.startLoc || '') + ' ' + (r.endLoc || '')).toLowerCase().includes(q));
  if (e.target.checked) visible.forEach(r => selectedRideIds.add(r.id)); else visible.forEach(r => selectedRideIds.delete(r.id));
  renderRides();
};
window.deleteSelectedRides = () => {
  if (!selectedRideIds.size) return;
  if (confirm(`Delete ${selectedRideIds.size} selected ride record(s)?`)) {
    v().rides = v().rides.filter(r => !selectedRideIds.has(r.id));
    selectedRideIds.clear();
    persist(true);
    renderAll();
  }
};
window.deleteAllRides = () => {
  if (!v().rides.length) return;
  if (confirm(`Delete ALL ${v().rides.length} ride records for ${v().name}?`)) {
    v().rides = [];
    selectedRideIds.clear();
    persist(true);
    renderAll();
  }
};

function renderRides() {
  const q = $('rideSearch').value.toLowerCase(), chron = sorted();
  const rs = [...v().rides]
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (Number(b.odo) || 0) - (Number(a.odo) || 0))
    .filter(r => (r.date + ' ' + r.notes + ' ' + (r.tag || '') + ' ' + (r.chargeSource || '') + ' ' + (r.startLoc || '') + ' ' + (r.endLoc || '')).toLowerCase().includes(q));
  updateBulkControls(rs);
  $('rideHistory').innerHTML = rs.length ? rs.map(r => {
    const ix = chron.findIndex(x => x.id === r.id), d = ix >= 0 ? kmRide(r, ix) : 0;
    const cost = getRideCost(r);
    const usedPct = Math.max(0, (Number(r.bFrom) || 0) - (Number(r.bTo) || 0));
    const routeInfo = (r.startLoc || r.endLoc) ? ` 📍 ${esc(r.startLoc || 'Start')} → ${esc(r.endLoc || 'End')}` : '';
    const isChecked = selectedRideIds.has(r.id) ? 'checked' : '';
    return `<div class="entry">
      <div class="history-head">
        <div class="history-left">
          <input type="checkbox" class="ride-check" ${isChecked} onchange="toggleRideSelect('${r.id}',this.checked)">
          <div>
            <b>${esc(r.date)} · ${Math.round(d)} km</b>${routeInfo}
            <div style="margin-top:4px">
              <span class="pill tag">${esc(r.tag || 'City')}</span>
              <span class="pill tag">${esc(r.chargeSource || 'Home Grid')}</span>
            </div>
          </div>
        </div>
        <div class="history-actions">
          <button type="button" class="chev-btn" id="chev-${r.id}" title="Expand details" onclick="toggleRideExpand('${r.id}')">▾</button>
          <button class="icon-action" title="Edit" onclick="editRide('${r.id}')">✎</button>
          <button class="icon-action del" title="Delete" onclick="deleteRide('${r.id}')">🗑</button>
        </div>
      </div>
      <div class="history-detail">
        <div class="muted">Battery ${Math.round(r.bFrom)}% → ${Math.round(r.bTo)}% · Odo ${Math.round(r.odo).toLocaleString()} km · ${Number(r.energy).toFixed(2)} kWh · ${(usedPct > 0 ? d / usedPct : 0).toFixed(2)} km/% · ${fmt(cost)}</div>
        ${r.notes ? `<div class="muted" style="margin-top:2px">${esc(r.notes)}</div>` : ''}
        <div class="history-expand hidden" id="exp-${r.id}">
          ${r.customTag ? `<div><b>Label:</b> ${esc(r.customTag)}</div>` : ''}
          ${r.publicChargerCompany ? `<div><b>Public Charger:</b> ${esc(r.publicChargerCompany)}${r.publicChargerRate ? ` (₹${Number(r.publicChargerRate)}/unit)` : ''}</div>` : ''}
          ${r.person ? `<div><b>Person / Contact:</b> ${esc(r.person)}</div>` : ''}
          ${Number(r.amountReceived) > 0 ? `<div><b>Amount Received:</b> ${fmt(r.amountReceived)}</div>` : ''}
          ${(!r.customTag && !r.publicChargerCompany && !r.person && !(Number(r.amountReceived) > 0)) ? '<div>No extra details for this ride.</div>' : ''}
        </div>
      </div>
    </div>`;
  }).join('') : 'No matching rides.';
}

function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function csvCell(vItem) { return '"' + String(vItem == null ? '' : vItem).split('"').join('""') + '"'; }

window.editRide = id => {
  const r = v().rides.find(x => x.id === id); if (!r) return;
  $('rideId').value = r.id;
  setChargeDate(r.date);
  $('batteryFrom').value = Math.round(Number(r.bFrom) || 0);
  $('batteryTo').value = Math.round(Number(r.bTo) || 0);
  configureOdoSlider(r.odo, true);
  $('energy').value = r.energy;
  $('petrolRate').value = r.petrolRate;
  $('electricRate').value = r.electricRate;
  $('rideTag').value = r.tag || 'City';
  if ($('rideCustomTag')) $('rideCustomTag').value = r.customTag || '';
  $('chargeSource').value = r.chargeSource || 'Home Grid';
  if ($('publicChargerCompany')) $('publicChargerCompany').value = r.publicChargerCompany || '';
  if ($('publicChargerRate')) $('publicChargerRate').value = r.publicChargerRate ? String(r.publicChargerRate) : '';
  if ($('publicChargerFlatCost')) $('publicChargerFlatCost').value = r.publicChargerFlatCost ? String(r.publicChargerFlatCost) : '';
  if ($('rideAmountReceived')) $('rideAmountReceived').value = r.amountReceived ? String(r.amountReceived) : '';
  if ($('rideLabelKm')) $('rideLabelKm').value = Number(r.labelKm) > 0 ? String(r.labelKm) : '';
  lastChargeSource = r.chargeSource || 'Home Grid';
  syncRideExtraVisibility();
  $('rideFormTitle').textContent = 'Edit Ride Record';
  $('rideSave').textContent = 'Save Changes';
  $('rideCancel').classList.remove('hidden');
  showTab('rides');
  previewCalc();
};

window.toggleRideExpand = id => { const box = $('exp-' + id); const btn = $('chev-' + id); if (!box) return; const open = box.classList.toggle('hidden'); if (btn) btn.classList.toggle('open', !open); };
window.deleteRide = id => {
  if (confirm('Delete this ride record?')) {
    v().rides = v().rides.filter(x => x.id !== id);
    selectedRideIds.delete(id);
    persist(true);
    renderAll();
  }
};
$('rideSearch').oninput = renderRides;

function setServiceMode(mode) {
  const isReminder = mode === 'reminder';
  $('serviceMode').value = isReminder ? 'reminder' : 'expense';
  $('modeExpenseBtn').classList.toggle('active', !isReminder);
  $('modeReminderBtn').classList.toggle('active', isReminder);
  $('expenseFields').classList.toggle('hidden', isReminder);
  $('reminderFields').classList.toggle('hidden', !isReminder);
  $('serviceSubmitBtn').textContent = isReminder ? 'Save Maintenance Reminder' : 'Save Maintenance Expense';
  if (!$('serviceDate').value) $('serviceDate').value = new Date().toISOString().slice(0, 10);
  if (!$('serviceTime').value) $('serviceTime').value = new Date().toTimeString().slice(0, 5);
}
window.setServiceMode = setServiceMode;

$('serviceForm').onsubmit = e => {
  e.preventDefault();
  const mode = $('serviceMode').value;
  if (mode === 'expense') {
    const name = $('serviceExpenseName').value.trim();
    const cost = Number($('serviceCost').value) || 0;
    const date = $('serviceDate').value || new Date().toISOString().slice(0, 10);
    const time = $('serviceTime').value || new Date().toTimeString().slice(0, 5);
    if (!name) { alert('Enter an expense name (e.g. Tyre, Oil, Accessory).'); return; }
    v().services.push({ id: uid(), kind: 'expense', name, category: name, date, time, cost });
  } else {
    const category = ($('reminderCategoryInput').value || '').trim() || 'Maintenance';
    const note = ($('reminderNote').value || '').trim();
    const dueDate = $('serviceDueDate').value || '';
    const atOdo = Number($('serviceAtOdo').value) || 0;
    const everyKm = Number($('serviceEveryKm').value) || 0;
    const everyDays = Number($('serviceEveryDays').value) || 0;
    if (!dueDate && !atOdo && !everyKm) { alert('Set a target date, target odometer, or repeat km.'); return; }
    v().services.push({ id: uid(), kind: 'reminder', name: note ? `${category} — ${note}` : category, category, note, dueDate, atOdo, everyKm, everyDays, cost: 0 });
  }
  persist(true);
  $('serviceForm').reset();
  setServiceMode(mode);
  renderServices();
  renderHome();
};

function renderServices() {
  const odo = currentOdo(), now = new Date().toISOString().slice(0, 10);
  const items = v().services || [];
  const totalMaintCost = items.reduce((acc, s) => acc + (Number(s.cost) || 0), 0);
  const rides = sorted();
  let dist = 0, powerCost = 0;
  rides.forEach((r, i) => { dist += kmRide(r, i); powerCost += getRideCost(r); });
  const tcoKm = dist ? (powerCost + totalMaintCost) / dist : 0;

  $('totalServiceCost').textContent = fmt(totalMaintCost);
  $('totalTcoKm').textContent = dist ? fmt(tcoKm) : '—';

  const catTotals = {};
  items.filter(s => (Number(s.cost) || 0) > 0).forEach(s => {
    const k = s.category || s.name || 'Expense';
    catTotals[k] = (catTotals[k] || 0) + (Number(s.cost) || 0);
  });
  $('expenseCategoryBreakdown').innerHTML = Object.keys(catTotals).length
    ? 'Spent by item: ' + Object.keys(catTotals).map(k => `<b>${esc(k)}:</b> ${fmt(catTotals[k])}`).join(' · ')
    : 'No expenses logged yet.';

  $('serviceHistory').innerHTML = items.length ? [...items].reverse().map(s => {
    const isReminder = s.kind === 'reminder' || Boolean(s.dueDate || s.atOdo || s.everyKm);
    const due = isReminder && isServiceDue(s, odo, now);
    const kmLeft = s.atOdo ? Math.max(0, Math.round(Number(s.atOdo) - odo)) : null;
    return `<div class="entry">
      <div class="history-head">
        <div>
          <b>${esc(s.name)}</b>
          <span class="pill tag" style="margin-left:6px">${isReminder ? 'Reminder' : 'Expense'}</span>
        </div>
        <span class="pill ${due ? 'due' : (isReminder ? 'soon' : '')}">${due ? 'DUE NOW' : (isReminder ? 'Scheduled' : fmt(s.cost))}</span>
      </div>
      <div class="muted" style="margin-top:5px">
        ${s.date ? `Date: ${esc(s.date)}${s.time ? ' · ' + esc(s.time) : ''}` : ''}
        ${s.dueDate ? `Target Date: ${esc(s.dueDate)}` : ''}
        ${s.atOdo ? `${s.dueDate ? ' · ' : ''}Target Odo: ${Number(s.atOdo).toLocaleString()} km (${kmLeft} km left)` : ''}
        ${s.everyKm ? ` · Every ${Number(s.everyKm).toLocaleString()} km` : ''}
        ${s.everyDays ? ` · Every ${s.everyDays} days` : ''}
        ${!isReminder ? ` · Amount: ${fmt(s.cost)}` : ''}
      </div>
      <div class="actions">
        ${isReminder ? `<button class="btn" onclick="markService('${s.id}')">Mark Done ✓</button>` : ''}
        <button class="btn" onclick="deleteService('${s.id}')">Delete</button>
      </div>
    </div>`;
  }).join('') : 'No expenses or reminders recorded.';
}

window.markService = id => {
  const s = v().services.find(x => x.id === id); if (!s) return;
  if (s.everyKm) s.atOdo = Math.round(currentOdo()) + Number(s.everyKm);
  if (s.dueDate && s.everyDays) {
    const d = new Date(s.dueDate + 'T00:00:00');
    d.setDate(d.getDate() + Number(s.everyDays));
    s.dueDate = d.toISOString().slice(0, 10);
  }
  persist(true);
  renderAll();
};
window.deleteService = id => {
  if (confirm('Delete this entry?')) {
    v().services = v().services.filter(s => s.id !== id);
    persist(true);
    renderAll();
  }
};

function monthKey(d) { return String(d || '').slice(0, 7); }
function statsVehicles() { const scope = $('statsScope').value; return scope === 'all' ? db.vehicles : db.vehicles.filter(x => x.id === scope); }
function populateStatsScopes() {
  const select = $('statsScope'), current = select.value;
  select.innerHTML = db.vehicles.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('') + '<option value="all">Combined · All Vehicles</option>';
  select.value = (current === 'all' || db.vehicles.some(x => x.id === current)) ? current : db.selected;
}
function vehicleRideRows(vehicle) {
  const rows = [...(vehicle.rides || [])].sort((a, b) => String(a.date).localeCompare(String(b.date)) || Number(a.odo) - Number(b.odo));
  let previous = Number(vehicle.baseOdo) || 0;
  return rows.map(r => {
    const odo = Number(r.odo) || 0, dist = Math.max(0, odo - previous);
    previous = Math.max(previous, odo);
    const usedPct = Math.max(0, (Number(r.bFrom) || 0) - (Number(r.bTo) || 0));
    const energy = Math.max(0, Number(r.energy) || 0);
    const electricRate = Math.max(0, Number(r.electricRate ?? vehicle.electricRate) || 0);
    const petrolMileage = Number(vehicle.petrolMileage) || 0;
    const petrolRate = Math.max(0, Number(r.petrolRate ?? vehicle.petrolRate) || 0);
    const cost = getRideCost(r);
    const amountReceived = Math.max(0, Number(r.amountReceived) || 0);
    const petrol = petrolMileage > 0 ? dist / petrolMileage * petrolRate : 0;
    return { vehicle, r, date: String(r.date || ''), month: monthKey(r.date), year: String(r.date || '').slice(0, 4), dist, usedPct, energy, electricRate, cost, amountReceived, petrol, saved: petrolMileage > 0 ? petrol - cost : null, eff: energy > 0 ? dist / energy : 0, kmPct: usedPct > 0 ? dist / usedPct : 0, tag: r.tag || 'City' };
  });
}
function sumRows(rows) {
  const out = { rides: rows.length, dist: 0, usedPct: 0, energy: 0, cost: 0, petrol: 0, saved: 0, received: 0 };
  rows.forEach(x => {
    out.dist += x.dist;
    out.usedPct += (Number(x.usedPct) || 0);
    out.energy += x.energy;
    out.cost += x.cost;
    out.received += (Number(x.amountReceived) || Number(x.r?.amountReceived) || 0);
    if (Number(x.vehicle.petrolMileage) > 0) { out.petrol += x.petrol; out.saved += x.saved; }
  });
  out.eff = out.energy > 0 ? out.dist / out.energy : 0;
  out.kmPct = out.usedPct > 0 ? out.dist / out.usedPct : 0;
  return out;
}
function aggregateFor(vehicles, filter) {
  const rows = vehicles.flatMap(vehicleRideRows).filter(x => !filter || filter(x));
  return { ...sumRows(rows), rows };
}
const fmtEfficiency = n => n > 0 ? n.toFixed(2) + ' km/kWh' : '—';
const fmtKmPct = n => n > 0 ? n.toFixed(2) + ' km/%' : '—';

const MONTH_COLORS = [
  '#0284c7', '#0ea5e9', '#14b8a6', '#10b981',
  '#84cc16', '#eab308', '#f59e0b', '#f97316',
  '#ef4444', '#ec4899', '#a855f7', '#6366f1'
];

function renderCustomLabelCircles(rows) {
  const box = $('customLabelCircles');
  if (!box) return;
  const map = new Map();
  let unlabeledKm = 0;
  (rows || []).forEach(x => {
    const totalDist = Number(x.dist) || 0;
    const raw = String(x.r?.customTag || '').trim();
    const enteredKm = Number(x.r?.labelKm) || 0;
    if (!raw) {
      unlabeledKm += totalDist;
      return;
    }
    const assignedKm = enteredKm > 0 ? Math.min(totalDist, enteredKm) : totalDist;
    const remKm = Math.max(0, totalDist - assignedKm);
    unlabeledKm += remKm;
    const key = raw.toLowerCase();
    const cur = map.get(key) || { label: raw, dist: 0, amt: 0, count: 0 };
    cur.dist += assignedKm;
    cur.amt += Number(x.r?.amountReceived) || 0;
    cur.count += 1;
    map.set(key, cur);
  });
  if (unlabeledKm > 0) {
    map.set('__other__', { label: 'Other / Unlabeled', dist: unlabeledKm, amt: 0, count: 0 });
  }
  const items = [...map.values()];
  if (!items.length) {
    box.innerHTML = '<div class="muted">No custom label entries yet.</div>';
    return;
  }
  box.innerHTML = items.map(it => `
    <div class="month-circle-item">
      <div class="month-badge-circle">${esc(it.label.slice(0, 6))}</div>
      <div class="month-circle-reading">${esc(it.label)}</div>
      <div class="month-circle-sub">${it.dist.toFixed(1)} km · ${fmt(it.amt)} (${it.count})</div>
    </div>
  `).join('');
}

function renderMonthlyDonut(monthAgg, year) {
  const totalKm = monthAgg.reduce((acc, x) => acc + (Number(x.dist) || 0), 0);
  let cursor = 0;
  const stops = [];
  monthAgg.forEach((x, i) => {
    const dist = Number(x.dist) || 0;
    if (dist <= 0 || totalKm <= 0) return;
    const pct = (dist / totalKm) * 100;
    stops.push(`${MONTH_COLORS[i]} ${cursor.toFixed(2)}% ${(cursor + pct).toFixed(2)}%`);
    cursor += pct;
  });
  const bg = stops.length ? `conic-gradient(${stops.join(', ')})` : 'var(--line)';

  const renderItem = (x, i) => {
    const mLabel = new Date(x.key + '-01T00:00:00').toLocaleString('en-IN', { month: 'short' });
    const dist = Number(x.dist) || 0;
    return `<div class="donut-legend-item" style="${dist > 0 ? '' : 'opacity:0.55;'}">
      <span class="donut-legend-left"><span class="donut-dot" style="background:${MONTH_COLORS[i]}"></span>${esc(mLabel)}</span>
      <span class="donut-legend-km">${dist.toFixed(1)} km</span>
    </div>`;
  };

  const leftItems = monthAgg.slice(0, 6).map((x, i) => renderItem(x, i)).join('');
  const rightItems = monthAgg.slice(6, 12).map((x, i) => renderItem(x, i + 6)).join('');

  $('monthCircleReadings').innerHTML = `
    <div class="donut-layout">
      <div class="donut-legend-col">${leftItems}</div>
      <div class="donut-center-wrap">
        <div class="donut-ring" style="background:${bg}">
          <div class="donut-inner">
            <small>${esc(year)} Total</small>
            <strong>${Math.round(totalKm).toLocaleString('en-IN')} km</strong>
          </div>
        </div>
      </div>
      <div class="donut-legend-col">${rightItems}</div>
    </div>
  `;
}

function renderStats() {
  const m = $('statsMonth').value || new Date().toISOString().slice(0, 7);
  const year = $('statsYear').value || m.slice(0, 4);
  const vehicles = statsVehicles();
  const month = aggregateFor(vehicles, x => x.month === m), yr = aggregateFor(vehicles, x => x.year === year);

  $('statMonth').textContent = month.dist.toFixed(1) + ' km';
  $('statMonthEnergy').textContent = month.energy.toFixed(2) + ' kWh';
  $('statMonthCost').textContent = fmt(month.cost);
  $('statMonthEfficiency').textContent = fmtEfficiency(month.eff);
  if ($('statMonthEfficiencyPct')) $('statMonthEfficiencyPct').textContent = fmtKmPct(month.kmPct);
  $('statMonthRides').textContent = String(month.rides);
  $('statSavings').textContent = fmt(month.saved);
  if ($('statMonthReceived')) $('statMonthReceived').textContent = fmt(month.received);

  $('statYearDistance').textContent = yr.dist.toFixed(1) + ' km';
  $('statYearEnergy').textContent = yr.energy.toFixed(2) + ' kWh';
  $('statYearCost').textContent = fmt(yr.cost);
  $('statYearEfficiency').textContent = fmtEfficiency(yr.eff);
  if ($('statYearEfficiencyPct')) $('statYearEfficiencyPct').textContent = fmtKmPct(yr.kmPct);
  $('statYearPetrol').textContent = fmt(yr.petrol);
  $('statYearSavings').textContent = fmt(yr.saved);
  if ($('statYearReceived')) $('statYearReceived').textContent = fmt(yr.received);

  const sortedRides = sorted();
  const validRides = sortedRides.filter(r => (Number(r.bFrom) - Number(r.bTo)) >= 30 && Number(r.odo) > 0);
  if (validRides.length >= 2) {
    const avgEff = yr.eff > 0 ? yr.eff : (month.eff > 0 ? month.eff : 35);
    const estRange = avgEff * (Number(v().batteryCapacity) || 4);
    $('batteryRealizedRange').textContent = `${Math.round(estRange)} km / charge`;
  } else {
    $('batteryRealizedRange').textContent = `${v().maxRange || 180} km`;
  }

  if (sortedRides.length >= 2) {
    const last = sortedRides[sortedRides.length - 1], prev = sortedRides[sortedRides.length - 2];
    const lastDist = kmRide(last, sortedRides.length - 1), prevDist = kmRide(prev, sortedRides.length - 2);
    const lastPct = Math.max(0, (Number(last.bFrom) || 0) - (Number(last.bTo) || 0));
    const prevPct = Math.max(0, (Number(prev.bFrom) || 0) - (Number(prev.bTo) || 0));
    const lastKmPct = lastPct > 0 ? lastDist / lastPct : 0;
    const prevKmPct = prevPct > 0 ? prevDist / prevPct : 0;
    const diff = lastKmPct - prevKmPct;
    $('batteryPrevDelta').textContent = prevKmPct > 0 ? `${diff >= 0 ? '+' : ''}${diff.toFixed(2)} km/%` : '—';
    $('batteryPrevRange').textContent = lastKmPct > 0 ? `${Math.round(lastKmPct * 100)} km` : '—';
  } else {
    $('batteryPrevDelta').textContent = '—';
    $('batteryPrevRange').textContent = '—';
  }

  renderCustomLabelCircles(yr.rows);
  $('categoryBreakdown').innerHTML = `<div class="grid">${['City', 'Highway', 'Mixed', 'Eco'].map(t => {
    const tr = aggregateFor(vehicles, x => x.year === year && x.tag === t);
    return `<div class="metric"><small>${esc(t)}</small><strong>${tr.dist.toFixed(1)} km · ${fmtKmPct(tr.kmPct)}</strong></div>`;
  }).join('')}</div>`;

  const monthAgg = Array.from({ length: 12 }, (_, i) => {
    const key = year + '-' + String(i + 1).padStart(2, '0');
    return { key, ...aggregateFor(vehicles, x => x.month === key) };
  });
  renderMonthlyDonut(monthAgg, year);

  const highlights = monthAgg.filter(x => x.usedPct > 0 && x.dist > 0).map(x => ({ ...x, kp: x.dist / x.usedPct })).sort((a, b) => b.kp - a.kp);
  $('efficiencyHighlights').innerHTML = highlights.length
    ? `<div class="grid"><div class="metric"><small>Best Month</small><strong>${new Date(highlights[0].key + '-01T00:00:00').toLocaleString('en-IN', { month: 'short' })} · ${highlights[0].kp.toFixed(2)} km/%</strong></div><div class="metric"><small>Lowest Month</small><strong>${new Date(highlights[highlights.length - 1].key + '-01T00:00:00').toLocaleString('en-IN', { month: 'short' })} · ${highlights[highlights.length - 1].kp.toFixed(2)} km/%</strong></div></div>`
    : 'No efficiency highlights yet.';

  $('vehicleBreakdown').innerHTML = vehicles.length > 1
    ? `<h3>Vehicle Yearly Breakdown</h3><div style="overflow-x:auto"><table><thead><tr><th>Vehicle</th><th>Distance</th><th>Energy</th><th>EV Cost</th><th>Efficiency</th><th>Savings</th></tr></thead><tbody>${vehicles.map(veh => {
        const a = aggregateFor([veh], x => x.year === year);
        return `<tr><td>${esc(veh.name)}</td><td>${a.dist.toFixed(1)} km</td><td>${a.energy.toFixed(2)} kWh</td><td>${fmt(a.cost)}</td><td>${fmtKmPct(a.kmPct)}</td><td>${fmt(a.saved)}</td></tr>`;
      }).join('')}</tbody></table></div>`
    : '';
}

function populateStatsYears() {
  const years = new Set(db.vehicles.flatMap(x => (x.rides || []).map(r => String(r.date || '').slice(0, 4))).filter(x => /^\d{4}$/.test(x)));
  years.add(new Date().getFullYear().toString());
  const current = $('statsYear').value || new Date().getFullYear().toString();
  $('statsYear').innerHTML = [...years].sort().reverse().map(y => `<option value="${y}">${y}</option>`).join('');
  $('statsYear').value = years.has(current) ? current : new Date().getFullYear().toString();
}
populateStatsScopes();
$('statsMonth').value = new Date().toISOString().slice(0, 7);
$('statsMonth').onchange = () => { $('statsYear').value = $('statsMonth').value.slice(0, 4); renderStats(); };
$('statsYear').onchange = renderStats;
$('statsScope').onchange = renderStats;

function getVehicleMonthCount(vehicle, reportMonth) {
  let startM = String(vehicle?.startMonth || '').trim();
  if (!/^\d{4}-\d{2}$/.test(startM)) {
    const rideMonths = (vehicle?.rides || []).map(r => String(r.date || '').slice(0, 7)).filter(m => /^\d{4}-\d{2}$/.test(m)).sort();
    startM = rideMonths[0] || '';
  }
  if (!startM || !/^\d{4}-\d{2}$/.test(reportMonth)) return null;
  const [sy, sm] = startM.split('-').map(Number);
  const [ry, rm] = reportMonth.split('-').map(Number);
  const diff = (ry - sy) * 12 + (rm - sm) + 1;
  return diff >= 1 ? diff : 1;
}

function buildStatsPdf(period) {
  const vehicles = statsVehicles(), m = $('statsMonth').value, year = $('statsYear').value;
  const allRows = vehicles.flatMap(vehicleRideRows);
  const rows = allRows
    .filter(x => period === 'month' ? x.month === m : x.year === year)
    .sort((a, b) => a.date.localeCompare(b.date) || Number(a.r.odo) - Number(b.r.odo));
  const periodSummary = sumRows(rows), totalSummary = sumRows(allRows);
  const w = window.open('', '_blank');
  if (!w) { alert('Allow pop-ups to generate PDF report.'); return; }

  const activeVeh = vehicles.length === 1 ? vehicles[0] : v();
  const monthNum = period === 'month' ? getVehicleMonthCount(activeVeh, m) : null;
  const monthName = period === 'month'
    ? new Date(m + '-01T00:00:00').toLocaleString('en-IN', { month: 'long' })
    : '';
  const periodLabel = period === 'month'
    ? (monthNum ? `Month ${monthNum} - ${monthName} ${m.slice(0, 4)}` : `${monthName} ${m.slice(0, 4)}`)
    : `Year ${year}`;
  const pdfFileTitle = period === 'month'
    ? (monthNum ? `Month_${monthNum}_${monthName}_${m.slice(0, 4)}` : `${monthName}_${m.slice(0, 4)}`)
    : `Year_${year}`;
  const thisPeriodName = period === 'month' ? 'This Month' : 'This Year';
  const fmtTrim = n => Number(n.toFixed(2)).toString();
  const fmtMoney = n => (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  let kmPctSum = 0;
  let kmPctCount = 0;
  const mathEntries = rows.map((x, idx) => {
    const bFrom = Math.round(Number(x.r.bFrom) || 0);
    const bTo = Math.round(Number(x.r.bTo) || 0);
    const usedPct = Math.max(0, bFrom - bTo);
    const avgKmPct = usedPct > 0 ? (x.dist / usedPct) : 0;
    if (usedPct > 0) { kmPctSum += avgKmPct; kmPctCount += 1; }
    const petrolSaved = Number(x.petrol) || 0;
    const elecCost = Number(x.cost) || 0;
    const netSavings = x.saved !== null ? Number(x.saved) : (petrolSaved - elecCost);
    return `<tr>
      <td class="num">${idx + 1}</td>
      <td>${bFrom}% - ${bTo}%</td>
      <td class="num">${usedPct}%</td>
      <td class="num">${Math.round(x.dist)}</td>
      <td class="num">${Math.round(Number(x.r.odo) || 0)}</td>
      <td class="num">${avgKmPct > 0 ? fmtTrim(avgKmPct) : '0'}</td>
      <td class="num">${fmtTrim(x.energy)}</td>
      <td class="num">${fmtTrim(petrolSaved)}</td>
      <td class="num">${fmtTrim(elecCost)}</td>
      <td class="num">${fmtTrim(netSavings)}</td>
    </tr>`;
  }).join('');

  const detailEntries = rows.map((x, idx) => {
    const totalDist = Number(x.dist) || 0;
    const rawLabel = String(x.r.customTag || '').trim();
    const enteredKm = Number(x.r.labelKm) || 0;
    const labelKm = rawLabel ? (enteredKm > 0 ? Math.min(totalDist, enteredKm) : totalDist) : 0;
    const charger = x.r.chargeSource === 'Public Fast' ? (x.r.publicChargerCompany || 'Public') : (x.r.chargeSource || 'Home Grid');
    const recv = Number(x.r.amountReceived) > 0 ? '₹' + fmtTrim(Number(x.r.amountReceived)) : '—';
    return `<tr>
      <td class="num">${idx + 1}</td>
      <td>${esc(x.date || '—')}</td>
      <td>${esc(charger)}</td>
      <td>${esc(rawLabel || 'Unlabeled / Other')}</td>
      <td class="num">${rawLabel ? fmtTrim(labelKm) + ' km' : '—'}</td>
      <td class="num">${esc(recv)}</td>
    </tr>`;
  }).join('');

  const labelMap = new Map();
  ['Free Roam', 'Temple', 'Hospital'].forEach(base => {
    labelMap.set(base.toLowerCase(), { name: base, km: 0, amt: 0 });
  });
  let otherKm = 0;
  rows.forEach(x => {
    const totalDist = Number(x.dist) || 0;
    const rawLabel = String(x.r.customTag || '').trim();
    const amt = Number(x.r.amountReceived) || 0;
    if (!rawLabel) {
      otherKm += totalDist;
      return;
    }
    const enteredKm = Number(x.r.labelKm) || 0;
    const assigned = enteredKm > 0 ? Math.min(totalDist, enteredKm) : totalDist;
    const rem = Math.max(0, totalDist - assigned);
    otherKm += rem;
    const key = rawLabel.toLowerCase();
    const cur = labelMap.get(key) || { name: rawLabel, km: 0, amt: 0 };
    cur.km += assigned;
    cur.amt += amt;
    labelMap.set(key, cur);
  });

  const labelRowsHtml = [...labelMap.values()]
    .map(it => `<tr><td>${esc(it.name)}</td><td class="num">${it.km.toFixed(1)} km</td><td class="num">₹ ${fmtMoney(it.amt)}</td></tr>`)
    .join('') + `<tr><td>Other / Unlabeled</td><td class="num">${otherKm.toFixed(1)} km</td><td class="num">—</td></tr>`;

  const overallAvgKmPct = kmPctCount > 0 ? (kmPctSum / kmPctCount).toFixed(3) : '0.000';

  w.document.write(`<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>${esc(pdfFileTitle)}</title>
<style>
  body { font: 12px/1.4 "Segoe UI", Arial, sans-serif; color: #1f2937; padding: 18px; margin: 0; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #d1d5db; padding: 7px 8px; vertical-align: middle; }
  .bar th { background: #2f6b55; color: #ffffff; text-align: left; font-weight: 700; font-size: 12px; border-color: #2f6b55; }
  .colhead th { background: #f3f7f5; color: #111827; text-align: left; font-weight: 700; font-size: 11px; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .avg-row td { background: #f9fafb; font-weight: 700; border-top: 2px solid #2f6b55; border-bottom: 2px solid #2f6b55; }
  .summary-wrap { display: flex; gap: 14px; align-items: flex-start; flex-wrap: wrap; margin-top: 14px; }
  .summary-table { flex: 1 1 340px; min-width: 300px; }
  .summary-table td:first-child { font-weight: 600; color: #1f2937; }
  .summary-table td.num { font-weight: 700; text-align: right; font-variant-numeric: tabular-nums; }
  .details-wrap { margin-top: 16px; }
  @media print { body { padding: 8px; } }
</style>
</head>
<body>
  <table>
    <thead>
      <tr class="bar">
        <th colspan="10">${esc(periodLabel)}</th>
      </tr>
      <tr class="colhead">
        <th>S.No.</th>
        <th>Battery % (Range)</th>
        <th>Used %</th>
        <th>Distance (km)</th>
        <th>Odometer (km)</th>
        <th>Avg km/%</th>
        <th>Units Used</th>
        <th>Petrol Saved (₹)</th>
        <th>Electricity Cost (₹)</th>
        <th>Net Savings (₹)</th>
      </tr>
    </thead>
    <tbody>
      ${mathEntries || '<tr><td colspan="10" style="text-align:center;color:#6b7280">No records for this period.</td></tr>'}
      <tr class="avg-row">
        <td colspan="5"></td>
        <td class="num">${overallAvgKmPct}</td>
        <td colspan="4"></td>
      </tr>
    </tbody>
  </table>

  <div class="summary-wrap">
    <table class="summary-table">
      <thead>
        <tr class="bar">
          <th colspan="3">Summary Statistics</th>
        </tr>
        <tr class="colhead">
          <th>Metric</th>
          <th style="text-align:right">Total (All Time)</th>
          <th style="text-align:right">${thisPeriodName}</th>
        </tr>
      </thead>
      <tbody>
        <tr><td>Distance (km)</td><td class="num">${Math.round(totalSummary.dist).toLocaleString('en-IN')} km</td><td class="num">${Math.round(periodSummary.dist).toLocaleString('en-IN')} km</td></tr>
        <tr><td>Savings (₹)</td><td class="num">₹ ${fmtMoney(totalSummary.saved)}</td><td class="num">₹ ${fmtMoney(periodSummary.saved)}</td></tr>
        <tr><td>Electric Cost (₹)</td><td class="num">₹ ${fmtMoney(totalSummary.cost)}</td><td class="num">₹ ${fmtMoney(periodSummary.cost)}</td></tr>
        <tr><td>Received (₹)</td><td class="num">₹ ${fmtMoney(totalSummary.received)}</td><td class="num">₹ ${fmtMoney(periodSummary.received)}</td></tr>
      </tbody>
    </table>

    <table class="summary-table">
      <thead>
        <tr class="bar">
          <th colspan="3">Label / Reason Breakdown (${thisPeriodName})</th>
        </tr>
        <tr class="colhead">
          <th>Label / Reason</th>
          <th style="text-align:right">km</th>
          <th style="text-align:right">Received</th>
        </tr>
      </thead>
      <tbody>
        ${labelRowsHtml}
      </tbody>
    </table>
  </div>

  <div class="details-wrap">
    <table>
      <thead>
        <tr class="bar">
          <th colspan="6">Charger, Label &amp; Received Details</th>
        </tr>
        <tr class="colhead">
          <th>S.No.</th>
          <th>Date</th>
          <th>Charger</th>
          <th>Label / Reason</th>
          <th>Label km</th>
          <th>Amount Received</th>
        </tr>
      </thead>
      <tbody>
        ${detailEntries || '<tr><td colspan="6" style="text-align:center;color:#6b7280">No details for this period.</td></tr>'}
      </tbody>
    </table>
  </div>

  <script>window.addEventListener('load', () => setTimeout(() => window.print(), 150));<\/script>
</body>
</html>`);
  w.document.close();
}
$('makePdf').onclick = () => buildStatsPdf('month');
$('makeYearPdf').onclick = () => buildStatsPdf('year');

function renderProfile() {
  if ($('profileUserName')) $('profileUserName').value = db.profileName || 'Gowtham';
  if ($('profileMobile')) $('profileMobile').value = db.mobile || '';
  $('vehicleList').innerHTML = db.vehicles.map(x => `<div class="entry toolbar"><div><b>${esc(x.name)}</b><div class="muted">${esc(x.reg || 'No reg')} · Base Odo ${Math.round(Number(x.baseOdo) || 0).toLocaleString()} km${x.startMonth ? ' · ' + esc(x.startMonth) : ''} · ${x.rides.length} rides</div></div><button class="btn" onclick="selectVehicle('${x.id}')">${x.id === db.selected ? 'Selected' : 'Switch'}</button></div>`).join('');
  $('profileName').value = v().name;
  $('profileReg').value = v().reg;
  if ($('profileStartMonth')) $('profileStartMonth').value = v().startMonth || '';
  $('profileBaseOdo').value = Math.round(Number(v().baseOdo) || 0);
  if ($('profileCurrentOdo')) $('profileCurrentOdo').value = Math.round(currentOdo());
  $('petrolMileage').value = v().petrolMileage;
  $('batteryCapacity').value = v().batteryCapacity || 4;
  $('maxRange').value = v().maxRange || (/punch/i.test(v().name) ? 450 : 180);
  $('chargeEfficiency').value = v().chargeEfficiency || 90;
}
window.selectVehicle = id => { db.selected = id; selectedRideIds.clear(); persist(true); renderAll(); showTab('home'); };

$('vehicleForm').onsubmit = e => {
  e.preventDefault();
  const x = blankVehicle(
    $('newVehicleName').value,
    $('newVehicleReg').value.trim().toUpperCase(),
    $('newVehicleBaseOdo').value,
    $('newVehicleStartMonth')?.value || ''
  );
  db.vehicles.push(x);
  db.selected = x.id;
  selectedRideIds.clear();
  persist(true);
  $('vehicleForm').reset();
  renderAll();
  showTab('home');
};

$('editProfileBtn').onclick = () => {
  ['profileUserName', 'profileMobile', 'profileName', 'profileReg', 'profileStartMonth', 'profileBaseOdo', 'profileCurrentOdo', 'petrolMileage', 'batteryCapacity', 'maxRange', 'chargeEfficiency'].forEach(id => { if ($(id)) $(id).disabled = false; });
  $('editProfileBtn').classList.add('hidden');
  $('cancelProfileBtn').classList.remove('hidden');
  $('saveProfile').classList.remove('hidden');
};
$('cancelProfileBtn').onclick = () => {
  renderProfile();
  ['profileUserName', 'profileMobile', 'profileName', 'profileReg', 'profileStartMonth', 'profileBaseOdo', 'profileCurrentOdo', 'petrolMileage', 'batteryCapacity', 'maxRange', 'chargeEfficiency'].forEach(id => { if ($(id)) $(id).disabled = true; });
  $('editProfileBtn').classList.add('hidden');
  $('editProfileBtn').classList.remove('hidden');
  $('cancelProfileBtn').classList.add('hidden');
  $('saveProfile').classList.add('hidden');
};
$('exportToggleBtn').onclick = () => $('exportOptionsBox').classList.toggle('hidden');

$('saveProfile').onclick = () => {
  db.profileName = $('profileUserName').value.trim() || 'Gowtham';
  db.mobile = $('profileMobile').value.trim();
  v().name = $('profileName').value.trim() || v().name;
  v().reg = $('profileReg').value.trim().toUpperCase();
  if ($('profileStartMonth')) v().startMonth = $('profileStartMonth').value || '';
  const nextBase = Math.max(0, Number($('profileBaseOdo').value) || 0);
  const nextCur = $('profileCurrentOdo') ? Math.max(0, Number($('profileCurrentOdo').value) || 0) : nextBase;
  v().baseOdo = Math.max(nextBase, nextCur);
  v().petrolMileage = Number($('petrolMileage').value) || 0;
  v().batteryCapacity = Number($('batteryCapacity').value) || 4;
  v().maxRange = Number($('maxRange').value) || (/punch/i.test(v().name) ? 450 : 180);
  v().chargeEfficiency = Math.min(100, Math.max(1, Number($('chargeEfficiency').value) || 90));
  persist(true);
  $('cancelProfileBtn').click();
  renderAll();
  alert('Profile updated locally. Tap Sync Now in Cloud Sync to push to Firestore.');
};

$('exportData').onclick = () => {
  const a = document.createElement('a'), blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  a.href = URL.createObjectURL(blob); a.download = 'ridelog-backup.json'; a.click(); URL.revokeObjectURL(a.href);
};
$('exportCsv').onclick = () => {
  const rows = [['Vehicle', 'Date', 'Odometer (km)', 'Battery From (%)', 'Battery To (%)', 'Energy (kWh)', 'Trip Tag', 'Charge Source', 'Start Location', 'End Location', 'Notes']];
  db.vehicles.forEach(veh => (veh.rides || []).forEach(r => rows.push([veh.name, r.date, r.odo, r.bFrom, r.bTo, r.energy, r.tag || 'City', r.chargeSource || 'Home Grid', r.startLoc || '', r.endLoc || '', r.notes || ''].map(csvCell))));
  const a = document.createElement('a'), blob = new Blob([rows.map(e => e.join(',')).join('\n')], { type: 'text/csv;charset=utf-8;' });
  a.href = URL.createObjectURL(blob); a.download = 'ridelog-data.csv'; a.click(); URL.revokeObjectURL(a.href);
};
$('importFile').onchange = async e => {
  try {
    const x = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(x.vehicles) || !x.vehicles.length) throw 0;
    if (confirm('Overwrite current local logbook with backup file?')) {
      db = x; selectedRideIds.clear(); persist(true); renderAll();
    }
  } catch { alert('Invalid backup file.'); }
  e.target.value = '';
};

function renderAll() {
  db.vehicles.forEach(vehicle => {
    const cap = Number(vehicle.batteryCapacity) || (/punch/i.test(vehicle.name) ? 40 : 4);
    const eff = Math.min(100, Math.max(1, Number(vehicle.chargeEfficiency) || 90));
    (vehicle.rides || []).forEach(r => {
      const from = Number(r.bFrom) || 0, to = Number(r.bTo) || 0;
      r.energy = (Math.max(0, from - to) / 100 * cap) / (eff / 100);
      r.odo = Number(r.odo) || 0;
      r.electricRate = Number(r.electricRate ?? vehicle.electricRate) || 0;
      r.date = String(r.date || '');
    });
  });
  const x = v();
  $('vehicleSwitch').textContent = x.name + ' ▾';
  populateStatsScopes();
  $('petrolRate').value = x.petrolRate;
  $('electricRate').value = x.electricRate;
  resetRide();
  setServiceMode($('serviceMode').value || 'expense');
  renderHome();
  renderRides();
  renderServices();
  populateStatsYears();
  renderStats();
  renderProfile();
  applyTheme();
  updateSyncBadges();
}

if ('serviceWorker' in navigator) window.addEventListener('load', () => {
  navigator.serviceWorker.register('./sw.js').then(reg => reg.update()).catch(() => {});
});
try {
  initChargeDate();
  renderAll();
} catch (err) {
  console.error('RideLog init error:', err);
}
