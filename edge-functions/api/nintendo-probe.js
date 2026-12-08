const CLIENT_ID = "5c38e31cd085304b";
const REDIRECT_URI = `npf${CLIENT_ID}://auth`;
const ACCOUNTS = "https://accounts.nintendo.com";
const APP_API = "https://app-api.znej.nintendo.com";
const USER_AGENT = "com.nintendo.znej/3.0.3 (iOS/26.0.1)";
const LOCALE = "en-GB";
const TIMEOUT_MS = 15000;
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const jsonHeaders = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store, max-age=0",
  "Pragma": "no-cache",
  "X-Content-Type-Options": "nosniff"
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}

function safeApiMessage(body) {
  if (body && typeof body === "object") {
    const message = [body.error, body.error_description, body.title, body.detail]
      .filter(value => typeof value === "string" && value.length > 0)
      .join(": ");
    if (message) return message.slice(0, 240);
  }
  return "";
}

async function readJson(response, label) {
  const text = await response.text();
  if (new TextEncoder().encode(text).length > MAX_RESPONSE_BYTES) {
    throw new Error(label + " response exceeded the 8 MiB safety limit.");
  }
  let body;
  try { body = JSON.parse(text); }
  catch { throw new Error(label + " returned an unexpected response (HTTP " + response.status + ")."); }
  if (!response.ok) {
    const detail = safeApiMessage(body);
    throw new Error(label + " failed (HTTP " + response.status + (detail ? ": " + detail : "") + ").");
  }
  return body;
}

async function postForm(fetchImpl, url, fields, label) {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: {
      "Accept": "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": USER_AGENT
    },
    body: new URLSearchParams(fields).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  return readJson(response, label);
}

