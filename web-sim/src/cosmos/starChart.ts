// Constellation stars baked into an equirectangular texture (sampled by firmament direction in
// cosmos.glsl), and an optional 2D star-chart overlay (lines + names) toggled with K.

import * as THREE from 'three';
import { type Vec3, dot, normalize } from '../math/vec';
import { CATALOGUE } from './catalogue';
import { BODIES, CONSTELLATIONS, HOME_PLANE } from './mundus';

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
export class StarChartOverlay {
  visible = false;
  private dirty = false;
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
  ): void {
    if (!this.visible && !target && !this.dirty) return;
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
}
