const $=id=>document.getElementById(id), KEY='ridelog_v2';
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const blankVehicle=(name,reg='')=>({id:uid(),name,reg,petrolRate:105,electricRate:8.5,petrolMileage:40,batteryCapacity:/punch/i.test(name)?40:4,maxRange:/punch/i.test(name)?450:180,chargeEfficiency:90,rides:[],services:[]});
let db=JSON.parse(localStorage.getItem(KEY)||'null');
if(!db)db={profileName:'Gowtham',vehicles:[blankVehicle('Ola S1 X')],selected:null,theme:'light'};
if(!db.profileName)db.profileName='Gowtham';
if(!db.vehicles?.length)db.vehicles=[blankVehicle('Ola S1 X')];
db.vehicles.forEach(x=>{if(/punch/i.test(x.name)){if(!x.batteryCapacity||x.batteryCapacity===4)x.batteryCapacity=40;if(!x.maxRange||x.maxRange===180)x.maxRange=450}else{if(!x.maxRange)x.maxRange=180}});
if(!db.selected||!db.vehicles.some(v=>v.id===db.selected))db.selected=db.vehicles[0].id;
let v=()=>db.vehicles.find(x=>x.id===db.selected);
window.db=db;
const persist=()=>{window.db=db;localStorage.setItem(KEY,JSON.stringify(db))};
window.applyCloudDb=nextDb=>{if(!nextDb||!Array.isArray(nextDb.vehicles))return;db=nextDb;if(!db.profileName)db.profileName='Gowtham';window.db=db;if(!db.selected||!db.vehicles.some(x=>x.id===db.selected))db.selected=db.vehicles[0]?.id||null;initChargeDate();renderAll()};
const fmt=n=>'₹'+(Number(n)||0).toFixed(2), val=id=>Number($(id).value||0);
const estimatedEnergy=(from,to)=>{let drop=Math.max(0,Number(from)-Number(to));let capacity=Number(v().batteryCapacity)||4;let efficiency=Math.min(100,Math.max(1,Number(v().chargeEfficiency)||90));return (drop/100*capacity)/(efficiency/100)};
const currentOdo=()=>v().rides.length?Math.max(...v().rides.map(r=>Number(r.odo)||0)):0;
const sorted=()=>[...v().rides].sort((a,b)=>a.date.localeCompare(b.date)||Number(a.odo)-Number(b.odo));
const kmRide=(r,i,list)=>{const s=Array.isArray(list)?list:sorted();return Math.max(0,(Number(r.odo)||0)-(i>0?(Number(s[i-1].odo)||0):0));};

let selectedRideIds = new Set();

function showTab(t){
  document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('hidden',x.id!==t));
  document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x.dataset.tab===t));
  if(t==='stats')renderStats();
  if(t==='service')renderServices();
  if(t==='profile')renderProfile();
  if(t==='rides')renderRides();
  window.scrollTo(0,0);
}
window.showTab=showTab;
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>showTab(b.dataset.tab));

$('themeToggle').onclick=()=>{db.theme=db.theme==='dark'?'light':'dark';applyTheme();persist()};
function applyTheme(){
  document.documentElement.dataset.theme=db.theme||'light';
  $('themeToggle').textContent=db.theme==='dark'?'☀':'☾';
}


window.openVehiclePicker = () => {
  let list = $('vehiclePickerList');
  if(!list) return;
  list.innerHTML = db.vehicles.map(vItem => {
    let active = vItem.id === db.selected;
    return `<button type="button" class="btn" style="width:100%;text-align:left;display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-radius:14px;${active?'background:var(--accent2);border-color:var(--accent);font-weight:800;':''}" onclick="selectVehicleModal('${vItem.id}')">
      <div>
        <div style="font-weight:700;font-size:15px;color:var(--ink);">${esc(vItem.name)}</div>
        <div style="font-size:12px;color:var(--muted);">${esc(vItem.reg||'No registration')} · ${vItem.rides.length} rides</div>
      </div>
      ${active ? '<span style="color:var(--accent);font-weight:800;">✓ Active</span>' : ''}
    </button>`;
  }).join('');
  $('vehiclePickerModal').classList.remove('hidden');
};

window.closeVehiclePicker = () => {
  $('vehiclePickerModal').classList.add('hidden');
};

window.selectVehicleModal = (id) => {
  db.selected = id;
  selectedRideIds.clear();
  persist();
  renderAll();
  closeVehiclePicker();
};

$('vehicleSwitch').onclick = () => window.openVehiclePicker();


function latestRide(){return [...v().rides].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||(Number(b.odo)||0)-(Number(a.odo)||0))[0]}

function getRideCost(r){
  let energy=Number(r.energy)||0;
  if(r.chargeSource==='Home Solar'||r.chargeSource==='Office / Free') return 0;
  let rate=Number(r.electricRate)||Number(v().electricRate)||0;
  return energy*rate;
}

function requestNotificationPermission(){
  if(!('Notification' in window)){alert('Browser does not support notifications.');return}
  Notification.requestPermission().then(p=>{
    if(p==='granted') {
      alert('Smart Push Notifications Enabled! 🔔');
      triggerNotifications();
    } else alert('Permission not granted.');
  });
}
window.requestNotificationPermission = requestNotificationPermission;

const sentAlertKeys = new Set();
function triggerNotifications(){
  let odo=currentOdo(), now=new Date().toISOString().slice(0,10);
  let dueServices=v().services.filter(s=>(s.atOdo&&odo>=s.atOdo)||(s.dueDate&&s.dueDate<=now));
  let last=latestRide();
  let lowBattery = last && Number(last.bTo) <= 20;

  let alerts=[];
  if(lowBattery) alerts.push({key:`bat-${last.id}-${Number(last.bTo)}`, msg:`⚠️ Battery low (${last.bTo}%). Time to charge your vehicle!`});
  dueServices.forEach(s=>alerts.push({key:`srv-${s.id}-${s.atOdo||''}-${s.dueDate||''}`, msg:`🔧 Service due: ${s.name} (${s.atOdo?'At '+s.atOdo+' km':''} ${s.dueDate?'by '+s.dueDate:''})`}));

  let listEl = $('smartNotificationsList');
  if(alerts.length) {
    listEl.innerHTML = alerts.map(a=>`<div style="padding:6px 0;border-bottom:1px solid var(--line)">${esc(a.msg)}</div>`).join('');
    if('Notification' in window && Notification.permission === 'granted'){
      alerts.forEach(a=>{
        if(sentAlertKeys.has(a.key))return;
        sentAlertKeys.add(a.key);
        try { new Notification('RideLog Alert ⚡', { body: a.msg, icon: 'icon.svg' }); } catch(e){}
      });
    }
  } else {
    listEl.innerHTML = 'All clear! Battery level and service schedules are up to date. 👍';
  }
}

