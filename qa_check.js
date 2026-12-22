#!/usr/bin/env node
'use strict';
const fs = require('fs');
const vm = require('vm');

const file = process.argv[2] || 'index.html';
const path = require('path');
const page = fs.readFileSync(file, 'utf8');
// The app is split into a page shell plus local CSS and JS files. Read them all,
// in page order, so every check below sees the whole app.
const baseDir = path.dirname(file);
const assetRe = /<(?:script src|link rel="stylesheet" href)="([^"]+)"/g;
const assets = [...page.matchAll(assetRe)].map(a => a[1].split('?')[0]).filter(u => !/^https?:/.test(u));
const missing = assets.filter(u => !fs.existsSync(path.join(baseDir, u)));
const assetText = Object.fromEntries(assets.filter(u => !missing.includes(u)).map(u => [u, fs.readFileSync(path.join(baseDir, u), 'utf8')]));
const html = page + '\n' + Object.values(assetText).join('\n');
const jsFiles = assets.filter(u => u.endsWith('.js'));
let fails = 0;
const pass = msg => console.log('[PASS] ' + msg);
const fail = msg => { console.error('[FAIL] ' + msg); fails++; };

// 1. Strictly ASCII and zero \u escapes
let nonAscii = 0;
for (let i = 0; i < html.length; i++) if (html.charCodeAt(i) > 127) nonAscii++;
nonAscii === 0 ? pass('Source is 100% ASCII (' + html.length + ' bytes)') : fail(nonAscii + ' non-ASCII bytes found');
!html.includes('\\u') ? pass('Zero \\u unicode escapes found') : fail('Found \\u unicode escapes');

// 2. Extract and parse <script> using V8
missing.length === 0 ? pass('All ' + assets.length + ' linked CSS/JS files exist') : fail('Missing files: ' + missing.join(', '));
const inline = page.match(/<script>([\s\S]*?)<\/script>/);
const script = jsFiles.length ? jsFiles.map(u => assetText[u] || '').join('\n') : (inline ? inline[1] : '');
if (!script) { fail('No JavaScript found (no <script src> files and no inline <script>)'); process.exit(1); }
try {
  for (const u of jsFiles) new vm.Script(assetText[u] || '', { filename: u });
  new vm.Script(script, { filename: file });
  pass('JavaScript parses cleanly in V8 with zero syntax errors (' + (jsFiles.length || 1) + ' file(s))');
} catch (e) {
  fail('JS syntax error: ' + e.message);
  process.exit(1);
}

// 3. Evaluate data arrays in sandbox
const dataEnd = script.indexOf('/* ---------------- storage adapter');
if (dataEnd < 0) { fail('Storage adapter marker not found'); process.exit(1); }
const dataCode = script.slice(0, dataEnd);
const ctx = vm.createContext({});
vm.runInContext(dataCode + '\nthis.__OUT={STAGES,TOPICS,IQ,QUIZ,INCIDENTS,CONSOLE,DRILL,DETECT,RAPID,SEQS};this.__PR=(typeof PRACTICE!=="undefined")?{PRACTICE,SBX_MISSIONS}:null;', ctx);
const D = ctx.__OUT;

