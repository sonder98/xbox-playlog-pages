export const PLAYSTATION_PLATFORM = "PlayStation";
const VALID_CATEGORIES = new Set(["ps4_game", "ps5_native_game"]);
const text = value => typeof value === "string" ? value.trim() : "";
const iso = value => {
  if (typeof value !== "string" || !value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
};
const minDate = values => values.filter(Boolean).sort()[0] || null;
const maxDate = values => values.filter(Boolean).sort().at(-1) || null;
const countTiers = value => ["bronze", "silver", "gold", "platinum"]
  .reduce((sum, tier) => sum + Math.max(0, Number(value?.[tier]) || 0), 0);

export function parsePlayDuration(value) {
  if (typeof value !== "string") return null;
  const match = value.match(/^P(?:(\d+(?:\.\d+)?)D)?T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/);
  if (!match) return null;
  const seconds = Number(match[1] || 0) * 86400 + Number(match[2] || 0) * 3600 +
    Number(match[3] || 0) * 60 + Number(match[4] || 0);
  return Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds) : null;
}

function platformFor(category) {
  return category === "ps5_native_game" ? "PS5" : "PS4";
}

function artworkCandidates(item) {
  const conceptImages = Array.isArray(item?.concept?.media?.images) ? item.concept.media.images : [];
  const candidates = conceptImages.map(image => ({
    url: text(image?.url),
    role: text(image?.role || image?.type).toUpperCase(),
    format: text(image?.format).toUpperCase()
  })).filter(image => image.url);
  for (const [url, role] of [
    [item?.localizedImageUrl, "GAME_ICON_LOCALIZED"],
    [item?.imageUrl, "GAME_ICON"]
  ]) {
    if (typeof url === "string" && url) candidates.push({ url, role, format: "" });
  }
  return candidates;
}

function normalizeVariant(item) {
  const titleId = text(item?.titleId);
  const category = text(item?.category);
  const name = text(item?.localizedName || item?.name);
  const seconds = parsePlayDuration(item?.playDuration);
  if (!titleId || !VALID_CATEGORIES.has(category) || !name || seconds === null) return null;
  const conceptId = item?.concept?.id === null || item?.concept?.id === undefined
    ? null : String(item.concept.id);
  return {
    titleId,
    category,
    platform: platformFor(category),
    name,
    conceptId: conceptId && /^\d+$/.test(conceptId) ? conceptId : null,
    conceptName: text(item?.concept?.name) || null,
    conceptTitleIds: Array.isArray(item?.concept?.titleIds)
      ? [...new Set(item.concept.titleIds.map(text).filter(Boolean))].sort() : [],
    playtimeSeconds: seconds,
    firstPlayedAt: iso(item?.firstPlayedDateTime),
    lastPlayedAt: iso(item?.lastPlayedDateTime),
    playCount: Number.isSafeInteger(item?.playCount) && item.playCount >= 0 ? item.playCount : 0,
    imageUrl: text(item?.imageUrl) || null,
    localizedImageUrl: text(item?.localizedImageUrl) || null,
    artworkCandidates: artworkCandidates(item)
  };
}

function mergeDuplicateVariants(rows) {
  const latest = [...rows].sort((a, b) => (b.lastPlayedAt || "").localeCompare(a.lastPlayedAt || ""))[0];
  const seconds = rows.map(row => row.playtimeSeconds).filter(Number.isFinite);
  const candidates = new Map();
  for (const row of rows) for (const candidate of row.artworkCandidates) {
    const key = candidate.role + "\0" + candidate.url;
    if (!candidates.has(key)) candidates.set(key, candidate);
  }
  return {
    ...latest,
    playtimeSeconds: Math.max(...seconds),
    firstPlayedAt: minDate(rows.map(row => row.firstPlayedAt)),
    lastPlayedAt: maxDate(rows.map(row => row.lastPlayedAt)),
    playCount: Math.max(...rows.map(row => row.playCount)),
    artworkCandidates: [...candidates.values()]
  };
}

