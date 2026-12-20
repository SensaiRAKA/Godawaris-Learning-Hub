/* Question bank: one dense scroll per stage (questions, commands, troubleshooting), with search and a self-test mode.
   Reads IQ, TOPICS (incl. merged DEEP fields) and INCIDENTS; adds no data of its own. Loads before app.js (like diag.js); functions run only after app.js has loaded. */
'use strict';
let BK={st:5,q:'',hide:false};

function bankShort(t){return t.t.split(/[:(]/)[0].trim();}
function bankCmds(st){
  const seen=new Set(), out=[];
  const push=(tid,c,d,src)=>{
    const k=(c||'').trim(); if(!k||seen.has(k))return; seen.add(k);
    out.push({tid,c:k,d:d||'',src});
  };
  TOPICS.filter(t=>t.st===st).forEach(t=>{
    (t.cmds||[]).forEach(x=>push(t.id,x.c,(x.d||'')+(x.when?' When: '+x.when:''),'topic'));
    IQ.filter(q=>q.topic===t.id&&q.cmd).forEach(q=>push(t.id,q.cmd,q.q,'iq'));
    (t.deep||[]).forEach(b=>{if(b.code)push(t.id,b.code,b.h,'deep');});
    (t.ex||[]).forEach(e=>(e.steps||[]).forEach(s=>{if(s.code)push(t.id,s.code,e.t+': '+s.s,'ex');}));
  });
  return out;
}
function bankScen(st){
  const out=[];
  TOPICS.filter(t=>t.st===st).forEach(t=>(t.wrong||[]).forEach(w=>out.push({tid:t.id,sym:w.sym,causes:w.causes||[],first:w.first||'',fix:w.fix||''})));
  return out;
}
function bankMatch(txt){
  if(!BK.q)return true;
  const s=txt.toLowerCase();
  return BK.q.toLowerCase().split(/\s+/).filter(Boolean).every(w=>s.indexOf(w)>=0);
}
function bankRefs(q){
  const a=(q.ref||[]).map(r=>'<a href="'+esc(r.u)+'" target="_blank" rel="noopener">'+esc(r.t)+'</a>');
  (q.src||[]).forEach(x=>a.push('<a href="'+esc(x.u||'')+'" target="_blank" rel="noopener">SAP KBA '+esc(x.n)+'</a>'));
  return a.length?'<div class="bk-ref">Source: '+a.join(' | ')+'</div>':'';
}
function openBank(st){
  BK.st=st;
  gotoView('bank');
  renderBank();
  setRoute('/bank/'+st);
}
function renderBank(){
  const st=BK.st, stage=STAGES.find(s=>s.id===st);
  const topics=TOPICS.filter(t=>t.st===st);
  const qs=IQ.filter(q=>q.st===st);
  const cmds=bankCmds(st), scen=bankScen(st), incs=INCIDENTS.filter(i=>i.st===st);
  let n=0, html='';
  // Questions, grouped by topic
  let qHtml='';
  topics.forEach(t=>{
    const list=qs.filter(q=>q.topic===t.id).sort((a,b)=>(a.lvl-b.lvl)||((a.kind==='real')-(b.kind==='real')));
    const rows=list.filter(q=>bankMatch(q.q+' '+q.ans+' '+(q.cmd||'')+' '+(q.trap||''))).map(q=>{
      n++;
      const fol=(q.follow||[]).map(f=>'<p class="bk-fq"><b>Follow-up:</b> '+esc(f.q)+'</p><p class="bk-fa">'+esc(f.ans)+'</p>').join('');
      const body='<p class="bk-a">'+esc(q.ans)+'</p>'
        +(q.cmd?'<pre class="bk-code">'+esc(q.cmd)+'</pre>':'')
        +(q.trap?'<p class="bk-trap"><b>Trap:</b> '+esc(q.trap)+'</p>':'')
        +(fol?'<details class="bk-fol"><summary>Follow-ups ('+q.follow.length+')</summary>'+fol+'</details>':'')
        +bankRefs(q);
      return '<article class="bk-q" id="bk-'+q.id+'"><div class="bk-qh"><span class="bk-n">Q'+n+'</span>'
        +'<span class="pill">L'+q.lvl+'</span>'+(q.kind==='real'?'<span class="pill real">REAL ISSUE</span>':'')+(q.ref?'<span class="pill cfg">NEW</span>':'')
        +'<button class="bk-drill" data-bkdrill="'+q.id+'">Drill</button></div>'
        +'<h4>'+esc(q.q)+'</h4>'
        +(BK.hide?'<details class="bk-hid"><summary>Show answer</summary>'+body+'</details>':body)
        +'</article>';
    }).join('');
    if(rows) qHtml+='<h3 class="bk-topic">'+esc(bankShort(t))+'</h3>'+rows;
  });
  const qCount=n;
  // Commands
  let c=0;
  const cHtml=cmds.filter(x=>bankMatch(x.c+' '+x.d)).map(x=>{c++;
    return '<div class="bk-cmd"><div class="bk-qh"><span class="bk-n">C'+c+'</span><span class="pill">'+esc(bankShort(TOPICS.find(t=>t.id===x.tid)))+'</span></div>'
      +'<pre class="bk-code">'+esc(x.c)+'</pre>'+(x.d?'<p class="bk-d">'+esc(x.d)+'</p>':'')+'</div>';}).join('');
  // Troubleshooting
  let s=0;
  const sHtml=scen.filter(x=>bankMatch(x.sym+' '+x.causes.join(' ')+' '+x.fix)).map(x=>{s++;
    const body='<p><b>Likely causes:</b> '+esc(x.causes.join('; '))+'</p><p><b>First check:</b> '+esc(x.first)+'</p><p><b>Fix:</b> '+esc(x.fix)+'</p>';
    return '<div class="bk-sc"><div class="bk-qh"><span class="bk-n">S'+s+'</span></div><h4>'+esc(x.sym)+'</h4>'
      +(BK.hide?'<details class="bk-hid"><summary>Show diagnosis</summary>'+body+'</details>':body)+'</div>';}).join('')
    +incs.filter(i=>bankMatch(i.t+' '+i.intro)).map(i=>{s++;
      return '<div class="bk-sc"><div class="bk-qh"><span class="bk-n">S'+s+'</span><span class="pill">WAR ROOM</span></div><h4>'+esc(i.t)+'</h4><p>'+esc(i.intro)+'</p>'
        +'<button class="btn ghost" data-bkinc="'+i.id+'">Play this incident</button></div>';}).join('');
  html='<div class="card bk-head"><div class="eyebrow">Stage '+st+' question bank</div><h2>'+esc(stage?stage.name:'')+'</h2>'
    +'<p class="sub">Everything for this stage in one scroll: '+qCount+' questions, '+c+' commands, '+s+' troubleshooting scenarios.</p>'
    +'<div class="bk-stages">'+STAGES.map(x=>'<button class="bk-st'+(x.id===st?' on':'')+'" data-bkst="'+x.id+'">S'+x.id+'</button>').join('')+'</div>'
    +'<input id="bkSearch" type="search" placeholder="Search this stage, e.g. takeover, port, angi" value="'+esc(BK.q)+'">'
    +'<label class="bk-tog"><input type="checkbox" id="bkHide"'+(BK.hide?' checked':'')+'> Self-test: hide answers</label>'
    +'<div class="bk-jump"><a href="#" data-bkjump="bkQ">Questions</a><a href="#" data-bkjump="bkC">Commands</a><a href="#" data-bkjump="bkS">Troubleshooting</a></div></div>'
    +'<section id="bkQ"><h2 class="bk-sec">Questions and answers</h2>'+(qHtml||'<p class="meta-txt">No question matches.</p>')+'</section>'
    +'<section id="bkC"><h2 class="bk-sec">Commands and SQL</h2>'+(cHtml||'<p class="meta-txt">No command matches.</p>')+'</section>'
    +'<section id="bkS"><h2 class="bk-sec">Troubleshooting scenarios</h2>'+(sHtml||'<p class="meta-txt">No scenario matches.</p>')+'</section>';
  $('bankBody').innerHTML=html;
}
function renderBankEntry(){
  const el=$('ivBankEntry'); if(!el)return;
  el.innerHTML='<div class="eyebrow">Read mode</div><h3 style="margin:2px 0 4px">Question bank</h3>'
    +'<p class="meta-txt">Every question, answer, command and failure scenario for a stage in one scroll. Search it, or hide the answers to test yourself.</p>'
    +'<div class="bk-stages">'+STAGES.map(x=>{const k=IQ.filter(q=>q.st===x.id).length;return '<button class="bk-st" data-bkst="'+x.id+'">S'+x.id+'<small>'+k+' Qs</small></button>';}).join('')+'</div>';
}
if(typeof document!=='undefined'){
document.addEventListener('click',ev=>{
  const t=ev.target.closest('[data-bkst],[data-bkdrill],[data-bkjump],[data-bkinc]');
  if(!t)return;
  if(t.dataset.bkst){ev.preventDefault();BK.q='';openBank(+t.dataset.bkst);return;}
  if(t.dataset.bkdrill){ev.preventDefault();startInterview(null,t.dataset.bkdrill);return;}
  if(t.dataset.bkinc){ev.preventDefault();startIncident(t.dataset.bkinc);return;}
  if(t.dataset.bkjump){ev.preventDefault();const s=$(t.dataset.bkjump);if(s)window.scrollTo(0,s.getBoundingClientRect().top+window.scrollY-(parseInt(getComputedStyle(document.documentElement).getPropertyValue('--hdr-h'))||60)-8);}
});
document.addEventListener('input',ev=>{
  if(ev.target.id!=='bkSearch')return;
  BK.q=ev.target.value; const pos=ev.target.selectionStart;
  renderBank();
  const i=$('bkSearch'); if(i){i.focus();try{i.setSelectionRange(pos,pos);}catch(e){}}
});
document.addEventListener('change',ev=>{
  if(ev.target.id!=='bkHide')return;
  BK.hide=ev.target.checked; renderBank();
});
}
