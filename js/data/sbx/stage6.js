/* SANDBOX MISSIONS: Stage 6 (security, users & roles, audit, encryption, configuration, lifecycle) */

/* ---------- s6_lifecycle: revision update on an HSR pair ---------- */
(function(){
  const OLD='2.00.077.00.1710325774', NEW='2.00.079.00.1726130210';
  const PA='prdadm@hana02:/usr/sap/PRD/HDB00>', PR='root@hana02:~#';
  const isRoot=x=>x.st.prompt===PR;
  const lcm=x=>'SAP HANA Lifecycle Management - SAP HANA Database '+NEW+'\n'+
    '*************************************************************\n\n'+
    'Update Parameters\n   SAP HANA System ID: PRD\n   Location of Installation Medium: /hana/media/SAP_HANA_DATABASE\n\n'+
    'Software Components\n   SAP HANA Database\n      Update from version '+OLD+' to version '+NEW+'\n\n'+
    'System Replication\n   This host is secondary site SITE_B (mode sync, logreplay), primary SITE_A on hana01 runs '+OLD+'\n\n'+
    'Do you want to continue? (y/n): y   (answered for you in the sandbox)\n\n'+
    'Updating components...\n  Stopping system...\n  Updating SAP HANA Database instance...\n  Starting system...\n  Secondary SITE_B reconnects and replays log from SITE_A\n'+
    'SAP HANA Database components updated\n\n'+
    'Log file written to \'/var/tmp/hdb_PRD_hdblcm_update_2026-12-21_09.20.11/hdblcm.log\'';
  SBX_MISSIONS.s6_lifecycle={
    t:'Patch PRD from revision 77 to 79 with almost no downtime',
    brief:'The change board approved revision 79 for PRD (already tested in QAS). PRD runs System Replication: hana01 in Site A, hana02 in Site B. The media is unpacked on hana02 under /hana/media. You are on hana02 as prdadm. Do the first half of a near-zero-downtime update.',
    conn:'hana02 (Site B)',
    prompt:PA,
    views:{},
    init:x=>{x.st.prompt=PA;x.st.upd=false;},
    tiles:[
      {k:'hana01 Site A (primary)',f:()=>({v:'rev 77',s:'serving users',lvl:'ok'})},
      {k:'hana02 Site B (secondary)',f:x=>({v:x.st.upd?'rev 79':'rev 77',s:x.st.upd?'replicating from rev 77':'replicating',lvl:x.st.upd?'ok':'warn'})},
      {k:'Shell user',f:x=>({v:isRoot(x)?'root':'prdadm',lvl:'ok'})}
    ],
    cmds:[
      {re:/^[\s\S]+$/,run:()=>({err:[null,'hana02 is the System Replication secondary and does not accept SQL connections here. This mission runs in the shell: tap a snippet.']})}
    ],
    sh:[
      {re:/^whoami$/,run:x=>({out:isRoot(x)?'root':'prdadm'})},
      {re:/^(sudo\s+-i|sudo\s+su\s*-?|su\s*-?|su\s+-\s+root|su\s+root)$/,ev:'root',run:x=>{x.st.prompt=PR;return {out:''};}},
      {re:/^(exit|logout|su\s+-\s+prdadm|su\s+prdadm)$/,run:x=>{if(!isRoot(x))return {out:'(You are already prdadm. Closing this shell would end the session.)'};x.st.prompt=PA;return {out:''};}},
      {re:/^hdbnsutil\s+-sr_state(\s+--sapcontrol=1)?$/,run:x=>{
        if(isRoot(x)) return {out:'-bash: hdbnsutil: command not found\n(HANA tools are in the prdadm environment: exit back to prdadm.)',bad:true};
        x.ev(x.st.upd?'sr2':'sr');
        return {out:'System Replication State\n~~~~~~~~~~~~~~~~~~~~~~~~\n\nonline: true\n\nmode: sync\noperation mode: logreplay\nsite id: 2\nsite name: SITE_B\n\nis source system: false\nis secondary/consumer system: true\nhas secondaries/consumers attached: false\nis a takeover active: false\n\nactive primary site: 1\nprimary masters: hana01\n\ndone.'};}},
      {re:/^HDB\s+version$/,run:x=>{
        if(isRoot(x)) return {out:'-bash: HDB: command not found\n(Exit back to prdadm first.)',bad:true};
        x.ev(x.st.upd?'ver2':'ver');
        return {out:'HDB version info:\n  version:             '+(x.st.upd?NEW:OLD)+'\n  branch:              fa/hana2sp07\n  compile date:        '+(x.st.upd?'2024-09-12':'2024-03-13')};}},
      {re:/^(cat|head|less|more)\s+\/hana\/media\/SAP_HANA_DATABASE\/manifest$/,ev:'media',run:()=>({out:'comptype: HDB\nkeyname: HDB\nkeycaption: SAP HANA Database\nrelease: 2.00\nrev-number: 079\nrev-patchlevel: 00\nfullversion: 2.00.079.00 Build 1726130210-1530\n'})},
      {re:/^ls(\s+-\w+)*\s+\/hana\/media\/?$/,run:()=>({out:'SAP_HANA_CLIENT  SAP_HANA_DATABASE  IMDB_SERVER20_079_0-80002031.SAR'})},
      {re:/^(\/hana\/shared\/PRD\/hdblcm\/|\.\/)?hdblcm\b([\s\S]*)$/,run:(x,m)=>{
        if(!isRoot(x)){x.ev('notroot');return {out:'Error: hdblcm must be started as root (or with sudo) to update the system.',bad:true};}
        if(!/--action=update/.test(m[2])) return {out:'Choose an action: --action=update (other actions such as rename_system or add_hosts are not part of this mission).',bad:true};
        if(x.st.upd) return {out:'SAP HANA Database is already at version '+NEW+'. Nothing to update.'};
        x.st.upd=true;x.ev('upd');return {out:lcm(x)};}},
      {re:/^sapcontrol\s+-nr\s+00\s+-function\s+GetProcessList$/,run:x=>({out:SBXD(0)+'\nGetProcessList\nOK\nname, description, dispstatus, textstatus, starttime, elapsedtime, pid\nhdbdaemon, HDB Daemon, GREEN, Running, '+(x.st.upd?'2026 12 21 09:31:02, 0:02:10':'2026 11 02 04:10:11, 1181:20:44')+', 2201\nhdbnameserver, HDB Nameserver, GREEN, Running, , , 2230\nhdbindexserver, HDB Indexserver-PRD, GREEN, Running, , , 2391'})}
    ],
    snippets:[
      {l:'HSR role',c:'hdbnsutil -sr_state'},
      {l:'Installed revision',c:'HDB version'},
      {l:'Media revision',c:'cat /hana/media/SAP_HANA_DATABASE/manifest'},
      {l:'Become root',c:'sudo -i'},
      {l:'Update',c:'/hana/shared/PRD/hdblcm/hdblcm --action=update --component_dirs=/hana/media/SAP_HANA_DATABASE'},
      {l:'Back to prdadm',c:'exit'},
      {l:'Processes',c:'sapcontrol -nr 00 -function GetProcessList'}
    ],
    steps:[
      {id:'sr',do:'Confirm which side of the replication pair you are on.',hint:'hdbnsutil -sr_state (as prdadm)',need:'sr',
        ask:{q:'Which site do you update first?',o:['This one, the secondary: a newer secondary can replicate from an older primary','The primary, so users get the fix first','Both at the same time'],a:0,x:'Replication works from an older primary to a newer secondary, not the other way round. Update the secondary, take over, then update the old primary.'}},
      {id:'ver',do:'Compare the installed revision with the media you are about to install.',hint:'HDB version, then cat /hana/media/SAP_HANA_DATABASE/manifest',need:'media'},
      {id:'root',do:'hdblcm needs root. Switch user.',hint:'sudo -i',need:'root'},
      {id:'upd',do:'Run the update on hana02.',hint:'/hana/shared/PRD/hdblcm/hdblcm --action=update --component_dirs=/hana/media/SAP_HANA_DATABASE',need:'upd'},
      {id:'chk',do:'Back as prdadm, check the new revision and that replication is still attached.',hint:'exit, then HDB version and hdbnsutil -sr_state',need:'ver2',
        ask:{q:'hana02 runs 79 and replicates from hana01 on 77. What is the next move?',o:['In a short window: take over to hana02, update hana01, register hana01 as the new secondary','Update hana01 now while it is still primary','Leave it: mixed revisions are fine long term'],a:0,x:'The takeover is the only user-visible break (about a minute). Mixed revisions are only supported for the update itself, not as a steady state.'}}
    ],
    take:'Revision updates on HSR: secondary first (newer may replicate from older, never the reverse), hdblcm --action=update as root, verify HDB version and sr_state, then takeover, update the old primary, and re-register it. Rehearse in QAS first.'
  };
})();

