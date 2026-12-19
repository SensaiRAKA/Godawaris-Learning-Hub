/* SANDBOX MISSIONS: Stage 7 (monitoring, SQL performance, threads & ABAP, traces & support, consistency) */

/* ---------- s7_alerts: morning health check ---------- */
(function(){
  const al=[];
  for(let i=0;i<46;i++)al.push([SBXT(30+i*25),79,2,'hana01','Configuration parameter mismatch between layers: [indexserver.ini] [sql] plan_cache_size']);
  for(let i=0;i<31;i++)al.push([SBXT(40+i*40),27,2,'hana01','Record count of non-partitioned column table SAPHANADB.ZLOG_HIST exceeds 300,000,000']);
  al.push([SBXT(12),2,4,'hana01','Log volume /hana/log on hana01: 93% used']);
  al.push([SBXT(65),2,3,'hana01','Log volume /hana/log on hana01: 86% used']);
  al.push([SBXT(300),65,3,'hana01','Long-running uncommitted write transaction: 4 h, connection 410221']);
  SBX_MISSIONS.s7_alerts={
    t:'Morning check: 80 alerts, and the graphs stopped on Friday',
    brief:'Monday 09:05. The on-call phone stayed quiet all weekend, the cockpit shows 80 open alerts, and the memory graphs are flat since Friday. Do the morning health check the senior way: find what matters, and why monitoring went blind.',
    conn:'PRD tenant (DBA_ADMIN)',
    views:{
      M_SYSTEM_OVERVIEW:{cols:'SECTION TEXT, NAME TEXT, STATUS TEXT, VALUE TEXT',rows:[
        ['System','Instance ID','','PRD'],['System','Version','','2.00.079.00.1726130210'],['Services','All Started','OK','Yes'],
        ['Memory','Memory','OK','Physical 1024 GB, Allocation Limit 980 GB, Used 611 GB'],['Disk','Data','OK','Size 2.0 TB, Used 41%'],['Disk','Log','ERROR','Size 512 GB, Used 93%'],
        ['Statistics','Alerts','ERROR','80 alerts, 1 high'],['Backup','Last Data Backup','OK','2026-12-21 01:00']]},
      '_SYS_STATISTICS.STATISTICS_CURRENT_ALERTS':{cols:'ALERT_TIMESTAMP TEXT, ALERT_ID INTEGER, ALERT_RATING INTEGER, ALERT_HOST TEXT, ALERT_DETAILS TEXT',rows:al},
      '_SYS_STATISTICS.HOST_SERVICE_MEMORY':{cols:'SNAPSHOT_ID TEXT, SERVER_TIMESTAMP TEXT, HOST TEXT, SERVICE_NAME TEXT, TOTAL_MEMORY_USED_SIZE REAL',rows:(function(){const r=[];for(let i=0;i<6;i++){const t=SBXT(3*1440+180+i*60);r.push([t,t,'hana01','indexserver',(598-i*3)*SBX_G]);}return r;})()},
      '_SYS_STATISTICS.STATISTICS_OBJECTS':{cols:'ID INTEGER, NAME TEXT, TYPE TEXT',rows:[[5000,'Collector_Host_Service_Memory','Collector'],[5001,'Collector_Host_Column_Tables_Part_Size','Collector'],[5024,'Collector_Host_Volume_IO_Total_Statistics','Collector'],[2,'Alert_Disk_Usage','Alert']]},
      '_SYS_STATISTICS.STATISTICS_SCHEDULE':{cols:'ID INTEGER, STATUS TEXT, INTERVALLENGTH INTEGER, LATEST_START_SERVERTIME TEXT, LATEST_EXCEPTION_TEXT TEXT',rows:[
        [5000,'Inactive',60,SBXT(3*1440+180),'deactivated after repeated errors: [4] cannot allocate enough memory'],[5001,'Inactive',3600,SBXT(3*1440+200),'deactivated after repeated errors: [4] cannot allocate enough memory'],
        [5024,'Idle',60,SBXT(1),''],[2,'Idle',3600,SBXT(30),'']]}
    },
    after:x=>{if(x.has('react')&&x.last.indexOf('_SYS_STATISTICS.HOST_SERVICE_MEMORY')>=0&&x.st.fresh)x.ev('fresh');},
    tiles:[
      {k:'High alerts',f:x=>({v:x.one('SELECT COUNT(*) FROM _SYS_STATISTICS__STATISTICS_CURRENT_ALERTS WHERE ALERT_RATING>=4'),s:'of 80 open',lvl:'bad'})},
      {k:'Collectors',f:x=>{const n=x.one("SELECT COUNT(*) FROM _SYS_STATISTICS__STATISTICS_SCHEDULE WHERE STATUS='Inactive'");return {v:n?n+' inactive':'all running',lvl:n?'bad':'ok'};}}
    ],
    cmds:[
      {re:/^UPDATE\s+"?_SYS_STATISTICS"?\."?STATISTICS_SCHEDULE"?\s+SET\s+STATUS\s*=\s*'(\w+)'\s+WHERE\s+ID\s*(=\s*(\d+)|IN\s*\(([\d,\s]+)\))$/i,run:(x,m)=>{
        if(m[1]!=='Idle') return {err:[null,"Set STATUS = 'Idle': the scheduler then picks the collector up again."]};
        const ids=m[3]?[+m[3]]:m[4].split(',').map(s=>+s.trim());
        ids.forEach(i=>x.run("UPDATE _SYS_STATISTICS__STATISTICS_SCHEDULE SET STATUS='Idle', LATEST_EXCEPTION_TEXT='' WHERE ID=?",[i]));
        if(!x.one("SELECT COUNT(*) FROM _SYS_STATISTICS__STATISTICS_SCHEDULE WHERE STATUS='Inactive'")){
          x.ev('react');
          x.later(2500,y=>{y.st.fresh=true;const t=y.now();y.run('INSERT INTO _SYS_STATISTICS__HOST_SERVICE_MEMORY VALUES (?,?,?,?,?)',[t,t,'hana01','indexserver',611*SBX_G]);return 'Collector_Host_Service_Memory ran: a new snapshot is in HOST_SERVICE_MEMORY.';});}
        return ids.length+' row(s) updated.';}}
    ],
    snippets:[
      {l:'System overview',c:'SELECT SECTION, NAME, STATUS, VALUE FROM M_SYSTEM_OVERVIEW;'},
      {l:'Alerts by type',c:'SELECT ALERT_ID, ALERT_RATING, COUNT(*) AS CNT, MAX(ALERT_DETAILS) AS EXAMPLE\nFROM _SYS_STATISTICS.STATISTICS_CURRENT_ALERTS\nGROUP BY ALERT_ID, ALERT_RATING ORDER BY ALERT_RATING DESC, CNT DESC;'},
      {l:'Latest memory snapshots',c:'SELECT TOP 5 SERVER_TIMESTAMP, SERVICE_NAME, ROUND(TOTAL_MEMORY_USED_SIZE/1024/1024/1024, 1) AS USED_GB\nFROM _SYS_STATISTICS.HOST_SERVICE_MEMORY ORDER BY SERVER_TIMESTAMP DESC;'},
      {l:'Inactive collectors',c:"SELECT o.ID, o.NAME, s.STATUS, s.LATEST_EXCEPTION_TEXT\nFROM _SYS_STATISTICS.STATISTICS_OBJECTS o JOIN _SYS_STATISTICS.STATISTICS_SCHEDULE s ON o.ID = s.ID\nWHERE s.STATUS = 'Inactive';"},
      {l:'Reactivate',c:"UPDATE _SYS_STATISTICS.STATISTICS_SCHEDULE SET STATUS = 'Idle' WHERE ID IN (5000, 5001);"}
    ],
    steps:[
      {id:'ov',do:'Get the one-screen overview.',hint:'M_SYSTEM_OVERVIEW',need:'q:M_SYSTEM_OVERVIEW'},
      {id:'al',do:'Group the 80 alerts by type and rating.',hint:'The "Alerts by type" snippet.',need:'q:_SYS_STATISTICS.STATISTICS_CURRENT_ALERTS',
        ask:{q:'What do you act on first?',o:['The rating-4 log volume alert at 93%: it can stop PRD today','The 46 parameter-mismatch alerts, because there are most of them','Close all alerts and start fresh'],a:0,x:'Rating 4 is high. 77 of 80 alerts are two noisy recurring rules: fix or tune those later so real alerts stand out, and page on log full, backup failure, OOM and replication errors.'}},
      {id:'mem',do:'Check why the memory graphs are flat.',hint:'Latest snapshots in _SYS_STATISTICS.HOST_SERVICE_MEMORY.',need:'q:_SYS_STATISTICS.HOST_SERVICE_MEMORY',
        ask:{q:'The newest snapshot is from Friday. What does that mean?',o:['The collector stopped, so history and some alerts are missing since Friday','Memory has not changed since Friday','The cockpit cache is stale'],a:0,x:'The statistics service collects and alerts from these tables. A stopped collector is silent monitoring, which is worse than a red alert.'}},
      {id:'col',do:'Find the stopped collectors and why.',hint:'Join STATISTICS_OBJECTS and STATISTICS_SCHEDULE, STATUS = Inactive.',need:'q:_SYS_STATISTICS.STATISTICS_SCHEDULE'},
      {id:'re',do:'The memory issue from Friday is solved. Reactivate both collectors.',hint:"UPDATE _SYS_STATISTICS.STATISTICS_SCHEDULE SET STATUS = 'Idle' WHERE ID IN (5000, 5001);",need:'react'},
      {id:'ok',do:'Confirm fresh data arrives.',hint:'Wait a few seconds, then the latest snapshots again.',need:'fresh'}
    ],
    take:'Morning check: overview first, then alerts grouped by rating and type; act on high ratings, fix noisy rules later. Flat graphs mean a collector stopped: check STATISTICS_SCHEDULE, fix the cause, set it back to Idle, and confirm new snapshots.'
  };
})();

