/* ==========================================================================
   HANA SANDBOX: a real SQL engine (SQLite via sql.js, lazy-loaded) seeded per
   mission with simulated HANA views, a HANA dialect shim, mission-defined admin
   statements and Linux shell commands, cockpit tiles and self-checking steps.
   Mission data lives in js/data/sbx/*.js (SBX_MISSIONS).
   ========================================================================== */
let SBX=null, SBX_ENGINE=null, SBX_LOADING=null;
const SBX_SQL_START=/^(SELECT|WITH|ALTER|MERGE|UNLOAD|LOAD|CREATE|DROP|GRANT|REVOKE|BACKUP|RECOVER|CALL|INSERT|UPDATE|DELETE|UPSERT|REPLACE|SET|EXPLAIN|TRUNCATE|IMPORT|EXPORT|RENAME|COMMIT|ROLLBACK|CONNECT)\b/i;
const SBX_TOOLS=/^(sapcontrol|HDB|hdbnsutil|hdbcons|hdbbackupcheck|hdbbackupdiag|hdbuserstore|hdbsql|hdblcm|hdbsr_check_log_retention|saptune|sapconf|cat|grep|ls|df|du|free|top|ps|cdtrace|cdhdb|cdglo|cdexe|cd|crm|crm_mon|SAPHanaSR-showAttr|SAPHanaSR-ShowAttr|numactl|lscpu|sysctl|tail|less|python|btc-cli|cf|ssh|systemctl|xfs_info|mount|lsblk|uptime|hdbalm|sapgenpse|sapcar|hdbtablecheck|hdbcli|su|sudo|whoami|exit|hostname)$/;

function sbxLoadEngine(){
  if(SBX_ENGINE) return Promise.resolve(SBX_ENGINE);
  if(SBX_LOADING) return SBX_LOADING;
  SBX_LOADING=new Promise((res,rej)=>{
    const s=document.createElement('script');
    s.src='js/vendor/sql-wasm-inline.js';
    s.onload=()=>{window.initSqlJs().then(SQL=>{SBX_ENGINE=SQL;res(SQL);}).catch(rej);};
    s.onerror=()=>rej(new Error('Could not load the SQL engine file.'));
    document.head.appendChild(s);
  });
  SBX_LOADING.catch(()=>{SBX_LOADING=null;});
  return SBX_LOADING;
}

/* view names may carry a schema (_SYS_STATISTICS.X); SQLite gets a flat name */
function sbxFlat(name){return name.replace(/\./g,'__');}
function sbxCols(v){return Array.isArray(v.cols)?v.cols:v.cols.split(/\s*,\s*/);}
function sbxSeed(SQL,m){
  const db=new SQL.Database();
  /* HANA string functions that SQLite lacks */
  db.create_function('LEFT',(v,n)=>v===null||v===undefined?null:String(v).slice(0,Math.max(0,n)));
  db.create_function('RIGHT',(v,n)=>v===null||v===undefined?null:(n>0?String(v).slice(-n):''));
  db.create_function('LOCATE',(h,n)=>h===null||n===null?null:String(h).indexOf(String(n))+1);
  const views=Object.assign({DUMMY:{cols:'DUMMY TEXT',rows:[['X']]}},m.views);
  Object.keys(views).forEach(n=>{
    const v=views[n], cols=sbxCols(v);
    db.run('CREATE TABLE '+sbxFlat(n)+' ('+cols.join(', ')+')');
    if(v.rows&&v.rows.length){
      const st=db.prepare('INSERT INTO '+sbxFlat(n)+' VALUES ('+cols.map(()=>'?').join(',')+')');
      v.rows.forEach(r=>st.run(r)); st.free();
    }
  });
  return db;
}
function sbxQ(db,sql,params){const r=db.exec(sql,params||[]);return r.length?r[0].values:[];}

