# Nintendo 独立同步

- 生产 Xbox 同步与 Pages 不依赖 Nintendo 工作流；目前不接入正式 UI。
- GitHub Actions 每小时 UTC :37 尝试同步（GitHub cron 为尽力调度，不保证准点）。
- NINTENDO_SESSION_TOKEN 是独立的 GitHub Actions Secret。每轮用它换取短期 token；不把 token 写入源码、日志或数据快照。
- 首次授权在自己的可信终端执行 `node tools/nintendo-authorize.mjs`（Node 22、已登录且有 Secrets 写权限的 gh CLI）。Nintendo 登录只在官方域名进行。回调只粘贴到该终端；脚本验证两次读取后通过 stdin 写入 Secret，并尝试触发首次同步。
- Nintendo 接口未公开文档化；真实长期 session token 续期寿命、GitHub runner 网络可达性、定时触发均需真实账号验证。若 session token 失效，重新运行授权脚本；不绕过账号限制。
- 加密快照只写入 data/nintendo-live 分支的 nintendo-vault.json，使用现有 APP_PASSWORD 的 AES-GCM 加密格式；支持 NEW_APP_PASSWORD 轮换期间解密旧档。Xbox 密码轮换后须确认 Nintendo 档案已轮换。
- 每轮恢复旧档、刷新数据、合并日记录、加密并回读验证，再以非强制 git push 提交独立分支。错误不覆盖最后成功的快照，不触发 Xbox 同步和 Pages 发布。
- 2026-11-01 起保存接口实际返回的日期；滚动窗口消失的日期仍保留，同日重复快照覆盖而非累加。未返回的日期不补零。当前账号只验证过每个 Title ID 一条记录，因此若未来返回同一 ID 的多机型行，暂停该轮而不猜测重复计时。
- 正式接入须先确认首次和后续独立同步真实成功，核对库存及日记录，再接入正式游戏库与热力图。
