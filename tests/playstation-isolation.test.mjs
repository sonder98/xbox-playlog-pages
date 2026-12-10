import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("PlayStation data sync remains manual-only and never publishes the live Pages application", async () => {
  const workflow = await readFile(".github/workflows/playstation-sync.yml", "utf8");
  assert.match(workflow, /workflow_dispatch:/);
  assert.doesNotMatch(workflow, /^\s+schedule:/m);
  assert.doesNotMatch(workflow, /^\s+push:/m);
  assert.match(workflow, /data\/playstation-live/);
  assert.doesNotMatch(workflow, /pages\.yml|gh workflow run pages|public\/vault\.json|public\/status\.json/);
});

test("PlayStation pipeline changes do not wire PS games into the current production UI", async () => {
  const main = await readFile("src/main.tsx", "utf8");
  const dashboard = await readFile("src/dashboard.tsx", "utf8");
  const data = await readFile("src/data.ts", "utf8");
  assert.doesNotMatch(main, /playstation-library-model|playstation-vault/);
  assert.doesNotMatch(dashboard, /playstation-vault|playstation-library-model/);
  assert.doesNotMatch(data, /PlayStationGame|playstation:concept/);
});
