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
