# Nintendo Play Activity verification

## Browser-only delivery (preferred)

This experiment is isolated on `experiment/nintendo-play-activity-probe` and is not merged into `main`. No local Git, GitHub Desktop, Node.js, or terminal setup is required. The browser-only flow uses GitHub Codespaces as a temporary cloud computer.

Open this link while signed in to GitHub:

[Create the Nintendo verification Codespace](https://github.com/codespaces/new?repo=sonder98%2Fxbox-playlog-pages&ref=experiment%2Fnintendo-play-activity-probe&devcontainer_path=.devcontainer%2Fnintendo-probe%2Fdevcontainer.json)

GitHub will show a Codespaces creation screen. Select the configured devcontainer and create it. Node 22 and the web server are preconfigured; port 8080 is forwarded privately and the verification page opens automatically. If it does not, open the forwarded port 8080 from the Codespaces Ports panel.

## User steps

1. Open the Codespaces link above and create the cloud environment. No local installation is needed.
2. Read and accept the consent notice on the verification page.
3. Generate the Nintendo Account sign-in link and sign in on Nintendo's official domain.
4. On the final `Select this person` button, copy the link address (right-click on desktop, long-press on mobile).
5. Paste the `npf...://auth#session_token_code=...` callback into the verification page and submit.
6. Review the game count, platform distribution, total minutes, first/last play times, recent daily-history coverage, daily response field diagnostics, and missing fields.
7. Expand the unified Nintendo Switch game inventory to inspect every resolved game, its source Title IDs, lifetime minutes, play days, and first/last play time. Cross-platform exact-name matches are shown as candidates only; they are not automatically merged.
8. Optionally copy the redacted aggregate report. A separate, explicit action copies the full game inventory including names and title IDs; only use it if you intend to share that library information.

After reviewing the result, close the browser tab and delete the Codespace from GitHub **Settings → Codespaces** (or the Codespaces page) to remove the temporary cloud environment. The code does not save any Nintendo credential to a file.

## Credential handling

- Nintendo password entry occurs only on `accounts.nintendo.com`; it is not sent to the verification page.
- The callback's one-time authorization code and PKCE verifier are submitted over HTTPS to the same-origin Node service running in the private Codespace.
- The service exchanges the code and derives the short-lived token, fetches Play Activity once, returns only the report, and clears its token references in a `finally` block.
- The service does not log request bodies or tokens and does not write them to GitHub, the Xbox Playlog vault, a database, a file, or persistent storage.
- GitHub Codespaces infrastructure may process basic request metadata under its own service policies. This is disclosed on the page before the user consents.
- Session/access tokens are never returned to the browser. The page stores only the short-lived PKCE state/verifier in tab-scoped `sessionStorage`, which is cleared after success or when the tab is closed.
- No analytics or third-party scripts are loaded by the verification page.

## API and limitations

Nintendo does not publish a third-party developer API for Play Activity. This test uses the undocumented Nintendo Account authorization flow and the Play Activity endpoint used by Nintendo's app, based on the experimental community SDK `robtme/nintendo-go`.

Returned fields are summarized locally in the browser:
- Per-title Title ID, title name, image presence, lifetime minutes, total played days, and first/last play timestamps.
- HAC and BEE source rows are normalized into one Nintendo Switch platform. Same Title ID rows from different source systems are combined; duplicate snapshots from the same source system are deduplicated.
- Different Title IDs are not merged automatically. Exact normalized same-name matches are shown as candidates and require an explicit reviewed identity-map entry with a sum/max playtime policy.
- Recent per-day title entries and their minutes, plus response-key/date-value diagnostics when the date field cannot be parsed (the API only returns a limited recent window).
- Missing-field counts, hidden-title count, and a small recent-title sample.

The test is read-only, one-shot, and does not persist game data. The aggregate-copy action excludes game names and title IDs; the separate full-inventory copy is opt-in and includes them. The endpoint requires an HTTPS Origin and the browser's `Sec-Fetch-Site: same-origin` marker (without assuming a particular Codespaces hostname suffix), validates the OAuth state when returned, caps the request body and upstream response, uses request timeouts, and returns no token material.

## Local fallback

The original Node 22 CLI remains available at `tools/nintendo-play-activity-probe.mjs` for maintainers who prefer local execution. It is not required for the browser flow.
