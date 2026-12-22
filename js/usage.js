/* Usage snapshot: study time and AI tokens, counted on this device.
   Nothing leaves the device until she opens an invite link (#/share/<code>)
   from the parents dashboard and taps "Start sharing". Then a small summary goes
   to the Firestore database the dashboard already uses (mathsquest repo).
   Never sent: the API key, chat text, interview answers.
   Loads BEFORE app.js; S, TOPICS, INCIDENTS, apiKey are read at call time. */
const GLU_KEY='glh-usage';
const GLU_CODE_RE=/^HANA-[A-Z2-9]{12}$/;
const GLU_DB='https://firestore.googleapis.com/v1/projects/sync-project-ffd96/databases/(default)/documents/progress/';
/* Public Firebase web key, same value as mathsquest/firebase-config.js. It names the project; it is not a secret. */
const GLU_WEB_KEY='AIzaSyCj8YX2cT7ZzXy9ZOghRn4Zr8DKxwUvbNw';
const GLU_KEEP=62;           /* days of history kept on the device */
const GLU_IDLE=180000;       /* no touch, scroll or key for 3 min = not studying */
let gluSeen=0, gluDirty=false, gluPushT=null, gluInvite='';

function gluLoad(){
  let u=null;
  try{u=JSON.parse(localStorage.getItem(GLU_KEY)||'null');}catch(e){}
  if(!u||typeof u!=='object') u={};
  if(!u.dev) u.dev=Math.random().toString(36).slice(2,8);
  if(!u.since) u.since=todayKey();
  if(!u.min) u.min={};
  if(!u.tok) u.tok={};
  if(!u.all) u.all={};
  return u;
}
function gluStore(u){try{localStorage.setItem(GLU_KEY,JSON.stringify(u));}catch(e){}}
function gluTrim(m){Object.keys(m).sort().slice(0,-GLU_KEEP).forEach(k=>delete m[k]);}
/* Always re-read before changing, so two open tabs do not overwrite each other. */
function gluEdit(fn){const u=gluLoad();fn(u);gluTrim(u.min);gluTrim(u.tok);gluStore(u);gluDirty=true;return u;}

/* Called by callClaude with every parsed API response. With server-side fallback,
   usage.iterations lists each billed attempt; top-level usage is only the last one.
   Attempts declined before any output are skipped. Stored as [input, output, calls]. */
function gluTokens(d,asked){
  const us=d&&d.usage; if(!us) return;
  const its=Array.isArray(us.iterations)&&us.iterations.length?us.iterations:[us];
  const n=v=>typeof v==='number'&&v>0?v:0;
  const rows=its.map(x=>({
    m:String(x.model||(its.length>1&&x.type!=='fallback_message'?asked:d.model)||asked||'unknown'),
    i:n(x.input_tokens)+n(x.cache_creation_input_tokens)+n(x.cache_read_input_tokens), o:n(x.output_tokens)
  })).filter(r=>r.o>0);
  if(!rows.length) return;
  gluEdit(u=>{
    const k=todayKey(), day=u.tok[k]||(u.tok[k]={});
    rows.forEach((r,ix)=>[day,u.all].forEach(t=>{
      const a=t[r.m]||(t[r.m]=[0,0,0]);
      a[0]+=r.i; a[1]+=r.o; if(ix===rows.length-1) a[2]+=1;
    }));
  });
  gluQueue(3000);
}

function gluSnapshot(u){
  const incs=Object.values(S.inc||{});
  const last=S.last&&TOPICS.find(t=>t.id===S.last.id);
  return {
    v:1, t:Date.now(), since:u.since, min:u.min, tok:u.tok, all:u.all,
    hasKey:!!apiKey,
    lastDay:S.lastDay||'', streak:S.streak||1, xp:S.xp||0,
    topics:Object.keys(S.mastered||{}).length, topicsOf:TOPICS.length,
    iq:Object.keys(S.iv||{}).length, war:incs.filter(r=>r.best>=70).length, warOf:INCIDENTS.length,
    mock:(S.mock&&S.mock.best)||0, now:last?last.t:''
  };
}
/* Each device writes only its own field, so a phone and a laptop never overwrite each other. */
function gluUrl(code,dev){return GLU_DB+code+'?updateMask.fieldPaths=hana_'+dev+'&key='+GLU_WEB_KEY;}
async function gluSend(code,dev,snap){
  const fields={}; if(snap) fields['hana_'+dev]={stringValue:JSON.stringify(snap)};
  const r=await fetch(gluUrl(code,dev),{method:'PATCH',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({fields})});
  if(!r.ok) throw new Error('HTTP '+r.status);
}
async function gluPush(){
  clearTimeout(gluPushT); gluPushT=null;
  const u=gluLoad(); if(!u.code) return false;
  gluDirty=false;
  try{await gluSend(u.code,u.dev,gluSnapshot(u));return true;}
  catch(e){gluDirty=true;return false;}   /* offline: the next tick or visit retries */
}
function gluQueue(ms){if(!gluPushT) gluPushT=setTimeout(gluPush,ms);}

