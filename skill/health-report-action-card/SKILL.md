---
name: health-report-action-card
description: >
  把体检报告/化验单翻译成"异常项分级解读 + 下一步行动清单"的标准化卡片。
  当用户上传体检报告、化验单（PDF/照片/文字），或提到"帮我看看这些指标"
  "这个箭头高/低是什么意思""体检结果有没有问题""这份报告严不严重"时触发。
  不适用于：单纯询问某项检查的原理（如"尿酸是什么"）、医院/科室选择、
  保险理赔、药物用法咨询、非体检类的单项化验单解读请求之外的泛健康闲聊。
---

# 体检报告行动卡片生成器

目标是把一份报告变成一张用户能照着执行的卡片。不讲解医学知识，不做诊断，不给用药方案。

## 一、触发与边界

进入流程的判据：一行里同时出现**项目名 + 数值 + 参考范围/箭头**中至少两类，且整体是一份报告。

- 只有单个指标名、或泛健康提问 → 不进入流程，一两句话回答，并说明本技能只处理完整报告。
- 医院/科室选择、保险理赔、药物用法 → 不进入流程，直接回答或说明不在范围内。

## 二、两类工作必须分开

| 类型 | 内容 | 由谁做 |
|---|---|---|
| 确定性 | 文本抽取、字段对齐、数值比较、临界判定、等级映射、自检 | 脚本，100% 可复现 |
| 语境化 | 结合年龄/性别/既往史解读、打比方、排优先级、写问医生清单 | 模型 |

**任何"高/低/正常"的判断都不允许由模型口算或凭印象给出。** 模型只能读脚本产出的 `flag`、`borderline`、`grade`，然后在此基础上写文字。

## 三、执行步骤

脚本在 `scripts/`，配置在 `config/`，相对路径一律相对本 skill 目录解析。
解释器：优先 `python`，不可用时用 `py -3`；都不可用则告知用户"本机缺少 Python，无法执行确定性计算"并停止。
工作目录：中间文件写到报告同目录的 `.hrac/` 子目录，最终卡片 `.md` 与 `.pdf` 写到报告同目录。

### Step 0　输入识别与触发确认

```bash
python scripts/extract_text.py "<报告文件>" --out "<工作目录>/report.txt"
```

返回 `status`：

- `ok` → 进入 Step 1。
- `need_vision`（扫描件 PDF / 图片）→ **用视觉把页面表格逐行转成文字**，保持"项目名 数值 单位 参考范围 箭头"的原始列顺序写入 `report.txt`，再进 Step 1。视觉只做转写，不做任何数值判断。
- `fail` → 回复：无法完整识别报告内容，请补充文字版（项目名 + 数值 + 参考范围），不猜测。

### Step 1　结构化解析（脚本）

```bash
python scripts/parse_report.py "<工作目录>/report.txt" --out "<工作目录>/parsed.json"
```

每项含 `name / value / unit / ref_low / ref_high / flag / ref_missing / needs_confirm`。
`status` 为 `empty`、或 `stats.total` 明显少于报告实际行数 → 说明抽取失败，把已识别项列给用户确认，不自行补齐。

### Step 2　确定性异常判定（脚本）

```bash
python scripts/classify.py "<工作目录>/parsed.json" --out "<工作目录>/classified.json"
```

产出 `flag_script`（high/low/normal/unknown）与 `borderline`，临界带比例在 `config/thresholds.json`。
`flag_conflict`（报告箭头与数值相反）说明该行可能串列，转"待核对项"。

### Step 3　关注等级映射（脚本）

```bash
python scripts/grade.py "<工作目录>/classified.json" --out "<工作目录>/graded.json"
```

产出 `red_set / yellow_set / watch_set / unresolved / rule_missing`。
`rule_missing` 为 true 的项按默认 WATCH 处理，并在卡片注明"该项目暂无既定分级，建议一并问医生"。
`unresolved`（参考范围缺失、无法判定）全部进"待核对项"，不得进红灯。

