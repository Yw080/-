#!/usr/bin/env python3
"""化验单文本 -> 结构化 JSON。数值抽取全部由脚本完成，模型不参与。

用法:
    python parse_report.py <文本文件> [--out 结果.json] [--source-type pdf|image|text]

输出 JSON:
    {"meta": {...}, "items": [...], "stats": {...}}
每项字段:
    name, value, qualitative, unit, ref_low, ref_high, ref_text,
    flag(报告箭头 high/low/null), ref_missing, needs_confirm, section, raw
"""

import argparse
import json
import os
import re
import sys

NUM = r"-?\d+(?:\.\d+)?"
RANGE_RE = re.compile(r"(" + NUM + r")\s*(?:-|~|–|—|－|至|--|—)\s*(" + NUM + r")")
UPPER_RE = re.compile(r"(?:<|≤|＜|小于)\s*(" + NUM + r")")
LOWER_RE = re.compile(r"(?:>|≥|＞|大于)\s*(" + NUM + r")")
NUM_RE = re.compile(NUM)
QUAL_RE = re.compile(r"^(阴性|阳性|弱阳性|可疑|±|\+{1,4}|-{1,2})$")

META_PATTERNS = {
    "age": re.compile(r"年龄\s*[:：]?\s*(\d{1,3})"),
    "sex": re.compile(r"性别\s*[:：]?\s*(男|女)"),
    "history": re.compile(r"(?:既往史|病史|慢性病)\s*[:：]\s*([^\s|；;]{2,40})"),
    "report_date": re.compile(r"(?:体检日期|报告日期|采样日期|检查日期)\s*[:：]?\s*(\d{4}[-/年]\d{1,2}[-/月]\d{1,2})"),
}

SKIP_PATTERNS = [
    re.compile(r"姓\s*名"), re.compile(r"科\s*室"), re.compile(r"医\s*生"), re.compile(r"床\s*号"),
    re.compile(r"条\s*码"), re.compile(r"编\s*号"), re.compile(r"标本"), re.compile(r"采样"),
    re.compile(r"联系电话"), re.compile(r"地\s*址"), re.compile(r"备\s*注"), re.compile(r"审核者"),
    re.compile(r"检验者"), re.compile(r"^项\s*目"), re.compile(r"^序\s*号"),
]

SECTION_NAMES = {
    "血常规", "尿常规", "大便常规", "肝功能", "肾功能", "血脂", "血脂四项", "血糖", "空腹血糖",
    "甲状腺功能", "甲功三项", "电解质", "心肌酶", "肿瘤标志物", "血生化", "生化全套",
    "一般检查", "内科", "外科", "眼科", "耳鼻喉", "妇科", "心电图", "腹部超声", "胸部",
}

FLAG_TOKENS = {
    "↑": "high", "⇡": "high", "H": "high", "h": "high", "高": "high", "偏高": "high",
    "↓": "low", "⇣": "low", "L": "low", "l": "low", "低": "low", "偏低": "low",
}

UNIT_CHARS = re.compile(r"[A-Za-zμ%‰^ ]|10\^?\d")


def normalize(line: str) -> str:
    line = line.replace("\u3000", " ").replace("：", ":").replace("，", ",")
    line = line.replace("％", "%").replace("（", "(").replace("）", ")")
    return re.sub(r"[ \t]+$", "", line)


def to_float(s):
    try:
        return float(s)
    except (TypeError, ValueError):
        return None


def split_cells(line: str):
    cells = [c.strip() for c in re.split(r"\s{2,}|\t+|\|+", line) if c.strip()]
    return cells


