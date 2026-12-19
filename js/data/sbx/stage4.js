/* SANDBOX MISSIONS: Stage 4 (backup types, catalog & log backups, recovery, diagnosis, system copy) */

/* ---------- s4_copy: refresh QAS from a PRD backup ---------- */
(function(){
  const DIR='/hana/backup/refresh';
  const files='total 287441928\n-rw-r----- 1 qasadm sapsys       172032 Dec 21 06:00 PRD_COMPLETE_databackup_0_1\n-rw-r----- 1 qasadm sapsys 294339502080 Dec 21 06:41 PRD_COMPLETE_databackup_3_1';
  const prodHost=/bwphana01|crmphana01/i;
  SBX_MISSIONS.s4_copy={
    t:'Refresh QAS with last night\'s PRD data',
    brief:'Testers need QAS to look like production before Friday. The storage team copied the 06:00 PRD complete data backup to '+DIR+' on the QAS host. You are logged on to the QAS SYSTEMDB as SYSTEM, and you have a qasadm shell. Restore it into tenant QAS without touching anything in production.',
    conn:'SYSTEMDB@QAS (SYSTEM)',
    prompt:'qasadm@hanaq01:/usr/sap/QAS/HDB00>',
    views:{
      M_DATABASES:SBXv('M_DATABASES',[['SYSTEMDB','SystemDB-QAS-00','YES','','','','DEFAULT'],['QAS','QAS tenant (testing)','YES','','','','DEFAULT']]),
      M_DATABASE:SBXv('M_DATABASE',[['QAS','SYSTEMDB','hanaq01',SBXT(40320),'2.00.079.00.1726130210','TEST']]),
      REMOTE_SOURCES:{cols:'REMOTE_SOURCE_NAME TEXT, ADAPTER_NAME TEXT, CONNECTION_INFO TEXT, AGENT_NAME TEXT',rows:[]}
    },
    init:x=>{x.st.conn='SYSTEMDB@QAS (SYSTEM)';x.st.rec=false;},
    tiles:[
      {k:'Tenant QAS',f:x=>{const a=x.one("SELECT ACTIVE_STATUS FROM M_DATABASES WHERE DATABASE_NAME='QAS'");return {v:a==='YES'?'running':'stopped',s:x.st.rec?'data from PRD 06:00':'old QAS data',lvl:a==='YES'?(x.st.rec?'ok':'warn'):'bad'};}},
      {k:'Links to production',f:x=>{if(!x.st.rec)return {v:'n/a',s:'before restore'};const n=x.q('SELECT CONNECTION_INFO FROM REMOTE_SOURCES').filter(r=>prodHost.test(r[0])).length;return {v:n+' remote source'+(n===1?'':'s'),s:n?'QAS can reach PRD systems':'fenced',lvl:n?'bad':'ok'};}}
    ],
    sh:[
      {re:/^ls(\s+-\w+)*\s+\/hana\/backup\/refresh\/?$/,ev:'ls',run:()=>({out:files})},
      {re:/^hdbbackupcheck\s+(-v\s+)?\/hana\/backup\/refresh\/PRD_COMPLETE_databackup_(\d)_1$/,ev:'chk',run:(x,m)=>({out:'Backup \''+DIR+'/PRD_COMPLETE_databackup_'+m[2]+'_1\' successfully checked.\n'+(m[1]?'  (simulated summary of the -v header)\n  source database      : PRD (system HDP)\n  backup id            : 1766296800117\n  database version     : 2.00.077.00.1710325774\n  backup start time    : 2026-12-21 06:00:12\n':'(Add -v to see the backup header: source database and version.)')})},
      {re:/^HDB\s+version$/,run:()=>({out:'HDB version info:\n  version:             2.00.079.00.1726130210\n  branch:              fa/hana2sp07\n  compile date:        2024-09-12'})},
      {re:/^hdbbackupcheck\b[\s\S]*$/,run:()=>({out:'Backup file not found. Check the path with ls -l '+DIR,bad:true})}
    ],
    cmds:[
      {re:/^ALTER\s+SYSTEM\s+STOP\s+DATABASE\s+"?(\w+)"?$/i,run:(x,m)=>{
        const d=m[1].toUpperCase();
        if(d==='SYSTEMDB') return {err:[null,'SYSTEMDB cannot be stopped with SQL. You want the tenant: ALTER SYSTEM STOP DATABASE QAS']};
        if(d!=='QAS') return {err:[null,'database '+d+' does not exist on this system (you are on QAS, not PRD)']};
        x.run("UPDATE M_DATABASES SET ACTIVE_STATUS='NO' WHERE DATABASE_NAME='QAS'");x.ev('stop');
        return 'Statement executed. Tenant QAS stopped. Testers are now offline, which is why this runs in an agreed window.';}},
      {re:/^ALTER\s+SYSTEM\s+START\s+DATABASE\s+"?(\w+)"?$/i,run:(x,m)=>{
        if(m[1].toUpperCase()!=='QAS') return {err:[null,'database '+m[1].toUpperCase()+' does not exist on this system']};
        x.run("UPDATE M_DATABASES SET ACTIVE_STATUS='YES' WHERE DATABASE_NAME='QAS'");
        return 'Statement executed. Tenant QAS started'+(x.st.rec?'.':' with its old data. Stop it again before you recover.');}},
      {re:/^RECOVER\s+DATA\s+FOR\s+"?(\w+)"?\s+USING\s+FILE\s*\(\s*'([^']+)'\s*\)([\s\S]*)$/i,run:(x,m)=>{
        x.ev('tryrec');
        if(m[1].toUpperCase()!=='QAS') return {err:[null,'database '+m[1].toUpperCase()+' does not exist on this system: the target is tenant QAS']};
        if(m[2].replace(/\/$/,'')!==DIR+'/PRD_COMPLETE') return {err:[null,'backup not found: '+m[2]+'. Give the file prefix, without _databackup_N_1: \''+DIR+'/PRD_COMPLETE\'']};
        if(x.one("SELECT ACTIVE_STATUS FROM M_DATABASES WHERE DATABASE_NAME='QAS'")==='YES') return {err:[null,'Recovery of tenant QAS cannot start while QAS is running. Stop it first: ALTER SYSTEM STOP DATABASE QAS']};
        if(!/CLEAR\s+LOG/i.test(m[3])) return {err:[null,'Recovery stopped: this backup comes from another database (PRD), so the log in QAS\'s log area cannot continue it. Add CLEAR LOG to start a fresh log for the copy.']};
        x.st.rec=true;x.ev('rec');
        x.run("UPDATE M_DATABASES SET ACTIVE_STATUS='YES' WHERE DATABASE_NAME='QAS'");
        x.run('DELETE FROM REMOTE_SOURCES');
        x.run("INSERT INTO REMOTE_SOURCES VALUES ('BW_LIVE','hanaodbc','ServerNode=bwphana01:30015;','')");
        x.run("INSERT INTO REMOTE_SOURCES VALUES ('CRM_SDA','hanaodbc','ServerNode=crmphana01:30041;','')");
        x.run("INSERT INTO REMOTE_SOURCES VALUES ('FX_RATES','hanaodbc','ServerNode=fxhub01:30015;','')");
        x.st.conn='QAS tenant (SYSTEM)';
        return 'Recovery finished in 21 min 40 s (simulated). Tenant QAS restarted with PRD data as of 2026-12-21 06:00. You are now connected to tenant QAS. Note: users and passwords inside the tenant are now the ones from PRD.';}},
      {re:/^RECOVER\s+(DATA|DATABASE)\b[\s\S]*$/i,run:()=>({err:[null,'For this refresh use a file-based data recovery: RECOVER DATA FOR QAS USING FILE (\''+DIR+'/PRD_COMPLETE\') CLEAR LOG']})},
      {re:/^ALTER\s+REMOTE\s+SOURCE\s+"?(\w+)"?\s+ADAPTER\s+"?(\w+)"?\s+CONFIGURATION\s+'([^']*)'[\s\S]*$/i,run:(x,m)=>{
        if(!x.st.rec) return {err:[null,'Recover QAS first; the remote sources you need to fix come with the PRD data.']};
        const n=m[1].toUpperCase();
        if(!x.one('SELECT COUNT(*) FROM REMOTE_SOURCES WHERE REMOTE_SOURCE_NAME=?',[n])) return {err:[null,'remote source not found: '+n]};
        x.run('UPDATE REMOTE_SOURCES SET CONNECTION_INFO=? WHERE REMOTE_SOURCE_NAME=?',[m[3],n]);
        return 'Statement executed. '+n+' now points to '+m[3]+(prodHost.test(m[3])?' (still a production host!)':'.');}},
      {re:/^DROP\s+REMOTE\s+SOURCE\s+"?(\w+)"?(\s+CASCADE|\s+RESTRICT)?$/i,run:(x,m)=>{
        const n=m[1].toUpperCase();
        if(!x.one('SELECT COUNT(*) FROM REMOTE_SOURCES WHERE REMOTE_SOURCE_NAME=?',[n])) return {err:[null,'remote source not found: '+n]};
        x.run('DELETE FROM REMOTE_SOURCES WHERE REMOTE_SOURCE_NAME=?',[n]);
        return 'Statement executed. Remote source '+n+' dropped'+(m[2]&&/CASCADE/i.test(m[2])?' with its virtual tables.':'.');}}
    ],
    after:x=>{if(x.st.rec&&!x.q('SELECT CONNECTION_INFO FROM REMOTE_SOURCES').filter(r=>prodHost.test(r[0])).length)x.ev('fenced');},
    snippets:[
      {l:'Backup files',c:'ls -l '+DIR},
      {l:'Check backup',c:'hdbbackupcheck -v '+DIR+'/PRD_COMPLETE_databackup_3_1'},
      {l:'QAS version',c:'HDB version'},
      {l:'Tenants',c:'SELECT DATABASE_NAME, ACTIVE_STATUS FROM M_DATABASES;'},
      {l:'Recover',c:"RECOVER DATA FOR QAS USING FILE ('"+DIR+"/PRD_COMPLETE') CLEAR LOG;"},
      {l:'Stop tenant',c:'ALTER SYSTEM STOP DATABASE QAS;'},
      {l:'Remote sources',c:'SELECT REMOTE_SOURCE_NAME, ADAPTER_NAME, CONNECTION_INFO FROM REMOTE_SOURCES;'},
      {l:'Repoint source',c:"ALTER REMOTE SOURCE \"BW_LIVE\" ADAPTER \"hanaodbc\"\n  CONFIGURATION 'ServerNode=bwqhana01:30015;';"},
      {l:'Drop source',c:'DROP REMOTE SOURCE "CRM_SDA" CASCADE;'}
    ],
    steps:[
      {id:'ls',do:'Check that the backup files really arrived.',hint:'ls -l '+DIR,need:'ls'},
      {id:'chk',do:'Check the backup header: where it comes from and which version wrote it.',hint:'hdbbackupcheck -v on the _databackup_3_1 file, then HDB version for QAS.',need:'chk',
        ask:{q:'PRD backup is 2.00.077, QAS runs 2.00.079. Can you restore it?',o:['Yes: the target may be the same or a newer revision than the source','No: versions must match exactly','Only after downgrading QAS'],a:0,x:'A backup restores into the same or a higher revision, never a lower one. So refresh QAS before you upgrade PRD past it, not after.'}},
      {id:'try',do:'Start the recovery into tenant QAS.',hint:"RECOVER DATA FOR QAS USING FILE ('"+DIR+"/PRD_COMPLETE') CLEAR LOG; from SYSTEMDB",need:'tryrec'},
      {id:'stop',do:'Recovery overwrites the tenant, so it has to be down. Stop it.',hint:'ALTER SYSTEM STOP DATABASE QAS; (run in SYSTEMDB)',need:'stop'},
      {id:'rec',do:'Run the recovery again.',hint:'Same RECOVER statement. CLEAR LOG is required: QAS\'s old log cannot continue a PRD backup.',need:'rec',
        ask:{q:'Tenant QAS is up. Whose users and passwords does it have now?',o:['PRD\'s: the backup carries the whole tenant, users included','QAS\'s old ones: users live in SYSTEMDB','None: all users are locked'],a:0,x:'A tenant backup includes its users, roles and passwords. Testers may now hold production roles, and the QAS SYSTEM password is the PRD one. Reset them in the post-copy runbook.'}},
      {id:'rs',do:'Now in tenant QAS: check where its remote sources point.',hint:'SELECT ... FROM REMOTE_SOURCES',need:'q:REMOTE_SOURCES',
        ask:{q:'Why is this the urgent step?',o:['BW_LIVE and CRM_SDA point at production hosts, so test runs in QAS would read or write PRD','They are just unused definitions','Remote sources stop working after a restore anyway'],a:0,x:'The copy brings PRD\'s connections. A tester or job in QAS could pull from or push to production. FX_RATES is a shared, read-only hub and can stay.'}},
      {id:'fence',do:'Cut every link to production: repoint or drop BW_LIVE and CRM_SDA.',hint:"ALTER REMOTE SOURCE ... CONFIGURATION 'ServerNode=bwqhana01:30015;' or DROP REMOTE SOURCE ... CASCADE",need:'fenced'}
    ],
    take:'System copy by backup: target revision same or newer, tenant stopped, RECOVER DATA ... USING FILE (...) CLEAR LOG. Then the post-copy runbook: reset users and passwords, and cut every link to production (remote sources, destinations, jobs) before testers log on.'
  };
})();

