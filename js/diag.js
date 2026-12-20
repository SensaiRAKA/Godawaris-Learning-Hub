/* ==========================================================================
   LEVEL CHECK: adaptive diagnostic. Per topic it climbs three levels and stops
   where the learner does:
     L1 Recall   - multiple choice from QUIZ (auto-marked)
     L2 Explain  - interview question (IQ lvl 1-2), self-marked against its key points
     L3 Scenario - senior scenario (IQ lvl 3), retry is that scenario's follow-up
   Rules: up to two questions per level; two misses at a level stops the climb.
   Every answer carries a Sure / Unsure / Guessed tap. Right-but-guessed is a miss.
   Wrong-but-sure is flagged as a misconception. Results feed a 40-topic depth map
   and a plain-text report that can be shared from the phone.
   Loads before app.js; everything here runs only after the app has booted.
   ========================================================================== */
'use strict';

const DG_LEVELS=['Not yet','Recall','Explain','Scenario'];
const DG_LEVEL_HINT=['','Pick the right answer','Explain it in your own words','Handle a real incident'];
const DG_PASS_RATIO=0.6;
const DG_SHORT={
  s1_arch:'In-memory arch',s1_proc:'Processes',s1_mdc:'Tenants (MDC)',s1_tools:'Admin tools',s1_lic:'Licensing',
  s2_persist:'Persistence',s2_savepoint:'Savepoints',s2_merge:'Delta merge',s2_mvcc:'MVCC',s2_load_part:'Load and partitions',
  s3_mem:'Memory model',s3_oom:'OOM and unloads',s3_cpu_wlm:'CPU and workload',s3_disk_rs:'Disk and volumes',s3_linux:'Linux prereqs',
  s4_types:'Backup types',s4_cat_log:'Catalog and log backup',s4_rec_seq:'Recovery',s4_diag_lost:'Lost catalog',s4_copy:'System copy',
  s5_hsr_modes:'HSR modes',s5_hsr_ops:'HSR operations',s5_hsr_multi:'Multitier HSR',s5_cluster:'HA clusters',s5_scale_nse:'Scale-out and NSE',
  s6_rbac:'Users and roles',s6_auth:'Logins and SSO',s6_audit_enc:'Audit and encryption',s6_config:'ini config',s6_lifecycle:'Lifecycle and patching',
  s7_alerts:'Alerts',s7_sql_perf:'Slow SQL',s7_thr_abap:'Threads and blocking',s7_traces_sap:'Traces and support',s7_consist:'Table checks',
  s8_cloud_delta:'Cloud delta',s8_cloud_ops:'Cloud operations',s8_mig_cost:'Migration and cost',s8_exp1:'Expert scenarios I',s8_exp2:'Expert scenarios II'
};
const DG_DATE_FMT={year:'numeric',month:'short',day:'numeric'};

