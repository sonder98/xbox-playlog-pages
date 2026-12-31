const gamesBase = "https://m.np.playstation.com/api/gamelist/v2/users";
const trophyBase = "https://m.np.playstation.com/api/trophy";
const retryable = new Set([408, 425, 429, 500, 502, 503, 504]);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export class PsnApiError extends Error {
  constructor(stage, status) {
    super("PlayStation " + stage + " request failed (HTTP " + status + ").");
    this.name = "PsnApiError";
    this.stage = stage;
    this.status = status;
  }
}

function retryDelay(response, attempt) {
  const raw = response?.headers?.get("retry-after");
  if (raw) {
    const seconds = Number(raw);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(30000, Math.max(250, seconds * 1000));
    const date = Date.parse(raw);
    if (Number.isFinite(date)) return Math.min(30000, Math.max(250, date - Date.now()));
  }
  return [800, 1800, 4000][Math.min(attempt - 1, 2)];
}

export async function psnJson(fetchImpl, url, accessToken, stage, options = {}) {
  if (typeof accessToken !== "string" || !accessToken) throw new Error("PlayStation access token missing.");
  const pause = options.pause || sleep;
  const maxAttempts = Math.max(1, Math.min(5, options.maxAttempts ?? 4));
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let response;
    try {
      response = await fetchImpl(url, {
        method: "GET",
        redirect: "error",
        cache: "no-store",
        headers: {
          Authorization: "Bearer " + accessToken,
          Accept: "application/json",
          ...(options.acceptLanguage ? { "Accept-Language": options.acceptLanguage } : {})
        },
        signal: AbortSignal.timeout(options.timeoutMs ?? 20000)
      });
    } catch {
      if (attempt < maxAttempts) { await pause(retryDelay(null, attempt)); continue; }
      throw new Error("PlayStation " + stage + " network failure after retries.");
    }
    const linkDenied = stage === "trophy-to-game links" && response.status === 403;
    if (linkDenied && attempt < Math.min(3, maxAttempts)) {
      await pause(1500 * attempt);
      continue;
    }
    if (retryable.has(response.status) && attempt < maxAttempts) {
      await pause(retryDelay(response, attempt));
      continue;
    }
    if (!response.ok) throw new PsnApiError(stage, response.status);
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > 12 * 1024 * 1024) throw new Error("PlayStation " + stage + " response exceeded the safety limit.");
    try { return JSON.parse(new TextDecoder().decode(bytes)); }
    catch { throw new Error("PlayStation " + stage + " returned invalid JSON."); }
  }
  throw new Error("PlayStation " + stage + " failed after retries.");
}

async function readPaged({ fetchImpl, accessToken, endpoint, limit, stage, maxPages = 50, params = {}, options = {} }) {
  const items = [];
  let total = null;
  for (let page = 0; page < maxPages; page++) {
    const url = new URL(endpoint);
    url.search = new URLSearchParams({ ...params, limit: String(limit), offset: String(page * limit) }).toString();
    const body = await psnJson(fetchImpl, url.href, accessToken, stage, options);
    const rows = Array.isArray(body?.titles) ? body.titles :
      Array.isArray(body?.trophyTitles) ? body.trophyTitles :
      Array.isArray(body?.trophies) ? body.trophies : null;
    if (!rows) throw new Error("PlayStation " + stage + " response schema changed.");
    if (Number.isSafeInteger(body.totalItemCount) && body.totalItemCount >= 0) total = body.totalItemCount;
    items.push(...rows);
    if (total !== null && items.length >= total) return { items: items.slice(0, total), total };
    if (rows.length < limit) {
      if (total !== null && items.length < total) throw new Error("PlayStation " + stage + " pagination incomplete; existing checkpoint retained.");
      return { items, total: total ?? items.length };
    }
  }
  if (total !== null && items.length < total) throw new Error("PlayStation " + stage + " pagination incomplete; existing checkpoint retained.");
  throw new Error("PlayStation " + stage + " exceeded the pagination safety limit.");
}

const titlePlatformSupported = value => /(^|[, ])(PS4|PS5)([, ]|$)/i.test(String(value || ""));

