# GOODWORK 代码地图（CODE_MAP）

> 版本：**v22.15** · 生成日期：2026-12-31 · 对应构建：`BUILD = 'v22.15'`
> 配套快照：[CODE_STATE.md](./CODE_STATE.md) · 配套文档：《GOODWORK 报销工作台 v22 代码全面解析》（运行代码 v22.1）
> 重新生成：`python3 scripts/gen-code-map.py`（会同时刷新 CODE_STATE 的文件指纹）

## 0. 先读这一页

这份文件是给“未来的维护者 / AI 助手”看的**代码索引**，不是产品文档。
对话上下文丢失时，按下面顺序恢复认知：

1. 读 `CODE_STATE.md`：确认版本、部署 ID、文件哈希是否与当前代码一致。
2. 读本文件第 1、2 节：知道每个文件负责什么、业务链路怎么走。
3. 改代码前，用 `grep`/搜索定位真实函数，**不要凭本文记忆直接改**。
4. 改完按第 7 节“改动协议”执行：改版本号 → 预览验证 → 生产发布 → 更新文档。
5. 行号是 2026-12-31 快照，代码一变就会漂移；函数名比行号可靠。

## 1. 一句话架构

静态前端（原生 ES Modules + Three.js） → CloudBase 云函数 `api` → PostgreSQL `goodwork_*` 表；
附件由浏览器直传云存储桶 `tasks`，文件登记由云函数写入 `goodwork_attachments`。

## 2. 文件清单与职责

