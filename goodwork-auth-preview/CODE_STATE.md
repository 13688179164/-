# GOODWORK 代码状态快照（CODE_STATE）

> 快照日期：2026-12-02 · 系统版本：**v18** · 构建：`BUILD = 'v18'`
> 用途：判断“文档/索引”是否与当前代码一致；发现漂移时先更新本文件，再改业务代码。

## 1. 当前部署

| 项目 | 值 |
|---|---|
| 生产站点 | https://37l9gib3n8sziipttw9.traesite.cn |
| 生产部署 ID | `dep_6b0fcf31b5f9a15828239ef0` |
| 预览站点 | https://37m3azrfslbooai6pa4.traesite.cn |
| 预览部署 ID | `dep_6b0b0483a98b2da956ad9321` |
| 生产环境 | attractive-starfish-d0bp2e865971（上海） |
| 预览环境 | ready-puma-d4gmuy5yeca0a8f3c |
| 云函数 | `api` · Node.js 18.15 · 256MB · 20s |
| 存储桶 | `tasks` |
| 安卓安装包 | `/workspace/GOODWORK-Android-v1.0.2.apk`（包名 cn.goodwork.finance · versionCode 3 · 资源内置，非薄壳） |
| 安卓下载地址 | https://37l9gib3n8sziipttw9.traesite.cn/download/GOODWORK.apk |
| 安卓构建工程 | `/workspace/goodwork-apk`（Capacitor 7；`build-apk.sh` 一键出包） |
| 安卓签名证书 | `/workspace/GOODWORK-release.jks`（alias `goodwork`，密码由管理员单独保管） |

## 2. 关键文件指纹

| 文件 | 行数 | SHA-256（前 16 位） |
|---|---|---|
| index.html | 215 | `5850f535667392ff` |
| src/auth/boot.js | 149 | `7232b1fbf7fb957d` |
| src/main.js | 741 | `68b02fc2f590f12a` |
| src/ui/reimburse.js | 5300 | `a1a83a2cb79b5d83` |
| src/core/authCloudSync.js | 502 | `d8abf4775d861f45` |
| src/core/selfcheck.js | 234 | `28bfbb9946a70706` |
| src/core/env.js | 23 | `5c294d19cd801d2c` |
| src/core/reimburseConfig.js | 179 | `4030c7a10fada6ae` |
| src/core/pwa.js | 341 | `00706f1fb7992e37` |
| src/core/env.js | 23 | `5c294d19cd801d2c` |
| sw.js | 114 | `2c687c6016d8da40` |
| manifest.json | 37 | `0e2798bb73693395` |
| cloudbase-staging/functions/api/index.js | 299 | `84335a3f9df36991` |
| cloudbase-staging/schema.sql | 42 | `de542e987782a83b` |
| cloudbase-staging/base-schema.sql | 51 | `3de88211999d1a85` |

> 校验方法：`shasum -a 256 <文件> | cut -c1-16`。
> 若哈希与上表不一致，说明代码已变更；先确认变更内容，再更新本表与 `CODE_MAP.md`。

## 3. 版本号位置

| 位置 | 当前值 |
|---|---|
| `index.html` → `boot.js` | `?v=20261129v1` |
| `boot.js` → `main.js` | `?v=20261129v1` |
| `main.js` → `reimburse.js` | `?v=20261129v1` |
| `boot.js` 的 `BUILD` | `v18` |
| `index.html` → `pwa.js` | `?v=20261129v4` |

发布新版本时，这四处必须一起改，否则浏览器会混合加载新旧模块。

## 4. 当前数据与配置事实

- 生产数据库当前记录数：以线上为准（自检或 `select count(*)` 查看）。
- 生产匿名登录：已关闭；所有访问必须登录。
- API Key：云函数环境变量 `TCB_API_KEY`，永不过期。
- 云存储策略：控制台配置，代码库无策略 SQL；改策略需在控制台操作并记录在此。
- 生产数据备份表：`goodwork_tasks_bak_20261127`、`goodwork_attachments_bak_20261127`、`goodwork_users_bak_20261127`。

## 5. 已知代码限制

| 限制 | 影响 | 相关文件 |
|---|---|---|
| 发票状态不云端同步 | 换设备后“已取得发票”丢失 | reimburse.js `markInvoiceReceived` |
| 高额配件字段未完整入库 | 刷新后标记丢失 | 云函数 create/update |
| list 上限 200 | 数据多时看不全 | 云函数 list |
| 删除不清理云存储对象 | 存储缓慢增长 | 云函数 remove |
| `supplemented` 为遗留列 | 该列长期为空 | reimburseConfig / 看板 |
| 管理员不能编辑他人单据 | 按钮可能可点但保存失败 | 云函数 update |

## 6. 漂移检查与更新流程

1. 部署前：确认 `BUILD` 与部署 ID；跑一次自检。
2. 代码改动后：更新本文件第 2 节哈希、第 3 节版本号、第 1 节部署 ID。
3. 同步更新 `CODE_MAP.md` 的方法行号（可重新运行生成脚本）。
4. 同步更新 Word 文档第 10 章函数索引、第 12 章已知坑、第 14.3 版本演进。
5. 把新部署 ID 写入 Word 附录 A。

## 7. 文档与代码的边界

- 本文件与 `CODE_MAP.md` 是**快照**，不是运行时真相；运行时以浏览器加载的代码与云函数部署为准。
- 涉及 3D、CSS、导出细节时，必须读源码；索引只保证“找得到”，不保证“记得住每一行”。
- 新会话只拿到 Word 文档时，应先读第 3、10、12 章，再要求提供源码或仓库路径。
