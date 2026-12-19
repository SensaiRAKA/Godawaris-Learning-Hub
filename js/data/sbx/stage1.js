/* SANDBOX MISSIONS: Stage 1 (architecture, processes & ports, MDC, admin tools, licensing) */

/* ---------- s1_arch: what is in memory ---------- */
SBX_MISSIONS.s1_arch={
  t:'First day on PRD: what is actually in memory?',
  brief:'You just got access to tenant PRD. Before touching anything, learn the system the DBA way: version, what eats memory, how well columns compress, and which row-store table makes every restart slow.',
  views:{
    M_DATABASE:SBXv('M_DATABASE',[['PRD','PRD','hana01','2026-12-14 02:11:40.000','2.00.079.00.1726130210','PRODUCTION']]),
    M_SYSTEM_OVERVIEW:{cols:'SECTION TEXT, NAME TEXT, STATUS TEXT, VALUE TEXT',rows:[
      ['System','Instance ID','','PRD'],['System','Instance Number','','00'],['System','Distributed','','No'],['System','Version','','2.00.079.00.1726130210'],['System','Platform','','SUSE Linux Enterprise Server 15 SP5'],
      ['Services','All Started','OK','Yes'],['Services','Min Start Time','','2026-12-14 02:10:51.000'],
      ['Memory','Memory','OK','Physical 1024.00 GB, Swap 2.00 GB, Used 418.4'],['CPU','CPU','OK','Available 96, Used 31.20'],
      ['Disk','Data','OK','Size 2048.0 GB, Used 1310.2 GB, Free 36 %'],['Disk','Log','OK','Size 40.0 GB, Used 6.1 GB, Free 85 %'],
      ['Statistics','Alerts','WARNING','2 High, 3 Medium alerts'],['Backup','Last Data Backup','OK','2026-12-20 02:00:11']]},
    M_CS_TABLES:SBXv('M_CS_TABLES',[
      ['hana01',30040,'SAPHANADB','ACDOCA',0,903000000,902600000,400000,41.3*SBX_G,41*SBX_G,0.3*SBX_G,44*SBX_G,'TRUE',SBXT(12),'COLUMN'],
      ['hana01',30040,'SAPHANADB','MATDOC',0,512000000,511700000,300000,22.2*SBX_G,22*SBX_G,0.2*SBX_G,23*SBX_G,'TRUE',SBXT(35),'COLUMN'],
      ['hana01',30040,'SAPHANADB','CDPOS',0,260000000,259800000,200000,12*SBX_G,11.8*SBX_G,0.2*SBX_G,12.5*SBX_G,'TRUE',SBXT(48),'COLUMN'],
      ['hana01',30040,'SAPHANADB','VBAP',0,64000000,63950000,50000,9*SBX_G,8.9*SBX_G,0.1*SBX_G,9.4*SBX_G,'TRUE',SBXT(21),'COLUMN'],
      ['hana01',30040,'SAPHANADB','MARA',0,4100000,4097000,3000,3.5*SBX_G,3.4*SBX_G,0.1*SBX_G,3.6*SBX_G,'TRUE',SBXT(260),'COLUMN']]),
    M_CS_ALL_COLUMNS:{cols:'SCHEMA_NAME TEXT, TABLE_NAME TEXT, COLUMN_NAME TEXT, COMPRESSION_TYPE TEXT, COUNT REAL, DISTINCT_COUNT REAL, MEMORY_SIZE_IN_TOTAL REAL, LOADED TEXT',rows:[
      ['SAPHANADB','ACDOCA','RCLNT','SPARSE',903000000,1,0.01*SBX_G,'TRUE'],
      ['SAPHANADB','ACDOCA','RBUKRS','RLE',903000000,14,0.09*SBX_G,'TRUE'],
      ['SAPHANADB','ACDOCA','GJAHR','RLE',903000000,6,0.05*SBX_G,'TRUE'],
      ['SAPHANADB','ACDOCA','BUDAT','PREFIXED',903000000,2190,0.6*SBX_G,'TRUE'],
      ['SAPHANADB','ACDOCA','RACCT','INDIRECT',903000000,4800,1.1*SBX_G,'TRUE'],
      ['SAPHANADB','ACDOCA','BELNR','DEFAULT',903000000,301000000,6.8*SBX_G,'TRUE'],
      ['SAPHANADB','ACDOCA','HSL','DEFAULT',903000000,188000000,9.1*SBX_G,'TRUE'],
      ['SAPHANADB','ACDOCA','SGTXT','DEFAULT',903000000,92000000,7.9*SBX_G,'TRUE']]},
    M_RS_TABLES:{cols:'SCHEMA_NAME TEXT, TABLE_NAME TEXT, RECORD_COUNT REAL, USED_FIXED_PART_SIZE REAL, USED_VARIABLE_PART_SIZE REAL',rows:[
      ['SAPHANADB','ZLOG_STAGING',410000000,21*SBX_G,17*SBX_G],
      ['SAPHANADB','USR02',5200,0.002*SBX_G,0.001*SBX_G],
      ['SAPHANADB','VBDATA',810,0.0004*SBX_G,0.003*SBX_G],
      ['SAPHANADB','DDNTT',98000,0.04*SBX_G,0.06*SBX_G],
      ['SAPHANADB','TBTCO',210000,0.06*SBX_G,0.02*SBX_G]]},
    TABLES:SBXv('TABLES',[['SAPHANADB','ZLOG_STAGING','ROW','FALSE','FALSE','FALSE','FALSE','ROW',410000000],['SAPHANADB','USR02','ROW','FALSE','FALSE','FALSE','FALSE','ROW',5200],['SAPHANADB','ACDOCA','COLUMN','TRUE','TRUE','FALSE','FALSE','COLUMN',903000000]])
  },
  tiles:[
    {k:'Row store total',f:x=>{const g=x.one('SELECT SUM(USED_FIXED_PART_SIZE+USED_VARIABLE_PART_SIZE) FROM M_RS_TABLES')/SBX_G;return {v:g.toFixed(1)+' GB',s:'loaded fully at every start',lvl:g>10?'bad':'ok'};}},
    {k:'Column store total',f:x=>({v:(x.one('SELECT SUM(MEMORY_SIZE_IN_TOTAL) FROM M_CS_TABLES')/SBX_G).toFixed(1)+' GB',s:'loaded on demand'})}
  ],
  cmds:[
    {re:/^ALTER\s+TABLE\s+("?SAPHANADB"?\s*\.\s*)?"?(\w+)"?\s+(COLUMN|ROW)(\s+THREADS\s+\d+)?$/i,run:(x,m)=>{
      const tb=m[2].toUpperCase(), to=m[3].toUpperCase();
      const rs=x.q('SELECT RECORD_COUNT, USED_FIXED_PART_SIZE+USED_VARIABLE_PART_SIZE FROM M_RS_TABLES WHERE TABLE_NAME=?',[tb]);
      if(to==='ROW') return {msg:'Not needed here: row store only suits small, very hot, single-row-access tables.',info:true};
      if(!rs.length) return {err:[259,'invalid table name: '+tb+' is not a row table in this mission']};
      if(tb!=='ZLOG_STAGING') return {msg:'Statement executed, but '+tb+' is a small SAP basis table that SAP keeps in row store on purpose. Converting SAP-delivered tables is not supported. Undo it in real life.',info:true};
      const mem=rs[0][1]*0.19;
      x.run('DELETE FROM M_RS_TABLES WHERE TABLE_NAME=?',[tb]);
      x.run('INSERT INTO M_CS_TABLES VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',['hana01',30040,'SAPHANADB',tb,0,rs[0][0],rs[0][0],0,mem,mem,0,mem*1.1,'TRUE',x.now(),'COLUMN']);
      x.run("UPDATE TABLES SET TABLE_TYPE='COLUMN', IS_COLUMN_TABLE='TRUE', AUTO_MERGE_ON='TRUE', LOAD_UNIT='COLUMN' WHERE TABLE_NAME=?",[tb]);
      x.ev('conv');
      return 'Statement executed. ZLOG_STAGING is now a column table: '+(rs[0][1]/SBX_G).toFixed(0)+' GB of row store became '+(mem/SBX_G).toFixed(1)+' GB compressed, and it no longer has to load before the database opens.';
    }}
  ],
  snippets:[
    {l:'Version',c:'SELECT DATABASE_NAME, HOST, VERSION, USAGE FROM M_DATABASE;'},
    {l:'System overview',c:'SELECT * FROM M_SYSTEM_OVERVIEW;'},
    {l:'Biggest column tables',c:'SELECT TOP 10 SCHEMA_NAME, TABLE_NAME, RECORD_COUNT,\n  ROUND(MEMORY_SIZE_IN_TOTAL/1024/1024/1024, 1) AS MEM_GB\nFROM M_CS_TABLES ORDER BY MEMORY_SIZE_IN_TOTAL DESC;'},
    {l:'Column compression',c:"SELECT COLUMN_NAME, COMPRESSION_TYPE, DISTINCT_COUNT,\n  ROUND(MEMORY_SIZE_IN_TOTAL/1024/1024, 0) AS MEM_MB\nFROM M_CS_ALL_COLUMNS\nWHERE TABLE_NAME = 'ACDOCA'\nORDER BY MEMORY_SIZE_IN_TOTAL;"},
    {l:'Biggest row tables',c:'SELECT TOP 10 SCHEMA_NAME, TABLE_NAME, RECORD_COUNT,\n  ROUND((USED_FIXED_PART_SIZE + USED_VARIABLE_PART_SIZE)/1024/1024/1024, 2) AS USED_GB\nFROM M_RS_TABLES\nORDER BY USED_FIXED_PART_SIZE + USED_VARIABLE_PART_SIZE DESC;'}
  ],
  steps:[
    {id:'ver',do:'Find out exactly which HANA version this is.',hint:'SELECT VERSION FROM M_DATABASE;',need:'q:M_DATABASE',
      ask:{q:'2.00.079.00 means which support package?',o:['HANA 2.0 SPS07, revision 79','HANA 2.0 SPS79','HANA 1.0 revision 79'],a:0,x:'2.00 = HANA 2.0. The next number is the revision: 079 belongs to SPS07 (revisions 070 to 079). You will quote this in every SAP incident.'}},
    {id:'big',do:'See which column tables use the most memory.',hint:'Sort M_CS_TABLES by MEMORY_SIZE_IN_TOTAL.',need:'q:M_CS_TABLES'},
    {id:'cmp',do:'Look inside ACDOCA: which columns compress best?',hint:"Query M_CS_ALL_COLUMNS for TABLE_NAME = 'ACDOCA' and compare DISTINCT_COUNT with memory.",need:'q:M_CS_ALL_COLUMNS',
      ask:{q:'Why does RCLNT cost about 10 MB for 903 million rows while BELNR costs 6.8 GB?',o:['RCLNT has 1 distinct value; BELNR has 301 million','RCLNT is stored in row store','BELNR is not compressed at all'],a:0,x:'Dictionary encoding stores each distinct value once; the rest is small integer IDs, then RLE or sparse compression squeezes repeats. Few distinct values = tiny column.'}},
    {id:'rs',do:'Check the row store. It is loaded completely at every startup.',hint:'Sort M_RS_TABLES by used size.',need:'q:M_RS_TABLES',
      ask:{q:'Which row table is the problem?',o:['ZLOG_STAGING: a 38 GB custom log table','USR02: the user master table','VBDATA: the update request table'],a:0,x:'A 410 million row custom table in row store adds minutes to every restart and wastes memory. Small hot SAP basis tables like USR02 and VBDATA belong in row store.'}},
    {id:'conv',do:'Convert ZLOG_STAGING to a column table.',hint:'ALTER TABLE "SAPHANADB"."ZLOG_STAGING" COLUMN;  (in real life: in a maintenance window, after the app team agrees)',need:'conv'}
  ],
  take:'Know your version (M_DATABASE), your biggest tables (M_CS_TABLES), why columns compress (few distinct values), and keep the row store small: it loads fully before the database opens.'
};

