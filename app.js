const $=id=>document.getElementById(id), KEY='ridelog_v2';
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const isPunchName=name=>/punch/i.test(String(name||''));
const blankVehicle=(name,reg='')=>({
  id:uid(),
  name,
  reg,
  petrolRate:105,
  electricRate:8.5,
  petrolMileage:isPunchName(name)?17:40,
  batteryCapacity:isPunchName(name)?40:4,
  maxRange:isPunchName(name)?400:160,
  chargeEfficiency:98,
  rides:[],
  services:[]
});

function createDefaultVehicles(){
  return [
    blankVehicle('Ola S1 X'),
    blankVehicle('Tata Punch EV')
  ];
}

let db=JSON.parse(localStorage.getItem(KEY)||'null');
if(!db)db={vehicles:createDefaultVehicles(),selected:null,theme:'light'};
if(!db.vehicles?.length)db.vehicles=createDefaultVehicles();
db.vehicles.forEach(x=>{
  if(!Array.isArray(x.rides))x.rides=[];
  if(!Array.isArray(x.services))x.services=[];
  if(/punch/i.test(x.name)){
    if(!x.batteryCapacity||x.batteryCapacity===4)x.batteryCapacity=40;
    if(!x.maxRange||x.maxRange===180||x.maxRange===450)x.maxRange=400;
    if(x.petrolMileage===40||!x.petrolMileage)x.petrolMileage=17;
  }else{
    if(!x.maxRange||x.maxRange===180)x.maxRange=160;
  }
  if(!x.petrolRate&&x.petrolRate!==0)x.petrolRate=105;
  if(!x.electricRate&&x.electricRate!==0)x.electricRate=8.5;
  if(!x.petrolMileage&&x.petrolMileage!==0)x.petrolMileage=40;
  if(!x.chargeEfficiency)x.chargeEfficiency=98;
});
if(!db.selected||!db.vehicles.some(v=>v.id===db.selected))db.selected=db.vehicles[0].id;

let v=()=>db.vehicles.find(x=>x.id===db.selected)||db.vehicles[0];
const persist=()=>localStorage.setItem(KEY,JSON.stringify(db));
const fmt=n=>'₹'+(Number(n)||0).toFixed(2);
const val=id=>Number($(id)?.value||0);

function calcEnergyForParams(from,to,capacity,efficiency){
  let drop=Math.max(0,Number(from)-Number(to));
  let cap=Number(capacity)>0?Number(capacity):4;
  let eff=Math.min(100,Math.max(1,Number(efficiency)||90));
  return (drop/100*cap)/(eff/100);
}

const estimatedEnergy=(from,to,veh=v())=>calcEnergyForParams(from,to,veh.batteryCapacity,veh.chargeEfficiency);

function sortedRides(veh=v()){
  return [...(veh.rides||[])].sort((a,b)=>{
    let dc=String(a.date||'').localeCompare(String(b.date||''));
    if(dc!==0)return dc;
    let oc=(Number(a.odo)||0)-(Number(b.odo)||0);
    if(oc!==0)return oc;
    return String(a.id||'').localeCompare(String(b.id||''));
  });
}

function currentOdo(veh=v()){
  let rs=veh.rides||[];
  return rs.length?Math.max(...rs.map(r=>Number(r.odo)||0)):0;
}

function kmRide(r,i,list=sortedRides()){
  if(i<=0)return Math.max(0,Number(r.odo)||0);
  let prevOdo=Number(list[i-1].odo)||0;
  return Math.max(0,(Number(r.odo)||0)-prevOdo);
}

let lastNotifiedKey='';
let selectedRideIds=new Set();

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

$('themeToggle').onclick=()=>{
  db.theme=db.theme==='dark'?'light':'dark';
  applyTheme();
  persist();
};
function applyTheme(){
  document.documentElement.dataset.theme=db.theme||'light';
  $('themeToggle').textContent=db.theme==='dark'?'☀':'☾';
}

function openVehiclePicker(){
  let existing=document.getElementById('vehiclePickerPopover');
  if(existing){existing.remove();return;}
  let btn=$('vehicleSwitch');
  let pop=document.createElement('div');
  pop.id='vehiclePickerPopover';
  pop.style.cssText='position:fixed;top:56px;right:14px;z-index:999;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:8px;min-width:220px;box-shadow:0 10px 28px rgba(0,0,0,.18)';
  pop.innerHTML=db.vehicles.map(x=>{
    let active=x.id===db.selected;
    return `<button type="button" data-pick-veh="${x.id}" style="display:flex;justify-content:space-between;align-items:center;width:100%;text-align:left;padding:9px 11px;border:0;border-radius:8px;background:${active?'var(--soft)':'transparent'};color:var(--ink);cursor:pointer;font-size:13px;font-weight:${active?'600':'400'}"><span>${esc(x.name)}<div style="font-size:11px;color:var(--muted)">Max range: ${Number(x.maxRange)||(isPunchName(x.name)?400:160)} km</div></span><span>${active?'✓':''}</span></button>`;
  }).join('');
  pop.querySelectorAll('[data-pick-veh]').forEach(b=>{
    b.onclick=()=>{
      let id=b.dataset.pickVeh;
      pop.remove();
      window.selectVehicle(id,false);
    };
  });
  document.body.appendChild(pop);
  setTimeout(()=>{
    const onDocClick=ev=>{
      if(!pop.contains(ev.target)&&ev.target!==btn){
        pop.remove();
        document.removeEventListener('click',onDocClick);
      }
    };
    document.addEventListener('click',onDocClick);
  },0);
}
if($('vehicleSwitch'))$('vehicleSwitch').onclick=openVehiclePicker;

function latestRide(veh=v()){
  return [...(veh.rides||[])].sort((a,b)=>{
    let dc=String(b.date||'').localeCompare(String(a.date||''));
    if(dc!==0)return dc;
    let oc=(Number(b.odo)||0)-(Number(a.odo)||0);
    if(oc!==0)return oc;
    return String(b.id||'').localeCompare(String(a.id||''));
  })[0];
}

function getRideEnergy(r,veh=v()){
  if(r.energy!==undefined&&r.energy!==null&&r.energy!==''&&!Number.isNaN(Number(r.energy))){
    return Math.max(0,Number(r.energy));
  }
  return calcEnergyForParams(r.bFrom,r.bTo,r.batteryCapacity??veh.batteryCapacity,r.chargeEfficiency??veh.chargeEfficiency);
}