| 文件 | 行数 | 职责 | 主要导出 |
|---|---|---|---|
| index.html | 260 | 页面入口：样式、canvas、加载层、boot.js | — |
| manifest.json | 37 | PWA 清单：名称 GOODWORK、standalone、图标、start_url | — |
| src/auth/boot.js | 250 | 登录门、会话检查、profile、动态加载 main.js、账号入口 | — |
| src/main.js | 764 | GoodworkApp：3D 场景、系统装配、工作台实例化、员工直达与返回场景 | — |
| src/ui/reimburse.js | 6165 | 业务核心 ReimburseBoard：看板/表单/审批/附件/统计/导出/自检 | ReimburseBoard |
| src/ui/ui.js | 850 | 场景 HUD、面板、Toast、加载层 | UI |
| src/audio.js | 219 | 环境音与交互音效 | AudioEngine |
| src/core/env.js | 23 | 生产/预览环境选择 | PROD_ENV、STAGING_ENV、resolveEnv |
| src/core/authCloudSync.js | 655 | 认证模式同步：轮询、推送、附件、删除、状态操作、风险结果保存/复核 | AuthCloudSync |
| src/core/cloudSync.js | 1812 | 匿名旧模式同步（保留，不用于生产） | CloudSync |
| src/core/selfcheck.js | 234 | 系统自检十项检查与日志 | todayKey、runChecks、loadLogs、saveLog… |
| src/core/reimburseConfig.js | 243 | 部门、分类、三列状态、员工名单、高额配件规则 | DEPARTMENTS、DEPT_CATEGORIES、STATUS_LIST、STATUS_MAP… |
| src/core/receiptOcr.js | 446 | 附件金额识别：Tesseract.js 本地 OCR、金额规则、风险分级 | isImageAttachment、parseTsv、extractAmount、assessRisk… |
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
| ../cloudbase-staging/functions/api/index.js | 613 | 云函数：14 个 action、鉴权、SQL、审计、金额风险 | exports.main |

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
| 296 | `constructor` | — |
| 404 | `applyLocalReset` | 存储 |
| 423 | `loadTasks` | 存储 |
| 443 | `loadProcessedEvents` | 存储 |
| 456 | `makeProcessedEvent` | 存储 |
| 472 | `persistProcessed` | 存储 |
| 481 | `recordProcessed` | 存储 |
| 499 | `removeProcessed` | 存储 |
| 506 | `syncProcessed` | 存储 |
| 517 | `withProcessedBackfill` | 存储 |
| 535 | `normalizeTask` | 存储 |
| 587 | `loadSettings` | 存储 |
| 594 | `persistTasks` | 存储 |
| 606 | `persistSettings` | 存储 |
| 614 | `toast` | 存储 |
| 620 | `_buildShell` | DOM |
| 1194 | `_bind` | DOM |
| 1408 | `open` | 打开 / 关闭 |
| 1430 | `close` | 打开 / 关闭 |
| 1453 | `isOpen` | 打开 / 关闭 |
| 1455 | `openMore` | 打开 / 关闭 |
| 1461 | `closeMore` | 打开 / 关闭 |
| 1467 | `handleAction` | 打开 / 关闭 |
| 1575 | `isDefaultRange` | 渲染：整体 |
| 1579 | `filtersActive` | 渲染：整体 |
| 1586 | `scopeLabel` | 渲染：整体 |
| 1595 | `dayTasks` | 渲染：整体 |
| 1610 | `tasksByStatus` | 渲染：整体 |
| 1616 | `captureCardRects` | 渲染：整体 |
| 1624 | `renderAll` | 渲染：整体 |
| 1644 | `renderFilters` | 渲染：整体 |
| 1671 | `renderProcessed` | 渲染：整体 |
| 1698 | `invoicePendingTasks` | 渲染：整体 |
| 1702 | `invoiceReceivedTasks` | 渲染：整体 |
| 1706 | `renderInvoiceBadge` | 渲染：整体 |
| 1716 | `toggleCardById` | 渲染：整体 |
| 1735 | `refreshCard` | 渲染：整体 |
| 1744 | `cardSig` | 渲染：整体 |
| 1756 | `renderCards` | 渲染：整体 |
| 1801 | `renderStats` | 渲染：整体 |
| 1844 | `animatePercentage` | 渲染：整体 |
| 1862 | `animateNewCards` | 渲染：整体 |
| 1875 | `canViewAll` | 渲染：整体 |
| 1881 | `isOwnTask` | 渲染：整体 |
| 1888 | `cardHtml` | 渲染：整体 |
| 2013 | `renderExportMeta` | 导出时间范围 |
| 2030 | `applyPreset` | 导出时间范围 |
| 2050 | `ensureValidRange` | 导出时间范围 |
| 2062 | `rangeTasks` | 导出时间范围 |
| 2070 | `openDrawer` | 新增 / 编辑表单 |
| 2125 | `closeDrawer` | 新增 / 编辑表单 |
| 2137 | `drawerHtml` | 新增 / 编辑表单 |
| 2253 | `onFormChange` | 新增 / 编辑表单 |
| 2275 | `onFormInput` | 新增 / 编辑表单 |
| 2285 | `setDraftToggle` | 新增 / 编辑表单 |
| 2296 | `isDraftHighValue` | 新增 / 编辑表单 |
| 2300 | `updateHighValueSection` | 新增 / 编辑表单 |
| 2316 | `onFilePickStart` | 新增 / 编辑表单 |
| 2328 | `addFiles` | 新增 / 编辑表单 |
| 2355 | `renderDrawerAttachments` | 新增 / 编辑表单 |
| 2385 | `removeDraftAttachment` | 新增 / 编辑表单 |
| 2399 | `revokeDraftPreviews` | 新增 / 编辑表单 |
| 2403 | `saveDrawer` | 新增 / 编辑表单 |
| 2572 | `runRiskCheck` | 新增 / 编辑表单 |
| 2634 | `nextOrder` | 新增 / 编辑表单 |
| 2642 | `eligibleBatchTasks` | 批量审批 / 批量报销 |
| 2649 | `renderBatchBar` | 批量审批 / 批量报销 |
| 2679 | `selectAllEligible` | 批量审批 / 批量报销 |
| 2686 | `clearSelection` | 批量审批 / 批量报销 |
| 2691 | `batchApproveSelected` | 批量审批 / 批量报销 |
| 2726 | `batchReimburseSelected` | 批量审批 / 批量报销 |
| 2764 | `authAction` | 删除 |
| 2788 | `confirmRisk` | 删除 |
| 2804 | `ignoreRisk` | 删除 |
| 2820 | `manualRisk` | 删除 |
| 2845 | `openDeleteConfirm` | 删除 |
| 2862 | `closeConfirm` | 删除 |
| 2868 | `confirmDelete` | 删除 |
| 2924 | `onCardPointerDown` | 拖拽 |
| 2964 | `onCardPointerMove` | 拖拽 |
| 3007 | `startGhost` | 拖拽 |
| 3021 | `columnAtPoint` | 拖拽 |
| 3039 | `clearDropMarks` | 拖拽 |
| 3044 | `onCardPointerUp` | 拖拽 |
| 3081 | `cleanupDrag` | 拖拽 |
| 3097 | `cancelDrag` | 拖拽 |
| 3104 | `downloadAttachment` | 附件下载 |
| 3120 | `initFolder` | D 盘凭证文件夹 |
| 3143 | `queryPermission` | D 盘凭证文件夹 |
| 3148 | `ensureFolderPermission` | D 盘凭证文件夹 |
| 3160 | `folderAction` | D 盘凭证文件夹 |
| 3183 | `bindVoucherFolder` | D 盘凭证文件夹 |
| 3221 | `syncAllAttachments` | D 盘凭证文件夹 |
| 3263 | `voucherFileName` | D 盘凭证文件夹 |
| 3273 | `writeVoucherFile` | D 盘凭证文件夹 |
| 3283 | `renderFolderStatus` | D 盘凭证文件夹 |
| 3314 | `computeStats` | 统计 |
| 3388 | `reportHtml` | 统计 |
| 3489 | `openReport` | 统计 |
| 3500 | `closeReport` | 统计 |
| 3507 | `syncModalBodyClass` | 统计 |
| 3517 | `openInvoice` | 发票追踪 |
| 3525 | `closeInvoice` | 发票追踪 |
| 3532 | `invoiceFilteredTasks` | 发票追踪 |
| 3545 | `renderInvoice` | 发票追踪 |
| 3611 | `markInvoiceReceived` | 发票追踪 |
| 3625 | `openStatement` | 月度财务报表 |
| 3635 | `closeStatement` | 月度财务报表 |
| 3644 | `getCloudState` | 腾讯云开发同步 |
| 3653 | `applyCloudState` | 腾讯云开发同步 |
| 3727 | `onCloudStatus` | 腾讯云开发同步 |
| 3753 | `scheduleDailyCheck` | 系统自检 |
| 3771 | `runSelfCheck` | 系统自检 |
| 3786 | `updateSelfCheckDot` | 系统自检 |
| 3797 | `openSelfCheck` | 系统自检 |
| 3810 | `renderSelfCheck` | 系统自检 |
| 3848 | `openCloudModal` | 系统自检 |
| 3856 | `closeCloudModal` | 系统自检 |
| 3863 | `renderCloudSettings` | 系统自检 |
| 3896 | `setCloudBusy` | 系统自检 |
| 3901 | `showCloudError` | 系统自检 |
| 3910 | `clearCloudError` | 系统自检 |
| 3918 | `cloudConnect` | 系统自检 |
| 3937 | `cloudDisconnect` | 系统自检 |
| 3949 | `cloudUpload` | 系统自检 |
| 3958 | `cloudDownload` | 系统自检 |
| 3971 | `cloudSyncAttachments` | 系统自检 |
| 3980 | `findAttachmentMeta` | 系统自检 |
| 3989 | `ensureAttachmentBlob` | 系统自检 |
| 4014 | `statementTasks` | 系统自检 |
| 4022 | `buildStatement` | 系统自检 |
| 4056 | `statementHtml` | 系统自检 |
| 4127 | `renderStatement` | 系统自检 |
| 4136 | `buildStatementWorkbookExcelJS` | 系统自检 |
| 4506 | `buildStatementDetailSheet` | 系统自检 |
| 4641 | `buildStatementWorkbook` | 系统自检 |
| 4778 | `exportStatement` | 系统自检 |
| 4862 | `exportProcessed` | 当日已处理待报销 |
| 4955 | `loadXLSX` | Excel |
| 4976 | `loadExcelJS` | Excel |
| 4997 | `loadFFlate` | Excel |
| 5018 | `injectInternalHyperlinks` | Excel |
| 5076 | `loadImageFromUrl` | Excel |
| 5085 | `blobToPreviewPng` | Excel |
| 5111 | `blobToBase64String` | Excel |
| 5120 | `imageSourceForExcel` | Excel |
| 5143 | `makeDocumentPreviewPng` | Excel |
| 5214 | `documentTileImage` | Excel |
| 5218 | `makeAttachmentStrip` | Excel |
| 5294 | `prepareExcelAttachments` | Excel |
| 5414 | `buildStatsWorkbookExcelJS` | Excel |
| 5710 | `buildWorkbook` | Excel |
| 5802 | `exportExcel` | Excel |
| 5883 | `summarySource` | 报销小结（最近 5 天，仅管理员 / 甘文康 / 李古月） |
| 5907 | `openSummary` | 报销小结（最近 5 天，仅管理员 / 甘文康 / 李古月） |
| 5926 | `closeSummary` | 报销小结（最近 5 天，仅管理员 / 甘文康 / 李古月） |
| 5938 | `summaryStatusLabel` | 报销小结（最近 5 天，仅管理员 / 甘文康 / 李古月） |
| 5945 | `summaryHtml` | 报销小结（最近 5 天，仅管理员 / 甘文康 / 李古月） |
| 5995 | `summaryGroupHtml` | 报销小结（最近 5 天，仅管理员 / 甘文康 / 李古月） |
| 6028 | `renderSummaryGroups` | 报销小结（最近 5 天，仅管理员 / 甘文康 / 李古月） |
| 6049 | `summaryAttachmentsHtml` | 报销小结（最近 5 天，仅管理员 / 甘文康 / 李古月） |
| 6069 | `hydrateSummaryThumbs` | 报销小结（最近 5 天，仅管理员 / 甘文康 / 李古月） |
| 6109 | `openAttachmentPreview` | 预览 / 收尾 |
| 6157 | `closePreview` | 预览 / 收尾 |


