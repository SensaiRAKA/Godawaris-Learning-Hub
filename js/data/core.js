/* Godawari HANA Studio - core lists: incident spine, ranks, stages, empty content arrays. Load first. */
'use strict';
const SPINE=[
  {k:'1. TRIAGE',d:'Scope business impact, affected tenants/users, and urgency before touching anything.'},
  {k:'2. PRESERVE',d:'Capture volatile evidence (alerts, M_ views, traces, runtime dumps); do not destroy state via blind restarts.'},
  {k:'3. DIAGNOSE',d:'Run cheapest read-only checks first to separate database, storage, OS, and application causes.'},
  {k:'4. FIX',d:'Apply the least destructive effective action, honoring change control and keeping a rollback path.'},
  {k:'5. VERIFY',d:'Confirm both database metrics and the business/application symptom have recovered.'},
  {k:'6. PREVENT',d:'Document root cause, update alerting/runbooks, notify stakeholders, and open an SAP Support case with full diagnostics if needed.'}
];

const LVLS=[
  'HANA Observer','System Navigator','Persistence Analyst','Memory Guardian',
  'Recovery Specialist','HSR Strategist','Performance Diagnostician','HANA SME'
];

const STAGES=[
  {id:1,name:'Foundations',tag:'Architecture, Processes, MDC & Tools',
   why:'Core SAP HANA vocabulary, column vs row storage, process roles, multitenant isolation, and operational entry commands.',
   gateQuiz:'st1',gateSim:'inc_s1_1'},
  {id:2,name:'Core Internals',tag:'Persistence, Savepoints, Delta Merge & MVCC',
   why:'Heavy interview territory: how an in-memory database guarantees durability, processes writes via delta merges, and manages concurrency.',
   gateQuiz:'st2',gateSim:'inc_s2_1'},
  {id:3,name:'Memory, CPU, Disk & Resources',tag:'Allocation, OOM, Threads, Workload & Linux',
   why:'Memory is the primary constraint in HANA. Master allocation pools, unload behavior, OOM dumps, workload classes, and OS prerequisites.',
   gateQuiz:'st3',gateSim:'inc_s3_1'},
  {id:4,name:'Backup, Recovery & Data Protection',tag:'Backint, Catalog, PITR & Copy/Move',
   why:'Every senior DBA interview tests backup chains, log backup failures, catalog loss, and tenant-level point-in-time recovery.',
   gateQuiz:'st4',gateSim:'inc_s4_1'},
  {id:5,name:'High Availability & Disaster Recovery',tag:'HSR, Clusters, Scale-Out & NSE',
   why:'System Replication modes, takeover/failback discipline, split-brain prevention, scale-out distribution, and warm data tiering.',
   gateQuiz:'st5',gateSim:'inc_s5_1'},
  {id:6,name:'Security, Configuration & Lifecycle',tag:'Roles, Auth, Encryption, ini & hdblcm',
   why:'Least-privilege administration, SYSTEM lockdown, layered configuration parameters, patching strategy, and data movement.',
   gateQuiz:'st6',gateSim:'inc_s6_1'},
  {id:7,name:'Monitoring, Diagnostics & Tuning',tag:'Alerts, M_ Views, Traces & Plan Analysis',
   why:'Structured triage with M_ views, expensive statements, blocked transactions, runtime dumps, consistency checks, and SAP Support.',
   gateQuiz:'st7',gateSim:'inc_s7_1'},
  {id:8,name:'HANA Cloud Delta & Expert Scenarios',tag:'Cloud Ops, Migration & Cross-Cutting Incidents',
   why:'Operating mixed estates: what HANA Cloud abstracts vs what judgement stays yours, plus multi-factor senior incident scenarios.',
   gateQuiz:'st8',gateSim:'inc_s8_1'}
];

const TOPICS=[], IQ=[], QUIZ=[], INCIDENTS=[], CONSOLE=[], DRILL=[], DETECT=[], RAPID=[], SEQS=[];
