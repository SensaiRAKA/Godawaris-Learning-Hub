/* ==========================================================================
   GUIDE: one recommended next step, highlighted at every level.
   Like a game tutorial: the place she should go next glows and carries a
   NEXT badge (home card, door, bottom nav, stage, topic row, section tab,
   the exact button). She can still go anywhere. Things she has not opened
   stay bright; finished things get a check mark and a calmer look.

   Path per topic, in page order:
     read Why / Concept / How -> each deep dive ("Go deeper") -> each worked
     example to the end -> sandbox mission -> interview angle -> reference
     pages -> exit ticket (mastery).
   Then the stage gate quiz and gate war room, then the next stage.
   After all 8 stages: the level check, then the timed mock.
   Level check results bend the path: a topic proven at L3 is skipped, and a
   topic with a sure-but-wrong answer comes first in its stage.

   State: S.gd[topicId] = {v:{page:1}, o:{d0:1,e1:1}}  visited pages, opened items
          S.gdSkip[stepKey] = 1                         steps she chose to skip
   Loads after app.js and wraps its screen renderers; no app.js edits needed.
   ========================================================================== */
'use strict';

/* section page keys, matched by the start of the title openTopic gives each page */
const GD_PAGES=[
  ['why','Why It Matters','Why it matters'],['concept','Concept','Concept'],['how','How It Works','How it works'],
  ['deep','Deep Dive','Deep dives'],['ex','Worked Examples','Worked examples'],['prac','Practice Hands-On','Practice'],
  ['probe','Interview Angle','Interview angle'],['cmds','Commands','Commands'],['wrong','What Goes Wrong','What goes wrong'],
  ['dont','Do Not','Do not'],['iq','Interview Questions','Interview questions'],['nums','Key Numbers','Key numbers'],
  ['check','Check yourself','Exit ticket']
];
/* the 4-part topic map shown above the tabs: each part is a set of pages */
const GD_MAP=[
  ['learn','Learn',['why','concept','how']],
  ['deep','Go deep',['deep','ex','wrong','dont']],
  ['prac','Practice',['prac','cmds','nums']],
  ['iv','Interview',['probe','iq','check']]
];
function gdPageKey(name){const m=GD_PAGES.find(p=>String(name).indexOf(p[1])===0);return m?m[0]:'';}
function gdPageLabel(k){const m=GD_PAGES.find(p=>p[0]===k);return m?m[2]:k;}
function gdT(id){
  if(!S.gd||typeof S.gd!=='object') S.gd={};
  if(!S.gd[id]) S.gd[id]={v:{},o:{}};
  return S.gd[id];
}
function gdSkips(){if(!S.gdSkip||typeof S.gdSkip!=='object') S.gdSkip={};return S.gdSkip;}
function gdHasPrac(t){const p=practiceOf(t);return p.sbx||p.labs.length||p.cli.length||p.inc.length;}

