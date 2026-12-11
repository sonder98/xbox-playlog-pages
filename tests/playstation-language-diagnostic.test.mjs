import test from "node:test";
import assert from "node:assert/strict";
import { PSN_LANGUAGE_PROBES, selectPsnDiagnosticTitle, summarizePsnLocalization } from "../tools/playstation-language-diagnostic.mjs";

test("language diagnostic probes simplified, traditional, account-default and positive-control locales", () => {
  assert.deepEqual(PSN_LANGUAGE_PROBES.map(item => item.label), [
    "en-US", "de-DE (positive control)", "zh-CN", "zh-Hans", "zh-Hans-CN",
    "zh-TW", "zh-Hant", "zh-HK", "zh", "account default (no header)"
  ]);
  assert.equal(PSN_LANGUAGE_PROBES.at(-1).acceptLanguage, null);
});

test("diagnostic selects one PS4/PS5 trophy title with the largest available trophy set", () => {
  const selected = selectPsnDiagnosticTitle([
    { npCommunicationId: "PS3", trophyTitlePlatform: "PS3", definedTrophies: { gold: 99 } },
    { npCommunicationId: "PS4", trophyTitlePlatform: "PS4", definedTrophies: { bronze: 2, gold: 1 } },
    { npCommunicationId: "PS5", trophyTitlePlatform: "PS5", definedTrophies: { bronze: 20, gold: 5 } }
  ]);
  assert.equal(selected.npCommunicationId, "PS5");
});

test("diagnostic counts Chinese strings and language differences without retaining trophy text", () => {
  const summary = summarizePsnLocalization({
    title: { trophyTitleName: "示例游戏" },
    groups: [{ trophyGroupId: "default", trophyGroupName: "主游戏", trophyGroupDetail: "本体内容" }],
    trophies: [{ trophyId: 1, trophyName: "完成序章", trophyDetail: "完成游戏序章内容" }],
    englishTitle: { trophyTitleName: "Sample Game" },
    englishGroups: [{ trophyGroupId: "default", trophyGroupName: "Main", trophyGroupDetail: "Base game" }],
    englishTrophies: [{ trophyId: 1, trophyName: "Prologue", trophyDetail: "Complete the prologue" }]
  });
  assert.deepEqual(summary.catalogueName, { chinese: 1, total: 1 });
  assert.deepEqual(summary.groupNames, { chinese: 1, total: 1 });
  assert.deepEqual(summary.groupDescriptions, { chinese: 1, total: 1 });
  assert.deepEqual(summary.trophyNames, { chinese: 1, total: 1 });
  assert.deepEqual(summary.trophyDescriptions, { chinese: 1, total: 1 });
  assert.deepEqual(summary.changedFromEnglish, {
    catalogueName: true, groupNames: 1, trophyNames: 1, trophyDescriptions: 1
  });
  assert.equal(JSON.stringify(summary).includes("完成序章"), false);
});