function formatReadableDate(iso){
  if(!iso) return '—';
  let parts = String(iso).split('-').map(Number);
  if(parts.length === 3 && parts[0] && parts[1] && parts[2]){
    let d = new Date(parts[0], parts[1]-1, parts[2]);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  return iso;
}

function renderHome(){
  let nameStr = (db.profileName||'Gowtham').trim()||'Gowtham'; if($('homeProfileName'))$('homeProfileName').textContent=nameStr; if($('headerGreeting'))$('headerGreeting').textContent='Welcome '+nameStr;
  let rides=sorted(),last=latestRide(),odo=currentOdo(),dist=0,units=0,cost=0;
  rides.forEach((r,i)=>{
    let d=kmRide(r,i),energy=Number(r.energy)||0;
    dist+=Math.max(0,Number(d)||0);
    units+=energy;
    cost+=getRideCost(r);
  });
  let avg=units?dist/units:0;
  let lastIndex=last?rides.findIndex(r=>r.id===last.id):-1;
  let lastDist=last&&lastIndex>=0?Math.max(0,kmRide(last,lastIndex)):0;
  let bFrom=last?Math.max(0,Math.min(100,Math.round(Number(last.bFrom)||0))):0;
  let battery=last?Math.max(0,Math.min(100,Math.round(Number(last.bTo)||0))):0;
  let used=last?Math.max(0,Math.min(100-battery,bFrom-battery)):0;
  let total=battery+used;

  $('batteryFromText').textContent=last?bFrom+'%':'—%';
  $('batteryText').textContent=last?battery+'%':'—%';
  $('batteryRing').style.setProperty('--charged',battery+'%');
  $('batteryRing').style.setProperty('--total',total+'%');
  $('lastChargeDate').textContent=last?formatReadableDate(last.date):'—';
  $('homeOdo').textContent=odo?Math.round(odo).toLocaleString()+' km':'— km';
  $('homeDistance').textContent=last?lastDist.toFixed(1)+' km':'— km';
  $('homeEfficiency').textContent=avg?avg.toFixed(2)+' km/kWh':'— km/kWh';
  $('homeCostKm').textContent=dist?fmt(cost/dist):'—';
  $('homeUnits').textContent=last?(Number(last.energy)||0).toFixed(2)+' kWh':'— kWh';
  $('homeCost').textContent=last?fmt(getRideCost(last)):'—';
  $('rideCount').textContent=rides.length+' entries';

  let due=v().services.filter(s=>s.atOdo&&odo>=s.atOdo||s.dueDate&&s.dueDate<=new Date().toISOString().slice(0,10));
  $('nextService').textContent=due.length?due.map(s=>s.name+' · due').join(' | '):(v().services[0]?.name+' · '+(v().services[0]?.atOdo?Math.max(0,Math.round(v().services[0].atOdo-odo))+' km left':'date reminder'))||'No reminders set.';

  triggerNotifications();
}

function previewCalc(){
  let prev=Math.round(currentOdo()),now=Math.round(val('currentOdo')),distance=now-prev,energy=estimatedEnergy(val('batteryFrom'),val('batteryTo')),rate=val('electricRate');
  let src=$('chargeSource').value;
  let cRate=(src==='Home Solar'||src==='Office / Free')?0:rate;
  let bFrom=Math.round(val('batteryFrom')),bTo=Math.round(val('batteryTo'));
  $('energy').value=energy.toFixed(2);
  $('batteryFromValue').textContent=String(bFrom);
  $('batteryToValue').textContent=String(bTo);
  $('currentOdoValue').textContent=now.toLocaleString();
  $('calcDistance').textContent=distance>=0?distance+' km':'Check odometer';
  $('calcEfficiency').textContent=energy>0&&distance>=0?(distance/energy).toFixed(2)+' km/kWh':'—';
  $('calcCost').textContent=fmt(energy*cRate);
  $('calcCostKm').textContent=distance>0?fmt(energy*cRate/distance):'—';
}
['currentOdo','batteryFrom','batteryTo','electricRate','chargeSource'].forEach(id=>$(id).addEventListener('input',previewCalc));

window.stepVal=(id,delta,min,max)=>{
  let el=$(id);
  let next=Math.min(max,Math.max(min,Math.round(Number(el.value)||0)+delta));
  el.value=next;
  previewCalc();
};

window.stepOdo=delta=>{
  let el=$('currentOdo');
  let min=Math.round(Number(el.min)||0);
  let max=Math.round(Number(el.max)||min);
  let next=Math.min(max,Math.max(min,Math.round(Number(el.value)||0)+delta));
  el.value=next;
  previewCalc();
};

function configureOdoSlider(value=currentOdo(),editing=false){
  let slider=$('currentOdo'),base=Math.round(currentOdo()),range=Math.round(Number(v().maxRange)||(/punch/i.test(v().name)?450:180));
  let valNum=Math.round(Number(value)||0);
  slider.min=editing?Math.max(0,valNum-range):base;
  slider.max=Math.max(valNum+range,base+range,range);
  slider.step='1';
  slider.value=valNum;
  $('odoRangeHint').textContent=`Slide from ${Number(slider.min).toLocaleString()} to ${Number(slider.max).toLocaleString()}`;
  previewCalc();
}

const monthNames=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function setChargeDate(iso){
  let parts=String(iso||new Date().toISOString().slice(0,10)).split('-').map(Number),y=parts[0]||new Date().getFullYear(),m=parts[1]||1,d=parts[2]||1;
  $('chargeYear').value=String(y);
  $('chargeMonth').value=String(m);
  populateChargeDays();
  $('chargeDay').value=String(Math.min(d,new Date(y,m,0).getDate()));
  syncChargeDate();
}

function populateChargeDays(){
  let y=Number($('chargeYear').value)||new Date().getFullYear(),m=Number($('chargeMonth').value)||1,max=new Date(y,m,0).getDate(),day=$('chargeDay').value||'1';
  $('chargeDay').innerHTML=Array.from({length:max},(_,i)=>`<option value="${i+1}">${String(i+1).padStart(2,'0')}</option>`).join('');
  $('chargeDay').value=String(Math.min(Number(day)||1,max));
}

function syncChargeDate(){
  let y=Number($('chargeYear').value),m=Number($('chargeMonth').value),d=Number($('chargeDay').value);
  if(y&&m&&d)$('chargeDate').value=`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}

function initChargeDate(){
  let now=new Date(),year=now.getFullYear(),years=new Set(Array.from({length:21},(_,i)=>year-15+i));
  db.vehicles.flatMap(x=>x.rides||[]).forEach(r=>{let y=Number(String(r.date||'').slice(0,4));if(y>=1900)years.add(y)});
  $('chargeYear').innerHTML=[...years].sort((a,b)=>a-b).map(y=>`<option value="${y}">${y}</option>`).join('');
  $('chargeMonth').innerHTML=monthNames.map((m,i)=>`<option value="${i+1}">${m}</option>`).join('');
  setChargeDate(`${year}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`);
  if(!window.__rideLogDateBound){
    $('chargeDay').onchange=syncChargeDate;
    $('chargeMonth').onchange=()=>{populateChargeDays();syncChargeDate()};
    $('chargeYear').onchange=()=>{populateChargeDays();syncChargeDate()};
    window.__rideLogDateBound=true;
  }
}

$('rideForm').onsubmit=e=>{
  e.preventDefault();
  let oldId=$('rideId').value,odo=Math.round(val('currentOdo')),previous=Math.round(currentOdo());
  if(odo<previous&&!oldId){alert('Current odometer cannot be lower than the last saved odometer.');return}
  let bFrom=Math.round(val('batteryFrom')),bTo=Math.round(val('batteryTo'));
  let r={
    id:oldId||uid(),
    date:$('chargeDate').value,
    bFrom,
    bTo,
    odo,
    energy:estimatedEnergy(bFrom,bTo),
    petrolRate:val('petrolRate'),
    electricRate:val('electricRate'),
    tag:$('rideTag').value,
    chargeSource:$('chargeSource').value,
    startLoc:$('rideStartLoc').value.trim(),
    endLoc:$('rideEndLoc').value.trim(),
    notes:$('rideNotes').value
  };
  if(r.bFrom>100||r.bTo>100||r.bFrom<0||r.bTo<0||r.energy<0){alert('Check battery percentage and energy values.');return}
  let ix=v().rides.findIndex(x=>x.id===r.id);
  if(ix>=0)v().rides[ix]=r;else v().rides.push(r);
  v().petrolRate=r.petrolRate;
  v().electricRate=r.electricRate;
  persist();
  resetRide();
  renderAll();
  showTab('home');
};

function resetRide(){
  $('rideForm').reset();
  $('rideId').value='';
  $('rideFormTitle').textContent='Log ride / charge';
  $('rideSave').textContent='Save Ride';
  $('rideCancel').classList.add('hidden');
  setChargeDate(new Date().toISOString().slice(0,10));
  $('petrolRate').value=v().petrolRate;
  $('electricRate').value=v().electricRate;
  $('rideTag').value='City';
  $('chargeSource').value='Home Grid';
  $('rideStartLoc').value='';
  $('rideEndLoc').value='';
  configureOdoSlider(currentOdo(),false);
  previewCalc();
}
$('rideCancel').onclick=resetRide;

function editRates(){
  let p=prompt('Petrol rate (₹/L)',v().petrolRate);if(p===null)return;
  let e=prompt('Electricity rate (₹/kWh)',v().electricRate);if(e===null)return;
  if(Number(p)<0||Number(e)<0||p===''||e===''){alert('Enter valid non-negative rates.');return}
  v().petrolRate=Number(p);
  v().electricRate=Number(e);
  $('petrolRate').value=p;
  $('electricRate').value=e;
  persist();
  previewCalc();
}
window.editRates=editRates;

function updateBulkControls(visibleRides){
  let validIds = new Set(v().rides.map(r=>r.id));
  selectedRideIds.forEach(id=>{if(!validIds.has(id))selectedRideIds.delete(id)});
  let bar = $('rideBulkBar');
  if(!v().rides.length){
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  let selBtn = $('deleteSelectedRides');
  selBtn.textContent = `Delete Selected (${selectedRideIds.size})`;
  selBtn.disabled = selectedRideIds.size === 0;
  selBtn.style.opacity = selectedRideIds.size === 0 ? '0.5' : '1';
  let allBox = $('selectAllRides');
  allBox.checked = visibleRides.length > 0 && visibleRides.every(r => selectedRideIds.has(r.id));
}

window.toggleRideSelect = (id, checked) => {
  if(checked) selectedRideIds.add(id);
  else selectedRideIds.delete(id);
  let q=$('rideSearch').value.toLowerCase();
  let visible=[...v().rides].filter(r=>(r.date+' '+r.notes+' '+(r.tag||'')+' '+(r.chargeSource||'')+' '+(r.startLoc||'')+' '+(r.endLoc||'')).toLowerCase().includes(q));
  updateBulkControls(visible);
};

$('selectAllRides').onchange = e => {
  let q=$('rideSearch').value.toLowerCase();
  let visible=[...v().rides].filter(r=>(r.date+' '+r.notes+' '+(r.tag||'')+' '+(r.chargeSource||'')+' '+(r.startLoc||'')+' '+(r.endLoc||'')).toLowerCase().includes(q));
  if(e.target.checked) visible.forEach(r => selectedRideIds.add(r.id));
  else visible.forEach(r => selectedRideIds.delete(r.id));
  renderRides();
};

window.deleteSelectedRides = () => {
  if(!selectedRideIds.size) return;
  if(confirm(`Delete ${selectedRideIds.size} selected ride record(s)?`)){
    v().rides = v().rides.filter(r => !selectedRideIds.has(r.id));
    selectedRideIds.clear();
    persist();
    renderAll();
  }
};

window.deleteAllRides = () => {
  if(!v().rides.length) return;
  if(confirm(`Delete ALL ${v().rides.length} ride records for ${v().name}?`)){
    v().rides = [];
    selectedRideIds.clear();
    persist();
    renderAll();
  }
};

function renderRides(){
  let q=$('rideSearch').value.toLowerCase(),chron=sorted(),rs=[...v().rides].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||(Number(b.odo)||0)-(Number(a.odo)||0)).filter(r=>(r.date+' '+r.notes+' '+(r.tag||'')+' '+(r.chargeSource||'')+' '+(r.startLoc||'')+' '+(r.endLoc||'')).toLowerCase().includes(q));
  updateBulkControls(rs);
  $('rideHistory').innerHTML=rs.length?rs.map(r=>{
    let ix=chron.findIndex(x=>x.id===r.id),d=ix>=0?Math.max(0,kmRide(r,ix)):0;
    let cost=getRideCost(r);
    let routeInfo=(r.startLoc||r.endLoc)? ` 📍 ${esc(r.startLoc||'Start')} → ${esc(r.endLoc||'End')}` : '';
    let isChecked = selectedRideIds.has(r.id) ? 'checked' : '';
    return `<div class="entry">
      <div class="history-head">
        <div class="history-left">
          <input type="checkbox" class="ride-check" aria-label="Select ride" ${isChecked} onchange="toggleRideSelect('${r.id}',this.checked)">
          <div>
            <b>${esc(r.date)} · ${Math.round(d)} km</b>${routeInfo}
            <div style="margin-top:4px">
              <span class="pill tag">${esc(r.tag||'City')}</span>
              <span class="pill tag">${esc(r.chargeSource||'Home Grid')}</span>
            </div>
          </div>
        </div>
        <div class="history-actions">
          <button class="icon-action" title="Edit" aria-label="Edit" onclick="editRide('${r.id}')">✎</button>
          <button class="icon-action del" title="Delete" aria-label="Delete" onclick="deleteRide('${r.id}')">🗑</button>
        </div>
      </div>
      <div class="history-detail">
        <div class="muted">Battery ${Math.round(r.bFrom)}% → ${Math.round(r.bTo)}% · Odo ${Math.round(r.odo).toLocaleString()} km · ${Number(r.energy).toFixed(2)} kWh · ${(r.energy?d/r.energy:0).toFixed(2)} km/kWh · ${fmt(cost)}</div>
        ${r.notes?`<div class="muted" style="margin-top:2px">${esc(r.notes)}</div>`:''}
      </div>
    </div>`
  }).join(''):'No matching rides.';
}

function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function csvCell(v){return `"${String(v??'').replace(/"/g,'""')}"`}