/* every step of one topic, in the order the pages appear */
function gdPlan(t){
  const P=[], vis=(k,lbl)=>P.push({k:'v:'+k,pg:k,lbl:lbl,kind:'read'});
  vis('why','Read why it matters'); vis('concept','Read the concept'); vis('how','Read how it works');
  (t.deep||[]).forEach((d,i,a)=>P.push({k:'d'+i,pg:'deep',kind:'deep',more:!!((d.p&&d.p.length)||d.code),
    lbl:'Deep dive '+(i+1)+' of '+a.length+': '+d.h}));
  (t.ex||[]).forEach((e,i,a)=>P.push({k:'e'+i,pg:'ex',kind:'ex',lbl:'Worked example '+(i+1)+' of '+a.length+': '+e.t}));
  if(typeof SBX_MISSIONS!=='undefined'&&SBX_MISSIONS[t.id]) P.push({k:'sbx',pg:'prac',kind:'sbx',lbl:'Sandbox mission: '+SBX_MISSIONS[t.id].t});
  else if(gdHasPrac(t)) vis('prac','Pick a hands-on practice');
  if(t.probe&&t.probe.length) vis('probe','Spot the strong interview answer');
  vis('cmds','Commands and queries'); vis('wrong','What goes wrong'); vis('dont','The do-nots');
  vis('iq','Interview questions'); vis('nums','Key numbers and defaults');
  P.push({k:'exit',pg:'check',kind:'exit',lbl:'Pass the exit ticket to master this topic'});
  return P;
}
function gdStepDone(t,s){
  const G=gdT(t.id);
  if(gdSkips()['t:'+t.id+':'+s.k]) return true;
  if(s.kind==='read') return !!G.v[s.pg];
  if(s.kind==='deep') return !!G.o[s.k]||(!s.more&&!!G.v.deep);
  if(s.kind==='ex') return !!G.o[s.k];
  if(s.kind==='sbx') return !!(S.sbx&&S.sbx[t.id]&&S.sbx[t.id].complete);
  if(s.kind==='exit') return !!S.mastered[t.id];
  return false;
}
function gdDiagRes(id){return (S.diag&&S.diag.res&&S.diag.res[id])||null;}
function gdProven(t){const r=gdDiagRes(t.id);return !!(r&&!r.skip&&r.c===3&&typeof dgMarks==='function'&&dgMarks(r).indexOf('w')<0);}
function gdFlagged(t){const r=gdDiagRes(t.id);return !!(r&&!r.skip&&typeof dgMarks==='function'&&dgMarks(r).indexOf('w')>=0);}
/* topic status: done / proven / part / new, with step counts and the first open step */
function gdTopic(t){
  const P=gdPlan(t), n=P.filter(s=>gdStepDone(t,s)).length;
  const mastered=!!S.mastered[t.id];
  const next=mastered?null:P.find(s=>!gdStepDone(t,s))||null;
  const started=n>0||!!S.topics[t.id];
  const st=mastered?'done':(gdProven(t)?'proven':(started?'part':'new'));
  return {P,n,tot:P.length,next,st,pct:mastered?100:Math.round(100*n/P.length)};
}
function gdStageOrder(stId){
  const ts=TOPICS.filter(t=>t.st===stId);
  return ts.filter(gdFlagged).concat(ts.filter(t=>!gdFlagged(t)));
}
function gdGateQuizOk(st){return S.gates[st.id]==='skip'||gdSkips()['gq'+st.id]||(S.quiz[st.id]&&S.quiz[st.id].best>=70);}
function gdGateWarOk(st){
  if(S.gates[st.id]==='skip'||gdSkips()['gw'+st.id]) return true;
  if(!INCIDENTS.some(x=>x.id===st.gateSim)) return true;
  return !!(S.inc[st.gateSim]&&S.inc[st.gateSim].best>=70);
}
function gdStageDone(st){
  return TOPICS.filter(t=>t.st===st.id).every(t=>S.mastered[t.id]||gdProven(t))&&gdGateQuizOk(st)&&gdGateWarOk(st);
}

/* the one recommended next step for the whole app */
function gdNext(){
  for(const st of STAGES){
    const ts=gdStageOrder(st.id);
    for(let i=0;i<ts.length;i++){
      const t=ts[i]; if(S.mastered[t.id]||gdProven(t)) continue;
      const info=gdTopic(t);
      if(info.next) return {type:'topic',st,t,info,step:info.next,key:'t:'+t.id+':'+info.next.k,
        door:'learn',why:gdFlagged(t)?'Your level check flagged this one: a sure answer that was wrong.':''};
    }
    if(!gdGateQuizOk(st)) return {type:'gq',st,key:'gq'+st.id,door:'quiz'};
    if(!gdGateWarOk(st)) return {type:'gw',st,key:'gw'+st.id,door:'sims'};
  }
  const k=typeof dgCounts==='function'?dgCounts():{done:TOPICS.length};
  if(k.done<TOPICS.length&&!gdSkips().diag) return {type:'diag',key:'diag',door:'quiz'};
  if((S.mock.best||0)<70&&!gdSkips().mock) return {type:'mock',key:'mock',door:'quiz'};
  return {type:'done',key:'done',door:'learn'};
}
function gdNextText(nx){
  if(nx.type==='topic'){
    const ts=TOPICS.filter(t=>t.st===nx.st.id), pos=ts.indexOf(nx.t)+1;
    return {k:'Stage '+nx.st.id+' &middot; topic '+pos+' of '+ts.length,t:nx.t.t,s:nx.step.lbl};
  }
  if(nx.type==='gq') return {k:'Stage '+nx.st.id+' gate',t:'Stage '+nx.st.id+' gate quiz',s:'All topics done. Score 70% or more to clear the gate.'};
  if(nx.type==='gw') return {k:'Stage '+nx.st.id+' gate',t:'Gate war room',s:'Run the Stage '+nx.st.id+' incident and score 70% or more.'};
  if(nx.type==='diag') return {k:'All 8 stages done',t:'Take the level check',s:'It finds your weak spots. Share the results so new modules can target them.'};
  if(nx.type==='mock') return {k:'Final step',t:'Timed mock exam',s:'40 mixed questions in 90 minutes. Pass at 70%.'};
  return {k:'Path complete',t:'Every step is done',s:'Revisit any topic, or retake the mock to stay sharp.'};
}
function gdBadge(){return '<span class="gd-badge">NEXT</span>';}
function gdCountsHtml(t){
  const bits=[];
  if(t.deep&&t.deep.length) bits.push(t.deep.length+' deep dive'+(t.deep.length>1?'s':''));
  if(t.ex&&t.ex.length) bits.push(t.ex.length+' worked example'+(t.ex.length>1?'s':''));
  if(typeof SBX_MISSIONS!=='undefined'&&SBX_MISSIONS[t.id]) bits.push('sandbox mission');
  if(t.iq&&t.iq.length) bits.push(t.iq.length+' interview Qs');
  return bits.join(' &middot; ');
}