/* ---------- s1_proc: processes and ports ---------- */
(function(){
  const plist=x=>SBXD(0)+'\nGetProcessList\nOK\nname, description, dispstatus, textstatus, starttime, elapsedtime, pid\n'
    +'hdbdaemon, HDB Daemon, GREEN, Running, 2026 12 14 02:10:51, 174:54:09, 3112\n'
    +'hdbcompileserver, HDB Compileserver, GREEN, Running, 2026 12 14 02:10:58, 174:54:02, 3410\n'
    +'hdbindexserver, HDB Indexserver-PRD, GREEN, Running, 2026 12 14 02:11:02, 174:53:58, 3520\n'
    +'hdbindexserver, HDB Indexserver-QAS, '+(x.st.qasUp?'GREEN, Running':'YELLOW, Initializing')+', 2026 12 21 09:02:14, 0:02:46, 9921\n'
    +'hdbnameserver, HDB Nameserver, GREEN, Running, 2026 12 14 02:10:52, 174:54:08, 3130\n'
    +'hdbpreprocessor, HDB Preprocessor, GREEN, Running, 2026 12 14 02:10:58, 174:54:02, 3413\n'
    +'hdbwebdispatcher, HDB Web Dispatcher, GREEN, Running, 2026 12 14 02:11:20, 174:53:40, 3527';
  SBX_MISSIONS.s1_proc={
    t:'"Connection refused on 30015" after the tenant was recreated',
    brief:'Over the weekend tenant PRD was dropped and recreated from backup. Now the reporting app says connection refused on port 30015, and someone says QAS looks yellow. You are on SYSTEMDB with a shell open as prdadm.',
    conn:'SYSTEMDB@hana01:30013',
    views:{
      M_SERVICES:SBXv('M_SERVICES',[['hana01',30000,'daemon',3112,'','YES',0,'NONE'],['hana01',30001,'nameserver',3130,'master','YES',30013,'MASTER'],['hana01',30010,'compileserver',3410,'','YES',0,'NONE'],['hana01',30002,'preprocessor',3413,'','YES',0,'NONE'],['hana01',30006,'webdispatcher',3527,'','YES',0,'NONE']]),
      'SYS_DATABASES.M_SERVICES':{cols:'DATABASE_NAME TEXT, '+SBXV.M_SERVICES,rows:[
        ['SYSTEMDB','hana01',30001,'nameserver',3130,'master','YES',30013,'MASTER'],
        ['PRD','hana01',30040,'indexserver',3520,'master','YES',30041,'MASTER'],
        ['QAS','hana01',30043,'indexserver',9921,'master','STARTING',30044,'MASTER']]},
      M_SERVICE_STATISTICS:{cols:'HOST TEXT, PORT INTEGER, SERVICE_NAME TEXT, PROCESS_ID INTEGER, START_TIME TEXT, ACTIVE_STATUS TEXT, TOTAL_CPU REAL',rows:[
        ['hana01',30001,'nameserver',3130,'2026-12-14 02:10:52.000','YES',2.1],['hana01',30010,'compileserver',3410,'2026-12-14 02:10:58.000','YES',0.2],['hana01',30002,'preprocessor',3413,'2026-12-14 02:10:58.000','YES',0.1]]}
    },
    tiles:[{k:'Processes',f:x=>({v:x.st.qasUp?'All GREEN':'1 YELLOW',s:'sapcontrol GetProcessList',lvl:x.st.qasUp?'ok':'warn'})}],
    init:x=>{x.st.qasUp=false;x.later(25000,x=>{x.st.qasUp=true;x.run("UPDATE SYS_DATABASES__M_SERVICES SET ACTIVE_STATUS='YES' WHERE DATABASE_NAME='QAS'");return 'QAS finished its restart and is GREEN again.';});},
    sh:[
      {re:/^sapcontrol\s+-nr\s+00\s+-function\s+GetProcessList$/i,ev:'plist',run:x=>({out:plist(x)})},
      {re:/^HDB\s+info$/,ev:'info',run:()=>({out:'USER          PID     PPID  %CPU        VSZ        RSS COMMAND\nprdadm      12001    12000   0.0      17836       6220 -sh\nprdadm      12090    12001   0.0      13644       3440  \\_ /bin/sh /usr/sap/PRD/HDB00/HDB info\nprdadm       3101        1   0.0      23472       3020 sapstart pf=/usr/sap/PRD/SYS/profile/PRD_HDB00_hana01\nprdadm       3112     3101   0.2    1123432     402144  \\_ /usr/sap/PRD/HDB00/hana01/trace/hdb.sapPRD_HDB00 -d -nw -f /usr/sap/PRD/HDB00/hana01/daemon.ini pf=/usr/sap/PRD/SYS/profile/PRD_HDB00_hana01\nprdadm       3130     3112   1.9   18233432    9981234      \\_ hdbnameserver\nprdadm       3410     3112   0.1    4733000     821004      \\_ hdbcompileserver\nprdadm       3413     3112   0.1    4533120     700112      \\_ hdbpreprocessor\nprdadm       3520     3112  31.0  455123000  438112004      \\_ hdbindexserver -port 30040\nprdadm       9921     3112  88.0   23123000   21112004      \\_ hdbindexserver -port 30043\nprdadm       3527     3112   0.1    4910000     902114      \\_ hdbwebdispatcher\nprdadm       3015        1   0.0     716392      52132 /usr/sap/PRD/HDB00/exe/sapstartsrv pf=/usr/sap/PRD/SYS/profile/PRD_HDB00_hana01'})},
      {re:/^sapcontrol\s+-nr\s+\d+\s+-function\s+\w+/i,run:()=>({out:'(Only GetProcessList is simulated in this mission.)',bad:true})}
    ],
    snippets:[
      {l:'Process list',c:'sapcontrol -nr 00 -function GetProcessList'},
      {l:'HDB info',c:'HDB info'},
      {l:'SQL ports, all DBs',c:'SELECT DATABASE_NAME, SERVICE_NAME, PORT, SQL_PORT, ACTIVE_STATUS\nFROM SYS_DATABASES.M_SERVICES;'},
      {l:'SYSTEMDB services',c:'SELECT SERVICE_NAME, PORT, SQL_PORT, ACTIVE_STATUS FROM M_SERVICES;'}
    ],
    steps:[
      {id:'pl',do:'List the HANA processes from the shell.',hint:'sapcontrol -nr 00 -function GetProcessList',need:'plist',
        ask:{q:'Why are there two hdbindexserver processes?',o:['One per tenant: PRD and QAS each have their own','One is a standby copy of the other','SYSTEMDB always runs its own indexserver'],a:0,x:'Each tenant gets its own indexserver (data, SQL). SYSTEMDB runs inside the nameserver. The QAS one started 3 minutes ago and is still Initializing.'}},
      {id:'tree',do:'See who starts whom with HDB info.',hint:'HDB info',need:'info',
        ask:{q:'Which process is the parent of all HANA services?',o:['hdb.sapPRD_HDB00 (the HDB daemon)','hdbnameserver','sapstartsrv'],a:0,x:'sapstart launches the daemon; the daemon starts and watches every service and restarts one that dies. sapstartsrv is the control web service sapcontrol talks to.'}},
      {id:'port',do:'Find the SQL port tenant PRD really listens on.',hint:'In SYSTEMDB, SYS_DATABASES.M_SERVICES lists services of every database with SQL_PORT.',need:'q:SYS_DATABASES.M_SERVICES',
        ask:{q:'What should the reporting app connect to?',o:['hana01:30041 (or SYSTEMDB 30013 with database name PRD)','hana01:30015 as before','hana01:30040'],a:0,x:'The recreated tenant got new ports: 30040 internal, 30041 SQL. 30015 belonged to the old tenant. Connecting via SYSTEMDB port 30013 with databaseName=PRD survives such changes.'}}
    ],
    take:'GetProcessList and HDB info show what runs; SYS_DATABASES.M_SERVICES in SYSTEMDB shows every tenant port. Tenant SQL ports can change when a tenant is recreated, so clients should connect by database name via SYSTEMDB.'
  };
})();

