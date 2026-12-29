# GameTime 开发与维护交接

更新：2026-12-23。以最新 main、实际源码、GitHub Actions 及正式站校验为准。本文件替代早期 Xbox 单平台交接；历史细节可从 Git 历史与各专题文档查阅。

## 项目

- 仓库：https://github.com/sonder98/xbox-playlog-pages
- [Cloudflare 正式入口](https://gametime-sonder98.pages.dev/xbox-playlog-pages/) · [GitHub Pages 源站及备用入口](https://sonder98.github.io/xbox-playlog-pages/)
- React 19 / TypeScript / Vite 8 / Node 22 / 原生 CSS / PWA / GitHub Pages。
- 概览、游戏库、成就、管理四个 Tab；共享平台筛选、游戏详情、展示管理、Mythic/PlayStation 收藏纪念墙、深浅色与移动端手势。不要擅自改动统计口径或历史数据。

## 开发与发布约定

用户只需说明功能需求。开发者默认维护两个入口，按[双站发布与验收](OPERATIONS.md#双站发布与验收)完成上线检查。普通功能、样式和修复共用一次前端发布。涉及网站部署时，持续跟进到部署成功且两个入口通过验收，再向用户报告完成。

- 保留 `/xbox-playlog-pages/` 基础路径。站内资源和导航使用应用基础路径，避免硬编码源站域名。
- 新增接口时核对两个来源的跨域权限、授权回调及代理路径。修改 Cloudflare 代码后单独发布对应服务。
- 两个域名的 localStorage、IndexedDB 和 PWA 缓存彼此独立。新增需要跨站保留的设置时，明确云端存储、旧值迁移与冲突处理，并测试新入口首次打开时不会清空旧设置。

## 正式数据与调度

| 平台 | 采集与授权 | 持久档案 | 调度 |
| --- | --- | --- | --- |
| Xbox | Microsoft 官方只读接口；加密私有 Actions 授权缓存 | Release playlog-live 的 A/B 加密快照、独立 Actions checkpoint 和 Pages 备份 | Cloudflare 每小时 :17，以及北京时间 23:42、00:02 |
| Nintendo | 非公开 Play Activity API；Worker 加密 KV 与 OIDC | data/nintendo-live | 每小时 Xbox 独立桥接、手动；相关代码推送 |
| PlayStation | 非公开 PSN API；Worker 加密 KV、OIDC、账号摘要保护 | data/playstation-live | 每小时 Xbox 独立桥接及手动；不新增 native cron，不派发日界采样或 Xbox 手动/恢复任务 |
| Steam | Steam Web API 两账号；独立 API Key 与 SteamID64 | `data/steam-web` 加密档案及内容寻址 `assets/steam-media`；旧 `data/steam-lab-web` 保留为迁移备份 | Cloudflare :17 经 `sync.yml` 派发 `steam-sync.yml` 与手动；采集后独立发布 Pages data-only 并等待验收 |

三条链路独立授权、采集、存储；Pages 统一发布，浏览器解锁后合并。同步失败不得覆盖上一份有效档案。Xbox 同步与 Pages 共用 playlog-live-publish 并发组（queue: max）；Nintendo 和 PSN 各有独立并发组，不阻塞 Xbox 采集。Cloudflare 代码提交不等于 Worker 上线；本次 PSN 小时桥接不要求修改线上 Worker。

## 发布与故障定位

- .github/workflows/ci.yml：PR 单测、构建和 desktop/mobile/aux 浏览器回归。
- .github/workflows/pages.yml：代码发布构建、保存已验证 frontend shell；常规数据发布复用 shell，覆盖最新加密数据及素材。发布后验证 Xbox status 与实际 vault SHA-256、应用版本（完整构建）、Nintendo/PSN 密文。Xbox 线上回读使用禁缓存请求与最多 24 次尝试，不能跳过校验；日志仅输出密文摘要和时间。
- scripts/live-assets.mjs：恢复最新有效 Release/A-B 槽位和独立检查点；不使用 Git 初始化密文作为正式回退。
- scripts/recover-sync.mjs / sync-health.yml：Xbox 快照和日界健康监测、有界补采/补发；另由 scripts/independent-platform-health.mjs 逐个校验 Nintendo/PSN 数据分支的 Git blob 与线上密文，不解密。三个平台单独告警。
- 采集成功但线上旧：先查对应独立档案或 Release 是否更新，再查 Pages 构建、上传、部署、实际密文回读。Nintendo 触发的 Pages 曾出现 Xbox 回读校验失败；已确认没有并行 Pages 执行，尚未证明 CDN 缓存为唯一原因。

### Steam 平台

Steam 以 AppID 合并两个账号的游戏记录；游戏库与详情统一展示合并数据，不提供账号筛选或时长拆分。成就定义、个人解锁状态必须完整且一致才标记为已知；本体与 DLC 仅在 Steam 社区成就组提供明确归属时分组，不能推断。若两个账号都解锁同一成就，详情同一解锁行并列显示日期。

- 采集：`.github/workflows/steam-sync.yml`，由 Cloudflare :17 经 `sync.yml` 派发，两个账号独立凭据；支持手动运行。普通同步保留现有 SteamGridDB TOP5 和官方素材。每月 UTC 1 日 00:17 刷新官方方图／横幅与 TOP5；手动 `workflow_dispatch` 可勾选 `refresh_artwork`。
- 完整工作档案：每次采集从 `data/steam-web` 加密档案及经过 SHA-256 校验的图片恢复。旧 `data/steam-lab-web/steam-archive.json` 保留迁移备份，不再每小时推送大型单文件。
- 正式站点：`data/steam-web/steam-vault.json` 是同一档案经图片外置后的轻量加密版本；静态图片按内容 SHA-256 命名，位于 `assets/steam-media/`。`.github/workflows/pages.yml` 将其复制到正式站点并生成 `steam-status.json`，分别核对 GitHub Pages 与 Cloudflare 两个入口。
- 前端：`src/steam.ts` 校验档案、合并账号、映射成就和图片；`src/vault.ts` 通过独立辅助档案缓存按需加载。Steam 图片路径复用现有 `assets/` 缓存策略。Steam TOP5 封面选择按 AppID 存入 `src/steam-cover-preferences.ts` 的本机 AES-GCM 加密缓存，并复用 `playlog-cartridge-preferences` Worker 与 `CARTRIDGE_PREFS` KV 进行跨设备同步；Worker 使用既有档案 owner proof 校验身份、按用户/AppID 派生独立存储键并加密值；`cloudflare-sync/pages-mirror.mjs` 同步放行 Steam 封面读写路径，确保 `gametime-sonder98.pages.dev` 入口也能转发。`src/use-steam-cover-preferences.ts` 在打开档案、页面重新获得焦点/联网及每 60 秒读取云端；选择和恢复推荐均写入云端，`gridId: null` 作为重置墓碑，按更新时间合并。旧 `steam-cover-overrides-v1` 会在首次云端同步成功后迁移并清理。KV 是最终一致存储，跨地域读取可能短暂落后；本机加密缓存先行显示，后续刷新自动收敛。隐藏游戏名单继续使用原有加密偏好接口。
- 成就完整度未知时显示 `—`，不伪造 `0/0`；未验证本体／DLC 归属时不展示分组。Steam Perfect Game 徽章只在完整成就均解锁时出现。原图为 `src/assets/steam-perfect-game-v2.webp`（960×394 透明 WebP），`SteamPerfectBadge` 独立裁切、排布圆形奖章、缎带及可选左右枝叶。仅游戏库封面和详情头图使用橄榄枝：圆章下缘与封面底边相切，双燕尾垂到边框外，枝叶从圆章下缘与缎带上端的交界处向外展开。详情胶囊、星盘、纪念卡及纪念墙仅显示圆章与双燕尾，纪念卡保持现有圆章尺寸、肖像和文案位置。Xbox／PS 标识及其样式不改。

## 统计与源码

- Xbox：Mythic 为已验证本体全成就（完整全成就可证明完成）；Full 为全部成就，Apex 视觉仅用于已验证 DLC 游戏全完成。禁止凭数量猜分组。澳区英文游戏名/封面，成就优先简体中文。
- Nintendo：Switch 与 Switch 2 合并，仅时长；保留真实首次、末次游玩与自然月日历。不得从累计时间虚构历史日期。
- PSN：PS4/PS5 按 Sony Concept ID 合并时长，各 Title ID 去重；独立奖杯目录不相加，展示最佳已验证目录；未验证分组不得当作白金或 Full。累计时长记录不能反推完整每日游玩；PSN 日历尚未接入。
- Xbox 每日时长从 2026-11-01 起采样，使用 Asia/Shanghai；跨天差值按约定归上次采样日。2026-11-07 起 Xbox 热力图时长 70%、成就 30%，Nintendo-only 日按真实时长。不得将采样估计描述为官方逐分钟记录。
- 入口：src/dashboard.tsx、src/vault.ts、src/style.css、src/navigation.ts；平台数据：src/nintendo.ts、src/playstation.ts、src/platform-overview.ts；完成度：src/completion.ts；Xbox 账本：src/playtime-ledger.ts。
- 采集入口：scripts/microsoft-sync.ts、tools/nintendo-sync.mjs、tools/playstation-sync.mjs；详细专题：[Nintendo](NINTENDO_PRODUCTION.md)、[PSN](PSN_DEVELOPMENT.md)、[Worker](CLOUDFLARE_CRON_SETUP.md)。

## 安全与回退

不打印、下载、粘贴或公开真实授权、令牌、账号标识、私有游戏明文、密码或解密快照。APP_PASSWORD 与 MICROSOFT_STATE_KEY 用途不同；不要随意轮换。Worker Secret 轮换会影响加密凭据。不要强推 main，不回退 data/nintendo-live、data/playstation-live 或 Release 历史来回退前端。禁止用真实账号数据作 CI fixture。

## 开发验收

每次开始读取最新 main 与待改源码；保护其他并行工作及现有数据。npm ci、npm test、npm run build；PR CI 全部通过再合并，正式 Pages 部署必须成功并校验同一版本及密文。涉及同步需检查对应平台实际任务，而非仅派发结果；不能实测真实设备或账号时明确披露。保持 PC/移动端、深浅模式、滑动回退、弹窗和数据隔离一致。

历史维护说明、实验与旧时序保存在本文件 Git 历史，不是现行部署指令。

### 管理页连接状态

三平台状态标签读取公开 Actions 最近任务（仅工作流、时间、结论与固定授权拒绝标记），结合实际已发布档案。管理页每两分钟检查任务，不请求平台令牌；点状态标签查看原因、任务链接、刷新。最新任务失败、档案超过135分钟或采集成功但发布未确认时显示同步异常；仅已知 PSN 刷新凭据到期、明确拒绝或缺失凭据显示授权失效，普通 400/429/5xx、OIDC 或网络异常不猜测授权过期。PSN 状态使用现有受保护 Worker 元数据，过期时保留重新粘贴入口与全部历史。旧任务没有明确分类时只显示同步异常。未修改线上 Worker；Sony 返回的泛化 HTTP 400 仍可能只能判定同步异常。

## Nintendo cartridge gallery
V6 layout 1 replaces only the Nintendo detail header. Manual five-kind preferences are separate from play activity, default unknown, keyed by stable Nintendo game ID. A dedicated Worker verifies the existing archive owner proof (code reads only the existing owner-proof digest) and stores encrypted records in a separate KV. Existing scheduler and credential writes are unchanged. Gallery preserves detail route depth, filters hidden games, caches nearby rasters, and uses official existing artwork without invented region codes. NSVault MIT notice retained; pinned models staged with Git blob integrity checks.

### 卡带浏览性能

完整卡带与倒影在 24 MiB 会话 LRU 基础上使用独立的加密 IndexedDB 成品缓存（最多 96 项，每项 1 MiB，7 天有效）；缓存命中键含版本、完整素材规格、尺寸与主题，修改材质/绘制算法须同步更新 `RASTER_VERSION`。首选素材失败时不持久化降级图；缓存读取超时或存储失败回退正常绘制，不影响原始档案。解锁后预备缓存密钥，锁定后换代；浏览器空闲时预解码两个通用 3D 模型，GPU 仅在详情中的检视或停稳预热时初始化，不在首页分配。浏览器回归输出 `CARTRIDGE_RASTER_BENCH` 与 `CARTRIDGE_MODEL_READY`，区分冷生成、重载持久化、会话内存命中；不将模拟环境耗时视作真实 iPhone 成绩。

### 核心浏览优化（第三批）

详情封面与预取共享候选顺序，空闲只预取最多三个首屏游戏的详情图，指针/焦点意图触发有界低优先级请求。游戏库过滤排序复用 memo。Mythic 完整背景仅对选中与相邻卡预热，预览队列仍使用小图。卡带陈列架停稳后尝试提前构建单个隐藏检视实例并编译实际材质；弱设备、节流网络、后台和拖拽期间跳过。普通首页仍不分配 GPU；详情关闭销毁实例，选中规格变更撤销预热，失败回退点击时正常初始化。性能日志标明 prepared/direct 路径。

### 无人值守：三平台监控与恢复

每小时 :37 及相关任务结束检查独立数据分支和 Pages 实际密文。采集失败且确认不是授权拒绝时仅补采受影响平台；采集已保存但发布不一致则仅补发 Pages（不重新访问平台）。每个 checkpoint、每种恢复最多两次、间隔至少30分钟；超过24小时仅告警，正常小时采集仍继续。等待正在运行的任务及发布缓冲期（10分钟），同一轮最多派发一次辅助平台补发。明确拒绝授权时不自动重试采集，管理页重新授权即可；诊断接口不可用则不猜测。网络/元数据不可验证时不派发、不关闭已有告警。告警使用仓库 Issue，只有确认恢复才关闭；不输出私有明文、令牌或账号。Xbox 日界和 A/B 保护不变。独立监控不读取 Worker 密钥，也不修改线上 Worker。

### 授权密钥隔离

Worker v2 凭据使用独立 `PLAYLOG_AUTH_ENCRYPTION_KEY` Secret，v1 兼容旧 GitHub Token 派生密钥。仅在原授权成功读取/刷新时迁移；不重新授权、不变更游戏档案密码，不轮换当前 GitHub Token。2026-12-12 已确认正式 Worker 与两平台长期凭据 v2 迁移及真实同步；未轮换 GitHub Token。详见 [Cloudflare 迁移说明](CLOUDFLARE_CRON_SETUP.md)。

### 小时同步合并发布

Cloudflare 定时入口及三个采集器保持独立。普通小时轮次由 Xbox workflow 的 `publish_hourly` 在 Xbox 完成后等待两辅助采集器结束（最多额外等待120秒），统一派发一次 data-only Pages。轮次由 run ID + attempt 关联，不将手动、跨日、授权或补采误并入。辅助采集器保存检查点后才决定委托发布；协调任务已结束、等待已结束或无法核实身份时，仍独立派发 Pages，宁可异常时多一次发布。单平台失败不阻止发布其余已保存档案；健康监控仍负责补发未发布检查点。正常每小时目标从3次降至1次，异常和手动不计入。部署后必须实查真实小时轮次，不能把模拟测试或理论67%当作线上成绩。

### 封面及视觉素材缓存

保留旧120项公共图片缓存作为只读迁移来源；SW v16 将不可变 WebP 按 Xbox 预览/方图（1024）、高清（640）、成就/头像（512）、Nintendo（512）、PS（384）隔离。命中直接返回原始字节，不在命中时重写磁盘；同一 Worker 生命周期内按最近使用淘汰，重启后按插入顺序退化；浏览器配额不足时回退正常网络，不清空其他类别。容量为上限非预下载目标，仍由真实浏览逐步填充。图片分辨率、编码参数、来源、Mythic 每日轮换和卡带材质均不变。新增/缺失图片优先于旧图定期刷新；PS 每个图片角色独立记录实际成功检查/尝试时间，失败24小时再试、成功7天更新，不再被小时同步刷新时钟。CI Chromium 真实 SW 夹具验证184张方图、150张成就图压力下重载零网络与离线可读；日志 ARTWORK_CACHE_BENCH，模拟40ms网络延迟，不是用户设备性能。

### 独立档案缓存与增量读取

Xbox 的 `latest` IndexedDB 键与加密格式保持原样。Nintendo/PS 使用同一数据库内独立 `aux:<platform>:<xuid>` 键，只保存解密认证并规范化成功的原始密文；旧 localStorage 作为只读迁移/回退来源保留，不再反复写入。Pages 由同一 staged 密文生成 SHA-256 `nintendo-status.json`/`playstation-status.json`，发布后同时核验 marker 与密文；SW 不缓存这些标记。缓存先显示、轻量标记相同跳过完整下载和重复解密；每15分钟直接验证，启动时超过70分钟的缓存直接验证，手动刷新直接验证；旧站、标记缺失/错误或不匹配直接读密文。较旧/损坏的云档案不覆盖正常缓存；锁定和账号变化隔离异步结果。自动定时器和恢复事件三平台共用，15秒防重复；手动仍独立强制刷新。保留封面 SW 缓存及所有视觉设计。CI `PLATFORM_CACHE_BENCH` 验证真实加密旧缓存迁移和零完整下载，夹具字节并非正式档案实测。

### 视觉素材完整性（第九批）

Xbox 每轮只读取本地 WebP 容器头及文件长度（不是完整像素解码或内容哈希），损坏文件按原采集流程修复；Nintendo/PS 文件名为内容 SHA-256 截断，校验字节与文件名并原子修复，已知损坏角色不等待常规重试冷却。Xbox 新来源下载失败时保留同一游戏先前已归档的对应方图/横图/海报及原来源信息，下次继续尝试目录更新；截图按源 URL 而不是旧索引找历史缓存，正常每日轮换顺序不变。Mythic 解码失败才回退同帧预览/原图及同游戏官方横版素材，不用方图拉伸背景；普通请求优先级和编码参数不变。日志 Artwork integrity 仅记录分类计数，不输出私人游戏名/ID/URL，区分下载失败、预算延后及非法来源；Nintendo 增加缺失与失败统计。500 方图、550 成就图压力回归不要求浏览器存储无限扩展。第三方卡带专属图本地归档需独立评估来源许可与规模，本批不擅自批量镜像第三方目录。

### 前端运行效率（第十批）

管理中心四平台设置、同步历史和手动同步弹窗集中为按需代码块；管理入口指针/焦点预取（不抢首屏网络），实验室按明确入口加载。游戏库、游戏详情、卡带、Mythic 正式浏览保持 eager 及已有预热。低频代码块失败由局部边界承接，不影响档案浏览；首次未访问的管理/实验室离线时可能需要网络。未打开展示管理不重复扫描管理列表；跨度计算由后续 library-view 统一管理，卡片与排序共享结果。SW v17 只保留页面 controllerchange 的单次刷新，不再同时由 Worker 导航；视觉图片缓存保持原有分桶及容量。CI 单元测试和脚本语法检查由 desktop 一次执行，三个浏览器套件及生产构建仍独立保留（aux 有不同 VITE 环境）；减少重复计算，非跳过回归。GPU 清理机制本轮只审查不改动，需专项性能测试后才能量化长时间浏览内存。

### 游戏库排序与可维护性（第十一批第一部分）

`library-view.ts` 集中筛选、排序和只读派生指标。按当前档案对象/账本生命周期创建 lookup，游戏卡片与排序共享跨度，首次游玩日期一次索引，Mythic/Apex 日期按游戏与类型惰性缓存；不持久化派生结果或修改原记录。卡片通过稳定 openGame 回调与 memo 避免重复渲染，原有封面、预取、动画保持。非游戏库路径不因排序计算跨度。排序结果、缺失值、日期口径、隐藏/平台规则保留。CI LIBRARY_SORT_BENCH 测 143款、6864成就、42天账本，真实页面点击至第二个 RAF（绘制机会代理）、普通 desktop 与4倍 CPU 降速移动端 Chromium；不是实际手机物理显示延迟。

### 维护收尾：源码职责与视觉级联

Dashboard 中移动导航显隐及档案刷新分别交给 `use-mobile-navigation-visibility.ts`、`use-archive-refresh.ts`；刷新频率、手动入口、移动手势和原有缓存协议不变。`src/style.css` 是有序样式入口，`src/styles/01–11` 按既有级联顺序拆分；本次不改任何声明，不随意重新排序或合并跨版本覆盖，原文件逐字重建校验通过。静态 CSS 测试读取有序源。Xbox 健康监控使用稳定 workflow 文件路径（动态 run-name 不可靠），超过24小时停止额外恢复尝试，仍保留正常采集。详见 [无人值守运维](OPERATIONS.md)。

游戏库顶栏与筛选：动态数量在标题旁；纪念卡入口移至头像左侧，使用三枚单色线稿；平台全选态保留品牌色标记，单选逻辑不变；进度筛选使用漏斗弹窗，复用原 filter 状态。搜索仍为点击展开、实时筛选，紧凑工具栏下方展开输入框以避免窄屏挤压。仅修改游戏库顶部，不修改游戏卡片组件。

Steam 手动同步与封面刷新使用既有 scheduler Worker 所有者校验接口；封面管理入口位于 Steam 同步卡内。`steam-history.ts` 维护最多 720 条真实完整采集检查点，健康状态包含 Steam 独立工作流。

概览平台总结：总数和统计口径不变；独立四色平台卡、时长占比和成就胶囊，移动端自适应。Xbox Mythic 原 PNG 由 Vite 内嵌进前端代码，保留原尺寸/透明像素/装饰；避免独立图片请求失败。时之笛（目录 g-98adc4ecc3a9d06b）已核实日版 NS2 卡号 LB-AA9JA-JPN-0，地区缓存缺失时仅该已验证日版允许现有官方游戏图兜底，不伪造区域封面或修改用户保存的版本。

游戏生涯星盘：复用 platformOverview 统计与原品牌/荣誉组件，单层卡、统一概览标题（星芒在标题后）、真实比例环和选中中心详情；默认无四角平台统计或英文副标。入视口一次进场，离屏暂停、reduced-motion 关闭动画。卡带选择仅依真实卡号，不依赖地区图缓存；新游戏触发目录刷新，正常24小时刷新和地区图重试保持原逻辑。

Metacritic 自动维护：Pages 从实际四平台加密检查点读取标题，服务端限时查询，按稳定 ID 加密发布至 data/metascore-live 和 metascore-vault.json，旧评分始终可用。新/缺失项目优先，未匹配每日重试，已有每周复查；Xbox 优先精确 PC 版；Nintendo/PS 必须对应平台，歧义不填。Steam 按官方 AppID 收集。第三方服务阻断时不绕过限制、不清空已知分数；仅输出汇总统计。时之笛 2026 Switch 2 版的 95 为有日期的二手来源快照（egg.network 2026-12），非实时官网读数，待官方来源可用后更新。

Steam 新增游戏/缺失素材按小时同步识别，单轮最多6款，每日重试缺失项；月度/手动仍支持完整刷新。候选以稳定 GridID 保留已有选择和原始字节，新增补齐至 TOP5，不重排已保存候选；素材失败不阻塞游戏记录发布。

首屏档案：Xbox 解锁后以账号作用域并行认证 Nintendo / PlayStation / Steam 的 IndexedDB 缓存（旧加密 localStorage 可迁移），同时读取本地显示偏好；Dashboard 首次渲染直接使用统一快照，不等待云端检查。缺失或损坏缓存不阻断启动，后续独立云端补齐；解锁、手动刷新和恢复仍沿用原有版本检查与加密档案策略。

Xbox 首次时长：`recoverInitialPlaytime` 在同账号保留的官方快照中核对新标题出现前的缺席、首次游玩日期、首个有效累计值和24小时采样窗；只补有时间及历史依据的首段时长，老游戏 null→数值仍建基线。补记归最早观察到的游玩日期（不编造跨日分钟拆分），按游戏ID记录一次性加密补记及首次有效快照ID；同步历史只在相应快照增加已补记分钟，后续采样沿用高水位防重复规则。上线采集日志仅汇总补记数和分钟，不输出具体游戏。

移动端管理中心：四个平台合并为单卡四行，平台名后只显示状态点（未知为中性色，真实异常在副标题提示）；三列操作固定对齐，Xbox/PS 无额外低频操作时保留透明占位，Xbox 已提交任务可恢复进度而不会重复提交。同步历史标题与检查更新合并，移动端补平台前缀，保留现有记录数量与数据保留机制。PC 布局及底部抽屉不变。
