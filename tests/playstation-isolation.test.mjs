import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
test("PlayStation uses a distinct dispatch-only collection workflow and dispatches Pages after independent checkpoint",async()=>{
 const s=await readFile(".github/workflows/playstation-sync.yml","utf8");
 assert.match(s,/workflow_dispatch:/);assert.doesNotMatch(s,/^\s+schedule:/m);assert.match(s,/data\/playstation-live/);assert.doesNotMatch(s,/public\/vault\.json|public\/status\.json/);
 assert.match(s,/gh workflow run pages\.yml/);
});
test("PS snapshot uses its own staging path and bypasses service-worker cache",async()=>{
 const v=await readFile("src/vault.ts","utf8"),sw=await readFile("public/sw.js","utf8"),p=await readFile(".github/workflows/pages.yml","utf8");
 assert.match(v,/playstation-vault\.json/);assert.match(v,/normalizePlayStationLibrary/);assert.match(sw,/playstation-vault/);assert.match(p,/publish-playstation-assets/);
});
test("Hourly Cloudflare bridge dispatches PSN independently and excludes manual, recovery and boundary runs",async()=>{
 const s=await readFile(".github/workflows/sync.yml","utf8");
 const job=s.split("  dispatch_playstation:\n")[1]?.split("\n  sync:\n")[0];
 assert.ok(job);assert.match(job,/github.event_name == 'workflow_dispatch'/);
 assert.match(job,/inputs.force_sweep != 'true'/);
 assert.match(job,/inputs.request_id == ''/);
 assert.match(job,/inputs.sync_mechanism == 'cloudflare'/);
 assert.match(job,/continue-on-error: true/);
 assert.match(job,/gh workflow run playstation-sync\.yml/);
 assert.doesNotMatch(job,/needs:|secrets\.|PSN_ACCESS_TOKEN/);
});
