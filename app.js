const KEY='cycling-coach-activities-v1';
const $=s=>document.querySelector(s);
let activities=JSON.parse(localStorage.getItem(KEY)||'[]');
const today=new Date(); $('[name="date"]').value=today.toISOString().slice(0,10);
function persist(){localStorage.setItem(KEY,JSON.stringify(activities));render()}
function render(){
  const totalKm=activities.reduce((a,x)=>a+(+x.km||0),0), totalMin=activities.reduce((a,x)=>a+(+x.minutes||0),0), climb=activities.reduce((a,x)=>a+(+x.climb||0),0);
  $('#count').textContent=activities.length;$('#km').textContent=totalKm.toFixed(1);$('#hours').textContent=(totalMin/60).toFixed(1);$('#climb').textContent=climb.toLocaleString('it-IT')+' m';
  const root=$('#activities');root.innerHTML='';
  if(!activities.length){root.innerHTML='<p class="empty">Ancora nessuna attività. Registra la tua prima uscita qui sopra.</p>';return}
  [...activities].sort((a,b)=>b.date.localeCompare(a.date)).forEach(x=>{
    const el=document.createElement('div');el.className='activity';
    const info=document.createElement('div');const title=document.createElement('strong');title.textContent=`${x.date} · ${x.type}`;
    const meta=document.createElement('div');meta.className='activity-meta';meta.textContent=`${x.km} km · ${x.minutes} min · ${x.climb||0} m D+${x.power?` · ${x.power} W medi`:''}${x.notes?' · '+x.notes:''}`;
    info.append(title,meta);const del=document.createElement('button');del.className='delete';del.textContent='Elimina';del.addEventListener('click',()=>{if(confirm('Eliminare questa attività?')){activities=activities.filter(a=>a.id!==x.id);persist()}});el.append(info,del);root.append(el);
  });
}
$('#activity-form').addEventListener('submit',e=>{e.preventDefault();const f=new FormData(e.target);activities.push({id:crypto.randomUUID(),date:f.get('date'),type:f.get('type'),km:Number(f.get('km')),minutes:Number(f.get('minutes')),climb:Number(f.get('climb')||0),power:Number(f.get('power')||0),notes:String(f.get('notes')||'')});persist();e.target.reset();$('[name="date"]').value=today.toISOString().slice(0,10)});
$('#file-import').addEventListener('change',async e=>{
 const file=e.target.files[0];if(!file)return;try{const xml=new DOMParser().parseFromString(await file.text(),'application/xml');if(xml.querySelector('parsererror'))throw Error('File XML non valido');
 let meters=0,seconds=0;
 const dist=[...xml.querySelectorAll('DistanceMeters,\:DistanceMeters')].map(n=>Number(n.textContent)).filter(Number.isFinite);if(dist.length)meters=Math.max(...dist);
 const times=[...xml.querySelectorAll('TotalTimeSeconds,\:TotalTimeSeconds')].map(n=>Number(n.textContent)).filter(Number.isFinite);if(times.length)seconds=Math.max(...times);
 if(!meters){const pts=xml.querySelectorAll('trkpt');if(pts.length>1){const rad=v=>v*Math.PI/180;for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i];const lat1=rad(+a.getAttribute('lat')),lat2=rad(+b.getAttribute('lat')),dlat=lat2-lat1,dlon=rad(+b.getAttribute('lon')- +a.getAttribute('lon'));const h=Math.sin(dlat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dlon/2)**2;meters+=6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h))}}}
 if(!meters)throw Error('Non trovo la distanza nel file.');
 activities.push({id:crypto.randomUUID(),date:new Date().toISOString().slice(0,10),type:'Importata',km:+(meters/1000).toFixed(1),minutes:Math.round(seconds/60),climb:0,power:0,notes:`Importata da ${file.name}`});persist();alert('Attività importata. Controlla e completa i dati, se necessario.');
 }catch(err){alert('Importazione non riuscita: '+err.message)}finally{e.target.value=''}
});
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
render();
