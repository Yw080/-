#!/usr/bin/env python3
"""机械版卡片生成：只用脚本结果 + 固定解释表拼卡片，不调用模型。
供 GUI / 批处理等无法写文字的场景使用；措辞停留在现象层，不下结论。

用法:
    python build_card.py --graded graded.json [--classified classified.json] --out-dir 输出目录
产出:
    <out-dir>/card.md, <out-dir>/actions.json
"""

import argparse
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

DISCLAIMER = "> ⚠️ 本卡片为报告解读辅助，不构成诊断或用药建议，请以面诊医生意见为准。"

TIME_WINDOW = {"RED": "2 周内", "YELLOW": "1–3 个月内", "WATCH": "下次体检"}
OWNER = {"RED": "门诊", "YELLOW": "自己 + 门诊", "WATCH": "自己"}
TITLES = {"RED": "## 🔴 红灯项（尽快处理）", "YELLOW": "## 🟡 黄灯项（调整/复查）", "WATCH": "## ⚪ 可观察项"}


def load(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def load_cfg():
    p = os.path.join(ROOT, "config", "explanations.json")
    return load(p) if os.path.exists(p) else {"explain": {}, "department": {}}


def ref_text(item):
    lo, hi = item.get("ref_low"), item.get("ref_high")
    if lo is not None and hi is not None:
        return f"{fmt(lo)}–{fmt(hi)}"
    if hi is not None:
        return f"≤{fmt(hi)}"
    if lo is not None:
        return f"≥{fmt(lo)}"
    return ""


def fmt(v):
    if v is None:
        return ""
    return str(int(v)) if float(v).is_integer() else str(v)


def value_text(item):
    if item.get("qualitative"):
        return str(item["qualitative"])
    return f"{fmt(item.get('value'))} {item.get('unit') or ''}".strip()


def department(name, cfg):
    for key, dept in cfg.get("department", {}).items():
        if key in name:
            return dept
    return "全科或体检中心"


def explain(name, flag, cfg):
    if name in cfg.get("explain", {}):
        return cfg["explain"][name]
    arrow = "高于参考上限" if flag == "high" else "低于参考下限"
    return [f"这项指标{arrow}", "饮食、作息、近期身体状况"]


def action_for(item, cfg):
    name, grade, flag = item["name"], item["grade"], item["flag"]
    if grade == "RED":
        return f"带报告到{department(name, cfg)}门诊，评估{name}异常的原因"
    if grade == "YELLOW":
        factors = explain(name, flag, cfg)[1]
        short = factors.split("、")[0]
        return f"复查{name}，同时调整与{short}相关的习惯"
    return f"记录{name}，下次体检看趋势"


def build(graded, classified, cfg):
    items = graded.get("items", [])
    meta = graded.get("meta", {}) or {}
    unresolved = graded.get("unresolved", []) or []
    counts = graded.get("counts", {})
    normal = (classified or {}).get("counts", {}).get("normal", 0)
    total = (classified or {}).get("stats", {}).get("total") or (len(items) + len(unresolved) + normal)

    red, yellow, watch = counts.get("RED", 0), counts.get("YELLOW", 0), counts.get("WATCH", 0)

    lines = ["# 体检报告行动卡片", "", DISCLAIMER, ""]
    who = []
    if meta.get("age"):
        who.append(f"{meta['age']} 岁")
    if meta.get("sex"):
        who.append(meta["sex"] + "性")
    if meta.get("history"):
        who.append(f"既往有{meta['history']}")
    tail = "，".join(who)
    lines.append(f"**报告概况**：共识别 {total} 项，异常 {len(items)} 项"
                 f"（红灯 {red} / 黄灯 {yellow} / 可观察 {watch}）。" + (f"受检人 {tail}。" if tail else ""))
    lines.append("")

    actions, k = [], 1
    for grade in ("RED", "YELLOW", "WATCH"):
        group = [i for i in items if i.get("grade") == grade]
        if not group:
            continue
        lines += [TITLES[grade], ""]
        for it in group:
            name = it["name"]
            val = value_text(it)
            ref = ref_text(it)
            exp, fac = explain(name, it.get("flag"), cfg)
            act = action_for(it, cfg)
            line = f"- **{name}**：{val}"
            if ref:
                line += f"（参考 {ref}）"
            line += f" → {exp}"
            if grade != "WATCH":
                line += f"，多与{fac}有关"
            line += f" → **建议**：{act}｜{TIME_WINDOW[grade]}｜{OWNER[grade]}"
            lines.append(line)
            g = {"priority": k, "item": name, "grade": grade,
                 "action": act, "time_window": TIME_WINDOW[grade], "owner": OWNER[grade]}
            actions.append(g)
            k += 1
        lines.append("")

    if unresolved:
        lines += ["## ✅ 待核对项", ""]
        for u in unresolved:
            why = {"ref_missing_or_unparsed": "该行没有给出参考范围",
                   "low_confidence": "这行识别存疑，可能是串列或缺字段",
                   "flag_conflict": "报告箭头与数值方向相反"}.get(u.get("reason"), "信息不足")
            vt = f"{fmt(u.get('value'))} {u.get('unit') or ''}".strip()
            lines.append(f"- **{u.get('name')}**：{vt}，{why}，建议对照原报告核对后再判断。")
        lines.append("")

    if actions:
        lines += ["## 📋 下一步行动清单", "", "| 优先级 | 动作 | 时间窗 | 谁来做 |", "|---|---|---|---|"]
        for a in actions:
            lines.append(f"| {a['priority']} | {a['action']} | {a['time_window']} | {a['owner']} |")
        lines.append("")

    questions = []
    for it in [i for i in items if i.get("grade") in ("RED", "YELLOW")][:4]:
        ref = ref_text(it)
        questions.append(f"{it['name']} {value_text(it)}" + (f"（参考 {ref}）" if ref else "")
                         + "，需要进一步检查吗？")
    if len(questions) < 3 and actions:
        questions.append("这几项同时偏离，是否需要一起复查，下次复查该隔多久？")
    while len(questions) < 3:
        questions.append("本次报告是否需要补充检查项目？")
    lines += ["## ❓ 带给医生的问题清单", ""]
    for i, q in enumerate(questions, 1):
        lines.append(f"{i}. {q}")
    lines.append("")
    lines += ["## 正常项汇总", "",
              f"其余 {normal} 项在参考范围内，保持现有习惯即可。" if normal else "本次未识别到落在参考范围内的项目。"]

    return "\n".join(lines) + "\n", {
        "actions": actions,
        "questions": questions,
        "normal_summary": f"其余 {normal} 项在参考范围内" if normal else "无正常项",
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--graded", required=True)
    ap.add_argument("--classified", default=None)
    ap.add_argument("--out-dir", default=None)
    args = ap.parse_args()

    graded = load(args.graded)
    classified = load(args.classified) if args.classified and os.path.exists(args.classified) else None
    cfg = load_cfg()
    md, acts = build(graded, classified, cfg)

    out_dir = args.out_dir or os.path.dirname(os.path.abspath(args.graded))
    os.makedirs(out_dir, exist_ok=True)
    card = os.path.join(out_dir, "card.md")
    actions = os.path.join(out_dir, "actions.json")
    with open(card, "w", encoding="utf-8") as f:
        f.write(md)
    with open(actions, "w", encoding="utf-8") as f:
        json.dump(acts, f, ensure_ascii=False, indent=2)

    print(json.dumps({"status": "ok", "card": card, "actions": actions,
                      "counts": graded.get("counts", {}),
                      "actions_n": len(acts["actions"])}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