/* ---------- s6_rbac: insufficient privilege, roles not users ---------- */
SBX_MISSIONS.s6_rbac={
  t:'New analyst: "insufficient privilege" on day one',
  brief:'J_SMITH joined finance reporting and gets: insufficient privilege: Detailed info for this error can be found with guid \'8F3A12C4-99B1-4E2A-A011-77654321ABCD\'. Fix it the way an auditor would accept, then clean up one finding from last quarter\'s audit.',
  conn:'PRD tenant (DBA_ADMIN)',
  views:{
    GRANTED_ROLES:{cols:'GRANTEE TEXT, GRANTEE_TYPE TEXT, ROLE_SCHEMA_NAME TEXT, ROLE_NAME TEXT, GRANTOR TEXT, IS_GRANTABLE TEXT',rows:[['J_SMITH','USER',null,'ROLE_FIN_RO','DBA_ADMIN','FALSE'],['J_SMITH','USER',null,'PUBLIC','SYSTEM','FALSE'],['A_RAO','USER',null,'ROLE_FIN_RO','DBA_ADMIN','FALSE']]},
    GRANTED_PRIVILEGES:{cols:'GRANTEE TEXT, GRANTEE_TYPE TEXT, GRANTOR TEXT, OBJECT_TYPE TEXT, SCHEMA_NAME TEXT, OBJECT_NAME TEXT, PRIVILEGE TEXT, IS_GRANTABLE TEXT, IS_VALID TEXT',rows:[
      ['ROLE_FIN_RO','ROLE','DBA_ADMIN','SCHEMA','FIN',null,'SELECT','FALSE','TRUE'],
      ['TEMP_CONSULT','USER','SYSTEM','SYSTEMPRIVILEGE',null,null,'DATA ADMIN','FALSE','TRUE'],
      ['TEMP_CONSULT','USER','SYSTEM','SYSTEMPRIVILEGE',null,null,'CATALOG READ','FALSE','TRUE'],
      ['BI_SVC','USER','DBA_ADMIN','SCHEMA','FIN_REP',null,'SELECT','FALSE','TRUE']]},
    USERS:SBXv('USERS',[['J_SMITH','FALSE',null,0,SBXT(12),null,'FALSE','TRUE','LOCAL','DBA_ADMIN',SBXT(2880)],['TEMP_CONSULT','FALSE',null,0,SBXT(129600),null,'FALSE','TRUE','LOCAL','SYSTEM','2025-09-01 10:00:00.000']])
  },
  tiles:[
    {k:'J_SMITH report',f:x=>({v:x.has('grantrole')||x.has('direct')?'works':'fails',lvl:x.has('grantrole')||x.has('direct')?'ok':'bad'})},
    {k:'Direct admin grants',f:x=>{const n=x.one("SELECT COUNT(*) FROM GRANTED_PRIVILEGES WHERE GRANTEE_TYPE='USER' AND OBJECT_TYPE='SYSTEMPRIVILEGE'");return {v:n,s:'audit finding',lvl:n?'bad':'ok'};}}
  ],
  cmds:[
    {re:/^CALL\s+(SYS\.)?GET_INSUFFICIENT_PRIVILEGE_ERROR_DETAILS\s*\(\s*'([^']+)'\s*,\s*\?\s*\)$/i,ev:'guid',run:(x,m)=>{
      if(m[2].toUpperCase()!=='8F3A12C4-99B1-4E2A-A011-77654321ABCD') return {err:[null,'no details found for guid '+m[2]+' (copy it from the error message)']};
      return {cols:['SESSION_USER_NAME','CHECKED_USER_NAME','PRIVILEGE','IS_MISSING_ANALYTIC_PRIVILEGE','SCHEMA_NAME','OBJECT_NAME','OBJECT_TYPE'],rows:[['J_SMITH','J_SMITH','SELECT','FALSE','FIN_REP','GL_SUMMARY','VIEW']]};}},
    {re:/^GRANT\s+SELECT\s+ON\s+SCHEMA\s+"?(\w+)"?\s+TO\s+"?(\w+)"?$/i,run:(x,m)=>{
      const sc=m[1].toUpperCase(),g=m[2].toUpperCase();
      if(sc!=='FIN_REP') return 'Statement executed. ('+sc+' is not the schema the error named.)';
      x.run('INSERT INTO GRANTED_PRIVILEGES VALUES (?,?,?,?,?,?,?,?,?)',[g,g.indexOf('ROLE_')===0?'ROLE':'USER','DBA_ADMIN','SCHEMA','FIN_REP',null,'SELECT','FALSE','TRUE']);
      if(g==='ROLE_FIN_RO'){x.ev('grantrole');return 'Statement executed. Everyone with ROLE_FIN_RO (J_SMITH and A_RAO) can now read FIN_REP. One place to review, one place to revoke.';}
      if(g==='J_SMITH'){x.ev('direct');return 'Statement executed. It works, but it is a direct grant to a person: exactly what last audit flagged. Revoke it and grant to the role instead.';}
      return 'Statement executed.';}},
    {re:/^GRANT\s+SELECT\s+ON\s+"?(\w+)"?\."?(\w+)"?\s+TO\s+"?(\w+)"?$/i,run:(x,m)=>{x.ev('direct');return 'Statement executed. An object grant to '+m[3].toUpperCase()+' works for this one view, but the next report in FIN_REP will fail again. Grant on the schema to the role.';}},
    {re:/^REVOKE\s+([\w ]+?)\s+(ON\s+SCHEMA\s+"?(\w+)"?\s+)?FROM\s+"?(\w+)"?$/i,run:(x,m)=>{
      const pv=m[1].toUpperCase().trim(),g=m[4].toUpperCase();
      const n=x.one('SELECT COUNT(*) FROM GRANTED_PRIVILEGES WHERE GRANTEE=? AND PRIVILEGE=?',[g,pv]);
      if(!n) return {err:[null,g+' does not hold '+pv+' directly']};
      x.run('DELETE FROM GRANTED_PRIVILEGES WHERE GRANTEE=? AND PRIVILEGE=?'+(m[3]?' AND SCHEMA_NAME=?':''),m[3]?[g,pv,m[3].toUpperCase()]:[g,pv]);
      if(g==='TEMP_CONSULT'&&!x.one("SELECT COUNT(*) FROM GRANTED_PRIVILEGES WHERE GRANTEE='TEMP_CONSULT'"))x.ev('revoked');
      return 'Statement executed. '+pv+' revoked from '+g+'.';}},
    {re:/^ALTER\s+USER\s+"?(\w+)"?\s+DEACTIVATE\s+USER\s+NOW$/i,run:(x,m)=>{
      const u=m[1].toUpperCase();x.run("UPDATE USERS SET USER_DEACTIVATED='TRUE', DEACTIVATION_TIME=? WHERE USER_NAME=?",[x.now(),u]);if(u==='TEMP_CONSULT')x.ev('deact');
      return 'Statement executed. '+u+' can no longer log on; objects and grants stay for review.';}},
    {re:/^DROP\s+USER\s+"?(\w+)"?(\s+CASCADE)?$/i,run:(x,m)=>({err:[null,'Sandbox guard: before dropping '+m[1].toUpperCase()+', check what it owns (OWNERSHIP view). DROP ... CASCADE removes its objects and every grant it made. Deactivate first.']})}
  ],
  snippets:[
    {l:'Decode the GUID',c:"CALL SYS.GET_INSUFFICIENT_PRIVILEGE_ERROR_DETAILS('8F3A12C4-99B1-4E2A-A011-77654321ABCD', ?);"},
    {l:'J_SMITH roles',c:"SELECT GRANTEE, ROLE_NAME, GRANTOR FROM GRANTED_ROLES WHERE GRANTEE = 'J_SMITH';"},
    {l:'Role contents',c:"SELECT GRANTEE, OBJECT_TYPE, SCHEMA_NAME, PRIVILEGE FROM GRANTED_PRIVILEGES WHERE GRANTEE = 'ROLE_FIN_RO';"},
    {l:'Grant to role',c:'GRANT SELECT ON SCHEMA "FIN_REP" TO "ROLE_FIN_RO";'},
    {l:'Direct user grants',c:"SELECT GRANTEE, OBJECT_TYPE, SCHEMA_NAME, PRIVILEGE, GRANTOR FROM GRANTED_PRIVILEGES\nWHERE GRANTEE_TYPE = 'USER';"},
    {l:'Revoke',c:'REVOKE DATA ADMIN FROM "TEMP_CONSULT";'},
    {l:'Deactivate user',c:'ALTER USER "TEMP_CONSULT" DEACTIVATE USER NOW;'}
  ],
  steps:[
    {id:'guid',do:'Decode the error instead of guessing.',hint:'CALL SYS.GET_INSUFFICIENT_PRIVILEGE_ERROR_DETAILS(\'<guid>\', ?);',need:'guid'},
    {id:'roles',do:'See which roles J_SMITH has and what they contain.',hint:'GRANTED_ROLES for J_SMITH, then GRANTED_PRIVILEGES for ROLE_FIN_RO.',need:'q:GRANTED_ROLES',
      ask:{q:'ROLE_FIN_RO covers schema FIN. The view is in FIN_REP. Where does the fix go?',o:['Into ROLE_FIN_RO, so every finance reader gets it the same way','Directly to J_SMITH','Grant DATA ADMIN to be safe'],a:0,x:'Privileges go to functional roles, roles go to people. Then access is reviewable, and joiners and leavers are one role grant.'}},
    {id:'fix',do:'Give the role read access to FIN_REP.',hint:'GRANT SELECT ON SCHEMA "FIN_REP" TO "ROLE_FIN_RO";',need:'grantrole'},
    {id:'aud',do:'Audit finding: list system privileges granted directly to users.',hint:"GRANTED_PRIVILEGES WHERE GRANTEE_TYPE = 'USER'",need:'q:GRANTED_PRIVILEGES',
      ask:{q:'TEMP_CONSULT (contract ended in 2025) holds DATA ADMIN directly. What do you do?',o:['Revoke the privileges and deactivate the user; drop later after checking ownership','DROP USER ... CASCADE right away','Leave it, it is not used'],a:0,x:'DATA ADMIN reads and changes almost everything. Revoke and deactivate now; a CASCADE drop can silently take objects other things depend on.'}},
    {id:'rev',do:'Revoke both system privileges from TEMP_CONSULT.',hint:'REVOKE DATA ADMIN FROM "TEMP_CONSULT"; and REVOKE CATALOG READ FROM "TEMP_CONSULT";',need:'revoked'},
    {id:'deact',do:'Deactivate TEMP_CONSULT.',hint:'ALTER USER "TEMP_CONSULT" DEACTIVATE USER NOW;',need:'deact'}
  ],
  take:'Decode "insufficient privilege" with GET_INSUFFICIENT_PRIVILEGE_ERROR_DETAILS, fix it in a functional role, never with a direct user grant. Find direct grants in GRANTED_PRIVILEGES (GRANTEE_TYPE USER), revoke, and deactivate leavers before any drop.'
};

