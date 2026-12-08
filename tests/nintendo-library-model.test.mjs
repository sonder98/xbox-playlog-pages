import test from "node:test";
import assert from "node:assert/strict";
import { buildNintendoLibrary, NINTENDO_PLATFORM } from "../tools/nintendo-library-model.mjs";
import { summarizeHistory } from "../edge-functions/api/nintendo-probe.js";

const title = (overrides = {}) => ({
  titleId: "title-a",
  titleName: "Game A",
  platform: "HAC",
  totalPlayedMinutes: 120,
  totalPlayedDays: 12,
  firstPlayedAt: "2020-01-01T00:00:00Z",
  lastPlayedAt: "2025-01-01T00:00:00Z",
  lastUpdatedAt: "2025-01-02T00:00:00Z",
  imageUrl: "https://example.com/game.png",
  ...overrides
});

test("HAC and BEE source rows become one Nintendo Switch game and independent system totals add", () => {
  const history = {
    playHistories: [
      title({ totalPlayedMinutes: 60, totalPlayedDays: 8, lastPlayedAt: "2024-01-01T00:00:00Z" }),
      title({ totalPlayedMinutes: 65, totalPlayedDays: 10, lastPlayedAt: "2025-01-01T00:00:00Z" }),
      title({ platform: "BEE", totalPlayedMinutes: 40, totalPlayedDays: 7, firstPlayedAt: "2024-02-01T00:00:00Z", lastPlayedAt: "2026-01-01T00:00:00Z" })
    ],
    recentPlayHistories: [
      { playedDate: "2026-12-01T00:00:00Z", dailyPlayHistories: [
        { titleId: "title-a", platform: "HAC", totalPlayedMinutes: 20 },
        { titleId: "title-a", platform: "HAC", totalPlayedMinutes: 20 },
        { titleId: "title-a", platform: "BEE", totalPlayedMinutes: 30 }
      ] },
      { playedDate: "2026-12-03T00:00:00Z", dailyPlayHistories: [
        { titleId: "title-a", platform: "BEE", totalPlayedMinutes: 15 }
      ] }
    ]
  };

  const library = buildNintendoLibrary(history);
  assert.equal(library.totalGames, 1);
  assert.equal(library.platform, NINTENDO_PLATFORM);
  assert.equal(library.games[0].platform, "Nintendo Switch");
  assert.equal(library.games[0].totalPlayedMinutes, 105);
  assert.equal(library.games[0].totalPlayedDays, 10);
  assert.equal(library.games[0].firstPlayedAt, "2020-01-01T00:00:00.000Z");
  assert.equal(library.games[0].lastPlayedAt, "2026-01-01T00:00:00.000Z");
  assert.equal(library.games[0].sourceTitleIdCount, 1);
  assert.equal(library.games[0].sourceRecordCount, 2);
  assert.deepEqual(library.games[0].dailyActivity, [
    { date: "2026-12-01", minutes: 50 },
    { date: "2026-12-03", minutes: 15 }
  ]);
  assert.deepEqual(library.dailyCoverageDates, ["2026-12-01", "2026-12-03"]);
  assert.equal(library.recentDaily.totalRecordedMinutes, 65);
  assert.equal(library.diagnostics.duplicateSourceRowsRemoved, 1);
  assert.equal(library.diagnostics.duplicateDailyRowsRemoved, 1);
  assert.equal(library.diagnostics.multiSystemTitleIdCount, 1);
});

test("a migrated BEE row with old first-play date remains a single cumulative record", () => {
  const library = buildNintendoLibrary({
    playHistories: [
      title({
        platform: "BEE",
        totalPlayedMinutes: 11892,
        firstPlayedAt: "2022-09-08T16:57:58Z",
        lastPlayedAt: "2026-09-03T00:00:00Z"
      })
    ]
  });
  assert.equal(library.totalGames, 1);
  assert.equal(library.totalPlayedMinutes, 11892);
  assert.equal(library.games[0].totalPlayedMinutes, 11892);
  assert.equal(library.games[0].firstPlayedAt, "2022-09-08T16:57:58.000Z");
  assert.equal(library.diagnostics.multiSystemTitleIdCount, 0);
});

