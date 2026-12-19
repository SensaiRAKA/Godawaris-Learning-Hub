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

## Next passes

Stages 1-3 and 6-8 still hold 116 flagged items.
