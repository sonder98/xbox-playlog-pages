import { createHash } from "node:crypto";
import { mkdir, access, writeFile, rename } from "node:fs/promises";
import path from "node:path";

const RETRY_MS = 24 * 60 * 60 * 1000;
const ARTWORK_CHECK_MS = 7 * 24 * 60 * 60 * 1000;
const allowedHosts = new Set([
  "image.api.playstation.com",
  "image.api.np.playstation.net",
  "image.api.playstation.net",
  "psnobj.prod.dl.playstation.net",
  "tmdb.np.dl.playstation.net"
]);
const exists = async file => { try { await access(file); return true; } catch { return false; } };
const validPath = value => typeof value === "string" &&
  /^playstation-media\/[a-f0-9]{32}\.webp$/.test(value);

export function safePlaystationImage(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && allowedHosts.has(url.hostname)
      ? url.href : null;
  } catch { return null; }
}

function rankedCandidate(candidates, roles) {
  for (const role of roles) {
    const found = candidates.find(item => item.role === role && safePlaystationImage(item.url));
    if (found) return { url: safePlaystationImage(found.url), role };
  }
  return null;
}

export function selectPlaystationArtwork(game) {
  const candidates = Array.isArray(game?.artworkCandidates) ? game.artworkCandidates : [];
  const square = rankedCandidate(candidates, ["MASTER", "GAMEHUB_TILE", "EDITION_KEY_ART", "FOUR_BY_THREE_BANNER"]) ||
    (safePlaystationImage(game?.localizedImageUrl) ? { url: safePlaystationImage(game.localizedImageUrl), role: "GAME_ICON_LOCALIZED" } : null) ||
    (safePlaystationImage(game?.imageUrl) ? { url: safePlaystationImage(game.imageUrl), role: "GAME_ICON" } : null);
  const portrait = rankedCandidate(candidates, ["PORTRAIT_BANNER", "EDITION_KEY_ART", "MASTER"]);
  const wide = rankedCandidate(candidates, [
    "GAMEHUB_COVER_ART", "BACKGROUND", "BACKGROUND_LAYER_ART", "SIXTEEN_BY_NINE_BANNER", "FOUR_BY_THREE_BANNER"
  ]);
  return { square, portrait, wide };
}

export async function cachePlaystationArtwork(state, previous, root, options = {}) {
  const sharpModule = await import("sharp");
  const sharp = sharpModule.default || sharpModule;
  const oldById = new Map((previous?.games || []).map(game => [game.gameId, game]));
  const output = path.join(root, "playstation-media");
  const stopAt = Date.now() + (options.budgetMs ?? 5 * 60 * 1000);
  const now = options.now ?? Date.now();
  const fetcher = options.fetcher || fetch;
  const force = options.force === true;
  const stats = { games: state.games.length, square: 0, portrait: 0, wide: 0, downloaded: 0, reused: 0, failed: 0, missing: 0, roleCoverage: {} };

  async function save(buffer) {
    await mkdir(output, { recursive: true });
    const digest = createHash("sha256").update(buffer).digest("hex").slice(0, 32);
    const relative = "playstation-media/" + digest + ".webp";
    const target = path.join(root, relative);
    if (!await exists(target)) {
      const temporary = target + "." + process.pid + ".tmp";
      await writeFile(temporary, buffer);
      await rename(temporary, target);
    }
    return relative;
  }

  async function download(candidate, kind) {
    if (!candidate || Date.now() >= stopAt) return null;
    const source = safePlaystationImage(candidate.url);
    if (!source) return null;
    const response = await fetcher(source, {
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(Math.max(1, Math.min(15000, stopAt - Date.now())))
    });
    if (!response.ok) throw new Error("image-http-" + response.status);
    const raw = Buffer.from(await response.arrayBuffer());
    if (!raw.length || raw.length > 12 * 1024 * 1024) throw new Error("image-size");
    const image = sharp(raw, { limitInputPixels: 30_000_000 });
    const metadata = await image.metadata();
    if (!metadata.width || !metadata.height) throw new Error("image-invalid");
    let outputBuffer;
    if (kind === "square") outputBuffer = await image.resize(640, 640, { fit: "cover", position: "centre" }).webp({ quality: 86 }).toBuffer();
    else if (kind === "portrait") outputBuffer = await image.resize(720, 1080, { fit: "inside", withoutEnlargement: true }).webp({ quality: 87 }).toBuffer();
    else outputBuffer = await image.resize(1600, 900, { fit: "inside", withoutEnlargement: true }).webp({ quality: 87 }).toBuffer();
    return { path: await save(outputBuffer), source, role: candidate.role };
  }

  const queue = [];
  for (const game of state.games) {
    const old = oldById.get(game.gameId);
    const oldArt = old?.artwork || game.artwork || {};
    const selected = selectPlaystationArtwork(game);
    const next = { ...oldArt };
    const checked = Date.parse(oldArt.checkedAt || "");
    const canRetry = force || !Number.isFinite(checked) || now - checked >= RETRY_MS;
    const dueForRefresh = force || !Number.isFinite(checked) || now - checked >= ARTWORK_CHECK_MS;
    for (const kind of ["square", "portrait", "wide"]) {
      const candidate = selected[kind];
      const oldPath = oldArt[kind];
      const oldSource = oldArt[kind + "Source"];
      const oldExists = validPath(oldPath) && await exists(path.join(root, oldPath));
      if (oldExists && candidate && oldSource === candidate.url && !dueForRefresh) {
        next[kind] = oldPath;
        next[kind + "Source"] = oldSource;
        next[kind + "Role"] = oldArt[kind + "Role"] || candidate.role;
        stats.reused++;
        continue;
      }
      if (oldExists && candidate && oldSource === candidate.url && !force) {
        next[kind] = oldPath;
        next[kind + "Source"] = oldSource;
        next[kind + "Role"] = oldArt[kind + "Role"] || candidate.role;
        stats.reused++;
        continue;
      }
      if (!candidate) {
        if (!oldExists) stats.missing++;
        continue;
      }
      if (!canRetry && !oldExists) {
        stats.missing++;
        continue;
      }
      queue.push({ game, kind, candidate, next, oldPath: oldExists ? oldPath : null, oldSource });
    }
    game.artwork = next;
    game.artwork.checkedAt = new Date(now).toISOString();
  }

  let cursor = 0;
  const concurrency = Math.max(1, Math.min(6, options.concurrency ?? 4));
  const workers = Array.from({ length: concurrency }, async () => {
    while (cursor < queue.length && Date.now() < stopAt) {
      const item = queue[cursor++];
      try {
        const result = await download(item.candidate, item.kind);
        if (result) {
          item.next[item.kind] = result.path;
          item.next[item.kind + "Source"] = result.source;
          item.next[item.kind + "Role"] = result.role;
          stats.downloaded++;
          stats.roleCoverage[result.role] = (stats.roleCoverage[result.role] || 0) + 1;
        }
      } catch {
        stats.failed++;
        if (item.oldPath) {
          item.next[item.kind] = item.oldPath;
          if (item.oldSource) item.next[item.kind + "Source"] = item.oldSource;
        }
      }
      item.game.artwork = item.next;
    }
  });
  await Promise.all(workers);

  for (const game of state.games) {
    const art = game.artwork || {};
    for (const kind of ["square", "portrait", "wide"]) {
      if (validPath(art[kind]) && await exists(path.join(root, art[kind]))) stats[kind]++;
    }
    game.artwork = art;
  }
  stats.coveredSquare = stats.square;
  stats.coveredPortrait = stats.portrait;
  stats.coveredWide = stats.wide;
  return stats;
}
