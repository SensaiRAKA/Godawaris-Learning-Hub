"""Build the Copilot agent knowledge files from the app's exported data.

Python 3.11, ASCII only, standard library only.

Usage:
    node copilot-agent/tools/export_data.js index.html copilot-agent/tools/data.json
    python3 copilot-agent/tools/build_knowledge.py copilot-agent/tools/data.json copilot-agent/knowledge

Rules:
- Any item the app still flags for verification (v == 1) is left out.
- Output is plain .txt (Agent Builder accepts .txt; it does not accept .md).
- Two files per stage (notes, interview bank) plus two incident files = 18,
  under Agent Builder's 20 uploaded-file limit.
"""

import json
import sys
from pathlib import Path

LEVEL_NAMES = {1: "L1 (fundamentals)", 2: "L2 (operations)", 3: "L3 (senior / scenario)"}
RULE = "=" * 72
SUBRULE = "-" * 72


def verified(items):
    """Drop items the app flags as unverified."""
    return [x for x in (items or []) if not (isinstance(x, dict) and x.get("v") == 1)]


def as_list(value):
    if value is None:
        return []
    if isinstance(value, list):
        return value
    return [value]


def table_lines(tbl):
    out = []
    if not tbl:
        return out
    cap = tbl.get("cap")
    if cap:
        out.append("Table: " + cap)
    head = tbl.get("head") or []
    if head:
        out.append("  " + " | ".join(str(h) for h in head))
    for row in tbl.get("rows") or []:
        out.append("  " + " | ".join(str(c) for c in row))
    return out


def code_lines(code):
    if not code:
        return []
    lines = ["  Code:"]
    for ln in str(code).splitlines():
        lines.append("    " + ln)
    return lines


def topic_block(topic, iqs):
    title = topic["t"]
    tid = topic["id"]
    out = [RULE, "TOPIC " + tid + ": " + title, RULE, ""]

    out.append("Why interviewers ask about " + title + ":")
    out.append(topic.get("why", ""))
    out.append("")

    tldr = as_list(topic.get("tldr"))
    if tldr:
        out.append("Key points (" + title + "):")
        out.extend("- " + s for s in tldr)
        out.append("")

    concept = as_list(topic.get("concept"))
    if concept:
        out.append("Core concepts (" + title + "):")
        out.extend("- " + s for s in concept)
        out.append("")

    how = as_list(topic.get("how"))
    if how:
        out.append("How it works (" + title + "):")
        out.extend("- " + s for s in how)
        out.append("")

    for deep in verified(topic.get("deep")):
        out.append("Deep dive: " + deep.get("h", "") + " [topic " + tid + "]")
        if deep.get("tl"):
            out.append("In one line: " + deep["tl"])
        for para in as_list(deep.get("p")):
            out.append(para)
        out.extend(table_lines(deep.get("tbl")))
        out.extend(code_lines(deep.get("code")))
        chk = deep.get("chk")
        if chk:
            out.append("Self-check question: " + chk.get("q", ""))
            out.append("Self-check answer: " + chk.get("a", ""))
        out.append("")

    for ex in verified(topic.get("ex")):
        out.append("Worked example: " + ex.get("t", "") + " [topic " + tid + "]")
        if ex.get("ctx"):
            out.append("Situation: " + ex["ctx"])
        for n, step in enumerate(ex.get("steps") or [], start=1):
            out.append("Step " + str(n) + ": " + step.get("s", ""))
            out.extend(code_lines(step.get("code")))
        out.extend(table_lines(ex.get("tbl")))
        if ex.get("take"):
            out.append("Takeaway: " + ex["take"])
        out.append("")

    cmds = verified(topic.get("cmds"))
    if cmds:
        out.append("Verified commands (" + title + "):")
        for c in cmds:
            risk = c.get("risk", "")
            out.append("- Command: " + c.get("c", ""))
            out.append("  What it does: " + c.get("d", ""))
            if c.get("when"):
                out.append("  When to use: " + c["when"])
            out.append("  Runs in: " + str(c.get("run", "")) + "; environment: " + str(c.get("env", "")) + "; risk: " + str(risk))
        out.append("")

    nums = verified(topic.get("nums"))
    if nums:
        out.append("Verified numbers and defaults (" + title + "):")
        out.extend("- " + n.get("k", "") + ": " + str(n.get("val", "")) for n in nums)
        out.append("")

    wrong = topic.get("wrong") or []
    if wrong:
        out.append("What goes wrong in production (" + title + "):")
        for w in wrong:
            out.append("- Symptom: " + w.get("sym", ""))
            for cause in w.get("causes") or []:
                out.append("  Likely cause: " + cause)
            out.append("  First check: " + w.get("first", ""))
            out.append("  Fix: " + w.get("fix", ""))
        out.append("")

    dont = topic.get("dont") or []
    if dont:
        out.append("Do not (" + title + "):")
        out.extend("- " + s for s in dont)
        out.append("")

    probe = topic.get("probe") or []
    if probe:
        out.append("Weak answer vs strong answer (" + title + "):")
        for p in probe:
            out.append("- Question: " + p.get("q", ""))
            out.append("  Weak answer: " + p.get("weak", ""))
            out.append("  Strong answer: " + p.get("strong", ""))
            out.append("  Why the strong one wins: " + p.get("why", ""))
        out.append("")

    refs = topic.get("refs") or []
    if refs:
        out.append("Official references (" + title + "):")
        out.extend("- " + r.get("t", "") + ": " + r.get("url", "") for r in refs)
        out.append("")

    return out


