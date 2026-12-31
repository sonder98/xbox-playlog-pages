import test from "node:test";
import assert from "node:assert/strict";
import { readPsnLibrary, psnJson, PsnApiError } from "../tools/playstation-sync-api.mjs";

const gameRows = [
  { titleId: "CUSA00001_00", name: "PS4 Game", localizedName: "PS4 Game", category: "ps4_game", playDuration: "PT1H0M0S" },
  { titleId: "PPSA00002_00", name: "PS5 Game", localizedName: "PS5 Game", category: "ps5_native_game", playDuration: "PT2H0M0S" }
];

test("reader fetches all PS4/PS5 games and full trophy-group details", async () => {
  const calls = [];
  const fetcher = async (url, init = {}) => {
    const target = String(url);
    calls.push({ target, init });
    if (target.includes("/gamelist/v2/users/me/titles")) {
      assert.match(target, /categories=ps4_game%2Cps5_native_game/);
      return Response.json({ totalItemCount: 2, titles: gameRows });
    }
    if (target.includes("/users/me/titles/trophyTitles?")) {
      assert.match(target, /npTitleIds=CUSA00001_00%2CPPSA00002_00/);
      return Response.json({ titles: [{
        npTitleId: "PPSA00002_00",
        trophyTitles: [{ npCommunicationId: "NPWR12345_00" }]
      }] });
    }
    if (target.includes("/users/me/trophyTitles")) {
      return Response.json({ totalItemCount: 1, trophyTitles: [{
        npCommunicationId: "NPWR12345_00",
        npServiceName: "trophy2", trophyTitleName: "PS5 游戏", trophyTitlePlatform: "PS5",
        definedTrophies: { bronze: 2, silver: 1, gold: 1, platinum: 1 },
        earnedTrophies: { bronze: 2, silver: 0, gold: 0, platinum: 0 }
      }] });
    }
    if (target.includes("/trophyGroups?")) {
      return Response.json({ trophyGroups: [
        { trophyGroupId: "default", trophyGroupName: "主游戏", definedTrophies: { bronze: 2 } },
        { trophyGroupId: "001", trophyGroupName: "追加内容", definedTrophies: { gold: 1 } }
      ] });
    }
    if (!target.includes("/users/me/") && target.includes("/npCommunicationIds/NPWR12345_00/trophyGroups/all/trophies?")) {
      return Response.json({ totalItemCount: 2, trophies: [
        { trophyId: 1, trophyGroupId: "default", trophyName: "初次获得奖杯", trophyDetail: "获得你的第一个奖杯", trophyType: "bronze", trophyIconUrl: "https://psnobj.prod.dl.playstation.net/first.png" },
        { trophyId: 2, trophyGroupId: "001", trophyName: "追加内容奖杯", trophyDetail: "完成追加内容挑战", trophyType: "gold", trophyIconUrl: "https://psnobj.prod.dl.playstation.net/dlc.png" }
      ] });
    }
    if (target.includes("/users/me/npCommunicationIds/NPWR12345_00/trophyGroups/all/trophies?")) {
      return Response.json({ totalItemCount: 2, trophies: [
        { trophyId: 1, trophyType: "bronze", earned: true, earnedDateTime: "2026-01-01T00:00:00Z", trophyEarnedRate: "5.5%", trophyRare: 2 },
        { trophyId: 2, trophyGroupId: "001", trophyType: "gold", earned: false }
      ] });
    }
    throw new Error("Unexpected PSN URL " + target);
  };
  const progress = [];
  const result = await readPsnLibrary("fixture-access-token", fetcher, {
    onProgress: value => progress.push(value)
  });
  assert.equal(result.totalGameCount, 2);
  assert.equal(result.gameTitles.length, 2);
  assert.equal(result.totalTrophyTitleCount, 1);
  assert.equal(result.trophyTitles[0].detailStatus, "complete");
  assert.equal(result.trophyTitles[0].groups.length, 2);
  assert.deepEqual(result.trophyTitles[0].npTitleIds, ["PPSA00002_00"]);
  assert.equal(result.trophyTitles[0].trophyTitleName, "PS5 游戏");
  assert.equal(result.trophyTitles[0].groups[0].name, "主游戏");
  assert.equal(result.trophyTitles[0].groups[1].name, "追加内容");
  assert.equal(result.trophyTitles[0].trophies[0].trophyName, "初次获得奖杯");
  assert.equal(result.trophyTitles[0].trophies[0].trophyDetail, "获得你的第一个奖杯");
  assert.deepEqual(result.gameTitles.map(item => item.localizedName), ["PS4 Game", "PS5 Game"]);
  const trophyMetadataCalls = calls.filter(call => call.target.includes("/users/me/trophyTitles") || call.target.includes("/trophyGroups?") || call.target.includes("/trophyGroups/all/trophies?"));
  assert.ok(trophyMetadataCalls.length >= 4);
  assert.ok(trophyMetadataCalls.every(call => new Headers(call.init.headers).get("accept-language") === "zh-Hans"));
  const gameListCall = calls.find(call => call.target.includes("/gamelist/v2/users/me/titles"));
  assert.equal(new Headers(gameListCall.init.headers).get("accept-language"), null);
  assert.equal(result.trophyTitles[0].trophies[0].earned, true);
  assert.equal(result.trophyTitles[0].trophies[0].earnedDateTime, "2026-01-01T00:00:00Z");
  assert.equal(result.trophyTitles[0].trophies[0].trophyEarnedRate, "5.5%");
  assert.equal(result.trophyTitles[0].trophies[0].trophyRare, 2);
  assert.equal(result.trophyTitles[0].trophies.length, 2);
  assert.equal(result.trophyTitles[0].groups[0].earnedCount, 1);
  assert.deepEqual(result.trophyTitles[0].groups[0].earnedTrophies, { bronze: 1, silver: 0, gold: 0, platinum: 0 });
  assert.equal(result.trophyTitles[0].groups[1].earnedCount, 0);
  assert.deepEqual(progress, [{ stage: "trophies", completed: 1, total: 1 }]);
  assert.ok(calls.every(call => new Headers(call.init.headers).get("authorization") === "Bearer fixture-access-token"));
});

