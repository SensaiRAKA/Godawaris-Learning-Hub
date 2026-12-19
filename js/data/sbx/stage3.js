/* SANDBOX MISSIONS: Stage 3 (memory, OOM, CPU & workload management, disk & reclaim, Linux) */

/* ---------- s3_mem: memory model ---------- */
SBX_MISSIONS.s3_mem={
  t:'3 AM page: "Linux RAM 94% used" on the HANA host',
  brief:'The infrastructure team paged you: their OS monitor says RAM is 94% used. Users are fine so far. Decide whether it is real, find what is really growing, and put a guardrail in place.',
  views:{
    M_HOST_RESOURCE_UTILIZATION:{cols:'HOST TEXT, FREE_PHYSICAL_MEMORY REAL, USED_PHYSICAL_MEMORY REAL, INSTANCE_TOTAL_MEMORY_USED_SIZE REAL, INSTANCE_TOTAL_MEMORY_ALLOCATED_SIZE REAL, ALLOCATION_LIMIT REAL, TOTAL_CPU_USER_TIME REAL, TOTAL_CPU_SYSTEM_TIME REAL, TOTAL_CPU_IDLE_TIME REAL',
      rows:[['hana01',62*SBX_G,962*SBX_G,610*SBX_G,940*SBX_G,980*SBX_G,8.1e9,0.6e9,21.4e9]]},
    M_SERVICE_MEMORY:SBXv('M_SERVICE_MEMORY',[['hana01',30040,'indexserver',596*SBX_G,980*SBX_G,980*SBX_G,512*SBX_G,84*SBX_G],['hana01',30001,'nameserver',9*SBX_G,980*SBX_G,980*SBX_G,7*SBX_G,0.5*SBX_G],['hana01',30010,'compileserver',3*SBX_G,980*SBX_G,980*SBX_G,2.7*SBX_G,0]]),
    M_HEAP_MEMORY:{cols:'HOST TEXT, PORT INTEGER, CATEGORY TEXT, EXCLUSIVE_SIZE_IN_USE REAL, EXCLUSIVE_ALLOCATED_SIZE REAL',rows:[
      ['hana01',30040,'Pool/ColumnStore/Main/Dictionary/RoDict',148*SBX_G,150*SBX_G],
      ['hana01',30040,'Pool/ColumnStore/Main/Compressed/Indirect',121*SBX_G,123*SBX_G],
      ['hana01',30040,'Pool/JoinEvaluator/JERequestedAttributes/Results',96*SBX_G,97*SBX_G],
      ['hana01',30040,'Pool/PersistenceManager/PersistentSpace/DefaultLPA/Page',44*SBX_G,46*SBX_G],
      ['hana01',30040,'Pool/ColumnStore/Delta',22*SBX_G,24*SBX_G],
      ['hana01',30040,'Pool/RowEngine/Version',3.1*SBX_G,3.5*SBX_G],
      ['hana01',30040,'Pool/SQLPlanCache',2.4*SBX_G,2.6*SBX_G],
      ['hana01',30040,'Pool/Statistics',1.2*SBX_G,1.3*SBX_G]]},
    M_INIFILE_CONTENTS:SBXv('M_INIFILE_CONTENTS',[
      ['global.ini','SYSTEM','','','memorymanager','global_allocation_limit','1003520'],
      ['global.ini','DEFAULT','','','memorymanager','statement_memory_limit',''],
      ['global.ini','DEFAULT','','','resource_tracking','enable_tracking','off'],
      ['global.ini','DEFAULT','','','resource_tracking','memory_tracking','off']])
  },
  tiles:[
    {k:'HANA used vs limit',f:x=>{const r=x.q('SELECT INSTANCE_TOTAL_MEMORY_USED_SIZE, ALLOCATION_LIMIT FROM M_HOST_RESOURCE_UTILIZATION')[0];const p=Math.round(100*r[0]/r[1]);return {v:(r[0]/SBX_G).toFixed(0)+' / '+(r[1]/SBX_G).toFixed(0)+' GB',pct:p,lvl:p>85?'bad':p>70?'warn':'ok'};}},
    {k:'Linux "used"',f:()=>({v:'94%',s:'what the OS monitor sees',lvl:'warn'})},
    {k:'Statement guardrail',f:x=>{const v=x.one("SELECT VALUE FROM M_INIFILE_CONTENTS WHERE KEY='statement_memory_limit' ORDER BY LAYER_NAME DESC LIMIT 1");const t=x.one("SELECT VALUE FROM M_INIFILE_CONTENTS WHERE KEY='memory_tracking' ORDER BY LAYER_NAME DESC LIMIT 1");return {v:v?v+' GB':'none',s:'memory_tracking '+t,lvl:v&&t==='on'?'ok':'bad'};}}
  ],
  cmds:[
    {re:/^ALTER\s+SYSTEM\s+ALTER\s+CONFIGURATION/i,run:(x,m)=>{
      const c=SBXcfg(m.input);
      if(!c) return {err:[257,'sql syntax error: expected ALTER SYSTEM ALTER CONFIGURATION (\'file\', \'LAYER\') SET (\'section\', \'key\') = \'value\' WITH RECONFIGURE']};
      if(c.file!=='global.ini') return {err:[null,'These parameters live in global.ini.']};
      const done=[];
      for(const p of c.pairs){
        if(['enable_tracking','memory_tracking','statement_memory_limit'].indexOf(p.key)<0){done.push(p.key+' (not used in this mission)');continue;}
        x.run("DELETE FROM M_INIFILE_CONTENTS WHERE KEY=? AND LAYER_NAME='SYSTEM'",[p.key]);
        if(!c.unset) x.run("INSERT INTO M_INIFILE_CONTENTS VALUES ('global.ini','SYSTEM','','',?,?,?)",[p.sec,p.key,p.val]);
        done.push(p.key+(c.unset?' unset':' = '+p.val));
      }
      if(!c.reconf) return {msg:'Written to global.ini but not active: add WITH RECONFIGURE.',info:true};
      const get=k=>x.one("SELECT VALUE FROM M_INIFILE_CONTENTS WHERE KEY=? ORDER BY LAYER_NAME DESC LIMIT 1",[k]);
      if(get('enable_tracking')==='on'&&get('memory_tracking')==='on') x.ev('tracking');
      const lim=+get('statement_memory_limit');
      if(lim>0){x.ev('limitset');if(x.has('tracking'))x.ev('guard');}
      return 'Statement executed. '+done.join(', ')+'.'+(lim>0&&!x.has('tracking')?' Warning: statement_memory_limit does nothing until resource tracking (enable_tracking and memory_tracking) is on.':'');
    }}
  ],
  init:x=>{},
  snippets:[
    {l:'Host vs HANA memory',c:'SELECT HOST,\n  ROUND(USED_PHYSICAL_MEMORY/1024/1024/1024, 0) AS OS_USED_GB,\n  ROUND(INSTANCE_TOTAL_MEMORY_ALLOCATED_SIZE/1024/1024/1024, 0) AS HANA_ALLOC_GB,\n  ROUND(INSTANCE_TOTAL_MEMORY_USED_SIZE/1024/1024/1024, 0) AS HANA_USED_GB,\n  ROUND(ALLOCATION_LIMIT/1024/1024/1024, 0) AS LIMIT_GB\nFROM M_HOST_RESOURCE_UTILIZATION;'},
    {l:'Top heap pools',c:'SELECT TOP 10 CATEGORY,\n  ROUND(EXCLUSIVE_SIZE_IN_USE/1024/1024/1024, 1) AS USED_GB\nFROM M_HEAP_MEMORY ORDER BY EXCLUSIVE_SIZE_IN_USE DESC;'},
    {l:'Memory params',c:"SELECT LAYER_NAME, SECTION, KEY, VALUE FROM M_INIFILE_CONTENTS\nWHERE SECTION IN ('memorymanager', 'resource_tracking');"},
    {l:'Tracking on',c:"ALTER SYSTEM ALTER CONFIGURATION ('global.ini','SYSTEM')\n  SET ('resource_tracking','enable_tracking') = 'on',\n      ('resource_tracking','memory_tracking') = 'on'\n  WITH RECONFIGURE;"},
    {l:'Statement limit',c:"ALTER SYSTEM ALTER CONFIGURATION ('global.ini','SYSTEM')\n  SET ('memorymanager','statement_memory_limit') = '50'\n  WITH RECONFIGURE;"}
  ],
  steps:[
    {id:'host',do:'Decide whether the 94% alarm is real.',hint:'Compare OS used, HANA allocated, HANA used and the allocation limit in M_HOST_RESOURCE_UTILIZATION.',need:'q:M_HOST_RESOURCE_UTILIZATION',
      ask:{q:'What is the right reading?',o:['HANA uses 610 GB of its 980 GB limit; the rest is freed memory HANA keeps in its pool','HANA is about to run out of memory','Linux is swapping HANA out'],a:0,x:'HANA allocates memory from the OS and keeps freed memory for reuse, so the OS sees it as used. The number that matters is used memory against the allocation limit. Alert on that, not on Linux free RAM.'}},
    {id:'heap',do:'Find which internal pool is unusual.',hint:'Sort M_HEAP_MEMORY by EXCLUSIVE_SIZE_IN_USE.',need:'q:M_HEAP_MEMORY',
      ask:{q:'Which pool does not belong to normal table data?',o:['Pool/JoinEvaluator/JERequestedAttributes/Results at 96 GB','Pool/ColumnStore/Main/Dictionary/RoDict','Pool/PersistenceManager'],a:0,x:'Column store pools are your tables. 96 GB of JoinEvaluator results is intermediate data of one or a few huge joins: working memory, not data.'}},
    {id:'cfg',do:'Check why nothing stopped that query.',hint:'Look at [memorymanager] and [resource_tracking] in M_INIFILE_CONTENTS.',need:'q:M_INIFILE_CONTENTS',
      ask:{q:'Why could one statement take 96 GB?',o:['No statement_memory_limit, and resource tracking is off','global_allocation_limit is too high','The query runs in SYSTEMDB'],a:0,x:'statement_memory_limit is empty (no cap), and even a cap only works when enable_tracking and memory_tracking are on.'}},
    {id:'track',do:'Switch resource tracking on, online.',hint:'Use the "Tracking on" snippet: both enable_tracking and memory_tracking in [resource_tracking].',need:'tracking'},
    {id:'lim',do:'Cap any single statement at 50 GB.',hint:"Set statement_memory_limit = '50' (GB) in [memorymanager], WITH RECONFIGURE.",need:'guard'}
  ],
  take:'Linux free RAM lies about HANA. Compare HANA used memory to the allocation limit, find the pool with M_HEAP_MEMORY, and cap single statements with statement_memory_limit plus resource tracking (or per workload class).'
};

