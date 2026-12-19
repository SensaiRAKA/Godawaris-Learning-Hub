/* SANDBOX MISSIONS: Stage 8 (HANA Cloud, migration, experience scenarios) */

/* ---------- s8_mig_cost: size and slim before a HANA Cloud migration ---------- */
(function(){
  const G=SBX_G;
  const cs=(t,p,rec,gb,lu)=>['hana01',30040,'APP_SCHEMA',t,p,rec,rec,0,gb*G,gb*G,0,gb*G,'TRUE',SBXT(600),lu||'COLUMN'];
  const hist=[];for(let y=2019;y<=2026;y++)hist.push(cs('SALES_HISTORY',y-2018,4.1e8+(y-2019)*2.2e7,48+(y-2019)*4));
  SBX_MISSIONS.s8_mig_cost={
    t:'Before the HANA Cloud move: why size for 2 TB?',
    brief:'Finance wants a HANA Cloud quote for the APP system. The partner wants to lift and shift 1:1 and size for 2 TB of memory. You are on the on-prem tenant as SYSTEM. Measure what is hot, move what is not out of memory, remove junk, and export the rest the supported way.',
    conn:'PRD tenant (SYSTEM), on-premise',
    views:{
      M_CS_TABLES:SBXv('M_CS_TABLES',hist.concat([
        cs('DOC_ATTACHMENTS',0,9.1e6,141),cs('IDOC_LOG',0,2.2e9,112),cs('ORDERS',0,3.1e8,92),
        cs('ZTMP_SALES_COPY_2023',0,1.2e9,74),cs('PRICING',0,4.4e7,15),cs('CUSTOMERS',0,2.9e6,12),cs('MATERIALS',0,8.1e5,8)])),
      TABLE_PARTITIONS:{cols:'SCHEMA_NAME TEXT, TABLE_NAME TEXT, PARTITION_ID INTEGER, LEVEL_1_RANGE_MIN_VALUE TEXT, LEVEL_1_RANGE_MAX_VALUE TEXT, LOAD_UNIT TEXT',
        rows:(function(){const r=[];for(let y=2019;y<=2026;y++)r.push(['APP_SCHEMA','SALES_HISTORY',y-2018,String(y),String(y+1),'COLUMN']);return r;})()},
      TABLES:{cols:'SCHEMA_NAME TEXT, TABLE_NAME TEXT, TABLE_TYPE TEXT, CREATE_TIME TEXT, IS_PARTITIONED TEXT, COMMENTS TEXT',rows:[
        ['APP_SCHEMA','SALES_HISTORY','COLUMN','2019-01-02 10:11:00.000','TRUE','Sales lines, partitioned by year'],
        ['APP_SCHEMA','DOC_ATTACHMENTS','COLUMN','2019-01-02 10:11:00.000','FALSE','Scanned documents (LOB)'],
        ['APP_SCHEMA','IDOC_LOG','COLUMN','2019-03-14 08:00:00.000','FALSE','Interface log'],
        ['APP_SCHEMA','ORDERS','COLUMN','2019-01-02 10:11:00.000','FALSE','Open and recent orders'],
        ['APP_SCHEMA','ZTMP_SALES_COPY_2023','COLUMN','2023-06-30 22:14:00.000','FALSE','copy before SP upgrade - delete after go-live (jsmith)'],
        ['APP_SCHEMA','PRICING','COLUMN','2019-01-02 10:11:00.000','FALSE','Price conditions'],
        ['APP_SCHEMA','CUSTOMERS','COLUMN','2019-01-02 10:11:00.000','FALSE','Customer master'],
        ['APP_SCHEMA','MATERIALS','COLUMN','2019-01-02 10:11:00.000','FALSE','Material master']]}
    },
    tiles:[
      {k:'Hot data in memory',f:x=>{const v=x.one("SELECT SUM(MEMORY_SIZE_IN_TOTAL) FROM M_CS_TABLES WHERE LOAD_UNIT<>'PAGE'")/G;return {v:v.toFixed(0)+' GB',pct:Math.min(100,v/10),lvl:v>800?'bad':v>500?'warn':'ok'};}},
      {k:'Cloud memory (rule of thumb)',f:x=>{const v=2*x.one("SELECT SUM(MEMORY_SIZE_IN_TOTAL) FROM M_CS_TABLES WHERE LOAD_UNIT<>'PAGE'")/G;return {v:(v/1024).toFixed(2)+' TB',s:'hot data x 2 for working space',lvl:v>1600?'bad':v>1300?'warn':'ok'};}},
      {k:'Warm (NSE, on disk)',f:x=>{const v=(x.one("SELECT SUM(MEMORY_SIZE_IN_TOTAL) FROM M_CS_TABLES WHERE LOAD_UNIT='PAGE'")||0)/G;return {v:v.toFixed(0)+' GB',s:'paged in through the buffer cache',lvl:'ok'};}}
    ],
    cmds:[
      {re:/^ALTER\s+TABLE\s+"?APP_SCHEMA"?\."?SALES_HISTORY"?\s+ALTER\s+PARTITION\s+(\d+)\s+(PAGE|COLUMN)\s+LOADABLE$/i,run:(x,m)=>{
        const p=+m[1],lu=m[2].toUpperCase();
        if(p<1||p>8) return {err:[null,'invalid partition id: '+p+' (SALES_HISTORY has partitions 1 to 8)']};
        x.run('UPDATE M_CS_TABLES SET LOAD_UNIT=? WHERE TABLE_NAME=\'SALES_HISTORY\' AND PART_ID=?',[lu,p]);
        x.run('UPDATE TABLE_PARTITIONS SET LOAD_UNIT=? WHERE TABLE_NAME=\'SALES_HISTORY\' AND PARTITION_ID=?',[lu,p]);
        const y=2018+p;
        return 'Statement executed. Partition '+p+' ('+y+') is now '+lu+' LOADABLE.'+(lu==='PAGE'&&y>=2024?' Careful: '+y+' is still read every day; on NSE it competes for buffer cache.':'');}},
      {re:/^ALTER\s+TABLE\s+"?APP_SCHEMA"?\."?SALES_HISTORY"?\s+(PAGE|COLUMN)\s+LOADABLE(\s+CASCADE)?$/i,run:(x,m)=>{
        const lu=m[1].toUpperCase();
        x.run('UPDATE M_CS_TABLES SET LOAD_UNIT=? WHERE TABLE_NAME=\'SALES_HISTORY\'',[lu]);x.run('UPDATE TABLE_PARTITIONS SET LOAD_UNIT=?',[lu]);
        return 'Statement executed. The whole table, all 8 years, is now '+lu+' LOADABLE.'+(lu==='PAGE'?' That includes 2024 to 2026, which month-end reads constantly. Set those back with ALTER PARTITION n COLUMN LOADABLE.':'');}},
      {re:/^DROP\s+TABLE\s+"?APP_SCHEMA"?\."?(\w+)"?(\s+CASCADE)?$/i,run:(x,m)=>{
        const t=m[1].toUpperCase();
        if(!x.one('SELECT COUNT(*) FROM TABLES WHERE TABLE_NAME=?',[t])) return {err:[259,'invalid table name: Could not find table/view '+t+' in schema APP_SCHEMA']};
        if(t!=='ZTMP_SALES_COPY_2023') return {err:[null,'Sandbox guard: '+t+' is live application data. Only drop what the owner confirmed as junk.']};
        x.run('DELETE FROM M_CS_TABLES WHERE TABLE_NAME=?',[t]);x.run('DELETE FROM TABLES WHERE TABLE_NAME=?',[t]);x.ev('drop');
        return 'Statement executed. 74 GB freed. In real life: owner sign-off in the ticket and a current backup first, because DROP cannot be undone.';}},
      {re:/^BACKUP\s+DATA\b[\s\S]*$/i,run:()=>({msg:'A data backup is fine for on-prem safety, but HANA Cloud cannot restore an on-premise backup. Migrate with EXPORT/IMPORT through cloud storage, the SAP migration tooling, or replication.',info:true})},
      {re:/^EXPORT\s+([\s\S]+?)\s+AS\s+(BINARY|CSV)\s+INTO\s+'([^']+)'([\s\S]*)$/i,run:(x,m)=>{
        if(!/^(s3-|azure:|gs:)/i.test(m[3])) return {msg:'Exported to a local path. It works, but HANA Cloud cannot read your server\'s disk: export into a cloud object store (s3-, azure:, gs:) that the cloud instance can IMPORT from.',info:true};
        if(!/APP_SCHEMA/i.test(m[1])) return {err:[null,'Export the application schema: "APP_SCHEMA"."*"']};
        x.ev('exp');
        const gb=x.one('SELECT SUM(MEMORY_SIZE_IN_TOTAL) FROM M_CS_TABLES')/G;
        return 'Statement executed (simulated). '+gb.toFixed(0)+' GB of tables written to the bucket'+(/THREADS/i.test(m[4])?' in parallel':'')+'. Next, on the HANA Cloud instance: IMPORT ... FROM the same location, then compare row counts.';}}
    ],
    after:x=>{
      const w=x.q("SELECT PARTITION_ID, LOAD_UNIT FROM TABLE_PARTITIONS WHERE TABLE_NAME='SALES_HISTORY' ORDER BY PARTITION_ID").map(r=>r[1]);
      if(w.length===8&&w.slice(0,5).every(v=>v==='PAGE')&&w.slice(5).every(v=>v==='COLUMN'))x.ev('nse');
    },
    snippets:[
      {l:'Top 15 tables',c:'SELECT TOP 15 SCHEMA_NAME, TABLE_NAME, PART_ID,\n  ROUND(MEMORY_SIZE_IN_TOTAL/1024/1024/1024, 2) AS MEM_GB, RECORD_COUNT, LOAD_UNIT\nFROM M_CS_TABLES ORDER BY MEMORY_SIZE_IN_TOTAL DESC;'},
      {l:'Total in memory',c:'SELECT ROUND(SUM(MEMORY_SIZE_IN_TOTAL)/1024/1024/1024, 0) AS TOTAL_GB FROM M_CS_TABLES;'},
      {l:'Sales by year',c:"SELECT P.PARTITION_ID, P.LEVEL_1_RANGE_MIN_VALUE AS FROM_YEAR, P.LOAD_UNIT,\n  ROUND(C.MEMORY_SIZE_IN_TOTAL/1024/1024/1024, 0) AS MEM_GB\nFROM TABLE_PARTITIONS P JOIN M_CS_TABLES C\n  ON C.TABLE_NAME = P.TABLE_NAME AND C.PART_ID = P.PARTITION_ID\nWHERE P.TABLE_NAME = 'SALES_HISTORY' ORDER BY P.PARTITION_ID;"},
      {l:'Partition to NSE',c:'ALTER TABLE "APP_SCHEMA"."SALES_HISTORY" ALTER PARTITION 1 PAGE LOADABLE;'},
      {l:'Table comments',c:"SELECT TABLE_NAME, CREATE_TIME, COMMENTS FROM TABLES\nWHERE SCHEMA_NAME = 'APP_SCHEMA' ORDER BY CREATE_TIME DESC;"},
      {l:'Drop junk',c:'DROP TABLE "APP_SCHEMA"."ZTMP_SALES_COPY_2023";'},
      {l:'Export to bucket',c:"EXPORT \"APP_SCHEMA\".\"*\" AS BINARY\n  INTO 's3-eu-central-1://<access_key>:<secret_key>@app-mig-bucket/hana_mig'\n  WITH REPLACE THREADS 8;"}
    ],
    steps:[
      {id:'top',do:'Measure what is in memory today.',hint:'Top 15 tables from M_CS_TABLES, and the total.',need:'q:M_CS_TABLES',
        ask:{q:'About 950 GB of tables are in memory. Why does a 1:1 quote land near 2 TB?',o:['HANA needs roughly as much again as working space for queries, merges and temporary results','The cloud stores two copies of each table','Cloud prices memory per 2 TB block'],a:0,x:'Rule of thumb: plan for about half of the memory as data and half as working space. Shrinking the hot data shrinks the quote by twice as much.'}},
      {id:'part',do:'Look at SALES_HISTORY year by year.',hint:"Join TABLE_PARTITIONS to M_CS_TABLES (the 'Sales by year' snippet).",need:'q:TABLE_PARTITIONS',
        ask:{q:'Finance reads the current and two previous years daily. What goes warm?',o:['2019 to 2023: keep them queryable, but on disk through NSE','Everything before 2026','Nothing: all sales data must be hot'],a:0,x:'Native Storage Extension keeps old partitions on disk and pages them in through the buffer cache on demand. Same SQL, much less memory.'}},
      {id:'nse',do:'Make partitions 1 to 5 (2019 to 2023) page loadable. Keep 2024 to 2026 in memory.',hint:'ALTER TABLE "APP_SCHEMA"."SALES_HISTORY" ALTER PARTITION n PAGE LOADABLE; for n = 1 to 5',need:'nse'},
      {id:'junk',do:'One big table looks suspicious. Check what it is.',hint:'TABLES: CREATE_TIME and COMMENTS.',need:'q:TABLES',
        ask:{q:'ZTMP_SALES_COPY_2023 (74 GB): what do you do?',o:['Confirm with the owner, then drop it before the move','Migrate it to be safe','Put it on NSE'],a:0,x:'A leftover copy from a 2023 upgrade. Paying cloud memory or storage for it every month is waste; get sign-off and remove it.'}},
      {id:'drop',do:'The owner confirmed it. Drop it.',hint:'DROP TABLE "APP_SCHEMA"."ZTMP_SALES_COPY_2023";',need:'drop'},
      {id:'exp',do:'Export the schema to cloud object storage for the HANA Cloud import.',hint:'The "Export to bucket" snippet. Why not a backup? HANA Cloud cannot restore on-prem backups.',need:'exp'}
    ],
    take:'Size HANA Cloud from hot data, not from the on-prem box: roughly 2x hot data. Move old partitions to NSE, drop leftovers, and migrate by EXPORT/IMPORT through object storage (or SAP tooling or replication), never by restoring an on-prem backup.'
  };
})();