/* ---------- s7_sql_perf: plan cache thrash and the expensive statements trace ---------- */
(function(){
  const pc=[];
  for(let i=0;i<14;i++)pc.push(['a1'+String(i).padStart(30,'0'),"SELECT PRICE FROM PRICING.CONDITIONS WHERE MATNR = '"+(400100+i*7)+"' AND KUNNR = '"+(77000+i)+"'",1,812000,812000,2.1e6,'PRICING_SVC']);
  pc.push(['9a4f10c2e81b40d11c8a9b77e1234567','SELECT * FROM SALES.ORDERS WHERE ORDER_DATE = ?',482190,18940221000,39279,9.1e11,'SAPHANADB']);
  pc.push(['5e9c11aa03b2d0f1e2a3b4c5d6e7f809','SELECT KUNNR, NAME1 FROM SAPHANADB.KNA1 WHERE KUNNR = ?',1900233,1230000000,647,3.1e10,'SAPHANADB']);
  SBX_MISSIONS.s7_sql_perf={
    t:'CPU high, nothing in the expensive statements trace',
    brief:'Since the new pricing service went live, CPU on PRD sits at 70% and the business reports "everything is a bit slower". Someone opened the expensive statements trace and found it empty. Find the CPU, and make sure next time there is evidence.',
    conn:'PRD tenant (DBA_ADMIN)',
    views:{
      M_SQL_PLAN_CACHE_OVERVIEW:{cols:'HOST TEXT, PORT INTEGER, PLAN_CACHE_ENABLED TEXT, PLAN_CACHE_CAPACITY REAL, CACHED_PLAN_SIZE REAL, PLAN_CACHE_HIT_RATIO REAL, EVICTED_PLAN_COUNT INTEGER, CACHED_PLAN_COUNT INTEGER',rows:[['hana01',30040,'TRUE',4*SBX_G,4*SBX_G,0.61,8811402,402117]]},
      M_SQL_PLAN_CACHE:{cols:'STATEMENT_HASH TEXT, STATEMENT_STRING TEXT, EXECUTION_COUNT INTEGER, TOTAL_EXECUTION_TIME REAL, AVG_EXECUTION_TIME REAL, TOTAL_EXECUTION_MEMORY_SIZE REAL, USER_NAME TEXT',rows:pc},
      M_EXPENSIVE_STATEMENTS:{cols:'START_TIME TEXT, DB_USER TEXT, APP_USER TEXT, DURATION_MICROSEC REAL, MEMORY_SIZE REAL, STATEMENT_HASH TEXT, STATEMENT_STRING TEXT',rows:[]},
      M_INIFILE_CONTENTS:SBXv('M_INIFILE_CONTENTS',[['global.ini','DEFAULT','','','expensive_statement','enable','false'],['global.ini','DEFAULT','','','expensive_statement','threshold_duration','1000000']]),
      EXPLAIN_PLAN_TABLE:{cols:'STATEMENT_NAME TEXT, OPERATOR_ID INTEGER, OPERATOR_NAME TEXT, OPERATOR_DETAILS TEXT, TABLE_NAME TEXT, SUBTREE_COST REAL, OUTPUT_SIZE REAL',rows:[]}
    },
    tiles:[
      {k:'Plan cache hit',f:x=>{const h=x.one('SELECT PLAN_CACHE_HIT_RATIO FROM M_SQL_PLAN_CACHE_OVERVIEW');return {v:Math.round(h*100)+'%',lvl:h<0.9?'bad':'ok'};}},
      {k:'Expensive trace',f:x=>{const e=x.one("SELECT VALUE FROM M_INIFILE_CONTENTS WHERE KEY='enable' ORDER BY LAYER_NAME DESC LIMIT 1");return {v:e==='true'?'on':'off',lvl:e==='true'?'ok':'warn'};}}
    ],
    cmds:[
      {re:/^ALTER\s+SYSTEM\s+ALTER\s+CONFIGURATION/i,run:(x,m)=>{
        const c=SBXcfg(m.input);if(!c||!c.pairs.length) return {err:[257,'sql syntax error in ALTER SYSTEM ALTER CONFIGURATION']};
        if(c.pairs.some(p=>p.sec!=='expensive_statement')) return {err:[null,'This mission changes only [expensive_statement] in global.ini.']};
        if(!c.reconf) return {msg:'Written but not active: add WITH RECONFIGURE.',info:true};
        c.pairs.forEach(p=>{x.run("DELETE FROM M_INIFILE_CONTENTS WHERE KEY=? AND LAYER_NAME='SYSTEM'",[p.key]);x.run("INSERT INTO M_INIFILE_CONTENTS VALUES ('global.ini','SYSTEM','','','expensive_statement',?,?)",[p.key,p.val]);});
        const get=k=>x.one("SELECT VALUE FROM M_INIFILE_CONTENTS WHERE KEY=? ORDER BY LAYER_NAME DESC LIMIT 1",[k]);
        const thr=+get('threshold_duration');
        if(thr<100000) return 'Statement executed, but threshold_duration is in MICROseconds: '+thr+' is '+(thr/1000)+' ms. That records almost everything and floods the trace. Use 1000000 to 5000000 (1 to 5 s).';
        if(get('enable')==='true'&&thr>=1000000&&thr<=5000000)x.ev('trace');
        return 'Statement executed. Expensive statements trace: enable '+get('enable')+', threshold '+(thr/1e6)+' s.';}},
      {re:/^EXPLAIN\s+PLAN\s+SET\s+STATEMENT_NAME\s*=\s*'(\w+)'\s+FOR\s+([\s\S]+)$/i,run:(x,m)=>{
        if(!/SALES\.ORDERS/i.test(m[2])) return {err:[null,'Explain the top statement by total time: SELECT * FROM SALES.ORDERS WHERE ORDER_DATE = ...']};
        const n=m[1];x.run('DELETE FROM EXPLAIN_PLAN_TABLE WHERE STATEMENT_NAME=?',[n]);
        [[1,'PROJECT','ORDERS.*','',412.0,52000],[2,'COLUMN SEARCH','ORDERS.*, filter ORDER_DATE','ORDERS',411.9,52000],[3,'COLUMN TABLE','FILTER CONDITION: ORDERS.ORDER_DATE = ...  (no index, 2.1 billion rows)','ORDERS',398.4,52000]].forEach(r=>x.run('INSERT INTO EXPLAIN_PLAN_TABLE VALUES (?,?,?,?,?,?,?)',[n].concat(r)));
        x.ev('explain');return 'Statement executed. Plan stored under '+n+' in EXPLAIN_PLAN_TABLE.';}}
    ],
    snippets:[
      {l:'Plan cache health',c:'SELECT PLAN_CACHE_CAPACITY, CACHED_PLAN_SIZE, PLAN_CACHE_HIT_RATIO, EVICTED_PLAN_COUNT, CACHED_PLAN_COUNT\nFROM M_SQL_PLAN_CACHE_OVERVIEW;'},
      {l:'Top by total time',c:'SELECT TOP 15 STATEMENT_HASH, EXECUTION_COUNT, ROUND(TOTAL_EXECUTION_TIME/1000000, 1) AS TOT_SEC,\n  ROUND(AVG_EXECUTION_TIME/1000, 1) AS AVG_MS, USER_NAME, LEFT(STATEMENT_STRING, 80) AS SQL_TXT\nFROM M_SQL_PLAN_CACHE ORDER BY TOTAL_EXECUTION_TIME DESC;'},
      {l:'Single-use plans',c:'SELECT USER_NAME, COUNT(*) AS PLANS, SUM(EXECUTION_COUNT) AS EXECS\nFROM M_SQL_PLAN_CACHE GROUP BY USER_NAME ORDER BY PLANS DESC;'},
      {l:'Trace settings',c:"SELECT LAYER_NAME, KEY, VALUE FROM M_INIFILE_CONTENTS WHERE SECTION = 'expensive_statement';"},
      {l:'Enable trace',c:"ALTER SYSTEM ALTER CONFIGURATION ('global.ini','SYSTEM')\n  SET ('expensive_statement','enable') = 'true',\n      ('expensive_statement','threshold_duration') = '1000000'\n  WITH RECONFIGURE;"},
      {l:'Explain',c:"EXPLAIN PLAN SET STATEMENT_NAME = 'DIAG_1' FOR\n  SELECT * FROM SALES.ORDERS WHERE ORDER_DATE = '2026-12-19';"},
      {l:'Read the plan',c:"SELECT OPERATOR_ID, OPERATOR_NAME, OPERATOR_DETAILS, SUBTREE_COST, OUTPUT_SIZE\nFROM EXPLAIN_PLAN_TABLE WHERE STATEMENT_NAME = 'DIAG_1' ORDER BY OPERATOR_ID;"}
    ],
    steps:[
      {id:'ov',do:'Check the plan cache health.',hint:'M_SQL_PLAN_CACHE_OVERVIEW',need:'q:M_SQL_PLAN_CACHE_OVERVIEW',
        ask:{q:'Hit ratio 61% and 8.8 million evictions. What is the CPU doing?',o:['Compiling SQL again and again, because plans do not stay in the cache','Running one huge query','Merging delta storage'],a:0,x:'Every cache miss is a full SQL compile. A healthy system sits well above 90%.'}},
      {id:'pc',do:'Look at what fills the cache.',hint:'Top by total time, then plans per user.',need:'q:M_SQL_PLAN_CACHE',
        ask:{q:'PRICING_SVC statements each ran once with different literal values. The fix?',o:['The service must use bind variables (?), so one plan is reused','Double the plan cache size','Clear the plan cache every hour'],a:0,x:'Literals make every statement unique, so each needs its own plan. Bind variables give one plan for all values. A bigger cache only delays the problem.'}},
      {id:'es',do:'Check why the expensive statements trace is empty.',hint:'M_EXPENSIVE_STATEMENTS, then its [expensive_statement] settings.',need:'q:M_EXPENSIVE_STATEMENTS'},
      {id:'tr',do:'Turn the trace on with a 1-second threshold.',hint:"enable = 'true', threshold_duration = '1000000' (microseconds)",need:'trace'},
      {id:'ex',do:'The top statement by total time is SALES.ORDERS. Explain its plan.',hint:'The "Explain" snippet, then "Read the plan".',need:'q:EXPLAIN_PLAN_TABLE',
        ask:{q:'What does the plan show?',o:['A filter on ORDER_DATE over 2.1 billion rows, run 482,000 times: worth an index or a smaller query','A join problem','Nothing, the plan is fine'],a:0,x:'Fast per call (39 ms) but by far the most total time. High-frequency statements often matter more than the one slow report.'}}
    ],
    take:'High CPU with no slow query: check the plan cache hit ratio and look for single-use literal SQL. Rank M_SQL_PLAN_CACHE by total time, keep the expensive statements trace on (threshold in microseconds), and read plans with EXPLAIN PLAN or PlanViz.'
  };
})();

