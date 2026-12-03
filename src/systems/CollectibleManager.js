import * as THREE from 'three';

const COUNT = 16;

const TYPES = {
  blossom: { color: 0xff9ec0, emissive: 0xff6fa3, points: 1, icon: '🌸', scale: 1, burst: 0xff9ec0 },
  dew: { color: 0x9be3ff, emissive: 0x4fb8ff, points: 2, icon: '💧', scale: .92, burst: 0x9be3ff },
  honey: { color: 0xffd25a, emissive: 0xff9d2e, points: 3, icon: '🍯', scale: 1.22, burst: 0xffd25a },
};

// Collectibles scattered around the world: pink blossoms (+1), starlight dewdrops (+2),
// and golden honeycombs (+3). Avoids solid props/cabin walls and magnetically pulls
// toward the player when close.
export class CollectibleManager {
  constructor(game) {
    this.game = game;
    this.items = [];
    const geo = new THREE.IcosahedronGeometry(.28, 0);
    for (let i = 0; i < COUNT; i++) {
      const m = new THREE.Mesh(geo,
        new THREE.MeshStandardMaterial({ color: 0xff9ec0, emissive: 0xff6fa3, emissiveIntensity: .5, roughness: .4 }));
      m.castShadow = true;
      game.scene.add(m);
      this.items.push({ m, x: 0, z: 0, t: 0, kind: 'blossom', pulled: false });
    }
  }

  _pickType(rng, indoors) {
    const r = rng();
    if (!indoors && r < .18) return 'honey';
    if (!indoors && r < .34) return 'dew';
    return 'blossom';
  }

  scatter(o) {
    const g = this.game, rng = g.rng, P = g.player.physics, indoors = g.terrain.mode === 'room';
    const colliders = indoors ? g.room.colliders : g.environment.colliders;
    let x, z, n = 0;
    do {
      x = indoors ? (rng() - .5) * 23 : Math.max(-94, Math.min(94, P.x + (rng() - .5) * 76));
      z = indoors ? (rng() - .5) * 17 : Math.max(-94, Math.min(94, P.z + (rng() - .5) * 76));
      n++;
    } while (n < 28 && (
      Math.hypot(x - P.x, z - P.z) < 3.5 ||
      (!indoors && Math.hypot(x + 42, z - 42) < 7.8) ||
      colliders.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + .95)
    ));
    o.x = x; o.z = z; o.t = 0; o.pulled = false;
    o.kind = this._pickType(rng, indoors);
    const spec = TYPES[o.kind];
    o.m.material.color.setHex(spec.color);
    o.m.material.emissive.setHex(spec.emissive);
    o.m.scale.setScalar(spec.scale);
    o.m.visible = true;
  }

  scatterAll() {
    this.items.forEach((o) => this.scatter(o));
  }

  update(tm, dt = 1 / 60) {
    const g = this.game, P = g.player.physics, terrain = g.terrain;
    for (const o of this.items) {
      const m = o.m;
      if (m.visible) {
        const dx = P.x - o.x, dz = P.z - o.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 2.2 && dist > .05 && Math.abs(P.y - terrain.height(o.x, o.z)) < 2.4) {
          const pull = Math.min(dist, 7.5 * dt);
          o.x += (dx / dist) * pull;
          o.z += (dz / dist) * pull;
        }
        const y = terrain.height(o.x, o.z) + .9 + Math.sin(tm * 2.2 + o.x) * .16;
        m.position.set(o.x, y, o.z);
        m.rotation.y = tm * (o.kind === 'honey' ? 1.8 : 1);
        m.rotation.x = o.kind === 'dew' ? Math.sin(tm * 1.5 + o.z) * .2 : 0;
        if (Math.hypot(o.x - P.x, o.z - P.z) < 1.25 && Math.abs(P.y + .9 - m.position.y) < 2) {
          const spec = TYPES[o.kind];
          m.visible = false;
          o.t = tm;
          g.spark.flash();
          if (g.particles) g.particles.burst(o.x, y, o.z, spec.burst, o.kind === 'honey' ? 12 : 8, 2.8, 6, 1.1);
          g.audio.notes(o.kind === 'honey' ? [784, 988, 1319, 1568] : [784, 988, 1319], .07, .05);
          g.hud.floatUp(spec.points > 1 ? `${spec.icon}+${spec.points}` : spec.icon);
          g.quests.gain(spec.points, spec.kind === 'honey' ? 'Golden Honeycomb!' : undefined);
          g.quests.track('collect');
        }
      } else if (tm - o.t > 14) this.scatter(o);
    }
  }
}
