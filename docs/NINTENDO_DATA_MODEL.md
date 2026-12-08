# Nintendo Switch unified library data model

## Scope

This model is an isolated experiment on the Nintendo probe branch. It does not connect to the production Xbox vault, sync workflow, database, or deployed site. Nintendo Switch and Switch 2 are one product platform named Nintendo Switch. Device model codes are retained only transiently to distinguish source snapshots while deduplicating; they are not exposed as separate platforms in the product model.

## Data layers

1. Source rows: the raw Play Activity title records and recent daily records returned by Nintendo.
2. Title identity: a Nintendo Title ID is the default stable identity. A curated identity map may explicitly join multiple Title IDs when they are known to represent one game.
3. Unified game: one Nintendo Switch game record per resolved identity. The product layer never displays HAC or BEE as separate platforms.

## Cumulative playtime rules

- Same Title ID and same source-system code: treat rows as duplicate cumulative snapshots, not additive sessions. Deduplicate and retain the maximum reported cumulative minutes and days; combine first/last dates conservatively.
- Same Title ID across different source-system codes: treat them as separate per-system totals and sum their minutes. The result is one Nintendo Switch game record. If Nintendo has already migrated/combined a game's history and returns only one BEE or HAC row, that row is used once; no missing counterpart is inferred or added.
- Different Title IDs: never merge automatically based only on equal or similar names. Such rows are surfaced as candidates. A reviewed identity-map entry must explicitly list the Title IDs and choose playtimeAggregation = sum or max.
- For multiple Title IDs joined by a curated mapping, sum is used only when the counters represent independent playtime. Max is used when counters overlap or represent the same cumulative total. The mapping must state the policy.
- First played is the earliest valid source date; last played and last updated are the latest valid source dates.
- Total played days use the maximum source value because days may overlap between systems and cannot safely be summed without a complete union of dates.
- Missing minutes remain unknown (null) rather than being converted to a fabricated zero.

## Daily activity rules

- Daily source rows are deduplicated by date + Title ID + source-system code; duplicate cumulative values for the same source key use the maximum, not a sum.
- Distinct system rows for the same Title ID and date are summed.
- Explicit identity mappings apply the same sum/max policy across different Title IDs for each date.
- Only dates actually present in recentPlayHistories with a dailyPlayHistories array are considered covered. Missing dates are unknown, not zero. The API's recent daily window is not a complete lifetime ledger.
- No synthetic daily records are created to fill gaps.

## Privacy and hidden games

The model does not inspect hiddenTitleList contents and does not add hidden titles to the visible library. The probe may report only the hidden-title count. No Nintendo credential or game record is persisted by this experiment.

## Current real-account evidence

The supplied account report contains 41 title entries, 41 unique Title IDs, 82,052 lifetime minutes (1,367.5 hours), and four daily dates from 2026-12-02 to 2026-12-05 with 466 recorded minutes. The user confirmed The Legend of Zelda: Breath of the Wild and Tears of the Kingdom were played on both Switch and Switch 2, but the Nintendo Store App shows each only under Switch 2. Tears of the Kingdom's app dates match the API (2023-05-11 and 2026-02-13), and the API's 198.2 hours is consistent with the app's 195+ display. This supports treating the returned BEE row as the migrated/combined record for those titles; it does not justify adding a synthetic HAC row.

## Deliberate limitations

- No automatic fuzzy title-name merge.
- No platform-model selector in the product model.
- No lifetime daily history is inferred from the recent daily endpoint.
- No automated token refresh or scheduled Nintendo polling is included.
- No changes to the Xbox production data model or site are included.