/* ---------- going to a step ---------- */
function gdFlash(el){
  if(!el) return;
  const tabs=document.querySelector('#topicDetail .tp-tabs'), side=tabs&&getComputedStyle(tabs).flexDirection==='column', hh=($('appHdr')?$('appHdr').offsetHeight:0)+(tabs&&tabs.offsetParent&&!side?tabs.offsetHeight:0);
  const r=el.getBoundingClientRect(), room=window.innerHeight-hh-140;
  const y=window.scrollY+r.top-hh-(r.height<room?Math.max(12,(room-r.height)/3):12);
  window.scrollTo({top:Math.max(0,y),behavior:'smooth'});
  el.classList.remove('gd-flash'); void el.offsetWidth; el.classList.add('gd-flash');
}
function gdGo(nx){
  nx=nx||gdNext();
  if(nx.type==='topic'){
    gotoView('learn'); openTopic(nx.t.id);
    if(TP){const i=TP.names.findIndex(n=>gdPageKey(n)===nx.step.pg); if(i>=0&&i!==TP.i) showTopicPage(i);}
    setTimeout(()=>gdFlash(document.querySelector('#topicDetail .gd-target')||document.querySelector('#topicDetail .tp-cur .tp-title')),60);
  }else if(nx.type==='gq'||nx.type==='mock'){
    gotoView('quiz');
    setTimeout(()=>gdFlash(document.querySelector('#quizGrid .gd-next')),60);
  }else if(nx.type==='gw'){
    gotoView('sims'); showSimList('inc');
    setTimeout(()=>gdFlash(document.querySelector('#simsSubList .gd-next')),60);
  }else if(nx.type==='diag'){
    gotoView('diag');
  }else gotoView('learn');
}

