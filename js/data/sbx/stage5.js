/* SANDBOX MISSIONS: Stage 5 (system replication, cluster, scale-out & NSE) */

/* shared: one replication row (primary hana01 -> secondary). OPERATION_MODE is not a column of
   M_SERVICE_REPLICATION; it lives in the site-level view M_SYSTEM_REPLICATION (SR Guide SPS08, 11.1/11.2). */
function SBXsr(sec,secSite,mode,op,status,details,last,shipped,replayed){
  return ['hana01',30040,'indexserver',1,'SITE_A',sec,30040,2,secSite,status==='ERROR'?'NO':'YES',mode,status,details,1.84e9,last,shipped,replayed];
}
function SBXsys(secSite,mode,op,status){
  return [1,'SITE_A',2,secSite,mode,status,op,op==='logreplay_readaccess'?'ENABLED':'DISABLED',2];
}

/* ---------- s5_hsr_modes: replication mode vs distance ---------- */
SBX_MISSIONS.s5_hsr_modes={
  t:'Commits got twice as slow after HSR went live',
  brief:'Last weekend PRD (hana01) started replicating to the new DR site hanadr01, 400 km away. Since Monday, ERP users complain that saving documents is twice as slow. You have SQL on the primary and a prdadm shell on hanadr01.',
  conn:'SYSTEMDB@hana01 (primary)',
  prompt:'prdadm@hanadr01:/usr/sap/PRD/HDB00>',
  views:{
    M_SERVICE_REPLICATION:SBXv('M_SERVICE_REPLICATION',[SBXsr('hanadr01','SITE_DR','SYNC','delta_datashipping','ACTIVE','',902114880,902114880,902114880)]),
    M_SYSTEM_REPLICATION:SBXv('M_SYSTEM_REPLICATION',[SBXsys('SITE_DR','SYNC','delta_datashipping','ACTIVE')]),
    M_SERVICE_STATISTICS:{cols:'HOST TEXT, PORT INTEGER, SERVICE_NAME TEXT, REQUESTS_PER_SEC REAL, RESPONSE_TIME REAL',rows:[['hana01',30040,'indexserver',1840,9.6]]}
  },
  init:x=>{x.st.mode='SYNC';},
  tiles:[
    {k:'Commit time',f:x=>({v:x.st.mode==='ASYNC'?'1.1 ms':'9.4 ms',s:'avg, ERP updates',lvl:x.st.mode==='ASYNC'?'ok':'bad'})},
    {k:'Mode / RPO',f:x=>({v:x.st.mode,s:x.st.mode==='ASYNC'?'RPO seconds (lag)':'RPO 0',lvl:'ok'})}
  ],
  sh:[
    {re:/^ping\s+(-c\s*\d+\s+)?hana01$/,ev:'ping',run:()=>({out:'PING hana01 (10.20.1.11) 56(84) bytes of data.\n64 bytes from hana01: icmp_seq=1 ttl=58 time=8.31 ms\n64 bytes from hana01: icmp_seq=2 ttl=58 time=8.27 ms\n64 bytes from hana01: icmp_seq=3 ttl=58 time=8.40 ms\n\n--- hana01 ping statistics ---\nrtt min/avg/max/mdev = 8.270/8.326/8.400/0.054 ms'})},
    {re:/^hdbnsutil\s+-sr_state$/,run:x=>({out:'online: true\n\nmode: '+x.st.mode.toLowerCase()+'\noperation mode: delta_datashipping\nsite id: 2\nsite name: SITE_DR\n\nis source system: false\nis secondary/consumer system: true\nprimary masters: hana01\n\ndone.'})},
    {re:/^hdbnsutil\s+-sr_changemode\s+--mode=(sync|syncmem|async)$/,run:(x,m)=>{
      x.st.mode=m[1].toUpperCase();x.run('UPDATE M_SERVICE_REPLICATION SET REPLICATION_MODE=?',[x.st.mode]);x.run('UPDATE M_SYSTEM_REPLICATION SET REPLICATION_MODE=?',[x.st.mode]);if(x.st.mode==='ASYNC')x.ev('async');
      return {out:'changing replication mode to '+m[1]+' ...\ndone.'+(x.st.mode==='SYNCMEM'?'\n(SYNCMEM still waits for the round trip before each commit; only the disk write on the secondary is skipped.)':'')};}},
    {re:/^(HDBSettings\.sh\s+)?(python\s+)?systemReplicationStatus\.py$/,ev:'status',run:x=>({out:'| Database | Host     | Port  | Service Name | Secondary Host | Replication Mode | Replication Status |\n| -------- | -------- | ----- | ------------ | -------------- | ---------------- | ------------------ |\n| PRD      | hana01   | 30040 | indexserver  | hanadr01       | '+x.st.mode.padEnd(16)+' | ACTIVE             |\n\nstatus system replication site "2": ACTIVE\noverall system replication status: ACTIVE\n\nLocal System Replication State\n~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~\nmode: SECONDARY\noperation mode: delta_datashipping\nsite name: SITE_DR\nprimary masters: hana01'})}
  ],
  snippets:[
    {l:'Replication',c:'SELECT SITE_NAME, SECONDARY_SITE_NAME, REPLICATION_MODE,\n  OPERATION_MODE, REPLICATION_STATUS FROM M_SYSTEM_REPLICATION;'},
    {l:'Round trip',c:'ping -c 3 hana01'},
    {l:'To ASYNC',c:'hdbnsutil -sr_changemode --mode=async'},
    {l:'Status script',c:'HDBSettings.sh systemReplicationStatus.py'},
    {l:'SR state',c:'hdbnsutil -sr_state'}
  ],
  steps:[
    {id:'sr',do:'Read the replication setup.',hint:'M_SYSTEM_REPLICATION: replication mode and operation mode (OPERATION_MODE is not in M_SERVICE_REPLICATION).',need:'q:M_SYSTEM_REPLICATION',
      ask:{q:'With SYNC, when does a commit return to the user?',o:['After the secondary confirms it has written the log to disk','Right after the primary writes its own log','After the secondary replays the change'],a:0,x:'SYNC waits for the remote log write, so every commit pays the network round trip plus the remote disk. That gives RPO 0, at a price.'}},
    {id:'ping',do:'Measure the round trip from DR to the primary.',hint:'ping -c 3 hana01 (from hanadr01)',need:'ping',
      ask:{q:'8.3 ms round trip, 400 km. Which mode fits a DR site this far?',o:['ASYNC: commits stop waiting; you accept a small RPO','SYNCMEM: it avoids the wait','Keep SYNC and buy faster disks'],a:0,x:'SYNC and SYNCMEM are for metro distances, roughly under 1 to 2 ms. Over a WAN, ASYNC is normal, or a 3-tier: SYNC to a nearby site plus ASYNC to far DR.'}},
    {id:'mode',do:'Switch the replication mode to ASYNC (run on the secondary).',hint:'hdbnsutil -sr_changemode --mode=async',need:'async'},
    {id:'stat',do:'Confirm replication is still ACTIVE.',hint:'HDBSettings.sh systemReplicationStatus.py',need:'status',
      ask:{q:'Last DR test, takeover took 25 minutes. Look at the operation mode. Why?',o:['delta_datashipping: the secondary must load and apply deltas at takeover; logreplay keeps it warm','ASYNC is always slow to take over','The network was slow'],a:0,x:'With logreplay the secondary replays log continuously and takes over in minutes. delta_datashipping is the old mode; plan a move to logreplay.'}}
  ],
  take:'Pick the replication mode by distance: SYNC or SYNCMEM within a metro (RPO 0, each commit pays the round trip), ASYNC for far DR (small RPO, no commit penalty). Use operation mode logreplay for fast takeover.'
};