/* ---------- s4_types: backup types, snapshots, encryption ---------- */
(function(){
  const day=(d,h)=>'2026-12-'+String(d).padStart(2,'0')+' '+h+'.000';
  const rows=[
    [9601,'complete data backup',1766278800100,day(14,'01:00:00'),day(14,'02:41:10'),'successful','weekly full','<ok>','PRD'],
    [9611,'incremental data backup',1766365200100,day(15,'01:00:00'),day(15,'01:12:31'),'successful','','<ok>','PRD'],
    [9621,'incremental data backup',1766451600100,day(16,'01:00:00'),day(16,'01:10:02'),'successful','','<ok>','PRD'],
    [9631,'differential data backup',1766538000100,day(17,'01:00:00'),day(17,'01:31:44'),'successful','midweek diff','<ok>','PRD'],
    [9641,'incremental data backup',1766624400100,day(18,'01:00:00'),day(18,'01:09:15'),'successful','','<ok>','PRD'],
    [9651,'incremental data backup',1766710800100,day(19,'01:00:00'),day(19,'01:11:48'),'failed','','[110507] Backint exited with exit code 1','PRD'],
    [9652,'incremental data backup',1766714400100,day(19,'02:00:00'),day(19,'02:12:20'),'successful','rerun','<ok>','PRD'],
    [9661,'incremental data backup',1766797200100,day(20,'01:00:00'),day(20,'01:10:40'),'successful','','<ok>','PRD']];
  SBX_MISSIONS.s4_types={
    t:'Patch night: prove you can get back',
    brief:'Tonight the infrastructure team patches the storage firmware under PRD. Before you say go, the change manager wants two things: which backups a restore would really use, and a storage snapshot coordinated with HANA so it is a real restore point.',
    conn:'SYSTEMDB@PRD (SYSTEM)',
    views:{
      M_BACKUP_CATALOG:SBXv('M_BACKUP_CATALOG',rows),
      M_SNAPSHOTS:{cols:'HOST TEXT, PORT INTEGER, ID INTEGER, TIMESTAMP TEXT, FOR_BACKUP TEXT',rows:[]},
      M_ENCRYPTION_OVERVIEW:{cols:'HOST TEXT, PORT INTEGER, SCOPE TEXT, IS_ENCRYPTION_ACTIVE TEXT',rows:[['hana01',30040,'PERSISTENCE','TRUE'],['hana01',30040,'LOG','TRUE'],['hana01',30040,'BACKUP','TRUE']]}
    },
    init:x=>{x.st.snap=0;},
    tiles:[
      {k:'Last complete',f:()=>({v:'Mon 14 Dec',s:'7 days ago',lvl:'warn'})},
      {k:'Open snapshot',f:x=>{const n=x.one('SELECT COUNT(*) FROM M_SNAPSHOTS');return {v:n?'prepared':(x.has('closed')?'confirmed':'none'),lvl:n?'warn':'ok'};}}
    ],
    cmds:[
      {re:/^BACKUP\s+DATA\s+FOR\s+FULL\s+SYSTEM\s+CREATE\s+SNAPSHOT(\s+COMMENT\s+'([^']*)')?$/i,run:(x,m)=>{
        if(x.one('SELECT COUNT(*) FROM M_SNAPSHOTS')) return {err:[null,'A data snapshot is already prepared (see M_SNAPSHOTS). Confirm or abandon it first.']};
        const id=1766308020517;x.run('INSERT INTO M_SNAPSHOTS VALUES (?,?,?,?,?)',['hana01',30040,id,x.now(),'TRUE']);
        x.run("INSERT INTO M_BACKUP_CATALOG VALUES (9670,'data snapshot',?,?,NULL,'prepared',?,'','PRD')",[id,x.now(),m[2]||'']);x.st.snap=id;x.ev('create');
        return 'Statement executed. Data snapshot prepared (BACKUP_ID '+id+'). HANA has frozen a consistent page state; the storage team now takes the SAN snapshot. (Storage team: "done, external id SAN-PRD-1221-0907".)';}},
      {re:/^BACKUP\s+DATA\s+FOR\s+FULL\s+SYSTEM\s+CLOSE\s+SNAPSHOT\s+BACKUP_ID\s+(\d+)\s+(SUCCESSFUL|UNSUCCESSFUL)(\s+'([^']*)')?$/i,run:(x,m)=>{
        if(!x.st.snap||+m[1]!==x.st.snap) return {err:[null,'no prepared snapshot with BACKUP_ID '+m[1]+'. Look it up in M_SNAPSHOTS (column ID).']};
        if(m[2].toUpperCase()==='SUCCESSFUL'&&!m[4]) return {err:[257,"sql syntax error: SUCCESSFUL needs the external backup id, e.g. SUCCESSFUL 'SAN-PRD-1221-0907'"]};
        x.run('DELETE FROM M_SNAPSHOTS');x.run('UPDATE M_BACKUP_CATALOG SET STATE_NAME=?, SYS_END_TIME=? WHERE ENTRY_ID=9670',[m[2].toUpperCase()==='SUCCESSFUL'?'successful':'failed',x.now()]);
        if(m[2].toUpperCase()==='SUCCESSFUL') x.ev('closed');
        return 'Statement executed. Snapshot '+(m[2].toUpperCase()==='SUCCESSFUL'?'confirmed and recorded in the backup catalog as a restore point.':'abandoned. The storage team took it, so confirm it as SUCCESSFUL instead.');}},
      {re:/^BACKUP\s+DATA\b[\s\S]*$/i,run:()=>({msg:'A normal data backup would work too, but it streams the whole database for 1 to 2 hours. Tonight the plan is a coordinated storage snapshot, which takes seconds.',info:true})}
    ],
    snippets:[
      {l:'This week\'s backups',c:"SELECT ENTRY_ID, ENTRY_TYPE_NAME, SYS_START_TIME, STATE_NAME, MESSAGE\nFROM M_BACKUP_CATALOG\nWHERE ENTRY_TYPE_NAME LIKE '%data%'\nORDER BY SYS_START_TIME;"},
      {l:'Encryption',c:'SELECT SCOPE, IS_ENCRYPTION_ACTIVE FROM M_ENCRYPTION_OVERVIEW;'},
      {l:'Prepare snapshot',c:"BACKUP DATA FOR FULL SYSTEM CREATE SNAPSHOT COMMENT 'pre_storage_patch';"},
      {l:'Open snapshots',c:'SELECT * FROM M_SNAPSHOTS;'},
      {l:'Confirm snapshot',c:"BACKUP DATA FOR FULL SYSTEM CLOSE SNAPSHOT BACKUP_ID <ID> SUCCESSFUL 'SAN-PRD-1221-0907';"}
    ],
    steps:[
      {id:'cat',do:'List this week\'s data backups.',hint:'M_BACKUP_CATALOG, data backups only, oldest first.',need:'q:M_BACKUP_CATALOG',
        ask:{q:'A restore to now would read which data backups?',o:['Monday complete + Thursday differential + Friday, Saturday (rerun) and Sunday incrementals','Only Monday\'s complete','Monday complete + every incremental since Monday'],a:0,x:'A differential holds all changes since the last complete, so it replaces the incrementals before it. After it, every incremental is needed, and the failed one is skipped because its rerun succeeded.'}},
      {id:'enc',do:'Check whether backups are encrypted.',hint:'M_ENCRYPTION_OVERVIEW',need:'q:M_ENCRYPTION_OVERVIEW',
        ask:{q:'Backup encryption is on. What must exist outside this server for a restore elsewhere?',o:['A backup of the root keys, with its password, in a vault','Nothing: the key is inside the backup','The SYSTEM password'],a:0,x:'Encrypted backups can only be restored where the root keys are imported. Lose the server and the root key backup together, and the backups are unreadable.'}},
      {id:'snap',do:'Prepare a HANA data snapshot before the storage team snaps.',hint:"BACKUP DATA FOR FULL SYSTEM CREATE SNAPSHOT COMMENT '...';",need:'create'},
      {id:'close',do:'The storage team is done. Confirm the snapshot with their external id.',hint:"Find the ID in M_SNAPSHOTS, then CLOSE SNAPSHOT BACKUP_ID <id> SUCCESSFUL 'SAN-PRD-1221-0907';",need:'closed',
        ask:{q:'What if they had taken the SAN snapshot without CREATE SNAPSHOT?',o:['It is crash-consistent at best: not a HANA backup and not in the catalog','It is exactly the same','HANA would refuse the patch'],a:0,x:'Only the prepare, snap, confirm sequence gives a consistent image HANA knows about and can recover from, including log replay after it.'}}
    ],
    take:'Know your chain: complete, then the latest differential, then every incremental after it. Encrypted backups need the root key backup stored elsewhere. Storage snapshots count only when coordinated: CREATE SNAPSHOT, storage snap, CLOSE SNAPSHOT SUCCESSFUL.'
  };
})();

