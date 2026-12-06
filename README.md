# Rubik Dễ Hiểu

A lightweight Vietnamese Rubik helper that runs as a static website. Open `index.html` from a local web server or deploy the files to any static host.

## What it supports

- Sticker-by-sticker manual color entry for 2×2, 3×3, 4×4, and 5×5 cubes.
- On-device photo recognition: choose a face, upload one or more clear photos or capture them with the camera, crop each face, and vote across the center plus four inset areas of each sticker. Review and manually correct every face before solving. Images remain in the browser and are never uploaded to a server.
- Automatic face progression: once every sticker on a face has a color, the next incomplete face is selected in U, R, F, D, L, B order.
- Automatic move-by-move solving for 2×2–5×5: optimal search for 2×2, `cubejs` for 3×3, and verified reduction for 4×4–5×5. Larger-cube solutions may be long and include inner-layer turns.
- Physical-state validation before a solution is shown. The app replays every generated solution internally and rejects impossible color arrangements rather than inventing moves.
- Beginner-facing move notation and permission, invalid-state, and offline guidance.

Photo recognition is a visual aid, not a guarantee: it samples the center and inset areas of each sticker and can misread colors under shadows, glare, unusual lighting, perspective, or when the crop does not align with the face. It does not detect face orientation or automatically assemble all six sides. For multiple photos, files are processed in selection order, starting at the selected face; use the displayed face order for every size so the solver receives the correct orientation. Inspect the detected grid and correct any uncertain cells. Unknown or dark samples are left blank rather than guessed.

For 4×4 and 5×5, carefully check the assigned face order and every detected sticker before solving. Photo recognition does not determine face orientation; the solver will reject a color-balanced but physically impossible state. Big-cube solutions can require many steps and turns of inner layers.

The 2×2 and 4×4–5×5 solver core is based on the MIT-licensed [FIXCUBE](https://github.com/LuisGuevaraGtz/fixcube) project, pinned under `vendor/fixcube/`; its license is included in the deployed site. The 3×3 `cubejs` solver is loaded from esm.sh and requires an internet connection the first time it is used.

Run `npm ci`, `npm test`, and `npm run build` to build the static site into `dist/`. Camera access requires user permission and a secure browser context (HTTPS or localhost).