/* ---------- s1_mdc: wrong container ---------- */
SBX_MISSIONS.s1_mdc={
  t:'Start tenant PRD (from the right place)',
  brief:'Tenant PRD is down after maintenance and you have to start it. Your SQL console is already open, but is it connected where you think it is?',
  conn:'QAS@hana01:30044',
  views:{
    M_DATABASE:SBXv('M_DATABASE',[]),
    M_DATABASES:SBXv('M_DATABASES',[])
  },
  init:x=>{x.st.db='QAS';x.st.prd='NO';},
  after:x=>{
    const v=x.st.db, ver='2.00.079.00.1726130210';
    x.run('DELETE FROM M_DATABASE');x.run('INSERT INTO M_DATABASE VALUES (?,?,?,?,?,?)',['PRD',v,'hana01','2026-12-14 02:11:40.000',ver,v==='QAS'?'TEST':'CUSTOM']);
    x.run('DELETE FROM M_DATABASES');
    const rows=[['SYSTEMDB','SystemDB-PRD-00','YES','','prdadm','sapsys','DEFAULT'],['PRD','PRD-00','NO'===x.st.prd?'NO':x.st.prd,x.st.prd==='NO'?'stopped':'','prdadm','sapsys','DEFAULT'],['QAS','QAS-00','YES','','prdadm','sapsys','DEFAULT']];
    rows.filter(r=>v==='SYSTEMDB'||r[0]===v).forEach(r=>x.run('INSERT INTO M_DATABASES VALUES (?,?,?,?,?,?,?)',r));
    x.st.conn=v==='SYSTEMDB'?'SYSTEMDB@hana01:30013':(v==='QAS'?'QAS@hana01:30044':'PRD@hana01:30041');
  },
  tiles:[{k:'Connected to',f:x=>({v:x.st.db,lvl:x.st.db==='SYSTEMDB'?'ok':'warn'})},{k:'Tenant PRD',f:x=>({v:x.st.prd==='YES'?'RUNNING':(x.st.prd==='STARTING'?'STARTING':'STOPPED'),lvl:x.st.prd==='YES'?'ok':'bad'})}],
  cmds:[
    {re:/^ALTER\s+SYSTEM\s+START\s+DATABASE\s+"?(\w+)"?$/i,run:(x,m)=>{
      const t=m[1].toUpperCase();
      if(x.st.db!=='SYSTEMDB'){x.ev('wrong');return {err:[2,'general error: Feature not supported in tenant database: START DATABASE must be executed in SYSTEMDB']};}
      if(t!=='PRD') return {msg:'Statement executed. '+t+' is already running.',info:true};
      x.st.prd='STARTING';x.ev('starting');
      x.later(3000,x=>{x.st.prd='YES';x.ev('started');return 'Tenant PRD is up: ACTIVE_STATUS = YES.';});
      return 'Statement executed. Tenant PRD is starting (a few seconds here; minutes on a real system with a big row store).';
    }},
    {re:/^ALTER\s+SYSTEM\s+STOP\s+DATABASE/i,run:()=>({msg:'Not part of this mission: nothing needs stopping.',info:true})}
  ],
  sh:[
    {re:/^hdbsql\s+(?=.*-i\s+00)(?=.*-d\s+(\w+))(?=.*-u\s+\w+)[\s\S]*$/i,run:(x,m)=>{
      const d=m[1].toUpperCase();
      if(['SYSTEMDB','QAS','PRD'].indexOf(d)<0) return {out:'* -10709: Connection failed (RTE:[89006] System call \'connect\' failed, rc=111:Connection refused)',bad:true};
      if(d==='PRD'&&x.st.prd!=='YES') return {out:'* -10709: Connection failed: database PRD is not running',bad:true};
      x.st.db=d;if(d==='SYSTEMDB')x.ev('sysdb');
      return {out:'Welcome to the SAP HANA Database interactive terminal.\nType:  \\h for help with commands\n       \\q to quit\n\nConnected to '+d+' (the sandbox SQL console now runs against '+d+').'};
    }},
    {re:/^hdbsql\b/i,run:()=>({out:'Usage: hdbsql -i 00 -d <database> -u <user>   (password is prompted; use -U <key> with hdbuserstore in scripts)',bad:true})}
  ],
  snippets:[
    {l:'Where am I?',c:'SELECT DATABASE_NAME, USAGE FROM M_DATABASE;'},
    {l:'Start PRD',c:'ALTER SYSTEM START DATABASE PRD;'},
    {l:'Connect SYSTEMDB',c:'hdbsql -i 00 -d SYSTEMDB -u DBADMIN'},
    {l:'All tenants',c:'SELECT DATABASE_NAME, ACTIVE_STATUS, ACTIVE_STATUS_DETAILS\nFROM M_DATABASES;'}
  ],
  steps:[
    {id:'where',do:'Before running anything, check which database this console is connected to.',hint:'SELECT DATABASE_NAME FROM M_DATABASE;',need:'q:M_DATABASE',
      ask:{q:'Where are you?',o:['Tenant QAS','SYSTEMDB','Tenant PRD'],a:0,x:'The console was left on QAS from yesterday. Starting and stopping tenants is a SYSTEMDB job.'}},
    {id:'wrong',do:'Try ALTER SYSTEM START DATABASE PRD here anyway and read the error.',hint:'ALTER SYSTEM START DATABASE PRD;',need:'wrong'},
    {id:'sys',do:'Reconnect to SYSTEMDB with hdbsql.',hint:'hdbsql -i 00 -d SYSTEMDB -u DBADMIN',need:'sysdb'},
    {id:'list',do:'From SYSTEMDB, list every database and its status.',hint:'SELECT DATABASE_NAME, ACTIVE_STATUS, ACTIVE_STATUS_DETAILS FROM M_DATABASES;',need:'q:M_DATABASES',
      ask:{q:'Why does M_DATABASES now show three rows when it showed one in QAS?',o:['In SYSTEMDB it lists every database; a tenant only sees itself','PRD was just created','QAS hides stopped databases'],a:0,x:'Tenants are isolated: each sees only itself. SYSTEMDB is the control centre that sees and manages all of them.'}},
    {id:'start',do:'Start PRD and confirm it is running.',hint:'ALTER SYSTEM START DATABASE PRD;  then re-check M_DATABASES.',need:'started'}
  ],
  take:'Always check M_DATABASE first. Starting, stopping, creating and recovering tenants happens from SYSTEMDB. A tenant only sees itself.'
};