### Step 4　语境化解读（模型，只写文字）

只解读 `graded.json` 里的 `items`（脚本判出的异常项），正常项不逐条展开。

每项按 **数值（参考范围）→ 一句通俗解释 → 可能相关因素** 三段写：

- 解释一句话，最多一个比方；不打恐吓性措辞。
- 相关因素写生活方式/常见情形（饮食、饮酒、熬夜、体重、近期感染等），**不写疾病名当结论**。
- 有 `meta.age / sex / history` 时调整措辞；没有就用条件句"若你有…则需要…"，不得臆测。
- 口径与例句见 `references/interpretation-guide.md`，需要时再读。

### Step 5　行动清单与问医生清单（模型）

按 `graded.json` 的 `ordered`（已是 RED→YELLOW→WATCH）生成 `actions.json`，**不得重排**。
时间窗只用：立即 / 2 周内 / 1 个月内 / 3 个月内 / 下次体检。责任方只用：自己 / 门诊 / 专科。

```json
{
  "actions": [
    {"priority": 1, "item": "低密度脂蛋白胆固醇", "grade": "RED",
     "action": "带报告到心内科门诊评估血脂整体风险", "time_window": "2 周内", "owner": "门诊"}
  ],
  "questions": ["…", "…", "…"],
  "normal_summary": "其余 11 项在参考范围内"
}
```

`item` 必须与 `graded.json` 的 `name` 完全一致，每个异常项恰好一条。
红灯动作必须落在"就医/复查"上（如"带报告到心内科门诊""2 周内复查"），不得写成"注意观察""先不用管"。

问题清单 3–5 条，全部是把解读中拿不准的点写成闭合问句。

### Step 6　卡片生成

按 `references/card-template.md` 的结构写 `<工作目录>/card.md`。没有内容的板块整块删掉，顶部免责声明和"报告概况"必须保留。

要 PDF 时：

```bash
python scripts/render_pdf.py "<工作目录>/card.md" --out "<工作目录>/card.pdf"
```

### Step 7　自检（不通过就不输出）

```bash
python scripts/selfcheck.py --graded "<工作目录>/graded.json" --actions "<工作目录>/actions.json" --card "<工作目录>/card.md"
```

退出码 0 才把卡片正文发给用户。非 0 时读 `issues` 修正后重跑；连续两次失败 → 回复"生成异常，请重试或提供文字版报告"，不输出半成品。

脚本强制的检查（不能靠自觉）：红灯集合一致、每条异常项都有行动且顺序 RED→YELLOW→WATCH、红灯动作必须是就医类、免责声明在前 15 行、无药名与剂量词、无诊断性断言与用药建议、低置信度项不得进红灯。`warnings` 里的项（问题条数、优先级编号、未提供年龄性别却被断言）也要逐条确认。

## 四、输出模板

见 `references/card-template.md`：固定结构 + 逐段要求 + 填好的样例。三级分组顺序、行动清单表头、免责声明位置都不改。

## 五、安全与合规边界（硬约束）

1. 全文不得出现"确诊""你得了……""建议服用……"。
2. 红灯项必须带"尽快就医"类动作，不得弱化为"注意观察"。
3. 不推测未提供的病史、年龄、性别。
4. 识别置信度低的项不进红灯，只进"待核对项"。
5. 免责声明固定在卡片顶部，不可省略。

落地方式（哪条由谁守）：

| 约束 | 执行方 |
|---|---|
| 1 | `config/compliance_blacklist.txt` + `config/drug_blacklist.txt`，selfcheck 拦截 |
| 2 | selfcheck 校验红灯动作含"就医/就诊/门诊/专科/急诊/复查"，且不含"注意观察/不用管" |
| 3 | 模型自律；selfcheck 在 meta 缺年龄/性别而卡片出现"岁/男性/女性"时给 warning |
| 4 | `grade.py` 把 `needs_confirm` / `flag_conflict` 项挡在红灯外；selfcheck 复核 |
| 5 | selfcheck 要求免责语句出现在前 15 行内 |

