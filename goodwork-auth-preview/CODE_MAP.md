# GOODWORK 代码地图（CODE_MAP）

> 版本：**v22** · 生成日期：2026-12-05 · 对应构建：`BUILD = 'v22'`
> 配套快照：[CODE_STATE.md](./CODE_STATE.md) · 配套文档：《GOODWORK 报销工作台 v22 代码全面解析》
> 重新生成：`python3 scripts/gen-code-map.py`（会同时刷新 CODE_STATE 的文件指纹）

## 0. 先读这一页

这份文件是给“未来的维护者 / AI 助手”看的**代码索引**，不是产品文档。
对话上下文丢失时，按下面顺序恢复认知：

1. 读 `CODE_STATE.md`：确认版本、部署 ID、文件哈希是否与当前代码一致。
2. 读本文件第 1、2 节：知道每个文件负责什么、业务链路怎么走。
3. 改代码前，用 `grep`/搜索定位真实函数，**不要凭本文记忆直接改**。
4. 改完按第 7 节“改动协议”执行：改版本号 → 预览验证 → 生产发布 → 更新文档。
5. 行号是 2026-12-05 快照，代码一变就会漂移；函数名比行号可靠。

## 1. 一句话架构

静态前端（原生 ES Modules + Three.js） → CloudBase 云函数 `api` → PostgreSQL `goodwork_*` 表；
附件由浏览器直传云存储桶 `tasks`，文件登记由云函数写入 `goodwork_attachments`。

## 2. 文件清单与职责

| 文件 | 行数 | 职责 | 主要导出 |
|---|---|---|---|
| index.html | 215 | 页面入口：样式、canvas、加载层、boot.js | — |
| manifest.json | 37 | PWA 清单：名称 GOODWORK、standalone、图标、start_url | — |
| src/auth/boot.js | 162 | 登录门、会话检查、profile、动态加载 main.js、账号入口 | — |
| src/main.js | 746 | GoodworkApp：3D 场景、系统装配、工作台实例化、员工直达与返回场景 | — |
| src/ui/reimburse.js | 5691 | 业务核心 ReimburseBoard：看板/表单/审批/附件/统计/导出/自检 | ReimburseBoard |
| src/ui/ui.js | 850 | 场景 HUD、面板、Toast、加载层 | UI |
| src/audio.js | 219 | 环境音与交互音效 | AudioEngine |
| src/core/env.js | 23 | 生产/预览环境选择 | PROD_ENV、STAGING_ENV、resolveEnv |
| src/core/authCloudSync.js | 563 | 认证模式同步：轮询、推送、附件、删除、状态操作、风险结果保存/复核 | AuthCloudSync |
| src/core/cloudSync.js | 1812 | 匿名旧模式同步（保留，不用于生产） | CloudSync |
| src/core/selfcheck.js | 234 | 系统自检十项检查与日志 | todayKey、runChecks、loadLogs、saveLog… |
| src/core/reimburseConfig.js | 243 | 部门、分类、三列状态、员工名单、高额配件规则 | DEPARTMENTS、DEPT_CATEGORIES、STATUS_LIST、STATUS_MAP… |
| src/core/receiptOcr.js | 406 | 附件金额识别：Tesseract.js 本地 OCR、金额规则、风险分级 | isImageAttachment、parseTsv、extractAmount、assessRisk… |
| src/core/config.js | 242 | 季节、相机、动画参数 | CAMERA、SEASONS、SEASON_MAP、EMPLOYEES… |
| src/core/utils.js | 162 | 补间、事件总线等工具 | clamp、lerp、invLerp、smoothstep… |
| src/core/archive.js | 350 | 22 类场景元素档案（3D 展示用） | INTERACTIONS、getInteraction |
| src/core/textures.js | 829 | 程序化纹理生成 | makeSpaceTexture、makeGrassTexture、makeAsphaltTexture、makeStoneTexture… |
| src/core/pwa.js | 341 | PWA 外壳：注册 SW、安装入口、新版本提示、离线只读横幅 | — |
| sw.js | 114 | Service Worker：外壳预缓存、导航回退、静态资源 SWR、旧缓存清理 | — |
| src/world/island.js | 1309 | 岛屿地形与海岸 | createIsland |
| src/world/buildings.js | 932 | 车房与建筑群 | createBuildings |
| src/world/props.js | 800 | 道具、车辆、招牌等 | createProps |
| src/world/terrain.js | 231 | 地形几何 | ISLAND、WATER_Y、PLAZA_Y、PLAZA… |
| src/world/materials.js | 374 | 材质与环境贴图 | createEnvironment、makeCubeGlassMaterial、makeBuildingGlassMaterial、makeTintedGlass… |
| src/world/environment.js | 439 | 天空、星空、环境光 | createEnvironment |
| src/systems/particles.js | 546 | 粒子与光效 | ParticleSystem |
| src/systems/seasons.js | 210 | 四季切换与灯光 | SeasonSystem |
| src/systems/npc.js | 567 | NPC 与动画 | NPCSystem |
| src/systems/interaction.js | 360 | 射线拾取与交互 | InteractionSystem |
| src/systems/quest.js | 199 | 开场任务与引导 | QuestSystem |
| ../cloudbase-staging/functions/api/index.js | 524 | 云函数：14 个 action、鉴权、SQL、审计、金额风险 | exports.main |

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