/* ---------- s1_tools: shell, HDB, sapcontrol, trace directory ---------- */
SBX_MISSIONS.s1_tools={
  t:'"HDB: command not found" and a full /usr/sap',
  brief:'You logged in to hana01 over SSH as root. Get a proper HANA environment, identify the system, and find out what is filling /usr/sap before it stops HANA from writing traces.',
  prompt:'root@hana01:~#',
  views:{},
  init:x=>{x.st.user='root';x.st.cwd='~';x.st.prompt='root@hana01:~#';},
  sh:[
    {re:/^whoami$/,run:x=>({out:x.st.user})},
    {re:/^(HDB|sapcontrol|hdbsql|cdtrace)\b/,run:(x,m)=>x.st.user==='root'?{out:'-bash: '+m[1]+': command not found',bad:true}:null},
    {re:/^su\s+-\s+prdadm$/,ev:'su',run:x=>{x.st.user='prdadm';x.st.cwd='/usr/sap/PRD/HDB00';x.st.prompt='prdadm@hana01:/usr/sap/PRD/HDB00>';return {out:''};}},
    {re:/^su\s+prdadm$/,run:()=>({out:'Switched user, but without "-" the HANA environment (DIR_INSTANCE, PATH, aliases) is not loaded. Use: su - prdadm',bad:true})},
    {re:/^HDB\s+version$/,ev:'ver',run:()=>({out:'HDB version info:\n  version:             2.00.079.00.1726130210\n  branch:              fa/hana2sp07\n  machine config:      linuxx86_64\n  compile type:        rel'})},
    {re:/^sapcontrol\s+-nr\s+00\s+-function\s+GetSystemInstanceList$/i,ev:'inst',run:()=>({out:SBXD(0)+'\nGetSystemInstanceList\nOK\nhostname, instanceNr, httpPort, httpsPort, startPriority, features, dispstatus\nhana01, 0, 50013, 50014, 0.3, HDB|HDB_WORKER, GREEN'})},
    {re:/^df(\s+-h)?(\s+\S+)?$/,ev:'df',run:x=>({out:'Filesystem                 Size  Used Avail Use% Mounted on\n/dev/sda2                   60G   21G   39G  35% /\n/dev/mapper/vg_sap-usrsap   50G   '+(x.has('cleaned')?'19G   31G  38%':'48G  1.6G  97%')+' /usr/sap\n/dev/mapper/vg_shared-shr  1.0T  210G  814G  21% /hana/shared\n/dev/mapper/vg_data-data   2.0T  1.3T  738G  64% /hana/data\n/dev/mapper/vg_log-log      40G  6.1G   34G  16% /hana/log'})},
    {re:/^cdtrace$/,run:x=>{x.st.cwd='/usr/sap/PRD/HDB00/hana01/trace';x.st.prompt='prdadm@hana01:'+x.st.cwd+'>';return {out:''};}},
    {re:/^cd\s+DB_PRD\/?$/,run:x=>{if(x.st.cwd.indexOf('/trace')<0)return {out:'-bash: cd: DB_PRD: No such file or directory',bad:true};x.st.cwd='/usr/sap/PRD/HDB00/hana01/trace/DB_PRD';x.st.prompt='prdadm@hana01:'+x.st.cwd+'>';return {out:''};}},
    {re:/^pwd$/,run:x=>({out:x.st.cwd})},
    {re:/^(ls(\s+-[a-zA-Z]+)*|du\s+-sh\s+\*)$/,run:x=>{
      if(x.st.cwd.indexOf('/trace/DB_PRD')>0){x.ev('ls');return {out:(x.has('cleaned')?'':'-rw-r--r-- 1 prdadm sapsys  9.8G Oct  2 03:12 indexserver_hana01.30040.rtedump.20261002-031200.031122.trc\n-rw-r--r-- 1 prdadm sapsys  9.6G Oct  9 03:14 indexserver_hana01.30040.rtedump.20261009-031400.031188.trc\n-rw-r--r-- 1 prdadm sapsys  8.9G Nov  6 02:58 indexserver_hana01.30040.crashdump.20261106-025800.030911.trc\n')+'-rw-r--r-- 1 prdadm sapsys  2.1G Dec 21 09:04 indexserver_hana01.30040.000.trc\n-rw-r--r-- 1 prdadm sapsys  480M Dec 21 09:04 indexserver_hana01.30040.executed_statements.000.trc\n-rw-r--r-- 1 prdadm sapsys   12M Dec 21 09:01 backup.log\n-rw-r--r-- 1 prdadm sapsys  8.2M Dec 21 09:05 backint.log'};}
      if(x.st.cwd.indexOf('/trace')>0) return {out:'drwxr-x--- 2 prdadm sapsys  4096 Dec 21 09:05 DB_PRD\n-rw-r--r-- 1 prdadm sapsys  310M Dec 21 09:04 nameserver_hana01.30001.000.trc\n-rw-r--r-- 1 prdadm sapsys   14M Dec 21 09:03 daemon_hana01.30000.000.trc\n-rw-r--r-- 1 prdadm sapsys  2.2M Dec 21 06:00 nameserver_history.trc'};
      return {out:'exe  HDB  hana01  backup  work'};}},
    {re:/^(tar|gzip|mv)\s[\s\S]*(rtedump|crashdump)[\s\S]*$/,run:x=>{if(x.st.cwd.indexOf('/trace/DB_PRD')<0)return {out:'No such files here. cdtrace, then cd DB_PRD.',bad:true};x.ev('cleaned');return {out:'Archived the 3 old dump files to /hana/shared/PRD/dump_archive/ (SAP tickets for October and November are closed). /usr/sap freed 28 GB.'};}},
    {re:/^rm\s[\s\S]*(rtedump|crashdump)[\s\S]*$/,run:x=>{if(x.st.cwd.indexOf('/trace/DB_PRD')<0)return {out:'No such files here. cdtrace, then cd DB_PRD.',bad:true};x.ev('cleaned');return {out:'Removed. (Better habit: move or compress old dumps to another filesystem first, in case an open SAP incident still needs them.)'};}},
    {re:/^rm\s[\s\S]*\.trc/,run:()=>({out:'Do not delete current trace files (*.000.trc): HANA writes them right now and SAP needs them for any incident. Only old dumps are candidates.',bad:true})}
  ],
  after:x=>{x.st.conn='hana01 (shell)';},
  tiles:[{k:'Logged in as',f:x=>({v:x.st.user,lvl:x.st.user==='prdadm'?'ok':'warn'})},{k:'/usr/sap',f:x=>({v:x.has('cleaned')?'38%':'97%',pct:x.has('cleaned')?38:97,lvl:x.has('cleaned')?'ok':'bad'})}],
  snippets:[
    {l:'Who am I',c:'whoami'},{l:'Become sidadm',c:'su - prdadm'},{l:'Version',c:'HDB version'},
    {l:'Instances',c:'sapcontrol -nr 00 -function GetSystemInstanceList'},{l:'Disk usage',c:'df -h'},
    {l:'Go to traces',c:'cdtrace'},{l:'List files',c:'ls -lh'},{l:'Archive old dumps',c:'tar czf /hana/shared/PRD/dump_archive/old_dumps.tgz *rtedump* *crashdump* --remove-files'}
  ],
  steps:[
    {id:'su',do:'HDB is "command not found" as root. Switch to the HANA admin user properly.',hint:'su - prdadm   (the dash loads the full environment)',need:'su'},
    {id:'ver',do:'Check the exact HANA version from the shell.',hint:'HDB version',need:'ver',
      ask:{q:'Why did HDB work now but not as root?',o:['HDB and the cd aliases come from prdadm\'s environment','root is not allowed to see HANA files','HDB only exists on the second host'],a:0,x:'<sid>adm owns the HANA processes and its login profile sets DIR_INSTANCE, PATH and aliases like cdtrace. Running HANA tools as root is a classic mistake.'}},
    {id:'inst',do:'List the instances of this system.',hint:'sapcontrol -nr 00 -function GetSystemInstanceList',need:'inst',
      ask:{q:'What does the output tell you?',o:['A single-host system: one instance, HDB worker, GREEN','A 3-node scale-out','The system is stopped'],a:0,x:'One line = one host. In scale-out you would see a line per worker and standby host.'}},
    {id:'df',do:'Find out how full /usr/sap is.',hint:'df -h',need:'df'},
    {id:'ls',do:'Go to the trace directory of tenant PRD and find what is big.',hint:'cdtrace, then cd DB_PRD, then ls -lh',need:'ls',
      ask:{q:'What is filling /usr/sap?',o:['Old runtime and crash dumps from October and November','The current indexserver trace file','The backint log'],a:0,x:'Three dump files of about 9 GB each. Current trace files rotate; old dumps stay until someone removes them.'}},
    {id:'clean',do:'Free the space safely.',hint:'Archive or move the old *rtedump* and *crashdump* files to another filesystem (after checking no open SAP incident needs them).',need:'cleaned'}
  ],
  take:'Always su - <sid>adm. HDB version, sapcontrol and cdtrace are your first tools when Cockpit is down. Trace directories live under /usr/sap; clean old dumps, never current *.000.trc files.'
};

