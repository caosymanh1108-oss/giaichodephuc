# Rubik Dễ Hiểu

A lightweight Vietnamese Rubik helper that runs as a static website. Open `index.html` from a local web server or deploy the files to any static host.

## What it supports

- Sticker-by-sticker manual color entry for 2×2, 3×3, 4×4, and 5×5 cubes.
- Image uploads and on-demand camera capture as private visual references. Photos are not analyzed or sent to a server; users enter the colors themselves.
- Automatic validation and a move-by-move 3×3 solution using the `cubejs` 1.3.2 solver loaded from esm.sh. The app verifies the returned moves solve the entered facelet state before showing them.
- Beginner-facing move notation and permission, invalid-state, and offline guidance.

Automatic solving for 2×2, 4×4, and 5×5 is not implemented. Those sizes can be recorded and checked for color counts, but the app does not generate a solution for them.

Camera access requires user permission and a secure browser context (HTTPS or localhost). The 3×3 solver is downloaded on demand and requires an internet connection the first time it is used.