function normalizeTrophyTitle(raw, gameIdByTitleId) {
  const communicationId = text(raw?.npCommunicationId);
  if (!communicationId) return null;
  const titleIds = [...new Set([
    ...(Array.isArray(raw?.npTitleIds) ? raw.npTitleIds.map(text) : []),
    text(raw?.npTitleId || raw?.titleId)
  ].filter(Boolean))].sort();
  const gameIds = [...new Set(titleIds.map(titleId => gameIdByTitleId.get(titleId)).filter(Boolean))].sort();
  const groups = Array.isArray(raw?.groups) ? raw.groups.map(group => ({
    id: text(group?.id),
    name: text(group?.name) || text(group?.id) || "未命名分组",
    detail: text(group?.detail) || "",
    iconUrl: text(group?.iconUrl) || null,
    kind: text(group?.id) === "default" ? "base" : "additional",
    definedTrophies: group?.definedTrophies || {},
    earnedTrophies: group?.earnedTrophies || {},
    total: countTiers(group?.definedTrophies),
    earned: Number.isSafeInteger(group?.earnedCount) ? group.earnedCount : countTiers(group?.earnedTrophies)
  })) : [];
  const trophies = Array.isArray(raw?.trophies) ? raw.trophies.map(trophy => ({
    id: String(trophy?.trophyId ?? ""),
    groupId: text(trophy?.trophyGroupId) || "default",
    name: text(trophy?.trophyName),
    description: text(trophy?.trophyDetail),
    type: text(trophy?.trophyType).toLowerCase(),
    iconUrl: text(trophy?.trophyIconUrl) || null,
    rarity: Number.isFinite(Number.parseFloat(String(trophy?.trophyEarnedRate ?? "").replace("%", ""))) &&
      Number.parseFloat(String(trophy?.trophyEarnedRate ?? "").replace("%", "")) >= 0
      ? Number.parseFloat(String(trophy.trophyEarnedRate).replace("%", "")) : null,
    rarityTier: Number.isInteger(trophy?.trophyRare) && trophy.trophyRare >= 0 && trophy.trophyRare <= 3 ? trophy.trophyRare : null,
    hidden: trophy?.trophyHidden === true,
    earned: trophy?.earned === true,
    earnedAt: trophy?.earned === true ? iso(trophy?.earnedDateTime) : null
  })).filter(trophy => trophy.id) : [];
  const earnedTrophies = raw?.earnedTrophies || {};
  const definedTrophies = raw?.definedTrophies || {};
  const platinum = trophies.find(trophy => trophy.type === "platinum" && trophy.earned);
  return {
    communicationId,
    service: text(raw?.npServiceName) || "trophy",
    titleId: titleIds[0] || null,
    titleIds,
    gameIds,
    gameId: gameIds.length === 1 ? gameIds[0] : null,
    name: text(raw?.trophyTitleName) || "未命名奖杯列表",
    platform: text(raw?.trophyTitlePlatform),
    iconUrl: text(raw?.trophyTitleIconUrl) || null,
    progress: Number.isFinite(raw?.progress) ? raw.progress : null,
    hidden: raw?.hiddenFlag === true,
    earnedTrophies,
    definedTrophies,
    earned: countTiers(earnedTrophies),
    total: countTiers(definedTrophies),
    lastUpdatedAt: iso(raw?.lastUpdatedDateTime),
    detailStatus: raw?.detailStatus === "complete" ? "complete" : text(raw?.detailStatus) || "unavailable",
    detailError: text(raw?.detailError) || null,
    groups,
    trophies,
    platinumEarnedAt: platinum?.earnedAt || null
  };
}

function beijingDate(value) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(value);
  const fields = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return fields.year + "-" + fields.month + "-" + fields.day;
}

