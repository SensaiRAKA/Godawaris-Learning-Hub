/* ==========================================================================
   HANA SANDBOX: a real SQL engine (SQLite via sql.js, lazy-loaded) seeded with
   simulated HANA monitoring views, a HANA dialect shim, an admin-statement layer
   (MERGE DELTA, UNLOAD, LOAD, ALTER TABLE ... AUTOMERGE), cockpit tiles and missions.
   ========================================================================== */
let SBX=null, SBX_ENGINE=null, SBX_LOADING=null, sbxTimer=null;
const GB=1024*1024*1024;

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

/* ---------- simulated world: tenant PRD on hana01 ---------- */
const SBX_NOW='2026-12-21 09:05:00';
function sbxTs(minsAgo){
  const d=new Date(Date.UTC(2026,11,21,9,5,0)-minsAgo*60000);
  const p=n=>String(n).padStart(2,'0');
  return d.getUTCFullYear()+'-'+p(d.getUTCMonth()+1)+'-'+p(d.getUTCDate())+' '+p(d.getUTCHours())+':'+p(d.getUTCMinutes())+':'+p(d.getUTCSeconds())+'.'+String(100+Math.abs(minsAgo*37)%900).slice(0,3);
}
const SBX_SCHEMA={
  M_CS_TABLES:['HOST TEXT','PORT INTEGER','SCHEMA_NAME TEXT','TABLE_NAME TEXT','PART_ID INTEGER','RECORD_COUNT REAL','RAW_RECORD_COUNT_IN_MAIN REAL','RAW_RECORD_COUNT_IN_DELTA REAL','MEMORY_SIZE_IN_TOTAL REAL','MEMORY_SIZE_IN_MAIN REAL','MEMORY_SIZE_IN_DELTA REAL','LOADED TEXT','LAST_MERGE_TIME TEXT','LOAD_UNIT TEXT'],
  TABLES:['SCHEMA_NAME TEXT','TABLE_NAME TEXT','TABLE_TYPE TEXT','IS_COLUMN_TABLE TEXT','AUTO_MERGE_ON TEXT','IS_PARTITIONED TEXT','LOAD_UNIT TEXT'],
  M_DELTA_MERGE_STATISTICS:['HOST TEXT','PORT INTEGER','TYPE TEXT','MOTIVATION TEXT','START_TIME TEXT','EXECUTION_TIME REAL','SCHEMA_NAME TEXT','TABLE_NAME TEXT','PART_ID INTEGER','SUCCESS TEXT','MERGED_DELTA_RECORDS REAL','LAST_ERROR TEXT','ERROR_DESCRIPTION TEXT'],
  M_SERVICE_MEMORY:['HOST TEXT','PORT INTEGER','SERVICE_NAME TEXT','TOTAL_MEMORY_USED_SIZE REAL','EFFECTIVE_ALLOCATION_LIMIT REAL','ALLOCATION_LIMIT REAL','HEAP_MEMORY_USED_SIZE REAL','SHARED_MEMORY_USED_SIZE REAL'],
  M_INIFILE_CONTENTS:['FILE_NAME TEXT','LAYER_NAME TEXT','TENANT_NAME TEXT','HOST TEXT','SECTION TEXT','KEY TEXT','VALUE TEXT'],
  M_DATABASE:['SYSTEM_ID TEXT','DATABASE_NAME TEXT','HOST TEXT','START_TIME TEXT','VERSION TEXT','USAGE TEXT'],
  DUMMY:['DUMMY TEXT']
};
/* table spec: [schema, table, recordCount, mainGB, deltaGB, deltaRows, autoMerge, lastMergeMinsAgo] */
const SBX_MERGE_TABLES=[
  ['BILLING','INVOICE_LINES',1412000000,95,26,61200000,'TRUE',4310],
  ['APP_SCHEMA','SALES_FACT',388000000,18,6.2,22400000,'FALSE',2890],
  ['SAPHANADB','ACDOCA',903000000,41,0.3,410000,'TRUE',12],
  ['SAPHANADB','MATDOC',512000000,22,0.2,260000,'TRUE',35],
  ['ETL_STAGE','ETL_STAGE_HIST_2023',640000000,46.8,0.2,0,'TRUE',190000],
  ['ETL_STAGE','ETL_STAGE_HIST_2024',590000000,37.9,0.1,0,'TRUE',95000],
  ['SAPHANADB','CDPOS',260000000,11.8,0.2,180000,'TRUE',48],
  ['SAPHANADB','VBAP',64000000,8.9,0.1,52000,'TRUE',21],
  ['SAPHANADB','BALDAT',31000000,5.9,0.1,41000,'TRUE',77],
  ['SAPHANADB','MARA',4100000,3.4,0.1,3100,'TRUE',260]
];
const SBX_BASE_GB=94.3, SBX_LIMIT_GB=480;