### ReimburseBoard（src/ui/reimburse.js）

按源码行首两空格自动扫描；少数单行箭头方法可能未收录。分组取最近的 `/* ---- 分组 ---- */` 注释。

| 行号 | 方法 | 分组 |
|---|---|---|
| 283 | `constructor` | — |
| 381 | `loadTasks` | 存储 |
| 401 | `loadProcessedEvents` | 存储 |
| 414 | `makeProcessedEvent` | 存储 |
| 430 | `persistProcessed` | 存储 |
| 439 | `recordProcessed` | 存储 |
| 457 | `removeProcessed` | 存储 |
| 464 | `syncProcessed` | 存储 |
| 475 | `withProcessedBackfill` | 存储 |
| 493 | `normalizeTask` | 存储 |
| 545 | `loadSettings` | 存储 |
| 552 | `persistTasks` | 存储 |
| 569 | `persistSettings` | 存储 |
| 577 | `toast` | 存储 |
| 583 | `_buildShell` | DOM |
| 1135 | `_bind` | DOM |
| 1342 | `open` | 打开 / 关闭 |
| 1364 | `close` | 打开 / 关闭 |
| 1386 | `isOpen` | 打开 / 关闭 |
| 1388 | `openMore` | 打开 / 关闭 |
| 1394 | `closeMore` | 打开 / 关闭 |
| 1400 | `handleAction` | 打开 / 关闭 |
| 1505 | `filtersActive` | 渲染：整体 |
| 1513 | `scopeLabel` | 渲染：整体 |
| 1522 | `dayTasks` | 渲染：整体 |
| 1537 | `tasksByStatus` | 渲染：整体 |
| 1543 | `captureCardRects` | 渲染：整体 |
| 1551 | `renderAll` | 渲染：整体 |
| 1569 | `renderFilters` | 渲染：整体 |
| 1592 | `renderProcessed` | 渲染：整体 |
| 1619 | `invoicePendingTasks` | 渲染：整体 |
| 1623 | `invoiceReceivedTasks` | 渲染：整体 |
| 1627 | `renderInvoiceBadge` | 渲染：整体 |
| 1637 | `toggleCardById` | 渲染：整体 |
| 1655 | `renderCards` | 渲染：整体 |
| 1695 | `renderStats` | 渲染：整体 |
| 1738 | `animatePercentage` | 渲染：整体 |
| 1756 | `animateNewCards` | 渲染：整体 |
| 1768 | `cardHtml` | 渲染：整体 |
| 1848 | `renderExportMeta` | 导出时间范围 |
| 1865 | `applyPreset` | 导出时间范围 |
| 1885 | `ensureValidRange` | 导出时间范围 |
| 1897 | `rangeTasks` | 导出时间范围 |
| 1905 | `openDrawer` | 新增 / 编辑表单 |
| 1955 | `closeDrawer` | 新增 / 编辑表单 |
| 1967 | `drawerHtml` | 新增 / 编辑表单 |
| 2080 | `onFormChange` | 新增 / 编辑表单 |
| 2102 | `onFormInput` | 新增 / 编辑表单 |
| 2112 | `setDraftToggle` | 新增 / 编辑表单 |
| 2123 | `isDraftHighValue` | 新增 / 编辑表单 |
| 2127 | `updateHighValueSection` | 新增 / 编辑表单 |
| 2143 | `onFilePickStart` | 新增 / 编辑表单 |
| 2155 | `addFiles` | 新增 / 编辑表单 |
| 2182 | `renderDrawerAttachments` | 新增 / 编辑表单 |
| 2212 | `removeDraftAttachment` | 新增 / 编辑表单 |
| 2226 | `revokeDraftPreviews` | 新增 / 编辑表单 |
| 2230 | `saveDrawer` | 新增 / 编辑表单 |
| 2397 | `runRiskCheck` | 新增 / 编辑表单 |
| 2451 | `nextOrder` | 新增 / 编辑表单 |
| 2459 | `eligibleBatchTasks` | 批量审批 / 批量报销 |
| 2466 | `renderBatchBar` | 批量审批 / 批量报销 |
| 2496 | `selectAllEligible` | 批量审批 / 批量报销 |
| 2503 | `clearSelection` | 批量审批 / 批量报销 |
| 2508 | `batchApproveSelected` | 批量审批 / 批量报销 |
| 2543 | `batchReimburseSelected` | 批量审批 / 批量报销 |
| 2581 | `authAction` | 删除 |
| 2605 | `confirmRisk` | 删除 |
| 2621 | `ignoreRisk` | 删除 |
| 2637 | `manualRisk` | 删除 |
| 2662 | `openDeleteConfirm` | 删除 |
| 2674 | `closeConfirm` | 删除 |
| 2680 | `confirmDelete` | 删除 |
| 2731 | `onCardPointerDown` | 拖拽 |
| 2771 | `onCardPointerMove` | 拖拽 |
| 2814 | `startGhost` | 拖拽 |
| 2828 | `columnAtPoint` | 拖拽 |
| 2846 | `clearDropMarks` | 拖拽 |
| 2851 | `onCardPointerUp` | 拖拽 |
| 2888 | `cleanupDrag` | 拖拽 |
| 2904 | `cancelDrag` | 拖拽 |
| 2911 | `downloadAttachment` | 附件下载 |
| 2927 | `initFolder` | D 盘凭证文件夹 |
| 2950 | `queryPermission` | D 盘凭证文件夹 |
| 2955 | `ensureFolderPermission` | D 盘凭证文件夹 |
| 2967 | `folderAction` | D 盘凭证文件夹 |
| 2990 | `bindVoucherFolder` | D 盘凭证文件夹 |
| 3028 | `syncAllAttachments` | D 盘凭证文件夹 |
| 3070 | `voucherFileName` | D 盘凭证文件夹 |
| 3080 | `writeVoucherFile` | D 盘凭证文件夹 |
| 3090 | `renderFolderStatus` | D 盘凭证文件夹 |
| 3121 | `computeStats` | 统计 |
| 3195 | `reportHtml` | 统计 |
| 3296 | `openReport` | 统计 |
| 3307 | `closeReport` | 统计 |
| 3314 | `syncModalBodyClass` | 统计 |
| 3324 | `openInvoice` | 发票追踪 |
| 3332 | `closeInvoice` | 发票追踪 |
| 3339 | `invoiceFilteredTasks` | 发票追踪 |
| 3352 | `renderInvoice` | 发票追踪 |
| 3418 | `markInvoiceReceived` | 发票追踪 |
| 3432 | `openStatement` | 月度财务报表 |
| 3442 | `closeStatement` | 月度财务报表 |
| 3451 | `getCloudState` | 腾讯云开发同步 |
| 3460 | `applyCloudState` | 腾讯云开发同步 |
| 3528 | `onCloudStatus` | 腾讯云开发同步 |
| 3554 | `scheduleDailyCheck` | 系统自检 |
| 3572 | `runSelfCheck` | 系统自检 |
| 3587 | `updateSelfCheckDot` | 系统自检 |
| 3598 | `openSelfCheck` | 系统自检 |
| 3611 | `renderSelfCheck` | 系统自检 |
| 3649 | `openCloudModal` | 系统自检 |
| 3657 | `closeCloudModal` | 系统自检 |
| 3664 | `renderCloudSettings` | 系统自检 |
| 3697 | `setCloudBusy` | 系统自检 |
| 3702 | `showCloudError` | 系统自检 |
| 3711 | `clearCloudError` | 系统自检 |
| 3719 | `cloudConnect` | 系统自检 |
| 3738 | `cloudDisconnect` | 系统自检 |
| 3750 | `cloudUpload` | 系统自检 |
| 3759 | `cloudDownload` | 系统自检 |
| 3772 | `cloudSyncAttachments` | 系统自检 |
| 3781 | `findAttachmentMeta` | 系统自检 |
| 3790 | `ensureAttachmentBlob` | 系统自检 |
| 3815 | `statementTasks` | 系统自检 |
| 3823 | `buildStatement` | 系统自检 |
| 3857 | `statementHtml` | 系统自检 |
| 3928 | `renderStatement` | 系统自检 |
| 3937 | `buildStatementWorkbookExcelJS` | 系统自检 |
| 4307 | `buildStatementDetailSheet` | 系统自检 |
| 4442 | `buildStatementWorkbook` | 系统自检 |
| 4579 | `exportStatement` | 系统自检 |
| 4663 | `exportProcessed` | 当日已处理待报销 |
| 4756 | `loadXLSX` | Excel |
| 4777 | `loadExcelJS` | Excel |
| 4798 | `loadFFlate` | Excel |
| 4819 | `injectInternalHyperlinks` | Excel |
| 4877 | `loadImageFromUrl` | Excel |
| 4886 | `blobToPreviewPng` | Excel |
| 4912 | `blobToBase64String` | Excel |
| 4921 | `imageSourceForExcel` | Excel |
| 4944 | `makeDocumentPreviewPng` | Excel |
| 5015 | `documentTileImage` | Excel |
| 5019 | `makeAttachmentStrip` | Excel |
| 5095 | `prepareExcelAttachments` | Excel |
| 5215 | `buildStatsWorkbookExcelJS` | Excel |
| 5511 | `buildWorkbook` | Excel |
| 5603 | `exportExcel` | Excel |
| 5684 | `closePreview` | 预览 / 收尾 |