/* ---------- s5_hsr_ops: takeover and re-register ---------- */
(function(){
  const P=h=>'prdadm@'+h+':/usr/sap/PRD/HDB00>';
  const srA=x=>x.st.reg?'online: '+(x.st.aUp?'true':'false')+'\n\nmode: sync\noperation mode: logreplay\nsite id: 1\nsite name: SITE_A\n\nis source system: false\nis secondary/consumer system: true\nprimary masters: hana02\n\ndone.':'online: false\n\nmode: primary\noperation mode: primary\nsite id: 1\nsite name: SITE_A\n\nis source system: true\nis secondary/consumer system: false\n\ndone.';
  SBX_MISSIONS.s5_hsr_ops={
    t:'Datacenter A is dark: take over, then bring A back safely',
    brief:'10:40: Datacenter A lost power. PRD primary hana01 (SITE_A) is unreachable. hana02 (SITE_B) replicates in SYNC with logreplay. There is no cluster software: you do the takeover by hand. You are on hana02 as prdadm.',
    conn:'hana02 (no SQL yet)',
    prompt:P('hana02'),
    views:{
      M_SERVICE_REPLICATION:SBXv('M_SERVICE_REPLICATION',[]),
      M_SYSTEM_REPLICATION:SBXv('M_SYSTEM_REPLICATION',[]),
      M_SERVICES:SBXv('M_SERVICES',[['hana02',30001,'nameserver',4410,'','YES',30013,'MASTER'],['hana02',30040,'indexserver',4688,'','YES',30041,'MASTER']])
    },
    init:x=>{x.st.host='hana02';x.st.to=false;x.st.reg=false;x.st.aUp=false;x.st.aPower=false;x.st.conn='hana02 (secondary, no SQL)';},
    after:x=>{x.st.prompt=P(x.st.host);if(x.has('active')&&x.last.indexOf('M_SERVICE_REPLICATION')>=0)x.ev('verified');},
    tiles:[
      {k:'SITE_A hana01',f:x=>({v:!x.st.aPower?'power off':x.st.aUp?'secondary':x.st.reg?'registered, stopped':'stopped',lvl:x.st.aUp?'ok':x.st.aPower?'warn':'bad'})},
      {k:'SITE_B hana02',f:x=>({v:x.st.to?'PRIMARY':'secondary',s:x.st.to?'serving ERP':'ERP down',lvl:x.st.to?'ok':'bad'})},
      {k:'Protection',f:x=>({v:x.has('active')?'HSR active':'none',s:x.has('active')?'':'PRD runs without DR',lvl:x.has('active')?'ok':'warn'})}
    ],
    cmds:[
      {re:/^[\s\S]+$/,run:x=>{if(!x.st.to)return {err:[null,'hana02 is still the secondary and does not accept SQL. Take over first.']};return null;}}
    ],
    sh:[
      {re:/^ipmitool\s+[\s\S]*hana01-ilo[\s\S]*power\s+status$/,ev:'fence',run:()=>({out:'Chassis Power is off'})},
      {re:/^ssh\s+(\w+)$/,run:(x,m)=>{
        const h=m[1];if(h===x.st.host)return {out:'(Already on '+h+'.)'};
        if(h==='hana01'&&!x.st.aPower)return {out:'ssh: connect to host hana01 port 22: No route to host',bad:true};
        if(h!=='hana01'&&h!=='hana02')return {out:'ssh: Could not resolve hostname '+h,bad:true};
        x.st.host=h;return {out:'Last login: Mon Dec 21 08:02:11 2026'};}},
      {re:/^(exit|logout)$/,run:x=>{if(x.st.host==='hana02')return {out:'(This is your home shell on hana02.)'};x.st.host='hana02';return {out:'Connection to hana01 closed.'};}},
      {re:/^hdbnsutil\s+-sr_state$/,run:x=>{
        if(x.st.host==='hana01') return {out:srA(x)};
        x.ev('sr');
        return {out:'online: true\n\nmode: '+(x.st.to?'primary':'sync')+'\noperation mode: '+(x.st.to?'primary':'logreplay')+'\nsite id: 2\nsite name: SITE_B\n\nis source system: '+x.st.to+'\nis secondary/consumer system: '+!x.st.to+(x.st.to?'\nhas secondaries/consumers attached: '+x.st.reg:'\nprimary masters: hana01\nlast replication status before connection loss: ACTIVE')+'\n\ndone.'};}},
      {re:/^hdbnsutil\s+-sr_takeover$/,run:x=>{
        if(x.st.host!=='hana02') return {out:'Run the takeover on the site that should become primary: hana02.',bad:true};
        if(x.st.to) return {out:'hana02 is already primary.'};
        if(!x.has('fence')) return {out:'Sandbox guard: you have not confirmed that hana01 is really down. If it is only cut off from the network, a takeover makes two primaries (split brain). Check its power first.',bad:true};
        x.st.to=true;x.st.conn='SYSTEMDB@hana02 (new primary)';x.ev('takeover');
        x.later(3000,y=>{y.st.aPower=true;return 'Facilities: power is back in Datacenter A. hana01 has booted; its HANA instance is configured not to autostart.';});
        return {out:'checking local nameserver ...\ndone.\nTakeover to SITE_B finished in 71 s.\n(Now move the application VIP or DNS alias to hana02 so ERP reconnects.)'};}},
      {re:/^hdbnsutil\s+-sr_register\s+([\s\S]+)$/,run:(x,m)=>{
        if(x.st.host!=='hana01') return {out:'Register on the host that should become the secondary: hana01.',bad:true};
        if(x.st.aUp) return {out:'Stop HANA on hana01 before registering it.',bad:true};
        const a=m[1];
        if(!/--remoteHost=hana02/.test(a)) return {out:'--remoteHost must be the new primary, hana02.',bad:true};
        if(!/--name=SITE_A/.test(a)) return {out:'Keep the site name: --name=SITE_A.',bad:true};
        if(!/--remoteInstance=00/.test(a)||!/--replicationMode=\w+/.test(a)||!/--operationMode=\w+/.test(a)) return {out:'Give --remoteInstance=00 --replicationMode=sync --operationMode=logreplay as well.',bad:true};
        x.st.reg=true;x.ev('reg');
        return {out:'adding site ...\nnameserver hana01:30001 not responding.\ncollecting information ...\nupdating local ini files ...\ndone.'};}},
      {re:/^(HDB|sapcontrol\s+-nr\s+00\s+-function)\s+(start|StartSystem)$/i,run:x=>{
        if(x.st.host!=='hana01') return {out:'HANA on hana02 is already running.'};
        if(!x.st.reg){x.ev('split');return {out:'Sandbox guard: stopped you. hana01 still believes it is the PRIMARY. Starting it now gives ERP two primaries with diverging data. Register it as secondary of hana02 first.',bad:true};}
        x.st.aUp=true;x.ev('start');
        x.run('DELETE FROM M_SERVICE_REPLICATION');
        x.run("INSERT INTO M_SERVICE_REPLICATION VALUES ('hana02',30040,'indexserver',2,'SITE_B','hana01',30040,1,'SITE_A','YES','SYNC','SYNCING','initial data transfer: 41%',3.1e8,903114880,0,0)");x.run('DELETE FROM M_SYSTEM_REPLICATION');x.run("INSERT INTO M_SYSTEM_REPLICATION VALUES (2,'SITE_B',1,'SITE_A','SYNC','SYNCING','logreplay','DISABLED',2)");
        x.later(3500,y=>{y.run("UPDATE M_SERVICE_REPLICATION SET REPLICATION_STATUS='ACTIVE', REPLICATION_STATUS_DETAILS='', SHIPPED_LOG_POSITION=903114880, REPLAYED_LOG_POSITION=903114880");y.run("UPDATE M_SYSTEM_REPLICATION SET REPLICATION_STATUS='ACTIVE'");y.ev('active');return 'Replication SITE_B -> SITE_A is ACTIVE again.';});
        return {out:'StartSystem\nOK\n(hana01 starts as secondary and pulls data from hana02.)'};}},
      {re:/^nslookup\s+hana-prd-vip[\s\S]*$/,run:x=>({out:'Name:    hana-prd-vip.corp.local\nAddress: '+(x.st.to?'10.20.2.50 (moved to Site B by the network team)':'10.20.1.50 (Site A)')})}
    ],
    snippets:[
      {l:'SR state',c:'hdbnsutil -sr_state'},
      {l:'Is A really off?',c:'ipmitool -H hana01-ilo chassis power status'},
      {l:'Takeover',c:'hdbnsutil -sr_takeover'},
      {l:'Go to hana01',c:'ssh hana01'},
      {l:'Register A',c:'hdbnsutil -sr_register --remoteHost=hana02 --remoteInstance=00 --replicationMode=sync --operationMode=logreplay --name=SITE_A'},
      {l:'Start HANA',c:'HDB start'},
      {l:'Replication (SQL)',c:'SELECT SITE_NAME, SECONDARY_SITE_NAME, REPLICATION_MODE, REPLICATION_STATUS, REPLICATION_STATUS_DETAILS\nFROM M_SERVICE_REPLICATION;'}
    ],
    steps:[
      {id:'sr',do:'Check hana02\'s replication state.',hint:'hdbnsutil -sr_state',need:'sr',
        ask:{q:'It was ACTIVE in SYNC before the loss. How much committed data can be lost?',o:['None: every commit waited for SITE_B','Up to 15 minutes','Everything since the last backup'],a:0,x:'SYNC with an ACTIVE status means RPO 0. That is the number the CIO wants first.'}},
      {id:'fence',do:'Before taking over, prove hana01 is really down.',hint:'ipmitool -H hana01-ilo chassis power status',need:'fence'},
      {id:'to',do:'Take over on hana02.',hint:'hdbnsutil -sr_takeover',need:'takeover'},
      {id:'reg',do:'Power is back on Site A. Go to hana01 and register it as the new secondary.',hint:'ssh hana01, then hdbnsutil -sr_register --remoteHost=hana02 ... --name=SITE_A',need:'reg',
        ask:{q:'Why not simply start HANA on hana01?',o:['It still thinks it is primary: two primaries means split brain and diverging data','It would be fine, HSR fixes it automatically','It would delete hana02'],a:0,x:'Takeover is one way. The old primary never rejoins on its own; you re-register it, and only then start it.'}},
      {id:'start',do:'Start HANA on hana01.',hint:'HDB start (on hana01)',need:'start'},
      {id:'ver',do:'Wait for the initial sync, then check replication with SQL on the new primary.',hint:'The "Replication (SQL)" snippet until it says ACTIVE.',need:'verified'}
    ],
    take:'Manual takeover: confirm the old primary is really down, hdbnsutil -sr_takeover on the secondary, move the VIP or DNS. Bring the old primary back only by -sr_register to the new primary, then start it, then check ACTIVE.'
  };
})();

