#!/usr/bin/env python3
"""纯数值比对：value vs 参考范围 -> flag(high/low/normal/unknown) + borderline。
同一输入必然得到同一输出，不含随机、不含模型判断。

用法:
    python classify.py <parsed.json> [--thresholds config/thresholds.json] [--out 结果.json]
"""

import argparse
import json
import os
import sys

POSITIVE = {"阳性", "+", "++", "+++", "++++"}
NEGATIVE = {"阴性", "-", "--"}


def load_json(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def classify_item(item, cfg):
    eps = cfg.get("float_epsilon", 1e-9)
    ratio_range = cfg.get("borderline", {}).get("ratio_of_range", 0.05)
    ratio_single = cfg.get("borderline", {}).get("ratio_of_single_bound", 0.05)
    enabled = cfg.get("borderline", {}).get("enabled", True)

    value = item.get("value")
    lo, hi = item.get("ref_low"), item.get("ref_high")
    out = dict(item)

    if value is None:
        q = item.get("qualitative")
        if q in POSITIVE:
            out.update(flag_script="high", borderline=False, judge="qualitative")
            return out
        if q in NEGATIVE:
            out.update(flag_script="normal", borderline=False, judge="qualitative")
            return out
        out.update(flag_script="unknown", borderline=False, judge="no_value")
        return out

    if lo is None and hi is None:
        out.update(flag_script="unknown", borderline=False, judge="no_ref")
        return out

    flag, borderline = "normal", False
    if hi is not None and value > hi + eps:
        flag = "high"
        buf = (hi - lo) * ratio_range if lo is not None else abs(hi) * ratio_single
        borderline = enabled and abs(value - hi) <= buf + eps
    elif lo is not None and value < lo - eps:
        flag = "low"
        buf = (hi - lo) * ratio_range if hi is not None else abs(lo) * ratio_single
        borderline = enabled and abs(lo - value) <= buf + eps
    else:
        # 正常值贴近边界时也标注，供模型用"接近上限"措辞
        if hi is not None and abs(hi - value) <= ((hi - lo) * ratio_range if lo is not None else abs(hi) * ratio_single) + eps:
            borderline = enabled
        elif lo is not None and abs(value - lo) <= ((hi - lo) * ratio_range if hi is not None else abs(lo) * ratio_single) + eps:
            borderline = enabled

    out.update(flag_script=flag, borderline=bool(borderline), judge="value")

    report_flag = item.get("flag")
    if report_flag in ("high", "low") and report_flag != flag:
        out["flag_conflict"] = True
        out["needs_confirm"] = True
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("parsed")
    ap.add_argument("--thresholds", default=None)
    ap.add_argument("--out", default=None)
    args = ap.parse_args()

    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    cfg_path = args.thresholds or os.path.join(here, "config", "thresholds.json")
    cfg = load_json(cfg_path)
    data = load_json(args.parsed)

    items = [classify_item(i, cfg) for i in data.get("items", [])]
    counts = {"high": 0, "low": 0, "normal": 0, "unknown": 0, "borderline": 0}
    for i in items:
        counts[i["flag_script"]] = counts.get(i["flag_script"], 0) + 1
        if i.get("borderline"):
            counts["borderline"] += 1

    result = {
        "meta": data.get("meta", {}),
        "items": items,
        "counts": counts,
        "stats": {
            "total": len(items),
            "abnormal": counts["high"] + counts["low"],
            "unknown": counts["unknown"],
            "needs_confirm": sum(1 for i in items if i.get("needs_confirm")),
        },
        "config": cfg_path,
    }

    out = os.path.abspath(args.out) if args.out else os.path.splitext(args.parsed)[0] + ".classified.json"
    with open(out, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    print(json.dumps({"status": "ok", "out_path": out, "counts": counts,
                      "stats": result["stats"]}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
