import * as THREE from 'three';
import { clamp } from '../core/util.js';

// Sky colour, fog, hemisphere/sun intensity and sun position over the day.
// t runs 0..1 (a full cycle is 240 s while `auto` is on); `night` is 0..1.
export class DayNightCycle {
  constructor({ scene, hemi, sun, cloudMaterial }) {
    this.scene = scene;
    this.hemi = hemi;
    this.sun = sun;
    this.cloudMaterial = cloudMaterial;
    this.t = .28;
    this.auto = true;
    this.night = 0;
    this.sunOffset = new THREE.Vector3(30, 50, 20);
    this._sky = new THREE.Color();
    this._sunWhite = new THREE.Color(0xfff5ea);
    this._warm = new THREE.Color(0xff9b6a);
    this._stops = [[0, 0xf2c8b8], [.2, 0xa8cde8], [.48, 0xb6d9f2], [.64, 0xdca08e], [.73, 0x806aa8],
      [.82, 0x1b2042], [.93, 0x1b2042], [1, 0xf2c8b8]].map((a) => [a[0], new THREE.Color(a[1])]);
  }

  apply(t) {
    const stops = this._stops, sky = this._sky;
    for (let i = 1; i < stops.length; i++) {
      if (t <= stops[i][0]) {
        const a = stops[i - 1], b = stops[i];
        sky.copy(a[1]).lerp(b[1], (t - a[0]) / (b[0] - a[0]));
        break;
      }
    }
    const dl = clamp(.5 + .65 * Math.sin((t - .1) * 6.2832), 0, 1);
    this.night = clamp((.38 - dl) / .38, 0, 1);
    this.scene.background.copy(sky);
    this.scene.fog.color.copy(sky);
    this.hemi.intensity = .24 + .44 * dl;
    this.sun.intensity = .12 + .68 * dl;
    this.sun.color.copy(this._sunWhite).lerp(this._warm, clamp(1 - dl * 1.6, 0, 1) * .85);
    const an = (t - .1) * 6.2832;
    this.sunOffset.set(Math.cos(an) * 48, Math.max(10, Math.sin(an) * 56 + 10), 22);
    this.cloudMaterial.color.set(0xf8f0f4).lerp(sky, .35 + .52 * this.night);
  }

  update(dt) {
    if (this.auto) this.t = (this.t + dt / 240) % 1;
    this.apply(this.t);
  }

  followPlayer(ix, iz) {
    this.sun.position.set(ix + this.sunOffset.x, this.sunOffset.y, iz + this.sunOffset.z);
    this.sun.target.position.set(ix, 0, iz);
  }
}