/* ---------- decoration, screen by screen ---------- */
const GD_NAV={learn:'learn',sims:'sims',quiz:'quiz',interview:'interview'};
function gdNav(nx){
  document.querySelectorAll('.nav button').forEach(b=>b.classList.toggle('gd-dot',b.dataset.v===GD_NAV[nx.door]));
}
function gdHome(){
  const nx=gdNext(), tx=gdNextText(nx);
  const box=$('homeNext'); if(!box) return;
  let path='';
  if(nx.type==='topic'){
    const P=nx.info.P;
    path='<div class="gd-path">'+P.map(s=>'<i class="'+(gdStepDone(nx.t,s)?'ok':(s===nx.step?'now':''))+'"></i>').join('')+'</div>'
      +'<div class="gd-pathk">'+nx.info.n+' of '+nx.info.tot+' steps in this topic &middot; '+gdCountsHtml(nx.t)+'</div>';
  }
  const proven=TOPICS.filter(gdProven).filter(t=>!S.mastered[t.id]).length;
  box.innerHTML='<div class="gd-card'+(nx.type==='done'?' fin':'')+'">'
    +'<div class="gd-k">Your next step &middot; '+tx.k+'</div>'
    +'<div class="gd-t">'+esc(tx.t)+'</div>'
    +'<div class="gd-s">'+esc(tx.s)+'</div>'
    +(nx.why?'<div class="gd-why">'+esc(nx.why)+'</div>':'')
    +path
    +'<div class="gd-row"><button class="btn gold gd-go" data-gdgo="1">'+(nx.type==='done'?'Open Learn':'Go')+' &rarr;</button>'
    +(nx.type==='done'?'':'<button class="linkbtn gd-skip" data-gdskip="'+esc(nx.key)+'">Skip this step</button>')+'</div>'
    +(proven?'<div class="gd-note">'+proven+' topic'+(proven>1?'s':'')+' skipped: already proven in your level check.</div>':'')
    +'</div>';
  // the Continue card repeats the next step most of the time: show it only when it points somewhere else
  const rs=$('homeResume'), lastId=S.last&&S.last.id;
  const same=!lastId||(nx.type==='topic'&&nx.t.id===lastId)||S.mastered[lastId];
  if(rs){rs.style.display=same?'none':'';const eb=rs.previousElementSibling;if(eb&&eb.classList.contains('home-eb'))eb.style.display=same?'none':'';}
  document.querySelectorAll('#view-home .door').forEach(d=>{
    const on=d.dataset.v===nx.door;
    d.classList.toggle('gd-next',on);
    const old=d.querySelector('.gd-badge'); if(old) old.remove();
    if(on) d.insertAdjacentHTML('beforeend',gdBadge());
  });
  const dg=document.querySelector('#homeDiag .dg-home'); if(dg) dg.classList.toggle('gd-next',nx.type==='diag');
  gdNav(nx);
}
function gdLearn(){
  const nx=gdNext();
  const lh=$('learnHome'); if(!lh) return;
  if(!$('gdDepth')){
    const sub=lh.querySelector('.sub'), dd=TOPICS.reduce((a,t)=>a+((t.deep||[]).length),0), ex=TOPICS.reduce((a,t)=>a+((t.ex||[]).length),0);
    const sb=typeof SBX_MISSIONS!=='undefined'?Object.keys(SBX_MISSIONS).length:0;
    const el=document.createElement('div'); el.id='gdDepth'; el.className='gd-depth';
    el.innerHTML='<div class="gd-depth-h">Inside the 40 topics</div><div class="gd-depth-g">'
      +[[dd,'deep dives'],[ex,'worked examples'],[sb,'sandbox missions'],[IQ.length,'interview Qs'],[INCIDENTS.length,'war rooms'],[QUIZ.length,'quiz Qs']]
        .map(x=>'<span><b>'+x[0]+'</b>'+x[1]+'</span>').join('')+'</div>'
      +'<div class="gd-depth-f">Each topic is a path of 13 to 20 steps. Follow the glowing <span class="gd-badge">NEXT</span> to walk through all of it.</div>';
    if(sub) sub.after(el); else lh.prepend(el);
  }
  document.querySelectorAll('#stageList .stage').forEach(sec=>{
    const sid=+sec.dataset.stage, st=STAGES.find(s=>s.id===sid);
    const head=sec.querySelector('.st-head'), here=(nx.st&&nx.st.id===sid);
    if(here) sec.classList.add('open');
    sec.classList.toggle('gd-next',here);
    sec.classList.toggle('gd-ok',gdStageDone(st));
    if(here&&head&&!head.querySelector('.gd-badge')) head.querySelector('.st-name').insertAdjacentHTML('beforeend',' '+gdBadge());
  });
  document.querySelectorAll('#stageList .trow[data-topic]').forEach(row=>{
    const t=TOPICS.find(x=>x.id===row.dataset.topic); if(!t) return;
    const info=gdTopic(t), isNext=nx.type==='topic'&&nx.t.id===t.id;
    row.classList.remove('gd-new','gd-part','gd-ok','gd-next');
    row.classList.add(info.st==='new'?'gd-new':(info.st==='part'?'gd-part':'gd-ok'));
    if(isNext) row.classList.add('gd-next');
    const m=row.querySelector('.trow-m');
    if(m) m.innerHTML=t.min+' min &middot; '+gdCountsHtml(t)+(info.st==='part'?'<span class="gd-bar"><i style="width:'+info.pct+'%"></i></span>':'');
    const s=row.querySelector('.trow-s');
    if(s) s.innerHTML=isNext?gdBadge():(info.st==='done'?'&#10003; DONE':(info.st==='proven'?'&#10003; PROVEN':(info.st==='part'?info.n+'/'+info.tot:'NEW')));
    if(s) s.className='trow-s gd-s-'+info.st;
  });
  document.querySelectorAll('#stageList .gate-box').forEach(g=>{
    const sid=+g.closest('.stage').dataset.stage, st=STAGES.find(s=>s.id===sid);
    const q=g.querySelector('[data-qstart]'), w=g.querySelector('[data-inc]');
    if(q){q.classList.toggle('gd-next',nx.type==='gq'&&nx.st.id===sid);q.classList.toggle('gd-ok',!!(S.quiz[sid]&&S.quiz[sid].best>=70));}
    if(w){w.classList.toggle('gd-next',nx.type==='gw'&&nx.st.id===sid);w.classList.toggle('gd-ok',!!(S.inc[st.gateSim]&&S.inc[st.gateSim].best>=70));}
  });
  gdNav(nx);
}
/* inside an open topic: tabs, the exact button, the pager's Next */
function gdTopicView(){
  if(!TP||!$('topicDetail')||$('topicDetail').style.display==='none') return;
  const t=TOPICS.find(x=>x.id===TP.id); if(!t) return;
  const G=gdT(t.id), info=gdTopic(t), nx=gdNext();
  const mine=info.next; // this topic's own next step (null when mastered)
  const box=$('topicDetail');
  // remember opened deep dives / finished examples on the rendered page
  box.querySelectorAll('.deep-item').forEach((d,i)=>{const ok=!!G.o['d'+i];d.classList.toggle('gd-ok',ok);});
  box.querySelectorAll('.ex-item').forEach((e,i)=>{const ok=!!G.o['e'+i];e.classList.toggle('gd-ok',ok);});
  box.querySelectorAll('.prac-item').forEach(p=>{p.classList.toggle('gd-ok',!!p.querySelector('.prac-done'));});
  // tabs: check when every step on that page is done, NEXT on the page holding this topic's next step
  box.querySelectorAll('.tp-tab').forEach((b,i)=>{
    const k=gdPageKey(TP.names[i]), steps=info.P.filter(s=>s.pg===k);
    const ok=S.mastered[t.id]||(steps.length?steps.every(s=>gdStepDone(t,s)):!!G.v[k]);
    b.classList.toggle('gd-ok',ok&&i!==TP.i);
    b.classList.toggle('gd-next',!!mine&&mine.pg===k&&i!==TP.i);
    b.classList.toggle('done',false);
  });
  // the exact target on the current page
  box.querySelectorAll('.gd-target').forEach(e=>e.classList.remove('gd-target'));
  const curKey=gdPageKey(TP.names[TP.i]);
  let tgt=null;
  if(mine&&mine.pg===curKey){
    const pg=TP.pages[TP.i];
    if(mine.kind==='deep'){const it=pg.querySelectorAll('.deep-item')[+mine.k.slice(1)];tgt=it&&(it.querySelector('[data-deepmore]')||it);}
    else if(mine.kind==='ex'){const it=pg.querySelectorAll('.ex-item')[+mine.k.slice(1)];tgt=it&&(it.querySelector('[data-exnext]')||it);}
    else if(mine.kind==='sbx') tgt=pg.querySelector('[data-sbxopen]');
    else if(mine.kind==='exit') tgt=$('exitTicketCard');
    if(tgt) tgt.classList.add('gd-target');
  }
  // the topic map above the tabs: 4 parts, progress, the part holding the next step glows
  let map=box.querySelector('.gd-map');
  if(!map){map=document.createElement('div');map.className='gd-map';const tabs=box.querySelector('.tp-tabs');if(tabs)tabs.before(map);}
  const pageOf=k=>TP.names.findIndex(n=>gdPageKey(n)===k);
  map.innerHTML=GD_MAP.map(g=>{
    const pages=g[2].filter(k=>pageOf(k)>=0); if(!pages.length) return '';
    const steps=info.P.filter(s=>pages.indexOf(s.pg)>=0), n=steps.filter(s=>gdStepDone(t,s)).length;
    const allDone=S.mastered[t.id]||(steps.length&&n===steps.length);
    const open=steps.find(s=>!gdStepDone(t,s)), go=pageOf(open?open.pg:pages[0]);
    const here=pages.indexOf(curKey)>=0, nxt=!!mine&&pages.indexOf(mine.pg)>=0;
    const sub=g[0]==='deep'?((t.deep||[]).length+' dives, '+(t.ex||[]).length+' example'+((t.ex||[]).length===1?'':'s'))
      :g[0]==='prac'?(typeof SBX_MISSIONS!=='undefined'&&SBX_MISSIONS[t.id]?'sandbox + commands':'commands')
      :g[0]==='iv'?((t.iq||[]).length+' Qs + exit ticket'):'3 short pages';
    return '<button class="gd-mapc'+(here?' here':'')+(nxt?' nxt':'')+(allDone?' ok':'')+'" data-gdmap="'+go+'">'
      +'<span class="gd-mapt">'+(allDone?'&#10003; ':'')+g[1]+'</span><span class="gd-maps">'+esc(sub)+'</span>'
      +'<span class="gd-mapb"><i style="width:'+(steps.length?Math.round(100*n/steps.length):0)+'%"></i></span></button>';
  }).join('');
  // the guide strip under the tabs
  let bar=$('gdTopicBar');
  if(!bar){bar=document.createElement('div');bar.id='gdTopicBar';const tabs=box.querySelector('.tp-tabs');if(tabs)tabs.after(bar);else box.prepend(bar);}
  let h;
  if(mine){
    const mi=TP.names.findIndex(n=>gdPageKey(n)===mine.pg), nextPage=mine.kind==='read'&&mi===TP.i+1;
    const where=mine.pg===curKey?(tgt?'Tap the glowing button below.':'Read this page, then tap Next.')
      :(nextPage?'Read this page, then tap Next.':'It is on the '+gdPageLabel(mine.pg)+' page.');
    h='<div class="gd-strip"><div class="gd-strip-t"><span class="gd-badge">NEXT</span> '+esc(nextPage?'Then: '+mine.lbl.charAt(0).toLowerCase()+mine.lbl.slice(1):mine.lbl)
      +'<div class="gd-strip-s">'+where+' &middot; '+info.n+' of '+info.tot+' steps done</div></div>'
      +((mine.pg===curKey&&!tgt)||nextPage?'':'<button class="btn gold sm" data-gdhere="1">Show me</button>')+'</div>';
  }else{
    const tx=gdNextText(nx);
    h='<div class="gd-strip fin"><div class="gd-strip-t">&#10003; Topic mastered'+(nx.type!=='done'?'<div class="gd-strip-s">Next: '+esc(tx.t)+(nx.type==='topic'?' &middot; '+esc(nx.step.lbl):'')+'</div>':'')+'</div>'
      +(nx.type!=='done'?'<button class="btn gold sm" data-gdgo="1">Go &rarr;</button>':'')+'</div>';
  }
  bar.innerHTML=h;
  // pager: Next follows the guide. It points at this page's open item, jumps to the page holding the
  // next step, or (with nothing open) simply moves on; on the last page it becomes "Next step".
  const nav=box.querySelector('.tp-nav');
  if(nav){
    const nb=nav.querySelector('.tp-next');
    delete nb.dataset.gdgo; delete nb.dataset.gdhere; delete nb.dataset.gdjump; nb.dataset.tpage='next';
    const mi=mine?pageOf(mine.pg):-1, short=mine?mine.lbl.split(':')[0]:'';
    const last=TP.i===TP.pages.length-1;
    /* Next steers to a step once; tapping Next again on the same step moves on, so nothing can trap her */
    const nudged=!!mine&&!!(TP.gdNudged&&TP.gdNudged[mine.k]);
    if(mine&&mi===TP.i&&tgt&&!nudged){
      nb.disabled=false; delete nb.dataset.tpage; nb.dataset.gdhere='1';
      const what=mine.kind==='exit'?'pass the exit ticket':(mine.kind==='deep'?'open ':'')+short.charAt(0).toLowerCase()+short.slice(1);
      nb.innerHTML=esc('Next: '+what)+' &darr;';
      nb.classList.add('gd-glow');
    }else if(mine&&mi>=0&&mi!==TP.i&&mi!==TP.i+1&&!nudged){
      nb.disabled=false; delete nb.dataset.tpage; nb.dataset.gdjump=String(mi);
      nb.innerHTML=esc((mi<TP.i?'Back to: ':'Next: ')+short)+(mi<TP.i?' &larr;':' &rarr;');
      nb.classList.add('gd-glow');
    }else if(last&&(!mine||S.mastered[t.id])&&nx.type!=='done'){
      nb.disabled=false; nb.dataset.gdgo='1'; delete nb.dataset.tpage; nb.innerHTML='Next step &rarr;'; nb.classList.add('gd-glow');
    }else{
      if(last){nb.disabled=true;nb.textContent='Last section';}
      else{nb.disabled=false;nb.innerHTML='Next: '+esc(TP.names[TP.i+1])+' &rarr;';}
      nb.classList.toggle('gd-glow',!!mine&&mi===TP.i+1);
    }
  }
  gdNav(nx);
}
function gdQuiz(){
  const nx=gdNext();
  document.querySelectorAll('#quizGrid .scard').forEach(c=>{
    const m=c.dataset.qstart, on=(nx.type==='gq'&&m===String(nx.st.id))||(nx.type==='mock'&&m==='mock');
    c.classList.toggle('gd-next',on);
    const ok=m==='mock'?(S.mock.best||0)>=70:!!(S.quiz[m]&&S.quiz[m].best>=70);
    c.classList.toggle('gd-ok',ok&&!on);
    if(on&&!c.querySelector('.gd-badge')) c.insertAdjacentHTML('beforeend',gdBadge());
  });
  const dg=document.querySelector('#quizDiag .dg-home'); if(dg) dg.classList.toggle('gd-next',nx.type==='diag');
  gdNav(nx);
}
function gdSims(){
  const nx=gdNext();
  document.querySelectorAll('#simsHubGrid .scard').forEach(c=>c.classList.toggle('gd-next',nx.type==='gw'&&c.dataset.simcat==='inc'));
  document.querySelectorAll('#simsSubList [data-inc]').forEach(b=>{
    const r=S.inc[b.dataset.inc];
    b.classList.toggle('gd-next',nx.type==='gw'&&b.dataset.inc===nx.st.gateSim);
    b.classList.toggle('gd-ok',!!(r&&r.best>=70));
  });
  document.querySelectorAll('#simsSubList [data-lab]').forEach(b=>b.classList.toggle('gd-ok',!!S.labs[b.dataset.lab]));
  gdNav(nx);
}
function gdDiag(){
  const nx=gdNext();
  if(nx.type!=='diag') return;
  const b=document.querySelector('#dgHome [data-dgstart]');
  if(b) b.classList.add('gd-next');
}

