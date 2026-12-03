import * as THREE from 'three';

const POOL_SIZE = 54;

// Lightweight pooled 3D particles for water splashes, landing dust, collectible
// bursts, petting hearts/sparkles, and campfire embers. All meshes live on the
// scene so Game.dispose() releases every geometry and material cleanly.
export class ParticleSystem {
  constructor(scene) {
    const geo = new THREE.SphereGeometry(.09, 6, 5);
    this.particles = [];
    for (let i = 0; i < POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .85, depthWrite: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.particles.push({ mesh, vx: 0, vy: 0, vz: 0, g: 9, age: 0, life: 0, baseScale: 1 });
    }
    this._cursor = 0;
  }

  spawn(x, y, z, { color = 0xffffff, vx = 0, vy = 2, vz = 0, gravity = 8, life = .6, scale = 1 } = {}) {
    const p = this.particles[this._cursor++ % POOL_SIZE];
    p.mesh.position.set(x, y, z);
    p.mesh.material.color.setHex(color);
    p.mesh.material.opacity = .9;
    p.mesh.scale.setScalar(scale);
    p.mesh.visible = true;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.g = gravity;
    p.age = 0;
    p.life = life;
    p.baseScale = scale;
  }

  burst(x, y, z, color, count = 8, speed = 2.6, gravity = 7, scale = 1) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (i % 2) * .3;
      const spd = speed * (.55 + (i % 3) * .25);
      this.spawn(x, y, z, {
        color,
        vx: Math.cos(a) * spd,
        vy: speed * (.75 + (i % 3) * .2),
        vz: Math.sin(a) * spd,
        gravity,
        life: .45 + (i % 3) * .12,
        scale,
      });
    }
  }

  update(dt) {
    for (const p of this.particles) {
      if (!p.mesh.visible) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.mesh.visible = false;
        continue;
      }
      const u = p.age / p.life;
      p.vy -= p.g * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.scale.setScalar(p.baseScale * (1 - u * .75));
      p.mesh.material.opacity = .9 * (1 - u);
    }
  }
}