/* ---------- s7_thr_abap: blocked transactions and the ABAP user behind SAPHANADB ---------- */
(function(){
  const bt=[];for(let i=0;i<41;i++)bt.push(['hana01',30040,88900+i,88812,1200-i*20,'SAPHANADB','VBAK','RECORD_LOCK','EXCLUSIVE']);
  SBX_MISSIONS.s7_thr_abap={
    t:'Sales orders hang: "user SAPHANADB is blocking"',
    brief:'Order entry is frozen. You told Basis "SAPHANADB is blocking", and they answered: "all 2,000 users are SAPHANADB, who is it?". Give them an answer they can act on in SM50, then clear the block properly.',
    conn:'PRD tenant (DBA_ADMIN)',
    views:{
      M_BLOCKED_TRANSACTIONS:{cols:'HOST TEXT, PORT INTEGER, BLOCKED_TRANSACTION_ID INTEGER, LOCK_OWNER_TRANSACTION_ID INTEGER, BLOCKED_TIME REAL, WAITING_SCHEMA_NAME TEXT, WAITING_TABLE_NAME TEXT, LOCK_TYPE TEXT, LOCK_MODE TEXT',rows:bt},
      M_TRANSACTIONS:{cols:'HOST TEXT, PORT INTEGER, TRANSACTION_ID INTEGER, CONNECTION_ID INTEGER, TRANSACTION_STATUS TEXT, START_TIME TEXT, UPDATE_TRANSACTION_ID INTEGER',rows:[['hana01',30040,88812,599810,'ACTIVE',SBXT(41),770012]]},
      M_CONNECTIONS:{cols:'HOST TEXT, PORT INTEGER, CONNECTION_ID INTEGER, CONNECTION_STATUS TEXT, USER_NAME TEXT, CLIENT_HOST TEXT, CLIENT_PID INTEGER, START_TIME TEXT, IDLE_TIME REAL, TRANSACTION_ID INTEGER',rows:[['hana01',30040,599810,'IDLE','SAPHANADB','appsrv03',21877,SBXT(300),2460000,88812],['hana01',30040,599811,'RUNNING','SAPHANADB','appsrv01',11402,SBXT(600),0,88901]]},
      M_SESSION_CONTEXT:{cols:'HOST TEXT, PORT INTEGER, CONNECTION_ID INTEGER, KEY TEXT, VALUE TEXT',rows:[['hana01',30040,599810,'APPLICATION','ABAP:PRD'],['hana01',30040,599810,'APPLICATIONUSER','FIN_ANALYST7'],['hana01',30040,599810,'APPLICATIONSOURCE','ZFIN_MASS_ADJUST:318'],['hana01',30040,599811,'APPLICATIONUSER','SD_CLERK12'],['hana01',30040,599811,'APPLICATIONSOURCE','SAPMV45A:1022']]}
    },
    tiles:[{k:'Waiting transactions',f:x=>{const n=x.one('SELECT COUNT(*) FROM M_BLOCKED_TRANSACTIONS');return {v:n,s:n?'on VBAK':'',lvl:n?'bad':'ok'};}}],
    cmds:[
      {re:/^ALTER\s+SYSTEM\s+CANCEL\s+(WORK\s+IN\s+)?SESSION\s+'(\d+)'$/i,run:(x,m)=>{
        if(m[2]!=='599810') return {err:[null,'Connection '+m[2]+' is not the lock owner.']};
        x.ev('cancel');return 'Statement executed, but nothing changed: connection 599810 is IDLE. There is no running statement to cancel; the locks belong to its open, uncommitted transaction.';}},
      {re:/^ALTER\s+SYSTEM\s+DISCONNECT\s+SESSION\s+'(\d+)'$/i,run:(x,m)=>{
        if(m[1]!=='599810') return {err:[null,'Connection '+m[1]+' is not the lock owner. Disconnecting it would only hurt an innocent user.']};
        if(!x.has('q:M_SESSION_CONTEXT')) return {err:[null,'Sandbox guard: you do not know yet whose work you are throwing away. Identify the ABAP user and program first and agree it with Basis.']};
        x.run('DELETE FROM M_BLOCKED_TRANSACTIONS');x.run('DELETE FROM M_TRANSACTIONS');x.run("UPDATE M_CONNECTIONS SET CONNECTION_STATUS='DISCONNECTED' WHERE CONNECTION_ID=599810");x.ev('disc');
        return 'Statement executed. Session 599810 disconnected; its transaction was rolled back and the VBAK locks released. 41 waiting orders continue. Basis restarts work process PID 21877 on appsrv03 cleanly.';}}
    ],
    snippets:[
      {l:'Who waits on whom',c:'SELECT LOCK_OWNER_TRANSACTION_ID, WAITING_TABLE_NAME, LOCK_MODE, COUNT(*) AS WAITERS, MAX(BLOCKED_TIME) AS MAX_WAIT_S\nFROM M_BLOCKED_TRANSACTIONS GROUP BY LOCK_OWNER_TRANSACTION_ID, WAITING_TABLE_NAME, LOCK_MODE;'},
      {l:'Owner connection',c:'SELECT TRANSACTION_ID, CONNECTION_ID, TRANSACTION_STATUS, START_TIME FROM M_TRANSACTIONS WHERE TRANSACTION_ID = 88812;'},
      {l:'Connection details',c:'SELECT CONNECTION_ID, CONNECTION_STATUS, USER_NAME, CLIENT_HOST, CLIENT_PID, ROUND(IDLE_TIME/1000/60, 0) AS IDLE_MIN\nFROM M_CONNECTIONS WHERE CONNECTION_ID = 599810;'},
      {l:'ABAP context',c:"SELECT CONNECTION_ID, KEY, VALUE FROM M_SESSION_CONTEXT\nWHERE CONNECTION_ID = 599810 AND KEY IN ('APPLICATION', 'APPLICATIONUSER', 'APPLICATIONSOURCE');"},
      {l:'Cancel statement',c:"ALTER SYSTEM CANCEL SESSION '599810';"},
      {l:'Disconnect',c:"ALTER SYSTEM DISCONNECT SESSION '599810';"}
    ],
    steps:[
      {id:'bt',do:'See who is waiting, on what, and for whom.',hint:'M_BLOCKED_TRANSACTIONS grouped by lock owner.',need:'q:M_BLOCKED_TRANSACTIONS'},
      {id:'tx',do:'Map the owning transaction to a connection.',hint:'M_TRANSACTIONS for 88812.',need:'q:M_TRANSACTIONS'},
      {id:'cn',do:'Look at that connection.',hint:'M_CONNECTIONS for 599810: status, client host, client PID, idle time.',need:'q:M_CONNECTIONS',
        ask:{q:'IDLE for 41 minutes but owns the locks. What does that mean?',o:['A program changed VBAK rows and never committed; it is sitting idle holding them','The connection is broken and harmless','HANA is slow to release locks'],a:0,x:'Locks live until commit or rollback. An idle connection with an open write transaction blocks everyone who needs the same rows.'}},
      {id:'ctx',do:'Find the ABAP user and program behind it.',hint:'M_SESSION_CONTEXT, keys APPLICATIONUSER and APPLICATIONSOURCE.',need:'q:M_SESSION_CONTEXT',
        ask:{q:'What do you send Basis?',o:['FIN_ANALYST7, program ZFIN_MASS_ADJUST line 318, app server appsrv03, work process PID 21877','User SAPHANADB','Connection 599810'],a:0,x:'Basis finds that instantly in SM50 or SM66 and can talk to the user or cancel the work process. Connection IDs mean nothing to them.'}},
      {id:'fix',do:'Basis agrees: the user left for the day. Clear the block from the database side.',hint:'Try CANCEL first and read the result, then DISCONNECT SESSION.',need:'disc'}
    ],
    take:'For ABAP systems every connection is SAPHANADB. Go from M_BLOCKED_TRANSACTIONS to M_TRANSACTIONS to M_CONNECTIONS (CLIENT_HOST, CLIENT_PID) to M_SESSION_CONTEXT (APPLICATIONUSER, APPLICATIONSOURCE). CANCEL stops a running statement; an idle lock holder needs a coordinated DISCONNECT.'
  };
})();