function getRideCost(r,veh=v()){
  let energy=getRideEnergy(r,veh);
  if(r.chargeSource==='Home Solar'||r.chargeSource==='Office / Free')return 0;
  let rate=Number(r.electricRate!==undefined&&r.electricRate!==null&&r.electricRate!==''?r.electricRate:veh.electricRate)||0;
  return energy*rate;
}

function getRidePetrolEquivalentCost(r,dist,veh=v()){
  let mileage=Number(r.petrolMileage!==undefined&&r.petrolMileage!==null&&r.petrolMileage!==''?r.petrolMileage:veh.petrolMileage)||0;
  let pRate=Number(r.petrolRate!==undefined&&r.petrolRate!==null&&r.petrolRate!==''?r.petrolRate:veh.petrolRate)||0;
  if(mileage<=0||pRate<=0||dist<=0)return 0;
  return (dist/mileage)*pRate;
}

function requestNotificationPermission(){
  if(!('Notification' in window)){alert('Browser does not support notifications.');return}
  Notification.requestPermission().then(p=>{
    if(p==='granted'){
      alert('Smart Push Notifications Enabled! 🔔');
      lastNotifiedKey='';
      triggerNotifications();
    }else alert('Permission not granted.');
  });
}
window.requestNotificationPermission=requestNotificationPermission;

function triggerNotifications(){
  let veh=v();
  let odo=currentOdo(veh),now=new Date().toISOString().slice(0,10);
  let dueServices=(veh.services||[]).filter(s=>(s.atOdo&&odo>=s.atOdo)||(s.dueDate&&s.dueDate<=now));
  let last=latestRide(veh);
  let lowBattery=last&&Number(last.bTo)<=20;

  let messages=[];
  if(lowBattery)messages.push(`⚠️ Battery low (${last.bTo}%). Time to charge your vehicle!`);
  dueServices.forEach(s=>messages.push(`🔧 Service due: ${s.name} (${s.atOdo?'At '+s.atOdo+' km':''} ${s.dueDate?'by '+s.dueDate:''})`));

  let listEl=$('smartNotificationsList');
  if(messages.length){
    listEl.innerHTML=messages.map(m=>`<div style="padding:6px 0;border-bottom:1px solid var(--line)">${esc(m)}</div>`).join('');
    let notifyKey=`${veh.id}|${now}|${messages.join('||')}`;
    if('Notification' in window&&Notification.permission==='granted'&&notifyKey!==lastNotifiedKey){
      lastNotifiedKey=notifyKey;
      messages.forEach(msg=>{
        try{new Notification('RideLog Alert ⚡',{body:msg,icon:'icon.svg'})}catch(e){}
      });
    }
  }else{
    lastNotifiedKey='';
    listEl.innerHTML='All clear! Battery level and service schedules are up to date. 👍';
  }
}

function renderHome(){
  let veh=v();
  let rides=sortedRides(veh),last=latestRide(veh),odo=currentOdo(veh),dist=0,units=0,cost=0;
  rides.forEach((r,i)=>{
    let d=kmRide(r,i,rides),energy=getRideEnergy(r,veh);
    dist+=d;
    units+=energy;
    cost+=getRideCost(r,veh);
  });
  let avg=units?dist/units:0;
  let lastIndex=last?rides.findIndex(r=>r.id===last.id):-1;
  let lastDist=last&&lastIndex>=0?kmRide(last,lastIndex,rides):0;
  let battery=last?Math.max(0,Math.min(100,Math.round(Number(last.bTo)||0))):0;
  let used=last?Math.max(0,Math.min(100-battery,(Number(last.bFrom)||0)-(Number(last.bTo)||0))):0;
  let total=battery+used;

  $('batteryText').textContent=last?battery+'%':'—%';
  $('batteryRing').style.setProperty('--charged',battery+'%');
  $('batteryRing').style.setProperty('--total',total+'%');
  $('lastChargeDate').textContent=last?'L.C. · '+last.date:'L.C. —';
  $('homeOdo').textContent=odo?Math.round(odo).toLocaleString()+' km':'— km';
  $('homeDistance').textContent=last?lastDist.toFixed(1)+' km':'— km';
  $('homeEfficiency').textContent=avg?avg.toFixed(2)+' km/kWh':'— km/kWh';
  $('homeCostKm').textContent=dist?fmt(cost/dist):'—';
  $('homeUnits').textContent=last?getRideEnergy(last,veh).toFixed(2)+' kWh':'— kWh';
  $('homeCost').textContent=last?fmt(getRideCost(last,veh)):'—';
  $('rideCount').textContent=rides.length+' entries';

  let due=(veh.services||[]).filter(s=>(s.atOdo&&odo>=s.atOdo)||(s.dueDate&&s.dueDate<=new Date().toISOString().slice(0,10)));
  $('nextService').textContent=due.length?due.map(s=>s.name+' · due').join(' | '):(veh.services[0]?.name+' · '+(veh.services[0]?.atOdo?Math.max(0,Math.round(veh.services[0].atOdo-odo))+' km left':'date reminder'))||'No reminders set.';

  triggerNotifications();
}

function previewCalc(){
  let veh=v();
  let prev=Math.round(currentOdo(veh)),now=Math.round(val('currentOdo')),distance=now-prev;
  let energy=estimatedEnergy(val('batteryFrom'),val('batteryTo'),veh);
  let rate=val('electricRate');
  let pRate=val('petrolRate');
  let mileage=Number(veh.petrolMileage)||40;
  let src=$('chargeSource').value;
  let cRate=(src==='Home Solar'||src==='Office / Free')?0:rate;
  let bFrom=Math.round(val('batteryFrom')),bTo=Math.round(val('batteryTo'));
  $('energy').value=energy.toFixed(2);
  $('batteryFromValue').textContent=String(bFrom);
  $('batteryToValue').textContent=String(bTo);
  $('currentOdoValue').textContent=now.toLocaleString();
  $('calcDistance').textContent=distance>=0?distance+' km':'Check odometer';
  $('calcEfficiency').textContent=energy>0&&distance>=0?(distance/energy).toFixed(2)+' km/kWh':'—';
  let evCost=energy*cRate;
  let fuelEquiv=distance>0&&mileage>0?(distance/mileage)*pRate:0;
  let estSaved=Math.max(0,fuelEquiv-evCost);
  $('calcCost').textContent=fmt(evCost);
  $('calcCostKm').textContent=distance>0?`${fmt(evCost/distance)} (Saved ${fmt(estSaved)})`:'—';
}
['currentOdo','batteryFrom','batteryTo','electricRate','petrolRate','chargeSource'].forEach(id=>$(id).addEventListener('input',previewCalc));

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
  let veh=v();
  let slider=$('currentOdo'),base=Math.round(currentOdo(veh)),range=Math.round(Number(veh.maxRange)||0)||(isPunchName(veh.name)?400:160);
  let valNum=Math.round(Number(value)||0);
  slider.min=editing?0:base;
  slider.max=base+range;
  slider.step='1';
  slider.value=Math.min(Number(slider.max),Math.max(Number(slider.min),valNum));
  $('odoRangeHint').textContent=`Slide from ${Number(slider.min).toLocaleString()} to ${Number(slider.max).toLocaleString()} km (+${range} km max/charge)`;
  previewCalc();
}

