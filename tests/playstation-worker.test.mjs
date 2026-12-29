import test from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign, webcrypto } from "node:crypto";
import worker, { verifyGitHubActionsOidc } from "../cloudflare-sync/scheduler.mjs";

const secret = "fixture-cloudflare-worker-secret";
const subject = "psn-account-fixture";
const accountHash = createHash("sha256").update(subject).digest("hex");
const oidcWorkflow = "sonder98/xbox-playlog-pages/.github/workflows/playstation-sync.yml@refs/heads/main";

function makeOidc(privateKey, kid, overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", kid })).toString("base64url");
  const claims = {
    iss: "https://token.actions.githubusercontent.com",
    aud: "playlog-psn-sync",
    repository: "sonder98/xbox-playlog-pages",
    ref: "refs/heads/main",
    workflow_ref: oidcWorkflow,
    iat: now,
    exp: now + 300,
    ...overrides
  };
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const input = header + "." + payload;
  return input + "." + sign("RSA-SHA256", Buffer.from(input), privateKey).toString("base64url");
}

async function encryptRefreshToken(value) {
  const material = await webcrypto.subtle.importKey("raw", new TextEncoder().encode(secret), "HKDF", false, ["deriveKey"]);
  const key = await webcrypto.subtle.deriveKey({
    name: "HKDF", hash: "SHA-256",
    salt: new TextEncoder().encode("xbox-playlog-psn-auth-v1"),
    info: new TextEncoder().encode("psn-refresh-token")
  }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await webcrypto.subtle.encrypt({
    name: "AES-GCM", iv,
    additionalData: new TextEncoder().encode("xbox-playlog:psn-refresh-token:v1")
  }, key, new TextEncoder().encode(value));
  return JSON.stringify({
    version: 1,
    iv: Buffer.from(iv).toString("base64url"),
    ciphertext: Buffer.from(ciphertext).toString("base64url")
  });
}

function fakeKv(values = new Map()) {
  return {
    values,
    async get(key) { return values.get(key) ?? null; },
    async put(key, value) { values.set(key, String(value)); },
    async delete(key) { values.delete(key); }
  };
}

test("PlayStation token handoff is restricted to the exact GitHub OIDC audience and workflow", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const kid = "playstation-oidc-fixture";
  const jwk = publicKey.export({ format: "jwk" });
  const valid = makeOidc(privateKey, kid);
  const jwksFetch = async () => Response.json({ keys: [{ ...jwk, kid }] });
  const claims = await verifyGitHubActionsOidc(valid, jwksFetch, Math.floor(Date.now() / 1000), {
    audience: "playlog-psn-sync", workflowRef: oidcWorkflow
  });
  assert.equal(claims.workflow_ref, oidcWorkflow);
  await assert.rejects(verifyGitHubActionsOidc(makeOidc(privateKey, kid, { aud: "playlog-nintendo-sync" }), jwksFetch,
    Math.floor(Date.now() / 1000), { audience: "playlog-psn-sync", workflowRef: oidcWorkflow }), /not authorized/);
  await assert.rejects(verifyGitHubActionsOidc(makeOidc(privateKey, kid, {
    workflow_ref: "sonder98/xbox-playlog-pages/.github/workflows/sync.yml@refs/heads/main"
  }), jwksFetch, Math.floor(Date.now() / 1000), {
    audience: "playlog-psn-sync", workflowRef: oidcWorkflow
  }), /not authorized/);
});

