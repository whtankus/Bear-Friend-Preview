import * as THREE from 'three';

// Lightweight meadow-only precipitation. It owns its own deterministic random
// stream and repositions a fixed pool of instanced drops around the player.
export class WeatherSystem {
  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.state = 'clear';
    this.remaining = 72;
    this.seed = 0x2f6e2b1;
    this.count = 180;
    this.wind = .9;

    this.drops = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(.006, .006, .34, 4),
      new THREE.MeshBasicMaterial({
        color: 0xe4f2ff, transparent: true, opacity: .58, depthWrite: false,
      }),
      this.count
    );
    this.drops.name = 'meadow-rain-instanced-drops';
    this.drops.frustumCulled = false;
    this.drops.visible = false;
    this._x = new Float32Array(this.count);
    this._y = new Float32Array(this.count);
    this._z = new Float32Array(this.count);
    this._dummy = new THREE.Object3D();

    for (let i = 0; i < this.count; i++) {
      this._x[i] = (this.random() - .5) * 30;
      this._z[i] = (this.random() - .5) * 30;
      this._y[i] = 5 + this.random() * 14;
    }
    scene.add(this.drops);
  }

  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  _advanceWeather(dt) {
    this.remaining -= dt;
    if (this.remaining > 0) return;
    if (this.state === 'clear') {
      this.state = this.random() < .62 ? 'drizzle' : 'rain';
      this.remaining = 24 + this.random() * 22;
    } else {
      this.state = 'clear';
      this.remaining = 85 + this.random() * 90;
    }
  }

  update(dt, time, playerX, playerZ, mode) {
    const outdoors = mode === 'garden';
    if (!outdoors) {
      this.drops.visible = false;
      return;
    }
    this._advanceWeather(dt);
    const raining = this.state !== 'clear';
    this.drops.visible = raining;

    if (this.scene.fog) {
      this.scene.fog.density = this.state === 'clear' ? .009 : (this.state === 'drizzle' ? .0105 : .012);
    }
    if (!raining) return;

    const activeCount = this.state === 'drizzle' ? 82 : this.count;
    const dummy = this._dummy;
    const fallSpeed = this.state === 'drizzle' ? 10 : 15.5;
    for (let i = 0; i < activeCount; i++) {
      let x = this._x[i] + this.wind * dt;
      let y = this._y[i] - fallSpeed * dt;
      let z = this._z[i];
      if (y < this.terrain.height(x, z) + .35 ||
          Math.abs(x - playerX) > 18 || Math.abs(z - playerZ) > 18) {
        x = playerX + (this.random() - .5) * 34;
        z = playerZ + (this.random() - .5) * 34;
        y = this.terrain.height(x, z) + 8 + this.random() * 12;
      }
      this._x[i] = x; this._y[i] = y; this._z[i] = z;
      dummy.position.set(x, y, z);
      dummy.rotation.set(.08, 0, -.035);
      const length = this.state === 'drizzle' ? .72 : 1;
      dummy.scale.set(1, length, 1);
      dummy.updateMatrix();
      this.drops.setMatrixAt(i, dummy.matrix);
    }
    this.drops.count = activeCount;
    this.drops.instanceMatrix.needsUpdate = true;
  }
}