### AuthCloudSync（src/core/authCloudSync.js）

当前生产使用的同步器。

| 行号 | 方法 | 分组 |
|---|---|---|
| 69 | `constructor` | — |
| 98 | `isConnected` | — |
| 100 | `getStatus` | — |
| 112 | `api` | — |
| 120 | `init` | — |
| 152 | `connect` | — |
| 154 | `disconnect` | — |
| 161 | `startPoll` | — |
| 169 | `stopPoll` | — |
| 174 | `mapTask` | — |
| 225 | `pullNow` | — |
| 265 | `markLocalChange` | — |
| 275 | `markPendingCreate` | — |
| 281 | `clearPendingCreate` | — |
| 285 | `_persistPendingCreates` | — |
| 289 | `uploadAttachment` | — |
| 312 | `uploadTaskAttachments` | — |
| 320 | `testStorage` | — |
| 348 | `pushNow` | — |
| 448 | `reviewTask` | — |
| 453 | `reimburseTask` | — |
| 459 | `batchApproveTasks` | — |
| 474 | `batchReimburseTasks` | — |
| 489 | `reassignTask` | — |
| 494 | `saveRiskCheck` | — |
| 498 | `reviewRisk` | — |
| 503 | `recordDeletion` | — |
| 510 | `cancelTask` | — |
| 516 | `removeDraft` | — |
| 523 | `deleteTask` | — |
| 529 | `syncTaskAttachments` | — |
| 534 | `syncAllAttachments` | — |
| 541 | `downloadAttachment` | — |
| 562 | `pullFullState` | — |