test("Worker refreshes PSN credentials, checks account identity, rotates refresh token and returns no persisted access token", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const kid = "playstation-token-handoff-fixture";
  const jwk = publicKey.export({ format: "jwk" });
  const oidc = makeOidc(privateKey, kid);
  const idToken = "e30." + Buffer.from(JSON.stringify({ sub: subject })).toString("base64url") + ".signature";
  const kv = fakeKv(new Map([
    ["psn:refresh-token", await encryptRefreshToken("old-refresh-token")],
    ["psn:metadata", JSON.stringify({ subjectHash: accountHash, connectedAt: "2026-12-01T00:00:00.000Z" })]
  ]));
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const target = String(url);
    calls.push({ target, init });
    if (target.includes("/.well-known/jwks")) return Response.json({ keys: [{ ...jwk, kid }] });
    if (target.endsWith("/oauth/token")) {
      const body = String(init.body || "");
      assert.match(body, /grant_type=refresh_token/);
      assert.match(body, /refresh_token=old-refresh-token/);
      return Response.json({
        access_token: "short-lived-psn-access-token",
        refresh_token: "rotated-refresh-token",
        id_token: idToken,
        expires_in: 3600,
        refresh_token_expires_in: 5184000
      });
    }
    throw new Error("Unexpected outbound request " + target);
  };
  const request = new Request("https://worker.example/api/psn/internal/access-token", {
    headers: { Authorization: "Bearer " + oidc }
  });
  const response = await worker.fetch(request, {
    NINTENDO_AUTH: kv, GITHUB_ACTIONS_TOKEN: secret, __testFetch: fetchImpl
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.accessToken, "short-lived-psn-access-token");
  assert.equal(body.accountHash, accountHash);
  assert.ok(body.refreshTokenExpiresAt);
  assert.equal(kv.values.has("psn:access-token"), false);
  assert.notEqual(await kv.get("psn:refresh-token"), null);
  assert.equal((await kv.get("psn:refresh-token")).includes("rotated-refresh-token"), false);
  assert.equal((await kv.get("psn:refresh-token")).includes("old-refresh-token"), false);
  const metadata = JSON.parse(await kv.get("psn:metadata"));
  assert.equal(metadata.subjectHash, accountHash);
  assert.ok(metadata.lastTokenIssuedAt);
  assert.equal(calls.filter(call => call.target.endsWith("/oauth/token")).length, 1);
});

test("Worker rejects the wrong workflow, missing credentials and account changes before issuing an access token", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const kid = "playstation-denial-fixture";
  const jwk = publicKey.export({ format: "jwk" });
  const fetchImpl = async url => {
    if (String(url).includes("/.well-known/jwks")) return Response.json({ keys: [{ ...jwk, kid }] });
    throw new Error("Sony must not be called for rejected identities");
  };
  const kv = fakeKv(new Map([
    ["psn:refresh-token", await encryptRefreshToken("fixture-refresh-token")],
    ["psn:metadata", JSON.stringify({ subjectHash: accountHash })]
  ]));
  const wrongWorkflow = new Request("https://worker.example/api/psn/internal/access-token", {
    headers: { Authorization: "Bearer " + makeOidc(privateKey, kid, {
      workflow_ref: "sonder98/xbox-playlog-pages/.github/workflows/sync.yml@refs/heads/main"
    }) }
  });
  assert.equal((await worker.fetch(wrongWorkflow, { NINTENDO_AUTH: kv, GITHUB_ACTIONS_TOKEN: secret, __testFetch: fetchImpl })).status, 401);

  const noCredential = new Request("https://worker.example/api/psn/internal/access-token", {
    headers: { Authorization: "Bearer " + makeOidc(privateKey, kid) }
  });
  const emptyKv = fakeKv();
  assert.equal((await worker.fetch(noCredential, { NINTENDO_AUTH: emptyKv, GITHUB_ACTIONS_TOKEN: secret, __testFetch: fetchImpl })).status, 404);

  const mismatchedIdToken = "e30." + Buffer.from(JSON.stringify({ sub: "different-psn-account" })).toString("base64url") + ".signature";
  const mismatchFetch = async (url, init = {}) => {
    if (String(url).includes("/.well-known/jwks")) return Response.json({ keys: [{ ...jwk, kid }] });
    if (String(url).endsWith("/oauth/token")) return Response.json({
      access_token: "must-not-be-issued",
      refresh_token: "rotated-but-wrong-account",
      id_token: mismatchedIdToken,
      refresh_token_expires_in: 5184000
    });
    throw new Error("Unexpected request");
  };
  const mismatchKv = fakeKv(new Map([
    ["psn:refresh-token", await encryptRefreshToken("fixture-refresh-token")],
    ["psn:metadata", JSON.stringify({ subjectHash: accountHash })]
  ]));
  const validRequest = new Request("https://worker.example/api/psn/internal/access-token", {
    headers: { Authorization: "Bearer " + makeOidc(privateKey, kid) }
  });
  const mismatchResponse = await worker.fetch(validRequest, {
    NINTENDO_AUTH: mismatchKv, GITHUB_ACTIONS_TOKEN: secret, __testFetch: mismatchFetch
  });
  assert.equal(mismatchResponse.status, 409);
  assert.equal((await mismatchResponse.json()).error.includes("identity changed"), true);
});