def iq_section(topic, iqs):
    out = [RULE, "INTERVIEW QUESTIONS for topic " + topic["id"] + ": " + topic["t"], RULE, ""]
    for q in iqs:
        out.extend(iq_block(q))
    return out


def iq_block(q):
    out = []
    lvl = LEVEL_NAMES.get(q.get("lvl"), "L" + str(q.get("lvl")))
    out.append("Interview question " + q["id"] + " | level " + lvl + " | topic " + q.get("topic", ""))
    out.append("Question: " + q.get("q", ""))
    out.append("Model answer: " + q.get("ans", ""))
    out.append("MUST-SAY POINTS for " + q["id"] + " (grade the candidate against these):")
    out.extend("  * " + m for m in q.get("must") or [])
    for f in q.get("follow") or []:
        out.append("Follow-up question: " + f.get("q", ""))
        out.append("Follow-up answer: " + f.get("ans", ""))
    if q.get("trap"):
        out.append("Trap to listen for (an answer that fails): " + q["trap"])
    out.append("")
    return out


def stage_header(stage, kind, note):
    sid = stage["id"]
    return [
        "SAP HANA DBA " + kind + " - STAGE " + str(sid) + ": " + stage["name"],
        "Covers: " + stage.get("tag", ""),
        "Why this stage matters: " + stage.get("why", ""),
        "Source: Godawari's HANA Mastery Studio, https://sensairaka.github.io/Godawaris-Learning-Hub/",
        note,
        "",
    ]


def interview_file(stage, topics, iq_by_topic):
    note = ("Each question has a model answer and MUST-SAY POINTS. When grading, check the candidate's answer"
            " against the must-say points of that exact question id.")
    out = stage_header(stage, "INTERVIEW QUESTION BANK", note)
    for t in topics:
        out.extend(iq_section(t, iq_by_topic.get(t["id"], [])))
    return "\n".join(out) + "\n"


def stage_file(stage, topics, iq_by_topic, total_flags_dropped):
    sid = stage["id"]
    out = [
        "SAP HANA DBA STUDY NOTES - STAGE " + str(sid) + ": " + stage["name"],
        "Covers: " + stage.get("tag", ""),
        "Why this stage matters: " + stage.get("why", ""),
        "Source: Godawari's HANA Mastery Studio, https://sensairaka.github.io/Godawaris-Learning-Hub/",
        "Only verified content is included. Items the app still flags for verification were removed"
        " (" + str(total_flags_dropped) + " removed from this stage).",
        "",
    ]
    for t in topics:
        out.extend(topic_block(t, iq_by_topic.get(t["id"], [])))
    return "\n".join(out) + "\n"


