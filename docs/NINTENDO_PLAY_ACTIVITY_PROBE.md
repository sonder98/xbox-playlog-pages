# Nintendo Play Activity 一次性验证

本目录中的脚本仅用于验证 Nintendo Store / My Nintendo App 的 Play Activity 数据是否能由当前账号读取。它不是正式集成，也不会触碰 Xbox 的正式同步链路。

## 重要说明

- Nintendo 没有公开的第三方 Play Activity 开发 API；本实验使用的是社区逆向分析的未公开接口。
- Nintendo 美国区 Terms of Use 限制未经书面许可开发与其服务交互的第三方应用，也限制使用未提供的自动化接口。请先自行评估条款风险；本实验不代表 Nintendo 授权或认可。
- 脚本只进行一次只读查询，不做定时轮询，不读取或修改主机，不调用 Parental Controls API。
- 登录通过 Nintendo Account 网页流程完成，脚本使用 PKCE；不会要求你向 ChatGPT 提供 Nintendo 密码。
- session token 只保存在脚本进程内存中，不写入文件、环境变量、GitHub Secrets、Git 历史或日志。进程结束后即丢弃。
- 回调链接包含一次性授权码，绝对不要粘贴到聊天、Issue 或公开终端记录中。
- 只把脚本最后输出的汇总报告（可删掉游戏名称）发回，以便判断真实数据覆盖情况。

## 运行方式

需要 Node.js 22 或更高版本。不需要安装依赖。

在仓库根目录执行：

```bash
git fetch origin
git checkout experiment/nintendo-play-activity-probe
node tools/nintendo-play-activity-probe.mjs
```

按脚本提示操作：

1. 在浏览器打开脚本生成的 Nintendo 登录地址。
2. 登录与你的 Switch / Switch 2 关联的 Nintendo Account。
3. 在登录完成后的 **Select this person** 按钮上右键，复制链接地址（不要点击按钮）。
4. 将复制的 `npf...://auth#...` 链接粘贴回本机终端。
5. 等待只读查询结束，检查终端输出的汇总报告。

如果登录流程提示账号未关联主机，先确认 Nintendo Store App 登录的是与 Switch 绑定的同一个 Nintendo Account。

## 我们要核对的结果

- 游戏条目数、去重后的 Title ID 数量。
- Switch 与 Switch 2 平台分布。
- 累计时长、最早首次游玩日期、最近游玩日期。
- 每日记录覆盖的天数、起止日期、游戏条目数。
- 游戏名称、Title ID、时间、时长、封面 URL 等字段缺失情况。
- 最近游玩游戏样本，用来判断返回的游戏名称和平台信息是否正常。

Nintendo 官方说明：Store App 的 Play Activity 从 Nintendo Account 与主机关联之日开始展示；数据可能延迟最多一天，并依赖主机处于联网睡眠状态。它不保证与主机界面实时一致。

## 当前边界

- 本脚本不会保存 session token，因此每次重新验证都需要重新登录。
- 本脚本不会生成或发布网站数据，也不会修改现有加密快照。
- 本实验分支不合并到 main；不会触发正式 Xbox 同步或 Pages 部署。
- 真实账号验证需要在你的本机执行，ChatGPT 无法代替你完成 Nintendo 网页授权，也不应接收回调链接或令牌。