def parse_ref(text: str):
    """返回 (low, high, ref_text)"""
    m = RANGE_RE.search(text)
    if m:
        lo, hi = to_float(m.group(1)), to_float(m.group(2))
        if lo is not None and hi is not None:
            if lo > hi:
                lo, hi = hi, lo
            if lo < 1900:  # 排除被当成区间的日期
                return lo, hi, m.group(0).strip()
    m = UPPER_RE.search(text)
    if m:
        hi = to_float(m.group(1))
        if hi is not None:
            return None, hi, m.group(0).strip()
    m = LOWER_RE.search(text)
    if m:
        lo = to_float(m.group(1))
        if lo is not None:
            return lo, None, m.group(0).strip()
    return None, None, None


def detect_flag(text: str):
    t = text.strip()
    if not t:
        return None
    if t in FLAG_TOKENS:  # H/L 这类单字母必须整格相等，避免 mmol/L 误判
        return FLAG_TOKENS[t]
    if t in {"↑", "↓", "⇡", "⇣", "偏高", "偏低", "*"}:
        return FLAG_TOKENS.get(t)
    return None


def looks_like_unit(s: str) -> bool:
    if not s or NUM_RE.fullmatch(s):
        return False
    if QUAL_RE.match(s):
        return False
    return bool(UNIT_CHARS.search(s)) and len(s) <= 16


def is_skip_line(line: str) -> bool:
    for p in SKIP_PATTERNS:
        if p.search(line):
            if "参考" in line and "项目" in line:
                return True
            if p.pattern.startswith("^项"):
                return True
            return True
    return False


def parse_structured(cells, section, raw):
    """按列切分后的主路径"""
    ref_idx = None
    ref_low = ref_high = ref_text = None
    for i in range(len(cells) - 1, 0, -1):
        lo, hi, txt = parse_ref(cells[i])
        if txt and (lo is not None or hi is not None):
            ref_idx, ref_low, ref_high, ref_text = i, lo, hi, txt
            break

    flag = None
    flag_idx = None
    for i in range(len(cells) - 1, 0, -1):
        if i == ref_idx:
            continue
        f = detect_flag(cells[i])
        if f:
            flag, flag_idx = f, i
            break

    value_idx, value, qualitative = None, None, None
    limit = min([x for x in (ref_idx, flag_idx) if x is not None] or [len(cells)])
    for i in range(1, limit):
        cell = cells[i]
        if NUM_RE.fullmatch(cell):
            value, value_idx = to_float(cell), i
            break
        if QUAL_RE.match(cell):
            qualitative, value_idx = cell, i
            break

    if value_idx is None:
        return None

    unit = None
    for i in range(value_idx + 1, limit):
        if looks_like_unit(cells[i]):
            unit = cells[i]
            break

    name = " ".join(cells[:value_idx]).strip(" :·.、-")
    name = re.sub(r"^[\(\（]?\d{1,3}[\)\）]?[\.、\s]+", "", name)
    if not name:
        return None
    return {
        "name": name, "value": value, "qualitative": qualitative, "unit": unit,
        "ref_low": ref_low, "ref_high": ref_high, "ref_text": ref_text,
        "flag": flag, "section": section, "raw": raw,
    }


def parse_freetext(line, section, raw):
    """单空格/无分隔的兜底路径"""
    norm = normalize(line)
    lo, hi, ref_txt = parse_ref(norm)
    body = norm
    if ref_txt:
        body = norm.replace(ref_txt, " ")
    body = UPPER_RE.sub(" ", body)
    body = LOWER_RE.sub(" ", body)
    if RANGE_RE.search(body):
        body = RANGE_RE.sub(" ", body)

    flag = None
    for token, f in FLAG_TOKENS.items():
        if re.search(r"(?:^|\s)" + re.escape(token) + r"(?:\s|$)", norm):
            flag = f
            break
    body = re.sub(r"[↑↓⇡⇣]", " ", body)
    body = re.sub(r"\s(?:H|L|h|l|偏高|偏低|高|低)\s*$", " ", body)

    m = re.match(r"^\s*(\d{1,3}[\.、\s]+)?([^\d]{2,40}?)\s+(" + NUM + r"|阴性|阳性|弱阳性|±|\+{1,4})", body)
    if not m:
        return None
    name = re.sub(r"^[\(\（]?\d{1,3}[\)\）]?[\.、\s]+", "", m.group(2)).strip(" :·.、-")
    token = m.group(3)
    value = to_float(token)
    qualitative = None if value is not None else token
    if value is None and qualitative is None:
        return None
    rest = body[m.end():].strip()
    unit = None
    mu = re.match(r"^([A-Za-zμ%‰][A-Za-zμ%‰0-9^/\*\s\.\-]{0,14})", rest)
    if mu:
        cand = mu.group(1).strip()
        if looks_like_unit(cand):
            unit = cand
    if not name:
        return None
    return {
        "name": name, "value": value, "qualitative": qualitative, "unit": unit,
        "ref_low": lo, "ref_high": hi, "ref_text": ref_txt,
        "flag": flag, "section": section, "raw": raw,
    }