/* ---------- s8_cloud_delta: first day on HANA Cloud ---------- */
SBX_MISSIONS.s8_cloud_delta={
  t:'First day on HANA Cloud: your on-prem habits vs a managed service',
  brief:'Your company\'s first production SAP HANA Cloud instance went live. Memory looks high and a BI user runs heavy queries. You are an experienced on-prem DBA, connected with SQL as DBADMIN. Find out which of your usual moves still work.',
  conn:'H00 on SAP HANA Cloud (DBADMIN)',
  ver:'SAP HANA Cloud',
  prompt:'you@laptop:~$',
  views:{
    M_DATABASE:SBXv('M_DATABASE',[['H00','H00','hana',SBXT(20160),'4.00.000.00.1728375763','PRODUCTION']]),
    M_SERVICE_MEMORY:SBXv('M_SERVICE_MEMORY',[['hana',30040,'indexserver',118*SBX_G,128*SBX_G,128*SBX_G,104*SBX_G,6*SBX_G]]),
    M_INIFILE_CONTENTS:SBXv('M_INIFILE_CONTENTS',[['indexserver.ini','DATABASE','','','memorymanager','statement_memory_limit','32']]),
    M_EXPENSIVE_STATEMENTS:{cols:'START_TIME TEXT, DB_USER TEXT, APPLICATION_NAME TEXT, MEMORY_SIZE REAL, DURATION_MICROSEC REAL',rows:[[SBXT(20),'BI_ADHOC','Analysis for Office',31.6*SBX_G,912000000],[SBXT(80),'BI_ADHOC','Analysis for Office',29.9*SBX_G,840000000],[SBXT(30),'APP_SVC','orders-api',0.4*SBX_G,90000]]},
    WORKLOAD_CLASSES:{cols:'WORKLOAD_CLASS_NAME TEXT, PRIORITY INTEGER, STATEMENT_THREAD_LIMIT INTEGER, STATEMENT_MEMORY_LIMIT INTEGER, IS_ENABLED TEXT',rows:[]},
    WORKLOAD_MAPPINGS:{cols:'WORKLOAD_MAPPING_NAME TEXT, WORKLOAD_CLASS_NAME TEXT, USER_NAME TEXT, APPLICATION_NAME TEXT, IS_ENABLED TEXT',rows:[]}
  },
  tiles:[
    {k:'Memory',f:x=>{const r=x.q('SELECT TOTAL_MEMORY_USED_SIZE, EFFECTIVE_ALLOCATION_LIMIT FROM M_SERVICE_MEMORY')[0];const p=Math.round(100*r[0]/r[1]);return {v:p+'% of 128 GB',pct:p,lvl:p>85?'bad':'ok'};}},
    {k:'OS access',f:()=>({v:'none',s:'managed by SAP',lvl:'ok'})}
  ],
  sh:[
    {re:/^(ssh|df|top|free|vi|cat|ls|hdbcons|hdbnsutil|hdbbackupdiag|sapcontrol|HDB|saptune|cdtrace)\b[\s\S]*$/,ev:'noshell',run:()=>({out:'There is no operating system to log on to in SAP HANA Cloud. Storage, memory, compute, replicas, backups and recovery points are managed in SAP HANA Cloud Central; diagnostics run through SQL (M_ views) and the Cockpit, including diagnosis files.',bad:true})},
    {re:/^hdbsql\b[\s\S]*$/,run:()=>({out:'(You are already connected with SQL. For the record: HANA Cloud listens on port 443 with TLS, e.g. hdbsql -n <instance>.hana.<region>.hanacloud.ondemand.com:443 -e -u DBADMIN, and your client IP must be on the instance allowlist.)'})}
  ],
  cmds:[
    {re:/^ALTER\s+SYSTEM\s+ALTER\s+CONFIGURATION/i,run:(x,m)=>{
      const c=SBXcfg(m.input);const p=c&&c.pairs[0];
      if(p&&/global_allocation_limit|allocationlimit|max_size|basepath|log_mode/.test(p.key)){x.ev('gal');return {err:[258,"insufficient privilege: Configuration parameter '"+c.file+' / '+p.sec+' / '+p.key+"' is not allowed to be modified in SAP HANA Cloud"]};}
      return {msg:'In HANA Cloud only an allowlist of parameters can be changed; check the documentation for this one. For memory per user, a workload class is the supported tool.',info:true};}},
    {re:/^CREATE\s+WORKLOAD\s+CLASS\s+"?(\w+)"?\s+SET\s+([\s\S]+)$/i,run:(x,m)=>{
      const kv={};const re=/'([^']+)'\s*=\s*'([^']*)'/g;let p;while((p=re.exec(m[2])))kv[p[1].toUpperCase()]=p[2];
      const mem=+kv['STATEMENT MEMORY LIMIT'];if(!mem) return {err:[null,"Set 'STATEMENT MEMORY LIMIT' (GB)."]};
      x.run('INSERT INTO WORKLOAD_CLASSES VALUES (?,?,?,?,?)',[m[1].toUpperCase(),+(kv.PRIORITY||5),0,mem,'TRUE']);return 'Statement executed. Workload class '+m[1].toUpperCase()+' created ('+mem+' GB per statement).';}},
    {re:/^CREATE\s+WORKLOAD\s+MAPPING\s+"?(\w+)"?\s+WORKLOAD\s+CLASS\s+"?(\w+)"?\s+SET\s+'USER NAME'\s*=\s*'(\w+)'$/i,run:(x,m)=>{
      if(!x.one('SELECT COUNT(*) FROM WORKLOAD_CLASSES WHERE WORKLOAD_CLASS_NAME=?',[m[2].toUpperCase()])) return {err:[null,'workload class '+m[2].toUpperCase()+' does not exist']};
      x.run('INSERT INTO WORKLOAD_MAPPINGS VALUES (?,?,?,?,?)',[m[1].toUpperCase(),m[2].toUpperCase(),m[3].toUpperCase(),'','TRUE']);if(m[3].toUpperCase()==='BI_ADHOC')x.ev('wlc');
      return 'Statement executed. '+m[3].toUpperCase()+' now runs in '+m[2].toUpperCase()+'.';}}
  ],
  snippets:[
    {l:'Old habit (shell)',c:'df -h'},
    {l:'What am I on?',c:'SELECT DATABASE_NAME, HOST, VERSION, USAGE FROM M_DATABASE;'},
    {l:'Memory',c:'SELECT SERVICE_NAME, ROUND(TOTAL_MEMORY_USED_SIZE/1024/1024/1024, 1) AS USED_GB,\n  ROUND(EFFECTIVE_ALLOCATION_LIMIT/1024/1024/1024, 1) AS LIMIT_GB FROM M_SERVICE_MEMORY;'},
    {l:'Raise the limit (old way)',c:"ALTER SYSTEM ALTER CONFIGURATION ('global.ini', 'SYSTEM')\n  SET ('memorymanager', 'global_allocation_limit') = '200000' WITH RECONFIGURE;"},
    {l:'Heavy statements',c:'SELECT DB_USER, APPLICATION_NAME, ROUND(MEMORY_SIZE/1024/1024/1024, 1) AS MEM_GB, ROUND(DURATION_MICROSEC/1000000, 0) AS SEC\nFROM M_EXPENSIVE_STATEMENTS ORDER BY MEMORY_SIZE DESC;'},
    {l:'Class',c:"CREATE WORKLOAD CLASS \"WC_BI\" SET 'PRIORITY' = '3', 'STATEMENT MEMORY LIMIT' = '12';"},
    {l:'Mapping',c:"CREATE WORKLOAD MAPPING \"WM_BI\" WORKLOAD CLASS \"WC_BI\" SET 'USER NAME' = 'BI_ADHOC';"}
  ],
  steps:[
    {id:'sh',do:'Start with your old habit: check disk space on the shell.',hint:'df -h',need:'noshell',
      ask:{q:'So where do you resize storage or memory in HANA Cloud?',o:['SAP HANA Cloud Central','hdblcm','global.ini'],a:0,x:'No OS, no hdblcm, no backint. Infrastructure, scaling, replicas and recovery are Cloud Central tasks; SQL and Cockpit are for diagnostics.'}},
    {id:'db',do:'Check what you are connected to.',hint:'M_DATABASE',need:'q:M_DATABASE',
      ask:{q:'Version 4.00 and the admin is DBADMIN. What changed for you?',o:['SAP patches the engine in maintenance windows; DBADMIN replaces SYSTEM, with the same named-admin hygiene','Nothing, it is HANA 2.0 SPS 08','You must patch it yourself monthly'],a:0,x:'HANA Cloud has its own version line and is updated by SAP. Create named admins and keep DBADMIN for break-glass, as you would with SYSTEM.'}},
    {id:'mem',do:'Look at memory.',hint:'M_SERVICE_MEMORY',need:'q:M_SERVICE_MEMORY'},
    {id:'gal',do:'Try the on-prem fix: raise global_allocation_limit.',hint:'The "Raise the limit" snippet.',need:'gal'},
    {id:'bi',do:'Find who uses the memory, and cap them the supported way.',hint:'M_EXPENSIVE_STATEMENTS, then a workload class and mapping for BI_ADHOC.',need:'wlc',
      ask:{q:'Memory is 92%: scale up the instance, or cap BI_ADHOC?',o:['Cap first: two BI queries take 30 GB each; scale only if normal load still needs it','Scale up right away','Neither'],a:0,x:'Scaling in Central is easy and billed. Capping a runaway user is free and fixes the cause.'}}
  ],
  take:'HANA Cloud keeps the SQL and M_ views you know, and removes OS, hdblcm, backint and most ini parameters. Scale and recover in Cloud Central; govern workload with workload classes; connect on port 443 with TLS from allowlisted IPs.'
};

