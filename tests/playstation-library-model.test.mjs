import test from "node:test";
import assert from "node:assert/strict";
import { mergePlaystationState, parsePlayDuration } from "../tools/playstation-library-model.mjs";

const MASTER = "https://image.api.playstation.com/vulcan/master.jpg";
const PORTRAIT = "https://image.api.playstation.com/vulcan/portrait.jpg";
const WIDE = "https://image.api.playstation.com/vulcan/wide.jpg";
const game = (overrides = {}) => ({
  titleId: "CUSA00001_00",
  name: "Game One",
  localizedName: "Game One",
  category: "ps4_game",
  playDuration: "PT10H30M0S",
  firstPlayedDateTime: "2022-01-01T00:00:00Z",
  lastPlayedDateTime: "2026-12-09T00:00:00Z",
  playCount: 10,
  imageUrl: "https://image.api.playstation.com/icon.jpg",
  concept: {
    id: 12345,
    name: "Game One",
    titleIds: ["CUSA00001_00", "PPSA00002_00"],
    media: { images: [
      { url: MASTER, type: "MASTER" },
      { url: PORTRAIT, type: "PORTRAIT_BANNER" },
      { url: WIDE, type: "GAMEHUB_COVER_ART" }
    ] }
  },
  ...overrides
});
const trophy = (overrides = {}) => ({
  npCommunicationId: "NPWR12345_00",
  npTitleId: "CUSA00001_00",
  npServiceName: "trophy",
  trophyTitleName: "Game One",
  trophyTitlePlatform: "PS4",
  trophyTitleIconUrl: MASTER,
  earnedTrophies: { bronze: 2, silver: 1, gold: 0, platinum: 0 },
  definedTrophies: { bronze: 3, silver: 2, gold: 1, platinum: 1 },
  detailStatus: "complete",
  groups: [
    { id: "default", name: "Main Game", definedTrophies: { bronze: 2, silver: 1, gold: 1, platinum: 1 }, earnedCount: 3 },
    { id: "001", name: "Expansion Pack", definedTrophies: { bronze: 1, silver: 1, gold: 0, platinum: 0 }, earnedCount: 0 }
  ],
  trophies: [
    { trophyId: 0, trophyGroupId: "default", trophyName: "Platinum", trophyType: "platinum", earned: false },
    { trophyId: 1, trophyGroupId: "default", trophyName: "First", trophyType: "bronze", earned: true, earnedDateTime: "2026-02-01T10:00:00Z", trophyEarnedRate: "5.5%", trophyRare: 2 }
  ],
  ...overrides
});
const source = (games = [game()], trophies = [trophy()]) => ({
  gameTitles: games, totalGameCount: games.length,
  trophyTitles: trophies, totalTrophyTitleCount: trophies.length
});

test("ISO-8601 PSN play durations parse to exact seconds", () => {
  assert.equal(parsePlayDuration("PT10H30M0S"), 37800);
  assert.equal(parsePlayDuration("P1DT2H3M4S"), 93784);
  assert.equal(parsePlayDuration("PT45M12S"), 2712);
  assert.equal(parsePlayDuration("invalid"), null);
  assert.equal(parsePlayDuration(null), null);
});

test("PS4 and PS5 variants group by exact Sony concept ID and sum their distinct title playtimes", () => {
  const state = mergePlaystationState(null, source([
    game(),
    game({
      titleId: "PPSA00002_00", name: "Game One PS5", localizedName: "Game One",
      category: "ps5_native_game", playDuration: "PT2H0M0S",
      firstPlayedDateTime: "2024-01-01T00:00:00Z",
      lastPlayedDateTime: "2026-12-10T00:00:00Z", playCount: 4
    })
  ], [trophy({ npTitleId: undefined, npTitleIds: ["CUSA00001_00", "PPSA00002_00"] })]), { accountHash: "a".repeat(64), now: new Date("2026-12-10T10:00:00Z") });

  assert.equal(state.totalGames, 1);
  assert.equal(state.totalTitleIds, 2);
  assert.equal(state.games[0].gameId, "playstation:concept:12345");
  assert.deepEqual(state.games[0].platforms, ["PS4", "PS5"]);
  assert.equal(state.games[0].totalPlaytimeSeconds, 45000);
  assert.equal(state.games[0].firstPlayedAt, "2022-01-01T00:00:00.000Z");
  assert.equal(state.games[0].lastPlayedAt, "2026-12-10T00:00:00.000Z");
  assert.deepEqual(state.games[0].titleIds, ["CUSA00001_00", "PPSA00002_00"]);
  assert.equal(state.games[0].trophyTitleIds[0], "NPWR12345_00");
  assert.deepEqual(state.trophyTitles[0].titleIds, ["CUSA00001_00", "PPSA00002_00"]);
  assert.deepEqual(state.trophyTitles[0].gameIds, ["playstation:concept:12345"]);
  assert.equal(state.playtimeSnapshots.length, 2);
  assert.equal(state.playtimeSnapshots[0].sampleDate, "2026-12-10");
});