async function readTrophyDetails(title, accessToken, fetchImpl, options) {
  const communicationId = encodeURIComponent(title.npCommunicationId);
  const service = title.npServiceName === "trophy2" ||
    (!title.npServiceName && /PS5/i.test(title.trophyTitlePlatform || "")) ? "trophy2" : "trophy";
  const groupsUrl = new URL(trophyBase + "/v1/npCommunicationIds/" + communicationId + "/trophyGroups");
  groupsUrl.search = new URLSearchParams({ npServiceName: service }).toString();
  const groupsBody = await psnJson(fetchImpl, groupsUrl.href, accessToken, "trophy groups", options);
  if (!Array.isArray(groupsBody?.trophyGroups)) throw new Error("PlayStation trophy group schema changed.");

  const definitions = await readPaged({
    fetchImpl, accessToken, endpoint: trophyBase + "/v1/npCommunicationIds/" + communicationId + "/trophyGroups/all/trophies",
    limit: 1000, stage: "trophy definitions", maxPages: 30, params: { npServiceName: service }, options
  });
  const earned = await readPaged({
    fetchImpl, accessToken, endpoint: trophyBase + "/v1/users/me/npCommunicationIds/" + communicationId + "/trophyGroups/all/trophies",
    limit: 1000, stage: "earned trophies", maxPages: 30, params: { npServiceName: service }, options
  });
  if (definitions.total !== earned.total || definitions.items.length !== earned.items.length) {
    throw new Error("PlayStation trophy definitions and earned-state counts differ; existing checkpoint retained.");
  }
  const earnedById = new Map();
  for (const trophy of earned.items) {
    const key = String(trophy.trophyId);
    earnedById.set(key, trophy);
  }
  if (earnedById.size !== definitions.items.length ||
      definitions.items.some(definition => !earnedById.has(String(definition.trophyId)))) {
    throw new Error("PlayStation trophy definition IDs and earned-state IDs differ; existing checkpoint retained.");
  }
  const trophies = definitions.items.map(definition => {
    const groupId = String(definition.trophyGroupId || "default");
    const status = earnedById.get(String(definition.trophyId));
    return {
      ...definition,
      trophyGroupId: groupId,
      earned: status?.earned === true,
      earnedDateTime: status?.earned === true ? status.earnedDateTime || null : null,
      trophyEarnedRate: status?.trophyEarnedRate ?? definition.trophyEarnedRate ?? null,
      trophyRare: status?.trophyRare ?? definition.trophyRare ?? null
    };
  });

  const earnedByGroup = new Map();
  for (const trophy of trophies) {
    if (trophy.earned !== true) continue;
    const groupId = String(trophy.trophyGroupId || "default");
    const tier = String(trophy.trophyType || "").toLowerCase();
    const counts = earnedByGroup.get(groupId) || { bronze: 0, silver: 0, gold: 0, platinum: 0 };
    if (Object.hasOwn(counts, tier)) counts[tier]++;
    earnedByGroup.set(groupId, counts);
  }
  const groups = groupsBody.trophyGroups.map(group => {
    const id = String(group.trophyGroupId || "default");
    const earnedTrophies = earnedByGroup.get(id) || { bronze: 0, silver: 0, gold: 0, platinum: 0 };
    return {
      id,
      name: String(group.trophyGroupName || group.trophyGroupDetail || group.trophyGroupId || "Unknown group"),
      detail: String(group.trophyGroupDetail || ""),
      iconUrl: typeof group.trophyGroupIconUrl === "string" ? group.trophyGroupIconUrl : null,
      definedTrophies: group.definedTrophies || {},
      earnedTrophies,
      earnedCount: Object.values(earnedTrophies).reduce((sum, value) => sum + value, 0)
    };
  });
  return {
    ...title,
    npServiceName: service,
    groups,
    trophies,
    detailStatus: "complete",
    detailError: null
  };
}

