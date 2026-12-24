# GameTime

个人跨平台游戏档案，汇集 **Xbox、Nintendo Switch / Switch 2、PlayStation、Steam** 的游玩记录、时长与成就。以游戏封面、卡带和收藏纪念卡为核心视觉表达。

**[打开 GameTime](https://gametime-sonder98.pages.dev/xbox-playlog-pages/)** · [备用入口](https://sonder98.github.io/xbox-playlog-pages/) · [运行状态](https://github.com/sonder98/xbox-playlog-pages/actions) · [运维手册](docs/OPERATIONS.md)

日常访问和安装 PWA 使用 Cloudflare。常规前端更新只需发布到 GitHub Pages，Cloudflare 按请求读取同一份产物。开发者负责核对两个入口，详见[发布与双站验收](docs/OPERATIONS.md#双站发布与验收)。

## 主要功能

| 页面 | 功能 |
| --- | --- |
| 概览 | 三平台统计、最近游玩画廊、热力图、稀有成就与最长相邻成就间隔展柜、吃灰游戏 |
| 游戏库 | 四平台筛选、搜索、排序（含 Metacritic 评分）、Steam 双账号合并、游戏详情、成就／奖杯及完成度 |
| 收藏 | Mythic 纪念卡与纪念墙、Switch 卡带陈列与 360° 检视、版本及地区管理 |
| 成就 | 成就历史、每日游玩摘要、自然月记录与游戏跳转 |
| 管理 | 三平台同步与授权、连接健康、同步历史、封面刷新、Steam TOP5 封面选择、展示及卡带管理 |

支持桌面、平板、移动端及独立窗口 PWA，适配深浅色主题。优先保障游戏库、详情、卡带与 Mythic 浏览速度；图片缓存和预热不以降低画质为代价。

## 数据口径

- **Xbox**：使用微软官方只读接口。Mythic 为已验证本体全成就（全成就可证明完成）；Full 为全部成就完成，Apex 为已验证含 DLC 的全成就收藏表现。成就优先简体中文，游戏名及封面优先澳区英文素材。
- **Nintendo**：合并 Switch 与 Switch 2 的游玩记录，仅统计时长；有真实每日记录的游戏展示日历，没有记录的游戏展示历史归档。卡带版本是独立收藏设置，不推断实际拥有的实体版。
- **PlayStation**：PS4 / PS5 按 Concept ID 合并，独立奖杯目录不相加；奖杯优先简体中文。尚无完整的逐日游玩时长，不从累计时长虚构日历。
- **Steam**：通过 Steam Web API 接入两个账号，按 AppID 合并时长与游戏记录；游戏库与详情统一展示合并数据。成就仅在定义与个人解锁状态完整时展示；只有明确验证的本体／DLC 成就归属才拆分统计。双账号都解锁同一成就时，在详情中并列显示解锁日期。Steam 官方商店评分参与 Metacritic 排序。
- **Metacritic**：游戏库选择评分排序时由高到低排列，未评分的游戏排在末尾；其他排序保留原卡片信息。详情始终展示已匹配的媒体评分。评分采用独立加密快照及经核验的补充参考。每次数据发布在服务端按需补齐新增和缺失评分，已有评分每周复查；Steam 仍按 AppID 查询。未匹配不代表没有媒体评分。
- **热力图**：Xbox 从 2026-11-01 开始采样每日时长，2026-11-07 起按时长 70% / 成就 30% 加权；早期及缺失样本不虚构。Nintendo 使用真实日记录。时间统一采用北京时间。

详细统计规则见 [维护交接](docs/HANDOFF.md)。

## 运行架构

React 19 · TypeScript 5.9 · Vite 8 · Node.js 22 · Three.js · 原生 CSS · GitHub Pages / PWA。

```mermaid
flowchart TD
    A["Cloudflare 定时调度"] --> B["GitHub Actions"]
    B --> X["Xbox 采集"]
    B --> N["Nintendo 采集"]
    B --> P["PlayStation 采集"]
    X --> R["Release / 加密检查点"]
    N --> S["Nintendo 独立数据分支"]
    P --> T["PlayStation 独立数据分支"]
    U["Steam Web API · 双账号"] --> V["Steam Actions 采集与加密"]
    V --> W["完整加密档案 + 轻量站点档案与素材"]
    R --> D["GitHub Pages 源站"]
    S --> D
    T --> D
    W --> D
    D --> C["Cloudflare Pages 反向代理"]
    C --> U["浏览器本地解锁与合并"]
    D -->|备用入口| U
    D --> H["健康检查与有界恢复"]
```

| 平台 | 正式数据来源 | 持久档案 |
| --- | --- | --- |
| Xbox | 微软官方只读 API | `playlog-live` Release A/B 快照及独立检查点 |
| Nintendo | 非公开 Play Activity API | `data/nintendo-live` |
| PlayStation | 非公开 PSN API | `data/playstation-live` |
| Steam | Steam Web API 双账号 | 完整加密档案 `data/steam-lab-web`；轻量加密站点档案与内容寻址素材 `data/steam-web` |

北京时间每小时 **:17** 独立采集三平台，正常轮次合并一次数据发布；Xbox 另有 **23:42 / 00:02** 日界采样。Cloudflare 每小时 **:37** 独立派发健康检查，GitHub **:47** 提供尽力而为的备用定时检查；相关工作流结束时也检查。手动、授权和故障恢复任务独立处理。

采集成功后才更新对应档案；发布失败优先补发，不重新采集。三平台相互隔离，失败不覆盖上一份有效历史。日常同步复用已验证前端包，代码更新才重新构建。

## 缓存与安全

- 游戏档案使用 AES-GCM 加密，浏览器本地解锁；三平台分别保存加密 IndexedDB 缓存，以轻量版本标记检查更新。
- 方图、高清图、成就图及辅助平台素材采用独立的持久化图片缓存；优先补齐新增游戏及损坏素材，保留旧有效图。
- Steam 站点只下载轻量加密档案；封面、横幅与成就图外置为内容寻址 WebP／PNG 等静态文件，放在 `assets/steam-media/`，复用 Cloudflare 对不可变 `assets/` 的缓存。完整采集档案不进入网站部署包。
- 卡带成品采用会话内存及加密持久化缓存，详情内按需预热 3D 检视。Mythic 保留高清每日轮换与同游戏素材回退。
- 平台授权、站点解锁及 Worker 独立密钥用途不同。不得提交令牌、密码、私人明文档案或解密日志。

Nintendo / PSN 的非公开接口可能变更，授权过期可通过相应流程重新连接；不保证永久免维护。Xbox 采样时长是估计而非官方逐分钟轨迹。

## 本地开发

需要 Node.js 22.13+。

```sh
npm ci
npm test
npm run build
npm run dev
```

开发环境访问 `?demo=1` 可浏览示例档案，不进入生产构建。使用模拟数据开发和测试，不在本地运行真实账号同步。

PR 必须通过单测、构建及桌面／移动／辅助浏览器回归后再合并。正式发布需核对应用版本、三个平台的密文及版本标记。修改仓库中的 Worker 源码不会自动更新 Cloudflare 正式 Worker。

## 代码与维护文档

| 路径 | 职责 |
| --- | --- |
| `src/` | 页面、组件、导航、档案解锁、缓存和派生指标 |
| `src/styles/` | 按既有级联顺序拆分的样式 |
| `src/cartridge/` | 卡带绘制、陈列架、3D 检视与缓存 |
| `src/steam.ts`、`src/components/steam-cover-manager.tsx` | Steam 档案校验、账号合并、成就归属、TOP5 封面选择 |
| `scripts/` | Xbox 采集、素材、快照发布、健康检查及测试工具 |
| `tools/` | Nintendo、PlayStation、Steam 采集与素材处理 |
| `cloudflare-sync/` | 调度、辅助平台授权与卡带偏好服务 |
| `.github/workflows/` | CI、同步、发布及监控 |
| `tests/` | 单元与专项回归测试 |

- [维护交接与统计口径](docs/HANDOFF.md)
- [无人值守运维、故障处理与回退](docs/OPERATIONS.md)
- [Cloudflare 调度与密钥配置](docs/CLOUDFLARE_CRON_SETUP.md)
- [Xbox 授权配置](MICROSOFT_SETUP.md)
- [Nintendo 数据接入](docs/NINTENDO_PRODUCTION.md) · [卡带陈列与目录](docs/NINTENDO_CARTRIDGES.md)
- [PlayStation 数据接入](docs/PSN_DEVELOPMENT.md)

历史方案、实验和逐次更新记录请查阅 Git 历史及专题文档。游戏图片与商标归各权利人所有。
