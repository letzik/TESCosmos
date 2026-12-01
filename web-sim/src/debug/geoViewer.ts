// Milestone 1 viewer: Space A globe and Space B plane side by side, built from one geography
// through Phi / Phi^-1. Coastline (red), landmark pins and the sky-plane grid are mapped
// independently into both spaces, so any mismatch is visible at a glance.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Cosmology, DEFAULT_COSMOLOGY } from '../math/cosmology';
import { isoSegments, sampleGrid } from '../math/contour';
import { DEFAULT_GEOGRAPHY, Geography, WORLD_HALF_EXTENT } from '../math/geography';
import { buildSpaceA } from './globeDebug';
import { buildSpaceB } from './planeDebug';
import { LANDMARK_COLORS } from './shared';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? DEFAULT_GEOGRAPHY.seed) | 0;

const cosmo = new Cosmology(DEFAULT_COSMOLOGY);
const geo = new Geography({ ...DEFAULT_GEOGRAPHY, seed });
if (geo.params.maxHeight >= cosmo.skyHeight) throw new Error('terrain must stay below the sky plane');

document.body.insertAdjacentHTML(
  'beforeend',
  `<div id="panes">
    <div class="pane" id="pane-a"><div class="label">Space A · Mundus<small>Φ⁻¹ image of the plane: the globe</small></div></div>
    <div class="pane" id="pane-b"><div class="label">Space B · Planetary plane<small>canonical geography · grid = sky plane</small></div></div>
  </div>
  <div id="hud" class="dock">
    <div id="landmarks"></div>
    <div id="meta">
      <label><input type="checkbox" id="overlays" checked /> coastline · pins · sky grid</label>
      <span id="stats"></span>
    </div>
  </div>`,
);

const t0 = performance.now();
const coastExtent = WORLD_HALF_EXTENT + 350;
const coast = isoSegments(sampleGrid((x, z) => geo.height(x, z), -coastExtent, coastExtent, 512), 0);
const A = buildSpaceA(geo, cosmo, coast);
const B = buildSpaceB(geo, cosmo, coast);
const buildMs = performance.now() - t0;

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setScissorTest(true);

const paneA = document.querySelector<HTMLDivElement>('#pane-a')!;
const paneB = document.querySelector<HTMLDivElement>('#pane-b')!;

const camA = new THREE.PerspectiveCamera(45, 1, 1, cosmo.R * 100);
camA.position.set(1400, 2600, 2400);
const ctlA = new OrbitControls(camA, paneA);
ctlA.enableDamping = true;
ctlA.target.set(0, 0, 0);

const camB = new THREE.PerspectiveCamera(50, 1, 1, 60000);
camB.position.set(0, 3600, 3900);
const ctlB = new OrbitControls(camB, paneB);
ctlB.enableDamping = true;
ctlB.maxPolarAngle = Math.PI * 0.495;

function focus(id: string | null): void {
  if (!id) {
    ctlA.target.set(0, 0, 0);
    camA.position.set(1400, 2600, 2400);
    ctlB.target.set(0, 0, 0);
    camB.position.set(0, 3600, 3900);
    return;
  }
  const a = A.landmarkAnchors.get(id)!;
  const b = B.landmarkAnchors.get(id)!;
  ctlA.target.copy(a);
  camA.position.copy(a).add(a.clone().normalize().multiplyScalar(900)).add(new THREE.Vector3(0, 150, 0));
  ctlB.target.copy(b);
  camB.position.copy(b).add(new THREE.Vector3(0, 650, 750));
}

// HUD
const list = document.querySelector<HTMLDivElement>('#landmarks')!;
const mkButton = (label: string, id: string | null, color?: number) => {
  const btn = document.createElement('button');
  btn.textContent = label;
  if (color !== undefined) btn.style.setProperty('--swatch', `#${color.toString(16).padStart(6, '0')}`);
  btn.addEventListener('click', () => focus(id));
  list.append(btn);
};
mkButton('Overview', null);
for (const lm of geo.landmarks) mkButton(lm.name, lm.id, LANDMARK_COLORS[lm.id]);

const overlaysToggle = document.querySelector<HTMLInputElement>('#overlays')!;
overlaysToggle.addEventListener('change', () => {
  A.overlays.visible = B.overlays.visible = overlaysToggle.checked;
});

document.querySelector('#stats')!.textContent =
  `seed ${seed} · R_H ${cosmo.R} · S ${cosmo.S} · H_sky ${cosmo.skyHeight} · Q_B y=${cosmo.zenithHeight} · built in ${buildMs.toFixed(0)} ms`;

function rectOf(el: HTMLElement): { x: number; y: number; w: number; h: number } {
  const r = el.getBoundingClientRect();
  const c = canvas.getBoundingClientRect();
  return { x: r.left - c.left, y: c.bottom - r.bottom, w: r.width, h: r.height };
}

function draw(scene: THREE.Scene, cam: THREE.PerspectiveCamera, el: HTMLElement): void {
  const { x, y, w, h } = rectOf(el);
  if (w < 1 || h < 1) return;
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
  renderer.setViewport(x, y, w, h);
  renderer.setScissor(x, y, w, h);
  renderer.render(scene, cam);
}

function resize(): void {
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
}
window.addEventListener('resize', resize);
resize();

renderer.setAnimationLoop(() => {
  ctlA.update();
  ctlB.update();
  draw(A.scene, camA, paneA);
  draw(B.scene, camB, paneB);
});