function gluFoot(){
  const el=$('gluFoot'); if(!el) return;
  el.innerHTML=gluLoad().code?'<button class="btn ghost sm" id="gluOpen">Usage sharing: on</button>':'';
}
function gluClose(){const m=$('gluModal'); if(m) m.classList.remove('on');}
function gluShow(msg){
  const u=gluLoad(), invite=gluInvite&&gluInvite!==u.code?gluInvite:'';
  if(!invite&&!u.code&&!msg) return;
  let m=$('gluModal');
  if(!m){m=document.createElement('div');m.id='gluModal';m.className='modal-bg';m.setAttribute('role','dialog');m.setAttribute('aria-modal','true');m.setAttribute('aria-labelledby','gluTitle');document.body.appendChild(m);}
  const list='<ul style="font-size:.88rem;color:var(--muted);padding-left:18px;margin:0 0 12px">'
    +'<li>Shared: study minutes per day, last active day, streak, XP, topics mastered, interview and war room counts, your current topic, and AI token counts.</li>'
    +'<li>Never shared: your API key, coach chats, or interview answers.</li></ul>';
  let h;
  if(msg) h='<h3 id="gluTitle">Usage sharing</h3><p style="margin-bottom:12px">'+esc(msg)+'</p><button class="btn gold full" id="gluCancel">Close</button>';
  else if(invite) h='<h3 id="gluTitle">Share your study usage?</h3><p style="font-size:.9rem;margin-bottom:10px">This link connects this device to the parents dashboard.</p>'+list
    +'<div class="btnrow"><button class="btn gold" id="gluYes">Start sharing</button><button class="btn ghost" id="gluCancel">Not now</button></div>';
  else h='<h3 id="gluTitle">Usage sharing is on</h3>'+list
    +'<p style="font-size:.82rem;color:var(--muted);margin-bottom:12px">Code: <b style="font-family:var(--mono)">'+esc(u.code)+'</b></p>'
    +'<div class="btnrow"><button class="btn gold" id="gluCancel">Keep sharing</button><button class="btn ghost" id="gluStop">Stop and delete shared data</button></div>';
  m.innerHTML='<div class="modal-box">'+h+'</div>';
  m.classList.add('on');
}
/* Router hook for #/share/<code>. */
function gluOpenInvite(code){
  gluInvite=String(code||'').toUpperCase();
  if(!GLU_CODE_RE.test(gluInvite)){gluInvite='';gluShow('This link is incomplete. Ask for it to be sent again.');return;}
  gluShow();
}

if(typeof document!=='undefined'){
  document.addEventListener('click',async ev=>{
    const t=ev.target.closest?ev.target.closest('button'):null;
    if(ev.target.id==='gluModal'){gluInvite='';gluClose();return;}
    if(!t) return;
    if(t.id==='gluOpen') gluShow();
    else if(t.id==='gluCancel'){gluInvite='';gluClose();}
    else if(t.id==='gluYes'){
      const old=gluLoad();
      if(old.code) gluSend(old.code,old.dev,null).catch(()=>{});
      const code=gluInvite; gluInvite='';
      gluEdit(u=>{u.code=code;}); gluFoot(); t.disabled=true;
      const ok=await gluPush();
      gluShow(ok?'Sharing is on. You can stop any time from the bottom of the home screen.':'Sharing is on, but nothing could be sent yet. It will retry while the app is open.');
    }
    else if(t.id==='gluStop'){
      const u=gluLoad(); t.disabled=true;
      try{
        await gluSend(u.code,u.dev,null);
        gluEdit(x=>{delete x.code;}); clearTimeout(gluPushT); gluPushT=null;
        gluFoot(); gluShow('Sharing is off and the shared data from this device is deleted.');
      }catch(e){gluShow('Could not reach the database, so sharing is still on. Try again when you are online.');}
    }
  });
  document.addEventListener('keydown',ev=>{if(ev.key==='Escape'){gluInvite='';gluClose();}});
  ['pointerdown','keydown','scroll','touchmove'].forEach(n=>document.addEventListener(n,()=>{gluSeen=Date.now();},{passive:true,capture:true}));
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&gluDirty) gluPush();});
  let ticks=0;
  setInterval(()=>{
    if(document.visibilityState==='visible'&&Date.now()-gluSeen<GLU_IDLE) gluEdit(u=>{const k=todayKey();u.min[k]=(u.min[k]||0)+0.5;});
    if(++ticks%10===0&&gluDirty) gluPush();   /* at most every 5 min */
  },30000);
  window.addEventListener('load',()=>{gluSeen=Date.now();gluFoot();gluQueue(4000);});
}
