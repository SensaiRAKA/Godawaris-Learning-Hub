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
