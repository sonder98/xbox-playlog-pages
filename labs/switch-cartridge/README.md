# Switch Cartridge Lab

Isolated branch prototype, not wired into Playlog main or production data. Open the standalone page through a local HTTP server: from the repository root, run `python3 -m http.server 8080` and open `http://localhost:8080/labs/switch-cartridge/`. External assets and Three.js require network access.

Two layouts share one selected game and one shelf. A replaces the cover, B retains the cover and places the shelf directly under the game title. The seven games, dates, cartridge codes and time values are demo samples, not verified physical ownership or real Playlog records. The horizontal cover in B is a placeholder treatment of source art, not the current production wide cover.

## Source and fidelity

NSVault revision `926a4619c609652d25760079ba692b606cd2dfb9` by GuLu-Mi: https://github.com/GuLu-Mi/NSVault . Vendor MIT notice retained. The original mobile canvas renderer, reflected raster, card rendering foundation, striped gloss, 3D viewer, wear shader and original GLB meshes are used. Adapted shell size to match the phone recording, desktop drag/wheel, standalone state, and CORS for remote images. Models and demo art are loaded from their original repository; art and trademarks are not covered by the code license. Before production integration replace game art with approved existing Playlog assets, verify generation metadata and license/attribution, and obtain a true side-by-side visual comparison on iOS Safari.

No changes to production routes, build configuration, workflows, sync, vault, credentials, or database.

The reference recording is a third-party 小黑盒 shelf that credits NSVault; the red logo-strip treatment has been reconstructed on the upstream canvas face and is used identically in the mirrored and 360° views. The original NSVault 360° mesh geometry remains unchanged. The gallery pose is adapted separately to the third-party reference: outward-facing side walls, lower and smaller flank cards, and one continuous signed-distance path. Hosted separately via the dedicated `switch-cartridge-lab` Cloudflare Worker, which serves the pinned lab files and allowlisted original assets, without access to Playlog production services. Do not use production sync or deploy workflows for this branch.

## Swipe direction

The lab explicitly maps a leftward finger drag to the next card entering from the right, and a rightward finger drag to the previous card entering from the left. Vertical page scrolling remains browser-native. Run `node --test labs/switch-cartridge/gesture.test.mjs` to verify both directions and flick clamping.

## Gallery motion

The gallery does not use the upstream inward-facing cover-flow yaw. For positive distance (right of center) yaw is positive, exposing the left wall; negative distance mirrors that pose. Flank scale is 0.74 and the vertical offset is 6% of face height. The exact angles are estimated from the reference screenshots; confirm on device. All positions and yaw values are continuous functions of scroll position, without anchor resets. 360° inspection is unchanged.

## Gallery performance

Native touch scroll and snap are restored; desktop mouse drag remains custom. The seven lab rasters are warmed and kept mounted; far cards share one compositor translation and only the two near-center poses change each frame. Game metadata and calendar are committed at scroll end (with a debounce fallback). The gallery geometry and 360° view remain unchanged. The finite warm cache is specific to this seven-card prototype; production libraries need a bounded prefetch window.

## V5 editions and cover provenance
Eight sample titles use the pinned NSVault catalog subset in edition.js. Existing complete face assets are reused when available, otherwise a catalog art URL supplies a generated label. The hosted lab proxies only allowlisted catalog artwork. Digital and unknown types are square display cards (not actual vouchers), and digital inspection uses a thin two-sided CSS object; physical inspection retains the original GLB. Demo choices are illustrative; local manual selections are stored by stable catalog ID. Production game IDs, cached official art and independently verified ownership must be mapped during integration. No data is written to the production library. HAC/BEE device activity and catalog availability do not establish ownership. Digital generation is manual and a missing catalog edition never automatically upgrades ownership.

## V5.1 thin download-card edge
The V5 square cards inherited the cartridge backing displacement (12% of shell width). Use a separate thin edge (0.9% of shell width) and a lighter silhouette with a cut-out hanging hole. Keep V4 track geometry, native touch, raster caching and physical edges intact. The flat 360° view uses 2px side strips and masked front/back faces, without broad drop shadows. Version edits invalidate the cached pose so edge type changes immediately. Device-side visual verification remains necessary.

## V6 release-candidate UI
Gallery controls and visible hints are removed: swipe or mouse-drag, tap a side card to center it, tap the centered card to inspect, and use the exit button visible only in inspection. Keyboard arrows and Enter remain available. Edition editing is moved entirely into the lab's standalone management dialog (search, confirmation filter, five-type schema). The existing local demo choices remain compatible; no production data or sync is used. Production placement A/B and independently persistent account-level configuration still need confirmation and integration before release.
