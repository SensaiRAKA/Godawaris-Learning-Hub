# Verify-flag audit log

Items in `index.html` topics carry `"v":1` until a technical claim is checked
against a source. `node qa_check.js index.html` reports the remaining count.

Rule: a flag is cleared only when an SAP source (SAP Learning, SAP community
blog by SAP staff) or a vendor's published SAP HANA guide shows the same
syntax or value. Items checked only from memory keep the flag.

Note: help.sap.com (SQL Reference, Administration Guide) could not be reached
from the audit environment on 2026-12-19, so the primary SQL reference was not
read. Items marked "open" below need that check.

## Pass 1 - Stages 4 and 5 (2026-12-19)

31 flagged items reviewed. 9 flags cleared, 7 items corrected, 145 flags remain app-wide.

### Corrected

| Topic | Item | Was | Now | Source |
|---|---|---|---|---|
| s4_rec_seq | PITR recover | `CHECK ACCESS USING LOG PATH (...)` (invalid: CHECK ACCESS takes FILE or BACKINT) | `USING LOG PATH (...) CHECK ACCESS USING FILE` | AWS Backint guide examples; Commvault HANA 2.0 recovery examples |
| s4_copy | Cross-system backint refresh | `USING SOURCE` placed last after `USING DATA PATH` | `CLEAR LOG USING SOURCE 'PRD@HDP' USING CATALOG BACKINT CHECK ACCESS USING BACKINT` | AWS Backint guide (system copy section) |
| s4_copy | `CREATE DATABASE ... AS REPLICA OF ... AT` | port 30013 (SQL port) | port 30001 (source SYSTEMDB nameserver 3NN01) | SAP blog "Copy/move tenant database ... to another remote one" (2016) |
| s4_types | Backup config query | `M_BACKUP_CONFIGURATION` (not among documented backup monitoring views) | `M_INIFILE_CONTENTS` filtered to backup/persistence keys | SAP Learning "Describing Additional Backup Topics" lists M_BACKUP_CATALOG, M_BACKUP_CATALOG_FILES, M_BACKUP_PROGRESS only. Still flagged. |
| s5_hsr_multi | Log retention query | `LIKE '%log_retention%'` missed `logshipping_max_retention_size` | `LIKE '%retention%'` | Parameter names. Still flagged. |
| s5_hsr_multi | Log retention number | "auto releases logs if /hana/log gets tight" | auto = on for logreplay modes, capped by logshipping_max_retention_size; force holds even when full | Still flagged pending SR Guide. |
| s5_scale_nse | NSE ratio | "~4x-8x" | ~1:8 starting point, ~1:10 for rarely touched data | SAP blog "Understanding the configuration of SAP HANA NSE" (2022) |

### Cleared (confirmed)

- s4_types: `BACKUP DATA DIFFERENTIAL FOR <db> USING BACKINT`, `BACKUP DATA INCREMENTAL FOR <db> USING FILE` (AWS Backint guide)
- s4_rec_seq: PITR recover (after fix); `RECOVER DATA FOR <db> USING FILE (...) CLEAR LOG` (AWS Backint guide)
- s4_copy: cross-system backint refresh (after fix); `CREATE DATABASE ... AS REPLICA OF` (after fix)
- s5_hsr_ops: `hdbnsutil -sr_register --remoteHost --remoteInstance --replicationMode --operationMode --name` (Red Hat HANA scale-up HA guide, RHEL 9)
- s5_scale_nse: NSE buffer cache default 10% of GAL; 1:8 ratio (SAP NSE blog)

### Still open in stages 4-5 (need help.sap.com or a lab)

- `UNTIL TIMESTAMP` default UTC and whether a `LOCAL TIME` clause exists. The app repeats "unless LOCAL TIME is specified" in an incident, an IQ and a drill; fix all together once confirmed.
- `BACKUP DATA FOR <db> CREATE SNAPSHOT`, `BACKUP CATALOG DELETE FOR <db> ... COMPLETE` semantics, `recoverSys.py`, `hdbbackupdiag` flags, `ALTER DATABASE ... FINALIZE REPLICA`.
- `RECOVER DATA FOR QAS USING FILE (...) CLEAR LOG` for a differently named target (may need `USING SOURCE`).
- `M_SERVICE_REPLICATION` columns and the 64-byte log position unit; `RESULT_LAG('hana_sr')`; `hdbnsutil -sr_state --sapcontrol=1`.
- systemReplicationStatus.py return codes 10-15.
- Pacemaker: `crm_mon -rfn1`, `crm configure property maintenance-mode=true` (current SUSE docs show `crm maintenance on`; RHEL `pcs property set maintenance-mode=true` is confirmed), SAPHanaSR-showAttr, SOK/SFAIL takeover rule.
- Catalog "~50 MB" rule of thumb: no SAP source found; treat as guidance only.

### Spotted outside the flagged set

- Stage 6 security checklist mentions `M_BACKUP_CONFIGURATION` for encryption status.
- Stage 5 incident says "enable_log_retention = on (force)"; on and force are different values.
