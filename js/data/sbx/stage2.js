/* SANDBOX MISSIONS: Stage 2 (persistence, savepoints, delta merge, MVCC, load/unload & partitioning) */

/* ---------- s2_persist: /hana/log filling up ---------- */
SBX_MISSIONS.s2_persist={
  t:'2 AM page: /hana/log is 91% full',
  brief:'The night alert says the log volume of tenant PRD is filling up. Writes will freeze when it hits 100%. Find out why segments are not being freed and fix it without breaking point-in-time recovery.',
  views:{
    M_LOG_SEGMENTS:SBXv('M_LOG_SEGMENTS',(function(){
      const r=[];for(let i=0;i<40;i++){const stt=i<36?'Truncated':(i===36?'Writing':'Free');r.push(['hana01',30040,3,0,i,'logsegment_000_'+String(i).padStart(8,'0')+'.dat',stt,SBX_G,stt==='Free'?0:SBX_G,i*262144,(i+1)*262144]);}return r;})()),
    M_BACKUP_CATALOG:SBXv('M_BACKUP_CATALOG',(function(){
      const r=[[8801,'complete data backup',1766300000001,SBXT(1990),SBXT(1940),'successful','','<ok>','PRD']];
      for(let i=0;i<24;i++){const m=24*15-i*15;const ok=m>375;r.push([8900+i,'log backup',1766300400000+i,SBXT(m+400),SBXT(m+400),ok?'successful':'failed','',ok?'<ok>':'Cannot create file /hana/backup/log/DB_PRD/log_backup_3_0_'+(98000000+i*262144)+'_'+(98262144+i*262144)+': No space left on device (rc=28)','PRD']);}
      for(let i=0;i<24;i++){const m=360-i*15;r.push([9000+i,'log backup',1766310000000+i,SBXT(m),SBXT(m),'failed','','Cannot create file /hana/backup/log/DB_PRD/log_backup_3_0_'+(99000000+i*262144)+'_'+(99262144+i*262144)+': No space left on device (rc=28)','PRD']);}
      return r;})()),
    M_DISKS:SBXv('M_DISKS',[
      ['hana01','/hana/data/PRD/','DATA',2048*SBX_G,1310*SBX_G,'xfs'],
      ['hana01','/hana/log/PRD/','LOG',40*SBX_G,36.4*SBX_G,'xfs'],
      ['hana01','/hana/backup/log/','LOG_BACKUP',500*SBX_G,500*SBX_G,'nfs'],
      ['hana01','/hana/backup2/log/','LOG_BACKUP',2048*SBX_G,310*SBX_G,'nfs']]),
    M_INIFILE_CONTENTS:SBXv('M_INIFILE_CONTENTS',[
      ['global.ini','DEFAULT','','','persistence','log_mode','normal'],
      ['global.ini','DEFAULT','','','persistence','enable_auto_log_backup','yes'],
      ['global.ini','DEFAULT','','','persistence','log_backup_timeout_s','900'],
      ['global.ini','SYSTEM','','','persistence','basepath_logbackup','/hana/backup/log'],
      ['indexserver.ini','DEFAULT','','','persistence','log_segment_size_mb','1024']])
  },
  tiles:[
    {k:'/hana/log used',f:x=>{const r=x.q("SELECT USED_SIZE, TOTAL_SIZE FROM M_DISKS WHERE USAGE_TYPE='LOG'")[0];const p=Math.round(100*r[0]/r[1]);return {v:p+'% of '+Math.round(r[1]/SBX_G)+' GB',pct:p,lvl:p>=85?'bad':p>=70?'warn':'ok'};}},
    {k:'Last log backup',f:x=>{const r=x.q("SELECT STATE_NAME, SYS_START_TIME FROM M_BACKUP_CATALOG WHERE ENTRY_TYPE_NAME='log backup' ORDER BY SYS_START_TIME DESC LIMIT 1")[0];return {v:r[0],s:r[1].slice(11,16),lvl:r[0]==='successful'?'ok':'bad'};}},
    {k:'Truncated segments',f:x=>{const n=x.one("SELECT COUNT(*) FROM M_LOG_SEGMENTS WHERE STATE='Truncated'");return {v:n,s:'not backed up yet',lvl:n>10?'bad':'ok'};}}
  ],
  cmds:[
    {re:/^ALTER\s+SYSTEM\s+RECLAIM\s+LOG$/i,run:x=>{
      const free=x.one("SELECT COUNT(*) FROM M_LOG_SEGMENTS WHERE STATE='Free'");
      x.ev('reclaim_try');
      if(!x.st.fixed) return 'Statement executed. 0 GB released: RECLAIM LOG only removes Free segments, and the '+x.one("SELECT COUNT(*) FROM M_LOG_SEGMENTS WHERE STATE='Truncated'")+' Truncated segments are not backed up yet.';
      x.run("DELETE FROM M_LOG_SEGMENTS WHERE STATE='Free' AND SEGMENT_ID < 39");
      x.run("UPDATE M_DISKS SET USED_SIZE=? WHERE USAGE_TYPE='LOG'",[3*SBX_G]);
      x.ev('reclaimed');
      return 'Statement executed. Released '+(free-2)+' Free segments. /hana/log is back to about 8%.';
    }},
    {re:/^ALTER\s+SYSTEM\s+ALTER\s+CONFIGURATION\s*\(\s*'global\.ini'\s*,\s*'SYSTEM'\s*\)\s*SET\s*\(\s*'persistence'\s*,\s*'basepath_logbackup'\s*\)\s*=\s*'([^']+)'(\s+WITH\s+RECONFIGURE)?$/i,run:(x,m)=>{
      const path=m[1].replace(/\/$/,'');
      x.run("UPDATE M_INIFILE_CONTENTS SET VALUE=? WHERE KEY='basepath_logbackup'",[path]);
      if(path!=='/hana/backup2/log') return {err:[null,'Parameter set, but '+path+' is not a mounted backup filesystem on hana01. Check M_DISKS for one with free space.']};
      if(!m[2]) return {msg:'Parameter written to global.ini but not active yet: add WITH RECONFIGURE so it takes effect online.',info:true};
      x.st.fixed=true; x.ev('redirected');
      x.later(3000,x=>{
        let id=9100;
        x.q("SELECT SEGMENT_ID FROM M_LOG_SEGMENTS WHERE STATE='Truncated' ORDER BY SEGMENT_ID").forEach(r=>{x.run('INSERT INTO M_BACKUP_CATALOG VALUES (?,?,?,?,?,?,?,?,?)',[id,'log backup',1766320000000+id,x.now(),x.now(),'successful','','<ok>','PRD']);id++;});
        x.run("UPDATE M_LOG_SEGMENTS SET STATE='Free', USED_SIZE=0 WHERE STATE='Truncated'");
        x.ev('drained');
        return 'Automatic log backups caught up on /hana/backup2/log and a savepoint ran. The 36 segments are now Free.';
      });
      return 'Statement executed. Log backups now write to /hana/backup2/log. Watch the next automatic log backup (a few seconds here).';
    }},
    {re:/^ALTER\s+SYSTEM\s+ALTER\s+CONFIGURATION[\s\S]*'log_mode'\s*\)\s*=\s*'overwrite'/i,run:x=>{x.ev('trap');return {msg:'Blocked by the sandbox: log_mode=overwrite would free the volume by giving up log backups, which breaks point-in-time recovery on production. That turns a disk problem into a data-loss risk.',info:true};}},
    {re:/^ALTER\s+SYSTEM\s+ALTER\s+CONFIGURATION/i,run:()=>({msg:'Configuration statement not simulated in this mission. Look at the [persistence] parameters in M_INIFILE_CONTENTS.',info:true})}
  ],
  sh:[
    {re:/^df(\s+-h)?(\s+\S+)?$/,ev:'df',run:x=>({out:'Filesystem                Size  Used Avail Use% Mounted on\n/dev/mapper/vg_data-data  2.0T  1.3T  738G  64% /hana/data\n/dev/mapper/vg_log-log     40G  '+(x.has('reclaimed')?' 3G   37G   8%':'37G  3.6G  91%')+' /hana/log\nnfs01:/hana_bkp           500G  500G     0 100% /hana/backup\nnfs02:/hana_bkp2          2.0T  310G  1.7T  15% /hana/backup2'})}
  ],
  snippets:[
    {l:'Segments by state',c:'SELECT STATE, COUNT(*) AS SEGMENTS,\n  ROUND(SUM(TOTAL_SIZE)/1024/1024/1024, 1) AS GB\nFROM M_LOG_SEGMENTS\nGROUP BY STATE ORDER BY SEGMENTS DESC;'},
    {l:'Log backup history',c:"SELECT TOP 10 SYS_START_TIME, ENTRY_TYPE_NAME, STATE_NAME, MESSAGE\nFROM M_BACKUP_CATALOG\nWHERE ENTRY_TYPE_NAME = 'log backup'\nORDER BY SYS_START_TIME DESC;"},
    {l:'Disk usage (shell)',c:'df -h'},
    {l:'Persistence params',c:"SELECT FILE_NAME, LAYER_NAME, KEY, VALUE\nFROM M_INIFILE_CONTENTS\nWHERE SECTION = 'persistence';"},
    {l:'Reclaim log',c:'ALTER SYSTEM RECLAIM LOG;'}
  ],
  steps:[
    {id:'seg',do:'Find out what state the log segments are stuck in.',hint:'Group M_LOG_SEGMENTS by STATE.',need:'q:M_LOG_SEGMENTS',
      ask:{q:'Most segments are Truncated. What does that state mean?',o:['Covered by a savepoint but not yet backed up','Backed up and waiting to be reused','Kept for the HSR secondary to catch up'],a:0,x:'Truncated segments still hold the only copy of those redo entries outside the data volume, so HANA must keep them until a log backup has saved them.'}},
    {id:'cat',do:'Check why log backups are not saving them.',hint:'Filter M_BACKUP_CATALOG on log backups, newest first, and read MESSAGE.',need:'q:M_BACKUP_CATALOG',
      ask:{q:'Why have log backups failed for the last 6 hours?',o:['The log backup target filesystem is full','The backint agent has the wrong password','enable_auto_log_backup was switched off'],a:0,x:'"No space left on device" on /hana/backup/log. The database is fine; its backup destination is not.'}},
    {id:'try',do:'Someone suggests ALTER SYSTEM RECLAIM LOG. Try it and see what happens.',hint:'ALTER SYSTEM RECLAIM LOG;',need:'reclaim_try'},
    {id:'df',do:'Confirm the backup filesystem is full and find one with space, from the Linux shell.',hint:'Run df -h in the console (it switches to the shell automatically).',need:'df'},
    {id:'fix',do:'Point log backups at the filesystem with free space, online, and watch the segments drain.',hint:"ALTER SYSTEM ALTER CONFIGURATION ('global.ini','SYSTEM') SET ('persistence','basepath_logbackup') = '/hana/backup2/log' WITH RECONFIGURE;",need:'drained'},
    {id:'rec',do:'Now give the disk space back with RECLAIM LOG.',hint:'Now that the segments are Free, RECLAIM LOG can remove them.',need:'reclaimed'}
  ],
  take:'Log full = find why segments cannot be freed (backup failing, savepoint stuck, or HSR retention). Fix the cause, let automatic log backups catch up, then RECLAIM LOG. Never switch PRD to log_mode=overwrite to escape: it silently kills point-in-time recovery.'
};

