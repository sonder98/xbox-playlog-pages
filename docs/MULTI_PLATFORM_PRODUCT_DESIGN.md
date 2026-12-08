# XBOX Playlog multi-platform product design

## Product direction

Use one unified game world (Direction A). A game is the user's game experience; Xbox and Nintendo Switch are data sources/platforms. The game library and overall activity experience are shared, while platform-specific capabilities remain visible only where they apply.

Nintendo Switch means both Switch and Switch 2. The interface must not expose a Switch-vs-Switch-2 device selector or separate game lists.

## Navigation and scope

Keep the existing four primary areas: Overview, Library, Achievements, and Manage. Do not add a new Nintendo top-level tab.

- Overview becomes cross-platform for total game count, total playtime, and recent games.
- Library becomes a unified list with platform filters: All, Xbox, Nintendo Switch.
- Achievements remains Xbox-specific. Mythic, Apex, rare achievements, and achievement-gap rankings remain Xbox-only.
- Manage gets a Nintendo connection/sync status section only in a later integration phase. It is not part of this design-only experiment.

## Overview

Cross-platform:
- Total game count includes visible Xbox and Nintendo Switch games.
- Total playtime includes both platforms where lifetime totals are available.
- Recent games combines both sources and sorts by lastPlayedAt.
- Recent playtime summary may show platform-neutral totals, with a subtle platform label on each game row.

Xbox-only:
- Mythic/Apex counts and showcase.
- Rare achievement ranking.
- Longest adjacent achievement gap ranking.
- Xbox achievement completion statistics.

Do not fabricate Nintendo achievement counts or badges. Xbox-only widgets retain their current visual identity and content.

## Library

Add a compact platform filter alongside existing library filters:
- All
- Xbox
- Nintendo Switch

Keep existing search, sorting, card geometry, and game visibility controls. A subtle platform label differentiates Xbox from Nintendo Switch.

Xbox card:
- Keep existing achievement progress, Mythic/Apex treatment, and playtime.
Nintendo Switch card:
- Show cover, game name, cumulative playtime, and last-played date.
- Do not render empty achievement bars, disabled achievement badges, Mythic/Apex placeholders, or a fake 0% completion value.
- Same Nintendo game identity appears once even if source history includes both system codes.

## Game detail

Xbox:
- Preserve the current detail page and achievement sections without visual regression.

Nintendo Switch:
- Reuse the existing detail-page visual language and artwork framing.
- Hero area: cover/artwork, title, subtle Nintendo Switch platform label.
- Primary stat: cumulative playtime.
- Secondary stats: first played, last played, total played days when available.
- Recent daily activity: show only dates returned by Nintendo's recent daily endpoint.
- No achievements, completion percentage, Mythic, Apex, or achievement timeline placeholders.
- If a field is unavailable, omit it or show an explicit unavailable state; never show zero as a substitute for missing data.

## Activity heatmap

The product-level concept becomes Game Activity / 游戏热力图, with mode-specific titles and legends:
- All platforms: title 游戏热力图; intensity uses 100% known playtime so Xbox and Nintendo can be compared on a common measure.
- Xbox only: title 成就热力图; preserve the current algorithm (70% playtime + 30% achievement unlocks from 2026-11-07 and existing historical behavior).
- Nintendo Switch only: title 时长热力图; intensity uses 100% recorded playtime, no achievement component.

Coverage and uncertainty:
- Nintendo daily records cover only the dates actually returned by the API. Dates outside that coverage are unknown, not zero.
- A date with no Nintendo dailyPlayHistories entry is not automatically treated as a known zero unless the API explicitly returns a covered date with an empty dailyPlayHistories array.
- In All mode, show known Xbox time even when Nintendo coverage is unavailable, but mark the day as partial coverage. Do not imply the combined total is complete.
- The legend and day detail must distinguish no data from zero minutes.
- Do not backfill Nintendo history from lifetime total or first/last play dates.

Day detail:
- All: total known playtime and per-platform contribution where available; display a partial-data note when Nintendo coverage is missing.
- Xbox: preserve the existing daily achievement detail and current time/achievement breakdown.
- Nintendo Switch: show recorded playtime and game list for that date only when returned by the API.

## Visual direction

Retain the current dark premium visual language, restrained green activity accents, existing gold Mythic/Apex identity, typography, spacing, and mobile-first interactions. This is an additive information-architecture proposal, not a redesign of the established Xbox visual identity.

## Explicitly out of scope

- Production site code or deployment.
- Nintendo OAuth refresh, background polling, or persistence.
- New Xbox achievement behavior.
- A separate Switch 2 device category.
- Automatic same-name game merging.