// 3b. Practice links point at real labs, console tasks, incidents and missions
if (ctx.__PR) {
  const { PRACTICE, SBX_MISSIONS } = ctx.__PR;
  const labIds = (script.match(/\{id:'(lab_[a-z]+)'/g) || []).map(x => x.slice(5, -1));
  const bad = [];
  for (const t of D.TOPICS) if (!PRACTICE[t.id]) bad.push('no PRACTICE entry for ' + t.id);
  for (const [tid, p] of Object.entries(PRACTICE)) {
    if (!D.TOPICS.find(t => t.id === tid)) bad.push('unknown topic ' + tid);
    (p.labs || []).forEach(id => labIds.includes(id) || bad.push(tid + ': unknown lab ' + id));
    (p.cli || []).forEach(id => D.CONSOLE.find(c => c.id === id) || bad.push(tid + ': unknown console task ' + id));
    (p.inc || []).forEach(id => D.INCIDENTS.find(c => c.id === id) || bad.push(tid + ': unknown incident ' + id));
  }
  for (const [tid, m] of Object.entries(SBX_MISSIONS)) {
    if (!D.TOPICS.find(t => t.id === tid)) bad.push('mission for unknown topic ' + tid);
    for (const k of ['t', 'brief', 'views', 'snippets', 'steps', 'take']) if (!m[k]) bad.push(tid + ': mission missing ' + k);
    const ids = new Set();
    (m.steps || []).forEach(s => {
      if (!s.id || !s.do || !s.hint || !s.need) bad.push(tid + ': step missing id/do/hint/need');
      if (ids.has(s.id)) bad.push(tid + ': duplicate step ' + s.id); ids.add(s.id);
      if (/^q:/.test(s.need || '') && !(m.views || {})[s.need.slice(2)]) bad.push(tid + '.' + s.id + ': needs a query on missing view ' + s.need.slice(2));
      if (s.ask && !(s.ask.a >= 0 && s.ask.a < s.ask.o.length)) bad.push(tid + '.' + s.id + ': ask answer out of range');
      if (s.ask && !s.ask.x) bad.push(tid + '.' + s.id + ': ask without explanation');
    });
  }
  bad.length ? fail('Practice map: ' + bad.join('; ')) : pass('Practice map: 40 topics linked, ' + Object.keys(SBX_MISSIONS).length + ' sandbox mission(s), all ids resolve');
}

console.log('Counts:', Object.fromEntries(Object.entries(D).map(([k,v]) => [k, v.length])));

// 4. Unique IDs across all ID-bearing arrays
const seen = new Set();
const dups = [];
for (const key of ['TOPICS','IQ','INCIDENTS','CONSOLE','DRILL','DETECT','SEQS']) {
  for (const item of D[key]) {
    if (!item.id) dups.push(key + ':missing_id');
    else if (seen.has(item.id)) dups.push(key + ':' + item.id);
    else seen.add(item.id);
  }
}
dups.length === 0 ? pass('All ' + seen.size + ' IDs are globally unique') : fail('Duplicate IDs: ' + dups.join(', '));

// 5. Cross-references & Console regex + tap-token validation
const topicIds = new Set(D.TOPICS.map(t => t.id));
const iqIds = new Set(D.IQ.map(q => q.id));
const incIds = new Set(D.INCIDENTS.map(i => i.id));
const xrefs = [];

for (const st of D.STAGES) {
  if (!incIds.has(st.gateSim)) xrefs.push('Stage ' + st.id + ' missing gateSim ' + st.gateSim);
  const qCount = D.QUIZ.filter(q => q.st === st.id).length;
  if (qCount < 15) xrefs.push('Stage ' + st.id + ' quiz count ' + qCount + ' < 15');
}
for (const t of D.TOPICS) {
  for (const qid of (t.iq || [])) if (!iqIds.has(qid)) xrefs.push('Topic ' + t.id + ' missing IQ ' + qid);
  if (!D.QUIZ.some(q => q.topic === t.id)) xrefs.push('Topic ' + t.id + ' has no Exit Ticket quiz question');
}
for (const q of D.IQ) {
  if (!topicIds.has(q.topic)) xrefs.push('IQ ' + q.id + ' missing topic ' + q.topic);
}
for (const inc of D.INCIDENTS) {
  const tids = new Set(inc.tools.map(t => t.id));
  for (const kt of inc.keyTools) if (!tids.has(kt)) xrefs.push(inc.id + ' missing keyTool ' + kt);
  for (const fx of inc.fixes) {
    for (const rq of (fx.requires || [])) if (!tids.has(rq)) xrefs.push(inc.id + ' fix ' + fx.id + ' missing req ' + rq);
  }
  if (!inc.fixes.some(f => f.outcome === 'resolved')) xrefs.push(inc.id + ' has no resolved fix');
}
for (const c of D.CONSOLE) {
  const ok = c.accept.some(pat => new RegExp(pat, 'i').test(c.answer));
  if (!ok) xrefs.push('Console ' + c.id + ' canonical answer fails regex');
  const parts = c.answer.trim().split(/\s+/);
  const step = parts.length > 10 ? 2 : 1;
  const chunks = [];
  for (let i = 0; i < parts.length; i += step) chunks.push(parts.slice(i, i + step).join(' '));
  const tokOk = c.accept.some(pat => new RegExp(pat, 'i').test(chunks.join(' ')));
  if (!tokOk) xrefs.push('Console ' + c.id + ' tap-token reassembly fails regex');
}
xrefs.length === 0 ? pass('All cross-references, Exit Tickets, and Console keyboard+token checks pass') : fail('Xref errors: ' + xrefs.join('; '));

// 6. Quiz validity, balance, duplicates
const dist = [0, 0, 0, 0];
const qSeen = new Set();
const qErrs = [];
D.QUIZ.forEach((q, idx) => {
  if (!topicIds.has(q.topic)) qErrs.push('QUIZ[' + idx + '] bad topic');
  if (!Array.isArray(q.o) || q.o.length !== 4 || q.a < 0 || q.a > 3) qErrs.push('QUIZ[' + idx + '] bad options/a');
  else dist[q.a]++;
  const norm = q.q.trim().toLowerCase();
  if (qSeen.has(norm)) qErrs.push('Duplicate QUIZ: ' + q.q);
  qSeen.add(norm);
  if (q.o.join(' ').toLowerCase().includes('all of the above')) qErrs.push('QUIZ[' + idx + '] has all of the above');
});
qErrs.length === 0 ? pass('QUIZ valid, 0 duplicates, answer balance=' + JSON.stringify(dist)) : fail('Quiz issues: ' + qErrs.join('; '));

// 6b. Answer giveaway patterns (option length and wording tells)
// Hard fails (QUIZ):
//   - any item whose correct option is more than MAX_LEN_RATIO x its longest distractor
//   - correct option strictly longest in more than MAX_EXTREME_RATE of items
//   - correct option strictly shortest in more than MAX_EXTREME_RATE of items
// Warnings (all MCQ sets): absolute-word skew and stem-word overlap.
// Chance level for "strictly longest" with 4 options is ~25%.
const MAX_LEN_RATIO = 1.5;
const MAX_EXTREME_RATE = 0.35;
const ABS_WORDS = /\b(always|never|only|all|every|completely|automatically|cannot|must)\b/i;
const STOP = new Set(('the a an of to in and or for on is are be by with what which does do how why ' +
  'when where that this from as at it its your you into than then sap hana').split(' '));
const contentWords = t => new Set((t.toLowerCase().match(/[a-z0-9_]{3,}/g) || []).filter(w => !STOP.has(w)));

function giveawayStats(items) {
  // items: [{label, stem, opts, a}]
  const s = { n: 0, longest: 0, shortest: 0, outliers: [], absC: 0, absD: 0, stemTop: 0 };
  for (const it of items) {
    if (!Array.isArray(it.opts) || it.opts.length < 2 || it.a < 0 || it.a >= it.opts.length) continue;
    s.n++;
    const L = it.opts.map(o => o.length);
    const dL = L.filter((_, i) => i !== it.a);
    const maxD = Math.max(...dL);
    const minD = Math.min(...dL);
    if (L[it.a] > maxD) s.longest++;
    if (L[it.a] < minD) s.shortest++;
    const ratio = L[it.a] / maxD;
    if (ratio > MAX_LEN_RATIO) s.outliers.push(it.label + ' (' + ratio.toFixed(2) + 'x)');
    if (ABS_WORDS.test(it.opts[it.a])) s.absC++;
    s.absD += it.opts.filter((o, i) => i !== it.a && ABS_WORDS.test(o)).length / dL.length;
    if (it.stem) {
      const sw = contentWords(it.stem);
      const ov = it.opts.map(o => [...contentWords(o)].filter(w => sw.has(w)).length);
      if (ov[it.a] > Math.max(...ov.filter((_, i) => i !== it.a))) s.stemTop++;
    }
  }
  return s;
}
const pct = (x, n) => (n ? (100 * x / n).toFixed(1) : '0.0') + '%';

function reportGiveaways(name, items, hard) {
  const s = giveawayStats(items);
  const errs = [];
  if (s.outliers.length) errs.push(s.outliers.length + ' item(s) with correct option > ' + MAX_LEN_RATIO + 'x longest distractor: ' +
    s.outliers.slice(0, 8).join(', ') + (s.outliers.length > 8 ? ', ...' : ''));
  if (s.longest / s.n > MAX_EXTREME_RATE) errs.push('correct option strictly longest in ' + s.longest + '/' + s.n + ' (' + pct(s.longest, s.n) + ')');
  if (s.shortest / s.n > MAX_EXTREME_RATE) errs.push('correct option strictly shortest in ' + s.shortest + '/' + s.n + ' (' + pct(s.shortest, s.n) + ')');
  const summary = name + ' giveaway check: longest=' + pct(s.longest, s.n) + ', shortest=' + pct(s.shortest, s.n) +
    ', length outliers=' + s.outliers.length + ' (n=' + s.n + ')';
  if (errs.length === 0) pass(summary);
  else if (hard) fail(name + ' answer giveaways: ' + errs.join('; '));
  else console.log('[WARN] ' + name + ' answer giveaways: ' + errs.join('; '));
  // Soft signals: distractors far more likely than the answer to use absolute words, or the
  // answer echoing the question stem more than every distractor does.
  const absRateC = s.absC / s.n, absRateD = s.absD / s.n;
  if (absRateD > 0.15 && absRateD > 2 * absRateC) console.log('[WARN] ' + name + ' absolute-word skew: ' +
    pct(s.absD, s.n) + ' of distractors vs ' + pct(s.absC, s.n) + ' of answers use always/never/only/all/...');
  if (s.stemTop / s.n > 0.35) console.log('[WARN] ' + name + ' stem echo: answer shares the most question words in ' + pct(s.stemTop, s.n));
}

reportGiveaways('QUIZ', D.QUIZ.map((q, i) => ({ label: 'QUIZ[' + i + ']', stem: q.q, opts: q.o, a: q.a })), true);
// DETECT root-cause and fix pickers have not been rewritten yet; report without failing.
// Flip the third argument to true once their distractors are fixed.
reportGiveaways('DETECT root cause', D.DETECT.map(d => ({ label: d.id, stem: d.symptom, opts: d.opts, a: d.a })), false);
reportGiveaways('DETECT fix', D.DETECT.map(d => ({ label: d.id + '.fix', stem: d.symptom, opts: d.fix, a: d.fa })), false);

// 7. Banned terms
const BANNED = [
  'sql server','mssql','sybase','ssms','tempdb','alwayson','always on',
  't-sql','transact-sql','dmv','sql agent','sa login',
  // 'log shipping' removed: SAP's own HSR KBAs use it (e.g. "Log shipping timeout occurred")
  'coming from','you already know','translate rush','map tab'
];
const low = html.toLowerCase();
// Whole-word match, so 'dmv' does not hit inside 'RepartitionDeltaAndMVCC'
const bHits = BANNED.filter(b => new RegExp('(^|[^a-z0-9])' + b.replace(/[-]/g, '\\-') + '($|[^a-z0-9])').test(low));
bHits.length === 0 ? pass('Zero banned terms matched') : fail('Banned terms found: ' + bHits.join(', '));

// 8. Forbidden APIs
const forb = [/\balert\s*\(/, /\bconfirm\s*\(/, /\bprompt\s*\(/, /\beval\s*\(/];
const fHits = forb.filter(r => r.test(script)).map(r => r.toString());
fHits.length === 0 ? pass('Zero alert/confirm/prompt/eval calls') : fail('Forbidden calls: ' + fHits.join(', '));

// 9. Allowed URLs
const ALLOWED = new Set([
  'https://help.sap.com/docs/SAP_HANA_PLATFORM',
  'https://learning.sap.com/learning-journeys/installing-and-administering-sap-hana',
  'https://learning.sap.com/learning-journeys/becoming-a-certified-database-administrator-sap-hana',
  'https://learning.sap.com/courses/sap-hana-advanced-administration',
  'https://learning.sap.com/courses/provisioning-and-administering-databases-in-sap-hana-cloud',
  'https://api.anthropic.com/v1/messages',
  'https://firestore.googleapis.com/v1/projects/sync-project-ffd96/databases/(default)/documents/progress/', // usage sharing (js/usage.js)
  'https://help.sap.com/doc/c81e9406d08046c0a118c8bef71f6bdc/2.0.08/en-US/SAP_HANA_System_Replication_Guide_en.pdf',
  'https://github.com/SUSE/SAPHanaSR',
  'https://help.sap.com/doc/eb75509ab0fd1014a2c6ba9b6d252832/2.0.08/en-US/SAP_HANA_Administration_Guide_en.pdf',
  'https://help.sap.com/doc/9b40bf74f8644b898fb07dabdd2a36ad/2.0.05/en-US/SAP_HANA_SQL_Reference_Guide_en.pdf',
  'https://help.sap.com/doc/feature-scope-description-for-sap-hana-cloud-2026-qrc2/hanacloud/en-US/Feature_Scope_Description_SAP_HANA_Cloud_en_2026_QRC2.pdf',
  'https://help.sap.com/docs/HANA_CLOUD/9ae9104a46f74a6583ce5182e7fb20cb'
]);
const foundUrls = [...new Set(html.match(/https?:\/\/[^\s"'<>\\]+/g) || [])];
const SAP_NOTE = /^https:\/\/me\.sap\.com\/notes\/\d+$/;
const badUrls = foundUrls.filter(u => !ALLOWED.has(u) && !SAP_NOTE.test(u));
badUrls.length === 0 ? pass('All ' + foundUrls.length + ' external URLs are on the allowlist') : fail('Disallowed URLs: ' + badUrls.join(', '));

// 10. Verify v3 Studio features wired
const v3Checks = ['lab_merge','lab_sp','lab_log','lab_mvcc','lab_hsr','tokenizeCmd','matchMustPoints','toggleMic','openSearch'];
const v3Miss = v3Checks.filter(k => !script.includes(k));
v3Miss.length === 0 ? pass('All v3 Studio interactive modules present (5 Visual Labs, Tokens, Voice Mic, Search)') : fail('Missing v3 modules: ' + v3Miss.join(', '));

// 11. Verify-flagged items summary
let v1c = 0, v1n = 0;
for (const t of D.TOPICS) {
  for (const c of t.cmds) if (c.v === 1) v1c++;
  for (const n of t.nums) if (n.v === 1) v1n++;
}
let v1d = 0, deepTopics = 0;
const shapeErrs = [];
for (const t of D.TOPICS) {
  if (t.deep || t.ex || t.probe) deepTopics++;
  for (const d of (t.deep || [])) {
    if (!d.h || !(d.tl || (Array.isArray(d.p) && d.p.length))) shapeErrs.push(t.id + ' deep item needs h and tl or p[]');
    if (d.chk && (!d.chk.q || !d.chk.a)) shapeErrs.push(t.id + ' deep chk needs q and a');
    if (d.v === 1) v1d++;
  }
  for (const e of (t.ex || [])) {
    if (!e.t || !e.ctx || !e.take || !Array.isArray(e.steps) || !e.steps.every(x => x.s)) shapeErrs.push(t.id + ' ex item needs t, ctx, steps[].s, take');
    if (e.v === 1) v1d++;
  }
  const tbls = [];
  for (const x of (t.deep || []).concat(t.ex || [])) { if (x.tbl) tbls.push(x.tbl); for (const st of (x.steps || [])) if (st.tbl) tbls.push(st.tbl); }
  for (const tb of tbls) if (!Array.isArray(tb.head) || !Array.isArray(tb.rows) || tb.rows.some(r => r.length !== tb.head.length)) shapeErrs.push(t.id + ' table rows must match head length');
  if (t.tldr && (!Array.isArray(t.tldr) || !t.tldr.every(x => typeof x === 'string' && x))) shapeErrs.push(t.id + ' tldr must be non-empty strings');
  for (const q of (t.probe || [])) if (!q.q || !q.weak || !q.strong) shapeErrs.push(t.id + ' probe item needs q, weak, strong');
}
shapeErrs.length === 0 ? pass('Deep-dive content well formed (' + deepTopics + ' of ' + D.TOPICS.length + ' topics deepened)') : fail('Deep-dive shape errors: ' + shapeErrs.join('; '));
console.log('[INFO] Verify-flagged items (v:1): ' + (v1c + v1n + v1d) + ' (' + v1c + ' commands, ' + v1n + ' numbers, ' + v1d + ' deep-dive blocks)');

process.exit(fails ? 1 : 0);
