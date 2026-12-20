/* PRACTICE MAP: which hands-on exercise fits each topic.
   labs = VISUAL_LABS ids, cli = CONSOLE ids, inc = INCIDENTS ids, sbx = true when a sandbox mission exists (SBX_MISSIONS). */
const PRACTICE={
  s1_arch:{labs:[],cli:['c_s1_6'],inc:[]},
  s1_proc:{labs:[],cli:['c_s1_2'],inc:['inc_s1_3']},
  s1_mdc:{labs:[],cli:['c_s1_3','c_s1_4','c_s1_5'],inc:['inc_s1_1']},
  s1_tools:{labs:[],cli:['c_s1_1','c_s1_2'],inc:['inc_s1_3']},
  s1_lic:{labs:[],cli:[],inc:['inc_s1_2']},
  s2_persist:{labs:['lab_log','lab_sp'],cli:[],inc:['inc_s2_1']},
  s2_savepoint:{labs:['lab_sp'],cli:['c_s2_1'],inc:['inc_s2_1']},
  s2_merge:{labs:['lab_merge'],cli:['c_s2_2','c_s2_3'],inc:['inc_s2_2']},
  s2_mvcc:{labs:['lab_mvcc'],cli:['c_s2_4','c_s2_5'],inc:['inc_s2_3']},
  s2_load_part:{labs:['lab_merge'],cli:['c_s2_6'],inc:['inc_s3_2']},
  s3_mem:{labs:['lab_merge'],cli:['c_s3_1','c_s3_2'],inc:['inc_s3_1']},
  s3_oom:{labs:['lab_merge'],cli:[],inc:['inc_s3_1','inc_s3_2']},
  s3_cpu_wlm:{labs:[],cli:['c_s3_3','c_s3_4'],inc:[]},
  s3_disk_rs:{labs:[],cli:['c_s3_6'],inc:['inc_s3_3']},
  s3_linux:{labs:[],cli:['c_s3_5'],inc:[]},
  s4_types:{labs:[],cli:['c_s4_1'],inc:[]},
  s4_cat_log:{labs:['lab_log'],cli:['c_s4_2'],inc:['inc_s4_1']},
  s4_rec_seq:{labs:[],cli:['c_s4_6'],inc:['inc_s4_2']},
  s4_diag_lost:{labs:[],cli:['c_s4_3','c_s4_4','c_s4_5'],inc:['inc_s4_3']},
  s4_copy:{labs:[],cli:[],inc:[]},
  s5_hsr_modes:{labs:['lab_hsr'],cli:['c_s5_1'],inc:[]},
  s5_hsr_ops:{labs:['lab_hsr'],cli:['c_s5_3','c_s5_4','c_s5_6'],inc:['inc_s5_1']},
  s5_hsr_multi:{labs:['lab_log'],cli:['c_s5_2'],inc:['inc_s5_3']},
  s5_cluster:{labs:['lab_hsr'],cli:[],inc:['inc_s5_2']},
  s5_scale_nse:{labs:[],cli:['c_s5_5'],inc:[]},
  s6_rbac:{labs:[],cli:['c_s6_1'],inc:[]},
  s6_auth:{labs:[],cli:['c_s6_2','c_s6_3','c_s6_6'],inc:['inc_s6_1']},
  s6_audit_enc:{labs:[],cli:['c_s6_5'],inc:['inc_s6_2']},
  s6_config:{labs:[],cli:['c_s6_4'],inc:['inc_s6_3']},
  s6_lifecycle:{labs:[],cli:[],inc:[]},
  s7_alerts:{labs:[],cli:['c_s7_1'],inc:[]},
  s7_sql_perf:{labs:[],cli:['c_s7_2'],inc:[]},
  s7_thr_abap:{labs:['lab_mvcc'],cli:['c_s7_3'],inc:['inc_s7_2']},
  s7_traces_sap:{labs:[],cli:['c_s7_4'],inc:['inc_s7_1']},
  s7_consist:{labs:[],cli:['c_s7_5','c_s7_6'],inc:['inc_s7_3']},
  s8_cloud_delta:{labs:[],cli:['c_s8_1','c_s8_2','c_s8_6'],inc:[]},
  s8_cloud_ops:{labs:[],cli:['c_s8_3'],inc:['inc_s8_1']},
  s8_mig_cost:{labs:[],cli:[],inc:[]},
  s8_exp1:{labs:[],cli:['c_s8_4'],inc:['inc_s8_2']},
  s8_exp2:{labs:[],cli:['c_s8_5'],inc:['inc_s8_3']}
};

