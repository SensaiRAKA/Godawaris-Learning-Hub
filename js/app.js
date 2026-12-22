/* App code: state, screens, router, labs, war room, quiz, interview, coach. Loads after all data files. */
'use strict';
/* ---------------- storage adapter (glh-v2 compatible + v3 fields) ---------------- */
/* ---------------- runtime option shuffle (keeps answer index in sync) ---------------- */
(function(){
  function sh(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));const t=a[i];a[i]=a[j];a[j]=t;}return a;}
  function mix(obj,ok,ak){
    const o=obj[ok]; if(!Array.isArray(o)||typeof obj[ak]!=='number')return;
    const idx=sh(o.map(function(_,i){return i;}));
    obj[ok]=idx.map(function(i){return o[i];});
    obj[ak]=idx.indexOf(obj[ak]);
  }
  QUIZ.forEach(function(q){mix(q,'o','a');});
  DETECT.forEach(function(d){mix(d,'opts','a');mix(d,'fix','fa');});
  INCIDENTS.forEach(function(i){['root','prevent','comms'].forEach(function(k){if(i[k])mix(i[k],'opts','a');});});
})();

const store={
  async get(k){
    if(window.storage){try{const r=await window.storage.get(k);return r&&r.value?JSON.parse(r.value):null}catch(e){return null}}
    try{const v=localStorage.getItem(k);return v?JSON.parse(v):null}catch(e){return null}
  },
  async set(k,v){
    const s=JSON.stringify(v);
    if(window.storage){try{await window.storage.set(k,s)}catch(e){}return}
    try{localStorage.setItem(k,s)}catch(e){}
  }
};

let S={
  topics:{}, mastered:{}, labs:{}, bookmarks:{},
  quiz:{}, mock:{best:0,attempts:0}, inc:{}, cli:{}, drill:{}, detect:{}, seq:{},
  rapid:{best:0,bestStreak:0}, gates:{}, iv:{}, leitner:{}, chat:[],
  xp:0, openStage:1, streak:1, lastDay:''
};
let apiKey=null, aiMode='unknown', saveT=null, toastT=null;
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
// Real-issue questions (js/data/real.js): badge + SAP KBA sources
const realPill=q=>q&&q.kind==='real'?'<span class="pill real">REAL ISSUE</span>':'';
const realSrc=q=>q&&q.kind==='real'?'<div class="real-src"><b>Seen in the field:</b> '+esc(q.ver||'')+(q.src||[]).map(x=>'<br><a href="'+esc(x.u||'')+'" target="_blank" rel="noopener">SAP KBA '+x.n+'</a> '+esc(x.t||'')).join('')+(q.v?'<br><span class="pill vbadge">answer detail to verify</span>':'')+'</div>':'';
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function save(){clearTimeout(saveT);saveT=setTimeout(()=>store.set('glh-v2',S),300);}