function sbxSeed(SQL){
  const db=new SQL.Database();
  Object.keys(SBX_SCHEMA).forEach(t=>db.run('CREATE TABLE '+t+' ('+SBX_SCHEMA[t].join(', ')+')'));
  db.run("INSERT INTO DUMMY VALUES ('X')");
  db.run("INSERT INTO M_DATABASE VALUES ('HDB','PRD','hana01','2026-12-14 02:11:40.000','2.00.079.00.1726130210','PRODUCTION')");
  const ins=db.prepare('INSERT INTO M_CS_TABLES VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const tins=db.prepare('INSERT INTO TABLES VALUES (?,?,?,?,?,?,?)');
  SBX_MERGE_TABLES.forEach(r=>{
    const [sc,tb,rc,mg,dg,dr,am,lm]=r;
    ins.run(['hana01',30040,sc,tb,0,rc,rc,dr,(mg+dg)*GB,mg*GB,dg*GB,'TRUE',sbxTs(lm),'COLUMN']);
    tins.run([sc,tb,'COLUMN','TRUE',am,'FALSE','COLUMN']);
  });
  ins.free(); tins.free();
  [['SAPHANADB','USR02'],['SAPHANADB','DDNTT'],['SAPHANADB','VBDATA']].forEach(x=>db.run('INSERT INTO TABLES VALUES (?,?,?,?,?,?,?)',[x[0],x[1],'ROW','FALSE','FALSE','FALSE','ROW']));
  const mins=db.prepare('INSERT INTO M_DELTA_MERGE_STATISTICS VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const oomTxt='out of memory: cannot allocate memory for new main of BILLING.INVOICE_LINES (peak would exceed allocation limit)';
  [5,62,121,183,244,301,362,1450,2880,4310].forEach((m,i)=>{
    if(m===4310) mins.run(['hana01',30040,'MERGE','AUTO',sbxTs(m),912000,'BILLING','INVOICE_LINES',0,'TRUE',4100000,'0','']);
    else mins.run(['hana01',30040,'MERGE','AUTO',sbxTs(m),41000+i*900,'BILLING','INVOICE_LINES',0,'FALSE',0,'4',oomTxt]);
  });
  [[12,'SAPHANADB','ACDOCA',3400,610000],[35,'SAPHANADB','MATDOC',2100,280000],[48,'SAPHANADB','CDPOS',1800,190000],[21,'SAPHANADB','VBAP',600,61000],[77,'SAPHANADB','BALDAT',900,52000],[2890,'APP_SCHEMA','SALES_FACT',61000,1900000]].forEach(r=>
    mins.run(['hana01',30040,'MERGE','AUTO',sbxTs(r[0]),r[3],r[1],r[2],0,'TRUE',r[4],'0','']));
  mins.free();
  [['indexserver.ini','DEFAULT','','','mergedog','active','yes'],
   ['indexserver.ini','DEFAULT','','','mergedog','check_interval','60000'],
   ['global.ini','SYSTEM','','','memorymanager','global_allocation_limit','491520'],
   ['global.ini','DEFAULT','','','persistence','savepoint_interval_s','300']
  ].forEach(r=>db.run('INSERT INTO M_INIFILE_CONTENTS VALUES (?,?,?,?,?,?,?)',r));
  db.run('INSERT INTO M_SERVICE_MEMORY VALUES (?,?,?,?,?,?,?,?)',['hana01',30040,'indexserver',0,SBX_LIMIT_GB*GB,SBX_LIMIT_GB*GB,0,0]);
  sbxRecalcMem(db);
  return db;
}
function sbxQ(db,sql,params){const r=db.exec(sql,params||[]);return r.length?r[0].values:[];}
function sbxRecalcMem(db){
  const loaded=sbxQ(db,"SELECT IFNULL(SUM(MEMORY_SIZE_IN_TOTAL),0) FROM M_CS_TABLES WHERE LOADED='TRUE'")[0][0];
  const used=SBX_BASE_GB*GB+loaded;
  db.run("UPDATE M_SERVICE_MEMORY SET TOTAL_MEMORY_USED_SIZE=?, HEAP_MEMORY_USED_SIZE=? WHERE SERVICE_NAME='indexserver'",[used,used*0.93]);
  return used;
}

/* ---------- HANA dialect shim ---------- */
function sbxErr(code,msg){const e=new Error(msg);e.hana=code;return e;}
function sbxIdent(s){s=s.trim();return s.charAt(0)==='"'?s.slice(1,-1):s.toUpperCase();}
function sbxTableRef(ref){
  const parts=ref.match(/("[^"]+"|[A-Za-z_][A-Za-z0-9_$#]*)/g)||[];
  if(parts.length===1) return {schema:null,table:sbxIdent(parts[0])};
  return {schema:sbxIdent(parts[0]),table:sbxIdent(parts[1])};
}
function sbxPrepSelect(sql){
  const notes=[];
  let s=sql.replace(/--[^\n]*/g,' ').replace(/\/\*[\s\S]*?\*\//g,' ').trim().replace(/;\s*$/,'').trim();
  if(/;/.test(s.replace(/'[^']*'/g,''))) throw sbxErr(257,'sql syntax error: run one statement at a time in this sandbox');
  const sq=s.match(/\b(strftime|datetime|julianday|typeof|printf|group_concat|sqlite_\w+)\s*\(/i);
  if(sq) throw sbxErr(328,'invalid name of function or procedure: '+sq[1].toUpperCase()+' (that is a SQLite function; HANA uses TO_VARCHAR, ADD_DAYS, SECONDS_BETWEEN or STRING_AGG)');
  if(/==/.test(s.replace(/'[^']*'/g,''))) throw sbxErr(257,'sql syntax error: incorrect syntax near "=="');
  /* schema prefixes for catalog and monitoring views */
  s=s.replace(/("SYS"|\bSYS)\s*\.\s*/gi,'').replace(/("PUBLIC"|\bPUBLIC)\s*\.\s*/gi,'');
  /* TOP n -> LIMIT n (HANA accepts both) */
  const top=s.match(/^\s*SELECT\s+(DISTINCT\s+)?TOP\s+(\d+)\s+/i);
  if(top){
    s=s.replace(/^\s*SELECT\s+(DISTINCT\s+)?TOP\s+\d+\s+/i,'SELECT '+(top[1]||''));
    if(!/\bLIMIT\s+\d+/i.test(s)) s+=' LIMIT '+top[2];
  }
  /* HANA divides integers exactly (7/2 = 3.5); SQLite truncates, so make literal operands decimal */
  s=s.replace(/'[^']*'|\/\s*(\d+)(?![\d.])|(\d+)(?![\d.])\s*\//g,(mm,a,b)=>mm.charAt(0)==="'"?mm:(a!==undefined?'/ '+a+'.0':b+'.0 /'));
  /* table names must exist */
  let m;
  const tre=/\b(?:FROM|JOIN)\s+("[^"]+"|[A-Za-z_][A-Za-z0-9_]*)(\s*\.\s*("[^"]+"|[A-Za-z_][A-Za-z0-9_]*))?/gi;
  while((m=tre.exec(s))){
    if(m[1]==='(') continue;
    const name=sbxIdent(m[3]||m[1]);
    if(!SBX_SCHEMA[name]) throw sbxErr(259,'invalid table name: Could not find table/view '+name+(m[3]?' in schema '+sbxIdent(m[1]):'')+(/^M_/.test(name)?' (this sandbox only simulates the views this mission needs)':''));
    if(m[3]) s=s.slice(0,m.index)+s.slice(m.index).replace(m[0],m[0].replace(/^(\w+\s+)[\s\S]*$/,'$1'+name));
  }
  /* double quotes are identifiers in HANA, never strings */
  const known=new Set();
  Object.keys(SBX_SCHEMA).forEach(t=>{known.add(t);SBX_SCHEMA[t].forEach(c=>known.add(c.split(' ')[0]));});
  const stripped=s.replace(/'[^']*'/g,"''");
  (stripped.match(/\bAS\s+"[^"]*"/gi)||[]).forEach(a=>known.add(a.replace(/^AS\s+"|"$/gi,'')));
  const re=/(\bAS\s+)?"([^"]*)"/gi;
  while((m=re.exec(stripped))){
    if(m[1]) continue;
    if(!known.has(m[2])){
      throw sbxErr(260,'invalid column name: '+m[2]+(m[2].toUpperCase()!==m[2]?' (quoted names are case sensitive; did you mean '+m[2].toUpperCase()+'?)':''));
    }
  }
  return {sql:s,notes};
}

/* ---------- admin statement layer ---------- */
function sbxFindTable(db,ref){
  const t=sbxTableRef(ref);
  const rows=sbxQ(db,'SELECT SCHEMA_NAME, TABLE_NAME FROM M_CS_TABLES WHERE TABLE_NAME=?'+(t.schema?' AND SCHEMA_NAME=?':''),t.schema?[t.table,t.schema]:[t.table]);
  if(!rows.length) throw sbxErr(259,'invalid table name: Could not find table/view '+t.table+' in schema '+(t.schema||'SYSTEM'));
  return {schema:rows[0][0],table:rows[0][1]};
}
function sbxMerge(db,tb,motivation){
  const r=sbxQ(db,'SELECT MEMORY_SIZE_IN_MAIN, MEMORY_SIZE_IN_DELTA, RAW_RECORD_COUNT_IN_DELTA, LOADED FROM M_CS_TABLES WHERE SCHEMA_NAME=? AND TABLE_NAME=?',[tb.schema,tb.table])[0];
  const [main,delta,drows]=r;
  const used=sbxRecalcMem(db);
  const newMain=main+delta*0.15;
  const peak=used+newMain;
  const limit=SBX_LIMIT_GB*GB;
  const ts=sbxTs(-(SBX.clock++));
  if(peak>limit){
    db.run('INSERT INTO M_DELTA_MERGE_STATISTICS VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',['hana01',30040,'MERGE',motivation,ts,38000,tb.schema,tb.table,0,'FALSE',0,'4','out of memory: cannot allocate memory for new main of '+tb.schema+'.'+tb.table+' (peak would exceed allocation limit)']);
    return {ok:false,peak,used,limit,newMain};
  }
  db.run('INSERT INTO M_DELTA_MERGE_STATISTICS VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',['hana01',30040,'MERGE',motivation,ts,Math.round(4000+newMain/GB*5200),tb.schema,tb.table,0,'TRUE',drows,'0','']);
  db.run("UPDATE M_CS_TABLES SET MEMORY_SIZE_IN_MAIN=?, MEMORY_SIZE_IN_DELTA=?, MEMORY_SIZE_IN_TOTAL=?, RAW_RECORD_COUNT_IN_DELTA=0, RAW_RECORD_COUNT_IN_MAIN=RECORD_COUNT, LAST_MERGE_TIME=?, LOADED='TRUE' WHERE SCHEMA_NAME=? AND TABLE_NAME=?",[newMain,0.05*GB,newMain+0.05*GB,ts,tb.schema,tb.table]);
  sbxRecalcMem(db);
  return {ok:true,peak,used,limit,newMain};
}
function sbxAdmin(db,stmt){
  const s=stmt.replace(/--[^\n]*/g,' ').trim().replace(/;\s*$/,'').trim();
  let m;
  if((m=s.match(/^MERGE\s+DELTA\s+OF\s+((?:"[^"]+"|\w+)(?:\s*\.\s*(?:"[^"]+"|\w+))?)(\s+PART\s+\d+)?(\s+WITH\s+PARAMETERS\s*\(([\s\S]*)\))?(\s+FORCE\s+REBUILD)?\s*$/i))){
    const tb=sbxFindTable(db,m[1]);
    const smart=m[4]&&/SMART_MERGE'\s*=\s*'ON'/i.test(m[4]);
    if(m[2]) return {msg:'Table '+tb.schema+'.'+tb.table+' is not partitioned, so PART does not apply here.',err:sbxErr(2048,'column store error: table is not partitioned')};
    const d=sbxQ(db,'SELECT MEMORY_SIZE_IN_DELTA FROM M_CS_TABLES WHERE SCHEMA_NAME=? AND TABLE_NAME=?',[tb.schema,tb.table])[0][0];
    if(smart&&d<0.5*GB) return {msg:'Smart merge request accepted. The decision function judged the delta too small to be worth merging, so nothing ran. That is a normal answer for a smart merge.'};
    const res=sbxMerge(db,tb,smart?'SMART':'HARD');
    SBX.events.push(res.ok?'merged:'+tb.table:'mergefail:'+tb.table);
    if(!res.ok) return {err:sbxErr(2048,'column store error: merge delta index error: out of memory. Building the new main needs about '+(res.newMain/GB).toFixed(1)+' GB; used '+(res.used/GB).toFixed(1)+' GB + new main = '+(res.peak/GB).toFixed(1)+' GB, above the '+(res.limit/GB).toFixed(0)+' GB limit.'),sim:true};
    return {msg:'Statement executed. Peak during merge: '+(res.peak/GB).toFixed(1)+' GB of '+(res.limit/GB).toFixed(0)+' GB. Old main and delta were freed after the switch.'};
  }
  if((m=s.match(/^UNLOAD\s+((?:"[^"]+"|\w+)(?:\s*\.\s*(?:"[^"]+"|\w+))?)\s*$/i))){
    const tb=sbxFindTable(db,m[1]);
    db.run("UPDATE M_CS_TABLES SET LOADED='FALSE', MEMORY_SIZE_IN_TOTAL=0, MEMORY_SIZE_IN_MAIN=0, MEMORY_SIZE_IN_DELTA=0 WHERE SCHEMA_NAME=? AND TABLE_NAME=?",[tb.schema,tb.table]);
    SBX.unloaded[tb.schema+'.'+tb.table]=SBX_MERGE_TABLES.find(r=>r[0]===tb.schema&&r[1]===tb.table);
    const hot=!/^ETL_STAGE_HIST/.test(tb.table);
    SBX.events.push('unload:'+tb.table);
    sbxRecalcMem(db);
    return {msg:'Statement executed. '+tb.schema+'.'+tb.table+' is no longer in memory; it reloads from disk on next access.'+(hot?' Careful: this is a hot table, so the next query on it pays the reload cost.':'')};
  }
  if((m=s.match(/^LOAD\s+((?:"[^"]+"|\w+)(?:\s*\.\s*(?:"[^"]+"|\w+))?)(\s+ALL)?\s*$/i))){
    const tb=sbxFindTable(db,m[1]);
    const r=SBX.unloaded[tb.schema+'.'+tb.table];
    if(r){db.run("UPDATE M_CS_TABLES SET LOADED='TRUE', MEMORY_SIZE_IN_TOTAL=?, MEMORY_SIZE_IN_MAIN=?, MEMORY_SIZE_IN_DELTA=? WHERE SCHEMA_NAME=? AND TABLE_NAME=?",[(r[3]+r[4])*GB,r[3]*GB,r[4]*GB,tb.schema,tb.table]);delete SBX.unloaded[tb.schema+'.'+tb.table];}
    sbxRecalcMem(db);
    return {msg:'Statement executed. '+tb.schema+'.'+tb.table+' is loaded into memory.'};
  }
  if((m=s.match(/^ALTER\s+TABLE\s+((?:"[^"]+"|\w+)(?:\s*\.\s*(?:"[^"]+"|\w+))?)\s+(ENABLE|DISABLE)\s+AUTOMERGE\s*$/i))){
    const tb=sbxFindTable(db,m[1]);
    const on=m[2].toUpperCase()==='ENABLE';
    db.run('UPDATE TABLES SET AUTO_MERGE_ON=? WHERE SCHEMA_NAME=? AND TABLE_NAME=?',[on?'TRUE':'FALSE',tb.schema,tb.table]);
    if(on) sbxScheduleMergedog();
    return {msg:'Statement executed. Auto merge is '+(on?'ON':'OFF')+' for '+tb.schema+'.'+tb.table+'.'+(on?' mergedog checks tables every 60 s (sped up to a few seconds here).':'')};
  }
  if(/^ALTER\s+TABLE\b[\s\S]*\bPARTITION\s+BY\b/i.test(s)) return {msg:'Valid idea, and real HANA supports it, but this sandbox does not simulate repartitioning. Try Visual Lab 1 to see how partitioning shrinks merge peaks.',info:true};
  if(/^(INSERT|UPDATE|DELETE|UPSERT|REPLACE)\b/i.test(s)&&/\b(M_[A-Z_]+|TABLES)\b/i.test(s)) throw sbxErr(7,'feature not supported: cannot modify a system view');
  if(/^(INSERT|UPDATE|DELETE|UPSERT|CREATE|DROP|ALTER|GRANT|REVOKE|BACKUP|RECOVER|CALL|TRUNCATE)\b/i.test(s)) return {msg:'This sandbox does not simulate that statement for this mission yet. It accepts SELECT, MERGE DELTA, UNLOAD, LOAD and ALTER TABLE ... ENABLE/DISABLE AUTOMERGE.',info:true};
  return null;
}
function sbxScheduleMergedog(){
  if(sbxTimer) clearTimeout(sbxTimer);
  sbxTimer=setTimeout(()=>{
    sbxTimer=null;
    if(!SBX||!SBX.db) return;
    const rows=sbxQ(SBX.db,"SELECT c.SCHEMA_NAME, c.TABLE_NAME FROM M_CS_TABLES c JOIN TABLES t ON t.SCHEMA_NAME=c.SCHEMA_NAME AND t.TABLE_NAME=c.TABLE_NAME WHERE t.AUTO_MERGE_ON='TRUE' AND c.MEMORY_SIZE_IN_DELTA > ? AND c.TABLE_NAME <> 'INVOICE_LINES'",[2*GB]);
    rows.forEach(r=>{const res=sbxMerge(SBX.db,{schema:r[0],table:r[1]},'AUTO');SBX.events.push((res.ok?'automerged:':'autofail:')+r[1]);});
    if(rows.length){SBX.toast='mergedog ran an AUTO merge on '+rows.map(r=>r[1]).join(', ')+'. Re-run your queries to see it.';sbxCheck();sbxRender();}
  },4000);
}

/* ---------- running statements ---------- */
function sbxRun(text){
  const st=SBX; if(!st||!st.db) return;
  const stmt=(text||'').trim(); if(!stmt) return;
  st.hist=[stmt].concat(st.hist.filter(h=>h!==stmt)).slice(0,8);
  st.res=null; st.toast='';
  const t0=performance.now();
  try{
    const adm=sbxAdmin(st.db,stmt);
    if(adm){
      if(adm.err) st.res={err:adm.err};
      else st.res={msg:adm.msg,info:adm.info};
    }else{
      if(!/^\s*(SELECT|WITH)\b/i.test(stmt.replace(/--[^\n]*/g,' ').trim())) throw sbxErr(257,'sql syntax error: incorrect syntax near "'+stmt.split(/\s+/)[0]+'"');
      const p=sbxPrepSelect(stmt);
      let r;
      try{r=st.db.exec(p.sql);}
      catch(e){
        const msg=String(e.message||e);
        let mm;
        if((mm=msg.match(/no such column: (\S+)/))) throw sbxErr(260,'invalid column name: '+mm[1].toUpperCase());
        if((mm=msg.match(/no such table: (\S+)/))) throw sbxErr(259,'invalid table name: '+mm[1]);
        if((mm=msg.match(/no such function: (\S+)/))) throw sbxErr(328,'invalid name of function or procedure: '+mm[1].toUpperCase());
        throw sbxErr(257,'sql syntax error: '+msg.replace(/^.*?: /,''));
      }
      const views=[];
      Object.keys(SBX_SCHEMA).forEach(v=>{if(new RegExp('\\b'+v+'\\b','i').test(p.sql)) views.push(v);});
      views.forEach(v=>st.seen[v]=true);
      st.res={cols:r.length?r[0].columns:[],rows:r.length?r[0].values:[],notes:p.notes};
    }
  }catch(e){
    st.res={err:e};
  }
  st.ms=Math.max(1,Math.round(performance.now()-t0));
  st.lastAns=null;
  sbxCheck(); sbxRender();
  const con=document.querySelector('.sbx-console'); if(con&&con.scrollIntoView){const y=con.getBoundingClientRect().top+window.scrollY-($('appHdr')?$('appHdr').offsetHeight:0)-6;window.scrollTo(0,y);}
}

/* ---------- mission progress ---------- */
function sbxStepDone(step){
  const st=SBX, need=step.need;
  if(need.indexOf('q:')===0){if(!st.seen[need.slice(2)])return false; return !step.ask||st.ans[step.id]===true;}
  const db=st.db;
  if(need==='st:salesMerged') return sbxQ(db,"SELECT COUNT(*) FROM M_CS_TABLES c JOIN TABLES t ON t.TABLE_NAME=c.TABLE_NAME WHERE c.TABLE_NAME='SALES_FACT' AND t.AUTO_MERGE_ON='TRUE' AND c.MEMORY_SIZE_IN_DELTA < ?",[1*GB])[0][0]>0;
  if(need==='st:invoiceFailedHard') return st.events.indexOf('mergefail:INVOICE_LINES')>=0||st.events.indexOf('merged:INVOICE_LINES')>=0;
  if(need==='st:invoiceMerged') return st.events.indexOf('merged:INVOICE_LINES')>=0;
  return false;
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
    const sizeCol=/SIZE|MEMORY|LIMIT/.test(col||'');
    const hint=sizeCol&&Math.abs(v)>=1048576?'<span class="sbx-hint">'+(v/GB>=1?(v/GB).toFixed(1)+' GB':(v/1048576).toFixed(0)+' MB')+'</span>':'';
    return esc(shown)+hint;
  }
  return esc(String(v));
}
function sbxCockpit(){
  const db=SBX.db;
  const used=sbxQ(db,"SELECT TOTAL_MEMORY_USED_SIZE, EFFECTIVE_ALLOCATION_LIMIT FROM M_SERVICE_MEMORY WHERE SERVICE_NAME='indexserver'")[0];
  const pct=Math.round(100*used[0]/used[1]);
  const big=sbxQ(db,'SELECT TABLE_NAME, MEMORY_SIZE_IN_DELTA FROM M_CS_TABLES ORDER BY MEMORY_SIZE_IN_DELTA DESC LIMIT 1')[0];
  const last=sbxQ(db,'SELECT TABLE_NAME, SUCCESS, MOTIVATION FROM M_DELTA_MERGE_STATISTICS ORDER BY START_TIME DESC LIMIT 1')[0];
  const dGB=big[1]/GB;
  return '<div class="sbx-cockpit">'
    +'<div class="sbx-tile wide"><div class="sbx-tk">indexserver memory</div><div class="sbx-tv '+(pct>=85?'bad':pct>=70?'warn':'ok')+'">'+(used[0]/GB).toFixed(0)+' / '+(used[1]/GB).toFixed(0)+' GB</div>'
    +'<div class="sbx-bar"><i style="width:'+pct+'%" class="'+(pct>=85?'bad':pct>=70?'warn':'ok')+'"></i></div></div>'
    +'<div class="sbx-tile"><div class="sbx-tk">Largest delta</div><div class="sbx-tv '+(dGB>5?'bad':dGB>1?'warn':'ok')+'">'+dGB.toFixed(1)+' GB</div><div class="sbx-ts">'+esc(big[0])+'</div></div>'
    +'<div class="sbx-tile"><div class="sbx-tk">Last merge</div><div class="sbx-tv '+(last[1]==='TRUE'?'ok':'bad')+'">'+(last[1]==='TRUE'?'OK':'FAILED')+'</div><div class="sbx-ts">'+esc(last[0])+' &middot; '+esc(last[2])+'</div></div>'
    +'</div>';
}
function sbxOrder(i,n){
  if(!SBX.ord) SBX.ord={};
  if(!SBX.ord[i]) SBX.ord[i]=shuffle(Array.from({length:n},(_,k)=>k));
  return SBX.ord[i];
}
function sbxRender(){
  const st=SBX, el=$('labDetail'); if(!st||!el) return;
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
    if(s.ask&&st.seen[s.need.slice(2)]){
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
  el.innerHTML='<div class="sbx">'
    +'<div class="sbx-head"><div><div class="eyebrow">HANA Sandbox &middot; simulated</div><div class="sbx-conn"><i></i>PRD@hana01:30041 &middot; HANA 2.0 SPS07</div></div>'
    +'<button class="btn ghost sm" data-sbxreset="1">Reset</button></div>'
    +'<h2>'+esc(st.m.t)+'</h2>'
    +'<p class="sub">'+esc(st.m.brief)+'</p>'
    +sbxCockpit()
    +(st.toast?'<div class="sbx-toast">'+esc(st.toast)+'</div>':'')
    +'<div class="card sbx-mission"><div class="eyebrow">Mission &middot; '+Object.keys(prog.done).length+' of '+st.m.steps.length+'</div><ol class="sbx-steps">'+stepsHtml+'</ol>'
    +(allDone?'<div class="sbx-take"><b>Mission complete.</b> '+esc(st.m.take)+'</div>':'')+'</div>'
    +'<div class="card sbx-console"><div class="eyebrow">SQL console</div>'+curHtml
    +'<textarea id="sbxIn" class="sbx-in" rows="5" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" placeholder="SELECT * FROM M_CS_TABLES;">'+esc(st.draft||'')+'</textarea>'
    +'<div class="sbx-actions"><button class="btn gold" data-sbxrun="1">Run</button><button class="btn ghost sm" data-sbxclear="1">Clear</button></div>'
    +'<div class="sbx-chiprow"><span class="sbx-chiplbl">Snippets</span>'+snippets.map((x,i)=>'<button class="sbx-chip" data-sbxsnip="'+i+'">'+esc(x.l)+'</button>').join('')+'</div>'
    +'<div class="sbx-chiprow"><span class="sbx-chiplbl">Views</span>'+Object.keys(SBX_SCHEMA).filter(v=>v!=='DUMMY').map(v=>'<button class="sbx-chip v" data-sbxview="'+v+'">'+v+'</button>').join('')+'</div>'
    +(st.hist.length?'<div class="sbx-chiprow"><span class="sbx-chiplbl">History</span>'+st.hist.map((h,i)=>'<button class="sbx-chip h" data-sbxhist="'+i+'">'+esc(h.replace(/\s+/g,' ').slice(0,38))+(h.length>38?'...':'')+'</button>').join('')+'</div>':'')
    +res+askHtml+'</div>'
    +'<div class="sbx-foot">Real SQL engine, simulated HANA data. Read-only views behave like HANA: double quotes mean identifiers, TOP and LIMIT both work, errors use HANA codes. Numbers are a training scenario, not from a live system.</div>'
    +'</div>';
  if(st.focus){const i=$('sbxIn');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length);}st.focus=false;}
}

function openSandbox(id){
  const m=SBX_MISSIONS[id]; if(!m) return;
  clearTimers();
  if(sbxTimer){clearTimeout(sbxTimer);sbxTimer=null;}
  gotoView('sims');
  $('simsHome').style.display='none';
  $('simsRun').style.display='none';
  const el=$('labDetail'); el.style.display='block';
  if(!S.sbx) S.sbx={};
  const tp=TOPICS.find(t=>t.id===id);
  const cmds=(tp&&tp.cmds||[]).filter(c=>c.run==='sql').map((c,i)=>({l:'Topic cmd '+(i+1),c:c.c}));
  SBX={id,m,db:null,res:null,hist:[],seen:{},ans:{},events:[],unloaded:{},clock:1,draft:'',cmds,hintOpen:-1};
  if(typeof setRoute==='function') setRoute('/labs/sbx/'+id);
  if(!SBX_ENGINE) el.innerHTML='<div class="sbx-boot"><div class="eyebrow">HANA Sandbox</div><p>Starting the SQL engine (about 450 KB, first time only)...</p></div>';
  sbxLoadEngine().then(SQL=>{
    if(!SBX||SBX.id!==id) return;
    SBX.db=sbxSeed(SQL);
    if(window.SBX_PREFILL){SBX.draft=window.SBX_PREFILL;window.SBX_PREFILL=null;}
    sbxRender();
  }).catch(e=>{
    el.innerHTML='<div class="sbx-boot"><div class="sbx-err">Could not start the SQL engine: '+esc(e.message||String(e))+'</div><button class="btn gold sm" data-sbxopen="'+id+'">Try again</button></div>';
  });
}

document.addEventListener('input',ev=>{if(ev.target&&ev.target.id==='sbxIn'&&SBX) SBX.draft=ev.target.value;});
document.addEventListener('keydown',ev=>{if(ev.target&&ev.target.id==='sbxIn'&&(ev.ctrlKey||ev.metaKey)&&ev.key==='Enter'){ev.preventDefault();sbxRun(ev.target.value);}});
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
    if(sbxTimer){clearTimeout(sbxTimer);sbxTimer=null;}
    S.sbx[SBX.id]={done:{}};save();
    SBX.db=sbxSeed(SBX_ENGINE);SBX.res=null;SBX.seen={};SBX.ans={};SBX.events=[];SBX.unloaded={};SBX.toast='Sandbox reset to Monday 9 AM.';
    sbxRender();return;
  }
});
