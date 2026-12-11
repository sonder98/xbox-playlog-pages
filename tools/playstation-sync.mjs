import { readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { encryptVault, decryptVault } from "../src/crypto.ts";
import { readPsnLibrary } from "./playstation-sync-api.mjs";
import { mergePlaystationState } from "./playstation-library-model.mjs";
import { cachePlaystationArtwork } from "./playstation-artwork.mjs";

async function main() {
  const file = process.argv[2];
  const password = process.env.APP_PASSWORD || "";
  const nextPassword = process.env.NEW_APP_PASSWORD || password;
  const accessToken = process.env.PSN_ACCESS_TOKEN || "";
  const accountHash = process.env.PSN_ACCOUNT_HASH || "";
  if (!file || password.length < 8 || nextPassword.length < 8 || !accessToken || !/^[a-f0-9]{64}$/i.test(accountHash)) {
    throw new Error("PlayStation sync configuration missing.");
  }

  let previous = null;
  let envelope;
  try { envelope = JSON.parse(await readFile(file, "utf8")); }
  catch (error) { if (error.code !== "ENOENT") throw new Error("PlayStation checkpoint unreadable; not replacing."); }
  if (envelope) {
    try { previous = await decryptVault(envelope, password); }
    catch {
      if (nextPassword === password) throw new Error("PlayStation checkpoint cannot be decrypted; not replacing.");
      previous = await decryptVault(envelope, nextPassword);
    }
  }

  const source = await readPsnLibrary(accessToken, fetch, {
    trophyLanguage: "zh-Hans",
    onProgress: progress => {
      if (progress.stage === "trophies") process.stdout.write("PlayStation trophy details: " + progress.completed + "/" + progress.total + "\r");
    }
  });
  const hasChinese = value => typeof value === "string" && /[\u3400-\u9fff]/u.test(value);
  const coverage = {
    trophyListNames: source.trophyTitles.map(item => item.trophyTitleName).filter(Boolean),
    groupNames: source.trophyTitles.flatMap(item => (item.groups || []).map(group => group.name).filter(Boolean)),
    trophyNames: source.trophyTitles.flatMap(item => (item.trophies || []).map(trophy => trophy.trophyName).filter(Boolean)),
    trophyDescriptions: source.trophyTitles.flatMap(item => (item.trophies || []).map(trophy => trophy.trophyDetail).filter(Boolean))
  };
  const coverageSummary = Object.fromEntries(Object.entries(coverage).map(([key, values]) => [key, {
    chinese: values.filter(hasChinese).length,
    total: values.length
  }]));
  console.log("PlayStation zh-Hans simplified Chinese trophy localization coverage: " + JSON.stringify(coverageSummary));
  const state = mergePlaystationState(previous, source, { accountHash, now: new Date(source.fetchedAt), mechanism: process.env.PLAYSTATION_SYNC_MECHANISM });
  const artwork = await cachePlaystationArtwork(state, previous, path.dirname(file), {
    force: process.env.PLAYSTATION_FORCE_ARTWORK === "true"
  });
  state.artworkDiagnostics = artwork;
  if (state.syncHistory.length) state.syncHistory[0].artwork = {
    square: artwork.square, portrait: artwork.portrait, wide: artwork.wide,
    downloaded: artwork.downloaded, failed: artwork.failed
  };

  const next = await encryptVault(state, nextPassword, 2);
  if (!isDeepStrictEqual(await decryptVault(next, nextPassword), state)) {
    throw new Error("PlayStation encryption round-trip failed; checkpoint not replaced.");
  }
  await writeFile(file + ".tmp", JSON.stringify(next), { mode: 0o600 });
  await rename(file + ".tmp", file);
  console.log("\nPlayStation sync successful: " + state.games.length + " games, " +
    state.totalTitleIds + " title IDs, " + state.trophyTitles.length + " trophy lists.");
  console.log("PlayStation lifetime hours: " + state.totalPlaytimeHours);
  console.log("PlayStation artwork coverage: " + JSON.stringify(artwork));
  console.log("PSN daily playtime is not inferred from lifetime totals; cumulative samples were saved for future comparison.");
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "PlayStation sync failed.");
  process.exitCode = 1;
});
