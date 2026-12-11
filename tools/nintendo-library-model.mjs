export const NINTENDO_PLATFORM = "Nintendo Switch";

const PLAYTIME_AGGREGATIONS = new Set(["sum", "max"]);

function asText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function asFiniteNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function toIso(value) {
  if (typeof value !== "string" || !value) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function toDay(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    const milliseconds = Math.abs(value) < 1e12 ? value * 1000 : value;
    const date = new Date(milliseconds);
    return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : null;
  }
  if (typeof value !== "string" || !value) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString().slice(0, 10) : null;
}

function minDate(values) {
  return values.filter(Boolean).sort()[0] || null;
}

function maxDate(values) {
  return values.filter(Boolean).sort().at(-1) || null;
}

function normalizeRawSystemCode(record) {
  const value = asText(record?.platform || record?.deviceType).toUpperCase().replace(/\s+/g, " ");
  if (value === "BEE" || value === "SWITCH 2" || value === "NINTENDO SWITCH 2") return "BEE";
  if (value === "HAC" || value === "SWITCH" || value === "NINTENDO SWITCH") return "HAC";
  return value || "UNKNOWN";
}

function normalizeGameName(value) {
  return asText(value)
    .normalize("NFKC")
    .toLocaleLowerCase("en")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[：:]/g, ":")
    .replace(/\s+/g, " ")
    .trim();
}

function mergeDuplicateSourceRows(rows) {
  const ordered = [...rows].sort((a, b) =>
    (toIso(b?.lastUpdatedAt) || toIso(b?.lastPlayedAt) || "").localeCompare(
      toIso(a?.lastUpdatedAt) || toIso(a?.lastPlayedAt) || ""
    )
  );
  const minutes = rows.map(row => asFiniteNumber(row?.totalPlayedMinutes)).filter(value => value !== null);
  const days = rows.map(row => asFiniteNumber(row?.totalPlayedDays)).filter(value => value !== null);
  return {
    titleId: asText(rows[0]?.titleId),
    rawSystemCode: normalizeRawSystemCode(rows[0]),
    titleName: ordered.map(row => asText(row?.titleName)).find(Boolean) || "",
    imageUrl: ordered.map(row => asText(row?.imageUrl)).find(Boolean) || null,
    totalPlayedMinutes: minutes.length ? Math.max(...minutes) : null,
    totalPlayedDays: days.length ? Math.max(...days) : null,
    firstPlayedAt: minDate(rows.map(row => toIso(row?.firstPlayedAt))),
    lastPlayedAt: maxDate(rows.map(row => toIso(row?.lastPlayedAt))),
    lastUpdatedAt: maxDate(rows.map(row => toIso(row?.lastUpdatedAt))),
    duplicateRows: rows.length - 1
  };
}

function buildIdentityIndex(identityMappings) {
  const byTitleId = new Map();
  const gameIds = new Set();
  for (const mapping of identityMappings || []) {
    const gameId = asText(mapping?.gameId);
    const titleIds = [...new Set((mapping?.titleIds || []).map(asText).filter(Boolean))];
    const displayName = asText(mapping?.displayName || mapping?.canonicalName);
    const aggregation = mapping?.playtimeAggregation || (titleIds.length <= 1 ? "sum" : null);
    if (!gameId || !titleIds.length) throw new Error("Nintendo identity mappings require a gameId and at least one titleId.");
    if (gameIds.has(gameId)) throw new Error("Duplicate Nintendo identity mapping gameId: " + gameId);
    if (!PLAYTIME_AGGREGATIONS.has(aggregation)) {
      throw new Error("Mappings containing multiple Title IDs must explicitly choose playtimeAggregation: sum or max.");
    }
    gameIds.add(gameId);
    const normalized = { gameId, titleIds, displayName, playtimeAggregation: aggregation };
    for (const titleId of titleIds) {
      if (byTitleId.has(titleId)) throw new Error("A Nintendo Title ID cannot belong to more than one identity mapping: " + titleId);
      byTitleId.set(titleId, normalized);
    }
  }
  return byTitleId;
}

