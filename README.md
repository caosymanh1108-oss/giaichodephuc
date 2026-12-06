# Rubik Dễ Hiểu

A lightweight Vietnamese Rubik helper that runs as a static website. Open `index.html` from a local web server or deploy the files to any static host.

## What it supports

- Sticker-by-sticker manual color entry for 2×2, 3×3, 4×4, and 5×5 cubes.
- On-device photo recognition: choose a face, upload one or more clear photos or capture them with the camera, crop each face, and vote across the center plus four inset areas of each sticker. Review and manually correct every face before solving. Images remain in the browser and are never uploaded to a server.
- Automatic face progression: once every sticker on a face has a color, the next incomplete face is selected in U, R, F, D, L, B order.
- Automatic validation and a move-by-move 3×3 solution using the `cubejs` 1.3.2 solver loaded from esm.sh. The app verifies the returned moves solve the entered facelet state before showing them.
- Beginner-facing move notation and permission, invalid-state, and offline guidance.

Photo recognition is a visual aid, not a guarantee: it samples the center and inset areas of each sticker and can misread colors under shadows, glare, unusual lighting, perspective, or when the crop does not align with the face. It does not detect face orientation or automatically assemble all six sides. For multiple photos, files are processed in selection order, starting at the selected face; use the displayed face order for 3×3 so the solver receives the correct orientation. Inspect the detected grid and correct any uncertain cells. Unknown or dark samples are left blank rather than guessed.

Automatic solving for 2×2, 4×4, and 5×5 is not implemented. Those sizes can be recognized and entered, but the app does not generate a solution for them.

Camera access requires user permission and a secure browser context (HTTPS or localhost). The 3×3 solver is downloaded on demand and requires an internet connection the first time it is used.
