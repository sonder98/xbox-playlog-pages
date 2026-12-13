# 免费 Cloudflare Cron 接管 Xbox 同步（不迁移网站）

> **2026-11-07 已验证：** Cloudflare Worker 在北京时间 10:17 成功派发 Xbox 同步，GitHub [同步任务 #42328532687](https://github.com/sonder98/xbox-playlog-pages/actions/runs/42328532687) 和 [Pages 部署 #42329746858](https://github.com/sonder98/xbox-playlog-pages/actions/runs/42329746858) 均成功。现将调度升级为**每小时 :17 一次**；GitHub 原生定时器已从源码移除，但仍需在 Cloudflare 控制台更新 Worker 代码与 Cron，仓库合并不等于已部署。

目的：替换目前容易漏触发的 GitHub Actions `schedule`，**仍然由现有 GitHub Actions 抓取 Xbox、保管微软授权、加密快照并发布 GitHub Pages**。Cloudflare 只定时发送一次授权的 GitHub workflow_dispatch。**不要把 Token 发到聊天、Issue、仓库文件或截图里。**

## 当前状态

- 已实现可直接复制的纯 JS Worker：[`cloudflare-sync/scheduler.mjs`](../cloudflare-sync/scheduler.mjs)。
- `.github/workflows/sync.yml` 保留 `workflow_dispatch.inputs.force_sweep`、`request_id` 和 `push`，网页手动同步正常；GitHub 原有 `schedule` 已移除，避免双重调度。
- Cloudflare Worker 已经真实运行并经 GitHub 成功同步验证。**线上仍可能保留每两小时的旧规则**；必须部署最新版 Worker 并在 Cloudflare 控制台替换 Cron 才会升级为每小时一次。最新版 Worker 临时兼容旧两小时规则，避免过渡期失败。

## Cloudflare 网页设置与迁移

### 1. 生成一枚 GitHub Fine-grained Token

打开 https://github.com/settings/personal-access-tokens/new （登录相应 GitHub 账号）：

- Token name：`xbox-playlog-cloudflare-cron`
- Resource owner：`sonder98`
- Repository access：**Only select repositories** → `sonder98/xbox-playlog-pages`
- Repository permissions：**Actions: Read and write**；其余保持默认，无需 Contents 写权限
- Expiration：设置你能接受的有效期，并记得届时续签。Token 过期后 Cron 还会触发，但 GitHub 会返回 401/403。

生成后复制 Token，仅在 Cloudflare 控制台粘贴。不要交给助手、不要放在 GitHub 公开仓库或普通变量中。

### 2. 创建免费 Cloudflare Worker

打开 https://dash.cloudflare.com/ → **Workers & Pages** → **Create application**，创建一个普通 Worker（模板使用 Hello World / Start from scratch 即可），命名例如 `xbox-playlog-scheduler`。

进入 **Edit code**，用 [scheduler.mjs](../cloudflare-sync/scheduler.mjs) 的**最新版完整代码**替换现有 Worker 并 **Deploy**。 **2026-11-07 来源标记兼容修复：**最新版 Worker 会明确传入 `sync_mechanism`（`cloudflare` 或 `day-boundary`）。GitHub Actions 也兼容已经部署的旧版 Worker：没有 `request_id` 的普通定时派发默认为 `cloudflare`，跨天 `force_sweep` 默认为 `day-boundary`，所以**无需立即重新部署 Worker 也能正确记录新的自动同步来源**。仍建议有空将 Worker 更新到最新源码，避免依赖回退规则。通过 GitHub 网页手动运行同步时，需显式选择 `sync_mechanism=manual`，否则没有请求 ID 的派发会被当作定时任务。已经创建 Worker 的用户无需再次创建；**先部署代码，再修改 Cron**，因为旧线上代码不接受新表达式。

常规 Xbox 定时同步仍由 `scheduled()` 触发；GitHub `sync.yml` 再通过独立任务派发 Nintendo 和 PlayStation 小时同步（PSN 排除手动、恢复和日界采样）。新增 PSN 小时桥接不需要重新部署 Worker 或新增 Cron。Worker 根路径公开访问仍返回 HTTP 404。新增的 `/api/nintendo/*` 仅用于 Nintendo 授权，浏览器请求限制为 Playlog 来源，读取 Session Token 的内部接口还会校验 GitHub Actions OIDC 身份。

### 3. 存储访问凭据

在该 Worker 的 **Settings → Variables and Secrets → Add**：

- Type：**Secret**（不能选普通 Text）
- Name：`GITHUB_ACTIONS_TOKEN`
- Value：粘贴步骤 1 的 GitHub Token
- 点击 **Deploy** 保存

不用设置 `APP_PASSWORD`、微软密钥或其它 Xbox 凭据到 Cloudflare；它们继续只存在原有 GitHub 环境中。

### 4. 将三条 Cron Triggers 改为每小时版

Worker → **Settings → Triggers → Cron Triggers**，分别添加下面三条五字段表达式。**Cloudflare 使用 UTC，不能填北京时间**。

| Cron (UTC) | 北京时间 | 作用 |
|---|---|---|
| `17 * * * *` | 每天每小时 :17（00:17、01:17、……23:17，允许平台延迟） | **每小时**普通同步 |
| `42 15 * * *` | 每天 23:42 | 当天临近结束时强制更新时长 |
| `2 16 * * *` | 每天 00:02 | 次日时长基线采样 |

Cloudflare 控制台需要**删除旧** `17 */2 * * *`，**添加新** `17 * * * *`；另外两条日界采样维持原样。最终总共应为 **3 条 Cron、每天 26 次触发**，不要同时保留新旧普通同步规则以免重复。Cloudflare Free 每个账户最多 5 个 Cron Triggers，容量够用。Cron 设置传播可能需要最多约 15 分钟。**编辑 / Deploy 之后刷新 Trigger events 页面，确认三条规则仍存在**；曾发生部署后触发器丢失。

### 5. 验证每小时规则实际触发

此前 10:17 的 Cloudflare 两小时版触发已成功通过完整链路；切换到新 Cron 后还要在下一次 **奇数小时的 :17**（如 11:17、13:17）核查，证明新增的每小时规则确实生效。查看（仅 Worker 调用成功不代表 Xbox 同步已完成）：
- Cloudflare Worker 的 Observability / Logs：应出现 `Xbox sync dispatched`，且 HTTP 状态 200 或 204。
- GitHub [Actions 的 Sync Xbox records](https://github.com/sonder98/xbox-playlog-pages/actions/workflows/sync.yml)：应出现 `workflow_dispatch` 触发、最终 Success。
- [Deploy Playlog](https://github.com/sonder98/xbox-playlog-pages/actions/workflows/pages.yml) 应随后成功。

注意新旧 Cloudflare 普通同步 Cron 不能长期并存；GitHub 的原生 schedule 已取消，不再需要双调度容错。

### 6. GitHub 原生定时器已关闭

GitHub 同步工作流已删除 `on.schedule`，但保留 `workflow_dispatch`、`push` 和 `inputs.force_sweep`。**不要关闭整个 GitHub Actions 工作流**；Cloudflare 通过 `workflow_dispatch` 运行它，网页「立即同步」也依赖它。初次合并后因为同步工作流文件变化可能额外触发一次 `push` 同步，这不是定时器重复。

## 排障

- Cloudflare 401/403：Token 失效、资源仓库选择错或未授予 Actions:write。
- Cloudflare 404：公开网站访问是设计行为，**不能**据此判断 Cron 失效；应看 Cron Logs。
- `Unexpected Cron Trigger`：只修改了控制台的 `17 * * * *`，却没有先部署最新 `scheduler.mjs`，需要重新部署 Worker 代码。
- Cloudflare 成功，但 GitHub 未看到运行：检查 `workflow_dispatch` workflow 是否位于默认分支、Cloudflare 定时是否已经传播。
- GitHub 任务 Queued：触发已完成，随后排队运行和部署时间不属于 Cloudflare 定时器能保证的部分。
- GitHub 失败：继续看原有 `Sync Xbox records` Actions 日志；Cloudflare 本身不处理 Xbox API。
- 本项目的 `request_id` 手动同步和 GitHub Pages/PWA 地址均不受影响。

参考：[Cloudflare Cron](https://developers.cloudflare.com/workers/configuration/cron-triggers/)、[Cloudflare Secrets](https://developers.cloudflare.com/workers/configuration/secrets/)、[GitHub workflow_dispatch API](https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event)。


## Nintendo 手机端重新授权（新增）

现有 Worker 在保留原 Cron 调度的同时提供 Nintendo 授权 API。**仓库合并不会自动更新 Cloudflare 已部署的 Worker**，需要在同一个 Worker 上完成一次配置：

1. 在 Cloudflare Dashboard → **Workers & Pages → KV** 创建一个 KV namespace，例如 `xbox-playlog-nintendo-auth`。
2. 打开现有 `xbox-playlog-scheduler` Worker → **Settings → Bindings → Add → KV namespace**，变量名称填写 `NINTENDO_AUTH`，选择刚创建的 namespace，保存并 Deploy。
3. 在 Worker 的 **Edit code** 中用仓库最新版 `cloudflare-sync/scheduler.mjs` 完整替换代码并 Deploy。保留已有 Secret `GITHUB_ACTIONS_TOKEN`，不要更改三条 Cron。
4. Worker 的完整 HTTPS origin 固定为现有地址：`https://xbox-playlog-scheduler.sonder98-playlog-3d9eb5.workers.dev`。
5. Worker 的公开 HTTPS origin 已直接写入 `.github/workflows/nintendo-sync.yml` 和 `.github/workflows/pages.yml`，无需创建 GitHub Repository Variable 或 Secret。
6. 完整 Pages 部署成功后，管理中心 Nintendo 卡片的「重新连接账号」即可使用。若将来更换 Worker 地址，只需同步修改这两个工作流中的公开地址并重新部署。
7. 新链路首次成功后，检查 `Sync Nintendo records` 的 `Resolve Nintendo authorization` 步骤显示从 protected Worker vault 取回凭证，并确认 Nintendo 同步成功。**在此之前保留原 GitHub Secret `NINTENDO_SESSION_TOKEN`**；确认成功后再考虑删除它。

### 手机端使用

- Playlog 管理 → Nintendo Switch → **重新连接账号**。
- 点「打开 Nintendo 官方登录页面」，在官方页面正常登录。
- 登录成功后，长按红色 **Select this person** 按钮，选「复制链接」（不是复制当前页面地址）。
- 切回 Playlog，点「从剪贴板粘贴并完成授权」。Safari 若弹出粘贴确认，点允许。
- 若剪贴板 API 不可用，点「无法读取剪贴板？手动粘贴」，在文本框长按并选择「粘贴」，再点「确认授权」。

授权会话 10 分钟过期。Worker 在保存新 Session Token 前会验证两次 Play Activity；成功后自动派发 Nintendo 同步。整个流程不需要 Codespace、终端或手动编辑 GitHub Secrets。

## 独立授权加密密钥（v2 迁移）

Worker 的 `PLAYLOG_AUTH_ENCRYPTION_KEY` 必须是独立高熵随机 Secret（至少 32 随机字节编码为 43+ 字符），不可使用 GitHub Token 或档案密码，不写入仓库或日志。现有 v1 仍使用原 GitHub Token 解密；v2 只使用独立密钥，并通过版本化 AAD 验证。先添加 Secret（不替换原 Token），部署兼容 v1/v2 的代码，然后通过正常 Nintendo 同步和 PSN 成功刷新迁移两份长期凭据。临时 Nintendo 授权任务 v1 仍能读取直至自然过期。确认两个 KV 长期凭据仅有 v2（只核对版本、不输出内容），且两平台真实同步成功后才允许轮换 GitHub Token。等待至少 15 分钟避免遗留的旧授权任务；如需回退代码，必须回退到支持 v2 的版本，不可回退到仅支持 v1 的旧 Worker。独立密钥丢失需重新授权，不影响已保存的加密游戏档案。保持三条 Cron 和 KV 绑定不变。

## 小时合并发布

常规 Cloudflare tick 不改变 Worker 或 Cron；Xbox workflow 派发两辅助采集器时附带 `hourly_batch`，正常三个检查点共用一次 Pages 发布。协调器最多额外等待120秒；晚到或无法核实协调器的采集器仍独立发布。手动、跨日、授权和自动恢复保持独立。

## 独立健康监控（运维收尾）

在原三条采集 Cron 之外部署 `37 * * * *`，仅派发 `sync-health.yml`，不直接采集或发布数据。GitHub 原生 :47 作为备用，相关 workflow_run 检查继续运行。先部署支持新表达式的 Worker，再添加第四条 Cron；不删除原三条，不修改授权 Secret 或 KV。Cloudflare 和 GitHub 的工作流运行记录均需核验；原生 schedule 可能延迟或漏触发。回退 Worker 之前先删除新增 :37 Cron。生产 GitHub Action 运行时更新为 Node.js 24，应用构建仍指定 Node.js 22。