function aggregateKnownMinutes(values, mode = "sum") {
  const known = values.filter(value => value !== null && value !== undefined && Number.isFinite(value));
  if (!known.length) return null;
  return mode === "max" ? Math.max(...known) : known.reduce((sum, value) => sum + value, 0);
}

/**
 * Builds a single-model Nintendo Switch library from Nintendo Play Activity.
 *
 * HAC and BEE remain source-row keys for deduplication, and sourceSystemCodes
 * preserves observed codes as display-only metadata. They never create separate
 * product platforms or prove cartridge ownership.
 *
 * Same Title ID + same source system: duplicate cumulative snapshots are
 * deduplicated using the maximum reported cumulative value, never summed.
 * Same Title ID + different source systems: distinct system totals are summed.
 * Different Title IDs: never auto-merged by name; only explicit identity
 * mappings may combine them. Such mappings must choose sum or max when they
 * contain more than one Title ID.
 */
export function buildNintendoLibrary(history, options = {}) {
  const titles = Array.isArray(history?.playHistories) ? history.playHistories : [];
  const recent = Array.isArray(history?.recentPlayHistories) ? history.recentPlayHistories : [];
  const identityIndex = buildIdentityIndex(options.identityMappings || []);
  const missingTitleIdRows = titles.filter(title => !asText(title?.titleId)).length;

  const sourceGroups = new Map();
  for (const title of titles) {
    const titleId = asText(title?.titleId);
    if (!titleId) continue;
    const rawSystemCode = normalizeRawSystemCode(title);
    const key = titleId + "\u0000" + rawSystemCode;
    if (!sourceGroups.has(key)) sourceGroups.set(key, []);
    sourceGroups.get(key).push(title);
  }
  const sourceRows = [...sourceGroups.values()].map(mergeDuplicateSourceRows);

  const titleIdGroups = new Map();
  for (const source of sourceRows) {
    if (!titleIdGroups.has(source.titleId)) titleIdGroups.set(source.titleId, []);
    titleIdGroups.get(source.titleId).push(source);
  }

  const titleRecords = [...titleIdGroups.entries()].map(([titleId, rows]) => {
    const ordered = [...rows].sort((a, b) =>
      (b.lastPlayedAt || "").localeCompare(a.lastPlayedAt || "")
    );
    const minuteValues = rows.map(row => row.totalPlayedMinutes);
    const dayValues = rows.map(row => row.totalPlayedDays).filter(value => value !== null);
    return {
      titleId,
      titleName: ordered.map(row => row.titleName).find(Boolean) || "",
      imageUrl: ordered.map(row => row.imageUrl).find(Boolean) || null,
      totalPlayedMinutes: aggregateKnownMinutes(minuteValues, "sum"),
      totalPlayedDays: dayValues.length ? Math.max(...dayValues) : null,
      firstPlayedAt: minDate(rows.map(row => row.firstPlayedAt)),
      lastPlayedAt: maxDate(rows.map(row => row.lastPlayedAt)),
      lastUpdatedAt: maxDate(rows.map(row => row.lastUpdatedAt)),
      sourceSystemCodes: [...new Set(rows.map(row=>row.rawSystemCode).filter(code=>code==='HAC'||code==='BEE'))].sort(),
      sourceSystemCount: rows.length,
      sourceRecordCount: rows.length
    };
  });

  const gameGroups = new Map();
  for (const record of titleRecords) {
    const mapping = identityIndex.get(record.titleId) || null;
    const key = mapping ? "mapping:" + mapping.gameId : "title:" + record.titleId;
    if (!gameGroups.has(key)) gameGroups.set(key, { mapping, records: [] });
    gameGroups.get(key).records.push(record);
  }

  const gameIdByTitleId = new Map();
  const games = [];
  for (const [key, group] of gameGroups) {
    const records = group.records;
    const mapping = group.mapping;
    const aggregation = mapping?.playtimeAggregation || "sum";
    const ordered = [...records].sort((a, b) => (b.lastPlayedAt || "").localeCompare(a.lastPlayedAt || ""));
    const titleIds = records.map(record => record.titleId).sort();
    const gameId = mapping ? "nintendo:game:" + mapping.gameId : "nintendo:title:" + titleIds[0];
    for (const titleId of titleIds) gameIdByTitleId.set(titleId, gameId);
    games.push({
      gameId,
      platform: NINTENDO_PLATFORM,
      titleName: mapping?.displayName || ordered.map(record => record.titleName).find(Boolean) || "未命名游戏",
      titleIds,
      totalPlayedMinutes: aggregateKnownMinutes(records.map(record => record.totalPlayedMinutes), aggregation),
      totalPlayedDays: records.map(record => record.totalPlayedDays).filter(value => value !== null).length
        ? Math.max(...records.map(record => record.totalPlayedDays).filter(value => value !== null))
        : null,
      firstPlayedAt: minDate(records.map(record => record.firstPlayedAt)),
      lastPlayedAt: maxDate(records.map(record => record.lastPlayedAt)),
      lastUpdatedAt: maxDate(records.map(record => record.lastUpdatedAt)),
      imageUrl: mapping?.imageUrl || ordered.map(record => record.imageUrl).find(Boolean) || null,
      identityMethod: mapping ? "curated" : "title-id",
      sourceSystemCodes: [...new Set(records.flatMap(record=>record.sourceSystemCodes))].sort(),
      sourceTitleIdCount: titleIds.length,
      sourceRecordCount: records.reduce((sum, record) => sum + record.sourceRecordCount, 0),
      dailyActivity: []
    });
  }

  const dailyCoverage = new Set();
  const dailySourceGroups = new Map();
  let invalidDailyDateRows = 0;
  let missingDailyTitleIdRows = 0;
  let dailySourceRows = 0;

  for (const day of recent) {
    const date = toDay(day?.playedDate);
    if (!date) {
      invalidDailyDateRows++;
      continue;
    }
    if (!Array.isArray(day?.dailyPlayHistories)) continue;
    dailyCoverage.add(date);
    for (const item of day.dailyPlayHistories) {
      dailySourceRows++;
      const titleId = asText(item?.titleId);
      if (!titleId) {
        missingDailyTitleIdRows++;
        continue;
      }
      const rawSystemCode = normalizeRawSystemCode(item);
      const key = date + "\u0000" + titleId + "\u0000" + rawSystemCode;
      if (!dailySourceGroups.has(key)) dailySourceGroups.set(key, []);
      dailySourceGroups.get(key).push(item);
    }
  }

  const dailyTitleGroups = new Map();
  let duplicateDailyRowsRemoved = 0;
  for (const [key, rows] of dailySourceGroups) {
    const [date, titleId] = key.split("\u0000");
    const minuteValues = rows.map(row => asFiniteNumber(row?.totalPlayedMinutes)).filter(value => value !== null);
    const minutes = minuteValues.length ? Math.max(...minuteValues) : null;
    duplicateDailyRowsRemoved += Math.max(0, rows.length - 1);
    const titleKey = date + "\u0000" + titleId;
    if (!dailyTitleGroups.has(titleKey)) dailyTitleGroups.set(titleKey, { date, titleId, minutes });
    else {
      const existing = dailyTitleGroups.get(titleKey);
      existing.minutes = aggregateKnownMinutes([existing.minutes, minutes], "sum");
    }
  }

  const dailyGameGroups = new Map();
  for (const item of dailyTitleGroups.values()) {
    const gameId = gameIdByTitleId.get(item.titleId);
    if (!gameId) continue;
    const key = item.date + "\u0000" + gameId;
    if (!dailyGameGroups.has(key)) dailyGameGroups.set(key, { date: item.date, gameId, titleMinutes: [] });
    dailyGameGroups.get(key).titleMinutes.push(item.minutes);
  }

  const gameById = new Map(games.map(game => [game.gameId, game]));
  const allDailyActivity = [];
  for (const group of dailyGameGroups.values()) {
    const game = gameById.get(group.gameId);
    const mapping = gameGroups.get(game.identityMethod === "curated"
      ? "mapping:" + identityIndex.get(game.titleIds[0]).gameId
      : "title:" + game.titleIds[0])?.mapping;
    const mode = mapping?.playtimeAggregation || "sum";
    const minutes = aggregateKnownMinutes(group.titleMinutes, mode);
    if (minutes === null) continue;
    const entry = { date: group.date, minutes };
    game.dailyActivity.push(entry);
    allDailyActivity.push(entry);
  }

  for (const game of games) {
    game.dailyActivity.sort((a, b) => a.date.localeCompare(b.date));
    game.dailyRecordedMinutes = game.dailyActivity.reduce((sum, item) => sum + item.minutes, 0);
  }
  games.sort((a, b) =>
    (b.lastPlayedAt || "").localeCompare(a.lastPlayedAt || "") ||
    a.titleName.localeCompare(b.titleName, "en")
  );

  const names = new Map();
  for (const game of games) {
    const normalizedName = normalizeGameName(game.titleName);
    if (!normalizedName) continue;
    if (!names.has(normalizedName)) names.set(normalizedName, []);
    names.get(normalizedName).push(game);
  }
  const sameNameDifferentTitleIdCandidates = [...names.entries()]
    .map(([normalizedName, entries]) => ({
      normalizedName,
      entries: entries.map(game => ({
        gameId: game.gameId,
        titleName: game.titleName,
        titleIds: game.titleIds,
        totalPlayedMinutes: game.totalPlayedMinutes
      }))
    }))
    .filter(group => new Set(group.entries.flatMap(entry => entry.titleIds)).size > 1 && group.entries.length > 1);

  const dailyCoverageDates = [...dailyCoverage].sort();
  const totalPlayedMinutes = games.reduce((sum, game) => sum + (game.totalPlayedMinutes ?? 0), 0);
  const recentDailyMinutes = allDailyActivity.reduce((sum, item) => sum + item.minutes, 0);
  const multiSystemTitleIdCount = [...titleIdGroups.values()].filter(rows => rows.length > 1).length;
  const curatedMergedGameCount = games.filter(game => game.identityMethod === "curated" && game.sourceTitleIdCount > 1).length;

  return {
    platform: NINTENDO_PLATFORM,
    games,
    totalGames: games.length,
    totalPlayedMinutes,
    totalPlayedHours: Number((totalPlayedMinutes / 60).toFixed(1)),
    dailyCoverageDates,
    recentDaily: {
      dayCount: dailyCoverageDates.length,
      earliestDate: dailyCoverageDates[0] || null,
      latestDate: dailyCoverageDates.at(-1) || null,
      totalRecordedMinutes: recentDailyMinutes,
      gameDayEntries: allDailyActivity.length,
      sourceTitleDayEntries: dailySourceRows
    },
    sameNameDifferentTitleIdCandidates,
    diagnostics: {
      rawTitleEntries: titles.length,
      uniqueTitleIds: titleIdGroups.size,
      sourceRowsAfterDedup: sourceRows.length,
      duplicateSourceRowsRemoved: titles.filter(title => asText(title?.titleId)).length - sourceRows.length,
      multiSystemTitleIdCount,
      curatedMergedGameCount,
      sameNameDifferentTitleIdCandidateCount: sameNameDifferentTitleIdCandidates.length,
      missingTitleIdRows,
      invalidDailyDateRows,
      dailySourceRows,
      dailyRowsAfterDedup: dailySourceGroups.size,
      duplicateDailyRowsRemoved,
      missingDailyTitleIdRows
    }
  };
}