async function postJson(fetchImpl, url, body, label) {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: {
      "Accept": "application/json",
      "Content-Type": "application/json",
      "User-Agent": USER_AGENT
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  return readJson(response, label);
}

async function getHistory(fetchImpl, bearer, field) {
  const response = await fetchImpl(APP_API + "/api/v2.0/users/me/play_histories", {
    method: "GET",
    headers: {
      "Accept": "application/json",
      "Authorization": "Bearer " + bearer,
      "Gentry-Locale": LOCALE,
      "User-Agent": USER_AGENT
    },
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  return readJson(response, "Nintendo Play Activity (" + field + ")");
}

function validDate(value) {
  if (typeof value !== "string" || !value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function hasNumber(value) {
  return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
}

export function summarizeHistory(history) {
  const titles = Array.isArray(history?.playHistories) ? history.playHistories : [];
  const recent = Array.isArray(history?.recentPlayHistories) ? history.recentPlayHistories : [];
  const platformOf = title => String(title?.platform || title?.deviceType || "Unknown");
  const platforms = {};
  for (const title of titles) platforms[platformOf(title)] = (platforms[platformOf(title)] || 0) + 1;
  const sum = (items, key) => items.reduce((total, item) => total + (hasNumber(item?.[key]) ? Number(item[key]) : 0), 0);
  const first = titles.map(title => validDate(title?.firstPlayedAt)).filter(Boolean).sort();
  const last = titles.map(title => validDate(title?.lastPlayedAt)).filter(Boolean).sort();
  const validDay = value => {
    if (typeof value === "number" && Number.isFinite(value)) {
      const milliseconds = Math.abs(value) < 1e12 ? value * 1000 : value;
      const date = new Date(milliseconds);
      return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : null;
    }
    if (typeof value !== "string" || !value) return null;
    const time = Date.parse(value);
    return Number.isFinite(time) ? new Date(time).toISOString().slice(0, 10) : null;
  };
  const days = [...new Set(recent.map(day => validDay(day?.playedDate)).filter(Boolean))].sort();
  const dailyTitles = recent.flatMap(day => Array.isArray(day?.dailyPlayHistories) ? day.dailyPlayHistories : []);
  const dailyPlatforms = {};
  for (const title of dailyTitles) {
    const platform = String(title?.platform || title?.deviceType || "Unknown");
    dailyPlatforms[platform] = (dailyPlatforms[platform] || 0) + 1;
  }
  const missingFields = {
    titleId: titles.filter(title => !title?.titleId).length,
    titleName: titles.filter(title => !title?.titleName).length,
    platform: titles.filter(title => !title?.platform && !title?.deviceType).length,
    firstPlayedAt: titles.filter(title => !validDate(title?.firstPlayedAt)).length,
    lastPlayedAt: titles.filter(title => !validDate(title?.lastPlayedAt)).length,
    totalPlayedMinutes: titles.filter(title => !hasNumber(title?.totalPlayedMinutes)).length,
    totalPlayedDays: titles.filter(title => !hasNumber(title?.totalPlayedDays)).length,
    imageUrl: titles.filter(title => !title?.imageUrl).length
  };
  const sorted = [...titles].sort((a, b) =>
    (Date.parse(b?.lastPlayedAt || "") || 0) - (Date.parse(a?.lastPlayedAt || "") || 0)
  );
  const titleInventory = sorted.map(title => ({
    titleId: title?.titleId || null,
    titleName: title?.titleName || null,
    platform: platformOf(title),
    platformSource: title?.platform ? "platform" : title?.deviceType ? "deviceType" : null,
    totalPlayedMinutes: hasNumber(title?.totalPlayedMinutes) ? Number(title.totalPlayedMinutes) : null,
    totalPlayedDays: hasNumber(title?.totalPlayedDays) ? Number(title.totalPlayedDays) : null,
    firstPlayedAt: validDate(title?.firstPlayedAt),
    lastPlayedAt: validDate(title?.lastPlayedAt),
    lastUpdatedAt: validDate(title?.lastUpdatedAt),
    hasImage: !!title?.imageUrl
  }));
  const byName = new Map();
  for (const title of titleInventory) {
    const normalizedName = String(title.titleName || "").normalize("NFKC").trim().toLocaleLowerCase("en").replace(/\s+/g, " ");
    if (!normalizedName) continue;
    if (!byName.has(normalizedName)) byName.set(normalizedName, []);
    byName.get(normalizedName).push(title);
  }
  const crossPlatformNameCandidates = [...byName.entries()]
    .map(([normalizedName, entries]) => ({
      normalizedName,
      platforms: [...new Set(entries.map(entry => entry.platform))],
      entries
    }))
    .filter(group => group.platforms.length > 1);
  const byTitleId = new Map();
  for (const title of titleInventory) {
    if (!title.titleId) continue;
    if (!byTitleId.has(title.titleId)) byTitleId.set(title.titleId, []);
    byTitleId.get(title.titleId).push(title);
  }
  const crossPlatformTitleIdMatches = [...byTitleId.entries()]
    .map(([titleId, entries]) => ({titleId, platforms:[...new Set(entries.map(entry => entry.platform))], entries}))
    .filter(group => group.platforms.length > 1);
  const dateFields = ["playedDate", "date", "day", "playedAt", "dateTime", "timestamp", "createdAt"];
  const valueType = value => value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
  const valuePreview = value => typeof value === "string" || typeof value === "number" ? String(value).slice(0, 80) : null;
  const recentShape = {
    recentCount: recent.length,
    recentObjectKeys: [...new Set(recent.flatMap(day => day && typeof day === "object" ? Object.keys(day) : []))].sort(),
    dailyTitleObjectKeys: [...new Set(dailyTitles.flatMap(title => title && typeof title === "object" ? Object.keys(title) : []))].sort(),
    dateFieldSamples: recent.slice(0, 10).map((day, index) => ({
      index,
      keys: day && typeof day === "object" ? Object.keys(day) : [],
      dateFields: dateFields.reduce((result, field) => {
        if (day && Object.prototype.hasOwnProperty.call(day, field)) {
          result[field] = {type:valueType(day[field]), value:valuePreview(day[field])};
        }
        return result;
      }, {}),
      dailyEntryCount: Array.isArray(day?.dailyPlayHistories) ? day.dailyPlayHistories.length : 0
    }))
  };
  return {
    fetchedAt: new Date().toISOString(),
    apiLastUpdatedAt: history?.lastUpdatedAt || null,
    topLevelKeys: history && typeof history === "object" ? Object.keys(history).sort() : [],
    hiddenTitleCount: Array.isArray(history?.hiddenTitleList) ? history.hiddenTitleList.length : null,
    locale: LOCALE,
    titleEntries: titles.length,
    uniqueTitleIds: new Set(titles.map(title => title?.titleId).filter(Boolean)).size,
    platforms,
    platformFieldCoverage: {
      platform: titles.filter(title => !!title?.platform).length,
      deviceType: titles.filter(title => !!title?.deviceType).length,
      neither: titles.filter(title => !title?.platform && !title?.deviceType).length
    },
    totalPlayedMinutes: sum(titles, "totalPlayedMinutes"),
    totalPlayedHours: Number((sum(titles, "totalPlayedMinutes") / 60).toFixed(1)),
    firstPlayedRange: first.length ? {earliest:first[0], latest:first.at(-1)} : null,
    lastPlayedRange: last.length ? {earliest:last[0], latest:last.at(-1)} : null,
    recentDaily: {
      dayCount: days.length,
      earliestDate: days[0] || null,
      latestDate: days.at(-1) || null,
      titleDayEntries: dailyTitles.length,
      totalRecordedMinutes: sum(dailyTitles, "totalPlayedMinutes"),
      uniqueTitleIds: new Set(dailyTitles.map(title => title?.titleId).filter(Boolean)).size,
      platforms: dailyPlatforms
    },
    recentShape,
    crossPlatformNameCandidates,
    crossPlatformTitleIdMatches,
    titleInventory,
    missingFields,
    sampleMostRecentlyPlayed: titleInventory.slice(0, 8)
  };
}

export function createNintendoProbeHandler(fetchImpl = fetch) {
  return async function handle(request) {
    if (request.method !== "POST") return json({ error: "Only POST is supported." }, 405);

    const requestUrl = new URL(request.url);
    const origin = request.headers.get("origin");
    if (!origin || origin !== requestUrl.origin) {
      return json({ error: "This verification endpoint only accepts requests from its own page." }, 403);
    }
    if (request.headers.get("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin") {
      return json({ error: "Cross-site requests are not accepted." }, 403);
    }
    if (!(request.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
      return json({ error: "Expected an application/json request." }, 415);
    }
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > 4096) return json({ error: "Request is too large." }, 413);

    let payload;
    try { payload = await request.json(); }
    catch { return json({ error: "Invalid JSON request." }, 400); }

    const { code, verifier, expectedState, returnedState } = payload || {};
    if (typeof code !== "string" || code.length < 8 || code.length > 2048 || /\s/.test(code) ||
        typeof verifier !== "string" || !/^[A-Za-z0-9_-]{40,100}$/.test(verifier) ||
        typeof expectedState !== "string" || !/^[A-Za-z0-9_-]{40,120}$/.test(expectedState)) {
      return json({ error: "The one-time Nintendo callback or PKCE data is invalid. Start again." }, 400);
    }
    if (returnedState && returnedState !== expectedState) {
      return json({ error: "OAuth state did not match. Start a new sign-in." }, 400);
    }

    let sessionToken = "";
    let accessToken = "";
    let idToken = "";
    try {
      const session = await postForm(fetchImpl, ACCOUNTS + "/connect/1.0.0/api/session_token", {
        client_id: CLIENT_ID,
        session_token_code: code,
        session_token_code_verifier: verifier
      }, "Nintendo sign-in exchange");
      sessionToken = typeof session.session_token === "string" ? session.session_token : "";
      if (!sessionToken) throw new Error("Nintendo returned no session token.");

      const derived = await postJson(fetchImpl, ACCOUNTS + "/connect/1.0.0/api/token", {
        client_id: CLIENT_ID,
        session_token: sessionToken,
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer-session-token"
      }, "Nintendo access-token exchange");
      accessToken = typeof derived.access_token === "string" ? derived.access_token : "";
      idToken = typeof derived.id_token === "string" ? derived.id_token : "";
      if (!accessToken && !idToken) throw new Error("Nintendo returned no usable access token.");

      let history;
      try {
        history = await getHistory(fetchImpl, accessToken || idToken, accessToken ? "access token" : "ID token");
      } catch (firstError) {
        if (!idToken || !accessToken) throw firstError;
        history = await getHistory(fetchImpl, idToken, "ID token fallback");
      }
      if (!Array.isArray(history?.playHistories)) {
        throw new Error("Nintendo responded, but the Play Activity data shape was unexpected.");
      }
      return json({ ok: true, report: summarizeHistory(history) });
    } catch (error) {
      const message = typeof error?.message === "string" ? error.message.slice(0, 300) : "Nintendo verification failed.";
      return json({ error: message }, 502);
    } finally {
      // Do not persist, log, or return any Nintendo credential.
      sessionToken = "";
      accessToken = "";
      idToken = "";
    }
  };
}

export async function onRequestPost(context) {
  return createNintendoProbeHandler(fetch)(context.request);
}
