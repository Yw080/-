#!/usr/bin/env python3
"""把化验单文件转成纯文本。只做抽取，不做任何数值判断。

用法:
    python extract_text.py <输入文件> [--out 输出.txt]
输出:
    stdout 打印 JSON: {"status": "ok|need_vision|fail", ...}
退出码:
    0 成功 / 3 需要视觉识别 / 4 抽取失败
"""

import argparse
import json
import os
import shutil
import subprocess
import sys

TEXT_EXT = {".txt", ".md", ".csv", ".tsv", ".log"}
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".bmp", ".tif", ".tiff", ".webp", ".heic"}


def read_plain(path):
    for enc in ("utf-8-sig", "utf-8", "gb18030", "utf-16"):
        try:
            with open(path, "r", encoding=enc) as f:
                return f.read(), enc
        except (UnicodeDecodeError, UnicodeError):
            continue
    raise RuntimeError("文本编码无法识别，请另存为 UTF-8 后重试")


def read_pdf(path):
    try:
        import fitz  # PyMuPDF
        doc = fitz.open(path)
        pages = [p.get_text("text") for p in doc]
        doc.close()
        text = "\n".join(pages)
        if text.strip():
            return text, "pymupdf", len(pages)
    except Exception:
        pass

    try:
        import pdfplumber
        with pdfplumber.open(path) as pdf:
            pages = [(p.extract_text() or "") for p in pdf.pages]
        text = "\n".join(pages)
        if text.strip():
            return text, "pdfplumber", len(pages)
    except Exception:
        pass

    exe = shutil.which("pdftotext")
    if exe:
        try:
            out = subprocess.run(
                [exe, "-layout", "-enc", "UTF-8", path, "-"],
                capture_output=True, timeout=120,
            )
            text = out.stdout.decode("utf-8", "ignore")
            if text.strip():
                return text, "pdftotext", text.count("\f") + 1
        except Exception:
            pass

    return "", "none", 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("input")
    ap.add_argument("--out", default=None)
    args = ap.parse_args()

    path = os.path.abspath(args.input)
    if not os.path.exists(path):
        print(json.dumps({"status": "fail", "reason": "文件不存在", "path": path}, ensure_ascii=False))
        return 4

    ext = os.path.splitext(path)[1].lower()
    result = {"status": "ok", "method": None, "source_type": None, "chars": 0,
              "pages": None, "text_path": None, "path": path}

    if ext in TEXT_EXT:
        text, enc = read_plain(path)
        result.update(method="plain:" + enc, source_type=ext.lstrip("."))
    elif ext == ".pdf":
        text, method, pages = read_pdf(path)
        result.update(method=method, pages=pages, source_type="pdf")
        if not text.strip():
            result.update(status="need_vision",
                          reason="PDF 无文本层（多为扫描件），需用视觉读图后把文字交给 parse_report.py")
            print(json.dumps(result, ensure_ascii=False))
            return 3
    elif ext in IMAGE_EXT:
        result.update(status="need_vision", method="vision-required", source_type="image",
                      reason="图片需先做视觉识别，把识别出的原始文字保存为 txt 再交给 parse_report.py")
        print(json.dumps(result, ensure_ascii=False))
        return 3
    else:
        result.update(status="fail", reason="不支持的文件类型: " + ext)
        print(json.dumps(result, ensure_ascii=False))
        return 4

    out = os.path.abspath(args.out) if args.out else os.path.splitext(path)[0] + ".extracted.txt"
    with open(out, "w", encoding="utf-8") as f:
        f.write(text)
    result.update(chars=len(text), text_path=out)
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