/* ---------- wrap the app's screen renderers ---------- */
(function(){
  const after=(fn,post)=>function(){const r=fn.apply(this,arguments);try{post.apply(this,arguments);}catch(e){console.error('guide',e);}return r;};
  renderHome=after(renderHome,gdHome);
  renderLearnHome=after(renderLearnHome,gdLearn);
  renderQuizHome=after(renderQuizHome,gdQuiz);
  renderSimsHome=after(renderSimsHome,gdSims);
  showSimList=after(showSimList,gdSims);
  if(typeof renderDiagHome==='function') renderDiagHome=after(renderDiagHome,gdDiag);
  openTopic=after(openTopic,function(){const b=$('gdTopicBar');if(b&&!$('topicDetail').contains(b))b.remove();gdTopicView();});
  showTopicPage=after(showTopicPage,function(){
    if(!TP) return;
    const k=gdPageKey(TP.names[TP.i]); if(k){const G=gdT(TP.id); if(!G.v[k]){G.v[k]=1;save();}}
    gdTopicView();
  });
  updateAppBar=after(updateAppBar,function(){gdNav(gdNext());});
})();
/* the app may already have drawn its first screen before this file ran */
function gdRefresh(){
  try{
    const on=document.querySelector('.view.on'); if(!on) return;
    const v=on.id.replace('view-','');
    if(v==='home') gdHome();
    else if(v==='learn'){
      if($('topicDetail').style.display!=='none'){
        if(TP){const k=gdPageKey(TP.names[TP.i]); if(k){const G=gdT(TP.id); if(!G.v[k]){G.v[k]=1;save();}}}
        gdTopicView();
      }else gdLearn();
    }
    else if(v==='quiz') gdQuiz();
    else if(v==='sims') gdSims();
    else if(v==='diag') gdDiag();
    gdNav(gdNext());
  }catch(e){console.error('guide',e);}
}
if(typeof document!=='undefined'){gdRefresh();setTimeout(gdRefresh,0);}

