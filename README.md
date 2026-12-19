# Godawari's SAP HANA Mastery Studio (v3.0)

Single-file, offline-ready, mobile-first + responsive desktop Studio for **SAP HANA 2.0 (on-prem)** and **SAP HANA Cloud** database administration and senior/SME interview mastery.

**One file (`index.html`). Vanilla JS. Zero build step. Zero external dependencies. 100% ASCII source.**

---

## Deploy on GitHub Pages

1. Upload `index.html` and `README.md` to the root of `SensaiRAKA/Godawaris-Learning-Hub` (`main` branch).
2. Confirm **Settings -> Pages** deploys from `main` / `/ (root)`.
3. Open `https://sensairaka.github.io/Godawaris-Learning-Hub/` on mobile (360 px+) and tap **Add to Home Screen**, or open on a laptop for the 3-column Studio view.

---

## What's Inside v3.0

* **5 Interactive Visual SAP HANA Internals Labs:**
  1. **Delta Merge RAM Doubler:** Trigger merges on unpartitioned vs HASH-partitioned tables and watch `Main1 + Main2` RAM peak live.
  2. **Savepoint Critical Phase Oscilloscope:** Inject SAN storage latency, blocking internal threads, or the `savepoint_interval_s = 3600` anti-pattern.
  3. **`/hana/log` Segment Lockup Lab:** Break `backint` or `enable_log_retention = force`, test `RECLAIM LOG`, and drain safely without `log_mode = overwrite`.
  4. **MVCC GC Blocker Live Leak:** Watch versions climb in real time and test `CANCEL SESSION` vs `DISCONNECT SESSION`.
  5. **HSR & Split-Brain Simulator:** Toggle `SYNC`/`SYNCMEM`/`ASYNC`, `enable_full_sync`, and `STONITH`, then cut the link or fail Site A.
* **P1 War Room (24 Branching Incidents):** Live reactive telemetry (`Service`, `Blast Radius`, `Sim Clock`, `Evidence %`), live 6-step Spine tracker bar, and dynamic P1 Bridge pressure messages.
* **Dual-Mode Console Lab (48 SQL/OS Tasks):** Duolingo-style tap-to-assemble command chips on mobile + one-tap switch to free-text keyboard mode on desktop.
* **Voice-Powered Interview Studio (160 L1/L2/L3 Questions):** Browser-native Web Speech API mic dictation with automatic offline `must`-point rubric highlighting, plus a **15-Minute Pre-Interview Cram Sprint**.
* **True Mastery & Gamification:** 40 Topics (8 sections each + 1-question Exit Ticket for earned Mastery), 200 balanced Quiz Questions + 40-Q Timed Mock, 64 First-5-Minutes Drills, 32 Root-Cause Detective Cases, 96 Rapid Fire T/F, 16 Chain Builder Runbooks, Daily Study Streak, Bookmarks, Global Search (`/`), and Desktop 3-Column Studio with filterable Command Cheat Sheet.

---

## Local QA Verification

Run the included zero-dependency Node QA script to verify V8 JS syntax, unique IDs, cross-references, quiz balance, banned terms, and URL allowlist:

```bash
node qa_check.js index.html
```
