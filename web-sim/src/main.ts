// Aurbis web-sim entry point.
//   default     -> flight simulation across Space A (Mundus) and Space B (planetary plane)
//   ?view=geo   -> Milestone 1 side-by-side geography viewer
//   ?seed=N     -> geography seed

import * as THREE from 'three';
import { FlightController, type Bookmark } from './controls/flightController';
import { Cosmology, DEFAULT_COSMOLOGY } from './math/cosmology';
import { DEFAULT_GEOGRAPHY, Geography } from './math/geography';
import { DayCycle } from './math/daycycle';
import { Unfolding } from './math/unfold';
import { type Vec3, add, normalize, scale, sub } from './math/vec';
import { SpaceAView } from './scenes/spaceA';
import { SpaceBView } from './scenes/spaceB';
import { World } from './scenes/world';
import { BODIES, FIRMAMENT_RADIUS, toLocal } from './cosmos/mundus';
import { StarChartOverlay } from './cosmos/starChart';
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
  const day = new DayCycle(10);
  const tex = bakeGeoTextures(geo);
  console.info(`[aurbis] geography baked in ${tex.bakeMs.toFixed(0)} ms`);

  const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const world = new World(cosmo, tex);
  const viewA = new SpaceAView(world);
  const viewB = new SpaceBView(world);

  const R = cosmo.R;
  const lm = (id: string) => geo.landmarks.find((l) => l.id === id)!;
  const spire = lm('spire');
  const mesa = lm('mesa');
  const spireA = cosmo.horizonPointFromPlane(spire.x, spire.z);
  const above = (dir: Vec3, d: number): Vec3 => scale(normalize(dir), R + d);
  const groundB = (x: number, z: number) => Math.max(geo.height(x, z), 0);

  // Bookmarks are built when chosen: Space A positions are Julianos-local, and the sky turns with
  // the day, so views of other bodies are aimed at their current positions. `hour` sets the time.
  const nirnNow = () => toLocal([0, 0, 0], day.hours);
  const bookmarkDefs: { name: string; hour?: number; make: () => Bookmark }[] = [
    { name: 'Orbit', make: () => ({ name: 'Orbit', space: 'A', eye: [5200, 3400, 6400], lookAt: [0, 0, 0] }) },
    {
      name: 'Rim lensing',
      make: () => ({ name: 'Rim lensing', space: 'A', eye: add(scale(normalize(nirnNow()), -3600), [260, 380, 0]), lookAt: [0, 0, 0] }),
    },
    { name: 'Approach', make: () => ({ name: 'Approach', space: 'A', eye: above([0.15, 1, 0.25], 700), lookAt: [0, 0, 0], up: [0, 0, -1] }) },
    { name: 'Skim', make: () => ({ name: 'Skim', space: 'A', eye: above([0.02, 1, 0.04], 6), lookAt: [spireA[0], R + 2, spireA[2]] }) },
    { name: 'Under the sky', make: () => ({ name: 'Under the sky', space: 'B', eye: [20, cosmo.skyHeight - 4, 40], lookAt: [spire.x, 60, spire.z] }) },
    { name: 'Sky', make: () => ({ name: 'Sky', space: 'B', eye: [60, groundB(60, 80) + 40, 80], lookAt: [600, groundB(60, 80) + 520, -500] }) },
    {
      name: 'Mesa',
      make: () => ({ name: 'Mesa', space: 'B', eye: [mesa.x + 120, groundB(mesa.x + 120, mesa.z - 90) + 30, mesa.z - 90], lookAt: [mesa.x - 900, 260, mesa.z + 400] }),
    },
    {
      name: 'Night sky',
      hour: 23,
      make: () => ({ name: 'Night sky', space: 'B', eye: [60, groundB(60, 80) + 40, 80], lookAt: [-400, groundB(60, 80) + 700, 900] }),
    },
    {
      name: 'Mundus',
      make: () => ({ name: 'Mundus', space: 'A', eye: toLocal([60000, 150000, 210000], day.hours), lookAt: nirnNow() }),
    },
  ];
  const jumpTo = (i: number) => {
    const def = bookmarkDefs[i];
    if (def.hour !== undefined) day.totalHours = Math.floor(day.totalHours / 24) * 24 + def.hour;
    flight.auto = false;
    flight.jump(def.make());
  };

  const flight = new FlightController(cosmo, canvas, bookmarkDefs[0].make(), { ground: groundB, landing: [60, 80] });
  const hud = new Hud(
    bookmarkDefs.map((b) => b.name),
    {
      onBookmark: jumpTo,
      onAuto: (on) => {
        flight.auto = on;
      },
      onTimeShift: (h) => day.shift(h),
      onTimePause: () => (day.paused = !day.paused),
      onTimeRate: (r) => (day.rate = r),
    },
  );
  flight.bindTouch(hud.stick, hud.knob, hud.up, hud.down, hud.boost);
  if (import.meta.env.DEV) Object.assign(window, { aurbis: { flight, cosmo, unfold, world, day } });
  const chart = new StarChartOverlay();
  flight.onCross = (space) => hud.flash(space === 'B' ? 'Crossed the horizon → Space B' : 'Crossed the sky → Space A');

  const resize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    world.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    world.camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  let last = performance.now();
  let fps = 60;
  const size = new THREE.Vector2();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    fps += (1 / Math.max(dt, 1e-4) - fps) * 0.05;

    flight.update(dt);
    day.update(dt);
    world.setSky(day.hours, day.totalHours, day.moonSpin);
    const drawH = renderer.getDrawingBufferSize(size).y;
    let u: number;
    let lens = 0;
    let rEff = Infinity;
    let lambda: number;
    if (flight.space === 'A') {
      const s = unfold.state(flight.eye);
      viewA.update(s, flight.orientation, drawH);
      u = s.u;
      lens = viewA.lensG;
      rEff = s.rEff;
      lambda = cosmo.jacobianToB(scale(normalize(flight.eye), R)).lambda;
    } else {
      viewB.update(flight.eye, flight.orientation, drawH);
      u = 1;
      lambda = 1 / cosmo.jacobianToA(flight.eye).lambda;
    }
    renderer.render(world.scene, world.camera);

    // Star chart: directions from the eye to firmament points / bodies, in render space.
    const inB = flight.space === 'B';
    const origin: Vec3 = inB ? cosmo.toA(flight.eye) : flight.eye;
    const toB = inB ? cosmo.jacobianToB(origin) : null;
    const dirTo = (pLocal: Vec3): Vec3 => {
      const d = normalize(sub(pLocal, origin));
      return toB ? toB.rotate(d) : d;
    };
    chart.draw(
      world.camera,
      (dirM) => dirTo(toLocal(scale(dirM, FIRMAMENT_RADIUS), day.hours)),
      (name) => {
        const b = BODIES.find((x) => x.name === name);
        return b ? dirTo(toLocal(b.position, day.hours)) : null;
      },
    );

    hud.setAuto(flight.auto);
    hud.update({ space: flight.space, d: flight.horizonDistance, u, rEff, lambda, lens, speed: flight.speed, fps, time: day.label, paused: day.paused });
  });
}