/* ---------- s1_lic: license lockdown ---------- */
(function(){
  const NEWKEY='P2281450771', OLDKEY='K0963320184';
  const lic=k=>"SET SYSTEM LICENSE '----- Begin SAP License -----\nSAPSYSTEM=PRD\nHARDWARE-KEY="+k+"\nINSTNO=0020123456\nBEGIN=20261221\nEXPIRATION=99991231\nLKEY=MIIBOwYJKoZIhvcNAQcCoIIBLDCCASgCAQExCzAJBgUrDgMCGgUAMAsGCSqGSIb3DQEHATGCAQcwggEDAgEBMFgwUjELMAkGA1UEBhMCREUx\nSWPRODUCTNAME=SAP-HANA\nSWPRODUCTLIMIT=512\nSYSTEM-NR=000000000312345678';";
  SBX_MISSIONS.s1_lic={
    t:'Monday 8 AM: every login says "license locked down"',
    brief:'Over the weekend PRD moved to new hardware. Now every application login fails with a license lockdown error. You are on SYSTEMDB as a user with LICENSE ADMIN. Find out why and fix it.',
    conn:'SYSTEMDB@hana01:30013',
    views:{
      M_LICENSE:{cols:'SYSTEM_ID TEXT, HARDWARE_KEY TEXT, INSTALL_NO TEXT, SYSTEM_NO TEXT, PRODUCT_NAME TEXT, PRODUCT_LIMIT REAL, PRODUCT_USAGE REAL, START_DATE TEXT, EXPIRATION_DATE TEXT, PERMANENT TEXT, VALID TEXT, ENFORCED TEXT, LOCKED_DOWN TEXT',rows:[]},
      M_LICENSES:{cols:'SYSTEM_ID TEXT, HARDWARE_KEY TEXT, INSTALL_NO TEXT, SYSTEM_NO TEXT, PRODUCT_NAME TEXT, PRODUCT_LIMIT REAL, START_DATE TEXT, EXPIRATION_DATE TEXT',rows:[['PRD',OLDKEY,'0020123456','000000000312345678','SAP-HANA',512,'2024-03-01 00:00:00.000','9999-12-31 00:00:00.000']]},
      M_SERVICE_MEMORY:SBXv('M_SERVICE_MEMORY',[['hana01',30040,'indexserver',418*SBX_G,480*SBX_G,480*SBX_G,389*SBX_G,0],['hana01',30001,'nameserver',6*SBX_G,480*SBX_G,480*SBX_G,5*SBX_G,0]])
    },
    init:x=>{x.st.ok=false;},
    after:x=>{
      x.run('DELETE FROM M_LICENSE');
      x.run('INSERT INTO M_LICENSE VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',x.st.ok?['PRD',NEWKEY,'0020123456','000000000312345678','SAP-HANA',512,418,'2026-12-21 00:00:00.000','9999-12-31 00:00:00.000','TRUE','TRUE','TRUE','FALSE']:['PRD',NEWKEY,'','','',0,418,null,null,'FALSE','FALSE','TRUE','TRUE']);
      if(x.st.ok&&x.last.indexOf('M_LICENSE')>=0) x.ev('verified');
    },
    tiles:[{k:'License',f:x=>({v:x.st.ok?'VALID':'LOCKED DOWN',lvl:x.st.ok?'ok':'bad'})},{k:'Hardware key now',f:()=>({v:NEWKEY})}],
    cmds:[
      {re:/^SET\s+SYSTEM\s+LICENSE\s+'([\s\S]*)'$/i,run:(x,m)=>{
        const k=(m[1].match(/HARDWARE-KEY=(\w+)/)||[])[1];
        if(!k) return {err:[null,'License text is incomplete: paste the whole license file from Begin to the last line.']};
        if(k!==NEWKEY){x.ev('oldkey');return {err:[null,'License rejected: the license is for hardware key '+k+', but this system now has hardware key '+NEWKEY+'.']};}
        x.st.ok=true;x.run('INSERT INTO M_LICENSES VALUES (?,?,?,?,?,?,?,?)',['PRD',NEWKEY,'0020123456','000000000312345678','SAP-HANA',512,'2026-12-21 00:00:00.000','9999-12-31 00:00:00.000']);x.ev('lic');
        return 'Statement executed. License installed for hardware key '+NEWKEY+'. Lockdown lifted: applications can log in again.';
      }}
    ],
    snippets:[
      {l:'License status',c:'SELECT HARDWARE_KEY, PRODUCT_LIMIT, PRODUCT_USAGE, PERMANENT, VALID, ENFORCED, LOCKED_DOWN\nFROM M_LICENSE;'},
      {l:'Installed licenses',c:'SELECT HARDWARE_KEY, PRODUCT_LIMIT, START_DATE, EXPIRATION_DATE FROM M_LICENSES;'},
      {l:'Re-apply old license',c:lic(OLDKEY)},
      {l:'Apply new license',c:lic(NEWKEY)}
    ],
    steps:[
      {id:'st',do:'Check the license status.',hint:'Query M_LICENSE.',need:'q:M_LICENSE',
        ask:{q:'Is memory over the licensed limit the cause?',o:['No: there is no valid license at all, so the system is locked down','Yes: 418 GB is above the limit','Yes: the license expired yesterday'],a:0,x:'VALID = FALSE and LOCKED_DOWN = TRUE with an empty product limit. The system has no license it accepts.'}},
      {id:'why',do:'Compare the installed license with the system.',hint:'Query M_LICENSES and compare HARDWARE_KEY with M_LICENSE.',need:'q:M_LICENSES',
        ask:{q:'Why is the permanent license not valid any more?',o:['It was issued for the old host\'s hardware key','It was deleted during the migration','The SID changed'],a:0,x:'The license is bound to the hardware key. New hardware = new key = the old license no longer matches. Plan a new key before every host move.'}},
      {id:'lic',do:'Apply the new license your colleague downloaded from SAP for the new hardware key.',hint:'Try "Re-apply old license" to see it rejected, then use "Apply new license".',need:'lic'},
      {id:'ver',do:'Verify the lockdown is gone.',hint:'Query M_LICENSE again.',need:'verified'}
    ],
    take:'Licenses are tied to the hardware key in M_LICENSE. After moving hosts, request a new key before go-live. Check VALID and LOCKED_DOWN first; memory over the limit only matters when the license is enforced.'
  };
})();