/* ---------- s5_hsr_multi: log retention while the secondary is down ---------- */
(function(){
  const segs=[];
  for(let i=0;i<368;i++)segs.push(['hana01',30040,3,0,1000+i,'logsegment_000_'+String(1000+i).padStart(8,'0')+'.dat',i<360?'RetainedFree':i<366?'Free':'Writing',1*SBX_G,i<360?SBX_G:i<366?0:0.4*SBX_G,0,0]);
  for(let i=0;i<80;i++)segs.push(['hana01',30040,3,0,2000+i,'logsegment_000_'+String(2000+i).padStart(8,'0')+'.dat','Free',1*SBX_G,0,0,0]);
  SBX_MISSIONS.s5_hsr_multi={
    t:'DR secondary down for repairs, primary log volume filling',
    brief:'The DR host hanadr01 has been down 6 hours for a motherboard swap and will not return before tomorrow. On primary hana01, /hana/log (512 GB) is at 88% and rising, although log backups succeed. Find out why and stop it safely.',
    conn:'SYSTEMDB@hana01 (primary)',
    views:{
      M_SERVICE_REPLICATION:SBXv('M_SERVICE_REPLICATION',[SBXsr('hanadr01','SITE_DR','ASYNC','logreplay','ERROR','Communication channel closed: Connection refused',982114880,611025410,611025410)]),
      M_SYSTEM_REPLICATION:SBXv('M_SYSTEM_REPLICATION',[SBXsys('SITE_DR','ASYNC','logreplay','ERROR')]),
      M_LOG_SEGMENTS:SBXv('M_LOG_SEGMENTS',segs),
      M_INIFILE_CONTENTS:SBXv('M_INIFILE_CONTENTS',[['global.ini','DEFAULT','','','system_replication','enable_log_retention','auto'],['global.ini','DEFAULT','','','system_replication','logshipping_max_retention_size','1048576']])
    },
    init:x=>{x.st.log=88;},
    tiles:[
      {k:'/hana/log',f:x=>({v:x.st.log+'%',pct:x.st.log,lvl:x.st.log>85?'bad':x.st.log>70?'warn':'ok'})},
      {k:'SITE_DR',f:()=>({v:'ERROR',s:'down 6 h (planned repair)',lvl:'bad'})}
    ],
    sh:[
      {re:/^(HDBSettings\.sh\s+)?(python\s+)?systemReplicationStatus\.py(\s*;\s*echo\s+\$\?)?$/,ev:'rc',run:()=>({out:'| Database | Host   | Port  | Service Name | Secondary Host | Replication Mode | Replication Status | Replication Status Details |\n| PRD      | hana01 | 30040 | indexserver  | hanadr01       | ASYNC            | ERROR              | Communication channel closed |\n\nstatus system replication site "2": ERROR\noverall system replication status: ERROR\n\n11'})},
      {re:/^df(\s+-h)?(\s+\/hana\/log)?$/,run:x=>({out:'Filesystem               Size  Used Avail Use% Mounted on\n/dev/mapper/vg_log-log   512G  '+Math.round(5.12*x.st.log)+'G  '+Math.round(512-5.12*x.st.log)+'G  '+x.st.log+'% /hana/log'})}
    ],
    cmds:[
      {re:/^ALTER\s+SYSTEM\s+ALTER\s+CONFIGURATION/i,run:(x,m)=>{
        const c=SBXcfg(m.input);if(!c) return {err:[257,'sql syntax error: expected ALTER SYSTEM ALTER CONFIGURATION (\'global.ini\', \'SYSTEM\') SET (\'system_replication\', \'key\') = \'value\' WITH RECONFIGURE']};
        const p=c.pairs.find(p=>p.key==='logshipping_max_retention_size');
        if(!p) return {err:[null,'This mission is about [system_replication] logshipping_max_retention_size.']};
        if(!c.reconf) return {msg:'Written but not active: add WITH RECONFIGURE.',info:true};
        const v=+p.val;
        if(v===0) return {err:[null,'Sandbox guard: 0 does not mean "no retention", it removes the cap. Choose a size in MB below the 512 GB file system, for example 300000.']};
        x.run("DELETE FROM M_INIFILE_CONTENTS WHERE KEY='logshipping_max_retention_size' AND LAYER_NAME='SYSTEM'");
        x.run("INSERT INTO M_INIFILE_CONTENTS VALUES ('global.ini','SYSTEM','','','system_replication','logshipping_max_retention_size',?)",[p.val]);
        if(v>=512*1024) return 'Statement executed. The cap is still larger than the 512 GB log volume, so the volume fills before the cap is ever reached.';
        const keep=Math.round(v/1024);const freed=Math.max(0,360-keep);
        x.run("UPDATE M_LOG_SEGMENTS SET STATE='Free', USED_SIZE=0 WHERE STATE='RetainedFree' AND SEGMENT_ID<?",[1000+freed]);
        x.st.log=Math.round(100*(Math.min(360,keep)+1)/512+18);x.ev('cap');
        return 'Statement executed. '+freed+' retained segments released for reuse; '+Math.min(360,keep)+' GB stay retained for the secondary. /hana/log at '+x.st.log+'%.'+(freed>0?' The secondary will now need a full data shipment when it returns, unless it can still resume from what is kept.':'');}}
    ],
    snippets:[
      {l:'Replication',c:'SELECT SECONDARY_HOST, REPLICATION_MODE, REPLICATION_STATUS, REPLICATION_STATUS_DETAILS,\n  ROUND((LAST_LOG_POSITION - SHIPPED_LOG_POSITION)*64/1024/1024/1024, 1) AS SHIP_LAG_GB\nFROM M_SERVICE_REPLICATION;'},
      {l:'Status script',c:'HDBSettings.sh systemReplicationStatus.py; echo $?'},
      {l:'Log segments',c:'SELECT STATE, COUNT(*) AS SEGMENTS, ROUND(SUM(TOTAL_SIZE)/1024/1024/1024, 0) AS GB\nFROM M_LOG_SEGMENTS GROUP BY STATE;'},
      {l:'Retention params',c:"SELECT LAYER_NAME, KEY, VALUE FROM M_INIFILE_CONTENTS\nWHERE SECTION = 'system_replication' AND KEY LIKE '%retention%';"},
      {l:'Cap retention',c:"ALTER SYSTEM ALTER CONFIGURATION ('global.ini','SYSTEM')\n  SET ('system_replication','logshipping_max_retention_size') = '300000'\n  WITH RECONFIGURE;"}
    ],
    steps:[
      {id:'sr',do:'Check the replication state.',hint:'M_SERVICE_REPLICATION',need:'q:M_SERVICE_REPLICATION'},
      {id:'rc',do:'Run the status script the monitoring uses and read its exit code.',hint:'HDBSettings.sh systemReplicationStatus.py; echo $?',need:'rc',
        ask:{q:'Exit code 11 means?',o:['ERROR (15 is ACTIVE, 14 SYNCING, 13 INITIALIZING)','ACTIVE','No replication configured'],a:0,x:'Monitoring and cluster scripts read this return code. 15 is the only healthy value.'}},
      {id:'seg',do:'See what fills the log volume.',hint:'M_LOG_SEGMENTS grouped by STATE.',need:'q:M_LOG_SEGMENTS',
        ask:{q:'360 segments are RetainedFree. Why does HANA keep them?',o:['They are backed up, but kept so the secondary can catch up from log instead of a full data copy','They are waiting for a log backup','They are corrupt'],a:0,x:'With logreplay, HANA retains log the secondary has not received yet. That is good for a short outage and dangerous for a long one.'}},
      {id:'par',do:'Check the retention cap.',hint:'The "Retention params" snippet.',need:'q:M_INIFILE_CONTENTS',
        ask:{q:'The cap is 1048576 MB (1 TB) on a 512 GB file system. What happens next?',o:['The file system fills before the cap is reached and PRD stops writing','HANA frees log at 1 TB, so all is fine','HANA unregisters the secondary'],a:0,x:'The cap must be below the log file system size, or it never kicks in. Alternative for a long outage: unregister the secondary and re-register it later with a full data shipment.'}},
      {id:'cap',do:'Cap retained log at about 300 GB.',hint:"logshipping_max_retention_size = '300000' (MB), WITH RECONFIGURE",need:'cap'}
    ],
    take:'A secondary that is down makes the primary keep log (RetainedFree). Keep logshipping_max_retention_size below the log file system size, watch the systemReplicationStatus.py return code (15 is healthy), and unregister a secondary that stays down for long.'
  };
})();

