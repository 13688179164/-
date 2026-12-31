#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""重新生成 CODE_MAP.md 与 CODE_STATE.md。

用法（在项目根目录执行）：
    python3 scripts/gen-code-map.py

说明：
- 自动读取 src/auth/boot.js 里的 BUILD 作为版本号；
- 自动计算关键文件 SHA-256 前 16 位；
- 部署 ID 无法从代码推断，发布后请手动更新下面的 PROD_DEP / PREVIEW_DEP。
"""
import os, re, glob, hashlib, datetime
from pathlib import Path

ROOT = str(Path(__file__).resolve().parents[1])
FUNC = str(Path(ROOT).parent / 'cloudbase-staging/functions/api/index.js')
SCHEMA = str(Path(ROOT).parent / 'cloudbase-staging/schema.sql')
BASE_SCHEMA = str(Path(ROOT).parent / 'cloudbase-staging/base-schema.sql')

# 发布后手动更新这两个部署 ID
PROD_DEP = 'dep_6b35f251773b84b164183b35'
PREVIEW_DEP = 'dep_6b0b0483a98b2da956ad9321'

# 从 boot.js 读取 BUILD，避免版本号写死
_boot = Path(ROOT, 'src/auth/boot.js').read_text(encoding='utf8')
_m = re.search(r"const BUILD = '([^']+)'", _boot)
BUILD = _m.group(1) if _m else 'unknown'
VERSION = BUILD

# PWA 外壳单独带版本号，从 index.html 读取
_html = open(os.path.join(ROOT, 'index.html'), encoding='utf8').read()
_pwa = re.search(r'pwa\.js\?v=([0-9A-Za-z]+)', _html)
PWA_VER = _pwa.group(1) if _pwa else 'unknown'
_boot_src = Path(ROOT, 'src/auth/boot.js').read_text(encoding='utf8')
_main_src = Path(ROOT, 'src/main.js').read_text(encoding='utf8')
_reimb_src = Path(ROOT, 'src/ui/reimburse.js').read_text(encoding='utf8')
_sw_src = Path(ROOT, 'sw.js').read_text(encoding='utf8')
def _ver(regex, text):
    m = re.search(regex, text)
    return m.group(1) if m else 'unknown'
BOOT_VER = _ver(r'boot\.js\?v=([0-9A-Za-z]+)', _html)
MAIN_VER = _ver(r'main\.js\?v=([0-9A-Za-z]+)', _boot_src)
REIMBURSE_VER = _ver(r'reimburse\.js\?v=([0-9A-Za-z]+)', _main_src)
OCR_VER = _ver(r'receiptOcr\.js\?v=([0-9A-Za-z]+)', _reimb_src)
SW_CACHE = _ver(r"CACHE = '([^']+)'", _sw_src)
GEN_DATE = datetime.date.today().isoformat()

def rel(p):
    return os.path.relpath(p, ROOT)

def lines_of(p):
    with open(p, encoding='utf8') as f:
        return f.read().splitlines()

def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for chunk in iter(lambda: f.read(65536), b''):
            h.update(chunk)
    return h.hexdigest()[:16]

def exports_of(path):
    out = []
    for i, l in enumerate(lines_of(path), 1):
        m = re.match(r'^export\s+(?:default\s+)?(?:async\s+)?(?:function|class|const|let)\s+([A-Za-z_$][\w$]*)', l)
        if m:
            out.append((m.group(1), i))
    return out

KW = {'if', 'for', 'while', 'switch', 'catch', 'return', 'function', 'else', 'do', 'try'}

def methods_of(path):
    """返回 [(line, name, group)]；group 取最近一个 /* ---- 分组 ---- */ 注释。"""
    out = []
    group = ''
    for i, l in enumerate(lines_of(path), 1):
        gm = re.match(r'^  /\* -+ (.+?) -+ \*/', l)
        if gm:
            group = gm.group(1).strip()
            continue
        m = re.match(r'^  (?:async\s+)?([A-Za-z_$][\w$]*)\s*\(', l)
        if m and m.group(1) not in KW:
            out.append((i, m.group(1), group))
    return out

def table(headers, rows):
    s = '| ' + ' | '.join(headers) + ' |\n'
    s += '|' + '|'.join(['---'] * len(headers)) + '|\n'
    for r in rows:
        s += '| ' + ' | '.join(str(x) for x in r) + ' |\n'
    return s

# ---------------- 文件清单 ----------------
file_roles = {
    'index.html': '页面入口：样式、canvas、加载层、boot.js',
    'src/auth/boot.js': '登录门、会话检查、profile、动态加载 main.js、账号入口',
    'src/main.js': 'GoodworkApp：3D 场景、系统装配、工作台实例化、员工直达与返回场景',
    'src/ui/reimburse.js': '业务核心 ReimburseBoard：看板/表单/审批/附件/统计/导出/自检',
    'src/core/pwa.js': 'PWA 外壳：注册 SW、安装入口、新版本提示、离线只读横幅',
    'sw.js': 'Service Worker：外壳预缓存、导航回退、静态资源 SWR、旧缓存清理',
    'manifest.json': 'PWA 清单：名称 GOODWORK、standalone、图标、start_url',
    'src/ui/ui.js': '场景 HUD、面板、Toast、加载层',
    'src/audio.js': '环境音与交互音效',
    'src/core/env.js': '生产/预览环境选择',
    'src/core/authCloudSync.js': '认证模式同步：轮询、推送、附件、删除、状态操作、风险结果保存/复核',
    'src/core/receiptOcr.js': '附件金额识别：Tesseract.js 本地 OCR、金额规则、风险分级',
    'src/core/cloudSync.js': '匿名旧模式同步（保留，不用于生产）',
    'src/core/selfcheck.js': '系统自检十项检查与日志',
    'src/core/reimburseConfig.js': '部门、分类、三列状态、员工名单、高额配件规则',
    'src/core/config.js': '季节、相机、动画参数',
    'src/core/utils.js': '补间、事件总线等工具',
    'src/core/archive.js': '22 类场景元素档案（3D 展示用）',
    'src/core/textures.js': '程序化纹理生成',
    'src/world/island.js': '岛屿地形与海岸',
    'src/world/buildings.js': '车房与建筑群',
    'src/world/props.js': '道具、车辆、招牌等',
    'src/world/terrain.js': '地形几何',
    'src/world/materials.js': '材质与环境贴图',
    'src/world/environment.js': '天空、星空、环境光',
    'src/systems/particles.js': '粒子与光效',
    'src/systems/seasons.js': '四季切换与灯光',
    'src/systems/npc.js': 'NPC 与动画',
    'src/systems/interaction.js': '射线拾取与交互',
    'src/systems/quest.js': '开场任务与引导',
    'cloudbase-staging/functions/api/index.js': '云函数：14 个 action、鉴权、SQL、审计、金额风险',
}

js_files = ['src/auth/boot.js', 'src/main.js', 'src/ui/reimburse.js', 'src/ui/ui.js', 'src/audio.js',
            'src/core/env.js', 'src/core/authCloudSync.js', 'src/core/cloudSync.js', 'src/core/selfcheck.js',
            'src/core/reimburseConfig.js', 'src/core/receiptOcr.js', 'src/core/config.js', 'src/core/utils.js', 'src/core/archive.js',
            'src/core/textures.js', 'src/core/pwa.js', 'sw.js', 'src/world/island.js', 'src/world/buildings.js', 'src/world/props.js',
            'src/world/terrain.js', 'src/world/materials.js', 'src/world/environment.js',
            'src/systems/particles.js', 'src/systems/seasons.js', 'src/systems/npc.js',
            'src/systems/interaction.js', 'src/systems/quest.js']

rows = []
for f in ['index.html', 'manifest.json'] + js_files:
    p = os.path.join(ROOT, f)
    if not os.path.exists(p):
        continue
    n = len(lines_of(p))
    ex = exports_of(p)
    exs = '、'.join(x[0] for x in ex[:4]) + ('…' if len(ex) > 4 else '')
    rows.append((f, n, file_roles.get(f, ''), exs or '—'))
rows.append(('../cloudbase-staging/functions/api/index.js', len(lines_of(FUNC)), file_roles['cloudbase-staging/functions/api/index.js'], 'exports.main'))

file_table = table(['文件', '行数', '职责', '主要导出'], rows)

# ---------------- 核心类方法 ----------------
def method_section(path, title, note=''):
    ms = methods_of(os.path.join(ROOT, path))
    r = []
    for line, name, group in ms:
        r.append((line, f'`{name}`', group or '—'))
    return f'### {title}\n\n{note}\n\n' + table(['行号', '方法', '分组'], r) + '\n'

reimburse_methods = method_section('src/ui/reimburse.js', 'ReimburseBoard（src/ui/reimburse.js）',
    '按源码行首两空格自动扫描；少数单行箭头方法可能未收录。分组取最近的 `/* ---- 分组 ---- */` 注释。')
auth_methods = method_section('src/core/authCloudSync.js', 'AuthCloudSync（src/core/authCloudSync.js）',
    '当前生产使用的同步器。')
cloud_methods = method_section('src/core/cloudSync.js', 'CloudSync（src/core/cloudSync.js，历史匿名模式）',
    '仅作参考；生产已不使用匿名模式。')
main_methods = method_section('src/main.js', 'GoodworkApp（src/main.js）',
    '3D 场景与工作台装配；业务逻辑不要写在这里。')
ui_methods = method_section('src/ui/ui.js', 'UI（src/ui/ui.js）', '场景 HUD 与面板。')

# ---------------- 云函数 action ----------------
func_rows = []
for i, l in enumerate(lines_of(FUNC), 1):
    m = re.search(r"action === '([a-z-]+)'", l)
    if m:
        func_rows.append((i, m.group(1)))
func_table = table(['行号', 'action'], func_rows)

# ---------------- CODE_MAP ----------------
code_map = f'''# GOODWORK 代码地图（CODE_MAP）

> 版本：**{VERSION}** · 生成日期：{GEN_DATE} · 对应构建：`BUILD = '{BUILD}'`
> 配套快照：[CODE_STATE.md](./CODE_STATE.md) · 配套文档：《GOODWORK 报销工作台 v22 代码全面解析》（运行代码 v22.1）
> 重新生成：`python3 scripts/gen-code-map.py`（会同时刷新 CODE_STATE 的文件指纹）

## 0. 先读这一页

这份文件是给“未来的维护者 / AI 助手”看的**代码索引**，不是产品文档。
对话上下文丢失时，按下面顺序恢复认知：

1. 读 `CODE_STATE.md`：确认版本、部署 ID、文件哈希是否与当前代码一致。
2. 读本文件第 1、2 节：知道每个文件负责什么、业务链路怎么走。
3. 改代码前，用 `grep`/搜索定位真实函数，**不要凭本文记忆直接改**。
4. 改完按第 7 节“改动协议”执行：改版本号 → 预览验证 → 生产发布 → 更新文档。
5. 行号是 {GEN_DATE} 快照，代码一变就会漂移；函数名比行号可靠。

## 1. 一句话架构

静态前端（原生 ES Modules + Three.js） → CloudBase 云函数 `api` → PostgreSQL `goodwork_*` 表；
附件由浏览器直传云存储桶 `tasks`，文件登记由云函数写入 `goodwork_attachments`。

## 2. 文件清单与职责

{file_table}
> `cloudbase-staging` 不在前端站点目录内，部署静态站时不需要上传；它只用于云函数。

## 3. 核心业务类方法索引

### 启动入口（src/auth/boot.js）

| 行号 | 函数 | 用途 |
|---|---|---|
| 10 | `injectGate` | 生成登录门 DOM |
| 70 | `boot` | 检查会话；已登录则 profile + enter |
| 76 | `enter` | 移除登录门、动态加载 main.js、挂账号入口 |
| 106 | `profile` | 调云函数 profile，写 `window.__AUTH_USER__` |
| 114 | `doLogin` | 用户名密码登录 → profile → enter |

{reimburse_methods}
{auth_methods}
{cloud_methods}
{main_methods}
{ui_methods}
### 系统自检（src/core/selfcheck.js）

| 行号 | 函数 | 用途 |
|---|---|---|
| 96 | `runChecks` | 执行十项检查并汇总 |
| 186 | `loadLogs` | 读取最近 30 天日志 |
| 194 | `saveLog` | 按日期保存/覆盖当天日志 |
| 202 | `logText` | 生成可读文本 |
| 222 | `downloadLog` | 下载 txt |

> 3D 世界（`src/world/*`、`src/systems/*`）与样式文件（`styles.css`、`reimburse.css`）未逐方法展开；
> 它们只负责视觉与交互氛围，业务入口统一是“打开报销工作台”。改 3D 前先读对应文件头部注释与导出工厂函数。

## 4. 云函数 action 索引

{func_table}
全部 action 都在 `cloudbase-staging/functions/api/index.js` 的 `exports.main` 内，先 `currentUser()` 鉴权，再分支。

## 5. 关键调用链

### 5.1 登录
`index.html` → `boot.js: boot()` → `auth.getLoginState()` → `profile()`（云函数 `profile`）
→ `enter()` → 动态 `import main.js` → `main.js` 创建全局同步单例 → `GoodworkApp.boot()`
→ `new ReimburseBoard()` → `renderAll()`。

### 5.2 新建报销
`handleAction('new')` → `openDrawer()` → `saveDrawer()` → `persistTasks()` + `markPendingCreate()`
→ `pushNow()` → 云函数 `create` → 上传附件 → 云函数 `attach` → 云函数 `submit`
→ `pullNow()` → `applyCloudState()` → `renderAll()`。

### 5.3 标记已报销
`authAction('reimburse')` → 云函数 `reimburse`（写 `reimbursed_at`）
→ `pullNow()` → `applyCloudState()` → `withProcessedBackfill()` 补齐事件
→ `renderProcessed()` 更新当日金额 → `exportProcessed()` 有数据可导。

### 5.4 管理员删除
`confirmDelete()` → `deleteTask()` → 云函数 `remove`
→ 本地移除任务与事件 → `pullNow()`；成员端按“云端缺失且非 pendingCreate”移除。

### 5.5 提交后金额核对（v19 起）
`saveDrawer()` → `pushNow()`（create → attach → submit）→ `runRiskCheck()`
→ `checkTaskAttachments()` 本地 OCR → 本地更新风险字段 → `saveRiskCheck()` → 云函数 `risk-save`
→ `pullNow()`；管理员在卡片上 `reviewRisk()` → 云函数 `risk-review` → `pullNow()`。

## 6. 数据与存储速查

| 项目 | 值 |
|---|---|
| 生产环境 | attractive-starfish-d0bp2e865971 |
| 预览环境 | ready-puma-d4gmuy5yeca0a8f3c |
| 任务表 | goodwork_tasks |
| 附件表 | goodwork_attachments（task_id 级联删除） |
| 附件 OCR 表 | goodwork_attachment_ocr（task_id 索引；v19 起） |
| 用户表 | goodwork_users（username / auth_uid / role / status） |
| 审计表 | goodwork_audit（只增） |
| 事件表 | goodwork_processed（认证模式不读写） |
| 存储桶 | tasks |
| 附件路径 | attachments/{{username}}/{{taskId}}/{{attId}}-{{timestamp}}.{{ext}} |
| 本地任务键 | goodwork.reimburse.tasks.v3 |
| 本地事件键 | goodwork.reimburse.processed.v1 |
| 待创建键 | goodwork.reimburse.pendingCreate.v1 |
| 自检日志键 | goodwork.selfcheck.logs.v1 |

## 6.5 PWA 安装与离线外壳（v18 起）

| 文件 | 作用 |
|---|---|
| `manifest.json` | 应用清单：名称 GOODWORK、standalone、图标、`start_url=./index.html?mode=app` |
| `sw.js` | 预缓存外壳；导航网络优先（4s 超时）回退 `index.html`；静态资源 SWR；激活时清理旧 `gw-shell-*` |
| `src/core/pwa.js` | 注册 SW、安装入口、新版本刷新提示、离线只读横幅 |
| `assets/icons/*` | 192 / 512 / maskable / 180 / favicon |

规则：

- 清单文件名必须是 `manifest.json`：静态托管对 `.webmanifest` 返回 `binary/octet-stream`，浏览器不识别为可安装清单。
- 每次发布都要递增 `sw.js` 的 `CACHE`（当前值见 CODE_STATE 第 3 节），否则浏览器继续使用旧外壳。
- 离线为“只读缓存”：外壳能打开，登录与写数据仍依赖 CloudBase 云函数。
- 手机端不等待 `beforeinstallprompt`：微信 / QQ / iOS / 安卓都固定显示安装入口，点击后按浏览器给出对应步骤；桌面端仍走原生安装提示。
- iOS 独立模式的存储与 Safari 隔离，装到主屏后需重新登录一次。
- 安卓 App 用 Capacitor 打包、资源内置（非薄壳）：工程 `/workspace/goodwork-apk`，`build-apk.sh` 一键出包；App 内 `env.js` 强制生产环境，前端关闭 PWA 安装与 SW，导出/下载改走系统分享。
- 3D 性能档位在 `main.js`：工作台打开（`body.is-focus`）时暂停渲染并隐藏画布；手机 DPR 1.2、关闭泛光；桌面 DPR ≤1.5；渲染上限 60fps；连续低帧自动降档（`degradeQuality`）。

## 6.6 附件金额识别与风险标记（v19 起）

### 架构

- 运行位置：申请人手机浏览器 / 安卓 WebView 本地。使用 `vendor/tesseract/tesseract.min.js` + `worker.min.js` + `core/*` + `lang/chi_sim.traineddata`、`lang/eng.traineddata`；不调用云端 OCR，不上传图片到第三方。
- 入口：`src/ui/reimburse.js` 的 `saveDrawer()` 在 `pushNow()` 成功后调用 `runRiskCheck(task.id)`，异步执行，不拦截提交。
- 识别模块：`src/core/receiptOcr.js`。
  - `isImageAttachment(att)`：只处理图片附件，PDF/文档跳过。
  - `checkTaskAttachments({{task, getBlob, onProgress}})`：逐张读取 IndexedDB 附件 → 本地识别 → 汇总风险。
  - `parseTsv` / `extractAmount`：解析 Tesseract TSV 行并提取金额。
  - `assessRisk`：按阈值给出 `match / pending / risk / unrecognized`。
- 预处理：灰度 → 深色截图反色（均值 <120）→ 最长边 2x（上限 3200px）→ 3x3 锐化；每张图跑 PSM 6 与 PSM 11 两遍，按稀疏页面规则选主/备结果。
- 金额规则（与离线验收脚本一致）：
  - 电商：优先“实付款”后的金额；先用后付/待付款取“确认收货后再付款/实付价/待付款”行。
  - 支付成功/转账：取字号最大的金额行；转账截图即使金额一致也只标“待核对”。
  - 订单列表：优先“合计”行，否则把“已完成”附近金额相加。
  - 账单/收据：优先“合计/总计/实收/应收/小写”行。
  - 其他：仅当页面出现“支付/账单/订单/收据/合计/实付/转账/商品/已完成/元”等语义线索时回退取最大金额行；否则“未识别”，不自动填金额。
- 风险阈值：
  - 差额 ≤0.01 → `match`（金额一致）
  - 差额 >2 且 >申报金额 5% → `risk`（金额不符）
  - 其余差额 → `pending`（待核对）
  - 全部图片未识别，或部分未识别且未构成 `risk` → `unrecognized`（未识别）
  - 含转账截图 → 最高只到 `pending`

### 数据链路

1. `checkTaskAttachments()` 返回 `{{items, level, amount, reason, flagged, diff}}`。
2. `runRiskCheck()` 先写本地任务字段并 `renderAll()`，再调用 `cloud.saveRiskCheck(taskId, items)`。
3. `AuthCloudSync.saveRiskCheck()` → 云函数 `risk-save`：
   - 校验收件人、状态（submitted/approved）、管理员是否已核对；
   - 服务端用同一套阈值复算，写 `goodwork_tasks.risk_*`；
   - 删除并重建 `goodwork_attachment_ocr` 明细（逐附件金额/状态/置信度/原因）；
   - 写审计 `risk-check`。
   - 若 items 全部是“本机缺少附件缓存”，拒绝覆盖，保留原结果。
4. 管理员操作 → `AuthCloudSync.reviewRisk()` → 云函数 `risk-review`：
   - `confirm`：`risk_review='confirmed'`
   - `ignore`：`risk_flag=false, risk_review='ignored'`
   - `manual`：写入管理员补录的实际金额，重新分级，`risk_source='manual'`、`risk_review='confirmed'`
   - 全部写审计 `risk-review`。

### 数据库

`goodwork_tasks` 新增：`risk_flag boolean`、`risk_level text`、`risk_amount numeric(12,2)`、`risk_reason text`、`risk_source text`、`risk_review text`、`risk_checked_at timestamptz`。

`goodwork_attachment_ocr`：`id / task_id / attachment_id / attachment_name / recognized_amount / status / reason / confidence / raw_text / created_at`，按 `task_id` 查询。

### 前端表现

- 卡片角标：金额一致 / 金额待核对 / 金额不符 / 金额未识别。
- 非一致卡片展开后显示：申报金额、识别金额、差额、原因、逐附件结果；管理员多三个按钮：确认无误 / 补录金额 / 忽略。
- 筛选栏“金额核对”：全部 / 异常待核对 / 金额不符 / 待核对 / 未识别 / 金额一致。
- Excel 明细新增“金额核对”列（`riskText()`）。

### 已知边界

- 手写收据/潦草字迹按设计“未识别”，需管理员补录后重新比对。
- PDF 与文档附件跳过识别；一笔报销只做图片附件。
- OCR 在客户端执行，识别结果属于辅助风控，不替代人工复核；首次识别需加载约 10MB 模型，手机上可能需要数秒。
- 一笔报销多张图片时金额求和；单图多笔订单按“合计/已完成”规则处理。

## 6.7 批量审批与批量标记已报销（v20 起）

- 仅管理员可见：卡片左侧出现复选框；“待报销”列中 `serverStatus = submitted / approved` 的记录可勾选。
- 批量工具栏：`rbBatchBar`（看板上方），显示已选笔数与合计金额；“全选”按当前筛选范围选中所有可批量记录。
- 两个动作：
  - `一键审批`：只处理选中的 `submitted` 记录，逐笔调用云函数 `review`（approve）。
  - `一键标记已报销`：只处理选中的 `approved` 记录，逐笔调用云函数 `reimburse`。
- 实现位置：
  - `reimburse.js`：`selectedTaskIds`、`eligibleBatchTasks()`、`renderBatchBar()`、`selectAllEligible()`、`batchApproveSelected()`、`batchReimburseSelected()`、`clearSelection()`。
  - `authCloudSync.js`：`batchApproveTasks()` / `batchReimburseTasks()` 逐笔复用单笔 action，最后统一 `pullNow()`；单笔状态已变化时跳过。
- 状态行为：审批后保留选中，便于紧接着“一键标记已报销”；报销后清空选中；被跳过的记录会从选中集合移除。
- 当日已处理金额：批量报销后的 `pullNow()` 会走 `withProcessedBackfill()`，多笔报销都会回填为“当日已处理”。
- 没有新增云函数 action；批量是前端编排，服务端仍使用 `review` / `reimburse`，因此不需要改数据库或重新部署云函数。

## 6.8 员工直达与申请范围（v21 起）

### 非管理员直达（保留返回场景）

- `boot.js` 统一加载 `main.js`（3D 场景）；`main.js` 的 `boot()` 检测到非管理员时设置 `noIntro` 并立即调用 `enterGarageFlow()`，跳过开场运镜直接打开报销台。
- `enterGarageFlow()` 对非管理员使用 0ms 打开计时，工作台立即出现；3D 场景在后台暂停，不再影响操作。
- 员工保留“返回场景”按钮与“更多 → 返回场景”，点击后正常回到 3D 场景；再次进入也立即打开报销台。
- 管理员保持原有开场运镜与手动进入。
- 账号入口只保留一个：`boot.js` 挂载 `gw-user-chip` 前会移除同页已有 chip，并去重 `.rb-top-actions` 内的旧 chip。

### 员工申请范围

规则同时存在于 `src/core/reimburseConfig.js` 与云函数 `api`（两处必须同步）：

| 账号 | 可申请范围 |
|---|---|
| 刘长江 / 龚宇 / 陈俊杰 / 林福承（含“林承福”别名）/ 罗阳 | 部门：打车费、停车费、货运物流（运费）、福利费、客户退款、门店运维；其中门店运维只允许分类“工具、耗材” |
| 橘子 | 只允许洗美部门 |

- 前端：新建表单只展示允许的部门/分类；橘子部门下拉锁定；编辑历史单据时保留原部门/分类并提示“仅可保持原值”。
- 服务端：`create`/`update` 用 `checkApplyLimit()` 校验；历史记录“部门+分类都不变”时放行，防止旧单据无法编辑。
- 管理员不受限制。
- 服务端校验已于 2026-12-05 随 `api` 云函数部署；前端限制 + 服务端校验双重生效。

### 桌面顶栏修复

- `body.is-reimburse` 时隐藏全局 `.topbar / .quest-rail / .bottom-bar / .loading / .tooltip`，避免 3D 顶栏与工作台顶栏重叠。
- 1440px 以下收起云同步/自检/发票/返回场景的文字，账号只显示头像，减少右侧拥挤。

## 6.9 管理员核对状态常显（v22.1 起）

- 触发问题：管理员卡片只在下述条件显示核对角标：`risk_level` 有值且 `risk_review !== 'ignored'`；无识别数据、PDF 附件、识别未完成或管理员忽略后，卡片完全看不到金额核对状态。
- 修改 `reimburse.js` 的 `cardHtml()`：
  - 角标状态扩展为 金额一致 / 金额待核对 / 金额不符 / 金额未识别 / 金额未核对 / 已忽略核对 / 无附件。
  - 管理员对任何有附件的记录都展示核对面板：申报金额、附件识别金额、差额、原因、逐附件明细。
  - `match` 也展示面板；无数据、已忽略、无附件分别给出对应原因。
  - 管理员操作：`确认无误`（有识别结果且未确认）、`补录金额`（始终可用；已忽略时显示“重新补录”）、`忽略`（风险/待核对/未识别时可用）。
  - 非管理员保持原行为：只在存在风险结论且非一致时显示面板。
- `applyCloudState()` 的 `sigOf()` 增加 `risk_flag / risk_level / risk_amount / risk_reason / risk_source / risk_review / risk_checked_at / ocrItems`，防止云端核对结果变化但卡片不刷新。
- `riskText()` 同步支持“已忽略核对”和“未核对”，保证 Excel/报表与卡片状态一致。
- 样式：`reimburse.css` 增加 `.rb-risk-panel--match / --unchecked / --ignored`。

## 6.10 撤销申请后立即移除（v22.2 起）

- 现象：员工在卡片上点“撤销”并确认后，记录仍留在待报销列。
- 原因：云函数 `cancel` 把 `status` 改为 `cancelled`，但 `list` 仍返回；`mapTask` 把非 reimbursed/supplemented 的状态统一映射成 UI `pending`，于是卡片继续显示。
- 修复（纯前端，不改云函数）：
  - `authCloudSync.pullNow()`：映射前过滤 `t.status === 'cancelled'`；`_remote` 保留全部服务端记录，避免影响推送判断。
  - `reimburse.js loadTasks()`：启动时过滤本地缓存中的 `cancelled` 记录并回写。
  - `reimburse.js applyCloudState()`：归一化前过滤 `status/serverStatus === 'cancelled'`，兼容旧云端数据。
  - `cancelTask()` 仍在撤销后调用 `pullNow()`，因此卡片会立即从看板消失。
- 验证：本地注入“已撤销 + 正常待审批”两条缓存/云状态，加载与应用云端状态后都只剩正常记录；生产页面版本 v22.2、APK v1.0.9。

## 6.11 报销卡片附件可预览（v22.3 起）

- 需求：管理员在看板上核对时需要直接看到附件内容，不再只能看到“附件 N”角标。
- 卡片渲染（`cardHtml()`）：附件存在时渲染 `.rb-card-files`，每个附件一行：
  - 图标（图片/文档）、文件名、大小、`云端`/`本地`来源；
  - 若 `task.ocrItems` 有对应 `attachmentId`，显示“识别 ¥x”或“未识别”；
  - 行按钮 `data-rb="preview-attach"`，携带 `data-id`（任务）与 `data-attach-id`（附件）。
- 预览（`openAttachmentPreview(taskId, attachmentId)`）：
  - 弹层先显示“正在读取附件…”，通过 `ensureAttachmentBlob(meta)` 从 IndexedDB 或云端读取；
  - 图片：`<img>` 直接显示；PDF：`<iframe>` 内嵌；其他：`.rb-preview-doc` 文件信息 + 下载；
  - 底部 `.rb-preview-bar` 显示“名称 · 大小”并提供“下载附件”；
  - `previewRequestId` 防止连续点击导致旧请求覆盖新预览；关闭时 revoke blob URL。
- 样式：`reimburse.css` 的 `.rb-card-files / .rb-card-file / .rb-preview-loading / .rb-preview-figure / .rb-preview-pdf / .rb-preview-bar`。
- 验证：图片 + PDF 两个附件均可从卡片打开预览；关闭后弹层隐藏；控制台无错误。

## 6.12 提交后附件金额核对修复（v22.4 起）

- 现象：员工新增报销后，管理员卡片一直显示“金额未核对”，没有自动识别金额。
- 根因链路：
  1. `saveDrawer()` 用本地 `att-*` ID 把图片存入 IndexedDB；
  2. `pushNow()` → `uploadAttachment()` → 云函数 `attach` 生成新的服务端附件 ID；
  3. `pushNow()` 末尾 `pullNow()` 用服务端附件 ID 覆盖本地任务；
  4. `runRiskCheck()` 拿到服务端 ID 去 IndexedDB 读图 → 找不到 → 每项都是“本机缺少附件缓存”；
  5. 云函数 `risk-save` 检测到全部缺缓存后拒绝保存，风险字段保持为空。
- 修复：
  - `authCloudSync.js` 构造器新增 `putAttachmentBlob` 回调；`uploadAttachment()` 在 `attach` 成功后，把原图以服务端附件 ID 再存一份。
  - `reimburse.js` 构造器把 `putAttachmentBlob` 绑定到 `storeAttachmentBlob(id, new File(...))`。
  - `runRiskCheck()` 的 `getBlob` 先读本机 ID，未命中时用附件元数据 `ensureAttachmentBlob()` 走云端下载并缓存。
  - `saveDrawer()` 不再在 `pushNow()` 后重复调用 `syncTaskAttachments()`；附件上传已由 `pushNow()` 内的 `uploadTaskAttachments()` 完成，重复调用会产生重复附件记录。
- 验收：本地模拟服务端附件 ID 且本机无缓存，OCR 自动下载并识别 ¥5,600.00，风险等级 `match`，`saveRiskCheck` 收到 `recognized` 明细；生产 v22.4 / APK v1.0.11。

## 6.13 支付截图金额识别优化（v22.5 起）

- 样本：货拉拉支付详情截图，页面大号为 `-16.91`，另有 `招商银行信用卡(7999)`、交易单号、商户单号、时间等干扰数字。
- 旧问题：`7999` 所在行含“支付”被当作好词，且行高评分不低，`hero` 选中 7999；P6/P11 两次分页只按“是否为空”回退，可能永久采用错误结果。
- 新规则：
  - `amountsIn()`：拒绝括号内纯整数、卡号/尾号/单号后的数字、日期时间数字、超过 8 位的长数字；只有带货币符号或“合计/实付/支付”等语义时才允许无小数点整数。
  - `scoreLine()`：新增 `META_WORDS` 重罚；独立成行金额 +5、两位小数再 +2；卡号括号行再 -6。
  - `extractAmount()`：支付成功/转账优先取独立大号金额行；`hero` 需达到最低分；所有返回值带 `quality`，收据/实付/独立金额优先级更高。
  - `recognizeBlob()`：PSM6 与 PSM11 都有结果时按 `quality` 取更高者，不再只判断 `amount == null`。
- 验收：样本图片输出 16.91；合成“仅卡号行”用例输出未识别；收据合计/电商实付款用例保持正确。

## 6.14 正式启用前数据清理与本地重置（v22.6 起）

- 云端清理（2026-12-07）：
  - `goodwork_attachment_ocr`、`goodwork_attachments`、`goodwork_processed`、`goodwork_tasks`、`goodwork_audit` 全部 `delete`；
  - `goodwork_meta` 仅保留 `schema_version`，附件 meta/workspace/deleted_ids 清除；
  - `goodwork_audit` 序列重置；
  - 存储桶 `tasks` 80 个对象全部删除（先下载到本机备份）；
  - `goodwork_users` 保留 10 个账号。
- 备份：库内 `goodwork_*_bak_official_20261207`；本机 `/workspace/rollback/cloud-data-20261207/`。
- 前端本地重置：
  - `reimburse.js` 顶部新增 `PENDING_CREATE_KEY / LOCAL_RESET_KEY / LOCAL_RESET_EPOCH`；
  - `ReimburseBoard` 构造器最先调用 `applyLocalReset()`；
  - 首次加载清空任务/已处理/待创建 localStorage，清空 IndexedDB `attachments` store，并重置云同步实例的 `_pendingCreates`；
  - 测试页注入旧数据后验证：tasks=0、lsTasks=null、lsProcessed=null、pending=[]、attachmentCount=0、epoch=`20261207-official-start`。
- 发布：v22.6、部署 `dep_6b1673b40d2b7c24b03b9bfb`、APK v1.0.13（versionCode 14）。

## 6.15 iPhone 加载卡死修复（v22.7—v22.8 起）

- 现象：iPhone 打开工作台停在 0%，进度条不动。
- 根因：旧版 iOS Safari / 微信 WebView 不支持 import map，`main.js` 的 `import * as THREE from 'three'` 无法解析，动态 import 直接失败；原 `enter()` 把错误抛回登录 catch，加载层无人处理。
- `boot.js` 修改：
  - 新增 `openPureBoard(reason)`：隐藏 `#loading` 和 `#scene`，设置 `window.__GW_FALLBACK__`，创建 `AuthCloudSync`（若全局不存在），动态加载 `ReimburseBoard` 并 `open()`；异常时显示 `showBootError()`。
  - `enter()` 捕获 `main.js` 加载失败后进入纯报销模式；成功后继续执行原有账号 chip 挂载逻辑。
  - 新增 `?fallback=1`：登录后直接进入纯报销模式，作为旧设备/排障入口。
  - 新增 `clearCacheAndReload()`：注销 Service Worker、清空 CacheStorage、刷新；不清 localStorage，保留登录。
- `index.html` 看门狗：
  - 每 1 秒检查登录门/`.rb-shell`/错误层；15 秒后若 `#loadingPct` 仍为 0%，在加载层插入提示；
  - 两个按钮：清除缓存并重试、进入纯报销模式（`?fallback=1`）。
- 验收：生产 `?fallback=1` 登录 heyuexin0010，三列报销台与账号 chip 正常，3D 画布隐藏；版本 v22.8、APK v1.0.14。

## 6.16 场景初始化失败自动进入报销台（v22.9 起）

- 现象：员工手机进入后显示“场景初始化失败，请查看控制台日志。”+ `ERR`，不是 0% 卡死。
- 根因：`main.js` 底部 `app.boot().catch` 仅更新加载文案；异常发生在场景装配阶段（WebGLRenderer 已创建），未命中 v22.7 的 WebGL 创建失败分支。
- `main.js` 修改：
  - 新增 `GoodworkApp.enterReimburseFallback(reason)`：设置 `window.__GW_FALLBACK__`，隐藏 `#loading` 与 `#scene`，`body.is-reimburse`，创建/复用 `ReimburseBoard`，`open()` 后 toast 提示纯数据模式。
  - WebGLRenderer catch 调用该方法；移除未定义的 `openCloudAttachmentFromUrl()` 调用。
  - `app.boot().catch` 调用该方法，替代仅显示“场景初始化失败 ERR”。
- 验收：生产环境 WebGL 被禁用，控制台出现 `Error creating WebGL context`，仍自动进入三列报销台；页面无“场景初始化失败”，账号显示“贺粤新 · 成员”。
- 发布：v22.9、部署 `dep_6b1ba847b9f2232c7386bf36`、APK v1.0.15（versionCode 16）。
- 日期字段加宽到 176px、输入框 100% 居中，避免中文日期溢出。
- 账号 chip 去重，解决右上角出现两个账号。

## 6.17 员工可改待审批申请 + 管理员代报归属修复（v22.10 起）

- 需求：员工可以修改“已提交、仍在待审批”的本人申请；管理员代报时选择其他报销人员，申请人必须显示为所选员工，并归属到该员工账号。
- 前端（`src/ui/reimburse.js`）：
  - 卡片按钮拆分为 `canEditTask / canDeleteTask`：管理员可编辑任意记录；成员可编辑本人 `draft / submitted`（及尚未上云的本地记录）；`approved / reimbursed / rejected` 仍不可编辑。
  - 编辑保存时保留原 `serverStatus`，保存后卡片继续显示“待审批”，不会误显示为草稿。
  - 报销人员下拉合并管理员可见的真实账号姓名（`this.cloud.users`）、内置名单与历史申请人，减少手输姓名不一致。
- 同步层（`src/core/authCloudSync.js`）：
  - `create / update` 请求补传 `applicant`；字段变更比较纳入 `applicant`，管理员改报销人员会真正写回云端。
  - `pullNow()` 缓存管理员可见账号列表 `users`，供下拉使用。
- 云函数（`cloudbase-staging/functions/api/index.js`）：
  - 新增 `resolveApplicant()`：管理员代报按姓名或用户名匹配 `goodwork_users`（仅 `active`），写入目标员工 `applicant` 与 `applicant_uid`；查不到账号时保留输入姓名、`applicant_uid=null`、`legacy_unclaimed=true`，不再落到管理员名下。
  - `create`：成员仍强制本人姓名与 UID；管理员使用代报解析结果，INSERT 增加 `legacy_unclaimed` 列。
  - `update`：先按 ID 读原记录，管理员可改任意 `draft/submitted` 并同步归属；成员仅可改本人记录，`applicant` 不可改；员工范围校验复用原部门/分类。
  - `attach / submit / cancel`：管理员可对代报记录上传附件、提交与撤销；成员仍限本人；附件允许在 `submitted` 状态补传（编辑时新增附件）。
  - `risk-save`：管理员可对代报记录写入金额核对结果，员工仍限本人。
- 验收：离线 mock 云函数覆盖管理员代报（写入贺粤新/uid）、成员改本人 submitted、成员改他人被拒、管理员补传附件/提交/金额核对；生产发布后由管理员与员工账号各跑一遍。
- 已知边界：报销人员姓名查不到对应账号时，记录标记“历史待认领”，需管理员在卡片上“认领”归属；管理员代报不套用目标员工的部门/分类限制。
- 发布：v22.10、APK v1.0.16（versionCode 17）。

## 6.18 默认无发票 + 发票选项金光 + 默认本月视图（v22.11 起）

- 新建报销：`openDrawer()` 的默认值由 `hasInvoice: true` 改为 `false`，表单默认选中“无发票”。
- 发票切换：标签容器增加 `rb-toggle--invoice`，淡金色边框 + 呼吸光晕，选中项金色渐变、内描边与文字微光；`prefers-reduced-motion` 下关闭动画。
- 默认视图：构造器与 `open()` 的 `filterStart/filterEnd` 改为「本月 1 日 → 今天」；`filter-reset` 也回到本月。
- 判定：新增 `isDefaultRange()`；默认本月与单日视图不再被 `filtersActive()` 视为筛选，筛选栏不高亮，顶部标题显示“本月 / MONTH”。
- 发布：v22.11、APK v1.0.17（versionCode 18）。

## 6.19 查询全部权限 + 报销小结导出（v22.12 起）

- 查询全部：云函数新增 `VIEW_ALL_NAMES = ['甘文康', '李古月']` 与 `canViewAll()`；`list` 对这两个账号不再按 `applicant_uid` 过滤，可看到全部报销；`profile` 下发 `uid` 与 `viewAll`。仅扩大查询范围，审批/报销/改归属/风险核对等仍是管理员专属。
- 前端权限：新增 `canViewAll()` 与 `isOwnTask()`；卡片编辑、删除、撤销只对自己（管理员除外），删除确认与编辑入口增加二次校验，避免查询账号误改他人单据。
- 报销小结导出：导出卡片新增“报销小结”按钮，仅管理员与拥有 `viewAll` 的账号可见可导出；范围固定最近 5 天（今天往前 4 天），只统计金额 > ¥100 的申请。
- 报表结构（ExcelJS，失败自动回退 XLSX）：申请人汇总（笔数/合计/重点分类笔数）+ 按申请人分组的明细（日期、申请人、部门、分类、报销内容、金额、发票、状态、重点提醒）。
- 特殊提醒颜色：部门或分类命中「门店运维 / 其他 / 投放充值款 / 备货产品」时整行橙色底纹，分类与提醒列加粗橙字，并标注“重点提醒：xxx”。
- 发布：v22.12、APK v1.0.18（versionCode 19）。
- v22.13 起改为看板内网页视图，不再导出 Excel，见 6.20。

## 6.20 报销小结改为网页视图（v22.13 起）

- v22.12 的“报销小结”是 Excel 导出；本版改为点击按钮后在看板内打开网页，不下载文件。
- 新增 `#rbSummaryModal`：标题、统计区间（最近 5 天、金额 > ¥100）、合计金额 / 笔数 / 申请人数 / 重点分类数 / 附件数。
- 内容：申请人汇总卡片 + 按申请人分组的明细；每条显示时间、部门·分类、重点提醒、发票、状态、金额与报销内容。
- 附件：图片直接显示缩略图（本机缓存优先，缺失时自动云端下载），PDF/文档显示文件名；点击缩略图或文件直接打开原有附件预览弹层，可查看原件或下载。
- 交互：关闭时释放缩略图 ObjectURL；Esc 先关附件预览、再关小结；权限仍仅管理员、甘文康、李古月。
- 验收：本地 mock 5 条（3 条重点分类、4 张缩略图），浏览器实测 `RESULT PASS items=5 flags=3 thumbs=4`，无控制台错误。
- 发布：v22.13、APK v1.0.19（versionCode 20）。

## 6.21 响应速度与附件上传优化（v22.14 起）

- 基线（本地 120 条、每条 2 个附件）：默认渲染 76ms、带动画 341ms、报销小结首次打开 357ms、主线程压缩 3000×2000 图片约 200—500ms。
- 看板渲染：
  - `renderAll()` 默认 `animate=false`，只有显式传入 `fromRects` 的拖拽仍执行 FLIP 动画。
  - `renderCards()` 增加按列内容签名缓存，数据未变化的列跳过 `innerHTML` 重建；重复渲染 76ms→4ms，单条变更约 31ms。
  - 报销人员下拉按姓名签名缓存，避免每次渲染重建 `<select>`。
- 附件上传：
  - 新增 `src/core/imageWorker.js`：`createImageBitmap` + `OffscreenCanvas` 在后台线程压缩，主线程不再被大图解码阻塞。
  - ≤900KB 图片跳过压缩直接上传；大图压缩到 1600px / JPEG 0.82。
  - `uploadTaskAttachments()` 两路并发，每个附件处理完主动让出主线程。
- OCR：
  - 保存后改用 `requestIdleCallback`（兜底 1.2s）再启动，避免与抽屉关闭、列表重绘抢主线程。
  - 识别完成只 `refreshCard()` 更新单卡并静默写本地缓存，不再整板重绘和重复推送。
- 报销小结：
  - 分组按帧插入，明细行启用 `content-visibility: auto`，长列表首屏更快。
  - 缩略图两路并发加载，每条最多展示 2 张 + 剩余数量。
- 样式：移除全屏 `.rboard` 的 `backdrop-filter: blur(26px)`，降低中低端机 GPU 负担。
- 验证：本地基准与功能回归 PASS；预览站 v22.14 已发布，但该域名未加入 CloudBase 安全域名，登录被 403 拦截，改以生产站登录实测：看板、新增表单、默认无发票、发票金光样式均正常，无业务控制台错误。
- 发布：v22.14、部署 `dep_6b35e70e18a480f138b8d83a`、APK v1.0.20（versionCode 21）。

## 6.22 附件一次多选（v22.15 起）

- 附件输入框增加 `multiple` 与 `accept`（图片 + PDF/DOC/XLS/TXT/CSV），手机相册和文件管理器可一次勾选多张图片。
- `addFiles()` 原本已支持处理多个文件，本次只放开输入框；多选后逐个校验类型与大小，非法文件单独提示，合法文件全部加入列表。
- 提示文案改为“可一次选择多张”。
- 验证：本地模拟一次选择 6 个文件（5 个合法 + 1 个 exe），列表加入 5 条、exe 被拒绝、`multiple=true`；测试站已发布 v22.15；生产登录后确认输入框多选生效。
- 发布：v22.15、部署 `dep_6b35f251773b84b164183b35`、APK v1.0.21（versionCode 22）。

## 7. 改动协议（每次必须执行）

1. **确认版本**：账号菜单 `BUILD`、`CODE_STATE.md`、当前部署 ID 三者一致。
2. **定位**：先用函数名/关键字搜索，读完整方法；不要只读片段。
3. **判断层次**：前端展示 / 业务规则 / 同步 / 云函数 / 数据库，逐层确认要不要一起改。
4. **改版本号**：`index.html` → `boot.js` → `main.js` 的 `?v=` 与 `boot.js BUILD` 一起更新。
5. **预览验证**：用成员、管理员两个账号跑登录、新建、审批、报销、删除、导出。
6. **生产发布**：先预览站，后生产站；记录部署 ID。
7. **更新文档**：本文件行号、`CODE_STATE.md` 哈希、Word 文档对应章节。

## 8. 已知限制（不要误当 Bug）

- 发票“已取得”标记目前只写本地，认证模式没有云端 action。
- 高额配件三个字段（highValuePart / crossMonth / stockingCost）前端计算，云函数 create/update 未完整写入。
- 任务列表 `list` 最多返回 200 条，暂无分页。
- 删除任务只删数据库登记，云存储对象文件保留。
- “已补充附件”列是旧版遗留，服务端不会产生 `supplemented` 状态。
- 驳回 `rejected` 为终态，当前不能重新提交。
- 管理员代报时若姓名查不到账号，记录落入“历史待认领”，需手动认领；代报不套用目标员工的部门/分类限制。
- “查看全部”账号按姓名硬编码在云函数（甘文康 / 李古月），改名或新增需重新部署云函数。

## 9. Word 文档章节映射

| 想了解 | 看 Word 文档 |
|---|---|
| 架构、请求链路 | 第 2、3 章 |
| 启动与登录 | 第 4 章 |
| 业务核心方法 | 第 5 章、第 10 章 |
| 同步规则 | 第 6 章 |
| 云函数与数据库 | 第 7、8 章 |
| 全流程 | 第 9 章 |
| 改动指南 | 第 11 章 |
| 已知坑 | 第 12 章 |
| 附件金额识别与风险标记（v19） | 第 15 章、本文件 6.6 |
| 批量审批与批量标记已报销（v20） | 第 16 章、本文件 6.7 |
| 员工直达 / 申请范围 / 桌面顶栏（v21—v22） | 第 17 章、本文件 6.8 |
| 管理员核对状态常显（v22.1） | 本文件 6.9、CODE_STATE 4.8 |
| 撤销申请后立即移除（v22.2） | 本文件 6.10、CODE_STATE 4.9 |
| 报销卡片附件可预览（v22.3） | 本文件 6.11、CODE_STATE 4.10 |
| 提交后附件金额核对修复（v22.4） | 本文件 6.12、CODE_STATE 4.11 |
| 支付截图金额识别优化（v22.5） | 本文件 6.13、CODE_STATE 4.12 |
| 正式启用前数据清理与本地重置（v22.6） | 本文件 6.14、CODE_STATE 4.13 |
| iPhone 加载卡死修复（v22.7—v22.8） | 本文件 6.15、CODE_STATE 4.14 |
| 场景初始化失败自动进入报销台（v22.9） | 本文件 6.16、CODE_STATE 4.15 |
| 员工可改待审批申请 + 管理员代报归属（v22.10） | 本文件 6.17、CODE_STATE 4.16 |
| 默认无发票 + 发票金光 + 默认本月（v22.11） | 本文件 6.18、CODE_STATE 4.17 |
| 查询全部权限 + 报销小结导出（v22.12） | 本文件 6.19、CODE_STATE 4.18 |
| 报销小结改为网页视图（v22.13） | 本文件 6.20、CODE_STATE 4.19 |
| 响应速度与附件上传优化（v22.14） | 本文件 6.21、CODE_STATE 4.20 |
| 附件一次多选（v22.15） | 本文件 6.22、CODE_STATE 4.21 |
'''

# ---------------- CODE_STATE ----------------
hash_files = ['index.html', 'src/auth/boot.js', 'src/main.js', 'src/ui/reimburse.js',
              'src/core/authCloudSync.js', 'src/core/imageWorker.js',
              'src/core/receiptOcr.js', 'src/core/selfcheck.js', 'src/core/env.js',
              'src/core/reimburseConfig.js', 'src/core/pwa.js', 'src/core/env.js', 'sw.js', 'manifest.json',
              'cloudbase-staging/functions/api/index.js',
              'cloudbase-staging/schema.sql', 'cloudbase-staging/base-schema.sql']
hrows = []
for f in hash_files:
    p = os.path.join(ROOT, f) if not f.startswith('cloudbase-staging') else os.path.join(str(Path(ROOT).parent), f)
    if os.path.exists(p):
        hrows.append((f, len(lines_of(p)), sha(p)))

state = f'''# GOODWORK 代码状态快照（CODE_STATE）

> 快照日期：{GEN_DATE} · 系统版本：**{VERSION}** · 构建：`BUILD = '{BUILD}'`
> 用途：判断“文档/索引”是否与当前代码一致；发现漂移时先更新本文件，再改业务代码。

## 1. 当前部署

| 项目 | 值 |
|---|---|
| 生产站点 | https://37l9gib3n8sziipttw9.traesite.cn |
| 生产部署 ID | `{PROD_DEP}` |
| 预览站点 | https://37m3azrfslbooai6pa4.traesite.cn |
| 预览部署 ID | `{PREVIEW_DEP}` |
| 生产环境 | attractive-starfish-d0bp2e865971（上海） |
| 预览环境 | ready-puma-d4gmuy5yeca0a8f3c |
| 云函数 | `api` · Node.js 18.15 · 256MB · 20s |
| 存储桶 | `tasks` |
| 安卓安装包 | `/workspace/GOODWORK-Android-v1.0.21.apk`（包名 cn.goodwork.finance · versionCode 22 · 资源内置，非薄壳，含 OCR 模型） |
| 安卓下载地址 | https://37l9gib3n8sziipttw9.traesite.cn/download/GOODWORK.apk |
| 安卓构建工程 | `/workspace/goodwork-apk`（Capacitor 7；`build-apk.sh` 一键出包） |
| 安卓签名证书 | `/workspace/GOODWORK-release.jks`（alias `goodwork`，密码由管理员单独保管） |

## 2. 关键文件指纹

| 文件 | 行数 | SHA-256（前 16 位） |
|---|---|---|
''' + ''.join(f'| {f} | {n} | `{h}` |\n' for f, n, h in hrows) + f'''
> 校验方法：`shasum -a 256 <文件> | cut -c1-16`。
> 若哈希与上表不一致，说明代码已变更；先确认变更内容，再更新本表与 `CODE_MAP.md`。

## 3. 版本号位置

| 位置 | 当前值 |
|---|---|
| `index.html` → `boot.js` | `?v={BOOT_VER}` |
| `boot.js` → `main.js` | `?v={MAIN_VER}` |
| `main.js` → `reimburse.js` | `?v={REIMBURSE_VER}` |
| `reimburse.js` → `receiptOcr.js` | `?v={OCR_VER}` |
| `boot.js` 的 `BUILD` | `{BUILD}` |
| `index.html` → `pwa.js` | `?v={PWA_VER}` |
| `sw.js` 的 `CACHE` | `{SW_CACHE}` |

发布新版本时，这五处必须一起改，否则浏览器会混合加载新旧模块。

> `sw.js` 的 CACHE 命名包含版本与日期；每次发布递增日期/字母即可。

## 4. 当前数据与配置事实

- 生产数据库当前记录数：**2026-12-07 正式启用前已清理**，任务/附件/OCR/审计/已处理记录为 0；保留 11 个账号（含 2026-12-09 新增的 `heyuexin0010` 贺粤新）与表结构。
- 数据清理备份：库内备份表 `*_bak_official_20261207`；本机备份 `/workspace/rollback/cloud-data-20261207/`（db JSON + 80 个存储对象 + manifest）。
- 生产匿名登录：已关闭；所有访问必须登录。
- API Key：云函数环境变量 `TCB_API_KEY`，永不过期。
- 云存储策略：控制台配置，代码库无策略 SQL；改策略需在控制台操作并记录在此。
- 生产数据备份表：`goodwork_tasks_bak_20261127`、`goodwork_attachments_bak_20261127`、`goodwork_users_bak_20261127`。

## 4.5 附件金额识别与风险标记（v19 起）

- 引擎：手机本地 Tesseract.js（`vendor/tesseract`，chi_sim+eng fast 模型），不调用云端 OCR，不上传图片到第三方。
- 识别模块：`src/core/receiptOcr.js`；提交成功后由 `reimburse.js` 的 `runRiskCheck()` 异步触发，不拦截提交。
- 范围：只识别图片附件；PDF/Word/Excel 跳过。多张图片金额求和。
- 风险字段（`goodwork_tasks`）：`risk_flag / risk_level / risk_amount / risk_reason / risk_source / risk_review / risk_checked_at`。
- 明细表：`goodwork_attachment_ocr`（逐附件金额、状态、原因、置信度、原始文本）。
- 云函数新增 action：`risk-save`（申请人提交识别结果，服务端复算）、`risk-review`（管理员确认/忽略/补录）。
- 分级：差额 ≤0.01 一致；>2 且 >5% 风险；其余待核对；全部未识别或部分未识别且未构成风险 → 未识别；含转账截图最高只到待核对。
- 管理员入口：卡片角标 + 展开面板（确认无误 / 补录金额 / 忽略）；筛选栏“金额核对”；Excel 明细“金额核对”列。
- v22.1 起管理员卡片始终显示核对状态：金额一致 / 待核对 / 不符 / 未识别 / 未核对 / 已忽略核对 / 无附件；即使没有识别数据也展示申报金额、识别金额（—）和补录入口。
- 验收结论：6 张真实截图浏览器实测 5 张金额准确；手写收据按设计“未识别”，需人工补录。

## 4.6 批量审批与批量标记已报销（v20 起）

- 仅管理员：卡片复选框 + 看板上方批量工具栏（全选、已选金额、一键审批、一键标记已报销）。
- 审批只处理 `submitted`，报销只处理 `approved`；逐笔调用现有 `review` / `reimburse`，最后统一 `pullNow()`。
- 没有新增云函数 action、数据库字段或表；批量属于前端编排。
- 审批后保留选中以便立即报销；报销后清空；状态已变化的记录会被跳过并提示。
- 相关方法：`reimburse.js` 的 `renderBatchBar / selectAllEligible / batchApproveSelected / batchReimburseSelected`；`authCloudSync.js` 的 `batchApproveTasks / batchReimburseTasks`。

## 4.7 员工直达与申请范围（v21 起）

- 非管理员登录：仍加载 `main.js`，但跳过开场运镜并立即打开二级报销工作台；保留“返回场景”，可正常回到 3D 场景。
- 员工范围：刘长江、龚宇、陈俊杰、林福承（兼“林承福”）、罗阳只能申请 打车费/停车费/货运物流（运费）/福利费/客户退款/门店运维（仅工具、耗材）；橘子只能申请洗美部门。
- 前端规则：`reimburseConfig.js` 的 `EMPLOYEE_APPLY_LIMITS / applyLimitFor / allowedDepartmentsFor / allowedCategoriesFor / applyLimitHint`。
- 服务端规则：云函数 `checkApplyLimit()`，在 create/update 校验；历史单据部门+分类不变时放行。
- 部署状态：服务端校验已随 v21（2026-12-05）部署到 `api` 云函数；前端限制 + 服务端校验双重生效。
- 桌面顶栏：`body.is-reimburse` 隐藏全局 topbar/quest/bottom/loading；≤1440px 收起次要按钮文字；账号 chip 去重。

## 4.8 管理员核对状态常显（v22.1 起）

- 卡片角标不再依赖 `risk_level`：无识别数据时显示“金额未核对”，`risk_review='ignored'` 显示“已忽略核对”，无附件显示“无附件”。
- 管理员卡片始终展示核对面板：申报金额、附件识别金额、差额、识别原因与逐附件明细；`match` 也展示，不再只有风险/待核对才展示。
- 无数据时管理员可直接“补录金额”；已忽略时可“重新补录”；PDF/表格附件提示改为人工补录。
- 云端刷新签名纳入 `risk_* / ocrItems`，附件识别结果晚到或轮询时也会触发卡片重渲染。
- 相关代码：`reimburse.js` 的 `cardHtml()` 与 `applyCloudState()` 内 `sigOf()`；`reimburse.css` 的 `.rb-risk-panel--match/unchecked/ignored`。

## 4.9 撤销申请后立即移除（v22.2 起）

- 服务端 `cancel` 只把状态改为 `cancelled`，`list` 仍会返回该记录；旧版前端把它当成普通待审批卡片，导致“撤销后仍保留”。
- `authCloudSync.pullNow()` 映射任务时过滤 `status === 'cancelled'`，`_remote` 仍保留完整服务端状态用于推送判断。
- `reimburse.js` 的 `loadTasks()` 启动时清理本地缓存里的 `cancelled` 记录；`applyCloudState()` 在归一化前再次过滤，避免旧缓存或旧服务端数据回流。
- 撤销按钮仍走云函数 `cancel`（仅本人 `submitted` 可撤销）；撤销后 `cancelTask()` 拉取云端状态，卡片立即消失。
- 云函数本次未改动；如需把历史 `cancelled` 行从数据库彻底删除，可在下次云函数发布时把 `cancel` 改为删除并清理附件/OCR。

## 4.10 报销卡片附件可预览（v22.3 起）

- 报销卡片展开后新增“附件凭证”列表：文件名、大小、云端/本地来源、该附件的 OCR 识别金额（未识别会标注）。
- 点击任一附件打开预览弹层：图片直接显示、PDF 用 iframe 内嵌、其他格式显示文件信息并提供下载；预览底部也有“下载附件”。
- 附件读取顺序：本机 IndexedDB → 云端 `cloudFileId` 自动下载并缓存；管理员无需离开报销看板即可核对凭证。
- 相关方法：`reimburse.js` 的 `openAttachmentPreview(taskId, attachmentId)`、`ensureAttachmentBlob(meta)`、`downloadAttachment(id)`；样式 `.rb-card-files / .rb-card-file / .rb-preview-figure / .rb-preview-pdf / .rb-preview-bar`。
- 验证：卡片显示图片 + PDF 两行；点击分别打开图片预览和 PDF iframe；关闭后弹层隐藏，无 JS 错误。

## 4.11 提交后金额核对不生效修复（v22.4 起）

- 根因：本机附件用 `att-*` 本地 ID 暂存；云函数登记附件后生成新的服务端附件 ID。`pushNow()` 末尾的 `pullNow()` 会把任务附件替换成服务端 ID，`runRiskCheck()` 再按服务端 ID 读本机 IndexedDB 时找不到图片，全部标记“本机缺少附件缓存”，`risk-save` 被服务端拒绝，核对结果随即被云端空值覆盖。
- 修复：
  - `authCloudSync.uploadAttachment()` 收到 `attach` 返回的服务端附件 ID 后，通过 `putAttachmentBlob()` 把本机原图同时写到该 ID 下；`pullNow()` 后的 OCR 可直接命中。
  - `ReimburseBoard` 将 `putAttachmentBlob` 绑定到 `storeAttachmentBlob()`。
  - `runRiskCheck()` 的 `getBlob()` 增加回退：本机 ID 找不到时，按服务端附件 `cloudFileId` 调 `ensureAttachmentBlob()` 下载并缓存后再识别。
  - 移除 `saveDrawer()` 里重复的 `syncTaskAttachments()` 调用，避免同一附件被登记两次。
- 验证：模拟“服务端附件 ID + 本机无缓存”，OCR 自动云端下载并识别出 ¥5,600.00，等级 `match`，`saveRiskCheck` 正常收到识别明细。

## 4.12 支付截图金额识别优化（v22.5 起）

- 问题样本：货拉拉支付详情页，实际金额 `-16.91`，旧规则误取银行卡尾号 `7999`。
- 规则优化（`receiptOcr.js`）：
  - 新增 `META_WORDS`（支付方式/银行卡/信用卡/储蓄卡/收款机构/交易单号/商户单号/时间等），命中整行重罚，避免把元信息数字当金额。
  - `amountsIn()` 排除：括号内 3-4 位纯整数（尾号）、卡号/尾号/单号后数字、日期时间数字、超过 8 位数字（订单号/交易号/手机号）。
  - `scoreLine()` 对独立成行的金额（如 `-16.91`）加分，两位小数额外加分；对带卡号/单号的元信息行扣分。
  - 支付成功/转账场景优先选择“独立大号金额行”，其次才是带标签的高分行；低于可信阈值的 fallback 不返回金额。
  - `recognizeBlob()` 对 PSM6 / PSM11 两次结果按 `quality` 择优，避免一次分页把卡号尾号当金额。
- 验证：用户提供的货拉拉截图识别为 ¥16.91；规则单测中“仅 7999 卡号行”返回未识别、“-16.91 独立行”返回 16.91；生产 v22.5 / APK v1.0.12。

## 4.13 正式启用前数据清理与本地重置（v22.6 起）

- 2026-12-07 清理云端历史测试数据：
  - 清空 `goodwork_tasks / goodwork_attachments / goodwork_attachment_ocr / goodwork_audit / goodwork_processed`；
  - `goodwork_meta` 仅保留 `schema_version`；
  - 清空存储桶 `tasks` 全部 80 个对象（attachments/selfcheck/凭证）；
  - 保留 `goodwork_users` 的 10 个账号与全部表结构。
- 清理前已备份：库内 `*_bak_official_20261207` 表；本机 `/workspace/rollback/cloud-data-20261207/`（db JSON、对象文件、manifest）。
- 前端一次性本地重置（`reimburse.js`）：
  - 常量 `LOCAL_RESET_EPOCH = '20261207-official-start'`，存于 `localStorage` key `goodwork.reimburse.resetEpoch`；
  - 首次加载 v22.6 时清除 `goodwork.reimburse.tasks.v3`、`goodwork.reimburse.processed.v1`、`goodwork.reimburse.pendingCreate.v1`，并清空 IndexedDB `attachments` store；
  - 同时清空 `window.__cloudSync._pendingCreates`，避免旧测试任务被重新推回云端；
  - 之后正常使用不再重复清理。
- 验证：本地注入旧任务、旧已处理事件、待创建 ID 和附件 blob，加载后全部归零，重置标记写入成功。

## 4.14 iPhone 加载卡死修复（v22.7—v22.8 起）

- 现象：员工 iPhone 打开后一直停在 0% 加载页，登录门或报销台不出现。
- 根因判断：旧版 iOS Safari / 微信内置浏览器不支持 import map，`main.js` 里 `three` 裸模块无法解析，动态 import 被拒绝；boot.js 只把错误抛回登录流程，页面停在加载层。
- 修复（`src/auth/boot.js`）：
  - `import('../main.js')` 失败时自动调用 `openPureBoard()`：隐藏加载层和 3D 画布，创建 `AuthCloudSync`，直接加载 `ReimburseBoard`，进入纯 DOM 报销工作台。
  - 纯报销模式同样挂载账号 chip，云端登录与审批/附件功能保持可用。
  - 支持 URL `?fallback=1` 手动跳过 3D，便于旧设备或排障时直接进入报销台。
  - 3D 与备用工作台都失败时显示“工作台加载失败”，提供“清除缓存并重试”。
- 修复（`index.html` 看门狗）：
  - 15 秒后若仍无登录门/报销台且加载进度为 0%，显示“加载时间较长”提示；
  - 提供“清除缓存并重试”（注销 SW + 清空 CacheStorage，保留登录状态）和“进入纯报销模式”（跳转 `?fallback=1`）。
- 验证：生产 `?fallback=1` 以 heyuexin0010 登录，直接进入三列报销台，账号显示“贺粤新 · 成员”，3D 画布不可见；v22.8 + APK v1.0.14。

## 4.15 场景初始化失败自动进入报销台（v22.9 起）

- 现象：员工手机已通过登录，但加载页显示“场景初始化失败，请查看控制台日志。”和 `ERR`，无法进入工作台。
- 根因：`main.js` 的 `app.boot().catch` 只改了加载文案，没有打开报销台；错误发生在 WebGLRenderer 创建成功之后的场景装配阶段，因此 v22.7 的 WebGL 降级分支没有命中。
- 修复（`src/main.js`）：
  - 新增 `GoodworkApp.enterReimburseFallback(reason)`：设置 `__GW_FALLBACK__`，隐藏 `#loading` 与 `#scene`，添加 `body.is-reimburse`，创建/复用 `ReimburseBoard` 并 `open()`；成功后提示“当前设备未加载 3D 场景，报销功能正常使用”。
  - WebGLRenderer 创建失败的 catch 改为调用该方法，删除原 `openCloudAttachmentFromUrl()` 未定义调用。
  - `app.boot().catch` 改为调用该方法，不再停留“场景初始化失败 ERR”。
- 验证：生产环境在 WebGL 被禁用的浏览器中，控制台报 `Error creating WebGL context`，应用自动进入三列报销台，页面无“场景初始化失败”，账号 chip 正常；v22.9 + APK v1.0.15。

## 4.16 员工可改待审批申请 + 管理员代报归属（v22.10 起）

- 员工编辑范围：本人 `submitted`（待审批）与 `draft` 可编辑；`approved / reimbursed / rejected` 仍只读；删除按钮仍只对草稿开放。
- 管理员代报：`create` 按所选姓名解析 `goodwork_users`，写入员工姓名与 `applicant_uid`；员工列表因此能立即看到该笔；查不到账号则 `legacy_unclaimed=true`，由管理员后续认领。
- 管理员编辑：`update` 允许任意 `draft/submitted`，可改报销人员并同步归属；`attach/submit/cancel/risk-save` 增加管理员分支，代报后的附件、提交、金额核对不再失败。
- 前端：编辑保存保留 `serverStatus`；报销人员下拉使用真实账号姓名；`create/update` 请求与变更比较均包含 `applicant`。
- 验证：离线 mock 覆盖管理员代报写入贺粤新/uid、成员改本人 submitted、成员改他人被拒、管理员补传附件/提交/金额核对；v22.10 + APK v1.0.16。

## 4.17 默认无发票 + 发票选项金光 + 默认本月视图（v22.11 起）

- 新建报销默认“无发票”，不再默认“有发票”。
- 有无发票切换加金色光晕（`rb-toggle--invoice`），选中项金色渐变，整体更显眼但不抢主按钮。
- 进入报销台默认显示本月（本月 1 日至今天），顶部标题显示“本月 / MONTH”；“重置”也回到本月。
- 默认本月与单日视图不计入“筛选”，筛选栏不显示高亮。
- 验证：新建表单默认无发票且切换有金光；登录进入后看板与统计均为本月数据；v22.11 + APK v1.0.17。

## 4.18 查询全部权限 + 报销小结导出（v22.12 起）

- 甘文康、李古月账号可在报销台查看全部人的申请；服务端 `list` 不再按 `applicant_uid` 过滤，`profile` 返回 `uid` 与 `viewAll`。
- 这两个账号仍不能审批、标记已报销、改归属或核对风险；编辑/删除/撤销只作用于本人单据。
- 新增“报销小结”导出（仅管理员 + 上述两个账号）：固定最近 5 天、金额 > ¥100；含申请人汇总与按人分组的明细。
- 门店运维 / 其他 / 投放充值款 / 备货产品：整行橙色底纹 + “重点提醒”列，便于优先核对。
- 验证：离线 mock 云函数确认甘文康 `viewAll=true` 且 `list` 无 UID 过滤、普通成员仍过滤；v22.12 + APK v1.0.18。

## 4.19 报销小结改为网页视图（v22.13 起）

- “报销小结”不再导出 Excel，改为在看板内打开网页弹层，最近 5 天、金额 > ¥100。
- 指标：合计金额、笔数、申请人数、重点分类数、附件数；申请人汇总卡片 + 按人分组明细。
- 附件：图片显示缩略图，点击直接打开预览；PDF/文档显示文件名并可点击查看。
- 门店运维 / 其他 / 投放充值款 / 备货产品：橙色边条、底纹与“重点提醒”标签。
- 验证：本地 mock 5 条数据浏览器实测通过（5 条明细、3 条重点、4 张缩略图）；v22.13 + APK v1.0.19。

## 4.20 响应速度与附件上传优化（v22.14 起）

- 看板：默认关闭重排动画，按列内容签名缓存，只有变化的列重建 DOM；重复渲染约 4ms，单条变更约 31ms（120 条基准）。
- 附件：新增后台压缩 Worker，≤900KB 图片直接上传，大图后台压缩；上传两路并发并主动让出主线程。
- OCR：空闲时启动，识别完只刷新单张卡片，不再阻塞保存后的界面。
- 小结：分组按帧渲染 + `content-visibility`，缩略图两路加载，每条最多 2 张。
- 样式：移除全屏毛玻璃，降低低端机 GPU 压力。
- 验证：本地基准与功能回归 PASS；预览站因域名未加入 CloudBase 安全域名无法登录，生产站实测登录/看板/新增表单均正常；v22.14 + APK v1.0.20。

## 4.21 附件一次多选（v22.15 起）

- 附件输入框开启 `multiple`，并限定可选的图片/文档类型；手机端可一次选中多张图片。
- 多选后逐个校验类型与大小，非法文件单独提示，合法文件全部进入附件列表。
- 验证：本地模拟 6 个文件（5 合法 + 1 个 exe），加入 5 条、exe 被拒绝；v22.15 + APK v1.0.21。

## 5. 已知代码限制

| 限制 | 影响 | 相关文件 |
|---|---|---|
| 发票状态不云端同步 | 换设备后“已取得发票”丢失 | reimburse.js `markInvoiceReceived` |
| 高额配件字段未完整入库 | 刷新后标记丢失 | 云函数 create/update |
| list 上限 200 | 数据多时看不全 | 云函数 list |
| 删除不清理云存储对象 | 存储缓慢增长 | 云函数 remove |
| `supplemented` 为遗留列 | 该列长期为空 | reimburseConfig / 看板 |
| 管理员代报姓名未匹配账号 | 记录落在“历史待认领”，需手动认领 | 云函数 create/update |
| OCR 只处理图片 | PDF/文档附件不参与金额核对 | receiptOcr.js |
| 手写/模糊件会“未识别” | 不自动填金额，需管理员补录 | receiptOcr.js / risk-review |
| OCR 在客户端执行 | 结果属于辅助风控，不替代人工复核 | receiptOcr.js |
| 首次识别需加载约 10MB 模型 | 手机上可能等待数秒，期间不阻塞提交 | vendor/tesseract |
| 批量操作逐笔调用云函数 | 数十笔时耗时较长，期间按钮禁用 | authCloudSync batch* |


## 6. 漂移检查与更新流程

1. 部署前：确认 `BUILD` 与部署 ID；跑一次自检。
2. 代码改动后：更新本文件第 2 节哈希、第 3 节版本号、第 1 节部署 ID。
3. 同步更新 `CODE_MAP.md` 的方法行号（可重新运行生成脚本）。
4. 同步更新 Word 文档第 10 章函数索引、第 12 章已知坑、第 14.3 版本演进、第 15 章 OCR 增量。
5. 把新部署 ID 写入 Word 附录 A。

## 7. 文档与代码的边界

- 本文件与 `CODE_MAP.md` 是**快照**，不是运行时真相；运行时以浏览器加载的代码与云函数部署为准。
- 涉及 3D、CSS、导出细节时，必须读源码；索引只保证“找得到”，不保证“记得住每一行”。
- 新会话只拿到 Word 文档时，应先读第 3、10、12、15 章，再要求提供源码或仓库路径。
'''

with open(os.path.join(ROOT, 'CODE_MAP.md'), 'w', encoding='utf8') as f:
    f.write(code_map)
with open(os.path.join(ROOT, 'CODE_STATE.md'), 'w', encoding='utf8') as f:
    f.write(state)
print('written CODE_MAP.md / CODE_STATE.md')
print('hash rows', len(hrows))