window.editRide=id=>{
  let r=v().rides.find(x=>x.id===id);if(!r)return;
  $('rideId').value=r.id;
  setChargeDate(r.date);
  $('batteryFrom').value=Math.round(Number(r.bFrom)||0);
  $('batteryTo').value=Math.round(Number(r.bTo)||0);
  configureOdoSlider(r.odo,true);
  $('energy').value=r.energy;
  $('petrolRate').value=r.petrolRate;
  $('electricRate').value=r.electricRate;
  $('rideTag').value=r.tag||'City';
  $('chargeSource').value=r.chargeSource||'Home Grid';
  $('rideStartLoc').value=r.startLoc||'';
  $('rideEndLoc').value=r.endLoc||'';
  $('rideNotes').value=r.notes||'';
  $('rideFormTitle').textContent='Edit Ride Record';
  $('rideSave').textContent='Save Changes';
  $('rideCancel').classList.remove('hidden');
  showTab('rides');
  previewCalc();
};

window.deleteRide=id=>{
  if(confirm('Delete this ride record?')){
    v().rides=v().rides.filter(x=>x.id!==id);
    selectedRideIds.delete(id);
    persist();
    renderAll();
  }
};
$('rideSearch').oninput=renderRides;

$('serviceForm').onsubmit=e=>{
  e.preventDefault();
  let s={id:uid(),type:$('serviceType').value,name:$('serviceName').value,atOdo:val('serviceAtOdo'),everyKm:val('serviceEveryKm'),dueDate:$('serviceDueDate').value,everyDays:val('serviceEveryDays'),cost:val('serviceCost')};
  if(!s.atOdo&&!s.dueDate&&!s.everyKm&&!s.everyDays&&!s.cost){alert('Set at least an odometer, date, or cost.');return}
  v().services.push(s);
  persist();
  $('serviceForm').reset();
  renderServices();
  renderHome();
};


