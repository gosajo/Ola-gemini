const $=id=>document.getElementById(id), KEY='ridelog_v2';
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const blankVehicle=(name,reg='')=>({id:uid(),name,reg,petrolRate:105,electricRate:8.5,petrolMileage:40,batteryCapacity:/punch/i.test(name)?40:4,maxRange:/punch/i.test(name)?450:180,chargeEfficiency:90,rides:[],services:[]});
let db=JSON.parse(localStorage.getItem(KEY)||'null');
if(!db)db={ownerName:'Gowtham',ownerPhone:'',vehicles:[blankVehicle('Ola S1 X')],selected:null,theme:'light'};
if(!db.ownerName)db.ownerName='Gowtham';
if(typeof db.ownerPhone!=='string')db.ownerPhone='';
if(!db.vehicles?.length)db.vehicles=[blankVehicle('Ola S1 X')];
db.vehicles.forEach(x=>{if(/punch/i.test(x.name)){if(!x.batteryCapacity||x.batteryCapacity===4)x.batteryCapacity=40;if(!x.maxRange||x.maxRange===180)x.maxRange=450}else{if(!x.maxRange)x.maxRange=180}});
if(!db.selected||!db.vehicles.some(v=>v.id===db.selected))db.selected=db.vehicles[0].id;
let v=()=>db.vehicles.find(x=>x.id===db.selected);
window.db=db;
const persist=()=>{window.db=db;localStorage.setItem(KEY,JSON.stringify(db))};
window.applyCloudDb=nextDb=>{if(!nextDb||!Array.isArray(nextDb.vehicles))return;db=nextDb;if(!db.ownerName)db.ownerName='Gowtham';if(typeof db.ownerPhone!=='string')db.ownerPhone='';window.db=db;if(!db.selected||!db.vehicles.some(x=>x.id===db.selected))db.selected=db.vehicles[0]?.id||null;initChargeDate();renderAll()};
const fmt=n=>'₹'+(Number(n)||0).toFixed(2), val=id=>Number($(id)?.value||0);
const estimatedEnergy=(from,to)=>{let drop=Math.max(0,Number(from)-Number(to));let capacity=Number(v().batteryCapacity)||4;let efficiency=Math.min(100,Math.max(1,Number(v().chargeEfficiency)||90));return (drop/100*capacity)/(efficiency/100)};
const currentOdo=()=>v().rides.length?Math.max(...v().rides.map(r=>Number(r.odo)||0)):0;
const sorted=()=>[...v().rides].sort((a,b)=>a.date.localeCompare(b.date)||Number(a.odo)-Number(b.odo));
const kmRide=(r,i)=>r.odo-(i>0?sorted()[i-1].odo:0);

let selectedRideIds = new Set();

function applyWelcomeName(){
  const name=(db.ownerName||'Gowtham').trim()||'Gowtham';
  if($('welcomeName'))$('welcomeName').textContent=name;
}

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
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>showTab(b.dataset.tab)));

if($('themeToggle'))$('themeToggle').onclick=()=>{db.theme=db.theme==='dark'?'light':'dark';applyTheme();persist()};
function applyTheme(){
  document.documentElement.dataset.theme=db.theme||'light';
  if($('themeToggle'))$('themeToggle').textContent=db.theme==='dark'?'☀':'☾';
}

if($('vehicleSwitch'))$('vehicleSwitch').onclick=()=>{
  let names=db.vehicles.map((x,i)=>`${i+1}. ${x.name} (${x.reg||'no reg'})`).join('\n');
  let pick=prompt('Switch vehicle. Enter number:\n'+names);
  let n=Number(pick)-1;
  if(Number.isInteger(n)&&db.vehicles[n]){
    db.selected=db.vehicles[n].id;
    selectedRideIds.clear();
    persist();
    renderAll();
  }
};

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

