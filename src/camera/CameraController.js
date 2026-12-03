import * as THREE from 'three';
import { clamp } from '../core/util.js';

// Third-person orbit camera: drag to look, wheel to zoom, smoothed yaw/pitch,
// smoothed follow target, subtle sprint/sit FOV feel, terrain-aware height
// outdoors and room-bounds indoors.
export class CameraController {
  constructor(camera, terrain) {
    this.camera = camera;
    this.terrain = terrain;
    this.yaw = 0;
    this.pitch = .42;
    this.dist = 7.5;
    this.sens = 1;
    this._yawS = 0;
    this._pitchS = .42;
    this._target = new THREE.Vector3();   // smoothed look-at point
    this._tmp = new THREE.Vector3();
  }

  rotate(dx, dy) {
    this.yaw -= dx * .006 * this.sens;
    this.pitch = clamp(this.pitch + dy * .005 * this.sens, .12, 1.2);
  }

  zoom(deltaY) {
    this.dist = clamp(this.dist + deltaY * .006, 4, 12);
  }

  // Jump straight to a player position without smoothing.
  snapTo(x, y, z) {
    this._target.set(x, y + 1.5, z);
    this.camera.position.set(x + Math.sin(this._yawS) * 7.5, y + 5, z + Math.cos(this._yawS) * 7.5);
  }

  // Put the camera behind a player who faces `face` (radians), without smoothing.
  lookBehind(face) {
    this.yaw = this._yawS = face + Math.PI;
  }

  update(dt, ix, iy, iz, { running = false, sitting = false } = {}) {
    const cam = this.camera, ct = this._target, tp = this._tmp;
    const k = 1 - Math.exp(-16 * dt);
    this._yawS += (this.yaw - this._yawS) * k;
    this._pitchS += (this.pitch - this._pitchS) * k;
    tp.set(ix, iy + (sitting ? 1.25 : 1.5), iz);
    ct.lerp(tp, 1 - Math.exp(-12 * dt));
    const cp = Math.cos(this._pitchS);
    const activeDist = sitting ? Math.min(this.dist, 6.2) : this.dist;
    let cx = ct.x + Math.sin(this._yawS) * cp * activeDist, cz = ct.z + Math.cos(this._yawS) * cp * activeDist, cy = ct.y + Math.sin(this._pitchS) * activeDist;
    if (this.terrain.mode === 'room') { cx = clamp(cx, -13.6, 13.6); cz = clamp(cz, -10.6, 10.6); cy = clamp(cy, .9, 8.4); }
    else cy = Math.max(cy, this.terrain.height(cx, cz) + 1.2);
    cam.position.lerp(tp.set(cx, cy, cz), 1 - Math.exp(-14 * dt));
    cam.lookAt(ct);

    const targetFov = sitting ? 52 : running ? 58.5 : 55;
    if (typeof cam.fov === 'number' && Math.abs(targetFov - cam.fov) > .03) {
      cam.fov += (targetFov - cam.fov) * (1 - Math.exp(-6 * dt));
      if (cam.updateProjectionMatrix) cam.updateProjectionMatrix();
    }
  }
}
