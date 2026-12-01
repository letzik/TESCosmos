// Space B: the planetary plane. M1 debug build: terrain heightfield, sea, landmarks, coastline,
// and the sky plane (image of the horizon sphere) as a grid.

import * as THREE from 'three';
import type { Cosmology } from '../math/cosmology';
import { BIOME_COLORS, type Geography, WORLD_HALF_EXTENT } from '../math/geography';
import { COAST_COLOR, GRID_COLOR, LANDMARK_COLORS, OVERLAY_LIFT, lights, skyGridLines } from './shared';

export interface SpaceBOptions {
  readonly extent?: number;
  readonly segments?: number;
}

export interface SpaceBBuild {
  readonly scene: THREE.Scene;
  readonly terrain: THREE.Mesh;
  readonly overlays: THREE.Group;
  /** Landmark anchor points (on the surface) in Space B coordinates. */
  readonly landmarkAnchors: ReadonlyMap<string, THREE.Vector3>;
}

export function buildTerrainGeometry(geo: Geography, extent: number, segments: number): THREE.BufferGeometry {
  const n = segments + 1;
  const pos = new Float32Array(n * n * 3);
  const col = new Float32Array(n * n * 3);
  const step = (2 * extent) / segments;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -extent + i * step;
      const z = -extent + j * step;
      const s = geo.sample(x, z);
      const k = (j * n + i) * 3;
      pos[k] = x;
      pos[k + 1] = s.height;
      pos[k + 2] = z;
      const c = BIOME_COLORS[s.biome];
      col[k] = c[0];
      col[k + 1] = c[1];
      col[k + 2] = c[2];
    }
  }
  const index: number[] = [];
  for (let j = 0; j < segments; j++) {
    for (let i = 0; i < segments; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function buildSpaceB(
  geo: Geography,
  cosmo: Cosmology,
  coast: Float64Array,
  opts: SpaceBOptions = {},
): SpaceBBuild {
  const extent = opts.extent ?? WORLD_HALF_EXTENT + 350;
  const segments = opts.segments ?? 384;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1220);
  lights(scene);

  const terrain = new THREE.Mesh(
    buildTerrainGeometry(geo, extent, segments),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, flatShading: false }),
  );
  scene.add(terrain);

  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x1d4f7a, transparent: true, opacity: 0.72, roughness: 0.25, metalness: 0.1 }),
  );
  scene.add(sea);

  const overlays = new THREE.Group();
  scene.add(overlays);

  // Coastline (level 0), lifted slightly.
  const coastPos = new Float32Array((coast.length / 2) * 3);
  for (let i = 0, k = 0; i < coast.length; i += 2, k += 3) {
    coastPos[k] = coast[i];
    coastPos[k + 1] = OVERLAY_LIFT;
    coastPos[k + 2] = coast[i + 1];
  }
  const coastGeom = new THREE.BufferGeometry();
  coastGeom.setAttribute('position', new THREE.BufferAttribute(coastPos, 3));
  overlays.add(new THREE.LineSegments(coastGeom, new THREE.LineBasicMaterial({ color: COAST_COLOR })));

  // Sky plane y = H_sky: the horizon sphere's image.
  const gridMat = new THREE.LineBasicMaterial({ color: GRID_COLOR, transparent: true, opacity: 0.35 });
  for (const line of skyGridLines(2500, 500, 2)) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < line.length; i += 2) pts.push(new THREE.Vector3(line[i], cosmo.skyHeight, line[i + 1]));
    overlays.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gridMat));
  }

  // Landmarks: vertical pins.
  const landmarkAnchors = new Map<string, THREE.Vector3>();
  for (const lm of geo.landmarks) {
    const h = Math.max(geo.height(lm.x, lm.z), 0);
    const base = new THREE.Vector3(lm.x, h, lm.z);
    const top = new THREE.Vector3(lm.x, h + 90, lm.z);
    landmarkAnchors.set(lm.id, base);
    const mat = new THREE.MeshBasicMaterial({ color: LANDMARK_COLORS[lm.id] });
    overlays.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([base, top]), new THREE.LineBasicMaterial({ color: LANDMARK_COLORS[lm.id] })));
    const head = new THREE.Mesh(new THREE.SphereGeometry(16, 16, 8), mat);
    head.position.copy(top);
    overlays.add(head);
  }

  return { scene, terrain, overlays, landmarkAnchors };
}
