import test from "node:test";
import assert from "node:assert/strict";
import {createNintendoProbeHandler, summarizeHistory} from "../edge-functions/api/nintendo-probe.js";

const payload = {
  code: "one-time-code",
  verifier: "A".repeat(43),
  expectedState: "B".repeat(48),
  returnedState: "B".repeat(48)
};
const makeRequest = (body = payload, origin = "https://probe.example") => new Request("https://probe.example/api/nintendo-probe", {
  method: "POST",
  headers: {"origin": origin, "content-type": "application/json"},
  body: JSON.stringify(body)
});

test("rejects cross-origin requests before contacting Nintendo", async () => {
  let calls = 0;
  const handler = createNintendoProbeHandler(async () => { calls++; throw new Error("must not call"); });
  const response = await handler(makeRequest(payload, "https://attacker.example"));
  assert.equal(response.status, 403);
  assert.equal(calls, 0);
});

test("rejects mismatched OAuth state before contacting Nintendo", async () => {
  let calls = 0;
  const handler = createNintendoProbeHandler(async () => { calls++; throw new Error("must not call"); });
  const response = await handler(makeRequest({...payload, returnedState:"wrong"}));
  assert.equal(response.status, 400);
  assert.equal(calls, 0);
});

test("exchanges a one-time code and returns only a play-history summary", async () => {
  const calls = [];
  const fetchMock = async (url, init) => {
    calls.push({url:String(url), init});
    if (String(url).endsWith("/api/session_token")) {
      return Response.json({session_token:"temporary-session-token"});
    }
    if (String(url).endsWith("/api/token")) {
      return Response.json({access_token:"temporary-access-token", id_token:"temporary-id-token"});
    }
    if (String(url).endsWith("/play_histories")) {
      assert.equal(init.headers.Authorization, "Bearer temporary-access-token");
      return Response.json({
        lastUpdatedAt:"2026-12-08T00:00:00Z",
        playHistories:[
          {titleId:"a",titleName:"Game A",platform:"Nintendo Switch",totalPlayedMinutes:120,firstPlayedAt:"2020-01-01T00:00:00Z",lastPlayedAt:"2026-12-07T00:00:00Z",imageUrl:"https://example.com/a.png"},
          {titleId:"b",titleName:"Game B",deviceType:"Nintendo Switch 2",totalPlayedMinutes:60,firstPlayedAt:"2026-01-01T00:00:00Z",lastPlayedAt:"2026-12-08T00:00:00Z"}
        ],
        recentPlayHistories:[
          {playedDate:"2026-12-07",dailyPlayHistories:[{titleId:"a",titleName:"Game A",totalPlayedMinutes:20}]},
          {playedDate:"2026-12-08",dailyPlayHistories:[{titleId:"b",titleName:"Game B",totalPlayedMinutes:30}]}
        ]
      });
    }
    throw new Error("unexpected request");
  };
  const response = await createNintendoProbeHandler(fetchMock)(makeRequest());
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.ok, true);
  assert.equal(result.report.titleEntries, 2);
  assert.equal(result.report.uniqueTitleIds, 2);
  assert.deepEqual(result.report.platforms, {"Nintendo Switch":1,"Nintendo Switch 2":1});
  assert.equal(result.report.totalPlayedMinutes, 180);
  assert.equal(result.report.recentDaily.dayCount, 2);
  assert.equal(result.report.recentDaily.totalRecordedMinutes, 50);
  assert.equal(result.report.sampleMostRecentlyPlayed[0].titleName, "Game B");
  assert.equal(JSON.stringify(result).includes("temporary-session-token"), false);
  assert.equal(JSON.stringify(result).includes("temporary-access-token"), false);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].init.headers["Content-Type"], "application/x-www-form-urlencoded");
  assert.equal(new URLSearchParams(calls[0].init.body).get("session_token_code_verifier"), payload.verifier);
});

test("summary handles empty history and missing fields", () => {
  const result = summarizeHistory({playHistories:[{}], recentPlayHistories:[]});
  assert.equal(result.titleEntries, 1);
  assert.equal(result.missingFields.titleId, 1);
  assert.equal(result.missingFields.totalPlayedMinutes, 1);
  assert.equal(result.recentDaily.dayCount, 0);
});

test("reports cross-platform same-name candidates without collapsing title records", () => {
  const report = summarizeHistory({
    playHistories: [
      {titleId:"HAC-001",titleName:"Example Game",platform:"HAC",totalPlayedMinutes:120,totalPlayedDays:5,firstPlayedAt:"2024-01-01T00:00:00Z",lastPlayedAt:"2026-12-07T00:00:00Z"},
      {titleId:"BEE-001",titleName:" example game ",platform:"BEE",totalPlayedMinutes:30,totalPlayedDays:2,firstPlayedAt:"2026-01-01T00:00:00Z",lastPlayedAt:"2026-12-08T00:00:00Z"}
    ],
    recentPlayHistories: [
      {playedDate:"2026-12-08T00:00:00.000Z",dailyPlayHistories:[{titleId:"BEE-001",titleName:"Example Game",platform:"BEE",totalPlayedMinutes:30}]}
    ]
  });
  assert.equal(report.titleEntries, 2);
  assert.equal(report.titleInventory.length, 2);
  assert.equal(report.totalPlayedMinutes, 150);
  assert.equal(report.crossPlatformNameCandidates.length, 1);
  assert.deepEqual(report.crossPlatformNameCandidates[0].platforms.sort(), ["BEE", "HAC"]);
  assert.equal(report.recentDaily.dayCount, 1);
  assert.equal(report.recentDaily.earliestDate, "2026-12-08");
  assert.equal(report.recentDaily.totalRecordedMinutes, 30);
  assert.equal(report.recentShape.recentCount, 1);
  assert.ok(report.recentShape.recentObjectKeys.includes("playedDate"));
});