/* ---------- s6_auth: locked technical user, SYSTEM hardening ---------- */
(function(){
  const PS='pr1adm@appsrv07:~>', PH='DBA_ADMIN on PRD';
  SBX_MISSIONS.s6_auth={
    t:'SAPHANADB locks itself every few minutes',
    brief:'ERP work processes fail with "user is locked". You unlock SAPHANADB, and five minutes later it is locked again. Find who keeps sending a wrong password, fix it at the source, unlock for good, then finish the hardening item: SYSTEM must not stay active.',
    conn:'PRD tenant (DBA_ADMIN)',
    prompt:PS,
    views:{
      USERS:SBXv('USERS',[
        ['SAPHANADB','TRUE',SBXT(3),6,SBXT(4),SBXT(3),'FALSE','FALSE','LOCAL','SYSTEM','2023-02-11 09:00:00.000'],
        ['SYSTEM','FALSE',null,0,SBXT(40),null,'FALSE','TRUE','LOCAL','SYS','2023-02-10 08:00:00.000'],
        ['DBA_ADMIN','FALSE',null,0,SBXT(1),null,'FALSE','TRUE','LOCAL','SYSTEM','2023-02-10 08:30:00.000']]),
      AUDIT_LOG:{cols:'TIMESTAMP TEXT, CLIENT_HOST TEXT, CLIENT_IP TEXT, USER_NAME TEXT, APPLICATION_NAME TEXT, EVENT_ACTION TEXT, EVENT_STATUS TEXT',rows:(function(){const r=[];for(let i=0;i<6;i++)r.push([SBXT(3+i*0.5),'appsrv07','10.20.4.37','SAPHANADB','hdbsql','CONNECT','UNSUCCESSFUL']);r.push([SBXT(4),'appsrv01','10.20.4.31','SAPHANADB','ABAP:PRD','CONNECT','SUCCESSFUL']);r.push([SBXT(1),'admws12','10.30.8.12','DBA_ADMIN','HANA Cockpit','CONNECT','SUCCESSFUL']);return r;})()},
      GRANTED_PRIVILEGES:{cols:'GRANTEE TEXT, GRANTEE_TYPE TEXT, OBJECT_TYPE TEXT, PRIVILEGE TEXT',rows:[['DBA_ADMIN','USER','SYSTEMPRIVILEGE','USER ADMIN'],['DBA_ADMIN','USER','SYSTEMPRIVILEGE','ROLE ADMIN'],['DBA_ADMIN','USER','SYSTEMPRIVILEGE','INIFILE ADMIN']]}
    },
    init:x=>{x.st.key=false;x.st.prompt=PS;},
    tiles:[
      {k:'SAPHANADB',f:x=>{const d=x.one("SELECT USER_DEACTIVATED FROM USERS WHERE USER_NAME='SAPHANADB'");return {v:d==='TRUE'?'locked':'open',lvl:d==='TRUE'?'bad':'ok'};}},
      {k:'SYSTEM user',f:x=>{const d=x.one("SELECT USER_DEACTIVATED FROM USERS WHERE USER_NAME='SYSTEM'");return {v:d==='TRUE'?'deactivated':'active',lvl:d==='TRUE'?'ok':'warn'};}}
    ],
    sh:[
      {re:/^hdbuserstore\s+(-\w+\s+)?LIST(\s+\w+)?$/i,ev:'list',run:x=>({out:'DATA FILE       : /home/pr1adm/.hdb/appsrv07/SSFS_HDB.DAT\nKEY FILE        : /home/pr1adm/.hdb/appsrv07/SSFS_HDB.KEY\n\nKEY DEFAULT\n  ENV : hana01:30015\n  USER: SAPHANADB\n'+(x.st.key?'  (password updated '+SBXD(0)+')':'')+'\nKEY BW_EXTRACT\n  ENV : hana01:30015\n  USER: SAPHANADB'})},
      {re:/^crontab\s+-l$/,run:()=>({out:'*/5 * * * * /opt/scripts/stock_extract.sh  # runs hdbsql -U DEFAULT ...'})},
      {re:/^hdbuserstore\s+(-\w+\s+)?SET\s+(\w+)\s+hana01:30015\s+SAPHANADB\s+\S+$/i,run:(x,m)=>{
        x.st.key=x.st.key||{};x.st.key[m[2].toUpperCase()]=true;
        if(x.st.key.DEFAULT&&x.st.key.BW_EXTRACT)x.ev('fixkey');
        return {out:'(key '+m[2].toUpperCase()+' updated)'+(x.st.key.DEFAULT&&x.st.key.BW_EXTRACT?'':'\nOne more key on this host still holds SAPHANADB with the old password.')};}},
      {re:/^hdbuserstore\s+[\s\S]*$/i,run:()=>({out:'Usage here: hdbuserstore LIST, or hdbuserstore SET <KEY> hana01:30015 SAPHANADB <password>',bad:true})}
    ],
    cmds:[
      {re:/^ALTER\s+USER\s+"?(\w+)"?\s+(RESET\s+CONNECT\s+ATTEMPTS|ACTIVATE\s+USER\s+NOW)$/i,run:(x,m)=>{
        const u=m[1].toUpperCase();
        if(u!=='SAPHANADB') return 'Statement executed.';
        x.run("UPDATE USERS SET USER_DEACTIVATED='FALSE', INVALID_CONNECT_ATTEMPTS=0 WHERE USER_NAME='SAPHANADB'");
        if(!x.has('fixkey')){
          x.later(3500,y=>{y.run("UPDATE USERS SET USER_DEACTIVATED='TRUE', INVALID_CONNECT_ATTEMPTS=6, LAST_INVALID_CONNECT_ATTEMPT=? WHERE USER_NAME='SAPHANADB'",[y.now()]);y.run("INSERT INTO AUDIT_LOG VALUES (?,?,?,?,?,?,?)",[y.now(),'appsrv07','10.20.4.37','SAPHANADB','hdbsql','CONNECT','UNSUCCESSFUL']);return 'SAPHANADB is locked again: 6 failed logons in a row from appsrv07.';});
          return 'Statement executed. SAPHANADB unlocked. (Watch the tile.)';}
        x.ev('unlock');return 'Statement executed. SAPHANADB unlocked, and nothing sends the old password any more.';}},
      {re:/^DROP\s+USER\s+"?SYSTEM"?(\s+CASCADE)?$/i,run:()=>({err:[389,'invalid user name: SYSTEM cannot be dropped']})},
      {re:/^ALTER\s+USER\s+"?SYSTEM"?\s+DEACTIVATE\s+USER\s+NOW$/i,run:x=>{
        if(!x.has('q:GRANTED_PRIVILEGES')) return {err:[null,'Sandbox guard: first prove another named admin holds USER ADMIN (GRANTED_PRIVILEGES), or you can lock yourself out.']};
        x.run("UPDATE USERS SET USER_DEACTIVATED='TRUE', DEACTIVATION_TIME=? WHERE USER_NAME='SYSTEM'",[x.now()]);x.ev('sysoff');
        return 'Statement executed. SYSTEM is deactivated. For an emergency, DBA_ADMIN (USER ADMIN) can reactivate it.';}}
    ],
    snippets:[
      {l:'User status',c:"SELECT USER_NAME, USER_DEACTIVATED, INVALID_CONNECT_ATTEMPTS, LAST_SUCCESSFUL_CONNECT, LAST_INVALID_CONNECT_ATTEMPT\nFROM USERS WHERE USER_NAME IN ('SAPHANADB', 'SYSTEM', 'DBA_ADMIN');"},
      {l:'Failed logons',c:"SELECT TIMESTAMP, CLIENT_HOST, CLIENT_IP, APPLICATION_NAME, EVENT_STATUS FROM AUDIT_LOG\nWHERE USER_NAME = 'SAPHANADB' AND EVENT_ACTION = 'CONNECT' ORDER BY TIMESTAMP DESC;"},
      {l:'Keys on appsrv07',c:'hdbuserstore LIST'},
      {l:'Fix a key',c:'hdbuserstore SET DEFAULT hana01:30015 SAPHANADB <new_password>'},
      {l:'Unlock',c:'ALTER USER SAPHANADB RESET CONNECT ATTEMPTS;'},
      {l:'Named admin rights',c:"SELECT GRANTEE, PRIVILEGE FROM GRANTED_PRIVILEGES WHERE PRIVILEGE = 'USER ADMIN';"},
      {l:'Deactivate SYSTEM',c:'ALTER USER SYSTEM DEACTIVATE USER NOW;'}
    ],
    steps:[
      {id:'usr',do:'Check the user\'s state.',hint:'The "User status" snippet.',need:'q:USERS'},
      {id:'aud',do:'Find who sends the bad password.',hint:'AUDIT_LOG, failed CONNECT events for SAPHANADB.',need:'q:AUDIT_LOG',
        ask:{q:'Where is the problem?',o:['appsrv07, a batch host still using the old password in hdbuserstore','The ERP app server appsrv01','Someone is attacking PRD'],a:0,x:'appsrv01 (ABAP) logs on fine. appsrv07 fails six times in a row every few minutes: a cron job with a stale stored password.'}},
      {id:'key',do:'(Unlocking now would only last minutes: try it if you like.) On appsrv07, update every stored key that uses SAPHANADB.',hint:'hdbuserstore LIST, then hdbuserstore SET <KEY> hana01:30015 SAPHANADB <new_password> for each.',need:'fixkey'},
      {id:'unl',do:'Now unlock SAPHANADB.',hint:'ALTER USER SAPHANADB RESET CONNECT ATTEMPTS;',need:'unlock'},
      {id:'sys',do:'Hardening: deactivate SYSTEM, after proving another admin can manage users.',hint:'Check USER ADMIN in GRANTED_PRIVILEGES, then ALTER USER SYSTEM DEACTIVATE USER NOW;',need:'sysoff',
        ask:{q:'Why deactivate SYSTEM instead of dropping it?',o:['SYSTEM cannot be dropped (error 389); deactivation keeps it for emergencies','Dropping is slower','Deactivated users are deleted later automatically'],a:0,x:'SYSTEM is built in. Keep it deactivated, use named admins day to day, and reactivate it only in a break-glass procedure.'}}
    ],
    take:'A user that re-locks after unlock has a client still sending the old password. Find it (audit log, client host), fix hdbuserstore keys there, then RESET CONNECT ATTEMPTS. Deactivate SYSTEM only after a named admin with USER ADMIN is proven.'
  };
})();

