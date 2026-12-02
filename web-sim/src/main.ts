// Aurbis web-sim entry point.
//   default     -> flight simulation across Space A (Mundus) and Space B (planetary plane)
//   ?view=geo   -> Milestone 1 side-by-side geography viewer
//   ?seed=N     -> geography seed

import * as THREE from 'three';
import { FlightController, type Bookmark } from './controls/flightController';
import { Cosmology, DEFAULT_COSMOLOGY } from './math/cosmology';
import { DEFAULT_GEOGRAPHY } from './math/geography';
import { DayCycle } from './math/daycycle';
import { Unfolding } from './math/unfold';
import { type Vec3, add, normalize, scale, sub } from './math/vec';
import { SpaceAView } from './scenes/spaceA';
import { SpaceBView } from './scenes/spaceB';
import { SpaceNView } from './scenes/spaceN';
import { NIRN, TOWERS, bakeNirn, lonLatToDir, nirnSample } from './worlds/nirn';
import { World } from './scenes/world';
import { BODIES, FIRMAMENT_RADIUS } from './cosmos/mundus';
import { WorldManager } from './worlds/manager';
import type { PlaneWorld } from './worlds/planeWorld';
import { planeByName } from './worlds/registry';
import { reanchor } from './worlds/anchor';
import { holeApproachPoint, holeOf, pickStar, starByName, visibleHoles } from './cosmos/catalogue';
import { SLIPSTREAM_DEPTH, slipstreamDepth } from './cosmos/voyage';
import { HOLE_COUNT } from './scenes/world';
import { StarChartOverlay } from './cosmos/starChart';
import { WHEEL_AXIS, wheelPoint } from './cosmos/wheel';
import { Hud } from './ui/hud';

const params = new URLSearchParams(location.search);

if (params.get('view') === 'geo') {
  void import('./debug/geoViewer');
} else {
  void startSimulation();
}

