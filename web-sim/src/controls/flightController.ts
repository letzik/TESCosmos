// Unified flight input across both spaces: desktop pointer-lock WASD (+ Space / C(Ctrl) vertical,
// Shift boost, Q/E roll, wheel = speed) and touch (drag-to-look anywhere, left virtual joystick,
// right thrust/boost buttons). Speed scales with the distance to the horizon surface in the
// current space's own metric (d in Space A, depth below the sky in Space B), which is continuous
// across the crossing. Crossings are coordinate changes through Phi (see crossing.ts).

import * as THREE from 'three';
import type { Cosmology } from '../math/cosmology';
import { type Vec3, add, normalize, scale, sub } from '../math/vec';
import { type Pose, type SpaceId, settle } from './crossing';

export interface Bookmark {
  readonly name: string;
  readonly space: SpaceId;
  readonly eye: Vec3;
  readonly lookAt: Vec3;
  readonly up?: Vec3;
}

export interface FlightOptions {
  /** Ground height in Space B plane coordinates (for collision). */
  readonly ground: (x: number, z: number) => number;
  /** Where auto-traverse lands in Space B (plane coordinates). */
  readonly landing: readonly [number, number];
}

export class FlightController {
  space: SpaceId = 'A';
  eye: Vec3;
  readonly orientation = new THREE.Quaternion();
  speedMul = 1;
  auto = false;
  /** Called after every crossing with the new space. */
  onCross: ((space: SpaceId) => void) | null = null;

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
  }

  lookAt(target: Vec3, up: Vec3 = [0, 1, 0]): void {
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(...this.eye), new THREE.Vector3(...target), new THREE.Vector3(...up));
    this.orientation.setFromRotationMatrix(m);
  }

  /** Signed distance to the horizon in the current space (negative = Space B depth). */
  get horizonDistance(): number {
    return this.space === 'A' ? this.cosmo.horizonDistance(this.eye) : this.eye[1] - this.cosmo.skyHeight;
  }

  get speed(): number {
    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchBoost ? 6 : 1;
    return 0.8 * this.speedMul * boost * Math.max(Math.abs(this.horizonDistance), 1.5);
  }

  update(dt: number): void {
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
      this.updateAuto(dt);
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

  /** Scripted descent: orbit -> pole -> through the horizon -> above the landing site, look up. */
  private updateAuto(dt: number): void {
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
    // Turn to the zenith portal once the descent has nearly settled.
    const lookUp = 1 - THREE.MathUtils.smoothstep(Math.hypot(...toTarget), 4, 45);
    const zenith = normalize(sub([0, this.cosmo.zenithHeight, 0], this.eye));
    const horizonDir: Vec3 = [0.85, 0, -0.52];
    const dir = normalize(add(scale(horizonDir, 1 - lookUp), scale(zenith, lookUp)));
    this.slerpTowards(dir, lookUp > 0.5 ? [0, 0, -1] : [0, 1, 0], dt);
  }

  private slerpTowards(dir: Vec3, up: Vec3, dt: number): void {
    const target = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().lookAt(new THREE.Vector3(), new THREE.Vector3(...dir), new THREE.Vector3(...up)),
    );
    this.orientation.slerp(target, 1 - Math.exp(-dt * 1.5));
  }

  private moveTo(p: Vec3): void {
    let eye = p;
    if (this.space === 'B') {
      const floor = this.opts.ground(eye[0], eye[2]) + 1.5;
      if (eye[1] < floor) eye = [eye[0], floor, eye[2]];
    }
    const pose: Pose = { space: this.space, eye, orientation: this.orientation };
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