/* ---------- s3_oom: reading an OOM ---------- */
(function(){
  const oom='[BUILD]  Build information: (2026-12-20 23:10:44 788 Local)\n  Version: 2.00.079.00.1726130210\n\n[MEMORY_OOM]  Information about current out of memory situation: (2026-12-20 23:10:44 790 Local)\n  OUT OF MEMORY occurred.\n  Host: hana01, Executable: hdbindexserver, PID: 3520\n  Failed to allocate 2.00mb (2097152b).\n  Allocation failure type: GLOBAL_ALLOCATION_LIMIT\n  Current callstack: (statement hash 4c1d9e2a07f3) SELECT 1 FROM SAPHANADB.T001 WHERE BUKRS = ?\n\n[IPMM_MEMORY]  IPMM information (2026-12-20 23:10:44 795 Local)\n  GLOBAL_ALLOCATION_LIMIT (GAL) = 480.00gb, SHARED_MEMORY = 22.10gb, CODE_SIZE = 2.21gb\n  Total allocated memory = 479.98gb, Total used memory = 479.91gb\n\n  Top "M_HEAP_MEMORY" used memory (exclusive):\n   1: Pool/JoinEvaluator/JERequestedAttributes/Results  271.39gb\n   2: Pool/ColumnStore/Main/Dictionary/RoDict            92.10gb\n   3: Pool/ColumnStore/Main/Compressed/Indirect          61.32gb\n   4: Pool/PersistenceManager/PersistentSpace            21.07gb\n   5: Pool/ColumnStore/Delta                              9.80gb\n\n[STATEMENT_MEMORY]  Top statements by memory (2026-12-20 23:10:44 801 Local)\n   1: statement hash 9fa0c13b77e2, connection 412231, user BI_ADHOC, memory 268.4gb\n   2: statement hash 4c1d9e2a07f3, connection 300229, user SAPHANADB, memory 0.01gb';
  SBX_MISSIONS.s3_oom={
    t:'Month-end: an OOM blamed on a tiny ERP query',
    brief:'Last night at 23:10 the indexserver hit out-of-memory during month-end close. The app team says a small company-code lookup "crashed HANA". Read the evidence and find the real culprit.',
    views:{
      M_CS_UNLOADS:{cols:'UNLOAD_TIME TEXT, HOST TEXT, PORT INTEGER, SCHEMA_NAME TEXT, TABLE_NAME TEXT, PART_ID INTEGER, COLUMN_NAME TEXT, REASON TEXT',rows:[
        ['2026-12-20 23:09:58.104','hana01',30040,'SAPHANADB','CDPOS',0,'VALUE_NEW','LOW MEMORY'],['2026-12-20 23:10:02.311','hana01',30040,'SAPHANADB','BALDAT',0,'CLUSTD','LOW MEMORY'],
        ['2026-12-20 23:10:21.090','hana01',30040,'SAPHANADB','MATDOC',0,'MBLNR','LOW MEMORY'],['2026-12-20 23:10:40.502','hana01',30040,'SAPHANADB','ACDOCA',0,'SGTXT','LOW MEMORY']]},
      M_EXPENSIVE_STATEMENTS:{cols:'START_TIME TEXT, CONNECTION_ID INTEGER, STATEMENT_HASH TEXT, DB_USER TEXT, APP_USER TEXT, APPLICATION_NAME TEXT, DURATION_MICROSEC REAL, MEMORY_SIZE REAL, ERROR_CODE INTEGER, ERROR_TEXT TEXT, STATEMENT_STRING TEXT',rows:[
        ['2026-12-20 22:41:07.002',412231,'9fa0c13b77e2','BI_ADHOC','RKAPOOR','Analysis for Office',1782000000,268.4*SBX_G,4,'Allocation failed','SELECT A.*, B.*, C.* FROM SAPHANADB.ACDOCA A JOIN SAPHANADB.BSEG B ON ... JOIN SAPHANADB.CDPOS C ON ...'],
        ['2026-12-20 23:10:44.790',300229,'4c1d9e2a07f3','SAPHANADB','FICLOSE01','ABAP:PRD',2100,0.01*SBX_G,4,'Allocation failed','SELECT 1 FROM SAPHANADB.T001 WHERE BUKRS = ?'],
        ['2026-12-20 21:02:11.700',300301,'77ab01c4e900','SAPHANADB','BATCH01','ABAP:PRD',41000000,6.1*SBX_G,0,'','INSERT INTO SAPHANADB.ACDOCA ...']]},
      WORKLOAD_CLASSES:{cols:'WORKLOAD_CLASS_NAME TEXT, PRIORITY INTEGER, STATEMENT_THREAD_LIMIT INTEGER, STATEMENT_MEMORY_LIMIT INTEGER, IS_ENABLED TEXT',rows:[]},
      WORKLOAD_MAPPINGS:{cols:'WORKLOAD_MAPPING_NAME TEXT, WORKLOAD_CLASS_NAME TEXT, USER_NAME TEXT, APPLICATION_NAME TEXT, IS_ENABLED TEXT',rows:[]}
    },
    tiles:[{k:'OOM dumps last 24h',f:()=>({v:'1',s:'23:10 indexserver',lvl:'bad'})},{k:'BI_ADHOC memory cap',f:x=>{const n=x.one("SELECT COUNT(*) FROM WORKLOAD_MAPPINGS WHERE USER_NAME='BI_ADHOC'");return {v:n?'capped':'none',lvl:n?'ok':'bad'};}}],
    sh:[
      {re:/^ls\b[\s\S]*oom[\s\S]*$/,ev:'lsoom',run:()=>({out:'-rw-r--r-- 1 prdadm sapsys 4.1M Dec 20 23:10 /usr/sap/PRD/HDB00/hana01/trace/DB_PRD/indexserver_hana01.30040.rtedump.20261220-231044.003520.oom.trc'})},
      {re:/^(cat|less|more|head|tail)\s+[\s\S]*oom[\s\S]*$/,ev:'readoom',run:()=>({out:oom})},
      {re:/^grep\s+[\s\S]*oom[\s\S]*$/,ev:'readoom',run:(x,m)=>{const w=(m[0].match(/grep\s+(?:-\w+\s+)*["']?([^"'\s]+)/)||[])[1]||'';const lines=oom.split('\n').filter(l=>l.toLowerCase().indexOf(w.toLowerCase())>=0);return {out:lines.length?lines.join('\n'):'(no match)'};}},
      {re:/^cdtrace$/,run:()=>({out:''})}
    ],
    cmds:[
      {re:/^CREATE\s+WORKLOAD\s+CLASS\s+"?(\w+)"?\s+SET\s+([\s\S]+)$/i,run:(x,m)=>{
        const kv={};const re=/'([^']+)'\s*=\s*'([^']*)'/g;let p;while((p=re.exec(m[2])))kv[p[1].toUpperCase()]=p[2];
        const mem=+kv['STATEMENT MEMORY LIMIT'];
        if(!mem) return {err:[null,'Set at least \'STATEMENT MEMORY LIMIT\' (in GB) for this mission.']};
        x.run('INSERT INTO WORKLOAD_CLASSES VALUES (?,?,?,?,?)',[m[1].toUpperCase(),+(kv.PRIORITY||5),+(kv['STATEMENT THREAD LIMIT']||0),mem,'TRUE']);x.ev('wlc');
        return 'Statement executed. Workload class '+m[1].toUpperCase()+' caps each statement at '+mem+' GB.';}},
      {re:/^CREATE\s+WORKLOAD\s+MAPPING\s+"?(\w+)"?\s+WORKLOAD\s+CLASS\s+"?(\w+)"?\s+SET\s+'USER NAME'\s*=\s*'(\w+)'$/i,run:(x,m)=>{
        if(!x.one('SELECT COUNT(*) FROM WORKLOAD_CLASSES WHERE WORKLOAD_CLASS_NAME=?',[m[2].toUpperCase()])) return {err:[null,'workload class '+m[2].toUpperCase()+' does not exist: create it first']};
        x.run('INSERT INTO WORKLOAD_MAPPINGS VALUES (?,?,?,?,?)',[m[1].toUpperCase(),m[2].toUpperCase(),m[3].toUpperCase(),'','TRUE']);
        if(m[3].toUpperCase()==='BI_ADHOC') x.ev('mapped');
        return 'Statement executed. New statements from user '+m[3].toUpperCase()+' run in class '+m[2].toUpperCase()+'.'+(m[3].toUpperCase()==='BI_ADHOC'?'':' (Is that the user who caused the OOM?)');}}
    ],
    snippets:[
      {l:'Low-memory unloads',c:"SELECT UNLOAD_TIME, TABLE_NAME, COLUMN_NAME, REASON\nFROM M_CS_UNLOADS WHERE REASON = 'LOW MEMORY'\nORDER BY UNLOAD_TIME;"},
      {l:'Find OOM dumps',c:'ls -ltr /usr/sap/PRD/HDB00/hana01/trace/DB_PRD/*oom*.trc'},
      {l:'Read OOM dump',c:'cat /usr/sap/PRD/HDB00/hana01/trace/DB_PRD/indexserver_hana01.30040.rtedump.20261220-231044.003520.oom.trc'},
      {l:'Expensive statements',c:'SELECT START_TIME, DB_USER, APPLICATION_NAME,\n  ROUND(MEMORY_SIZE/1024/1024/1024, 1) AS MEM_GB, ERROR_TEXT, STATEMENT_STRING\nFROM M_EXPENSIVE_STATEMENTS ORDER BY MEMORY_SIZE DESC;'},
      {l:'Cap class',c:"CREATE WORKLOAD CLASS \"WC_ADHOC\" SET 'PRIORITY' = '3', 'STATEMENT MEMORY LIMIT' = '40';"},
      {l:'Map user',c:"CREATE WORKLOAD MAPPING \"WM_ADHOC\" WORKLOAD CLASS \"WC_ADHOC\" SET 'USER NAME' = 'BI_ADHOC';"}
    ],
    steps:[
      {id:'unl',do:'Check what HANA did just before the OOM.',hint:"M_CS_UNLOADS with REASON = 'LOW MEMORY'.",need:'q:M_CS_UNLOADS',
        ask:{q:'What do unloads right before 23:10 tell you?',o:['HANA was under memory pressure for about a minute before the OOM','Someone unloaded tables by hand','The tables were too small to keep'],a:0,x:'HANA first unloads columns to make room. Low-memory unloads are the early warning sign; the OOM is the last step.'}},
      {id:'ls',do:'Find the OOM dump file in the trace directory.',hint:'ls -ltr on the trace directory with *oom*.trc',need:'lsoom'},
      {id:'read',do:'Read the dump: who used the memory, and who merely asked last?',hint:'cat the .oom.trc file. Read [IPMM_MEMORY] and [STATEMENT_MEMORY].',need:'readoom',
        ask:{q:'What is the honest summary?',o:['A 268 GB BI join filled memory; the T001 lookup just asked for 2 MB at the wrong moment','The T001 lookup leaked memory','The column store is simply too big for this host'],a:0,x:'The failing statement is the victim. The top allocator (JoinEvaluator, 271 GB) and the top statement (BI_ADHOC, 268 GB) are the cause.'}},
      {id:'es',do:'Confirm it in the expensive statements trace.',hint:'Sort M_EXPENSIVE_STATEMENTS by MEMORY_SIZE.',need:'q:M_EXPENSIVE_STATEMENTS'},
      {id:'cap',do:'Cap memory for BI_ADHOC so it cannot take the system down again.',hint:'Create a workload class with STATEMENT MEMORY LIMIT, then map user BI_ADHOC to it.',need:'mapped'}
    ],
    take:'In an OOM, the failing statement is usually the victim. Read the dump (top allocators and top statements), confirm in M_EXPENSIVE_STATEMENTS, and cap the culprit with a workload class or statement_memory_limit.'
  };
})();

/* ---------- s3_cpu_wlm: CPU saturation and workload classes ---------- */
SBX_MISSIONS.s3_cpu_wlm={
  t:'CPU at 100% whenever BI reports run',
  brief:'Every morning at 10 the ERP gets sluggish and CPU hits 100%. Find which workload owns the threads and put it in its lane with a workload class, without hurting ERP.',
  views:{
    M_SERVICE_THREADS:SBXv('M_SERVICE_THREADS',(function(){
      const r=[];for(let i=0;i<88;i++)r.push(['hana01',30040,'indexserver',51000+i,'JobWorker','calculate','JoinEvaluator','Running',4100+i*3,'','',412300+(i%4),'BI_REPORT_USER','','','b81f4c90d1e7']);
      for(let i=0;i<9;i++)r.push(['hana01',30040,'indexserver',52000+i,'SqlExecutor','ExecutePrepared','SELECT ... FROM ACDOCA','Running',40+i,'','',300200+i,'SAPHANADB','DIA'+i,'','5e9c11aa03b2']);
      for(let i=0;i<3;i++)r.push(['hana01',30040,'indexserver',52100+i,'SqlExecutor','ExecutePrepared','UPDATE VBAK','Semaphore Wait',900,'','',300300+i,'SAPHANADB','UPD'+i,'JobexWaitQueue','7d0e2f11c4a8']);
      return r;})(),'IS_ACTIVE TEXT DEFAULT \'TRUE\''),
    M_HOST_RESOURCE_UTILIZATION:{cols:'HOST TEXT, TOTAL_CPU_USER_TIME REAL, TOTAL_CPU_SYSTEM_TIME REAL, TOTAL_CPU_IDLE_TIME REAL',rows:[['hana01',97,2,1]]},
    WORKLOAD_CLASSES:{cols:'WORKLOAD_CLASS_NAME TEXT, PRIORITY INTEGER, STATEMENT_THREAD_LIMIT INTEGER, STATEMENT_MEMORY_LIMIT INTEGER, IS_ENABLED TEXT',rows:[]},
    WORKLOAD_MAPPINGS:{cols:'WORKLOAD_MAPPING_NAME TEXT, WORKLOAD_CLASS_NAME TEXT, USER_NAME TEXT, APPLICATION_NAME TEXT, IS_ENABLED TEXT',rows:[]}
  },
  init:x=>{x.run("UPDATE M_SERVICE_THREADS SET IS_ACTIVE='TRUE'");},
  after:x=>{if(x.has('mapped')&&x.last.indexOf('M_SERVICE_THREADS')>=0&&x.has('calm'))x.ev('verify');},
  tiles:[
    {k:'CPU busy',f:x=>{const r=x.q('SELECT TOTAL_CPU_USER_TIME+TOTAL_CPU_SYSTEM_TIME FROM M_HOST_RESOURCE_UTILIZATION')[0][0];return {v:Math.round(r)+'%',pct:r,lvl:r>90?'bad':r>70?'warn':'ok'};}},
    {k:'BI threads',f:x=>{const n=x.one("SELECT COUNT(*) FROM M_SERVICE_THREADS WHERE USER_NAME='BI_REPORT_USER'");return {v:n,lvl:n>40?'bad':'ok'};}}
  ],
  cmds:[
    {re:/^CREATE\s+WORKLOAD\s+CLASS\s+"?(\w+)"?\s+SET\s+([\s\S]+)$/i,run:(x,m)=>{
      const kv={};const re=/'([^']+)'\s*=\s*'([^']*)'/g;let p;while((p=re.exec(m[2])))kv[p[1].toUpperCase()]=p[2];
      const pr=+(kv.PRIORITY===undefined?5:kv.PRIORITY), th=+(kv['STATEMENT THREAD LIMIT']||0), mem=+(kv['STATEMENT MEMORY LIMIT']||0);
      if(pr<0||pr>9) return {err:[null,'invalid workload class property: PRIORITY must be 0 to 9']};
      if(!th) return {err:[null,'For this mission, set \'STATEMENT THREAD LIMIT\' so BI cannot take every core.']};
      x.run('INSERT INTO WORKLOAD_CLASSES VALUES (?,?,?,?,?)',[m[1].toUpperCase(),pr,th,mem,'TRUE']);x.st.th=th;x.ev('wlc');
      return 'Statement executed. Class '+m[1].toUpperCase()+': priority '+pr+(pr>=5?' (not lower than ERP\'s default 5: consider 3)':'')+', '+th+' threads per statement'+(mem?', '+mem+' GB per statement':'')+'.';}},
    {re:/^CREATE\s+WORKLOAD\s+MAPPING\s+"?(\w+)"?\s+WORKLOAD\s+CLASS\s+"?(\w+)"?\s+SET\s+'(USER NAME|APPLICATION NAME)'\s*=\s*'([^']+)'$/i,run:(x,m)=>{
      if(!x.one('SELECT COUNT(*) FROM WORKLOAD_CLASSES WHERE WORKLOAD_CLASS_NAME=?',[m[2].toUpperCase()])) return {err:[null,'workload class '+m[2].toUpperCase()+' does not exist: create it first']};
      const isU=m[3].toUpperCase()==='USER NAME';
      x.run('INSERT INTO WORKLOAD_MAPPINGS VALUES (?,?,?,?,?)',[m[1].toUpperCase(),m[2].toUpperCase(),isU?m[4].toUpperCase():'',isU?'':m[4],'TRUE']);
      if(isU&&m[4].toUpperCase()==='BI_REPORT_USER'){x.ev('mapped');
        x.later(3000,x=>{const th=x.st.th||16;x.run("DELETE FROM M_SERVICE_THREADS WHERE USER_NAME='BI_REPORT_USER' AND THREAD_ID >= ?",[51000+th]);x.run("UPDATE M_SERVICE_THREADS SET THREAD_STATE='Running', LOCK_WAIT_NAME='' WHERE THREAD_STATE='Semaphore Wait'");x.run('UPDATE M_HOST_RESOURCE_UTILIZATION SET TOTAL_CPU_USER_TIME=54, TOTAL_CPU_SYSTEM_TIME=3, TOTAL_CPU_IDLE_TIME=43');x.ev('calm');return 'The BI statements restarted under the new class. CPU dropped to 57%. Check the threads again.';});
        return 'Statement executed. New statements of BI_REPORT_USER use the class (running ones keep their old settings until they finish).';}
      return 'Statement executed.'+(isU?' Is '+m[4]+' the user that owns the threads?':'');}}
  ],
  snippets:[
    {l:'Threads by owner',c:"SELECT USER_NAME, THREAD_TYPE, THREAD_STATE, STATEMENT_HASH, COUNT(*) AS THREADS\nFROM M_SERVICE_THREADS WHERE IS_ACTIVE = 'TRUE'\nGROUP BY USER_NAME, THREAD_TYPE, THREAD_STATE, STATEMENT_HASH\nORDER BY THREADS DESC;"},
    {l:'Create class',c:"CREATE WORKLOAD CLASS \"WC_BI_REPORTS\"\n  SET 'PRIORITY' = '3', 'STATEMENT THREAD LIMIT' = '16', 'STATEMENT MEMORY LIMIT' = '40';"},
    {l:'Map user',c:"CREATE WORKLOAD MAPPING \"WM_BI_USER\" WORKLOAD CLASS \"WC_BI_REPORTS\"\n  SET 'USER NAME' = 'BI_REPORT_USER';"},
    {l:'Classes',c:'SELECT * FROM WORKLOAD_CLASSES;'}
  ],
  steps:[
    {id:'thr',do:'Find who owns the busy threads.',hint:'Group M_SERVICE_THREADS by USER_NAME, THREAD_TYPE and STATEMENT_HASH.',need:'q:M_SERVICE_THREADS',
      ask:{q:'What is eating the CPU?',o:['88 JobWorker threads of one BI statement','9 ERP SqlExecutor threads','3 update threads waiting on a semaphore'],a:0,x:'One analytical statement fans out into 88 parallel JobWorkers and takes nearly every core. The ERP threads are the victims waiting their turn.'}},
    {id:'wlc',do:'Create a workload class that limits threads per statement and lowers priority.',hint:'Use the "Create class" snippet. PRIORITY 0 to 9 (default 5), STATEMENT THREAD LIMIT in threads, STATEMENT MEMORY LIMIT in GB.',need:'wlc'},
    {id:'map',do:'Map BI_REPORT_USER to the class.',hint:'Use the "Map user" snippet.',need:'mapped'},
    {id:'ver',do:'Verify: look at the threads again after the BI statements restart.',hint:'Re-run the "Threads by owner" query after the message.',need:'verify',
      ask:{q:'What changed?',o:['BI is capped at 16 threads and ERP threads run freely','BI is blocked completely','Nothing: classes only apply after a restart'],a:0,x:'Workload classes apply to new statements without a restart. BI still runs, just in its lane.'}}
  ],
  take:'Find the owner in M_SERVICE_THREADS (group by statement hash and user), then use a workload class (priority, thread limit, memory limit) plus a mapping. Throttle the noisy workload; do not take cores away from everyone.'
};

/* ---------- s3_disk_rs: data volume does not shrink ---------- */
SBX_MISSIONS.s3_disk_rs={
  t:'Archived 500 GB, but /hana/data is still 92% full',
  brief:'Sunday 22:00 maintenance window. The archiving project deleted 500 GB of old data last week, yet df still shows /hana/data 92% full. Give the space back to the filesystem, safely.',
  views:{
    M_VOLUME_FILES:SBXv('M_VOLUME_FILES',[['hana01',30040,3,'DATA','/hana/data/PRD/mnt00001/hdb00003.00003/datavolume_0000.dat',610*SBX_G,1880*SBX_G],['hana01',30040,3,'LOG','/hana/log/PRD/mnt00001/hdb00003.00003/logsegment_000_00000040.dat',1*SBX_G,1*SBX_G]]),
    M_SNAPSHOTS:{cols:'HOST TEXT, PORT INTEGER, ID INTEGER, TIMESTAMP TEXT, FOR_BACKUP TEXT',rows:[['hana01',30040,1766050211,SBXT(4320),'TRUE']]},
    M_BACKUP_CATALOG:SBXv('M_BACKUP_CATALOG',[[9500,'data snapshot',1766050211,SBXT(4320),null,'prepared','pre-upgrade snapshot (storage team)','','PRD'],[9480,'complete data backup',1766000000,SBXT(1990),SBXT(1940),'successful','','<ok>','PRD']]),
    M_DISKS:SBXv('M_DISKS',[['hana01','/hana/data/PRD/','DATA',2048*SBX_G,1880*SBX_G,'xfs']])
  },
  tiles:[{k:'/hana/data (filesystem)',f:x=>{const r=x.q("SELECT USED_SIZE, TOTAL_SIZE FROM M_DISKS WHERE USAGE_TYPE='DATA'")[0];const p=Math.round(100*r[0]/r[1]);return {v:p+'%',pct:p,lvl:p>85?'bad':'ok'};}},{k:'Payload in data volume',f:()=>({v:'610 GB'})}],
  cmds:[
    {re:/^ALTER\s+SYSTEM\s+RECLAIM\s+DATAVOLUME\s+('([\w.-]+):(\d+)'\s+)?(\d+)\s+DEFRAGMENT$/i,run:(x,m)=>{
      const pct=+m[4];
      if(m[1]&&(m[2]!=='hana01'||m[3]!=='30040')) return {err:[2,'general error: no service with host:port '+m[2]+':'+m[3]+' in this database (the tenant indexserver is hana01:30040)']};
      if(pct<105) return {err:[2,'general error: overhead percentage must be at least 105']};
      x.ev('try');
      if(x.one('SELECT COUNT(*) FROM M_SNAPSHOTS')) return {err:[2,'general error: RECLAIM DATAVOLUME cannot shrink volume while data snapshot is active']};
      const nt=610*SBX_G*pct/100;x.run("UPDATE M_VOLUME_FILES SET TOTAL_SIZE=? WHERE FILE_TYPE='DATA'",[nt]);x.run("UPDATE M_DISKS SET USED_SIZE=? WHERE USAGE_TYPE='DATA'",[nt]);x.ev('reclaimed');
      return 'Statement executed. Data volume shrunk from 1880 GB to '+(nt/SBX_G).toFixed(0)+' GB ('+pct+'% of payload). Expect heavy I/O while it runs, which is why it belongs in a quiet window.'+(pct<115?' A very tight overhead makes the volume grow again soon.':'');}},
    {re:/^BACKUP\s+DATA\s+(FOR\s+FULL\s+SYSTEM\s+)?CLOSE\s+SNAPSHOT\s+BACKUP_ID\s+(\d+)\s+(SUCCESSFUL|UNSUCCESSFUL)(\s+'[^']*')?$/i,run:(x,m)=>{
      if(+m[2]!==1766050211) return {err:[null,'no open snapshot with BACKUP_ID '+m[2]]};
      x.run('DELETE FROM M_SNAPSHOTS');x.run("UPDATE M_BACKUP_CATALOG SET STATE_NAME=?, SYS_END_TIME=? WHERE ENTRY_ID=9500",[m[3].toUpperCase()==='SUCCESSFUL'?'successful':'failed',x.now()]);x.ev('closed');
      return 'Statement executed. Snapshot '+m[2]+' closed as '+m[3].toUpperCase()+'. Its pinned pages are released.';}}
  ],
  sh:[{re:/^df(\s+-h)?(\s+\S+)?$/,ev:'df',run:x=>{const u=x.one("SELECT USED_SIZE FROM M_DISKS WHERE USAGE_TYPE='DATA'")/SBX_G;return {out:'Filesystem                Size  Used Avail Use% Mounted on\n/dev/mapper/vg_data-data  2.0T  '+(u>1000?(u/1024).toFixed(1)+'T':u.toFixed(0)+'G')+'  '+(2048-u).toFixed(0)+'G  '+Math.round(100*u/2048)+'% /hana/data'};}}],
  snippets:[
    {l:'Disk (shell)',c:'df -h /hana/data'},
    {l:'Volume files',c:'SELECT FILE_TYPE, ROUND(USED_SIZE/1024/1024/1024, 0) AS USED_GB,\n  ROUND(TOTAL_SIZE/1024/1024/1024, 0) AS FILE_GB\nFROM M_VOLUME_FILES;'},
    {l:'Reclaim',c:"ALTER SYSTEM RECLAIM DATAVOLUME 'hana01:30040' 120 DEFRAGMENT;"},
    {l:'Open snapshots',c:'SELECT * FROM M_SNAPSHOTS;'},
    {l:'Snapshot in catalog',c:"SELECT ENTRY_ID, ENTRY_TYPE_NAME, BACKUP_ID, SYS_START_TIME, STATE_NAME, COMMENT\nFROM M_BACKUP_CATALOG ORDER BY SYS_START_TIME DESC;"}
  ],
  steps:[
    {id:'df',do:'Confirm what Linux sees.',hint:'df -h /hana/data',need:'df'},
    {id:'vf',do:'Compare the data volume file size with what is really used inside it.',hint:'Query M_VOLUME_FILES: USED_SIZE vs TOTAL_SIZE.',need:'q:M_VOLUME_FILES',
      ask:{q:'Why did deleting 500 GB not free the filesystem?',o:['The data volume file keeps its size; freed pages are reused inside it','The delete has not been committed','Linux caches the old size'],a:0,x:'HANA does not shrink the data volume on its own. 610 GB is used inside a 1880 GB file. RECLAIM DATAVOLUME moves pages together and truncates the file.'}},
    {id:'try',do:'Run the reclaim with 120% overhead.',hint:"ALTER SYSTEM RECLAIM DATAVOLUME 'hana01:30040' 120 DEFRAGMENT;",need:'try'},
    {id:'snap',do:'It refused. Find what is pinning the old pages.',hint:'Check M_SNAPSHOTS and the snapshot entry in M_BACKUP_CATALOG.',need:'q:M_SNAPSHOTS',
      ask:{q:'What is the blocker?',o:['A storage snapshot prepared 3 days ago that was never closed','A running data backup','Row store fragmentation'],a:0,x:'A prepared snapshot freezes the page state it was taken at, so those pages cannot be moved or released. The storage team forgot to confirm or abandon it.'}},
    {id:'close',do:'The storage team confirms the snapshot was abandoned. Close it as unsuccessful.',hint:"BACKUP DATA FOR FULL SYSTEM CLOSE SNAPSHOT BACKUP_ID 1766050211 UNSUCCESSFUL 'abandoned pre-upgrade snapshot';",need:'closed'},
    {id:'rec',do:'Run the reclaim again and check df.',hint:'Same RECLAIM statement, then df -h.',need:'reclaimed'}
  ],
  take:'Deleting data frees pages inside the volume, not on the filesystem. RECLAIM DATAVOLUME (105 to 120% overhead, quiet window) shrinks the file, and an open snapshot blocks it. Check M_SNAPSHOTS first.'
};

/* ---------- s3_linux: OS settings after an upgrade ---------- */
(function(){
  const ver=x=>'   SAPNote, Version | Parameter                    | Expected   | Override | Actual     | Compliant\n'+
    '  ------------------+------------------------------+------------+----------+------------+-----------\n'+
    '   2684254, 15       | THP                          | never      |          | '+(x.st.fixed?'never      | yes':'always     | no ')+'\n'+
    '   2684254, 15       | kernel.numa_balancing        | 0          |          | '+(x.st.fixed?'0          | yes':'1          | no ')+'\n'+
    '   2684254, 15       | KSM                          | 0          |          | 0          | yes\n'+
    '   2684254, 15       | energy_perf_bias             | performance|          | '+(x.st.fixed?'performance| yes':'normal     | no ')+'\n\n'+
    (x.st.fixed?'[NOTICE] The running system is currently well-tuned according to all of the enabled notes.':'[NOTICE] The parameters listed above have deviated from the specified notes.');
  SBX_MISSIONS.s3_linux={
    t:'Random CPU spikes after the Linux upgrade',
    brief:'Since last weekend\'s SLES service pack upgrade, HANA shows random high system CPU and short query stalls. No SQL changed. You have a root shell on hana01. Check the OS tuning the HANA way.',
    prompt:'root@hana01:~#',
    views:{M_NUMA_NODES:{cols:'HOST TEXT, NODE_ID INTEGER, ACTIVE_LOGICAL_CORE_COUNT INTEGER, MEMORY_SIZE REAL',rows:[['hana01',0,48,512*SBX_G],['hana01',1,48,512*SBX_G]]}},
    init:x=>{x.st.fixed=false;x.st.prompt='root@hana01:~#';x.st.conn='hana01 (root shell)';},
    tiles:[{k:'THP',f:x=>({v:x.st.fixed?'never':'always',lvl:x.st.fixed?'ok':'bad'})},{k:'numa_balancing',f:x=>({v:x.st.fixed?'0':'1',lvl:x.st.fixed?'ok':'bad'})}],
    sh:[
      {re:/^cat\s+\/sys\/kernel\/mm\/transparent_hugepage\/enabled$/,ev:'thp',run:x=>({out:x.st.fixed?'always madvise [never]':'[always] madvise never'})},
      {re:/^sysctl\s+[\s\S]*(numa_balancing|swappiness)[\s\S]*$/,ev:'sysctl',run:(x,m)=>({out:(m[0].indexOf('numa')>=0?'kernel.numa_balancing = '+(x.st.fixed?0:1)+'\n':'')+(m[0].indexOf('swappiness')>=0?'vm.swappiness = 60':'')})},
      {re:/^saptune\s+solution\s+verify(\s+HANA)?$/,run:x=>{x.ev(x.st.fixed?'reverify':'verify');return {out:ver(x),bad:!x.st.fixed};}},
      {re:/^saptune\s+solution\s+(apply|change)\s+HANA$/,run:x=>{if(!x.has('verify'))return {out:'Verify first so you know what you are changing: saptune solution verify HANA',bad:true};x.st.fixed=true;x.ev('apply');return {out:'All tuning for the solution HANA has been applied.\n(saptune.service keeps it across reboots; check with saptune service status.)'};}},
      {re:/^saptune\s+service\s+(status|enablestart)$/,run:()=>({out:'saptune.service: enabled/active\nconfigured solution: HANA'})},
      {re:/^echo\s+never\s*>\s*\/sys\/kernel\/mm\/transparent_hugepage\/enabled$/,run:()=>({out:'Changed for now, but lost at the next reboot and not tracked. Let saptune own OS settings: saptune solution apply HANA',bad:true})},
      {re:/^free(\s+-[hgm])?$/,run:()=>({out:'               total        used        free      shared  buff/cache   available\nMem:          1.0Ti       958Gi        11Gi        22Gi        55Gi        49Gi\nSwap:          2.0Gi       0.1Gi       1.9Gi'})}
    ],
    snippets:[
      {l:'THP',c:'cat /sys/kernel/mm/transparent_hugepage/enabled'},
      {l:'Kernel params',c:'sysctl kernel.numa_balancing vm.swappiness'},
      {l:'Verify',c:'saptune solution verify HANA'},
      {l:'Apply',c:'saptune solution apply HANA'},
      {l:'Memory',c:'free -h'},
      {l:'NUMA nodes (SQL)',c:'SELECT NODE_ID, ACTIVE_LOGICAL_CORE_COUNT, ROUND(MEMORY_SIZE/1024/1024/1024, 0) AS MEM_GB FROM M_NUMA_NODES;'}
    ],
    steps:[
      {id:'thp',do:'Check Transparent Huge Pages.',hint:'cat /sys/kernel/mm/transparent_hugepage/enabled',need:'thp',
        ask:{q:'[always] madvise never means what?',o:['THP is on for everything: wrong for HANA, it should be never','THP is off','Only HANA uses THP'],a:0,x:'The value in brackets is active. HANA wants never: THP compaction causes exactly these system-CPU spikes and stalls.'}},
      {id:'sys',do:'Check NUMA balancing.',hint:'sysctl kernel.numa_balancing vm.swappiness',need:'sysctl',
        ask:{q:'kernel.numa_balancing = 1 means what for HANA?',o:['The kernel moves HANA memory between sockets behind its back; HANA wants 0','It is required for 2-socket servers','It only affects swap'],a:0,x:'HANA places memory by NUMA node itself. Automatic balancing fights it and costs cross-socket latency.'}},
      {id:'ver',do:'Let saptune list every deviation from the SAP note.',hint:'saptune solution verify HANA',need:'verify'},
      {id:'app',do:'Re-apply the HANA tuning solution (the upgrade reset it).',hint:'saptune solution apply HANA',need:'apply'},
      {id:'re',do:'Verify again.',hint:'saptune solution verify HANA',need:'reverify'}
    ],
    take:'After any OS change, verify the HANA tuning: THP never, numa_balancing 0, the SAP note solution applied by saptune (or tuned on RHEL). Do not hand-echo kernel settings; they vanish at reboot.'
  };
})();
