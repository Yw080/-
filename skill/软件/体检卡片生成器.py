#!/usr/bin/env python3
"""体检卡片生成器 —— health-report-action-card 技能的桌面外壳。
把「抽取 / 解析 / 判定 / 分级 / 出卡片 / 自检 / 导出PDF」串成一次点击。
不含模型解读，卡片措辞来自 config/explanations.json（机械版）。

用法:
    python 体检卡片生成器.py            # 打开界面
    python 体检卡片生成器.py --selftest  # 无界面自检一次
"""

import json
import os
import subprocess
import sys
import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox, ttk

APP_DIR = Path(__file__).resolve().parent
SKILL_ROOT = APP_DIR.parent
SKILL = SKILL_ROOT / "health-report-action-card"
SCRIPTS = SKILL / "scripts"
OUTPUT_ROOT = APP_DIR / "输出"

DISCLAIMER = "本卡片为报告解读辅助，不构成诊断或用药建议，请以面诊医生意见为准。"
NO_CONSOLE = 0x08000000 if os.name == "nt" else 0


def run_script(name, args):
    cmd = [sys.executable, str(SCRIPTS / name)] + [str(a) for a in args]
    p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8",
                       errors="ignore", creationflags=NO_CONSOLE)
    line = (p.stdout or "").strip().splitlines()
    data = {}
    if line:
        try:
            data = json.loads(line[-1])
        except json.JSONDecodeError:
            data = {"raw": line[-1]}
    data["_code"] = p.returncode
    data["_err"] = (p.stderr or "").strip()[-400:]
    return data


def pipeline(report_path, log):
    """返回 (ok, message, 输出目录)"""
    report = Path(report_path)
    if not report.exists():
        return False, "找不到报告文件", None

    out = OUTPUT_ROOT / report.stem
    work = out / ".hrac"
    work.mkdir(parents=True, exist_ok=True)

    log(f"[1/6] 读取报告：{report.name}")
    ex = run_script("extract_text.py", [report, "--out", work / "report.txt"])
    if ex.get("status") == "need_vision":
        return False, "这是图片或扫描件，需要先把表格转成文字再处理", out
    if ex.get("_code") not in (0,) or ex.get("status") != "ok":
        return False, "文本抽取失败：" + str(ex.get("reason") or ex.get("_err")), out

    log(f"[2/6] 解析字段")
    pa = run_script("parse_report.py", [work / "report.txt", "--out", work / "parsed.json"])
    if pa.get("status") != "ok":
        return False, "没有识别到任何项目，请补充文字版报告", out
    log(f"      识别 {pa['stats']['total']} 项，待核对 {pa['stats']['needs_confirm']} 项")

    log("[3/6] 数值判定")
    run_script("classify.py", [work / "parsed.json", "--out", work / "classified.json"])
    log("[4/6] 等级映射")
    gr = run_script("grade.py", [work / "classified.json", "--out", work / "graded.json"])
    if gr.get("_code") != 0:
        return False, "等级映射失败：" + str(gr.get("_err")), out
    c = gr.get("counts", {})
    log(f"      红灯 {c.get('RED',0)} / 黄灯 {c.get('YELLOW',0)} / 可观察 {c.get('WATCH',0)}")

    log("[5/6] 生成卡片")
    bc = run_script("build_card.py", ["--graded", work / "graded.json",
                                      "--classified", work / "classified.json",
                                      "--out-dir", out])
    if bc.get("_code") != 0:
        return False, "卡片生成失败：" + str(bc.get("_err")), out

    log("[6/6] 输出自检")
    sc = run_script("selfcheck.py", ["--graded", work / "graded.json",
                                     "--actions", out / "actions.json",
                                     "--card", out / "card.md"])
    if not sc.get("ok"):
        return False, "自检未通过：" + json.dumps(sc.get("issues"), ensure_ascii=False), out
    log("      自检通过")
    return True, f"完成：红灯 {c.get('RED',0)} / 黄灯 {c.get('YELLOW',0)} / 可观察 {c.get('WATCH',0)}", out


