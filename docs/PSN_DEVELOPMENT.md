# PlayStation isolated data pipeline

## Production isolation

Current production behavior (2026-12-11): PlayStation is integrated into the shared UI, while collection and encrypted storage remain independent. The original validation-only phase has ended.

- The existing Xbox and Nintendo snapshots are not read or written.
- The shared library, platform filters, overview, details, trophy UI and collection wall support PlayStation. Daily PSN playtime has not been integrated into the heatmap.
- The Manage card supports account validation and manual sync.
- The PlayStation workflow is dispatch-only (no native cron). The existing hourly Xbox workflow dispatches it in an independent best-effort job for regular Cloudflare ticks, excluding manual/recovery runs and day-boundary samples. A successful PSN collection dispatches a data-only Pages publication.
- Encrypted PSN data and cached PS artwork are written only to the separate data/playstation-live branch.

## Authorization

The existing Cloudflare Worker keeps the PSN refresh token encrypted in the existing platform KV namespace. GitHub Actions requests an OIDC token with audience playlog-psn-sync; the Worker accepts only this repository, refs/heads/main, and the exact PlayStation sync workflow. It refreshes the PSN token, rotates the encrypted refresh token if Sony returns a replacement, and returns a short-lived access token to the runner.

The access token is masked in Actions logs and is not stored in KV, Git, artifacts, Pages, or the encrypted game snapshot. NPSSO is never used by the sync workflow.

Worker source changes are not automatically deployed by GitHub. The protected PSN token endpoint was already proven by the first successful real-account sync on 2026-12-10. Hourly dispatch uses the GitHub bridge and does not require a Worker change. If the token endpoint later fails, inspect authorization without overwriting the last valid checkpoint.

## Data model

- PS4 and PS5 are retained as platform variants within one PlayStation game record.
- Exact Sony concept IDs group different Title IDs for the same game; games without a concept ID remain keyed by Title ID.
- Distinct Title IDs within a concept retain their individual cumulative playtime and are summed. Duplicate rows for the same Title ID are deduplicated by the maximum cumulative value.
- First-played and last-played timestamps are retained per variant and game.
- Trophy-title catalogues are retained separately. Exact Title ID links are collected from Sony's title-to-trophy mapping endpoint; no name-based fuzzy matching is used. Full trophy definitions are joined to the authenticated account's earned-state response by group ID and trophy ID, preserving names, descriptions, icons, rarity, hidden state and unlock timestamps. Trophy groups retain their source IDs and names; the default group is marked base, other groups additional, without guessing a final DLC classification.
- Trophy definitions, hidden state, earned state and earned timestamps are stored. Incomplete detail fetches retain the previous successful detail set.
- Lifetime cumulative playtime snapshots are stored per Title ID and Beijing calendar day. This stage does not invent historical daily playtime from lifetime totals.

## Artwork acquisition

The played-game endpoint includes concept media. The artwork resolver uses role/type metadata rather than relying only on the small game icon:

1. Square: MASTER, then GAMEHUB_TILE, EDITION_KEY_ART or FOUR_BY_THREE_BANNER, then the game icon as a final fallback.
2. Portrait: PORTRAIT_BANNER, then EDITION_KEY_ART or MASTER.
3. Landscape: GAMEHUB_COVER_ART, then BACKGROUND, BACKGROUND_LAYER_ART, SIXTEEN_BY_NINE_BANNER or FOUR_BY_THREE_BANNER.

The resolver also retains the original Sony image URL and role for every cached variant. Only HTTPS images from known PlayStation image hosts are downloaded. Assets are converted to content-addressed WebP files in playstation-media/; square, portrait and landscape files are cached independently. Existing valid artwork survives failed refreshes, missing images are retried daily, and a normal artwork recheck is due weekly.

The artwork report records square, portrait and landscape coverage separately. A game icon is only a fallback, not treated as proof that full cover artwork was obtained.

## Manual operation

Run Actions > Sync PlayStation records manually, or use the PlayStation Manage card. The workflow updates only data/playstation-live and dispatches Pages after a successful encrypted checkpoint. The browser decrypts the PS library after archive unlock. Regular Cloudflare hourly ticks also dispatch this workflow via sync.yml. Verify the first automatic run, its independent checkpoint and the subsequent Pages checksum; dispatch success alone is not collection success.

## Production V1

The display layer decrypts the independent PlayStation envelope after archive unlock. Pages stages the encrypted checkpoint and content-addressed art without changing Xbox or Nintendo snapshots. PS4/PS5 playtime merges by Sony concept; separate trophy catalogues are never summed. The display chooses a verified completed base catalogue first, then full completion and progress. Unknown group membership is not treated as Platinum or Full. Manual sync remains available alongside the hourly bridge. Lifetime playtime is not reconstructed into daily sessions. The PSN API is undocumented and currently reads trophy detail each sync; monitor rate limits, credential renewal and scan duration before expanding the cadence or catalogue scope.

## Management and sync history

The Manage card uses the published PSN archive's fetchedAt and merged game count, not the authorization probe's timestamp or raw Title ID count. The common history shows the latest 30 successful entries per platform. New PSN checkpoints store the dispatch mechanism; two confirmed legacy runs (#48518500154 manual and #48712401011 hourly) are matched by actual collection time windows on read, and unmatched legacy records stay unknown. The cloud-check action refreshes all three independent encrypted archives without starting collection or changing authorization.
