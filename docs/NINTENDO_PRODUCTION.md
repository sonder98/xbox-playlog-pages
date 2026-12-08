# Nintendo production integration

Rollback baseline: branch rollback/pre-nintendo-production-20261208 (e99e4f8). Do not rewind data/nintendo-live when rolling back application code. Sync and publishing of Xbox data remain independent. Nintendo's separate encrypted file is copied into each Pages artifact after the reusable frontend shell is saved/restored. The browser decrypts independently with the already unlocked application password and never mixes Nintendo records into the Xbox archive. Nintendo errors leave the last local encrypted checkpoint usable. The scheduled Nintendo workflow requests a Pages data-only publication after a successful sync.

Library uses platform logo filters, four icon achievement filters, red duration bars normalized to the longest Nintendo title, and the existing Xbox presentation. Recent games and overview totals include both libraries. Nintendo detail uses the existing modal and monthly calendar starting November 2026; missing dates are not inferred. Global heatmap uses recorded daily minutes; Nintendo-only days are red and use duration only. Xbox achievement-only features remain Xbox-specific.

Artwork uses Nintendo-returned HTTPS URLs on Nintendo domains, caches WebP by content hash, and uses an actual landscape source if present. If only square imagery is available, the existing blurred-background detail layout is used; no synthetic or unrelated hero artwork. Image failures are isolated. Managed sync uses the existing browser PAT authorization. Nintendo sync history is independent and encrypted.

Nintendo API remains undocumented. Real-account first sync passed; long-term session-token expiration and schedule reliability need continued observation. The production sync reports actual image coverage and lifetime minutes.
