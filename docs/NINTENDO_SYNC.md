# Nintendo 独立同步与移动端授权

- Nintendo 与 Xbox 的采集、授权和数据分支独立；前端合并展示。
- 复用已上线的 Cloudflare 每小时 :17 派发 Xbox 工作流；Xbox 工作流的独立 dispatch_nintendo job 同时派发 Nintendo 工作流，无需增加 Cron。跨天采样及手动 Xbox 同步不重复派发 Nintendo。
- 正式数据快照仍写入独立的 `data/nintendo-live` 分支 `nintendo-vault.json`，使用现有 `APP_PASSWORD` AES-GCM 加密格式；不把 Session Token 写入游戏数据快照。
- **移动端重新授权：** 在管理中心点击「重新连接账号」，iPhone 推荐复制登录地址至 Edge，在官方登录页长按红色「選擇此人」复制链接，回到 Playlog 一键粘贴或手动粘贴。登录会话保留 15 分钟并在页面重载后恢复；若页面丢失，可通过「已复制授权链接？继续授权」恢复有有效 state 的会话。无需 Codespace、终端、命令行或额外 GitHub 授权。
- Cloudflare Worker `cloudflare-sync/scheduler.mjs` 提供 `POST /api/nintendo/auth/start`、`POST /api/nintendo/auth/complete`、`GET /api/nintendo/auth/status`。Worker 使用 KV binding `NINTENDO_AUTH` 暂存 15 分钟 PKCE verifier，并保存加密后的 Session Token；密钥由现有 `GITHUB_ACTIONS_TOKEN` 经 HKDF 派生。不要记录授权回调、Session Token 或 OIDC Token。
- Worker 在保存新凭证前，会使用它换取短期 Token 并连续读取两次 Play Activity，确认接口可用且游戏清单非空；验证失败时不会覆盖原有凭证。成功后自动派发 `nintendo-sync.yml`。
- GitHub Actions 使用 OIDC（audience `playlog-nintendo-sync`）向 Worker 取回 Session Token。Worker 只接受仓库 `sonder98/xbox-playlog-pages`、`refs/heads/main` 上的 `nintendo-sync.yml` 工作流身份。Session Token 只在该 Job 的内存/环境中用于本轮同步，日志中通过 GitHub mask 保护。
- 迁移期间仍兼容旧 GitHub Secret `NINTENDO_SESSION_TOKEN`，优先使用它。确认新 Worker 链路至少成功完成一次同步后，才可手动删除旧 Secret；未完成迁移前不要删除。
- Cloudflare Worker 当前已承担 Cron 调度。仓库合并不会自动更新 Cloudflare 已部署代码；需在现有 Worker 部署最新版 `cloudflare-sync/scheduler.mjs`，并新增 KV namespace binding `NINTENDO_AUTH`。保留原 `GITHUB_ACTIONS_TOKEN` Secret 与三条 Cron，不需要新增 Cron。
- Worker 的公开 HTTPS origin `https://xbox-playlog-scheduler.sonder98-playlog-3d9eb5.workers.dev` 直接配置在 `.github/workflows/nintendo-sync.yml` 和 `.github/workflows/pages.yml`，不依赖 GitHub Repository Variable 或 Secret。
- `GITHUB_ACTIONS_TOKEN` 必须继续具有该仓库 Actions: read/write 权限，以便 Worker 派发 Xbox/Nintendo 工作流。Worker OIDC 验证使用 GitHub 公钥，不需额外的 GitHub Token。
- Worker KV 数据由 Cloudflare 加密静态存储；Session Token 还会使用 HKDF 派生 AES-GCM 密钥进行应用层加密。轮换 Worker 的 `GITHUB_ACTIONS_TOKEN` 后，旧密文将无法解密，因此轮换前先完成 Nintendo 重新授权或备份迁移。
- Nintendo API 未公开文档化；真实长期 Session Token 寿命和调度可靠性仍需持续观察。授权失效时重新在手机端登录即可，不绕过账号限制。
- 每轮同步恢复旧档、刷新数据、合并日记录、加密并回读验证，再以非强制 git push 提交独立分支。错误不覆盖最后成功的快照，不触发 Xbox 同步和 Pages 发布。
- 2026-11-01 起保存接口实际返回的日期；滚动窗口消失的日期仍保留，同日重复快照覆盖而非累加。未返回的日期不补零。当前账号只验证过每个 Title ID 一条记录，因此若未来返回同一 ID 的多机型行，暂停该轮而不猜测重复计时。

- 移动端写操作需要现有档案密码派生的独立身份凭证。Nintendo 同步工作流通过 OIDC 自动配置其 SHA-256 校验值，Worker 不存储档案密码；浏览器不保存授权回调或派生凭证。授权期间暂停自动刷新与版本重载，保留手动输入的 16px 字号以避免 iOS 聚焦缩放。
