# Nintendo Play Activity verification

## Current delivery

The experiment is isolated on `experiment/nintendo-play-activity-probe` and is not merged into `main`. The preferred account test is the browser-based EdgeOne preview page, not a local CLI.

The preview contains only:
- A static, noindex authorization/report page.
- One same-origin EdgeOne Function at `/api/nintendo-probe`.
- No Xbox snapshot, vault, production database, or scheduled sync.

The preview deployment workflow runs only when the experiment branch changes. It deploys to the EdgeOne **preview** environment; the GitHub Pages production site and Xbox sync workflow are not changed.

## User steps

1. Open the preview URL from the successful GitHub Actions run.
2. Read and accept the consent notice on the page.
3. Generate the Nintendo Account sign-in link and sign in on Nintendo's official domain.
4. On the final `Select this person` button, copy the link address (right-click on desktop, long-press on mobile).
5. Paste the `npf...://auth#session_token_code=...` callback into the preview page and submit.
6. Review the game count, platform distribution, total minutes, first/last play times, recent daily-history coverage, missing fields, and recent game samples.
7. Optionally copy the redacted aggregate report. The copy action omits game names.

## Credential handling

- Nintendo password entry occurs only on `accounts.nintendo.com`; it is not sent to this page.
- The callback's one-time authorization code and PKCE verifier are submitted over HTTPS to the same-origin EdgeOne Function.
- The function exchanges the code and derives the short-lived token, fetches Play Activity once, returns only the report, and clears its token references in a `finally` block.
- The function does not log request bodies or tokens and does not write them to GitHub, the Xbox Playlog vault, a database, a file, or persistent storage.
- EdgeOne's infrastructure may process basic request metadata under its own service policies. This is disclosed on the page before the user consents.
- Session/access tokens are never returned to the browser. The page stores only the short-lived PKCE state/verifier in tab-scoped `sessionStorage`, which is cleared after success or when the tab is closed.
- No analytics or third-party scripts are loaded by the probe page.

## API and limitations

Nintendo does not publish a third-party developer API for Play Activity. This test uses the undocumented Nintendo Account authorization flow and the Play Activity endpoint used by Nintendo's app, based on the experimental community SDK `robtme/nintendo-go`.

Returned fields are summarized locally in the browser:
- Per-title Title ID, title name, platform/device type, image presence, lifetime minutes, first/last play timestamps.
- Recent per-day title entries and their minutes (the API only returns a limited recent window).
- Missing-field counts and a small recent-title sample.

The test is read-only, one-shot, and does not persist game data. The endpoint requires same-origin POST, validates the OAuth state when returned, caps the request body and upstream response, uses request timeouts, and returns no token material.

## Local fallback

The original Node 22 CLI remains available at `tools/nintendo-play-activity-probe.mjs` for maintainers who prefer local execution. It is not required for the browser flow.
