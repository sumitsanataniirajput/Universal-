# Orrery Atlas

A browser-based, Three.js exploration of our Solar System, the Milky Way, and selected nearby exoplanet systems.

## Features

- Three.js scenes with damped orbit controls, soft Sun lighting, shadow maps, textured worlds, ring systems, moons, and ambient star fields.
- A procedural, edge-on Milky Way backdrop deliberately framed beyond the Sun in the Solar System overview.
- A simulation clock with pause, slow motion, survey speed, fast-forward, and time-lapse presets. Camera transitions and ambient effects remain smooth when orbital time is paused.
- Clickable worlds and stars with data-led detail panels, keyboard navigation, and responsive desktop/mobile controls.
- A wider Milky Way atlas and nearby exoplanet system views.

## Run locally

```sh
npm ci
npm run dev -- --host 0.0.0.0
```

For a production build:

```sh
npm run build
npm run preview -- --host 0.0.0.0
```

The Vite build is bundled into a self-contained `dist/index.html` for simple static hosting, including Vercel.

## Scientific scale note

Body textures, orbital periods, inclinations, axial tilts, and displayed physical facts are based on astronomical references in the app's data. The rendered sizes and orbital distances are intentionally compressed and adjusted for an explorable scene; the simulation is not a strict scale model. At the default 1× clock, one modeled Earth year takes 46 seconds.
