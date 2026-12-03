import * as THREE from 'three';

const COUNT = 140;

// Drifting blossom petals around the player (garden only).
export class Petals {
  constructor(scene, rng, terrain) {
    this.rng = rng;
    this.terrain = terrain;
    const geo = new THREE.BufferGeometry();
    this._pos = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT * 3; i++) this._pos[i] = (rng() - .5) * 50;
    geo.setAttribute('position', new THREE.BufferAttribute(this._pos, 3));
    this._geo = geo;
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xffb3cf, size: .3, transparent: true, opacity: .85, depthWrite: false }));
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  update(dt, tm, ix, iz) {
    const pp = this._pos, rng = this.rng, terrain = this.terrain;
    for (let i = 0; i < COUNT; i++) {
      let x = pp[i * 3], y = pp[i * 3 + 1] - dt * .7, z = pp[i * 3 + 2];
      x += Math.sin(tm * .8 + i) * dt * .6;
      if (y < terrain.height(x, z) + .1 || Math.abs(x - ix) > 25 || Math.abs(z - iz) > 25) {
        x = ix + (rng() - .5) * 50;
        z = iz + (rng() - .5) * 50;
        y = terrain.height(x, z) + 6 + rng() * 8;
      }
      pp[i * 3] = x; pp[i * 3 + 1] = y; pp[i * 3 + 2] = z;
    }
    this._geo.attributes.position.needsUpdate = true;
  }
}