/* ---------- s7_traces_sap: evidence before restart ---------- */
(function(){
  const P='prdadm@hana01:/usr/sap/PRD/HDB00>';
  SBX_MISSIONS.s7_traces_sap={
    t:'HANA hangs: the urge to restart',
    brief:'10:12. Every ERP transaction hangs. The indexserver shows GREEN, but no SQL returns. The duty manager says "just restart it". You will restart, but only after SAP Support will be able to find the root cause afterwards.',
    conn:'PRD tenant (DBA_ADMIN)',
    prompt:P,
    views:{
      M_INIFILE_CONTENTS:SBXv('M_INIFILE_CONTENTS',[['indexserver.ini','DATABASE','PRD','','trace','authentication','debug'],['indexserver.ini','DATABASE','PRD','','trace','sqloptimizer','info'],['global.ini','DEFAULT','','','trace','default','error']]),
      M_TRACEFILES:{cols:'HOST TEXT, FILE_NAME TEXT, FILE_SIZE REAL, FILE_MTIME TEXT',rows:[['hana01','indexserver_hana01.30040.000412.trc',2.1e9,SBXT(0)],['hana01','indexserver_hana01.30040.000411.trc',2.1e9,SBXT(40)]]}
    },
    init:x=>{x.st.hung=true;x.st.dumps=0;},
    tiles:[
      {k:'indexserver',f:x=>({v:x.st.hung?'GREEN, not answering':'responding',lvl:x.st.hung?'bad':'ok'})},
      {k:'Evidence',f:x=>({v:x.st.dumps+' runtime dump'+(x.st.dumps===1?'':'s')+(x.has('fsid')?' + FSID':''),lvl:x.st.dumps>=2?'ok':'warn'})}
    ],
    cmds:[{re:/^[\s\S]+$/,run:x=>{if(x.st.hung){x.ev('hang');return {err:[null,'(no answer after 30 s) -10108: Session has been reconnected: indexserver not responding']};}return null;}},
      {re:/^ALTER\s+SYSTEM\s+ALTER\s+CONFIGURATION/i,run:(x,m)=>{
        const c=SBXcfg(m.input);if(!c||!c.unset) return {err:[null,"Remove the debug level: ALTER SYSTEM ALTER CONFIGURATION ('indexserver.ini','DATABASE','PRD') UNSET ('trace','authentication') WITH RECONFIGURE"]};
        if(!c.reconf) return {msg:'Add WITH RECONFIGURE.',info:true};
        c.pairs.forEach(p=>x.run("DELETE FROM M_INIFILE_CONTENTS WHERE SECTION='trace' AND KEY=? AND LAYER_NAME=?",[p.key,c.layer]));
        if(!x.one("SELECT COUNT(*) FROM M_INIFILE_CONTENTS WHERE VALUE='debug'"))x.ev('untrace');
        return 'Statement executed. Trace level back to default.';}}],
    sh:[
      {re:/^sapcontrol\s+-nr\s+00\s+-function\s+GetProcessList$/,ev:'ps',run:x=>({out:SBXD(0)+'\nGetProcessList\nOK\nname, description, dispstatus, textstatus, starttime, elapsedtime, pid\nhdbdaemon, HDB Daemon, GREEN, Running, 2026 11 02 04:10:11, 1181:02:01, 2201\nhdbnameserver, HDB Nameserver, GREEN, Running, , , 2230\nhdbindexserver, HDB Indexserver-PRD, GREEN, Running, , , 11892'})},
      {re:/^hdbcons\s+(-e\s+hdbindexserver\s+|-p\s+11892\s+)["']runtimedump\s+dump["']$/,run:x=>{
        if(!x.st.hung) return {out:'(HANA was restarted: this dump shows the healthy new process, not the hang.)',bad:true};
        x.st.dumps++;const f='indexserver_hana01.30040.rtedump.20261221-1012'+String(10+x.st.dumps*75).padStart(2,'0')+'.011892.trc';
        if(x.st.dumps>=2)x.ev('dumps');
        return {out:"SAP HANA DB Management Client Console (type '\\?' to get help for client commands)\nTry to open connection to server process with PID 11892\nSAP HANA DB Management Server Console (type 'help' to get help for server commands)\n\nWriting runtime dump to /usr/sap/PRD/HDB00/hana01/trace/DB_PRD/"+f+' ... done.'+(x.st.dumps===1?'\n(Take another one in 60 to 90 seconds.)':'')};}},
      {re:/^df(\s+-h)?(\s+\S+)*$/,ev:'df',run:()=>({out:'Filesystem                Size  Used Avail Use% Mounted on\n/dev/mapper/vg_sap-usr    100G   61G   39G  62% /usr/sap\n/dev/mapper/vg_shared     1.0T  410G  614G  41% /hana/shared'})},
      {re:/^(HDBSettings\.sh\s+)?(python\s+)?fullSystemInfoDump\.py\b([\s\S]*)$/,run:(x,m)=>{
        if(!/--days=[12]\b/.test(m[3])) return {out:'Without --days the script collects every trace file ever kept (about 180 GB here) and can fill the disk. Limit it: --days=2',bad:true};
        x.ev('fsid');return {out:'Collecting information for system PRD, tenant PRD, last '+m[3].match(/--days=(\d)/)[1]+' days ...\n  runtime dumps ........ '+x.st.dumps+'\n  trace files .......... 212\n  configuration ........ done\n  statistics server .... done\nOutput: /usr/sap/PRD/HDB00/hana01/trace/fullsysteminfodump_PRD_PRD_hana01_2026_12_21_10_19_44.zip (2.8 GB)'};}},
      {re:/^(HDB\s+restart|sapcontrol\s+-nr\s+00\s+-function\s+RestartSystem)$/,run:x=>{
        if(x.st.dumps<2) return {out:'Sandbox guard: a restart wipes the thread state of the hang. SAP Support will ask for 2 to 3 runtime dumps taken DURING the hang. Take them first; it costs 2 minutes.',bad:true};
        x.st.hung=false;x.ev('restart');return {out:'Restarting ... OK\nAll services GREEN; SQL answers again (10:21).'};}}
    ],
    snippets:[
      {l:'Process list',c:'sapcontrol -nr 00 -function GetProcessList'},
      {l:'Runtime dump',c:'hdbcons -e hdbindexserver "runtimedump dump"'},
      {l:'Space for the zip',c:'df -h /usr/sap /hana/shared'},
      {l:'Full system info dump',c:'HDBSettings.sh fullSystemInfoDump.py --days=2 --tenant=PRD'},
      {l:'Restart',c:'HDB restart'},
      {l:'Trace levels (SQL)',c:"SELECT FILE_NAME, LAYER_NAME, TENANT_NAME, KEY, VALUE FROM M_INIFILE_CONTENTS WHERE SECTION = 'trace';"},
      {l:'Reset debug trace',c:"ALTER SYSTEM ALTER CONFIGURATION ('indexserver.ini','DATABASE','PRD')\n  UNSET ('trace','authentication') WITH RECONFIGURE;"}
    ],
    steps:[
      {id:'ps',do:'Check what the OS sees.',hint:'sapcontrol -nr 00 -function GetProcessList',need:'ps'},
      {id:'d1',do:'Capture runtime dumps of the hung indexserver: two, about a minute apart.',hint:'hdbcons -e hdbindexserver "runtimedump dump" (twice)',need:'dumps',
        ask:{q:'Why two or three dumps, not one?',o:['Comparing them shows which threads are stuck in the same place versus just busy','One is always corrupt','SAP requires an odd number'],a:0,x:'A single snapshot cannot tell a hang from a busy moment. Two or three, 60 to 90 seconds apart, show who does not move.'}},
      {id:'fs',do:'Collect the support package, after checking there is space for it.',hint:'df -h /usr/sap, then fullSystemInfoDump.py --days=2 --tenant=PRD',need:'fsid'},
      {id:'rs',do:'Now restart.',hint:'HDB restart',need:'restart'},
      {id:'tr',do:'While the trace files load: someone left a debug trace on. Find and reset it.',hint:"M_INIFILE_CONTENTS WHERE SECTION = 'trace', then UNSET it.",need:'untrace',
        ask:{q:'Why does a forgotten debug trace matter?',o:['It writes gigabytes of trace, fills /usr/sap and slows the system','It is harmless','It disables auditing'],a:0,x:'Debug levels are for short reproductions. Two 2 GB trace files in 40 minutes is that debug trace at work. Unset it right after you use it.'}}
    ],
    take:'Before restarting a hung HANA: 2 to 3 runtime dumps (hdbcons "runtimedump dump") a minute apart, then fullSystemInfoDump.py with --days on a disk with space. Restart after, open the SAP incident with the evidence, and never leave debug traces on.'
  };
})();