const monthNames=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function setChargeDate(iso){
  let parts=String(iso||new Date().toISOString().slice(0,10)).split('-').map(Number);
  let y=parts[0]||new Date().getFullYear(),m=parts[1]||1,d=parts[2]||1;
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
  $('chargeDay').onchange=syncChargeDate;
  $('chargeMonth').onchange=()=>{populateChargeDays();syncChargeDate()};
  $('chargeYear').onchange=()=>{populateChargeDays();syncChargeDate()};
}

$('rideForm').onsubmit=e=>{
  e.preventDefault();
  let veh=v();
  let oldId=$('rideId').value;
  let odo=Math.round(val('currentOdo'));
  let bFrom=Math.round(val('batteryFrom')),bTo=Math.round(val('batteryTo'));
  let pRate=val('petrolRate');
  let eRate=val('electricRate');
  let cap=Number(veh.batteryCapacity)||4;
  let eff=Number(veh.chargeEfficiency)||90;
  let mileage=Number(veh.petrolMileage)||40;
  let energy=calcEnergyForParams(bFrom,bTo,cap,eff);

  let r={
    id:oldId||uid(),
    date:$('chargeDate').value,
    bFrom,
    bTo,
    odo,
    energy,
    petrolRate:pRate,
    electricRate:eRate,
    petrolMileage:mileage,
    batteryCapacity:cap,
    chargeEfficiency:eff,
    tag:$('rideTag').value,
    chargeSource:$('chargeSource').value,
    startLoc:$('rideStartLoc').value.trim(),
    endLoc:$('rideEndLoc').value.trim(),
    notes:$('rideNotes').value
  };
  if(r.bFrom>100||r.bTo>100||r.bFrom<0||r.bTo<0||r.energy<0){alert('Check battery percentage and energy values.');return}

  let chronExisting=sortedRides(veh).filter(x=>x.id!==oldId);
  let lastExisting=chronExisting[chronExisting.length-1];
  if(lastExisting){
    let prevDate=String(lastExisting.date||'');
    let prevOdo=Number(lastExisting.odo)||0;
    if(r.date && prevDate && r.date < prevDate){
      let okDate=confirm(`Reminder: Selected date (${r.date}) is earlier than the previous entry date (${prevDate}). Continue saving?`);
      if(!okDate)return;
    }
    if(r.odo < prevOdo){
      let okOdo=confirm(`Warning: Entered odometer (${r.odo} km) is less than the previous entry odometer (${prevOdo} km). Continue saving?`);
      if(!okOdo)return;
    }
  }

  let ix=veh.rides.findIndex(x=>x.id===r.id);
  if(ix>=0)veh.rides[ix]=r;else veh.rides.push(r);

  // Update this vehicle's default rates for future entries without altering saved past entries
  veh.petrolRate=pRate;
  veh.electricRate=eRate;

  persist();
  resetRide();
  renderAll();
  showTab('home');
};

function resetRide(){
  let veh=v();
  $('rideForm').reset();
  $('rideId').value='';
  $('rideFormTitle').textContent='Log ride / charge';
  $('rideSave').textContent='Save Ride';
  $('rideCancel').classList.add('hidden');
  setChargeDate(new Date().toISOString().slice(0,10));
  $('petrolRate').value=veh.petrolRate;
  $('electricRate').value=veh.electricRate;
  $('rideTag').value='City';
  $('chargeSource').value='Home Grid';
  $('rideStartLoc').value='';
  $('rideEndLoc').value='';
  configureOdoSlider(currentOdo(veh),false);
  previewCalc();
}
$('rideCancel').onclick=resetRide;

function editRates(){
  let veh=v();
  let p=prompt('Petrol rate (₹/L) for '+veh.name,veh.petrolRate);if(p===null)return;
  let e=prompt('Electricity rate (₹/kWh) for '+veh.name,veh.electricRate);if(e===null)return;
  if(Number(p)<0||Number(e)<0||p===''||e===''){alert('Enter valid non-negative rates.');return}
  veh.petrolRate=Number(p);
  veh.electricRate=Number(e);
  $('petrolRate').value=p;
  $('electricRate').value=e;
  persist();
  previewCalc();
}
window.editRates=editRates;

function updateBulkRideControls(visibleIds){
  let countEl=$('selectedRideCount');
  let delBtn=$('deleteSelectedRides');
  let selectAllBox=$('selectAllRides');
  if(!countEl||!delBtn||!selectAllBox)return;
  let selectedInView=visibleIds.filter(id=>selectedRideIds.has(id)).length;
  countEl.textContent=`${selectedRideIds.size} selected`;
  delBtn.disabled=selectedRideIds.size===0;
  selectAllBox.checked=visibleIds.length>0&&selectedInView===visibleIds.length;
  selectAllBox.indeterminate=selectedInView>0&&selectedInView<visibleIds.length;
}

