export const kinds={meal:'Meal',mood:'Mood',journal:'Journal',exercise:'Exercise',water:'Water',symptoms:'Symptoms',supplement:'Supplement',barrier:'Question',custom:'Custom'};
export const supplementTypes = {
  curcumin: 'Turmeric / curcumin',
  'vitamin-d': 'Vitamin D',
  'vitamin-b12': 'Vitamin B12',
  iron: 'Iron',
  'omega-3': 'Omega-3',
  multivitamin: 'Multivitamin',
  other: 'Other',
};
export const supplementUnits = ['mg', 'mcg', 'g', 'IU', 'mL', 'capsules', 'tablets', 'drops', 'scoops', 'servings'];
export const defaults=[
  {id:'usual-oats',label:'Oats & banana',description:'Oats and banana',mealType:'Breakfast',portion:null},
  {id:'usual-rice',label:'Rice bowl',description:'Rice bowl',mealType:'Lunch',portion:null},
  {id:'usual-eggs',label:'Eggs & toast',description:'Eggs and toast',mealType:'Breakfast',portion:null}
];
export function todayLocal(now=new Date()){return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;}
export function ensureRecords(s){s.trackerEntries=Array.isArray(s.trackerEntries)?s.trackerEntries:[];s.usualMeals=Array.isArray(s.usualMeals)?s.usualMeals:defaults.map(x=>({...x}));s.aiDrafts=(Array.isArray(s.aiDrafts)?s.aiDrafts:[]).filter(d=>d&&Object.hasOwn(kinds,d.kind)).map(d=>({...blankEntry(d.kind,d.date||todayLocal()),...d}));return s;}
export function validDate(date){return typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&!Number.isNaN(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;}
export function entryDate(r){return r.date||r.demoDate||r.at?.slice(0,10)||'';}
const timeLabel=time=>{if(!time||!/^\d{2}:\d{2}$/.test(time))return 'Time not recorded';const [h,m]=time.split(':').map(Number);return `${h%12||12}:${String(m).padStart(2,'0')} ${h>=12?'PM':'AM'}`;};
export function listEntries(s,{date=null,kind='all'}={}){
  ensureRecords(s);
  const entries=[
    ...(s.meals||[]).map(r=>({id:r.id,kind:'meal',date:entryDate(r),description:r.title,notes:r.note||'',mealType:r.type,portion:r.portion??null,time:/^\d{2}:\d{2}$/.test(r.localTime||'')?r.localTime:null,at:r.recordedAt||r.at,raw:r})),
    ...(s.checkins||[]).map(r=>({id:r.id,kind:'symptoms',date:entryDate(r),description:r.note||'Symptom check-in',notes:'',energy:r.energy??null,pain:r.pain??null,stools:r.stools??null,blood:r.blood??null,adherence:r.adherence??null,at:r.at,raw:r})),
    ...(s.barriers||[]).map(r=>({id:r.id,kind:'barrier',date:entryDate(r),description:r.text,notes:r.detail||'',at:r.at,raw:r})),
    ...s.trackerEntries.map(r=>({...r,raw:r}))
  ];
  return entries.filter(r=>(!date||r.date===date)&&(kind==='all'||r.kind===kind)).sort((a,b)=>(b.at||b.date||'').localeCompare(a.at||a.date||''));
}
export function supplementEntries(state) {
  const entries = Array.isArray(state.trackerEntries) ? state.trackerEntries : [];
  return entries
    .filter(entry => entry?.kind === 'supplement' && validDate(entry.date))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? '').localeCompare(a.time ?? ''));
}

export function supplementDetails(entry) {
  const unit = entry.quantity === 1 && entry.unit?.endsWith('s') ? entry.unit.slice(0, -1) : entry.unit;
  return [
    supplementTypes[entry.supplementType],
    entry.quantity != null ? `${entry.quantity} ${unit}` : 'Amount unknown',
    entry.formulation,
  ].filter(Boolean).join(' · ');
}