test("games without a concept ID remain separate and are never fuzzy-merged by name", () => {
  const state = mergePlaystationState(null, source([
    game({ titleId: "CUSA00001_00", concept: undefined, localizedName: "Same Name" }),
    game({ titleId: "CUSA00002_00", concept: undefined, localizedName: "Same Name" })
  ], []), { accountHash: "b".repeat(64), now: new Date("2026-12-10T10:00:00Z") });
  assert.equal(state.totalGames, 2);
  assert.notEqual(state.games[0].gameId, state.games[1].gameId);
});

test("duplicate rows for one Title ID keep the maximum cumulative counter, not a sum", () => {
  const state = mergePlaystationState(null, source([
    game({ playDuration: "PT10H0M0S", firstPlayedDateTime: "2022-01-01T00:00:00Z" }),
    game({ playDuration: "PT11H0M0S", firstPlayedDateTime: "2021-01-01T00:00:00Z", lastPlayedDateTime: "2026-12-10T00:00:00Z" })
  ], []), { accountHash: "c".repeat(64), now: new Date("2026-12-10T10:00:00Z") });
  assert.equal(state.totalGames, 1);
  assert.equal(state.totalTitleIds, 1);
  assert.equal(state.totalPlaytimeSeconds, 39600);
  assert.equal(state.games[0].firstPlayedAt, "2021-01-01T00:00:00.000Z");
});

test("trophy sets retain exact game links, group identity, earned timestamps and platinum state", () => {
  const state = mergePlaystationState(null, source(), {
    accountHash: "d".repeat(64), now: new Date("2026-12-10T10:00:00Z")
  });
  const title = state.trophyTitles[0];
  assert.equal(title.gameId, "playstation:concept:12345");
  assert.equal(title.earned, 3);
  assert.equal(title.total, 7);
  assert.deepEqual(title.groups.map(group => group.kind), ["base", "additional"]);
  assert.equal(title.trophies[1].earnedAt, "2026-02-01T10:00:00.000Z");
  assert.equal(title.trophies[1].rarity, 5.5);
  assert.equal(title.trophies[1].rarityTier, 2);
  assert.equal(title.platinumEarnedAt, null);
});

test("a temporarily unavailable trophy detail fetch retains the previous complete trophy set", () => {
  const first = mergePlaystationState(null, source(), {
    accountHash: "e".repeat(64), now: new Date("2026-12-10T10:00:00Z")
  });
  const nextSource = source([game({ playDuration: "PT12H0M0S" })], [
    trophy({ detailStatus: "unavailable", detailError: "http-404", groups: [], trophies: [] })
  ]);
  const next = mergePlaystationState(first, nextSource, {
    accountHash: "e".repeat(64), now: new Date("2026-12-11T10:00:00Z")
  });
  assert.equal(next.trophyTitles[0].detailStatus, "stale");
  assert.equal(next.trophyTitles[0].trophies.length, first.trophyTitles[0].trophies.length);
  assert.equal(next.totalPlaytimeSeconds, 43200);
  assert.equal(next.playtimeSnapshots.length, 2);
});

test("incomplete inventory and account mismatch never replace a prior checkpoint", () => {
  const previous = mergePlaystationState(null, source(), {
    accountHash: "f".repeat(64), now: new Date("2026-12-10T10:00:00Z")
  });
  assert.throws(() => mergePlaystationState(previous, { ...source(), totalGameCount: 2 }, {
    accountHash: "f".repeat(64), now: new Date("2026-12-11T10:00:00Z")
  }), /incomplete/);
  assert.throws(() => mergePlaystationState(previous, source(), {
    accountHash: "0".repeat(64), now: new Date("2026-12-11T10:00:00Z")
  }), /account differs/);
});

test("PSN sync records explicit mechanism without rewriting old history",()=>{
 const first=mergePlaystationState(null,source(),{now:new Date("2026-12-10T10:00:00Z"),mechanism:"manual"});
 const second=mergePlaystationState(first,source(),{now:new Date("2026-12-11T10:00:00Z"),mechanism:"schedule"});
 assert.equal(second.syncHistory[0].mechanism,"schedule");
 assert.deepEqual(second.syncHistory[1],first.syncHistory[0]);
 const third=mergePlaystationState(second,source(),{now:new Date("2026-12-12T10:00:00Z"),mechanism:"invalid"});
 assert.equal(third.syncHistory[0].mechanism,"unknown");
});