function renderRides(){
  let veh=v();
  let q=($('rideSearch')?.value||'').toLowerCase();
  let chron=sortedRides(veh);
  let rs=[...chron].reverse().filter(r=>(r.date+' '+r.notes+' '+(r.tag||'')+' '+(r.chargeSource||'')+' '+(r.startLoc||'')+' '+(r.endLoc||'')).toLowerCase().includes(q));

  let validSet=new Set((veh.rides||[]).map(x=>x.id));
  [...selectedRideIds].forEach(id=>{if(!validSet.has(id))selectedRideIds.delete(id)});

  let visibleIds=rs.map(r=>r.id);
  updateBulkRideControls(visibleIds);

  $('rideHistory').innerHTML=rs.length?rs.map(r=>{
    let ix=chron.findIndex(x=>x.id===r.id);
    let d=ix>=0?kmRide(r,ix,chron):0;
    let energy=getRideEnergy(r,veh);
    let cost=getRideCost(r,veh);
    let checked=selectedRideIds.has(r.id)?'checked':'';
    let rPRate=r.petrolRate??veh.petrolRate;
    let rERate=r.electricRate??veh.electricRate;
    return `<div class="entry">
      <div class="history-head">
        <label class="ride-check-wrap" style="margin:0;display:flex;align-items:flex-start;gap:10px;cursor:pointer;text-transform:none;letter-spacing:0;color:var(--ink);font-size:14px;font-weight:400;flex:1">
          <input type="checkbox" class="ride-select-cb" data-ride-id="${esc(r.id)}" ${checked} style="width:18px;height:18px;margin-top:2px;flex:0 0 18px;accent-color:var(--accent)">
          <div>
            <b>${esc(r.date)} · ${Math.round(d)} km</b>
            <div class="muted" style="font-size:12px;margin-top:2px">Odo ${Math.round(Number(r.odo)||0).toLocaleString()} km · ${energy.toFixed(2)} kWh · ${fmt(cost)} · Rates ₹${rERate}/kWh | ₹${rPRate}/L</div>
            <div style="margin-top:4px">
              <span class="pill tag">${esc(r.tag||'City')}</span>
              <span class="pill tag">${esc(r.chargeSource||'Home Grid')}</span>
            </div>
          </div>
        </label>
        <button type="button" class="history-toggle" aria-label="Show details" aria-expanded="false" onclick="toggleRideDetails('${r.id}',this)">⌄</button>
      </div>
      <div class="history-detail hidden" id="rideDetail_${r.id}">
        <div class="muted">Battery ${Math.round(Number(r.bFrom)||0)}% → ${Math.round(Number(r.bTo)||0)}% · Efficiency ${(energy?d/energy:0).toFixed(2)} km/kWh · Cost/km ${d?fmt(cost/d):'—'}</div>
        <div class="muted">${esc(r.notes||'')}</div>
        <div class="actions">
          <button type="button" class="icon-action" title="Edit" aria-label="Edit" onclick="editRide('${r.id}')">✎</button>
          <button type="button" class="icon-action" title="Delete" aria-label="Delete" onclick="deleteRide('${r.id}')">⌫</button>
        </div>
      </div>
    </div>`;
  }).join(''):'No matching rides.';

  document.querySelectorAll('.ride-select-cb').forEach(cb=>{
    cb.onchange=()=>{
      let id=cb.dataset.rideId;
      if(cb.checked)selectedRideIds.add(id);
      else selectedRideIds.delete(id);
      updateBulkRideControls(visibleIds);
    };
  });
}

if($('selectAllRides')){
  $('selectAllRides').onchange=e=>{
    let q=($('rideSearch')?.value||'').toLowerCase();
    let rs=sortedRides(v()).filter(r=>(r.date+' '+r.notes+' '+(r.tag||'')+' '+(r.chargeSource||'')+' '+(r.startLoc||'')+' '+(r.endLoc||'')).toLowerCase().includes(q));
    if(e.target.checked){
      rs.forEach(r=>selectedRideIds.add(r.id));
    }else{
      rs.forEach(r=>selectedRideIds.delete(r.id));
    }
    renderRides();
  };
}

if($('deleteSelectedRides')){
  $('deleteSelectedRides').onclick=()=>{
    if(!selectedRideIds.size)return;
    if(confirm(`Delete ${selectedRideIds.size} selected ride record(s)?`)){
      let veh=v();
      veh.rides=(veh.rides||[]).filter(r=>!selectedRideIds.has(r.id));
      selectedRideIds.clear();
      persist();
      renderAll();
    }
  };
}

if($('deleteAllRides')){
  $('deleteAllRides').onclick=()=>{
    let veh=v();
    if(!veh.rides?.length){alert('No rides to delete for '+veh.name+'.');return}
    if(confirm(`Delete ALL ${veh.rides.length} ride records for ${veh.name}? This cannot be undone.`)){
      veh.rides=[];
      selectedRideIds.clear();
      persist();
      renderAll();
    }
  };
}

window.toggleRideDetails=(id,btn)=>{
  let el=$('rideDetail_'+id);
  if(!el)return;
  el.classList.toggle('hidden');
  btn.setAttribute('aria-expanded',String(!el.classList.contains('hidden')));
};

function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}

window.editRide=id=>{
  let veh=v();
  let r=(veh.rides||[]).find(x=>x.id===id);if(!r)return;
  $('rideId').value=r.id;
  setChargeDate(r.date);
  $('batteryFrom').value=Math.round(Number(r.bFrom)||0);
  $('batteryTo').value=Math.round(Number(r.bTo)||0);
  configureOdoSlider(r.odo,true);
  $('energy').value=getRideEnergy(r,veh).toFixed(2);
  $('petrolRate').value=r.petrolRate??veh.petrolRate;
  $('electricRate').value=r.electricRate??veh.electricRate;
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
    let veh=v();
    veh.rides=(veh.rides||[]).filter(x=>x.id!==id);
    selectedRideIds.delete(id);
    persist();
    renderAll();
  }
};
$('rideSearch').oninput=renderRides;

function syncServiceSliders(){
  let at=val('serviceAtOdo'),every=val('serviceEveryKm'),base=currentOdo();
  $('serviceAtOdoSlider').min=base;
  $('serviceAtOdoSlider').max=Math.max(base+10000,at);
  $('serviceAtOdoSlider').value=Math.max(base,at);
  $('serviceEveryKmSlider').min=0;
  $('serviceEveryKmSlider').max=Math.max(10000,every);
  $('serviceEveryKmSlider').value=every;
  $('serviceAtOdoValue').textContent=at.toLocaleString()+' km';
  $('serviceEveryKmValue').textContent=every.toLocaleString()+' km';
}
$('serviceAtOdoSlider').addEventListener('input',()=>{$('serviceAtOdo').value=$('serviceAtOdoSlider').value;syncServiceSliders()});
$('serviceEveryKmSlider').addEventListener('input',()=>{$('serviceEveryKm').value=$('serviceEveryKmSlider').value;syncServiceSliders()});
['serviceAtOdo','serviceEveryKm'].forEach(id=>$(id).addEventListener('input',syncServiceSliders));