test("PSN request retries rate limits and honours Retry-After without exposing response bodies", async () => {
  const delays = [];
  let calls = 0;
  const fetcher = async () => {
    calls++;
    return calls === 1
      ? new Response("private upstream detail", { status: 429, headers: { "retry-after": "2" } })
      : Response.json({ ok: true });
  };
  const result = await psnJson(fetcher, "https://example.invalid/test", "fixture-token", "fixture", {
    pause: async ms => delays.push(ms)
  });
  assert.deepEqual(result, { ok: true });
  assert.equal(calls, 2);
  assert.deepEqual(delays, [2000]);
  await assert.rejects(psnJson(async () => new Response("secret body", { status: 401 }),
    "https://example.invalid/test", "fixture-token", "fixture", { maxAttempts: 1 }), error => {
      assert.ok(error instanceof PsnApiError);
      assert.equal(error.status, 401);
      assert.equal(error.message.includes("secret body"), false);
      return true;
    });
});

test("truncated game pagination is rejected instead of writing an incomplete snapshot", async () => {
  let calls = 0;
  const fetcher = async url => {
    calls++;
    const offset = Number(new URL(String(url)).searchParams.get("offset"));
    if (offset === 0) return Response.json({ totalItemCount: 201, titles: Array.from({ length: 200 }, (_, i) => ({
      titleId: "CUSA" + String(i).padStart(5, "0") + "_00",
      name: "Game " + i, category: "ps4_game", playDuration: "PT1H0M0S"
    })) });
    return Response.json({ totalItemCount: 201, titles: [] });
  };
  await assert.rejects(readPsnLibrary("fixture-token", fetcher, { pause: async () => {} }), /pagination incomplete/);
  assert.equal(calls, 2);
});

test("link lookup retries transient 403 only and stops on persistent denial",async()=>{
 let count=0;
 const options={pause:async()=>{}};
 const denied=()=>new Response(null,{status:403});
 const call=(stage,fetcher)=>psnJson(fetcher,"https://example.invalid","test",stage,options);
 await call("trophy-to-game links",async()=>++count===1?denied():Response.json({titles:[]}));
 assert.equal(count,2);
 count=0;
 await assert.rejects(call("trophy-to-game links",async()=>{count++;return denied()}),PsnApiError);
 assert.equal(count,3);
 await assert.rejects(call("profile",async()=>{count++;return denied()}),PsnApiError);
 assert.equal(count,4);
});
