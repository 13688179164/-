# GOODWORK 代码状态快照（CODE_STATE）

> 快照日期：2026-12-31 · 系统版本：**v22.15** · 构建：`BUILD = 'v22.15'`
> 用途：判断“文档/索引”是否与当前代码一致；发现漂移时先更新本文件，再改业务代码。

## 1. 当前部署

| 项目 | 值 |
|---|---|
| 生产站点 | https://37l9gib3n8sziipttw9.traesite.cn |
| 生产部署 ID | `dep_6b35f251773b84b164183b35` |
| 预览站点 | https://37m3azrfslbooai6pa4.traesite.cn |
| 预览部署 ID | `dep_6b0b0483a98b2da956ad9321` |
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
| index.html | 260 | `81ac1fe9511797c9` |
| src/auth/boot.js | 250 | `85375f78e6bf0e30` |
| src/main.js | 764 | `34d360748e7eebab` |
| src/ui/reimburse.js | 6165 | `39e7433b1a3b8b6b` |
| src/core/authCloudSync.js | 655 | `41100d16ec399918` |
| src/core/imageWorker.js | 25 | `1fecac869dc90f3e` |
| src/core/receiptOcr.js | 446 | `4e51996ca1868ca1` |
| src/core/selfcheck.js | 234 | `28bfbb9946a70706` |
| src/core/env.js | 23 | `5c294d19cd801d2c` |
| src/core/reimburseConfig.js | 243 | `1ce0bf0fbad691c9` |
| src/core/pwa.js | 341 | `00706f1fb7992e37` |
| src/core/env.js | 23 | `5c294d19cd801d2c` |
| sw.js | 114 | `6f7c058363e78be2` |
| manifest.json | 37 | `0e2798bb73693395` |
| cloudbase-staging/functions/api/index.js | 613 | `b10a289333d7a796` |
| cloudbase-staging/schema.sql | 65 | `29e4a8aea9a77660` |
| cloudbase-staging/base-schema.sql | 51 | `3de88211999d1a85` |

> 校验方法：`shasum -a 256 <文件> | cut -c1-16`。
> 若哈希与上表不一致，说明代码已变更；先确认变更内容，再更新本表与 `CODE_MAP.md`。

## 3. 版本号位置

| 位置 | 当前值 |
|---|---|
| `index.html` → `boot.js` | `?v=20261231v2` |
| `boot.js` → `main.js` | `?v=20261231v2` |
| `main.js` → `reimburse.js` | `?v=20261231v2` |
| `reimburse.js` → `receiptOcr.js` | `?v=20261207v5` |
| `boot.js` 的 `BUILD` | `v22.15` |
| `index.html` → `pwa.js` | `?v=20261129v4` |
| `sw.js` 的 `CACHE` | `gw-shell-v22-15-20261231b` |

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