/* ---------- s8_cloud_ops: the cloud bill doubled ---------- */
(function(){
  const P='HANA Cloud Central (simulated) >';
  const mem=[];for(let d=30;d>=0;d--){const t=SBXT(d*1440+300);const peak=d>27?231:d>25?140:(84+((d*37)%13));mem.push([t,t,'hana','indexserver',peak*SBX_G]);}
  SBX_MISSIONS.s8_cloud_ops={
    t:'The HANA Cloud bill doubled last month',
    brief:'Finance asks why the HANA Cloud invoice doubled. Four weeks ago someone scaled production H00 to 256 GB for a two-day migration. There is also a development instance. You have SQL on H00 and the Cloud Central console (simulated here as commands).',
    conn:'H00 on SAP HANA Cloud (DBADMIN)',
    ver:'SAP HANA Cloud',
    prompt:P,
    views:{
      '_SYS_STATISTICS.HOST_SERVICE_MEMORY':{cols:'SNAPSHOT_ID TEXT, SERVER_TIMESTAMP TEXT, HOST TEXT, SERVICE_NAME TEXT, TOTAL_MEMORY_USED_SIZE REAL',rows:mem},
      M_CS_TABLES:SBXv('M_CS_TABLES',(function(){const r=[];for(let y=2016;y<=2025;y++)r.push(['hana',30040,'ARCHIVE','FIN_DOCS',y-2015,2.1e8,2.1e8,0,4.2*SBX_G,4.2*SBX_G,0,4.2*SBX_G,'TRUE',SBXT(900),'COLUMN']);r.push(['hana',30040,'APP','ORDERS',0,9e7,9e7,0,22*SBX_G,22*SBX_G,0,22*SBX_G,'TRUE',SBXT(30),'COLUMN']);return r;})())
    },
    init:x=>{x.st.h00=256;x.st.sched=false;x.st.prompt=P;},
    tiles:[
      {k:'Cost index',f:x=>{const v=Math.round(100*(x.st.h00+(x.st.sched?64*55/168:64))/(256+64));return {v:v,s:'100 = last month',lvl:v>70?'bad':v>50?'warn':'ok'};}},
      {k:'H00 size',f:x=>({v:x.st.h00+' GB',lvl:x.st.h00>160?'bad':'ok'})}
    ],
    sh:[
      {re:/^central\s+instance\s+list$/,ev:'list',run:x=>({out:'NAME     TYPE        MEMORY   vCPU  STATE     SCHEDULE\nH00      production  '+String(x.st.h00).padEnd(3)+' GB   '+(x.st.h00/16)+'    RUNNING   24x7\nH01-DEV  development  64 GB     4    RUNNING   '+(x.st.sched?'Mon-Fri 07:00-18:00':'24x7 (used about 40 h per week)')})},
      {re:/^central\s+instance\s+resize\s+(\S+)\s+--memory\s+(\d+)$/,run:(x,m)=>{
        if(m[1]!=='H00') return {out:'Resize the production instance H00 here.',bad:true};
        const g=+m[2];if(g<128) return {out:'Sandbox guard: peak use in normal weeks is about 96 GB. Below 128 GB leaves too little room for month-end and working space.',bad:true};
        x.st.h00=g;if(g<=128)x.ev('resize');return {out:'Resize of H00 to '+g+' GB scheduled for the next maintenance window. (The instance stays online; plan it outside business peaks.)'};}},
      {re:/^central\s+instance\s+schedule\s+(\S+)\s+([\s\S]+)$/,run:(x,m)=>{
        if(m[1]==='H00') return {out:'Do not schedule stops for production.',bad:true};
        if(m[1]!=='H01-DEV') return {out:'Unknown instance '+m[1],bad:true};
        x.st.sched=true;x.ev('sched');return {out:'H01-DEV will stop at 18:00 and start at 07:00 on working days, and stay stopped at weekends.'};}}
    ],
    cmds:[
      {re:/^ALTER\s+TABLE\s+"?ARCHIVE"?\."?FIN_DOCS"?\s+ALTER\s+PARTITION\s+(\d+)\s+(PAGE|COLUMN)\s+LOADABLE$/i,run:(x,m)=>{
        x.run("UPDATE M_CS_TABLES SET LOAD_UNIT=? WHERE TABLE_NAME='FIN_DOCS' AND PART_ID=?",[m[2].toUpperCase(),+m[1]]);
        if(x.one("SELECT COUNT(*) FROM M_CS_TABLES WHERE TABLE_NAME='FIN_DOCS' AND LOAD_UNIT='PAGE'")>=8)x.ev('nse');
        return 'Statement executed. Partition '+m[1]+' ('+(2015+(+m[1]))+') is now '+m[2].toUpperCase()+' LOADABLE.';}},
      {re:/^ALTER\s+TABLE\s+"?ARCHIVE"?\."?FIN_DOCS"?\s+PAGE\s+LOADABLE(\s+CASCADE)?$/i,run:x=>{
        x.run("UPDATE M_CS_TABLES SET LOAD_UNIT='PAGE' WHERE TABLE_NAME='FIN_DOCS'");x.ev('nse');
        return 'Statement executed. All of ARCHIVE.FIN_DOCS is PAGE LOADABLE: it stays queryable, but only pages that are read take memory.';}}
    ],
    snippets:[
      {l:'Memory, last 30 days',c:'SELECT SERVER_TIMESTAMP, ROUND(TOTAL_MEMORY_USED_SIZE/1024/1024/1024, 0) AS USED_GB\nFROM _SYS_STATISTICS.HOST_SERVICE_MEMORY ORDER BY SERVER_TIMESTAMP;'},
      {l:'Instances',c:'central instance list'},
      {l:'Scale H00 down',c:'central instance resize H00 --memory 128'},
      {l:'Table temperature',c:"SELECT SCHEMA_NAME, TABLE_NAME, PART_ID, LOAD_UNIT, ROUND(MEMORY_SIZE_IN_TOTAL/1024/1024/1024, 1) AS GB\nFROM M_CS_TABLES ORDER BY SCHEMA_NAME, PART_ID;"},
      {l:'Archive to NSE',c:'ALTER TABLE "ARCHIVE"."FIN_DOCS" PAGE LOADABLE CASCADE;'},
      {l:'DEV office hours',c:'central instance schedule H01-DEV --stop "Mon-Fri 18:00" --start "Mon-Fri 07:00"'}
    ],
    steps:[
      {id:'mem',do:'Compare memory use with what you pay for.',hint:'_SYS_STATISTICS.HOST_SERVICE_MEMORY over 30 days.',need:'q:_SYS_STATISTICS.HOST_SERVICE_MEMORY',
        ask:{q:'Peak 231 GB during the migration, about 85 to 97 GB since. Provisioned: 256 GB. Conclusion?',o:['Scale back to 128 GB: it covers normal peaks with headroom','Keep 256 GB in case','Scale to 96 GB, the observed peak'],a:0,x:'Size to the normal peak plus working room, not to a one-off event. Scaling to the exact peak leaves no space for month-end.'}},
      {id:'list',do:'Look at the instances in Cloud Central.',hint:'central instance list',need:'list'},
      {id:'rs',do:'Scale H00 back down.',hint:'central instance resize H00 --memory 128',need:'resize'},
      {id:'sch',do:'H01-DEV runs 24x7 for 40 hours of use. Give it office hours.',hint:'central instance schedule H01-DEV --stop ... --start ...',need:'sched'},
      {id:'tmp',do:'Check data temperature in H00.',hint:'M_CS_TABLES: schema, partition, load unit.',need:'q:M_CS_TABLES',
        ask:{q:'ARCHIVE.FIN_DOCS holds 10 years of compliance documents, read a few times a year. Where should it live?',o:['Warm (NSE) now; the oldest years in HANA Cloud data lake','Fully in memory','Delete it'],a:0,x:'Hot in memory, warm on NSE, cold multi-terabyte history in the data lake. Memory is the expensive tier.'}},
      {id:'nse',do:'Make the archive page loadable.',hint:'ALTER TABLE "ARCHIVE"."FIN_DOCS" PAGE LOADABLE CASCADE;',need:'nse'}
    ],
    take:'Cloud cost follows provisioned memory and uptime. Size to normal peaks plus headroom and scale back after one-off events, stop non-production outside working hours, and keep only hot data in memory: NSE for warm, data lake for cold.'
  };
})();

