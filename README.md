# Aurbis

A non-Euclidean cosmology prototype inspired by the metaphysics of *The Elder Scrolls*, specifically the Second Era Reman Mananaut expeditions.

In Aurbis a planet is not a solid ball. It is a compact spherical projection of an infinite plane:

- **Approach.** The curvature unfolds into flat, walkable terrain as you come closer.
- **Crossing.** Past the horizon the frame reverses, and you stand on the plane under an ordinary day/night sky.
- **The sky.** Nirn, Masser, Secunda and the other god-planets hang in that sky with true parallax.

**Try it in the browser:** https://letzik.github.io/TESCosmos/ (WebGL2; a desktop GPU is recommended).

The full scope, the math and the design decisions live in [`BRIEF.md`](BRIEF.md).

## Tracks

| Track | Path | Status |
|---|---|---|
| **A: interactive reference simulation.** TypeScript, Vite, Three.js, GLSL ES 3.00 (WebGL2). | [`web-sim/`](web-sim) | Working |
| **B: procedural Skyrim SE/AE mod pipeline.** Python, TESAnnwyn, xEdit, Community Shaders HLSL, an SKSE plugin. | `pipeline/` | Planned |

## What the simulation does

**The mapping**

- Φ is a sphere inversion that maps the planet (Space A) onto the infinite plane (Space B). It is conformal everywhere, and frames and velocities are carried through its Jacobian exactly.
- Unfolding uses a family of Möbius maps, so the globe flattens smoothly into the plane as you descend.
- Lensing around the planet is weak and fades with distance.

**The crossing.** Going A → B → A is seamless, and retracing the same path back returns you with zero drift.

**The Mundus star system, after the lore**

- Julianos is the home plane. The eight Divines' planes are there, with Masser and Secunda as dead moons.
- The twelve zodiac signs and the wandering Serpent.
- Stars are holes in the firmament, and Magnus is the largest of them.
- You can fly voyages out to the firmament.

**Many planes.** Every plane is visitable and hands over to the next one seamlessly. The sphere follows the observer, so a far walk across a plane stays consistent with the view from orbit.

**The Wheel.** The Aedric planes lie in one plane, as spokes from Nirn. Their Towers stand at the spokes' roots.

**Nirn** is the one finite ball:

- Its Tamriel is traced from the current in-game world map.
- The eight Towers stand at their lore sites.
- It has an atmosphere, and you can land on it.

## Running it

You need Node.js 20 or newer.

```sh
cd web-sim
npm install
npm run dev        # open the printed localhost URL
```

| Command | What it does |
|---|---|
| `npm test` | Math, unfolding, consistency and lore-structure tests (vitest) |
| `npm run typecheck` | Type-check the project |
| `npm run build` | Production build into `web-sim/dist` |

URL options:

- `?seed=N` changes the geography seed.
- `?view=geo` opens the Milestone 1 side-by-side debug viewer.

## Controls

| Input | Action |
|---|---|
| Click | Capture the pointer and fly |
| WASD | Move |
| Space, C / Ctrl | Up, down |
| Shift | Boost |
| Q / E | Roll |
| Mouse wheel | Speed |
| 1–9 | Bookmarks (all 20 are on the bar at the bottom) |
| `[` / `]` | Time −1 h / +1 h |
| P | Pause time |
| K | Star chart |
| V | Tower-sight (the Wheel and its spokes) |
| T / G / X | Pick a target / autopilot to it / clear |

Touch devices get a joystick, drag-to-look and thrust buttons.

## Credits

- The lore follows *The Elder Scrolls* (Bethesda Softworks / ZeniMax Media) and Michael Kirkbride's writings, mostly through [UESP](https://en.uesp.net). This is a non-commercial fan project, not affiliated with Bethesda or ZeniMax.
- Texture and map sources are listed in [`web-sim/public/textures/ATTRIBUTION.md`](web-sim/public/textures/ATTRIBUTION.md):
  - NASA/USGS public-domain maps for Masser and Secunda;
  - a coarse coastline mask traced from the ESO map of Tamriel.