function renderComponentWear() {
  let odo = currentOdo();
  let vItem = v();
  let services = vItem.services || [];

  // Helper to find latest service odo for keyword
  function getLastServiceOdo(keyword) {
    let matches = services.filter(s => (s.name || '').toLowerCase().includes(keyword) || (s.type || '').toLowerCase().includes(keyword));
    if (!matches.length) return 0;
    return Math.max(...matches.map(s => Number(s.atOdo) || 0));
  }

  // Thresholds (in km)
  let intervals = { brake: 8000, tyre: 12000, gear: 15000, fluid: 10000 };

  let brakeLast = getLastServiceOdo('brake');
  let tyreLast = getLastServiceOdo('tyre');
  let gearLast = getLastServiceOdo('gear');
  let fluidLast = getLastServiceOdo('fluid');

  let brakeRem = Math.max(0, intervals.brake - (odo - brakeLast));
  let tyreRem = Math.max(0, intervals.tyre - (odo - tyreLast));
  let gearRem = Math.max(0, intervals.gear - (odo - gearLast));
  let fluidRem = Math.max(0, intervals.fluid - (odo - fluidLast));

  let brakePct = Math.min(100, Math.round((brakeRem / intervals.brake) * 100));
  let tyrePct = Math.min(100, Math.round((tyreRem / intervals.tyre) * 100));
  let gearPct = Math.min(100, Math.round((gearRem / intervals.gear) * 100));
  let fluidPct = Math.min(100, Math.round((fluidRem / intervals.fluid) * 100));

  if($('wearBrakePads')) {
    $('wearBrakePads').textContent = `${brakePct}% (${brakeRem.toLocaleString()} km left)`;
    $('barBrakePads').style.width = brakePct + '%';
    $('barBrakePads').style.background = brakePct < 20 ? 'var(--danger)' : (brakePct < 50 ? 'var(--amber)' : 'var(--accent)');
  }
  if($('wearTyres')) {
    $('wearTyres').textContent = `${tyrePct}% (${tyreRem.toLocaleString()} km left)`;
    $('barTyres').style.width = tyrePct + '%';
    $('barTyres').style.background = tyrePct < 20 ? 'var(--danger)' : (tyrePct < 50 ? 'var(--amber)' : 'var(--accent)');
  }
  if($('wearGearOil')) {
    $('wearGearOil').textContent = `${gearPct}% (${gearRem.toLocaleString()} km left)`;
    $('barGearOil').style.width = gearPct + '%';
    $('barGearOil').style.background = gearPct < 20 ? 'var(--danger)' : (gearPct < 50 ? 'var(--amber)' : 'var(--accent)');
  }
  if($('wearBrakeFluid')) {
    $('wearBrakeFluid').textContent = `${fluidPct}% (${fluidRem.toLocaleString()} km left)`;
    $('barBrakeFluid').style.width = fluidPct + '%';
    $('barBrakeFluid').style.background = fluidPct < 20 ? 'var(--danger)' : (fluidPct < 50 ? 'var(--amber)' : 'var(--accent)');
  }
}

function renderServices(){
  renderComponentWear();
  let odo=currentOdo(),now=new Date().toISOString().slice(0,10);
  let totalMaintCost=v().services.reduce((acc,s)=>acc+(Number(s.cost)||0),0);
  let rides=sorted(),dist=0,powerCost=0;
  rides.forEach((r,i)=>{dist+=Math.max(0,kmRide(r,i));powerCost+=getRideCost(r)});
  let tcoKm=dist? (powerCost+totalMaintCost)/dist : 0;

  $('totalServiceCost').textContent=fmt(totalMaintCost);
  $('totalTcoKm').textContent=dist?fmt(tcoKm):'—';

  let catTotals={};
  v().services.forEach(s=>{
    let t=s.type||'Servicing';
    catTotals[t]=(catTotals[t]||0)+(Number(s.cost)||0);
  });
  let catHtml=Object.keys(catTotals).map(k=>`<b>${esc(k)}:</b> ${fmt(catTotals[k])}`).join(' · ');
  $('expenseCategoryBreakdown').innerHTML=catHtml? `Category breakdown: ${catHtml}` : 'No categorized expenses yet.';

  $('serviceHistory').innerHTML=v().services.length?v().services.map(s=>{
    let dueKm=s.atOdo&&odo>=s.atOdo,dueDate=s.dueDate&&s.dueDate<=now;
    let isDue=dueKm||dueDate;
    return `<div class="entry">
      <div class="toolbar">
        <div>
          <b>${esc(s.name)}</b>
          <span class="pill tag" style="margin-left:4px">${esc(s.type||'Servicing')}</span>
        </div>
        <span class="pill ${isDue?'due':''}">${isDue?'DUE':'Recorded'}</span>
      </div>
      <div class="muted" style="margin-top:4px">
        ${s.atOdo?'At '+Number(s.atOdo).toLocaleString()+' km':''}
        ${s.everyKm?' · Repeat every '+Number(s.everyKm).toLocaleString()+' km':''}
        ${s.dueDate?' · Date '+esc(s.dueDate):''}
        ${s.cost?' · Cost '+fmt(s.cost):''}
      </div>
      <div class="actions">
        <button class="btn" onclick="editService('${s.id}')">✎ Edit</button>
        <button class="btn" onclick="markService('${s.id}')">Done ✓</button>
        <button class="btn" onclick="deleteService('${s.id}')">Delete</button>
      </div>
    </div>`
  }).join(''):'No expenses recorded.';
}

window.editService=id=>{
  let s=v().services.find(x=>x.id===id);if(!s)return;
  let name=prompt('Expense / Component name',s.name);if(name===null)return;
  let at=prompt('Remind at odometer (km)',s.atOdo||'');if(at===null)return;
  let interval=prompt('Repeat interval (km)',s.everyKm||'');if(interval===null)return;
  let cost=prompt('Spent cost (₹)',s.cost||'0');if(cost===null)return;
  let date=prompt('Next due date (YYYY-MM-DD)',s.dueDate||'');if(date===null)return;
  s.name=name;s.atOdo=Number(at)||0;s.everyKm=Number(interval)||0;s.cost=Number(cost)||0;s.dueDate=date;
  persist();renderAll();
};

window.markService=id=>{
  let s=v().services.find(x=>x.id===id);if(!s)return;
  if(s.everyKm)s.atOdo=currentOdo()+s.everyKm;
  else if(s.atOdo)s.atOdo=currentOdo();
  if(s.dueDate&&s.everyDays){
    let d=new Date(s.dueDate+'T00:00:00');d.setDate(d.getDate()+s.everyDays);
    s.dueDate=d.toISOString().slice(0,10);
  }else if(s.dueDate)s.dueDate='';
  persist();renderAll();
};

window.deleteService=id=>{
  if(confirm('Delete expense entry?')){
    v().services=v().services.filter(s=>s.id!==id);
    persist();renderAll();
  }
};

function monthKey(d){return String(d||'').slice(0,7)}
function statsVehicles(){let scope=$('statsScope').value;return scope==='all'?db.vehicles:db.vehicles.filter(x=>x.id===scope)}

function populateStatsScopes(){
  let select=$('statsScope'),current=select.value,opts=db.vehicles.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');
  select.innerHTML=opts+'<option value="all">Combined · All Vehicles</option>';
  select.value=(current==='all'||db.vehicles.some(x=>x.id===current))?current:db.selected;
}

function vehicleRideRows(vehicle){
  let rows=[...(vehicle.rides||[])].sort((a,b)=>String(a.date).localeCompare(String(b.date))||Number(a.odo)-Number(b.odo));
  let previous=0;
  return rows.map(r=>{
    let odo=Number(r.odo)||0,dist=Math.max(0,odo-previous);
    previous=Math.max(previous,odo);
    let energy=Math.max(0,Number(r.energy)||0),electricRate=Math.max(0,Number(r.electricRate??vehicle.electricRate)||0),petrolMileage=Number(vehicle.petrolMileage)||0,petrolRate=Math.max(0,Number(r.petrolRate??vehicle.petrolRate)||0);
    let cost= (r.chargeSource==='Home Solar'||r.chargeSource==='Office / Free') ? 0 : energy*electricRate;
    let petrol=petrolMileage>0?dist/petrolMileage*petrolRate:0;
    return {vehicle,r,date:String(r.date||''),month:monthKey(r.date),year:String(r.date||'').slice(0,4),dist,energy,electricRate,cost,petrol,saved:petrolMileage>0?petrol-cost:null,eff:energy>0?dist/energy:0,tag:r.tag||'City'};
  });
}

