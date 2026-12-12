import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile, rename } from "node:fs/promises";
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
import {verifyWebp} from '../scripts/artwork-integrity.mjs';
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
  const stats = { games: state.games.length, square: 0, portrait: 0, wide: 0, downloaded: 0, reused: 0, failed: 0, missing: 0, roleCoverage: {}, invalidFiles: 0 };

  const verified=new Map();
  function available(relative){if(!validPath(relative))return false;if(!verified.has(relative)){const ok=verifyWebp(path.join(root,relative),true);verified.set(relative,ok);if(!ok)stats.invalidFiles++;}return verified.get(relative);}
  async function save(buffer) {
    await mkdir(output, { recursive: true });
    const digest = createHash("sha256").update(buffer).digest("hex").slice(0, 32);
    const relative = "playstation-media/" + digest + ".webp";
    const target = path.join(root, relative);
    if (!verifyWebp(target,true)) {
      const temporary = target + "." + randomUUID() + ".tmp";
      await writeFile(temporary, buffer);
      await rename(temporary, target);
    }
    verified.set(relative,true);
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
    for (const kind of ["square", "portrait", "wide"]) {
      const candidate = selected[kind];
      const oldPath = oldArt[kind];
      const oldSource = oldArt[kind + "Source"];
      const oldExists = available(oldPath);
      // Track checks and failures per image role, not per hourly sync.
      // Existing legacy assets inherit their previous check timestamp once;
      // missing files without a real attempt remain immediately eligible.
      const checkedAt = oldArt[kind + "CheckedAt"] || (oldExists ? oldArt.checkedAt : undefined);
      if(checkedAt)next[kind + "CheckedAt"]=checkedAt;
      const checked=Date.parse(checkedAt||"");
      const dueForRefresh=force||!Number.isFinite(checked)||now-checked>=ARTWORK_CHECK_MS;
      const attempted=Date.parse(oldArt[kind+"AttemptedAt"]||"");
      const sameAttempt=oldArt[kind+"AttemptedSource"]===candidate?.url;
      const canRetry=force||!!oldPath&&!oldExists||!sameAttempt||!Number.isFinite(attempted)||now-attempted>=RETRY_MS;
      if(!oldExists){delete next[kind];delete next[kind+"Source"];delete next[kind+"Role"];}
      if (oldExists && candidate && oldSource === candidate.url && !dueForRefresh) {
        next[kind] = oldPath;
        next[kind + "Source"] = oldSource;
        next[kind + "Role"] = oldArt[kind + "Role"] || candidate.role;
        stats.reused++;
        continue;
      }
      if (!candidate) {
        if (!oldExists) {
          delete next[kind];
          delete next[kind + "Source"];
          delete next[kind + "Role"];
          stats.missing++;
        }
        continue;
      }
      if (!canRetry) {
        if(!oldExists)stats.missing++;
        continue;
      }
      const priority=!old?(kind==="square"?0:1):!oldExists?(kind==="square"?2:3):4;
      queue.push({ game, kind, candidate, next, oldPath: oldExists ? oldPath : null, oldSource, priority });
    }
    game.artwork = next;
  }

  queue.sort((a,b)=>a.priority-b.priority);
  let cursor = 0;
  const concurrency = Math.max(1, Math.min(6, options.concurrency ?? 4));
  const workers = Array.from({ length: concurrency }, async () => {
    while (cursor < queue.length && Date.now() < stopAt) {
      const item = queue[cursor++];
      try {
        item.next[item.kind+'AttemptedAt']=new Date(now).toISOString();
        item.next[item.kind+'AttemptedSource']=item.candidate.url;
        const result = await download(item.candidate, item.kind);
        if (result) {
          item.next[item.kind] = result.path;
          item.next[item.kind + "Source"] = result.source;
          item.next[item.kind + "Role"] = result.role;
          item.next[item.kind + "CheckedAt"] = new Date(now).toISOString();
          item.next.checkedAt = new Date(now).toISOString();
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
      if (available(art[kind])) stats[kind]++;
    }
    game.artwork = art;
  }
  stats.coveredSquare = stats.square;
  stats.coveredPortrait = stats.portrait;
  stats.coveredWide = stats.wide;
  return stats;
}
