// Space A: Mundus. M1 debug build: the globe (Phi^-1 image of Space B's surface), the horizon
// sphere shell, and Phi^-1-mapped overlays (coastline, landmark pins, sky-plane grid).

import * as THREE from 'three';
import type { Cosmology } from '../math/cosmology';
import { BIOME_COLORS, Biome, type Geography } from '../math/geography';
import { mix, smoothstep } from '../math/noise';
import type { Vec3 } from '../math/vec';
import { COAST_COLOR, GRID_COLOR, LANDMARK_COLORS, OVERLAY_LIFT, lights, skyGridLines } from './shared';

export interface SpaceAOptions {
  readonly widthSegments?: number;
  readonly heightSegments?: number;
}

export interface SpaceABuild {
  readonly scene: THREE.Scene;
  readonly globe: THREE.Mesh;
  readonly overlays: THREE.Group;
  readonly landmarkAnchors: ReadonlyMap<string, THREE.Vector3>;
}

/** Phi^-1 of a Space B point, with the antipode Q as the limit of plane infinity. */
function toA(cosmo: Cosmology, b: Vec3): THREE.Vector3 {
  const a = cosmo.toA(b);
  if (!Number.isFinite(a[0] + a[1] + a[2])) return new THREE.Vector3(...cosmo.antipode);
  return new THREE.Vector3(a[0], a[1], a[2]);
}

/**
 * Globe vertices are parameterised by directions on the horizon sphere; each maps to the plane
 * point (x, z) = Phi(R w) and is placed at Phi^-1(x, surface height, z). The 'planeXZ' attribute
 * keeps (x, z) for consistency checks.
 */
export function buildGlobeGeometry(geo: Geography, cosmo: Cosmology, widthSegments: number, heightSegments: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, widthSegments, heightSegments);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const count = pos.count;
  const col = new Float32Array(count * 3);
  const planeXZ = new Float32Array(count * 2);
  const deep = BIOME_COLORS[Biome.DeepOcean];
  const shallow = BIOME_COLORS[Biome.Ocean];
  for (let i = 0; i < count; i++) {
    const dir: Vec3 = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const b = cosmo.toB([dir[0] * cosmo.R, dir[1] * cosmo.R, dir[2] * cosmo.R]);
    let x = b[0];
    let z = b[2];
    if (!Number.isFinite(x + z)) {
      x = 1e9;
      z = 0;
    }
    const s = geo.sample(x, z);
    const p = toA(cosmo, [x, Math.max(s.height, 0), z]);
    pos.setXYZ(i, p.x, p.y, p.z);
    planeXZ[i * 2] = x;
    planeXZ[i * 2 + 1] = z;
    let c: readonly [number, number, number];
    if (s.height <= 0) {
      const t = smoothstep(0, -geo.params.oceanDepth, s.height);
      c = [mix(shallow[0], deep[0], t), mix(shallow[1], deep[1], t), mix(shallow[2], deep[2], t)];
    } else {
      c = BIOME_COLORS[s.biome];
    }
    col.set(c, i * 3);
  }
  pos.needsUpdate = true;
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('planeXZ', new THREE.BufferAttribute(planeXZ, 2));
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

export function buildSpaceA(
  geo: Geography,
  cosmo: Cosmology,
  coast: Float64Array,
  opts: SpaceAOptions = {},
): SpaceABuild {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02030a);
  lights(scene);
  scene.add(starfield(4000, cosmo.R * 30));

  const globe = new THREE.Mesh(
    buildGlobeGeometry(geo, cosmo, opts.widthSegments ?? 384, opts.heightSegments ?? 192),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }),
  );
  scene.add(globe);

  // Horizon sphere |p| = R_H: the sky plane's preimage (rendered as a faint shell for now).
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(cosmo.R, 96, 48),
    new THREE.MeshBasicMaterial({ color: 0x6fa8ff, transparent: true, opacity: 0.07, depthWrite: false }),
  );
  scene.add(shell);

  const overlays = new THREE.Group();
  scene.add(overlays);

  // Coastline mapped through Phi^-1.
  const coastPos = new Float32Array((coast.length / 2) * 3);
  for (let i = 0, k = 0; i < coast.length; i += 2, k += 3) {
    const p = toA(cosmo, [coast[i], OVERLAY_LIFT, coast[i + 1]]);
    coastPos[k] = p.x;
    coastPos[k + 1] = p.y;
    coastPos[k + 2] = p.z;
  }
  const coastGeom = new THREE.BufferGeometry();
  coastGeom.setAttribute('position', new THREE.BufferAttribute(coastPos, 3));
  overlays.add(new THREE.LineSegments(coastGeom, new THREE.LineBasicMaterial({ color: COAST_COLOR })));

  // Sky-plane grid lines become circles on the horizon sphere.
  const gridMat = new THREE.LineBasicMaterial({ color: GRID_COLOR, transparent: true, opacity: 0.35 });
  for (const line of skyGridLines(2500, 500, 160)) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < line.length; i += 2) pts.push(toA(cosmo, [line[i], cosmo.skyHeight, line[i + 1]]));
    overlays.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gridMat));
  }

  // Landmark pins: the vertical B segment maps to a (slightly curved) arc.
  const landmarkAnchors = new Map<string, THREE.Vector3>();
  for (const lm of geo.landmarks) {
    const h = Math.max(geo.height(lm.x, lm.z), 0);
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 12; k++) pts.push(toA(cosmo, [lm.x, h + (90 * k) / 12, lm.z]));
    landmarkAnchors.set(lm.id, pts[0]);
    overlays.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: LANDMARK_COLORS[lm.id] })));
    const top = pts[pts.length - 1];
    const lambda = cosmo.jacobianToB([top.x, top.y, top.z]).lambda;
    const head = new THREE.Mesh(new THREE.SphereGeometry(16 / lambda, 16, 8), new THREE.MeshBasicMaterial({ color: LANDMARK_COLORS[lm.id] }));
    head.position.copy(top);
    overlays.add(head);
  }

  return { scene, globe, overlays, landmarkAnchors };
}

function starfield(count: number, radius: number): THREE.Points {
  const pos = new Float32Array(count * 3);
  let s = 12345;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < count; i++) {
    const z = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    pos.set([r * Math.cos(a) * radius, z * radius, r * Math.sin(a) * radius], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.5, sizeAttenuation: false }));
}
