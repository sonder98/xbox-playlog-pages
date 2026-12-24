# GameTime 无人值守运维

更新：2026-12-21。[Cloudflare 正式入口](https://gametime-sonder98.pages.dev/xbox-playlog-pages/) · [GitHub Pages 源站及备用入口](https://sonder98.github.io/xbox-playlog-pages/)

## 双站发布与验收

Cloudflare Pages 项目 `gametime-sonder98` 通过[代理脚本](../cloudflare-sync/pages-mirror.mjs)读取 GitHub Pages。两个入口共用应用版本和加密快照。源站异常时，镜像也可能受影响。

| 变更 | 发布动作 |
|---|---|
| 前端功能、样式、修复 | 在 main 上由 [Deploy Playlog](../.github/workflows/pages.yml) 构建并发布到 GitHub Pages。无需在 Cloudflare 重复构建。 |
| 例行三平台同步 | 数据发布复用已有前端包，检查最新快照，应用版本可以保持不变。 |
| Steam 采集与站点档案 | 每小时 :17 由既有 Cloudflare 调度的 `sync.yml` 独立派发 `steam-sync.yml`，采集双账号并独立触发 Pages data-only，等待发布完成。以 `data/steam-web` 的加密档案和校验过的内容寻址图片恢复完整工作档案，不再向 Git 推送超过 100 MB 的单文件；旧实验档案保留为迁移备份。每月 UTC 1 日 00 点自动刷新官方素材与 TOP5，管理中心也可手动刷新。 |
| 代理路径、缓存或转发规则 | 单独部署 `gametime-sonder98` 的 Pages 高级模式 `_worker.js`，核对生产域名。 |
| 调度、授权、偏好或诊断 Worker | 分别发布改动的 Worker，保留密钥与 KV 绑定。新增接口时检查两站来源白名单和预检请求。 |
| 仅改说明文档 | 当前工作流不触发网站部署。 |

**验收步骤**

1. 持续监控本次变更涉及的 Actions 和 Cloudflare 部署直至成功。前端构建核对对应发布提交，后续仅改文档或 Worker 的提交可能不会改变前端版本。
2. 分别访问两站的 `/xbox-playlog-pages/`。完整发布时核对 `version.json` 与发布提交 SHA 前 12 位，实际请求首页引用的 JS、CSS 和相关资源，确认返回正确内容。仅首页返回 200 无法证明应用可用。
3. 核对 Xbox、Nintendo、PlayStation 的状态文件和密文摘要。若恰逢同步切换，等同一轮发布稳定后重试。只记录摘要和时间。
4. Steam 同步会额外核验 `steam-vault.json`、`steam-status.json` 与至少一张 `assets/steam-media/` 图片，并分别访问 GitHub Pages 与 Cloudflare 镜像。
5. 在两个入口验证本次改动。若版本或资源不一致，先检查源站，再检查代理与缓存。当前代理给成功的 `assets/` 响应设置一天缓存，其他站内文件要求重新验证。保留带内容哈希的资源名。

**隐藏游戏迁移**：在原来保存名单的浏览器或主屏幕 App 中打开原站新版并解锁一次，再刷新镜像。隐藏名单通过独立的加密偏好服务同步。镜像只向偏好 Worker 转发三个同源 POST 路径：隐藏名单 `/api/cartridges/display`、卡带读取 `/api/cartridges/read` 和卡带保存 `/api/cartridges/write`。原站直连同一 Worker。排查卡带时确认所有分批读取均成功，并核对版本、地区和编号。排查时先保留原设备数据，检查接口和授权，避免清除唯一的本机副本。

## 正常情况
每小时北京时间 :17 独立采集四平台（Steam 单独发布，其余三平台合并发布）；23:42 与 00:02 的 Xbox 日界采样保留。:37 由 Cloudflare 独立派发健康监控，GitHub :47 备用，工作流完成时仍检查。三平台记录在独立加密档案中，页面解锁后合并。本机缓存可丢弃，不能作为唯一备份。检查管理页的同步时间和 Actions 结果，正常不需要人工操作。

## 故障与处理
|现象|先检查|处理|
|---|---|---|
|单平台授权失效|管理页明确授权提示、对应采集任务|仅重新授权该平台，不清空历史|
|采集失败、无明确授权拒绝|对应工作流及固定诊断标记|自动有界补采；超过24小时检查 Issue，修复外部原因后手动同步|
|Steam 档案未更新|`steam-sync.yml`、`data/steam-lab-web`、`data/steam-web` 与 Pages data-only 发布|先区分 Steam API 采集、加密导出、数据分支推送及 Pages 验收；不回滚完整档案，不把实验室原始档案直接部署到网站|
|采集成功而网站旧|Release/独立数据分支、Pages 密文验证|优先补发 Pages，不再次采集|
|GitHub 或网络短暂中断|Actions、监控告警|保留档案；恢复后让正常定时机制继续|
|本机缓存丢失|正式站档案可用|重新解锁，从云端读取；不要求清理其他设备|
|封面来源失效|素材完整性日志、缓存覆盖|保留已归档的有效素材；自动补采；不随意换图|
|外部 API 永久变更|对应采集器日志|暂停受影响平台的手动操作并维护该采集器；历史可继续浏览|
|新代码视觉/交互问题|CI 与版本校验|仅回退前端代码提交并重新发布，绝不回滚数据分支或 Release 档案|

## 密钥和备份
保存 APP_PASSWORD、MICROSOFT_STATE_KEY 及 Cloudflare 独立授权加密密钥的安全备份。用途不同，不能互换。不要在 Issue、日志或聊天中贴明文。GitHub Token 轮换须确认两辅助平台长期凭据已经迁移到 v2（2026-12-12 已核验），同时更新合法的调度授权配置；不替换独立加密密钥。Worker 回退必须支持 v2。Xbox Release A/B、独立 Actions checkpoint、Pages 回读，以及 Nintendo/PS 数据分支属于不同保护层；不得删除历史备份以修复前端。

## 发布与性能门槛
PR 全部 CI（单测、三套构建与浏览器回归）通过才合并。检查同一 commit 的 Pages 发布及三平台密文/版本标记验证，涉及采集变更还需查看真实采集。核心路径保持 eager；图片质量和选择、卡带材质、Mythic 轮换不可为减小体积而牺牲。记录 LIBRARY_SORT_BENCH、ARTWORK_CACHE_BENCH、CARTRIDGE_RASTER_BENCH、CARTRIDGE_MODEL_READY、PLATFORM_CACHE_BENCH。浏览器夹具不是实际设备成绩。外部平台授权或接口变化仍可能需要人工介入，不承诺永久免维护。

Steam 手动封面选择仅保存在当前浏览器的 `steam-cover-overrides-v1`，不会随加密 Steam 档案同步，也不会自动跨 GitHub Pages／Cloudflare 两个 origin；若需跨设备一致，应另行设计独立加密偏好存储。

## 当前保留事项
Xbox 个别源图和 Nintendo 三张横图尚未补齐，保留自动补采及同游戏回退；第三方卡带专属素材不批量镜像，待来源许可和规模核实。超大浏览器回归脚本包含共享状态的连续端到端场景，暂不拆散或删减以免降低覆盖。现有 3D 资源清理不改材质；真实设备长时间 GPU/内存表现尚需实测。历史实验、审计工具和兼容回退有明确保留理由，不因代码行数而删除。

Steam 管理中心：`/api/steam/sync/dispatch` 使用既有档案所有者校验与服务端 Actions 凭据。同步历史从实际加密检查点累积，旧快照未记录来源时显示「来源未记录」，不按计划时间伪造记录。同步失败由任务状态展示，不覆盖上一次有效档案。