/* ---------- s8_exp1: after the patch weekend ---------- */
(function(){
  const P='root@hana01:~#';
  SBX_MISSIONS.s8_exp1={
    t:'Monday after the patch weekend: everything slow, one job 20x',
    brief:'This weekend hana01 got a Linux kernel patch and a HANA revision update. Monday 09:00: every ERP screen feels sluggish, and the finance closing query takes 38 s instead of 1.8 s. Management wants HANA downgraded now. You have a root shell and SQL.',
    conn:'PRD tenant (DBA_ADMIN)',
    prompt:P,
    views:{
      M_SQL_PLAN_CACHE:{cols:'STATEMENT_HASH TEXT, STATEMENT_STRING TEXT, EXECUTION_COUNT INTEGER, AVG_EXECUTION_TIME REAL, LAST_EXECUTION_TIMESTAMP TEXT, PLAN_ID INTEGER, EXECUTION_ENGINE TEXT',rows:[
        ['d41c88e02f6a9b17c3e5a0f9d8b7c6e5','SELECT BUKRS, GJAHR, SUM(HSL) FROM SAPHANADB.ACDOCA WHERE RLDNR = ? AND POPER = ? GROUP BY BUKRS, GJAHR',212,38100000,SBXT(2),77120331,'HEX'],
        ['5e9c11aa03b2d0f1e2a3b4c5d6e7f809','SELECT KUNNR, NAME1 FROM SAPHANADB.KNA1 WHERE KUNNR = ?',91022,900,SBXT(0),77120118,'HEX']]},
      '_SYS_STATISTICS.HOST_SQL_PLAN_CACHE':{cols:'SERVER_TIMESTAMP TEXT, STATEMENT_HASH TEXT, AVG_EXECUTION_TIME REAL, EXECUTION_ENGINE TEXT',rows:[[SBXT(4320),'d41c88e02f6a9b17c3e5a0f9d8b7c6e5',1800000,'COLUMN'],[SBXT(10080),'d41c88e02f6a9b17c3e5a0f9d8b7c6e5',1750000,'COLUMN']]},
      M_INIFILE_CONTENT_HISTORY:SBXv('M_INIFILE_CONTENT_HISTORY',[[SBXT(2100),'global.ini','DATABASE','PRD','','memorymanager','statement_memory_limit','0','64','DBA_ADMIN','upgrade checklist step 12, revert after']])
    },
    init:x=>{x.st.os=false;x.st.prompt=P;},
    tiles:[
      {k:'System CPU (sy)',f:x=>({v:x.st.os?'3%':'48%',lvl:x.st.os?'ok':'bad'})},
      {k:'Finance query',f:x=>({v:x.has('hint')?'1.7 s':'38 s',lvl:x.has('hint')?'ok':'bad'})}
    ],
    sh:[
      {re:/^vmstat(\s+\d+){0,2}$/,ev:'vmstat',run:x=>({out:'procs -----------memory---------- ---swap-- -----io---- -system-- ------cpu-----\n r  b   swpd   free   buff  cache   si   so    bi    bo   in   cs us sy id wa st\n'+(x.st.os?'12  0      0  41201  1102 55021    0    0   210  3302 41022 88120 31  3 66  0  0\n11  0      0  41188  1102 55030    0    0   190  3120 40871 87211 30  3 67  0  0':'58  0      0  40211  1101 55002    0    0   220  3410 61022 98120 31 48 21  0  0\n61  0      0  40188  1101 55011    0    0   205  3301 60871 97211 30 49 21  0  0')})},
      {re:/^cat\s+\/sys\/kernel\/mm\/transparent_hugepage\/enabled$/,ev:'thp',run:x=>({out:x.st.os?'always madvise [never]':'[always] madvise never'})},
      {re:/^saptune\s+solution\s+verify(\s+HANA)?$/,run:x=>({out:x.st.os?'[NOTICE] The running system is currently well-tuned according to all of the enabled notes.':'   2684254, 15 | THP                   | never | always | no\n   2684254, 15 | kernel.numa_balancing | 0     | 1      | no\n[NOTICE] The parameters listed above have deviated from the specified notes.',bad:!x.st.os})},
      {re:/^saptune\s+solution\s+(apply|change)\s+HANA$/,run:x=>{x.st.os=true;x.ev('apply');return {out:'All tuning for the solution HANA has been applied.'};}},
      {re:/^hdblcm\b[\s\S]*$|^\/hana\/shared\/PRD\/hdblcm\/hdblcm\b[\s\S]*$/,run:()=>({out:'Sandbox guard: a downgrade is not a supported quick fix. Data written by the new revision cannot simply go back; the realistic way back is a restore from before the upgrade, losing Monday\'s work. Diagnose first.',bad:true})}
    ],
    cmds:[
      {re:/^ALTER\s+SYSTEM\s+ADD\s+STATEMENT\s+HINT\s*\(\s*(\w+)\s*\)\s+FOR\s+([\s\S]+)$/i,run:(x,m)=>{
        if(!/ACDOCA/i.test(m[2])) return {err:[null,'Add the hint for the regressed finance statement (the ACDOCA aggregation).']};
        if(m[1].toUpperCase()!=='NO_USE_HEX_PLAN') return {msg:'Hint '+m[1].toUpperCase()+' stored, but it does not change the engine choice that regressed. Compare EXECUTION_ENGINE before and after the upgrade.',info:true};
        x.run("UPDATE M_SQL_PLAN_CACHE SET AVG_EXECUTION_TIME=1700000, EXECUTION_ENGINE='COLUMN' WHERE STATEMENT_HASH='d41c88e02f6a9b17c3e5a0f9d8b7c6e5'");x.ev('hint');
        return 'Statement executed. The finance statement now avoids the new engine and runs in 1.7 s. This is a workaround: keep it documented and remove it once SAP fixes the regression.';}}
    ],
    snippets:[
      {l:'CPU split',c:'vmstat 2 3'},
      {l:'THP',c:'cat /sys/kernel/mm/transparent_hugepage/enabled'},
      {l:'saptune verify',c:'saptune solution verify HANA'},
      {l:'saptune apply',c:'saptune solution apply HANA'},
      {l:'Finance statement now',c:"SELECT STATEMENT_HASH, EXECUTION_COUNT, ROUND(AVG_EXECUTION_TIME/1000000, 1) AS AVG_SEC, EXECUTION_ENGINE, LEFT(STATEMENT_STRING, 60) AS SQL_TXT\nFROM M_SQL_PLAN_CACHE ORDER BY AVG_EXECUTION_TIME DESC;"},
      {l:'Same statement last week',c:"SELECT SERVER_TIMESTAMP, ROUND(AVG_EXECUTION_TIME/1000000, 1) AS AVG_SEC, EXECUTION_ENGINE\nFROM _SYS_STATISTICS.HOST_SQL_PLAN_CACHE WHERE STATEMENT_HASH = 'd41c88e02f6a9b17c3e5a0f9d8b7c6e5';"},
      {l:'Statement hint',c:'ALTER SYSTEM ADD STATEMENT HINT (NO_USE_HEX_PLAN) FOR\n  SELECT BUKRS, GJAHR, SUM(HSL) FROM SAPHANADB.ACDOCA WHERE RLDNR = ? AND POPER = ? GROUP BY BUKRS, GJAHR;'}
    ],
    steps:[
      {id:'vm',do:'Everything is slow, so start at the bottom: where does CPU go?',hint:'vmstat 2 3',need:'vmstat',
        ask:{q:'sy 48%, us 31%. What does that point to?',o:['The kernel is busy, not HANA\'s own work: look at the OS changes first','HANA needs more CPUs','One bad SQL statement'],a:0,x:'When every query slows down together, check what changed under all of them. High system CPU after a kernel patch smells like OS tuning lost.'}},
      {id:'thp',do:'Check the usual suspect.',hint:'cat /sys/kernel/mm/transparent_hugepage/enabled',need:'thp'},
      {id:'fix',do:'Restore the SAP-recommended OS tuning.',hint:'saptune solution apply HANA',need:'apply'},
      {id:'sql',do:'Screens are fast again. The finance query is still slow: compare it with last week.',hint:'"Finance statement now", then "Same statement last week".',need:'q:_SYS_STATISTICS.HOST_SQL_PLAN_CACHE',
        ask:{q:'Last week 1.8 s on the COLUMN engine, now 38 s on HEX. Downgrade HANA?',o:['No: one statement regressed after the revision; work around that statement and open an SAP incident','Yes, downgrade tonight','Restart HANA to clear the plan'],a:0,x:'One query regressing is a plan problem. A statement hint or an abstract SQL plan pins the old behaviour for that statement only, while SAP fixes it.'}},
      {id:'hint',do:'Pin the old behaviour for this one statement.',hint:'ALTER SYSTEM ADD STATEMENT HINT (NO_USE_HEX_PLAN) FOR <the statement>;',need:'hint'}
    ],
    take:'After a patch weekend: all slow means look under everything (OS, THP, saptune, storage, global parameters); one query slow means plan regression (compare with history, hint or abstract SQL plan, SAP incident). Downgrading is almost never the fix.'
  };
})();

