# Steam API 接入实验（独立、只读）

实验阶段，不注册正式平台、不修改调度、现有档案、前端或 Pages 发布。使用 Steam 官方用户 Web API（api.steampowered.com），商店 appdetails 是辅助、非正式文档化接口。公开数据探针固定 Stardew Valley（AppID 413150），不是账号游玩记录。

## 公开实验
PR 运行 Steam API lab；手动执行也可选择默认公开模式。
- 检查全球成就百分比、商店 Metacritic、横图和 capsule 字段；独立返回网络/HTTP/缺字段情况，不把缺值当 0。
- 单元测试覆盖缺失/隐私库、零时长、未知成就状态、按 API name 合并和凭据不入报告。

## 真实账号实验
在仓库 Settings → Secrets and variables → Actions → New repository secret 添加：
- STEAM_WEB_API_KEY：本人 Steam Web API key（https://steamcommunity.com/dev/apikey）。
- STEAM_ID64：本人 17 位 SteamID64，作为字符串。
- STEAM_WEB_API_KEY_2 / STEAM_ID64_2：第二个账号的对应凭据。
沿用现有 APP_PASSWORD 或 NEW_APP_PASSWORD（不修改）。不得在聊天、Issue、工作流输入或日志中粘贴密钥。
在 Actions → Steam API lab → Run workflow（main），勾选 account_probe。
本轮经用户授权，在受控实验分支一次性触发真实双账号实验；正式 main 仍仅手动触发。首先使用 GetOwnedGames（含免费已玩游戏）和 GetRecentlyPlayedGames，再选最多三款有时长的游戏（优先有社区统计标记），获取个人成就、中文/英文定义、全球解锁率、商店信息。每个账号最多三款独立样本及一款共同已玩游戏样本，最多 22 个请求，每次 15 秒超时，无自动重试。两个账号独立采集，按 AppID 去重，累计时长相加（缺值保留未知），最近日期取最晚，成就采用单账号最佳完成度，不合并成就集合；单账号失败时合并标记为不完整。报告记录覆盖率、实际耗时、游戏及样本成就，区分字段缺失和 0。隐私设置导致不可读、缺失或不完整的库不作为空库处理。Steam Deck 时长、最近游玩日期、中文覆盖率均以实测为准。
仅上传沿用站点密码 AES-GCM 加密的报告（保留 1 天）；不提交账号数据或输出私人统计。公开日志只记录编号与固定字段可用性状态（不输出游戏名、账号 ID、数量、时长、成就明细）。公开仓库的 artifact 也应视为可被第三方下载，因此必须保持密文。下载后可在本地使用现有 crypto.ts 的 decryptVault 解锁，勿上传明文。

## 本地读取（仅在自己的设备）
在仓库根目录、Node 22 环境，下载并解压 artifact 后，运行：
```sh
read -rs -p 'GameTime password: ' APP_PASSWORD; echo
export APP_PASSWORD
node --experimental-strip-types --input-type=module -e 'import {readFileSync} from "node:fs"; import {decryptVault} from "./src/crypto.ts"; const r=await decryptVault(JSON.parse(readFileSync(process.argv[1],"utf8")),process.env.APP_PASSWORD); console.log(JSON.stringify({status:r.status,merged:{complete:r.merged.complete,unique:r.merged.unique,overlap:r.merged.overlap},accounts:r.accounts.map(a=>({account:a.account,status:a.status,coverage:a.coverage,requests:a.requests,elapsedMs:a.elapsedMs,samples:a.samples?.map(x=>({appid:x.appid,total:x.achievements.total,unlocked:x.achievements.unlocked,unlockDates:x.achievements.unlockDates,rarityCoverage:x.achievements.rarityCoverage,chineseNames:x.achievements.chineseNames,chineseDescriptions:x.achievements.chineseDescriptions,storeScore:x.store.score,status:x.achievements.status}))}))},null,2))' /path/to/steam-lab-report.json
unset APP_PASSWORD
```
只有本人设备可查看真实报告。不要把真实报告作为 CI fixture。首次/每日历史游玩时长不从累计时长推算；不把 Steam 全成就直接映射为 Xbox Mythic/Apex。待真实实验验证后再讨论独立快照、同步频率、全成就口径及界面。

## 在线独立实验室
入口：https://gametime-steam-lab.sonder98-playlog-3d9eb5.workers.dev/ 。
实验分支的全量任务 `.github/workflows/steam-archive-lab.yml` 先验证单测和桌面/移动浏览器，再采集两个账号，将 AES-GCM 加密档案及独立 HTML 保存到 `data/steam-lab-web`。仅发布这两个文件；不修改 main、GitHub Pages、Cloudflare 正式镜像或正式平台调度。独立 Worker 源码见 `labs/steam/worker.mjs`，固定代理该数据分支，不接收密码、不持有平台密钥。上线验收逐字节比对实际返回的 HTML 和密文。在线入口使用 GameTime 原密码在浏览器本地解锁，无需下载。离线文件导入仅保留为备用。

官方 Community 成就页中的 SSR 嵌套 JSON 可提供 groups、dlcappid、api_name、archived；仅当组内 API 标识与 Web API 完整一致时关联。默认组与独立 DLC 组的覆盖率以实际档案为准；未明确区分 DLC 的默认组不作为正式 Mythic/Apex 认定依据。实验室只用于验证，不新增收藏等级。