### AuthCloudSync（src/core/authCloudSync.js）

当前生产使用的同步器。

| 行号 | 方法 | 分组 |
|---|---|---|
| 130 | `constructor` | — |
| 161 | `isConnected` | — |
| 163 | `getStatus` | — |
| 175 | `api` | — |
| 183 | `init` | — |
| 215 | `connect` | — |
| 217 | `disconnect` | — |
| 224 | `startPoll` | — |
| 232 | `stopPoll` | — |
| 237 | `mapTask` | — |
| 289 | `pullNow` | — |
| 333 | `markLocalChange` | — |
| 343 | `markPendingCreate` | — |
| 349 | `clearPendingCreate` | — |
| 353 | `_persistPendingCreates` | — |
| 357 | `uploadAttachment` | — |
| 390 | `uploadTaskAttachments` | — |
| 410 | `testStorage` | — |
| 438 | `pushNow` | — |
| 540 | `reviewTask` | — |
| 545 | `reimburseTask` | — |
| 551 | `batchApproveTasks` | — |
| 566 | `batchReimburseTasks` | — |
| 581 | `reassignTask` | — |
| 586 | `saveRiskCheck` | — |
| 590 | `reviewRisk` | — |
| 595 | `recordDeletion` | — |
| 602 | `cancelTask` | — |
| 608 | `removeDraft` | — |
| 615 | `deleteTask` | — |
| 621 | `syncTaskAttachments` | — |
| 626 | `syncAllAttachments` | — |
| 633 | `downloadAttachment` | — |
| 654 | `pullFullState` | — |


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
| 326 | `bindUI` | — |
| 353 | `bindEnvironment` | — |
| 369 | `handleAction` | — |
| 405 | `onSelect` | — |
| 427 | `onSeasonChanged` | — |
| 440 | `enterReimburseFallback` | 三阶段运镜 |
| 471 | `enterGarageFlow` | 三阶段运镜 |
| 533 | `exitGarageFocus` | 三阶段运镜 |
| 568 | `startIntro` | 三阶段运镜 |
| 608 | `updateInteractionState` | 三阶段运镜 |
| 614 | `resize` | 三阶段运镜 |
| 623 | `startLoop` | 三阶段运镜 |
| 668 | `updateStats` | 三阶段运镜 |
| 690 | `degradeQuality` | 三阶段运镜 |
| 707 | `exposeDebug` | 三阶段运镜 |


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
| 239 | profile |
| 253 | list |
| 257 | create |
| 294 | update |
| 346 | remove |
| 370 | attach |
| 397 | submit |
| 400 | submit |
| 401 | submit |
| 423 | review |
| 443 | reimburse |
| 458 | reassign |
| 476 | risk-save |
| 548 | risk-review |
| 599 | audit |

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