test("different Title IDs with the same name remain separate candidate games", () => {
  const library = buildNintendoLibrary({
    playHistories: [
      title({ titleId: "title-a", titleName: "Stardew Valley", totalPlayedMinutes: 100 }),
      title({ titleId: "title-b", titleName: " stardew   valley ", totalPlayedMinutes: 200 })
    ]
  });
  assert.equal(library.totalGames, 2);
  assert.equal(library.sameNameDifferentTitleIdCandidates.length, 1);
  assert.equal(library.games[0].titleIds.length, 1);
});

test("curated identity mapping can merge different Title IDs with explicit sum policy", () => {
  const library = buildNintendoLibrary({
    playHistories: [
      title({ titleId: "edition-a", titleName: "Game A Standard", totalPlayedMinutes: 120 }),
      title({ titleId: "edition-b", titleName: "Game A Deluxe", totalPlayedMinutes: 60 })
    ]
  }, {
    identityMappings: [{
      gameId: "game-a",
      displayName: "Game A",
      titleIds: ["edition-a", "edition-b"],
      playtimeAggregation: "sum"
    }]
  });
  assert.equal(library.totalGames, 1);
  assert.equal(library.games[0].titleName, "Game A");
  assert.equal(library.games[0].totalPlayedMinutes, 180);
  assert.deepEqual(library.games[0].titleIds, ["edition-a", "edition-b"]);
  assert.equal(library.games[0].identityMethod, "curated");
});

test("curated identity mapping can use max when different Title IDs share an overlapping cumulative counter", () => {
  const library = buildNintendoLibrary({
    playHistories: [
      title({ titleId: "edition-a", totalPlayedMinutes: 120 }),
      title({ titleId: "edition-b", totalPlayedMinutes: 118 })
    ]
  }, {
    identityMappings: [{
      gameId: "game-a",
      titleIds: ["edition-a", "edition-b"],
      playtimeAggregation: "max"
    }]
  });
  assert.equal(library.totalGames, 1);
  assert.equal(library.games[0].totalPlayedMinutes, 120);
});

test("daily coverage keeps only dates actually returned and does not fill unknown dates with zero", () => {
  const library = buildNintendoLibrary({
    playHistories: [title()],
    recentPlayHistories: [
      { playedDate: "2026-12-01", dailyPlayHistories: [{ titleId: "title-a", platform: "HAC", totalPlayedMinutes: 12 }] },
      { playedDate: "2026-12-03", dailyPlayHistories: [] }
    ]
  });
  assert.deepEqual(library.dailyCoverageDates, ["2026-12-01", "2026-12-03"]);
  assert.deepEqual(library.games[0].dailyActivity, [{ date: "2026-12-01", minutes: 12 }]);
  assert.equal(library.recentDaily.dayCount, 2);
});

test("records without Title IDs are excluded and reported instead of being merged by name", () => {
  const library = buildNintendoLibrary({
    playHistories: [
      title(),
      title({ titleId: "", titleName: "Game A", totalPlayedMinutes: 999 })
    ]
  });
  assert.equal(library.totalGames, 1);
  assert.equal(library.diagnostics.missingTitleIdRows, 1);
  assert.equal(library.totalPlayedMinutes, 120);
});

test("invalid or conflicting identity mappings are rejected", () => {
  assert.throws(() => buildNintendoLibrary({ playHistories: [] }, {
    identityMappings: [{ gameId: "bad", titleIds: ["a", "b"] }]
  }), /explicitly choose playtimeAggregation/);
  assert.throws(() => buildNintendoLibrary({ playHistories: [] }, {
    identityMappings: [
      { gameId: "one", titleIds: ["a"] },
      { gameId: "two", titleIds: ["a"] }
    ]
  }), /cannot belong to more than one/);
});

test("the probe report exposes one unified Nintendo Switch platform and normalized game count", () => {
  const report = summarizeHistory({
    playHistories: [
      title({ platform: "HAC", totalPlayedMinutes: 120 }),
      title({ platform: "BEE", totalPlayedMinutes: 60 })
    ],
    recentPlayHistories: [
      { playedDate: "2026-12-05T00:00:00Z", dailyPlayHistories: [
        { titleId: "title-a", platform: "BEE", totalPlayedMinutes: 30 }
      ] }
    ]
  });
  assert.deepEqual(report.platforms, { "Nintendo Switch": 1 });
  assert.equal(report.unifiedGameCount, 1);
  assert.equal(report.totalPlayedMinutes, 180);
  assert.equal(report.titleInventory[0].platform, "Nintendo Switch");
  assert.equal(report.recentDaily.totalRecordedMinutes, 30);
});