/* ---------- s4_cat_log: log backups failing, disk full ---------- */
(function(){
  const t0=Date.UTC(2026,11,21,9,5,0);
  const fmt=ms=>{const d=new Date(ms),p=n=>String(n).padStart(2,'0');return d.getUTCFullYear()+'-'+p(d.getUTCMonth()+1)+'-'+p(d.getUTCDate())+' '+p(d.getUTCHours())+':'+p(d.getUTCMinutes())+':'+p(d.getUTCSeconds())+'.000';};
  const rows=[];let e=100000;
  for(let d=410;d>=1;d--){const s=t0-d*86400000-(8*3600000+5*60000);rows.push([e++,'complete data backup',s,fmt(s),fmt(s+5400000),'successful','','<ok>','PRD']);}
  for(let i=96;i>=9;i--){const s=t0-i*900000;rows.push([e++,'log backup',s,fmt(s),fmt(s+20000),'successful','','<ok>','PRD']);}
  for(let i=8;i>=1;i--){const s=t0-i*900000;rows.push([e++,'log backup',s,fmt(s),fmt(s+3000),'failed','','[447] backup could not be completed: Writing to file /hana/backup/log/DB_PRD/log_backup_3_0_... failed: No space left on device','PRD']);}
  const anchor=t0-14*86400000-(8*3600000+5*60000);
  SBX_MISSIONS.s4_cat_log={
    t:'/hana/log is filling: log backups have failed for 2 hours',
    brief:'Alert at 09:05: /hana/log of PRD is at 91% and rising. If it fills, PRD stops accepting writes. Policy: keep 14 days of backups. Find why log backups fail and fix it properly.',
    conn:'SYSTEMDB@PRD (SYSTEM)',
    views:{
      M_BACKUP_CATALOG:SBXv('M_BACKUP_CATALOG',rows),
      M_INIFILE_CONTENTS:SBXv('M_INIFILE_CONTENTS',[['global.ini','DEFAULT','','','persistence','log_mode','normal'],['global.ini','DEFAULT','','','persistence','enable_auto_log_backup','yes'],['global.ini','DEFAULT','','','persistence','log_backup_timeout_s','900'],['global.ini','SYSTEM','','','persistence','basepath_logbackup','/hana/backup/log']])
    },
    init:x=>{x.st.bk=100;x.st.log=91;},
    after:x=>{if(x.has('resumed')&&x.last.indexOf('M_BACKUP_CATALOG')>=0)x.ev('verified');},
    tiles:[
      {k:'/hana/log',f:x=>({v:x.st.log+'%',pct:x.st.log,lvl:x.st.log>85?'bad':x.st.log>70?'warn':'ok'})},
      {k:'/hana/backup',f:x=>({v:x.st.bk+'%',pct:x.st.bk,lvl:x.st.bk>95?'bad':x.st.bk>80?'warn':'ok'})}
    ],
    sh:[
      {re:/^df(\s+-h)?(\s+\/hana\/\w+)*$/,ev:'df',run:x=>({out:'Filesystem                  Size  Used Avail Use% Mounted on\n/dev/mapper/vg_log-log      512G  '+Math.round(5.12*x.st.log)+'G  '+Math.round(512-5.12*x.st.log)+'G  '+x.st.log+'% /hana/log\nnfs01:/hana_backup_prd      40T  '+(x.st.bk>=100?'40T     0':(0.4*x.st.bk).toFixed(1)+'T  '+(40-0.4*x.st.bk).toFixed(1)+'T')+' '+x.st.bk+'% /hana/backup'})},
      {re:/^rm\s+[\s\S]*$/,run:()=>({out:'Stopped by the sandbox: deleting backup files with rm leaves the catalog pointing at files that no longer exist, and the next restore or hdbbackupdiag --check fails. Let HANA delete them: BACKUP CATALOG DELETE ... COMPLETE.',bad:true})},
      {re:/^du\s+[\s\S]*$/,run:()=>({out:'1.1T\t/hana/backup/log/DB_PRD\n38.7T\t/hana/backup/data/DB_PRD'})}
    ],
    cmds:[
      {re:/^BACKUP\s+CATALOG\s+DELETE\s+(FOR\s+"?(\w+)"?\s+)?ALL\s+BEFORE\s+BACKUP_ID\s+(\d+)(\s+COMPLETE)?$/i,run:(x,m)=>{
        const id=+m[3];
        const r=x.q('SELECT ENTRY_TYPE_NAME, SYS_START_TIME FROM M_BACKUP_CATALOG WHERE BACKUP_ID=?',[id])[0];
        if(!r) return {err:[null,'backup id '+id+' not found in the catalog']};
        if(r[0]!=='complete data backup') return {err:[null,'BACKUP_ID '+id+' is a '+r[0]+'. Use the BACKUP_ID of a complete data backup as the anchor.']};
        if(id>anchor) return {err:[null,'Sandbox guard: that anchor ('+r[1].slice(0,10)+') is younger than 14 days, so you would delete restore points the policy says to keep. Pick the complete backup from 14 days ago.']};
        const n=x.one('SELECT COUNT(*) FROM M_BACKUP_CATALOG WHERE BACKUP_ID<?',[id]);
        x.run('DELETE FROM M_BACKUP_CATALOG WHERE BACKUP_ID<?',[id]);
        if(!m[4]) return {msg:'Statement executed. '+n+' catalog entries removed, but the files are still on disk: without COMPLETE only the catalog is cleaned. /hana/backup is still 100%.',info:true};
        const days=Math.round((t0-id)/86400000);x.st.bk=Math.max(36,Math.round(100*days/411));x.ev('del');
        x.later(2500,y=>{for(let i=0;i<9;i++){const s=t0+i*20000;y.run("INSERT INTO M_BACKUP_CATALOG VALUES (?,?,?,?,?,?,?,?,?)",[e+i,'log backup',s,fmt(s),fmt(s+15000),'successful','','<ok>','PRD']);}y.st.log=34;y.ev('resumed');return 'Log backups resumed: 9 backlog log backups written in the last minute. /hana/log is draining.';});
        return 'Statement executed. '+n+' catalog entries and their backup files deleted. /hana/backup is now at '+x.st.bk+'%.';}}
    ],
    snippets:[
      {l:'Latest backups',c:'SELECT TOP 20 ENTRY_ID, ENTRY_TYPE_NAME, STATE_NAME, SYS_START_TIME, MESSAGE\nFROM M_BACKUP_CATALOG ORDER BY SYS_START_TIME DESC;'},
      {l:'Disks (shell)',c:'df -h /hana/log /hana/backup'},
      {l:'Catalog summary',c:'SELECT ENTRY_TYPE_NAME, COUNT(*) AS CNT, MIN(SYS_START_TIME) AS OLDEST, MAX(SYS_START_TIME) AS NEWEST\nFROM M_BACKUP_CATALOG GROUP BY ENTRY_TYPE_NAME;'},
      {l:'Anchor: 14 days ago',c:"SELECT BACKUP_ID, SYS_START_TIME FROM M_BACKUP_CATALOG\nWHERE ENTRY_TYPE_NAME = 'complete data backup'\n  AND SYS_START_TIME < '2026-12-07 02:00:00'\nORDER BY SYS_START_TIME DESC LIMIT 1;"},
      {l:'Housekeeping',c:'BACKUP CATALOG DELETE FOR PRD ALL BEFORE BACKUP_ID <BACKUP_ID> COMPLETE;'},
      {l:'Log backup params',c:"SELECT SECTION, KEY, VALUE FROM M_INIFILE_CONTENTS\nWHERE KEY IN ('log_mode','enable_auto_log_backup','log_backup_timeout_s','basepath_logbackup');"}
    ],
    steps:[
      {id:'cat',do:'Look at the latest backup attempts.',hint:'Top 20 of M_BACKUP_CATALOG, newest first. Read MESSAGE.',need:'q:M_BACKUP_CATALOG',
        ask:{q:'Why is /hana/log filling up?',o:['Log segments cannot be freed until they are backed up, and log backups fail: the backup disk is full','Too many users are writing','log_mode is set to overwrite'],a:0,x:'In log_mode normal, a log segment is released only after a successful log backup. Failed log backups mean /hana/log only grows.'}},
      {id:'df',do:'Confirm on the shell.',hint:'df -h /hana/log /hana/backup',need:'df',
        ask:{q:'The catalog summary shows complete backups from 410 days ago. What does that tell you?',o:['Retention housekeeping never ran, so 410 days of backups fill the disk','The backup tool keeps them by design','Complete backups are tiny'],a:0,x:'Nobody runs BACKUP CATALOG DELETE, so files and catalog entries pile up for over a year against a 14-day policy.'}},
      {id:'del',do:'Delete everything older than the complete backup from 14 days ago, files included.',hint:'Find the BACKUP_ID with the "Anchor" snippet, then BACKUP CATALOG DELETE ... ALL BEFORE BACKUP_ID <id> COMPLETE;',need:'del'},
      {id:'ver',do:'Check that log backups are succeeding again.',hint:'Wait a moment, then the "Latest backups" snippet.',need:'verified'}
    ],
    take:'Log backups failing means /hana/log fills, then PRD stops. Read MESSAGE in M_BACKUP_CATALOG, check the backup target, and run retention with BACKUP CATALOG DELETE ... COMPLETE on a schedule. Never rm backup files by hand.'
  };
})();

