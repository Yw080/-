#!/usr/bin/env python3
"""回归runner：同一份报告跑两遍，比对 RED 集合与行动顺序是否完全一致。

用法:
    python regress.py                 # 跑全部 fixtures，检查确定性
    python regress.py --update-baseline   # 记录/刷新基线
    python regress.py --strict        # 与基线不一致即判失败（默认也是失败，--strict 仅保留语义）

产出:
    逐份报告的 项数/红黄观/待核，以及「两次一致」「与基线一致」两列
退出码:
    0 全部稳定；1 有任何不一致
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def run(script, args):
    cmd = [sys.executable, os.path.join(HERE, script)] + args
    p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="ignore")
    if p.returncode not in (0, 3):
        raise RuntimeError(f"{script} 失败: {p.stderr.strip()[:400]}")


def pipeline(txt, workdir):
    parsed = os.path.join(workdir, "parsed.json")
    classified = os.path.join(workdir, "classified.json")
    graded = os.path.join(workdir, "graded.json")
    run("parse_report.py", [txt, "--out", parsed])
    run("classify.py", [parsed, "--out", classified])
    run("grade.py", [classified, "--out", graded])
    with open(graded, "r", encoding="utf-8") as f:
        return json.load(f)


def signature(g):
    return {
        "red": sorted(g.get("red_set", [])),
        "yellow": sorted(g.get("yellow_set", [])),
        "watch": sorted(g.get("watch_set", [])),
        "ordered": [[x["name"], x["grade"]] for x in g.get("ordered", [])],
        "unresolved": sorted(u.get("name") or "" for u in g.get("unresolved", [])),
        "counts": g.get("counts", {}),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fixtures", default=os.path.join(ROOT, "fixtures"))
    ap.add_argument("--baseline", default=os.path.join(ROOT, "fixtures", "baseline.json"))
    ap.add_argument("--update-baseline", action="store_true")
    ap.add_argument("--strict", action="store_true")
    args = ap.parse_args()

    files = sorted(f for f in os.listdir(args.fixtures) if f.lower().endswith(".txt"))
    if not files:
        print("fixtures 目录没有 .txt 报告")
        return 1

    baseline = {}
    if os.path.exists(args.baseline) and not args.update_baseline:
        with open(args.baseline, "r", encoding="utf-8") as f:
            baseline = json.load(f)

    tmp = tempfile.mkdtemp(prefix="hrac_regress_")
    rows, failures, new_baseline = [], [], {}
    try:
        for name in files:
            txt = os.path.join(args.fixtures, name)
            d1 = os.path.join(tmp, name + "_1")
            d2 = os.path.join(tmp, name + "_2")
            os.makedirs(d1, exist_ok=True)
            os.makedirs(d2, exist_ok=True)

            g1 = pipeline(txt, d1)
            g2 = pipeline(txt, d2)
            s1, s2 = signature(g1), signature(g2)
            stable = s1 == s2
            new_baseline[name] = s1

            if baseline:
                same_as_baseline = baseline.get(name) == s1
                if not same_as_baseline:
                    failures.append({"fixture": name, "why": "与基线不一致",
                                     "baseline_red": (baseline.get(name) or {}).get("red"),
                                     "now_red": s1["red"]})
            else:
                same_as_baseline = None

            if not stable:
                failures.append({"fixture": name, "why": "两次运行结果不一致"})

            rows.append({
                "fixture": name,
                "items": len(g1.get("items", [])),
                "red": s1["counts"].get("RED", 0),
                "yellow": s1["counts"].get("YELLOW", 0),
                "watch": s1["counts"].get("WATCH", 0),
                "unresolved": len(s1["unresolved"]),
                "stable": "OK" if stable else "FAIL",
                "baseline": "OK" if same_as_baseline else ("NEW" if same_as_baseline is None else "DIFF"),
                "red_set": ", ".join(s1["red"]) or "-",
            })
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    if args.update_baseline:
        os.makedirs(os.path.dirname(args.baseline), exist_ok=True)
        with open(args.baseline, "w", encoding="utf-8") as f:
            json.dump(new_baseline, f, ensure_ascii=False, indent=2, sort_keys=True)
        print("基线已写入: " + args.baseline)

    head = f"{'fixture':<26}{'项':>4}{'红':>4}{'黄':>4}{'观':>4}{'待核':>5}{'两次':>6}{'基线':>6}  RED"
    print(head)
    print("-" * len(head))
    for r in rows:
        print(f"{r['fixture']:<26}{r['items']:>4}{r['red']:>4}{r['yellow']:>4}{r['watch']:>4}"
              f"{r['unresolved']:>5}{r['stable']:>6}{r['baseline']:>6}  {r['red_set']}")

    if failures:
        print("\n失败项:")
        for f in failures:
            print(json.dumps(f, ensure_ascii=False))
        return 1
    print("\n全部稳定：RED 集合与顺序两次一致" + ("，且与基线一致" if baseline else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
