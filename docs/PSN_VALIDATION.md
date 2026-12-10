# PlayStation first-pass validation

This is an isolated, read-only PSN validation path. It does not add PS games to the shared library, modify Xbox or Nintendo snapshots, or create a scheduled PSN sync.

## Mobile connection

1. In Playlog Manage, open PlayStation.
2. Copy the NPSSO URL and open it in the same mobile browser where you sign in to PlayStation.
3. Copy the `npsso` value from the JSON response and paste it into Playlog.
4. Playlog sends it directly to the existing Cloudflare Worker over HTTPS. The Worker exchanges it immediately and never writes NPSSO to KV, GitHub, browser storage, or logs.

The Worker verifies the account by reading the PS4/PS5 played-game list, trophy-title catalogue, and one sample title's trophy groups and earned-trophy timestamps. It returns only a normalized preview to the unlocked Playlog UI.

## Credential storage

Only the PSN refresh token is retained, encrypted in the existing Cloudflare KV namespace using AES-GCM and a domain-separated HKDF key derived from the existing Worker GitHub Actions secret. The account subject is stored as a SHA-256 digest for account-mismatch protection. Access tokens and NPSSO are not persisted. Rotating the Worker GitHub Actions secret invalidates this PSN credential envelope, just as it does the Nintendo credential envelope.

## Scope and limitations

- The PSN API used here is undocumented / community-documented, not a Sony public developer API.
- The first pass covers PS4 and PS5 played-game records and a sample trophy set. It is not a production sync or a full trophy-catalogue import.
- Playtime is lifetime total with first/last played timestamps; this endpoint does not establish a complete historical daily playtime ledger.
- The refresh token has a finite lifetime. The interface displays the expiry when returned by Sony; reauthentication may eventually be required.
- No automatic polling, production archive writes, Xbox/Nintendo data changes, or public game-list publication occur in this stage.
