const $=s=>document.querySelector(s),INR=n=>'₹'+Math.round(n).toLocaleString('en-IN');
const API_BASE=window.FOOTPRINT_API_URL||(location.port==='5000'?'/api':'https://fsd-project-talg.onrender.com/api');
const store={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){toast('Storage unavailable in this browser')}},del(k){try{localStorage.removeItem(k)}catch(e){}}};
function toast(m){const t=$('#toast');t.textContent=m;t.style.display='block';clearTimeout(toast.t);toast.t=setTimeout(()=>t.style.display='none',2600)}
const hues={Coastal:['#4aa3b8','#1d6e82'],Malnad:['#4f9d6f','#123D32'],North:['#c9975a','#8a5a2b'],South:['#8bb06a','#3d6b3a']};

/* Destination cache populated from MongoDB via /api/destinations */
let D=[];
function normalizeDest(doc){
 const gemsRaw=Array.isArray(doc.hiddenGems)?doc.hiddenGems:[];
 const gems=gemsRaw.map(x=>typeof x==='string'?x:x.name);
 return {
  id:doc._id||doc.name,
  _id:doc._id,
  name:doc.name,
  district:doc.district||'',
  region:doc.region,
  tags:doc.tags&&doc.tags.length?doc.tags:(doc.category||[]),
  best:doc.bestSeason,
  bpd:doc.averageDailyBudget,
  lat:doc.latitude,
  lng:doc.longitude,
  attr:doc.popularAttractions||[],
  gems,
  gemDetails:gemsRaw.map(x=>typeof x==='string'?{name:x}:x),
  dish:doc.localFood||'',
  desc:doc.description||`${doc.name} blends well-known sights with quiet corners just off the usual trail.`,
  image:doc.image||'assets/mountains.jpg'
 };
}

