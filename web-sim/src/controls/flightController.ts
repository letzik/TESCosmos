// Unified flight input across all spaces: desktop pointer-lock WASD (+ Space / C(Ctrl) vertical,
// Shift boost, Q/E roll, wheel = speed) and touch (drag-to-look anywhere, left virtual joystick,
// right thrust/boost buttons). Speed scales with the distance to the horizon surface in the
// current space's own metric (d in Space A, depth below the sky in Space B), which is continuous
// across the crossing. Crossings are coordinate changes through Phi (see crossing.ts).
//
// A third frame, 'M' (Milestone 7), is the non-rotating Mundus frame for voyages between planes:
// beyond VOYAGE_RADIUS (canonical units) the pose leaves the active plane's local frame A (which
// turns with that plane's day) for M, an exact similarity change of frame; within a plane's
// activation radius it hands over to that plane (Milestone 10). In M, speed scales with the
// distance to the nearest surface, bodies are solid, and the Slipstream gates the firmament.

import * as THREE from 'three';
import { type CatalogueStar, holeApproachPoint, holeOf } from '../cosmos/catalogue';
import { Acclimation, constrain, nearestSurface, slipstreamDepth } from '../cosmos/voyage';
import type { Cosmology } from '../math/cosmology';
import { type Vec3, add, distance, length, normalize, scale, sub } from '../math/vec';
import type { WorldManager } from '../worlds/manager';
import { NIRN, NIRN_RADIUS_CANON, dirToLonLat, nirnSample } from '../worlds/nirn';
import type { PlaneWorld } from '../worlds/planeWorld';
import { type Pose, type SpaceId, settle } from './crossing';

export type FlightSpace = SpaceId | 'M' | 'N';

/** Beyond this distance from the active plane (canonical units) the voyage continues in the Mundus frame. */
export const VOYAGE_RADIUS = 30000;
/** Nirn hands over within 8 radii and back beyond 10 (canonical units: 10000). */
export const NIRN_ACTIVATION = 8;
export const NIRN_LEAVE = 10;

export interface Bookmark {
  readonly name: string;
  readonly space: FlightSpace;
  readonly eye: Vec3;
  readonly lookAt: Vec3;
  readonly up?: Vec3;
  /** Slipstream acclimation to start with (Mundus-frame bookmarks near the firmament). */
  readonly acclimation?: number;
  readonly target?: CatalogueStar | null;
}

export interface FlightOptions {
  /** Ground height in Space B plane coordinates (for collision). */
  readonly ground: (x: number, z: number) => number;
  /** Where auto-traverse lands in Space B (plane coordinates). */
  readonly landing: readonly [number, number];
  /** Global clock (total Julianos hours), for the A <-> M change of frame. */
  readonly clock: () => number;
  readonly worlds: WorldManager;
  /** Called when a plane becomes active (before the pose switches into it). */
  readonly onActivate: (p: PlaneWorld) => void;
  /**
   * Called as the voyager rises through the sky plane, before the crossing into Space A: may
   * relabel Space B (the observer-centred sphere, M11) and return the relabelled pose.
   */
  readonly onLeavePlane?: (eyeB: Vec3, orientation: THREE.Quaternion) => { eyeB: Vec3; orientation: THREE.Quaternion };
}

export class FlightController {
  space: FlightSpace = 'A';
  eye: Vec3;
  readonly orientation = new THREE.Quaternion();
  speedMul = 1;
  auto = false;
  /** Star-hole the autopilot flies to when `auto` is on (null: the scripted descent). */
  target: CatalogueStar | null = null;
  readonly acclimation = new Acclimation();
  /** Called after every crossing / change of frame with the new space. */
  onCross: ((space: FlightSpace) => void) | null = null;

  private readonly keys = new Set<string>();
  private readonly cosmo: Cosmology;
  private readonly el: HTMLElement;
  private readonly opts: FlightOptions;
  private lookDX = 0;
  private lookDY = 0;
  private joy = { x: 0, y: 0 };
  private thrust = 0;
  private touchBoost = false;

  constructor(cosmo: Cosmology, el: HTMLElement, start: Bookmark, opts: FlightOptions) {
    this.cosmo = cosmo;
    this.el = el;
    this.opts = opts;
    this.eye = start.eye;
    this.jump(start);
    this.bindDesktop();
  }

  jump(b: Bookmark): void {
    this.space = b.space;
    this.eye = b.eye;
    this.lookAt(b.lookAt, b.up);
    if (b.acclimation !== undefined) this.acclimation.level = b.acclimation;
    if (b.target !== undefined) this.target = b.target;
  }

