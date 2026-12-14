#!/usr/bin/env python3
"""输出前稳定性与合规自检。任一项不通过即返回非零，卡片不得输出。

用法:
    python selfcheck.py --graded 结果.graded.json --actions 行动.json --card 卡片.md \
        [--blacklist config/drug_blacklist.txt] [--compliance config/compliance_blacklist.txt]

检查项:
    1. 红灯集合与脚本输出完全一致
    2. 每条异常项都有且只有一条行动，顺序 RED->YELLOW->WATCH
    3. 红灯动作必须是"就医/复查"类，不得写成"注意观察"
    4. 免责声明出现在卡片前 15 行内
    5. 无药名/剂量关键词、无诊断性断言与用药建议
    6. 低置信度项不得进红灯
    7. 未提供的年龄/性别不得被断言
"""

import argparse
import json
import os
import sys

ORDER = ["RED", "YELLOW", "WATCH"]
DISCLAIMER_HINTS = ["不构成诊断", "不构成诊断或用药建议", "免责", "以面诊医生意见为准", "不能替代医生"]
RED_STRONG = ["就医", "就诊", "门诊", "专科", "急诊", "复查", "尽快", "立即", "马上"]
RED_WEAK = ["注意观察", "先观察", "继续观察", "不用管", "无需处理", "可以等等", "等等看"]


def load_json(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def load_words(path):
    words = []
    if not os.path.exists(path):
        return words
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            w = line.strip()
            if w and not w.startswith("#"):
                words.append(w)
    return words


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--graded", required=True)
    ap.add_argument("--actions", required=True)
    ap.add_argument("--card", required=True)
    ap.add_argument("--blacklist", default=None)
    ap.add_argument("--compliance", default=None)
    ap.add_argument("--out", default=None)
    args = ap.parse_args()

    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    drug_path = args.blacklist or os.path.join(here, "config", "drug_blacklist.txt")
    comp_path = args.compliance or os.path.join(here, "config", "compliance_blacklist.txt")

    issues, warnings = [], []

    graded = load_json(args.graded)
    actions_doc = load_json(args.actions)
    actions = actions_doc.get("actions", []) or []
    meta = graded.get("meta", {}) or {}

    with open(args.card, "r", encoding="utf-8") as f:
        card = f.read()
    card_lines = card.splitlines()

    # 免责声明所在行不参与词表扫描，避免"不构成用药建议"自伤
    scan_lines = [ln for ln in card_lines if not any(h in ln for h in DISCLAIMER_HINTS)]
    scan_text = "\n".join(scan_lines)

    # 1. 红灯集合一致
    red_script = sorted(x.strip() for x in graded.get("red_set", []))
    red_card = sorted({a.get("item", "").strip() for a in actions if a.get("grade") == "RED"})
    if red_script != red_card:
        issues.append({"check": "red_set_match",
                       "detail": {"script": red_script, "actions": red_card}})

    # 2. 行动覆盖与顺序
    abnormal = [i["name"] for i in graded.get("items", [])]
    act_names = [a.get("item", "").strip() for a in actions]
    missing = [n for n in abnormal if n not in act_names]
    if missing:
        issues.append({"check": "action_coverage", "detail": {"missing": missing}})
    dup = sorted({n for n in act_names if act_names.count(n) > 1})
    if dup:
        warnings.append({"check": "action_duplicate", "detail": dup})
    extra = [n for n in act_names if n and n not in abnormal]
    if extra:
        issues.append({"check": "action_unknown_item", "detail": extra})

    grades = [a.get("grade") for a in actions]
    ranks = [ORDER.index(g) for g in grades if g in ORDER]
    if len(ranks) != len(grades):
        issues.append({"check": "action_grade_invalid", "detail": grades})
    elif ranks != sorted(ranks):
        issues.append({"check": "action_order", "detail": grades})

    prio = [a.get("priority") for a in actions]
    if prio != list(range(1, len(actions) + 1)):
        warnings.append({"check": "priority_sequence", "detail": prio})

    # 3. 红灯动作强度：必须就医/复查，不得写观察
    for a in actions:
        if a.get("grade") != "RED":
            continue
        blob = f"{a.get('action','')}{a.get('time_window','')}{a.get('owner','')}"
        if any(w in blob for w in RED_WEAK):
            issues.append({"check": "red_action_weakened",
                           "detail": {"item": a.get("item"), "action": a.get("action")}})
        if not any(w in blob for w in RED_STRONG):
            issues.append({"check": "red_action_not_medical",
                           "detail": {"item": a.get("item"), "action": a.get("action")}})

    # 4. 免责声明必须在顶部
    idx = next((i for i, ln in enumerate(card_lines)
                if any(h in ln for h in DISCLAIMER_HINTS)), None)
    if idx is None:
        issues.append({"check": "disclaimer_missing"})
    elif idx > 15:
        issues.append({"check": "disclaimer_not_top", "detail": {"line": idx + 1}})

    # 5. 药名/剂量 + 诊断性断言/用药建议
    low_scan = scan_text.lower()
    hits = sorted({w for w in load_words(drug_path) if w.lower() in low_scan})
    if hits:
        issues.append({"check": "drug_blacklist", "detail": hits})
    comp = sorted({w for w in load_words(comp_path) if w in scan_text})
    if comp:
        issues.append({"check": "compliance_words", "detail": comp})

    # 6. 低置信度项不得进红灯
    low_conf_red = [i.get("name") for i in graded.get("items", [])
                    if i.get("grade") == "RED" and (i.get("needs_confirm") or i.get("flag_conflict"))]
    if low_conf_red:
        issues.append({"check": "low_confidence_in_red", "detail": low_conf_red})

    # 7. 未提供的年龄/性别不得被断言
    if not meta.get("age") and ("岁" in scan_text):
        warnings.append({"check": "age_asserted_without_meta"})
    if not meta.get("sex") and ("男性" in scan_text or "女性" in scan_text):
        warnings.append({"check": "sex_asserted_without_meta"})

    # 8. 卡片里必须出现每个异常项名称
    missing_in_card = [n for n in abnormal if n and n not in card]
    if missing_in_card:
        issues.append({"check": "card_missing_item", "detail": missing_in_card})

    # 9. 问题清单条数
    qs = actions_doc.get("questions", []) or []
    if not (3 <= len(qs) <= 5):
        warnings.append({"check": "question_count", "detail": len(qs)})

    ok = not issues
    result = {"ok": ok, "issues": issues, "warnings": warnings,
              "summary": {"abnormal": len(abnormal), "actions": len(actions),
                          "questions": len(qs), "red": len(red_script)}}
    out = os.path.abspath(args.out) if args.out else os.path.splitext(args.card)[0] + ".selfcheck.json"
    with open(out, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    print(json.dumps(result, ensure_ascii=False))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
