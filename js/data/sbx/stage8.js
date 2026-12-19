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
