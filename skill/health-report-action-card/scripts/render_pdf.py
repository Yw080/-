#!/usr/bin/env python3
"""把 Markdown 卡片渲染成 PDF（A4，含中文字体）。
只负责排版，不改变卡片内容；依赖 Pillow。

用法:
    python render_pdf.py <卡片.md> [--out 卡片.pdf]
"""

import argparse
import os
import re
import sys

from PIL import Image, ImageDraw, ImageFont

DPI = 150
W, H = int(8.27 * DPI), int(11.69 * DPI)
MARGIN = int(0.72 * DPI)
CONTENT_W = W - 2 * MARGIN

FONT_CANDIDATES = [
    (r"C:\Windows\Fonts\msyhbd.ttc", r"C:\Windows\Fonts\msyh.ttc"),
    (r"C:\Windows\Fonts\msyhbd.ttf", r"C:\Windows\Fonts\msyh.ttf"),
    (r"C:\Windows\Fonts\simhei.ttf", r"C:\Windows\Fonts\simsun.ttc"),
    ("/System/Library/Fonts/PingFang.ttc", "/System/Library/Fonts/PingFang.ttc"),
    ("/usr/share/fonts/truetype/wqy/wqy-microhei.ttc", "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc"),
]

INK = (34, 34, 34)
GRAY = (110, 110, 110)
LIGHT = (245, 245, 245)
RED = (200, 45, 45)
AMBER = (196, 132, 20)
SLATE = (90, 100, 115)
GREEN = (35, 140, 80)

EMOJI = {
    "🔴": ("", RED), "🟡": ("", AMBER), "⚪": ("", SLATE), "✅": ("", GREEN),
    "⚠️": ("", AMBER), "⚠": ("", AMBER), "📋": ("", INK), "❓": ("", SLATE),
    "🟢": ("", GREEN), "➡️": ("→", INK), "➡": ("→", INK),
}
EMOJI_CHARS = "".join(EMOJI.keys())


def strip_emoji(text):
    for k in sorted(EMOJI.keys(), key=len, reverse=True):
        text = text.replace(k, "")
    return text.strip()


def pick_fonts():
    for bold, reg in FONT_CANDIDATES:
        if os.path.exists(bold) and os.path.exists(reg):
            return bold, reg
    raise RuntimeError("未找到可用中文字体，请安装微软雅黑/黑体后重试")


BOLD_PATH, REG_PATH = pick_fonts()
_cache = {}


def font(size, bold=False):
    key = (size, bold)
    if key not in _cache:
        _cache[key] = ImageFont.truetype(BOLD_PATH if bold else REG_PATH, size)
    return _cache[key]


def clean_inline(text):
    """返回 [(片段, 是否加粗)]，并替换 emoji"""
    for k, (v, _) in EMOJI.items():
        text = text.replace(k, v)
    parts = re.split(r"(\*\*.+?\*\*)", text)
    runs = []
    for p in parts:
        if not p:
            continue
        if p.startswith("**") and p.endswith("**") and len(p) > 4:
            runs.append((p[2:-2], True))
        else:
            runs.append((p, False))
    return runs


def line_width(runs, size, bold):
    return sum(font(size, b or bold).getlength(t) for t, b in runs)


def wrap_runs(runs, size, max_w, bold_default=False):
    """按字符换行，返回 [[(片段, 加粗)], ...]"""
    lines, cur, cur_w = [], [], 0.0
    for text, bold in runs:
        f = font(size, bold or bold_default)
        for ch in text:
            cw = f.getlength(ch)
            if cur_w + cw > max_w and cur:
                lines.append(cur)
                cur, cur_w = [], 0.0
            if cur and cur[-1][1] == (bold or bold_default):
                cur[-1] = (cur[-1][0] + ch, cur[-1][1])
            else:
                cur.append((ch, bold or bold_default))
            cur_w += cw
    if cur:
        lines.append(cur)
    return lines or [[]]


def draw_runs(d, x, y, runs, size, bold_default=False, color=INK):
    for text, bold in runs:
        f = font(size, bold or bold_default)
        d.text((x, y), text, font=f, fill=color)
        x += f.getlength(text)