def incidents_file(incidents, spine, stages, part):
    stage_name = {s["id"]: s["name"] for s in stages}
    out = [
        "SAP HANA DBA P1 INCIDENT ROLE-PLAY SCENARIOS - " + part,
        "Source: Godawari's HANA Mastery Studio, https://sensairaka.github.io/Godawaris-Learning-Hub/",
        "Use these to run incident role-plays. Command outputs below are illustrative teaching output written"
        " for the scenario, not captured from a real system. Reveal an output only when the candidate asks for"
        " that check.",
        "",
        "THE 6-STEP INCIDENT SPINE (grade every incident answer against this order):",
    ]
    out.extend("- " + s["k"] + ": " + s["d"] for s in spine)
    out.append("")
    for inc in incidents:
        out.append(RULE)
        out.append("INCIDENT " + inc["id"] + ": " + inc["t"] + " (stage " + str(inc["st"]) + ", " + stage_name.get(inc["st"], "") + ")")
        out.append(RULE)
        out.append("Opening scenario: " + inc.get("intro", ""))
        out.append("")
        out.append("Evidence checks the candidate can ask for:")
        key = set(inc.get("keyTools") or [])
        for tool in inc.get("tools") or []:
            tag = " (KEY CHECK)" if tool["id"] in key else ""
            out.append("- Check: " + tool.get("label", "") + tag)
            out.append("  Command: " + tool.get("cmd", ""))
            out.append("  Illustrative output:")
            for ln in str(tool.get("out", "")).splitlines():
                out.append("    " + ln)
        out.append("")
        out.append("Possible actions and what happens:")
        for fix in inc.get("fixes") or []:
            out.append("- Action: " + fix.get("label", "") + " -> " + str(fix.get("outcome", "")).upper())
            out.append("  Effect: " + fix.get("effect", ""))
        out.append("")
        for label, field in (("Root cause", "root"), ("Best prevention", "prevent"), ("Best stakeholder communication", "comms")):
            block = inc.get(field) or {}
            opts = block.get("opts") or []
            a = block.get("a")
            if opts and a is not None and 0 <= a < len(opts):
                out.append(label + ": " + opts[a])
                wrong = [o for i, o in enumerate(opts) if i != a]
                if wrong:
                    out.append("  Wrong answers candidates give: " + "; ".join(wrong))
        deb = inc.get("debrief") or {}
        ideal = deb.get("ideal") or []
        if ideal:
            out.append("Ideal sequence:")
            out.extend("  " + str(n) + ". " + s for n, s in enumerate(ideal, start=1))
        if deb.get("say"):
            out.append("Model interview narrative: " + deb["say"])
        out.append("")
    return "\n".join(out) + "\n"


def count_flags(topic):
    n = 0
    for field in ("deep", "ex", "cmds", "nums"):
        n += sum(1 for x in topic.get(field) or [] if isinstance(x, dict) and x.get("v") == 1)
    return n


def check_ascii(text, name):
    bad = [i for i, ch in enumerate(text) if ord(ch) > 127]
    if bad:
        snippet = text[max(0, bad[0] - 40): bad[0] + 40]
        raise SystemExit("non-ASCII in " + name + " near: " + repr(snippet))


def main():
    src = Path(sys.argv[1] if len(sys.argv) > 1 else "copilot-agent/tools/data.json")
    dst = Path(sys.argv[2] if len(sys.argv) > 2 else "copilot-agent/knowledge")
    dst.mkdir(parents=True, exist_ok=True)
    data = json.loads(src.read_text(encoding="utf-8"))

    iq_by_topic = {}
    for q in data["IQ"]:
        iq_by_topic.setdefault(q["topic"], []).append(q)

    report = []
    for stage in data["STAGES"]:
        topics = [t for t in data["TOPICS"] if t["st"] == stage["id"]]
        dropped = sum(count_flags(t) for t in topics)
        slug = stage["name"].lower().replace("&", "and").replace(" ", "-")
        slug = "".join(ch for ch in slug if ch.isalnum() or ch == "-")
        base = "stage" + str(stage["id"]) + "-" + slug
        notes = stage_file(stage, topics, iq_by_topic, dropped)
        bank = interview_file(stage, topics, iq_by_topic)
        n_iq = sum(len(iq_by_topic.get(t["id"], [])) for t in topics)
        for name, text, nt, nq, dr in ((base + "-notes.txt", notes, len(topics), 0, dropped),
                                       (base + "-interview-bank.txt", bank, 0, n_iq, 0)):
            check_ascii(text, name)
            (dst / name).write_text(text, encoding="ascii")
            report.append((name, len(text), nt, nq, dr))

    halves = (("stages 1-4", [i for i in data["INCIDENTS"] if i["st"] <= 4], "incidents-stages1-4.txt"),
              ("stages 5-8", [i for i in data["INCIDENTS"] if i["st"] >= 5], "incidents-stages5-8.txt"))
    for part, incs, name in halves:
        text = incidents_file(incs, data["SPINE"], data["STAGES"], part)
        check_ascii(text, name)
        (dst / name).write_text(text, encoding="ascii")
        report.append((name, len(text), 0, 0, 0))

    for name, size, nt, nq, dropped in report:
        print(name + ": " + str(size) + " chars, " + str(nt) + " topics, " + str(nq) + " IQs, " + str(dropped) + " flagged items dropped")


if __name__ == "__main__":
    main()