function todayKey(){
  const d=new Date();
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
function updateStreak(){
  const today=todayKey();
  if(!S.lastDay){S.lastDay=today;S.streak=1;return;}
  if(S.lastDay===today) return;
  const prev=new Date(S.lastDay+'T00:00:00');
  const cur=new Date(today+'T00:00:00');
  const diff=Math.round((cur-prev)/86400000);
  S.streak=(diff===1)?((S.streak||1)+1):1;
  S.lastDay=today;
  save();
}
async function loadState(){
  const s=await store.get('glh-v2');
  if(s){
    S=Object.assign(S,s);
    if(!S.mastered) S.mastered={};
    if(!S.labs) S.labs={};
    if(!S.bookmarks) S.bookmarks={};
  }
  updateStreak();
  const k=await store.get('glh-key'); if(k){apiKey=k;aiMode='key';}
}
function showToast(msg){
  const el=$('xpToast'); if(!el)return;
  el.textContent=msg; el.classList.add('on');
  clearTimeout(toastT); toastT=setTimeout(()=>el.classList.remove('on'),2400);
}
function addXP(n,label){
  if(!n) return;
  const oldLv=xpInfo().lv;
  S.xp=(S.xp||0)+n; save();
  const newLv=xpInfo().lv;
  showToast((newLv>oldLv?'LEVEL UP! LV '+newLv+' ':'')+'+'+n+' XP'+(label?' | '+label:''));
}
function xpInfo(){const xp=S.xp||0,lv=Math.floor(xp/250);return{lv:lv+1,name:LVLS[Math.min(lv,LVLS.length-1)],into:xp%250};}

/* ---------------- Leitner spaced repetition (1d / 3d / 7d) ---------------- */
function leitnerRecord(id,correct){
  const now=Date.now(), days=[1,3,7];
  if(!S.leitner) S.leitner={};
  const cur=S.leitner[id]||{box:0,due:now};
  if(correct){cur.box=Math.min(cur.box+1,2);cur.due=now+days[cur.box]*86400000;}
  else{cur.box=0;cur.due=now+86400000;}
  S.leitner[id]=cur; save();
}
function dueQuizItems(){
  const now=Date.now(), out=[];
  Object.keys(S.leitner||{}).forEach(k=>{
    if(k.indexOf('q:')===0 && S.leitner[k].due<=now){
      const idx=+k.slice(2); if(QUIZ[idx]) out.push(QUIZ[idx]);
    }
  });
  return out;
}

/* ---------------- stage gating & scoring ---------------- */
function stageUnlocked(id){
  if(id===1)return true;
  const prev=STAGES.find(s=>s.id===id-1); if(!prev)return true;
  if(S.gates&&S.gates[prev.id]==='skip')return true;
  const qOk=(S.quiz[prev.id]&&S.quiz[prev.id].best>=70);
  const sHas=INCIDENTS.some(x=>x.id===prev.gateSim);
  const sOk=!sHas || (S.inc[prev.gateSim]&&S.inc[prev.gateSim].best>=70);
  return qOk && sOk;
}
function topicScore(id){
  const parts=[];
  const t=TOPICS.find(x=>x.id===id);
  if(S.mastered[id]) parts.push(100);
  else if(S.topics[id]) parts.push(45);
  if(t && t.iq){
    const ivs=t.iq.filter(q=>S.iv[q]!==undefined).map(q=>S.iv[q]);
    if(ivs.length) parts.push(Math.round(ivs.reduce((a,b)=>a+b,0)/ivs.length));
  }
  const qBest=t&&S.quiz[t.st]?S.quiz[t.st].best:null;
  if(qBest!==null) parts.push(qBest);
  const sRec=t&&STAGES[t.st-1]&&S.inc[STAGES[t.st-1].gateSim]?S.inc[STAGES[t.st-1].gateSim].best:null;
  if(sRec!==null) parts.push(sRec);
  return parts.length?Math.round(parts.reduce((a,b)=>a+b,0)/parts.length):0;
}

/* ---------------- persistent 6-step spine ---------------- */
function renderSpine(elId,openByDefault){
  const el=$(elId); if(!el)return;
  el.innerHTML='<div class="spine'+(openByDefault?' open':'')+'" data-spine="1"><button class="spine-head" type="button">'
    +'<span class="spine-title">6-Step Incident &amp; L3 Spine</span><span class="pill cfg">tap</span></button>'
    +'<div class="spine-body"><div class="spine-steps">'
    +SPINE.map(s=>'<div class="spine-step"><b>'+esc(s.k)+'</b> &mdash; '+esc(s.d)+'</div>').join('')
    +'</div></div></div>';
}

/* ---------------- badges ---------------- */
function getBadges(){
  const b=[];
  if((S.streak||0)>=3) b.push('3-Day Streak');
  if(Object.keys(S.labs||{}).length>=5) b.push('Internals Architect');
  if((S.rapid.bestStreak||0)>=10) b.push('Streak 10');
  if(Object.values(S.inc||{}).some(r=>r.best>=90)) b.push('War Room Pro');
  if(Object.values(S.inc||{}).filter(r=>r.best>=70).length>=INCIDENTS.length && INCIDENTS.length>0) b.push('All 24 Incidents');
  if(Object.keys(S.seq||{}).length>=SEQS.length && SEQS.length>0) b.push('All Runbooks');
  if(S.mock.best>=80) b.push('Mock 80+');
  if(Object.keys(S.mastered||{}).length>=TOPICS.length && TOPICS.length>0) b.push('HANA SME Master');
  return b;
}

/* ---------------- navigation & rails ---------------- */
let activeTimer=null, labTimer=null, speechRec=null, isRec=false;
function clearTimers(){
  if(activeTimer){clearInterval(activeTimer);activeTimer=null;}
  if(labTimer){clearInterval(labTimer);labTimer=null;}
  stopMic();
}
function stopMic(){
  if(speechRec){try{speechRec.stop();}catch(e){} speechRec=null;}
  isRec=false;
  if(typeof miStopMic==='function') miStopMic();
}
function gotoView(v){
  clearTimers();
  document.querySelectorAll('.view').forEach(x=>x.classList.remove('on'));
  $('view-'+v).classList.add('on');
  document.querySelectorAll('.nav button, #railNav button').forEach(b=>b.classList.toggle('on',b.dataset.v===v));
  $('chatbar').classList.toggle('on',v==='coach');
  if(v==='home'){renderHome();}
  if(v==='learn'){renderLearnHome();}
  if(v==='sims'){renderSimsHome();}
  if(v==='interview'){renderIvHome();}
  if(v==='quiz'){renderQuizHome();}
  if(v==='diag'&&typeof renderDiagHome==='function'){renderDiagHome();}
  if(v==='coach'){renderChat();renderMiSetup();setRoute('/coach');}
  renderHeaderStats();
  window.scrollTo(0,0);
}

function renderDesktopRails(){
  const rs=$('railStages');
  if(rs){
    rs.innerHTML=STAGES.map(st=>{
      const ts=TOPICS.filter(t=>t.st===st.id);
      const m=ts.filter(t=>S.mastered[t.id]).length;
      const ul=stageUnlocked(st.id);
      return '<button class="rail-stage-btn" data-railstage="'+st.id+'"><span><b>S'+st.id+'</b> '+esc(st.name)+(ul?'':' [L]')+'</span><span style="font-family:var(--mono);font-size:.66rem;color:var(--petrol)">'+m+'/'+ts.length+'</span></button>';
    }).join('');
  }
  const rb=$('railBookmarks');
  if(rb){
    const keys=Object.keys(S.bookmarks||{}).filter(k=>S.bookmarks[k]);
    if(!keys.length) rb.innerHTML='<p class="meta-txt">Star any Topic or Interview Q to pin it here.</p>';
    else rb.innerHTML=keys.slice(0,8).map(k=>{
      if(k.indexOf('t:')===0){
        const t=TOPICS.find(x=>x.id===k.slice(2));
        return t?'<button class="rail-stage-btn" data-topic="'+t.id+'"><span><b>S'+t.st+'</b> '+esc(t.t.slice(0,26))+'</span></button>':'';
      }else if(k.indexOf('iq:')===0){
        const q=IQ.find(x=>x.id===k.slice(3));
        return q?'<button class="rail-stage-btn" data-openiq="'+q.id+'"><span><b>IQ</b> '+esc(q.q.slice(0,26))+'...</span></button>':'';
      }
      return '';
    }).join('');
  }
  renderCheatSheet();
}
function renderCheatSheet(){
  const cl=$('cheatList'); if(!cl)return;
  const q=($('cheatFilter')?$('cheatFilter').value:'').trim().toLowerCase();
  const hits=[];
  for(const t of TOPICS){
    for(const c of t.cmds){
      if(!q || c.c.toLowerCase().includes(q) || c.d.toLowerCase().includes(q) || t.t.toLowerCase().includes(q)){
        hits.push({st:t.st,c:c.c,d:c.d,tid:t.id});
        if(hits.length>=7) break;
      }
    }
    if(hits.length>=7) break;
  }
  cl.innerHTML=hits.length?hits.map(h=>'<div class="cheat-item"><div style="color:var(--muted)">S'+h.st+' &middot; '+esc(h.d.slice(0,58))+'</div><code>'+esc(h.c)+'</code></div>').join(''):'<p class="meta-txt">No matching commands.</p>';
}

/* ==========================================================================
   5 INTERACTIVE VISUAL SAP HANA INTERNALS LABS
   ========================================================================== */
const VISUAL_LABS=[
  {id:'lab_merge',k:'LAB 1 | MEMORY',t:'Delta Merge RAM Doubler',sub:'Watch Main1+Main2 trigger OOM vs HASH Partitioning'},
  {id:'lab_sp',k:'LAB 2 | PERSISTENCE',t:'Savepoint Critical Phase',sub:'Inject SAN latency vs blocking thread vs 3600s trap'},
  {id:'lab_log',k:'LAB 3 | REDO LOGS',t:'/hana/log Segment Lockup',sub:'Break backint or HSR retention and drain safely'},
  {id:'lab_mvcc',k:'LAB 4 | CONCURRENCY',t:'MVCC GC Blocker',sub:'Watch idle snapshot leak 48M versions; CANCEL vs DISCONNECT'},
  {id:'lab_hsr',k:'LAB 5 | HA / DR',t:'HSR & Split-Brain Simulator',sub:'Test SYNC/ASYNC, full_sync freeze, and STONITH fencing'}
];

function renderLabStrip(){
  const el=$('labStrip'); if(!el)return;
  el.innerHTML=VISUAL_LABS.map(l=>'<button class="lab-chip" data-lab="'+l.id+'">'
    +'<span class="lk">'+l.k+'</span><span class="lt">'+esc(l.t)+'</span>'
    +'<span class="ls">'+(S.labs[l.id]?'COMPLETED':'LAUNCH ->')+'</span></button>').join('');
}

let LAB_ST=null;
function openLab(id){
  clearTimers();
  gotoView('sims');
  $('simsHome').style.display='none';
  $('simsRun').style.display='none';
  $('labDetail').style.display='block';
  if(id==='lab_merge') LAB_ST={id,part:false,coldUnloaded:false,phase:'idle',msg:'Host Effective Allocation Limit: 480 GB. Unpartitioned table BILLING.INVOICE_LINES has 95 GB Main1 + 26 GB Delta1 while Other Tables use 297 GB (Total Used: 418 GB / 62 GB free).'};
  if(id==='lab_sp') LAB_ST={id,mode:'normal',interval:300,msg:'Healthy baseline: savepoint flushes asynchronously every 300s, holding ConsistentChangeLock for just 0.35s.'};
  if(id==='lab_log') LAB_ST={id,fault:'healthy',mode:'normal',segs:['WRITING','FREE','FREE','FREE','FREE','FREE','FREE','FREE','FREE','FREE','FREE','FREE'],msg:'Healthy log_mode=normal: automatic log backups and savepoints recycle segments cleanly to FREE.'};
  if(id==='lab_mvcc') LAB_ST={id,versions:14200,ram:0.4,blocker:true,msg:'Idle developer SQL console (conn 398104) has auto-commit OFF and pinned MIN_MVCC_SNAPSHOT_TIMESTAMP. Watch versions climb every second!'};
  if(id==='lab_hsr') LAB_ST={id,repMode:'sync',fullSync:false,stonith:true,linkCut:false,siteADown:false,msg:'Site A (Primary) replicating to Site B (Secondary) in SYNC mode with Pacemaker STONITH enabled.'};
  if(id==='lab_mvcc'){
    labTimer=setInterval(()=>{
      if(!LAB_ST || LAB_ST.id!=='lab_mvcc') return;
      if(LAB_ST.blocker){
        LAB_ST.versions=Math.min(85000000,LAB_ST.versions+4200000);
        LAB_ST.ram=Math.min(92,+(LAB_ST.ram+4.6).toFixed(1));
      }else if(LAB_ST.versions>25000){
        LAB_ST.versions=Math.max(12000,Math.round(LAB_ST.versions*0.42));
        LAB_ST.ram=Math.max(0.2,+(LAB_ST.ram*0.42).toFixed(1));
      }
      renderLab();
    },1100);
  }
  renderLab();
}
function completeLab(id){
  if(!S.labs[id]){S.labs[id]=true; addXP(25,'Visual Lab Complete');}
}

function renderLab(){
  const st=LAB_ST, el=$('labDetail'); if(!st||!el)return;
  const back='<div class="btnrow" style="margin-top:0;margin-bottom:10px"><button class="btn ghost sm" id="backLearn">&larr; Dashboard</button>'
    +'<button class="btn ghost sm" data-v="sims">All Sims</button></div>';

  if(st.id==='lab_merge'){
    const limit=480;
    const base=st.coldUnloaded?212:297;
    const main1=95;
    const delta=st.phase==='done'?1:26;
    const main2=st.phase==='merging'?(st.part?13:95):0;
    const total=base+main1+delta+main2;
    const oom=total>limit;
    const p=v=>Math.min(100,Math.round(100*v/Math.max(limit,total)))+'%';
    el.innerHTML=back+'<div class="eyebrow">Visual Lab 1 &middot; Column Store Memory Mechanics</div>'
      +'<h2>Delta Merge Memory Doubler</h2>'
      +'<p class="sub">Toggle table partitioning or cold-table unload, then trigger a Delta Merge to see why Main1 + Main2 coexist in RAM.</p>'
      +'<div class="card">'
      +'<div class="meter-wrap"><div class="meter-head"><span>Used RAM: <b style="color:'+(oom?'var(--bad)':'var(--gold)')+'">'+total+' GB</b> / '+limit+' GB Limit</span><span>Free: <b>'+Math.max(0,limit-total)+' GB</b></span></div>'
      +'<div class="meter-bar">'
      +'<div class="m-seg m-base" style="width:'+p(base)+'">Base '+base+'G</div>'
      +'<div class="m-seg m-main1" style="width:'+p(main1)+'">Main1 '+main1+'G</div>'
      +'<div class="m-seg m-delta" style="width:'+p(delta)+'">D'+delta+'G</div>'
      +(main2?'<div class="m-seg '+(oom?'m-oom':'m-main2')+'" style="width:'+p(main2)+'">Main2 '+main2+'G</div>':'')
      +'</div></div>'
      +'<div class="expl" style="border-color:'+(oom?'var(--bad)':'var(--petrol)')+'">'+esc(st.msg)+'</div>'
      +'<div class="btnrow">'
      +'<button class="btn '+(st.part?'petrol':'ghost')+' sm" data-labact="merge_part">'+(st.part?'Partitioned x8 (12G/part)':'Unpartitioned (95G Main)')+'</button>'
      +'<button class="btn '+(st.coldUnloaded?'petrol':'ghost')+' sm" data-labact="merge_cold">'+(st.coldUnloaded?'Cold Tables Unloaded (-85G)':'Unload Cold ETL_STAGE (-85G)')+'</button>'
      +'</div>'
      +'<div class="btnrow"><button class="btn gold" data-labact="merge_run">Trigger MERGE DELTA</button>'
      +'<button class="btn ghost sm" data-labact="merge_reset">Reset</button></div></div>';
  }
  else if(st.id==='lab_sp'){
    let asyncS=18, waitS=0.1, critS=0.35, writes='ACTIVE (1,450 tx/s)', rto='~30 sec', logRisk='LOW';
    if(st.mode==='san'){asyncS=40;waitS=0.15;critS=15.4;writes='PAUSED 15.4s every 5m';logRisk='MEDIUM';}
    if(st.mode==='lock'){asyncS=18;waitS=17.8;critS=0.25;writes='PAUSED 17.8s (WaitForConsistentLock)';}
    if(st.mode==='stretch'){asyncS=95;waitS=0.4;critS=62.0;writes='PAUSED 62s on huge dirty burst';rto='~45 min!';logRisk='CRITICAL (/hana/log bloat)';}
    const tot=asyncS+waitS+critS;
    el.innerHTML=back+'<div class="eyebrow">Visual Lab 2 &middot; Persistence Savepoints</div>'
      +'<h2>Savepoint Critical Phase Oscilloscope</h2>'
      +'<p class="sub">Inject different real-world faults to separate CRITICAL_PHASE_DURATION (storage) from CRITICAL_PHASE_WAIT_TIME (locks).</p>'
      +'<div class="card">'
      +'<div class="hud">'
      +'<div class="hud-box"><span class="hud-k">CRIT_WAIT</span><span class="hud-v '+(waitS>2?'bad':'ok')+'">'+waitS+'s</span></div>'
      +'<div class="hud-box"><span class="hud-k">CRIT_DUR</span><span class="hud-v '+(critS>2?'bad':'ok')+'">'+critS+'s</span></div>'
      +'<div class="hud-box"><span class="hud-k">Crash RTO</span><span class="hud-v '+(st.mode==='stretch'?'bad':'petrol')+'">'+rto+'</span></div>'
      +'<div class="hud-box"><span class="hud-k">/hana/log</span><span class="hud-v '+(st.mode==='stretch'?'bad':'ok')+'">'+logRisk+'</span></div>'
      +'</div>'
      +'<div class="meter-wrap"><div class="meter-head"><span>Savepoint Timeline (interval='+st.interval+'s)</span><span>Writes: <b>'+writes+'</b></span></div>'
      +'<div class="meter-bar">'
      +'<div class="m-seg m-async" style="width:'+Math.round(100*asyncS/tot)+'%">Async '+asyncS+'s</div>'
      +'<div class="m-seg m-wait" style="width:'+Math.max(5,Math.round(100*waitS/tot))+'%">W '+waitS+'s</div>'
      +'<div class="m-seg m-crit" style="width:'+Math.max(5,Math.round(100*critS/tot))+'%">C '+critS+'s</div>'
      +'</div></div>'
      +'<div class="expl">'+esc(st.msg)+'</div>'
      +'<div class="btnrow">'
      +'<button class="btn '+(st.mode==='normal'?'petrol':'ghost')+' sm" data-labact="sp_normal">Healthy Baseline</button>'
      +'<button class="btn '+(st.mode==='san'?'danger':'ghost')+' sm" data-labact="sp_san">Inject SAN Latency</button>'
      +'<button class="btn '+(st.mode==='lock'?'danger':'ghost')+' sm" data-labact="sp_lock">Inject Blocking Thread</button>'
      +'<button class="btn '+(st.mode==='stretch'?'danger':'ghost')+' sm" data-labact="sp_stretch">Bad Fix: Interval=3600s</button>'
      +'</div></div>';
  }
  else if(st.id==='lab_log'){
    const usedCount=st.segs.filter(x=>x!=='FREE').length;
    const pct=Math.round(100*usedCount/st.segs.length);
    const frozen=pct>=100;
    el.innerHTML=back+'<div class="eyebrow">Visual Lab 3 &middot; Redo Log Lifecycle</div>'
      +'<h2>/hana/log Segment Lockup Lab</h2>'
      +'<p class="sub">See why segments pile up in TRUNCATED vs RETAINEDFREE, why RECLAIM LOG cannot free unbacked segments, and how to drain cleanly.</p>'
      +'<div class="card">'
      +'<div class="hud">'
      +'<div class="hud-box"><span class="hud-k">/hana/log Used</span><span class="hud-v '+(pct>=80?'bad':'ok')+'">'+pct+'%</span></div>'
      +'<div class="hud-box"><span class="hud-k">OLTP Writes</span><span class="hud-v '+(frozen?'bad':'ok')+'">'+(frozen?'FROZEN!':'ACTIVE')+'</span></div>'
      +'<div class="hud-box"><span class="hud-k">log_mode</span><span class="hud-v '+(st.mode==='overwrite'?'bad':'petrol')+'">'+st.mode+'</span></div>'
      +'<div class="hud-box"><span class="hud-k">PITR Safety</span><span class="hud-v '+(st.mode==='overwrite'?'bad':'ok')+'">'+(st.mode==='overwrite'?'BROKEN!':'INTACT')+'</span></div>'
      +'</div>'
      +'<div class="seg-grid">'+st.segs.map((s,i)=>'<div class="log-seg '+s+'">SEG '+(i+1)+'<br><b>'+s+'</b></div>').join('')+'</div>'
      +'<div class="expl">'+esc(st.msg)+'</div>'
      +'<div class="btnrow">'
      +'<button class="btn danger sm" data-labact="log_backint">Break backint (Truncated)</button>'
      +'<button class="btn danger sm" data-labact="log_hsr">HSR, no cap + Site B down</button>'
      +'<button class="btn ghost sm" data-labact="log_reclaim">Run RECLAIM LOG</button>'
      +'<button class="btn danger sm" data-labact="log_overwrite">Trap: log_mode=overwrite</button>'
      +'<button class="btn gold sm" data-labact="log_fix">Apply Safe Fix &amp; Drain</button>'
      +'</div></div>';
  }
  else if(st.id==='lab_mvcc'){
    const pct=Math.min(100,Math.round(st.ram));
    el.innerHTML=back+'<div class="eyebrow">Visual Lab 4 &middot; Concurrency &amp; Garbage Collection</div>'
      +'<h2>MVCC Snapshot Blocker Live Leak</h2>'
      +'<p class="sub">Watch obsolete row versions accumulate in real time while ONE idle SQL console pins MIN_MVCC_SNAPSHOT_TIMESTAMP.</p>'
      +'<div class="card">'
      +'<div class="hud">'
      +'<div class="hud-box"><span class="hud-k">NUM_VERSIONS</span><span class="hud-v '+(st.versions>10000000?'bad':'ok')+'">'+st.versions.toLocaleString()+'</span></div>'
      +'<div class="hud-box"><span class="hud-k">Version Pool RAM</span><span class="hud-v '+(st.ram>25?'bad':'ok')+'">'+st.ram+' GB</span></div>'
      +'<div class="hud-box"><span class="hud-k">Conn 398104</span><span class="hud-v '+(st.blocker?'bad':'ok')+'">'+(st.blocker?'IDLE (PINNED)':'CLEARED')+'</span></div>'
      +'<div class="hud-box"><span class="hud-k">MVCC GC</span><span class="hud-v '+(st.blocker?'bad':'ok')+'">'+(st.blocker?'BLOCKED':'RUNNING')+'</span></div>'
      +'</div>'
      +'<div class="meter-wrap"><div class="meter-head"><span>Pool/RowEngine/Version growth</span><span>'+pct+'% alert bar</span></div>'
      +'<div class="meter-bar"><div class="m-seg '+(pct>30?'m-oom':'m-async')+'" style="width:'+Math.max(4,pct)+'%">'+st.ram+' GB</div></div></div>'
      +'<div class="expl">'+esc(st.msg)+'</div>'
      +'<div class="btnrow">'
      +'<button class="btn ghost sm" data-labact="mvcc_cancel">Try CANCEL SESSION \'398104\'</button>'
      +'<button class="btn gold sm" data-labact="mvcc_disconnect">Run DISCONNECT SESSION \'398104\'</button>'
      +'<button class="btn ghost sm" data-labact="mvcc_reset">Reset Leak</button>'
      +'</div></div>';
  }
  else if(st.id==='lab_hsr'){
    const rpo=(st.repMode==='async')?'RPO > 0 (lag)':'RPO = 0';
    const split=st.linkCut && !st.stonith;
    const freeze=st.linkCut && st.fullSync && st.repMode!=='async';
    const syncAttr=(st.linkCut||st.siteADown)?'SFAIL':'SOK';
    el.innerHTML=back+'<div class="eyebrow">Visual Lab 5 &middot; High Availability &amp; Split-Brain</div>'
      +'<h2>HSR Modes, full_sync &amp; STONITH Lab</h2>'
      +'<p class="sub">Configure replication mode, enable_full_sync, and STONITH fencing, then cut the network link or fail Site A.</p>'
      +'<div class="card">'
      +'<div class="hsr-topo">'
      +'<div class="hsr-node '+(st.siteADown?'down':(split?'split':'primary'))+'"><b>SITE A (hana01)</b><br>Role: '+(st.siteADown?'OFFLINE':'PRIMARY')+'<br>Commits: '+(st.siteADown?'DOWN':(freeze?'FROZEN (full_sync!)':'RUNNING'))+'</div>'
      +'<div class="hsr-link '+(st.linkCut||st.siteADown?'cut':'')+'">'+(st.linkCut?'LINK CUT!':(st.siteADown?'FAILOVER':st.repMode.toUpperCase()))+'<br>Attr: '+syncAttr+'</div>'
      +'<div class="hsr-node '+(split?'split':(st.siteADown?'primary':'secondary'))+'"><b>SITE B (hana02)</b><br>Role: '+(split?'ROGUE PRIMARY!':(st.siteADown?'NEW PRIMARY (VIP)':'SECONDARY'))+'<br>Target: '+rpo+'</div>'
      +'</div>'
      +'<div class="expl" style="border-color:'+(split||freeze?'var(--bad)':'var(--petrol)')+'">'+esc(st.msg)+'</div>'
      +'<div class="btnrow">'
      +'<button class="btn '+(st.repMode==='sync'?'petrol':'ghost')+' sm" data-labact="hsr_sync">SYNC</button>'
      +'<button class="btn '+(st.repMode==='syncmem'?'petrol':'ghost')+' sm" data-labact="hsr_syncmem">SYNCMEM</button>'
      +'<button class="btn '+(st.repMode==='async'?'petrol':'ghost')+' sm" data-labact="hsr_async">ASYNC</button>'
      +'<button class="btn '+(st.fullSync?'gold':'ghost')+' sm" data-labact="hsr_fs">full_sync: '+(st.fullSync?'ON':'OFF')+'</button>'
      +'<button class="btn '+(st.stonith?'petrol':'danger')+' sm" data-labact="hsr_st">STONITH: '+(st.stonith?'ON':'OFF')+'</button>'
      +'</div>'
      +'<div class="btnrow">'
      +'<button class="btn danger sm" data-labact="hsr_cut">Cut Network Link</button>'
      +'<button class="btn gold sm" data-labact="hsr_fail">Simulate Site A Crash</button>'
      +'<button class="btn ghost sm" data-labact="hsr_reset">Restore Healthy Sync</button>'
      +'</div></div>';
  }
}

function handleLabAction(act){
  const st=LAB_ST; if(!st)return;
  if(act==='merge_part'){st.part=!st.part;st.phase='idle';st.msg=st.part?'Partitioned into 8 HASH partitions (~12 GB Main per partition). Merges now run one partition at a time!':'Unpartitioned single 95 GB Main Store.';}
  if(act==='merge_cold'){st.coldUnloaded=!st.coldUnloaded;st.phase='idle';st.msg=st.coldUnloaded?'Unloaded 85 GB of confirmed cold ETL_STAGE history tables. Free headroom jumped from 62 GB to 147 GB.':'Cold tables back in RAM (62 GB free headroom).';}
  if(act==='merge_run'){
    st.phase='merging';
    const base=st.coldUnloaded?212:297, need=st.part?13:95, peak=base+95+26+need;
    if(peak>480){st.msg='OOM ABORT! Building Main2 ('+need+' GB) alongside Main1 pushed peak RAM to '+peak+' GB (> 480 GB limit). Try partitioning or unloading cold staging tables first!';}
    else{st.phase='done';st.msg='SUCCESS! Peak RAM stayed safely at '+peak+' GB (< 480 GB). Delta2 absorbed live writes, Main2 switched atomically, and Delta1 dropped from 26 GB to 1 GB!'; completeLab('lab_merge');}
  }
  if(act==='merge_reset'){openLab('lab_merge');return;}

  if(act==='sp_normal'){st.mode='normal';st.interval=300;st.msg='Healthy baseline: savepoints flush smoothly every 300s with sub-second critical phase.';}
  if(act==='sp_san'){st.mode='san';st.interval=300;st.msg='SAN Latency Fault: CRITICAL_PHASE_DURATION jumped to 15.4s while WAIT stayed 0.15s. Classic /hana/data storage bottleneck -> check M_VOLUME_IO_TOTAL_STATISTICS.'; completeLab('lab_sp');}
  if(act==='sp_lock'){st.mode='lock';st.interval=300;st.msg='Lock Contention Fault: Disk latency is 1.4ms, yet CRITICAL_PHASE_WAIT_TIME hit 17.8s waiting for a blocking thread to yield ConsistentChangeLock -> check M_SERVICE_THREADS!'; completeLab('lab_sp');}
  if(act==='sp_stretch'){st.mode='stretch';st.interval=3600;st.msg='ANTI-PATTERN! Stretching savepoint_interval_s to 3600s piled up 1 hour of dirty pages -> 62s write freeze, bloated /hana/log, and 45-minute crash recovery RTO!'; completeLab('lab_sp');}

  if(act==='log_backint'){st.fault='backint';st.mode='normal';st.segs=['WRITING','TRUNCATED','TRUNCATED','TRUNCATED','TRUNCATED','TRUNCATED','TRUNCATED','TRUNCATED','TRUNCATED','TRUNCATED','TRUNCATED','TRUNCATED'];st.msg='backint media server down! 11 segments stuck in TRUNCATED (unbacked-up). /hana/log hit 100% and ALL OLTP writes FROZE!';}
  if(act==='log_hsr'){st.fault='hsr';st.mode='normal';st.segs=['WRITING','RETAINEDFREE','RETAINEDFREE','RETAINEDFREE','RETAINEDFREE','RETAINEDFREE','RETAINEDFREE','RETAINEDFREE','RETAINEDFREE','RETAINEDFREE','FREE','FREE'];st.msg='HSR Secondary offline and logshipping_max_retention_size=0 (no cap)! Log backups SUCCEEDED, yet Primary keeps the segments as RETAINEDFREE for Site B -> 83% full and climbing!';}
  if(act==='log_reclaim'){
    if(st.fault==='backint') st.msg='RECLAIM LOG freed 0 segments! It NEVER deletes unbacked-up TRUNCATED segments. Fix the backup target first.';
    else if(st.fault==='hsr') st.msg='RECLAIM LOG only touches FREE segments; RETAINEDFREE segments stay until Site B resyncs, a non-zero logshipping_max_retention_size is set, or Site B is unregistered.';
    else st.msg='RECLAIM LOG verified all FREE segments cleanly.';
  }
  if(act==='log_overwrite'){st.mode='overwrite';st.segs=['WRITING','FREE','FREE','FREE','FREE','FREE','FREE','FREE','FREE','FREE','FREE','FREE'];st.msg='DANGER! log_mode=overwrite broke your production PITR chain! Never use overwrite on PRD to escape a log-full emergency.';}
  if(act==='log_fix'){st.fault='healthy';st.mode='normal';st.segs=['WRITING','FREE','FREE','FREE','FREE','FREE','FREE','FREE','FREE','FREE','FREE','FREE'];st.msg='SAFE FIX APPLIED! Backups resumed (or a non-zero HSR retention cap set online), segments transitioned to FREE, and ALTER SYSTEM RECLAIM LOG drained /hana/log cleanly with PITR 100% intact.'; completeLab('lab_log');}

  if(act==='mvcc_cancel'){st.msg='NO EFFECT! Conn 398104 is IDLE (no SQL actively running). CANCEL SESSION only cancels an active statement; the pinned MVCC snapshot and leak continue!';}
  if(act==='mvcc_disconnect'){st.blocker=false;st.msg='DISCONNECT SESSION rolled back the 4 idle uncommitted rows immediately! Watch MVCC Garbage Collection sweep versions and RAM back down to baseline.'; completeLab('lab_mvcc');}
  if(act==='mvcc_reset'){openLab('lab_mvcc');return;}

  if(act==='hsr_sync'){st.repMode='sync';st.msg='SYNC mode: Primary waits for Secondary to persist redo to disk before COMMIT ack. Strict RPO = 0.';}
  if(act==='hsr_syncmem'){st.repMode='syncmem';st.msg='SYNCMEM mode: Primary waits for Secondary RAM receipt (faster commits than SYNC, RPO=0 for single-host failure).';}
  if(act==='hsr_async'){st.repMode='async';st.fullSync=false;st.msg='ASYNC mode: Primary commits locally without waiting on WAN latency (ideal for distant DR; RPO > 0).';}
  if(act==='hsr_fs'){st.fullSync=(st.repMode==='async')?false:!st.fullSync;st.msg=st.fullSync?'enable_full_sync = TRUE: If replication link drops, Primary FREEZES commits to enforce absolute zero data loss!':'enable_full_sync = FALSE: If link drops, Primary continues running solo to protect availability.';}
  if(act==='hsr_st'){st.stonith=!st.stonith;st.msg=st.stonith?'STONITH fencing ENABLED: Pacemaker guarantees dead-node isolation before promoting Site B.':'WARNING: STONITH DISABLED! Network partition will cause catastrophic split-brain!';}
  if(act==='hsr_cut'){
    st.linkCut=true; st.siteADown=false;
    if(!st.stonith) st.msg='SPLIT-BRAIN CATASTROPHE! Without STONITH, Site B promoted itself while Site A kept accepting live writes -> diverging production data!';
    else if(st.fullSync) st.msg='PRIMARY COMMITS FROZEN! Because enable_full_sync=true, Site A halted writes when the link dropped to preserve strict RPO=0.';
    else st.msg='SAFE ISOLATION: STONITH prevented rogue takeover and Site A kept serving traffic cleanly (attr=SFAIL blocks unsafe auto-failover).';
    completeLab('lab_hsr');
  }
  if(act==='hsr_fail'){
    st.siteADown=true; st.linkCut=false;
    st.msg=st.stonith?'CLEAN AUTO-FAILOVER! Pacemaker fenced dead Site A via STONITH, promoted Site B via hdbnsutil -sr_takeover, and moved the Virtual IP. Remember: Site A does NOT rejoin automatically; re-register it as Secondary!':'Without STONITH, Pacemaker cannot safely confirm Site A is dead -> automated failover blocked or risks split-brain.';
    completeLab('lab_hsr');
  }
  if(act==='hsr_reset'){st.linkCut=false;st.siteADown=false;st.msg='Replication restored to ACTIVE (SOK).';}

  renderLab();
}

/* ==========================================================================
   LEARN DASHBOARD + TOPIC CARD + 1-QUESTION EXIT TICKET + BOOKMARKS
   ========================================================================== */
function renderLearnHome(){
  $('learnHome').style.display='block';
  $('topicDetail').style.display='none';

  $('heatMap').innerHTML=TOPICS.map(t=>{
    const s=topicScore(t.id), cls=s===0?'c0':s<50?'c1':s<80?'c2':'c3';
    return '<button class="hm-cell '+cls+'" data-topic="'+t.id+'"><span class="hm-id">S'+t.st+'</span>'
      +'<span class="hm-t">'+esc(t.t.slice(0,26))+(t.t.length>26?'...':'')+'</span>'
      +'<span class="hm-p">'+s+'%</span></button>';
  }).join('');

  $('stageList').innerHTML=STAGES.map(st=>{
    const unlocked=stageUnlocked(st.id);
    const ts=TOPICS.filter(t=>t.st===st.id);
    const done=ts.filter(t=>S.mastered[t.id]).length;
    const spct=ts.length?Math.round(100*done/ts.length):0;
    const open=(S.openStage===st.id)?' open':'';
    const qRec=S.quiz[st.id]; const sRec=S.inc[st.gateSim];
    return '<section class="stage'+(unlocked?'':' locked')+open+'" data-stage="'+st.id+'">'
      +'<button class="st-head" data-sttoggle="'+st.id+'">'
      +'<span class="st-num">'+st.id+'</span>'
      +'<span class="st-meta"><span class="st-name">'+esc(st.name)+(unlocked?'':' [LOCKED]')+'</span>'
      +'<span class="st-tag">'+esc(st.tag)+'</span></span>'
      +'<span class="st-pct">'+spct+'%</span></button>'
      +'<div class="st-body"><p class="st-why">'+esc(st.why)+'</p>'
      +ts.map(t=>{
        const m=!!S.mastered[t.id], seen=!!S.topics[t.id];
        return '<button class="trow" data-topic="'+t.id+'">'
          +'<div><div class="trow-t">'+esc(t.t)+'</div>'
          +'<div class="trow-m">'+t.min+' min &middot; '+t.cmds.length+' cmds &middot; '+(t.iq?t.iq.length:0)+' IQ</div></div>'
          +'<span class="trow-s'+(m?' mastered':'')+'">'+(m?'MASTERED':(seen?'IN PROG':'OPEN'))+'</span></button>';
      }).join('')
      +'<div class="gate-box"><div class="gate-title">Stage '+st.id+' Gate (70%+ required)</div>'
      +'<div class="gate-line">Quiz: '+(qRec?qRec.best+'%':'not taken')+' &middot; War Room: '+(sRec?sRec.best+'%':'not taken')+'</div>'
      +'<div class="btnrow">'
      +'<button class="btn ghost sm" data-qstart="'+st.id+'">Gate Quiz</button>'
      +'<button class="btn ghost sm" data-inc="'+st.gateSim+'">Gate War Room</button>'
      +(S.gates[st.id]==='skip'?'<span class="pill cfg">gate skipped</span>':'<button class="btn ghost sm" data-skipgate="'+st.id+'">Skip gate</button>')
      +'</div></div></div></section>';
  }).join('');
}

let EXIT_TICKET=null;
function tblHtml(tb){
  return '<div class="tbl-wrap">'+(tb.cap?'<div class="tbl-cap">'+esc(tb.cap)+'</div>':'')+'<table class="mini-tbl"><thead><tr>'
    +tb.head.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'
    +tb.rows.map(r=>'<tr>'+r.map(c=>'<td>'+esc(String(c))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function chkHtml(c){
  return '<div class="chk-box"><div><b>Predict first:</b> '+esc(c.q)+'</div>'
    +'<button class="btn ghost sm" data-chkreveal="1">Reveal</button><div class="chk-ans">'+esc(c.a)+'</div></div>';
}
/* ---------- hands-on links from a topic ---------- */
function practiceOf(t){const p=Object.assign({labs:[],cli:[],inc:[]},(typeof PRACTICE!=='undefined'&&PRACTICE[t.id])||{});p.sbx=typeof SBX_MISSIONS!=='undefined'&&!!SBX_MISSIONS[t.id];return p;}
function practiceCta(t){
  const p=practiceOf(t);
  if(p.sbx) return '<button class="btn gold full practice-cta" data-sbxopen="'+t.id+'">Try it hands-on: open the HANA sandbox &rarr;</button>';
  if(p.labs.length||p.cli.length||p.inc.length) return '<button class="btn petrol full practice-cta" data-gopractice="1">Practice this hands-on &rarr;</button>';
  return '';
}
function practiceSec(t,sec,N){
  const p=practiceOf(t);
  if(!p.sbx&&!p.labs.length&&!p.cli.length&&!p.inc.length) return '';
  const row=(kind,title,sub,attr,done)=>'<button class="prac-item" '+attr+'><span class="prac-k">'+kind+'</span><span class="prac-t">'+esc(title)+(done?' <span class="prac-done">DONE</span>':'')+'</span>'+(sub?'<span class="prac-s">'+esc(sub)+'</span>':'')+'</button>';
  let h='';
  if(p.sbx){const m=SBX_MISSIONS[t.id];const pr=(S.sbx||{})[t.id];h+=row('SANDBOX &middot; real SQL',m.t,'Query simulated M_ views, run admin commands, watch the cockpit change.','data-sbxopen="'+t.id+'"',pr&&pr.complete);}
  p.labs.forEach(id=>{const l=VISUAL_LABS.find(x=>x.id===id);if(l)h+=row('VISUAL LAB',l.t,l.sub,'data-lab="'+id+'"',S.labs[id]);});
  p.cli.forEach(id=>{const c=CONSOLE.find(x=>x.id===id);if(c)h+=row('CONSOLE TASK',c.brief,'','data-cli="'+id+'"',S.cli[id]);});
  p.inc.forEach(id=>{const i=INCIDENTS.find(x=>x.id===id);if(i)h+=row('WAR ROOM',i.t,'','data-inc="'+id+'"',S.inc[id]);});
  return sec(N()+'. Practice Hands-On','<p class="meta-txt">Pick one. Each opens in Labs; the back arrow returns here.</p><div class="prac-list">'+h+'</div>',true);
}
function openTopic(id){
  const t=TOPICS.find(x=>x.id===id); if(!t)return;
  if(!S.topics[id]){S.topics[id]=true; save();}
  $('learnHome').style.display='none';
  $('labDetail').style.display='none';
  $('topicDetail').style.display='block';
  const iqs=(t.iq||[]).map(qid=>IQ.find(q=>q.id===qid)).filter(Boolean);
  const vBadge=v=>v?'<span class="pill vbadge">verify in SAP Help / lab</span>':'';
  const bmOn=!!S.bookmarks['t:'+id];
  const mOn=!!S.mastered[id];
  const tQuiz=QUIZ.filter(q=>q.topic===id);
  const eq=tQuiz.length?tQuiz[Math.floor(Math.random()*tQuiz.length)]:null;
  EXIT_TICKET=eq?{tid:id,q:eq,answered:false}:null;

  let secN=0;const N=()=>++secN;
  const sec=(title,body,open)=>'<div class="sec'+(open?' open':'')+'"><button class="sec-head" data-sectoggle="1">'
    +'<span class="sec-title">'+title+'</span><span class="pill">+/-</span></button>'
    +'<div class="sec-body">'+body+'</div></div>';

  $('topicDetail').innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap">'
    +'<div class="btnrow" style="margin:0"><button class="btn ghost sm" id="backLearn">&larr; Stages</button>'
    +'<button class="btn petrol sm" data-qstart="'+t.st+'">Stage '+t.st+' Quiz</button></div>'
    +'<button class="star-btn'+(bmOn?' on':'')+'" data-bm="t:'+id+'">'+(bmOn?'STARRED':'+ STAR')+'</button></div>'
    +'<div class="pills tp-intro" style="margin-bottom:6px"><span class="pill">Stage '+t.st+'</span>'
    +(mOn?'<span class="pill mastered">MASTERED</span>':'<span class="pill cfg">IN PROGRESS</span>')+'</div>'
    +'<h2>'+esc(t.t)+'</h2>'
    +'<p class="sub tp-intro">'+t.min+' min study &middot; Complete the 1-question Exit Ticket below to earn +25 XP &amp; Mastery.</p>'
    +(t.tldr&&t.tldr.length?'<div class="tldr-card"><div class="eyebrow">In 60 seconds</div><ul>'+t.tldr.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div>':'')
    +sec(N()+'. Why It Matters','<p>'+esc(t.why)+'</p>',true)
    +sec(N()+'. Concept',t.concept.map(p=>'<p>'+esc(p)+'</p>').join('')+practiceCta(t),true)
    +sec(N()+'. How It Works','<ol>'+t.how.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ol>',false)
    +(t.deep&&t.deep.length?sec(N()+'. Deep Dive: Internals',t.deep.map((d,di)=>'<div class="deep-item">'
      +'<div class="deep-h"><b>'+esc(d.h)+'</b>'+vBadge(d.v)+'</div>'
      +(d.tl?'<div class="deep-tl">'+esc(d.tl)+'</div>':'')
      +(d.chk?chkHtml(d.chk):'')
      +(d.tbl?tblHtml(d.tbl):'')
      +((d.p&&d.p.length)||d.code?'<button class="btn ghost sm" data-deepmore="1">Go deeper &middot; '+Math.max(1,Math.round(((d.p||[]).join(' ').split(/\s+/).length)/200))+' min read</button>'
        +'<div class="deep-more">'+(d.p||[]).map(x=>'<p>'+esc(x)+'</p>').join('')
        +(d.code?'<code class="codeblock">'+esc(d.code)+'</code>':'')+'</div>':'')
      +'</div>').join(''),true):'')
    +(t.ex&&t.ex.length?sec(N()+'. Worked Examples',t.ex.map(e=>'<div class="ex-item">'
      +'<div class="deep-h"><b>'+esc(e.t)+'</b>'+vBadge(e.v)+'</div>'
      +'<p class="meta-txt"><b>Scenario:</b> '+esc(e.ctx)+'</p><ol class="ex-steps">'
      +e.steps.map((x,i)=>'<li class="ex-step'+(i===0?' shown':'')+'">'+esc(x.s)+(x.code?'<code class="codeblock">'+esc(x.code)+'</code>':'')+(x.tbl?tblHtml(x.tbl):'')+'</li>').join('')
      +'</ol>'+(e.steps.length>1?'<button class="btn petrol sm" data-exnext="1">Next step (2 of '+e.steps.length+')</button>':'')
      +'<div class="ex-end'+(e.steps.length>1?'':' shown')+'">'+(e.tbl?tblHtml(e.tbl):'')+'<div class="ex-take"><b>Takeaway:</b> '+esc(e.take)+'</div></div></div>').join(''),false):'')
    +practiceSec(t,sec,N)
    +(t.probe&&t.probe.length?sec(N()+'. Interview Angle: Spot the Strong Answer',t.probe.map((pr,pi)=>{
      const flip=Math.random()<0.5;const ans=flip?[[pr.strong,1],[pr.weak,0]]:[[pr.weak,0],[pr.strong,1]];
      return '<div class="probe-item"><div style="font-weight:600;margin-bottom:6px">'+esc(pr.q)+'</div>'
        +'<div class="meta-txt" style="margin-bottom:6px">Which answer gets you the job? Tap one.</div>'
        +ans.map(x=>'<button class="probe-opt" data-probe="'+x[1]+'">'+esc(x[0])+'</button>').join('')
        +(pr.why?'<div class="probe-why">'+esc(pr.why)+'</div>':'')+'</div>';}).join(''),false):'')
    +sec(N()+'. Commands &amp; Queries',t.cmds.map(c=>'<div class="cmd-item"><div class="pills">'
      +'<span class="pill">'+esc(c.run)+'</span><span class="pill env">'+esc(c.env)+'</span>'
      +'<span class="pill '+esc(c.risk)+'">'+esc(c.risk)+'</span>'+vBadge(c.v)+'</div>'
      +'<code class="codeblock">'+esc(c.c)+'</code>'
      +(c.run==='sql'&&typeof SBX_MISSIONS!=='undefined'&&SBX_MISSIONS[id]?'<button class="btn ghost sm sbx-runit" data-sbxtry="'+id+'" data-sbxcmd="'+t.cmds.indexOf(c)+'">Run in sandbox &rarr;</button>':'')
      +'<div class="meta-txt"><b>What:</b> '+esc(c.d)+'</div>'
      +'<div class="meta-txt"><b>When:</b> '+esc(c.when)+'</div></div>').join(''),false)
    +sec(N()+'. What Goes Wrong',t.wrong.map(w=>'<div class="wrong-item">'
      +'<div style="font-weight:600;margin-bottom:4px">'+esc(w.sym)+'</div>'
      +'<div class="meta-txt"><b>Causes:</b> '+esc(w.causes.join('; '))+'</div>'
      +'<div class="meta-txt"><b>Check first:</b> '+esc(w.first)+'</div>'
      +'<div class="meta-txt"><b>Fix:</b> '+esc(w.fix)+'</div></div>').join(''),false)
    +sec(N()+'. Do Not',t.dont.map(d=>'<div class="dont-item">'+esc(d)+'</div>').join(''),false)
    +sec(N()+'. Interview Questions ('+iqs.length+')',iqs.map(q=>{
      const qbm=!!S.bookmarks['iq:'+q.id];
      return '<div class="iq-item" data-iqitem="'+q.id+'">'
        +'<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px"><span><span class="pill lvl'+q.lvl+'">L'+q.lvl+'</span> '+realPill(q)+'</span>'
        +'<button class="star-btn'+(qbm?' on':'')+'" style="min-height:30px;padding:0 8px;font-size:.66rem" data-bm="iq:'+q.id+'">'+(qbm?'STARRED':'+ STAR')+'</button></div>'
        +'<div style="font-weight:600;margin-bottom:6px">'+esc(q.q)+'</div>'
        +'<button class="btn ghost sm" data-iqtoggle="'+q.id+'">Toggle model answer</button>'
        +'<div class="iq-ans"><p>'+esc(q.ans)+'</p>'
        +'<div class="meta-txt"><b>Key points:</b> '+esc(q.must.join(' | '))+'</div>'
        +(q.follow||[]).map(f=>'<div class="meta-txt" style="margin-top:6px"><b>Follow-up:</b> '+esc(f.q)+'<br><i>'+esc(f.ans)+'</i></div>').join('')
        +'<div class="trap-box"><b>Common trap:</b> '+esc(q.trap)+'</div>'+realSrc(q)+'</div></div>';
    }).join(''),false)
    +sec(N()+'. Key Numbers &amp; Defaults',t.nums.map(n=>'<div class="num-item">'
      +'<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap">'
      +'<b>'+esc(n.k)+'</b>'+vBadge(n.v)+'</div>'
      +'<div class="meta-txt">'+esc(n.val)+'</div></div>').join('')
      +(t.refs&&t.refs.length?'<div class="meta-txt" style="margin-top:8px"><b>Refs:</b> '+t.refs.map(r=>'<a href="'+esc(r.url)+'" target="_blank" rel="noopener">'+esc(r.t)+'</a>').join(' &middot; ')+'</div>':''),false)
    +(eq?'<div class="card gold-glow" id="exitTicketCard"><div class="eyebrow">Mastery Exit Ticket (+25 XP)</div>'
      +'<div style="font-weight:650;margin-bottom:10px">'+esc(eq.q)+'</div>'
      +eq.o.map((o,i)=>'<button class="opt" data-exopt="'+i+'">'+esc(o)+'</button>').join('')
      +'<div id="exitTicketMsg"></div></div>':'')
    +'<div class="btnrow"><button class="btn ghost sm" data-markmaster="'+id+'">'+(mOn?'Mastered (Tap to Unmark)':'Mark Mastered Manually')+'</button></div>';
  window.scrollTo(0,0);
}

/* ==========================================================================
   SIMS HUB & WAR ROOM (5A), TOKEN CONSOLE (5B), DRILL (5C), DETECTIVE (5E), ARCADE
   ========================================================================== */
function renderSimsHome(){
  $('simsHome').style.display='block';
  $('simsRun').style.display='none';
  $('labDetail').style.display='none';
  $('simsSubList').innerHTML='';
  $('simsHubGrid').innerHTML=
    (typeof SBX_MISSIONS!=='undefined'?'<button class="scard hi" style="grid-column:1/-1" data-simcat="sbx"><span class="sn">REAL SQL &middot; ONE PER TOPIC</span><span class="st">HANA Sandbox Missions</span><span class="ss">'+Object.keys(SBX_MISSIONS).length+' missions &middot; '+Object.keys(SBX_MISSIONS).filter(k=>S.sbx&&S.sbx[k]&&S.sbx[k].complete).length+' done</span></button>':'')
   +'<button class="scard hi" data-simcat="inc"><span class="sn">5A &middot; WAR ROOM</span><span class="st">Incident Simulator</span><span class="ss">'+INCIDENTS.length+' live scenarios</span></button>'
   +'<button class="scard hi" data-simcat="labs"><span class="sn">VISUAL LABS</span><span class="st">Internals Sandboxes</span><span class="ss">'+VISUAL_LABS.length+' interactive sims</span></button>'
   +'<button class="scard" data-simcat="cli"><span class="sn">5B &middot; TOKENS / CLI</span><span class="st">Console Lab</span><span class="ss">'+CONSOLE.length+' SQL &amp; OS tasks</span></button>'
   +'<button class="scard" data-simcat="drill"><span class="sn">5C &middot; 30s TIMER</span><span class="st">First-5-Minutes</span><span class="ss">'+DRILL.length+' triage drills</span></button>'
   +'<button class="scard" data-simcat="detect"><span class="sn">5E &middot; FORENSICS</span><span class="st">Root-Cause Detective</span><span class="ss">'+DETECT.length+' cases</span></button>'
   +'<button class="scard" data-simcat="rapid"><span class="sn">ARCADE</span><span class="st">Rapid Fire T/F</span><span class="ss">'+RAPID.length+' traps</span></button>'
   +'<button class="scard" style="grid-column:1/-1" data-simcat="seq"><span class="sn">ARCADE</span><span class="st">Chain Builder Runbooks</span><span class="ss">'+SEQS.length+' ordered procedures</span></button>';
}
function showSimList(cat){
  let h='';
  if(cat==='sbx'&&typeof SBX_MISSIONS!=='undefined') h=STAGES.map(st=>'<div class="eyebrow" style="margin:12px 0 6px">Stage '+st.id+' &middot; '+esc(st.name)+'</div>'
    +TOPICS.filter(t=>t.st===st.id&&SBX_MISSIONS[t.id]).map(t=>{const m=SBX_MISSIONS[t.id], pr=(S.sbx||{})[t.id], n=pr&&pr.done?Object.keys(pr.done).length:0;
      return '<button class="opt" data-sbxopen="'+t.id+'"><b>'+esc(m.t)+'</b>'+(pr&&pr.complete?' [DONE]':'')+'<br><span class="meta-txt">'+esc(t.t)+' &middot; '+(pr&&pr.complete?'complete':(n?n+' of '+m.steps.length+' steps':m.steps.length+' steps'))+'</span></button>';}).join('')).join('');
  if(cat==='labs') h=VISUAL_LABS.map(l=>'<button class="opt" data-lab="'+l.id+'"><b>'+esc(l.t)+'</b>'+(S.labs[l.id]?' [DONE]':'')+'<br><span class="meta-txt">'+esc(l.sub)+'</span></button>').join('');
  if(cat==='inc') h=INCIDENTS.map(i=>'<button class="opt" data-inc="'+i.id+'"><b>S'+i.st+': '+esc(i.t)+'</b><br><span class="meta-txt">Best: '+(S.inc[i.id]?S.inc[i.id].best+'%':'not run')+'</span></button>').join('');
  if(cat==='cli') h=CONSOLE.map(c=>{
    const st=S.cli[c.id]==='assisted'?'Assisted':(S.cli[c.id]?'Completed':'Open');
    return '<button class="opt" data-cli="'+c.id+'"><b>S'+c.st+':</b> '+esc(c.brief)+'<br><span class="meta-txt">'+st+'</span></button>';
  }).join('');
  if(cat==='drill') h=DRILL.map(d=>'<button class="opt" data-drill="'+d.id+'"><b>S'+d.st+':</b> '+esc(d.symptom)+(S.drill[d.id]?' [DONE]':'')+'</button>').join('');
  if(cat==='detect') h=DETECT.map(d=>'<button class="opt" data-detect="'+d.id+'"><b>S'+d.st+':</b> '+esc(d.symptom)+(S.detect[d.id]?' [SOLVED]':'')+'</button>').join('');
  if(cat==='rapid'){startRapid();return;}
  if(cat==='seq') h=SEQS.map(s=>'<button class="opt" data-seqid="'+s.id+'"><b>S'+s.st+': '+esc(s.t)+'</b>'+(S.seq[s.id]?(S.seq[s.id].perfect?' [CLEAN]':' [DONE]'):'')+'</button>').join('');
  $('simsSubList').innerHTML='<div class="card"><div class="eyebrow">'+esc(SIMCAT_NAMES[cat]||'Select scenario')+'</div>'+h+'</div>';
  /* the list renders below the hub cards: bring it into view, or on a phone the tap looks like it did nothing */
  const sl=$('simsSubList'); if(sl&&$('view-sims').classList.contains('on')){const y=sl.getBoundingClientRect().top+window.scrollY-($('appHdr')?$('appHdr').offsetHeight:0)-6; window.scrollTo(0,Math.max(0,y));}
}

/* 5A: WAR-ROOM INCIDENT SIMULATOR */
let INC_STATE=null;
function startIncident(id){
  const inc=INCIDENTS.find(x=>x.id===id); if(!inc)return;
  INC_STATE={
    inc, mins:0, impact:inc.clock||10, usedTools:[], path:[], log:[],
    earlyDestructive:false, firstGood:null, resolved:false,
    rootPick:null, prevPick:null, commPick:null, err:'',
    bridge:{who:'P1 Bridge | Ops Lead', txt:'Stakeholders are joining the call. Keep calm, gather read-only evidence first, and tell us what you find.'}
  };
  gotoView('sims'); $('simsHome').style.display='none'; $('simsRun').style.display='block';
  renderIncident();
}
function renderIncident(){
  const st=INC_STATE, inc=st.inc;
  const keyHits=inc.keyTools.filter(kt=>st.usedTools.indexOf(kt)>=0).length;
  const evPct=Math.round(100*keyHits/Math.max(1,inc.keyTools.length));
  const svcState=st.resolved?'GREEN':(st.impact>=45?'RED':'YELLOW');
  const spStep=st.resolved?(st.rootPick!==null&&st.prevPick!==null&&st.commPick!==null?6:5):(keyHits>=inc.keyTools.length?4:(st.usedTools.length?3:1));
  const spNames=['1.TRIAGE','2.PRESERVE','3.DIAGNOSE','4.FIX','5.VERIFY','6.PREVENT'];

  $('simsRun').innerHTML='<div class="btnrow" style="margin-top:0;margin-bottom:10px"><button class="btn ghost sm" id="simBack">&larr; War Room List</button></div>'
    +'<div class="eyebrow">5A &middot; P1 War Room (Stage '+inc.st+')</div><h2>'+esc(inc.t)+'</h2>'
    +'<p class="sub">'+esc(inc.intro)+'</p>'
    +'<div class="spine-bar">'+spNames.map((n,i)=>'<div class="sp-node '+(i+1<spStep?'done':(i+1===spStep?'on':''))+'">'+n+'</div>').join('')+'</div>'
    +'<div class="hud">'
    +'<div class="hud-box"><span class="hud-k">Service</span><span class="hud-v '+(svcState==='GREEN'?'ok':(svcState==='RED'?'bad':''))+'">'+svcState+'</span></div>'
    +'<div class="hud-box"><span class="hud-k">Blast Radius</span><span class="hud-v '+(st.impact>=40?'bad':'petrol')+'">'+st.impact+'%</span></div>'
    +'<div class="hud-box"><span class="hud-k">Sim Clock</span><span class="hud-v">'+st.mins+'m</span></div>'
    +'<div class="hud-box"><span class="hud-k">Evidence</span><span class="hud-v '+(evPct===100?'ok':'petrol')+'">'+evPct+'%</span></div>'
    +'</div>'
    +'<div class="bridge-feed"><div class="bridge-who">'+esc(st.bridge.who)+'</div><div class="bridge-txt">'+esc(st.bridge.txt)+'</div></div>'
    +'<div class="term-log" id="incLog">'+(st.log.length?st.log.map(l=>'<div class="t-entry">'
      +'<div class="t-cmd">$ '+esc(l.cmd)+'</div>'+(l.out?'<div class="t-out">'+esc(l.out)+'</div>':'')
      +(l.eff?'<div class="t-eff '+l.cls+'">'+esc(l.eff)+'</div>':'')+'</div>').join(''):'<div class="meta-txt">Terminal ready. Run read-only diagnostics first before touching fix actions.</div>')+'</div>'
    +'<div class="card"><div class="eyebrow">Diagnostic Toolbox (Read-Only)</div>'
    +inc.tools.map(t=>'<button class="tool-btn'+(st.usedTools.indexOf(t.id)>=0?' used':'')+'" data-inctool="'+t.id+'">'
      +'<div class="tb-top"><span>'+esc(t.label)+'</span><span class="pill ro">+'+t.cost+'m</span></div>'
      +'<div class="tb-cmd">'+esc(t.cmd)+'</div></button>').join('')+'</div>'
    +'<div class="card"><div class="eyebrow">Fix Actions</div>'
    +inc.fixes.map(f=>'<button class="tool-btn" data-incfix="'+f.id+'">'
      +'<div class="tb-top"><span>'+esc(f.label)+'</span><span class="pill '+(f.risk===2?'destructive':f.risk===1?'cfg':'ro')+'">risk '+f.risk+'</span></div></button>').join('')+'</div>'
    +(st.resolved?'<div class="card gold-glow"><div class="eyebrow">Close P1 Incident (Verify &amp; Prevent)</div>'
      +'<p style="font-weight:600;margin-bottom:6px">Root cause:</p>'+inc.root.opts.map((o,i)=>'<button class="opt'+(st.rootPick===i?' sel':'')+'" data-incroot="'+i+'">'+esc(o)+'</button>').join('')
      +'<p style="font-weight:600;margin:10px 0 6px">Prevention step:</p>'+inc.prevent.opts.map((o,i)=>'<button class="opt'+(st.prevPick===i?' sel':'')+'" data-incprev="'+i+'">'+esc(o)+'</button>').join('')
      +'<p style="font-weight:600;margin:10px 0 6px">Stakeholder communication:</p>'+inc.comms.opts.map((o,i)=>'<button class="opt'+(st.commPick===i?' sel':'')+'" data-inccomm="'+i+'">'+esc(o)+'</button>').join('')
      +(st.err?'<div class="expl">'+esc(st.err)+'</div>':'')
      +'<button class="btn gold full" id="incDebriefBtn" style="margin-top:8px">Finish &amp; View Interview Debrief</button></div>':'');
}
function runIncTool(tid){
  const st=INC_STATE, t=st.inc.tools.find(x=>x.id===tid); if(!t)return;
  if(st.firstGood===null) st.firstGood=true;
  if(st.usedTools.indexOf(tid)<0){st.usedTools.push(tid);st.mins+=t.cost;st.impact=Math.min(100,st.impact+st.inc.impactRate);}
  st.path.push('DIAG: '+t.label);
  const hits=st.inc.keyTools.filter(kt=>st.usedTools.indexOf(kt)>=0).length;
  if(hits>=st.inc.keyTools.length) st.bridge={who:'P1 Bridge | Incident Lead',txt:'Solid evidence collected ('+hits+'/'+st.inc.keyTools.length+' key checks). Ready for your targeted, least-destructive fix.'};
  else st.bridge={who:'P1 Bridge | VP Operations',txt:'We are at '+st.mins+' minutes and '+st.impact+'% impact - someone on chat wants to bounce HANA right now. Keep verifying fast!'};
  st.log.push({cmd:t.cmd,out:t.out,eff:'',cls:''}); renderIncident();
}
function runIncFix(fid){
  const st=INC_STATE, f=st.inc.fixes.find(x=>x.id===fid); if(!f)return;
  if(st.firstGood===null) st.firstGood=false;
  st.mins+=f.cost; st.impact=Math.max(0,Math.min(100,st.impact+f.impactDelta));
  const missing=(f.requires||[]).some(r=>st.usedTools.indexOf(r)<0);
  if(f.risk===2 || missing) st.earlyDestructive=true;
  if(f.outcome==='resolved'){
    st.resolved=true;
    st.bridge={who:'P1 Bridge | App & Business Lead',txt:'Confirmed! Live traffic is recovering and monitors are turning GREEN. Complete root cause, prevention, and comms to close the bridge.'};
  }else{
    st.bridge={who:'P1 Bridge | Escalation Alert',txt:'WHOA - impact just jumped to '+st.impact+'%! '+f.effect};
  }
  st.path.push('FIX: '+f.label);
  st.log.push({cmd:'ACTION: '+f.label,out:'',eff:f.effect,cls:f.outcome==='resolved'?'ok':'bad'});
  renderIncident();
}
function finishIncident(){
  const st=INC_STATE, inc=st.inc;
  if(st.rootPick===null||st.prevPick===null||st.commPick===null){
    st.err='Select root cause, prevention step, and stakeholder communication before finishing.';
    renderIncident(); return;
  }
  const keyHits=inc.keyTools.filter(kt=>st.usedTools.indexOf(kt)>=0).length;
  const missed=inc.keyTools.filter(kt=>st.usedTools.indexOf(kt)<0)
    .map(kt=>{const t=inc.tools.find(x=>x.id===kt);return t?t.label:kt;});
  let score=0;
  if(st.firstGood) score+=10;
  score+=Math.round((keyHits/Math.max(1,inc.keyTools.length))*25);
  if(!st.earlyDestructive) score+=15;
  if(st.rootPick===inc.root.a) score+=20;
  if(st.prevPick===inc.prevent.a) score+=15;
  if(st.commPick===inc.comms.a) score+=15;
  const rec=S.inc[inc.id]||{best:0,runs:0}; rec.runs++; if(score>rec.best)rec.best=score; S.inc[inc.id]=rec;
  addXP(Math.round(score/2),score>=70?'War Room Cleared':'War Room Attempt');
  $('simsRun').innerHTML='<div class="qbox"><div class="eyebrow">P1 War Room Debrief</div>'
    +'<div class="score-big">'+score+'%</div>'
    +'<div class="score-note">'+(score>=70?'Gate passed!':'Below 70% - replay to gather full evidence first.')+' Time: '+st.mins+'m &middot; +'+Math.round(score/2)+' XP</div>'
    +'<div class="card"><div class="eyebrow">Your Path</div><ol style="padding-left:18px;font-size:.82rem">'
    +st.path.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ol>'
    +(missed.length?'<div class="trap-box"><b>Missed key diagnostics:</b> '+esc(missed.join('; '))+'</div>':'<div class="meta-txt" style="color:var(--ok)">All key diagnostics gathered.</div>')+'</div>'
    +'<div class="card"><div class="eyebrow">Ideal Path</div><ol style="padding-left:18px;font-size:.84rem">'
    +inc.debrief.ideal.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ol></div>'
    +'<div class="card gold-glow"><div class="eyebrow">Say It In The Interview</div><p style="font-size:.85rem">'+esc(inc.debrief.say)+'</p></div>'
    +'<div class="btnrow"><button class="btn ghost" id="simBack">War Rooms</button><button class="btn gold" data-inc="'+inc.id+'">Replay</button></div></div>';
}

/* 5B: CONSOLE LAB (DUAL MODE: TAP TOKENS + KEYBOARD) */
let CLI_STATE=null;
function tokenizeCmd(ans){
  const parts=ans.trim().split(/\s+/);
  // Group into comfortable 5-8 mobile chunks
  const chunks=[];
  const step=parts.length>10?2:1;
  for(let i=0;i<parts.length;i+=step){chunks.push(parts.slice(i,i+step).join(' '));}
  const distractors=['OVERWRITE','KILL -9','DROP SYSTEM','FORCE_ALL'].filter(d=>!ans.toUpperCase().includes(d)).slice(0,2);
  return shuffle(chunks.concat(distractors).map((t,idx)=>({t,idx})));
}
function startConsole(id){
  const item=CONSOLE.find(x=>x.id===id); if(!item)return;
  const mobileDefault=(window.innerWidth<900);
  CLI_STATE={item,mode:mobileDefault?'tokens':'type',bank:tokenizeCmd(item.answer),picked:[],tries:0,lastVal:'',out:'',msg:'',done:false};
  gotoView('sims'); $('simsHome').style.display='none'; $('simsRun').style.display='block';
  renderConsole();
}
function renderConsole(){
  const st=CLI_STATE;
  const assembled=st.picked.map(id=>st.bank.find(x=>x.idx===id).t).join(' ');
  $('simsRun').innerHTML='<div class="btnrow" style="margin-top:0;margin-bottom:10px">'
    +'<button class="btn ghost sm" id="simBack">&larr; Console Lab</button>'
    +'<button class="btn petrol sm" id="cliModeToggle">'+(st.mode==='tokens'?'Switch to Keyboard Mode':'Switch to Tap-Token Mode')+'</button></div>'
    +'<div class="qbox"><div class="eyebrow">5B &middot; Console Lab (Stage '+st.item.st+')</div>'
    +'<div class="qq">'+esc(st.item.brief)+'</div>'
    +(st.mode==='tokens'
      ?'<div class="meta-txt" style="margin-bottom:6px">Tap tokens in order (tap placed token to remove):</div>'
       +'<div class="tok-zone">'+(st.picked.length?st.picked.map((id,pos)=>{
         const tk=st.bank.find(x=>x.idx===id);
         return '<button class="tok picked" data-tokrm="'+pos+'">'+esc(tk.t)+'</button>';
       }).join(''):'<span class="meta-txt">Tap command chips below...</span>')+'</div>'
       +'<div class="tok-bank">'+st.bank.map(tk=>'<button class="tok'+(st.picked.indexOf(tk.idx)>=0?' used':'')+'" data-tokadd="'+tk.idx+'">'+esc(tk.t)+'</button>').join('')+'</div>'
      :'<input class="cli-input" id="cliIn" value="'+esc(st.lastVal||assembled)+'" placeholder="Type SQL or OS command..." autocomplete="off">')
    +'<div class="btnrow"><button class="btn gold" id="cliRunBtn">Execute</button><button class="btn ghost sm" id="cliAnsBtn">Show answer</button></div>'
    +(st.msg?'<div class="expl">'+esc(st.msg)+'</div>':'')
    +(st.out?'<div class="term-log" style="margin-top:10px"><div class="t-out">'+esc(st.out)+'</div></div>':'')+'</div>';
  if(st.mode==='type'){const inp=$('cliIn'); if(inp) inp.focus();}
}
function evalConsole(){
  const st=CLI_STATE;
  const val=(st.mode==='tokens'?st.picked.map(id=>st.bank.find(x=>x.idx===id).t).join(' '):($('cliIn')?$('cliIn').value:'')).trim();
  st.lastVal=val;
  const ok=st.item.accept.some(pat=>new RegExp(pat,'i').test(val));
  if(ok){
    st.out=st.item.out; st.msg='Matched cleanly! Task completed (+15 XP).';
    if(S.cli[st.item.id]!=='assisted') S.cli[st.item.id]=true;
    addXP(15,'Console Lab');
  }else{
    st.tries++; st.msg='Not quite.'+(st.tries>=2?' Hint: '+st.item.hint:' Try again.');
  }
  renderConsole();
}

/* 5C: First-5-Minutes Drill */
let DR_STATE=null;
function startDrill(id){
  const d=DRILL.find(x=>x.id===id); if(!d)return;
  DR_STATE={d,shuffled:shuffle(d.items.map((t,i)=>({t,i}))),picked:[],left:30,done:false,saved:false};
  gotoView('sims'); $('simsHome').style.display='none'; $('simsRun').style.display='block';
  renderDrill();
  clearTimers();
  activeTimer=setInterval(()=>{
    DR_STATE.left--; const el=$('drTimer'); if(el){el.textContent=DR_STATE.left+'s';el.classList.toggle('low',DR_STATE.left<=8);}
    if(DR_STATE.left<=0){clearTimers();DR_STATE.done=true;renderDrill();}
  },1000);
}
function renderDrill(){
  const st=DR_STATE, d=st.d;
  const ok=st.done && st.picked.length===3 && d.order.every((v,k)=>st.picked[k]===v);
  if(st.done && !st.saved){st.saved=true; if(ok)S.drill[d.id]=true; addXP(ok?20:5,ok?'Triage Exact':'Drill Done');}
  $('simsRun').innerHTML='<div class="btnrow" style="margin-top:0;margin-bottom:10px"><button class="btn ghost sm" id="simBack">&larr; Sims</button></div>'
    +'<div class="qbox"><div class="qprog"><span>5C &middot; Pick first 3 actions in order</span><span id="drTimer" class="qtimer '+(st.left<=8?'low':'')+'">'+st.left+'s</span></div>'
    +'<div class="qq">'+esc(d.symptom)+'</div>'
    +'<div class="meta-txt" style="margin-bottom:8px">Selected: '+st.picked.length+' / 3 (tap again to undo)</div>'
    +st.shuffled.map(x=>{
      const pos=st.picked.indexOf(x.i);
      return '<button class="opt'+(pos>=0?' sel':'')+'" data-drpick="'+x.i+'"'+(st.done?' disabled':'')+'>'+(pos>=0?'<b>'+(pos+1)+'.</b> ':'')+esc(x.t)+'</button>';
    }).join('')
    +(st.done?'<div class="expl">'+(ok?'Exact order! (+20 XP) ':'Review order: ')+d.order.map((idx,k)=>(k+1)+') '+d.items[idx]).join(' -> ')+'. '+esc(d.why)+'</div>'
      +'<div class="btnrow"><button class="btn ghost" id="simBack">Sims</button><button class="btn gold" data-drill="'+d.id+'">Retry</button></div>':'')+'</div>';
}

/* 5E: Root-Cause Detective */
let DT_STATE=null;
function startDetect(id){
  const d=DETECT.find(x=>x.id===id); if(!d)return;
  DT_STATE={d,rc:null,fx:null,saved:false};
  gotoView('sims'); $('simsHome').style.display='none'; $('simsRun').style.display='block';
  renderDetect();
}
function renderDetect(){
  const st=DT_STATE, d=st.d;
  const done=st.rc!==null && st.fx!==null;
  if(done && !st.saved){
    st.saved=true; const ok=(st.rc===d.a && st.fx===d.fa);
    if(ok) S.detect[d.id]=true; addXP(ok?20:5,ok?'Case Solved':'Case Reviewed');
  }
  $('simsRun').innerHTML='<div class="btnrow" style="margin-top:0;margin-bottom:10px"><button class="btn ghost sm" id="simBack">&larr; Sims</button></div>'
    +'<div class="qbox"><div class="eyebrow">5E &middot; Root-Cause Detective</div><div class="qq">'+esc(d.symptom)+'</div>'
    +'<div class="term-log">'+d.evidence.map(e=>'<div class="t-out">- '+esc(e)+'</div>').join('')+'</div>'
    +'<p style="font-weight:600;margin-bottom:6px">Most likely root cause:</p>'
    +d.opts.map((o,i)=>'<button class="opt'+(done?(i===d.a?' right':(st.rc===i?' wrong':'')):(st.rc===i?' sel':''))+'" data-dtrc="'+i+'"'+(done?' disabled':'')+'>'+esc(o)+'</button>').join('')
    +'<p style="font-weight:600;margin:10px 0 6px">Right fix:</p>'
    +d.fix.map((o,i)=>'<button class="opt'+(done?(i===d.fa?' right':(st.fx===i?' wrong':'')):(st.fx===i?' sel':''))+'" data-dtfx="'+i+'"'+(done?' disabled':'')+'>'+esc(o)+'</button>').join('')
    +(done?'<div class="expl">'+esc(d.x)+'</div><div class="btnrow"><button class="btn ghost" id="simBack">Sims</button><button class="btn gold" data-detect="'+d.id+'">Replay</button></div>':'')+'</div>';
}

/* Arcade: Rapid Fire & Chain Builder */
let RF=null, SQ=null;
function startRapid(){
  RF={list:shuffle(RAPID.slice()).slice(0,12),i:0,score:0,streak:0,best:0,left:10,ans:false};
  gotoView('sims'); $('simsHome').style.display='none'; $('simsRun').style.display='block';
  showRapid();
}
function showRapid(){
  const q=RF.list[RF.i]; RF.ans=false; RF.left=10;
  $('simsRun').innerHTML='<div class="btnrow" style="margin-top:0;margin-bottom:10px"><button class="btn ghost sm" id="simBack">&larr; Sims</button></div>'
    +'<div class="qbox"><div class="qprog"><span>Rapid Fire '+(RF.i+1)+'/'+RF.list.length+' &middot; streak '+RF.streak+'</span><span id="rfT" class="qtimer">10s</span></div>'
    +'<div class="qq">'+esc(q.s)+'</div>'
    +'<div class="bigbtns"><button class="tf" data-rftf="1">TRUE</button><button class="tf" data-rftf="0">FALSE</button></div>'
    +'<div class="expl" id="rfEx" style="display:none"></div>'
    +'<button class="btn gold full" id="rfNext" style="display:none">Next</button></div>';
  clearTimers();
  activeTimer=setInterval(()=>{RF.left--;const e=$('rfT');if(e){e.textContent=RF.left+'s';e.classList.toggle('low',RF.left<=3);}if(RF.left<=0){clearTimers();ansRapid(-1);}},1000);
}
function ansRapid(v){
  if(RF.ans)return; RF.ans=true; clearTimers();
  const q=RF.list[RF.i], ok=v!==-1 && ((v===1)===q.t);
  const btns=document.querySelectorAll('.tf');
  btns.forEach(b=>b.disabled=true);
  if(btns.length===2){
    btns[q.t?0:1].classList.add('right');
    if(!ok && v!==-1) btns[v===1?0:1].classList.add('wrong');
  }
  if(ok){RF.streak++;RF.best=Math.max(RF.best,RF.streak);RF.score+=10+2*(RF.streak-1);}
  else{RF.streak=0;}
  $('rfEx').textContent=(v===-1?'Time up. ':'')+q.x; $('rfEx').style.display='block'; $('rfNext').style.display='block';
}
function finishRapid(){
  S.rapid.best=Math.max(S.rapid.best||0,RF.score);
  S.rapid.bestStreak=Math.max(S.rapid.bestStreak||0,RF.best);
  addXP(RF.score,'Rapid Fire');
  $('simsRun').innerHTML='<div class="qbox"><div class="eyebrow">Rapid Fire Result</div>'
    +'<div class="score-big">'+RF.score+' pts</div>'
    +'<div class="score-note">Best streak: '+RF.best+' &middot; +'+RF.score+' XP</div>'
    +'<div class="btnrow"><button class="btn ghost" id="simBack">Sims</button><button class="btn gold" data-simcat="rapid">Play Again</button></div></div>';
}
function startSeq(id){
  const sq=SEQS.find(x=>x.id===id); if(!sq)return;
  SQ={sq,pos:0,miss:0,saved:false,pool:shuffle(sq.steps.map((s,i)=>i))};
  gotoView('sims'); $('simsHome').style.display='none'; $('simsRun').style.display='block';
  renderSeq();
}
function renderSeq(){
  const done=SQ.pos>=SQ.sq.steps.length;
  if(done && !SQ.saved){
    SQ.saved=true;
    const rec=S.seq[SQ.sq.id]||{}; rec.done=true; if(SQ.miss===0)rec.perfect=true; S.seq[SQ.sq.id]=rec;
    addXP(Math.max(10,40-10*SQ.miss),'Runbook Cleared');
  }
  const placed=SQ.sq.steps.slice(0,SQ.pos).map((s,k)=>'<div class="opt right"><b>'+(k+1)+'.</b> '+esc(s)+'</div>').join('');
  $('simsRun').innerHTML='<div class="btnrow" style="margin-top:0;margin-bottom:10px"><button class="btn ghost sm" id="simBack">&larr; Sims</button></div>'
    +'<div class="qbox"><div class="qprog"><span>Chain Builder: '+esc(SQ.sq.t)+'</span><span>'+SQ.miss+' misses</span></div>'
    +placed
    +(done?'<div class="score-big">'+(SQ.miss===0?'Flawless':SQ.miss+' misses')+'</div>'
      +'<div class="btnrow"><button class="btn ghost" id="simBack">Sims</button><button class="btn gold" data-seqid="'+SQ.sq.id+'">Replay</button></div>'
      :SQ.pool.filter(i=>i>=SQ.pos).map(i=>'<button class="opt" data-sqtap="'+i+'">'+esc(SQ.sq.steps[i])+'</button>').join(''))+'</div>';
}

/* ==========================================================================
   VOICE INTERVIEW MOCK (5D) + AUTO RUBRIC MATCHER + 15-MIN CRAM SPRINT
   ========================================================================== */
let IV={list:[],i:0,rev:false,typed:'',scores:[],left:120,cram:false};
const SpeechAPI=window.SpeechRecognition||window.webkitSpeechRecognition||null;

function renderIvHome(){
  clearTimers();
  $('ivHome').style.display='block'; $('ivRun').style.display='none';
  $('ivStage').innerHTML='<option value="all">All Stages</option>'+STAGES.map(s=>'<option value="'+s.id+'">Stage '+s.id+' - '+esc(s.name)+'</option>').join('');
  if(typeof renderBankEntry==='function')renderBankEntry();
  $('ivBankInfo').textContent=IQ.length+' spoken-style questions loaded ('+IQ.filter(q=>q.kind==='real').length+' real issues from SAP KBAs). Browser voice mic: '+(SpeechAPI?'READY':'Type mode (mic unsupported in this browser)');
}
function startInterview(mode,singleId){
  let pool=IQ.slice();
  if(singleId){
    pool=IQ.filter(q=>q.id===singleId);
  }else if(mode==='cram'){
    // Prioritize bookmarked IQs + weakest L2/L3 IQs
    const bms=pool.filter(q=>S.bookmarks['iq:'+q.id]);
    const weak=pool.filter(q=>!S.bookmarks['iq:'+q.id] && q.lvl>=2).sort((a,b)=>(S.iv[a.id]||0)-(S.iv[b.id]||0));
    pool=bms.concat(weak).slice(0,8);
  }else if(mode==='filtered'){
    const stVal=$('ivStage').value, lvVal=$('ivLevel').value;
    if(stVal!=='all') pool=pool.filter(q=>q.st===+stVal);
    if(lvVal==='real') pool=pool.filter(q=>q.kind==='real');
    else if(lvVal!=='all') pool=pool.filter(q=>q.lvl===+lvVal);
  }
  if(!pool.length) pool=IQ.slice();
  const list=(mode==='cram'||singleId)?pool:shuffle(pool).slice(0,mode==='loop'?10:pool.length);
  IV={list,i:0,rev:false,typed:'',scores:[],left:mode==='cram'?900:120,cram:mode==='cram'};
  gotoView('interview');
  $('ivHome').style.display='none'; $('ivRun').style.display='block';
  startIvTimer();
  renderIvQ();
}
function startIvTimer(){
  clearTimers();
  const q=IV.list[IV.i];
  if(!IV.cram) IV.left=q?(q.lvl===1?90:q.lvl===2?120:180):120;
  activeTimer=setInterval(()=>{
    IV.left--;
    const el=$('ivTimer');
    if(el){
      const m=Math.floor(Math.max(0,IV.left)/60), s=Math.max(0,IV.left)%60;
      el.textContent=m+':'+String(s).padStart(2,'0');
      el.classList.toggle('low',IV.left<=20);
    }
    if(IV.left<=0){clearTimers(); if(IV.cram) finishInterview();}
  },1000);
}
function matchMustPoints(typed,mustArr){
  const clean=typed.toLowerCase();
  if(clean.length<12) return mustArr.map(()=>false);
  const stop=new Set(['with','from','that','this','into','only','when','then','than','your','have','will','does','must','over','just','they','them','their','what','about','after','before','more','less']);
  return mustArr.map(pt=>{
    const words=(pt.toLowerCase().match(/[a-z0-9_]{4,}/g)||[]).filter(w=>!stop.has(w));
    if(!words.length) return false;
    const hits=words.filter(w=>clean.includes(w)).length;
    return hits>=Math.max(1,Math.ceil(words.length*0.35));
  });
}
function toggleMic(){
  if(!SpeechAPI) return;
  if($('ivTyped')) IV.typed=$('ivTyped').value;
  if(isRec){stopMic(); renderIvQ(); return;}
  try{
    speechRec=new SpeechAPI();
    speechRec.continuous=true; speechRec.interimResults=true; speechRec.lang='en-IN';
    let baseText=($('ivTyped')?$('ivTyped').value:'').trim();
    if(baseText) baseText+=' ';
    speechRec.onresult=ev=>{
      let transcript='';
      for(let k=0;k<ev.results.length;k++) transcript+=ev.results[k][0].transcript;
      IV.typed=baseText+transcript;
      const box=$('ivTyped'); if(box) box.value=IV.typed;
    };
    speechRec.onerror=()=>{stopMic(); renderIvQ();};
    speechRec.onend=()=>{isRec=false; const b=$('ivMicBtn'); if(b){b.classList.remove('rec');b.textContent='Speak Answer (Mic)';}};
    speechRec.start(); isRec=true; renderIvQ();
  }catch(e){stopMic();}
}
function renderIvQ(){
  const q=IV.list[IV.i];
  const hasKey=(aiMode==='key'&&apiKey);
  const m=Math.floor(Math.max(0,IV.left)/60), s=Math.max(0,IV.left)%60;
  const qbm=!!S.bookmarks['iq:'+q.id];
  const autoHits=IV.rev?matchMustPoints(IV.typed,q.must):[];
  $('ivRun').innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">'
    +'<button class="btn ghost sm" id="ivBack">&larr; Setup</button>'
    +'<button class="star-btn'+(qbm?' on':'')+'" data-bm="iq:'+q.id+'">'+(qbm?'STARRED':'+ STAR')+'</button></div>'
    +'<div class="qbox"><div class="qprog"><span>'+(IV.cram?'15-MIN CRAM &middot; ':'')+'Q '+(IV.i+1)+'/'+IV.list.length+' &middot; Stage '+q.st+'</span>'
    +'<span><span id="ivTimer" class="qtimer '+(IV.left<=20?'low':'')+'">'+m+':'+String(s).padStart(2,'0')+'</span> <span class="pill lvl'+q.lvl+'">L'+q.lvl+'</span> '+realPill(q)+'</span></div>'
    +'<div class="qq">'+esc(q.q)+'</div>'
    +'<textarea class="txtarea" id="ivTyped" placeholder="Tap Speak Answer (Mic) or type your bullet points here...">'+esc(IV.typed)+'</textarea>'
    +(!IV.rev?'<div class="btnrow">'
      +(SpeechAPI?'<button class="btn mic-btn'+(isRec?' rec':'')+'" id="ivMicBtn">'+(isRec?'Listening... (Tap Stop)':'Speak Answer (Mic)')+'</button>':'')
      +'<button class="btn gold" id="ivReveal">Reveal Model Answer &amp; Auto-Check</button></div>'
      :'<div class="card" style="background:var(--surface2)"><div class="eyebrow">Model Spoken Answer</div><p style="font-size:.85rem">'+esc(q.ans)+'</p></div>'
       +'<div class="eyebrow">Self-Grade Required Points '+(autoHits.some(Boolean)?'(Green = Auto-Matched from Transcript)':'')+'</div>'
       +q.must.map((pt,k)=>'<label class="must-row'+(autoHits[k]?' matched':'')+'"><input type="checkbox" class="iv-chk" data-k="'+k+'"'+(autoHits[k]?' checked':'')+'><span>'+esc(pt)+'</span></label>').join('')
       +'<div class="trap-box"><b>Common trap:</b> '+esc(q.trap)+'</div>'+realSrc(q)
       +(q.follow&&q.follow.length?'<div class="card" style="margin-top:10px;background:var(--surface2)"><div class="eyebrow">Follow-Up Round</div>'
         +q.follow.map(f=>'<p style="font-weight:600;font-size:.85rem">'+esc(f.q)+'</p><p style="font-size:.83rem;color:var(--muted);margin-top:4px">'+esc(f.ans)+'</p>').join('')+'</div>':'')
       +(hasKey?'<button class="btn petrol full" id="ivAiGrade" style="margin-top:8px">Grade My Answer With AI Coach</button>':'')
       +'<button class="btn gold full" id="ivNext" style="margin-top:8px">Save Score &amp; Next</button>')+'</div>';
}
function finishInterview(){
  clearTimers();
  const avg=IV.scores.length?Math.round(IV.scores.reduce((a,b)=>a+b,0)/IV.scores.length):0;
  addXP(20,'Interview Loop Done');
  $('ivRun').innerHTML='<div class="qbox"><div class="eyebrow">Interview Session Complete</div>'
    +'<div class="score-big">'+avg+'%</div>'
    +'<div class="score-note">Completed '+IV.scores.length+' questions. Readiness Heat Map updated!</div>'
    +'<div class="btnrow"><button class="btn ghost" id="ivBack">Setup</button><button class="btn gold" id="ivStartLoop">New Full Loop (10)</button></div></div>';
}

/* ==========================================================================
   QUIZ ENGINE
   ========================================================================== */
let Q={list:[],i:0,score:0,mode:null,left:0,ans:false};
function renderQuizHome(){
  clearTimers();
  $('quizHome').style.display='block'; $('quizRun').style.display='none'; $('quizDone').style.display='none';
  if($('quizDiag')&&typeof dgHomeCard==='function') $('quizDiag').innerHTML=dgHomeCard();
  const due=dueQuizItems();
  if(due.length){
    $('quizDueCard').style.display='block';
    $('quizDueCard').innerHTML='<div class="eyebrow">Spaced Repetition</div><h3>'+due.length+' items due today</h3>'
      +'<button class="btn petrol full" data-qstart="due">Review Due Queue</button>';
  }else $('quizDueCard').style.display='none';

  $('quizGrid').innerHTML=STAGES.map(st=>{
    const cnt=QUIZ.filter(q=>q.st===st.id).length;
    const best=S.quiz[st.id]?S.quiz[st.id].best+'% best':'not run';
    return '<button class="scard" data-qstart="'+st.id+'"'+(cnt?'':' disabled')+'>'
      +'<span class="sn">Stage '+st.id+'</span><span class="st">'+esc(st.name)+'</span>'
      +'<span class="ss">'+cnt+' Q &middot; '+best+'</span></button>';
  }).join('')
  +'<button class="scard hi" style="grid-column:1/-1" data-qstart="mock"><span class="sn">Timed Mock</span>'
  +'<span class="st">40 Mixed Questions &middot; 90:00 &middot; Pass 70%+</span>'
  +'<span class="ss">'+(S.mock.attempts?S.mock.best+'% best ('+S.mock.attempts+' runs)':QUIZ.length+' questions in bank')+'</span></button>';
}
function startQuiz(mode){
  let list=[];
  if(mode==='mock') list=shuffle(QUIZ.slice()).slice(0,40);
  else if(mode==='due') list=shuffle(dueQuizItems());
  else list=shuffle(QUIZ.filter(q=>q.st===+mode));
  if(!list.length)return;
  Q={list,i:0,score:0,mode,left:mode==='mock'?90*60:0,ans:false};
  gotoView('quiz'); $('quizHome').style.display='none'; $('quizDone').style.display='none'; $('quizRun').style.display='block';
  if(mode==='mock'){
    $('qTimer').textContent='90:00';
    clearTimers();
    activeTimer=setInterval(()=>{
      Q.left--;
      const m=Math.floor(Q.left/60), s=Q.left%60;
      $('qTimer').textContent=String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');
      $('qTimer').classList.toggle('low',Q.left<600);
      if(Q.left<=0){clearTimers();finishQuiz();}
    },1000);
  }else $('qTimer').textContent='';
  showQ();
}
function showQ(){
  const q=Q.list[Q.i]; Q.ans=false;
  $('qCount').textContent='Q '+(Q.i+1)+' / '+Q.list.length+' | Stage '+q.st;
  $('qText').textContent=q.q;
  $('qOpts').innerHTML=q.o.map((o,i)=>'<button class="opt" data-qopt="'+i+'">'+esc(o)+'</button>').join('');
  $('qExpl').style.display='none'; $('qNext').style.display='none'; $('qAsk').style.display='none';
}
function answerQ(i){
  if(Q.ans)return; Q.ans=true;
  const q=Q.list[Q.i], idx=QUIZ.indexOf(q), opts=$('qOpts').children;
  const ok=(i===q.a);
  if(ok){Q.score++;opts[i].classList.add('right');}
  else{opts[i].classList.add('wrong');opts[q.a].classList.add('right');}
  if(idx>=0) leitnerRecord('q:'+idx,ok);
  $('qExpl').textContent=q.x; $('qExpl').style.display='block';
  $('qNext').style.display='inline-flex'; $('qNext').textContent=Q.i+1<Q.list.length?'Next':'Finish';
  $('qAsk').style.display='inline-flex';
}
function finishQuiz(){
  clearTimers();
  const pct=Math.round(100*Q.score/Q.list.length);
  if(Q.mode==='mock'){S.mock.attempts++;if(pct>S.mock.best)S.mock.best=pct;}
  else if(Q.mode!=='due'){const rec=S.quiz[Q.mode]||{best:0,attempts:0};rec.attempts++;if(pct>rec.best)rec.best=pct;S.quiz[Q.mode]=rec;}
  addXP(Q.score*2,pct>=70?'Quiz Passed!':'Quiz Complete');
  $('quizRun').style.display='none'; $('quizDone').style.display='block';
  $('doneLabel').textContent=Q.mode==='mock'?'Timed Mock':(Q.mode==='due'?'Spaced Repetition':'Stage '+Q.mode+' Quiz');
  $('doneScore').textContent=pct+'%';
  $('doneNote').textContent=(pct>=70?'Clear (70%+ gate passed).':'Below 70% - review explanations and retry.')+' +'+Q.score*2+' XP.';
}

/* ==========================================================================
   GLOBAL SEARCH & BOOKMARKS MODAL
   ========================================================================== */
function openSearch(prefill){
  $('searchModal').classList.add('on');
  const inp=$('globalSearchIn');
  inp.value=prefill||'';
  renderSearch(inp.value);
  setTimeout(()=>inp.focus(),40);
}
function closeSearch(){$('searchModal').classList.remove('on');}
function renderSearch(raw){
  const q=raw.trim().toLowerCase(), box=$('globalSearchRes');
  if(q===':bookmarks'){
    const keys=Object.keys(S.bookmarks||{}).filter(k=>S.bookmarks[k]);
    if(!keys.length){box.innerHTML='<p class="meta-txt">No bookmarks yet. Tap + STAR on any Topic Card or Interview Question.</p>';return;}
    box.innerHTML=keys.map(k=>{
      if(k.indexOf('t:')===0){
        const t=TOPICS.find(x=>x.id===k.slice(2));
        return t?'<button class="sres-item" data-srtopic="'+t.id+'"><span class="pill">Topic S'+t.st+'</span> <b>'+esc(t.t)+'</b></button>':'';
      }
      if(k.indexOf('iq:')===0){
        const iq=IQ.find(x=>x.id===k.slice(3));
        return iq?'<button class="sres-item" data-sriq="'+iq.id+'"><span class="pill lvl'+iq.lvl+'">IQ L'+iq.lvl+'</span> <b>'+esc(iq.q)+'</b></button>':'';
      }
      return '';
    }).join('');
    return;
  }
  if(!q){
    box.innerHTML='<p class="meta-txt">Search across 40 topics, 168 commands, 160 interview questions, 24 war rooms, and 5 visual labs.</p>';
    return;
  }
  const out=[];
  VISUAL_LABS.forEach(l=>{
    if((l.t+' '+l.sub).toLowerCase().includes(q))
      out.push('<button class="sres-item" data-srlab="'+l.id+'"><span class="pill env">VISUAL LAB</span> <b>'+esc(l.t)+'</b><div class="meta-txt">'+esc(l.sub)+'</div></button>');
  });
  TOPICS.forEach(t=>{
    if((t.t+' '+t.why).toLowerCase().includes(q))
      out.push('<button class="sres-item" data-srtopic="'+t.id+'"><span class="pill">TOPIC S'+t.st+'</span> <b>'+esc(t.t)+'</b></button>');
    t.cmds.forEach(c=>{
      if((c.c+' '+c.d).toLowerCase().includes(q) && out.length<25)
        out.push('<button class="sres-item" data-srtopic="'+t.id+'"><span class="pill ro">CMD S'+t.st+'</span> <span style="font-family:var(--mono);font-size:.74rem;color:#c9f0f5">'+esc(c.c.slice(0,85))+'</span><div class="meta-txt">'+esc(c.d)+'</div></button>');
    });
  });
  INCIDENTS.forEach(i=>{
    if((i.t+' '+i.intro).toLowerCase().includes(q) && out.length<30)
      out.push('<button class="sres-item" data-srinc="'+i.id+'"><span class="pill cfg">WAR ROOM S'+i.st+'</span> <b>'+esc(i.t)+'</b></button>');
  });
  IQ.forEach(iq=>{
    if(iq.q.toLowerCase().includes(q) && out.length<35)
      out.push('<button class="sres-item" data-sriq="'+iq.id+'"><span class="pill lvl'+iq.lvl+'">IQ L'+iq.lvl+' S'+iq.st+'</span> <b>'+esc(iq.q)+'</b></button>');
  });
  box.innerHTML=out.length?out.slice(0,28).join(''):'<p class="meta-txt">No matches found for "'+esc(raw)+'".</p>';
}

/* ==========================================================================
   COACH
   ========================================================================== */
function sysPrompt(){
  return 'You are a senior SAP HANA DBA and interview coach for Godawari. Estate: on-prem HANA 2.0 + SAP HANA Cloud. '
   +'Teach SAP HANA strictly in its own terms (never compare to or mention other database products). '
   +'Use the 6-step spine for incident questions: TRIAGE -> PRESERVE -> DIAGNOSE -> FIX -> VERIFY -> PREVENT. '
   +'Be direct, concrete, and cite exact M_ views, SQL, or OS commands. Never invent SAP URLs or Note numbers.';
}
function pushMsg(role,text){S.chat.push({role,text});if(S.chat.length>12)S.chat=S.chat.slice(-12);save();renderChat();}
function renderChat(){
  if(MI.active||MI.log.length){
    $('chat').innerHTML=MI.log.map(m=>m.role==='card'?'<div class="msg mi-card">'+esc(m.text)+'</div>'
      :m.role==='sys'?'<div class="msg '+(m.kind==='fb'?'mi-fb':'sys')+'">'+esc(m.text)+'</div>'
      :'<div class="msg '+(m.role==='user'?'u':'a')+'">'+esc(m.text)+'</div>').join('')
      +(MI.busy?'<div class="msg sys">Panel is grading...</div>':'')
      +(MI.active&&MI.qDone?'<button class="btn gold full" id="miNextChat">'+(MI.i+1<MI.list.length?'Next Question':'Finish &amp; Score')+'</button>':'');
    const last=$('chat').lastElementChild; if(last&&last.scrollIntoView) last.scrollIntoView({block:'nearest'});
    return;
  }
  $('chat').innerHTML=S.chat.length?S.chat.map(m=>'<div class="msg '+(m.role==='user'?'u':'a')+'">'+esc(m.text)+'</div>').join('')
    :'<div class="msg sys">Ask anything about SAP HANA 2.0 or HANA Cloud administration and interviews.</div>';
}
const CLAUDE_MODEL='claude-opus-5-5';
async function callClaude(messages,opts){
  opts=opts||{};
  const headers={'Content-Type':'application/json'};
  const body={model:opts.model||CLAUDE_MODEL,max_tokens:opts.maxTokens||4000,system:opts.system||sysPrompt(),messages};
  if(aiMode==='key'&&apiKey){
    headers['x-api-key']=apiKey;
    headers['anthropic-version']='2023-06-01';
    headers['anthropic-dangerous-direct-browser-access']='true';
    // Own-key mode only: refusal fallback routing and strict JSON for the interview grader.
    if(/^claude-(opus|sonnet)-5-5$/.test(body.model)){
      headers['anthropic-beta']='server-side-fallback-2026-07-01';
      body.fallbacks='default';
    }
    if(opts.schema) body.output_config={format:{type:'json_schema',schema:opts.schema}};
  }
  const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers,body:JSON.stringify(body)});
  if(!r.ok)throw new Error('HTTP '+r.status);
  const d=await r.json();
  if(typeof gluTokens==='function') gluTokens(d,body.model);
  if(d.stop_reason==='refusal') throw new Error('model declined the request');
  const out=(d.content||[]).filter(b=>b.type==='text').map(b=>b.text).join('\n').trim();
  if(!out) throw new Error(d.stop_reason==='max_tokens'?'response cut off at max_tokens':'empty response');
  return out;
}
async function ask(text){
  if(MI.active||MI.log.length) miEnd(true);
  pushMsg('user',text);
  const hist=S.chat.map(m=>({role:m.role==='user'?'user':'assistant',content:m.text}));
  try{
    const out=await callClaude(hist);
    if(aiMode==='unknown')aiMode='proxy';
    $('keyCard').style.display='none';
    pushMsg('assistant',out);
  }catch(e){
    if(aiMode!=='key'){aiMode='unknown';$('keyCard').style.display='block';
      pushMsg('assistant','Coach requires an Anthropic API key when running outside claude.ai.');}
    else pushMsg('assistant','Call failed ('+e.message+'). Check key and connection.');
  }
}

/* ==========================================================================
   AI MOCK INTERVIEW (interviewer loop: ask -> grade vs must-say -> follow-up)
   ========================================================================== */
const MI_MODELS=[
  {id:'claude-opus-5-5',label:'Claude Opus 5.5 (best grading)'},
  {id:'claude-sonnet-5-5',label:'Claude Sonnet 5.5 (half the cost)'},
  {id:'claude-haiku-5-5',label:'Claude Haiku 5.5 (cheapest)'}
];
let MI={active:false,list:[],i:0,turn:0,maxFollow:1,hits:[],asked:[],log:[],results:[],busy:false,awaiting:false,offline:false,qDone:false};
let miRec=null;

function miSysPrompt(){
  return sysPrompt()+' You are now acting as a strict senior SAP HANA DBA interview panelist grading a candidate.'
   +' Grade only what the candidate actually said. Give credit for a required point only when the candidate states its substance'
   +' (a correct paraphrase is fine; naming a keyword without the reasoning or with a wrong mechanism is not).'
   +' Never reveal missed required points in the follow-up question; probe toward the weakest missed point so the candidate can recover it.'
   +' Reply with JSON only, no prose and no code fences.';
}
function miGradePrompt(q,turnLog,allowFollow){
  const pts=q.must.map((p,k)=>k+': '+p).join('\n');
  const already=MI.hits.map((h,k)=>h?k:null).filter(k=>k!==null);
  return 'Interview question (Stage '+q.st+', level L'+q.lvl+'): '+q.q+'\n\n'
   +'Required points (index: point):\n'+pts+'\n\n'
   +'Common trap to penalise: '+q.trap+'\n\n'
   +'Points already credited earlier in this question: ['+already.join(', ')+']\n\n'
   +'Conversation so far for this question:\n'+turnLog.filter(m=>m.role==='user'||m.role==='assistant').map(m=>(m.role==='user'?'CANDIDATE: ':'INTERVIEWER: ')+m.text).join('\n')+'\n\n'
   +'Return JSON with keys:\n'
   +'"covered": array of required-point indexes the candidate has now stated correctly (include earlier credited ones only if still correct),\n'
   +'"wrong": array of short strings naming any technically incorrect claims or the common trap if they fell into it (empty if none),\n'
   +'"feedback": two or three sentences of blunt panel feedback on the latest answer,\n'
   +'"followup": '+(allowFollow?'one probing follow-up question an SAP HANA interviewer would ask next, aimed at the most important missed point without naming it; empty string if every point is covered':'empty string')+'.';
}
function miSchema(){
  return {type:'object',additionalProperties:false,required:['covered','wrong','feedback','followup'],
    properties:{covered:{type:'array',items:{type:'integer'}},wrong:{type:'array',items:{type:'string'}},
      feedback:{type:'string'},followup:{type:'string'}}};
}
function miParse(text){
  const a=text.indexOf('{'), b=text.lastIndexOf('}');
  if(a<0||b<a) throw new Error('Grader returned no JSON');
  const o=JSON.parse(text.slice(a,b+1));
  const n=MI.list[MI.i].must.length;
  return {covered:(Array.isArray(o.covered)?o.covered:[]).map(Number).filter(k=>Number.isInteger(k)&&k>=0&&k<n),
    wrong:Array.isArray(o.wrong)?o.wrong.map(String).slice(0,4):[],
    feedback:String(o.feedback||''),followup:String(o.followup||'').trim()};
}
function miLocalGrade(q,answer,allowFollow){
  const auto=matchMustPoints(answer,q.must);
  const covered=auto.map((h,k)=>h?k:null).filter(k=>k!==null);
  const missed=q.must.length-covered.length;
  const f=(q.follow||[])[MI.turn];
  return {covered,wrong:[],feedback:'Offline keyword grading (AI unavailable): matched '+covered.length+' of '+q.must.length+' required points. Keyword matching is generous; self-check against the model answer.',
    followup:(allowFollow&&missed&&f)?f.q:''};
}
function miPush(role,text){MI.log.push({role,text});renderChat();}
function miTurnLog(){return MI.log.filter(m=>m.qi===MI.i);}

function renderMiSetup(){
  const box=$('miCard'); if(!box) return;
  if(MI.active){
    const q=MI.list[MI.i];
    const sc=miScore();
    box.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">'
      +'<span class="eyebrow" style="margin:0">Mock Interview &middot; Q '+(MI.i+1)+'/'+MI.list.length+' &middot; Stage '+q.st+' <span class="pill lvl'+q.lvl+'">L'+q.lvl+'</span>'
      +(MI.offline?' <span class="pill vbadge">OFFLINE GRADING</span>':'')+'</span>'
      +'<span class="meta-txt">This Q so far: '+sc+'%</span></div>'
      +'<div class="btnrow" style="margin-top:10px">'
      +(SpeechAPI&&MI.awaiting?'<button class="btn mic-btn'+(miRec?' rec':'')+'" id="miMic">'+(miRec?'Listening... (Tap Stop)':'Speak Answer')+'</button>':'')
      +(MI.qDone?'<button class="btn gold" id="miNext">'+(MI.i+1<MI.list.length?'Next Question':'Finish &amp; Score')+'</button>'
        :'<button class="btn ghost" id="miSkip"'+(MI.busy?' disabled':'')+'>'+(MI.turn>0?'Stop Follow-Ups':'Skip (score 0)')+'</button>')
      +'<button class="btn ghost" id="miQuit">End Interview</button></div>'
      +(MI.busy?'<p class="meta-txt" style="margin-top:8px">Panel is grading your answer...</p>':'');
    return;
  }
  const stOpts='<option value="all">All Stages</option>'+STAGES.map(s=>'<option value="'+s.id+'">Stage '+s.id+' - '+esc(s.name)+'</option>').join('');
  const cur=S.miModel||MI_MODELS[0].id;
  box.innerHTML='<div class="eyebrow">AI Mock Interview</div>'
    +'<p style="font-size:.82rem;color:var(--muted);margin-bottom:10px">A panelist asks questions from the bank, grades each answer against the must-say points, and probes what you missed. First-answer hits score full credit, points recovered under follow-up score half.</p>'
    +'<div class="filter-row"><select id="miStage">'+stOpts+'</select>'
    +'<select id="miLevel"><option value="all">All Levels</option><option value="1">L1</option><option value="2">L2</option><option value="3">L3</option><option value="weak">Weakest first</option></select></div>'
    +'<div class="filter-row"><select id="miCount"><option value="3">3 questions</option><option value="5" selected>5 questions</option><option value="8">8 questions</option></select>'
    +'<select id="miFollow"><option value="0">No follow-ups</option><option value="1" selected>1 follow-up</option><option value="2">2 follow-ups</option></select>'
    +'<select id="miModel">'+MI_MODELS.map(m=>'<option value="'+m.id+'"'+(m.id===cur?' selected':'')+'>'+m.label+'</option>').join('')+'</select></div>'
    +'<button class="btn gold full" id="miStart">Start Mock Interview</button>'
    +(MI.log.length?'<button class="btn ghost full" id="miClear" style="margin-top:8px">Back to Free Chat</button>':'')
    +(S.mi&&S.mi.runs?'<p class="meta-txt" style="margin-top:8px">Last: '+S.mi.last+'% &middot; Best: '+S.mi.best+'% &middot; '+S.mi.runs+' runs</p>':'');
}
function miScore(){
  if(!MI.list.length) return 0;
  const q=MI.list[MI.i], tot=MI.hits.reduce((a,b)=>a+b,0);
  return Math.round(100*tot/Math.max(1,q.must.length));
}
function startMock(){
  let pool=IQ.slice();
  const st=$('miStage').value, lv=$('miLevel').value, n=+$('miCount').value;
  if(st!=='all') pool=pool.filter(q=>q.st===+st);
  if(lv==='weak') pool=shuffle(pool).sort((a,b)=>(S.iv[a.id]===undefined?-1:S.iv[a.id])-(S.iv[b.id]===undefined?-1:S.iv[b.id]));
  else{ if(lv!=='all') pool=pool.filter(q=>q.lvl===+lv); pool=shuffle(pool); }
  if(!pool.length){showToast('No questions match that filter');return;}
  S.miModel=$('miModel').value; save();
  MI={active:true,list:pool.slice(0,n),i:0,turn:0,maxFollow:+$('miFollow').value,hits:[],asked:[],log:[],results:[],busy:false,awaiting:false,offline:false,qDone:false};
  $('chips').style.display='none';
  miAsk();
}
function miAsk(){
  const q=MI.list[MI.i];
  MI.turn=0; MI.hits=q.must.map(()=>0); MI.qDone=false; MI.awaiting=true;
  MI.log.push({role:'sys',text:'Question '+(MI.i+1)+' of '+MI.list.length,qi:MI.i});
  MI.log.push({role:'assistant',text:q.q,qi:MI.i});
  renderChat(); renderMiSetup();
  const inp=$('chatInput'); if(inp){inp.placeholder='Answer the panel as you would out loud...';}
}
async function miAnswer(text){
  if(!MI.active||!MI.awaiting||MI.busy) return;
  miStopMic();
  const q=MI.list[MI.i];
  MI.log.push({role:'user',text,qi:MI.i});
  MI.awaiting=false; MI.busy=true; renderChat(); renderMiSetup();
  const allowFollow=MI.turn<MI.maxFollow;
  let g=null;
  if(!MI.offline){
    try{
      const out=await callClaude([{role:'user',content:miGradePrompt(q,miTurnLog(),allowFollow)}],
        {system:miSysPrompt(),model:S.miModel,maxTokens:4000,schema:miSchema()});
      g=miParse(out);
    }catch(e){
      MI.offline=true;
      const noKey=!(aiMode==='key'&&apiKey);
      if(noKey&&$('keyCard')) $('keyCard').style.display='block';
      MI.log.push({role:'sys',text:noKey?'No Anthropic API key saved, so the AI panelist is off. Grading with offline keyword matching instead (add a key below for AI grading).':'AI grader unavailable ('+e.message+'). Switching to offline keyword grading.',qi:MI.i});
    }
  }
  if(!g) g=miLocalGrade(q,miTurnLog().filter(m=>m.role==='user').map(m=>m.text).join(' '),allowFollow);
  if(!MI.active) return;
  const credit=MI.turn===0?1:0.5;
  g.covered.forEach(k=>{if(!MI.hits[k]) MI.hits[k]=credit;});
  MI.busy=false;
  const missing=MI.hits.some(h=>!h);
  let fb=g.feedback;
  if(g.wrong.length) fb+='\nIncorrect / trap: '+g.wrong.join('; ');
  if(allowFollow&&missing&&g.followup){
    MI.turn++;
    MI.log.push({role:'sys',text:fb,qi:MI.i,kind:'fb'});
    MI.log.push({role:'assistant',text:'Follow-up: '+g.followup,qi:MI.i});
    MI.awaiting=true;
  }else{
    MI.log.push({role:'sys',text:fb,qi:MI.i,kind:'fb'});
    miCloseQuestion();
  }
  renderChat(); renderMiSetup();
}
function miCloseQuestion(){
  const q=MI.list[MI.i], sc=miScore();
  MI.awaiting=false; MI.qDone=true;
  const lines=q.must.map((p,k)=>(MI.hits[k]===1?'[HIT]  ':MI.hits[k]?'[LATE] ':'[MISS] ')+p);
  MI.log.push({role:'card',qi:MI.i,text:'Score '+sc+'%\n'+lines.join('\n')+'\n\nTrap: '+q.trap+'\n\nModel answer: '+q.ans});
  MI.results.push({id:q.id,q:q.q,score:sc});
  S.iv[q.id]=sc; addXP(15,'Mock Interview Q'); save();
}
function miNext(){
  MI.i++;
  if(MI.i<MI.list.length){miAsk();return;}
  const avg=Math.round(MI.results.reduce((a,r)=>a+r.score,0)/Math.max(1,MI.results.length));
  if(!S.mi) S.mi={runs:0,best:0,last:0};
  S.mi.runs++; S.mi.last=avg; S.mi.best=Math.max(S.mi.best,avg);
  addXP(25,'Mock Interview Done'); save();
  MI.log.push({role:'card',qi:-1,text:'Interview complete: '+avg+'% average'+(MI.offline?' (offline keyword grading)':'')+'\n'
    +MI.results.map((r,k)=>(k+1)+'. '+r.score+'%  '+r.q).join('\n')+'\n\nScores are saved to the Interview readiness heat map.'});
  miEnd(false);
}
function miEnd(clearLog){
  miStopMic();
  MI.active=false; MI.awaiting=false; MI.busy=false;
  if(clearLog) MI.log=[];
  $('chips').style.display='';
  const inp=$('chatInput'); if(inp){inp.placeholder='e.g. Walk me through a savepoint critical phase...';}
  renderChat(); renderMiSetup();
}
function miSkip(){
  if(MI.busy) return;
  if(MI.turn===0) MI.log.push({role:'user',text:'(skipped)',qi:MI.i});
  miCloseQuestion(); renderChat(); renderMiSetup();
}
function miStopMic(){if(miRec){try{miRec.stop();}catch(e){} miRec=null;}}
function miToggleMic(){
  if(!SpeechAPI) return;
  if(miRec){miStopMic(); renderMiSetup(); return;}
  try{
    const inp=$('chatInput'), base=(inp.value.trim()?inp.value.trim()+' ':'');
    miRec=new SpeechAPI(); miRec.continuous=true; miRec.interimResults=true; miRec.lang='en-IN';
    miRec.onresult=ev=>{let t='';for(let k=0;k<ev.results.length;k++) t+=ev.results[k][0].transcript; inp.value=base+t;};
    miRec.onerror=()=>{miRec=null; renderMiSetup();};
    miRec.onend=()=>{miRec=null; renderMiSetup();};
    miRec.start(); renderMiSetup();
  }catch(e){miRec=null; renderMiSetup();}
}
function sendChatInput(v){
  if(MI.active){
    if(MI.awaiting&&!MI.busy){miAnswer(v);return true;}
    showToast(MI.busy?'Grading in progress...':'Tap Next Question to continue'); return false;
  }
  ask(v); return true;
}

/* ==========================================================================
   EVENT DELEGATION
   ========================================================================== */
document.addEventListener('click',async ev=>{
  const t=ev.target.closest('button,a'); if(!t)return;
  if(t.dataset.v){gotoView(t.dataset.v);return;}
  if(t.closest('.spine-head')){t.closest('.spine').classList.toggle('open');return;}
  if(t.dataset.sttoggle){const id=+t.dataset.sttoggle;S.openStage=(S.openStage===id)?null:id;renderLearnHome();return;}
  if(t.dataset.sectoggle){t.closest('.sec').classList.toggle('open');return;}
  if(t.dataset.topic){gotoView('learn');openTopic(t.dataset.topic);return;}
  if(t.dataset.openiq){startInterview('single',t.dataset.openiq);return;}
  if(t.dataset.lab){openLab(t.dataset.lab);return;}
  if(t.dataset.labact){handleLabAction(t.dataset.labact);return;}
  if(t.id==='backLearn'||t.id==='appBack'){goBack();return;}
  if(t.dataset.deepmore){const m=t.nextElementSibling;if(!t.dataset.lbl)t.dataset.lbl=t.innerHTML;const on=m.classList.toggle('shown');t.innerHTML=on?'Show less':t.dataset.lbl;return;}
  if(t.dataset.chkreveal){t.closest('.chk-box').classList.add('shown');t.remove();return;}
  if(t.dataset.exnext){const it=t.closest('.ex-item');const hidden=[...it.querySelectorAll('.ex-step:not(.shown)')];if(hidden.length)hidden[0].classList.add('shown');const left=hidden.length-1;const tot=it.querySelectorAll('.ex-step').length;
    if(left<=0){it.querySelector('.ex-end').classList.add('shown');t.remove();}else{t.textContent='Next step ('+(tot-left+1)+' of '+tot+')';}return;}
  if(t.dataset.probe!==undefined&&t.classList.contains('probe-opt')){const it=t.closest('.probe-item');if(it.classList.contains('done'))return;it.classList.add('done');
    it.querySelectorAll('.probe-opt').forEach(b=>b.classList.add(b.dataset.probe==='1'?'strong':'weak'));
    t.classList.add('picked');const w=it.querySelector('.probe-why');if(w)w.classList.add('shown');return;}
  if(t.dataset.iqtoggle){t.closest('.iq-item').classList.toggle('open');return;}
  if(t.dataset.skipgate){S.gates[+t.dataset.skipgate]='skip';save();renderLearnHome();return;}
  if(t.id==='toggleHeat'){const w=$('heatWrap');w.style.display=w.style.display==='none'?'block':'none';return;}
  if(t.id==='hsDueBtn'){if(dueQuizItems().length)startQuiz('due');else gotoView('quiz');return;}
  if(t.id==='homeHeatBtn'){gotoView('learn');$('heatWrap').style.display='block';return;}
  if(t.id==='coachFab'){gotoView('coach');return;}
  if(t.dataset.tpage!==undefined){showTopicPage(t.dataset.tpage);return;}
  if(t.dataset.gopractice){if(TP){const k=TP.names.indexOf('Practice Hands-On');if(k>=0)showTopicPage(k);}return;}
  if(t.dataset.topiccoach){const tp=TOPICS.find(x=>x.id===t.dataset.topiccoach);gotoView('coach');if(tp){$('chatInput').value='Go deeper on '+tp.t+': ';$('chatInput').focus();}return;}
  if(t.dataset.bmopen){openSearch(':bookmarks');return;}
  if(t.id==='startCramBtn'||t.id==='ivStartCram'){startInterview('cram');return;}
  if(t.id==='openSearchBtn'){openSearch('');return;}
  if(t.id==='openBookmarksBtn'){openSearch(':bookmarks');return;}
  if(t.id==='closeSearchBtn'){closeSearch();return;}
  if(t.dataset.srtopic){closeSearch();gotoView('learn');openTopic(t.dataset.srtopic);return;}
  if(t.dataset.srlab){closeSearch();openLab(t.dataset.srlab);return;}
  if(t.dataset.srinc){closeSearch();startIncident(t.dataset.srinc);return;}
  if(t.dataset.sriq){closeSearch();startInterview('single',t.dataset.sriq);return;}
  if(t.dataset.bm){
    const k=t.dataset.bm; S.bookmarks[k]=!S.bookmarks[k]; save();
    t.classList.toggle('on',!!S.bookmarks[k]);
    t.textContent=S.bookmarks[k]?'STARRED':'+ STAR';
    renderHeaderStats(); return;
  }
  if(t.dataset.exopt!==undefined && EXIT_TICKET && !EXIT_TICKET.answered){
    EXIT_TICKET.answered=true;
    const pick=+t.dataset.exopt, q=EXIT_TICKET.q, ok=(pick===q.a);
    const btns=document.querySelectorAll('#exitTicketCard .opt');
    if(btns[pick]) btns[pick].classList.add(ok?'right':'wrong');
    if(!ok && btns[q.a]) btns[q.a].classList.add('right');
    if(ok && !S.mastered[EXIT_TICKET.tid]){S.mastered[EXIT_TICKET.tid]=true; addXP(25,'Topic Mastered!');}
    $('exitTicketMsg').innerHTML='<div class="expl">'+(ok?'Mastered! (+25 XP) ':'Review: ')+esc(q.x)+'</div>';
    renderHeaderStats(); return;
  }
  if(t.dataset.markmaster){
    const id=t.dataset.markmaster;
    if(S.mastered[id]){delete S.mastered[id]; save();}
    else{S.mastered[id]=true; addXP(15,'Topic Mastered');}
    openTopic(id); return;
  }
  if(t.dataset.qstart!==undefined){startQuiz(t.dataset.qstart);return;}
  if(t.dataset.qopt!==undefined){answerQ(+t.dataset.qopt);return;}
  if(t.id==='qNext'){Q.i++;if(Q.i<Q.list.length)showQ();else finishQuiz();return;}
  if(t.id==='qQuit'||t.id==='doneBack'){goBack();return;}
  if(t.id==='doneRetry'){startQuiz(Q.mode);return;}
  if(t.id==='qAsk'){const q=Q.list[Q.i];gotoView('coach');ask('Explain this SAP HANA question in depth: "'+q.q+'" Correct: "'+q.o[q.a]+'"');return;}
  if(t.dataset.simcat){if(!$('view-sims').classList.contains('on'))gotoView('sims');showSimList(t.dataset.simcat);return;}
  if(t.dataset.inc){startIncident(t.dataset.inc);return;}
  if(t.dataset.inctool){runIncTool(t.dataset.inctool);return;}
  if(t.dataset.incfix){runIncFix(t.dataset.incfix);return;}
  if(t.dataset.incroot!==undefined){INC_STATE.rootPick=+t.dataset.incroot;INC_STATE.err='';renderIncident();return;}
  if(t.dataset.incprev!==undefined){INC_STATE.prevPick=+t.dataset.incprev;INC_STATE.err='';renderIncident();return;}
  if(t.dataset.inccomm!==undefined){INC_STATE.commPick=+t.dataset.inccomm;INC_STATE.err='';renderIncident();return;}
  if(t.id==='incDebriefBtn'){finishIncident();return;}
  if(t.dataset.cli){startConsole(t.dataset.cli);return;}
  if(t.id==='cliModeToggle'){if($('cliIn'))CLI_STATE.lastVal=$('cliIn').value;CLI_STATE.mode=CLI_STATE.mode==='tokens'?'type':'tokens';renderConsole();return;}
  if(t.dataset.tokadd!==undefined){CLI_STATE.picked.push(+t.dataset.tokadd);renderConsole();return;}
  if(t.dataset.tokrm!==undefined){CLI_STATE.picked.splice(+t.dataset.tokrm,1);renderConsole();return;}
  if(t.id==='cliRunBtn'){evalConsole();return;}
  if(t.id==='cliAnsBtn'){
    CLI_STATE.msg='Answer (logged as assisted): '+CLI_STATE.item.answer;
    CLI_STATE.out=CLI_STATE.item.out;
    if(S.cli[CLI_STATE.item.id]!==true){S.cli[CLI_STATE.item.id]='assisted'; save();}
    renderConsole();return;
  }
  if(t.dataset.drill){startDrill(t.dataset.drill);return;}
  if(t.dataset.drpick!==undefined && !DR_STATE.done){
    const idx=+t.dataset.drpick, existing=DR_STATE.picked.indexOf(idx);
    if(existing>=0){DR_STATE.picked.splice(existing,1);}
    else{DR_STATE.picked.push(idx);if(DR_STATE.picked.length===3){clearTimers();DR_STATE.done=true;}}
    renderDrill();return;
  }
  if(t.dataset.detect){startDetect(t.dataset.detect);return;}
  if(t.dataset.dtrc!==undefined && !DT_STATE.saved){DT_STATE.rc=+t.dataset.dtrc;renderDetect();return;}
  if(t.dataset.dtfx!==undefined && !DT_STATE.saved){DT_STATE.fx=+t.dataset.dtfx;renderDetect();return;}
  if(t.dataset.rftf!==undefined){ansRapid(+t.dataset.rftf);return;}
  if(t.id==='rfNext'){RF.i++;if(RF.i<RF.list.length)showRapid();else finishRapid();return;}
  if(t.dataset.seqid){startSeq(t.dataset.seqid);return;}
  if(t.dataset.sqtap!==undefined){const idx=+t.dataset.sqtap;if(idx===SQ.pos){SQ.pos++;}else{SQ.miss++;t.classList.add('no');}renderSeq();return;}
  if(t.id==='simBack'){goBack();return;}
  if(t.id==='ivStartFiltered'){startInterview('filtered');return;}
  if(t.id==='ivStartLoop'){startInterview('loop');return;}
  if(t.id==='ivBack'){goBack();return;}
  if(t.id==='ivMicBtn'){toggleMic();return;}
  if(t.id==='ivReveal'){clearTimers();IV.typed=$('ivTyped')?$('ivTyped').value:'';IV.rev=true;renderIvQ();return;}
  if(t.id==='ivNext'){
    const q=IV.list[IV.i], chks=document.querySelectorAll('.iv-chk'), hit=Array.from(chks).filter(c=>c.checked).length;
    const sc=Math.round(100*hit/Math.max(1,chks.length));
    S.iv[q.id]=sc; IV.scores.push(sc); addXP(15,'Interview Q Graded');
    IV.i++; IV.rev=false; IV.typed='';
    if(IV.i<IV.list.length){startIvTimer();renderIvQ();} else finishInterview();
    return;
  }
  if(t.id==='ivAiGrade'){
    const q=IV.list[IV.i], ans=($('ivTyped').value||'').trim();
    if(ans){gotoView('coach');ask('Grade my SAP HANA interview answer for "'+q.q+'" against required points ['+q.must.join(', ')+']: '+ans);}return;
  }
  if(t.id==='chatSend'){const v=$('chatInput').value.trim();if(v&&sendChatInput(v))$('chatInput').value='';return;}
  if(t.id==='miStart'){startMock();return;}
  if(t.id==='miNext'||t.id==='miNextChat'){miNext();return;}
  if(t.id==='miSkip'){miSkip();return;}
  if(t.id==='miQuit'){miEnd(false);return;}
  if(t.id==='miClear'){miEnd(true);return;}
  if(t.id==='miMic'){miToggleMic();return;}
  if(t.id==='keySave'){const v=$('keyInput').value.trim();if(v){apiKey=v;aiMode='key';await store.set('glh-key',v);$('keyCard').style.display='none';pushMsg('assistant','Key saved.');}return;}
  if(t.classList.contains('chip')){ask(t.textContent);return;}
  if(t.id==='resetInitBtn'){$('resetConfirm').classList.add('on');return;}
  if(t.id==='resetCancel'){$('resetConfirm').classList.remove('on');return;}
  if(t.id==='resetDo'){
    S={topics:{},mastered:{},labs:{},bookmarks:{},quiz:{},mock:{best:0,attempts:0},inc:{},cli:{},drill:{},detect:{},seq:{},rapid:{best:0,bestStreak:0},gates:{},iv:{},leitner:{},chat:[],xp:0,openStage:1,streak:1,lastDay:todayKey()};
    await store.set('glh-v2',S);$('resetConfirm').classList.remove('on');renderHome();showToast('Progress reset cleanly');return;
  }
});

document.addEventListener('input',ev=>{
  if(ev.target && ev.target.id==='globalSearchIn') renderSearch(ev.target.value);
  if(ev.target && ev.target.id==='cheatFilter') renderCheatSheet();
  if(ev.target && ev.target.id==='ivTyped') IV.typed=ev.target.value;
  if(ev.target && ev.target.id==='cliIn' && CLI_STATE) CLI_STATE.lastVal=ev.target.value;
});
document.addEventListener('keydown',ev=>{
  if(ev.key==='Escape') closeSearch();
  if(ev.key==='/' && document.activeElement.tagName!=='INPUT' && document.activeElement.tagName!=='TEXTAREA'){
    ev.preventDefault(); openSearch('');
  }
  if(ev.key==='Enter'){
    if(ev.target && ev.target.id==='chatInput'){const v=ev.target.value.trim(); if(v&&sendChatInput(v)) ev.target.value='';}
    else if(ev.target && ev.target.id==='cliIn'){evalConsole();}
  }
});

$('searchModal').addEventListener('click',ev=>{if(ev.target===$('searchModal')) closeSearch();});

/* ==========================================================================
   APP SHELL: HOME SCREEN, HASH ROUTER (BACK GESTURE), APP BAR, TOPIC PAGER
   ========================================================================== */
function renderHeaderStats(){
  const masteredCnt=Object.keys(S.mastered||{}).length;
  const pct=TOPICS.length?Math.round(100*masteredCnt/TOPICS.length):0;
  $('memFill').style.width=pct+'%';
  $('hdrStreak').textContent=(S.streak||1)+'D STREAK';
  if($('bmCount')) $('bmCount').textContent=Object.keys(S.bookmarks||{}).filter(k=>S.bookmarks[k]).length;
}

function renderHome(){
  const xi=xpInfo();
  const masteredCnt=Object.keys(S.mastered||{}).length;
  const incPass=Object.values(S.inc||{}).filter(r=>r.best>=70).length;
  const due=dueQuizItems().length;
  $('hsLv').textContent='LV '+xi.lv;
  $('hsTopics').textContent=masteredCnt+'/'+TOPICS.length;
  $('hsInc').textContent=incPass+'/'+INCIDENTS.length;
  $('hsDue').textContent=due;
  $('hsRank').textContent=xi.name;
  $('hsXp').textContent=(S.xp||0)+' XP - '+(250-xi.into)+' to next level';

  // Continue card: last topic opened, else the first unmastered topic
  let last=S.last&&TOPICS.find(t=>t.id===S.last.id);
  let h;
  if(last){
    const n=S.last.n||1, pg=Math.min((S.last.page||0)+1,n);
    const st=STAGES.find(s=>s.id===last.st);
    h='<button class="resume" data-topic="'+last.id+'"><div class="resume-k">Stage '+last.st+' &middot; '+esc(st?st.name:'')+'</div>'
      +'<div class="resume-t">'+esc(last.t)+'</div>'
      +'<div class="resume-m">Section '+pg+' of '+n+(S.last.name?' &middot; '+esc(S.last.name):'')+'</div>'
      +'<div class="resume-bar"><i style="width:'+Math.round(100*pg/n)+'%"></i></div></button>';
  }else{
    const first=TOPICS.find(t=>!S.mastered[t.id])||TOPICS[0];
    h='<button class="resume" data-topic="'+first.id+'"><div class="resume-k">Start here &middot; Stage '+first.st+'</div>'
      +'<div class="resume-t">'+esc(first.t)+'</div><div class="resume-m">'+first.min+' min &middot; tap to begin</div>'
      +'<div class="resume-bar"><i style="width:0%"></i></div></button>';
  }
  $('homeResume').innerHTML=h;
  if($('homeDiag')&&typeof dgHomeCard==='function') $('homeDiag').innerHTML=dgHomeCard();

  // Focus: 3 weakest topics from unlocked stages
  const pool=TOPICS.filter(t=>stageUnlocked(t.st));
  const ranked=(pool.length?pool:TOPICS).map(t=>({t,s:topicScore(t.id)})).sort((a,b)=>a.s-b.s).slice(0,3);
  $('homeFocus').innerHTML=ranked.map(x=>'<button class="focus-card" data-topic="'+x.t.id+'">'
    +'<span class="focus-p">S'+x.t.st+' &middot; '+x.s+'% ready</span>'
    +'<span class="focus-t">'+esc(x.t.t)+'</span></button>').join('');

  $('dmLearn').textContent=STAGES.length+' stages - '+masteredCnt+'/'+TOPICS.length+' mastered';
  $('dmLabs').textContent=(typeof SBX_MISSIONS!=='undefined'?Object.keys(SBX_MISSIONS).length+' sandbox missions - ':'')+INCIDENTS.length+' war rooms';
  $('dmIv').textContent=IQ.length+' spoken Qs - 15-min cram';
  $('dmQuiz').textContent=STAGES.length+' stage gates - 40-Q mock';
  renderHeaderStats();
  applySky();
  setRoute('/');
}

/* ---------- topic pager: one section at a time ---------- */
let TP=null;

/* turn walls of text into scannable pieces (works on any topic text, no data change) */
const TERM_RE=/\b(M_[A-Z0-9_]+|SYS\.[A-Z_]+|[A-Z][A-Z0-9]*(?:_[A-Z0-9]+){1,}|[a-z]+(?:_[a-z0-9]+){1,})\b/g;
const NUM_RE=/\b(\d+(?:[.,]\d+)?\s?(?:%|GB|TB|MB|KB|ms|seconds?|minutes?|hours?|days?|s|x)(?![A-Za-z]))/g;
function decorateText(el){
  if(!el||el.children.length) return;
  el.innerHTML=el.innerHTML.replace(TERM_RE,'<code class="term">$1</code>').replace(NUM_RE,'<span class="numhl">$1</span>');
}
function leadSplit(el){
  if(!el||el.children.length) return;
  const txt=el.innerHTML, m=txt.match(/^(.{25,220}?[.;:])\s+(.+)$/);
  if(m) el.innerHTML='<span class="lead">'+m[1]+'</span>'+m[2];
}
function readable(page){
  const body=page.querySelector(':scope>.sec-body'); if(!body) return;
  const ps=Array.from(body.children).filter(e=>e.tagName==='P');
  if(ps.length>=2){
    ps.forEach((pp,i)=>{decorateText(pp);leadSplit(pp);pp.classList.add('idea');
      const n=document.createElement('span');n.className='idea-n';n.textContent=(i+1)+' / '+ps.length;pp.prepend(n);});
  }else ps.forEach(decorateText);
  Array.from(body.children).filter(e=>e.tagName==='OL').forEach(ol=>{
    ol.classList.add('stepper');
    Array.from(ol.children).forEach(li=>{decorateText(li);leadSplit(li);});
  });
  body.querySelectorAll('.meta-txt,.dont-item,.wrong-item>div').forEach(decorateText);
  const words=(body.textContent||'').split(/\s+/).length;
  const t=body.querySelector('.tp-title');
  if(t&&words>40){const m=document.createElement('div');m.className='tp-meta';m.textContent='about '+Math.max(1,Math.round(words/200))+' min read';t.after(m);}
}

function enhanceTopic(id){
  const box=$('topicDetail'); if(!box)return;
  const secs=Array.from(box.children).filter(el=>el.classList.contains('sec'));
  if(!secs.length)return;
  const lastSec=secs[secs.length-1];
  const tail=[]; let n=lastSec.nextElementSibling;
  while(n){tail.push(n); n=n.nextElementSibling;}
  const pages=secs.slice();
  const names=secs.map(s=>{const t=s.querySelector('.sec-title');return (t?t.textContent:'Section').replace(/^\s*\d+\.\s*/,'');});
  if(tail.length){
    const fin=document.createElement('div'); fin.className='sec open';
    fin.innerHTML='<div class="sec-body"></div>';
    tail.forEach(el=>fin.firstChild.appendChild(el));
    lastSec.after(fin); pages.push(fin); names.push('Check yourself');
  }
  pages.forEach((p,i)=>{
    p.classList.add('open');
    const b=p.querySelector(':scope>.sec-body');
    if(b){const h=document.createElement('div');h.className='tp-title';h.textContent=names[i];b.prepend(h);}
    readable(p);
  });
  const tabs=document.createElement('div'); tabs.className='tp-tabs';
  tabs.innerHTML=names.map((nm,i)=>'<button class="tp-tab" data-tpage="'+i+'">'+esc(nm)+'</button>').join('');
  secs[0].before(tabs);
  const nav=document.createElement('div'); nav.className='tp-nav';
  nav.innerHTML='<button data-tpage="prev">&larr; Prev</button><button class="tp-coach" data-topiccoach="'+id+'" title="Ask coach about this topic">Coach</button><button class="tp-next" data-tpage="next">Next</button>';
  pages[pages.length-1].after(nav);
  box.classList.add('tp-paged');
  TP={id,pages,names,i:0};
  const saved=(S.tpage||{})[id]||0;
  showTopicPage(Math.min(saved,pages.length-1),true);
}
function showTopicPage(i,initial){
  if(!TP)return;
  if(i==='prev') i=TP.i-1; else if(i==='next') i=TP.i+1; else i=+i;
  if(i<0||i>=TP.pages.length)return;
  TP.i=i;
  TP.pages.forEach((p,k)=>p.classList.toggle('tp-cur',k===i));
  /* the 60-second summary and study-time line belong to page 1 only; later pages start with their own content */
  const tbox=$('topicDetail'); if(tbox) tbox.classList.toggle('tp-later',i>0);
  document.querySelectorAll('#topicDetail .tp-tab').forEach((b,k)=>{b.classList.toggle('on',k===i);b.classList.toggle('done',k<i);});
  const on=document.querySelector('#topicDetail .tp-tab.on'); if(on&&on.scrollIntoView) on.scrollIntoView({block:'nearest',inline:'center'});
  const nav=document.querySelector('#topicDetail .tp-nav');
  if(nav){
    nav.querySelector('[data-tpage="prev"]').disabled=(i===0);
    const nx=nav.querySelector('.tp-next');
    if(i<TP.pages.length-1){nx.disabled=false;nx.innerHTML='Next: '+esc(TP.names[i+1])+' &rarr;';}
    else{nx.disabled=true;nx.textContent='Last section';}
  }
  if(!S.tpage) S.tpage={};
  S.tpage[TP.id]=i;
  S.last={id:TP.id,page:i,n:TP.pages.length,name:TP.names[i]};
  save();
  if(!initial){
    const tabs=document.querySelector('#topicDetail .gd-map')||document.querySelector('#topicDetail .tp-tabs');
    const hh=$('appHdr').offsetHeight;
    if(tabs){const y=tabs.getBoundingClientRect().top+window.scrollY-hh-4; if(window.scrollY>y) window.scrollTo(0,y);}
  }
}


/* ---------- living sky: dawn / day / evening / night ---------- */
const SKY_PHASES={
  dawn:{hi:'Early start, Godawari',ic:'<circle cx="24" cy="30" r="9" fill="#ffb070"/><path d="M4 31h40" stroke="#ffd9a0" stroke-width="2" stroke-linecap="round"/><path d="M24 12v5M11 18l3 3M37 18l-3 3" stroke="#ffd9a0" stroke-width="2" stroke-linecap="round"/>'},
  day:{hi:'Good day, Godawari',ic:'<circle cx="24" cy="24" r="9" fill="#ffe27a"/><g stroke="#fff3b0" stroke-width="2.2" stroke-linecap="round"><path d="M24 5v5M24 38v5M5 24h5M38 24h5M10.5 10.5l3.5 3.5M34 34l3.5 3.5M37.5 10.5L34 14M14 34l-3.5 3.5"/></g>'},
  evening:{hi:'Good evening, Godawari',ic:'<circle cx="24" cy="29" r="10" fill="#ff8a4a"/><rect x="2" y="30" width="44" height="18" fill="#0a1218"/><path d="M6 30h36" stroke="#ffd08a" stroke-width="2" stroke-linecap="round"/>'},
  night:{hi:'Late session, Godawari',ic:'<path d="M30 8a15 15 0 1 0 10 26A13 13 0 0 1 30 8z" fill="#f4f1e4"/><circle cx="12" cy="12" r="1.4" fill="#fff"/><circle cx="40" cy="14" r="1" fill="#fff"/><circle cx="8" cy="30" r="1" fill="#fff"/>'}
};
function skyPhase(h){return h>=5&&h<8?'dawn':(h>=8&&h<17?'day':(h>=17&&h<20?'evening':'night'));}
function applySky(){
  const ph=skyPhase(new Date().getHours());
  ['dawn','day','evening','night'].forEach(k=>document.body.classList.toggle('sky-'+k,k===ph));
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta) meta.setAttribute('content',{dawn:'#2a2145',day:'#0e5a7e',evening:'#25183d',night:'#040817'}[ph]);
  const d=SKY_PHASES[ph];
  if($('greetH')) $('greetH').textContent=d.hi;
  if($('greetIc')) $('greetIc').innerHTML=d.ic;
  if($('greetS')){
    const due=dueQuizItems().length, m=Object.keys(S.mastered||{}).length;
    const lines={
      dawn:'Quiet hours are the best for deep reading.',
      day:'One topic and one war room today keeps the streak alive.',
      evening:'Good time for a quiz or a 15-minute cram.',
      night:'Keep it light: a short review, then sleep on it.'
    };
    $('greetS').textContent='Day '+(S.streak||1)+' streak - '+m+' mastered'+(due?' - '+due+' due':'')+'. '+lines[ph];
  }
}
setInterval(applySky,10*60*1000);

/* ---------- hash router: every screen has an address, phone back works ---------- */
let ROUTE_STACK=[], ROUTING=false, ROUTE_PENDING=null, ROUTE_SKIP_POP=false;
function curPath(){const h=location.hash||''; return h.indexOf('#/')===0?h.slice(1):'/';}
function setRoute(p){
  if(ROUTING)return;
  const first=ROUTE_PENDING===null;
  ROUTE_PENDING=p;
  if(first) Promise.resolve().then(commitRoute);
}
function commitRoute(){
  const p=ROUTE_PENDING; ROUTE_PENDING=null;
  if(p===null)return;
  if(p===curPath()){updateAppBar(p);return;}
  const n=ROUTE_STACK.length;
  if(n>1 && ROUTE_STACK[n-2]===p){
    ROUTE_SKIP_POP=true; ROUTE_STACK.pop(); history.back(); updateAppBar(p); return;
  }
  ROUTE_STACK.push(p);
  history.pushState({i:ROUTE_STACK.length-1},'','#'+p);
  updateAppBar(p);
}
function parentRoute(p){
  const seg=p.split('/').filter(Boolean);
  if(seg.length<=1) return '/';
  return '/'+seg[0];
}
function renderRoute(p){
  ROUTING=true;
  try{
    const seg=p.split('/').filter(Boolean);
    const a=seg[0]||'', b=seg[1]||'', c=seg.slice(2).join('/');
    if(!a) gotoView('home');
    else if(a==='learn'){
      if(b==='topic'&&TOPICS.find(t=>t.id===c)){gotoView('learn');openTopic(c);}
      else{gotoView('learn');p='/learn';}
    }
    else if(a==='labs'){
      if(b==='lab'&&VISUAL_LABS.find(l=>l.id===c)) openLab(c);
      else if(b==='sbx'&&typeof SBX_MISSIONS!=='undefined'&&SBX_MISSIONS[c]){if(typeof openSandbox==='function')openSandbox(c);else window.addEventListener('load',()=>openSandbox(c),{once:true});}
      else if(b==='inc'&&INCIDENTS.find(i=>i.id===c)) startIncident(c);
      else if(b==='list'&&c&&c!=='rapid'){gotoView('sims');showSimList(c);}
      else{gotoView('sims');p='/labs';}
    }
    else if(a==='interview'){gotoView('interview');p='/interview';}
    else if(a==='bank'&&typeof openBank==='function'&&STAGES.find(s=>s.id===+b)){BK.st=+b;gotoView('bank');renderBank();}
    else if(a==='quiz'){gotoView('quiz');p='/quiz';}
    else if(a==='coach') gotoView('coach');
    else if(a==='diag'&&typeof diagStart==='function'){
      if(b==='run'&&STAGES.find(s=>s.id===+c)) diagStart(+c);
      else{gotoView('diag');p='/diag';}
    }
    else if(a==='share'&&typeof gluOpenInvite==='function'){gotoView('home');p='/';gluOpenInvite(b);}
    else{gotoView('home');p='/';}
  }finally{ROUTE_PENDING=null;ROUTING=false;}
  if(p!==curPath()) history.replaceState(history.state,'','#'+p);
  updateAppBar(p);
  return p;
}
function goBack(){
  clearTimers();
  if(ROUTE_STACK.length>1){history.back();return;}
  const par=parentRoute(curPath());
  const p=renderRoute(par);
  ROUTE_STACK=[p];
  history.replaceState({i:0},'','#'+p);
}
window.addEventListener('popstate',ev=>{
  if(ROUTE_SKIP_POP){ROUTE_SKIP_POP=false;return;}
  const i=(ev.state&&typeof ev.state.i==='number')?ev.state.i:0;
  clearTimers();
  const p=renderRoute(curPath());
  ROUTE_STACK=ROUTE_STACK.slice(0,i); ROUTE_STACK[i]=p;
});
const SIMCAT_NAMES={sbx:'HANA sandbox missions',inc:'War Room incidents',labs:'Visual labs',cli:'Console lab',drill:'First-5-minutes drills',detect:'Root-cause detective',seq:'Runbook chains'};
function updateAppBar(p){
  const seg=p.split('/').filter(Boolean);
  const a=seg[0]||'', b=seg[1]||'', c=seg.slice(2).join('/');
  let crumb='Home', title='';
  if(!a){title='';}
  else if(a==='learn'){
    title='Learn';
    if(b==='topic'){const t=TOPICS.find(x=>x.id===c);const st=t&&STAGES.find(s=>s.id===t.st);crumb='Learn / Stage '+(t?t.st:'')+(st?' '+st.name:'');title=t?t.t:'Topic';}
  }
  else if(a==='labs'){
    title='Labs & War Room';
    if(b==='list'){crumb='Labs & War Room';title=SIMCAT_NAMES[c]||'Practice';}
    else if(b==='lab'){const l=VISUAL_LABS.find(x=>x.id===c);crumb='Labs / Visual lab';title=l?l.t:'Lab';}
    else if(b==='sbx'){crumb='Labs / HANA sandbox';const tp=TOPICS.find(x=>x.id===c);title=tp?'Sandbox: '+tp.t.split(/[:,&]/)[0].trim():'HANA sandbox';}
    else if(b==='inc'){const i=INCIDENTS.find(x=>x.id===c);crumb='Labs / War Room';title=i?i.t:'Incident';}
    else if(b==='run'){crumb='Labs & War Room';title=SIMCAT_NAMES[c]||(c==='rapid'?'Rapid fire':'Practice');}
  }
  else if(a==='interview'){title='Interview Prep'; if(b==='run'){crumb='Interview Prep';title='Live drill';}}
  else if(a==='bank'){crumb='Interview Prep';title='Stage '+b+' question bank';}
  else if(a==='quiz'){
    title='Quiz & Mock';
    if(b==='run'){crumb='Quiz & Mock';title=c==='mock'?'Timed mock':(c==='due'?'Due review':'Stage '+c+' gate quiz');}
  }
  else if(a==='coach'){title='HANA Coach';}
  else if(a==='diag'){title='Level check'; if(b==='run'){crumb='Level check';title='Stage '+c+' level check';}}
  document.body.dataset.sec=(a==='labs'||a==='learn'||a==='interview'||a==='quiz'||a==='coach')?a:(a==='diag'?'quiz':(a==='bank'?'interview':'home'));
  document.body.dataset.route=(a==='labs'&&b&&b!=='list')||(b==='run')||(b==='topic')||(a==='bank')?'deep':(a==='sims'?'labs':(a||'home'));
  $('appCrumb').textContent=crumb;
  $('appTitle').textContent=title;
  document.querySelectorAll('.nav button').forEach(x=>{
    const v=x.dataset.v, map={home:'',learn:'learn',sims:'labs',interview:'interview',quiz:'quiz'};
    x.classList.toggle('on',map[v]===a||(v==='quiz'&&a==='diag')||(v==='interview'&&a==='bank'));
  });
  document.documentElement.style.setProperty('--hdr-h',$('appHdr').offsetHeight+'px');
}

/* wrap screen openers so each one records its address (bodies stay untouched) */
(function(){
  const wrap=(fn,pathOf)=>function(){const r=fn.apply(this,arguments);const p=pathOf.apply(this,arguments);if(p)setRoute(p);return r;};
  renderLearnHome=wrap(renderLearnHome,()=>'/learn');
  const _openTopic=openTopic;
  openTopic=function(id){const r=_openTopic.apply(this,arguments);enhanceTopic(id);setRoute('/learn/topic/'+id);return r;};
  renderSimsHome=wrap(renderSimsHome,()=>'/labs');
  showSimList=wrap(showSimList,cat=>cat==='rapid'?null:'/labs/list/'+cat);
  openLab=wrap(openLab,id=>'/labs/lab/'+id);
  startIncident=wrap(startIncident,id=>'/labs/inc/'+id);
  startConsole=wrap(startConsole,()=>'/labs/run/cli');
  startDrill=wrap(startDrill,()=>'/labs/run/drill');
  startDetect=wrap(startDetect,()=>'/labs/run/detect');
  startRapid=wrap(startRapid,()=>'/labs/run/rapid');
  startSeq=wrap(startSeq,()=>'/labs/run/seq');
  renderIvHome=wrap(renderIvHome,()=>'/interview');
  startInterview=wrap(startInterview,()=>'/interview/run');
  renderQuizHome=wrap(renderQuizHome,()=>'/quiz');
  startQuiz=wrap(startQuiz,mode=>'/quiz/run/'+mode);
})();

function bootRouter(){
  const start=curPath();
  history.replaceState({i:0},'','#/');
  ROUTE_STACK=['/'];
  renderRoute('/');
  if(start!=='/'){
    const p=renderRoute(start);
    if(p!=='/'){ROUTE_STACK.push(p);history.pushState({i:1},'','#'+p);}
  }
}

const CHIPS=[
  'Walk me through a savepoint critical phase',
  'How do I triage a 90% full /hana/log on an HSR primary?',
  'When does a forced delta merge cause an OOM?',
  'What changes when administering SAP HANA Cloud vs on-prem?'
];
$('chips').innerHTML=CHIPS.map(c=>'<button class="chip">'+esc(c)+'</button>').join('');

(async function(){
  await loadState();
  renderSpine('spineSims',false);
  renderSpine('spineIv',false);
  renderCheatSheet();
  bootRouter();
})();
