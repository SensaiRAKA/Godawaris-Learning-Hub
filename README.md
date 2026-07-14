# Godawari's Learning Hub — SQL Server → SAP HANA

A single-file mobile web app for a senior MS SQL Server DBA learning hands-on SAP HANA administration (mixed on-prem + HANA Cloud estate).

**One file. No build. No dependencies.** Everything — 5-phase learning path, 28-row SQL Server→HANA translation map, 75-question quiz bank, 40-question timed C_DBADM mock exam, and an AI coach — lives in `index.html`.

---

## Deploy on GitHub Pages (3 minutes)

1. On github.com, open this repo → **Add file → Upload files** → drag in `index.html` and `README.md` → Commit.
2. **Settings → Pages** → Source: **Deploy from a branch** → Branch: **main**, folder **/ (root)** → Save.
3. Wait ~1 minute. The app is live at:
   `https://sensairaka.github.io/Godawaris-Learning-Hub/`
4. On her phone: open the link → browser menu → **Add to Home Screen**. It behaves like an app (dark theme, offline-tolerant progress via localStorage).

## The AI coach — two modes

| Where it runs | How the coach works | Cost |
|---|---|---|
| **claude.ai published artifact** | Built-in — viewer just needs a (free) Claude login | Free, counts against her Claude usage |
| **GitHub Pages (this repo)** | Needs an Anthropic API key from console.anthropic.com, pasted once into the app (stored only in her browser, sent only to api.anthropic.com) | Pay-per-use; coach questions cost fractions of a rupee |

Everything else (path, map, quizzes, mock, progress) works identically in both modes with zero setup.

**Later upgrade (optional):** a free Cloudflare Worker proxy holding the API key server-side, so no key ever lives in the browser. Good first Claude Code task.

## Maintaining content

- **Quiz bank:** the `QUIZ` array in `index.html`. Format: `{p:phase, q:'question', o:[4 options], a:correctIndex, x:'one-line explanation'}`.
- **Modules/links:** the `MODS` array. Format: `{id, ph, t:title, src:'sap|yt|lab|app|doc', min, why, url}`.
- **Translation map:** the `MAP` array: `['SQL Server thing','HANA thing','note']`.

## Link verification note (14 Jul 2026)

The HANA free-learning landscape changed hard in 2023–2025; these are baked into the app:

- **SAP HANA Academy YouTube channel closed Dec 2023** (videos made private). YouTube modules use curated search links + the SAP Developers channel instead.
- **openSAP shut down July 2024**; microlearning followed in 2025. Everything consolidated into **learning.sap.com** — the app's primary source.
- **C_HANATEC retired March 2024**, replaced by role-based **C_DBADM** (which absorbed C_HCADM/HANA Cloud admin). The mock exam targets C_DBADM. The new cert dropped deep HA/DR content — the app still teaches HSR properly because a mixed real-world estate needs it.

All SAP links were verified live on 14 Jul 2026.

## Claude Code handoff

```
Clone https://github.com/SensaiRAKA/Godawaris-Learning-Hub. Single-file app in index.html
(vanilla JS, no build). Tasks: (1) add N new questions to the QUIZ array following the
existing {p,q,o,a,x} shape, balanced across phases; (2) optional: create a Cloudflare
Worker that proxies POST /v1/messages to api.anthropic.com with the key in a Worker
secret, then point callClaude() at the Worker URL and delete the key-entry card.
Keep it single-file. Test: open index.html, run a phase quiz and the mock.
```
