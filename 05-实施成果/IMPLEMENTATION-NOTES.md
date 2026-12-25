# 实施说明：A1 名单健壮性 + A4 答题统计增强

> 本轮和上周草稿最大的不同：**改动真的接进了源码**，不是"独立模块 + 接入说明"的待集成状态。
> `classflow.js`、`classflow-cloud.js` 是教师发放原件的修改版，可直接替换使用。
> 生成方式：`node verify/make-implementation.js`（从 `preview/source/` 的原件按固定替换点生成，替换失败会直接报错）。

## 1. 改了哪些地方

### `classflow.js`（原件 1143 行 → 修改版 1311 行）

| 位置 | 改动 | 对应需求 |
| --- | --- | --- |
| L38 | `state.live` 增加 `qAnswers`，新增 `rosterCheck`、`statsCsv` 缓存 | 支撑 A1/A4 |
| L188–236 | 新增 `ID_RE`、`validateRosterRows()`、`applyOverrides()`、`maskId()` | FR-01~04、FR-06、脱敏 |
| L282 | 新增 `downloadText()`，CSV 导出用 | FR-10 |
| L622 | 发布题目时缓存 `qAnswers[题目id] = answer_index` | FR-09 |
| L736–781 | `renderPreview()` 加校验汇总、非法行高亮、逐行「仍要导入」按钮 | FR-02/03/04/05/06 |
| L783–830 | `confirmImport()` 按校验后的 `valid` 行导入，弹窗显示成功/跳过汇总 | FR-01/05 |
| L1042–1046 | 教师端拉题时补缓存正确答案，覆盖刷新页面场景 | FR-09 |
| L1094–1122 | 新增 `aggregateAnswers()`、`statsCsvText()`，兼容数字 `choice` 与字母 | FR-08~10 |
| L1124–1163 | `showStats()` 重写：人数/占比条、正确项高亮、正确率、无效选项提示、空状态、CSV 导出 | FR-08~11 |
| L1305+ | `window.ClassFlow` 暴露验证入口，供自动化检查调用 | 验证用 |

**没动的部分**：`parseRosterText()`、`guessMapping()`、考勤标记、GitHub 上传、弹幕、练习入口、登录身份逻辑全部保留。五种名单输入路径（粘贴 / CSV / XLS / XLSX / JSON）原样可用。

### `classflow-cloud.js`（208 行 → 210 行）

只改两处：

- L140：`fetchQuestions()` 的 `.select()` 补上 `answer_index`。原件没查这一列，教师端拿不到正确答案，正确率就算不出来。
- L6：加一行改动说明。

8 个云端方法的签名、参数、权限检查、查询条件全部没动。

## 2. 怎么跑

### 方式一：直接打开演示页（推荐现场用）

双击 `05-实施成果/demo.html`。页面加载的是上面两个**修改版源码**，云端用 `mock-cloud.js` 顶替，数据只存在当前页面内存里。

演示按钮：

- `演示 A1：解析并预览` → 走真实 `openImport()` → `cfParse` → `renderPreview()`
- `点第一个「仍要导入」` → 走真实 `applyOverrides()`
- `确认导入（看汇总）` → 走真实 `confirmImport()`，会下载一份 `选课名单.json`
- `演示 A4：发题→作答→统计` → mock 发题 + 5 份答卷 → 真实 `showStats()`
- `演示 A4：空状态` / `查看 CSV 文本`

自动截图可用 `demo.html?auto=a1` / `override` / `confirm` / `a4` / `empty`。

### 方式二：接到真实教材页面

把 `classflow.js` 和 `classflow-cloud.js` 覆盖到教材目录下的同名文件即可，接口、DOM id、调用方式都没变。云端仍是原来的 `classflow-cloud.js` 端点；本目录的 `mock-cloud.js` **不要**放进教材页面。

## 单文件版（桌面双击即可跑）

`demo.html` 依赖同目录的 `mock-cloud.js` 和 `classflow.js`。如果只把 HTML 复制到别处（比如桌面），脚本会 404，页面框架能开但按钮没反应——这不是演示逻辑坏了，是依赖没跟过去。

为此另制单文件版：把 `mock-cloud.js` 和修改版 `classflow.js` 全部内联进 HTML，放哪都能双击运行。**终版以根目录 `期末实践成果.html` 为准**（约 101 KB），`05-实施成果/期末实践成果.html` 与 `05-实施成果/demo-单文件版.html` 为其镜像副本，三者字节一致。终版对照参照实现修订了 A1 校验与放行一致性、A4 统计口径与 CSV 结构，并新增页面内一键自测（11/11 通过）；`?auto=a1` / `override` / `confirm` / `a4` / `empty` / `selftest` 六种状态均已用无头浏览器实测。

> 注意：终版单文件演示页内联的是演示页自身的修订脚本，与 `05-实施成果/classflow.js`（Week 15 源码版）口径不同；后者及其验证脚本按原样保留，对应关系见 `06-测试报告.md` 第五节。日常演示建议直接用根目录 `期末实践成果.html`；需要看源码结构或改代码时再用分文件的 `demo.html`。

## 3. 实测证据

- `evidence/A1-预览校验.png`：汇总「成功 3 / 跳过 2（重复 1 · 格式非法 1 · 专业缺省已填 1）」，第 2、3 行标红并给出原因。
- `evidence/A1-手动放行.png`：放行后汇总变「成功 4 / 跳过 1 · 手动放行 1」，对应行显示"已手动放行"。
- `evidence/A4-统计增强.png`：A 1人20% / B 2人40%（正确）/ C 1人20% / D 0人，正确率 40.0%（2/5），1 份无效选项单列，导出按钮可用。
- `evidence/A4-空状态.png`：无人作答时显示"暂无作答数据"，不报错，也不给导出按钮。

Node 侧 17 项自动检查全部通过，结果见 `preview/verify-w15-result.js`，重跑命令：

```bash
node verify/make-implementation.js
node verify/verify-w15.js
```

## 4. 边界与没做的事

- **没有**写线上云端或 GitHub 生产仓库；演示全在浏览器内存里。
- **没有**实施 A2 云端可靠性、A3 教师身份哈希、防重复作答、审计表建表。这些在 `04-详细设计.md` 里是设计提案，文档里也标了"未实施"，不冒充已有能力。
- `maskId()` 已写好但本期归档脚本还没接，完整学号目前仍不会自动进仓库——归档规范见 `04-详细设计.md` 4.1.3。
- CSV 导出用浏览器下载，不做自动入仓，避免考试期间误写生产分支。