/* ---------- s8_exp2: a "successful" restore that lost a day ---------- */
(function(){
  const P='prdadm@hanadr01:/usr/sap/PRD/HDB00>';
  const blog=x=>x.st.rec2?
    '2026-12-21T09:41:02+00:00  P0012201  RECOVERY RECOVER DATABASE started: UNTIL TIMESTAMP 2026-12-21 07:00:00\n2026-12-21T09:58:40+00:00  P0012201  RECOVERY Log replay up to 2026-12-21 06:59:58 (UTC)\n2026-12-21T09:58:44+00:00  P0012201  RECOVERY RECOVER DATABASE finished successfully':
    '2026-12-21T08:02:11+00:00  P0011907  RECOVERY RECOVER DATA started: USING FILE (\'/hana/backup/data/DB_PRD/COMPLETE_DATA_BACKUP\') CLEAR LOG\n2026-12-21T08:31:50+00:00  P0011907  RECOVERY recovered data backup taken at 2026-12-20 01:00:12 (UTC)\n2026-12-21T08:31:51+00:00  P0011907  RECOVERY log replay: not requested (CLEAR LOG)\n2026-12-21T08:31:53+00:00  P0011907  RECOVERY RECOVER DATA finished successfully';
  SBX_MISSIONS.s8_exp2={
    t:'Restore "successful", but a whole day of invoices is missing',
    brief:'After a storage failure an engineer restored tenant PRD on DR host hanadr01 and got "Statement executed successfully". Before users are let in, finance runs a spot check: every invoice from the last day is missing. Users are still locked out. Find out what was restored and fix it.',
    conn:'PRD tenant on hanadr01 (DBA_ADMIN)',
    prompt:P,
    views:{
      'FIN.INVOICES':{cols:'INVOICE_ID TEXT, CREATED_AT TEXT, AMOUNT_EUR REAL',rows:[['INV-2026-881201','2026-12-19 22:10:04.000',1220.5],['INV-2026-881377','2026-12-20 00:58:41.000',89.9]]},
      M_DATABASES:SBXv('M_DATABASES',[['SYSTEMDB','SystemDB-PRD-00','YES','','','','DEFAULT'],['PRD','Production tenant (DR)','YES','','','','DEFAULT']])
    },
    init:x=>{x.st.logs=false;x.st.rec2=false;},
    tiles:[
      {k:'Recovered to',f:x=>({v:x.st.rec2?'21 Dec 07:00':'20 Dec 01:00',s:'UTC',lvl:x.st.rec2?'ok':'bad'})},
      {k:'User access',f:x=>({v:x.has('open')?'open':'locked',lvl:'ok'})}
    ],
    sh:[
      {re:/^(grep|tail|cat|less)\b[\s\S]*backup\.log[\s\S]*$/,ev:'blog',run:x=>({out:blog(x)})},
      {re:/^ls(\s+-\w+)*\s+\/hana\/backup\/log\/DB_PRD\/?$/,run:x=>({out:x.st.logs?'(96 log backups, 2026-12-20 01:15 to 2026-12-21 07:00)':'(empty: no log backups were copied to the DR host)'})},
      {re:/^hdbbackupdiag\s+[\s\S]*--check[\s\S]*$/,run:x=>{x.ev('diag');return x.st.logs?{out:'Data backup 2026-12-20 01:00 ... OK\nLog backups up to 2026-12-21 07:00 ... OK (96 files)\nRecovery to 2026-12-21 07:00:00 is possible.'}:{out:'Data backup 2026-12-20 01:00 ... OK\nLog backups after 2026-12-20 01:00 ... NOT FOUND in /hana/backup/log/DB_PRD\nLatest reachable point with what is here: 2026-12-20 01:00:12',bad:true};}},
      {re:/^rsync\s+[\s\S]*nfs01:\/hana_backup_prd\/log\/DB_PRD\/?\s+\/hana\/backup\/log\/DB_PRD\/?$/,run:x=>{x.st.logs=true;x.ev('copy');return {out:'sent 412 bytes  received 49.21G bytes\n96 files transferred'};}}
    ],
    cmds:[
      {re:/^SELECT[\s\S]*\bINVOICES\b[\s\S]*$/i,run:x=>{if(!x.has('stopped')||x.st.rec2)return null;return {err:[null,'Tenant PRD is stopped.']};}},
      {re:/^ALTER\s+SYSTEM\s+STOP\s+DATABASE\s+"?PRD"?(\s+IMMEDIATE)?$/i,run:x=>{x.run("UPDATE M_DATABASES SET ACTIVE_STATUS='NO' WHERE DATABASE_NAME='PRD'");x.ev('stopped');return 'Statement executed. Tenant PRD stopped (from SYSTEMDB).';}},
      {re:/^RECOVER\s+DATABASE\s+FOR\s+"?PRD"?\s+UNTIL\s+TIMESTAMP\s+'([^']+)'([\s\S]*)$/i,run:(x,m)=>{
        if(x.one("SELECT ACTIVE_STATUS FROM M_DATABASES WHERE DATABASE_NAME='PRD'")==='YES') return {err:[null,'Stop tenant PRD first.']};
        if(!x.st.logs) return {err:[null,'Recovery would stop at 2026-12-20 01:00:12: no log backups after that point are on this host.']};
        if(!/^2026-12-21 0[6-7]/.test(m[1])) return {err:[null,'Recover to the last log backup before the failure: 2026-12-21 07:00:00 (UTC).']};
        x.st.rec2=true;x.run("UPDATE M_DATABASES SET ACTIVE_STATUS='YES' WHERE DATABASE_NAME='PRD'");
        x.run("INSERT INTO FIN__INVOICES VALUES ('INV-2026-882950','2026-12-20 10:14:22.000',4410.0),('INV-2026-884108','2026-12-20 16:51:09.000',715.2),('INV-2026-884902','2026-12-21 06:58:31.000',129.0)");
        x.ev('rec');return 'Recovery finished: data backup of 20 Dec 01:00 plus 96 log backups replayed up to 2026-12-21 06:59:58 UTC. Tenant PRD started.';}},
      {re:/^ALTER\s+USER[\s\S]*$/i,run:x=>{if(!x.has('verified'))return {err:[null,'Sandbox guard: not before finance has confirmed the latest invoice.']};x.ev('open');return 'Statement executed. Users can log on.';}}
    ],
    after:x=>{if(x.st.rec2&&x.last.indexOf('FIN.INVOICES')>=0)x.ev('verified');},
    snippets:[
      {l:'Latest invoice',c:'SELECT MAX(CREATED_AT) AS LATEST, COUNT(*) AS N FROM FIN.INVOICES;'},
      {l:'What was restored',c:'grep -E "RECOVER|recovered|log replay|finished" /usr/sap/PRD/HDB00/hanadr01/trace/DB_PRD/backup.log | tail -n 20'},
      {l:'Logs on DR host',c:'ls -l /hana/backup/log/DB_PRD'},
      {l:'Check chain',c:"hdbbackupdiag -d /hana/backup/log/DB_PRD --check -u '2026-12-21 07:00:00'"},
      {l:'Fetch log backups',c:'rsync -a nfs01:/hana_backup_prd/log/DB_PRD/ /hana/backup/log/DB_PRD/'},
      {l:'Stop tenant',c:'ALTER SYSTEM STOP DATABASE PRD IMMEDIATE;'},
      {l:'Recover to 07:00',c:"RECOVER DATABASE FOR PRD UNTIL TIMESTAMP '2026-12-21 07:00:00'\n  USING LOG PATH ('/hana/backup/log/DB_PRD') CHECK ACCESS USING FILE;"},
      {l:'Open for users',c:'ALTER USER SAPHANADB ACTIVATE USER NOW;'}
    ],
    steps:[
      {id:'inv',do:'Confirm finance\'s finding yourself.',hint:'Latest invoice in FIN.INVOICES.',need:'q:FIN.INVOICES'},
      {id:'log',do:'Read what the recovery actually did.',hint:'grep backup.log for RECOVER, recovered, log replay.',need:'blog',
        ask:{q:'What happened?',o:['RECOVER DATA ... CLEAR LOG restored the 01:00 data backup and replayed no log at all','The log backups were corrupt','HANA lost data during replay'],a:0,x:'"Successful" only means the command did what it was told. A data-only recovery with CLEAR LOG stops at the backup time. The question is always: recovered to which timestamp?'}},
      {id:'diag',do:'Check whether the logs needed for a later point are on this host.',hint:"hdbbackupdiag ... --check -u '2026-12-21 07:00:00'",need:'diag'},
      {id:'cp',do:'Fetch the log backups from the backup share.',hint:'rsync -a nfs01:/hana_backup_prd/log/DB_PRD/ /hana/backup/log/DB_PRD/',need:'copy'},
      {id:'rec',do:'Recover again, this time to 07:00 with log replay.',hint:'Stop PRD, then RECOVER DATABASE FOR PRD UNTIL TIMESTAMP ...',need:'rec'},
      {id:'ver',do:'Verify with finance before anyone logs on.',hint:'Latest invoice again.',need:'verified',
        ask:{q:'What is your gate before opening access after any recovery?',o:['backup.log shows the recovered timestamp, and the business confirms their latest transaction','The RECOVER statement returned success','The tenant is GREEN'],a:0,x:'Users who start working on a wrong restore point create a second mess on top of the first. Timestamp plus business sign-off, every time.'}},
      {id:'open',do:'Finance confirmed. Let users in.',hint:'ALTER USER SAPHANADB ACTIVATE USER NOW;',need:'open'}
    ],
    take:'"Successful" is not "complete". After any restore, read backup.log for the recovered timestamp, check the log chain with hdbbackupdiag, and let the business confirm their latest transaction before access opens. Give updates every 15 to 30 minutes while you fix it.'
  };
})();