/* ---------- SANDBOX MISSION LIBRARY ----------
   Missions live in js/data/sbx/stageN.js and add themselves to SBX_MISSIONS[topicId].
   Mission shape: {t, brief, conn?, prompt?, views:{NAME:{cols,rows}}, tiles?:[{k,f(x)}],
   cmds?:[{re, run(x,match), ev?}] (SQL admin statements), sh?:[{re, run(x,match), ev?}] (Linux shell),
   init?(x), after?(x), snippets:[{l,c}], steps:[{id, do, hint, need:'q:VIEW'|'event', ask?:{q,o,a,x}}], take}
   x = {q(sql,params), one(sql,params), run(sql,params), ev(name), has(name), st (mission state), last (views of last SELECT), err(code,msg), now(), later(ms,fn)}
   Scenario clock: Monday 2026-12-21 09:05 on host hana01, system PRD, instance 00. */
const SBX_MISSIONS={};
const SBX_G=1073741824;
function SBXT(minsAgo){
  const d=new Date(Date.UTC(2026,11,21,9,5,0)-minsAgo*60000);
  const p=n=>String(n).padStart(2,'0');
  return d.getUTCFullYear()+'-'+p(d.getUTCMonth()+1)+'-'+p(d.getUTCDate())+' '+p(d.getUTCHours())+':'+p(d.getUTCMinutes())+':'+p(d.getUTCSeconds())+'.'+String(100+Math.abs(minsAgo*37)%900).slice(0,3);
}
/* sapcontrol-style timestamp: "21.12.2026 09:05:00" */
function SBXD(minsAgo){const t=SBXT(minsAgo);return t.slice(8,10)+'.'+t.slice(5,7)+'.'+t.slice(0,4)+' '+t.slice(11,19);}
/* common column lists (only real HANA column names) */
const SBXV={
  M_DATABASE:'SYSTEM_ID TEXT, DATABASE_NAME TEXT, HOST TEXT, START_TIME TEXT, VERSION TEXT, USAGE TEXT',
  M_DATABASES:'DATABASE_NAME TEXT, DESCRIPTION TEXT, ACTIVE_STATUS TEXT, ACTIVE_STATUS_DETAILS TEXT, OS_USER TEXT, OS_GROUP TEXT, RESTART_MODE TEXT',
  M_SERVICES:'HOST TEXT, PORT INTEGER, SERVICE_NAME TEXT, PROCESS_ID INTEGER, DETAIL TEXT, ACTIVE_STATUS TEXT, SQL_PORT INTEGER, COORDINATOR_TYPE TEXT',
  M_CS_TABLES:'HOST TEXT, PORT INTEGER, SCHEMA_NAME TEXT, TABLE_NAME TEXT, PART_ID INTEGER, RECORD_COUNT REAL, RAW_RECORD_COUNT_IN_MAIN REAL, RAW_RECORD_COUNT_IN_DELTA REAL, MEMORY_SIZE_IN_TOTAL REAL, MEMORY_SIZE_IN_MAIN REAL, MEMORY_SIZE_IN_DELTA REAL, ESTIMATED_MAX_MEMORY_SIZE_IN_TOTAL REAL, LOADED TEXT, LAST_MERGE_TIME TEXT, LOAD_UNIT TEXT',
  TABLES:'SCHEMA_NAME TEXT, TABLE_NAME TEXT, TABLE_TYPE TEXT, IS_COLUMN_TABLE TEXT, AUTO_MERGE_ON TEXT, IS_PARTITIONED TEXT, PRELOAD TEXT, LOAD_UNIT TEXT, RECORD_COUNT REAL',
  M_SERVICE_MEMORY:'HOST TEXT, PORT INTEGER, SERVICE_NAME TEXT, TOTAL_MEMORY_USED_SIZE REAL, EFFECTIVE_ALLOCATION_LIMIT REAL, ALLOCATION_LIMIT REAL, HEAP_MEMORY_USED_SIZE REAL, SHARED_MEMORY_USED_SIZE REAL',
  M_INIFILE_CONTENTS:'FILE_NAME TEXT, LAYER_NAME TEXT, TENANT_NAME TEXT, HOST TEXT, SECTION TEXT, KEY TEXT, VALUE TEXT',
  M_INIFILE_CONTENT_HISTORY:'TIME TEXT, FILE_NAME TEXT, LAYER_NAME TEXT, TENANT_NAME TEXT, HOST TEXT, SECTION TEXT, KEY TEXT, VALUE TEXT, PREV_VALUE TEXT, USER_NAME TEXT, COMMENTS TEXT',
  M_CONNECTIONS:'HOST TEXT, PORT INTEGER, CONNECTION_ID INTEGER, CONNECTION_STATUS TEXT, USER_NAME TEXT, CLIENT_HOST TEXT, CLIENT_IP TEXT, START_TIME TEXT, IDLE_TIME REAL, TRANSACTION_ID INTEGER, CURRENT_STATEMENT_ID TEXT, CURRENT_SCHEMA_NAME TEXT',
  M_SERVICE_THREADS:'HOST TEXT, PORT INTEGER, SERVICE_NAME TEXT, THREAD_ID INTEGER, THREAD_TYPE TEXT, THREAD_METHOD TEXT, THREAD_DETAIL TEXT, THREAD_STATE TEXT, DURATION REAL, CALLER TEXT, CALLING TEXT, CONNECTION_ID INTEGER, USER_NAME TEXT, APPLICATION_USER_NAME TEXT, LOCK_WAIT_NAME TEXT, STATEMENT_HASH TEXT',
  M_BACKUP_CATALOG:'ENTRY_ID INTEGER, ENTRY_TYPE_NAME TEXT, BACKUP_ID INTEGER, SYS_START_TIME TEXT, SYS_END_TIME TEXT, STATE_NAME TEXT, COMMENT TEXT, MESSAGE TEXT, SYSTEM_ID TEXT',
  M_BACKUP_CATALOG_FILES:'ENTRY_ID INTEGER, BACKUP_ID INTEGER, SOURCE_TYPE_NAME TEXT, SERVICE_TYPE_NAME TEXT, HOST TEXT, DESTINATION_TYPE_NAME TEXT, DESTINATION_PATH TEXT, BACKUP_SIZE REAL, REDO_LOG_POSITION REAL',
  M_SERVICE_REPLICATION:'HOST TEXT, PORT INTEGER, SERVICE_NAME TEXT, SITE_ID INTEGER, SITE_NAME TEXT, SECONDARY_HOST TEXT, SECONDARY_PORT INTEGER, SECONDARY_SITE_ID INTEGER, SECONDARY_SITE_NAME TEXT, SECONDARY_ACTIVE_STATUS TEXT, REPLICATION_MODE TEXT, REPLICATION_STATUS TEXT, REPLICATION_STATUS_DETAILS TEXT, SHIPPED_LOG_BUFFERS_COUNT REAL, LAST_LOG_POSITION REAL, SHIPPED_LOG_POSITION REAL, REPLAYED_LOG_POSITION REAL',
  M_SYSTEM_REPLICATION:'SITE_ID INTEGER, SITE_NAME TEXT, SECONDARY_SITE_ID INTEGER, SECONDARY_SITE_NAME TEXT, REPLICATION_MODE TEXT, REPLICATION_STATUS TEXT, OPERATION_MODE TEXT, SECONDARY_READ_ACCESS_STATUS TEXT, TIER INTEGER',
  M_LOG_SEGMENTS:'HOST TEXT, PORT INTEGER, VOLUME_ID INTEGER, PARTITION_ID INTEGER, SEGMENT_ID INTEGER, FILE_NAME TEXT, STATE TEXT, TOTAL_SIZE REAL, USED_SIZE REAL, MIN_POSITION REAL, MAX_POSITION REAL',
  M_VOLUME_FILES:'HOST TEXT, PORT INTEGER, VOLUME_ID INTEGER, FILE_TYPE TEXT, FILE_NAME TEXT, USED_SIZE REAL, TOTAL_SIZE REAL',
  M_DISKS:'HOST TEXT, PATH TEXT, USAGE_TYPE TEXT, TOTAL_SIZE REAL, USED_SIZE REAL, FILESYSTEM_TYPE TEXT',
  USERS:'USER_NAME TEXT, USER_DEACTIVATED TEXT, DEACTIVATION_TIME TEXT, INVALID_CONNECT_ATTEMPTS INTEGER, LAST_SUCCESSFUL_CONNECT TEXT, LAST_INVALID_CONNECT_ATTEMPT TEXT, PASSWORD_CHANGE_NEEDED TEXT, IS_PASSWORD_LIFETIME_CHECK_ENABLED TEXT, USER_MODE TEXT, CREATOR TEXT, CREATE_TIME TEXT'
};
function SBXv(name,rows,extra){return {cols:SBXV[name]+(extra?', '+extra:''),rows:rows||[]};}
/* parse ALTER SYSTEM ALTER CONFIGURATION ('file','LAYER'[,'DB']) SET|UNSET ('sec','key')[='v'], ... [WITH RECONFIGURE] */
function SBXcfg(s){
  const m=s.match(/^ALTER\s+SYSTEM\s+ALTER\s+CONFIGURATION\s*\(\s*'([^']+)'\s*,\s*'([^']+)'(?:\s*,\s*'([^']+)')?\s*\)\s*(SET|UNSET)\s*([\s\S]*?)(\s+WITH\s+RECONFIGURE)?$/i);
  if(!m) return null;
  const pairs=[];const re=/\(\s*'([^']+)'\s*,\s*'([^']+)'\s*\)(?:\s*=\s*'([^']*)')?/g;let p;
  while((p=re.exec(m[5]))) pairs.push({sec:p[1].toLowerCase(),key:p[2].toLowerCase(),val:p[3]});
  return {file:m[1].toLowerCase(),layer:m[2].toUpperCase(),db:m[3]?m[3].toUpperCase():null,unset:m[4].toUpperCase()==='UNSET',pairs,reconf:!!m[6]};
}
