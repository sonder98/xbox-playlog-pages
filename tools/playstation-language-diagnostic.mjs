// Isolated read-only probe: never reads game inventory or earned state, and never writes or publishes platform data.
import { psnJson } from "./playstation-sync-api.mjs";

const trophyBase = "https://m.np.playstation.com/api/trophy";
const catalogUrl = new URL(trophyBase + "/v1/users/me/trophyTitles");
catalogUrl.search = new URLSearchParams({ limit: "800", offset: "0" }).toString();

export const PSN_LANGUAGE_PROBES = Object.freeze([
  { label: "en-US", acceptLanguage: "en-US" },
  { label: "de-DE (positive control)", acceptLanguage: "de-DE" },
  { label: "zh-CN", acceptLanguage: "zh-CN" },
  { label: "zh-Hans", acceptLanguage: "zh-Hans" },
  { label: "zh-Hans-CN", acceptLanguage: "zh-Hans-CN" },
  { label: "zh-TW", acceptLanguage: "zh-TW" },
  { label: "zh-Hant", acceptLanguage: "zh-Hant" },
  { label: "zh-HK", acceptLanguage: "zh-HK" },
  { label: "zh", acceptLanguage: "zh" },
  { label: "account default (no header)", acceptLanguage: null }
]);

const hasChinese = value => typeof value === "string" && /[\u3400-\u9fff]/u.test(value);

function countChinese(values) {
  const present = values.filter(value => typeof value === "string" && value.length > 0);
  return { chinese: present.filter(hasChinese).length, total: present.length };
}

function countChanged(items, baseline, idKey, valueKey) {
  const before = new Map(baseline.map(item => [String(item?.[idKey]), item?.[valueKey]]));
  return items.filter(item => before.has(String(item?.[idKey])) &&
    typeof item?.[valueKey] === "string" && item[valueKey] !== before.get(String(item[idKey]))).length;
}

export function summarizePsnLocalization({ title, groups, trophies, englishTitle, englishGroups, englishTrophies }) {
  const titleName = typeof title?.trophyTitleName === "string" ? title.trophyTitleName : "";
  const groupNames = groups.map(group => group?.trophyGroupName);
  const groupDetails = groups.map(group => group?.trophyGroupDetail);
  const trophyNames = trophies.map(trophy => trophy?.trophyName);
  const trophyDetails = trophies.map(trophy => trophy?.trophyDetail);
  return {
    catalogueName: countChinese([titleName]),
    groupNames: countChinese(groupNames),
    groupDescriptions: countChinese(groupDetails),
    trophyNames: countChinese(trophyNames),
    trophyDescriptions: countChinese(trophyDetails),
    changedFromEnglish: {
      catalogueName: titleName !== (englishTitle?.trophyTitleName || ""),
      groupNames: countChanged(groups, englishGroups, "trophyGroupId", "trophyGroupName"),
      trophyNames: countChanged(trophies, englishTrophies, "trophyId", "trophyName"),
      trophyDescriptions: countChanged(trophies, englishTrophies, "trophyId", "trophyDetail")
    }
  };
}

export function selectPsnDiagnosticTitle(titles) {
  const candidates = (Array.isArray(titles) ? titles : []).filter(title =>
    typeof title?.npCommunicationId === "string" &&
    /PS4|PS5/i.test(String(title?.trophyTitlePlatform || ""))
  );
  candidates.sort((a, b) => {
    const count = item => Object.values(item?.definedTrophies || {})
      .reduce((sum, value) => sum + (Number(value) || 0), 0);
    return count(b) - count(a);
  });
  return candidates[0] || null;
}

async function readLocaleSample(accessToken, selectedTitle, locale) {
  const options = { maxAttempts: 2, timeoutMs: 15000 };
  if (locale.acceptLanguage) options.acceptLanguage = locale.acceptLanguage;
  const catalogue = await psnJson(fetch, catalogUrl.href, accessToken, "language diagnostic catalogue", options);
  if (!Array.isArray(catalogue?.trophyTitles)) throw new Error("PSN trophy catalogue response schema changed.");
  const title = catalogue.trophyTitles.find(item =>
    item?.npCommunicationId === selectedTitle.npCommunicationId
  ) || selectedTitle;
  const communicationId = encodeURIComponent(selectedTitle.npCommunicationId);
  const service = selectedTitle.npServiceName === "trophy2" ||
    (!selectedTitle.npServiceName && /PS5/i.test(selectedTitle.trophyTitlePlatform || ""))
    ? "trophy2" : "trophy";
  const groupsUrl = new URL(trophyBase + "/v1/npCommunicationIds/" + communicationId + "/trophyGroups");
  groupsUrl.search = new URLSearchParams({ npServiceName: service }).toString();
  const groupsBody = await psnJson(fetch, groupsUrl.href, accessToken, "language diagnostic groups", options);
  if (!Array.isArray(groupsBody?.trophyGroups)) throw new Error("PSN trophy group response schema changed.");
  const trophiesUrl = new URL(trophyBase + "/v1/npCommunicationIds/" + communicationId + "/trophyGroups/all/trophies");
  trophiesUrl.search = new URLSearchParams({ npServiceName: service, limit: "1000", offset: "0" }).toString();
  const trophiesBody = await psnJson(fetch, trophiesUrl.href, accessToken, "language diagnostic trophies", options);
  if (!Array.isArray(trophiesBody?.trophies)) throw new Error("PSN trophy detail response schema changed.");
  return { title, groups: groupsBody.trophyGroups, trophies: trophiesBody.trophies };
}

export async function runPsnLanguageDiagnostic(accessToken) {
  if (typeof accessToken !== "string" || !accessToken) throw new Error("PSN access token missing.");
  const english = await readLocaleSample(accessToken, await (async () => {
    const baseline = await psnJson(fetch, catalogUrl.href, accessToken, "language diagnostic baseline", {
      acceptLanguage: "en-US", maxAttempts: 2, timeoutMs: 15000
    });
    const selected = selectPsnDiagnosticTitle(baseline?.trophyTitles);
    if (!selected) throw new Error("No PS4/PS5 trophy title is available for a language diagnostic.");
    return selected;
  })(), { label: "en-US", acceptLanguage: "en-US" });
  const baselineCatalogTitle = english.title;
  const baselineGroups = english.groups;
  const baselineTrophies = english.trophies;
  const selectedTitle = selectPsnDiagnosticTitle([baselineCatalogTitle]);
  const results = [];
  for (const locale of PSN_LANGUAGE_PROBES) {
    try {
      const sample = locale.label === "en-US"
        ? english
        : await readLocaleSample(accessToken, selectedTitle, locale);
      results.push({
        locale: locale.label,
        ...summarizePsnLocalization({
          ...sample,
          englishTitle: baselineCatalogTitle,
          englishGroups: baselineGroups,
          englishTrophies: baselineTrophies
        })
      });
    } catch (error) {
      results.push({
        locale: locale.label,
        error: error?.name === "PsnApiError" ? "HTTP " + error.status : "request/schema error"
      });
    }
  }
  console.log("PSN trophy language diagnostic (one title; read-only; no game-list, earned-state, snapshot, commit or Pages publish):");
  console.log(JSON.stringify(results));
}

if (process.argv[1] && import.meta.url === new URL("file://" + process.argv[1]).href) {
  await runPsnLanguageDiagnostic(process.env.PSN_ACCESS_TOKEN || "");
}