function sumRows(rows){
  let out={rides:rows.length,dist:0,energy:0,cost:0,petrol:0,saved:0,petrolRows:0};
  rows.forEach(x=>{
    out.dist+=x.dist;
    out.energy+=x.energy;
    out.cost+=x.cost;
    if(Number(x.vehicle.petrolMileage)>0){
      out.petrol+=x.petrol;
      out.saved+=x.saved;
      out.petrolRows++;
    }
  });
  out.eff=out.energy>0?out.dist/out.energy:0;
  return out;
}

function aggregateFor(vehicles,filter){
  let rows=vehicles.flatMap(vehicleRideRows).filter(x=>!filter||(filter(x)));
  return {...sumRows(rows),rows};
}

function fmtEfficiency(n){return n>0?n.toFixed(2)+' km/kWh':'—'}

function renderLongTermSavings(){
  let pPrice = val('calcPetrolPrice') || 105;
  let pMil = val('calcPetrolMileage') || 40;
  let dist = val('calcProjectedKm') || 10000;
  let tariff = val('calcPowerTariff') || 8.5;

  let petrolCost = (dist / pMil) * pPrice;
  let olaEff = 35;
  let olaCost = (dist / olaEff) * tariff;
  let punchEff = 7.5;
  let punchCost = (dist / punchEff) * tariff;

  $('longTermSavingsResults').innerHTML = `
    <div style="overflow-x:auto">
      <table>
        <thead>
          <tr>
            <th>Vehicle / Mode</th>
            <th>Projected Distance</th>
            <th>Power / Fuel Cost</th>
            <th>Savings vs Petrol</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><b>Petrol Vehicle</b> (${pMil} km/L @ ₹${pPrice})</td>
            <td>${dist.toLocaleString()} km</td>
            <td>${fmt(petrolCost)}</td>
            <td>—</td>
          </tr>
          <tr>
            <td><b>Ola S1 X Scooter</b> (~${olaEff} km/kWh)</td>
            <td>${dist.toLocaleString()} km</td>
            <td>${fmt(olaCost)}</td>
            <td><b style="color:var(--accent)">${fmt(petrolCost - olaCost)} saved</b></td>
          </tr>
          <tr>
            <td><b>Tata Punch EV</b> (~${punchEff} km/kWh)</td>
            <td>${dist.toLocaleString()} km</td>
            <td>${fmt(punchCost)}</td>
            <td><b style="color:var(--accent)">${fmt(petrolCost - punchCost)} saved</b></td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
}

['calcPetrolPrice','calcPetrolMileage','calcProjectedKm','calcPowerTariff'].forEach(id=>$(id).addEventListener('input',renderLongTermSavings));

function renderStats(){
  let m=$('statsMonth').value||new Date().toISOString().slice(0,7),year=$('statsYear').value||m.slice(0,4),vehicles=statsVehicles();
  let month=aggregateFor(vehicles,x=>x.month===m),yr=aggregateFor(vehicles,x=>x.year===year);

  $('statMonth').textContent=month.dist.toFixed(1)+' km';
  $('statMonthEnergy').textContent=month.energy.toFixed(2)+' kWh';
  $('statMonthCost').textContent=fmt(month.cost);
  $('statMonthEfficiency').textContent=fmtEfficiency(month.eff);
  $('statMonthRides').textContent=String(month.rides);
  $('statSavings').textContent=fmt(month.saved);

  $('statYearDistance').textContent=yr.dist.toFixed(1)+' km';
  $('statYearEnergy').textContent=yr.energy.toFixed(2)+' kWh';
  $('statYearCost').textContent=fmt(yr.cost);
  $('statYearEfficiency').textContent=fmtEfficiency(yr.eff);
  $('statYearPetrol').textContent=fmt(yr.petrol);
  $('statYearSavings').textContent=fmt(yr.saved);

  let rides=sorted();
  let validRides=rides.filter(r=>(Number(r.bFrom)-Number(r.bTo))>=30 && Number(r.odo)>0);
  if(validRides.length>=2){
    let avgEff = yr.eff > 0 ? yr.eff : (month.eff > 0 ? month.eff : 35);
    let packCap = Number(v().batteryCapacity) || 4;
    let estimatedRealRange = avgEff * packCap;
    let expectedMax = Number(v().maxRange) || 180;
    let healthPct = Math.min(100, Math.round((estimatedRealRange / expectedMax) * 100));
    $('batteryHealthStatus').textContent = `${healthPct}% Nominal Health`;
    $('batteryRealizedRange').textContent = `${Math.round(estimatedRealRange)} km / charge`;
  } else {
    $('batteryHealthStatus').textContent = 'Healthy (Log more rides)';
    $('batteryRealizedRange').textContent = `${v().maxRange||180} km (theoretical)`;
  }

  renderLongTermSavings();

  let sortedRides = sorted();
  if (sortedRides.length >= 2) {
    let last = sortedRides[sortedRides.length - 1];
    let prev = sortedRides[sortedRides.length - 2];
    let lastIndex = sortedRides.length - 1;
    let prevIndex = sortedRides.length - 2;
    let lastDist = Math.max(0, kmRide(last, lastIndex));
    let prevDist = Math.max(0, kmRide(prev, prevIndex));
    let lastEff = Number(last.energy) > 0 ? (lastDist / Number(last.energy)) : 0;
    let prevEff = Number(prev.energy) > 0 ? (prevDist / Number(prev.energy)) : 0;
    let diff = lastEff - prevEff;
    if($('batteryPrevDelta')) $('batteryPrevDelta').textContent = prevEff > 0 ? `${diff >= 0 ? '+' : ''}${diff.toFixed(2)} km/kWh` : '—';
    if($('batteryPrevRange')) $('batteryPrevRange').textContent = `${(lastEff * (Number(v().batteryCapacity) || 4)).toFixed(0)} km`;
  } else {
    if($('batteryPrevDelta')) $('batteryPrevDelta').textContent = '—';
    if($('batteryPrevRange')) $('batteryPrevRange').textContent = '—';
  }


  let tags=['City','Highway','Mixed','Eco'];
  let tagHtml=tags.map(t=>{
    let tagRows=aggregateFor(vehicles,x=>x.year===year && x.tag===t);
    return `<div class="metric"><small>${esc(t)} Category</small><strong>${tagRows.dist.toFixed(1)} km · ${fmtEfficiency(tagRows.eff)}</strong></div>`;
  }).join('');
  $('categoryBreakdown').innerHTML=`<div class="grid">${tagHtml}</div>`;

  let monthAgg=Array.from({length:12},(_,i)=>{
    let key=year+'-'+String(i+1).padStart(2,'0');
    return {key,...aggregateFor(vehicles,x=>x.month===key)};
  }),maxDist=Math.max(1,...monthAgg.map(x=>x.dist));


  let circleHtml = monthAgg.map(x => {
    let mLabel = new Date(x.key+'-01T00:00:00').toLocaleString('en-IN',{month:'short'});
    let distText = x.dist.toFixed(1) + ' km';
    let rideText = x.rides + (x.rides === 1 ? ' ride' : ' rides') + (x.eff > 0 ? ' · ' + x.eff.toFixed(2) + ' km/kWh' : '');
    return `<div class="month-circle-item">
      <div class="month-badge-circle">${esc(mLabel)}</div>
      <div class="month-circle-reading">${esc(distText)}</div>
      <div class="month-circle-sub">${esc(rideText)}</div>
    </div>`;
  }).join('');
  if($('monthCircleReadings')) $('monthCircleReadings').innerHTML = `<div class="month-circles-wrap">${circleHtml}</div>`;

  $('monthBars').innerHTML=monthAgg.some(x=>x.rides)?monthAgg.map(x=>`<div style="margin:10px 0">
    <div class="toolbar"><span class="muted">${new Date(x.key+'-01T00:00:00').toLocaleString('en-IN',{month:'short'})}</span><b>${x.dist.toFixed(1)} km</b></div>
    <div class="bar"><i style="width:${Math.max(x.dist?3:0,x.dist/maxDist*100)}%"></i></div>
  </div>`).join(''):'<p class="muted">No data for selected year.</p>';

  let monthHighlights=monthAgg.filter(x=>x.energy>0&&x.dist>0).map(x=>({...x,eff:x.dist/x.energy})).sort((a,b)=>b.eff-a.eff);
  $('efficiencyHighlights').innerHTML=monthHighlights.length?`<div class="grid">
    <div class="metric"><small>Best Efficiency Month</small><strong>${new Date(monthHighlights[0].key+'-01T00:00:00').toLocaleString('en-IN',{month:'short'})} · ${monthHighlights[0].eff.toFixed(2)}</strong></div>
    <div class="metric"><small>Lowest Efficiency Month</small><strong>${new Date(monthHighlights[monthHighlights.length-1].key+'-01T00:00:00').toLocaleString('en-IN',{month:'short'})} · ${monthHighlights[monthHighlights.length-1].eff.toFixed(2)}</strong></div>
  </div>`:'No efficiency highlights yet.';

  let breakdown=vehicles.length>1?vehicles.map(vehicle=>{
    let a=aggregateFor([vehicle],x=>x.year===year);
    return `<tr><td>${esc(vehicle.name)}</td><td>${a.dist.toFixed(1)} km</td><td>${a.energy.toFixed(2)} kWh</td><td>${fmt(a.cost)}</td><td>${fmtEfficiency(a.eff)}</td><td>${fmt(a.saved)}</td></tr>`;
  }).join(''):'';
  $('vehicleBreakdown').innerHTML=vehicles.length>1?`<h3>Vehicle Yearly Breakdown</h3><div style="overflow-x:auto"><table><thead><tr><th>Vehicle</th><th>Distance</th><th>Energy</th><th>EV Cost</th><th>Efficiency</th><th>Savings</th></tr></thead><tbody>${breakdown}</tbody></table></div>`:'';
}

function populateStatsYears(){
  let years=new Set(db.vehicles.flatMap(x=>(x.rides||[]).map(r=>String(r.date||'').slice(0,4))).filter(x=>/^\d{4}$/.test(x)));
  years.add(new Date().getFullYear().toString());
  let current=$('statsYear').value||new Date().getFullYear().toString();
  $('statsYear').innerHTML=[...years].sort().reverse().map(y=>`<option value="${y}">${y}</option>`).join('');
  $('statsYear').value=years.has(current)?current:new Date().getFullYear().toString();
}

populateStatsScopes();
$('statsMonth').value=new Date().toISOString().slice(0,7);
$('statsMonth').onchange=()=>{let y=$('statsMonth').value.slice(0,4);$('statsYear').value=y;renderStats()};
$('statsYear').onchange=renderStats;
$('statsScope').onchange=renderStats;

function buildStatsPdf(period){
  let vehicles=statsVehicles(),m=$('statsMonth').value,year=$('statsYear').value;
  let allRows=vehicles.flatMap(vehicleRideRows);
  let rows=allRows.filter(x=>period==='month'?x.month===m:x.year===year);
  let periodSummary=sumRows(rows);
  let totalSummary=sumRows(allRows);
  let w=window.open('','_blank');
  if(!w){alert('Allow pop-ups to generate PDF report.');return}
  let label=period==='month'?new Date(m+'-01T00:00:00').toLocaleString('en-IN',{month:'long',year:'numeric'}).toUpperCase():year;
  let sortedEntries=rows.sort((a,b)=>a.date.localeCompare(b.date)||Number(a.r.odo)-Number(b.r.odo));
  let kmPerPctSum=0,kmPerPctCount=0;
  let entries=sortedEntries.map((x,idx)=>{
    let bFrom=Math.round(Number(x.r.bFrom)||0);
    let bTo=Math.round(Number(x.r.bTo)||0);
    let usedPct=Math.max(0,bFrom-bTo);
    let kmPct=usedPct>0?(x.dist/usedPct):0;
    if(usedPct>0){kmPerPctSum+=kmPct;kmPerPctCount++}
    let netSav=x.saved!==null?x.saved:0;
    return `<tr>
      <td class="num">${idx+1}</td>
      <td>${bFrom}% - ${bTo}%</td>
      <td class="num">${usedPct}%</td>
      <td class="num">${Math.round(x.dist)}</td>
      <td class="num">${Math.round(Number(x.r.odo)||0)}</td>
      <td class="num">${usedPct>0?kmPct.toFixed(2):'—'}</td>
      <td class="num">${x.energy.toFixed(2)}</td>
      <td class="num">${x.petrol.toFixed(2).replace(/\.00$/,'')}</td>
      <td class="num">${x.cost.toFixed(2).replace(/\.00$/,'')}</td>
      <td class="num">${netSav.toFixed(2).replace(/\.00$/,'')}</td>
    </tr>`;
  }).join('');
  let avgKmPct=kmPerPctCount>0?(kmPerPctSum/kmPerPctCount).toFixed(3):'—';
  let periodDistLabel=period==='month'?'Total Distance Covered This Month':'Total Distance Covered This Year';
  let periodSavLabel=period==='month'?'Total Net Savings This Month (₹)':'Total Net Savings This Year (₹)';
  w.document.write(`<html><head><title>RideLog_${esc(label)}</title><style>
    @page{size:A4 landscape;margin:14mm}
    body{font:12px Arial,Helvetica,sans-serif;padding:12px;color:#111}
    h1{color:#2e7d52;font-size:18px;margin:0 0 12px}
    table{border-collapse:collapse;width:100%;margin-bottom:18px}
    th{background:#346751;color:#fff;font-weight:700;padding:7px 8px;border:1px solid #cbd5e1;text-align:left;font-size:11px}
    td{padding:6px 8px;border:1px solid #d1d5db;font-size:11px}
    tbody tr:nth-child(even){background:#f4f7f5}
    .num{text-align:right;font-variant-numeric:tabular-nums}
    .avg-row td{background:#fff;font-weight:700;border-top:2px solid #9ca3af}
    .summary-tbl{width:auto;min-width:340px}
    .summary-tbl td:first-child{font-weight:600;background:#fff}
    .summary-tbl tr:nth-child(even) td:first-child{background:#f4f7f5}
  </style></head><body>
    <h1>RideLog Report · ${esc(label)}</h1>
    <table>
      <thead>
        <tr>
          <th class="num">S.No.</th>
          <th>Battery Used % (Range)</th>
          <th class="num">Battery Used % (Percentage)</th>
          <th class="num">Distance (km)</th>
          <th class="num">Odometer (km)</th>
          <th class="num">Avg km/%</th>
          <th class="num">Units Used</th>
          <th class="num">Petrol Saved (₹)</th>
          <th class="num">Electricity Cost (₹)</th>
          <th class="num">Net Savings (₹)</th>
        </tr>
      </thead>
      <tbody>
        ${entries||'<tr><td colspan="10">No records found.</td></tr>'}
        ${entries?`<tr class="avg-row"><td colspan="5"></td><td class="num">${avgKmPct}</td><td colspan="4"></td></tr>`:''}
      </tbody>
    </table>
    <table class="summary-tbl">
      <thead>
        <tr>
          <th>Summary Statistics</th>
          <th class="num">Value</th>
        </tr>
      </thead>
      <tbody>
        <tr><td>Total Distance Covered So Far</td><td class="num">${Math.round(totalSummary.dist).toLocaleString()} km</td></tr>
        <tr><td>${periodDistLabel}</td><td class="num">${Math.round(periodSummary.dist).toLocaleString()} km</td></tr>
        <tr><td>Total Net Savings So Far (₹)</td><td class="num">₹${totalSummary.saved.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}</td></tr>
        <tr><td>${periodSavLabel}</td><td class="num">₹${periodSummary.saved.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}</td></tr>
      </tbody>
    </table>
    <script>window.addEventListener('load',()=>setTimeout(()=>window.print(),150));<\/script>
  </body></html>`);
  w.document.close();
}
$('makePdf').onclick=()=>buildStatsPdf('month');
$('makeYearPdf').onclick=()=>buildStatsPdf('year');

function renderProfile(){
  if($('profileUserName'))$('profileUserName').value=db.profileName||'Gowtham';
  $('vehicleList').innerHTML=db.vehicles.map(x=>`<div class="entry toolbar"><div><b>${esc(x.name)}</b><div class="muted">${esc(x.reg||'No reg')} · ${x.rides.length} rides</div></div><button class="btn" onclick="selectVehicle('${x.id}')">${x.id===db.selected?'Selected':'Switch'}</button></div>`).join('');
  $('profileName').value=v().name;
  $('profileReg').value=v().reg;
  $('petrolMileage').value=v().petrolMileage;
  $('batteryCapacity').value=v().batteryCapacity||4;
  $('maxRange').value=v().maxRange||(/punch/i.test(v().name)?450:180);
  $('chargeEfficiency').value=v().chargeEfficiency||90;
}

window.selectVehicle=id=>{db.selected=id;selectedRideIds.clear();persist();renderAll();showTab('home')};
$('vehicleForm').onsubmit=e=>{
  e.preventDefault();
  let x=blankVehicle($('newVehicleName').value,$('newVehicleReg').value.trim().toUpperCase());
  db.vehicles.push(x);
  db.selected=x.id;
  selectedRideIds.clear();
  persist();
  $('vehicleForm').reset();
  renderAll();
  showTab('home');
};


// Profile edit & export toggle handlers
if($('editProfileBtn')) $('editProfileBtn').onclick = () => {
  ['profileUserName', 'profileMobile', 'profileName', 'profileReg', 'petrolMileage', 'batteryCapacity', 'maxRange', 'chargeEfficiency'].forEach(id => {
    if ($(id)) $(id).disabled = false;
  });
  $('editProfileBtn').classList.add('hidden');
  $('cancelProfileBtn').classList.remove('hidden');
  $('saveProfile').classList.remove('hidden');
};

if($('cancelProfileBtn')) $('cancelProfileBtn').onclick = () => {
  renderProfile();
  $('editProfileBtn').classList.remove('hidden');
  $('cancelProfileBtn').classList.add('hidden');
  $('saveProfile').classList.add('hidden');
};

if($('exportToggleBtn')) $('exportToggleBtn').onclick = () => {
  if($('exportOptionsBox')) $('exportOptionsBox').classList.toggle('hidden');
};

$('saveProfile').onclick=()=>{
  if($('profileUserName'))db.profileName=$('profileUserName').value.trim()||'Gowtham';
  v().name=$('profileName').value.trim()||v().name;
  v().reg=$('profileReg').value.trim().toUpperCase();
  v().petrolMileage=Number($('petrolMileage').value)||0;
  v().batteryCapacity=Number($('batteryCapacity').value)||4;
  v().maxRange=Number($('maxRange').value)||(/punch/i.test(v().name)?450:180);
  v().chargeEfficiency=Math.min(100,Math.max(1,Number($('chargeEfficiency').value)||90));
  persist();
  renderAll();
  alert('Profile updated successfully.');
};

$('exportData').onclick=()=>{
  let a=document.createElement('a'),blob=new Blob([JSON.stringify(db,null,2)],{type:'application/json'});
  a.href=URL.createObjectURL(blob);
  a.download='ridelog-backup.json';
  a.click();
  URL.revokeObjectURL(a.href);
};

$('exportCsv').onclick=()=>{
  let rows=[['Vehicle','Date','Odometer (km)','Battery From (%)','Battery To (%)','Energy (kWh)','Trip Tag','Charge Source','Start Location','End Location','Notes']];
  db.vehicles.forEach(veh=>{
    (veh.rides||[]).forEach(r=>{
      rows.push([
        csvCell(veh.name),
        csvCell(r.date),
        csvCell(r.odo),
        csvCell(r.bFrom),
        csvCell(r.bTo),
        csvCell(r.energy),
        csvCell(r.tag||'City'),
        csvCell(r.chargeSource||'Home Grid'),
        csvCell(r.startLoc||''),
        csvCell(r.endLoc||''),
        csvCell(r.notes||'')
      ]);
    });
  });
  let csvContent = rows.map(e => e.join(',')).join('\n');
  let blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  let a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'ridelog-data.csv';
  a.click();
  URL.revokeObjectURL(a.href);
};


function parseMonthCode(monthStr) {
  if (!monthStr) return '';
  const monthMap = {
    jan: '01', january: '01',
    feb: '02', february: '02',
    mar: '03', march: '03',
    apr: '04', april: '04',
    may: '05',
    jun: '06', june: '06',
    jul: '07', july: '07',
    aug: '08', august: '08',
    sep: '09', sept: '09', september: '09',
    oct: '10', october: '10',
    nov: '11', november: '11',
    dec: '12', december: '12'
  };
  const clean = String(monthStr).trim().toLowerCase();
  if (/^(0?[1-9]|1[0-2])$/.test(clean)) return String(Number(clean)).padStart(2, '0');
  return monthMap[clean] || '';
}

function fallbackDateForMonth(monthStr, yearStr) {
  const yrMatch = String(yearStr || '').match(/\b(20\d{2}|19\d{2})\b/);
  const yr = yrMatch ? yrMatch[1] : (($('statsYear')?.value && /^\d{4}$/.test($('statsYear').value)) ? $('statsYear').value : new Date().getFullYear().toString());
  let mCode = parseMonthCode(monthStr);
  if (!mCode) {
    const selectedMonth = $('statsMonth')?.value || '';
    if (/^\d{4}-\d{2}$/.test(selectedMonth)) {
      mCode = selectedMonth.slice(5, 7);
    } else {
      mCode = new Date().toISOString().slice(5, 7);
    }
  }
  return `${yr}-${mCode}-01`;
}

function detectMonthAndYearFromText(text) {
  const monthRegex = /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b/i;
  const yearRegex = /\b(20\d{2}|19\d{2})\b/;
  const mMatch = String(text || '').match(monthRegex);
  const yMatch = String(text || '').match(yearRegex);
  return {
    month: mMatch ? mMatch[1] : '',
    year: yMatch ? yMatch[1] : ''
  };
}

function parseRideRowsFromPdfText(rawText) {
  const lines = String(rawText || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const docDetected = detectMonthAndYearFromText(lines.slice(0, 15).join(' '));
  let activeMonth = docDetected.month;
  let activeYear = docDetected.year;

  const parsedRides = [];
  const vehicle = v();
  let runningOdo = currentOdo();

  lines.forEach(line => {
    // Skip summary, total, average, header, and footer lines
    if (/\b(total|summary|average|avg|so far|this month|this year|report|page|generated|petrol saved|electricity cost|net savings)\b/i.test(line)) {
      return;
    }

    // Update active month/year if a line is a section/month heading
    const lineMY = detectMonthAndYearFromText(line);
    const hasFullDate = /\b\d{4}-\d{2}-\d{2}\b/.test(line) || /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/.test(line);
    const pctRangeMatch = line.match(/(\d{1,3})\s*%\s*-\s*(\d{1,3})\s*%/);
    const nums = (line.match(/\d+(?:\.\d+)?/g) || []).map(Number);

    if (!hasFullDate && !pctRangeMatch && lineMY.month) {
      activeMonth = lineMY.month;
      if (lineMY.year) activeYear = lineMY.year;
      return;
    }

    // Require either a battery % range or a clear ride row with date + numbers
    if (!pctRangeMatch && (!hasFullDate || nums.length < 2)) {
      return;
    }

    const fullDateMatch = line.match(/\b(\d{4}-\d{2}-\d{2})\b/) || line.match(/\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/);
    let dateVal = '';
    if (fullDateMatch) {
      const rawD = fullDateMatch[1];
      if (/^\d{4}-\d{2}-\d{2}$/.test(rawD)) {
        dateVal = rawD;
      } else {
        const parts = rawD.split(/[/-]/);
        let yr = parts[2];
        if (yr.length === 2) yr = '20' + yr;
        const p0 = Number(parts[0]), p1 = Number(parts[1]);
        const day = p0 > 12 ? p0 : (p1 > 12 ? p1 : p0);
        const month = p0 > 12 ? p1 : (p1 > 12 ? p0 : p1);
        const clampedMonth = Math.min(12, Math.max(1, month || 1));
        const maxDay = new Date(Number(yr) || 2026, clampedMonth, 0).getDate();
        const clampedDay = Math.min(maxDay, Math.max(1, day || 1));
        dateVal = `${yr}-${String(clampedMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
      }
    } else {
      dateVal = fallbackDateForMonth(lineMY.month || activeMonth, lineMY.year || activeYear);
    }

    let bFrom = pctRangeMatch ? Math.min(100, Math.max(0, Number(pctRangeMatch[1]))) : 80;
    let bTo = pctRangeMatch ? Math.min(100, Math.max(0, Number(pctRangeMatch[2]))) : 20;
    const expectedUsed = Math.max(0, bFrom - bTo);

    let dist = 0;
    let odo = 0;
    if (pctRangeMatch) {
      const afterRange = line.slice(line.indexOf(pctRangeMatch[0]) + pctRangeMatch[0].length);
      const afterNums = (afterRange.match(/\d+(?:\.\d+)?/g) || []).map(Number);
      if (afterNums.length >= 3 && Math.abs(afterNums[0] - expectedUsed) <= 1) {
        dist = Number(afterNums[1]) || 0;
        odo = Math.round(Number(afterNums[2]) || 0);
      } else if (afterNums.length >= 2) {
        dist = Number(afterNums[0]) || 0;
        odo = Math.round(Number(afterNums[1]) || 0);
      } else if (afterNums.length === 1) {
        dist = Number(afterNums[0]) || 0;
      }
    } else {
      // Dated row without % range: look for distance and odometer numbers
      const cleanNums = nums.filter(n => n > 0 && n < 500000);
      if (cleanNums.length >= 2) {
        dist = cleanNums[0];
        odo = Math.round(cleanNums[1]);
      } else if (cleanNums.length === 1) {
        dist = cleanNums[0];
      }
    }

    if (dist <= 0 && odo <= 0) return;

    if (odo > 0) {
      if (dist <= 0 && runningOdo > 0 && odo >= runningOdo) {
        dist = odo - runningOdo;
      }
      if (odo > runningOdo) runningOdo = odo;
    } else if (dist > 0) {
      runningOdo = Math.round(runningOdo + dist);
      odo = runningOdo;
    }

    const cap = Number(vehicle.batteryCapacity) || 4;
    const eff = Math.min(100, Math.max(1, Number(vehicle.chargeEfficiency) || 90));
    const energy = Number(((Math.max(0, bFrom - bTo) / 100) * cap) / (eff / 100));

    parsedRides.push({
      id: uid(),
      date: dateVal,
      bFrom,
      bTo,
      odo: odo || runningOdo,
      energy,
      petrolRate: Number(vehicle.petrolRate) || 105,
      electricRate: Number(vehicle.electricRate) || 8.5,
      tag: 'City',
      chargeSource: 'Home Grid',
      startLoc: '',
      endLoc: '',
      notes: `Imported from PDF (${fullDateMatch ? 'dated' : 'month: ' + dateVal.slice(0, 7)})`
    });
  });

  return parsedRides;
}

async function loadPdfJsFallback() {
  if (window.pdfjsLib) return window.pdfjsLib;
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';
    s.onload = resolve;
    s.onerror = () => reject(new Error('Could not load PDF reader library. Check internet connection or allow CDN scripts.'));
    document.head.appendChild(s);
  });
  return window.pdfjsLib;
}

async function extractTextFromPdfFile(file) {
  const pdfjs = window.pdfjsLib || await loadPdfJsFallback();
  try {
    pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  } catch (e) {}

  const arrayBuffer = await file.arrayBuffer();
  let pdfDoc;
  try {
    pdfDoc = await pdfjs.getDocument({ data: arrayBuffer }).promise;
  } catch (workerErr) {
    // Fallback without worker thread if worker script fails to load
    pdfDoc = await pdfjs.getDocument({ data: arrayBuffer, disableWorker: true }).promise;
  }

  let allText = '';
  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const content = await page.getTextContent();
    const lineMap = new Map();
    content.items.forEach(item => {
      if (!item.str || !item.str.trim()) return;
      const y = Math.round((item.transform && item.transform[5]) || 0);
      if (!lineMap.has(y)) lineMap.set(y, []);
      lineMap.get(y).push({ x: (item.transform && item.transform[4]) || 0, str: item.str.trim() });
    });
    const sortedYs = [...lineMap.keys()].sort((a, b) => b - a);
    sortedYs.forEach(y => {
      const rowText = lineMap.get(y).sort((a, b) => a.x - b.x).map(i => i.str).join(' ');
      allText += rowText + '\n';
    });
  }
  return allText;
}

if ($('importPdfBtn') && $('importPdfFile')) {
  $('importPdfBtn').onclick = () => $('importPdfFile').click();
  $('importPdfFile').onchange = async e => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await extractTextFromPdfFile(file);
      if (!text || !text.trim()) {
        alert('No readable text found in this PDF. If it is a scanned/image PDF, export or select text first.');
        return;
      }
      const imported = parseRideRowsFromPdfText(text);
      if (!imported.length) {
        alert('PDF text was read, but no ride log rows matched. Check that the PDF contains ride rows with battery % or distance/odometer.');
      } else if (confirm(`Found ${imported.length} ride log row(s) in "${file.name}". Add them to ${v().name}?`)) {
        v().rides.push(...imported);
        persist();
        renderAll();
        alert(`Added ${imported.length} ride log(s) successfully.`);
      }
    } catch (err) {
      alert('Failed to read PDF: ' + (err && err.message ? err.message : 'Unknown error'));
    } finally {
      e.target.value = '';
    }
  };
}

$('importFile').onchange=async e=>{
  try{
    let x=JSON.parse(await e.target.files[0].text());
    if(!Array.isArray(x.vehicles)||!x.vehicles.length)throw 0;
    if(confirm('Overwrite current local logbook with backup file?')){db=x;selectedRideIds.clear();persist();renderAll()}
  }catch{alert('Invalid backup file.')}
  e.target.value='';
};

function renderAll(){
  db.vehicles.forEach(vehicle=>{
    let cap=Number(vehicle.batteryCapacity)||(/punch/i.test(vehicle.name)?40:4),eff=Math.min(100,Math.max(1,Number(vehicle.chargeEfficiency)||90));
    (vehicle.rides||[]).forEach(r=>{
      let from=Number(r.bFrom)||0,to=Number(r.bTo)||0;
      r.energy=(Math.max(0,from-to)/100*cap)/(eff/100);
      r.odo=Number(r.odo)||0;
      r.electricRate=Number(r.electricRate??vehicle.electricRate)||0;
      r.date=String(r.date||'');
    });
  });
  let x=v();
  $('vehicleSwitch').textContent=x.name+' ▾';
  populateStatsScopes();
  $('petrolRate').value=x.petrolRate;
  $('electricRate').value=x.electricRate;
  resetRide();
  renderHome();
  renderRides();
  renderServices();
  populateStatsYears();
  renderStats();
  renderProfile();
  applyTheme();
  persist();
}

if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
initChargeDate();
renderAll();
