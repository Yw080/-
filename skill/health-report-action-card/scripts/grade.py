#!/usr/bin/env python3
"""等级映射：按 rules.json 把 (项目名, flag, borderline) 映射到 RED/YELLOW/WATCH。
规则全部来自配置文件，不写死在脚本或模型提示里。

用法:
    python grade.py <classified.json> [--rules config/rules.json] [--out 结果.json]
"""

import argparse
import json
import os
import sys

ORDER = ["RED", "YELLOW", "WATCH"]


def load_json(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def build_index(rules):
    """key -> rule；alias -> key"""
    idx = {k: v for k, v in rules.items()}
    alias = {}
    for k, v in rules.items():
        for a in v.get("aliases", []) or []:
            alias[a.strip().upper()] = k
    return idx, alias


def resolve(name, idx, alias):
    name = (name or "").strip()
    if name in idx:
        return name, idx[name]
    up = name.upper()
    if up in alias:
        k = alias[up]
        return k, idx[k]
    best = None
    for k in idx:
        if k and (k in name or name in k) and len(k) >= 2:
            if best is None or len(k) > len(best):
                best = k
    for a, k in alias.items():
        if a and a in up and len(a) >= 2:
            if best is None or len(a) > len(best):
                best = k
    if best:
        return best, idx[best]
    return None, None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("classified")
    ap.add_argument("--rules", default=None)
    ap.add_argument("--out", default=None)
    args = ap.parse_args()

    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    rules_path = args.rules or os.path.join(here, "config", "rules.json")
    cfg = load_json(rules_path)
    idx, alias = build_index(cfg.get("rules", {}))
    default_grade = cfg.get("default_grade", "WATCH")
    data = load_json(args.classified)

    graded, unresolved = [], []
    counts = {"RED": 0, "YELLOW": 0, "WATCH": 0}

    for item in data.get("items", []):
        flag = item.get("flag_script")
        # 识别置信度低 / 箭头与数值冲突：一律不进等级体系，只进待核对项
        if item.get("needs_confirm") or item.get("flag_conflict"):
            unresolved.append({
                "name": item.get("name"), "value": item.get("value"),
                "unit": item.get("unit"), "ref_low": item.get("ref_low"),
                "ref_high": item.get("ref_high"),
                "reason": "low_confidence" if item.get("needs_confirm") else "flag_conflict",
                "needs_confirm": True, "section": item.get("section"),
            })
            continue
        if flag in ("unknown", None):
            unresolved.append({
                "name": item.get("name"), "value": item.get("value"),
                "unit": item.get("unit"), "ref_low": item.get("ref_low"),
                "ref_high": item.get("ref_high"), "reason": "ref_missing_or_unparsed",
                "needs_confirm": item.get("needs_confirm", False), "section": item.get("section"),
            })
            continue
        if flag == "normal":
            continue

        state = ("borderline_" + flag) if item.get("borderline") else flag
        key, rule = resolve(item.get("name", ""), idx, alias)
        grade = rule.get(state) if rule else None
        rule_missing = grade is None
        if rule_missing:
            grade = default_grade

        entry = {
            "name": item.get("name"), "value": item.get("value"), "unit": item.get("unit"),
            "ref_low": item.get("ref_low"), "ref_high": item.get("ref_high"),
            "ref_text": item.get("ref_text"), "flag": flag, "borderline": bool(item.get("borderline")),
            "state": state, "matched_rule": key, "grade": grade, "rule_missing": rule_missing,
            "section": item.get("section"), "qualitative": item.get("qualitative"),
            "needs_confirm": bool(item.get("needs_confirm")),
            "flag_conflict": bool(item.get("flag_conflict")),
        }
        counts[grade] = counts.get(grade, 0) + 1
        graded.append(entry)

    graded.sort(key=lambda x: (ORDER.index(x["grade"]), x["name"]))
    red = [g["name"] for g in graded if g["grade"] == "RED"]
    yellow = [g["name"] for g in graded if g["grade"] == "YELLOW"]
    watch = [g["name"] for g in graded if g["grade"] == "WATCH"]

    result = {
        "meta": data.get("meta", {}),
        "items": graded,
        "unresolved": unresolved,
        "red_set": sorted(red),
        "yellow_set": sorted(yellow),
        "watch_set": sorted(watch),
        "ordered": [{"name": g["name"], "grade": g["grade"]} for g in graded],
        "counts": counts,
        "rule_missing": [g["name"] for g in graded if g["rule_missing"]],
        "rules_path": rules_path,
    }

    out = os.path.abspath(args.out) if args.out else os.path.splitext(args.classified)[0] + ".graded.json"
    with open(out, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    print(json.dumps({"status": "ok", "out_path": out, "counts": counts,
                      "unresolved": len(unresolved), "rule_missing": result["rule_missing"]},
                     ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
