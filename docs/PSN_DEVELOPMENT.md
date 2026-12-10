# PlayStation isolated data pipeline

## Production isolation

This stage develops the PSN data pipeline without adding PlayStation games to the production application.

- The existing Xbox and Nintendo snapshots are not read or written.
- The existing application library, platform filters, heatmaps, detail dialogs, achievement UI, Mythic/Apex presentation and service-worker shell are unchanged.
- The PSN validation card remains as-is; this work does not redesign it.
- The PlayStation workflow is manual-dispatch only. It has no schedule and never invokes the Pages deployment workflow.
- Encrypted PSN data and cached PS artwork are written only to the separate data/playstation-live branch.

## Authorization

The existing Cloudflare Worker keeps the PSN refresh token encrypted in the existing platform KV namespace. GitHub Actions requests an OIDC token with audience playlog-psn-sync; the Worker accepts only this repository, refs/heads/main, and the exact PlayStation sync workflow. It refreshes the PSN token, rotates the encrypted refresh token if Sony returns a replacement, and returns a short-lived access token to the runner.

The access token is masked in Actions logs and is not stored in KV, Git, artifacts, Pages, or the encrypted game snapshot. NPSSO is never used by the sync workflow.

The Worker source change in this branch is not deployed automatically. The internal token endpoint must be deployed before the manual workflow can run.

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

After the Worker source has been deployed and the PR merged, run Actions > Sync PlayStation records manually. The workflow updates only data/playstation-live. It does not publish Pages or expose the PS library in the live app.

## Production V1

The display layer decrypts the independent PlayStation envelope after archive unlock. Pages stages the encrypted checkpoint and content-addressed art without changing Xbox or Nintendo snapshots. PS4/PS5 playtime merges by Sony concept; separate trophy catalogues are never summed. The display chooses a verified completed base catalogue first, then full completion and progress. Unknown group membership is not treated as Platinum or Full. The first release remains manual sync; lifetime playtime is not reconstructed into daily sessions.
