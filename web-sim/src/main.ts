// Aurbis web-sim entry point.
//   default     -> flight simulation (Milestone 2: orbital globe, exterior lensing, unfolding)
//   ?view=geo   -> Milestone 1 side-by-side geography viewer
//   ?seed=N     -> geography seed

import * as THREE from 'three';
import { FlightController, type Bookmark } from './controls/flightController';
import { Cosmology, DEFAULT_COSMOLOGY } from './math/cosmology';
import { DEFAULT_GEOGRAPHY, Geography } from './math/geography';
import { Unfolding } from './math/unfold';
import { type Vec3, add, normalize, scale } from './math/vec';
import { BODIES, SpaceAScene } from './scenes/spaceA';
import { bakeGeoTextures } from './terrain/geoTextures';
import { Hud } from './ui/hud';

const params = new URLSearchParams(location.search);

if (params.get('view') === 'geo') {
  void import('./debug/geoViewer');
} else {
  startSimulation();
}

function startSimulation(): void {
  const seed = Number(params.get('seed') ?? DEFAULT_GEOGRAPHY.seed) | 0;
  const cosmo = new Cosmology(DEFAULT_COSMOLOGY);
  const geo = new Geography({ ...DEFAULT_GEOGRAPHY, seed });
  const unfold = new Unfolding(cosmo);
  const tex = bakeGeoTextures(geo);
  console.info(`[aurbis] geography baked in ${tex.bakeMs.toFixed(0)} ms`);

  const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const spaceA = new SpaceAScene(cosmo, tex);
  const R = cosmo.R;
  const spire = geo.landmarks.find((l) => l.id === 'spire')!;
  const spireA = cosmo.horizonPointFromPlane(spire.x, spire.z);
  const above = (dir: Vec3, d: number): Vec3 => scale(normalize(dir), R + d);

  const bookmarks: Bookmark[] = [
    { name: 'Orbit', eye: [5200, 3400, 6400], lookAt: [0, 0, 0] },
    { name: 'Rim lensing', eye: add(scale(normalize(BODIES[0].position), -3600), [260, 380, 0]), lookAt: [0, 0, 0] },
    { name: 'Approach', eye: above([0.15, 1, 0.25], 700), lookAt: [0, 0, 0], up: [0, 0, -1] },
    { name: 'Unfolding', eye: above([0.05, 1, 0.1], 120), lookAt: [0, R * 0.6, 0], up: [0, 0, -1] },
    { name: 'Skim', eye: above([0.02, 1, 0.04], 6), lookAt: [spireA[0], R + 2, spireA[2]] },
  ];

  const flight = new FlightController(cosmo, canvas, bookmarks[0]);
  const hud = new Hud(
    bookmarks.map((b) => b.name),
    {
      onBookmark: (i) => {
        flight.auto = false;
        hud.setAuto(false);
        flight.jump(bookmarks[i]);
      },
      onAuto: (on) => {
        flight.auto = on;
      },
    },
  );
  flight.bindTouch(hud.stick, hud.knob, hud.up, hud.down, hud.boost);

  const resize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    spaceA.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    spaceA.camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  let last = performance.now();
  let fps = 60;
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    fps += (1 / Math.max(dt, 1e-4) - fps) * 0.05;

    flight.update(dt);
    const s = unfold.state(flight.eye);
    const drawH = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
    spaceA.update(s, flight.orientation, drawH);
    renderer.render(spaceA.scene, spaceA.camera);

    hud.update({
      space: 'A',
      d: s.d,
      u: s.u,
      rEff: s.rEff,
      lambda: cosmo.jacobianToB(scale(normalize(flight.eye), R)).lambda,
      lens: spaceA.lensG,
      speed: flight.speed,
      fps,
    });
  });
}