/* ---------- s5_cluster: restart under Pacemaker ---------- */
(function(){
  const mon=x=>'Cluster Summary:\n  * Stack: corosync\n  * Current DC: hana02 (version 2.1.7) - partition with quorum\n  * 2 nodes configured, 6 resource instances configured\n'+
    (x.st.maint?'\n              *** Resource management is DISABLED ***\n  The cluster will not attempt to start, stop or recover services\n':'')+
    '\nNode List:\n  * Online: [ hana01 hana02 ]\n\nFull List of Resources:\n  * stonith-sbd\t(stonith:external/sbd):\t Started hana02'+(x.st.maint?' (unmanaged)':'')+'\n'+
    '  * Clone Set: cln_SAPHanaTopology_PRD_HDB00 [rsc_SAPHanaTopology_PRD_HDB00]'+(x.st.maint?' (unmanaged)':'')+':\n    * Started: [ hana01 hana02 ]\n'+
    '  * Clone Set: msl_SAPHana_PRD_HDB00 [rsc_SAPHana_PRD_HDB00] (promotable)'+(x.st.maint?' (unmanaged)':'')+':\n    * Masters: [ hana01 ]\n    * Slaves: [ hana02 ]\n'+
    '  * rsc_ip_PRD_HDB00\t(ocf::heartbeat:IPaddr2):\t Started hana01'+(x.st.maint?' (unmanaged)':'');
  const attr=x=>'Global cib-time                 maintenance\n--------------------------------------------\nglobal Mon Dec 21 09:05:10 2026 '+(x.st.maint?'true':'false')+'\n\n'+
    'Sites srHook\n-------------\nSITE_A PRIM\nSITE_B '+(x.st.down?'SFAIL':'SOK')+'\n\n'+
    'Hosts  clone_state lpa_prd_lpt node_state op_mode   remoteHost roles                            score site   srmode sync_state\n'+
    '--------------------------------------------------------------------------------------------------------------------------------\n'+
    'hana01 '+(x.st.down?'UNDEFINED  ':'PROMOTED   ')+'1766308010  online     logreplay hana02     '+(x.st.down?'1:P:master1::worker:         ':'4:P:master1:master:worker:master')+' '+(x.st.down?'-9000':'150  ')+' SITE_A sync   PRIM\n'+
    'hana02 DEMOTED     30          online     logreplay hana01     4:S:master1:master:worker:master 100   SITE_B sync   '+(x.st.down?'SFAIL':'SOK');
  SBX_MISSIONS.s5_cluster={
    t:'Restart HANA for a parameter change, without a failover',
    brief:'PRD runs on a two-node Pacemaker cluster with SAPHanaSR. A static parameter change needs a HANA restart on the primary tonight. Last time a colleague just ran HDB stop and the cluster failed over to the other datacenter. Do it right. You are root on hana01.',
    conn:'hana01 (root)',
    prompt:'hana01:~ #',
    views:{},
    init:x=>{x.st.maint=false;x.st.down=false;},
    tiles:[
      {k:'Cluster',f:x=>({v:x.st.maint?'maintenance':'managing',s:x.st.maint?'will not react':'will react to failures',lvl:x.st.maint?'warn':'ok'})},
      {k:'HANA on hana01',f:x=>({v:x.st.down?'stopped':'running (primary)',lvl:x.st.down?'warn':'ok'})}
    ],
    cmds:[{re:/^[\s\S]+$/,run:()=>({err:[null,'This mission runs in the cluster shell. Tap a snippet.']})}],
    sh:[
      {re:/^crm_mon\s+-\w*1\w*$|^crm\s+status$/,run:x=>{x.ev(x.has('unmaint')?'final':'mon');return {out:mon(x)};}},
      {re:/^SAPHanaSR-showAttr$/i,run:x=>{x.ev(x.has('unmaint')?'final':'attr');return {out:attr(x)};}},
      {re:/^crm\s+configure\s+property\s+maintenance-mode=(true|false)$/,run:(x,m)=>{
        const on=m[1]==='true';
        if(!on&&x.st.down) return {out:'Sandbox guard: HANA is still stopped. If you end maintenance now, the cluster sees a dead primary and fails over. Start HANA first.',bad:true};
        x.st.maint=on;x.ev(on?'maint':'unmaint');return {out:on?'':'(Tip: some runbooks first run crm resource refresh msl_SAPHana_PRD_HDB00 so the cluster re-reads the real state.)'};}},
      {re:/^crm\s+resource\s+(refresh|cleanup)\s+\S+$/,run:()=>({out:'Cleaned up rsc_SAPHana_PRD_HDB00:0 on hana01\nCleaned up rsc_SAPHana_PRD_HDB00:1 on hana02\nWaiting for 2 replies from the controller.. OK'})},
      {re:/^(su\s+-\s+prdadm\s+-c\s+["']?)?(HDB\s+stop|sapcontrol\s+-nr\s+00\s+-function\s+StopSystem)["']?$/,run:x=>{
        if(!x.st.maint) return {out:'Sandbox guard: stopped you. The cluster is managing HANA. A stop now looks like a failure: Pacemaker would promote hana02 and move the VIP, which is exactly what happened last time. Enable maintenance mode first.',bad:true};
        x.st.down=true;x.ev('stop');return {out:'hdbdaemon will wait maximal 300 seconds for NewDB services finishing.\nStopping instance using: /usr/sap/PRD/SYS/exe/hdb/sapcontrol -prot NI_HTTP -nr 00 -function Stop 400\n\nOK\nhdbdaemon is stopped.'};}},
      {re:/^(su\s+-\s+prdadm\s+-c\s+["']?)?(HDB\s+start|sapcontrol\s+-nr\s+00\s+-function\s+StartSystem)["']?$/,run:x=>{
        if(!x.st.down) return {out:'HANA is already running.'};
        x.st.down=false;x.ev('start');return {out:'StartService\nImpromptu CCC initialization by \'rscpCInit\'.\nOK\nStarting instance ... OK\n(Replication to hana02 resumes; check sync before ending maintenance.)'};}}
    ],
    snippets:[
      {l:'Cluster status',c:'crm_mon -rfn1'},
      {l:'SAPHanaSR attributes',c:'SAPHanaSR-showAttr'},
      {l:'Maintenance on',c:'crm configure property maintenance-mode=true'},
      {l:'Stop HANA',c:'su - prdadm -c "HDB stop"'},
      {l:'Start HANA',c:'su - prdadm -c "HDB start"'},
      {l:'Refresh resource',c:'crm resource refresh msl_SAPHana_PRD_HDB00'},
      {l:'Maintenance off',c:'crm configure property maintenance-mode=false'}
    ],
    steps:[
      {id:'mon',do:'See what the cluster manages and where the primary runs.',hint:'crm_mon -rfn1',need:'mon'},
      {id:'attr',do:'Check the SAPHanaSR view of replication.',hint:'SAPHanaSR-showAttr',need:'attr',
        ask:{q:'sync_state SOK on hana02 means what to the cluster?',o:['The secondary is in sync, so an automatic takeover is allowed','The secondary is stopped','Maintenance is on'],a:0,x:'SOK lets the cluster take over without data loss. With SFAIL it refuses an automatic takeover, so you never lose data silently.'}},
      {id:'maint',do:'Tell the cluster to keep its hands off.',hint:'crm configure property maintenance-mode=true',need:'maint'},
      {id:'stop',do:'Restart HANA on hana01: stop it.',hint:'su - prdadm -c "HDB stop"',need:'stop'},
      {id:'start',do:'Parameter changed. Start HANA again.',hint:'su - prdadm -c "HDB start"',need:'start'},
      {id:'off',do:'Hand control back to the cluster.',hint:'crm configure property maintenance-mode=false',need:'unmaint'},
      {id:'chk',do:'Confirm the cluster sees PRIM and SOK again.',hint:'crm_mon -rfn1 or SAPHanaSR-showAttr',need:'final',
        ask:{q:'HSR alone, without a cluster: who triggers a takeover?',o:['A person, with hdbnsutil -sr_takeover','HANA does it automatically','The secondary decides by itself'],a:0,x:'HSR replicates but never fails over by itself. Automatic takeover needs a cluster manager with working fencing (STONITH).'}}
    ],
    take:'In a Pacemaker cluster, every planned stop starts with maintenance mode. Stop, change, start, check sync, then end maintenance. SOK allows automatic takeover, SFAIL blocks it, and fencing prevents split brain.'
  };
})();

/* ---------- s5_scale_nse: scale-out balance and NSE ---------- */
(function(){
  const G=SBX_G, ct=(h,t,p,gb)=>[h,30040,'SALES',t,p,gb*1.1e6,gb*1.1e6,0,gb*G,gb*G,0,gb*G,'TRUE',SBXT(300),'COLUMN'];
  SBX_MISSIONS.s5_scale_nse={
    t:'One scale-out node keeps running out of memory',
    brief:'PRD runs as a 4-host scale-out system for BW. hana03 hits out-of-memory every night while the other workers sit near 40%. Balance the landscape and check the warm-data cache while you are at it.',
    conn:'PRD tenant (SYSTEM), master hana01',
    views:{
      M_LANDSCAPE_HOST_CONFIGURATION:{cols:'HOST TEXT, HOST_ACTIVE TEXT, HOST_STATUS TEXT, NAMESERVER_CONFIG_ROLE TEXT, NAMESERVER_ACTUAL_ROLE TEXT, INDEXSERVER_CONFIG_ROLE TEXT, INDEXSERVER_ACTUAL_ROLE TEXT',rows:[
        ['hana01','YES','OK','MASTER 1','MASTER','WORKER','MASTER'],['hana02','YES','OK','MASTER 2','SLAVE','WORKER','SLAVE'],['hana03','YES','OK','MASTER 3','SLAVE','WORKER','SLAVE'],['hana04','YES','IGNORE','SLAVE','SLAVE','STANDBY','STANDBY']]},
      M_CS_TABLES:SBXv('M_CS_TABLES',[ct('hana01','CUSTOMER_DIM',0,40),ct('hana01','SALES_ITEM',0,180),ct('hana02','PRODUCT_DIM',0,30),ct('hana02','INVOICE',0,190),ct('hana03','ORDER_HIST',0,420),ct('hana03','DELIVERY',0,60)]),
      M_BUFFER_CACHE_STATISTICS:{cols:'HOST TEXT, PORT INTEGER, CACHE_NAME TEXT, MAX_SIZE REAL, USED_SIZE REAL, HIT_RATIO REAL',rows:[['hana01',30040,'CS',51.2*G,51.2*G,61.8],['hana02',30040,'CS',51.2*G,51.2*G,63.4],['hana03',30040,'CS',51.2*G,51.2*G,60.9]]}
    },
    tiles:[
      {k:'Max per host',f:x=>{const r=x.q('SELECT HOST, SUM(MEMORY_SIZE_IN_TOTAL) FROM M_CS_TABLES GROUP BY HOST ORDER BY 2 DESC')[0];const gb=r[1]/G;return {v:r[0]+' '+gb.toFixed(0)+' GB',pct:Math.min(100,gb/5.12),lvl:gb>400?'bad':gb>300?'warn':'ok'};}},
      {k:'NSE hit ratio',f:x=>{const h=x.one('SELECT MIN(HIT_RATIO) FROM M_BUFFER_CACHE_STATISTICS');return {v:h.toFixed(0)+'%',lvl:h<90?'bad':'ok'};}}
    ],
    cmds:[
      {re:/^ALTER\s+TABLE\s+"?SALES"?\."?ORDER_HIST"?\s+PARTITION\s+BY\s+HASH\s*\(\s*"?(\w+)"?\s*\)\s+PARTITIONS\s+(\d+)$/i,run:(x,m)=>{
        const n=+m[2];if(n<2||n>12) return {err:[null,'Use 2 to 12 partitions here (3 matches the 3 workers).']};
        if(x.one("SELECT COUNT(*) FROM M_CS_TABLES WHERE TABLE_NAME='ORDER_HIST'")>1) return {err:[null,'ORDER_HIST is already partitioned.']};
        x.run("DELETE FROM M_CS_TABLES WHERE TABLE_NAME='ORDER_HIST'");
        for(let i=1;i<=n;i++)x.run('INSERT INTO M_CS_TABLES VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',ct('hana03','ORDER_HIST',i,420/n));
        x.ev('part');return 'Statement executed. ORDER_HIST now has '+n+' hash partitions on '+m[1].toUpperCase()+', all still on hana03. Move some to other workers.';}},
      {re:/^ALTER\s+TABLE\s+"?SALES"?\."?ORDER_HIST"?\s+MOVE\s+PARTITION\s+(\d+)\s+TO\s+'(\w+):(\d+)'(\s+ONLINE)?$/i,run:(x,m)=>{
        const p=+m[1],h=m[2];
        if(!x.one("SELECT COUNT(*) FROM M_CS_TABLES WHERE TABLE_NAME='ORDER_HIST' AND PART_ID=?",[p])) return {err:[null,'partition '+p+' does not exist (partition the table first)']};
        if(h==='hana04') return {err:[null,'hana04 is the STANDBY host: it holds no data until a worker fails.']};
        if(['hana01','hana02','hana03'].indexOf(h)<0||m[3]!=='30040') return {err:[null,"unknown target '"+h+':'+m[3]+"'. Use a worker indexserver, e.g. 'hana01:30040'."]};
        x.run("UPDATE M_CS_TABLES SET HOST=? WHERE TABLE_NAME='ORDER_HIST' AND PART_ID=?",[h,p]);
        const mx=x.one('SELECT MAX(s) FROM (SELECT SUM(MEMORY_SIZE_IN_TOTAL) AS s FROM M_CS_TABLES GROUP BY HOST)')/G;
        if(mx<=360)x.ev('bal');
        return 'Statement executed. Partition '+p+' moved to '+h+'. Busiest host now holds '+mx.toFixed(0)+' GB.';}},
      {re:/^ALTER\s+SYSTEM\s+ALTER\s+CONFIGURATION/i,run:(x,m)=>{
        const c=SBXcfg(m.input);const p=c&&c.pairs.find(p=>p.sec==='buffer_cache_cs'&&(p.key==='max_size'||p.key==='max_size_rel'));
        if(!p) return {err:[null,"Set [buffer_cache_cs] max_size (MB) in global.ini, e.g. SET ('buffer_cache_cs','max_size') = '102400'"]};
        if(!c.reconf) return {msg:'Written but not active: add WITH RECONFIGURE.',info:true};
        const mb=p.key==='max_size'?+p.val:512*1024*(+p.val)/100;
        if(mb<=52429) return 'Statement executed, but that is not larger than today\'s 50 GB.';
        x.run('UPDATE M_BUFFER_CACHE_STATISTICS SET MAX_SIZE=?, HIT_RATIO=?',[mb*1048576,mb>=90000?97.2:88.5]);
        if(mb>=90000)x.ev('cache');
        return 'Statement executed. NSE buffer cache '+(mb/1024).toFixed(0)+' GB per host. Hit ratio after the next batch: '+(mb>=90000?'97%':'88%, still low')+'.';}}
    ],
    snippets:[
      {l:'Landscape',c:'SELECT HOST, HOST_ACTIVE, HOST_STATUS, NAMESERVER_ACTUAL_ROLE, INDEXSERVER_CONFIG_ROLE, INDEXSERVER_ACTUAL_ROLE\nFROM M_LANDSCAPE_HOST_CONFIGURATION;'},
      {l:'Memory by host',c:'SELECT HOST, COUNT(*) AS TABLE_PARTS, ROUND(SUM(MEMORY_SIZE_IN_TOTAL)/1024/1024/1024, 1) AS MEM_GB\nFROM M_CS_TABLES GROUP BY HOST ORDER BY MEM_GB DESC;'},
      {l:'Top tables',c:'SELECT HOST, TABLE_NAME, PART_ID, ROUND(MEMORY_SIZE_IN_TOTAL/1024/1024/1024, 0) AS MEM_GB\nFROM M_CS_TABLES ORDER BY MEMORY_SIZE_IN_TOTAL DESC;'},
      {l:'Partition',c:'ALTER TABLE "SALES"."ORDER_HIST" PARTITION BY HASH (ORDER_ID) PARTITIONS 3;'},
      {l:'Move partition',c:"ALTER TABLE \"SALES\".\"ORDER_HIST\" MOVE PARTITION 1 TO 'hana01:30040' ONLINE;"},
      {l:'NSE cache',c:'SELECT HOST, ROUND(MAX_SIZE/1024/1024/1024, 1) AS MAX_GB, ROUND(USED_SIZE/1024/1024/1024, 1) AS USED_GB, HIT_RATIO\nFROM M_BUFFER_CACHE_STATISTICS;'},
      {l:'Grow cache',c:"ALTER SYSTEM ALTER CONFIGURATION ('global.ini','SYSTEM')\n  SET ('buffer_cache_cs','max_size') = '102400'\n  WITH RECONFIGURE;"}
    ],
    steps:[
      {id:'land',do:'Map the landscape roles.',hint:'M_LANDSCAPE_HOST_CONFIGURATION',need:'q:M_LANDSCAPE_HOST_CONFIGURATION',
        ask:{q:'hana04 is STANDBY. What does it protect against?',o:['One worker host failing: it takes over that host\'s volumes','A datacenter loss','Storage corruption'],a:0,x:'Host auto-failover covers a single server. Site loss and storage faults need HSR and backups.'}},
      {id:'host',do:'Compare memory per host.',hint:'M_CS_TABLES grouped by HOST.',need:'q:M_CS_TABLES',
        ask:{q:'hana03 holds 480 GB. Why?',o:['ORDER_HIST (420 GB) is one unpartitioned table, and a table partition lives on one host','hana03 has less RAM','The standby copies data to hana03'],a:0,x:'Each table or partition sits on exactly one host. One huge unpartitioned table pins all its memory to one node.'}},
      {id:'part',do:'Split ORDER_HIST into 3 hash partitions.',hint:'ALTER TABLE "SALES"."ORDER_HIST" PARTITION BY HASH (ORDER_ID) PARTITIONS 3;',need:'part'},
      {id:'bal',do:'Spread the partitions so no host holds more than about 360 GB.',hint:"MOVE PARTITION 1 TO 'hana01:30040', MOVE PARTITION 2 TO 'hana02:30040' (ONLINE)",need:'bal'},
      {id:'nse',do:'Check the NSE buffer cache.',hint:'M_BUFFER_CACHE_STATISTICS',need:'q:M_BUFFER_CACHE_STATISTICS',
        ask:{q:'Cache full and hit ratio about 62%. What is happening?',o:['The cache is too small for the warm data, so pages are read from disk again and again','NSE is switched off','The hit ratio is fine'],a:0,x:'The default is 10% of the allocation limit. A starting ratio is about 1 GB of cache for 8 GB of warm data; size from the hit ratio.'}},
      {id:'grow',do:'Double the cache to 100 GB per host.',hint:"[buffer_cache_cs] max_size = '102400' (MB), WITH RECONFIGURE",need:'cache'}
    ],
    take:'In scale-out, a table partition lives on one host: partition big tables and spread them across workers. Standby covers one host failure, not DR. For NSE, watch the buffer cache hit ratio and size the cache to the warm data.'
  };
})();
