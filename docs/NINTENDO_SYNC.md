# Nintendo 独立同步与移动端授权

- Nintendo 与 Xbox 的采集、授权和数据分支独立；前端合并展示。
- 复用已上线的 Cloudflare 每小时 :17 派发 Xbox 工作流；Xbox 工作流的独立 dispatch_nintendo job 同时派发 Nintendo 工作流，无需增加 Cron。跨天采样及手动 Xbox 同步不重复派发 Nintendo。
- 正式数据快照仍写入独立的 `data/nintendo-live` 分支 `nintendo-vault.json`，使用现有 `APP_PASSWORD` AES-GCM 加密格式；不把 Session Token 写入游戏数据快照。
- **移动端重新授权：** 用户在 Playlog 管理中心点击「重新连接账号」，打开 Nintendo 官方登录页；登录后长按红色 `Select this person` 按钮，选择「复制链接」，返回 Playlog 点击「从剪贴板粘贴并完成授权」。若浏览器不允许剪贴板读取，可在备用文本框长按粘贴并提交。无需 Codespace、终端、命令行或 GitHub Secrets 操作。
- Cloudflare Worker `cloudflare-sync/scheduler.mjs` 提供 `POST /api/nintendo/auth/start`、`POST /api/nintendo/auth/complete`、`GET /api/nintendo/auth/status`。Worker 使用 KV binding `NINTENDO_AUTH` 暂存 10 分钟 PKCE verifier，并保存加密后的 Session Token；密钥由现有 `GITHUB_ACTIONS_TOKEN` 经 HKDF 派生。不要记录授权回调、Session Token 或 OIDC Token。
- Worker 在保存新凭证前，会使用它换取短期 Token 并连续读取两次 Play Activity，确认接口可用且游戏清单非空；验证失败时不会覆盖原有凭证。成功后自动派发 `nintendo-sync.yml`。
- GitHub Actions 使用 OIDC（audience `playlog-nintendo-sync`）向 Worker 取回 Session Token。Worker 只接受仓库 `sonder98/xbox-playlog-pages`、`refs/heads/main` 上的 `nintendo-sync.yml` 工作流身份。Session Token 只在该 Job 的内存/环境中用于本轮同步，日志中通过 GitHub mask 保护。
- 迁移期间仍兼容旧 GitHub Secret `NINTENDO_SESSION_TOKEN`，优先使用它。确认新 Worker 链路至少成功完成一次同步后，才可手动删除旧 Secret；未完成迁移前不要删除。
- Cloudflare Worker 当前已承担 Cron 调度。仓库合并不会自动更新 Cloudflare 已部署代码；需在现有 Worker 部署最新版 `cloudflare-sync/scheduler.mjs`，并新增 KV namespace binding `NINTENDO_AUTH`。保留原 `GITHUB_ACTIONS_TOKEN` Secret 与三条 Cron，不需要新增 Cron。
- GitHub Repository Variable `NINTENDO_AUTH_WORKER_URL` 设置为 Worker 的完整 HTTPS origin（例如 `https://xbox-playlog-scheduler.<account-subdomain>.workers.dev`，不要带末尾路径）。同一变量供 Pages 构建前端授权地址、Nintendo Actions OIDC 请求使用；该地址不是秘密。
- `GITHUB_ACTIONS_TOKEN` 必须继续具有该仓库 Actions: read/write 权限，以便 Worker 派发 Xbox/Nintendo 工作流。Worker OIDC 验证使用 GitHub 公钥，不需额外的 GitHub Token。
- Worker KV 数据由 Cloudflare 加密静态存储；Session Token 还会使用 HKDF 派生 AES-GCM 密钥进行应用层加密。轮换 Worker 的 `GITHUB_ACTIONS_TOKEN` 后，旧密文将无法解密，因此轮换前先完成 Nintendo 重新授权或备份迁移。
- Nintendo API 未公开文档化；真实长期 Session Token 寿命和调度可靠性仍需持续观察。授权失效时重新在手机端登录即可，不绕过账号限制。
- 每轮同步恢复旧档、刷新数据、合并日记录、加密并回读验证，再以非强制 git push 提交独立分支。错误不覆盖最后成功的快照，不触发 Xbox 同步和 Pages 发布。
- 2026-11-01 起保存接口实际返回的日期；滚动窗口消失的日期仍保留，同日重复快照覆盖而非累加。未返回的日期不补零。当前账号只验证过每个 Title ID 一条记录，因此若未来返回同一 ID 的多机型行，暂停该轮而不猜测重复计时。