/* ---------- s6_audit_enc: expiring certificate and an audit log that eats the tenant ---------- */
SBX_MISSIONS.s6_audit_enc={
  t:'Certificate expires in 7 days, and the audit log is 120 GB',
  brief:'Two tickets landed together. Security: "the PRD server certificate expires on 28 Dec". Operations: "_SYS_AUDIT.CS_AUDIT_LOG is 120 GB and growing". The renewed certificate from the corporate CA is attached to the first ticket. Handle both in tenant PRD.',
  conn:'PRD tenant (DBA_ADMIN)',
  views:{
    CERTIFICATES:{cols:'CERTIFICATE_ID INTEGER, SUBJECT_DISTINGUISHED_NAME TEXT, ISSUER_DISTINGUISHED_NAME TEXT, VALID_FROM TEXT, VALID_TO TEXT',rows:[
      [104421,'CN=hana-prd.corp.local','CN=Corp Issuing CA 02','2025-12-28 00:00:00.000','2026-12-28 00:00:00.000'],
      [100017,'CN=Corp Issuing CA 02','CN=Corp Root CA','2024-03-01 00:00:00.000','2029-03-01 00:00:00.000'],
      [100018,'CN=Corp Root CA','CN=Corp Root CA','2020-01-01 00:00:00.000','2035-01-01 00:00:00.000'],
      [100544,'CN=idp.corp.local','CN=Corp Issuing CA 02','2026-06-01 00:00:00.000','2027-06-01 00:00:00.000']]},
    PSES:{cols:'PSE_NAME TEXT, PURPOSE TEXT, OWNER_NAME TEXT',rows:[['SSL_PSE','SSL','SYSTEM'],['SAML_PSE','SAML','SYSTEM']]},
    PSE_CERTIFICATES:{cols:'PSE_NAME TEXT, CERTIFICATE_ID INTEGER, CERTIFICATE_USAGE TEXT',rows:[['SSL_PSE',104421,'OWN'],['SSL_PSE',100017,'TRUST'],['SSL_PSE',100018,'TRUST'],['SAML_PSE',100544,'TRUST']]},
    AUDIT_POLICIES:{cols:'AUDIT_POLICY_NAME TEXT, EVENT_STATUS TEXT, EVENT_LEVEL TEXT, EVENT_ACTION TEXT, IS_AUDIT_POLICY_ACTIVE TEXT, TRAIL_TYPE TEXT',rows:[
      ['AUD_ALL_SELECT','ALL EVENTS','INFO','SELECT','TRUE','TABLE'],['AUD_LOGON_FAIL','UNSUCCESSFUL EVENTS','WARNING','CONNECT','TRUE','TABLE']]},
    M_CS_TABLES:SBXv('M_CS_TABLES',[['hana01',30040,'_SYS_AUDIT','CS_AUDIT_LOG',0,9.8e8,9.8e8,4.1e7,120*SBX_G,112*SBX_G,8*SBX_G,120*SBX_G,'TRUE',SBXT(30),'COLUMN'],['hana01',30040,'SAPHANADB','ACDOCA',0,8.1e8,8.1e8,0,96*SBX_G,96*SBX_G,0,96*SBX_G,'TRUE',SBXT(60),'COLUMN']]),
    M_ENCRYPTION_OVERVIEW:{cols:'HOST TEXT, PORT INTEGER, SCOPE TEXT, IS_ENCRYPTION_ACTIVE TEXT',rows:[['hana01',30040,'PERSISTENCE','TRUE'],['hana01',30040,'LOG','TRUE'],['hana01',30040,'BACKUP','TRUE']]}
  },
  tiles:[
    {k:'Server certificate',f:x=>{const v=x.one("SELECT MAX(C.VALID_TO) FROM CERTIFICATES C JOIN PSE_CERTIFICATES P ON P.CERTIFICATE_ID=C.CERTIFICATE_ID WHERE P.PSE_NAME='SSL_PSE' AND P.CERTIFICATE_USAGE='OWN'");return {v:'until '+v.slice(0,10),lvl:v<'2027'?'bad':'ok'};}},
    {k:'Audit log growth',f:x=>{const n=x.one("SELECT COUNT(*) FROM AUDIT_POLICIES WHERE AUDIT_POLICY_NAME='AUD_ALL_SELECT' AND IS_AUDIT_POLICY_ACTIVE='TRUE'");return {v:n?'+4 GB/day':'+40 MB/day',lvl:n?'bad':'ok'};}}
  ],
  cmds:[
    {re:/^ALTER\s+PSE\s+"?(\w+)"?\s+SET\s+OWN\s+CERTIFICATE\s+'([\s\S]+)'$/i,run:(x,m)=>{
      if(m[1].toUpperCase()!=='SSL_PSE') return {err:[null,'PSE '+m[1].toUpperCase()+' is not the one used for SSL. Check PSES.']};
      x.run("INSERT INTO CERTIFICATES VALUES (104990,'CN=hana-prd.corp.local','CN=Corp Issuing CA 02','2026-12-20 00:00:00.000','2027-12-28 00:00:00.000')");
      x.run("UPDATE PSE_CERTIFICATES SET CERTIFICATE_ID=104990 WHERE PSE_NAME='SSL_PSE' AND CERTIFICATE_USAGE='OWN'");x.ev('renew');
      return 'Statement executed. SSL_PSE now holds the renewed key and certificate (valid to 2027-12-28). New TLS sessions use it; existing sessions keep the old one until they reconnect.';}},
    {re:/^ALTER\s+AUDIT\s+POLICY\s+"?(\w+)"?\s+(ENABLE|DISABLE)$/i,run:(x,m)=>{
      const n=m[1].toUpperCase();if(!x.one('SELECT COUNT(*) FROM AUDIT_POLICIES WHERE AUDIT_POLICY_NAME=?',[n])) return {err:[null,'audit policy '+n+' not found']};
      x.run('UPDATE AUDIT_POLICIES SET IS_AUDIT_POLICY_ACTIVE=? WHERE AUDIT_POLICY_NAME=?',[m[2].toUpperCase()==='ENABLE'?'TRUE':'FALSE',n]);
      if(n==='AUD_ALL_SELECT'&&m[2].toUpperCase()==='DISABLE')x.ev('broadoff');
      if(m[2].toUpperCase()==='ENABLE'&&x.st.narrow===n)x.ev('narrowon');
      return 'Statement executed. '+n+' '+m[2].toLowerCase()+'d.';}},
    {re:/^CREATE\s+AUDIT\s+POLICY\s+"?(\w+)"?\s+AUDITING\s+(ALL|SUCCESSFUL|UNSUCCESSFUL)\s+([\s\S]+?)\s+LEVEL\s+(\w+)([\s\S]*)$/i,run:(x,m)=>{
      const n=m[1].toUpperCase(),acts=m[3].toUpperCase().replace(/\s+/g,' ');
      if(/^SELECT\b/.test(acts)&&!/\bON\b/.test(acts)) return {err:[null,'That is another audit-everything SELECT policy. Audit privileged actions, or SELECT only ON specific sensitive objects.']};
      x.run('INSERT INTO AUDIT_POLICIES VALUES (?,?,?,?,?,?)',[n,m[2].toUpperCase()+' EVENTS',m[4].toUpperCase(),acts,'FALSE','TABLE']);
      if(/GRANT/.test(acts)&&/USER/.test(acts))x.st.narrow=n;
      return 'Statement executed. Policy '+n+' created (inactive). Enable it with ALTER AUDIT POLICY "'+n+'" ENABLE;';}}
  ],
  snippets:[
    {l:'Certificates by expiry',c:'SELECT CERTIFICATE_ID, SUBJECT_DISTINGUISHED_NAME, VALID_TO FROM CERTIFICATES ORDER BY VALID_TO ASC;'},
    {l:'PSE usage',c:'SELECT p.PSE_NAME, p.PURPOSE, pc.CERTIFICATE_ID, pc.CERTIFICATE_USAGE\nFROM PSES p JOIN PSE_CERTIFICATES pc ON p.PSE_NAME = pc.PSE_NAME;'},
    {l:'Install renewed cert',c:"ALTER PSE \"SSL_PSE\" SET OWN CERTIFICATE\n'-----BEGIN PRIVATE KEY-----\n(key from the ticket)\n-----END PRIVATE KEY-----\n-----BEGIN CERTIFICATE-----\n(server certificate, then CA chain)\n-----END CERTIFICATE-----';"},
    {l:'Audit policies',c:'SELECT AUDIT_POLICY_NAME, EVENT_STATUS, EVENT_LEVEL, EVENT_ACTION, IS_AUDIT_POLICY_ACTIVE, TRAIL_TYPE FROM AUDIT_POLICIES;'},
    {l:'Audit log size',c:"SELECT SCHEMA_NAME, TABLE_NAME, ROUND(MEMORY_SIZE_IN_TOTAL/1024/1024/1024, 0) AS GB, RECORD_COUNT FROM M_CS_TABLES ORDER BY MEMORY_SIZE_IN_TOTAL DESC;"},
    {l:'Disable broad policy',c:'ALTER AUDIT POLICY "AUD_ALL_SELECT" DISABLE;'},
    {l:'Privileged-change policy',c:'CREATE AUDIT POLICY "AUD_PRIV_CHANGES" AUDITING ALL\n  GRANT PRIVILEGE, REVOKE PRIVILEGE, CREATE USER, ALTER USER, DROP USER, SYSTEM CONFIGURATION CHANGE\n  LEVEL CRITICAL;'},
    {l:'Enable it',c:'ALTER AUDIT POLICY "AUD_PRIV_CHANGES" ENABLE;'}
  ],
  steps:[
    {id:'cert',do:'List certificates by expiry date.',hint:'CERTIFICATES ordered by VALID_TO.',need:'q:CERTIFICATES'},
    {id:'pse',do:'Find where the expiring certificate is used.',hint:'Join PSES and PSE_CERTIFICATES.',need:'q:PSE_CERTIFICATES',
      ask:{q:'104421 is the OWN certificate of SSL_PSE. What breaks on 28 Dec if nothing is done?',o:['Every TLS client connection to PRD, and anything else that trusts it, such as encrypted replication','Only HANA Cockpit','Nothing, HANA warns but keeps working'],a:0,x:'An expired server certificate fails the TLS handshake for every client that validates it. That is why teams alert at 60, 30 and 14 days.'}},
    {id:'renew',do:'Install the renewed key and certificate into SSL_PSE.',hint:'The "Install renewed cert" snippet.',need:'renew'},
    {id:'aud',do:'Now the audit log: see what is being audited.',hint:'AUDIT_POLICIES',need:'q:AUDIT_POLICIES',
      ask:{q:'Why is CS_AUDIT_LOG 120 GB?',o:['AUD_ALL_SELECT writes a record for every SELECT by every user','Logon failures are flooding it','Encryption doubles its size'],a:0,x:'Auditing all reads on an ERP system creates millions of rows a day with little value. Audit privileged actions and only specific sensitive reads.'}},
    {id:'off',do:'Disable the broad policy.',hint:'ALTER AUDIT POLICY "AUD_ALL_SELECT" DISABLE;',need:'broadoff'},
    {id:'on',do:'Create and enable a policy for privilege and user changes.',hint:'The "Privileged-change policy" snippet, then "Enable it".',need:'narrowon'}
  ],
  take:'Watch CERTIFICATES.VALID_TO and renew the SSL PSE before expiry (ALTER PSE ... SET OWN CERTIFICATE). Audit what matters, privileged and critical actions, not every SELECT; send the trail to SYSLOG or a SIEM and keep the table trimmed.'
};