### CloudSync（src/core/cloudSync.js，历史匿名模式）

仅作参考；生产已不使用匿名模式。

| 行号 | 方法 | 分组 |
|---|---|---|
| 265 | `constructor` | — |
| 378 | `isConnected` | — |
| 379 | `isConfigured` | — |
| 381 | `getStatus` | — |
| 393 | `emit` | — |
| 405 | `saveSettings` | — |
| 411 | `ensureApp` | — |
| 425 | `resetConnection` | — |
| 433 | `init` | — |
| 459 | `connect` | — |
| 484 | `disconnect` | — |
| 492 | `afterConnect` | — |
| 511 | `rowToTask` | — |
| 543 | `hydrateTaskAttachments` | — |
| 580 | `taskToRow` | — |
| 626 | `connectData` | — |
| 760 | `applyRemote` | — |
| 781 | `markLocalChange` | — |
| 794 | `schedulePush` | — |
| 808 | `saveTombstones` | — |
| 818 | `isTombstoned` | — |
| 826 | `loadTombstonesFromCloud` | — |
| 852 | `pushTombstones` | — |
| 863 | `recordDeletion` | — |
| 890 | `repairLongValues` | — |
| 912 | `pushNow` | — |
| 1120 | `pullNow` | — |
| 1127 | `startPoll` | — |
| 1153 | `_bindVisibilityPoll` | — |
| 1169 | `scheduleNextPoll` | — |
| 1179 | `stopPoll` | — |
| 1194 | `computeRemoteFingerprint` | — |
| 1222 | `hashParts` | — |
| 1230 | `buildFingerprint` | — |
| 1237 | `tombstoneSignature` | — |
| 1241 | `notePoll` | — |
| 1254 | `pollTick` | — |
| 1283 | `pullFullState` | — |
| 1407 | `ensureStorageApp` | — |
| 1433 | `uploadAttachment` | — |
| 1454 | `uploadAttachmentToStorage` | — |
| 1470 | `compressImageForUpload` | — |
| 1509 | `uploadAttachmentToDb` | — |
| 1531 | `migrateDbAttachments` | — |
| 1614 | `deleteDbAttachment` | — |
| 1624 | `downloadAttachment` | — |
| 1686 | `uploadTaskAttachments` | — |
| 1710 | `syncTaskAttachments` | — |
| 1728 | `syncAllAttachments` | — |
| 1767 | `setAutoSync` | — |
| 1783 | `friendlyError` | — |


