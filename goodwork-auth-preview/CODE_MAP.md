# GOODWORK 代码地图（CODE_MAP）

> 版本：**v18** · 生成日期：2026-12-02 · 对应构建：`BUILD = 'v18'`
> 配套快照：[CODE_STATE.md](./CODE_STATE.md) · 配套文档：《GOODWORK 报销工作台 v18 代码全面解析》
> 重新生成：`python3 scripts/gen-code-map.py`（会同时刷新 CODE_STATE 的文件指纹）

## 0. 先读这一页

这份文件是给“未来的维护者 / AI 助手”看的**代码索引**，不是产品文档。
对话上下文丢失时，按下面顺序恢复认知：

1. 读 `CODE_STATE.md`：确认版本、部署 ID、文件哈希是否与当前代码一致。
2. 读本文件第 1、2 节：知道每个文件负责什么、业务链路怎么走。
3. 改代码前，用 `grep`/搜索定位真实函数，**不要凭本文记忆直接改**。
4. 改完按第 7 节“改动协议”执行：改版本号 → 预览验证 → 生产发布 → 更新文档。
5. 行号是 2026-12-02 快照，代码一变就会漂移；函数名比行号可靠。

## 1. 一句话架构

静态前端（原生 ES Modules + Three.js） → CloudBase 云函数 `api` → PostgreSQL `goodwork_*` 表；
附件由浏览器直传云存储桶 `tasks`，文件登记由云函数写入 `goodwork_attachments`。

## 2. 文件清单与职责