/* ---------- s4_rec_seq: point-in-time recovery of a tenant ---------- */
(function(){
  const runs=[['NOV-30','2026-11-30','POSTED',18420331.5,'2026-11-30 16:10:02.000'],['DEC-07','2026-12-07','POSTED',16992014.2,'2026-12-07 16:02:41.000'],['DEC-14','2026-12-14','POSTED',17310550.9,'2026-12-14 15:58:19.000']];
  const dec21=['DEC-21','2026-12-21','RELEASED',19022870.4,'2026-12-21 07:41:12.000'];
  const sys=x=>x.st.db==='SYSTEMDB';
  SBX_MISSIONS.s4_rec_seq={
    t:'Undo a bad delete: point-in-time recovery',
    brief:'At 13:58 India time a cleanup script deleted today\'s released payment run DEC-21 in tenant PRD. Finance agrees to lose everything after 13:55 IST to get it back. It is now 14:35 IST. The server clock runs in UTC.',
    conn:'PRD tenant (SYSTEM)',
    views:{
      'FIN.PAYMENT_RUNS':{cols:'RUN_ID TEXT, RUN_DATE TEXT, STATUS TEXT, AMOUNT_EUR REAL, CREATED_AT TEXT',rows:runs},
      M_HOST_INFORMATION:{cols:'HOST TEXT, KEY TEXT, VALUE TEXT',rows:[['hana01','timezone_name','UTC'],['hana01','timezone_offset','0'],['hana01','build_version','2.00.079.00.1726130210']]},
      M_DATABASES:SBXv('M_DATABASES',[['SYSTEMDB','SystemDB-PRD-00','YES','','','','DEFAULT'],['PRD','Production tenant','YES','','','','DEFAULT']])
    },
    init:x=>{x.st.db='PRD';x.st.conn='PRD tenant (SYSTEM)';},
    tiles:[
      {k:'Tenant PRD',f:x=>{const a=x.one("SELECT ACTIVE_STATUS FROM M_DATABASES WHERE DATABASE_NAME='PRD'");return {v:a==='YES'?'running':'stopped',lvl:a==='YES'?'ok':'warn'};}},
      {k:'Run DEC-21',f:x=>{const n=x.one("SELECT COUNT(*) FROM FIN__PAYMENT_RUNS WHERE RUN_ID='DEC-21'");return {v:n?'present':'deleted',lvl:n?'ok':'bad'};}},
      {k:'Connected to',f:x=>({v:x.st.db,lvl:'ok'})}
    ],
    sh:[
      {re:/^hdbsql\b[\s\S]*-d\s+(\w+)[\s\S]*$/,run:(x,m)=>{
        const d=m[1].toUpperCase();if(d!=='SYSTEMDB'&&d!=='PRD')return {out:'* -10709: Connection failed (RTE:[89006] database '+d+' not found)',bad:true};
        if(d==='PRD'&&x.one("SELECT ACTIVE_STATUS FROM M_DATABASES WHERE DATABASE_NAME='PRD'")!=='YES')return {out:'* -10709: Connection failed (database PRD is not running)',bad:true};
        x.st.db=d;x.st.conn=d==='SYSTEMDB'?'SYSTEMDB@PRD (SYSTEM)':'PRD tenant (SYSTEM)';if(d==='SYSTEMDB')x.ev('sysdb');
        return {out:'Welcome to the SAP HANA Database interactive terminal.\nConnected to '+d+'@hana01:30013.\n(SQL you type now runs in '+d+'.)'};}}
    ],
    cmds:[
      {re:/^SELECT[\s\S]*\bPAYMENT_RUNS\b[\s\S]*$/i,run:x=>{
        if(sys(x)) return {err:[259,'invalid table name: Could not find table/view PAYMENT_RUNS in schema FIN: SYSTEMDB cannot see tenant tables. Connect to PRD.']};
        return null;}},
      {re:/^ALTER\s+SYSTEM\s+STOP\s+DATABASE\s+"?(\w+)"?(\s+IMMEDIATE)?$/i,run:(x,m)=>{
        if(!sys(x)) return {err:[null,'Tenants are stopped from SYSTEMDB. Connect there first (hdbsql -d SYSTEMDB -u SYSTEM).']};
        if(m[1].toUpperCase()!=='PRD') return {err:[null,'database '+m[1].toUpperCase()+' not found']};
        x.run("UPDATE M_DATABASES SET ACTIVE_STATUS='NO' WHERE DATABASE_NAME='PRD'");x.ev('stop');
        return 'Statement executed. Tenant PRD stopped'+(m[2]?' immediately (open transactions rolled back).':'.');}},
      {re:/^RECOVER\s+DATABASE\s+FOR\s+"?(\w+)"?\s+UNTIL\s+TIMESTAMP\s+'(\d{4}-\d\d-\d\d \d\d:\d\d(:\d\d)?)'([\s\S]*)$/i,run:(x,m)=>{
        if(!sys(x)) return {err:[null,'RECOVER DATABASE FOR PRD runs in SYSTEMDB, not inside the tenant you are recovering. Connect to SYSTEMDB.']};
        x.ev('tryrec');
        if(m[1].toUpperCase()!=='PRD') return {err:[null,'database '+m[1].toUpperCase()+' not found']};
        if(x.one("SELECT ACTIVE_STATUS FROM M_DATABASES WHERE DATABASE_NAME='PRD'")==='YES') return {err:[null,'Tenant PRD is running. Stop it first: ALTER SYSTEM STOP DATABASE PRD IMMEDIATE;']};
        const ts=m[2].length===16?m[2]+':00':m[2];
        if(ts>'2026-12-21 09:05:00') return {err:[null,'Recovery target '+ts+' is in the future (server time is 09:05 UTC).']};
        x.run("UPDATE M_DATABASES SET ACTIVE_STATUS='YES' WHERE DATABASE_NAME='PRD'");
        x.run("DELETE FROM FIN__PAYMENT_RUNS WHERE RUN_ID='DEC-21'");
        if(ts<'2026-12-21 07:41:12'){x.ev('rec');return 'Recovery finished. PRD is back as of '+ts+' UTC. Note: that is before DEC-21 was even created (07:41 UTC), so the run is missing for a different reason now. Aim for 08:25 UTC.';}
        if(ts>='2026-12-21 08:28:00'){x.ev('late');return 'Recovery finished to '+ts+' UTC = '+ts.slice(11,16).replace(/^(\d\d):(\d\d)/,(a,h,mm)=>{const t=(+h)*60+(+mm)+330;return String(Math.floor(t/60)%24).padStart(2,'0')+':'+String(t%60).padStart(2,'0');})+' IST. That is after the delete at 08:28 UTC, so DEC-21 is still gone. Stop PRD and recover again with the UTC time.';}
        x.run('INSERT INTO FIN__PAYMENT_RUNS VALUES (?,?,?,?,?)',dec21);x.ev('rec');x.ev('good');
        return 'Recovery finished in 14 min (simulated): data backup from 01:00 UTC plus log replay up to '+ts+' UTC. Tenant PRD restarted.';}},
      {re:/^RECOVER\b[\s\S]*$/i,run:()=>({err:[null,"For a point in time use: RECOVER DATABASE FOR PRD UNTIL TIMESTAMP 'YYYY-MM-DD HH:MM:SS' (UTC)"]})}
    ],
    snippets:[
      {l:'Server time zone',c:'SELECT KEY, VALUE FROM M_HOST_INFORMATION WHERE KEY LIKE \'timezone%\';'},
      {l:'Payment runs',c:'SELECT RUN_ID, STATUS, AMOUNT_EUR, CREATED_AT FROM FIN.PAYMENT_RUNS ORDER BY RUN_DATE;'},
      {l:'Go to SYSTEMDB',c:'hdbsql -i 00 -d SYSTEMDB -u SYSTEM'},
      {l:'Tenant status',c:'SELECT DATABASE_NAME, ACTIVE_STATUS FROM M_DATABASES;'},
      {l:'Stop tenant',c:'ALTER SYSTEM STOP DATABASE PRD IMMEDIATE;'},
      {l:'Recover to time',c:"RECOVER DATABASE FOR PRD UNTIL TIMESTAMP '2026-12-21 HH:MM:00'\n  CHECK ACCESS USING FILE;"},
      {l:'Back to PRD',c:'hdbsql -i 00 -d PRD -u SYSTEM'}
    ],
    steps:[
      {id:'tz',do:'Work out the recovery target in server time.',hint:'M_HOST_INFORMATION, keys starting with timezone.',need:'q:M_HOST_INFORMATION',
        ask:{q:'13:55 IST (UTC+5:30) is what in the RECOVER statement?',o:['2026-12-21 08:25:00','2026-12-21 13:55:00','2026-12-21 19:25:00'],a:0,x:'RECOVER UNTIL TIMESTAMP is read as UTC. Typing local time here would land 5.5 hours off, after the delete.'}},
      {id:'sys',do:'Recovery is run from SYSTEMDB. Connect there.',hint:'hdbsql -i 00 -d SYSTEMDB -u SYSTEM',need:'sysdb'},
      {id:'stop',do:'Stop the tenant.',hint:'ALTER SYSTEM STOP DATABASE PRD IMMEDIATE;',need:'stop'},
      {id:'rec',do:'Recover PRD to 13:55 IST.',hint:"RECOVER DATABASE FOR PRD UNTIL TIMESTAMP '2026-12-21 08:25:00' (UTC!)",need:'good'},
      {id:'chk',do:'Reconnect to PRD and confirm DEC-21 is back.',hint:'hdbsql -d PRD, then the Payment runs snippet.',need:'q:FIN.PAYMENT_RUNS',
        ask:{q:'What do you tell finance?',o:['DEC-21 is back; every change in PRD after 13:55 IST is gone and must be re-entered','Nothing was lost','Only DEC-21 was restored, everything else kept'],a:0,x:'Point-in-time recovery rewinds the whole tenant, not one table. Say so before you start, and list what must be redone after.'}}
    ],
    take:'Point-in-time recovery: from SYSTEMDB, stop the tenant, RECOVER DATABASE FOR <tenant> UNTIL TIMESTAMP in UTC, then verify in the tenant. It rewinds the whole tenant. On a rebuilt host, recover SYSTEMDB first (recoverSys.py), then each tenant.'
  };
})();