class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("体检卡片生成器 · health-report-action-card")
        self.geometry("980x720")
        self.minsize(820, 560)
        self.configure(bg="#f6f7f9")
        self.out_dir = None
        self._build()

    def _build(self):
        f_title = tk.Frame(self, bg="#ffffff")
        f_title.pack(fill="x")
        tk.Label(f_title, text="体检卡片生成器", font=("Microsoft YaHei", 20, "bold"),
                 bg="#ffffff", fg="#1f2329").pack(side="left", padx=18, pady=(14, 2))
        tk.Label(f_title, text="体检报告 → 分级解读 + 行动清单", font=("Microsoft YaHei", 10),
                 bg="#ffffff", fg="#8a9099").pack(side="left", padx=6, pady=(20, 2))
        tk.Label(self, text=DISCLAIMER, font=("Microsoft YaHei", 9), bg="#fff8e6",
                 fg="#8a6d3b", anchor="w", padx=12, pady=6).pack(fill="x")

        f_file = tk.Frame(self, bg="#f6f7f9")
        f_file.pack(fill="x", padx=16, pady=(12, 0))
        tk.Label(f_file, text="报告文件", bg="#f6f7f9", fg="#1f2329",
                 font=("Microsoft YaHei", 10)).pack(side="left")
        self.var_path = tk.StringVar(value=str(SKILL / "fixtures" / "f06_cbc_abnormal.txt"))
        tk.Entry(f_file, textvariable=self.var_path, font=("Microsoft YaHei", 10),
                 relief="flat", bg="#ffffff").pack(side="left", fill="x", expand=True, padx=8, ipady=5)
        tk.Button(f_file, text="选择…", command=self.choose, font=("Microsoft YaHei", 10),
                  relief="flat", bg="#e9ebef", padx=12, cursor="hand2").pack(side="left")

        f_btn = tk.Frame(self, bg="#f6f7f9")
        f_btn.pack(fill="x", padx=16, pady=10)
        self.btn_run = tk.Button(f_btn, text="① 生成卡片", command=self.generate,
                                 font=("Microsoft YaHei", 11, "bold"), relief="flat",
                                 bg="#2f6fed", fg="#ffffff", padx=18, pady=7, cursor="hand2")
        self.btn_run.pack(side="left")
        self.btn_pdf = tk.Button(f_btn, text="② 导出 PDF", command=self.export_pdf,
                                 font=("Microsoft YaHei", 10), relief="flat",
                                 bg="#e9ebef", padx=14, pady=7, cursor="hand2")
        self.btn_pdf.pack(side="left", padx=8)
        tk.Button(f_btn, text="③ 打开 PDF", command=self.open_pdf, font=("Microsoft YaHei", 10),
                  relief="flat", bg="#e9ebef", padx=14, pady=7, cursor="hand2").pack(side="left")
        tk.Button(f_btn, text="④ 打开输出目录", command=self.open_dir, font=("Microsoft YaHei", 10),
                  relief="flat", bg="#e9ebef", padx=14, pady=7, cursor="hand2").pack(side="left", padx=8)

        f_body = tk.Frame(self, bg="#ffffff")
        f_body.pack(fill="both", expand=True, padx=16, pady=(0, 8))
        self.area = tk.Text(f_body, font=("Microsoft YaHei", 10), wrap="word", relief="flat",
                            bg="#ffffff", fg="#1f2329", padx=14, pady=10, spacing1=2, spacing3=4)
        sb = ttk.Scrollbar(f_body, command=self.area.yview)
        self.area.configure(yscrollcommand=sb.set)
        self.area.pack(side="left", fill="both", expand=True)
        sb.pack(side="right", fill="y")

        self.status = tk.StringVar(value="就绪：选好报告后点「生成卡片」")
        tk.Label(self, textvariable=self.status, anchor="w", bg="#eef0f4", fg="#4b5563",
                 font=("Microsoft YaHei", 9), padx=12, pady=5).pack(fill="x")

    def log(self, text):
        self.area.insert("end", text + "\n")
        self.area.see("end")
        self.status.set(text)
        self.update_idletasks()

    def choose(self):
        p = filedialog.askopenfilename(title="选择体检报告",
                                       filetypes=[("报告文件", "*.pdf *.txt *.md *.csv"), ("全部", "*.*")])
        if p:
            self.var_path.set(p)

    def generate(self):
        self.area.delete("1.0", "end")
        self.btn_run.configure(state="disabled")
        try:
            ok, msg, out = pipeline(self.var_path.get().strip(), self.log)
            self.out_dir = out
            self.status.set(msg)
            if ok:
                card = Path(out) / "card.md"
                self.area.insert("end", "\n" + "=" * 60 + "\n\n")
                self.area.insert("end", card.read_text(encoding="utf-8"))
                self.area.see("end")
            else:
                self.area.insert("end", "\n[中止] " + msg + "\n")
        except Exception as e:  # noqa: BLE001
            self.status.set("出错：" + str(e))
            messagebox.showerror("出错了", str(e))
        finally:
            self.btn_run.configure(state="normal")

    def _need_out(self):
        if not self.out_dir or not (Path(self.out_dir) / "card.md").exists():
            messagebox.showinfo("先做一步", "请先点「① 生成卡片」")
            return None
        return Path(self.out_dir)

    def export_pdf(self):
        out = self._need_out()
        if not out:
            return
        r = run_script("render_pdf.py", [out / "card.md", "--out", out / "card.pdf"])
        if r.get("_code") == 0:
            self.status.set("PDF 已导出：" + str(out / "card.pdf"))
            self.area.insert("end", f"\n\n[已导出] {out / 'card.pdf'}\n")
        else:
            messagebox.showerror("导出失败", str(r.get("_err")))

    def open_pdf(self):
        out = self._need_out()
        if not out:
            return
        pdf = out / "card.pdf"
        if not pdf.exists():
            messagebox.showinfo("还没有 PDF", "请先点「② 导出 PDF」")
            return
        os.startfile(str(pdf))
        self.status.set("已用系统阅读器打开 PDF")

    def open_dir(self):
        target = Path(self.out_dir) if self.out_dir else OUTPUT_ROOT
        target.mkdir(parents=True, exist_ok=True)
        os.startfile(str(target))
        self.status.set("已打开：" + str(target))


def selftest():
    print("[selftest] skill:", SKILL, "exists:", SKILL.exists())
    tmp = Path(os.environ.get("TEMP", ".")) / "hrcard_selftest"
    ok, msg, out = pipeline(SKILL / "fixtures" / "f05_renal_uric.txt", print)
    print("[selftest]", "OK" if ok else "FAIL", "|", msg)
    return 0 if ok else 1


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        sys.exit(selftest())
    App().mainloop()