/* ---------- s2_savepoint: periodic write freezes ---------- */
SBX_MISSIONS.s2_savepoint={
  t:'Write freezes every 5 minutes, like clockwork',
  brief:'Users report 15-second hangs on every save, roughly every 5 minutes. Read the savepoint history like a DBA: is it storage or a blocking thread? Then resist the tempting bad fix.',
  views:{
    M_SAVEPOINTS:{cols:'HOST TEXT, PORT INTEGER, VOLUME_ID INTEGER, START_TIME TEXT, DURATION REAL, CRITICAL_PHASE_WAIT_TIME REAL, CRITICAL_PHASE_DURATION REAL, FLUSHED_SIZE REAL, PURPOSE TEXT, INITIATION TEXT, STATE TEXT',
      rows:[0,5,10,15,20,25,30,35,40,45].map((m,i)=>['hana01',30040,3,SBXT(m+1),(38+i%3)*1e6,(0.12+0.01*(i%4))*1e6,(14.6+0.4*(i%3))*1e6,(5.8+0.3*(i%3))*SBX_G,'NORMAL','TIMER','DONE'])},
    M_VOLUME_IO_TOTAL_STATISTICS:{cols:'HOST TEXT, PORT INTEGER, TYPE TEXT, PATH TEXT, TOTAL_READ_SIZE REAL, TOTAL_READ_TIME REAL, TOTAL_WRITE_SIZE REAL, TOTAL_WRITE_TIME REAL, TOTAL_IO_TIME REAL',
      rows:[['hana01',30040,'DATA','/hana/data/PRD/mnt00001/hdb00003.00003/',812*SBX_G,2.1e9,1460*SBX_G,3.2e10,3.41e10],
            ['hana01',30040,'LOG','/hana/log/PRD/mnt00001/hdb00003.00003/',3*SBX_G,1.2e7,920*SBX_G,2.1e9,2.11e9]]},
    M_SERVICE_THREADS:SBXv('M_SERVICE_THREADS',[
      ['hana01',30040,'indexserver',91022,'SqlExecutor','ExecutePrepared','UPDATE SAPHANADB.VBAP ...','Running',120,'','',300111,'SAPHANADB','BATCH01','','8a1f'],
      ['hana01',30040,'indexserver',91310,'Savepoint','DataVolumeFlush','flushing 5.8 GB dirty pages','Running',9300,'','',0,'','','','']]),
    M_INIFILE_CONTENTS:SBXv('M_INIFILE_CONTENTS',[['global.ini','DEFAULT','','','persistence','savepoint_interval_s','300']])
  },
  tiles:[
    {k:'Last savepoint critical phase',f:x=>{const r=x.q('SELECT CRITICAL_PHASE_DURATION, CRITICAL_PHASE_WAIT_TIME FROM M_SAVEPOINTS ORDER BY START_TIME DESC LIMIT 1')[0];const d=r[0]/1e6;return {v:d.toFixed(1)+' s',s:'wait '+(r[1]/1e6).toFixed(2)+' s',lvl:d>2?'bad':'ok'};}},
    {k:'savepoint_interval_s',f:x=>{const v=+x.one("SELECT VALUE FROM M_INIFILE_CONTENTS WHERE KEY='savepoint_interval_s' ORDER BY LAYER_NAME DESC LIMIT 1");return {v:v,s:v===300?'default':'changed',lvl:v===300?'ok':'warn'};}},
    {k:'/hana/data write latency',f:x=>{const r=x.q("SELECT TOTAL_WRITE_TIME, TOTAL_WRITE_SIZE FROM M_VOLUME_IO_TOTAL_STATISTICS WHERE TYPE='DATA'")[0];const ms=r[0]/(r[1]/1048576)/1000;return {v:ms.toFixed(1)+' ms',s:'per MB written',lvl:ms>10?'bad':'ok'};}}
  ],
  init:x=>{x.st.storageFixed=false;},
  cmds:[
    {re:/^ALTER\s+SYSTEM\s+ALTER\s+CONFIGURATION\s*\(\s*'global\.ini'\s*,\s*'SYSTEM'\s*\)\s*(SET|UNSET)\s*\(\s*'persistence'\s*,\s*'savepoint_interval_s'\s*\)(\s*=\s*'(\d+)')?(\s+WITH\s+RECONFIGURE)?$/i,run:(x,m)=>{
      const unset=m[1].toUpperCase()==='UNSET', v=unset?300:+m[3];
      if(!unset&&!m[3]) return {err:[257,'sql syntax error: SET needs a value']};
      x.run("DELETE FROM M_INIFILE_CONTENTS WHERE KEY='savepoint_interval_s' AND LAYER_NAME='SYSTEM'");
      if(!unset) x.run("INSERT INTO M_INIFILE_CONTENTS VALUES ('global.ini','SYSTEM','','','persistence','savepoint_interval_s',?)",[String(v)]);
      x.st.interval=v;
      if(v>=1800) x.ev('stretched');
      if(v===300&&x.has('stretched')){x.ev('reverted');
        if(!x.st.storageFixed) x.later(2500,x=>{x.st.storageFixed=true;x.run("UPDATE M_VOLUME_IO_TOTAL_STATISTICS SET TOTAL_WRITE_TIME=TOTAL_WRITE_SIZE/1048576*1600 WHERE TYPE='DATA'");return 'Storage team: /hana/data LUNs moved off the overloaded array. Average write latency is now 1.6 ms. Trigger a savepoint to verify.';});}
      return 'Statement executed. savepoint_interval_s = '+v+(unset?' (default restored)':'')+'.';
    }},
    {re:/^ALTER\s+SYSTEM\s+SAVEPOINT$/i,run:x=>{
      const iv=+x.one("SELECT VALUE FROM M_INIFILE_CONTENTS WHERE KEY='savepoint_interval_s' ORDER BY LAYER_NAME DESC LIMIT 1");
      let crit=x.st.storageFixed?0.38:14.9, flush=5.9;
      if(iv>=1800){flush=5.9*iv/300;crit=x.st.storageFixed?3.1:Math.min(75,14.9*iv/300*0.35);}
      x.run('INSERT INTO M_SAVEPOINTS VALUES (?,?,?,?,?,?,?,?,?,?,?)',['hana01',30040,3,x.now(),(crit+20)*1e6,0.11e6,crit*1e6,flush*SBX_G,'NORMAL','EXECUTED_EXPLICITLY','DONE']);
      if(iv>=1800) x.ev('bigsp');
      if(x.st.storageFixed&&iv===300) x.ev('healthy');
      return 'Statement executed. Savepoint flushed '+flush.toFixed(1)+' GB; critical phase '+crit.toFixed(2)+' s. Re-query M_SAVEPOINTS.';
    }}
  ],
  snippets:[
    {l:'Savepoint history',c:'SELECT TOP 10 START_TIME,\n  ROUND(DURATION/1000000, 1) AS DUR_SEC,\n  ROUND(CRITICAL_PHASE_WAIT_TIME/1000000, 2) AS CRIT_WAIT_SEC,\n  ROUND(CRITICAL_PHASE_DURATION/1000000, 2) AS CRIT_DUR_SEC,\n  ROUND(FLUSHED_SIZE/1024/1024/1024, 1) AS FLUSH_GB\nFROM M_SAVEPOINTS ORDER BY START_TIME DESC;'},
    {l:'Volume I/O latency',c:'SELECT TYPE,\n  ROUND(TOTAL_WRITE_TIME / (TOTAL_WRITE_SIZE/1024/1024) / 1000, 2) AS MS_PER_MB_WRITE,\n  ROUND(TOTAL_READ_TIME / (TOTAL_READ_SIZE/1024/1024) / 1000, 2) AS MS_PER_MB_READ\nFROM M_VOLUME_IO_TOTAL_STATISTICS;'},
    {l:'Threads now',c:'SELECT THREAD_TYPE, THREAD_METHOD, THREAD_DETAIL, DURATION\nFROM M_SERVICE_THREADS;'},
    {l:'Stretch interval (bad)',c:"ALTER SYSTEM ALTER CONFIGURATION ('global.ini','SYSTEM')\n  SET ('persistence','savepoint_interval_s') = '3600' WITH RECONFIGURE;"},
    {l:'Manual savepoint',c:'ALTER SYSTEM SAVEPOINT;'}
  ],
  steps:[
    {id:'read',do:'Read the savepoint history and split the pause into its two parts.',hint:'M_SAVEPOINTS times are microseconds: divide by 1,000,000.',need:'q:M_SAVEPOINTS',
      ask:{q:'Which part of the critical phase is long?',o:['CRITICAL_PHASE_DURATION (flushing the last pages)','CRITICAL_PHASE_WAIT_TIME (waiting for the lock)','Neither: DURATION is the only long value'],a:0,x:'Wait is about 0.1 s, duration about 15 s. HANA got the lock quickly but writing to /hana/data was slow. That points at storage, not at a blocking thread.'}},
    {id:'io',do:'Prove it with volume I/O statistics.',hint:'Compare write time per MB for DATA and LOG in M_VOLUME_IO_TOTAL_STATISTICS. TOTAL_WRITE_TIME is in microseconds.',need:'q:M_VOLUME_IO_TOTAL_STATISTICS',
      ask:{q:'What do the numbers say?',o:['Data volume writes are about 10x slower than log writes','Log volume writes are the slow ones','Both volumes are equally fast'],a:0,x:'Roughly 21 ms per MB on DATA vs about 2 ms on LOG. This is an evidence-based storage escalation.'}},
    {id:'bad',do:'A colleague wants to raise savepoint_interval_s to 3600 to "pause less often". Try it, then force a savepoint.',hint:"Use the 'Stretch interval (bad)' snippet, then ALTER SYSTEM SAVEPOINT;",need:'bigsp',
      ask:{q:'What happened to the critical phase?',o:['It got much longer: an hour of dirty pages flushes at once','It disappeared because savepoints are rarer','It stayed the same'],a:0,x:'Fewer savepoints means more dirty pages each time: a longer freeze, more redo to replay after a crash, and log segments held longer.'}},
    {id:'rev',do:'Undo it: put savepoint_interval_s back to the default.',hint:"ALTER SYSTEM ALTER CONFIGURATION ('global.ini','SYSTEM') UNSET ('persistence','savepoint_interval_s') WITH RECONFIGURE;",need:'reverted'},
    {id:'ver',do:'After the storage fix, verify with a manual savepoint.',hint:'Wait for the storage team message, then ALTER SYSTEM SAVEPOINT; and re-read M_SAVEPOINTS.',need:'healthy'}
  ],
  take:'High CRITICAL_PHASE_DURATION = storage; high CRITICAL_PHASE_WAIT_TIME = a thread holding the lock. Prove it with M_VOLUME_IO_TOTAL_STATISTICS before escalating. Never stretch savepoint_interval_s to hide it.'
};

