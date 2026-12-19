# Verify-flag audit log

Items in `index.html` topics carry `"v":1` until a technical claim is checked
against a source. `node qa_check.js index.html` reports the remaining count.

Rule: a flag is cleared only when an SAP document shows the same syntax,
column or value. Third-party vendor docs (SUSE, Red Hat, AWS) count for
things SAP does not document, such as Pacemaker commands. Items checked only
from memory keep the flag.

Sources used (downloaded from help.sap.com, 2026-12-19):

- SQL Reference Guide, HANA 2.0 SPS 08 (statements) and SPS 05 (includes System Views Reference)
- Administration Guide, HANA 2.0 SPS 07
- System Replication Guide, HANA 2.0 SPS 07
- Pass 2 added: Security Guide, Server Installation Guide, Troubleshooting and Performance Analysis Guide, Administration and SR Guides (all HANA 2.0 SPS 08)

## Pass 1: Stages 4 and 5 (2026-12-19)

38 flagged items reviewed. 32 cleared, 6 still flagged. App-wide count: 154 -> 122.

### Wrong items corrected

| Topic | Was | Now | Source |
|---|---|---|---|
| s4_rec_seq | `... CHECK ACCESS USING LOG PATH (...)` | `... USING LOG PATH (...) CHECK ACCESS USING FILE` | SQL Ref: `<check_access_definition> ::= CHECK ACCESS ALL / USING FILE / USING BACKINT` |
| s4_rec_seq + 7 other places | "UTC by default unless LOCAL TIME is specified" | Always UTC; there is no LOCAL TIME clause | SQL Ref RECOVER DATABASE: "`<timestamp>` is interpreted as UTC time" |
| s4_types | `BACKUP DATA FOR PRD CREATE SNAPSHOT` | `BACKUP DATA FOR FULL SYSTEM CREATE SNAPSHOT` | SQL Ref: "FOR FULL SYSTEM is mandatory"; Admin Guide: "not possible to create a data snapshot for a tenant database separately" |
| s4_copy | `USING SOURCE` placed after `USING DATA PATH` | `CLEAR LOG USING SOURCE 'PRD@HDP' USING CATALOG BACKINT CHECK ACCESS USING BACKINT` | SQL Ref grammar order: until, source, strategy, check access |
| s4_copy | `AS REPLICA OF PRD AT 'hana01:30013'` (SQL port) | `'hana01:30001'` | Admin Guide: source SYSTEMDB internal port; sample uses 30001 |
| s5_hsr_multi | Log retention query `LIKE '%log_retention%'` | `LIKE '%retention%'`, so it also shows `logshipping_max_retention_size` | SR Guide config parameters |
| s5_hsr_multi | "auto releases logs if /hana/log gets tight" | auto = on for logreplay modes, off for delta_datashipping; capped by `logshipping_max_retention_size` (default 1 TB per log volume) | SR Guide |
| s5_hsr_multi incident | "enable_log_retention = on (force)" | "auto or on"; force is a separate value for multitarget | SR Guide |
| s5_scale_nse | NSE ratio "~4x-8x" | ~1:8 starting point, ~1:10 for rarely touched data | SAP blog "Understanding the configuration of SAP HANA NSE" (2022) |

### Confirmed, flag cleared

