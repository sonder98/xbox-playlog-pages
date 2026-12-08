import test from "node:test";
import assert from "node:assert/strict";
import {isAllowedNintendoProbeOrigin} from "../tools/nintendo-play-activity-origin.mjs";

test("accepts HTTPS same-origin requests without assuming a Codespaces hostname suffix", () => {
  assert.equal(isAllowedNintendoProbeOrigin("https://codespace-8080.app.github.dev", "same-origin"), true);
  assert.equal(isAllowedNintendoProbeOrigin("https://codespace-8080.githubpreview.dev", "same-origin"), true);
  assert.equal(isAllowedNintendoProbeOrigin("https://private-forwarded-host.example", "same-origin"), true);
});

test("rejects insecure, cross-site, missing, or malformed origins", () => {
  assert.equal(isAllowedNintendoProbeOrigin("http://codespace-8080.app.github.dev", "same-origin"), false);
  assert.equal(isAllowedNintendoProbeOrigin("https://attacker.example", "cross-site"), false);
  assert.equal(isAllowedNintendoProbeOrigin("https://attacker.example", "same-site"), false);
  assert.equal(isAllowedNintendoProbeOrigin("", "same-origin"), false);
  assert.equal(isAllowedNintendoProbeOrigin("null", "same-origin"), false);
  assert.equal(isAllowedNintendoProbeOrigin("https://example.test/path", "same-origin"), false);
});