const FILTERS=[['all','All'],['beach','Beaches'],['mountain','Mountains'],['waterfall','Waterfalls'],['history','Historical'],['wildlife','Wildlife'],['adventure','Adventure'],['budget','Budget-friendly']];
const INTERESTS=['Nature and waterfalls','Adventure','Historical places','Beaches','Trekking','Wildlife','Food and culture','Photography','Relaxation'];
const MODE={'Own car':[9,'Own car / self-drive'],'Taxi / cab':[16,'Taxi / cab'],'Bus':[2.2,'KSRTC / private bus'],'Train':[1.5,'Train + local transport'],'Bike / two-wheeler':[3,'Bike / two-wheeler']};
const g=n=>D.find(d=>d.name.toLowerCase()===String(n||'').trim().toLowerCase());
const bg=d=>{const h=hues[d?.region]||hues.Malnad;return `linear-gradient(135deg,${h[0]},${h[1]})`};
function cardImg(d,contentHtml='',extraStyle=''){
 const img=d?.image&&d.image!=='assets/mountains.jpg'?d.image:'';
 const safeSrc=img.replace(/"/g,'&quot;');
 const safeAlt=String(d?.name||'Karnataka destination').replace(/"/g,'&quot;');
 return `<div class="img" style="${extraStyle}background:${bg(d)}">${img?`<img class="card-photo" src="${safeSrc}" alt="${safeAlt}" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`:''}${contentHtml?`<span>${contentHtml}</span>`:''}</div>`;
}

/* HTTP helper */
function getToken(){
 return localStorage.getItem('fp_token')||sessionStorage.getItem('fp_token')||null;
}
function setSession(token,user,remember=true){
 const normalizedUser=user?{...user,name:user.fullName||user.name}:null;
 if(remember){
  localStorage.setItem('fp_token',token);
  localStorage.setItem('fp_cur',JSON.stringify(normalizedUser));
  sessionStorage.removeItem('fp_token');
 }else{
  sessionStorage.setItem('fp_token',token);
  localStorage.setItem('fp_cur',JSON.stringify(normalizedUser));
  localStorage.removeItem('fp_token');
 }
}
function clearSession(){
 localStorage.removeItem('fp_token');
 sessionStorage.removeItem('fp_token');
 store.del('fp_cur');
}

async function apiFetch(path,opts={}){
 const headers={'Content-Type':'application/json',...(opts.headers||{})};
 const token=getToken();
 if(token)headers.Authorization=`Bearer ${token}`;
 let res;
 try{
  res=await fetch(`${API_BASE}${path}`,{...opts,headers});
 }catch(err){
  throw new Error('Cannot reach Footprint server. Make sure the backend is running on '+API_BASE);
 }
 const data=await res.json().catch(()=>({}));
 if(!res.ok){
  if(res.status===401&&path==='/auth/me')clearSession();
  throw new Error(data.message||'Something went wrong. Please try again.');
 }
 return data;
}

/* Backend Service Layer */
const Auth={
 cur(){
  if(!getToken())return null;
  const u=store.get('fp_cur',null);
  return u?{...u,name:u.fullName||u.name}:null;
 },
 async sync(){
  if(!getToken())return null;
  try{
   const data=await apiFetch('/auth/me');
   if(data.user){
    const u={...data.user,name:data.user.fullName||data.user.name};
    store.set('fp_cur',u);
    return u;
   }
  }catch(_e){
   clearSession();
  }
  return null;
 },
 async register(fullName,email,password,confirmPassword){
  const data=await apiFetch('/auth/register',{
   method:'POST',
   body:JSON.stringify({fullName,email,password,confirmPassword})
  });
  setSession(data.token,data.user,true);
  return data.user;
 },
 async login(email,password,remember){
  const data=await apiFetch('/auth/login',{
   method:'POST',
   body:JSON.stringify({email,password,rememberMe:Boolean(remember)})
  });
  setSession(data.token,data.user,Boolean(remember));
  return data.user;
 },
 async logout(){
  try{await apiFetch('/auth/logout',{method:'POST'});}catch(_e){}
  clearSession();
 },
 async verifyWithGoogle(credential){
  const data=await apiFetch('/auth/google-verify',{
   method:'POST',
   body:JSON.stringify({credential})
  });
  setSession(data.token,data.user,true);
  return data;
 }
};

const GoogleAuth={
 _cfg:null,
 _scriptPromise:null,
 async loadConfig(){
  if(this._cfg)return this._cfg;
  try{
   const data=await apiFetch('/config/auth');
   this._cfg=data.googleAuth||{enabled:false,clientId:null};
  }catch(_e){
   this._cfg={enabled:false,clientId:null};
  }
  return this._cfg;
 },
 ensureScript(){
  if(window.google&&window.google.accounts&&window.google.accounts.id)return Promise.resolve(true);
  if(this._scriptPromise)return this._scriptPromise;
  this._scriptPromise=new Promise(resolve=>{
   const existing=document.querySelector('script[src*="accounts.google.com/gsi/client"]');
   if(existing){
    let tries=0;
    const iv=setInterval(()=>{
     if(window.google&&window.google.accounts&&window.google.accounts.id){clearInterval(iv);resolve(true)}
     else if(++tries>25){clearInterval(iv);resolve(false)}
    },120);
    return;
   }
   const s=document.createElement('script');
   s.src='https://accounts.google.com/gsi/client';
   s.async=true;
   s.defer=true;
   s.onload=()=>resolve(Boolean(window.google&&window.google.accounts&&window.google.accounts.id));
   s.onerror=()=>resolve(false);
   document.head.appendChild(s);
  });
  return this._scriptPromise;
 },
 async handleCredential(credential){
  try{
   const res=await Auth.verifyWithGoogle(credential);
   toast(res.message||'Verified with Google ✓');
   if(location.hash==='#login'||location.hash==='#register'||!location.hash){
    location.hash='home';
   }else{
    route();
   }
  }catch(err){
   const ae=$('#ae');
   if(ae)ae.textContent=err.message;
   toast(err.message);
  }
 },
 async mountButton(containerId,labelText='Verify with Google'){
  const el=document.getElementById(containerId);
  if(!el)return;
  const cfg=await this.loadConfig();
  const hasGsi=cfg.enabled&&cfg.clientId?await this.ensureScript():false;
  if(cfg.enabled&&cfg.clientId&&hasGsi){
   el.innerHTML='<div class="google-wrap"><div class="g-btn-host"></div></div>';
   const host=el.querySelector('.g-btn-host');
   window.google.accounts.id.initialize({
    client_id:cfg.clientId,
    callback:resp=>resp?.credential&&this.handleCredential(resp.credential)
   });
   window.google.accounts.id.renderButton(host,{
    theme:'outline',
    size:'large',
    text:'continue_with',
    width:280
   });
   return;
  }
  el.innerHTML=`<div class="google-wrap"><button type="button" class="btn sm google-btn" data-g-fallback="1"><svg width="16" height="16" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.8-5H1.2v3.1C3.2 21.4 7.3 24 12 24z"/><path fill="#FBBC05" d="M5.2 14.3c-.2-.7-.4-1.5-.4-2.3s.2-1.6.4-2.3V6.6H1.2C.4 8.2 0 10.1 0 12s.4 3.8 1.2 5.4l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.3 0 3.2 2.6 1.2 6.6l4 3.1c1-2.9 3.7-4.9 6.8-4.9z"/></svg>${labelText}</button></div>`;
  const fb=el.querySelector('[data-g-fallback]');
  if(fb)fb.onclick=()=>toast('Add GOOGLE_CLIENT_ID in backend/.env to enable Google OAuth 2.0 verification.');
 }
};

const Admin={
 users:()=>apiFetch('/admin/users'),
 createUser:payload=>apiFetch('/admin/users',{method:'POST',body:JSON.stringify(payload)}),
 deleteUser:id=>apiFetch(`/admin/users/${encodeURIComponent(id)}`,{method:'DELETE'}),
 createDestination:payload=>apiFetch('/admin/destinations',{method:'POST',body:JSON.stringify(payload)}),
 deleteDestination:id=>apiFetch(`/admin/destinations/${encodeURIComponent(id)}`,{method:'DELETE'})
};

function normalizePlan(p,existingId=null){
 const dests=Array.isArray(p.destinations)&&p.destinations.length?p.destinations:[p.destination];
 const destObj=g(dests[0]||p.destination);
 return {
  id:existingId||p._id||null,
  form:{
   start:p.startingLocation,
   dest:dests[0]||p.destination,
   destinations:dests,
   days:p.numberOfDays,
   travellers:p.numberOfTravellers,
   budget:p.totalBudget,
   mode:p.transportationMode,
   interests:p.interests||[]
  },
  dest:p.destination,
  destinations:dests,
  destinationId:p.destinationId||destObj?._id,
  destinationDetails:p.destinationDetails||(destObj?{name:destObj.name,region:destObj.region,localFood:destObj.dish,latitude:destObj.lat,longitude:destObj.lng,image:destObj.image}:null),
  destinationsDetails:p.destinationsDetails||[],
  start:p.startingLocation,
  startCoordinates:p.startCoordinates||null,
  dist:p.estimatedDistance,
  distanceSource:p.distanceSource||'haversine_estimate',
  destinationSource:p.destinationSource||'mongodb',
  placesEnrichedLive:Boolean(p.placesEnrichedLive),
  estimatedTravelDuration:p.estimatedTravelDuration||null,
  travelTimeSummary:p.travelTimeSummary||null,
  routeCoordinates:Array.isArray(p.routeCoordinates)?p.routeCoordinates:[],
  routeRestaurants:Array.isArray(p.routeRestaurants)?p.routeRestaurants:[],
  routeHotels:Array.isArray(p.routeHotels)?p.routeHotels:[],
  stops:p.stops||[],
  days:p.itinerary||[],
  hiddenGems:p.hiddenGems||[],
  cost:p.budgetBreakdown,
  total:p.estimatedTotal,
  costPerPerson:p.costPerPerson,
  costPerDay:p.costPerDay,
  remainingBudget:p.remainingBudget,
  tier:p.budgetCategory,
  rooms:p.rooms||1,
  nightly:p.nightlyRate||0,
  foodSuggestions:p.foodSuggestions||[],
  staySuggestions:p.staySuggestions||[],
  responsibleTravel:p.responsibleTravel||'',
  created:p.createdAt||new Date().toISOString()
 };
}

const Destinations={
 async loadAll(){
  const data=await apiFetch('/destinations');
  D=(data.destinations||[]).map(normalizeDest);
  return D;
 },
 async search({q='',category='all',region='',interest=''}={}){
  const params=new URLSearchParams();
  if(q)params.set('q',q);
  if(category&&category!=='all')params.set('category',category);
  if(region)params.set('region',region);
  if(interest)params.set('interest',interest);
  const qs=params.toString();
  const data=await apiFetch('/destinations/search'+(qs?'?'+qs:''));
  return (data.destinations||[]).map(normalizeDest);
 },
 async getHiddenGems(destNameOrId,interests=[]){
  const qs=interests.length?`?interests=${encodeURIComponent(interests.join(','))}`:'';
  return apiFetch(`/destinations/${encodeURIComponent(destNameOrId)}/hidden-gems${qs}`);
 }
};

const Planner={
 async generate(form,editingTripId=null){
  const destList=Array.isArray(form.destinations)&&form.destinations.length?form.destinations:[form.dest];
  const data=await apiFetch('/planner/generate',{
   method:'POST',
   body:JSON.stringify({
    startingLocation:form.start,
    destination:destList[0],
    destinations:destList,
    numberOfDays:form.days,
    numberOfTravellers:form.travellers,
    totalBudget:form.budget,
    transportationMode:form.mode,
    interests:form.interests||[]
   })
  });
  return normalizePlan(data.plan,editingTripId);
 },
 async regenerate(form,travelStyle='',editingTripId=null){
  const destList=Array.isArray(form.destinations)&&form.destinations.length?form.destinations:[form.dest];
  const data=await apiFetch('/planner/regenerate',{
   method:'POST',
   body:JSON.stringify({
    startingLocation:form.start,
    destination:destList[0],
    destinations:destList,
    numberOfDays:form.days,
    numberOfTravellers:form.travellers,
    totalBudget:form.budget,
    transportationMode:form.mode,
    interests:form.interests||[],
    travelStyle
   })
  });
  return normalizePlan(data.plan,editingTripId);
 }
};

const Trips={
 async all(){
  const data=await apiFetch('/trips');
  return (data.trips||[]).map(t=>normalizePlan(t,t._id));
 },
 async getOne(id){
  const data=await apiFetch(`/trips/${encodeURIComponent(id)}`);
  return normalizePlan(data.trip,data.trip._id);
 },
 async save(p){
  const payload={
   startingLocation:p.form.start,
   destination:p.dest||p.form.dest,
   destinations:p.destinations||p.form.destinations||[p.form.dest],
   destinationId:p.destinationId,
   numberOfDays:p.form.days,
   numberOfTravellers:p.form.travellers,
   totalBudget:p.form.budget,
   transportationMode:p.form.mode,
   interests:p.form.interests||[],
   estimatedDistance:p.dist,
   itinerary:p.days,
   hiddenGems:p.hiddenGems,
   stops:p.stops,
   budgetBreakdown:p.cost,
   estimatedTotal:p.total,
   budgetCategory:p.tier,
   rooms:p.rooms,
   nightlyRate:p.nightly,
   routeCoordinates:Array.isArray(p.routeCoordinates)?p.routeCoordinates:[],
   routeRestaurants:Array.isArray(p.routeRestaurants)?p.routeRestaurants:[],
   routeHotels:Array.isArray(p.routeHotels)?p.routeHotels:[],
   travelTimeSummary:p.travelTimeSummary||null,
   estimatedTravelDuration:p.estimatedTravelDuration||null,
   distanceSource:p.distanceSource||'haversine_estimate',
   destinationSource:p.destinationSource||'mongodb'
  };
  if(p.id){
   const data=await apiFetch(`/trips/${encodeURIComponent(p.id)}`,{
    method:'PUT',
    body:JSON.stringify(payload)
   });
   return normalizePlan(data.trip,data.trip._id);
  }
  const data=await apiFetch('/trips',{
   method:'POST',
   body:JSON.stringify(payload)
  });
  return normalizePlan(data.trip,data.trip._id);
 },
 async del(id){
  return apiFetch(`/trips/${encodeURIComponent(id)}`,{method:'DELETE'});
 }
};

/* Views */
const V={};
function plannerForm(pre={}){
 const destList=Array.isArray(pre.destinations)&&pre.destinations.length?pre.destinations.slice(0,3):[pre.dest||''];
 const f={start:'Bengaluru',days:3,travellers:2,budget:20000,mode:'Own car',interests:[],...pre};
 const destRows=destList.map((val,idx)=>`<div class="dest-row"><input class="dest-in" list="dl" value="${val}" placeholder="${idx===0?'e.g. Coorg, Ooty, Nandi Hills':'Extra destination '+(idx+1)}" ${idx===0?'required':''}>${idx>0?'<button type="button" class="rm-dest" aria-label="Remove destination">×</button>':''}</div>`).join('');
 return `<form class="planner" id="pf" novalidate><div class="grid g3">
 <div><label>Starting location</label><input name="start" list="dl" value="${f.start}" required></div>
 <div><label>Destinations (up to 3)</label><div class="dest-wrap" id="dest-rows">${destRows}</div><button type="button" class="btn sm ghost" id="add-dest" style="margin-top:6px;color:var(--e);${destList.length>=3?'display:none':''}">+ Add destination</button></div>
 <div><label>Days (1–7)</label><input name="days" type="number" min="1" max="7" value="${f.days}"></div>
 <div><label>Travellers</label><input name="travellers" type="number" min="1" max="20" value="${f.travellers}"></div>
 <div><label>Total budget (₹)</label><input name="budget" type="number" min="1000" step="500" value="${f.budget}"></div>
 <div><label>Transport</label><select name="mode">${Object.keys(MODE).map(m=>`<option ${m===f.mode?'selected':''}>${m}</option>`).join('')}</select></div></div>
 <datalist id="dl">${D.map(d=>`<option value="${d.name}">`).join('')}</datalist>
 <div class="chips" id="ints">${INTERESTS.map(i=>`<button type="button" class="chip ${f.interests.includes(i)?'on':''}">${i}</button>`).join('')}</div>
 <div class="err" id="perr"></div><button class="btn gold">Generate My Travel Plan</button></form>`}

function bindPlanner(){
 const form=$('#pf');
 if(!form)return;
 form.querySelector('#ints').onclick=e=>e.target.classList.contains('chip')&&e.target.classList.toggle('on');
 const rows=$('#dest-rows'),addBtn=$('#add-dest');
 const syncAddBtn=()=>{if(addBtn)addBtn.style.display=rows.querySelectorAll('.dest-row').length>=3?'none':'inline-block'};
 if(addBtn&&rows){
  addBtn.onclick=()=>{
   const count=rows.querySelectorAll('.dest-row').length;
   if(count>=3)return;
   const div=document.createElement('div');
   div.className='dest-row';
   div.innerHTML=`<input class="dest-in" list="dl" placeholder="Extra destination ${count+1}"><button type="button" class="rm-dest" aria-label="Remove destination">×</button>`;
   rows.appendChild(div);
   syncAddBtn();
  };
  rows.onclick=e=>{
   if(!e.target.classList.contains('rm-dest'))return;
   e.target.closest('.dest-row')?.remove();
   syncAddBtn();
  };
 }
 form.onsubmit=async e=>{
  e.preventDefault();
  const v=Object.fromEntries(new FormData(form));
  const err=m=>($('#perr').textContent=m);
  err('');
  if(!v.start.trim())return err('Please enter a starting location.');
  const rawDests=[...form.querySelectorAll('.dest-in')].map(i=>i.value.trim()).filter(Boolean);
  const destinations=[];const seen=new Set();
  for(const item of rawDests){
   const canonical=g(item)?.name||item;
   const key=canonical.toLowerCase();
   if(!seen.has(key)){seen.add(key);destinations.push(canonical)}
  }
  if(!destinations.length)return err('Please enter at least one destination (e.g. Coorg, Hampi, or any city/place).');
  if(destinations.length>3)return err('You can plan up to 3 destinations per trip.');
  const days=+v.days,tr=+v.travellers,bu=+v.budget;
  if(!(days>=1&&days<=7))return err('Days must be between 1 and 7.');
  if(!(tr>=1&&tr<=20))return err('Enter between 1 and 20 travellers.');
  if(!(bu>=1000))return err('Enter a budget of at least ₹1,000.');
  const f={
   start:v.start.trim(),
   dest:destinations[0],
   destinations,
   days,
   travellers:tr,
   budget:bu,
   mode:v.mode,
   interests:[...form.querySelectorAll('.chip.on')].map(c=>c.textContent)
  };
  const editingId=window.__editTripId||null;
  location.hash='plan-loading';
  try{
   const plan=await Planner.generate(f,editingId);
   window.__editTripId=null;
   window.__edit=null;
   sessionStorage.setItem('fp_plan',JSON.stringify(plan));
   store.set('fp_last',plan);
   location.hash='result';
  }catch(x){
   toast(x.message);
   location.hash='plan';
  }
 };
}

function verifyBanner(){
 const u=Auth.cur();
 if(!u||u.isVerified)return '';
 return `<div class="verify-bar"><span>⚠️ Your email (<b>${u.email}</b>) is not verified with Google yet.</span><div id="google-verify-inline"></div></div>`;
}

V.home=()=>`<section class="hero">
<span class="badge">EXPLORE BEYOND THE ORDINARY</span><h1>Discover Karnataka Beyond the Map.</h1><p>Find hidden destinations, unforgettable experiences, and routes less travelled.</p>
<a class="btn gold" href="#plan">Plan My Journey</a> <a class="btn ghost" href="#explore">Explore Karnataka</a>${plannerForm()}</section>
<div class="wrap">${verifyBanner()}<h2>Why Footprint?</h2><div class="grid g4">${[['Hidden Gem Finder','Lesser-known places beside every famous stop.'],['Route-based picks','Food and stays along your route, not random lists.'],['Budget-smart plans','Trips shaped to what you can actually spend.'],['Responsible travel','Tips for local culture, nature and restricted areas.']].map(([a,b])=>`<div class="card"><div class="b"><h3>${a}</h3><p class="muted">${b}</p></div></div>`).join('')}</div></div>`;

V.explore=()=>`<div class="wrap"><h2>Explore Karnataka</h2><input id="q" placeholder="Search destinations or any Karnataka district, e.g. Bidar, Coorg, falls…"><div class="chips" id="fl">${FILTERS.map(([v,l],i)=>`<button class="chip ${i?'':'on'}" data-v="${v}">${l}</button>`).join('')}</div><div class="grid g4" id="dg"><div class="empty" style="grid-column:1/-1">Loading Karnataka destinations…</div></div></div>`;

async function renderDest(){
 const q=($('#q')?.value||'').trim();
 const f=$('#fl .on')?.dataset.v||'all';
 const dg=$('#dg');
 if(!dg)return;
 try{
  const L=await Destinations.search({q,category:f});
  dg.innerHTML=L.length?L.map(d=>`<div class="card">${cardImg(d,d.name)}<div class="b"><span class="tag">${d.district?d.district+' District · ':''}${d.region} Karnataka · Best: ${d.best} · ~${INR(d.bpd)}/person/day</span><p>${d.desc}</p><p class="tag"><b>Popular:</b> ${d.attr.slice(0,3).join(', ')}</p><p class="tag"><span class="badge">Hidden Gem</span> ${d.gems.slice(0,2).join(', ')}</p><a class="btn sm" href="#plan?${encodeURIComponent(d.name)}" data-plan="${d.name}">Explore & plan</a></div></div>`).join(''):`<div class="empty" style="grid-column:1/-1"><h3>No destinations found</h3>Try a different search or filter.</div>`;
 }catch(err){
  dg.innerHTML=`<div class="empty" style="grid-column:1/-1"><h3>Unable to load destinations</h3><p>${err.message}</p></div>`;
 }
}

V.plan=()=>`<div class="wrap">${verifyBanner()}<h2>Smart Trip Planner</h2><p class="muted">Tell us about your trip and we’ll build a day-wise route with hidden gems.</p>${plannerForm(window.__pre||{})}</div>`;
V['plan-loading']=()=>`<div class="spin"></div><p class="empty">Planning your route…</p>`;

function mkExtras(p){
 const d=g(p.dest)||p.destinationDetails||{name:p.dest,dish:p.destinationDetails?.localFood||'local cuisine',lat:12.97,lng:77.59};
 const lat=d.lat??d.latitude??12.97,lng=d.lng??d.longitude??77.59,dish=d.dish||d.localFood||'local cuisine';
 const realFood=(p.foodSuggestions||[]).filter(f=>typeof f.latitude==='number'&&typeof f.longitude==='number').slice(0,2).map(f=>({n:f.name,kind:'food',lat:f.latitude,lng:f.longitude,km:2,dur:'1 h',fee:f.ratingNote||f.priceRange}));
 const realStay=(p.staySuggestions||[]).filter(s=>typeof s.latitude==='number'&&typeof s.longitude==='number').slice(0,2).map(s=>({n:s.name,kind:'hotel',lat:s.latitude,lng:s.longitude,km:2,dur:'Overnight',fee:s.ratingNote||'Stay'}));
 if(realFood.length||realStay.length)return [...realFood,...realStay];
 return[{n:`Local ${dish} eatery (sample)`,kind:'food',lat:lat+.02,lng:lng-.01,km:3,dur:'1 h',fee:'Meal ~₹150–400/person'},{n:`${d.name} sample stay`,kind:'hotel',lat:lat-.03,lng:lng+.01,km:2,dur:'Overnight',fee:'See stays below'},{n:`${d.name} sunset / viewpoint`,kind:'hangout',lat:lat+.03,lng:lng+.03,km:5,dur:'1 h',fee:'Free'}];
}

function mapSvg(p){
 const startRef=p.startCoordinates?{lat:p.startCoordinates.latitude,lng:p.startCoordinates.longitude}:(g(p.start)||{lat:12.97,lng:77.59});
 const pts=[{n:p.start,kind:'start',...startRef},...p.stops.map(s=>({...s,n:s.n})),...mkExtras(p)];
 const all=pts.filter(x=>typeof x.lat==='number'&&typeof x.lng==='number');
 const la=all.map(x=>x.lat),ln=all.map(x=>x.lng);
 const pad=.15,mnA=Math.min(...la)-pad,mxA=Math.max(...la)+pad,mnN=Math.min(...ln)-pad,mxN=Math.max(...ln)+pad;
 const W=600,H=420,X=l=>(l-mnN)/(mxN-mnN||1)*W,Y=l=>H-(l-mnA)/(mxA-mnA||1)*H;
 const col={start:'#202722',attraction:'#237A57',gem:'#C6A15B',food:'#c0392b',hotel:'#2c5fa8',hangout:'#8e44ad'},sh=k=>({start:'■',attraction:'●',gem:'★',food:'🍴',hotel:'🏨',hangout:'☕'}[k]);
 const route=[pts[0],...pts.filter(x=>x.kind==='attraction'||x.kind==='gem'||x.kind==='hangout')].map(x=>`${X(x.lng)},${Y(x.lat)}`).join(' ');
 window.__pts=pts;
 return `<div class="mapbox"><svg viewBox="0 0 ${W} ${H}" id="msv"><rect width="${W}" height="${H}" fill="none"/><polyline points="${route}" fill="none" stroke="#237A57" stroke-width="3" stroke-dasharray="7 6"/>${pts.map((x,i)=>`<g data-i="${i}" style="cursor:pointer"><circle cx="${X(x.lng)}" cy="${Y(x.lat)}" r="15" fill="${col[x.kind]}" stroke="#fff" stroke-width="2.5"/><text x="${X(x.lng)}" y="${Y(x.lat)+5}" text-anchor="middle" font-size="14" fill="#fff">${sh(x.kind)}</text></g>`).join('')}</svg><div class="pop" id="pop"><b>Tap a marker</b><br><span class="muted">Schematic map: positions are approximate, not real road routes. Legend: ■ start · ● attraction · ★ hidden gem · 🍴 food · 🏨 stay · ☕ hangout</span></div></div>`
}

const Maps={
 _leafletPromise:null,
 _activeMap:null,
 async loadConfig(){
  if(window.__mapsCfg)return window.__mapsCfg;
  try{
   const data=await apiFetch('/config/maps');
   window.__mapsCfg=data.geoapify||data.maps||{enabled:false,apiKey:null,tileStyle:'osm-bright'};
  }catch(_e){
   window.__mapsCfg={enabled:false,apiKey:null,tileStyle:'osm-bright'};
  }
  return window.__mapsCfg;
 },
 ensureLeaflet(){
  if(window.L)return Promise.resolve(true);
  if(this._leafletPromise)return this._leafletPromise;
  this._leafletPromise=new Promise(resolve=>{
   if(!document.querySelector('link[href*="leaflet.css"]')){
    const link=document.createElement('link');
    link.rel='stylesheet';
    link.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(link);
   }
   const s=document.createElement('script');
   s.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
   s.async=true;
   s.onload=()=>resolve(Boolean(window.L));
   s.onerror=()=>resolve(false);
   document.head.appendChild(s);
  });
  return this._leafletPromise;
 },
 externalUrl(p){
  const startRef=p.startCoordinates?{lat:p.startCoordinates.latitude,lng:p.startCoordinates.longitude}:(g(p.start)||{lat:12.97,lng:77.59});
  const dList=(p.destinationsDetails&&p.destinationsDetails.length?p.destinationsDetails:[g(p.destinations?.[0]||p.dest)||p.destinationDetails]).filter(Boolean);
  const lastD=dList[dList.length-1];
  const destLat=lastD?.lat??lastD?.latitude??startRef.lat;
  const destLng=lastD?.lng??lastD?.longitude??startRef.lng;
  return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${startRef.lat},${startRef.lng};${destLat},${destLng}`;
 },
 async render(p){
  const wrap=$('#mapbox-wrap');
  if(!wrap)return;
  const [hasLeaflet,cfg]=await Promise.all([this.ensureLeaflet(),this.loadConfig()]);
  const mapEl=$('#lmap');
  if(!hasLeaflet||!mapEl){
   wrap.innerHTML=mapSvg(p)+`<div class="mapfoot"><span>Schematic preview (Leaflet failed to load)</span><a class="btn sm ghost" style="color:var(--e)" href="${this.externalUrl(p)}" target="_blank" rel="noopener">Open Route Map ↗</a></div>`;
   const msv=$('#msv');
   if(msv)msv.onclick=e=>{
    const gEl=e.target.closest('g[data-i]');if(!gEl)return;
    const x=window.__pts[+gEl.dataset.i];
    $('#pop').innerHTML=`<b>${x.n}</b> ${x.kind==='gem'?'<span class="badge">Hidden Gem</span>':''}<br>${x.kind==='start'?'Starting point':`~${x.km} km from previous stop (est.) · Visit: ${x.dur}<br>Entry: ${x.fee}`}<br><span class="muted">Sample info, approximate coordinates.</span>`;
   };
   return;
  }

  if(this._activeMap){
   this._activeMap.remove();
   this._activeMap=null;
  }

  const startRef=p.startCoordinates?{lat:p.startCoordinates.latitude,lng:p.startCoordinates.longitude}:(g(p.start)||{lat:12.97,lng:77.59});
  const pts=[{n:p.start,kind:'start',...startRef},...p.stops].filter(x=>typeof x.lat==='number'&&typeof x.lng==='number');
  const col={start:'#202722',attraction:'#237A57',gem:'#C6A15B',food:'#c0392b',hotel:'#2c5fa8',hangout:'#8e44ad'};
  const destCenter=[pts[1]?.lat||startRef.lat,pts[1]?.lng||startRef.lng];

  const map=L.map(mapEl,{scrollWheelZoom:false}).setView(destCenter,9);
  this._activeMap=map;

  const isRetina=window.devicePixelRatio>1;
  const tileUrl=(cfg.enabled&&cfg.apiKey)
   ?`https://maps.geoapify.com/v1/tile/${cfg.tileStyle||'osm-bright'}/{z}/{x}/{y}${isRetina?'@2x':''}.png?apiKey=${encodeURIComponent(cfg.apiKey)}`
   :'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const attribution=(cfg.enabled&&cfg.apiKey)
   ?'Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noopener">Geoapify</a> | © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
   :'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';

  L.tileLayer(tileUrl,{attribution,maxZoom:19}).addTo(map);

  const boundsPts=[];
  if(Array.isArray(p.routeCoordinates)&&p.routeCoordinates.length>=2){
   const line=L.polyline(p.routeCoordinates,{color:'#237A57',weight:5,opacity:0.9}).addTo(map);
   map.fitBounds(line.getBounds(),{padding:[24,24]});
  }else{
   const routeStops=pts.filter(x=>x.kind==='start'||x.kind==='attraction'||x.kind==='gem').map(s=>[s.lat,s.lng]);
   if(routeStops.length>=2){
    L.polyline(routeStops,{color:'#237A57',weight:3,opacity:0.8,dashArray:'7 6'}).addTo(map);
   }
  }

  pts.forEach(x=>{
   const pos=[x.lat,x.lng];
   boundsPts.push(pos);
   const marker=L.circleMarker(pos,{
    radius:x.kind==='gem'?9:7,
    fillColor:col[x.kind]||'#237A57',
    color:'#ffffff',
    weight:2,
    opacity:1,
    fillOpacity:0.95
   }).addTo(map);

   const badge=x.kind==='gem'?' <span style="background:#C6A15B;color:#1b1b1b;padding:1px 7px;border-radius:99px;font-size:11px;font-weight:700">Hidden Gem</span>':'';
   const meta=x.kind==='start'?'Starting point':`~${x.km} km · Visit: ${x.dur}<br>Entry: ${x.fee}`;
   const permit=x.requiresPermission?`<br><small style="color:#7a1f14"><b>Note:</b> ${x.accessNote||'Permission or guide may be required.'}</small>`:'';
   marker.bindPopup(`<div style="font-family:Inter,sans-serif;max-width:230px;color:#202722"><b>${x.n}</b>${badge}<br><small>${meta}</small>${permit}</div>`);
  });

  // Route-adjacent Restaurants/Cafes (highlighted on route) & Optional Hotels layer
  const routeFoods=(p.routeRestaurants&&p.routeRestaurants.length)?p.routeRestaurants:(p.foodSuggestions||[]).filter(f=>typeof f.latitude==='number'&&typeof f.longitude==='number');
  const routeHotels=(p.routeHotels&&p.routeHotels.length)?p.routeHotels:(p.staySuggestions||[]).filter(h=>typeof h.latitude==='number'&&typeof h.longitude==='number');

  const foodLayer=L.layerGroup();
  routeFoods.forEach(r=>{
   if(typeof r.latitude!=='number'||typeof r.longitude!=='number')return;
   const distTxt=typeof r.distanceFromRouteKm==='number'?`<b>~${r.distanceFromRouteKm} km from route</b><br>`:'';
   const link=r.mapUrl?`<br><a href="${r.mapUrl}" target="_blank" rel="noopener">Open in Map ↗</a>`:'';
   L.circleMarker([r.latitude,r.longitude],{radius:7,fillColor:'#c0392b',color:'#fff',weight:2,fillOpacity:0.95})
    .bindPopup(`<div style="font-family:Inter,sans-serif;max-width:230px;color:#202722"><b>🍽 ${r.name}</b><br><small>${distTxt}${r.cuisine||''}${r.address?'<br>'+r.address:''}</small>${link}</div>`)
    .addTo(foodLayer);
  });

  const hotelLayer=L.layerGroup();
  routeHotels.forEach(h=>{
   if(typeof h.latitude!=='number'||typeof h.longitude!=='number')return;
   const distTxt=typeof h.distanceFromRouteKm==='number'?`<b>~${h.distanceFromRouteKm} km from route</b><br>`:'';
   const link=h.mapUrl?`<br><a href="${h.mapUrl}" target="_blank" rel="noopener">Open in Map ↗</a>`:'';
   L.circleMarker([h.latitude,h.longitude],{radius:7,fillColor:'#2c5fa8',color:'#fff',weight:2,fillOpacity:0.95})
    .bindPopup(`<div style="font-family:Inter,sans-serif;max-width:230px;color:#202722"><b>🏨 ${h.name}</b> (${h.category||'Stay'})<br><small>${distTxt}${h.address||''}</small>${link}</div>`)
    .addTo(hotelLayer);
  });

  const togFood=$('#tog-food'),togHotel=$('#tog-hotel');
  if(!togFood||togFood.checked)foodLayer.addTo(map);
  if(togHotel&&togHotel.checked)hotelLayer.addTo(map);

  if(togFood)togFood.onchange=()=>togFood.checked?foodLayer.addTo(map):map.removeLayer(foodLayer);
  if(togHotel)togHotel.onchange=()=>togHotel.checked?hotelLayer.addTo(map):map.removeLayer(hotelLayer);

  if(!(Array.isArray(p.routeCoordinates)&&p.routeCoordinates.length>=2)&&boundsPts.length){
   map.fitBounds(boundsPts,{padding:[24,24]});
  }
  setTimeout(()=>map.invalidateSize(),120);
 }
};

V.plan_result=p=>{
 const primaryName=p.destinations?.[0]||p.dest;
 const d=g(primaryName)||p.destinationDetails||{name:primaryName,region:'Malnad',dish:'local cuisine',gems:[],image:'assets/mountains.jpg'};
 const f=p.form;
 const dish=d.dish||p.destinationDetails?.localFood||'local cuisine';
 const gemList=(p.hiddenGems&&p.hiddenGems.length?p.hiddenGems:(d.gemDetails||d.gems.map(x=>({name:x}))));
 const eat=p.foodSuggestions&&p.foodSuggestions.length
  ?p.foodSuggestions
  :[{name:'Local '+dish+' house',cuisine:'Local cuisine',priceRange:'₹150–400',ratingNote:'Rating: not verified',isVerified:false},{name:'Estate-side café',cuisine:'Café / snacks',priceRange:'₹100–300',ratingNote:'Rating: not verified',isVerified:false},{name:'Highway family restaurant',cuisine:'South Indian meals',priceRange:'₹120–350',ratingNote:'Rating: not verified',isVerified:false}];
 const hot=p.staySuggestions&&p.staySuggestions.length
  ?p.staySuggestions
  :{Budget:[{name:'Backpacker hostel (sample)',amenities:'Wi-Fi, shared bath',estimatedNightlyRate:900,isVerified:false},{name:'Homestay (sample)',amenities:'Meals, garden',estimatedNightlyRate:1500,isVerified:false}],Standard:[{name:'Mid-range hotel (sample)',amenities:'AC, breakfast, parking',estimatedNightlyRate:2400,isVerified:false},{name:'Family homestay (sample)',amenities:'Home food, views',estimatedNightlyRate:2000,isVerified:false}],Premium:[{name:'Premium resort (sample)',amenities:'Pool, spa, restaurant',estimatedNightlyRate:6500,isVerified:false},{name:'Boutique estate stay (sample)',amenities:'Guided walks, meals',estimatedNightlyRate:5500,isVerified:false}]}[p.tier];
 const hasRealFood=eat.some(e=>e.isVerified);
 const hasRealStay=hot.some(h=>h.isVerified);
 const tts=p.travelTimeSummary;
 const routeFoodCount=(p.routeRestaurants||[]).length;
 const routeHotelCount=(p.routeHotels||[]).length;

 return `<div class="wrap"><span class="badge">${p.tier.toUpperCase()} PLAN</span>${p.destinationSource==='geoapify_places_live'||p.destinationSource==='hybrid'?' <span class="badge" style="background:var(--e);color:#fff">LIVE PLACES</span>':''}<h2>Your trip to ${p.dest}</h2>
 <div class="stats">${[['From',p.start],['Days',f.days],['Travellers',f.travellers],['Est. distance','~'+Math.round(p.dist)+' km'],['Travel time (one-way)',tts?.oneWayTravelText||p.estimatedTravelDuration||'—'],['Est. total',INR(p.total)]].map(([a,b])=>`<div class="stat"><span class="tag">${a}</span><b>${b}</b></div>`).join('')}</div>
 ${tts?`<div class="time-panel"><div><b>🕒 Travel Time Breakdown</b></div><div>One-way travel: <b>~${tts.oneWayTravelText}</b> (~${tts.oneWayDistanceKm} km)</div><div>Round-trip travel: <b>~${tts.roundTripTravelText}</b> (~${tts.totalRoundTripDistanceKm} km)</div><div>Sightseeing: <b>~${tts.totalSightseeingHours} hr</b> (${p.stops.length} stops)</div></div>`:''}
 ${tts?.feasibilityWarning?`<div class="warn-box"><b>⚠️ Tight Schedule / Feasibility Warning:</b> ${tts.feasibilityWarning}</div>`:''}
 <div class="note">${p.distanceSource&&p.distanceSource.startsWith('geoapify')?'Road route and travel duration powered by Geoapify Routing API. Fares and room rates are estimates.':'All costs and distances are sample estimates, not live data. Verify before booking.'}</div>
 <div class="tabs"><button class="btn sm" id="sv">${p.id?'Update saved trip':'Save this trip'}</button><a class="btn sm ghost" href="#budget" style="color:var(--e)">Budget breakdown</a></div>
 <div class="two"><div><h3>Day-wise itinerary</h3>${p.days.map(x=>`<div class="day"><h3>Day ${x.day}${x.destination?` · ${x.destination}`:''}</h3>${x.slots.map(s=>`<div class="slot"><b>${s.t}</b><div>${s.n} ${s.kind==='gem'?'<span class="badge">Hidden Gem</span>':''}<div class="tag">~${s.km} km · ~${Math.round(s.km*2.2)} min · stay ${s.dur}</div></div></div>`).join('')}<p class="tag">🍽 ${x.food}</p></div>`).join('')}</div>
 <div><h3>Route map</h3><div id="mapbox-wrap"><div class="mapbox"><div id="lmap"></div><div class="mapfoot"><div class="map-toggles"><label><input type="checkbox" id="tog-food" checked> 🍽 Restaurants/Cafés along route (${routeFoodCount})</label><label><input type="checkbox" id="tog-hotel"> 🏨 Hotels along route (${routeHotelCount}, optional)</label></div><a class="btn sm ghost" style="color:var(--e)" href="${Maps.externalUrl(p)}" target="_blank" rel="noopener">Open Route Map ↗</a></div></div></div></div></div>
 <h3>Hidden gems near ${p.dest}</h3><div class="grid g4">${gemList.map(x=>{
  const gemDest=g(x.destinationName)||d;
  const gemName=typeof x==='string'?x:x.name;
  const gemDesc=x.description||`Less-visited spot near ${gemDest.name}. Check access rules and respect restricted areas.`;
  const coords=(typeof x.latitude==='number'&&typeof x.longitude==='number')?`<div class="tag">Coords (approx): ${x.latitude}, ${x.longitude}</div>`:'';
  const permit=x.requiresPermission?`<div class="note" style="margin:6px 0 0"><b>Permission / guide:</b> ${x.accessNote||'Prior permission or local guide required.'}</div>`:'';
  return `<div class="card" style="border-color:var(--gold)">${cardImg(gemDest,`<span class="badge">${x.destinationName||'Hidden Gem'}</span>`,'height:90px;')}<div class="b"><b>${gemName}</b><p class="tag">${gemDesc}</p>${coords}${permit}</div></div>`;
 }).join('')}</div>
 <h3 style="margin-top:30px">Restaurants & cafés closest to route ${hasRealFood?'(Geoapify Places)':'(estimates)'}</h3><div class="grid g4">${eat.map(e=>`<div class="card"><div class="b"><b>${e.name}</b><p class="tag">${e.address||e.cuisine} ${typeof e.distanceFromRouteKm==='number'?`· <b>${e.distanceFromRouteKm} km off route</b>`:''}<br>Signature: ${dish}<br>${e.ratingNote||'Rating: not verified'}</p>${(e.mapUrl||e.googleMapsUrl)?`<a class="btn sm ghost" style="color:var(--e)" href="${e.mapUrl||e.googleMapsUrl}" target="_blank" rel="noopener">View on Map ↗</a>`:''}</div></div>`).join('')}</div>
 <h3 style="margin-top:30px">Hotels & stays along route / destination (${p.tier}) ${hasRealStay?'(Geoapify Places)':'(estimates)'}</h3><div class="grid g4">${hot.map(h=>`<div class="card">${cardImg(d,'','height:90px;')}<div class="b"><b>${h.name}</b><p class="tag">~${INR(h.estimatedNightlyRate)}/night (est.) ${typeof h.distanceFromRouteKm==='number'?`· <b>${h.distanceFromRouteKm} km off route</b>`:''}<br>${h.address||h.amenities||''}<br>${h.ratingNote||'Rating: not verified'}</p>${(h.mapUrl||h.googleMapsUrl)?`<a class="btn sm ghost" style="color:var(--e)" href="${h.mapUrl||h.googleMapsUrl}" target="_blank" rel="noopener">View on Map ↗</a>`:''}</div></div>`).join('')}</div>
 <h3 style="margin-top:30px">Responsible travel</h3><div class="note">${p.responsibleTravel||'Carry your waste back, avoid plastics, stay on marked trails, honour temple and village customs, and never enter forest or restricted zones without permission.'}</div></div>`;
};

V.budget=()=>{const p=store.get('fp_last',null)||JSON.parse(sessionStorage.getItem('fp_plan')||'null');if(!p)return `<div class="wrap"><div class="empty"><h3>No plan yet</h3><a class="btn" href="#plan">Plan a trip</a></div></div>`;
 const f=p.form,c=p.cost,cols=['#123D32','#237A57','#C6A15B','#8fb9a2','#E8DFC9','#7a8a80'],ent=Object.entries(c);let a=0;
 const arcs=ent.map(([k,v],i)=>{const s=v/(p.total||1)*2*Math.PI,x1=Math.sin(a)*80,y1=-Math.cos(a)*80;a+=s;const x2=Math.sin(a)*80,y2=-Math.cos(a)*80;return `<path d="M${x1} ${y1}A80 80 0 ${s>Math.PI?1:0} 1 ${x2} ${y2}" stroke="${cols[i]}" stroke-width="30" fill="none"/>`}).join('');
 const rem=f.budget-p.total;
 return `<div class="wrap"><h2>Smart budget breakdown</h2><p class="muted">${p.dest} · ${f.days} days · ${f.travellers} travellers · estimates only</p>
 <div class="stats">${[['Estimated total',INR(p.total)],['Per person',INR(p.total/f.travellers)],['Per day',INR(p.total/f.days)],['Budget remaining',(rem<0?'−':'')+INR(Math.abs(rem))]].map(([a,b],i)=>`<div class="stat"><span class="tag">${a}</span><b style="${i==3&&rem<0?'color:#c0392b':''}">${b}</b></div>`).join('')}</div>
 ${rem<0?`<div class="note" style="background:#f6d8d3;color:#7a1f14">This plan exceeds your budget by ${INR(-rem)}. Try fewer days, a cheaper mode, or fewer travellers.</div>`:''}
 <div class="two" style="margin-top:20px"><div class="card" style="padding:20px"><svg viewBox="-110 -110 220 220" style="max-width:280px;display:block;margin:auto">${arcs}<text text-anchor="middle" y="6" font-size="15" fill="currentColor" font-weight="600">${INR(p.total)}</text></svg></div>
 <div class="card" style="padding:20px">${ent.map(([k,v],i)=>`<div style="margin-bottom:12px"><div style="display:flex;justify-content:space-between"><span><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${cols[i]}"></i> ${k}</span><b>${INR(v)}</b></div><div class="bar"><i style="width:${v/(p.total||1)*100}%;background:${cols[i]}"></i></div></div>`).join('')}</div></div>
 <h3 style="margin-top:26px">Adjust and regenerate</h3><form id="bf" class="grid g3"><div><label>New total budget (₹)</label><input name="budget" type="number" min="1000" step="500" value="${f.budget}"></div><div><label>Style</label><select name="style"><option value="">Keep current</option><option value="Budget">Budget-friendly</option><option value="Standard">Standard</option><option value="Premium">Premium</option></select></div><div style="align-self:end"><button class="btn">Regenerate itinerary</button></div></form></div>`};

V.trips=()=>{if(!Auth.cur())return needLogin();return `<div class="wrap"><h2>My Trips</h2><div id="trips-box"><div class="spin"></div><p class="empty">Loading your saved trips…</p></div></div>`};

async function renderTrips(){
 const box=$('#trips-box');
 if(!box)return;
 try{
  const T=await Trips.all();
  window.__savedTrips=T;
  box.innerHTML=T.length?`<div class="grid g4">${T.map(t=>{const td=g(t.destinations?.[0]||t.dest)||t.destinationDetails;return `<div class="card">${cardImg(td,t.dest)}<div class="b"><b>${t.form.days} days · ${t.form.travellers} travellers</b><p class="tag">From ${t.start} · est. ${INR(t.total)}<br>Saved ${new Date(t.created).toLocaleDateString('en-IN')}</p><div class="tabs"><button class="btn sm" data-open="${t.id}">Open</button><button class="btn sm ghost" style="color:var(--e)" data-edit="${t.id}">Edit</button><button class="btn sm ghost" style="color:#c0392b" data-del="${t.id}">Delete</button></div></div></div>`}).join('')}</div>`:`<div class="empty"><h3>No saved trips yet</h3><p>Generate a plan and press “Save this trip”.</p><a class="btn" href="#plan">Plan a trip</a></div>`;
 }catch(err){
  box.innerHTML=`<div class="empty"><h3>Could not load saved trips</h3><p>${err.message}</p></div>`;
 }
}

function needLogin(){return `<div class="wrap"><div class="empty"><h3>Please log in</h3><p>Log in to save and view your journeys.</p><a class="btn" href="#login">Log in</a></div></div>`}
V.about=()=>`<div class="wrap"><h2>About Footprint</h2><p style="font-size:19px;max-width:760px">Footprint was created to make travel more meaningful. We believe that every destination has stories beyond its famous attractions. Our mission is to help travellers discover hidden gems, explore local culture, travel responsibly, and make unforgettable memories.</p><div class="grid g4">${[['Our mission','Make every Karnataka journey richer than the guidebook.'],['Our vision','A travel companion that turns every trip into a footprint worth leaving.'],['Hidden-gem discovery','Quiet spots beside the famous ones.'],['Smart itinerary planning','Day-wise routes with less backtracking.'],['Budget-conscious travel','Plans that respect what you can spend.'],['Responsible tourism','Respect for people, forests and restricted areas.']].map(([a,b])=>`<div class="card"><div class="b"><h3>${a}</h3><p class="muted">${b}</p></div></div>`).join('')}</div></div>`;

function authView(reg){return `<div class="auth"><div class="pic"><h1>${reg?'Begin your journey.':'Your next adventure starts here.'}</h1><p>FOOTPRINT – Every Journey Leaves a Footprint.</p></div><form id="af" novalidate><h2>${reg?'Create account':'Welcome back'}</h2>${reg?'<label>Full name</label><input name="name" autocomplete="name">':''}<label style="margin-top:10px">Email</label><input name="email" type="email" autocomplete="email"><label style="margin-top:10px">Password</label><div style="position:relative"><input name="pw" type="password" autocomplete="${reg?'new-password':'current-password'}"><button type="button" id="eye" class="chip" style="position:absolute;right:6px;top:5px;padding:4px 10px">Show</button></div>${reg?'<label style="margin-top:10px">Confirm password</label><input name="pw2" type="password">':'<p style="font-size:14px"><label style="text-transform:none;font-size:14px;display:flex;gap:6px;align-items:center"><input type="checkbox" name="rem" style="width:auto"> Remember me</label></p>'}<div class="err" id="ae"></div><button class="btn" style="width:100%">${reg?'Create account':'Log in'}</button><div class="auth-divider">or verify with Google</div><div id="google-auth-slot"></div><p class="muted">${reg?'Have an account? <a href="#login">Log in</a>':'New here? <a href="#register">Create an account</a>'}</p></form></div>`}
V.login=()=>authView(0);V.register=()=>authView(1);

V.admin=()=>{
 const u=Auth.cur();
 if(!u)return needLogin();
 if(u.role!=='admin')return `<div class="wrap"><div class="empty"><h3>Admin access required</h3><p>Log in with the Footprint admin account to manage users and places.</p><a class="btn" href="#home">Go home</a></div></div>`;
 return `<div class="wrap"><span class="badge">ADMIN PANEL</span><h2>Manage Footprint</h2><div id="admin-box"><div class="spin"></div><p class="empty">Loading admin dashboard…</p></div></div>`;
};

async function renderAdmin(){
 const box=$('#admin-box'),u=Auth.cur();
 if(!box||!u||u.role!=='admin')return;
 try{
  const [{users},dests]=await Promise.all([Admin.users(),Destinations.loadAll()]);
  box.innerHTML=`<div class="two" style="margin-top:16px">
   <div class="card"><div class="b">
    <h3>Add User Account</h3>
    <form id="adm-add-user" novalidate>
     <label>Full name</label><input name="fullName" required>
     <label style="margin-top:8px">Email</label><input name="email" type="email" required>
     <label style="margin-top:8px">Password (min 8 chars)</label><input name="password" type="password" required>
     <label style="margin-top:8px">Role</label><select name="role"><option value="user">user</option><option value="admin">admin</option></select>
     <div class="err" id="adm-uerr"></div>
     <button class="btn sm">Create User</button>
    </form>
    <h3 style="margin-top:24px">Registered Users (${users.length})</h3>
    <div id="adm-users">${users.map(x=>`<div class="slot" style="justify-content:space-between;align-items:center"><div><b>${x.fullName}</b> <span class="badge">${x.role}</span><div class="tag">${x.email}</div></div>${x.id===u.id?'<span class="tag">(You)</span>':`<button class="btn sm ghost" style="color:#c0392b" data-del-user="${x.id}">Delete</button>`}</div>`).join('')}</div>
   </div></div>
   <div class="card"><div class="b">
    <h3>Add Custom Place to Explore Karnataka</h3>
    <form id="adm-add-dest" novalidate>
     <div class="grid g3">
      <div><label>Place name</label><input name="name" placeholder="e.g. Kemmannugundi Ridge" required></div>
      <div><label>District</label><input name="district" placeholder="e.g. Chikkamagaluru" required></div>
      <div><label>Region</label><select name="region"><option>Malnad</option><option>Coastal</option><option>North</option><option>South</option></select></div>
      <div><label>Best season</label><input name="bestSeason" value="Oct–Mar"></div>
      <div><label>Avg daily budget (₹)</label><input name="averageDailyBudget" type="number" min="500" value="2200"></div>
      <div><label>Categories (comma-sep)</label><input name="tags" placeholder="mountain, waterfall, budget" value="mountain, budget"></div>
      <div><label>Latitude (optional if Geoapify set)</label><input name="latitude" type="number" step="any" placeholder="13.54"></div>
      <div><label>Longitude (optional if Geoapify set)</label><input name="longitude" type="number" step="any" placeholder="75.75"></div>
      <div><label>Local food</label><input name="localFood" placeholder="e.g. Akki rotti"></div>
     </div>
     <label style="margin-top:8px">Popular attractions (comma-separated)</label><input name="popularAttractions" placeholder="Z Point, Rock Garden, Hebbe Falls">
     <label style="margin-top:8px">Hidden gems (comma-separated)</label><input name="hiddenGems" placeholder="Shanti Falls, Kallathigiri trail">
     <label style="margin-top:8px">Photo URL (optional, auto-fetched if blank)</label><input name="image" placeholder="https://...">
     <label style="margin-top:8px">Description</label><input name="description" placeholder="Short overview of this place">
     <div class="err" id="adm-derr"></div>
     <button class="btn sm gold">Add Place to Explore Karnataka</button>
    </form>
    <p class="tag" style="margin-top:16px">Currently <b>${dests.length}</b> destinations live in Explore Karnataka.</p>
   </div></div>
  </div>`;

  $('#adm-add-user').onsubmit=async e=>{
   e.preventDefault();
   const v=Object.fromEntries(new FormData(e.target));
   $('#adm-uerr').textContent='';
   try{
    await Admin.createUser(v);
    toast('User account created');
    renderAdmin();
   }catch(err){$('#adm-uerr').textContent=err.message;}
  };

  $('#adm-users').onclick=async e=>{
   const id=e.target.dataset.delUser;
   if(!id)return;
   try{
    await Admin.deleteUser(id);
    toast('User deleted');
    renderAdmin();
   }catch(err){toast(err.message);}
  };

  $('#adm-add-dest').onsubmit=async e=>{
   e.preventDefault();
   const v=Object.fromEntries(new FormData(e.target));
   $('#adm-derr').textContent='';
   try{
    await Admin.createDestination(v);
    toast('Custom place added to Explore Karnataka');
    renderAdmin();
   }catch(err){$('#adm-derr').textContent=err.message;}
  };
 }catch(err){
  box.innerHTML=`<div class="empty"><h3>Could not load admin dashboard</h3><p>${err.message}</p></div>`;
 }
}

function navRender(){
 const u=Auth.cur(),h=(location.hash.slice(1)||'login').split('?')[0];
 if(!u){
  $('#links').innerHTML=`<a class="l ${h!=='register'?'on':''}" href="#login">Log in</a><a class="btn sm gold" href="#register">Register</a>`;
  $('#links').classList.remove('open');
  return;
 }
 const L=[['home','Home'],['explore','Explore Karnataka'],['plan','Plan a Trip'],['trips','My Trips'],['about','About Us']];
 if(u.role==='admin')L.push(['admin','Admin']);
 const badge=u.isVerified?' ✓':'';
 $('#links').innerHTML=L.map(([k,l])=>`<a class="l ${h===k?'on':''}" href="#${k}">${l}</a>`).join('')+`<a class="l" href="${u.role==='admin'?'#admin':'#trips'}">👤 ${(u.name||'Traveller').split(' ')[0]}${badge}</a><a class="l" href="#" id="lo">Logout</a>`;
 $('#links').classList.remove('open');
 const lo=$('#lo');
 if(lo)lo.onclick=async e=>{e.preventDefault();await Auth.logout();toast('Logged out');location.hash='login';route()};
}

function bindAuthForm(reg){
 const af=$('#af');
 if(!af)return;
 $('#eye').onclick=e=>{const i=af.pw;i.type=i.type==='password'?'text':'password';e.target.textContent=i.type==='password'?'Show':'Hide'};
 GoogleAuth.mountButton('google-auth-slot',reg?'Verify & Sign up with Google':'Verify / Sign in with Google');
 af.onsubmit=async e=>{
  e.preventDefault();
  const v=Object.fromEntries(new FormData(af)),err=m=>($('#ae').textContent=m);
  err('');
  if(reg&&(v.name||'').trim().length<2)return err('Enter your full name.');
  if(!/^\S+@\S+\.\S+$/.test(v.email||''))return err('Enter a valid email address.');
  if((v.pw||'').length<8)return err('Password must be at least 8 characters.');
  if(reg&&v.pw!==v.pw2)return err('Passwords do not match.');
  try{
   reg?await Auth.register(v.name.trim(),v.email,v.pw,v.pw2):await Auth.login(v.email,v.pw,v.rem);
   toast(reg?'Account created. Welcome!':'Logged in');
   location.hash='home';
  }catch(x){err(x.message)}
 };
}

function route(){
 const u=Auth.cur();
 const raw=location.hash.slice(1)||(u?'home':'login'),h=raw.split('?')[0],query=raw.split('?')[1]||'';
 const app=$('#app');

 // Gate the entire app behind login: landing page shows ONLY login (or register if clicked)
 if(!u&&h!=='login'&&h!=='register'){
  if(location.hash!=='#login')history.replaceState(null,'','#login');
  navRender();window.scrollTo(0,0);
  app.innerHTML=V.login();
  bindAuthForm(false);
  return;
 }
 if(u&&(h==='login'||h==='register')){
  location.hash='home';
  return;
 }

 navRender();window.scrollTo(0,0);

 if(h==='plan-loading'){app.innerHTML=V['plan-loading']();return}

 if(h==='result'){
  const p=store.get('fp_last',null);
  if(!p){location.hash='plan';return}
  app.innerHTML=V.plan_result(p);
  $('#sv').onclick=async()=>{
   if(!Auth.cur()){toast('Please log in to save trips');location.hash='login';return}
   const btn=$('#sv');btn.disabled=true;
   try{
    const saved=await Trips.save(p);
    store.set('fp_last',saved);
    sessionStorage.setItem('fp_plan',JSON.stringify(saved));
    toast(p.id?'Trip updated in My Trips ✓':'Trip saved to My Trips ✓');
    btn.textContent='Update saved trip';
   }catch(err){
    toast(err.message);
   }finally{
    btn.disabled=false;
   }
  };
  Maps.render(p);
  return;
 }

 if(V[h]){
  window.__pre=h==='plan'?{dest:decodeURIComponent(query)}:(h==='plan-edit'?window.__edit:null);
  app.innerHTML=V[h]();
 }else if(h==='plan-edit'){
  window.__pre=window.__edit;
  app.innerHTML=V.plan();
  bindPlanner();
  return;
 }else{
  app.innerHTML=`<div class="wrap"><div class="empty"><h3>Page not found</h3><a class="btn" href="#home">Go home</a></div></div>`;
  return;
 }

 if(h==='home'||h==='plan'){
  bindPlanner();
  if($('#google-verify-inline'))GoogleAuth.mountButton('google-verify-inline','Verify with Google');
 }
 if(h==='admin')renderAdmin();

 if(h==='explore'){
  renderDest();
  let t;
  $('#q').oninput=()=>{clearTimeout(t);t=setTimeout(renderDest,180)};
  $('#fl').onclick=e=>{
   if(!e.target.dataset.v)return;
   $('#fl .on').classList.remove('on');
   e.target.classList.add('on');
   renderDest();
  };
 }

 if(h==='budget'){
  const bf=$('#bf');
  if(bf)bf.onsubmit=async e=>{
   e.preventDefault();
   const v=Object.fromEntries(new FormData(bf));
   const o=store.get('fp_last',null)||JSON.parse(sessionStorage.getItem('fp_plan'));
   const f={...o.form,budget:Math.max(1000,+v.budget)};
   try{
    const np=await Planner.regenerate(f,v.style||'',o.id||null);
    store.set('fp_last',np);
    sessionStorage.setItem('fp_plan',JSON.stringify(np));
    toast('Itinerary regenerated');
    route();
   }catch(err){
    toast(err.message);
   }
  };
 }

 if(h==='trips'){
  renderTrips();
  app.onclick=async e=>{
   const t=e.target.dataset;
   if(t.del){
    try{await Trips.del(t.del);toast('Trip deleted');renderTrips()}catch(err){toast(err.message)}
   }
   if(t.open){
    try{
     const trip=await Trips.getOne(t.open);
     store.set('fp_last',trip);
     location.hash='result';
    }catch(err){toast(err.message)}
   }
   if(t.edit){
    const trip=(window.__savedTrips||[]).find(x=>x.id===t.edit);
    if(trip){
     window.__edit=trip.form;
     window.__editTripId=trip.id;
     location.hash='plan-edit';
    }
   }
  };
 }

 if(h==='login'||h==='register'){
  bindAuthForm(h==='register');
 }
}

document.addEventListener('click',e=>{const a=e.target.closest('[data-plan]');if(a){window.__editTripId=null;window.__pre={dest:a.dataset.plan}}});
$('#burger').onclick=()=>$('#links').classList.toggle('open');
window.addEventListener('hashchange',route);

/* Boot: load destinations from MongoDB and verify any existing auth session */
(async function init(){
 try{
  await Promise.allSettled([Destinations.loadAll(),Auth.sync()]);
  const dl=$('#dl');
  if(dl&&D.length)dl.innerHTML=D.map(d=>`<option value="${d.name}">`).join('');
 }catch(_e){}
 route();
})();
