import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { safePlaystationImage, selectPlaystationArtwork, cachePlaystationArtwork } from "../tools/playstation-artwork.mjs";

const squareUrl = "https://image.api.playstation.com/vulcan/master.jpg";
const portraitUrl = "https://image.api.playstation.com/vulcan/portrait.jpg";
const wideUrl = "https://image.api.playstation.com/vulcan/wide.jpg";
const candidates = [
  { url: "https://image.api.playstation.com/vulcan/screenshot.jpg", role: "SCREENSHOT" },
  { url: squareUrl, role: "MASTER" },
  { url: portraitUrl, role: "PORTRAIT_BANNER" },
  { url: wideUrl, role: "GAMEHUB_COVER_ART" }
];

test("PlayStation artwork sources are restricted to trusted HTTPS Sony image hosts", () => {
  assert.equal(safePlaystationImage(squareUrl), squareUrl);
  assert.equal(safePlaystationImage("http://image.api.playstation.com/insecure.jpg"), null);
  assert.equal(safePlaystationImage("https://evil.example/cover.jpg"), null);
  assert.equal(safePlaystationImage("https://image.api.playstation.com.evil.example/cover.jpg"), null);
  assert.equal(safePlaystationImage("https://user:pass@image.api.playstation.com/cover.jpg"), null);
});

test("artwork role ranking distinguishes square, portrait cover and landscape detail assets", () => {
  assert.deepEqual(selectPlaystationArtwork({ artworkCandidates: candidates }), {
    square: { url: squareUrl, role: "MASTER" },
    portrait: { url: portraitUrl, role: "PORTRAIT_BANNER" },
    wide: { url: wideUrl, role: "GAMEHUB_COVER_ART" }
  });
  const fallback = selectPlaystationArtwork({
    imageUrl: "https://image.api.playstation.com/icon.jpg",
    artworkCandidates: [{ url: "https://image.api.playstation.com/banner.jpg", role: "FOUR_BY_THREE_BANNER" }]
  });
  assert.equal(fallback.square.role, "FOUR_BY_THREE_BANNER");
  assert.equal(fallback.wide.role, "FOUR_BY_THREE_BANNER");
});