/* ---------- s4_diag_lost: lost catalog and a missing log backup ---------- */
(function(){
  const LOG='/hana/backup/log/DB_PRD', CAT='/hana/backup/catalog_rebuilt', BR='/hana/backup/log_bridge';
  const MISS='log_backup_3_0_88123456_88345678.1766269800000';
  const lsLog=x=>'total 3.1G\n-rw-r----- 1 prdadm sapsys 512M Dec 20 21:45 log_backup_3_0_87654321_87900001.1766267100000\n-rw-r----- 1 prdadm sapsys 498M Dec 20 22:00 log_backup_3_0_87900001_88123456.1766268000000\n'+(x.st.cp?'-rw-r----- 1 prdadm sapsys 506M Dec 21 09:12 '+MISS+'\n':'')+'-rw-r----- 1 prdadm sapsys 511M Dec 20 22:45 log_backup_3_0_88345678_88567890.1766270700000\n-rw-r----- 1 prdadm sapsys 509M Dec 20 23:00 log_backup_3_0_88567890_88790012.1766271600000\n-rw-r----- 1 prdadm sapsys  64M Dec 20 23:00 log_backup_1_0_10221_10388.1766271600000';
  SBX_MISSIONS.s4_diag_lost={
    t:'DR host: no catalog, and a hole in the log chain',
    brief:'PRD must be rebuilt on DR host hanadr01 as of 2026-12-20 23:00 UTC, just before a faulty transport. The data and log backup files were copied over, but the backup catalog file was not. You have a prdadm shell. Prove the chain is complete before you start a 6-hour restore.',
    conn:'hanadr01 (SYSTEMDB)',
    prompt:'prdadm@hanadr01:/usr/sap/PRD/HDB00>',
    views:{M_DATABASES:SBXv('M_DATABASES',[['SYSTEMDB','SystemDB-PRD-00','YES','','','','DEFAULT'],['PRD','Production tenant (DR copy)','NO','','','','DEFAULT']])},
    init:x=>{x.st.gen=false;x.st.cp=false;},
    tiles:[
      {k:'Catalog',f:x=>({v:x.st.gen?'rebuilt':'missing',s:x.st.gen&&x.st.cp?'includes the copied file':'',lvl:x.st.gen?'ok':'bad'})},
      {k:'Log chain to 23:00',f:x=>({v:x.has('chk2')?'complete':x.has('chk1')?'gap 22:15 to 22:30':'unknown',lvl:x.has('chk2')?'ok':x.has('chk1')?'bad':'warn'})}
    ],
    sh:[
      {re:/^ls(\s+-\w+)*\s+\/hana\/backup\/log\/DB_PRD\/?$/,ev:'ls',run:x=>({out:lsLog(x)})},
      {re:/^ls(\s+-\w+)*\s+\/hana\/backup\/data\/DB_PRD\/?$/,run:()=>({out:'-rw-r----- 1 prdadm sapsys 160K Dec 20 01:00 COMPLETE_DATA_BACKUP_databackup_0_1\n-rw-r----- 1 prdadm sapsys 274G Dec 20 01:52 COMPLETE_DATA_BACKUP_databackup_3_1'})},
      {re:/^ls(\s+-\w+)*\s+\/hana\/backup\/log_bridge\/?$/,ev:'found',run:()=>({out:'-rw-r----- 1 prdadm sapsys 506M Dec 20 22:30 '+MISS+'\n(written here while the NFS share was full on 20 Dec)'})},
      {re:/^ls(\s+-\w+)*\s+\/hana\/backup\/?$/,run:()=>({out:'catalog_rebuilt  data  log  log_bridge'})},
      {re:/^find\s+[\s\S]*88123456[\s\S]*$/,ev:'found',run:()=>({out:BR+'/'+MISS})},
      {re:/^cp\s+(\S+)\s+(\S+)$/,run:(x,m)=>{
        if(m[1].indexOf(MISS)<0) return {out:'cp: cannot stat \''+m[1]+'\': No such file or directory',bad:true};
        if(m[2].replace(/\/$/,'')!==LOG&&m[2]!==LOG+'/'+MISS) return {out:'Copied, but to the wrong place. The rebuilt catalog reads '+LOG+'.',bad:true};
        x.st.cp=true;x.ev('cp');return {out:''};}},
      {re:/^hdbbackupcheck\s+(-v\s+)?(\S+)$/,run:(x,m)=>({out:m[2].indexOf('88123456')>=0||m[2].indexOf('databackup')>=0?'Backup \''+m[2]+'\' successfully checked.':'Backup file not found.',bad:!(m[2].indexOf('88123456')>=0||m[2].indexOf('databackup')>=0)})},
      {re:/^hdbbackupdiag\s+[\s\S]*--generate[\s\S]*$/,run:(x,m)=>{
        if(!/--dataDir\s+\/hana\/backup\/data\/DB_PRD/.test(m[0])||!/--logDirs\s+\/hana\/backup\/log\/DB_PRD/.test(m[0])) return {out:'Give the backup locations: --dataDir /hana/backup/data/DB_PRD --logDirs '+LOG+' -d '+CAT,bad:true};
        x.st.gen=true;x.st.genCp=x.st.cp;x.ev('gen');
        return {out:'Scanning data backups in /hana/backup/data/DB_PRD ... 1 complete data backup\nScanning log backups in '+LOG+' ... '+(x.st.cp?6:5)+' log backups\nBackup catalog written to '+CAT};}},
      {re:/^hdbbackupdiag\s+[\s\S]*--check[\s\S]*$/,run:(x,m)=>{
        if(!x.st.gen||!/-d\s+\/hana\/backup\/catalog_rebuilt/.test(m[0])) return {out:'Backup catalog not found. Rebuild it first with --generate, then point --check at it with -d '+CAT,bad:true};
        if(!/-u\s+'2026-12-20 23:00(:00)?'/.test(m[0])) return {out:"Give the target time: -u '2026-12-20 23:00:00'",bad:true};
        if(!x.st.genCp){
          if(x.st.cp) return {out:'Missing log backup for volume 3, position 88123456 to 88345678 (2026-12-20 22:15 to 22:30).\nThe catalog was built before you copied the file in. Run --generate again.',bad:true};
          x.ev('chk1');return {out:'Data backup COMPLETE_DATA_BACKUP (2026-12-20 01:00) ... OK\nLog backups volume 1 ... OK\nLog backups volume 3 ... MISSING log backup, position 88123456 to 88345678 (2026-12-20 22:15 to 22:30)\nRecovery to 2026-12-20 23:00:00 is NOT possible. Latest reachable point: 2026-12-20 22:15:03',bad:true};}
        x.ev('chk2');return {out:'Data backup COMPLETE_DATA_BACKUP (2026-12-20 01:00) ... OK\nLog backups volume 1 ... OK\nLog backups volume 3 ... OK (6 files)\nAll backups needed for recovery to 2026-12-20 23:00:00 are present and accessible.'};}}
    ],
    cmds:[
      {re:/^RECOVER\s+DATABASE\s+FOR\s+"?PRD"?\s+UNTIL\s+TIMESTAMP\s+'2026-12-20 23:00(:00)?'([\s\S]*)$/i,run:(x,m)=>{
        if(!/CATALOG\s+PATH\s*\(\s*'\/hana\/backup\/catalog_rebuilt'\s*\)/i.test(m[2])) return {err:[null,"No backup catalog found for PRD. Point the recovery at the rebuilt one: USING CATALOG PATH ('"+CAT+"')"]};
        if(!x.has('chk2')) return {err:[null,'Recovery would stop at the log gap (22:15). Run hdbbackupdiag --check until it says complete before you start.']};
        x.run("UPDATE M_DATABASES SET ACTIVE_STATUS='YES' WHERE DATABASE_NAME='PRD'");x.ev('rec');
        return 'Recovery started (simulated): data backup of 20 Dec 01:00, then log replay through 23:00:00. PRD opens on hanadr01 when it finishes.';}}
    ],
    snippets:[
      {l:'Log backups',c:'ls -l '+LOG},
      {l:'Rebuild catalog',c:'hdbbackupdiag --generate --dataDir /hana/backup/data/DB_PRD --logDirs '+LOG+' -d '+CAT},
      {l:'Check chain',c:"hdbbackupdiag -d "+CAT+" --check -u '2026-12-20 23:00:00'"},
      {l:'Look elsewhere',c:'ls -l /hana/backup/log_bridge'},
      {l:'Copy it in',c:'cp '+BR+'/'+MISS+' '+LOG+'/'},
      {l:'Recover',c:"RECOVER DATABASE FOR PRD UNTIL TIMESTAMP '2026-12-20 23:00:00'\n  USING CATALOG PATH ('"+CAT+"')\n  USING LOG PATH ('"+LOG+"')\n  USING DATA PATH ('/hana/backup/data/DB_PRD/');"}
    ],
    steps:[
      {id:'ls',do:'Look at what arrived in the log backup directory.',hint:'ls -l '+LOG,need:'ls',
        ask:{q:'What is missing for a normal recovery?',o:['The backup catalog (log_backup_0_0_0_0.* files), so HANA does not know which backups exist','The data backup','Nothing'],a:0,x:'Recovery uses the catalog to plan which data and log backups to read. Without it, rebuild one from the files with hdbbackupdiag --generate.'}},
      {id:'gen',do:'Rebuild the catalog from the files.',hint:'hdbbackupdiag --generate --dataDir ... --logDirs ... -d '+CAT,need:'gen'},
      {id:'chk1',do:'Check the chain up to 23:00.',hint:"hdbbackupdiag -d "+CAT+" --check -u '2026-12-20 23:00:00'",need:'chk1',
        ask:{q:'One log backup (22:15 to 22:30) is missing. What do you do first?',o:['Search for an intact copy of that file before accepting data loss','Recover to 23:00 anyway; HANA skips the gap','Tell the business they lose everything after 01:00'],a:0,x:'HANA cannot replay past a gap. Without the file the best point is 22:15. But log backups are often redirected during incidents, so look first.'}},
      {id:'find',do:'The file was redirected on 20 Dec when the share was full. Find it.',hint:'ls -l /hana/backup/log_bridge',need:'found'},
      {id:'cp',do:'Copy it into the log backup directory.',hint:'cp '+BR+'/'+MISS+' '+LOG+'/',need:'cp'},
      {id:'chk2',do:'Rebuild the catalog again and re-check until it is complete.',hint:'--generate again (the old catalog does not know the file), then --check.',need:'chk2'},
      {id:'rec',do:'Start the recovery with the rebuilt catalog.',hint:'The Recover snippet: USING CATALOG PATH, LOG PATH and DATA PATH.',need:'rec'}
    ],
    take:'Before a long restore, prove the chain: hdbbackupcheck for files, hdbbackupdiag --generate to rebuild a lost catalog, --check -u for the target time. A log gap stops replay; find the file or recover to just before the gap.'
  };
})();