def parse_text(text: str, source_type="text"):
    items, meta = [], {"age": None, "sex": None, "history": None,
                       "report_date": None, "source_type": source_type}
    section = None
    lines = text.splitlines()

    for line in lines:
        raw = line.strip()
        if not raw or raw.startswith("#"):
            continue
        norm = normalize(raw)

        for key, pat in META_PATTERNS.items():
            m = pat.search(norm)
            if m and meta.get(key) is None:
                val = m.group(1)
                meta[key] = int(val) if key == "age" else val

        if is_skip_line(norm):
            continue

        cells = split_cells(norm)
        joined = "".join(cells)
        if joined in SECTION_NAMES or (len(cells) == 1 and len(joined) <= 8 and not NUM_RE.search(joined)):
            if joined in SECTION_NAMES or joined.endswith(":"):
                section = joined.rstrip(":")
                continue

        item = None
        if len(cells) >= 3:
            item = parse_structured(cells, section, raw)
        if item is None:
            item = parse_freetext(norm, section, raw)
        if item is None:
            continue

        item["ref_missing"] = item["ref_low"] is None and item["ref_high"] is None
        conf = 0
        conf += 1 if len(item["name"]) >= 2 else 0
        conf += 1 if (item["value"] is not None or item["qualitative"]) else 0
        conf += 1 if not item["ref_missing"] else 0
        conf += 1 if item["unit"] else 0
        item["needs_confirm"] = conf < 3
        # 定性项目自带给定性参考（阴性）时，缺失数值型参考范围不算低置信
        if item.get("qualitative") in ("阳性", "阴性") and "阴性" in raw:
            item["needs_confirm"] = False
        item["_conf"] = conf
        items.append(item)

    # 同名项目去重标记
    seen = {}
    for it in items:
        seen[it["name"]] = seen.get(it["name"], 0) + 1
    for it in items:
        if seen[it["name"]] > 1:
            it["needs_confirm"] = True
        it.pop("_conf", None)

    stats = {
        "total": len(items),
        "ref_missing": sum(1 for i in items if i["ref_missing"]),
        "needs_confirm": sum(1 for i in items if i["needs_confirm"]),
    }
    return {"meta": meta, "items": items, "stats": stats}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("input")
    ap.add_argument("--out", default=None)
    ap.add_argument("--source-type", default="text")
    args = ap.parse_args()

    path = os.path.abspath(args.input)
    if not os.path.exists(path):
        print(json.dumps({"status": "fail", "reason": "文件不存在: " + path}, ensure_ascii=False))
        return 4

    with open(path, "r", encoding="utf-8", errors="ignore") as f:
        text = f.read()
    result = parse_text(text, args.source_type)
    result["status"] = "ok" if result["items"] else "empty"

    out = os.path.abspath(args.out) if args.out else os.path.splitext(path)[0] + ".parsed.json"
    with open(out, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    result["out_path"] = out
    preview = {k: v for k, v in result.items() if k != "items"}
    print(json.dumps(preview, ensure_ascii=False))
    return 0 if result["items"] else 3


if __name__ == "__main__":
    sys.exit(main())