- s4_types: `BACKUP DATA DIFFERENTIAL/INCREMENTAL FOR <db> USING ...`; `M_BACKUP_CONFIGURATION` (System View 6.2.17; description corrected to its real columns)
- s4_cat_log: `M_BACKUP_CATALOG` queries; `BACKUP CATALOG DELETE FOR <db> ALL BEFORE BACKUP_ID <id> COMPLETE` (COMPLETE deletes files and backint objects); log backup ini keys
- s4_rec_seq: PITR (after fix); `RECOVER DATA ... USING FILE ... CLEAR LOG`; `HDBSettings.sh recoverSys.py --command="..."`; UTC number (after fix)
- s4_diag_lost: `hdbbackupdiag -d ... --check -u`; tenant `backup.log` path `/usr/sap/<SID>/HDB<nr>/<host>/trace/DB_<db>/`
- s4_copy: file-based `RECOVER DATA FOR QAS USING FILE` (USING SOURCE only applies to backint); backint refresh (after fix); `CREATE DATABASE ... AS REPLICA OF` (after fix); `ALTER DATABASE ... FINALIZE REPLICA`
- s5_hsr_modes: `M_SERVICE_REPLICATION` columns incl. OPERATION_MODE; `systemReplicationStatus.py`; `RESULT_LAG('hana_sr')`
- s5_hsr_ops: `hdbnsutil -sr_register` flags (also Red Hat HA guide)
- s5_hsr_multi: lag query (1 log position = 64 bytes); retention query; `hdbnsutil -sr_state --sapcontrol=1`; return codes 10-15; retention number
- s5_scale_nse: `M_LANDSCAPE_HOST_CONFIGURATION` columns; `ALTER PARTITION n PAGE LOADABLE`; `M_BUFFER_CACHE_STATISTICS` columns; buffer cache default 10% of HANA memory; 1:8 ratio

### Still flagged in stages 4-5

- Catalog "~50 MB" rule of thumb: no SAP source found. Treat as house guidance.
- `hdbbackupdiag --generate ... -d <dir>`: the guide documents `-d` as the catalog search dir, not the output dir. Description now carries SAP's caution (file-based only).
- Pacemaker (not SAP-documented): `crm_mon -rfn1`, `crm configure property maintenance-mode=true` (current SUSE docs show `crm maintenance on`; RHEL `pcs property set maintenance-mode=true` is confirmed), `SAPHanaSR-showAttr` attributes, SOK/SFAIL takeover rule. Check against the SUSE SAPHanaSR man pages.

## Pass 2: deep-dive blocks (all stages) and cmd/num in stages 1-3, 6-8 (2026-12-19)

Extra sources: Security Guide SPS08, Server Installation Guide SPS08, Troubleshooting and Performance Analysis Guide SPS08, Administration and SR Guides SPS08.

- Deep-dive and worked-example blocks (from the Deepen content branch): 107 reviewed, 78 cleared, 29 still flagged. Edits are on the deep-dive PR.
- Commands and numbers in stages 1-3 and 6-8: 116 reviewed, 103 cleared, 13 still flagged. App-wide cmd/num count after both passes: 154 -> 19.

### Corrections