export function validateEntry(e){
  if(!e||!Object.hasOwn(kinds,e.kind))throw new Error('Choose what you’d like to track.');
  if(!validDate(e.date))throw new Error('Please choose a valid date.');
  if(typeof e.description!=='string'||!e.description.trim()||e.description.length>1500)throw new Error('Add a short description, up to 1,500 characters.');
  if(e.notes!=null&&(typeof e.notes!=='string'||e.notes.length>2000))throw new Error('Keep notes under 2,000 characters.');
  if(e.time&& !/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time))throw new Error('Please choose a valid time.');
  if(e.kind==='mood'&&!['Good','Okay','Rough'].includes(e.mood))throw new Error('Choose Good, Okay, or Rough.');
  if(e.kind==='water'&&(!Number.isFinite(e.quantity)||e.quantity<=0||e.quantity>20000||e.unit!=='mL'))throw new Error('Enter an amount of water in mL, greater than 0 and up to 20,000.');
  if(e.kind==='exercise'&&e.duration!=null&&(!Number.isFinite(e.duration)||e.duration<=0||e.duration>1440))throw new Error('Enter a duration between 1 and 1,440 minutes, or leave it blank.');
  if (e.kind === 'supplement') {
    if (e.description.length > 160 || (e.formulation != null && (typeof e.formulation !== 'string' || e.formulation.length > 160))) {
      throw new Error('Keep the product name and label details under 160 characters each.');
    }
    if (e.supplementType != null && !Object.hasOwn(supplementTypes, e.supplementType)) {
      throw new Error('Choose a supplement type or leave it blank.');
    }
    if (e.quantity != null || e.unit) {
      if (!Number.isFinite(e.quantity) || e.quantity <= 0 || !supplementUnits.includes(e.unit)) {
        throw new Error('Enter an amount taken and its unit, or leave both blank.');
      }
    }
  }
  if(e.kind==='custom'){
    if(typeof e.trackerName!=='string'||!e.trackerName.trim()||e.trackerName.length>60)throw new Error('Give this tracker a name, up to 60 characters.');
    if(e.quantity!=null&&!Number.isFinite(e.quantity))throw new Error('Enter a number, or leave the value blank.');
    if(e.unit!=null&&(typeof e.unit!=='string'||e.unit.length>24))throw new Error('Keep the unit under 24 characters.');
  }
  for(const [key,min,max] of [['energy',1,5],['pain',0,10],['stools',0,50]])if(e[key]!=null&&(!Number.isFinite(Number(e[key]))||Number(e[key])<min||Number(e[key])>max||(key==='stools'&&!Number.isInteger(Number(e[key])))))throw new Error('Please check the symptom values. Unknown details can stay blank.');
  return e;
}
const collection=kind=>kind==='meal'?'meals':kind==='symptoms'?'checkins':kind==='barrier'?'barriers':'trackerEntries';
export function saveEntry(s,input,{id=crypto.randomUUID(),now=new Date().toISOString()}={}){
  ensureRecords(s);const e=validateEntry({...input,description:input.description.trim()});
  const base={id,at:now,recordedAt:now,date:e.date,contributor:'demo-patient',verified:false,aiAssisted:!!e.aiAssisted};
  let record;
  if(e.kind==='meal')record={...base,title:e.description,type:e.mealType||'Other',portion:e.portion||null,localTime:e.time||null,time:timeLabel(e.time),note:e.notes||'Patient-confirmed entry',usualId:e.usualId||null};
  else if(e.kind==='symptoms')record={...base,demoDate:e.date,energy:e.energy??null,pain:e.pain??null,stools:e.stools??null,blood:e.blood||null,adherence:e.adherence||null,note:e.description+(e.notes?'\n'+e.notes:'')};
  else if(e.kind==='barrier')record={...base,text:e.description,detail:e.notes||'Patient-reported question',resolved:false};
  else if (e.kind === 'supplement') {
    record = {
      ...base, kind: e.kind, description: e.description, notes: e.notes || '', time: e.time || null,
      supplementType: e.supplementType ?? null, formulation: e.formulation?.trim() || null,
      quantity: e.quantity ?? null, unit: e.unit || null,
    };
  }
  else record={...base,kind:e.kind,description:e.description,notes:e.notes||'',...(e.kind==='mood'?{mood:e.mood}:{}),...(e.kind==='water'?{quantity:e.quantity,unit:'mL'}:{}),...(e.kind==='exercise'?{duration:e.duration??null}:{}),...(e.kind==='custom'?{trackerName:e.trackerName.trim(),quantity:e.quantity??null,unit:e.unit||''}:{})};
  const key=collection(e.kind);s[key]||=[];const index=s[key].findIndex(r=>r.id===id);if(index>=0){
    const previous=s[key][index];
    // A time or category edit preserves the reviewed composition. A changed
    // meal description, portion or note can describe a different preparation.
    if(e.kind==='meal' && previous.foodEstimate && previous.title===record.title &&
        (previous.portion||null)===record.portion && previous.note===record.note){
      record.foodEstimate=previous.foodEstimate;
    }
    s[key][index]=record;
  }else s[key].push(record);
  return {kind:e.kind,id};
}
export function removeEntry(s,ref){const key=collection(ref.kind),index=s[key]?.findIndex(r=>r.id===ref.id)??-1;if(index<0)return null;const [record]=s[key].splice(index,1);return {key,index,record,ref};}
export function restoreEntry(s,removed){if(!removed)return;const rows=s[removed.key]||=[];if(rows.some(r=>r.id===removed.record.id))return;rows.splice(Math.min(removed.index,rows.length),0,removed.record);}
export function summarizeDay(s,date){
  const entries=listEntries(s,{date}),counts=Object.fromEntries(Object.keys(kinds).map(k=>[k,entries.filter(e=>e.kind===k).length]));
  return {entries,counts,total:entries.length,waterML:entries.filter(e=>e.kind==='water').reduce((n,e)=>n+e.quantity,0),exerciseMinutes:entries.filter(e=>e.kind==='exercise').reduce((n,e)=>n+(e.duration||0),0),mood:entries.find(e=>e.kind==='mood')?.mood||null};
}
export function blankEntry(kind='journal',date=todayLocal()){return {kind,date,description:'',notes:'',mealType:null,time:null,portion:null,energy:null,pain:null,stools:null,blood:null,adherence:null,mood:null,duration:null,quantity:null,unit:null,trackerName:null};}
export function parseQuickEntry(text,date=todayLocal()){
  const value=text.trim();let match;
  if((match=/^(?:log\s+)?water\s*:?\s*(\d+(?:\.\d+)?)\s*(ml|millilit(?:er|re)s?|l|lit(?:er|re)s?)$/i.exec(value))){const n=Number(match[1])*(/^l/i.test(match[2])?1000:1);if(n>0&&n<=20000)return {...blankEntry('water',date),description:'Water',quantity:n,unit:'mL'};}
  if((match=/^(?:mood\s*:?\s*|feeling\s+)(good|okay|rough)$/i.exec(value))){const mood=match[1][0].toUpperCase()+match[1].slice(1).toLowerCase();return {...blankEntry('mood',date),description:'Feeling '+mood.toLowerCase(),mood};}
  if((match=/^(?:journal|note)\s*:\s*(.+)$/is.exec(value)))return {...blankEntry('journal',date),description:match[1].trim()};
  if ((match = /^supplement\s*:\s*(.+)$/is.exec(value))) {
    return { ...blankEntry('supplement', date), description: match[1].trim() };
  }
  if((match=/^(?:exercise\s*:\s*)?([a-z][a-z -]{1,60}?)\s+(\d+(?:\.\d+)?)\s*(?:min|mins|minutes)$/i.exec(value))){const duration=Number(match[2]);if(duration>0&&duration<=1440)return {...blankEntry('exercise',date),description:match[1].trim(),duration};}
  return null;
}
