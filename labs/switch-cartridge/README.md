# Switch Cartridge Lab

Isolated branch prototype, not wired into Playlog main or production data. Open the standalone page through a local HTTP server: from the repository root, run `python3 -m http.server 8080` and open `http://localhost:8080/labs/switch-cartridge/`. External assets and Three.js require network access.

Two layouts share one selected game and one shelf. A replaces the cover, B retains the cover and places the shelf directly under the game title. The seven games, dates, cartridge codes and time values are demo samples, not verified physical ownership or real Playlog records. The horizontal cover in B is a placeholder treatment of source art, not the current production wide cover.

## Source and fidelity

NSVault revision `926a4619c609652d25760079ba692b606cd2dfb9` by GuLu-Mi: https://github.com/GuLu-Mi/NSVault . Vendor MIT notice retained. The original mobile canvas renderer, reflected raster, card tilt/spacing/scale mathematics, striped gloss, 3D viewer, wear shader and original GLB meshes are used. Adapted shell size to match the phone recording, desktop drag/wheel, standalone state, and CORS for remote images. Models and demo art are loaded from their original repository; art and trademarks are not covered by the code license. Before production integration replace game art with approved existing Playlog assets, verify generation metadata and license/attribution, and obtain a true side-by-side visual comparison on iOS Safari.

No changes to production routes, build configuration, workflows, sync, vault, credentials, or database.

The reference recording is a third-party 小黑盒 shelf that credits NSVault; the red logo-strip treatment has been reconstructed on the upstream canvas face and is used identically in the mirrored and 360° views. The actual shared NSVault geometry remains unchanged. Hosted separately via the dedicated `switch-cartridge-lab` Cloudflare Worker, which serves the pinned lab files and allowlisted original assets, without access to Playlog production services. Do not use production sync or deploy workflows for this branch.

## Swipe direction

The lab explicitly maps a leftward finger drag to the next card entering from the right, and a rightward finger drag to the previous card entering from the left. Vertical page scrolling remains browser-native. Run `node --test labs/switch-cartridge/gesture.test.mjs` to verify both directions and flick clamping.
