import * as THREE from 'three';
import { clamp } from '../core/util.js';

const makeStops = (list) => list.map((a) => [a[0], new THREE.Color(a[1])]);

function sample(stops, t, out) {
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const a = stops[i - 1], b = stops[i];
      out.copy(a[1]).lerp(b[1], (t - a[0]) / (b[0] - a[0]));
      return out;
    }
  }
  return out.copy(stops[stops.length - 1][1]);
}

// Sky colours, fog, hemisphere/sun colour + intensity and sun position over the day.
// t runs 0..1 (a full cycle is 240 s while `auto` is on); `night` is 0..1.
// Low sun gives warm, long golden light; midday is bright and neutral; night is a
// cool, dim moonlight. Rain / drizzle gently greys the sky and softens the light.
export class DayNightCycle {
  constructor({ scene, hemi, sun, cloudMaterial, sky = null }) {
    this.scene = scene;
    this.hemi = hemi;
    this.sun = sun;
    this.sky = sky;
    this.cloudMaterial = cloudMaterial;
    this.t = .28;
    this.auto = true;
    this.night = 0;
    this.overcast = 0;
    this._overcastTarget = 0;
    this.sunOffset = new THREE.Vector3(30, 50, 20);
    this._sky = new THREE.Color();
    this._zenith = new THREE.Color();
    this._tmp = new THREE.Color();
    this._sunWhite = new THREE.Color(0xfffaf2);
    this._warm = new THREE.Color(0xff9d63);
    this._moon = new THREE.Color(0x94a8ff);
    this._grey = new THREE.Color(0xb9c0c9);
    this._greyZenith = new THREE.Color(0x8793a3);
    this._hemiDay = new THREE.Color(0xd6e8ff);
    this._hemiGold = new THREE.Color(0xffd7b0);
    this._hemiNight = new THREE.Color(0x4a5aa0);
    this._gndDay = new THREE.Color(0x7aa660);
    this._gndGold = new THREE.Color(0x9a8650);
    this._gndNight = new THREE.Color(0x232f3a);
    // horizon colour (also the fog colour) and zenith colour over the day
    this._stops = makeStops([[0, 0xffd9c2], [.2, 0xcbe6f7], [.48, 0xd4ebfa], [.64, 0xf2c0a0], [.73, 0xb298d4],
      [.82, 0x2f3564], [.93, 0x2f3564], [1, 0xffd9c2]]);
    this._zenithStops = makeStops([[0, 0x8aa0d4], [.2, 0x6fb2ea], [.48, 0x5aa4e6], [.64, 0x7f90d0], [.73, 0x4a4a95],
      [.82, 0x131a3c], [.93, 0x131a3c], [1, 0x8aa0d4]]);
  }

  // 'clear' | 'drizzle' | 'rain'
  setWeather(state) {
    this._overcastTarget = state === 'rain' ? 1 : state === 'drizzle' ? .55 : 0;
  }

  apply(t) {
    const sky = sample(this._stops, t, this._sky);
    const zen = sample(this._zenithStops, t, this._zenith);
    const dl = clamp(.5 + .65 * Math.sin((t - .1) * 6.2832), 0, 1);
    this.night = clamp((.35 - dl) / .35, 0, 1);
    const oc = this.overcast;
    // golden = how close the sun is to the horizon while still up (0 at noon and at night)
    const golden = clamp(1 - Math.abs(dl - .38) / .38, 0, 1) * (1 - this.night);

    if (oc > 0) {
      sky.lerp(this._tmp.copy(this._grey).multiplyScalar(.35 + .65 * dl), oc * .7);
      zen.lerp(this._tmp.copy(this._greyZenith).multiplyScalar(.3 + .7 * dl), oc * .75);
    }
    this.scene.background.copy(sky);
    this.scene.fog.color.copy(sky);

    // hemisphere: blue sky light + green/golden ground bounce, cooler and dimmer at night
    this.hemi.intensity = (.34 + .46 * dl) * (1 - .12 * oc);
    this.hemi.color.copy(this._hemiDay).lerp(this._hemiGold, golden * .75).lerp(this._hemiNight, this.night);
    this.hemi.groundColor.copy(this._gndDay).lerp(this._gndGold, golden * .6).lerp(this._gndNight, this.night);

    // sun: white at noon, warm amber when low, cool moonlight at night
    this.sun.intensity = (.14 + .7 * dl) * (1 - .55 * oc);
    this.sun.color.copy(this._sunWhite).lerp(this._warm, clamp(1 - dl * 1.6, 0, 1) * .85);
    this.sun.color.lerp(this._moon, this.night * .9);

    const an = (t - .1) * 6.2832;
    this.sunOffset.set(Math.cos(an) * 45, Math.max(10, Math.sin(an) * 55 + 10), 20);
    this.cloudMaterial.color.set(0xffffff).lerp(sky, .3 + .5 * this.night);
    if (oc > 0) this.cloudMaterial.color.lerp(this._tmp.copy(this._grey).multiplyScalar(.55 + .45 * dl), oc * .6);

    if (this.sky) {
      const u = this.sky.uniforms;
      u.horizon.value.copy(sky);
      u.zenith.value.copy(zen);
      // the true (unclamped) sun direction so the disc sets below the horizon at dusk
      u.sunDir.value.set(Math.cos(an) * 45, Math.sin(an) * 55 + 4, 20);
      u.glow.value.copy(this._sunWhite).lerp(this._warm, clamp(1 - dl * 1.4, 0, 1));
      u.glowAmt.value = clamp(dl * 2.2, 0, 1) * (1 - oc * .85);
    }
  }

  update(dt) {
    if (this.auto) this.t = (this.t + dt / 240) % 1;
    this.overcast += (this._overcastTarget - this.overcast) * (1 - Math.exp(-dt * .6));
    this.apply(this.t);
  }

  followPlayer(ix, iz) {
    this.sun.position.set(ix + this.sunOffset.x, this.sunOffset.y, iz + this.sunOffset.z);
    this.sun.target.position.set(ix, 0, iz);
  }
}