### GoodworkApp（src/main.js）

3D 场景与工作台装配；业务逻辑不要写在这里。

| 行号 | 方法 | 分组 |
|---|---|---|
| 60 | `requestAnimationFrame` | — |
| 64 | `constructor` | — |
| 88 | `boot` | — |
| 336 | `bindUI` | — |
| 363 | `bindEnvironment` | — |
| 379 | `handleAction` | — |
| 415 | `onSelect` | — |
| 437 | `onSeasonChanged` | — |
| 450 | `enterGarageFlow` | 三阶段运镜 |
| 512 | `exitGarageFocus` | 三阶段运镜 |
| 547 | `startIntro` | 三阶段运镜 |
| 587 | `updateInteractionState` | 三阶段运镜 |
| 593 | `resize` | 三阶段运镜 |
| 602 | `startLoop` | 三阶段运镜 |
| 647 | `updateStats` | 三阶段运镜 |
| 669 | `degradeQuality` | 三阶段运镜 |
| 686 | `exposeDebug` | 三阶段运镜 |


### UI（src/ui/ui.js）

场景 HUD 与面板。

| 行号 | 方法 | 分组 |
|---|---|---|
| 12 | `constructor` | — |
| 85 | `on` | — |
| 86 | `emit` | — |
| 90 | `bind` | 全局绑定 |
| 114 | `bindDelegates` | 全局绑定 |
| 207 | `setLoading` | 加载 / 状态 |
| 214 | `setReady` | 加载 / 状态 |
| 220 | `setMuted` | 加载 / 状态 |
| 225 | `setStats` | 加载 / 状态 |
| 231 | `toast` | 加载 / 状态 |
| 250 | `buildSeasonButtons` | 季节 |
| 267 | `updateSeason` | 季节 |
| 279 | `setQuests` | 任务链 |
| 284 | `setQuestStatus` | 任务链 |
| 291 | `renderQuests` | 任务链 |
| 323 | `showTooltip` | 提示浮层 |
| 332 | `moveTooltip` | 提示浮层 |
| 345 | `hideTooltip` | 提示浮层 |
| 351 | `showPanel` | 面板通用 |
| 366 | `closePanel` | 面板通用 |
| 378 | `isPanelOpen` | 面板通用 |
| 382 | `openDetail` | 档案详情 |
| 446 | `buildNpcMeta` | 档案详情 |
| 466 | `buildLogs` | 档案详情 |
| 492 | `openGarageForm` | 报销表单 |
| 592 | `captureDraft` | 报销表单 |
| 605 | `selectedReceiptTotal` | 报销表单 |
| 611 | `syncAmountFromReceipts` | 报销表单 |
| 624 | `updateReceiptHint` | 报销表单 |
| 629 | `addReceipts` | 报销表单 |
| 652 | `submitForm` | 报销表单 |
| 705 | `showPending` | 报销表单 |
| 743 | `approveRecord` | 报销表单 |
| 756 | `showApproved` | 报销表单 |
| 803 | `openArchive` | 档案库 |
| 846 | `getLatestPending` | 通知外部数据 |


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

| 行号 | action |
|---|---|
| 209 | profile |
| 214 | list |
| 218 | create |
| 246 | update |
| 279 | remove |
| 303 | attach |
| 322 | submit |
| 325 | submit |
| 326 | submit |
| 339 | review |
| 359 | reimburse |
| 374 | reassign |
| 392 | risk-save |
| 459 | risk-review |
| 510 | audit |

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
| 附件路径 | attachments/{username}/{taskId}/{attId}-{timestamp}.{ext} |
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
- 每次发布都要递增 `sw.js` 的 `CACHE`（当前 `gw-shell-v18-20261129b`），否则浏览器继续使用旧外壳。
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
  - `checkTaskAttachments({task, getBlob, onProgress})`：逐张读取 IndexedDB 附件 → 本地识别 → 汇总风险。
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

1. `checkTaskAttachments()` 返回 `{items, level, amount, reason, flagged, diff}`。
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
- 日期字段加宽到 176px、输入框 100% 居中，避免中文日期溢出。
- 账号 chip 去重，解决右上角出现两个账号。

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
- 管理员不能编辑他人单据（`update` 按 `applicant_uid` 过滤）。
- 驳回 `rejected` 为终态，当前不能重新提交。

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