class Doc:
    def __init__(self):
        self.pages = []
        self.new_page()

    def new_page(self):
        img = Image.new("RGB", (W, H), "white")
        self.pages.append(img)
        self.d = ImageDraw.Draw(img)
        self.y = MARGIN

    def ensure(self, need):
        if self.y + need > H - MARGIN:
            self.new_page()

    def space(self, px):
        self.y += px

    def para(self, text, size=19, bold=False, color=INK, indent=0, gap=8, marker=None):
        runs = clean_inline(text)
        max_w = CONTENT_W - indent - (26 if marker else 0)
        lines = wrap_runs(runs, size, max_w, bold)
        lh = int(size * 1.55)
        for i, ln in enumerate(lines):
            self.ensure(lh)
            x = MARGIN + indent
            if marker and i == 0:
                draw_runs(self.d, x, self.y, [(marker, True)], size, color=color)
            draw_runs(self.d, x + (26 if marker else 0), self.y, ln, size, bold, color)
            self.y += lh
        self.y += gap

    def heading(self, text, size, color, gap_before=14, gap_after=10, dot=True):
        self.space(gap_before)
        text = strip_emoji(text)
        runs = [(t, True) for t, _ in clean_inline(text)]
        lines = wrap_runs(runs, size, CONTENT_W - (26 if dot else 0), True)
        lh = int(size * 1.5)
        for i, ln in enumerate(lines):
            self.ensure(lh)
            if dot and i == 0:
                cy = self.y + lh // 2
                self.d.ellipse([MARGIN, cy - 8, MARGIN + 16, cy + 8], fill=color)
            draw_runs(self.d, MARGIN + (26 if dot else 0), self.y, ln, size, True, color)
            self.y += lh
        self.y += gap_after

    def quote(self, text):
        runs = clean_inline(strip_emoji(text))
        lines = wrap_runs(runs, 16, CONTENT_W - 34)
        lh = int(16 * 1.6)
        box_h = lh * len(lines) + 16
        self.ensure(box_h + 8)
        self.d.rectangle([MARGIN, self.y, W - MARGIN, self.y + box_h], fill=LIGHT)
        self.d.rectangle([MARGIN, self.y, MARGIN + 4, self.y + box_h], fill=AMBER)
        yy = self.y + 8
        for ln in lines:
            draw_runs(self.d, MARGIN + 16, yy, ln, 16, color=GRAY)
            yy += lh
        self.y += box_h + 14

    def table(self, rows):
        if not rows:
            return
        size = 16
        cols = max(len(r) for r in rows)
        rows = [r + [""] * (cols - len(r)) for r in rows]
        weights = []
        for c in range(cols):
            w = max(len(r[c]) for r in rows)
            weights.append(max(w, 4))
        total = sum(weights)
        widths = [int(CONTENT_W * w / total) for w in weights]
        lh = int(size * 1.7)
        for ri, row in enumerate(rows):
            heights = []
            cell_lines = []
            for ci, cell in enumerate(row):
                runs = clean_inline(cell)
                cls = wrap_runs(runs, size, widths[ci] - 14, ri == 0)
                cell_lines.append(cls)
                heights.append(lh * len(cls) + 11)
            rh = max(heights)
            self.ensure(rh)
            x = MARGIN
            for ci, cell in enumerate(row):
                bg = LIGHT if ri == 0 else (255, 255, 255)
                self.d.rectangle([x, self.y, x + widths[ci], self.y + rh], fill=bg, outline=(215, 215, 215))
                yy = self.y + 6
                for ln in cell_lines[ci]:
                    draw_runs(self.d, x + 7, yy, ln, size, ri == 0, INK)
                    yy += lh
                x += widths[ci]
            self.y += rh
        self.y += 14

    def footer(self):
        total = len(self.pages)
        for i, img in enumerate(self.pages, 1):
            d = ImageDraw.Draw(img)
            d.line([MARGIN, H - MARGIN + 14, W - MARGIN, H - MARGIN + 14], fill=(225, 225, 225), width=1)
            d.text((MARGIN, H - MARGIN + 24), "体检报告行动卡片 · 仅供参考，不构成诊断",
                   font=font(13), fill=GRAY)
            txt = f"{i} / {total}"
            d.text((W - MARGIN - font(13).getlength(txt), H - MARGIN + 24), txt, font=font(13), fill=GRAY)

    def save(self, path):
        self.footer()
        self.pages[0].save(path, "PDF", resolution=DPI, save_all=True,
                           append_images=self.pages[1:])


def render(md_text, out_path):
    doc = Doc()
    lines = md_text.splitlines()
    i = 0
    while i < len(lines):
        raw = lines[i].rstrip()
        s = raw.strip()
        if not s:
            doc.space(6)
            i += 1
            continue
        if s.startswith("# "):
            doc.heading(s[2:], 34, INK, 6, 12, dot=False)
        elif s.startswith("## "):
            color = INK
            if "红灯" in s:
                color = RED
            elif "黄灯" in s:
                color = AMBER
            elif "可观察" in s:
                color = SLATE
            elif "核对" in s:
                color = AMBER
            elif "行动" in s or "问题" in s:
                color = INK
            doc.heading(s[3:], 24, color, 14, 8, dot=True)
        elif s.startswith(">"):
            buf = []
            while i < len(lines) and lines[i].strip().startswith(">"):
                buf.append(lines[i].strip().lstrip(">").strip())
                i += 1
            doc.quote(" ".join(buf))
            continue
        elif s.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if not all(re.fullmatch(r":?-{2,}:?", c) for c in cells if c):
                    rows.append(cells)
                i += 1
            doc.table(rows)
            continue
        elif s.startswith("- ") or s.startswith("* "):
            doc.para(s[2:], 18, indent=12, gap=5, marker="•")
        elif re.match(r"^\d+\.\s", s):
            num = s.split(".", 1)[0] + "."
            doc.para(s[len(num):].strip(), 18, indent=12, gap=5, marker=num)
        else:
            doc.para(s, 18, gap=8)
        i += 1
    doc.save(out_path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("card")
    ap.add_argument("--out", default=None)
    args = ap.parse_args()
    with open(args.card, "r", encoding="utf-8") as f:
        md = f.read()
    out = os.path.abspath(args.out) if args.out else os.path.splitext(args.card)[0] + ".pdf"
    render(md, out)
    print(os.path.abspath(out))
    return 0


if __name__ == "__main__":
    sys.exit(main())