function triggerNotifications(){
  let odo=currentOdo(), now=new Date().toISOString().slice(0,10);
  let dueServices=v().services.filter(s=>(s.atOdo&&odo>=s.atOdo)||(s.dueDate&&s.dueDate<=now));
  let last=latestRide();
  let lowBattery = last && Number(last.bTo) <= 20;

  let messages=[];
  if(lowBattery) messages.push(`⚠️ Battery low (${last.bTo}%). Time to charge your vehicle!`);
  dueServices.forEach(s=>messages.push(`🔧 Service due: ${s.name} (${s.atOdo?'At '+s.atOdo+' km':''} ${s.dueDate?'by '+s.dueDate:''})`));

  let listEl = $('smartNotificationsList');
  if(!listEl) return;
  if(messages.length) {
    listEl.innerHTML = messages.map(m=>`<div style="padding:6px 0;border-bottom:1px solid var(--line)">${esc(m)}</div>`).join('');
    if('Notification' in window && Notification.permission === 'granted'){
      messages.forEach(msg=>{
        try { new Notification('RideLog Alert ⚡', { body: msg, icon: 'icon.svg' }); } catch(e){}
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
  applyWelcomeName();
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

  if($('batteryFromText'))$('batteryFromText').textContent=last?bFrom+'%':'—%';
  if($('batteryText'))$('batteryText').textContent=last?battery+'%':'—%';
  if($('batteryRing')){$('batteryRing').style.setProperty('--charged',battery+'%');$('batteryRing').style.setProperty('--total',total+'%')}
  if($('lastChargeDate'))$('lastChargeDate').textContent=last?formatReadableDate(last.date):'—';
  if($('homeOdo'))$('homeOdo').textContent=odo?Math.round(odo).toLocaleString()+' km':'— km';
  if($('homeDistance'))$('homeDistance').textContent=last?lastDist.toFixed(1)+' km':'— km';
  if($('homeEfficiency'))$('homeEfficiency').textContent=avg?avg.toFixed(2)+' km/kWh':'— km/kWh';
  if($('homeCostKm'))$('homeCostKm').textContent=dist?fmt(cost/dist):'—';
  if($('homeUnits'))$('homeUnits').textContent=last?(Number(last.energy)||0).toFixed(2)+' kWh':'— kWh';
  if($('homeCost'))$('homeCost').textContent=last?fmt(getRideCost(last)):'—';
  if($('rideCount'))$('rideCount').textContent=rides.length+' entries';

  let due=v().services.filter(s=>s.atOdo&&odo>=s.atOdo||s.dueDate&&s.dueDate<=new Date().toISOString().slice(0,10));
  if($('nextService'))$('nextService').textContent=due.length?due.map(s=>s.name+' · due').join(' | '):(v().services[0]?.name+' · '+(v().services[0]?.atOdo?Math.max(0,Math.round(v().services[0].atOdo-odo))+' km left':'date reminder'))||'No reminders set.';

  triggerNotifications();
}

function previewCalc(){
  if(!$('currentOdo'))return;
  let prev=Math.round(currentOdo()),now=Math.round(val('currentOdo')),distance=now-prev,energy=estimatedEnergy(val('batteryFrom'),val('batteryTo')),rate=val('electricRate');
  let src=$('chargeSource')?.value||'Home Grid';
  let cRate=(src==='Home Solar'||src==='Office / Free')?0:rate;
  let bFrom=Math.round(val('batteryFrom')),bTo=Math.round(val('batteryTo'));
  if($('energy'))$('energy').value=energy.toFixed(2);
  if($('batteryFromValue'))$('batteryFromValue').textContent=String(bFrom);
  if($('batteryToValue'))$('batteryToValue').textContent=String(bTo);
  if($('currentOdoValue'))$('currentOdoValue').textContent=now.toLocaleString();
  if($('calcDistance'))$('calcDistance').textContent=distance>=0?distance+' km':'Check odometer';
  if($('calcEfficiency'))$('calcEfficiency').textContent=energy>0&&distance>=0?(distance/energy).toFixed(2)+' km/kWh':'—';
  if($('calcCost'))$('calcCost').textContent=fmt(energy*cRate);
  if($('calcCostKm'))$('calcCostKm').textContent=distance>0?fmt(energy*cRate/distance):'—';
}
['currentOdo','batteryFrom','batteryTo','electricRate','chargeSource'].forEach(id=>{if($(id))$(id).addEventListener('input',previewCalc)});

window.stepVal=(id,delta,min,max)=>{
  let el=$(id);if(!el)return;
  let next=Math.min(max,Math.max(min,Math.round(Number(el.value)||0)+delta));
  el.value=next;
  previewCalc();
};

window.stepOdo=delta=>{
  let el=$('currentOdo');if(!el)return;
  let min=Math.round(Number(el.min)||0);
  let max=Math.round(Number(el.max)||min);
  let next=Math.min(max,Math.max(min,Math.round(Number(el.value)||0)+delta));
  el.value=next;
  previewCalc();
};

function configureOdoSlider(value=currentOdo(),editing=false){
  let slider=$('currentOdo');if(!slider)return;
  let base=Math.round(currentOdo()),range=Math.round(Number(v().maxRange)||(/punch/i.test(v().name)?450:180));
  let valNum=Math.round(Number(value)||0);
  slider.min=editing?Math.max(0,valNum-range):base;
  slider.max=Math.max(valNum+range,base+range,range);
  slider.step='1';
  slider.value=valNum;
  if($('odoRangeHint'))$('odoRangeHint').textContent=`Slide from ${Number(slider.min).toLocaleString()} to ${Number(slider.max).toLocaleString()}`;
  previewCalc();
}

const monthNames=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function setChargeDate(iso){
  if(!$('chargeYear'))return;
  let parts=String(iso||new Date().toISOString().slice(0,10)).split('-').map(Number),y=parts[0]||new Date().getFullYear(),m=parts[1]||1,d=parts[2]||1;
  $('chargeYear').value=String(y);
  $('chargeMonth').value=String(m);
  populateChargeDays();
  $('chargeDay').value=String(Math.min(d,new Date(y,m,0).getDate()));
  syncChargeDate();
}

function populateChargeDays(){
  if(!$('chargeDay'))return;
  let y=Number($('chargeYear').value)||new Date().getFullYear(),m=Number($('chargeMonth').value)||1,max=new Date(y,m,0).getDate(),day=$('chargeDay').value||'1';
  $('chargeDay').innerHTML=Array.from({length:max},(_,i)=>`<option value="${i+1}">${String(i+1).padStart(2,'0')}</option>`).join('');
  $('chargeDay').value=String(Math.min(Number(day)||1,max));
}

function syncChargeDate(){
  let y=Number($('chargeYear')?.value),m=Number($('chargeMonth')?.value),d=Number($('chargeDay')?.value);
  if(y&&m&&d&&$('chargeDate'))$('chargeDate').value=`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}

function initChargeDate(){
  if(!$('chargeYear')||!$('chargeMonth'))return;
  let now=new Date(),year=now.getFullYear(),years=new Set(Array.from({length:21},(_,i)=>year-15+i));
  db.vehicles.flatMap(x=>x.rides||[]).forEach(r=>{let y=Number(String(r.date||'').slice(0,4));if(y>=1900)years.add(y)});
  $('chargeYear').innerHTML=[...years].sort((a,b)=>a-b).map(y=>`<option value="${y}">${y}</option>`).join('');
  $('chargeMonth').innerHTML=monthNames.map((m,i)=>`<option value="${i+1}">${m}</option>`).join('');
  setChargeDate(`${year}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`);
  $('chargeDay').onchange=syncChargeDate;
  $('chargeMonth').onchange=()=>{populateChargeDays();syncChargeDate()};
  $('chargeYear').onchange=()=>{populateChargeDays();syncChargeDate()};
}

if($('rideForm'))$('rideForm').onsubmit=e=>{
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
  if(!$('rideForm'))return;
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
if($('rideCancel'))$('rideCancel').onclick=resetRide;

function editRates(){
  let p=prompt('Petrol rate (₹/L)',v().petrolRate);if(p===null)return;
  let e=prompt('Electricity rate (₹/kWh)',v().electricRate);if(e===null)return;
  if(Number(p)<0||Number(e)<0||p===''||e===''){alert('Enter valid non-negative rates.');return}
  v().petrolRate=Number(p);
  v().electricRate=Number(e);
  if($('petrolRate'))$('petrolRate').value=p;
  if($('electricRate'))$('electricRate').value=e;
  persist();
  previewCalc();
}
window.editRates=editRates;

function updateBulkControls(visibleRides){
  let validIds = new Set(v().rides.map(r=>r.id));
  selectedRideIds.forEach(id=>{if(!validIds.has(id))selectedRideIds.delete(id)});
  let bar = $('rideBulkBar');if(!bar)return;
  if(!v().rides.length){
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  let selBtn = $('deleteSelectedRides');
  if(selBtn){
    selBtn.textContent = `Delete Selected (${selectedRideIds.size})`;
    selBtn.disabled = selectedRideIds.size === 0;
    selBtn.style.opacity = selectedRideIds.size === 0 ? '0.5' : '1';
  }
  let allBox = $('selectAllRides');
  if(allBox)allBox.checked = visibleRides.length > 0 && visibleRides.every(r => selectedRideIds.has(r.id));
}

window.toggleRideSelect = (id, checked) => {
  if(checked) selectedRideIds.add(id);
  else selectedRideIds.delete(id);
  let q=($('rideSearch')?.value||'').toLowerCase();
  let visible=[...v().rides].filter(r=>(r.date+' '+r.notes+' '+(r.tag||'')+' '+(r.chargeSource||'')+' '+(r.startLoc||'')+' '+(r.endLoc||'')).toLowerCase().includes(q));
  updateBulkControls(visible);
};

if($('selectAllRides'))$('selectAllRides').onchange = e => {
  let q=($('rideSearch')?.value||'').toLowerCase();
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
  if(!$('rideHistory'))return;
  let q=($('rideSearch')?.value||'').toLowerCase(),chron=sorted(),rs=[...v().rides].sort((a,b)=>b.date.localeCompare(a.date)||b.odo-a.odo).filter(r=>(r.date+' '+r.notes+' '+(r.tag||'')+' '+(r.chargeSource||'')+' '+(r.startLoc||'')+' '+(r.endLoc||'')).toLowerCase().includes(q));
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
if($('rideSearch'))$('rideSearch').oninput=renderRides;

if($('serviceForm'))$('serviceForm').onsubmit=e=>{
  e.preventDefault();
  let s={id:uid(),type:$('serviceType').value,name:$('serviceName').value,atOdo:val('serviceAtOdo'),everyKm:val('serviceEveryKm'),dueDate:$('serviceDueDate').value,everyDays:val('serviceEveryDays'),cost:val('serviceCost')};
  if(!s.atOdo&&!s.dueDate&&!s.everyKm&&!s.everyDays&&!s.cost){alert('Set at least an odometer, date, or cost.');return}
  v().services.push(s);
  persist();
  $('serviceForm').reset();
  renderServices();
  renderHome();
};

function renderServices(){
  if(!$('serviceHistory'))return;
  let odo=currentOdo(),now=new Date().toISOString().slice(0,10);
  let totalMaintCost=v().services.reduce((acc,s)=>acc+(Number(s.cost)||0),0);
  let rides=sorted(),dist=0,powerCost=0;
  rides.forEach((r,i)=>{dist+=Math.max(0,kmRide(r,i));powerCost+=getRideCost(r)});
  let tcoKm=dist? (powerCost+totalMaintCost)/dist : 0;

  if($('totalServiceCost'))$('totalServiceCost').textContent=fmt(totalMaintCost);
  if($('totalTcoKm'))$('totalTcoKm').textContent=dist?fmt(tcoKm):'—';

  let catTotals={};
  v().services.forEach(s=>{
    let t=s.type||'Servicing';
    catTotals[t]=(catTotals[t]||0)+(Number(s.cost)||0);
  });
  let catHtml=Object.keys(catTotals).map(k=>`<b>${esc(k)}:</b> ${fmt(catTotals[k])}`).join(' · ');
  if($('expenseCategoryBreakdown'))$('expenseCategoryBreakdown').innerHTML=catHtml? `Category breakdown: ${catHtml}` : 'No categorized expenses yet.';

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
function statsVehicles(){let scope=$('statsScope')?.value;return scope==='all'?db.vehicles:db.vehicles.filter(x=>x.id===scope)}

function populateStatsScopes(){
  let select=$('statsScope');if(!select)return;
  let current=select.value,opts=db.vehicles.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');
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
  if(!$('longTermSavingsResults'))return;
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

['calcPetrolPrice','calcPetrolMileage','calcProjectedKm','calcPowerTariff'].forEach(id=>{if($(id))$(id).addEventListener('input',renderLongTermSavings)});

function renderStats(){
  if(!$('statMonth'))return;
  let m=$('statsMonth')?.value||new Date().toISOString().slice(0,7),year=$('statsYear')?.value||m.slice(0,4),vehicles=statsVehicles();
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

  let vRows=vehicleRideRows(v());
  let validRides=vRows.filter(x=>(Number(x.r.bFrom)-Number(x.r.bTo))>=10 && x.dist>0 && x.energy>0);
  if(validRides.length>=1){
    let avgEff = yr.eff > 0 ? yr.eff : (month.eff > 0 ? month.eff : 35);
    let packCap = Number(v().batteryCapacity) || 4;
    let estimatedRealRange = avgEff * packCap;
    let expectedMax = Number(v().maxRange) || 180;
    let healthPct = Math.min(100, Math.round((estimatedRealRange / expectedMax) * 100));
    $('batteryHealthStatus').textContent = `${healthPct}% Nominal Health`;
    $('batteryRealizedRange').textContent = `${Math.round(estimatedRealRange)} km / charge`;
  } else {
    $('batteryHealthStatus').textContent = 'Healthy (100%)';
    $('batteryRealizedRange').textContent = `${v().maxRange||180} km est.`;
  }

  if(vRows.length>=2){
    let cur=vRows[vRows.length-1], prev=vRows[vRows.length-2];
    let diffDist=cur.dist-prev.dist;
    let signD=diffDist>=0?'+':'';
    $('batteryPrevCompare').textContent=`${cur.dist.toFixed(1)} vs ${prev.dist.toFixed(1)} km (${signD}${diffDist.toFixed(1)})`;
    if(cur.eff>0 && prev.eff>0){
      let diffEff=cur.eff-prev.eff;
      let signE=diffEff>=0?'+':'';
      $('batteryEffDelta').textContent=`${signE}${diffEff.toFixed(2)} km/kWh (${prev.eff.toFixed(2)} → ${cur.eff.toFixed(2)})`;
    } else {
      $('batteryEffDelta').textContent='—';
    }
  } else if(vRows.length===1){
    $('batteryPrevCompare').textContent=`${vRows[0].dist.toFixed(1)} km (1st ride)`;
    $('batteryEffDelta').textContent=vRows[0].eff>0?`${vRows[0].eff.toFixed(2)} km/kWh`:'—';
  } else {
    $('batteryPrevCompare').textContent='—';
    $('batteryEffDelta').textContent='—';
  }

  renderLongTermSavings();

  let tags=['City','Highway','Mixed','Eco'];
  let tagHtml=tags.map(t=>{
    let tagRows=aggregateFor(vehicles,x=>x.year===year && x.tag===t);
    return `<div class="metric"><small>${esc(t)} Category</small><strong>${tagRows.dist.toFixed(1)} km · ${fmtEfficiency(tagRows.eff)}</strong></div>`;
  }).join('');
  if($('categoryBreakdown'))$('categoryBreakdown').innerHTML=`<div class="grid">${tagHtml}</div>`;

  let monthAgg=Array.from({length:12},(_,i)=>{
    let key=year+'-'+String(i+1).padStart(2,'0');
    return {key,...aggregateFor(vehicles,x=>x.month===key)};
  }),maxDist=Math.max(1,...monthAgg.map(x=>x.dist));

  const palettes=['pal-emerald','pal-teal','pal-amber'];
  if($('monthBars'))$('monthBars').innerHTML=`<div class="month-circle-grid">${monthAgg.map((x,idx)=>{
    let mLabel=new Date(x.key+'-01T00:00:00').toLocaleString('en-IN',{month:'short'});
    let pct=x.dist>0?Math.max(8,Math.min(100,Math.round(x.dist/maxDist*100))):0;
    let pal=palettes[idx%palettes.length];
    let effTxt=x.eff>0?`${x.eff.toFixed(1)} km/kWh`:'0 km/kWh';
    return `<div class="month-orb ${pal}">
      <div class="month-orb-top">${x.energy.toFixed(1)} kWh</div>
      <div class="month-circle" style="--pct:${pct}%"><span>${mLabel}<br>${Math.round(x.dist)} km</span></div>
      <div class="month-orb-bot">${effTxt}</div>
    </div>`;
  }).join('')}</div>`;

  let monthHighlights=monthAgg.filter(x=>x.energy>0&&x.dist>0).map(x=>({...x,eff:x.dist/x.energy})).sort((a,b)=>b.eff-a.eff);
  if($('efficiencyHighlights'))$('efficiencyHighlights').innerHTML=monthHighlights.length?`<div class="grid">
    <div class="metric"><small>Best Efficiency Month</small><strong>${new Date(monthHighlights[0].key+'-01T00:00:00').toLocaleString('en-IN',{month:'short'})} · ${monthHighlights[0].eff.toFixed(2)}</strong></div>
    <div class="metric"><small>Lowest Efficiency Month</small><strong>${new Date(monthHighlights[monthHighlights.length-1].key+'-01T00:00:00').toLocaleString('en-IN',{month:'short'})} · ${monthHighlights[monthHighlights.length-1].eff.toFixed(2)}</strong></div>
  </div>`:'No efficiency highlights yet.';

  let breakdown=vehicles.length>1?vehicles.map(vehicle=>{
    let a=aggregateFor([vehicle],x=>x.year===year);
    return `<tr><td>${esc(vehicle.name)}</td><td>${a.dist.toFixed(1)} km</td><td>${a.energy.toFixed(2)} kWh</td><td>${fmt(a.cost)}</td><td>${fmtEfficiency(a.eff)}</td><td>${fmt(a.saved)}</td></tr>`;
  }).join(''):'';
  if($('vehicleBreakdown'))$('vehicleBreakdown').innerHTML=vehicles.length>1?`<h3>Vehicle Yearly Breakdown</h3><div style="overflow-x:auto"><table><thead><tr><th>Vehicle</th><th>Distance</th><th>Energy</th><th>EV Cost</th><th>Efficiency</th><th>Savings</th></tr></thead><tbody>${breakdown}</tbody></table></div>`:'';
}

function populateStatsYears(){
  if(!$('statsYear'))return;
  let years=new Set(db.vehicles.flatMap(x=>(x.rides||[]).map(r=>String(r.date||'').slice(0,4))).filter(x=>/^\d{4}$/.test(x)));
  years.add(new Date().getFullYear().toString());
  let current=$('statsYear').value||new Date().getFullYear().toString();
  $('statsYear').innerHTML=[...years].sort().reverse().map(y=>`<option value="${y}">${y}</option>`).join('');
  $('statsYear').value=years.has(current)?current:new Date().getFullYear().toString();
}

populateStatsScopes();
if($('statsMonth'))$('statsMonth').value=new Date().toISOString().slice(0,7);
if($('statsMonth'))$('statsMonth').onchange=()=>{let y=$('statsMonth').value.slice(0,4);if($('statsYear'))$('statsYear').value=y;renderStats()};
if($('statsYear'))$('statsYear').onchange=renderStats;
if($('statsScope'))$('statsScope').onchange=renderStats;

function buildStatsPdf(period){
  let vehicles=statsVehicles(),m=$('statsMonth')?.value,year=$('statsYear')?.value;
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
    <script>window.onload=()=>window.print()<\/script>
  </body></html>`);
  w.document.close();
}
if($('makePdf'))$('makePdf').onclick=()=>buildStatsPdf('month');
if($('makeYearPdf'))$('makeYearPdf').onclick=()=>buildStatsPdf('year');

if($('toggleProfileEditBtn'))$('toggleProfileEditBtn').onclick=()=>{
  const form=$('profileEditForm');if(!form)return;
  const isHidden=form.classList.toggle('hidden');
  $('toggleProfileEditBtn').textContent=isHidden?'Edit':'Close';
};

if($('exportToggleBtn'))$('exportToggleBtn').onclick=()=>{
  if($('exportOptionsBox'))$('exportOptionsBox').classList.toggle('hidden');
};

function renderProfile(){
  applyWelcomeName();
  if($('vehicleList'))$('vehicleList').innerHTML=db.vehicles.map(x=>`<div class="entry toolbar"><div><b>${esc(x.name)}</b><div class="muted">${esc(x.reg||'No reg')} · ${x.rides.length} rides</div></div><button class="btn" onclick="selectVehicle('${x.id}')">${x.id===db.selected?'Selected':'Switch'}</button></div>`).join('');
  const cap=v().batteryCapacity||4;
  const rng=v().maxRange||(/punch/i.test(v().name)?450:180);
  const mil=v().petrolMileage||40;
  const eff=v().chargeEfficiency||90;

  if($('sumOwnerName'))$('sumOwnerName').textContent=db.ownerName||'Gowtham';
  if($('sumOwnerPhone'))$('sumOwnerPhone').textContent=db.ownerPhone||'—';
  if($('sumPackRange'))$('sumPackRange').textContent=`${cap} kWh · ${rng} km`;
  if($('sumMileageEff'))$('sumMileageEff').textContent=`${mil} km/L · ${eff}%`;

  if($('ownerName'))$('ownerName').value=db.ownerName||'Gowtham';
  if($('ownerPhone'))$('ownerPhone').value=db.ownerPhone||'';
  if($('profileName'))$('profileName').value=v().name;
  if($('profileReg'))$('profileReg').value=v().reg;
  if($('petrolMileage'))$('petrolMileage').value=mil;
  if($('batteryCapacity'))$('batteryCapacity').value=cap;
  if($('maxRange'))$('maxRange').value=rng;
  if($('chargeEfficiency'))$('chargeEfficiency').value=eff;
}

window.selectVehicle=id=>{db.selected=id;selectedRideIds.clear();persist();renderAll();showTab('home')};
if($('vehicleForm'))$('vehicleForm').onsubmit=e=>{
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

if($('saveProfile'))$('saveProfile').onclick=()=>{
  db.ownerName=($('ownerName')?.value||'').trim()||'Gowtham';
  db.ownerPhone=($('ownerPhone')?.value||'').trim();
  v().name=($('profileName')?.value||'').trim()||v().name;
  v().reg=($('profileReg')?.value||'').trim().toUpperCase();
  v().petrolMileage=Number($('petrolMileage')?.value)||0;
  v().batteryCapacity=Number($('batteryCapacity')?.value)||4;
  v().maxRange=Number($('maxRange')?.value)||(/punch/i.test(v().name)?450:180);
  v().chargeEfficiency=Math.min(100,Math.max(1,Number($('chargeEfficiency')?.value)||90));
  persist();
  if($('profileEditForm'))$('profileEditForm').classList.add('hidden');
  if($('toggleProfileEditBtn'))$('toggleProfileEditBtn').textContent='Edit';
  renderAll();
  alert('Profile updated successfully.');
};

if($('exportData'))$('exportData').onclick=()=>{
  let a=document.createElement('a'),blob=new Blob([JSON.stringify(db,null,2)],{type:'application/json'});
  a.href=URL.createObjectURL(blob);
  a.download='ridelog-backup.json';
  a.click();
  URL.revokeObjectURL(a.href);
};

if($('exportCsv'))$('exportCsv').onclick=()=>{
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

if($('importFile'))$('importFile').onchange=async e=>{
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
  if($('vehicleSwitch'))$('vehicleSwitch').textContent=x.name+' ▾';
  populateStatsScopes();
  if($('petrolRate'))$('petrolRate').value=x.petrolRate;
  if($('electricRate'))$('electricRate').value=x.electricRate;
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