function dgShort(tid){const t=TOPICS.find(x=>x.id===tid);return DG_SHORT[tid]||(t?t.t.split(/[,:(]/)[0].trim():tid);}
function dgState(){
  if(!S.diag||typeof S.diag!=='object') S.diag={res:{},cur:null};
  if(!S.diag.res) S.diag.res={};
  return S.diag;
}
function dgStageTopics(st){return TOPICS.filter(t=>t.st===st);}
function dgShuffled(a){return shuffle(a.slice());}

/* question pools for one topic, max two per level */
function dgPools(tid){
  const l1=dgShuffled(QUIZ.map((q,i)=>q.topic===tid?i:-1).filter(i=>i>=0)).map(i=>({k:'mcq',r:i}));
  const iqs=IQ.filter(q=>q.topic===tid&&q.kind!=='real');
  const l2=dgShuffled(iqs.filter(q=>q.lvl<3)).map(q=>({k:'iq',r:q.id}));
  const l3=dgShuffled(iqs.filter(q=>q.lvl===3)).map(q=>({k:'iq',r:q.id}));
  while(l2.length<2&&l3.length>2) l2.push(l3.pop());
  if(l3.length===1){const q=IQ.find(x=>x.id===l3[0].r);if(q&&q.follow&&q.follow.length) l3.push({k:'fu',r:q.id});}
  return {1:l1.slice(0,2),2:l2.slice(0,2),3:l3.slice(0,2)};
}

/* ---------- a stage run ---------- */
function dgNextTopic(st){return dgStageTopics(st).find(t=>!dgState().res[t.id]);}
function dgBeginTopic(st,tid){
  const D=dgState();
  D.cur={st,tid,lvl:1,miss:0,pi:{1:0,2:0,3:0},pools:dgPools(tid),log:[],ph:'ask',sel:-1,cf:null,tick:[],txt:'',last:null};
  save();
}
function diagStart(st){
  const D=dgState();
  if(!STAGES.find(s=>s.id===st)){renderDiagHome();return;}
  gotoView('diag');
  if(!D.cur||D.cur.st!==st){
    const nt=dgNextTopic(st);
    if(!nt){dgRenderStageDone(st);setRoute('/diag/run/'+st);return;}
    dgBeginTopic(st,nt.id);
  }
  $('dgHome').style.display='none';
  $('dgRun').style.display='block';
  dgRender();
  setRoute('/diag/run/'+st);
}
function dgCurQ(){
  const c=dgState().cur; if(!c) return null;
  if(c.ph==='result'&&c.rq) return c.rq;
  const pool=c.pools[c.lvl]||[];
  return pool[c.pi[c.lvl]]||null;
}
function dgFinishTopic(ceil,skip){
  const D=dgState(), c=D.cur;
  D.res[c.tid]={c:ceil,skip:!!skip,at:todayKey(),log:c.log};
  c.ph='topicdone'; c.ceil=ceil;
  save();
}
/* record one answer and move the climb on */
function dgScore(ok,cf,extra){
  const c=dgState().cur, q=dgCurQ(); if(!c||!q) return;
  const pass=ok&&cf!=='g';
  const e=Object.assign({l:c.lvl,k:q.k,r:q.r,ok:!!ok,cf},extra||{});
  c.log.push(e);
  c.pi[c.lvl]++;
  let msg;
  if(pass){
    if(c.lvl===3){msg='Top of the ladder. This topic is at Scenario level.';c.next='done';c.nextCeil=3;}
    else{msg='Climbing to Level '+(c.lvl+1)+' - '+DG_LEVELS[c.lvl+1]+'.';c.next='up';}
  }else{
    const left=(c.pools[c.lvl]||[]).length-c.pi[c.lvl];
    if(c.miss+1>=2||left<=0){msg='Stopping here. This topic sits at '+(c.lvl-1?'Level '+(c.lvl-1)+' - '+DG_LEVELS[c.lvl-1]:'Not yet')+'.';c.next='done';c.nextCeil=c.lvl-1;}
    else{msg='One more at this level, so a single slip does not count against you.';c.next='retry';}
  }
  if(ok&&cf==='g') msg='Right, but a guess counts as a gap. '+msg;
  if(!ok&&cf==='s') msg='Marked as a confident miss, the most useful thing to fix. '+msg;
  c.ph='result'; c.pass=pass; c.msg=msg; c.rq=q;
  save(); dgRender();
}
function dgAdvance(){
  const c=dgState().cur; if(!c) return;
  if(c.ph==='topicdone'){
    const nt=dgNextTopic(c.st);
    if(nt){dgBeginTopic(c.st,nt.id);dgRender();}
    else{const st=c.st;dgState().cur=null;save();dgRenderStageDone(st);}
    window.scrollTo(0,0);
    return;
  }
  if(c.next==='done'){dgFinishTopic(c.nextCeil,false);dgRender();window.scrollTo(0,0);return;}
  if(c.next==='up'){c.lvl++;c.miss=0;}
  else c.miss++;
  Object.assign(c,{ph:'ask',sel:-1,cf:null,tick:[],txt:'',next:null,msg:'',rq:null});
  save(); dgRender(); window.scrollTo(0,0);
}

/* ---------- rendering ---------- */
function dgLadder(c){
  let h='<div class="dg-ladder">';
  for(let l=1;l<=3;l++){
    const done=c.log.some(e=>e.l===l&&e.ok&&e.cf!=='g');
    const cls=l===c.lvl&&c.ph!=='topicdone'?'cur':(done?'ok':(l<c.lvl?'ok':''));
    h+='<span class="dg-rung '+cls+'"><b>L'+l+'</b>'+DG_LEVELS[l]+'</span>';
  }
  return h+'</div>';
}
function dgConfRow(open){
  const lab=open?['Sure','Unsure','Blank']:['Sure','Unsure','Guessed'];
  return '<div class="dg-conf"><div class="dg-conf-k">'+(open?'How good was your answer?':'How sure are you?')+'</div><div class="dg-conf-row">'
    +'<button class="btn sm dg-cf s" data-dgconf="s">'+lab[0]+'</button>'
    +'<button class="btn sm dg-cf u" data-dgconf="u">'+lab[1]+'</button>'
    +'<button class="btn sm dg-cf g" data-dgconf="g">'+lab[2]+'</button></div></div>';
}
function dgRender(){
  const box=$('dgRun'), c=dgState().cur; if(!box) return;
  if(!c){renderDiagHome();return;}
  const tp=TOPICS.find(t=>t.id===c.tid), st=STAGES.find(s=>s.id===c.st);
  const ts=dgStageTopics(c.st), ti=ts.findIndex(t=>t.id===c.tid);
  let h='<div class="dg-top"><div class="eyebrow">Stage '+c.st+' '+esc(st?st.name:'')+' &middot; topic '+(ti+1)+' of '+ts.length+'</div>'
    +'<div class="dg-tt">'+esc(tp?tp.t:c.tid)+'</div>'+dgLadder(c)+'</div>';

  if(c.ph==='topicdone'){
    const r=dgState().res[c.tid]||{c:0};
    h+='<div class="card dg-done"><div class="dg-big lv'+r.c+'">'+(r.skip?'Skipped':'Level '+r.c)+'</div>'
      +'<div class="dg-done-l">'+(r.skip?'Marked as not studied yet.':DG_LEVELS[r.c]+(r.c?' - '+DG_LEVEL_HINT[r.c].toLowerCase():''))+'</div>'
      +'<div class="btnrow"><button class="btn ghost sm" data-dghome="1">Pause</button><button class="btn gold sm" data-dgnext="1">'+(ti<ts.length-1?'Next topic':'Finish stage')+'</button></div></div>';
    box.innerHTML=h; return;
  }

  const q=dgCurQ();
  if(!q){dgFinishTopic(Math.max(0,c.lvl-1),false);dgRender();return;}
  h+='<div class="qbox dg-q"><div class="dg-lv">Level '+c.lvl+' &middot; '+DG_LEVELS[c.lvl]+(c.miss?' &middot; second try':'')+'<span>'+DG_LEVEL_HINT[c.lvl]+'</span></div>';

  if(q.k==='mcq'){
    const it=QUIZ[q.r];
    h+='<div class="qq">'+esc(it.q)+'</div><div>';
    it.o.forEach((o,i)=>{
      let cls='opt';
      if(c.ph==='ask'&&c.sel===i) cls+=' sel';
      if(c.ph==='result'){if(i===it.a)cls+=' right';else if(i===c.sel)cls+=' wrong';}
      h+='<button class="'+cls+'" data-dgopt="'+i+'"'+(c.ph!=='ask'?' disabled':'')+'>'+esc(o)+'</button>';
    });
    h+='</div>';
    if(c.ph==='ask'&&c.sel>=0) h+=dgConfRow(false);
    if(c.ph==='result') h+='<div class="expl">'+esc(it.x||'')+'</div>';
  }else{
    const iq=IQ.find(x=>x.id===q.r), fu=q.k==='fu'?iq.follow[0]:null;
    if(fu) h+='<div class="dg-fu-k">Follow-up on this scenario</div><div class="dg-ctx">'+esc(iq.q)+'</div>';
    h+='<div class="qq">'+esc(fu?fu.q:iq.q)+'</div>';
    if(c.ph==='ask'){
      h+='<textarea class="dg-txt" id="dgTxt" rows="5" placeholder="Answer out loud or type it here (optional, stays on this phone)">'+esc(c.txt||'')+'</textarea>'
        +dgConfRow(true);
    }else if(c.ph==='check'){
      if(c.txt) h+='<div class="dg-mine"><div class="dg-conf-k">Your answer</div>'+esc(c.txt)+'</div>';
      if(fu){
        h+='<div class="dg-conf-k">Model answer</div><div class="dg-model">'+esc(fu.ans)+'</div>'
          +'<div class="dg-conf-k">Did your answer get the core of this?</div><div class="dg-conf-row">'
          +'<button class="btn sm dg-cf s" data-dgfu="1">Yes</button><button class="btn sm dg-cf u" data-dgfu="p">Partly</button><button class="btn sm dg-cf g" data-dgfu="0">No</button></div>';
      }else{
        const need=Math.ceil(iq.must.length*DG_PASS_RATIO);
        h+='<div class="dg-conf-k">Tick each point your answer covered ('+need+' of '+iq.must.length+' to pass)</div><div class="dg-pts">'
          +iq.must.map((m,i)=>'<button class="dg-pt'+(c.tick.indexOf(i)>=0?' on':'')+'" data-dgpt="'+i+'"><i></i><span>'+esc(m)+'</span></button>').join('')+'</div>'
          +'<details class="dg-det"><summary>Show the full model answer</summary><div class="dg-model">'+esc(iq.ans)+'</div></details>'
          +'<button class="btn gold full" data-dgscore="1">Score my answer ('+c.tick.length+' of '+iq.must.length+')</button>';
      }
    }else if(c.ph==='result'){
      if(!fu){
        const e=c.log[c.log.length-1]||{};
        if(e.cf==='g') h+='<div class="dg-conf-k">Key points to learn</div>';
        h+='<div class="dg-pts ro">'+iq.must.map((m,i)=>'<div class="dg-pt '+((e.mp||[]).indexOf(i)>=0||e.cf==='g'?'miss':'on')+'"><i></i><span>'+esc(m)+'</span></div>').join('')+'</div>';
        if(iq.trap) h+='<div class="dg-trap"><b>Trap:</b> '+esc(iq.trap)+'</div>';
      }else h+='<details class="dg-det" open><summary>Model answer</summary><div class="dg-model">'+esc(fu.ans)+'</div></details>';
    }
  }
  if(c.ph==='ask'&&c.lvl===1&&c.log.length===0&&q.k==='mcq') h+='<button class="linkbtn dg-skip" data-dgskip="1">Not studied this topic yet? Skip it</button>';
  if(c.ph==='result'){
    h+='<div class="dg-verdict '+(c.pass?'ok':'no')+'">'+esc(c.msg)+'</div>'
      +'<div class="btnrow"><button class="btn ghost sm" data-dghome="1">Pause</button><button class="btn gold sm" data-dgnext="1">Next</button></div>';
  }else h+='<div class="btnrow"><button class="btn ghost sm" data-dghome="1">Pause</button></div>';
  box.innerHTML=h+'</div>';
}
function dgRenderStageDone(st){
  gotoView('diag');
  $('dgHome').style.display='none';
  $('dgRun').style.display='block';
  const s=STAGES.find(x=>x.id===st), R=dgState().res;
  const nxt=STAGES.find(x=>x.id>st&&dgStageTopics(x.id).some(t=>!R[t.id]))||STAGES.find(x=>dgStageTopics(x.id).some(t=>!R[t.id]));
  let h='<div class="dg-top"><div class="eyebrow">Stage '+st+' done</div><div class="dg-tt">'+esc(s?s.name:'')+'</div></div><div class="card">';
  dgStageTopics(st).forEach(t=>{const r=R[t.id];h+='<div class="dg-sum-r"><span>'+esc(dgShort(t.id))+'</span>'+dgBadge(r)+'</div>';});
  h+='</div><div class="btnrow"><button class="btn ghost" data-dghome="1">Depth map</button>'
    +(nxt?'<button class="btn gold" data-dgstart="'+nxt.id+'">Stage '+nxt.id+' next</button>':'')+'<button class="btn '+(nxt?'ghost':'gold')+'" data-dgshare="1">Share results</button></div><div id="dgShareMsg" class="meta-txt"></div>';
  $('dgRun').innerHTML=h;
}
function dgMarks(r){
  if(!r||r.skip) return '';
  let m='';
  const log=r.log||[];
  if(log.some(e=>e.ok&&e.cf==='u')) m+='s';
  if(log.some(e=>!e.ok&&e.cf==='s')) m+='w';
  if(log.some(e=>e.ok&&e.cf==='g')) m+='g';
  return m;
}
function dgBadge(r){
  if(!r) return '<span class="dg-b none">not checked</span>';
  if(r.skip) return '<span class="dg-b lv0">skipped</span>';
  const m=dgMarks(r);
  return '<span class="dg-b lv'+r.c+'">L'+r.c+' '+DG_LEVELS[r.c]+(m.indexOf('w')>=0?' &middot; confident miss':'')+(m.indexOf('g')>=0?' &middot; guessed':'')+(m.indexOf('s')>=0?' &middot; shaky':'')+'</span>';
}
function dgCounts(){
  const R=dgState().res, done=TOPICS.filter(t=>R[t.id]);
  const by=[0,0,0,0];done.forEach(t=>{if(!R[t.id].skip)by[R[t.id].c]++;});
  return {done:done.length,by,skip:done.filter(t=>R[t.id].skip).length};
}
function dgMiniMap(){
  const R=dgState().res;
  return '<div class="dg-mini">'+STAGES.map(s=>'<span class="dg-mini-r">'+dgStageTopics(s.id).map(t=>{const r=R[t.id];return '<i class="'+(r?(r.skip?'lv0 sk':'lv'+r.c):'none')+'"></i>';}).join('')+'</span>').join('')+'</div>';
}
function renderDiagHome(){
  const D=dgState(), R=D.res, k=dgCounts();
  if(!$('dgHome')) return;
  $('dgHome').style.display='block';
  $('dgRun').style.display='none';
  let h='<div class="eyebrow">Adaptive diagnostic</div><h2>Level check</h2>'
    +'<p class="sub">Each topic climbs three levels: <b>Recall</b> (pick the answer), <b>Explain</b> (say it in your own words, then tick the key points you hit) and <b>Scenario</b> (a real incident). Two misses at a level stops the climb. Tap how sure you were each time: a lucky guess does not count.</p>';
  h+='<div class="card dg-sumcard"><div class="dg-stat"><b>'+k.done+'</b>/40 checked</div><div class="dg-legend">'
    +[3,2,1,0].map(l=>'<span><i class="lv'+l+'"></i>L'+l+' '+DG_LEVELS[l]+' <b>'+k.by[l]+'</b></span>').join('')+'</div>'
    +'<div class="btnrow"><button class="btn gold sm" data-dgshare="1"'+(k.done?'':' disabled')+'>Share results</button></div><div id="dgShareMsg" class="meta-txt"></div></div>';
  STAGES.forEach(s=>{
    const ts=dgStageTopics(s.id), n=ts.filter(t=>R[t.id]).length;
    const inProg=D.cur&&D.cur.st===s.id;
    const lbl=inProg||(n&&n<ts.length)?'Resume':(n===ts.length?'Redo':'Start');
    h+='<div class="dg-row"><div class="dg-row-h"><span><b>S'+s.id+'</b> '+esc(s.name)+'</span>'
      +'<button class="btn sm '+(lbl==='Redo'?'ghost':'petrol')+'" data-dg'+(lbl==='Redo'?'redo':'start')+'="'+s.id+'">'+lbl+'</button></div><div class="dg-cells">'
      +ts.map(t=>{const r=R[t.id];const m=dgMarks(r);return '<button class="dg-cell '+(r?(r.skip?'lv0 sk':'lv'+r.c):'none')+'" data-topic="'+t.id+'"><span class="dg-cell-l">'+(r?(r.skip?'skip':'L'+r.c):'-')+(m.indexOf('w')>=0?'!':'')+'</span><span class="dg-cell-t">'+esc(dgShort(t.id))+'</span></button>';}).join('')
      +'</div></div>';
  });
  h+='<p class="meta-txt">Tap a topic to open its lesson. "!" marks a confident miss, the first thing to fix.</p>';
  $('dgHome').innerHTML=h;
  setRoute('/diag');
}

/* ---------- report ---------- */
function dgReport(){
  const R=dgState().res, k=dgCounts();
  const when=new Date().toLocaleDateString('en-GB',DG_DATE_FMT);
  const L=[];
  L.push('HANA LEVEL CHECK - '+when);
  L.push('Checked '+k.done+' of '+TOPICS.length+' topics. L3 '+k.by[3]+', L2 '+k.by[2]+', L1 '+k.by[1]+', L0 '+k.by[0]+(k.skip?', skipped '+k.skip:''));
  L.push('Levels: 0 not yet, 1 recall, 2 explain, 3 scenario. Marks: s shaky (passed unsure), w sure but wrong, g lucky guess. - not checked.');
  L.push('');
  STAGES.forEach(s=>{
    L.push('S'+s.id+' '+s.name+': '+dgStageTopics(s.id).map(t=>{const r=R[t.id];return dgShort(t.id)+' '+(r?(r.skip?'skip':r.c+dgMarks(r)):'-');}).join(' | '));
  });
  const qtext=e=>{
    if(e.k==='mcq'){const q=QUIZ[e.r];return q?q.q:'';}
    const iq=IQ.find(x=>x.id===e.r); if(!iq) return '';
    return e.k==='fu'&&iq.follow&&iq.follow[0]?iq.follow[0].q:iq.q;
  };
  const cut=(s,n)=>s.length>n?s.slice(0,n-3)+'...':s;
  const conf=[],luck=[],gaps=[];
  TOPICS.forEach(t=>{
    const r=R[t.id]; if(!r||r.skip) return;
    (r.log||[]).forEach(e=>{
      const tag=dgShort(t.id)+' L'+e.l;
      if(!e.ok&&e.cf==='s') conf.push('- ['+tag+'] '+cut(qtext(e),110)+(e.k==='mcq'?'':' ('+(e.mp?e.mp.length:0)+' key points missed)'));
      if(e.ok&&e.cf==='g') luck.push('- ['+tag+'] '+cut(qtext(e),110));
    });
    const last=(r.log||[]).filter(e=>e.k==='iq').pop();
    if(last&&r.c<3){
      const iq=IQ.find(x=>x.id===last.r);
      const miss=last.cf==='g'?iq.must.map((_,i)=>i):(last.mp||[]);
      if(iq&&miss.length) gaps.push('- '+dgShort(t.id)+' (L'+last.l+'): '+miss.slice(0,3).map(i=>cut(iq.must[i],70)).join('; ')+(miss.length>3?' (+'+(miss.length-3)+')':''));
    }
  });
  if(conf.length){L.push('');L.push('FIX FIRST - sure but wrong:');conf.forEach(x=>L.push(x));}
  if(luck.length){L.push('');L.push('LUCKY GUESSES:');luck.forEach(x=>L.push(x));}
  if(gaps.length){L.push('');L.push('KEY POINTS MISSED:');gaps.forEach(x=>L.push(x));}
  return L.join('\n');
}
async function dgShare(){
  const txt=dgReport(), msg=$('dgShareMsg');
  const say=m=>{if(msg)msg.textContent=m;else showToast(m);};
  if(navigator.share){
    try{await navigator.share({title:'HANA level check',text:txt});say('Shared.');return;}
    catch(e){if(e&&e.name==='AbortError')return;}
  }
  try{await navigator.clipboard.writeText(txt);say('Report copied. Paste it into WhatsApp or email.');}
  catch(e){
    if(msg) msg.innerHTML='Copy this report:<textarea class="dg-txt" rows="10" readonly>'+esc(txt)+'</textarea>';
  }
}

/* ---------- events (guarded: qa_check evaluates data files without a DOM) ---------- */
if(typeof document!=='undefined'){
document.addEventListener('click',ev=>{
  const t=ev.target.closest('button,a'); if(!t) return;
  const d=t.dataset, D=dgState(), c=D.cur;
  if(d.dgstart){diagStart(+d.dgstart);return;}
  if(d.dgredo){
    if(t.dataset.armed!=='1'){t.dataset.armed='1';t.textContent='Tap again to clear';return;}
    dgStageTopics(+d.dgredo).forEach(x=>{delete D.res[x.id];});
    if(c&&c.st===+d.dgredo) D.cur=null;
    save(); diagStart(+d.dgredo); return;
  }
  if(d.dghome){renderDiagHome();window.scrollTo(0,0);return;}
  if(d.dgshare){dgShare();return;}
  if(d.dgopen){gotoView('diag');return;}
  if(!c) return;
  if(d.dgopt!==undefined&&c.ph==='ask'){c.sel=+d.dgopt;dgRender();return;}
  if(d.dgconf){
    const q=dgCurQ(); if(!q) return;
    if(q.k==='mcq'){if(c.sel<0)return;dgScore(c.sel===QUIZ[q.r].a,d.dgconf,{});return;}
    c.cf=d.dgconf;
    if(c.cf==='g'){dgScore(false,'g',q.k==='iq'?{mp:IQ.find(x=>x.id===q.r).must.map((_,i)=>i)}:{});return;}
    c.ph='check'; save(); dgRender(); return;
  }
  if(d.dgpt!==undefined&&c.ph==='check'){
    const i=+d.dgpt, k=c.tick.indexOf(i);
    if(k>=0) c.tick.splice(k,1); else c.tick.push(i);
    t.classList.toggle('on',k<0);
    const sb=document.querySelector('[data-dgscore]'), q=IQ.find(x=>x.id===dgCurQ().r);
    if(sb) sb.textContent='Score my answer ('+c.tick.length+' of '+q.must.length+')';
    save(); return;
  }
  if(d.dgscore&&c.ph==='check'){
    const q=IQ.find(x=>x.id===dgCurQ().r), n=q.must.length;
    const mp=q.must.map((_,i)=>i).filter(i=>c.tick.indexOf(i)<0);
    dgScore(c.tick.length>=Math.ceil(n*DG_PASS_RATIO),c.cf,{mp,cov:Math.round(100*c.tick.length/n)});
    return;
  }
  if(d.dgfu&&c.ph==='check'){dgScore(d.dgfu==='1',c.cf,{fu:d.dgfu});return;}
  if(d.dgskip&&c.ph==='ask'){dgFinishTopic(0,true);dgRender();return;}
  if(d.dgnext){dgAdvance();return;}
});
document.addEventListener('input',ev=>{
  if(ev.target&&ev.target.id==='dgTxt'){const c=dgState().cur;if(c){c.txt=ev.target.value;save();}}
});
}

/* home card and quiz-screen entry, called from renderHome / renderQuizHome */
function dgHomeCard(){
  const k=dgCounts(), c=dgState().cur;
  const title=k.done?(k.done<TOPICS.length?'Level check: '+k.done+'/40 topics':'Level check complete'):'Find your level';
  const sub=k.done?(c||k.done<TOPICS.length?'Tap to continue. Share the results when done.':'See the depth map or share the results.')
    :'8 short rounds. Each topic climbs from recall to real incidents and stops where you do.';
  return '<button class="dg-home" data-dgopen="1"><div class="resume-k">Adaptive diagnostic</div><div class="resume-t">'+title+'</div>'
    +'<div class="resume-m">'+sub+'</div>'+(k.done?dgMiniMap():'')+'</button>';
}