async function startSimulation(): Promise<void> {
  const seed = Number(params.get('seed') ?? DEFAULT_GEOGRAPHY.seed) | 0;
  const cosmo = new Cosmology(DEFAULT_COSMOLOGY);
  const worlds = await WorldManager.create(seed);
  const julianos = planeByName('Julianos')!;
  const geo = worlds.geography(julianos)!;
  const unfold = new Unfolding(cosmo);
  const day = new DayCycle(10);
  const tex = worlds.terrainTextures(julianos)!;

  const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const nirnTex = bakeNirn();
  console.info(`[aurbis] charted Nirn in ${nirnTex.bakeMs.toFixed(0)} ms`);
  const world = new World(cosmo, tex, worlds, nirnTex);
  const viewN = new SpaceNView(world);
  world.setTerrain(julianos);
  const activate = (p: PlaneWorld) => {
    worlds.active = p;
    world.setTerrain(p);
  };
  const viewA = new SpaceAView(world);
  const viewB = new SpaceBView(world);

  const R = cosmo.R;
  const lm = (id: string) => geo.landmarks.find((l) => l.id === id)!;
  const spire = lm('spire');
  const mesa = lm('mesa');
  const spireA = cosmo.horizonPointFromPlane(spire.x, spire.z);
  const above = (dir: Vec3, d: number): Vec3 => scale(normalize(dir), R + d);
  const groundB = (x: number, z: number) => Math.max(geo.height(x, z), 0);
  const moonGround = (name: string) => worlds.ground(planeByName(name)!, 60, 80);

  // Bookmarks are built when chosen: Space A positions are Julianos-local, and the sky turns with
  // the day, so views of other bodies are aimed at their current positions. `hour` sets the time.
  const nirnNow = () => julianos.toLocal([0, 0, 0], day.totalHours);
  const nearPlane = (name: string, dist: number, side: Vec3): Bookmark => {
    const p = planeByName(name)!;
    const eye = add(p.def.centreM, scale(normalize(side), p.def.radius * dist));
    return { name, space: 'M', eye, lookAt: p.def.centreM };
  };
  // `hour` is Julianos time; `localHour` sets the bookmark plane's own time of day.
  const bookmarkDefs: { name: string; hour?: number; localHour?: number; plane?: string; wheel?: boolean; make: () => Bookmark }[] = [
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
    { name: 'Masser', make: () => nearPlane('Masser', 6, [0.4, 0.5, -0.8]) },
    {
      name: 'On Masser',
      plane: 'Masser',
      localHour: 9.5,
      make: () => ({ name: 'On Masser', space: 'B', eye: [60, moonGround('Masser') + 25, 80], lookAt: [700, moonGround('Masser') + 60, -300] }),
    },
    { name: 'Secunda', make: () => nearPlane('Secunda', 6, [-0.6, 0.4, -0.7]) },
    {
      name: 'On Secunda',
      plane: 'Secunda',
      localHour: 10.5,
      make: () => ({ name: 'On Secunda', space: 'B', eye: [60, moonGround('Secunda') + 25, 80], lookAt: [-600, moonGround('Secunda') + 80, 500] }),
    },
    {
      name: 'Nirn',
      make: () => ({ name: 'Nirn', space: 'N', eye: scale(lonLatToDir(2, 12), 1650), lookAt: [0, 0, 0], up: [0, 1, 0] }),
    },
    {
      name: 'White-Gold',
      make: () => {
        const site = TOWERS.find((t) => t.tower === 'White-Gold')!;
        const at = (lon: number, lat: number, up: number) => scale(lonLatToDir(lon, lat), 1000 + Math.max(nirnSample(lon, lat).height, 0) + up);
        return { name: 'White-Gold', space: 'N', eye: at(site.lon + 0.9, site.lat - 0.5, 1.2), lookAt: at(site.lon, site.lat, 3), up: lonLatToDir(site.lon, site.lat) };
      },
    },
    {
      name: 'Throat of the World',
      make: () => {
        const site = TOWERS.find((t) => t.tower === 'Snow Throat')!;
        const at = (lon: number, lat: number, up: number) => scale(lonLatToDir(lon, lat), 1000 + Math.max(nirnSample(lon, lat).height, 0) + up);
        return { name: 'Throat of the World', space: 'N', eye: at(site.lon - 2.5, site.lat - 2, 3), lookAt: at(site.lon, site.lat, 4), up: lonLatToDir(site.lon, site.lat) };
      },
    },
    {
      // The Wheel from its axis: the hub Nirn, the eight spokes, Oblivion between, the rim.
      name: 'The Wheel',
      wheel: true,
      make: () => ({ name: 'The Wheel', space: 'M', eye: scale(WHEEL_AXIS, 300000), lookAt: [0, 0, 0], up: normalize(wheelPoint(0, 1)) }),
    },
    {
      // "Turned on its side, the Wheel is a Tower" (Vivec, Sermon 21): the same system edge-on.
      name: 'Secret Tower',
      wheel: true,
      make: () => {
        const eye = wheelPoint((330 * Math.PI) / 180, 400000);
        const view = normalize(scale(eye, -1));
        const up = normalize([view[1] * WHEEL_AXIS[2] - view[2] * WHEEL_AXIS[1], view[2] * WHEEL_AXIS[0] - view[0] * WHEEL_AXIS[2], view[0] * WHEEL_AXIS[1] - view[1] * WHEEL_AXIS[0]]);
        return { name: 'Secret Tower', space: 'M', eye, lookAt: [0, 0, 0], up };
      },
    },
    {
      name: 'Mundus',
      make: () => ({ name: 'Mundus', space: 'M', eye: [60000, 150000, 210000], lookAt: [0, 0, 0] }),
    },
    {
      name: 'Slipstream',
      make: () => {
        const star = starByName('Londa-Vera, the Green Star')!;
        const { centre } = holeOf(star);
        const eye = scale(star.dir, FIRMAMENT_RADIUS - SLIPSTREAM_DEPTH * 1.15);
        return { name: 'Slipstream', space: 'M', eye, lookAt: centre, acclimation: 0, target: star };
      },
    },
    {
      name: 'Star-hole',
      make: () => {
        const star = starByName('Londa-Vera, the Green Star')!;
        const { centre, radius } = holeOf(star);
        const side = normalize([star.dir[1], -star.dir[0], 0.3]);
        const eye = add(add(holeApproachPoint(star, radius * 4), scale(side, radius * 2.5)), scale(star.dir, -radius));
        return { name: 'Star-hole', space: 'M', eye, lookAt: centre, acclimation: 1, target: star };
      },
    },
  ];
  const jumpTo = (i: number) => {
    const def = bookmarkDefs[i];
    if (def.hour !== undefined) day.totalHours = Math.floor(day.totalHours / 24) * 24 + def.hour;
    if (def.localHour !== undefined && def.plane) {
      const p = planeByName(def.plane)!;
      day.totalHours = (def.localHour - p.def.spinPhase) / p.def.spinRate;
    }
    // Surface/orbit bookmarks are written for the default perception of their plane: reset it
    // before building the pose (ground heights depend on the anchor).
    const plane = planeByName(def.plane ?? 'Julianos')!;
    const preview = def.make;
    let b = preview();
    if (b.space === 'A' || b.space === 'B') {
      if (plane.anchored) {
        plane.resetAnchor();
        worlds.rebakeAlbedo(plane);
        b = preview();
      }
      if (plane !== worlds.active) activate(plane);
      else world.setAnchor(plane);
    }
    if (def.wheel) chart.wheel = true;
    flight.auto = false;
    flight.jump(b);
  };

  const flight = new FlightController(cosmo, canvas, bookmarkDefs[0].make(), {
    ground: (x, z) => worlds.ground(worlds.active, x, z),
    landing: [60, 80],
    clock: () => day.totalHours,
    worlds,
    onActivate: (p) => {
      world.setTerrain(p);
      hud.flash(`Planefall: ${p.name}`);
    },
    onLeavePlane: (eyeB, orientation) => {
      const p = worlds.active;
      const r = reanchor(cosmo, p, eyeB, orientation, day.totalHours);
      if (r.changed) {
        world.setAnchor(p);
        worlds.rebakeAlbedo(p);
        hud.flash(`The sphere re-centres on where you were (${p.name})`);
      }
      return r;
    },
  });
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
  flight.onCross = (space) =>
    hud.flash(
      space === 'B'
        ? 'Crossed the horizon → Space B'
        : space === 'M'
          ? 'Into the Void → Mundus frame'
          : space === 'N'
            ? 'Nirn, the finite ball'
            : `Over ${worlds.active.name} → Space A`,
    );

  // Targeting: T picks the star-hole nearest the crosshair, G flies there, X clears.
  const viewDirM = (): Vec3 => {
    const pose = flight.renderPose();
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(pose.orientation);
    let dA: Vec3 = [f.x, f.y, f.z];
    if (pose.space === 'B') dA = cosmo.jacobianToA(pose.eye).rotate(dA);
    return worlds.active.dirFromLocal(dA, day.totalHours);
  };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyT') {
      const star = pickStar(flight.eyeM, viewDirM());
      flight.target = star;
      hud.flash(star ? `Target: ${star.name}` : 'No star-hole near the crosshair');
    } else if (e.code === 'KeyG' && flight.target) {
      flight.auto = true;
      hud.flash(`Autopilot → ${flight.target.name}`);
    } else if (e.code === 'KeyX') {
      flight.target = null;
      flight.auto = false;
    }
  });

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
    const total = day.totalHours;
    const pose = flight.renderPose();
    // The frame everything is placed in: Nirn's (N) or the active plane's (A, B, M).
    const active = pose.space === 'N' ? NIRN : worlds.active;
    world.setSky(active, total);
    // Sky origin: the eye (A / M / N) or Phi^-1(eye) (B), in the frame and in the Mundus frame.
    const originA: Vec3 = pose.space === 'B' ? cosmo.toA(pose.eye) : pose.eye;
    const originM: Vec3 = flight.space === 'M' ? flight.eye : active.fromLocal(originA, total);
    world.setFirmament(originM, visibleHoles(originM, HOLE_COUNT, flight.target ?? undefined), now / 1000);
    const depth = flight.space === 'M' ? slipstreamDepth(flight.eye) : 0;
    viewA.slip = flight.acclimation.distortion(depth);

    const drawH = renderer.getDrawingBufferSize(size).y;
    let u: number;
    let lens = 0;
    let rEff = Infinity;
    let lambda: number;
    if (pose.space === 'N') {
      viewN.update(pose.eye, pose.orientation, drawH);
      u = 0;
      lambda = 1;
    } else if (pose.space === 'A') {
      const s = unfold.state(pose.eye);
      viewA.update(s, pose.orientation, drawH);
      u = s.u;
      lens = viewA.lensG;
      rEff = s.rEff;
      lambda = cosmo.jacobianToB(scale(normalize(pose.eye), R)).lambda;
    } else {
      viewB.update(pose.eye, pose.orientation, drawH);
      u = 1;
      lambda = 1 / cosmo.jacobianToA(pose.eye).lambda;
    }
    renderer.render(world.scene, world.camera);

    // Star chart and target marker: directions from the sky origin, in render space.
    const toB = pose.space === 'B' ? cosmo.jacobianToB(originA) : null;
    const dirTo = (pLocal: Vec3): Vec3 => {
      const d = normalize(sub(pLocal, originA));
      return toB ? toB.rotate(d) : d;
    };
    const target = flight.target;
    chart.draw(
      world.camera,
      (dirM) => dirTo(active.toLocal(scale(dirM, FIRMAMENT_RADIUS), total)),
      (name) => {
        const b = BODIES.find((x) => x.name === name);
        return b && b.name !== active.name ? dirTo(active.toLocal(b.position, total)) : null;
      },
      target
        ? {
            dir: dirTo(active.toLocal(holeOf(target).centre, total)),
            label: `${target.name} · ${formatDistance(Math.hypot(...sub(holeOf(target).centre, originM)))}`,
          }
        : null,
      (pM) => dirTo(active.toLocal(pM, total)),
      (towerName) => {
        const tw = TOWERS.find((x) => x.tower === towerName)!;
        const r = 1000 + Math.max(nirnSample(tw.lon, tw.lat).height, 0);
        return { at: NIRN.fromLocal(scale(lonLatToDir(tw.lon, tw.lat), r), total), lit: world.towerGlow(towerName) };
      },
    );

    hud.setAuto(flight.auto);
    hud.update({
      space: flight.space,
      d: flight.horizonDistance,
      u,
      rEff,
      lambda,
      lens,
      speed: flight.speed,
      fps,
      time: `${active.name} ${clockLabel(active.hours(total))}`,
      paused: day.paused,
      wall: FIRMAMENT_RADIUS - Math.hypot(...originM),
      acclimation: depth > 0 || flight.acclimation.level > 0 ? flight.acclimation.level : null,
      target: target?.name ?? null,
      plane: active.name,
    });
  });
}

function formatDistance(d: number): string {
  return d >= 1e5 ? `${(d / 1e6).toFixed(2)} M` : d >= 1e3 ? `${(d / 1e3).toFixed(1)} k` : d.toFixed(0);
}

function clockLabel(h: number): string {
  const hh = Math.floor(h);
  return `${String(hh).padStart(2, '0')}:${String(Math.floor((h - hh) * 60)).padStart(2, '0')}`;
}