async function mapTrophyTitlesToTitleIds(gameTitles, accessToken, fetchImpl, options) {
  const chunks = [];
  for (let index = 0; index < gameTitles.length; index += 5) chunks.push(gameTitles.slice(index, index + 5));
  const mapped = new Map();
  const apply = (body, fallbackTitleIds = []) => {
    if (!Array.isArray(body?.titles)) throw new Error("PlayStation trophy-to-game link schema changed.");
    for (const item of body.titles) {
      const titleId = String(item?.npTitleId || "");
      const titleIds = titleId ? [titleId] : fallbackTitleIds;
      for (const trophyTitle of Array.isArray(item?.trophyTitles) ? item.trophyTitles : []) {
        const communicationId = String(trophyTitle?.npCommunicationId || "");
        if (!communicationId) continue;
        if (!mapped.has(communicationId)) mapped.set(communicationId, new Set());
        for (const id of titleIds) mapped.get(communicationId).add(id);
      }
    }
  };
  await mapLimit(chunks, Math.max(1, Math.min(3, options.mappingConcurrency ?? 1)), async chunk => {
    const url = new URL(trophyBase + "/v1/users/me/titles/trophyTitles");
    url.search = new URLSearchParams({ npTitleIds: chunk.map(item => item.titleId).join(",") }).toString();
    try {
      apply(await psnJson(fetchImpl, url.href, accessToken, "trophy-to-game links", options));
    } catch (error) {
      if (!(error instanceof PsnApiError) || error.status !== 404 || chunk.length === 1) throw error;
      // A single title without a trophy catalogue can make a multi-ID batch return 404.
      // Retry the batch members individually so valid neighbouring links are retained.
      for (const item of chunk) {
        const single = new URL(trophyBase + "/v1/users/me/titles/trophyTitles");
        single.search = new URLSearchParams({ npTitleIds: item.titleId }).toString();
        try { apply(await psnJson(fetchImpl, single.href, accessToken, "trophy-to-game links", options)); }
        catch (singleError) {
          if (!(singleError instanceof PsnApiError) || singleError.status !== 404) throw singleError;
        }
      }
    }
  });
  return mapped;
}

async function mapLimit(items, concurrency, task) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(concurrency, items.length || 1)) }, async () => {
    for (;;) {
      const index = cursor++;
      if (index >= items.length) return;
      results[index] = await task(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

export async function readPsnLibrary(accessToken, fetchImpl = fetch, options = {}) {
  // Localize only Sony trophy metadata; keep the game inventory request unchanged.
  const trophyOptions = { ...options, acceptLanguage: options.trophyLanguage || "zh-Hans" };
  const gameResult = await readPaged({
    fetchImpl, accessToken, endpoint: gamesBase + "/me/titles", limit: 200,
    stage: "played games", maxPages: 50, params: { categories: "ps4_game,ps5_native_game" }, options
  });
  const gameTitles = gameResult.items.filter(item =>
    item && typeof item.titleId === "string" &&
    ["ps4_game", "ps5_native_game"].includes(item.category)
  );
  if (!gameTitles.length || gameTitles.length !== gameResult.total) {
    throw new Error("PlayStation PS4/PS5 game inventory is incomplete; existing checkpoint retained.");
  }

  const trophyResult = await readPaged({
    fetchImpl, accessToken, endpoint: trophyBase + "/v1/users/me/trophyTitles", limit: 800,
    stage: "trophy catalogue", maxPages: 30, options: trophyOptions
  });
  const trophyLinks = await mapTrophyTitlesToTitleIds(gameTitles, accessToken, fetchImpl, options);
  const supportedTitles = trophyResult.items.filter(title =>
    title && typeof title.npCommunicationId === "string" && titlePlatformSupported(title.trophyTitlePlatform)
  ).map(title => ({
    ...title,
    npTitleIds: [...(trophyLinks.get(title.npCommunicationId) || new Set())].sort()
  }));
  const concurrency = Math.max(1, Math.min(5, options.trophyConcurrency ?? 3));
  let completed = 0;
  const trophyTitles = await mapLimit(supportedTitles, concurrency, async title => {
    try {
      const result = await readTrophyDetails(title, accessToken, fetchImpl, trophyOptions);
      completed++;
      options.onProgress?.({ stage: "trophies", completed, total: supportedTitles.length });
      return result;
    } catch (error) {
      if (error instanceof PsnApiError && [403, 404].includes(error.status)) {
        completed++;
        options.onProgress?.({ stage: "trophies", completed, total: supportedTitles.length });
        return { ...title, detailStatus: "unavailable", detailError: "http-" + error.status, groups: [], trophies: [] };
      }
      throw error;
    }
  });

  return {
    fetchedAt: (options.now || new Date()).toISOString(),
    gameTitles,
    totalGameCount: gameResult.total,
    trophyTitles,
    totalTrophyTitleCount: trophyTitles.length,
    rawTrophyTitleCount: trophyResult.total
  };
}