  lookAt(target: Vec3, up: Vec3 = [0, 1, 0]): void {
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(...this.eye), new THREE.Vector3(...target), new THREE.Vector3(...up));
    this.orientation.setFromRotationMatrix(m);
  }

  /** Signed distance to the horizon in the current space (negative = Space B depth); in M, to the nearest surface. */
  get horizonDistance(): number {
    if (this.space === 'M') return nearestSurface(this.eye).distance;
    if (this.space === 'N') return length(this.eye) - NIRN_RADIUS_CANON;
    return this.space === 'A' ? this.cosmo.horizonDistance(this.eye) : this.eye[1] - this.cosmo.skyHeight;
  }

  /** The eye in the Mundus frame, whatever the current space (B maps through Phi^-1 first). */
  get eyeM(): Vec3 {
    const t = this.opts.clock();
    if (this.space === 'M') return this.eye;
    if (this.space === 'N') return NIRN.fromLocal(this.eye, t);
    const a = this.space === 'A' ? this.eye : this.cosmo.toA(this.eye);
    return this.opts.worlds.active.fromLocal(a, t);
  }

  /** Render pose in Julianos-local Space A / Space B: what the views consume. */
  renderPose(): { space: SpaceId | 'N'; eye: Vec3; orientation: THREE.Quaternion } {
    if (this.space !== 'M') return { space: this.space, eye: this.eye, orientation: this.orientation };
    const t = this.opts.clock();
    const p = this.opts.worlds.active;
    return { space: 'A', eye: p.toLocal(this.eye, t), orientation: p.spinQuaternion(t).multiply(this.orientation) };
  }

  get speed(): number {
    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchBoost ? 6 : 1;
    return 0.8 * this.speedMul * boost * Math.max(Math.abs(this.horizonDistance), 1.5);
  }

  update(dt: number): void {
    this.acclimation.update(dt, this.space === 'M' ? slipstreamDepth(this.eye) : 0);
    const rotSpeed = 0.0022;
    if (this.lookDX || this.lookDY) {
      const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -this.lookDX * rotSpeed);
      const pitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -this.lookDY * rotSpeed);
      this.orientation.multiply(yaw).multiply(pitch);
      this.lookDX = this.lookDY = 0;
      this.auto = false;
    }
    const roll = (this.keys.has('KeyQ') ? 1 : 0) - (this.keys.has('KeyE') ? 1 : 0);
    if (roll) this.orientation.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll * 1.2 * dt));
    this.orientation.normalize();

    if (this.auto) {
      if (this.target) this.updateVoyage(dt);
      else this.updateAuto(dt);
      return;
    }

    const fwd = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0) + this.joy.y;
    const strafe = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0) + this.joy.x;
    const vert =
      (this.keys.has('Space') ? 1 : 0) - (this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('KeyC') ? 1 : 0) + this.thrust;
    if (!fwd && !strafe && !vert) return;
    const local = new THREE.Vector3(strafe, vert, -fwd);
    if (local.lengthSq() > 1) local.normalize();
    local.applyQuaternion(this.orientation).multiplyScalar(this.speed * dt);
    this.moveTo(add(this.eye, [local.x, local.y, local.z]));
  }

  /** Scripted descent: orbit -> pole -> through the horizon -> above the landing site, look at the sky. */
  private updateAuto(dt: number): void {
    if (this.space === 'N' || this.space === 'M') {
      this.auto = false;
      return;
    }
    const k = 1 - Math.exp(-dt / 2.2);
    if (this.space === 'A') {
      const target: Vec3 = [0, this.cosmo.R - 5, 0];
      this.moveTo(add(this.eye, scale(sub(target, this.eye), k)));
      if (this.space === 'A') {
        const d = this.horizonDistance;
        const level = 1 - THREE.MathUtils.smoothstep(d, 8, 120);
        const toCentre = normalize(scale(this.eye, -1));
        const horizonDir: Vec3 = [0.85, 0, -0.52];
        this.slerpTowards(normalize(add(scale(toCentre, 1 - level), scale(horizonDir, level))), level > 0.5 ? [0, 1, 0] : [0, 0, -1], dt);
      }
      return;
    }
    const [lx, lz] = this.opts.landing;
    const target: Vec3 = [lx, this.opts.ground(lx, lz) + 30, lz];
    const toTarget = sub(target, this.eye);
    this.moveTo(add(this.eye, scale(toTarget, k * 0.6)));
    // Once the descent has nearly settled, tilt up to take in the sky.
    const lookUp = 1 - THREE.MathUtils.smoothstep(Math.hypot(...toTarget), 4, 45);
    const horizonDir: Vec3 = [0.85, 0, -0.52];
    const skyward: Vec3 = normalize([0.85, 1.1, -0.52]);
    const dir = normalize(add(scale(horizonDir, 1 - lookUp), scale(skyward, lookUp)));
    this.slerpTowards(dir, [0, 1, 0], dt);
  }

  /** Autopilot to the mouth of a star-hole: leave Julianos, cross the Void, wait in the Slipstream. */
  private updateVoyage(dt: number): void {
    const star = this.target!;
    const goalM = holeApproachPoint(star);
    const t = this.opts.clock();
    const step = 3 * this.speed * dt;
    if (this.space === 'B') {
      this.moveTo(add(this.eye, [0, step, 0]));
      this.slerpTowards([0, 1, 0], [0, 0, -1], dt);
      return;
    }
    if (this.space === 'A' || this.space === 'N') {
      const goal = (this.space === 'N' ? NIRN : this.opts.worlds.active).toLocal(goalM, t);
      const out = normalize(this.eye);
      const toGoal = normalize(sub(goal, this.eye));
      // Climb away from the planet first so the straight line never cuts through it.
      const w = length(this.eye) < 3 * this.cosmo.R ? 1 : 0;
      const dir = normalize(add(scale(out, w), toGoal));
      this.moveTo(add(this.eye, scale(dir, step)));
      this.slerpTowards(toGoal, [0, 1, 0], dt);
      return;
    }
    const toGoal = sub(goalM, this.eye);
    const dist = length(toGoal);
    if (dist < 0.5) {
      this.auto = false;
      return;
    }
    this.moveTo(add(this.eye, scale(toGoal, Math.min(1, step / dist))));
    this.slerpTowards(normalize(sub(holeOf(star).centre, this.eye)), [0, 1, 0], dt);
  }

  private slerpTowards(dir: Vec3, up: Vec3, dt: number): void {
    const target = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().lookAt(new THREE.Vector3(), new THREE.Vector3(...dir), new THREE.Vector3(...up)),
    );
    this.orientation.slerp(target, 1 - Math.exp(-dt * 1.5));
  }

  /** The frame a space lives in: the active plane (A/B), Nirn (N), or none (M). */
  private frameOf(space: FlightSpace): PlaneWorld | null {
    if (space === 'A' || space === 'B') return this.opts.worlds.active;
    if (space === 'N') return NIRN;
    return null;
  }

  /** Distance from a world's centre in units of its activation radius (Nirn: 8 radii). */
  private ratio(w: PlaneWorld, pM: Vec3): number {
    return distance(pM, w.def.centreM) / (w === NIRN ? NIRN_ACTIVATION * w.def.radius : w.activationRadius);
  }

  /** Moves the eye, applying collisions and every crossing / change of frame. */
  moveTo(p: Vec3): void {
    if (this.space === 'B') {
      let eye = p;
      const floor = this.opts.ground(eye[0], eye[2]) + 1.5;
      if (eye[1] < floor) eye = [eye[0], floor, eye[2]];
      if (eye[1] > this.cosmo.skyHeight && this.opts.onLeavePlane) {
        const r = this.opts.onLeavePlane(eye, this.orientation);
        eye = r.eyeB;
        this.orientation.copy(r.orientation);
      }
      this.settleAB(eye);
      return;
    }

    // A, N, M: which world should hold the voyager? (Planes and Nirn, by activation ratio.)
    const t = this.opts.clock();
    const cur = this.frameOf(this.space);
    const pM = cur ? cur.fromLocal(p, t) : p;
    const curRatio = cur ? this.ratio(cur, pM) : Infinity;
    let best: PlaneWorld | null = this.opts.worlds.planeToEnter(pM);
    let bestRatio = best ? this.ratio(best, pM) : Infinity;
    const nirnRatio = this.ratio(NIRN, pM);
    if (nirnRatio < 1 && nirnRatio < bestRatio) {
      best = NIRN;
      bestRatio = nirnRatio;
    }
    if (best && best !== cur && bestRatio < 0.8 * curRatio) {
      this.switchTo(best, pM, cur, t);
      return;
    }
    if (cur && curRatio > (cur === NIRN ? NIRN_LEAVE / NIRN_ACTIVATION : VOYAGE_RADIUS / (cur.activationRadius / cur.sigma))) {
      this.space = 'M';
      this.eye = pM;
      this.orientation.premultiply(cur.spinQuaternion(t).invert());
      this.onCross?.('M');
      return;
    }
    if (this.space === 'M') {
      this.eye = constrain(p, this.acclimation);
      return;
    }
    if (this.space === 'N') {
      // The ground of the finite ball.
      const r = length(p);
      const [lon, lat] = dirToLonLat(scale(p, 1 / r));
      const floor = NIRN_RADIUS_CANON + Math.max(nirnSample(lon, lat).height, 0) + 1.5;
      this.eye = r < floor ? scale(p, floor / r) : p;
      return;
    }
    this.settleAB(p);
  }

  /** Hand over to another world: an exact similarity (centre, scale, spin). */
  private switchTo(w: PlaneWorld, pM: Vec3, from: PlaneWorld | null, t: number): void {
    if (from) this.orientation.premultiply(from.spinQuaternion(t).invert());
    this.orientation.premultiply(w.spinQuaternion(t));
    this.eye = w.toLocal(pM, t);
    if (w === NIRN) {
      this.space = 'N';
      this.onCross?.('N');
      return;
    }
    this.opts.worlds.active = w;
    this.opts.onActivate(w);
    this.space = 'A';
    this.onCross?.('A');
  }

  /** The A <-> B crossing of the active plane (Phi). */
  private settleAB(eye: Vec3): void {
    const pose: Pose = { space: this.space as SpaceId, eye, orientation: this.orientation };
    const next = settle(this.cosmo, pose);
    if (next.space !== this.space) {
      this.space = next.space;
      this.orientation.copy(next.orientation);
      this.onCross?.(next.space);
    }
    this.eye = next.eye;
  }

  // ---- input --------------------------------------------------------------------------

  private bindDesktop(): void {
    const el = this.el;
    el.addEventListener('click', (e) => {
      if ((e as PointerEvent).pointerType === 'mouse' || !('pointerType' in e)) el.requestPointerLock?.();
    });
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === el) {
        this.lookDX += e.movementX;
        this.lookDY += e.movementY;
      }
    });
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      this.keys.add(e.code);
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyC'].includes(e.code)) this.auto = false;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.speedMul = THREE.MathUtils.clamp(this.speedMul * Math.exp(-e.deltaY * 0.001), 0.05, 50);
      },
      { passive: false },
    );

    // Touch look: drag anywhere on the canvas that isn't a control.
    let lookId: number | null = null;
    let lx = 0;
    let ly = 0;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || lookId !== null) return;
      lookId = e.pointerId;
      lx = e.clientX;
      ly = e.clientY;
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lookId) return;
      this.lookDX += (e.clientX - lx) * 1.4;
      this.lookDY += (e.clientY - ly) * 1.4;
      lx = e.clientX;
      ly = e.clientY;
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId === lookId) lookId = null;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  /** Wires the touch joystick and thrust/boost buttons (elements created by the HUD). */
  bindTouch(stick: HTMLElement, knob: HTMLElement, up: HTMLElement, down: HTMLElement, boost: HTMLElement): void {
    let id: number | null = null;
    const radius = 48;
    const setKnob = (x: number, y: number) => {
      knob.style.transform = `translate(${x}px, ${y}px)`;
      this.joy = { x: x / radius, y: -y / radius };
      if (x || y) this.auto = false;
    };
    stick.addEventListener('pointerdown', (e) => {
      id = e.pointerId;
      stick.setPointerCapture(e.pointerId);
    });
    stick.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const r = stick.getBoundingClientRect();
      let x = e.clientX - (r.left + r.width / 2);
      let y = e.clientY - (r.top + r.height / 2);
      const l = Math.hypot(x, y);
      if (l > radius) {
        x *= radius / l;
        y *= radius / l;
      }
      setKnob(x, y);
    });
    const release = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null;
      setKnob(0, 0);
    };
    stick.addEventListener('pointerup', release);
    stick.addEventListener('pointercancel', release);
    const hold = (btn: HTMLElement, on: () => void, off: () => void) => {
      btn.addEventListener('pointerdown', (e) => {
        btn.setPointerCapture(e.pointerId);
        on();
      });
      btn.addEventListener('pointerup', off);
      btn.addEventListener('pointercancel', off);
    };
    hold(up, () => ((this.thrust = 1), (this.auto = false)), () => (this.thrust = 0));
    hold(down, () => ((this.thrust = -1), (this.auto = false)), () => (this.thrust = 0));
    hold(boost, () => (this.touchBoost = true), () => (this.touchBoost = false));
  }
}