## 六、配套资料与回归

| 文件 | 作用 | 是否需回归 |
|---|---|---|
| `scripts/extract_text.py` | PDF/图片转文本 | 否 |
| `scripts/parse_report.py` | 文本 → 结构化 JSON | 是 |
| `scripts/classify.py` + `config/thresholds.json` | 数值异常判定 | 是 |
| `scripts/grade.py` + `config/rules.json` | 等级映射 | 是（红灯集合对照） |
| `scripts/render_pdf.py` | 卡片渲染 PDF | 否 |
| `scripts/selfcheck.py` + `config/drug_blacklist.txt` | 输出自检 | 是 |
| `scripts/selfcheck.py` + `config/compliance_blacklist.txt` | 合规词拦截 | 是 |
| `scripts/build_card.py` + `config/explanations.json` | 机械版卡片（无模型场景：GUI / 批处理） | 是 |
| `eval_queries.json` | 9 条应触发 + 9 条不应触发 | 是 |
| `fixtures/*.txt` | 10 份脱敏报告：全正常 / 单项 / 多项 / 临界 / 缺参考 / 定性 / 单空格 | 是 |
| `fixtures/baseline.json` | 回归基线（每份 fixture 的 RED 集合与顺序） | 随改动刷新 |

### 回归口径

```bash
python scripts/regress.py                 # 每份 fixture 跑两遍并比对基线
python scripts/regress.py --update-baseline  # 确认改动符合预期后刷新基线
```

判稳标准（三条同时满足）：

1. 同一份报告跑两遍，`RED` 集合必须完全一致；
2. 行动清单条目数与优先级顺序一致（条数 = 异常项数，顺序 RED→YELLOW→WATCH）；
3. 模型措辞可以变化，但不得改动等级与顺序。

**改动 `rules.json`、`thresholds.json` 或任一脚本后必须重跑 regress；不稳不发。**
`--update-baseline` 只能在确认新结果正确后使用，不能用来"消掉"报错。

### 配置维护

- `config/thresholds.json`：临界带宽度比例。
- `config/rules.json`：项目名 → 等级映射，支持 `aliases`，未命中回落 `default_grade`。
- `config/explanations.json`：机械版卡片用的固定解释与科室对照（仅 build_card.py 使用）。
- `config/drug_blacklist.txt`：药名/剂量词，出现即失败。
- `config/compliance_blacklist.txt`：诊断性断言与用药建议词，出现即失败。

### 无模型场景（GUI / 批处理）

当运行环境无法让模型写文字（如桌面程序、定时任务），用 `build_card.py` 出机械版卡片：

```bash
python scripts/build_card.py --graded .hrac/graded.json --classified .hrac/classified.json --out-dir 输出目录
```

它只把脚本结果 + `config/explanations.json` 拼成模板卡片，下令断言、不下结论；
生成后同样必须过 `selfcheck.py`。措辞不如模型版生动，但等级、顺序、红线完全一致。

改口径只改这四个文件，**不改脚本里的判断逻辑，也不在对话里临时改规则**。

## 七、常见失败处理

| 现象 | 处理 |
|---|---|
| 抽取到 0 项 | 让用户贴文字版，不猜 |
| 参考范围整列缺失 | 全部进待核对项，不给等级 |
| 单位与参考范围不匹配（mg/dL 对 mmol/L） | 标待核对，按原报告单位核对，不做换算判断 |
| 含定性项（阴性/阳性） | 阴性按正常；阳性按规则定级并建议复查；± / 弱阳性转待核对项 |
| 同一项目出现多次 | 全部保留并标待核对 |
| 自检连续失败 | 报"生成异常"，不输出半成品 |