/* ---------- s6_config: configuration layers ---------- */
SBX_MISSIONS.s6_config={
  t:'"I set it with RECONFIGURE, PRD ignores it"',
  brief:'A colleague set statement_memory_limit to 64 GB at the SYSTEM layer yesterday, WITH RECONFIGURE. Today another 180 GB query ran in tenant PRD without being stopped. Find out why and fix the configuration properly.',
  conn:'SYSTEMDB@PRD (DBA_ADMIN)',
  prompt:'prdadm@hana01:/usr/sap/PRD/HDB00>',
  views:{
    M_INIFILE_CONTENTS:SBXv('M_INIFILE_CONTENTS',[
      ['global.ini','DEFAULT','','','memorymanager','statement_memory_limit',''],
      ['global.ini','SYSTEM','','','memorymanager','statement_memory_limit','64'],
      ['global.ini','DATABASE','PRD','','memorymanager','statement_memory_limit','200'],
      ['global.ini','SYSTEM','','','resource_tracking','enable_tracking','on'],
      ['global.ini','SYSTEM','','','resource_tracking','memory_tracking','on']]),
    M_INIFILE_CONTENT_HISTORY:SBXv('M_INIFILE_CONTENT_HISTORY',[
      [SBXT(1440),'global.ini','SYSTEM','','','memorymanager','statement_memory_limit','64','','DBA_ADMIN','CHG-88231 cap runaway queries'],
      ['2026-09-14 22:10:03.000','global.ini','DATABASE','PRD','','memorymanager','statement_memory_limit','200','','TEMP_CONSULT','temp for year-end load test'],
      ['2026-03-02 10:00:00.000','global.ini','SYSTEM','','','resource_tracking','memory_tracking','on','off','DBA_ADMIN','']])
  },
  after:x=>{if(x.has('unset')&&x.last.indexOf('M_INIFILE_CONTENTS')>=0)x.ev('verified');},
  tiles:[{k:'Effective in PRD',f:x=>{const v=x.one("SELECT VALUE FROM M_INIFILE_CONTENTS WHERE KEY='statement_memory_limit' AND VALUE<>'' AND (TENANT_NAME='' OR TENANT_NAME='PRD') ORDER BY CASE LAYER_NAME WHEN 'DATABASE' THEN 3 WHEN 'HOST' THEN 2 WHEN 'SYSTEM' THEN 1 ELSE 0 END DESC LIMIT 1");return {v:v?v+' GB':'none',lvl:v==='64'?'ok':'bad'};}}],
  sh:[
    {re:/^(vi|vim|nano|sed\s+-i)\b[\s\S]*\.ini$/,run:()=>({out:'Sandbox guard: hand-editing ini files skips validation, the change history and the copy to other hosts, and a typo can stop a service from starting. Use ALTER SYSTEM ALTER CONFIGURATION.',bad:true})},
    {re:/^cat\s+[\s\S]*global\.ini$/,run:()=>({out:'[memorymanager]\nstatement_memory_limit = 64\n\n[resource_tracking]\nenable_tracking = on\nmemory_tracking = on\n\n(This is only the SYSTEM layer file. The DATABASE layer for PRD lives in the tenant\'s own custom config directory.)'})}
  ],
  cmds:[
    {re:/^ALTER\s+SYSTEM\s+ALTER\s+CONFIGURATION/i,run:(x,m)=>{
      const c=SBXcfg(m.input);if(!c) return {err:[257,'sql syntax error: ALTER SYSTEM ALTER CONFIGURATION (\'global.ini\', \'LAYER\'[, \'TENANT\']) SET|UNSET (\'section\', \'key\')[ = \'value\'] WITH RECONFIGURE']};
      const p=c.pairs.find(p=>p.key==='statement_memory_limit');if(!p) return {err:[null,'This mission is about [memorymanager] statement_memory_limit.']};
      if(!c.reconf) return {msg:'Written to the file but not active: add WITH RECONFIGURE.',info:true};
      if(c.layer==='DATABASE'&&!c.db) return {err:[null,"For the DATABASE layer name the tenant: ('global.ini', 'DATABASE', 'PRD')"]};
      const tn=c.layer==='DATABASE'?c.db:'';
      const prev=x.one('SELECT VALUE FROM M_INIFILE_CONTENTS WHERE KEY=? AND LAYER_NAME=? AND TENANT_NAME=?',['statement_memory_limit',c.layer,tn])||'';
      x.run('DELETE FROM M_INIFILE_CONTENTS WHERE KEY=? AND LAYER_NAME=? AND TENANT_NAME=?',['statement_memory_limit',c.layer,tn]);
      if(!c.unset) x.run('INSERT INTO M_INIFILE_CONTENTS VALUES (?,?,?,?,?,?,?)',['global.ini',c.layer,tn,'','memorymanager','statement_memory_limit',p.val]);
      x.run('INSERT INTO M_INIFILE_CONTENT_HISTORY VALUES (?,?,?,?,?,?,?,?,?,?,?)',[x.now(),'global.ini',c.layer,tn,'','memorymanager','statement_memory_limit',c.unset?'':p.val,prev,'DBA_ADMIN','']);
      if(c.unset&&c.layer==='DATABASE'&&tn==='PRD'){x.ev('unset');return 'Statement executed. The DATABASE-layer override for PRD is gone; PRD now inherits the SYSTEM value.';}
      if(c.layer==='DATABASE'&&tn==='PRD'&&p.val==='64'){x.ev('unset');return 'Statement executed. Works, but now the value is kept in two places. UNSET the override instead so SYSTEM stays the single source.';}
      return 'Statement executed at layer '+c.layer+'. '+(x.one("SELECT COUNT(*) FROM M_INIFILE_CONTENTS WHERE KEY='statement_memory_limit' AND LAYER_NAME='DATABASE'")?'PRD still has its own DATABASE-layer value, which wins.':'');}}
  ],
  snippets:[
    {l:'All layers for the key',c:"SELECT FILE_NAME, LAYER_NAME, TENANT_NAME, HOST, SECTION, KEY, VALUE\nFROM M_INIFILE_CONTENTS WHERE KEY = 'statement_memory_limit';"},
    {l:'Change history',c:"SELECT TOP 20 TIME, LAYER_NAME, TENANT_NAME, KEY, VALUE, PREV_VALUE, USER_NAME, COMMENTS\nFROM M_INIFILE_CONTENT_HISTORY ORDER BY TIME DESC;"},
    {l:'Remove override',c:"ALTER SYSTEM ALTER CONFIGURATION ('global.ini', 'DATABASE', 'PRD')\n  UNSET ('memorymanager', 'statement_memory_limit')\n  WITH RECONFIGURE;"},
    {l:'Read the file (shell)',c:'cat /hana/shared/PRD/global/hdb/custom/config/global.ini'}
  ],
  steps:[
    {id:'lay',do:'Look at the parameter on every layer.',hint:"M_INIFILE_CONTENTS WHERE KEY = 'statement_memory_limit'",need:'q:M_INIFILE_CONTENTS',
      ask:{q:'Which value does tenant PRD use?',o:['200: the DATABASE layer overrides SYSTEM','64: the newest change wins','The DEFAULT (none)'],a:0,x:'Precedence, low to high: DEFAULT, SYSTEM, HOST, DATABASE. A tenant-level value beats anything set at SYSTEM, however recent.'}},
    {id:'his',do:'Find out who set the override and why.',hint:'M_INIFILE_CONTENT_HISTORY, newest first.',need:'q:M_INIFILE_CONTENT_HISTORY',
      ask:{q:'What does the history tell you?',o:['A temporary override from a September load test was never removed','PRD needs 200 GB permanently','HANA set it automatically'],a:0,x:'The comment says temporary. Leftover overrides like this are why "it is set" and "it is active" differ. History gives you who, when and why for the change ticket.'}},
    {id:'uns',do:'Remove the PRD override so SYSTEM applies.',hint:"UNSET at ('global.ini', 'DATABASE', 'PRD') WITH RECONFIGURE",need:'unset'},
    {id:'ver',do:'Check all layers again.',hint:'The "All layers" snippet.',need:'verified',
      ask:{q:'Why not fix it with vi in global.ini?',o:['SQL changes are validated, recorded in history and applied on all hosts; vi does none of that','vi is slower','HANA reloads files only at restart, SQL never'],a:0,x:'Use ALTER SYSTEM ALTER CONFIGURATION (or Cockpit). Some parameters still need a restart even then; the documentation marks them.'}}
  ],
  take:'Configuration layers: DEFAULT < SYSTEM < HOST < DATABASE. Check every layer before you say a value is active, read M_INIFILE_CONTENT_HISTORY for who and why, and change it with ALTER SYSTEM ALTER CONFIGURATION, never a text editor.'
};
