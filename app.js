const KEY='cyclingCoach.activities.v1', SETTINGS='cyclingCoach.settings.v1';
const $=s=>document.querySelector(s);
let activities=JSON.parse(localStorage.getItem(KEY)||'[]');
let settings=JSON.parse(localStorage.getItem(SETTINGS)||'{"ftp":267,"weight":69,"goal":6}');
const save=()=>localStorage.setItem(KEY,JSON.stringify(activities));
const fmt=n=>Number(n||0).toLocaleString('it-IT',{maximumFractionDigits:1});
function showTab(id){document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active',p.id===id));document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.tab===id));}
document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>showTab(b.dataset.tab)));
document.querySelectorAll('[data-goto]').forEach(b=>b.addEventListener('click',()=>showTab(b.dataset.goto)));
function render(){
 const now=new Date(), monday=new Date(now);monday.setHours(0,0,0,0);monday.setDate(now.getDate()-(now.getDay()+6)%7);
 const week=activities.filter(a=>new Date(a.date+'T00:00:00')>=monday);
 $('#weekKm').textContent=fmt(week.reduce((s,a)=>s+a.distance,0));
 $('#weekHours').textContent=fmt(week.reduce((s,a)=>s+a.duration,0)/60);
 $('#weekClimb').textContent=fmt(week.reduce((s,a)=>s+a.climb,0));
 const sorted=[...activities].sort((a,b)=>b.date.localeCompare(a.date));
 const row=a=>`<div class="activity-row"><div><strong>${esc(a.name)}</strong><small>${esc(a.date)} · ${fmt(a.distance)} km · ${fmt(a.duration)} min</small></div><div class="activity-values">${fmt(a.climb)} m D+<br>${a.power?fmt(a.power)+' W':'—'}</div></div>`;
 $('#recentActivities').innerHTML=sorted.length?sorted.slice(0,4).map(row).join(''):'Ancora nessuna attività. Registra un\\'uscita o importa un file.';
 $('#activityList').innerHTML=sorted.length?sorted.map(row).join(''):'<div class="empty">Nessuna attività registrata.</div>';
 $('#ftpInput').value=settings.ftp;$('#weightInput').value=settings.weight;$('#goalInput').value=settings.goal;
}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function openForm(){ $('#date').value=new Date().toISOString().slice(0,10);$('#activityForm').reset();$('#date').value=new Date().toISOString().slice(0,10);$('#activityDialog').showModal();}
$('#quickAdd').onclick=$('#addActivity').onclick=openForm;
$('#activityForm').addEventListener('submit',e=>{e.preventDefault();activities.push({date:$('#date').value,name:$('#name').value,distance:+$('#distance').value,duration:+$('#duration').value,climb:+$('#climb').value||0,power:+$('#power').value||0,notes:$('#notes').value});save();$('#activityDialog').close();render();});
$('#settingsForm').addEventListener('submit',e=>{e.preventDefault();settings={ftp:+$('#ftpInput').value,weight:+$('#weightInput').value,goal:+$('#goalInput').value};localStorage.setItem(SETTINGS,JSON.stringify(settings));alert('Impostazioni salvate su questo dispositivo.');});
function parseXmlActivity(xml,type){
 const doc=new DOMParser().parseFromString(xml,'text/xml');if(doc.querySelector('parsererror'))throw Error('File XML non valido');
 let distance=0,duration=0,climb=0,name=type.toUpperCase()+' importata',date=new Date().toISOString().slice(0,10);
 if(type==='gpx'){
  const pts=[...doc.querySelectorAll('trkpt')];name=doc.querySelector('name')?.textContent||name;
  if(pts.length>1){let dist=0;const rad=x=>x*Math.PI/180;for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],lat1=+a.getAttribute('lat'),lat2=+b.getAttribute('lat'),dl=rad(lat2-lat1),dn=rad(+b.getAttribute('lon')- +a.getAttribute('lon')),h=Math.sin(dl/2)**2+Math.cos(rad(lat1))*Math.cos(rad(lat2))*Math.sin(dn/2)**2;dist+=6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));}distance=dist/1000;}
  const times=[...doc.querySelectorAll('time')].map(x=>new Date(x.textContent)).filter(x=>!isNaN(x));if(times.length){date=times[0].toISOString().slice(0,10);duration=Math.max(0,(times.at(-1)-times[0])/60000);}
  const els=[...doc.querySelectorAll('ele')].map(x=>+x.textContent).filter(Number.isFinite);for(let i=1;i<els.length;i++)if(els[i]>els[i-1])climb+=els[i]-els[i-1];
 }else{
  const lap=doc.querySelector('Lap');name=doc.querySelector('Activity > Id')?.textContent?.slice(0,10)||name;
  distance=+(lap?.querySelector('DistanceMeters')?.textContent||0)/1000;
  duration=+(lap?.querySelector('TotalTimeSeconds')?.textContent||0)/60;
  climb=+(lap?.querySelector('AltitudeMeters')?.textContent||0);
  const id=doc.querySelector('Activity > Id')?.textContent;if(id&&!isNaN(Date.parse(id)))date=new Date(id).toISOString().slice(0,10);
 }
 return {date,name,distance,duration,climb,power:0,notes:'Importata da file '+type.toUpperCase()};
}
$('#activityFile').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;try{const ext=f.name.split('.').pop().toLowerCase();if(!['gpx','tcx'].includes(ext))throw Error('Formato non supportato');activities.push(parseXmlActivity(await f.text(),ext));save();render();$('#importMessage').textContent='Attività importata. Controlla i valori: alcuni file possono non contenere tutti i dati.';}catch(err){$('#importMessage').textContent='Importazione non riuscita: '+err.message;}e.target.value='';});
function zwo(kind){
 const ftp=settings.ftp||267, pct=w=>(w/ftp).toFixed(4);
 let body, name;
 if(kind==='sweetspot'){name='Sweet Spot 3x10';body=`<Warmup Duration="600" PowerLow="${pct(150)}" PowerHigh="${pct(210)}"/><SteadyState Duration="600" Power="${pct(245)}"/><Rest Duration="300" Power="${pct(130)}"/><SteadyState Duration="600" Power="${pct(245)}"/><Rest Duration="300" Power="${pct(130)}"/><SteadyState Duration="600" Power="${pct(245)}"/><Cooldown Duration="600" PowerLow="${pct(180)}" PowerHigh="${pct(100)}"/>`;}
 else{name='VO2max 4x4';body=`<Warmup Duration="600" PowerLow="${pct(140)}" PowerHigh="${pct(210)}"/><IntervalsT Repeat="4" OnDuration="240" OffDuration="240" OnPower="${pct(292)}" OffPower="${pct(130)}"/><Cooldown Duration="600" PowerLow="${pct(180)}" PowerHigh="${pct(100)}"/>`;}
 return `<?xml version="1.0" encoding="UTF-8"?><workout_file><author>CYCLING COACH</author><name>${name}</name><description>Workout generato per FTP ${ftp} W</description><sportType>bike</sportType><tags><tag name="CYCLING COACH"/></tags><workout>${body}</workout></workout_file>`;
}
document.querySelectorAll('.export').forEach(b=>b.onclick=()=>{const blob=new Blob([zwo(b.dataset.workout)],{type:'application/xml'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=(b.dataset.workout==='sweetspot'?'sweet-spot-3x10':'vo2max-4x4')+'.zwo';a.click();URL.revokeObjectURL(a.href);});
$('#backupExport').onclick=()=>{const blob=new Blob([JSON.stringify({activities,settings},null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='cycling-coach-backup.json';a.click();URL.revokeObjectURL(a.href);};
$('#backupImport').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const d=JSON.parse(await f.text());if(!Array.isArray(d.activities))throw Error('Backup non valido');activities=d.activities;settings=d.settings||settings;save();localStorage.setItem(SETTINGS,JSON.stringify(settings));render();alert('Backup ripristinato.');}catch(err){alert('Errore: '+err.message);}e.target.value='';};
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
render();