test("PlayStation sync dispatch requires the unlocked archive proof and targets only the isolated manual workflow", async () => {
  const ownerProof = "a".repeat(64);
  const ownerDigest = createHash("sha256").update(ownerProof).digest("hex");
  const kv = fakeKv(new Map([
    ["nintendo:owner-proof-digest", ownerDigest],
    ["psn:refresh-token", "encrypted-psn-refresh-envelope"]
  ]));
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return new Response(null, { status: 204 });
  };
  const requestId = "12345678-1234-4234-8234-123456789abc";
  const request = new Request("https://worker.example/api/psn/sync/dispatch", {
    method: "POST",
    headers: { Origin: "https://sonder98.github.io", "Content-Type": "application/json" },
    body: JSON.stringify({ ownerProof, requestId })
  });
  const response = await worker.fetch(request, {
    NINTENDO_AUTH: kv, GITHUB_ACTIONS_TOKEN: secret, __testFetch: fetchImpl
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, requestId });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.github.com/repos/sonder98/xbox-playlog-pages/actions/workflows/playstation-sync.yml/dispatches");
  const payload = JSON.parse(calls[0].init.body);
  assert.equal(payload.ref, "main");
  assert.equal(payload.inputs.request_id, requestId);
  assert.equal(payload.inputs.force_artwork, "false");

  const denied = await worker.fetch(new Request("https://worker.example/api/psn/sync/dispatch", {
    method: "POST",
    headers: { Origin: "https://sonder98.github.io", "Content-Type": "application/json" },
    body: JSON.stringify({ requestId })
  }), {
    NINTENDO_AUTH: kv, GITHUB_ACTIONS_TOKEN: secret, __testFetch: fetchImpl
  });
  assert.equal(denied.status, 401);
  assert.equal(calls.length, 1);
});

test("PSN migrates a legacy refresh token without rotation and reads it after a simulated PAT replacement",async()=>{
 const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 const kid="psn-dedicated-key-fixture",jwk=publicKey.export({format:"jwk"});
 const idToken="e30."+Buffer.from(JSON.stringify({sub:subject})).toString("base64url")+".signature";
 const kv=fakeKv(new Map([["psn:refresh-token",await encryptRefreshToken("unchanged-token")],["psn:metadata",JSON.stringify({subjectHash:accountHash})]]));
 const fetchImpl=async(url,init={})=>{
  if(String(url).includes("/.well-known/jwks"))return Response.json({keys:[{...jwk,kid}]});
  assert.match(String(init.body),/refresh_token=unchanged-token/);
  return Response.json({access_token:"access-fixture",id_token:idToken});
 };
 const dedicated="a".repeat(64);
 const invoke=(pat,key=dedicated)=>worker.fetch(new Request("https://worker.example/api/psn/internal/access-token",{headers:{Authorization:"Bearer "+makeOidc(privateKey,kid)}}),{NINTENDO_AUTH:kv,GITHUB_ACTIONS_TOKEN:pat,PLAYLOG_AUTH_ENCRYPTION_KEY:key,__testFetch:fetchImpl});
 assert.equal((await invoke(secret)).status,200);
 const migrated=await kv.get("psn:refresh-token");
 assert.equal(JSON.parse(migrated).version,2);
 assert.ok(!migrated.includes("unchanged-token"));
 assert.equal((await invoke("new-pat-fixture")).status,200);
 assert.equal(await kv.get("psn:refresh-token"),migrated);
 assert.equal((await invoke("new-pat-fixture","b".repeat(64))).status,502);
 assert.equal(await kv.get("psn:refresh-token"),migrated);
});


test("PSN connection status is a read-only KV check and never calls Sony", async () => {
  const ownerProof = "c".repeat(64);
  const ownerDigest = createHash("sha256").update(ownerProof).digest("hex");
  const connectedAt = "2026-12-01T00:00:00.000Z";
  const lastVerifiedAt = "2026-12-28T10:00:00.000Z";
  const refreshTokenExpiresAt = "2027-01-01T00:00:00.000Z";
  const kv = fakeKv(new Map([
    ["nintendo:owner-proof-digest", ownerDigest],
    ["psn:refresh-token", "encrypted-psn-refresh-envelope"],
    ["psn:metadata", JSON.stringify({
      connectedAt,
      lastVerifiedAt,
      games: 126,
      trophyTitles: 87,
      refreshTokenExpiresAt
    })]
  ]));
  const outbound = [];
  const request = new Request("https://worker.example/api/psn/auth/status", {
    method: "POST",
    headers: {
      Origin: "https://sonder98.github.io",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ ownerProof })
  });
  const response = await worker.fetch(request, {
    NINTENDO_AUTH: kv,
    GITHUB_ACTIONS_TOKEN: secret,
    __testFetch: async (...args) => { outbound.push(args); throw new Error("Sony must not be contacted"); }
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    connected: true,
    connectedAt,
    lastVerifiedAt,
    games: 126,
    trophyTitles: 87,
    refreshTokenExpiresAt
  });
  assert.equal(outbound.length, 0);
});