/* ---------- HANA dialect shim ---------- */
function sbxErr(code,msg){const e=new Error(msg);e.hana=code;return e;}
function sbxIdent(s){s=s.trim();return s.charAt(0)==='"'?s.slice(1,-1):s.toUpperCase();}
function sbxViews(){return Object.assign({DUMMY:{cols:'DUMMY TEXT'}},SBX.m.views);}
function sbxPrepSelect(sql){
  const notes=[], views=sbxViews();
  let s=sql.replace(/--[^\n]*/g,' ').replace(/\/\*[\s\S]*?\*\//g,' ').trim().replace(/;\s*$/,'').trim();
  if(/;/.test(s.replace(/'[^']*'/g,''))) throw sbxErr(257,'sql syntax error: run one statement at a time in this sandbox');
  const sq=s.match(/\b(strftime|datetime|julianday|typeof|printf|group_concat|sqlite_\w+)\s*\(/i);
  if(sq) throw sbxErr(328,'invalid name of function or procedure: '+sq[1].toUpperCase()+' (that is a SQLite function; HANA uses TO_VARCHAR, ADD_DAYS, SECONDS_BETWEEN or STRING_AGG)');
  if(/==/.test(s.replace(/'[^']*'/g,''))) throw sbxErr(257,'sql syntax error: incorrect syntax near "=="');
  s=s.replace(/("SYS"|\bSYS)\s*\.\s*(?=["A-Za-z_])/gi,'').replace(/("PUBLIC"|\bPUBLIC)\s*\.\s*(?=["A-Za-z_])/gi,'');
  const top=s.match(/^\s*SELECT\s+(DISTINCT\s+)?TOP\s+(\d+)\s+/i);
  if(top){
    s=s.replace(/^\s*SELECT\s+(DISTINCT\s+)?TOP\s+\d+\s+/i,'SELECT '+(top[1]||''));
    if(!/\bLIMIT\s+\d+/i.test(s)) s+=' LIMIT '+top[2];
  }
  s=s.replace(/'[^']*'|\/\s*(\d+)(?![\d.])|(\d+)(?![\d.])\s*\//g,(mm,a,b)=>mm.charAt(0)==="'"?mm:(a!==undefined?'/ '+a+'.0':b+'.0 /'));
  /* table names must exist; schema-qualified views map to flat names */
  const tre=/\b(FROM|JOIN)\s+("[^"]+"|[A-Za-z_][A-Za-z0-9_]*)(\s*\.\s*("[^"]+"|[A-Za-z_][A-Za-z0-9_]*))?/gi;
  let out='', last=0, m; const used=[];
  while((m=tre.exec(s))){
    const sch=m[4]?sbxIdent(m[2]):null, name=sbxIdent(m[4]||m[2]);
    const full=sch?sch+'.'+name:name;
    let key=null;
    if(views[full]) key=full; else if(!sch&&views[name]) key=name;
    if(!key) throw sbxErr(259,'invalid table name: Could not find table/view '+name+(sch?' in schema '+sch:'')+(/^(M_|_SYS)/.test(full)?' (this sandbox only simulates the views this mission needs; tap a view chip to see them)':''));
    used.push(key);
    out+=s.slice(last,m.index)+m[1]+' '+sbxFlat(key); last=m.index+m[0].length;
  }
  s=out+s.slice(last);
  /* double quotes are identifiers in HANA, never strings */
  const known=new Set();
  Object.keys(views).forEach(t=>{known.add(sbxFlat(t));t.split('.').forEach(x=>known.add(x));sbxCols(views[t]).forEach(c=>known.add(c.split(' ')[0]));});
  const stripped=s.replace(/'[^']*'/g,"''");
  (stripped.match(/\bAS\s+"[^"]*"/gi)||[]).forEach(a=>known.add(a.replace(/^AS\s+"|"$/gi,'')));
  const re=/(\bAS\s+)?"([^"]*)"/gi;
  while((m=re.exec(stripped))){
    if(m[1]) continue;
    if(!known.has(m[2])) throw sbxErr(260,'invalid column name: '+m[2]+(m[2].toUpperCase()!==m[2]?' (quoted names are case sensitive; did you mean '+m[2].toUpperCase()+'?)':''));
  }
  return {sql:s,notes,used};
}

/* ---------- mission context passed to handlers ---------- */
function sbxCtx(){
  const st=SBX;
  return {
    q:(sql,p)=>sbxQ(st.db,sql,p),
    one:(sql,p)=>{const r=sbxQ(st.db,sql,p);return r.length?r[0][0]:null;},
    run:(sql,p)=>st.db.run(sql,p||[]),
    ev:name=>{if(st.events.indexOf(name)<0)st.events.push(name);},
    has:name=>st.events.indexOf(name)>=0,
    st:st.mem,
    last:st.lastUsed||[],
    err:(code,msg)=>sbxErr(code,msg),
    now:()=>SBXT(-(st.clock++)),
    later:(ms,fn)=>{const id=st.id,tok=st.tok;st.timers.push(setTimeout(()=>{if(!SBX||SBX.id!==id||SBX.tok!==tok)return;const r=fn(sbxCtx());if(r)SBX.toast=r;if(SBX.m.after)SBX.m.after(sbxCtx());sbxCheck();sbxRender();},ms));}
  };
}
function sbxTable(ref){
  const p=(ref.match(/("[^"]+"|[A-Za-z_][A-Za-z0-9_$#]*)/g)||[]).map(sbxIdent);
  return p.length>1?{schema:p[0],table:p[1]}:{schema:null,table:p[0]};
}

/* ---------- running statements ---------- */
function sbxRunMission(list,s,x){
  for(const h of (list||[])){
    const mm=s.match(h.re);
    if(mm){
      let r=h.run?h.run(x,mm):{msg:'Statement executed.'};
      if(r===null) continue;
      if(r instanceof Error) throw r;
      if(typeof r==='string') r={msg:r};
      if(r&&r.err) throw r.err instanceof Error?r.err:sbxErr(r.err[0]===null?undefined:r.err[0],r.err[1]);
      if(h.ev) x.ev(h.ev);
      return r||{msg:'Statement executed.'};
    }
  }
  return null;
}
function sbxRun(text){
  const st=SBX; if(!st||!st.db) return;
  const stmt=(text||'').trim(); if(!stmt) return;
  st.hist=[stmt].concat(st.hist.filter(h=>h!==stmt)).slice(0,8);
  st.res=null; st.toast='';
  st.lastUsed=[];
  const t0=performance.now(), x=sbxCtx();
  const clean=stmt.replace(/^\s*--[^\n]*\n/gm,'').trim();
  const s=clean.replace(/;\s*$/,'').trim();
  try{
    if(!SBX_SQL_START.test(s)){
      /* Linux shell */
      const r=sbxRunMission(st.m.sh,s,x);
      if(r) st.res={shell:s,prompt:st.mem.prompt||st.m.prompt,out:r.out!==undefined?r.out:r.msg,bad:!!r.bad};
      else{
        const w=s.split(/\s+/)[0];
        st.res={shell:s,prompt:st.mem.prompt||st.m.prompt,out:SBX_TOOLS.test(w)?'(Real command, but this mission does not simulate it. Try the commands in the snippets.)':'-bash: '+w+': command not found',bad:true,info:SBX_TOOLS.test(w)};
      }
    }else{
      const r=sbxRunMission(st.m.cmds,s,x);
      if(r) st.res=r.cols?{cols:r.cols,rows:r.rows,notes:r.notes||[]}:{msg:r.msg,info:r.info};
      else if(/^(SELECT|WITH)\b/i.test(s)){
        const p=sbxPrepSelect(s);
        let r2;
        try{r2=st.db.exec(p.sql);}
        catch(e){
          const msg=String(e.message||e); let mm;
          if((mm=msg.match(/no such column: (\S+)/))) throw sbxErr(260,'invalid column name: '+mm[1].toUpperCase());
          if((mm=msg.match(/no such table: (\S+)/))) throw sbxErr(259,'invalid table name: '+mm[1]);
          if((mm=msg.match(/no such function: (\S+)/))) throw sbxErr(328,'invalid name of function or procedure: '+mm[1].toUpperCase());
          if((mm=msg.match(/ambiguous column name: (\S+)/))) throw sbxErr(268,'column ambiguously defined: '+mm[1].toUpperCase());
          throw sbxErr(257,'sql syntax error: '+msg.replace(/^.*?: /,''));
        }
        p.used.forEach(v=>{st.seen[v]=true;x.ev('q:'+v);});
        st.lastUsed=p.used;
        st.res={cols:r2.length?r2[0].columns:[],rows:r2.length?r2[0].values:[],notes:p.notes};
      }
      else if(/^(INSERT|UPDATE|DELETE|UPSERT|REPLACE)\b/i.test(s)&&/\b(M_[A-Z_]+|_SYS_[A-Z_]+|TABLES|USERS|ROLES)\b/i.test(s)) throw sbxErr(7,'feature not supported: cannot modify a system view');
      else st.res={msg:'Valid-looking statement, but this mission does not simulate it. Tap a snippet to see what it does simulate.',info:true};
    }
  }catch(e){
    st.res={err:e};
  }
  if(st.m.after) st.m.after(sbxCtx());
  st.ms=Math.max(1,Math.round(performance.now()-t0));
  st.lastAns=null;
  sbxCheck(); sbxRender();
  const con=document.querySelector('.sbx-console'); if(con){const y=con.getBoundingClientRect().top+window.scrollY-($('appHdr')?$('appHdr').offsetHeight:0)-6;window.scrollTo(0,y);}
}

/* ---------- mission progress ---------- */
function sbxNeedMet(need){return SBX.events.indexOf(need)>=0;}
function sbxStepDone(step){
  if(!sbxNeedMet(step.need)) return false;
  return !step.ask||SBX.ans[step.id]===true;
}
function sbxCheck(){
  const st=SBX; if(!st)return;
  const prog=S.sbx[st.id]||(S.sbx[st.id]={done:{}});
  let fresh=0;
  st.m.steps.forEach(s=>{if(!prog.done[s.id]&&sbxStepDone(s)){prog.done[s.id]=true;fresh++;}});
  if(fresh){
    const all=st.m.steps.every(s=>prog.done[s.id]);
    if(all&&!prog.complete){prog.complete=true;addXP(40,'Sandbox mission complete');}
    save();
  }
}

/* ---------- cockpit + UI ---------- */
function sbxFmt(v,col){
  if(v===null||v===undefined) return '<span class="sbx-null">?</span>';
  if(typeof v==='number'){
    const isInt=Math.abs(v-Math.round(v))<1e-9;
    const shown=isInt?String(Math.round(v)):String(+v.toFixed(4));
    const sizeCol=/SIZE|MEMORY|LIMIT|BYTES/.test(col||'')&&!/_MB$|_GB$|PCT|COUNT/.test(col||'');
    const hint=sizeCol&&Math.abs(v)>=1048576?'<span class="sbx-hint">'+(v/SBX_G>=1?(v/SBX_G).toFixed(1)+' GB':(v/1048576).toFixed(0)+' MB')+'</span>':'';
    return esc(shown)+hint;
  }
  return esc(String(v));
}
function sbxCockpit(){
  const tiles=SBX.m.tiles||[]; if(!tiles.length) return '';
  const x=sbxCtx();
  return '<div class="sbx-cockpit">'+tiles.map(t=>{
    let r;
    try{r=t.f(x);}catch(e){r={v:'?',lvl:'warn'};}
    const lvl=r.lvl||'ok';
    return '<div class="sbx-tile'+(t.wide||r.pct!==undefined?' wide':'')+'"><div class="sbx-tk">'+esc(t.k)+'</div><div class="sbx-tv '+lvl+'">'+esc(String(r.v))+'</div>'
      +(r.pct!==undefined?'<div class="sbx-bar"><i style="width:'+Math.max(2,Math.min(100,r.pct))+'%" class="'+lvl+'"></i></div>':'')
      +(r.s?'<div class="sbx-ts">'+esc(r.s)+'</div>':'')+'</div>';
  }).join('')+'</div>';
}
function sbxOrder(i,n){
  if(!SBX.ord) SBX.ord={};
  if(!SBX.ord[i]) SBX.ord[i]=shuffle(Array.from({length:n},(_,k)=>k));
  return SBX.ord[i];
}
function sbxRender(){
  const st=SBX, el=$('labDetail'); if(!st||!el||!st.db) return;
  const prog=S.sbx[st.id]||{done:{}};
  const cur=st.m.steps.findIndex(s=>!prog.done[s.id]);
  const allDone=cur<0;
  let lastDone=-1; st.m.steps.forEach((s,i)=>{if(prog.done[s.id]&&s.ask&&st.lastAns===s.id) lastDone=i;});
  const stepsHtml=st.m.steps.map((s,i)=>{
    const done=!!prog.done[s.id], on=(i===cur);
    const why=(done&&s.ask&&i===lastDone)?'<div class="sbx-why">'+esc(s.ask.x)+'</div>':'';
    return '<li class="sbx-step'+(done?' done':'')+(on?' on':'')+'"><span class="sbx-dot">'+(done?'OK':(i+1))+'</span><div class="sbx-stxt">'+esc(s.do)+why+'</div></li>';
  }).join('');
  let curHtml='', askHtml='';
  if(!allDone){
    const s=st.m.steps[cur];
    curHtml='<div class="sbx-cur"><div class="sbx-curk">Step '+(cur+1)+' of '+st.m.steps.length+'</div><div>'+esc(s.do)+'</div>'
      +'<button class="linkbtn sbx-hintbtn" data-sbxhint="'+cur+'">'+(st.hintOpen===cur?'Hide hint':'Show hint')+'</button>'
      +'<div class="sbx-hinttxt'+(st.hintOpen===cur?' shown':'')+'">'+esc(s.hint)+'</div></div>';
    if(s.ask&&sbxNeedMet(s.need)){
      const a=st.ans[s.id];
      askHtml='<div class="sbx-ask"><div class="eyebrow">Step '+(cur+1)+' check</div><div class="sbx-askq">'+esc(s.ask.q)+'</div>'
        +sbxOrder(cur,s.ask.o.length).map(k=>'<button class="opt'+(a===k+'w'?' wrong':'')+'" data-sbxans="'+cur+':'+k+'">'+esc(s.ask.o[k])+'</button>').join('')
        +(a&&a!==true?'<div class="meta-txt">Not that one. Look at the result again.</div>':'')+'</div>';
    }
  }else{
    curHtml='<div class="sbx-cur done"><div class="sbx-curk">Mission complete</div><div>Keep exploring: every query still works. Reset to replay.</div></div>';
  }
  if(st.lastAns&&lastDone>=0&&!askHtml) askHtml='<div class="sbx-why">'+esc(st.m.steps[lastDone].ask.x)+'</div>';
  let res='';
  const r=st.res;
  if(r){
    if(r.err){
      res='<div class="sbx-err">'+(r.err.hana!==undefined?'SAP DBTech JDBC: ['+r.err.hana+']: ':'')+esc(r.err.message)+'</div>';
    }else if(r.shell!==undefined){
      res='<div class="sbx-term'+(r.info?' info':r.bad?' bad':'')+'"><div class="sbx-prompt">'+esc(r.prompt||'prdadm@hana01:/usr/sap/PRD/HDB00>')+' '+esc(r.shell)+'</div><pre'+(/\|| {3,}|\t/.test(r.out||'')?' class="tbl"':'')+'>'+esc(r.out||'')+'</pre></div>';
    }else if(r.msg){
      res='<div class="sbx-ok'+(r.info?' info':'')+'">'+esc(r.msg)+'</div>';
    }else{
      res='<div class="sbx-meta">'+r.rows.length+' row'+(r.rows.length===1?'':'s')+' &middot; '+st.ms+' ms'+(r.rows.length>200?' &middot; first 200 shown':'')+'</div>'
        +'<div class="sbx-res"><table><thead><tr>'+r.cols.map(c=>'<th>'+esc(c)+'</th>').join('')+'</tr></thead><tbody>'
        +r.rows.slice(0,200).map(row=>'<tr>'+row.map((v,k)=>'<td>'+sbxFmt(v,r.cols[k])+'</td>').join('')+'</tr>').join('')
        +'</tbody></table></div>'
        +(r.notes&&r.notes.length?'<div class="sbx-note"><b>HANA note:</b> '+esc(r.notes.join(' '))+'</div>':'');
    }
  }
  const snippets=st.m.snippets.concat(st.cmds);
  const vlist=Object.keys(st.m.views||{});
  const hasSh=!!(st.m.sh&&st.m.sh.length);
  el.innerHTML='<div class="sbx">'
    +'<div class="sbx-head"><div><div class="eyebrow">HANA Sandbox &middot; simulated</div><div class="sbx-conn"><i></i>'+esc(st.mem.conn||st.m.conn||'PRD@hana01:30041')+' &middot; '+esc(st.m.ver||'HANA 2.0 SPS07')+'</div></div>'
    +'<button class="btn ghost sm" data-sbxreset="1">Reset</button></div>'
    +'<h2>'+esc(st.m.t)+'</h2>'
    +'<p class="sub">'+esc(st.m.brief)+'</p>'
    +sbxCockpit()
    +(st.toast?'<div class="sbx-toast">'+esc(st.toast)+'</div>':'')
    +'<div class="card sbx-mission"><div class="eyebrow">Mission &middot; '+Object.keys(prog.done).length+' of '+st.m.steps.length+'</div><ol class="sbx-steps">'+stepsHtml+'</ol>'
    +(allDone?'<div class="sbx-take"><b>Mission complete.</b> '+esc(st.m.take)+'</div>':'')+'</div>'
    +'<div class="card sbx-console"><div class="eyebrow">'+(hasSh?'SQL console + Linux shell (as '+esc((st.mem.prompt||st.m.prompt||'prdadm@').split('@')[0])+')':'SQL console')+'</div>'+curHtml
    +'<textarea id="sbxIn" class="sbx-in" rows="5" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" placeholder="'+(hasSh?'SQL, or a shell command such as sapcontrol ...':'SELECT * FROM '+esc(vlist[0]||'DUMMY')+';')+'">'+esc(st.draft||'')+'</textarea>'
    +'<div class="sbx-actions"><button class="btn gold" data-sbxrun="1">Run</button><button class="btn ghost sm" data-sbxclear="1">Clear</button></div>'
    +'<div class="sbx-chiprow"><span class="sbx-chiplbl">Snippets</span>'+snippets.map((x,i)=>'<button class="sbx-chip" data-sbxsnip="'+i+'">'+esc(x.l)+'</button>').join('')+'</div>'
    +(vlist.length?'<div class="sbx-chiprow"><span class="sbx-chiplbl">Views</span>'+vlist.map(v=>'<button class="sbx-chip v" data-sbxview="'+esc(v)+'">'+esc(v)+'</button>').join('')+'</div>':'')
    +(st.hist.length?'<div class="sbx-chiprow"><span class="sbx-chiplbl">History</span>'+st.hist.map((h,i)=>'<button class="sbx-chip h" data-sbxhist="'+i+'">'+esc(h.replace(/\s+/g,' ').slice(0,38))+(h.length>38?'...':'')+'</button>').join('')+'</div>':'')
    +res+askHtml+'</div>'
    +'<div class="sbx-foot">Real SQL engine, simulated HANA data. Views behave like HANA: double quotes mean identifiers, TOP and LIMIT both work, errors use HANA codes. Shell commands return realistic canned output. Numbers are a training scenario, not from a live system.</div>'
    +'</div>';
  if(st.focus){const i=$('sbxIn');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length);}st.focus=false;}
}
function sbxStop(){if(SBX&&SBX.timers){SBX.timers.forEach(clearTimeout);SBX.timers=[];}}
function sbxBoot(){
  const st=SBX;
  sbxStop();
  st.tok=(st.tok||0)+1;
  st.db=sbxSeed(SBX_ENGINE,st.m);
  st.res=null;st.seen={};st.ans={};st.events=[];st.mem={};st.clock=1;st.ord=null;
  if(st.m.init) st.m.init(sbxCtx());
  if(st.m.after) st.m.after(sbxCtx());
}
function openSandbox(id){
  const m=SBX_MISSIONS[id]; if(!m) return;
  clearTimers(); sbxStop();
  gotoView('sims');
  $('simsHome').style.display='none';
  $('simsRun').style.display='none';
  const el=$('labDetail'); el.style.display='block';
  if(!S.sbx) S.sbx={};
  const tp=TOPICS.find(t=>t.id===id);
  const cmds=(tp&&tp.cmds||[]).map((c,i)=>({l:'Topic '+(c.run==='os'?'shell ':'')+'cmd '+(i+1),c:c.c})).filter((c,i)=>tp.cmds[i].run==='sql'||(m.sh&&m.sh.length));
  SBX={id,m,db:null,res:null,hist:[],seen:{},ans:{},events:[],mem:{},timers:[],clock:1,draft:'',cmds,hintOpen:-1};
  if(typeof setRoute==='function') setRoute('/labs/sbx/'+id);
  if(!SBX_ENGINE) el.innerHTML='<div class="sbx-boot"><div class="eyebrow">HANA Sandbox</div><p>Starting the SQL engine (about 450 KB, first time only)...</p></div>';
  sbxLoadEngine().then(()=>{
    if(!SBX||SBX.id!==id) return;
    sbxBoot();
    if(window.SBX_PREFILL){SBX.draft=window.SBX_PREFILL;window.SBX_PREFILL=null;}
    sbxRender();
  }).catch(e=>{
    el.innerHTML='<div class="sbx-boot"><div class="sbx-err">Could not start the SQL engine: '+esc(e.message||String(e))+'</div><button class="btn gold sm" data-sbxopen="'+id+'">Try again</button></div>';
  });
}

document.addEventListener('input',ev=>{if(ev.target&&ev.target.id==='sbxIn'&&SBX) SBX.draft=ev.target.value;});
document.addEventListener('keydown',ev=>{if(ev.target&&ev.target.id==='sbxIn'&&(ev.ctrlKey||ev.metaKey)&&ev.key==='Enter'){ev.preventDefault();sbxRun(ev.target.value);}});
window.addEventListener('hashchange',()=>{if(SBX&&location.hash.indexOf('#/labs/sbx/')<0)sbxStop();});
document.addEventListener('click',ev=>{
  const t=ev.target.closest('button'); if(!t) return;
  const d=t.dataset;
  if(d.sbxopen){openSandbox(d.sbxopen);return;}
  if(d.sbxtry){window.SBX_PREFILL=TOPICS.find(x=>x.id===d.sbxtry).cmds[+d.sbxcmd].c;openSandbox(d.sbxtry);return;}
  if(!SBX) return;
  if(d.sbxrun){const i=$('sbxIn');sbxRun(i?i.value:SBX.draft);return;}
  if(d.sbxclear){SBX.draft='';SBX.res=null;SBX.focus=true;sbxRender();return;}
  if(d.sbxsnip!==undefined){const all=SBX.m.snippets.concat(SBX.cmds);SBX.draft=all[+d.sbxsnip].c;SBX.focus=true;sbxRender();return;}
  if(d.sbxview){SBX.draft='SELECT TOP 20 * FROM '+d.sbxview+';';SBX.focus=true;sbxRender();return;}
  if(d.sbxhist!==undefined){SBX.draft=SBX.hist[+d.sbxhist];SBX.focus=true;sbxRender();return;}
  if(d.sbxhint!==undefined){SBX.hintOpen=(SBX.hintOpen===+d.sbxhint)?-1:+d.sbxhint;sbxRender();return;}
  if(d.sbxans){
    const [si,k]=d.sbxans.split(':').map(Number);const s=SBX.m.steps[si];
    if(k===s.ask.a){SBX.ans[s.id]=true;SBX.lastAns=s.id;sbxCheck();}else{SBX.ans[s.id]=k+'w';}
    sbxRender();return;
  }
  if(d.sbxreset){
    S.sbx[SBX.id]={done:{}};save();
    sbxBoot();SBX.toast='Sandbox reset to the start of the scenario.';
    sbxRender();return;
  }
});