function gdNudge(){
  const t=TP&&TOPICS.find(x=>x.id===TP.id); if(!t) return;
  const s=gdTopic(t).next; if(!s) return;
  if(!TP.gdNudged) TP.gdNudged={};
  TP.gdNudged[s.k]=1;
  setTimeout(gdTopicView,0);
}
/* ---------- events ---------- */
if(typeof document!=='undefined'){
/* capture phase: runs before app.js removes or rewrites the tapped button */
document.addEventListener('click',ev=>{
  const b=ev.target.closest('button'); if(!b) return;
  /* the pager's Next is redrawn by the app before the bubble handler below runs: keep what it said when tapped */
  if(b.classList.contains('tp-next')) b._gdWas=Object.assign({},b.dataset);
  if(!TP) return;
  const G=gdT(TP.id);
  if(b.dataset.deepmore){
    const it=b.closest('.deep-item'), all=Array.from($('topicDetail').querySelectorAll('.deep-item'));
    const i=all.indexOf(it); if(i>=0&&!G.o['d'+i]){G.o['d'+i]=1;save();}
    setTimeout(gdTopicView,0);
  }
  if(b.dataset.exnext){
    const it=b.closest('.ex-item'), all=Array.from($('topicDetail').querySelectorAll('.ex-item')), i=all.indexOf(it);
    setTimeout(()=>{if(i>=0&&it.querySelector('.ex-end.shown')&&!G.o['e'+i]){G.o['e'+i]=1;save();}gdTopicView();},0);
  }
  if(b.dataset.exopt!==undefined){
    const tid=TP.id;
    setTimeout(()=>{
      if(!S.mastered[tid]){
        const m=$('exitTicketMsg');
        if(m&&!m.querySelector('[data-gdretry]')) m.insertAdjacentHTML('beforeend','<button class="btn gold sm" style="margin-top:8px" data-gdretry="'+tid+'">Try another question</button>');
      }
      gdTopicView();
    },0);
  }
},true);
document.addEventListener('click',ev=>{
  const b=ev.target.closest('button'); if(!b) return;
  const d=b._gdWas||b.dataset; b._gdWas=null;
  if(d.gdgo){gdGo();return;}
  if(d.gdmap!==undefined||d.gdjump!==undefined){
    if(!TP) return;
    const i=+(d.gdmap!==undefined?d.gdmap:d.gdjump);
    if(d.gdjump!==undefined) gdNudge();
    if(i>=0&&i!==TP.i) showTopicPage(i);
    if(d.gdjump!==undefined) setTimeout(()=>gdFlash(document.querySelector('#topicDetail .gd-target')||document.querySelector('#topicDetail .tp-cur .tp-title')),60);
    return;
  }
  if(d.gdhere){
    if(b.classList.contains('tp-next')) gdNudge();
    const t=TP&&TOPICS.find(x=>x.id===TP.id); if(!t) return;
    const s=gdTopic(t).next; if(!s) return;
    const i=TP.names.findIndex(n=>gdPageKey(n)===s.pg);
    if(i>=0&&i!==TP.i) showTopicPage(i);
    setTimeout(()=>gdFlash(document.querySelector('#topicDetail .gd-target')||document.querySelector('#topicDetail .tp-cur .tp-title')),60);
    return;
  }
  if(d.gdskip){
    if(b.dataset.armed!=='1'){b.dataset.armed='1';b.textContent='Tap again to skip';return;}
    gdSkips()[d.gdskip]=1; save(); renderHome(); return;
  }
  if(d.gdretry){
    const id=d.gdretry, pg=TP?TP.i:0;
    openTopic(id); if(TP&&pg) showTopicPage(pg);
    setTimeout(()=>gdFlash($('exitTicketCard')),60);
    return;
  }
});
}
