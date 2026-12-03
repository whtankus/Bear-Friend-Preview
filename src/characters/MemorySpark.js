import * as THREE from 'three';

// The glowing Memory Spark companion: hovers near the player, drifts toward the
// nearest uncollected blossom, and flares when one is collected.
export class MemorySpark {
  constructor(scene) {
    this.group = new THREE.Group();
    this.halo = new THREE.Mesh(new THREE.SphereGeometry(.5, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: .28, depthWrite: false }));
    this.light = new THREE.PointLight(0xffe9b0, .5, 9);
    this._target = new THREE.Vector3();
    this.flare = 0;
    this.group.add(new THREE.Mesh(new THREE.SphereGeometry(.16, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff6c8 })), this.halo, this.light);
    scene.add(this.group);
  }

  placeNear(x, y, z) {
    this.group.position.set(x + 1.5, y + 2.2, z);
  }

  flash() {
    this.flare = 1;
  }

  update(dt, tm, ix, iy, iz, face, blossoms, night) {
    let tx = ix - Math.sin(face) * 1.2 + Math.cos(face) * 1.6, tz = iz - Math.cos(face) * 1.2 - Math.sin(face) * 1.6;
    let near = 0, bd = 14;
    for (const o of blossoms) {
      if (!o.m.visible) continue;
      const d = Math.hypot(o.x - ix, o.z - iz);
      if (d < bd) {
        bd = d;
        near = 1;
        const k = Math.min(4, d * .5) / d;
        tx = ix + (o.x - ix) * k;
        tz = iz + (o.z - iz) * k;
      }
    }
    this.flare = Math.max(0, this.flare - dt * 1.5);
    this.group.position.lerp(this._target.set(tx, iy + 2.2 + Math.sin(tm * 3) * .15, tz), 1 - Math.exp(-3 * dt));
    this.halo.scale.setScalar(1 + .15 * Math.sin(tm * (near ? 9 : 5)) + (near ? .35 : 0) + this.flare * 1.2);
    this.light.intensity = .25 + .9 * night + this.flare * 1.5;
  }
}
