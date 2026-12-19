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
  s2_merge:{labs:['lab_merge'],cli:['c_s2_2','c_s2_3'],inc:['inc_s2_2'],sbx:true},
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

/* SANDBOX MISSIONS: a simulated tenant PRD on hana01. Sizes in GB (converted to bytes when seeded).
   Numbers are illustrative and consistent with Visual Lab 1 (480 GB limit, 418 GB used, 95 GB main + 26 GB delta). */
const SBX_MISSIONS={
  s2_merge:{
    t:'Monday 9 AM: two tables with runaway delta stores',
    brief:'Users say finance reports got slow over the weekend. You are connected to tenant PRD as your admin user. Investigate with real SQL, fix what you can, and prove it worked.',
    world:'merge',
    snippets:[
      {l:'Biggest deltas',c:'SELECT TOP 10 SCHEMA_NAME, TABLE_NAME, RAW_RECORD_COUNT_IN_DELTA,\n  ROUND(MEMORY_SIZE_IN_MAIN/1024/1024/1024, 1) AS MAIN_GB,\n  ROUND(MEMORY_SIZE_IN_DELTA/1024/1024/1024, 1) AS DELTA_GB\nFROM M_CS_TABLES\nORDER BY MEMORY_SIZE_IN_DELTA DESC;'},
      {l:'Merge history',c:'SELECT TOP 20 START_TIME, TABLE_NAME, MOTIVATION, SUCCESS, ERROR_DESCRIPTION\nFROM M_DELTA_MERGE_STATISTICS\nORDER BY START_TIME DESC;'},
      {l:'Auto merge on?',c:'SELECT SCHEMA_NAME, TABLE_NAME, AUTO_MERGE_ON\nFROM TABLES\nWHERE IS_COLUMN_TABLE = \'TRUE\';'},
      {l:'Memory headroom',c:'SELECT SERVICE_NAME,\n  ROUND(TOTAL_MEMORY_USED_SIZE/1024/1024/1024, 1) AS USED_GB,\n  ROUND(EFFECTIVE_ALLOCATION_LIMIT/1024/1024/1024, 1) AS LIMIT_GB\nFROM M_SERVICE_MEMORY;'},
      {l:'mergedog config',c:'SELECT FILE_NAME, LAYER_NAME, SECTION, KEY, VALUE\nFROM M_INIFILE_CONTENTS\nWHERE SECTION = \'mergedog\';'}
    ],
    steps:[
      {id:'find',do:'Find the column table with the biggest delta store.',hint:'Query M_CS_TABLES and sort by MEMORY_SIZE_IN_DELTA descending. The "Biggest deltas" snippet does it.',
        need:'q:M_CS_TABLES',ask:{q:'Which table has the biggest delta store?',o:['BILLING.INVOICE_LINES','APP_SCHEMA.SALES_FACT','SAPHANADB.ACDOCA'],a:0,
        x:'INVOICE_LINES carries about 26 GB of unmerged delta. Reads must scan the delta row by row, which is why reports slowed.'}},
      {id:'why1',do:'Find out why INVOICE_LINES is not merging on its own.',hint:'M_DELTA_MERGE_STATISTICS keeps every merge attempt with SUCCESS and ERROR_DESCRIPTION.',
        need:'q:M_DELTA_MERGE_STATISTICS',ask:{q:'Why do the automatic merges of INVOICE_LINES fail?',o:['Not enough free memory to build the new main','Auto merge is switched off for the table','The table hit the 2 billion row limit'],a:0,
        x:'A merge builds a new main store while the old one is still in memory. For a 95 GB main that needs roughly another 95 GB of headroom, and PRD only has about 62 GB free.'}},
      {id:'why2',do:'SALES_FACT also has a big delta, but no failed merges. Find out why.',hint:'Check the AUTO_MERGE_ON column in the TABLES catalog view.',
        need:'q:TABLES',ask:{q:'Why is SALES_FACT not being merged?',o:['Auto merge was switched off for it','Its merges fail for lack of memory','mergedog is inactive for the whole system'],a:0,
        x:'Someone switched auto merge off for an ETL load and never switched it back on. mergedog skips tables with AUTO_MERGE_ON = FALSE. M_INIFILE_CONTENTS shows mergedog itself is still active.'}},
      {id:'fix2',do:'Switch auto merge back on for APP_SCHEMA.SALES_FACT and watch mergedog pick it up.',hint:'ALTER TABLE "APP_SCHEMA"."SALES_FACT" ENABLE AUTOMERGE;  then re-run the merge history query after a few seconds.',
        need:'st:salesMerged'},
      {id:'try1',do:'Check memory headroom, then try a hard merge of BILLING.INVOICE_LINES anyway.',hint:'MERGE DELTA OF "BILLING"."INVOICE_LINES";  Expect it to fail: that is the lesson.',
        need:'st:invoiceFailedHard'},
      {id:'fix1',do:'Free headroom safely and merge INVOICE_LINES for real.',hint:'The ETL team confirmed the two ETL_STAGE history tables are cold. UNLOAD them (they reload from disk on next access, no data is lost), check M_SERVICE_MEMORY, then run the merge again.',
        need:'st:invoiceMerged'}
    ],
    take:'Big delta = slow reads. Check M_DELTA_MERGE_STATISTICS for the reason before acting: memory (free headroom, or partition so each merge is smaller) or auto merge off (switch it back on). Never fire hard merges on giant tables without checking headroom first.'
  }
};
