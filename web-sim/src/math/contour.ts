// Marching-squares iso-contour of a regular height grid (used for the coastline, level 0).

export interface HeightGrid {
  /** Samples per side (segments + 1). */
  readonly n: number;
  readonly min: number;
  readonly max: number;
  /** Row-major: index = j * n + i, x = min + i * step, z = min + j * step. */
  readonly heights: Float64Array;
}

export function sampleGrid(fn: (x: number, z: number) => number, min: number, max: number, segments: number): HeightGrid {
  const n = segments + 1;
  const step = (max - min) / segments;
  const heights = new Float64Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) heights[j * n + i] = fn(min + i * step, min + j * step);
  }
  return { n, min, max, heights };
}

/** Returns segments as flat [x0, z0, x1, z1, ...] in plane coordinates. */
export function isoSegments(grid: HeightGrid, level = 0): Float64Array {
  const { n, min, max, heights } = grid;
  const step = (max - min) / (n - 1);
  const out: number[] = [];
  const lerp = (a: number, b: number) => (level - a) / (b - a);
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const h00 = heights[j * n + i];
      const h10 = heights[j * n + i + 1];
      const h01 = heights[(j + 1) * n + i];
      const h11 = heights[(j + 1) * n + i + 1];
      const code = (h00 > level ? 1 : 0) | (h10 > level ? 2 : 0) | (h11 > level ? 4 : 0) | (h01 > level ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const x0 = min + i * step;
      const z0 = min + j * step;
      // Edge crossing points: bottom (00-10), right (10-11), top (01-11), left (00-01).
      const pts: Record<'b' | 'r' | 't' | 'l', [number, number]> = {
        b: [x0 + lerp(h00, h10) * step, z0],
        r: [x0 + step, z0 + lerp(h10, h11) * step],
        t: [x0 + lerp(h01, h11) * step, z0 + step],
        l: [x0, z0 + lerp(h00, h01) * step],
      };
      const centre = (h00 + h10 + h01 + h11) / 4 > level;
      for (const [a, b] of CASES[code](centre)) out.push(pts[a][0], pts[a][1], pts[b][0], pts[b][1]);
    }
  }
  return Float64Array.from(out);
}

type Edge = 'b' | 'r' | 't' | 'l';
type Case = (centreAbove: boolean) => ReadonlyArray<readonly [Edge, Edge]>;
const one = (a: Edge, b: Edge): Case => () => [[a, b]];
const CASES: Case[] = [
  () => [],
  one('l', 'b'),
  one('b', 'r'),
  one('l', 'r'),
  one('r', 't'),
  (c) => (c ? [['l', 't'], ['b', 'r']] : [['l', 'b'], ['r', 't']]),
  one('b', 't'),
  one('l', 't'),
  one('t', 'l'),
  one('t', 'b'),
  (c) => (c ? [['b', 'l'], ['t', 'r']] : [['b', 'r'], ['t', 'l']]),
  one('t', 'r'),
  one('r', 'l'),
  one('r', 'b'),
  one('b', 'l'),
  () => [],
];