test("cache writes independent content-addressed WebP assets and retains old art on failed refresh", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "playstation-art-test-"));
  try {
    const png = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#315577" } }).png().toBuffer();
    const state = { games: [{ gameId: "playstation:concept:123", artworkCandidates: candidates }] };
    const calls = [];
    const fetcher = async url => {
      calls.push(url);
      return new Response(png, { status: 200, headers: { "content-type": "image/png" } });
    };
    const first = await cachePlaystationArtwork(state, null, root, {
      fetcher, now: Date.parse("2026-12-10T00:00:00Z"), budgetMs: 30000
    });
    assert.equal(first.square, 1);
    assert.equal(first.portrait, 1);
    assert.equal(first.wide, 1);
    assert.equal(first.downloaded, 3);
    assert.equal(calls.length, 3);
    const artwork = state.games[0].artwork;
    assert.match(artwork.square, /^playstation-media\/[a-f0-9]{32}\.webp$/);
    assert.match(artwork.portrait, /^playstation-media\/[a-f0-9]{32}\.webp$/);
    assert.match(artwork.wide, /^playstation-media\/[a-f0-9]{32}\.webp$/);
    assert.equal(artwork.squareRole, "MASTER");
    assert.equal(artwork.portraitRole, "PORTRAIT_BANNER");
    assert.equal(artwork.wideRole, "GAMEHUB_COVER_ART");
    const square = await sharp(await readFile(path.join(root, artwork.square))).metadata();
    assert.equal(square.width, 640);
    assert.equal(square.height, 640);

    const reusedState = { games: [{ ...state.games[0], artworkCandidates: candidates }] };
    const reused = await cachePlaystationArtwork(reusedState, state, root, {
      fetcher: async () => { throw new Error("should reuse"); },
      now: Date.parse("2026-12-11T00:00:00Z")
    });
    assert.equal(reused.downloaded, 0);
    assert.equal(reused.square, 1);
    assert.equal(reused.portrait, 1);
    assert.equal(reused.wide, 1);

    const forcedState = { games: [{ ...state.games[0], artworkCandidates: candidates }] };
    const failed = await cachePlaystationArtwork(forcedState, state, root, {
      force: true, fetcher: async () => { throw new Error("offline"); },
      now: Date.parse("2026-12-12T00:00:00Z")
    });
    assert.equal(failed.failed, 3);
    assert.equal(forcedState.games[0].artwork.square, artwork.square);
    assert.equal(forcedState.games[0].artwork.portrait, artwork.portrait);
    assert.equal(forcedState.games[0].artwork.wide, artwork.wide);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("failed new artwork retries after a day despite hourly scans, successful roles refresh after seven days",async()=>{
 const root=await mkdtemp(path.join(tmpdir(),"ps-art-retry-"));
 const start=Date.parse("2026-12-01T00:00:00Z"),day=86400000;
 const png=await sharp({create:{width:64,height:64,channels:3,background:"#445566"}}).png().toBuffer();
 let calls=[];
 const run=async(previous,now,fail=false)=>{
  const next={games:[{gameId:"new",artworkCandidates:candidates}]};
  const stats=await cachePlaystationArtwork(next,previous,root,{now,concurrency:1,fetcher:async url=>{calls.push(url);if(fail)throw Error("offline");return new Response(png);}});
  return {next,stats};
 };
 try{
  let {next}=await run(null,start,true);assert.equal(calls.length,3);
  for(let h=1;h<24;h++){const result=await run(next,start+h*3600000);next=result.next;}
  assert.equal(calls.length,3);
  let result=await run(next,start+day);assert.equal(result.stats.downloaded,3);next=result.next;
  for(let d=2;d<8;d++){result=await run(next,start+d*day);assert.equal(result.stats.downloaded,0);next=result.next;}
  result=await run(next,start+8*day);assert.equal(result.stats.downloaded,3);
 }finally{await rm(root,{recursive:true,force:true});}
});
test("new PlayStation square and detail assets precede old periodic refreshes",async()=>{
 const root=await mkdtemp(path.join(tmpdir(),"ps-art-priority-"));
 const old={gameId:"old",artworkCandidates:candidates},fresh={gameId:"new",artworkCandidates:candidates.map(c=>({...c,url:c.url+"?new=1"}))};
 const calls=[],png=await sharp({create:{width:64,height:64,channels:3,background:"#445566"}}).png().toBuffer();
 try{
  await cachePlaystationArtwork({games:[old,fresh]},{games:[old]},root,{concurrency:1,fetcher:async url=>{calls.push(url);return new Response(png);}});
  assert.ok(calls[0].endsWith("new=1"));assert.ok(calls[1].endsWith("new=1"));
  assert.equal(calls.length,6);
 }finally{await rm(root,{recursive:true,force:true});}
});

test("PlayStation repairs a corrupted archived role even during its refresh cooldown",async()=>{
 const root=await mkdtemp(path.join(tmpdir(),"ps-corrupt-")),now=Date.now();
 const {writeFile}=await import('node:fs/promises');
 const png=await sharp({create:{width:80,height:120,channels:3,background:"#334455"}}).png().toBuffer();
 try{
  const first={games:[{gameId:"new",artworkCandidates:candidates}]};
  await cachePlaystationArtwork(first,null,root,{now,fetcher:async()=>new Response(png)});
  const square=first.games[0].artwork.square;await writeFile(path.join(root,square),'corrupt');
  const next={games:[{gameId:"new",artworkCandidates:candidates}]};
  const calls=[];const stats=await cachePlaystationArtwork(next,first,root,{now:now+1000,fetcher:async url=>{calls.push(url);return new Response(png);}});
  assert.equal(stats.invalidFiles,1);assert.deepEqual(calls,[squareUrl]);assert.equal(next.games[0].artwork.square,square);
  assert.equal((await sharp(await readFile(path.join(root,square))).metadata()).format,'webp');
 }finally{await rm(root,{recursive:true,force:true});}
});