/* ---------- s7_consist: table consistency checks ---------- */
SBX_MISSIONS.s7_consist={
  t:'Someone started a full consistency check at 11 AM',
  brief:'Monday 11:05. Memory on PRD climbs fast and users report slowness. A junior colleague says: "I just started the monthly consistency check". Stop the damage, then do the check the right way and handle what it finds.',
  conn:'PRD tenant (DBA_ADMIN)',
  views:{
    M_ACTIVE_STATEMENTS:{cols:'HOST TEXT, PORT INTEGER, CONNECTION_ID INTEGER, STATEMENT_STATUS TEXT, USER_NAME TEXT, START_TIME TEXT, ALLOCATED_MEMORY_SIZE REAL, STATEMENT_STRING TEXT',rows:[
      ['hana01',30040,77120,'ACTIVE','OPS_JUNIOR',SBXT(14),188*SBX_G,"CALL CHECK_TABLE_CONSISTENCY('CHECK', NULL, NULL)"],
      ['hana01',30040,599811,'ACTIVE','SAPHANADB',SBXT(0),0.2*SBX_G,'SELECT ... FROM VBAK ...']]},
    M_CS_UNLOADS:{cols:'UNLOAD_TIME TEXT, TABLE_NAME TEXT, REASON TEXT',rows:(function(){const r=[];['ACDOCA','MATDOC','BSEG','VBAP','LIPS','EKPO'].forEach((t,i)=>r.push([SBXT(10-i),t,'LOW MEMORY']));return r;})()}
  },
  init:x=>{x.st.run=true;},
  tiles:[
    {k:'Full check running',f:x=>({v:x.st.run?'yes, 14 min':'no',s:x.st.run?'188 GB and rising':'',lvl:x.st.run?'bad':'ok'})},
    {k:'Findings',f:x=>({v:x.has('found')?'2 errors':'-',s:x.has('found')?'BILLING.INVOICE_ITEMS':'',lvl:x.has('found')?'bad':'ok'})}
  ],
  cmds:[
    {re:/^ALTER\s+SYSTEM\s+CANCEL\s+(WORK\s+IN\s+)?SESSION\s+'(\d+)'$/i,run:(x,m)=>{
      if(m[2]!=='77120') return {err:[null,'Session '+m[2]+' is not the consistency check.']};
      x.st.run=false;x.run('DELETE FROM M_ACTIVE_STATEMENTS WHERE CONNECTION_ID=77120');x.ev('cancel');
      return 'Statement executed. The check in session 77120 was cancelled; memory is being released.';}},
    {re:/^CALL\s+(SYS\.)?GET_CHECK_ACTIONS\s*\(\s*'CHECK_TABLE_CONSISTENCY'\s*\)$/i,ev:'actions',run:()=>({cols:['ACTION_NAME','DESCRIPTION','IS_REPAIR','IS_DEFAULT'],rows:[
      ['CHECK','All default checks','FALSE','TRUE'],['CHECK_PRIMARY_KEY','Primary key uniqueness and index','FALSE','FALSE'],['CHECK_VARIABLE_PART_SANITY','Variable length data','FALSE','FALSE'],['CHECK_PARTITIONING','Partition assignment of rows','FALSE','FALSE'],['REPAIR_PRIMARY_KEY','Rebuild primary key index','TRUE','FALSE']]})},
    {re:/^CALL\s+(SYS\.)?CHECK_TABLE_CONSISTENCY\s*\(\s*'(\w+)'\s*,\s*(NULL|'(\w+)')\s*,\s*(NULL|'(\w+)')\s*\)$/i,run:(x,m)=>{
      const a=m[2].toUpperCase(),sc=(m[4]||'').toUpperCase(),tb=(m[6]||'').toUpperCase();
      if(['CHECK','CHECK_PRIMARY_KEY','CHECK_VARIABLE_PART_SANITY','CHECK_PARTITIONING','REPAIR_PRIMARY_KEY'].indexOf(a)<0) return {err:[7,"feature not supported: Invalid action '"+a+"'. Run CALL GET_CHECK_ACTIONS('CHECK_TABLE_CONSISTENCY') to list supported actions."]};
      if(a.indexOf('REPAIR')===0) return {err:[null,'Sandbox guard: repair actions change data. Run them only when SAP Support tells you to, with a verified backup.']};
      if(!sc||!tb) return {err:[null,'Sandbox guard: a full check of every table at 11 AM is how this started. Check one table now; run the full check off-peak or on a restored copy.']};
      if(x.st.run) return {err:[null,'Stop the running full check first; it is eating the memory you need.']};
      const cols=['SCHEMA_NAME','TABLE_NAME','COLUMN_NAME','PART_ID','ERROR_CODE','ERROR_MESSAGE'];
      if(sc==='FIN'&&tb==='GL_POSTINGS'){x.ev('clean');return {cols,rows:[]};}
      if(sc==='BILLING'&&tb==='INVOICE_ITEMS'){x.ev('found');return {cols,rows:[['BILLING','INVOICE_ITEMS','$trexexternalkey$',0,5201,'primary key index entry missing for row (rowid 88112031)'],['BILLING','INVOICE_ITEMS','$trexexternalkey$',0,5201,'primary key index entry missing for row (rowid 88112032)']]};}
      return {cols,rows:[]};}}
  ],
  snippets:[
    {l:'What is running',c:'SELECT CONNECTION_ID, USER_NAME, START_TIME, ROUND(ALLOCATED_MEMORY_SIZE/1024/1024/1024, 0) AS MEM_GB, STATEMENT_STRING\nFROM M_ACTIVE_STATEMENTS ORDER BY ALLOCATED_MEMORY_SIZE DESC;'},
    {l:'Cancel it',c:"ALTER SYSTEM CANCEL SESSION '77120';"},
    {l:'List actions',c:"CALL GET_CHECK_ACTIONS('CHECK_TABLE_CONSISTENCY');"},
    {l:'Check one table',c:"CALL CHECK_TABLE_CONSISTENCY('CHECK', 'FIN', 'GL_POSTINGS');"},
    {l:'Check billing table',c:"CALL CHECK_TABLE_CONSISTENCY('CHECK', 'BILLING', 'INVOICE_ITEMS');"}
  ],
  steps:[
    {id:'run',do:'Find the check and what it costs.',hint:'M_ACTIVE_STATEMENTS by allocated memory.',need:'q:M_ACTIVE_STATEMENTS',
      ask:{q:'Why does a full check hurt PRD?',o:['It loads every column of every table into memory, pushing out what users need','It locks all tables','It writes a backup'],a:0,x:'A full CHECK reads everything. M_CS_UNLOADS shows LOW MEMORY unloads of ACDOCA and others: users now pay to reload them.'}},
    {id:'can',do:'Cancel it.',hint:"ALTER SYSTEM CANCEL SESSION '77120';",need:'cancel'},
    {id:'act',do:'List the valid check actions instead of guessing.',hint:"CALL GET_CHECK_ACTIONS('CHECK_TABLE_CONSISTENCY');",need:'actions'},
    {id:'one',do:'Run a targeted check on FIN.GL_POSTINGS.',hint:"CALL CHECK_TABLE_CONSISTENCY('CHECK', 'FIN', 'GL_POSTINGS');",need:'clean',
      ask:{q:'It returned 0 rows. Meaning?',o:['Clean: no inconsistencies found','The check did not run','The table is empty'],a:0,x:'Empty result means passed. Any row is a finding.'}},
    {id:'bil',do:'Billing raised a ticket about odd invoice lookups. Check BILLING.INVOICE_ITEMS.',hint:"CALL CHECK_TABLE_CONSISTENCY('CHECK', 'BILLING', 'INVOICE_ITEMS');",need:'found',
      ask:{q:'Two primary key index errors. What now?',o:['Save the output, protect the backups that may predate it, open an SAP incident; repair only with their guidance','Run REPAIR_PRIMARY_KEY right away','Ignore it, two rows is nothing'],a:0,x:'Corruption is evidence. Keep older good backups (do not let retention delete them), give SAP the output and a full system info dump, and repair under guidance.'}}
  ],
  take:'Consistency checks cost memory: never run a full CHECK in business hours; check single tables, or run the full one off-peak or on a restored copy. List actions with GET_CHECK_ACTIONS. Findings go to SAP with evidence; repairs only with their guidance.'
};