$('serviceForm').onsubmit=e=>{
  e.preventDefault();
  let veh=v();
  let s={
    id:uid(),
    type:$('serviceType').value,
    name:$('serviceName').value,
    atOdo:val('serviceAtOdo'),
    everyKm:val('serviceEveryKm'),
    dueDate:$('serviceDueDate').value,
    everyDays:val('serviceEveryDays'),
    cost:val('serviceCost')
  };
  if(!s.atOdo&&!s.dueDate&&!s.everyKm&&!s.everyDays&&!s.cost){alert('Set at least an odometer, date, or cost.');return}
  veh.services.push(s);
  persist();
  $('serviceForm').reset();
  syncServiceSliders();
  renderServices();
  renderHome();
};

function renderServices(){
  let veh=v();
  let odo=currentOdo(veh),now=new Date().toISOString().slice(0,10);
  let totalMaintCost=(veh.services||[]).reduce((acc,s)=>acc+(Number(s.cost)||0),0);
  let rides=sortedRides(veh),dist=0,powerCost=0;
  rides.forEach((r,i)=>{
    dist+=kmRide(r,i,rides);
    powerCost+=getRideCost(r,veh);
  });
  let tcoKm=dist?(powerCost+totalMaintCost)/dist:0;

  $('totalServiceCost').textContent=fmt(totalMaintCost);
  $('totalTcoKm').textContent=dist?fmt(tcoKm):'—';

  let catTotals={};
  (veh.services||[]).forEach(s=>{
    let t=s.type||'Servicing';
    catTotals[t]=(catTotals[t]||0)+(Number(s.cost)||0);
  });
  let catHtml=Object.keys(catTotals).map(k=>`<b>${esc(k)}:</b> ${fmt(catTotals[k])}`).join(' · ');
  $('expenseCategoryBreakdown').innerHTML=catHtml?`Category breakdown: ${catHtml}`:'No categorized expenses yet.';

  $('serviceHistory').innerHTML=veh.services.length?veh.services.map(s=>{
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
        <button type="button" class="btn" onclick="editService('${s.id}')">✎ Edit</button>
        <button type="button" class="btn" onclick="markService('${s.id}')">Done ✓</button>
        <button type="button" class="btn" onclick="deleteService('${s.id}')">Delete</button>
      </div>
    </div>`;
  }).join(''):'No expenses recorded.';
}

window.editService=id=>{
  let veh=v();
  let s=(veh.services||[]).find(x=>x.id===id);if(!s)return;
  let name=prompt('Expense / Component name',s.name);if(name===null)return;
  let at=prompt('Remind at odometer (km)',s.atOdo||'');if(at===null)return;
  let interval=prompt('Repeat interval (km)',s.everyKm||'');if(interval===null)return;
  let cost=prompt('Spent cost (₹)',s.cost||'0');if(cost===null)return;
  let date=prompt('Next due date (YYYY-MM-DD)',s.dueDate||'');if(date===null)return;
  s.name=name;s.atOdo=Number(at)||0;s.everyKm=Number(interval)||0;s.cost=Number(cost)||0;s.dueDate=date;
  persist();renderAll();
};

window.markService=id=>{
  let veh=v();
  let s=(veh.services||[]).find(x=>x.id===id);if(!s)return;
  if(s.everyKm)s.atOdo=currentOdo(veh)+s.everyKm;
  else if(s.atOdo)s.atOdo=currentOdo(veh);
  if(s.dueDate&&s.everyDays){
    let d=new Date(s.dueDate+'T00:00:00');d.setDate(d.getDate()+s.everyDays);
    s.dueDate=d.toISOString().slice(0,10);
  }else if(s.dueDate)s.dueDate='';
  persist();renderAll();
};

window.deleteService=id=>{
  if(confirm('Delete expense entry?')){
    let veh=v();
    veh.services=(veh.services||[]).filter(s=>s.id!==id);
    persist();renderAll();
  }
};

function monthKey(d){
  let s=String(d||'').trim();
  return /^\d{4}-\d{2}/.test(s)?s.slice(0,7):'';
}
function yearKey(d){
  let s=String(d||'').trim();
  return /^\d{4}/.test(s)?s.slice(0,4):'';
}

function statsVehicles(){
  let scope=$('statsScope').value;
  return scope==='all'?db.vehicles:db.vehicles.filter(x=>x.id===scope);
}

function populateStatsScopes(){
  let select=$('statsScope'),current=select.value;
  let opts=db.vehicles.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');
  select.innerHTML=opts+'<option value="all">Combined · All Vehicles</option>';
  select.value=(current==='all'||db.vehicles.some(x=>x.id===current))?current:db.selected;
}

function vehicleRideRows(vehicle){
  let rows=sortedRides(vehicle);
  return rows.map((r,idx)=>{
    let dist=kmRide(r,idx,rows);
    let energy=getRideEnergy(r,vehicle);
    let cost=getRideCost(r,vehicle);
    let petrol=getRidePetrolEquivalentCost(r,dist,vehicle);
    let hasFuelBase=(Number(r.petrolMileage??vehicle.petrolMileage)>0)&&(Number(r.petrolRate??vehicle.petrolRate)>0);
    let dateStr=String(r.date||'').trim();
    return {
      vehicle,
      r,
      date:dateStr,
      month:monthKey(dateStr),
      year:yearKey(dateStr),
      dist,
      energy,
      cost,
      petrol,
      saved:hasFuelBase?(petrol-cost):0,
      hasFuelBase,
      eff:energy>0?dist/energy:0,
      tag:r.tag||'City'
    };
  });
}

function sumRows(rows){
  let out={rides:rows.length,dist:0,energy:0,cost:0,petrol:0,saved:0};
  rows.forEach(x=>{
    out.dist+=x.dist;
    out.energy+=x.energy;
    out.cost+=x.cost;
    if(x.hasFuelBase){
      out.petrol+=x.petrol;
      out.saved+=x.saved;
    }
  });
  out.eff=out.energy>0?out.dist/out.energy:0;
  return out;
}

function aggregateFor(vehicles,filter){
  let rows=vehicles.flatMap(vehicleRideRows).filter(x=>!filter||filter(x));
  return {...sumRows(rows),rows};
}

function fmtEfficiency(n){return n>0?n.toFixed(2)+' km/kWh':'—'}

function renderLongTermSavings(){
  let pPrice=val('calcPetrolPrice')||105;
  let pMil=val('calcPetrolMileage')||40;
  let dist=val('calcProjectedKm')||10000;
  let tariff=val('calcPowerTariff')||8.5;

  let petrolCost=(dist/pMil)*pPrice;
  let olaEff=35;
  let olaCost=(dist/olaEff)*tariff;
  let punchEff=7.5;
  let punchCost=(dist/punchEff)*tariff;

  $('longTermSavingsResults').innerHTML=`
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
            <td><b style="color:var(--accent)">${fmt(petrolCost-olaCost)} saved</b></td>
          </tr>
          <tr>
            <td><b>Tata Punch EV</b> (~${punchEff} km/kWh)</td>
            <td>${dist.toLocaleString()} km</td>
            <td>${fmt(punchCost)}</td>
            <td><b style="color:var(--accent)">${fmt(petrolCost-punchCost)} saved</b></td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
}

['calcPetrolPrice','calcPetrolMileage','calcProjectedKm','calcPowerTariff'].forEach(id=>$(id).addEventListener('input',renderLongTermSavings));

function renderStats(){
  let m=$('statsMonth').value||new Date().toISOString().slice(0,7);
  let year=$('statsYear').value||yearKey(m)||new Date().getFullYear().toString();
  let vehicles=statsVehicles();

  let month=aggregateFor(vehicles,x=>x.month===m);
  let yr=aggregateFor(vehicles,x=>x.year===year);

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

  let healthVeh=vehicles[0]||v();
  let rides=sortedRides(healthVeh);
  let validRides=rides.filter(r=>(Number(r.bFrom)-Number(r.bTo))>=30&&Number(r.odo)>0);
  let scopedAgg=aggregateFor([healthVeh],x=>x.year===year);
  if(validRides.length>=2){
    let avgEff=scopedAgg.eff>0?scopedAgg.eff:((Number(healthVeh.maxRange)||(isPunchName(healthVeh.name)?400:160))/(Number(healthVeh.batteryCapacity)||(isPunchName(healthVeh.name)?40:4)));
    let packCap=Number(healthVeh.batteryCapacity)||4;
    let estimatedRealRange=avgEff*packCap;
    let expectedMax=Number(healthVeh.maxRange)||(isPunchName(healthVeh.name)?400:160);
    let healthPct=Math.min(100,Math.round((estimatedRealRange/expectedMax)*100));
    $('batteryHealthStatus').textContent=`${healthPct}% Nominal Health`;
    $('batteryRealizedRange').textContent=`${Math.round(estimatedRealRange)} km / charge`;
  }else{
    $('batteryHealthStatus').textContent='Healthy (Log more rides)';
    $('batteryRealizedRange').textContent=`${healthVeh.maxRange||(isPunchName(healthVeh.name)?400:160)} km (theoretical)`;
  }

  renderLongTermSavings();

  let tags=['City','Highway','Mixed','Eco'];
  let tagHtml=tags.map(t=>{
    let tagRows=aggregateFor(vehicles,x=>x.year===year&&x.tag===t);
    return `<div class="metric"><small>${t} Category</small><strong>${tagRows.dist.toFixed(1)} km · ${fmtEfficiency(tagRows.eff)}</strong></div>`;
  }).join('');
  $('categoryBreakdown').innerHTML=`<div class="grid">${tagHtml}</div>`;

  // All 12 months in selected year stay preserved independently
  let monthAgg=Array.from({length:12},(_,i)=>{
    let key=year+'-'+String(i+1).padStart(2,'0');
    return {key,...aggregateFor(vehicles,x=>x.month===key)};
  });
  let maxDist=Math.max(1,...monthAgg.map(x=>x.dist));

  $('monthBars').innerHTML=monthAgg.some(x=>x.rides)?monthAgg.map(x=>`<div style="margin:10px 0">
    <div class="toolbar"><span class="muted">${new Date(x.key+'-01T00:00:00').toLocaleString('en-IN',{month:'short'})}</span><b>${x.dist.toFixed(1)} km · Saved ${fmt(x.saved)}</b></div>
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
  $('vehicleBreakdown').innerHTML=vehicles.length>1?`<h3>Vehicle Yearly Breakdown (${esc(year)})</h3><div style="overflow-x:auto"><table><thead><tr><th>Vehicle</th><th>Distance</th><th>Energy</th><th>EV Cost</th><th>Efficiency</th><th>Savings</th></tr></thead><tbody>${breakdown}</tbody></table></div>`:'';
  if($('vehicleTabularReports')){
    let periodReports=vehicles.map(veh=>buildVehicleReportData(veh,'month',m,year));
    $('vehicleTabularReports').innerHTML=periodReports.map(rep=>{
      let bodyRows=rep.rows.length?rep.rows.map(x=>`<tr><td>${x.sno}</td><td>${esc(x.date||'—')}</td><td>${esc(x.battRange)}</td><td>${x.battUsed}%</td><td>${Math.round(x.dist)}</td><td>${Math.round(x.odo)}</td><td>${x.battUsed>0?x.avgKmPerBattPct.toFixed(2):'—'}</td><td>${x.energy.toFixed(2)}</td><td>${x.petrolSaved.toFixed(2)}</td><td>${x.evCost.toFixed(2)}</td><td>${x.netSaved.toFixed(2)}</td></tr>`).join(''):`<tr><td colspan="11" class="muted">No entries for ${esc(m)}.</td></tr>`;
      return `<div class="card" style="background:var(--soft);border:1px solid var(--line);padding:14px;margin-top:14px">
        <h3 style="margin-bottom:8px">${esc(rep.vehicle.name)}</h3>
        <div style="overflow-x:auto">
          <table>
            <thead>
              <tr>
                <th>S.No.</th>
                <th>Date</th>
                <th>Battery Used % (Range)</th>
                <th>Battery Used % (Percentage)</th>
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
              ${bodyRows}
              <tr>
                <td colspan="6"></td>
                <td><b>${rep.rows.length?rep.avgKmPctOverall.toFixed(3):'—'}</b></td>
                <td colspan="4"></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div style="overflow-x:auto;margin-top:10px">
          <table>
            <thead>
              <tr>
                <th>Metric</th>
                <th>Value</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>Total Distance Covered So Far</td><td><b>${rep.totalDistSoFar.toLocaleString('en-IN',{maximumFractionDigits:1})} km</b></td></tr>
              <tr><td>Total Distance Covered This Month</td><td><b>${rep.totalDistThisMonth.toLocaleString('en-IN',{maximumFractionDigits:1})} km</b></td></tr>
              <tr><td>Total Net Savings So Far (₹)</td><td><b>${fmt(rep.totalNetSavedSoFar)}</b></td></tr>
              <tr><td>Total Net Savings This Month (₹)</td><td><b>${fmt(rep.totalNetSavedThisMonth)}</b></td></tr>
            </tbody>
          </table>
        </div>
      </div>`;
    }).join('');
  }
}

function populateStatsYears(){
  let years=new Set(db.vehicles.flatMap(x=>(x.rides||[]).map(r=>yearKey(r.date))).filter(x=>/^\d{4}$/.test(x)));
  years.add(new Date().getFullYear().toString());
  let current=$('statsYear').value||new Date().getFullYear().toString();
  $('statsYear').innerHTML=[...years].sort().reverse().map(y=>`<option value="${y}">${y}</option>`).join('');
  $('statsYear').value=years.has(current)?current:new Date().getFullYear().toString();
}

populateStatsScopes();
$('statsMonth').value=new Date().toISOString().slice(0,7);
$('statsMonth').onchange=()=>{
  let y=yearKey($('statsMonth').value);
  if(y){
    populateStatsYears();
    $('statsYear').value=y;
  }
  renderStats();
};
$('statsYear').onchange=renderStats;
$('statsScope').onchange=renderStats;

function buildVehicleReportData(vehicle, period, m, year){
  let allChron=sortedRides(vehicle);
  let allRows=allChron.map((r,idx)=>{
    let dist=kmRide(r,idx,allChron);
    let energy=getRideEnergy(r,vehicle);
    let evCost=getRideCost(r,vehicle);
    let petrolCost=getRidePetrolEquivalentCost(r,dist,vehicle);
    let hasFuelBase=(Number(r.petrolMileage??vehicle.petrolMileage)>0)&&(Number(r.petrolRate??vehicle.petrolRate)>0);
    let petrolSaved=hasFuelBase?petrolCost:0;
    let netSaved=hasFuelBase?(petrolCost-evCost):0;
    let bFrom=Math.round(Number(r.bFrom)||0);
    let bTo=Math.round(Number(r.bTo)||0);
    let battUsed=Math.max(0,bFrom-bTo);
    let avgKmPerBattPct=battUsed>0?(dist/battUsed):0;
    let dateStr=String(r.date||'').trim();
    return {
      r,
      date:dateStr,
      month:monthKey(dateStr),
      year:yearKey(dateStr),
      odo:Number(r.odo)||0,
      dist,
      battUsed,
      battRange:`${bFrom}% - ${bTo}%`,
      avgKmPerBattPct,
      energy,
      petrolSaved,
      evCost,
      netSaved
    };
  });

  let periodRows=allRows.filter(x=>period==='month'?x.month===m:x.year===year).map((x,i)=>({...x,sno:i+1}));
  let totalDistSoFar=allRows.reduce((acc,x)=>acc+x.dist,0);
  let totalDistThisMonth=periodRows.reduce((acc,x)=>acc+x.dist,0);
  let totalNetSavedSoFar=allRows.reduce((acc,x)=>acc+x.netSaved,0);
  let totalNetSavedThisMonth=periodRows.reduce((acc,x)=>acc+x.netSaved,0);
  let avgPctRows=periodRows.filter(x=>x.battUsed>0);
  let avgKmPctOverall=avgPctRows.length?(avgPctRows.reduce((acc,x)=>acc+x.avgKmPerBattPct,0)/avgPctRows.length):0;

  return {
    vehicle,
    rows:periodRows,
    totalDistSoFar,
    totalDistThisMonth,
    totalNetSavedSoFar,
    totalNetSavedThisMonth,
    avgKmPctOverall
  };
}

function renderVehicleReportSectionHtml(report){
  let rowsHtml=report.rows.length?report.rows.map(x=>`
    <tr>
      <td>${x.sno}</td>
      <td>${esc(x.date||'—')}</td>
      <td>${esc(x.battRange)}</td>
      <td>${x.battUsed}%</td>
      <td>${Math.round(x.dist)}</td>
      <td>${Math.round(x.odo)}</td>
      <td>${x.battUsed>0?x.avgKmPerBattPct.toFixed(2):'—'}</td>
      <td>${x.energy.toFixed(2)}</td>
      <td>${x.petrolSaved.toFixed(2)}</td>
      <td>${x.evCost.toFixed(2)}</td>
      <td>${x.netSaved.toFixed(2)}</td>
    </tr>
  `).join(''):`<tr><td colspan="11" style="text-align:center;color:#626e64">No entries for this period.</td></tr>`;

  return `
    <div style="margin-bottom:26px">
      <h3>${esc(report.vehicle.name)}</h3>
      <div style="overflow-x:auto">
        <table>
          <thead>
            <tr>
              <th>S.No.</th>
              <th>Date</th>
              <th>Battery Used % (Range)</th>
              <th>Battery Used % (Percentage)</th>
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
            ${rowsHtml}
            <tr>
              <td colspan="6"></td>
              <td><b>${report.rows.length?report.avgKmPctOverall.toFixed(3):'—'}</b></td>
              <td colspan="4"></td>
            </tr>
          </tbody>
        </table>
      </div>
      <table>
        <thead>
          <tr>
            <th>Metric</th>
            <th>Value</th>
          </tr>
        </thead>
        <tbody>
          <tr><td>Total Distance Covered So Far</td><td><b>${report.totalDistSoFar.toLocaleString('en-IN',{maximumFractionDigits:1})} km</b></td></tr>
          <tr><td>Total Distance Covered This Month</td><td><b>${report.totalDistThisMonth.toLocaleString('en-IN',{maximumFractionDigits:1})} km</b></td></tr>
          <tr><td>Total Net Savings So Far (₹)</td><td><b>${fmt(report.totalNetSavedSoFar)}</b></td></tr>
          <tr><td>Total Net Savings This Month (₹)</td><td><b>${fmt(report.totalNetSavedThisMonth)}</b></td></tr>
        </tbody>
      </table>
    </div>
  `;
}

function buildStatsPdf(period){
  let vehicles=statsVehicles(),m=$('statsMonth').value||'2026-01',year=$('statsYear').value||yearKey(m)||'2026';
  let w=window.open('','_blank');
  if(!w){alert('Allow pop-ups to generate PDF report.');return}
  let label=period==='month'?new Date(m+'-01T00:00:00').toLocaleString('en-IN',{month:'long',year:'numeric'}):year;
  let title=period==='month'?'Monthly':'Yearly';
  let reports=vehicles.map(veh=>buildVehicleReportData(veh,period,m,year));
  let sectionsHtml=reports.map(renderVehicleReportSectionHtml).join('');
  w.document.write(`<html><head><title>RideLog_${period}_${label}</title><style>body{font:13px sans-serif;padding:24px;color:#222}h1{color:#2e7d52;margin-bottom:4px}h2{margin-top:0;color:#444}h3{margin:16px 0 8px;color:#171d18}table{border-collapse:collapse;width:100%;margin:8px 0 14px}td,th{border:1px solid #ccc;padding:7px 8px;text-align:left;font-size:12px}th{background:#2e7d52;color:#fff}</style></head><body><h1>RideLog ${title} Vehicle Report</h1><h2>${esc(label)}</h2>${sectionsHtml}<script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}
$('makePdf').onclick=()=>buildStatsPdf('month');
$('makeYearPdf').onclick=()=>buildStatsPdf('year');

function renderProfile(){
  let veh=v();
  $('vehicleList').innerHTML=db.vehicles.map(x=>`<div class="entry toolbar"><div><b>${esc(x.name)}</b><div class="muted">${esc(x.reg||'No reg')} · ${(x.rides||[]).length} rides</div></div><button type="button" class="btn" onclick="selectVehicle('${x.id}')">${x.id===db.selected?'Selected':'Switch'}</button></div>`).join('');
  $('profileName').value=veh.name;
  $('profileReg').value=veh.reg;
  $('petrolMileage').value=veh.petrolMileage!==undefined?veh.petrolMileage:(/punch/i.test(veh.name)?17:40);
  $('batteryCapacity').value=veh.batteryCapacity||(/punch/i.test(veh.name)?40:4);
  $('maxRange').value=veh.maxRange||(isPunchName(veh.name)?400:160);
  $('chargeEfficiency').value=veh.chargeEfficiency||98;
  setProfileEditMode(false);
}

window.selectVehicle=(id,goHome=false)=>{
  if(!db.vehicles.some(x=>x.id===id))return;
  db.selected=id;
  if($('statsScope'))$('statsScope').value=id;
  selectedRideIds.clear();
  persist();
  renderAll();
  if(goHome)showTab('home');
};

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

$('saveProfile').onclick=()=>{
  if(!profileEditing)return;
  let veh=v();
  veh.name=$('profileName').value.trim()||veh.name;
  veh.reg=$('profileReg').value.trim().toUpperCase();
  veh.petrolMileage=Number($('petrolMileage').value)||0;
  veh.batteryCapacity=Number($('batteryCapacity').value)||4;
  veh.maxRange=Number($('maxRange').value)||(isPunchName(veh.name)?400:160);
  veh.chargeEfficiency=Math.min(100,Math.max(1,Number($('chargeEfficiency').value)||90));
  setProfileEditMode(false);
  persist();
  renderAll();
  if($('saveProfile')){$('saveProfile').textContent='Saved ✓';setTimeout(()=>{if($('saveProfile'))$('saveProfile').textContent='Save Changes';},1200);}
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
      rows.push([veh.name,r.date,r.odo,r.bFrom,r.bTo,getRideEnergy(r,veh).toFixed(2),r.tag||'City',r.chargeSource||'Home Grid',r.startLoc||'',r.endLoc||'',`"${(r.notes||'').replace(/"/g,'""')}"`]);
    });
  });
  let csvContent=rows.map(e=>e.join(',')).join('\n');
  let blob=new Blob([csvContent],{type:'text/csv;charset=utf-8;'});
  let a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='ridelog-data.csv';
  a.click();
  URL.revokeObjectURL(a.href);
};

$('importFile').onchange=async e=>{
  try{
    let x=JSON.parse(await e.target.files[0].text());
    if(!Array.isArray(x.vehicles)||!x.vehicles.length)throw 0;
    if(confirm('Overwrite current local logbook with backup file?')){
      db=x;
      selectedRideIds.clear();
      persist();
      renderAll();
    }
  }catch{alert('Invalid backup file.')}
  e.target.value='';
};

function renderAll(){
  db.vehicles.forEach(vehicle=>{
    let cap=Number(vehicle.batteryCapacity)||(/punch/i.test(vehicle.name)?40:4);
    let eff=Math.min(100,Math.max(1,Number(vehicle.chargeEfficiency)||90));
    (vehicle.rides||[]).forEach(r=>{
      if(r.energy===undefined||r.energy===null||r.energy===''||Number.isNaN(Number(r.energy))){
        r.energy=calcEnergyForParams(r.bFrom,r.bTo,r.batteryCapacity??cap,r.chargeEfficiency??eff);
      }else{
        r.energy=Math.max(0,Number(r.energy));
      }
      r.odo=Number(r.odo)||0;
      if(r.electricRate===undefined||r.electricRate===null||r.electricRate===''){
        r.electricRate=Number(vehicle.electricRate)||0;
      }else{
        r.electricRate=Math.max(0,Number(r.electricRate));
      }
      if(r.petrolRate===undefined||r.petrolRate===null||r.petrolRate===''){
        r.petrolRate=Number(vehicle.petrolRate)||0;
      }else{
        r.petrolRate=Math.max(0,Number(r.petrolRate));
      }
      if(r.petrolMileage===undefined||r.petrolMileage===null||r.petrolMileage===''){
        r.petrolMileage=Number(vehicle.petrolMileage)||40;
      }else{
        r.petrolMileage=Math.max(0,Number(r.petrolMileage));
      }
      r.date=String(r.date||'').trim();
    });
  });

  let veh=v();
  $('vehicleSwitch').textContent=veh.name+' ▾';
  populateStatsScopes();
  if($('statsScope'))$('statsScope').value=veh.id;
  $('petrolRate').value=veh.petrolRate;
  $('electricRate').value=veh.electricRate;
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
syncServiceSliders();
renderAll();