/* ---------- s2_merge: runaway delta stores ---------- */
(function(){
  /* [schema, table, recordCount, mainGB, deltaGB, deltaRows, autoMerge, lastMergeMinsAgo] */
  const T=[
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
  const BASE=94.3, LIMIT=480, G=SBX_G;
  const oom='out of memory: cannot allocate memory for new main of BILLING.INVOICE_LINES (peak would exceed allocation limit)';
  const merges=[];
  [5,62,121,183,244,301,362,1450,2880].forEach((m,i)=>merges.push(['hana01',30040,'MERGE','AUTO',SBXT(m),41000+i*900,'BILLING','INVOICE_LINES',0,'FALSE',0,'4',oom]));
  merges.push(['hana01',30040,'MERGE','AUTO',SBXT(4310),912000,'BILLING','INVOICE_LINES',0,'TRUE',4100000,'0','']);
  [[12,'SAPHANADB','ACDOCA',3400,610000],[35,'SAPHANADB','MATDOC',2100,280000],[48,'SAPHANADB','CDPOS',1800,190000],[21,'SAPHANADB','VBAP',600,61000],[77,'SAPHANADB','BALDAT',900,52000],[2890,'APP_SCHEMA','SALES_FACT',61000,1900000]]
    .forEach(r=>merges.push(['hana01',30040,'MERGE','AUTO',SBXT(r[0]),r[3],r[1],r[2],0,'TRUE',r[4],'0','']));
  const recalc=x=>{const used=BASE*G+x.one("SELECT IFNULL(SUM(MEMORY_SIZE_IN_TOTAL),0) FROM M_CS_TABLES WHERE LOADED='TRUE'");x.run("UPDATE M_SERVICE_MEMORY SET TOTAL_MEMORY_USED_SIZE=?, HEAP_MEMORY_USED_SIZE=? WHERE SERVICE_NAME='indexserver'",[used,used*0.93]);return used;};
  const tbl=(x,ref)=>{const t=(ref.match(/("[^"]+"|[A-Za-z_][A-Za-z0-9_]*)/g)||[]).map(s=>s.charAt(0)==='"'?s.slice(1,-1):s.toUpperCase());const sch=t.length>1?t[0]:null,name=t[t.length-1];
    const r=x.q('SELECT SCHEMA_NAME, TABLE_NAME FROM M_CS_TABLES WHERE TABLE_NAME=?'+(sch?' AND SCHEMA_NAME=?':''),sch?[name,sch]:[name]);
    if(!r.length) throw x.err(259,'invalid table name: Could not find table/view '+name+(sch?' in schema '+sch:''));return {schema:r[0][0],table:r[0][1]};};
  const merge=(x,tb,mot)=>{
    const r=x.q('SELECT MEMORY_SIZE_IN_MAIN, MEMORY_SIZE_IN_DELTA, RAW_RECORD_COUNT_IN_DELTA FROM M_CS_TABLES WHERE SCHEMA_NAME=? AND TABLE_NAME=?',[tb.schema,tb.table])[0];
    const used=recalc(x), newMain=r[0]+r[1]*0.15, peak=used+newMain, ts=x.now();
    if(peak>LIMIT*G){x.run('INSERT INTO M_DELTA_MERGE_STATISTICS VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',['hana01',30040,'MERGE',mot,ts,38000,tb.schema,tb.table,0,'FALSE',0,'4','out of memory: cannot allocate memory for new main of '+tb.schema+'.'+tb.table+' (peak would exceed allocation limit)']);return {ok:false,peak,used,newMain};}
    x.run('INSERT INTO M_DELTA_MERGE_STATISTICS VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',['hana01',30040,'MERGE',mot,ts,Math.round(4000+newMain/G*5200),tb.schema,tb.table,0,'TRUE',r[2],'0','']);
    x.run("UPDATE M_CS_TABLES SET MEMORY_SIZE_IN_MAIN=?, MEMORY_SIZE_IN_DELTA=?, MEMORY_SIZE_IN_TOTAL=?, RAW_RECORD_COUNT_IN_DELTA=0, RAW_RECORD_COUNT_IN_MAIN=RECORD_COUNT, LAST_MERGE_TIME=?, LOADED='TRUE' WHERE SCHEMA_NAME=? AND TABLE_NAME=?",[newMain,0.05*G,newMain+0.05*G,ts,tb.schema,tb.table]);
    recalc(x);return {ok:true,peak,used,newMain};};
  const REF='((?:"[^"]+"|\\w+)(?:\\s*\\.\\s*(?:"[^"]+"|\\w+))?)';
  SBX_MISSIONS.s2_merge={
    t:'Monday 9 AM: two tables with runaway delta stores',
    brief:'Users say finance reports got slow over the weekend. You are connected to tenant PRD as your admin user. Investigate with real SQL, fix what you can, and prove it worked.',
    views:{
      M_CS_TABLES:SBXv('M_CS_TABLES',T.map(r=>['hana01',30040,r[0],r[1],0,r[2],r[2],r[5],(r[3]+r[4])*G,r[3]*G,r[4]*G,(r[3]+r[4])*G*1.1,'TRUE',SBXT(r[7]),'COLUMN'])),
      TABLES:SBXv('TABLES',T.map(r=>[r[0],r[1],'COLUMN','TRUE',r[6],'FALSE','FALSE','COLUMN',r[2]]).concat([['SAPHANADB','USR02','ROW','FALSE','FALSE','FALSE','FALSE','ROW',5200],['SAPHANADB','VBDATA','ROW','FALSE','FALSE','FALSE','FALSE','ROW',810]])),
      M_DELTA_MERGE_STATISTICS:{cols:'HOST TEXT, PORT INTEGER, TYPE TEXT, MOTIVATION TEXT, START_TIME TEXT, EXECUTION_TIME REAL, SCHEMA_NAME TEXT, TABLE_NAME TEXT, PART_ID INTEGER, SUCCESS TEXT, MERGED_DELTA_RECORDS REAL, LAST_ERROR TEXT, ERROR_DESCRIPTION TEXT',rows:merges},
      M_SERVICE_MEMORY:SBXv('M_SERVICE_MEMORY',[['hana01',30040,'indexserver',0,LIMIT*G,LIMIT*G,0,0]]),
      M_INIFILE_CONTENTS:SBXv('M_INIFILE_CONTENTS',[['indexserver.ini','DEFAULT','','','mergedog','active','yes'],['indexserver.ini','DEFAULT','','','mergedog','check_interval','60000'],['global.ini','SYSTEM','','','memorymanager','global_allocation_limit','491520']])
    },
    after:recalc,
    tiles:[
      {k:'indexserver memory',f:x=>{const r=x.q("SELECT TOTAL_MEMORY_USED_SIZE, EFFECTIVE_ALLOCATION_LIMIT FROM M_SERVICE_MEMORY WHERE SERVICE_NAME='indexserver'")[0];const p=Math.round(100*r[0]/r[1]);return {v:(r[0]/G).toFixed(0)+' / '+(r[1]/G).toFixed(0)+' GB',pct:p,lvl:p>=85?'bad':p>=70?'warn':'ok'};}},
      {k:'Largest delta',f:x=>{const r=x.q('SELECT TABLE_NAME, MEMORY_SIZE_IN_DELTA FROM M_CS_TABLES ORDER BY MEMORY_SIZE_IN_DELTA DESC LIMIT 1')[0];const d=r[1]/G;return {v:d.toFixed(1)+' GB',s:r[0],lvl:d>5?'bad':d>1?'warn':'ok'};}},
      {k:'Last merge',f:x=>{const r=x.q('SELECT TABLE_NAME, SUCCESS, MOTIVATION FROM M_DELTA_MERGE_STATISTICS ORDER BY START_TIME DESC LIMIT 1')[0];return {v:r[1]==='TRUE'?'OK':'FAILED',s:r[0]+' - '+r[2],lvl:r[1]==='TRUE'?'ok':'bad'};}}
    ],
    cmds:[
      {re:new RegExp('^MERGE\\s+DELTA\\s+OF\\s+'+REF+'(\\s+PART\\s+\\d+)?(\\s+WITH\\s+PARAMETERS\\s*\\(([\\s\\S]*)\\))?(\\s+FORCE\\s+REBUILD)?$','i'),run:(x,m)=>{
        const tb=tbl(x,m[1]);
        if(m[2]) return {err:[2048,'column store error: table '+tb.schema+'.'+tb.table+' is not partitioned, so PART does not apply']};
        const smart=m[4]&&/SMART_MERGE'\s*=\s*'ON'/i.test(m[4]);
        const d=x.one('SELECT MEMORY_SIZE_IN_DELTA FROM M_CS_TABLES WHERE SCHEMA_NAME=? AND TABLE_NAME=?',[tb.schema,tb.table]);
        if(smart&&d<0.5*G) return 'Smart merge request accepted. The decision function judged the delta too small to be worth merging, so nothing ran. That is a normal answer for a smart merge.';
        const r=merge(x,tb,smart?'SMART':'HARD');
        x.ev(r.ok?'merged:'+tb.table:'mergefail:'+tb.table);
        if(!r.ok) return {err:[2048,'column store error: merge delta index error: out of memory. Building the new main needs about '+(r.newMain/G).toFixed(1)+' GB; used '+(r.used/G).toFixed(1)+' GB + new main = '+(r.peak/G).toFixed(1)+' GB, above the '+LIMIT+' GB limit.']};
        return 'Statement executed. Peak during merge: '+(r.peak/G).toFixed(1)+' GB of '+LIMIT+' GB. Old main and delta were freed after the switch.';
      }},
      {re:new RegExp('^UNLOAD\\s+'+REF+'$','i'),run:(x,m)=>{
        const tb=tbl(x,m[1]);
        x.st.unl=x.st.unl||{};
        if(!x.st.unl[tb.table]) x.st.unl[tb.table]=x.q('SELECT MEMORY_SIZE_IN_MAIN, MEMORY_SIZE_IN_DELTA FROM M_CS_TABLES WHERE SCHEMA_NAME=? AND TABLE_NAME=?',[tb.schema,tb.table])[0];
        x.run("UPDATE M_CS_TABLES SET LOADED='FALSE', MEMORY_SIZE_IN_TOTAL=0, MEMORY_SIZE_IN_MAIN=0, MEMORY_SIZE_IN_DELTA=0 WHERE SCHEMA_NAME=? AND TABLE_NAME=?",[tb.schema,tb.table]);
        x.ev('unload:'+tb.table);
        return 'Statement executed. '+tb.schema+'.'+tb.table+' is no longer in memory; it reloads from disk on next access.'+(/^ETL_STAGE_HIST/.test(tb.table)?'':' Careful: this is a hot table, so the next query on it pays the reload cost.');
      }},
      {re:new RegExp('^LOAD\\s+'+REF+'(\\s+ALL)?$','i'),run:(x,m)=>{
        const tb=tbl(x,m[1]);const u=(x.st.unl||{})[tb.table];
        if(u){x.run("UPDATE M_CS_TABLES SET LOADED='TRUE', MEMORY_SIZE_IN_MAIN=?, MEMORY_SIZE_IN_DELTA=?, MEMORY_SIZE_IN_TOTAL=? WHERE SCHEMA_NAME=? AND TABLE_NAME=?",[u[0],u[1],u[0]+u[1],tb.schema,tb.table]);delete x.st.unl[tb.table];}
        return 'Statement executed. '+tb.schema+'.'+tb.table+' is loaded into memory.';
      }},
      {re:new RegExp('^ALTER\\s+TABLE\\s+'+REF+'\\s+(ENABLE|DISABLE)\\s+AUTOMERGE$','i'),run:(x,m)=>{
        const tb=tbl(x,m[1]), on=m[2].toUpperCase()==='ENABLE';
        x.run('UPDATE TABLES SET AUTO_MERGE_ON=? WHERE SCHEMA_NAME=? AND TABLE_NAME=?',[on?'TRUE':'FALSE',tb.schema,tb.table]);
        if(on) x.later(4000,x=>{
          const rows=x.q("SELECT c.SCHEMA_NAME, c.TABLE_NAME FROM M_CS_TABLES c JOIN TABLES t ON t.SCHEMA_NAME=c.SCHEMA_NAME AND t.TABLE_NAME=c.TABLE_NAME WHERE t.AUTO_MERGE_ON='TRUE' AND c.MEMORY_SIZE_IN_DELTA > ? AND c.TABLE_NAME <> 'INVOICE_LINES'",[2*G]);
          rows.forEach(r=>{const res=merge(x,{schema:r[0],table:r[1]},'AUTO');x.ev((res.ok?'automerged:':'autofail:')+r[1]);});
          return rows.length?'mergedog ran an AUTO merge on '+rows.map(r=>r[1]).join(', ')+'. Re-run your queries to see it.':'';
        });
        return 'Statement executed. Auto merge is '+(on?'ON':'OFF')+' for '+tb.schema+'.'+tb.table+'.'+(on?' mergedog checks tables every 60 s (sped up to a few seconds here).':'');
      }},
      {re:/^ALTER\s+TABLE\b[\s\S]*\bPARTITION\s+BY\b/i,run:()=>({msg:'Valid idea, and real HANA supports it, but this mission does not simulate repartitioning. The Load & Partitioning topic sandbox does.',info:true})}
    ],
    snippets:[
      {l:'Biggest deltas',c:'SELECT TOP 10 SCHEMA_NAME, TABLE_NAME, RAW_RECORD_COUNT_IN_DELTA,\n  ROUND(MEMORY_SIZE_IN_MAIN/1024/1024/1024, 1) AS MAIN_GB,\n  ROUND(MEMORY_SIZE_IN_DELTA/1024/1024/1024, 1) AS DELTA_GB\nFROM M_CS_TABLES\nORDER BY MEMORY_SIZE_IN_DELTA DESC;'},
      {l:'Merge history',c:'SELECT TOP 20 START_TIME, TABLE_NAME, MOTIVATION, SUCCESS, ERROR_DESCRIPTION\nFROM M_DELTA_MERGE_STATISTICS\nORDER BY START_TIME DESC;'},
      {l:'Auto merge on?',c:"SELECT SCHEMA_NAME, TABLE_NAME, AUTO_MERGE_ON\nFROM TABLES\nWHERE IS_COLUMN_TABLE = 'TRUE';"},
      {l:'Memory headroom',c:'SELECT SERVICE_NAME,\n  ROUND(TOTAL_MEMORY_USED_SIZE/1024/1024/1024, 1) AS USED_GB,\n  ROUND(EFFECTIVE_ALLOCATION_LIMIT/1024/1024/1024, 1) AS LIMIT_GB\nFROM M_SERVICE_MEMORY;'},
      {l:'mergedog config',c:"SELECT FILE_NAME, LAYER_NAME, SECTION, KEY, VALUE\nFROM M_INIFILE_CONTENTS\nWHERE SECTION = 'mergedog';"}
    ],
    steps:[
      {id:'find',do:'Find the column table with the biggest delta store.',hint:'Query M_CS_TABLES and sort by MEMORY_SIZE_IN_DELTA descending. The "Biggest deltas" snippet does it.',need:'q:M_CS_TABLES',
        ask:{q:'Which table has the biggest delta store?',o:['BILLING.INVOICE_LINES','APP_SCHEMA.SALES_FACT','SAPHANADB.ACDOCA'],a:0,x:'INVOICE_LINES carries about 26 GB of unmerged delta. Reads must scan the delta row by row, which is why reports slowed.'}},
      {id:'why1',do:'Find out why INVOICE_LINES is not merging on its own.',hint:'M_DELTA_MERGE_STATISTICS keeps every merge attempt with SUCCESS and ERROR_DESCRIPTION.',need:'q:M_DELTA_MERGE_STATISTICS',
        ask:{q:'Why do the automatic merges of INVOICE_LINES fail?',o:['Not enough free memory to build the new main','Auto merge is switched off for the table','The table hit the 2 billion row limit'],a:0,x:'A merge builds a new main store while the old one is still in memory. For a 95 GB main that needs roughly another 95 GB of headroom, and PRD only has about 62 GB free.'}},
      {id:'why2',do:'SALES_FACT also has a big delta, but no failed merges. Find out why.',hint:'Check the AUTO_MERGE_ON column in the TABLES catalog view.',need:'q:TABLES',
        ask:{q:'Why is SALES_FACT not being merged?',o:['Auto merge was switched off for it','Its merges fail for lack of memory','mergedog is inactive for the whole system'],a:0,x:'Someone switched auto merge off for an ETL load and never switched it back on. mergedog skips tables with AUTO_MERGE_ON = FALSE. M_INIFILE_CONTENTS shows mergedog itself is still active.'}},
      {id:'fix2',do:'Switch auto merge back on for APP_SCHEMA.SALES_FACT and watch mergedog pick it up.',hint:'ALTER TABLE "APP_SCHEMA"."SALES_FACT" ENABLE AUTOMERGE;  then re-run the merge history query after a few seconds.',need:'automerged:SALES_FACT'},
      {id:'try1',do:'Check memory headroom, then try a hard merge of BILLING.INVOICE_LINES anyway.',hint:'MERGE DELTA OF "BILLING"."INVOICE_LINES";  Expect it to fail: that is the lesson.',need:'mergefail:INVOICE_LINES'},
      {id:'fix1',do:'Free headroom safely and merge INVOICE_LINES for real.',hint:'The ETL team confirmed the two ETL_STAGE history tables are cold. UNLOAD them (they reload from disk on next access, no data is lost), check M_SERVICE_MEMORY, then run the merge again.',need:'merged:INVOICE_LINES'}
    ],
    take:'Big delta = slow reads. Check M_DELTA_MERGE_STATISTICS for the reason before acting: memory (free headroom, or partition so each merge is smaller) or auto merge off (switch it back on). Never fire hard merges on giant tables without checking headroom first.'
  };
})();

/* ---------- s2_mvcc: idle snapshot blocker ---------- */
SBX_MISSIONS.s2_mvcc={
  t:'Memory has climbed for 18 hours and postings are stuck',
  brief:'An alert fired for a high MVCC version count, and the finance team says GL postings hang. Find the one session behind both problems and remove it the right way.',
  views:{
    M_MVCC_OVERVIEW:{cols:'HOST TEXT, PORT INTEGER, NAME TEXT, VALUE TEXT',rows:[
      ['hana01',30040,'NUM_VERSIONS','48210337'],['hana01',30040,'MAX_VERSIONS_PER_RECORD','1904'],['hana01',30040,'TABLE_ID_OF_MAX_NUM_VERSIONS','188431'],
      ['hana01',30040,'MIN_SNAPSHOT_TS','118204411'],['hana01',30040,'GLOBAL_TS','131993012']]},
    M_TRANSACTIONS:{cols:'HOST TEXT, PORT INTEGER, CONNECTION_ID INTEGER, TRANSACTION_ID INTEGER, UPDATE_TRANSACTION_ID INTEGER, START_TIME TEXT, MIN_MVCC_SNAPSHOT_TIMESTAMP REAL, TRANSACTION_STATUS TEXT, TRANSACTION_TYPE TEXT, ISOLATION_LEVEL TEXT',rows:[
      ['hana01',30040,398104,77,52011,SBXT(1092),118204411,'ACTIVE','USER TRANSACTION','READ COMMITTED'],
      ['hana01',30040,300221,301,0,SBXT(2),131990004,'ACTIVE','USER TRANSACTION','READ COMMITTED'],
      ['hana01',30040,300229,309,61002,SBXT(4),131988120,'ACTIVE','USER TRANSACTION','READ COMMITTED'],
      ['hana01',30040,300233,311,61009,SBXT(3),131989200,'ACTIVE','USER TRANSACTION','READ COMMITTED'],
      ['hana01',30040,300240,315,61014,SBXT(2),131990100,'ACTIVE','USER TRANSACTION','READ COMMITTED']]},
    M_CONNECTIONS:SBXv('M_CONNECTIONS',[
      ['hana01',30040,398104,'IDLE','DEV_RMEHTA','dev-laptop-17','10.20.4.117',SBXT(1100),65520000,77,'','FIN'],
      ['hana01',30040,300221,'RUNNING','SAPHANADB','s4app01','10.20.1.11',SBXT(600),0,301,'300221-1','SAPHANADB'],
      ['hana01',30040,300229,'RUNNING','SAPHANADB','s4app01','10.20.1.11',SBXT(600),0,309,'300229-4','SAPHANADB'],
      ['hana01',30040,300233,'RUNNING','SAPHANADB','s4app02','10.20.1.12',SBXT(500),0,311,'300233-2','SAPHANADB'],
      ['hana01',30040,300240,'RUNNING','SAPHANADB','s4app02','10.20.1.12',SBXT(500),0,315,'300240-9','SAPHANADB']]),
    M_BLOCKED_TRANSACTIONS:{cols:'HOST TEXT, PORT INTEGER, BLOCKED_CONNECTION_ID INTEGER, BLOCKED_TRANSACTION_ID INTEGER, LOCK_OWNER_CONNECTION_ID INTEGER, LOCK_OWNER_TRANSACTION_ID INTEGER, LOCK_TYPE TEXT, LOCK_MODE TEXT, WAITING_SCHEMA_NAME TEXT, WAITING_OBJECT_NAME TEXT, BLOCKED_TIME TEXT',rows:[
      ['hana01',30040,300229,309,398104,77,'RECORD','EXCLUSIVE','FIN','GL_POSTINGS',SBXT(4)],
      ['hana01',30040,300233,311,398104,77,'RECORD','EXCLUSIVE','FIN','GL_POSTINGS',SBXT(3)],
      ['hana01',30040,300240,315,300229,309,'RECORD','EXCLUSIVE','FIN','GL_POSTINGS',SBXT(2)]]}
  },
  tiles:[
    {k:'MVCC versions',f:x=>{const v=+x.one("SELECT VALUE FROM M_MVCC_OVERVIEW WHERE NAME='NUM_VERSIONS'");return {v:v.toLocaleString(),lvl:v>10000000?'bad':v>1000000?'warn':'ok',s:'NUM_VERSIONS'};}},
    {k:'Blocked transactions',f:x=>{const n=x.one('SELECT COUNT(*) FROM M_BLOCKED_TRANSACTIONS');return {v:n,lvl:n?'bad':'ok',s:'on FIN.GL_POSTINGS'};}}
  ],
  cmds:[
    {re:/^ALTER\s+SYSTEM\s+CANCEL\s+(SESSION|WORK\s+IN\s+SESSION)\s+'?(\d+)'?$/i,run:(x,m)=>{
      const id=+m[2];const c=x.q('SELECT CONNECTION_STATUS FROM M_CONNECTIONS WHERE CONNECTION_ID=?',[id]);
      if(!c.length) return {err:[2,'general error: connection '+id+' does not exist']};
      if(id===398104) x.ev('cancel');
      return id===398104?'Statement executed. Connection 398104 is IDLE: there is no running statement to cancel. Its open transaction, its row locks and its old snapshot are all still there.':'Statement executed. The running statement of connection '+id+' was cancelled. That was a victim, not the blocker.';
    }},
    {re:/^ALTER\s+SYSTEM\s+DISCONNECT\s+SESSION\s+'?(\d+)'?$/i,run:(x,m)=>{
      const id=+m[1];const c=x.q('SELECT USER_NAME FROM M_CONNECTIONS WHERE CONNECTION_ID=?',[id]);
      if(!c.length) return {err:[2,'general error: connection '+id+' does not exist']};
      x.run('DELETE FROM M_CONNECTIONS WHERE CONNECTION_ID=?',[id]);x.run('DELETE FROM M_TRANSACTIONS WHERE CONNECTION_ID=?',[id]);
      if(id!==398104) return 'Statement executed. Connection '+id+' ('+c[0][0]+') was a victim waiting on a lock. You just killed a business transaction; the blocker is still there.';
      x.run('DELETE FROM M_BLOCKED_TRANSACTIONS');x.run("UPDATE M_MVCC_OVERVIEW SET VALUE='118204990' WHERE NAME='MIN_SNAPSHOT_TS'");
      x.ev('disc');
      x.later(3000,x=>{x.run("UPDATE M_MVCC_OVERVIEW SET VALUE='21480' WHERE NAME='NUM_VERSIONS'");x.run("UPDATE M_MVCC_OVERVIEW SET VALUE='3' WHERE NAME='MAX_VERSIONS_PER_RECORD'");x.ev('gc');return 'MVCC garbage collection caught up: NUM_VERSIONS is back to about 21 thousand.';});
      return 'Statement executed. Connection 398104 was closed and its uncommitted change rolled back. Locks released; the waiting postings continue. Garbage collection can now remove old versions.';
    }}
  ],
  snippets:[
    {l:'MVCC overview',c:'SELECT NAME, VALUE FROM M_MVCC_OVERVIEW;'},
    {l:'Oldest snapshots',c:'SELECT TOP 10 CONNECTION_ID, START_TIME, MIN_MVCC_SNAPSHOT_TIMESTAMP, TRANSACTION_STATUS\nFROM M_TRANSACTIONS\nWHERE MIN_MVCC_SNAPSHOT_TIMESTAMP > 0\nORDER BY MIN_MVCC_SNAPSHOT_TIMESTAMP ASC;'},
    {l:'Who is it?',c:'SELECT CONNECTION_ID, CONNECTION_STATUS, USER_NAME, CLIENT_HOST,\n  ROUND(IDLE_TIME/1000/3600, 1) AS IDLE_HOURS\nFROM M_CONNECTIONS\nORDER BY IDLE_TIME DESC;'},
    {l:'Lock waits',c:'SELECT BLOCKED_CONNECTION_ID, LOCK_OWNER_CONNECTION_ID, LOCK_TYPE, WAITING_OBJECT_NAME, BLOCKED_TIME\nFROM M_BLOCKED_TRANSACTIONS;'},
    {l:'Cancel (try)',c:"ALTER SYSTEM CANCEL SESSION '398104';"}
  ],
  steps:[
    {id:'ov',do:'Confirm the version pile-up.',hint:'SELECT NAME, VALUE FROM M_MVCC_OVERVIEW;',need:'q:M_MVCC_OVERVIEW',
      ask:{q:'48 million versions means what?',o:['Some old snapshot stops garbage collection from removing old row versions','A table has 48 million rows waiting in the delta store','48 million transactions are open right now'],a:0,x:'Garbage collection can only drop a version once no open snapshot might still need it. One old snapshot pins everything newer than it.'}},
    {id:'old',do:'Find the transaction holding the oldest snapshot.',hint:'Sort M_TRANSACTIONS by MIN_MVCC_SNAPSHOT_TIMESTAMP ascending.',need:'q:M_TRANSACTIONS',
      ask:{q:'Which connection holds the oldest snapshot?',o:['398104','300221','300240'],a:0,x:'398104 started about 18 hours ago, the same time memory started climbing.'}},
    {id:'who',do:'Identify the owner and check the lock queue.',hint:'Look up 398104 in M_CONNECTIONS, then check M_BLOCKED_TRANSACTIONS for the root lock owner.',need:'q:M_BLOCKED_TRANSACTIONS',
      ask:{q:'What is connection 398104?',o:['An idle developer SQL console with an uncommitted update','A running batch job that is still busy','The S/4HANA update work process'],a:0,x:'DEV_RMEHTA from a laptop, idle for 18 hours, with an open transaction. It is also the root lock owner on GL_POSTINGS: 300240 waits on 300229, which waits on 398104.'}},
    {id:'cancel',do:'Try CANCEL SESSION on it first, and see why it is not enough.',hint:"ALTER SYSTEM CANCEL SESSION '398104';",need:'cancel'},
    {id:'disc',do:'Remove it properly (in real life: after the owner or manager agrees).',hint:"ALTER SYSTEM DISCONNECT SESSION '398104';  then re-check M_MVCC_OVERVIEW after a few seconds.",need:'gc'}
  ],
  take:'One idle open transaction can both block writers and pin MVCC garbage collection. Find it via M_TRANSACTIONS and M_BLOCKED_TRANSACTIONS (root owner = the one not itself waiting). CANCEL stops a running statement; only DISCONNECT ends an idle open transaction.'
};

/* ---------- s2_load_part: unloads and the 2 billion row wall ---------- */
SBX_MISSIONS.s2_load_part={
  t:'Slow Monday mornings, and a table about to hit 2 billion rows',
  brief:'Every morning the first reports are 10x slower. Also, the order fact table keeps growing. Find the cause of the slow mornings, warm up the hot table, and partition the big table before inserts start failing.',
  views:{
    M_CS_UNLOADS:{cols:'UNLOAD_TIME TEXT, HOST TEXT, PORT INTEGER, SCHEMA_NAME TEXT, TABLE_NAME TEXT, PART_ID INTEGER, COLUMN_NAME TEXT, REASON TEXT',rows:(function(){
      const r=[];[['HOT_LOOKUP','MATERIAL_ID'],['HOT_LOOKUP','PRICE'],['HOT_LOOKUP','VALID_FROM'],['FACT_ORDERS','NET_VALUE'],['FACT_ORDERS','CUSTOMER_ID'],['ORDER_ITEMS','QTY']].forEach((c,i)=>r.push([SBXT(395-i*3),'hana01',30040,'APP_SCHEMA',c[0],0,c[1],'LOW MEMORY']));
      r.push([SBXT(5000),'hana01',30040,'APP_SCHEMA','OLD_STAGING',0,'','EXPLICIT']);return r;})()},
    M_CS_TABLES:SBXv('M_CS_TABLES',[
      ['hana01',30040,'APP_SCHEMA','FACT_ORDERS',0,2031000000,2028000000,3000000,148*SBX_G,146*SBX_G,2*SBX_G,160*SBX_G,'PARTIALLY',SBXT(30),'COLUMN'],
      ['hana01',30040,'APP_SCHEMA','HOT_LOOKUP',0,9200000,9200000,0,0.2*SBX_G,0.2*SBX_G,0,3.1*SBX_G,'PARTIALLY',SBXT(900),'COLUMN'],
      ['hana01',30040,'APP_SCHEMA','ORDER_ITEMS',0,610000000,609000000,1000000,44*SBX_G,43*SBX_G,1*SBX_G,47*SBX_G,'TRUE',SBXT(40),'COLUMN'],
      ['hana01',30040,'APP_SCHEMA','OLD_STAGING',0,120000000,120000000,0,0,0,0,9*SBX_G,'FALSE',SBXT(9000),'COLUMN']]),
    TABLES:SBXv('TABLES',[['APP_SCHEMA','FACT_ORDERS','COLUMN','TRUE','TRUE','FALSE','FALSE','COLUMN',2031000000],['APP_SCHEMA','HOT_LOOKUP','COLUMN','TRUE','TRUE','FALSE','FALSE','COLUMN',9200000],['APP_SCHEMA','ORDER_ITEMS','COLUMN','TRUE','TRUE','FALSE','FALSE','COLUMN',610000000],['APP_SCHEMA','OLD_STAGING','COLUMN','TRUE','TRUE','FALSE','FALSE','COLUMN',120000000]]),
    CONSTRAINTS:{cols:'SCHEMA_NAME TEXT, TABLE_NAME TEXT, COLUMN_NAME TEXT, POSITION INTEGER, CONSTRAINT_NAME TEXT, IS_PRIMARY_KEY TEXT, IS_UNIQUE_KEY TEXT',rows:[
      ['APP_SCHEMA','FACT_ORDERS','ORDER_ID',1,'_SYS_TREE_CS_#188201_#0_#P0','TRUE','TRUE'],['APP_SCHEMA','HOT_LOOKUP','MATERIAL_ID',1,'_SYS_TREE_CS_#188210_#0_#P0','TRUE','TRUE'],['APP_SCHEMA','ORDER_ITEMS','ORDER_ID',1,'_SYS_TREE_CS_#188215_#0_#P0','TRUE','TRUE'],['APP_SCHEMA','ORDER_ITEMS','ITEM_NO',2,'_SYS_TREE_CS_#188215_#0_#P0','TRUE','TRUE']]}
  },
  tiles:[
    {k:'FACT_ORDERS rows (max per part)',f:x=>{const n=x.one("SELECT MAX(RECORD_COUNT) FROM M_CS_TABLES WHERE TABLE_NAME='FACT_ORDERS'");const p=Math.round(100*n/2147483647);return {v:(n/1e9).toFixed(2)+' bn',pct:p,s:p+'% of the 2,147,483,647 limit',lvl:p>=90?'bad':p>=70?'warn':'ok'};}},
    {k:'HOT_LOOKUP loaded',f:x=>{const r=x.one("SELECT LOADED FROM M_CS_TABLES WHERE TABLE_NAME='HOT_LOOKUP'");return {v:r,lvl:r==='TRUE'?'ok':'warn'};}}
  ],
  cmds:[
    {re:/^LOAD\s+("?APP_SCHEMA"?\s*\.\s*)?"?HOT_LOOKUP"?(\s+ALL)?$/i,run:(x,m)=>{
      if(!m[2]) return {msg:'Statement executed, but LOAD without ALL only loads what was requested by name. Use LOAD ... ALL to bring every column into memory.',info:true};
      x.run("UPDATE M_CS_TABLES SET LOADED='TRUE', MEMORY_SIZE_IN_MAIN=?, MEMORY_SIZE_IN_TOTAL=? WHERE TABLE_NAME='HOT_LOOKUP'",[2.9*SBX_G,2.9*SBX_G]);x.ev('loaded');
      return 'Statement executed. All columns of APP_SCHEMA.HOT_LOOKUP are in memory (2.9 GB). The first report no longer pays the load cost.';}},
    {re:/^UNLOAD\s+/i,run:()=>({msg:'Statement executed. (Unloading is not what this mission needs: the problem is tables being unloaded, not too few.)',info:true})},
    {re:/^ALTER\s+TABLE\s+("?APP_SCHEMA"?\s*\.\s*)?"?(\w+)"?\s+PARTITION\s+BY\s+(HASH|RANGE|ROUNDROBIN)\s*(\(\s*"?(\w+)"?\s*\))?[\s\S]*?(PARTITIONS\s+(\d+))?$/i,run:(x,m)=>{
      const tb=m[2].toUpperCase(), kind=m[3].toUpperCase(), col=(m[5]||'').toUpperCase(), n=+(m[7]||0);
      if(tb!=='FACT_ORDERS') return {msg:'Only FACT_ORDERS needs partitioning in this mission.',info:true};
      if(kind==='ROUNDROBIN') return {err:[2048,'column store error: fail to alter partition: ROUNDROBIN partitioning is not allowed on a table with a primary key']};
      if(col&&col!=='ORDER_ID') return {err:[2048,'column store error: fail to alter partition: [2593] Error during split/merge operation; partition column '+col+' must be part of the PRIMARY KEY']};
      if(kind==='RANGE') return {msg:'RANGE on ORDER_ID would work, but needs a full list of ranges. For even growth use HASH (ORDER_ID) PARTITIONS 8.',info:true};
      if(!n||n<2) return {err:[257,'sql syntax error: give the number of partitions, e.g. PARTITIONS 8']};
      x.run("DELETE FROM M_CS_TABLES WHERE TABLE_NAME='FACT_ORDERS'");
      for(let i=1;i<=n;i++){const rc=Math.round(2031000000/n);x.run('INSERT INTO M_CS_TABLES VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',['hana01',30040,'APP_SCHEMA','FACT_ORDERS',i,rc,rc,0,148/n*SBX_G,148/n*SBX_G,0,160/n*SBX_G,'TRUE',x.now(),'COLUMN']);}
      x.run("UPDATE TABLES SET IS_PARTITIONED='TRUE' WHERE TABLE_NAME='FACT_ORDERS'");x.ev('parted');
      return 'Statement executed. FACT_ORDERS now has '+n+' HASH partitions on ORDER_ID, about '+Math.round(2031/n)+' million rows each. (In real life this runs in a maintenance window with RAM headroom for a full copy.)';}}
  ],
  snippets:[
    {l:'Recent unloads',c:'SELECT TOP 20 UNLOAD_TIME, TABLE_NAME, COLUMN_NAME, REASON\nFROM M_CS_UNLOADS\nORDER BY UNLOAD_TIME DESC;'},
    {l:'Row counts per part',c:'SELECT SCHEMA_NAME, TABLE_NAME, PART_ID, RECORD_COUNT, LOADED\nFROM M_CS_TABLES\nORDER BY RECORD_COUNT DESC;'},
    {l:'Primary key columns',c:"SELECT TABLE_NAME, COLUMN_NAME, POSITION\nFROM CONSTRAINTS\nWHERE IS_PRIMARY_KEY = 'TRUE';"},
    {l:'Warm up table',c:'LOAD "APP_SCHEMA"."HOT_LOOKUP" ALL;'},
    {l:'Partition (wrong key)',c:'ALTER TABLE "APP_SCHEMA"."FACT_ORDERS"\n  PARTITION BY HASH (CUSTOMER_ID) PARTITIONS 8;'}
  ],
  steps:[
    {id:'unl',do:'Find out why mornings are slow.',hint:'M_CS_UNLOADS keeps every unload with a REASON.',need:'q:M_CS_UNLOADS',
      ask:{q:'Why were HOT_LOOKUP columns unloaded overnight?',o:['LOW MEMORY: something used up RAM around 02:30','An admin ran UNLOAD by hand','They had not been used for weeks'],a:0,x:'REASON = LOW MEMORY at about 02:30, during the night batch. HANA pushed out columns to survive, and the first morning reports had to load them back from disk.'}},
    {id:'warm',do:'Warm up APP_SCHEMA.HOT_LOOKUP so the first report is fast.',hint:'LOAD "APP_SCHEMA"."HOT_LOOKUP" ALL;',need:'loaded'},
    {id:'rows',do:'Check the row counts of the big tables.',hint:'Sort M_CS_TABLES by RECORD_COUNT.',need:'q:M_CS_TABLES',
      ask:{q:'Which statement is true about FACT_ORDERS?',o:['At 2.03 billion rows it is about 95% of the per-partition limit','It is fine: the limit is 2 billion per schema','It is fine: column tables have no row limit'],a:0,x:'A single column table or partition holds at most 2,147,483,647 rows. When it is full, inserts and merges fail. Partition well before that.'}},
    {id:'pk',do:'Check which columns can be the partition key.',hint:"Look at CONSTRAINTS where IS_PRIMARY_KEY = 'TRUE'.",need:'q:CONSTRAINTS'},
    {id:'part',do:'Partition FACT_ORDERS into 8 HASH partitions on a valid key.',hint:'Try the "wrong key" snippet first if you like, then: ALTER TABLE "APP_SCHEMA"."FACT_ORDERS" PARTITION BY HASH (ORDER_ID) PARTITIONS 8;',need:'parted'}
  ],
  take:'M_CS_UNLOADS with REASON = LOW MEMORY explains slow first queries: fix the RAM consumer, do not just preload everything. Watch RECORD_COUNT per partition against 2,147,483,647, and partition on a primary key column well before the wall.'
};
