// Constellation stars baked into an equirectangular texture (sampled by firmament direction in
// cosmos.glsl), and an optional 2D star-chart overlay (lines + names) toggled with K.

import * as THREE from 'three';
import { type Vec3, dot, normalize } from '../math/vec';
import { CATALOGUE } from './catalogue';
import { BODIES, CONSTELLATIONS, HOME_PLANE } from './mundus';
import { RIM_RADIUS, SPOKES, oblivionSectors, wheelPoint } from './wheel';

export const STAR_TEX_W = 2048;
export const STAR_TEX_H = 1024;
/** Scale applied in the shader to the stored [0, 1] intensities. */
export const STAR_TEX_GAIN = 5;

export function bakeConstellationTexture(): THREE.DataTexture {
  const W = STAR_TEX_W;
  const H = STAR_TEX_H;
  const acc = new Float32Array(W * H * 3);
  const sigma = 0.0026; // ~0.15°
  const dirOf = (i: number, j: number): Vec3 => {
    const phi = ((i + 0.5) / W) * 2 * Math.PI - Math.PI;
    const th = ((j + 0.5) / H) * Math.PI;
    return [Math.sin(th) * Math.cos(phi), Math.cos(th), Math.sin(th) * Math.sin(phi)];
  };
  const splat = (d0: Vec3, mag: number, tint: Vec3, sig: number) => {
    const d = normalize(d0);
    const th = Math.acos(Math.max(-1, Math.min(1, d[1])));
    const phi = Math.atan2(d[2], d[0]);
    const ci = ((phi + Math.PI) / (2 * Math.PI)) * W - 0.5;
    const cj = (th / Math.PI) * H - 0.5;
    const rj = Math.ceil(((4 * sig) / Math.PI) * H) + 1;
    const ri = Math.ceil(((4 * sig) / (2 * Math.PI * Math.max(Math.sin(th), 0.05))) * W) + 1;
    for (let dj = -rj; dj <= rj; dj++) {
      const j = Math.round(cj) + dj;
      if (j < 0 || j >= H) continue;
      for (let di = -ri; di <= ri; di++) {
        const i = (((Math.round(ci) + di) % W) + W) % W;
        const a = Math.acos(Math.min(1, dot(dirOf(i, j), d)));
        const w = mag * Math.exp(-(a * a) / (2 * sig * sig));
        if (w < 1e-3) continue;
        const k = (j * W + i) * 3;
        acc[k] += w * tint[0];
        acc[k + 1] += w * tint[1];
        acc[k + 2] += w * tint[2];
      }
    }
  };
  for (const c of CONSTELLATIONS) {
    c.stars.forEach((s, idx) => {
      if (s.mag <= 0) return; // a guardian's eye is a planet, not a star
      const warm = ((idx * 7 + c.name.length * 3) % 5) / 4;
      splat(s.dir, s.mag, [0.85 + 0.15 * warm, 0.88, 1.0 - 0.25 * warm], sigma);
    });
  }
  // The Nine Coruscations and the named stars: larger, coloured (the Black Star stays dark).
  for (const st of CATALOGUE) {
    if ((st.kind === 'coruscation' || st.kind === 'named') && st.intensity > 0) splat(st.dir, 1.2, st.color, sigma * 1.5);
  }
  const data = new Uint8Array(W * H * 4);
  for (let p = 0; p < W * H; p++) {
    for (let ch = 0; ch < 3; ch++) data[p * 4 + ch] = Math.min(255, Math.round(acc[p * 3 + ch] * 255));
    data[p * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Star-chart overlay on a 2D canvas. Directions are given by the caller in render space (camera
 * at the origin), so it works the same in Space A and Space B.
 */
type Project = (d: Vec3) => [number, number] | null;

/** Polyline through projected points, broken where it goes behind the camera. */
function polyline(ctx: CanvasRenderingContext2D, pts: (readonly [number, number] | null)[]): void {
  ctx.beginPath();
  let pen = false;
  for (const p of pts) {
    if (!p) {
      pen = false;
      continue;
    }
    if (pen) ctx.lineTo(p[0], p[1]);
    else ctx.moveTo(p[0], p[1]);
    pen = true;
  }
  ctx.stroke();
}

export class StarChartOverlay {
  visible = false;
  /** Tower-sight (V): the Wheel's spokes, Oblivion's sectors and the rim. */
  wheel = false;
  private dirty = false;
  private readonly sectors = oblivionSectors();
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly v = new THREE.Vector3();

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'chart';
    document.body.append(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyK') this.toggle();
      if (e.code === 'KeyV') this.wheel = !this.wheel;
    });
  }

  toggle(): void {
    this.visible = !this.visible;
    if (!this.visible) this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /**
   * @param toRender maps a Mundus-frame firmament direction to a render-space direction.
   * @param bodyDir maps a body name to a render-space direction from the eye (or null).
   */
  draw(
    camera: THREE.PerspectiveCamera,
    toRender: (dirM: Vec3) => Vec3,
    bodyDir: (name: string) => Vec3 | null,
    target: { dir: Vec3; label: string } | null = null,
    pointDir: ((pM: Vec3) => Vec3 | null) | null = null,
    towers: ((tower: string) => { at: Vec3; lit: number }) | null = null,
  ): void {
    if (!this.visible && !target && !this.wheel && !this.dirty) return;
    this.dirty = false;
    const dpr = Math.min(window.devicePixelRatio, 2);
    const w = Math.round(window.innerWidth * dpr);
    const h = Math.round(window.innerHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);
    const project = (d: Vec3): [number, number] | null => {
      this.v.set(d[0] * 1000, d[1] * 1000, d[2] * 1000).applyMatrix4(camera.matrixWorldInverse);
      if (this.v.z > -1) return null;
      this.v.applyMatrix4(camera.projectionMatrix);
      return [(this.v.x * 0.5 + 0.5) * w, (-this.v.y * 0.5 + 0.5) * h];
    };
    ctx.lineWidth = 1.2 * dpr;
    ctx.font = `${12 * dpr}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    if (this.wheel) this.dirty = true;
    if (target) {
      this.dirty = true;
      const p = project(target.dir);
      if (p) {
        const r = 16 * dpr;
        ctx.strokeStyle = 'rgba(120, 255, 190, 0.9)';
        ctx.beginPath();
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
          ctx.moveTo(p[0] + sx * r, p[1] + sy * r * 0.45);
          ctx.lineTo(p[0] + sx * r, p[1] + sy * r);
          ctx.lineTo(p[0] + sx * r * 0.45, p[1] + sy * r);
        }
        ctx.stroke();
        ctx.fillStyle = 'rgba(160, 255, 210, 0.95)';
        ctx.fillText(target.label, p[0], p[1] + r + 14 * dpr);
      }
    }
    if (this.wheel && pointDir) this.drawWheel(ctx, project, pointDir, dpr, towers);
    if (!this.visible) return;
    for (const c of CONSTELLATIONS) {
      const pts = c.stars.map((s) => project(toRender(s.dir)));
      ctx.strokeStyle = c.guardian ? 'rgba(255, 214, 140, 0.55)' : 'rgba(150, 190, 255, 0.45)';
      ctx.beginPath();
      for (const [a, b] of c.lines) {
        const pa = pts[a];
        const pb = pts[b];
        if (!pa || !pb) continue;
        ctx.moveTo(pa[0], pa[1]);
        ctx.lineTo(pb[0], pb[1]);
      }
      ctx.stroke();
      const centre = project(toRender(c.centre));
      if (centre) {
        ctx.fillStyle = c.guardian ? 'rgba(255, 220, 160, 0.9)' : 'rgba(190, 210, 255, 0.85)';
        ctx.fillText(c.name, centre[0], centre[1] - 14 * dpr * (c.guardian ? 1.6 : 1));
        if (c.guardian && c.guardian.eye === HOME_PLANE) ctx.fillText('(its eye, Julianos, is underfoot)', centre[0], centre[1] + 22 * dpr);
      }
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    for (const b of BODIES) {
      const d = bodyDir(b.name);
      const p = d && project(d);
      if (p) ctx.fillText(b.name, p[0], p[1] + 18 * dpr);
    }
  }
  /** Tower-sight: spokes (Nirn to the Aedric planes, labelled with their Towers), Oblivion's Princes, the rim. */
  private drawWheel(
    ctx: CanvasRenderingContext2D,
    project: Project,
    pointDir: (pM: Vec3) => Vec3 | null,
    dpr: number,
    towers: ((tower: string) => { at: Vec3; lit: number }) | null,
  ): void {
    const at = (pM: Vec3) => {
      const d = pointDir(pM);
      return d ? project(d) : null;
    };
    const nirn: Vec3 = [0, 0, 0];
    const t = performance.now() / 1000;
    ctx.font = `${11 * dpr}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    // Spokes: from each Tower on Nirn (the hub) to its Aedric plane. A spoke is lit when its
    // plane stands near the Tower's zenith.
    for (const s of SPOKES) {
      const b = BODIES.find((x) => x.name === s.plane)!;
      const tw = towers ? towers(s.tower) : { at: nirn, lit: 0 };
      const a = tw.at;
      const flicker = s.broken ? 0.25 + 0.35 * Math.max(0, Math.sin(t * 7.3) * Math.sin(t * 2.1 + 1)) : 0.55;
      const alpha = Math.min(1, flicker + tw.lit * 0.45);
      ctx.strokeStyle = tw.lit > 0.05 ? `rgba(255, 240, 180, ${alpha})` : `rgba(255, 205, 120, ${alpha})`;
      ctx.lineWidth = (1.4 + tw.lit * 2.2) * dpr;
      if (s.broken) ctx.setLineDash([6 * dpr, 7 * dpr]);
      const pts = Array.from({ length: 33 }, (_, i) => {
        const k = i / 32;
        return at([a[0] + (b.position[0] - a[0]) * k, a[1] + (b.position[1] - a[1]) * k, a[2] + (b.position[2] - a[2]) * k]);
      });
      polyline(ctx, pts);
      ctx.setLineDash([]);
      const mid = at([a[0] + (b.position[0] - a[0]) * 0.62, a[1] + (b.position[1] - a[1]) * 0.62, a[2] + (b.position[2] - a[2]) * 0.62]);
      if (mid) {
        ctx.fillStyle = `rgba(255, 220, 160, ${s.broken ? flicker + 0.2 : 0.9})`;
        ctx.fillText(`${s.tower} ↔ ${s.plane}${tw.lit > 0.05 ? ' ✦' : ''}`, mid[0], mid[1] - 6 * dpr);
      }
      const foot = at(a);
      if (foot && towers) {
        ctx.fillStyle = 'rgba(255, 230, 170, 0.85)';
        ctx.fillText(s.tower, foot[0], foot[1] + 14 * dpr);
      }
    }
    // Oblivion: the Princes in the spaces between the spokes.
    ctx.fillStyle = 'rgba(210, 120, 255, 0.75)';
    for (const sec of this.sectors) {
      const p = at(wheelPoint(sec.angle, 75000));
      if (p) ctx.fillText(sec.prince, p[0], p[1]);
    }
    const missing = at(wheelPoint((300 * Math.PI) / 180, 95000));
    if (missing) {
      ctx.fillStyle = 'rgba(200, 200, 200, 0.55)';
      ctx.fillText('(the Missing God)', missing[0], missing[1]);
    }
    // The rim, Aetherius: where the stars are holes.
    ctx.strokeStyle = 'rgba(150, 200, 255, 0.45)';
    ctx.lineWidth = 1.2 * dpr;
    polyline(ctx, Array.from({ length: 181 }, (_, i) => at(wheelPoint((i / 180) * 2 * Math.PI, RIM_RADIUS * 0.999))));
    const rim = at(wheelPoint(Math.PI * 0.75, RIM_RADIUS * 0.999));
    if (rim) {
      ctx.fillStyle = 'rgba(170, 210, 255, 0.85)';
      ctx.fillText('Aetherius (the rim)', rim[0], rim[1] - 8 * dpr);
    }
    const hub = at(nirn);
    if (hub) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.fillText('Mundus (the hub)', hub[0], hub[1] + 30 * dpr);
    }
  }
}
