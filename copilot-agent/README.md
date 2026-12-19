# HANA DBA Coach: a Microsoft 365 Copilot agent

A ready-to-paste setup for an agent in **Microsoft 365 Copilot Agent Builder** that teaches SAP HANA DBA topics, quizzes, runs graded mock interviews and role-plays P1 incidents, using this app's own verified content as its knowledge.

The app stays the source of truth. The agent is a sparring partner: it talks, asks and grades, but it cannot run SQL. Anything it says about a view or parameter that is not in the knowledge files should be checked in the app or on help.sap.com.

## What to paste where

| Agent Builder field | Paste this | Limit (Microsoft Learn, checked 2026-12-19) |
|---|---|---|
| Name | `HANA DBA Coach` | 30 characters |
| Description | the text under "Description" below | 1,000 characters |
| Instructions | the whole of [`instructions.txt`](instructions.txt) (about 6,400 characters) | 8,000 characters |
| Knowledge | upload all 18 files from [`knowledge/`](knowledge/) | 20 uploaded files; .txt is accepted, .md is not |
| Starter prompts | the six under "Starter prompts" below | no minimum |

### Description

> SAP HANA DBA tutor, mock interviewer and P1 incident coach for HANA 2.0 and HANA Cloud interview prep. Teaches one topic at a time, quizzes, asks real interview questions and grades answers against must-say points, and runs incident role-plays on the triage, preserve, diagnose, fix, verify, prevent spine. Uses the Godawari HANA Mastery Studio notes as its source of truth and says so when something is not in them.

### Starter prompts

| Title | Prompt |
|---|---|
| Teach me a topic | Teach me the next topic in Stage 2 (Core Internals), one idea at a time, and check I understood before moving on. |
| Mock interview | Run a mock interview on Stage 5 (HA and DR). Start at L1 and get harder. Grade each answer against the must-say points. |
| P1 incident drill | Put me on a P1 bridge call. Pick an incident from Stage 3 and only show me evidence when I ask for the right check. |
| Quick quiz | Give me a 10-question quiz on backup and recovery. Keep score. |
| Explain like a senior | What is the difference between a weak and a strong answer to "Why does HANA need a delta store?" |
| 15-minute cram | I have an interview in 15 minutes. Run cram mode across all stages. |

## Setup steps (about 10 minutes, on the office laptop)

1. Download this folder: open `https://github.com/SensaiRAKA/Godawaris-Learning-Hub`, click **Code > Download ZIP**, unzip, and open `copilot-agent`.
2. Open Microsoft 365 Copilot (`https://copilot.cloud.microsoft` or the Copilot app). In the left pane choose **New agent** (sometimes under **Agents > Create agent**), then **Skip** the chat-style builder to go to the **Configure** tab.
3. Fill **Name**, **Description** and **Instructions** from the table above. Paste `instructions.txt` as is.
4. Under **Knowledge**, choose **Upload** and add all 18 `.txt` files from `knowledge/`. Wait until each shows as uploaded.
5. If there is a switch to **only use specified sources**, turn it on. Turn web search off for the first week; this keeps answers anchored to the notes and makes made-up view names less likely.
6. Add the six starter prompts.
7. Test on the right-hand **Try it** pane: start a mock interview and check that it quotes must-say points by question id (for example `iq_s2_7`). Then choose **Create**. Keep it private (do not share).
8. On the phone, open the Microsoft 365 Copilot app with the work account; the agent appears under Agents. Use the mic to answer out loud.

### If the knowledge upload is greyed out or the agent ignores the files

Uploaded files need a full Microsoft 365 Copilot licence, or pay-as-you-go billing enabled by IT. Copilot Chat on its own supports agents with instructions and public websites only. In that case the agent still works from `instructions.txt`, but it cannot grade against the must-say points by itself. Workaround: in a chat with the agent, attach the one interview-bank file for the stage being practised.

## What is in `knowledge/`

* `stageN-<name>-notes.txt` (8 files): every topic's why, concepts, how it works, deep dives, worked examples, verified commands, verified numbers, production failure patterns, do-nots, and weak-vs-strong answers.
* `stageN-<name>-interview-bank.txt` (8 files): all 160 interview questions with id, level, model answer, must-say points, follow-up and trap.
* `incidents-stages1-4.txt`, `incidents-stages5-8.txt`: the 24 P1 incidents with evidence checks, illustrative outputs, action outcomes, root cause, prevention, comms and a model narrative.

Excluded: the 48 items the app still flags for verification (8 commands, 11 numbers, 29 deep-dive or worked-example blocks). Note that a few OS and cluster commands from flagged items (`saptune solution verify HANA`, `crm_mon -rfn1`, `SAPHanaSR-showAttr`) still appear inside interview answers and incidents, which carry no flags of their own. The instructions tell the agent to point to OS vendor docs for those.

## Regenerating after content changes

Run from the repo root (Node with Playwright, and Python 3.11):

```bash
node copilot-agent/tools/export_data.js index.html copilot-agent/tools/data.json
python3 copilot-agent/tools/build_knowledge.py copilot-agent/tools/data.json copilot-agent/knowledge
```

Then re-upload the changed files in Agent Builder (remove the old copy first). `data.json` is git-ignored.