| Topic | Item | Change | Source |
|---|---|---|---|
| s1_arch | deep: Loads, unloads and restarts | `"5 (newer revisions scale with CPU)"` -> `"see SAP Note 2127458"`<br>`with a REASON such as LOW MEMORY, EXPLICIT or UNUSED RESOURCE.` -> `with a REASON of LOW MEMORY, SHRINK, EXPLICIT, MERGE or UNUSED RESOURCE.`<br>`The indexserver trace shows the background re-warm with a line like 'Now reloading 12284 tables'. So when` -> `The background re-warm runs after the database is already open for logons. So when` | Admin Guide startup steps 7-8 (preload first, then reload_tables), [sql] reload_tables, [parallel] tables_preloaded_in_parallel; SQL Ref M_CS_UNLOADS REASON values; UNLOAD PRIORITY 0-9 |
| s1_arch | ex: The slow-after-reboot morning, diagnosed instead o | `Look in the indexserver trace for 'Now reloading N tables' and whether it has finished. If it is still running` -> `Re-run the M_CS_TABLES query a few minutes later. If LOADED is still climbing toward FULL, the background relo` | Admin Guide restart sequence; M_CS_TABLES.LOADED, ESTIMATED_MAX_MEMORY_SIZE_IN_TOTAL |
| s1_proc | num: First tenant SQL port (typical default) | `"val":"3<NN>15 (additional tenants typically 3<NN>41+; always verify in M_SERVICES)"` -> `"val":"3<NN>15 for the tenant created at install; later tenants get 3 ports each from 3<NN>40-3<NN>99 (interna` | Admin Guide port number assignment for tenant databases |
| s1_lic | num: Temporary license validity on fresh install | `"val":"90 days (varies by release, verify in M_LICENSE)"` -> `"val":"90 days"` | Admin Guide: temporary license key valid for 90 days |
| s2_savepoint | cmd: SELECT FILE_NAME, LAYER_NAME, SECTION, KEY, VALUE  | `such as savepoint_interval_s and savepoint_max_pre_critical_flush_duration.` -> `such as savepoint_interval_s.` | savepoint_interval_s in Admin Guide; second parameter name not documented, removed |
| s2_savepoint | num: M_SAVEPOINTS duration unit | `"val":"Microseconds (divide by 1,000,000 for seconds; verify in your release)"` -> `"val":"Microseconds (divide by 1,000,000 for seconds)"` | SQL Ref M_SAVEPOINTS |
| s2_mvcc | num: Default lock_wait_timeout | `"val":"Varies by version and client/app config (commonly 1,800,000 ms / 30 min; check M_INIFILE_CONTENTS)"` -> `"val":"1,800,000 ms (30 minutes) in indexserver.ini [transaction]; clients can override per session"` | Troubleshooting Guide: lock wait timeout 30 minutes (1800000 ms) |
| s2_load_part | cmd: ALTER TABLE "APP_SCHEMA"."FACT_ORDERS" PARTITION B | `Repartitions a column table into 8 hash partitions online (note: requires sufficient RAM and can briefly lock ` -> `Repartitions a column table into 8 hash partitions. Without the ONLINE keyword the table is locked for the who` | Admin Guide: repartitioning with the online mode; SQL Ref [ ONLINE ] |
| s2_load_part | num: Max partitions per table | `"val":"Varies by version (often up to 1,000 or more; practical guideline stays far lower to avoid overhead)"` -> `"val":"16,000 (hard limit); practical designs stay far lower to avoid overhead"` | Admin Guide: maximum number of partitions for one table is 16000 |
| s3_mem | num: Default global_allocation_limit formula (approx.) | `"val":"90% of first 64 GB + 97% of each additional GB (varies slightly by version; verify in M_HOST_RESOURCE_U` -> `"val":"90% of the first 64 GB + 97% of each further GB of physical memory"` | Admin Guide |
| s3_mem | num: Recommended statement_memory_limit starting guardr | `"val":"Common practice: 10% to 25% of allocation limit (workload-dependent; avoid uncapped 0 in prod)"` -> `"val":"Not set by default (0 = no limit). Setting -1 applies 25% of the smaller of global and process allocati` | Admin Guide statement_memory_limit |
| s3_oom | num: OOM dump file throttling | `"val":"HANA throttles OOM dump generation (often ~1 dump per ~24h per context by default; varies by version, c` -> `"val":"One dump of the same kind per process every 24 hours by default; set by global.ini [memorymanager] oom_` | Admin Guide statement memory limit section |
| s3_cpu_wlm | deep: Admission control: queue before you collapse | `Reject above this CPU % (0 = off)` -> `Reject above this CPU % (default 0 = off)`<br>`Queue new requests above this CPU %` -> `Queue new requests above this CPU % (default 90)`<br>`Queue new requests above this memory %` -> `Queue new requests above this memory % (default 0 = off)`<br>`Reject above this memory % (0 = off)` -> `Reject above this memory % (default 0 = off)` | Admin Guide admission control parameter table |
| s3_cpu_wlm | num: Workload Class PRIORITY scale | `"val":"0 (lowest) to 9 (highest); default is typically 5 (verify in your HANA release)"` -> `"val":"0 (lowest) to 9 (highest); default 5"` | Admin Guide |
| s3_disk_rs | num: Common RECLAIM DATAVOLUME overhead percentage | `"val":"120 (leaves 20% headroom above current payload)"` -> `"val":"105 to 120 recommended (minimum 105); 120 leaves 20% headroom above payload"` | SQL Ref RECLAIM DATAVOLUME |
| s4_types | deep: What a data backup does not contain | `"a":"Custom .ini values are not part of the data backup. Back up the custom/config directory (and DB_<tenant> ` -> `"a":"By default, custom .ini values are not part of the data backup and are not restored. Either set global.in`<br>`["Custom .ini files","No","File system backup of custom/config"]` -> `["Custom .ini files","Not by default","include_configuration_backup = true, or a file system backup of custom/` | Admin Guide: Include Configuration Settings in Backups (include_configuration_backup, default false) |
| s6_auth | deep: Password policy parameters | `Commonly cited defaults; confirm in M_INIFILE_CONTENTS` -> `Defaults per the SAP HANA Security Guide; confirm in M_INIFILE_CONTENTS`<br>`"Typical default"` -> `"Default"` | Security Guide password policy defaults (8, Aa1, 182, 5, 6, 1440) |
| s6_auth | deep: LDAP group mapping | `then link roles to groups with ALTER ROLE ... SET LDAP GROUPS.` -> `then link roles to groups with ALTER ROLE ... ADD LDAP GROUP.` | SQL Ref ALTER ROLE ADD/DROP LDAP GROUP |
| s7_alerts | deep: Looking back in time | `STATEMENT_HASH, APP_USER` -> `STATEMENT_HASH, APPLICATION_USER_NAME` | TPA: HOST_SERVICE_THREAD_SAMPLES / M_SERVICE_THREAD_SAMPLES; Admin: STATISTICS_ALERTS_BASE, STATISTICS_SCHEDULE, Collector_Host_Service_Memory. Fixed APP_USER (not a column) to APPLICATION_USER_NAME |
| s7_alerts | cmd: SELECT ID, STATUS, STATUSREASON | `SELECT ID, STATUS, STATUSREASON, LASTSTART, LASTFINISH FROM _SYS_STATISTICS.STATISTICS_SCHEDULE WHERE STATUS !` -> `SELECT o.ID, o.NAME, o.TYPE, s.STATUS FROM _SYS_STATISTICS.STATISTICS_OBJECTS o JOIN _SYS_STATISTICS.STATISTIC`<br>`Checks whether embedded statistics collectors are disabled, stuck, or failing.` -> `Lists alert checkers and collectors the statistics service has switched off. A check that fails is set to 'Ina` | TPA: STATISTICS_SCHEDULE STATUS Inactive/Idle; Admin: STATISTICS_OBJECTS ID, NAME, TYPE join. STATUSREASON/LASTSTART/LASTFINISH not in any SAP guide, removed |
| s7_alerts | num: ALERT_RATING scale (typical) | `"k":"ALERT_RATING scale (typical)","val":"1=Info, 2=Low, 3=Medium, 4=High (verify in STATISTICS_CURRENT_ALERTS` -> `"k":"Alert severity scale","val":"1=Information, 2=Low, 3=Medium, 4=High"` | TPA Configurable Severity Levels: 1 = Information, 2 = Low, 3 = Medium, 4 = High |
| s7_thr_abap | ex: Slow screens, but HANA looks idle | `Group those threads by CLIENT_HOST:` -> `Group those threads by CLIENT_IP:` | M_SERVICE_THREADS has CLIENT_IP, not CLIENT_HOST. Still flagged: thread-state meanings come from KBA 2114710 |
| s7_thr_abap | cmd: SELECT CONNECTION_ID, KEY, VALUE FROM M_SESSION_CO | `'APPLICATIONSOURCE', 'APPLICATIONVERSION')` -> `'APPLICATIONSOURCE')` | SQL Ref session variables: APPLICATION, APPLICATIONUSER, APPLICATIONSOURCE (APPLICATIONVERSION is not documented, removed) |
| s7_traces_sap | deep: Trace levels: switch on, reproduce, switch off | `SET ('trace','sql') = 'info'` -> `SET ('trace','authentication') = 'debug'`<br>`UNSET ('trace','sql')` -> `UNSET ('trace','authentication')` | Admin/TPA [trace] component examples (authentication, backup); 'sql' is not a documented trace component |
| s7_traces_sap | cmd: ALTER SYSTEM ALTER CONFIGURATION ('indexserver.ini | `SET ('trace', 'sql') = 'info' WITH RECONFIGURE;` -> `SET ('trace', 'authentication') = 'debug' WITH RECONFIGURE;` | Admin Guide example uses ('trace','authentication') |
| s7_consist | deep: What the checks cover | `SHOW_ACTIONS lists what your revision supports.` -> `GET_CHECK_ACTIONS lists what your revision supports.`<br>`CALL CHECK_TABLE_CONSISTENCY('SHOW_ACTIONS', NULL, NULL);` -> `CALL GET_CHECK_ACTIONS('CHECK_TABLE_CONSISTENCY');` | Admin Guide: CALL GET_CHECK_ACTIONS('CHECK_TABLE_CONSISTENCY'); SHOW_ACTIONS does not exist. hdbpersdiag check all, offline volumes |
| s8_mig_cost | cmd: EXPORT "APP_SCHEMA | `'s3-<region>://<bucket>/hana_mig/' WITH REPLACE THREADS 8;` -> `'s3-<region>://<access_key>:<secret_key>@<bucket>/hana_mig' WITH REPLACE THREADS 8;`<br>`Conceptual syntax for exporting a schema directly to cloud object storage for HANA Cloud import (exact cloud c` -> `Exports a schema straight to an Amazon S3 bucket (HANA 2.0 SPS08 syntax; azure:// and gs:// paths work the sam` | SQL Ref SPS08 EXPORT INTO 's3-<region>://[<credentials>@]<bucket>/...' WITH THREADS n REPLACE |
| s8_exp1 | deep: Lag and a filling log, together | `Most segments are BackedUp, not Truncated.` -> `Most segments are RetainedFree, not Truncated.`<br>`Truncated segments mean log backups are the blocker. BackedUp segments that do not become Free mean something ` -> `Truncated segments mean log backups are the blocker. RetainedFree segments are backed up but kept for a discon` | SQL Ref M_LOG_SEGMENTS STATE: RetainedFree = kept to resync system replication; BackedUp = still required for restart. SR Guide log retention |
| s8_exp1 | cmd: SELECT STATE, COUNT(*) AS SEGMENTS | `Immediately separates backup-blocked log segments (Truncated) from savepoint/HSR-retention-blocked segments (B` -> `Separates backup-blocked segments (Truncated) from segments kept for a disconnected HSR secondary (RetainedFre` | SQL Ref M_LOG_SEGMENTS STATE values |

One fix outside the flagged items: `CALL CHECK_TABLE_CONSISTENCY('SHOW_ACTIONS', NULL, NULL)` appeared 5 times (topic, interview answer, console task). That action does not exist. Replaced with `CALL GET_CHECK_ACTIONS('CHECK_TABLE_CONSISTENCY')` (Admin Guide, Table Consistency Check).

### Still flagged

- s1_proc deep `The port map, derived instead of memorised`: sapstartsrv 5NN13/5NN14 not in SAP HANA guides fetched
- s1_tools deep `sapcontrol in scripts`: sapcontrol exit codes: SAPControl interface doc not reachable
- s1_tools deep `hdbuserstore: no passwords in scripts`: host:port@DATABASE form is in the client interface guide, not fetched
- s1_lic deep `Sizing math that interviewers like`: storage sizing rules come from SAP's storage whitepaper, not fetched
- s1_lic ex `Size a migration from an 8 TB legacy database`: depends on the same storage sizing rules
- s1_lic num `SAP HANA Express Edition free memory cap`: HXE limit not in fetched guides
- s2_persist num `Default log_segment_size_mb`: default value not stated in fetched guides
- s2_savepoint num `Healthy critical phase duration target`: rule of thumb, no SAP source
- s2_merge deep `The auto-merge decision, with numbers`: variables match Admin Guide; the default formula itself is from SAP Note 2057046, not fetched
- s3_mem deep `Where used memory goes`: heap pool roles are approximations; pool list not documented
- s3_oom deep `Victim or culprit?`: OOM dump section names not documented in fetched guides
- s3_disk_rs deep `Two volumes, two I/O personalities`: 1 ms log latency is a storage KPI, not in fetched guides
- s3_disk_rs deep `LOBs and row store fragmentation`: 64 MB row store segment size not in fetched guides
- s3_disk_rs num `Row Store shared memory segment size`: not in fetched guides
- s3_disk_rs num `Typical Row Store reorg evaluation threshold`: rule of thumb
- s3_linux deep `The settings that matter and how to check them`: OS settings live in SAP Notes / SUSE-RHEL guides, not fetched
- s3_linux ex `Random stalls after an OS patch weekend`: saptune behaviour from SUSE docs, not fetched
- s3_linux cmd `saptune solution verify HANA`: SUSE tool
- s3_linux num `Linux kernel.numa_balancing`: SAP Note, not fetched
- s3_linux num `Swap space guideline`: SAP Note, not fetched
- s5_cluster deep `How the cluster decides`: Pacemaker/SAPHanaSR behaviour, vendor-documented, not SAP
- s5_cluster deep `Working on a clustered system`: vendor CLI; crm_mon flags not confirmed
- s5_cluster ex `A parameter change on a clustered primary`: vendor CLI
- s6_auth cmd `hdbuserstore SET BACKUP_KEY hana01:30013 BACKUP_USER`: client interface guide not fetched
- s6_auth num `hdbuserstore file location`: client interface guide not fetched
- s7_alerts ex `Reconstruct a 3 AM slowdown`: STATISTICS_ALERTS_BASE columns (ALERT_TIMESTAMP, ALERT_RATING, ALERT_DETAILS) not in the SAP guides
- s7_alerts cmd `SELECT ALERT_TIMESTAMP`: STATISTICS_CURRENT_ALERTS not in the SAP guides
- s7_thr_abap deep `Thread states and what they mean`: Thread-state names and meanings come from KBA 2114710; TPA adds that Network Read/Poll can also mean slow node-to-node traffic
- s7_thr_abap deep `Upgrades with SUM: plan the spike`: SUM guide not available
- s8_cloud_delta deep `On-prem habit, cloud equivalent`: HANA Cloud facts; no HANA Cloud guide checked
- s8_cloud_delta deep `First hour on a new instance`: HANA Cloud
- s8_cloud_delta ex `Translate an on-prem runbook to HANA Cloud`: HANA Cloud
- s8_cloud_delta cmd `hdbsql -n`: hdbsql TLS flags not in the guides checked
- s8_cloud_ops deep `Scaling for a peak, with the arithmetic`: HANA Cloud billing
- s8_cloud_ops deep `Stop and start for non-production`: HANA Cloud billing
- s8_cloud_ops deep `Replicas and tiers`: HANA Cloud replicas
- s8_cloud_ops ex `Cut a non-production bill without hurting anyone`: HANA Cloud billing
- s8_cloud_ops num `Compute vs Storage scaling flexibility`: HANA Cloud
- s8_mig_cost deep `Choosing the migration path`: HANA Cloud migration tooling
- s8_mig_cost deep `Hybrid connectivity`: BTP Cloud Connector
- s8_exp1 ex `Monday after a combined patch weekend`: saptune command not in SAP guides (THP 'always' being wrong is confirmed by TPA)
- s7_thr_abap ex `Slow screens, but HANA looks idle`: M_SERVICE_THREADS has CLIENT_IP, not CLIENT_HOST. Still flagged: thread-state meanings come from KBA 2114710

### Log segment states and HSR log retention (fixed 2026-12-19)

Fixed in about 45 strings: s2_persist, s5_hsr_multi topic, interview answers, quiz, incidents, detective cases, the s8 cross-cutting topic and the log visual lab.

- Log kept for a disconnected HSR secondary is in state `RetainedFree`. `BackedUp` and `Closed` mean the segment is still needed for restart (a savepoint issue). Source: SQL Ref M_LOG_SEGMENTS STATE.
- `enable_log_retention = auto` is the default and turns retention on for logreplay secondaries. It does not release log. The guard is `logshipping_max_retention_size` (MB, default 1048576 = 1 TB per service): when it is non-zero, segments kept only for the secondary are reused at the cap or on log full, and the secondary then needs a full data shipping. With 0, retained log is never reused and a log full stops the primary. Source: SR Guide SPS08, configuration parameters and Log Retention for Secondary Disconnect.
- Fix wording now: set a non-zero cap below the free log space (or `enable_log_retention = off`, or unregister the secondary), then `ALTER SYSTEM RECLAIM LOG`. `force` is only for multitarget takeover, per the SR Guide.
- The incident config query now uses `LIKE '%retention%'`, so it also returns the cap.