export function mergePlaystationState(previous, source, { accountHash, now = new Date(), mechanism = 'unknown' } = {}) {
  if (previous && (previous.schemaVersion !== 1 || previous.platform !== PLAYSTATION_PLATFORM ||
      !Array.isArray(previous.games) || !Array.isArray(previous.trophyTitles) ||
      !Array.isArray(previous.playtimeSnapshots))) {
    throw new Error("PlayStation checkpoint schema invalid; existing data retained.");
  }
  if (previous?.accountHash && accountHash && previous.accountHash !== accountHash) {
    throw new Error("PlayStation account differs from the existing checkpoint; existing data retained.");
  }
  if (!Array.isArray(source?.gameTitles) || !Number.isSafeInteger(source.totalGameCount) ||
      source.totalGameCount !== source.gameTitles.length || source.gameTitles.length === 0) {
    throw new Error("PSN game inventory is incomplete; existing data retained.");
  }
  if (!Array.isArray(source?.trophyTitles) || !Number.isSafeInteger(source.totalTrophyTitleCount) ||
      source.totalTrophyTitleCount !== source.trophyTitles.length) {
    throw new Error("PSN trophy-title inventory is incomplete; existing data retained.");
  }

  const variantGroups = new Map();
  let invalidGameRows = 0;
  for (const raw of source.gameTitles) {
    const variant = normalizeVariant(raw);
    if (!variant) { invalidGameRows++; continue; }
    if (!variantGroups.has(variant.titleId)) variantGroups.set(variant.titleId, []);
    variantGroups.get(variant.titleId).push(variant);
  }
  if (invalidGameRows || variantGroups.size === 0) {
    throw new Error("PSN game inventory contains invalid or duplicate Title IDs; existing data retained.");
  }
  const variants = [...variantGroups.values()].map(mergeDuplicateVariants);
  const gameGroups = new Map();
  for (const variant of variants) {
    const key = variant.conceptId ? "concept:" + variant.conceptId : "title:" + variant.titleId;
    if (!gameGroups.has(key)) gameGroups.set(key, []);
    gameGroups.get(key).push(variant);
  }
  const titleIdToGameId = new Map();
  const previousGames = new Map((previous?.games || []).map(game => [game.gameId, game]));
  const games = [...gameGroups.entries()].map(([key, rows]) => {
    const ordered = [...rows].sort((a, b) => (b.lastPlayedAt || "").localeCompare(a.lastPlayedAt || ""));
    const titleIds = rows.map(row => row.titleId).sort();
    const gameId = "playstation:" + key;
    for (const titleId of titleIds) titleIdToGameId.set(titleId, gameId);
    const old = previousGames.get(gameId);
    const candidates = new Map();
    for (const row of rows) for (const candidate of row.artworkCandidates) {
      const candidateKey = candidate.role + "\0" + candidate.url;
      if (!candidates.has(candidateKey)) candidates.set(candidateKey, candidate);
    }
    return {
      gameId,
      conceptId: rows[0].conceptId,
      platform: PLAYSTATION_PLATFORM,
      platforms: [...new Set(rows.map(row => row.platform))].sort(),
      title: text(ordered[0].conceptName) || text(ordered[0].name),
      titleIds,
      variants: rows.sort((a, b) => a.titleId.localeCompare(b.titleId)),
      totalPlaytimeSeconds: rows.reduce((sum, row) => sum + row.playtimeSeconds, 0),
      firstPlayedAt: minDate(rows.map(row => row.firstPlayedAt)),
      lastPlayedAt: maxDate(rows.map(row => row.lastPlayedAt)),
      playCount: rows.reduce((sum, row) => sum + row.playCount, 0),
      artworkCandidates: [...candidates.values()],
      trophyTitleIds: [],
      ...(old?.artwork ? { artwork: old.artwork } : {})
    };
  }).sort((a, b) => (b.lastPlayedAt || "").localeCompare(a.lastPlayedAt || "") || a.title.localeCompare(b.title, "en"));

  const previousTrophies = new Map((previous?.trophyTitles || []).map(title => [title.communicationId, title]));
  const trophyTitles = source.trophyTitles.map(raw => {
    const fresh = normalizeTrophyTitle(raw, titleIdToGameId);
    if (!fresh) throw new Error("PSN trophy-title inventory contains a missing communication ID.");
    const old = previousTrophies.get(fresh.communicationId);
    if (fresh.detailStatus !== "complete" && old?.detailStatus === "complete") {
      fresh.groups = old.groups;
      fresh.trophies = old.trophies;
      fresh.detailStatus = "stale";
      fresh.detailError = fresh.detailError || "latest-detail-fetch-unavailable";
      fresh.platinumEarnedAt = old.platinumEarnedAt || fresh.platinumEarnedAt;
    }
    return fresh;
  });
  const trophyByGame = new Map();
  for (const title of trophyTitles) for (const gameId of title.gameIds) {
    if (!trophyByGame.has(gameId)) trophyByGame.set(gameId, []);
    trophyByGame.get(gameId).push(title.communicationId);
  }
  for (const game of games) game.trophyTitleIds = (trophyByGame.get(game.gameId) || []).sort();

  const sampleDate = beijingDate(now);
  const samples = new Map();
  for (const sample of previous?.playtimeSnapshots || []) {
    if (!sample || typeof sample.titleId !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(sample.sampleDate) ||
        !Number.isSafeInteger(sample.seconds) || sample.seconds < 0) {
      throw new Error("PlayStation playtime checkpoint is invalid; existing data retained.");
    }
    samples.set(sample.titleId + "\0" + sample.sampleDate, sample);
  }
  for (const variant of variants) {
    samples.set(variant.titleId + "\0" + sampleDate, {
      titleId: variant.titleId, sampleDate, sampledAt: now.toISOString(), seconds: variant.playtimeSeconds
    });
  }
  const playtimeSnapshots = [...samples.values()]
    .sort((a, b) => a.sampleDate.localeCompare(b.sampleDate) || a.titleId.localeCompare(b.titleId))
    .filter(sample => sample.sampleDate >= beijingDate(new Date(now.getTime() - 180 * 86400000)));

  const totalPlaytimeSeconds = games.reduce((sum, game) => sum + game.totalPlaytimeSeconds, 0);
  const earnedTrophies = trophyTitles.reduce((sum, title) => sum + title.earned, 0);
  const definedTrophies = trophyTitles.reduce((sum, title) => sum + title.total, 0);
  const fetchedAt = now.toISOString();
  const syncHistory = [{
    at: fetchedAt, games: games.length, titleIds: variants.length,
    mechanism: ['manual','schedule'].includes(mechanism) ? mechanism : 'unknown',
    totalPlaytimeSeconds, trophyTitles: trophyTitles.length,
    earnedTrophies, definedTrophies
  }, ...(previous?.syncHistory || [])].slice(0, 90);

  return {
    schemaVersion: 1,
    platform: PLAYSTATION_PLATFORM,
    accountHash: accountHash || previous?.accountHash || null,
    fetchedAt,
    totalGames: games.length,
    totalTitleIds: variants.length,
    totalPlaytimeSeconds,
    totalPlaytimeHours: Number((totalPlaytimeSeconds / 3600).toFixed(1)),
    games,
    trophyTitles,
    playtimeSnapshots,
    syncHistory,
    diagnostics: {
      rawGameRows: source.gameTitles.length,
      uniqueTitleIds: variants.length,
      conceptMergedGames: games.filter(game => game.titleIds.length > 1).length,
      trophyTitleRows: trophyTitles.length,
      trophyDetailsComplete: trophyTitles.filter(title => title.detailStatus === "complete").length,
      trophyDetailsStale: trophyTitles.filter(title => title.detailStatus === "stale").length,
      trophyDetailsUnavailable: trophyTitles.filter(title => title.detailStatus === "unavailable").length
    }
  };
}