| 文件 | 行数 | 职责 | 主要导出 |
|---|---|---|---|
| index.html | 215 | 页面入口：样式、canvas、加载层、boot.js | — |
| manifest.json | 37 | PWA 清单：名称 GOODWORK、standalone、图标、start_url | — |
| src/auth/boot.js | 149 | 登录门、会话检查、profile、动态加载 main.js、账号入口 | — |
| src/main.js | 741 | GoodworkApp：3D 场景、系统装配、工作台实例化、降级模式 | — |
| src/ui/reimburse.js | 5300 | 业务核心 ReimburseBoard：看板/表单/审批/附件/统计/导出/自检 | ReimburseBoard |
| src/ui/ui.js | 850 | 场景 HUD、面板、Toast、加载层 | UI |
| src/audio.js | 219 | 环境音与交互音效 | AudioEngine |
| src/core/env.js | 23 | 生产/预览环境选择 | PROD_ENV、STAGING_ENV、resolveEnv |
| src/core/authCloudSync.js | 502 | 认证模式同步：轮询、推送、附件、删除、状态操作 | AuthCloudSync |
| src/core/cloudSync.js | 1812 | 匿名旧模式同步（保留，不用于生产） | CloudSync |
| src/core/selfcheck.js | 234 | 系统自检十项检查与日志 | todayKey、runChecks、loadLogs、saveLog… |
| src/core/reimburseConfig.js | 179 | 部门、分类、三列状态、员工名单、高额配件规则 | DEPARTMENTS、DEPT_CATEGORIES、STATUS_LIST、STATUS_MAP… |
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
| ../cloudbase-staging/functions/api/index.js | 299 | 云函数：12 个 action、鉴权、SQL、审计 | exports.main |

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
| 265 | `constructor` | — |
| 359 | `loadTasks` | 存储 |
| 379 | `loadProcessedEvents` | 存储 |
| 392 | `makeProcessedEvent` | 存储 |
| 408 | `persistProcessed` | 存储 |
| 417 | `recordProcessed` | 存储 |
| 435 | `removeProcessed` | 存储 |
| 442 | `syncProcessed` | 存储 |
| 453 | `withProcessedBackfill` | 存储 |
| 471 | `normalizeTask` | 存储 |
| 508 | `loadSettings` | 存储 |
| 515 | `persistTasks` | 存储 |
| 532 | `persistSettings` | 存储 |
| 540 | `toast` | 存储 |
| 546 | `_buildShell` | DOM |
| 1068 | `_bind` | DOM |
| 1257 | `open` | 打开 / 关闭 |
| 1279 | `close` | 打开 / 关闭 |
| 1301 | `isOpen` | 打开 / 关闭 |
| 1303 | `openMore` | 打开 / 关闭 |
| 1309 | `closeMore` | 打开 / 关闭 |
| 1315 | `handleAction` | 打开 / 关闭 |
| 1414 | `filtersActive` | 渲染：整体 |
| 1421 | `scopeLabel` | 渲染：整体 |
| 1430 | `dayTasks` | 渲染：整体 |
| 1442 | `tasksByStatus` | 渲染：整体 |
| 1448 | `captureCardRects` | 渲染：整体 |
| 1456 | `renderAll` | 渲染：整体 |
| 1473 | `renderFilters` | 渲染：整体 |
| 1495 | `renderProcessed` | 渲染：整体 |
| 1522 | `invoicePendingTasks` | 渲染：整体 |
| 1526 | `invoiceReceivedTasks` | 渲染：整体 |
| 1530 | `renderInvoiceBadge` | 渲染：整体 |
| 1540 | `toggleCardById` | 渲染：整体 |
| 1558 | `renderCards` | 渲染：整体 |
| 1598 | `renderStats` | 渲染：整体 |
| 1641 | `animatePercentage` | 渲染：整体 |
| 1659 | `animateNewCards` | 渲染：整体 |
| 1671 | `cardHtml` | 渲染：整体 |
| 1729 | `renderExportMeta` | 导出时间范围 |
| 1746 | `applyPreset` | 导出时间范围 |
| 1766 | `ensureValidRange` | 导出时间范围 |
| 1778 | `rangeTasks` | 导出时间范围 |
| 1786 | `openDrawer` | 新增 / 编辑表单 |
| 1833 | `closeDrawer` | 新增 / 编辑表单 |
| 1845 | `drawerHtml` | 新增 / 编辑表单 |
| 1945 | `onFormChange` | 新增 / 编辑表单 |
| 1962 | `onFormInput` | 新增 / 编辑表单 |
| 1972 | `setDraftToggle` | 新增 / 编辑表单 |
| 1983 | `isDraftHighValue` | 新增 / 编辑表单 |
| 1987 | `updateHighValueSection` | 新增 / 编辑表单 |
| 2003 | `onFilePickStart` | 新增 / 编辑表单 |
| 2015 | `addFiles` | 新增 / 编辑表单 |
| 2042 | `renderDrawerAttachments` | 新增 / 编辑表单 |
| 2072 | `removeDraftAttachment` | 新增 / 编辑表单 |
| 2086 | `revokeDraftPreviews` | 新增 / 编辑表单 |
| 2090 | `saveDrawer` | 新增 / 编辑表单 |
| 2241 | `nextOrder` | 新增 / 编辑表单 |
| 2249 | `authAction` | 删除 |
| 2273 | `openDeleteConfirm` | 删除 |
| 2285 | `closeConfirm` | 删除 |
| 2291 | `confirmDelete` | 删除 |
| 2342 | `onCardPointerDown` | 拖拽 |
| 2382 | `onCardPointerMove` | 拖拽 |
| 2425 | `startGhost` | 拖拽 |
| 2439 | `columnAtPoint` | 拖拽 |
| 2457 | `clearDropMarks` | 拖拽 |
| 2462 | `onCardPointerUp` | 拖拽 |
| 2499 | `cleanupDrag` | 拖拽 |
| 2515 | `cancelDrag` | 拖拽 |
| 2522 | `downloadAttachment` | 附件下载 |
| 2538 | `initFolder` | D 盘凭证文件夹 |
| 2561 | `queryPermission` | D 盘凭证文件夹 |
| 2566 | `ensureFolderPermission` | D 盘凭证文件夹 |
| 2578 | `folderAction` | D 盘凭证文件夹 |
| 2601 | `bindVoucherFolder` | D 盘凭证文件夹 |
| 2639 | `syncAllAttachments` | D 盘凭证文件夹 |
| 2681 | `voucherFileName` | D 盘凭证文件夹 |
| 2691 | `writeVoucherFile` | D 盘凭证文件夹 |
| 2701 | `renderFolderStatus` | D 盘凭证文件夹 |
| 2732 | `computeStats` | 统计 |
| 2806 | `reportHtml` | 统计 |
| 2907 | `openReport` | 统计 |
| 2918 | `closeReport` | 统计 |
| 2925 | `syncModalBodyClass` | 统计 |
| 2935 | `openInvoice` | 发票追踪 |
| 2943 | `closeInvoice` | 发票追踪 |
| 2950 | `invoiceFilteredTasks` | 发票追踪 |
| 2963 | `renderInvoice` | 发票追踪 |
| 3029 | `markInvoiceReceived` | 发票追踪 |
| 3043 | `openStatement` | 月度财务报表 |
| 3053 | `closeStatement` | 月度财务报表 |
| 3062 | `getCloudState` | 腾讯云开发同步 |
| 3071 | `applyCloudState` | 腾讯云开发同步 |
| 3139 | `onCloudStatus` | 腾讯云开发同步 |
| 3165 | `scheduleDailyCheck` | 系统自检 |
| 3183 | `runSelfCheck` | 系统自检 |
| 3198 | `updateSelfCheckDot` | 系统自检 |
| 3209 | `openSelfCheck` | 系统自检 |
| 3222 | `renderSelfCheck` | 系统自检 |
| 3260 | `openCloudModal` | 系统自检 |
| 3268 | `closeCloudModal` | 系统自检 |
| 3275 | `renderCloudSettings` | 系统自检 |
| 3308 | `setCloudBusy` | 系统自检 |
| 3313 | `showCloudError` | 系统自检 |
| 3322 | `clearCloudError` | 系统自检 |
| 3330 | `cloudConnect` | 系统自检 |
| 3349 | `cloudDisconnect` | 系统自检 |
| 3361 | `cloudUpload` | 系统自检 |
| 3370 | `cloudDownload` | 系统自检 |
| 3383 | `cloudSyncAttachments` | 系统自检 |
| 3392 | `findAttachmentMeta` | 系统自检 |
| 3401 | `ensureAttachmentBlob` | 系统自检 |
| 3426 | `statementTasks` | 系统自检 |
| 3434 | `buildStatement` | 系统自检 |
| 3468 | `statementHtml` | 系统自检 |
| 3539 | `renderStatement` | 系统自检 |
| 3548 | `buildStatementWorkbookExcelJS` | 系统自检 |
| 3918 | `buildStatementDetailSheet` | 系统自检 |
| 4053 | `buildStatementWorkbook` | 系统自检 |
| 4190 | `exportStatement` | 系统自检 |
| 4274 | `exportProcessed` | 当日已处理待报销 |
| 4367 | `loadXLSX` | Excel |
| 4388 | `loadExcelJS` | Excel |
| 4409 | `loadFFlate` | Excel |
| 4430 | `injectInternalHyperlinks` | Excel |
| 4488 | `loadImageFromUrl` | Excel |
| 4497 | `blobToPreviewPng` | Excel |
| 4523 | `blobToBase64String` | Excel |
| 4532 | `imageSourceForExcel` | Excel |
| 4555 | `makeDocumentPreviewPng` | Excel |
| 4626 | `documentTileImage` | Excel |
| 4630 | `makeAttachmentStrip` | Excel |
| 4706 | `prepareExcelAttachments` | Excel |
| 4826 | `buildStatsWorkbookExcelJS` | Excel |
| 5121 | `buildWorkbook` | Excel |
| 5212 | `exportExcel` | Excel |
| 5293 | `closePreview` | 预览 / 收尾 |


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
| 209 | `pullNow` | — |
| 244 | `markLocalChange` | — |
| 254 | `markPendingCreate` | — |
| 260 | `clearPendingCreate` | — |
| 264 | `_persistPendingCreates` | — |
| 268 | `uploadAttachment` | — |
| 291 | `uploadTaskAttachments` | — |
| 299 | `testStorage` | — |
| 327 | `pushNow` | — |
| 427 | `reviewTask` | — |
| 432 | `reimburseTask` | — |
| 437 | `reassignTask` | — |
| 442 | `recordDeletion` | — |
| 449 | `cancelTask` | — |
| 455 | `removeDraft` | — |
| 462 | `deleteTask` | — |
| 468 | `syncTaskAttachments` | — |
| 473 | `syncAllAttachments` | — |
| 480 | `downloadAttachment` | — |
| 501 | `pullFullState` | — |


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
| 332 | `bindUI` | — |
| 359 | `bindEnvironment` | — |
| 375 | `handleAction` | — |
| 411 | `onSelect` | — |
| 433 | `onSeasonChanged` | — |
| 446 | `enterGarageFlow` | 三阶段运镜 |
| 507 | `exitGarageFocus` | 三阶段运镜 |
| 542 | `startIntro` | 三阶段运镜 |
| 582 | `updateInteractionState` | 三阶段运镜 |
| 588 | `resize` | 三阶段运镜 |
| 597 | `startLoop` | 三阶段运镜 |
| 642 | `updateStats` | 三阶段运镜 |
| 664 | `degradeQuality` | 三阶段运镜 |
| 681 | `exposeDebug` | 三阶段运镜 |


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
| 116 | profile |
| 121 | list |
| 125 | create |
| 151 | update |
| 172 | remove |
| 196 | attach |
| 215 | submit |
| 218 | submit |
| 219 | submit |
| 232 | review |
| 252 | reimburse |
| 267 | reassign |
| 285 | audit |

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

## 6. 数据与存储速查

| 项目 | 值 |
|---|---|
| 生产环境 | attractive-starfish-d0bp2e865971 |
| 预览环境 | ready-puma-d4gmuy5yeca0a8f3c |
| 任务表 | goodwork_tasks |
| 附件表 | goodwork_attachments（task_id 级联删除） |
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
