import * as THREE from 'three';
import { addSway } from './Environment.js';
import { MAIN_POND, SMALL_PONDS } from './Terrain.js';

export const CABIN = { x: -42, z: 42 };
export const CAMPFIRE = { x: -18, z: 4 };
export const FLOWER_GARDEN = { x: 42, z: 24 };
export const TEA_CABIN = { x: 16, z: -54 };
export const VIEWPOINT = { x: 64, z: -56 };
export const MUSHROOM_GROVE = { x: -56, z: -54 };
export const RIVER_SEAT = { x: 20, z: -9 };
const POND = SMALL_PONDS[0];
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// Everything that makes the meadow feel connected and alive on top of the base world:
// a home with a real front door linked by dirt paths to the meadow and the bridge, a
// garden around it, pine / birch / cherry-blossom trees and berry bushes, a pond dock,
// jumping fish and ripples. It owns its own seeded random stream so it can never
// reshuffle the base world's layout.
export class WorldExtras {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.terrain = game.terrain;
    this.environment = game.environment;
    this.life = game.meadowLife;
    this.details = game.environment.details;
    this.objects = [];
    this.colliders = [];
    this.surfaces = [];
    this.pathLines = [];
    this.placed = [];
    this.seats = [];
    this.berryBushes = [];
    this.seed = 0x5eed1234;
    this.water = null;
    this.doorPos = { x: CABIN.x - 5.6, z: CABIN.z };
    this.spawn = { x: CABIN.x - 8.8, z: CABIN.z, face: -Math.PI / 2 };
    this.mailboxPos = { x: CABIN.x - 7.5, z: CABIN.z + 7.4 };
    this._rippleT = 0;
    this._emberT = 0;
    this._zero = new THREE.Object3D();
    this._zero.position.set(0, -50, 0);
    this._zero.scale.setScalar(0);
    this._zero.updateMatrix();
    this.pondY = this.terrain.baseHeight(POND.x, POND.z) + 1.05;
    this.lanternMaterial = new THREE.MeshStandardMaterial({ color: 0xffe4a8, emissive: 0xffb84d, emissiveIntensity: .35 });

    this._buildPaths();
    this._clearBuildAreas();
    this._buildCabinGarden();
    this._buildRiversideSeating();
    this._buildFlowerGarden();
    this._buildTeaCabin();
    this._buildMountainViewpoint();
    this._buildMushroomGrove();
    this._buildScenicVista();
    this._buildSmallDetails();
    this._buildTrees();
    this._buildBushes();
    this._buildCampfire();
    this._buildFishAndRipples();
    this._buildSmoke();
  }

  random() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  _add(o) { this.scene.add(o); this.objects.push(o); return o; }

  // ---- helpers ------------------------------------------------------------------------
  _pathDist(x, z) {
    let best = Infinity;
    for (const line of this.pathLines) {
      for (let i = 0; i < line.length - 1; i++) {
        const a = line[i], b = line[i + 1], dx = b[0] - a[0], dz = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
        best = Math.min(best, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
      }
    }
    return best;
  }

  _smooth(points) {
    const out = [], cm = (p0, p1, p2, p3, t) => .5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
      for (let j = 0; j < 8; j++) { const t = j / 8; out.push([cm(p0[0], p1[0], p2[0], p3[0], t), cm(p0[1], p1[1], p2[1], p3[1], t)]); }
    }
    out.push(points[points.length - 1]);
    return out;
  }

  _ribbon(points, halfWidth, name) {
    const c = this._smooth(points), pos = [], uv = [], idx = [];
    for (let i = 0; i < c.length; i++) {
      const a = c[Math.max(0, i - 1)], b = c[Math.min(c.length - 1, i + 1)];
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1, sx = -dz / len, sz = dx / len;
      for (const side of [-1, 1]) {
        const x = c[i][0] + sx * halfWidth * side, z = c[i][1] + sz * halfWidth * side;
        pos.push(x, this.terrain.height(x, z) + .08, z); uv.push(side < 0 ? 0 : 1, i);
      }
      if (i < c.length - 1) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.details.pathMaterial || new THREE.MeshStandardMaterial({ color: 0xb99572, roughness: .98, side: THREE.DoubleSide }));
    m.name = name; m.receiveShadow = true;
    this.pathLines.push(c);
    return this._add(m);
  }

  // ---- paths linking the rotated home, meadow, gardens, bridge, woods & viewpoint ----
  _buildPaths() {
    this._ribbon([[CABIN.x - 9, CABIN.z], [-56, 42], [-56, 54], [-42, 57], [-28, 46], [-20, 32], [-10, 22]], 1.45, 'path-home-to-meadow');
    this._ribbon([[-5, 15], [-10, 10], [-15, 6]], 1.25, 'path-meadow-to-camp');
    this._ribbon([[2, 1], [14, 8], [28, 16], [FLOWER_GARDEN.x - 4, FLOWER_GARDEN.z]], 1.35, 'path-meadow-to-garden');
    this._ribbon([[7, -5], [14, -7], [RIVER_SEAT.x - 2, RIVER_SEAT.z + 2]], 1.25, 'path-trail-to-riverseat');
    const b = this.life.bridgeInfo, e = b.half + .3;
    const ends = [[b.x + b.nx * e, b.z + b.nz * e], [b.x - b.nx * e, b.z - b.nz * e]].sort((p, q) => q[1] - p[1]);
    const north = ends[0], south = ends[1];
    const dir = [south[0] - b.x, south[1] - b.z], dl = Math.hypot(dir[0], dir[1]) || 1;
    this._ribbon([[2, 1], [.5, -7], [(north[0] + 1) / 2, (north[1] - 9) / 2], north], 1.45, 'path-trail-to-bridge');
    this._ribbon([south, [south[0] + dir[0] / dl * 5 + 1.5, south[1] + dir[1] / dl * 5], [10, -40], [TEA_CABIN.x, TEA_CABIN.z + 7.5]], 1.45, 'path-bridge-to-woods');
    this._ribbon([[TEA_CABIN.x + 6, TEA_CABIN.z], [34, -52], [48, -54], [VIEWPOINT.x - 6, VIEWPOINT.z]], 1.35, 'path-woods-to-viewpoint');
    this._ribbon([[8, -40], [-14, -44], [-36, -48], [MUSHROOM_GROVE.x + 6, MUSHROOM_GROVE.z + 2]], 1.25, 'path-woods-to-mushrooms');
  }

  // Remove base-world trees and rocks that would sit on builds, clearings, or paths.
  _clearBuildAreas() {
    const env = this.environment, b = this.life.bridgeInfo, dead = new Set();
    const blocked = (x, z) => Math.hypot(x - CABIN.x, z - CABIN.z) < 16
      || Math.hypot(x - b.x, z - b.z) < 9
      || Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z) < 8.5
      || Math.hypot(x - RIVER_SEAT.x, z - RIVER_SEAT.z) < 6.5
      || Math.hypot(x - FLOWER_GARDEN.x, z - FLOWER_GARDEN.z) < 11.5
      || Math.hypot(x - TEA_CABIN.x, z - TEA_CABIN.z) < 11
      || Math.hypot(x - VIEWPOINT.x, z - VIEWPOINT.z) < 10.5
      || Math.hypot(x - MUSHROOM_GROVE.x, z - MUSHROOM_GROVE.z) < 9.5
      || this._pathDist(x, z) < 2.8;
    const zero = this._zero.matrix, td = env.treeData;
    for (let i = 0; i < td.length; i++) {
      if (!blocked(td[i].x, td[i].z)) continue;
      env.trunk.setMatrixAt(i, zero); env.leaf1.setMatrixAt(i, zero); env.leaf2.setMatrixAt(i, zero); env.leafCrown.setMatrixAt(i, zero);
      for (let j = 0; j < 4; j++) { env.leaf3.setMatrixAt(i * 4 + j, zero); env.branches.setMatrixAt(i * 4 + j, zero); }
      dead.add(env.colliders[i]);
    }
    [env.trunk, env.leaf1, env.leaf2, env.leafCrown, env.leaf3, env.branches].forEach((m) => { m.instanceMatrix.needsUpdate = true; });
    const dc = this.details.colliders, rocks = this.details.rocks;
    for (let i = 0; i < 112 && i < dc.length; i++) {
      if (blocked(dc[i].x, dc[i].z)) { rocks.setMatrixAt(i, zero); dead.add(dc[i]); }
    }
    rocks.instanceMatrix.needsUpdate = true;
    dc.slice(-4).forEach((c) => dead.add(c));     // the four sparse circles the old cabin used
    for (let i = env.colliders.length - 1; i >= 0; i--) if (dead.has(env.colliders[i])) env.colliders.splice(i, 1);
  }

  // ---- the rotated home (facing left -X): door, gable, sign, fence, mailbox, lanterns -
  _buildCabinGarden() {
    const cabin = this.details.cabin, bx = CABIN.x, bz = CABIN.z;
    cabin.rotation.y = -Math.PI / 2;
    const toWorld = (lx, lz) => [bx - lz, bz + lx];
    const wood = new THREE.MeshStandardMaterial({ color: 0x8b5e42, roughness: .94 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xc99c72, roughness: .88 });
    const board = (parent, w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
    };
    // Swung-open planked wooden front door matching LivingRoom's door
    const hinge = new THREE.Group(); hinge.position.set(-1.68, .35, 4.92); hinge.rotation.y = -1.22; cabin.add(hinge);
    board(hinge, 1.75, 4.45, .16, wood, .88, 2.25, 0);
    for (let i = 0; i < 3; i++) board(hinge, .05, 4.1, .05, trim, .3 + i * .55, 2.25, .1);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(.09, 8, 6), this.lanternMaterial); knob.position.set(1.52, 2.15, .12); hinge.add(knob);
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.1), new THREE.MeshStandardMaterial({ color: 0xb85c6a, roughness: 1 }));
    mat.rotation.x = -Math.PI / 2; mat.position.set(0, .46, 5.75); cabin.add(mat);                // welcome mat
    // Fill the front and back gables in matching cream-blush cottage plaster
    const gableMat = new THREE.MeshStandardMaterial({ color: 0xf8e5ea, roughness: .94, side: THREE.DoubleSide });
    for (const z of [4.9, -4.9]) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-5.2, 5.8, z, 5.2, 5.8, z, 0, 8.85, z]), 3));
      g.setIndex([0, 1, 2]); g.computeVertexNormals();
      const m = new THREE.Mesh(g, gableMat); m.castShadow = true; cabin.add(m);
    }
    const signCanvas = document.createElement('canvas'); signCanvas.width = 256; signCanvas.height = 80;
    const sx = signCanvas.getContext('2d'); sx.fillStyle = '#d9a86c'; sx.fillRect(0, 0, 256, 80);
    sx.strokeStyle = '#7a4f33'; sx.lineWidth = 6; sx.strokeRect(3, 3, 250, 74);
    sx.fillStyle = '#5b3a26'; sx.font = 'bold 40px system-ui, sans-serif'; sx.textAlign = 'center'; sx.textBaseline = 'middle';
    sx.fillText('Bear Home', 128, 42);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(signCanvas), roughness: .9 }));
    sign.position.set(0, 6.85, 5.0); cabin.add(sign);
    // solid walls with a gap at the left-facing (-X) door
    const cols = [], put = (lx, lz) => { const [wx, wz] = toWorld(lx, lz); cols.push({ x: wx, z: wz, r: .3 }); };
    for (let t = -4.9; t <= 4.9; t += 1.2) { put(t, -4.75); put(-4.75, t); put(4.75, t); if (Math.abs(t) > 2.5) put(t, 4.75); }
    put(-2.6, 4.75); put(2.6, 4.75);
    this.colliders.push(...cols);
    // picket fence framing the rotated left-facing front yard (gate open at x = -54, z = 38..46)
    const segs = [[-54, 32, -54, 38], [-54, 46, -54, 52], [-54, 32, -44, 32], [-54, 52, -51, 52]];
    let pickets = 0; segs.forEach((s) => { pickets += Math.ceil(Math.hypot(s[2] - s[0], s[3] - s[1]) / .4) + 1; });
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(.12, .95, .07), new THREE.MeshStandardMaterial({ color: 0xf2e6d0, roughness: .9 }), pickets);
    const rails = [], dummy = new THREE.Object3D(); let pi = 0;
    const railMat = new THREE.MeshStandardMaterial({ color: 0xe3d3b8, roughness: .9 });
    segs.forEach((s) => {
      const len = Math.hypot(s[2] - s[0], s[3] - s[1]), n = Math.ceil(len / .4), ang = Math.atan2(s[2] - s[0], s[3] - s[1]) + Math.PI / 2;
      for (let i = 0; i <= n; i++) {
        const t = i / n, x = s[0] + (s[2] - s[0]) * t, z = s[1] + (s[3] - s[1]) * t, h = .85 + (i % 2) * .1;
        dummy.position.set(x, this.terrain.height(x, z) + h * .5, z); dummy.rotation.set(0, ang, 0); dummy.scale.set(1, h / .95, 1); dummy.updateMatrix(); posts.setMatrixAt(pi++, dummy.matrix);
      }
      for (const y of [.28, .62]) {
        const r = new THREE.Mesh(new THREE.BoxGeometry(.06, .07, len), railMat);
        r.position.set((s[0] + s[2]) / 2, this.terrain.height((s[0] + s[2]) / 2, (s[1] + s[3]) / 2) + y, (s[1] + s[3]) / 2);
        r.rotation.y = Math.atan2(s[2] - s[0], s[3] - s[1]); r.castShadow = true; rails.push(this._add(r));
      }
      for (let d = 0; d <= len; d += 1.3) this.colliders.push({ x: s[0] + (s[2] - s[0]) * d / len, z: s[1] + (s[3] - s[1]) * d / len, r: .12 });
    });
    posts.name = 'home-picket-fence'; posts.castShadow = true; posts.instanceMatrix.needsUpdate = true; this._add(posts);
    // Cute wooden garden arch over the left-facing Bear Home front gate (-54, 42)
    const gateY = this.terrain.height(-54, bz);
    const gate = new THREE.Group(); gate.name = 'home-garden-arch'; gate.position.set(-54, gateY, bz); gate.rotation.y = -Math.PI / 2;
    board(gate, .18, 2.8, .18, wood, -1.9, 1.4, 0);
    board(gate, .18, 2.8, .18, wood, 1.9, 1.4, 0);
    board(gate, 4.3, .2, .32, trim, 0, 2.85, 0);
    board(gate, 3.9, .14, .22, wood, 0, 3.02, 0);
    this._add(gate);
    this.colliders.push({ x: -54, z: bz - 1.9, r: .2 }, { x: -54, z: bz + 1.9, r: .2 });
    // mailbox at rotated front yard
    const mb = new THREE.Group(); mb.position.set(this.mailboxPos.x, this.terrain.height(this.mailboxPos.x, this.mailboxPos.z), this.mailboxPos.z); mb.name = 'home-mailbox'; mb.rotation.y = -Math.PI / 2;
    board(mb, .1, 1.1, .1, wood, 0, .55, 0);
    board(mb, .5, .36, .7, new THREE.MeshStandardMaterial({ color: 0x4d78a8, roughness: .7 }), 0, 1.2, 0);
    board(mb, .05, .24, .05, new THREE.MeshStandardMaterial({ color: 0xd9534f }), .3, 1.4, -.1);
    this._add(mb); this.colliders.push({ x: this.mailboxPos.x, z: this.mailboxPos.z, r: .25 });
    // flower planters either side of the rotated door and lantern posts
    const flowerPalette = [0xff9ec0, 0xfff2a8, 0xd9c7f5, 0xff8d7a], flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(.13, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .7 }), 28);
    let fi = 0, col = new THREE.Color();
    for (const side of [-1, 1]) {
      const [px, pz] = toWorld(side * 3.8, 6.0), g = this.terrain.height(px, pz);
      const box = board(this.scene, .8, .5, 2.4, wood, px, g + .25, pz); this.objects.push(box);
      for (let i = 0; i < 14; i++) {
        dummy.position.set(px + ((i % 2) - .5) * .35, g + .62 + (i % 3) * .05, pz + (i / 13 - .5) * 2.1); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(.8 + (i % 4) * .12); dummy.updateMatrix();
        flowers.setMatrixAt(fi, dummy.matrix); flowers.setColorAt(fi, col.setHex(flowerPalette[(i + (side > 0 ? 2 : 0)) % 4])); fi++;
      }
      const [lx, lz] = toWorld(side * 2.55, 7.6);
      const lamp = new THREE.Group(); lamp.position.set(lx, this.terrain.height(lx, lz), lz);
      board(lamp, .12, 2.1, .12, wood, 0, 1.05, 0);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(.2, 10, 8), this.lanternMaterial); bulb.position.set(0, 2.25, 0); lamp.add(bulb);
      this._add(lamp); this.colliders.push({ x: lx, z: lz, r: .2 });
    }
    flowers.name = 'home-planter-flowers'; flowers.instanceMatrix.needsUpdate = true; if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true; this._add(flowers);
    // a log pile beside the rotated cabin
    const logMat = new THREE.MeshStandardMaterial({ color: 0x7c5539, roughness: 1 }), endMat = new THREE.MeshStandardMaterial({ color: 0xd8b98a, roughness: 1 });
    const [lpx, lpz] = toWorld(6.6, -1);
    const pile = new THREE.Group(); pile.position.set(lpx, this.terrain.height(lpx, lpz), lpz); pile.name = 'home-log-pile';
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4 - r; c++) {
      const lg = new THREE.Mesh(new THREE.CylinderGeometry(.22, .22, 1.8, 8), logMat); lg.rotation.x = Math.PI / 2; lg.position.set(c * .46 + r * .23 - .7, .25 + r * .4, 0); lg.castShadow = true; pile.add(lg);
      const cap = new THREE.Mesh(new THREE.CircleGeometry(.2, 8), endMat); cap.position.set(c * .46 + r * .23 - .7, .25 + r * .4, .91); pile.add(cap);
    }
    this._add(pile); this.colliders.push({ x: lpx, z: lpz, r: 1.0 });
  }

  // ---- riverside 2-bear seating overlooking the flowing river ----------------------------
  _buildRiversideSeating() {
    const rx = RIVER_SEAT.x, rz = RIVER_SEAT.z, ry = this.terrain.baseHeight(rx, rz);
    const area = new THREE.Group(); area.name = 'riverside-two-bear-seating';
    area.position.set(rx, ry, rz);
    const wood = new THREE.MeshStandardMaterial({ color: 0x9b6e49, roughness: .9 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xd6b084, roughness: .86 });
    const cushion = new THREE.MeshStandardMaterial({ color: 0xf6b8cf, roughness: .95 });
    const stone = new THREE.MeshStandardMaterial({ color: 0x948d83, roughness: .95, flatShading: true });
    const add = (geo, mat, x, y, z, rx0 = 0, ry0 = 0) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx0, ry0, 0);
      m.castShadow = m.receiveShadow = true; area.add(m); return m;
    };
    // Natural stone patio pad beside the river
    add(new THREE.CylinderGeometry(3.3, 3.5, .12, 16), stone, 0, .05, 0);
    // Two cozy bear chairs facing the river (-Z / north-northwest toward the water)
    for (const [cx, id, label] of [[-1.15, 'river-seat-1', 'Riverside Seat Left'], [1.15, 'river-seat-2', 'Riverside Seat Right']]) {
      add(new THREE.BoxGeometry(1.15, .12, .75), trim, cx, .48, .25);
      add(new THREE.BoxGeometry(.96, .09, .62), cushion, cx, .57, .25);
      add(new THREE.BoxGeometry(1.15, .58, .1), wood, cx, .82, .6);
      for (const lx of [-.48, .48]) add(new THREE.BoxGeometry(.12, .48, .6), wood, cx + lx, .24, .25);
      this.colliders.push({ x: rx + cx, z: rz + .55, r: .42 });
      this.seats.push({ id, label, x: rx + cx, y: ry + .45, z: rz + .15, face: Math.PI });
    }
    // Small tea table & lantern between the two seats
    add(new THREE.CylinderGeometry(.38, .42, .46, 10), wood, 0, .25, .25);
    add(new THREE.CylinderGeometry(.48, .48, .07, 12), trim, 0, .5, .25);
    add(new THREE.CylinderGeometry(.1, .12, .18, 8), this.lanternMaterial, 0, .62, .25);
    this._add(area);
  }

  // ---- flower garden & social pergola ---------------------------------------------------
  _buildFlowerGarden() {
    const gx = FLOWER_GARDEN.x, gz = FLOWER_GARDEN.z, gy = this.terrain.baseHeight(gx, gz);
    const g = new THREE.Group(); g.name = 'meadow-flower-garden'; g.position.set(gx, gy, gz);
    const stone = new THREE.MeshStandardMaterial({ color: 0x9c958b, roughness: .95, flatShading: true });
    const wood = new THREE.MeshStandardMaterial({ color: 0x9b6e49, roughness: .88 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xd9b38c, roughness: .85 });
    const add = (geo, mat, x, y, z, rx = 0, ry = 0) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0);
      m.castShadow = m.receiveShadow = true; g.add(m); return m;
    };
    // Flagstone social plaza
    add(new THREE.CylinderGeometry(5.6, 5.8, .14, 24), stone, 0, .06, 0);
    // Wooden pergola with cross-beams & climbing blossoms
    for (const sx of [-2.8, 2.8]) for (const sz of [-2.8, 2.8]) {
      add(new THREE.BoxGeometry(.22, 3.2, .22), wood, sx, 1.6, sz);
      this.colliders.push({ x: gx + sx, z: gz + sz, r: .22 });
    }
    for (const sz of [-2.8, 2.8]) add(new THREE.BoxGeometry(6.2, .2, .22), trim, 0, 3.25, sz);
    for (let x = -2.4; x <= 2.4; x += .96) add(new THREE.BoxGeometry(.14, .16, 6.2), trim, x, 3.4, 0);
    // Two large comfortable social benches facing the central stone birdbath
    for (const [sz, face, id, label] of [[-2.0, 0, 'garden-n', 'Garden Pergola North'], [2.0, Math.PI, 'garden-s', 'Garden Pergola South']]) {
      add(new THREE.BoxGeometry(2.6, .12, .62), trim, 0, .5, sz);
      add(new THREE.BoxGeometry(2.6, .5, .08), wood, 0, .85, sz + (sz < 0 ? -.26 : .26));
      for (const lx of [-1.05, 1.05]) add(new THREE.BoxGeometry(.14, .5, .5), wood, lx, .25, sz);
      this.colliders.push({ x: gx, z: gz + sz + (sz < 0 ? -.3 : .3), r: .45 });
      this.seats.push({ id, label, x: gx, y: gy + .4, z: gz + sz + (sz < 0 ? .38 : -.38), face });
    }
    // Central stone birdbath / fountain
    add(new THREE.CylinderGeometry(.35, .5, .85, 10), stone, 0, .45, 0);
    add(new THREE.CylinderGeometry(1.05, .45, .22, 16), stone, 0, .95, 0);
    const water = add(new THREE.CircleGeometry(.88, 16), new THREE.MeshStandardMaterial({ color: 0x6ec3dc, roughness: .08, metalness: .2, transparent: true, opacity: .85 }), 0, 1.07, 0, -Math.PI / 2);
    water.castShadow = false;
    this.colliders.push({ x: gx, z: gz, r: .95 });
    // Concentric flower beds around the pergola
    const flCols = [0xff8fb5, 0xffe48f, 0xd4b6ff, 0xffa87a, 0x9ce2ff];
    const flMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(.17, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .65 }), 64);
    const dum = new THREE.Object3D(), col = new THREE.Color();
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2 * 2, r = 6.2 + (i % 4) * .65;
      dum.position.set(Math.cos(a) * r, .22 + (i % 3) * .06, Math.sin(a) * r);
      dum.scale.setScalar(.8 + (i % 4) * .16); dum.updateMatrix();
      flMesh.setMatrixAt(i, dum.matrix); flMesh.setColorAt(i, col.setHex(flCols[i % flCols.length]));
    }
    flMesh.instanceMatrix.needsUpdate = true; if (flMesh.instanceColor) flMesh.instanceColor.needsUpdate = true;
    g.add(flMesh);
    // Warm garden lanterns
    for (const [lx, lz] of [[-3.8, 3.8], [3.8, -3.8]]) {
      add(new THREE.CylinderGeometry(.07, .09, 2.0, 6), wood, lx, 1.0, lz);
      add(new THREE.SphereGeometry(.2, 10, 8), this.lanternMaterial, lx, 2.1, lz);
      this.colliders.push({ x: gx + lx, z: gz + lz, r: .2 });
    }
    this._add(g);
  }

  // ---- woodland tea cabin (consistent fantasy cottage architecture) --------------------
  _buildTeaCabin() {
    const cx = TEA_CABIN.x, cz = TEA_CABIN.z, cy = this.terrain.baseHeight(cx, cz);
    const c = new THREE.Group(); c.name = 'woodland-tea-cabin'; c.position.set(cx, cy, cz);
    const plaster = new THREE.MeshStandardMaterial({ color: 0xf8e5ea, roughness: .94 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x8b5e42, roughness: .92 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xc99c72, roughness: .88 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x995b5b, roughness: .9 });
    const stone = new THREE.MeshStandardMaterial({ color: 0x978e82, roughness: .96, flatShading: true });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0xdcf4ff, roughness: .1, metalness: .12, transparent: true, opacity: .36 });
    const add = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true; c.add(m); return m;
    };
    // Plinth & floor
    add(7.4, .55, 6.8, stone, 0, .05, 0);
    add(6.6, .16, 6.0, trim, 0, .32, 0);
    // Walls & half-timber beams
    add(6.4, 3.8, 5.8, plaster, 0, 2.25, 0);
    for (const sx of [-3.25, 3.25]) for (const sz of [-2.95, 2.95]) add(.28, 3.9, .28, wood, sx, 2.25, sz);
    add(6.8, .22, .24, wood, 0, 4.18, 2.95); add(6.8, .22, .24, wood, 0, 4.18, -2.95);
    // Pitched dusty-rose shingle roof + gables + stone chimney
    add(4.4, .34, 7.6, roofMat, -1.85, 5.15, 0, 0, 0, .58);
    add(4.4, .34, 7.6, roofMat, 1.85, 5.15, 0, 0, 0, -.58);
    add(.3, .28, 7.7, wood, 0, 6.22, 0);
    add(.95, 2.1, .95, stone, 2.1, 5.4, -1.6);
    add(1.15, .2, 1.15, trim, 2.1, 6.5, -1.6);
    for (const z of [2.91, -2.91]) {
      const gb = new THREE.BufferGeometry();
      gb.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-3.3, 4.15, z, 3.3, 4.15, z, 0, 6.2, z]), 3));
      gb.setIndex([0, 1, 2]); gb.computeVertexNormals();
      const gm = new THREE.Mesh(gb, plaster); gm.castShadow = true; c.add(gm);
    }
    // Front door, porch overhang & windows with warm interior glow
    add(1.3, 2.9, .18, wood, 0, 1.8, 2.95);
    add(3.0, .2, 1.5, roofMat, 0, 3.7, 3.6, .24, 0, 0);
    add(2.8, .22, 1.4, trim, 0, .28, 3.6);
    for (const sx of [-1.95, 1.95]) {
      add(1.2, 1.35, .14, trim, sx, 2.3, 2.96);
      add(1.0, 1.15, .18, glassMat, sx, 2.3, 2.98);
    }
    for (const sx of [-3.24, 3.24]) {
      add(.14, 1.35, 1.5, trim, sx, 2.3, 0);
      add(.18, 1.15, 1.3, glassMat, sx, 2.3, 0);
    }
    const porchLight = new THREE.PointLight(0xffcf82, 1.0, 11); porchLight.position.set(0, 3.2, 3.9); c.add(porchLight);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(.16, 8, 6), this.lanternMaterial); bulb.position.set(0, 3.25, 3.85); c.add(bulb);
    // Cozy porch bench outside the Tea Cabin
    add(1.9, .1, .52, trim, -2.2, .52, 3.85);
    add(1.9, .42, .08, wood, -2.2, .8, 3.6);
    this.seats.push({ id: 'tea-bench', label: 'Tea Cabin Bench', x: cx - 2.2, y: cy + .4, z: cz + 4.2, face: 0 });
    this.colliders.push({ x: cx, z: cz, r: 4.1 });
    this._add(c);
  }

  // ---- mountain viewpoint overlook -----------------------------------------------------
  _buildMountainViewpoint() {
    const vx = VIEWPOINT.x, vz = VIEWPOINT.z, vy = this.terrain.baseHeight(vx, vz);
    const v = new THREE.Group(); v.name = 'mountain-viewpoint'; v.position.set(vx, vy, vz);
    const stone = new THREE.MeshStandardMaterial({ color: 0x948d83, roughness: .95, flatShading: true });
    const wood = new THREE.MeshStandardMaterial({ color: 0x8b5e42, roughness: .9 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xc99c72, roughness: .88 });
    const add = (geo, mat, x, y, z, rx = 0, ry = 0) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0);
      m.castShadow = m.receiveShadow = true; v.add(m); return m;
    };
    add(new THREE.CylinderGeometry(5.2, 5.8, .4, 14), stone, 0, .1, 0);
    // Timber safety railing along the scenic south/west edge
    for (let i = 0; i < 9; i++) {
      const a = .2 + i * .34, r = 4.9;
      add(new THREE.BoxGeometry(.14, 1.0, .14), wood, Math.cos(a) * r, .75, Math.sin(a) * r);
    }
    // Two panoramic overlook benches
    for (const [bx, bz, face, id, label] of [[-1.6, 1.8, Math.PI * .75, 'view-w', 'Viewpoint West Bench'], [1.6, 1.8, -Math.PI * .75, 'view-e', 'Viewpoint East Bench']]) {
      add(new THREE.BoxGeometry(2.0, .12, .56), trim, bx, .55, bz, 0, face);
      this.seats.push({ id, label, x: vx + bx, y: vy + .45, z: vz + bz, face });
    }
    // Brass & wood skygazing telescope
    add(new THREE.CylinderGeometry(.06, .1, 1.35, 8), wood, 0, .95, -1.6);
    add(new THREE.CylinderGeometry(.09, .06, .85, 10), new THREE.MeshStandardMaterial({ color: 0xd9a854, roughness: .35, metalness: .65 }), 0, 1.65, -1.6, .95, .4);
    add(new THREE.CylinderGeometry(.07, .09, 1.9, 6), wood, -3.2, 1.05, -2.5);
    add(new THREE.SphereGeometry(.2, 10, 8), this.lanternMaterial, -3.2, 2.08, -2.5);
    this.colliders.push({ x: vx, z: vz - 1.6, r: .5 });
    this._add(v);
  }

  // ---- mushroom grove in northwest Whispering Woods ------------------------------------
  _buildMushroomGrove() {
    const mx = MUSHROOM_GROVE.x, mz = MUSHROOM_GROVE.z, my = this.terrain.baseHeight(mx, mz);
    const m = new THREE.Group(); m.name = 'woodland-mushroom-grove'; m.position.set(mx, my, mz);
    const stemMat = new THREE.MeshStandardMaterial({ color: 0xf2e7d2, roughness: .92 });
    const capMats = [0xe87b88, 0xb78be6, 0x7bc9c9, 0xf2b56b].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: .75, emissive: c, emissiveIntensity: .18 }));
    const spots = [[-2.4, -2.1, 1.3], [2.6, -1.8, 1.15], [-3.1, 1.9, 1.0], [2.2, 2.5, 1.25], [0, -3.2, 1.45]];
    spots.forEach(([sx, sz, sc], i) => {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(.18 * sc, .28 * sc, 1.3 * sc, 10), stemMat);
      st.position.set(sx, .65 * sc, sz); st.castShadow = true; m.add(st);
      const cp = new THREE.Mesh(new THREE.SphereGeometry(.75 * sc, 14, 10, 0, Math.PI * 2, 0, Math.PI * .55), capMats[i % capMats.length]);
      cp.position.set(sx, 1.22 * sc, sz); cp.castShadow = true; m.add(cp);
      this.colliders.push({ x: mx + sx, z: mz + sz, r: .45 * sc });
    });
    // Mossy fallen log seat in the center of the grove
    const log = new THREE.Mesh(new THREE.CylinderGeometry(.32, .35, 2.6, 8), new THREE.MeshStandardMaterial({ color: 0x6b4e37, roughness: .95 }));
    log.position.set(0, .3, 0); log.rotation.z = Math.PI / 2; log.castShadow = log.receiveShadow = true; m.add(log);
    this.seats.push({ id: 'mushroom-log', label: 'Mushroom Grove Log', x: mx, y: my + .45, z: mz + .55, face: 0 });
    this._add(m);
  }

  // ---- distant mountains, stone lantern trail, crossroads sign, waterfall & west arbor -
  _buildScenicVista() {
    const dummy = new THREE.Object3D(), col = new THREE.Color();

    // 1. Distant mountain ring (instanced, no shadows for zero GPU overhead)
    const mCount = 22;
    const mtnGeo = new THREE.ConeGeometry(16, 26, 7);
    const mtnMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95, flatShading: true });
    const mtns = new THREE.InstancedMesh(mtnGeo, mtnMat, mCount);
    mtns.name = 'distant-mountain-peaks';
    const capGeo = new THREE.ConeGeometry(6.2, 9.5, 7);
    const caps = new THREE.InstancedMesh(capGeo, new THREE.MeshStandardMaterial({ color: 0xf7f5fa, roughness: .85, flatShading: true }), mCount);
    caps.name = 'distant-mountain-snowcaps';
    for (let i = 0; i < mCount; i++) {
      const a = (i / mCount) * Math.PI * 2 + .12;
      const rad = 132 + (i % 3) * 14;
      const mx = Math.cos(a) * rad, mz = Math.sin(a) * rad;
      const sc = .9 + (i % 4) * .28;
      dummy.position.set(mx, 10 * sc, mz);
      dummy.rotation.set(0, a, 0);
      dummy.scale.set(sc * 1.15, sc, sc * 1.15);
      dummy.updateMatrix();
      mtns.setMatrixAt(i, dummy.matrix);
      col.setHSL(.58 + (i % 3) * .03, .18, .48 + (i % 2) * .06);
      mtns.setColorAt(i, col);
      dummy.position.set(mx, 18.8 * sc, mz);
      dummy.scale.set(sc * 1.15, sc, sc * 1.15);
      dummy.updateMatrix();
      caps.setMatrixAt(i, dummy.matrix);
    }
    mtns.instanceMatrix.needsUpdate = true; if (mtns.instanceColor) mtns.instanceColor.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
    this._add(mtns); this._add(caps);

    // 2. Instanced street lights neatly placed along the outer EDGE of paths (never in the road!)
    const lanternSpots = [];
    for (const line of this.pathLines) {
      for (let i = 8; i < line.length - 8 && lanternSpots.length < 14; i += 14) {
        const a = line[i - 1], b = line[i + 1];
        const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len, nz = dx / len;
        const side = (lanternSpots.length % 2 ? 1 : -1);
        const lx = line[i][0] + nx * 2.45 * side, lz = line[i][1] + nz * 2.45 * side;
        if (this._pathDist(lx, lz) < 2.0 || this.life.riverQuery(lx, lz).edge < 1.8) continue;
        lanternSpots.push([lx, lz]);
      }
    }
    if (lanternSpots.length) {
      const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(.13, .18, 1.45, 6), new THREE.MeshStandardMaterial({ color: 0x948d83, roughness: .95 }), lanternSpots.length);
      const orbs = new THREE.InstancedMesh(new THREE.SphereGeometry(.2, 8, 6), this.lanternMaterial, lanternSpots.length);
      posts.name = 'path-stone-lantern-posts'; orbs.name = 'path-stone-lantern-orbs';
      lanternSpots.forEach(([lx, lz], i) => {
        const ly = this.terrain.baseHeight(lx, lz);
        dummy.position.set(lx, ly + .72, lz); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        posts.setMatrixAt(i, dummy.matrix);
        dummy.position.set(lx, ly + 1.56, lz); dummy.updateMatrix();
        orbs.setMatrixAt(i, dummy.matrix);
        this.colliders.push({ x: lx, z: lz, r: .22 });
      });
      posts.instanceMatrix.needsUpdate = true; orbs.instanceMatrix.needsUpdate = true;
      this._add(posts); this._add(orbs);
    }

    // 3. Cute wooden crossroads signpost at central meadow (2.5, 3.2)
    const sx = 2.5, sz = 3.2, sy = this.terrain.baseHeight(sx, sz);
    const signGroup = new THREE.Group(); signGroup.name = 'meadow-crossroads-sign'; signGroup.position.set(sx, sy, sz);
    const wood = new THREE.MeshStandardMaterial({ color: 0x8b5e42, roughness: .9 });
    const boardMat = new THREE.MeshStandardMaterial({ color: 0xd9a86c, roughness: .85 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.09, .12, 2.3, 7), wood);
    pole.position.y = 1.15; pole.castShadow = true; signGroup.add(pole);
    [[-.3, 1.95, .6], [.3, 1.6, -.9], [-.25, 1.25, 2.1]].forEach(([ox, oy, ry]) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.15, .26, .08), boardMat);
      b.position.set(ox, oy, 0); b.rotation.y = ry; b.castShadow = true; signGroup.add(b);
    });
    this._add(signGroup);
    this.colliders.push({ x: sx, z: sz, r: .25 });

    // 4. Northern ridge waterfall cascade (-14, -92)
    const wx = -14, wz = -92, wy = this.terrain.baseHeight(wx, wz);
    const wf = new THREE.Group(); wf.name = 'northern-waterfall'; wf.position.set(wx, wy, wz);
    const cliffMat = new THREE.MeshStandardMaterial({ color: 0x7e7a72, roughness: .96, flatShading: true });
    for (const [cx, cy, cz, sx0, sy0, sz0] of [[-2.4, 3.5, 0, 2.8, 7, 2.6], [2.4, 3.5, 0, 2.8, 7, 2.6], [0, 5.2, -1.2, 4.4, 5, 2.4]]) {
      const rk = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), cliffMat);
      rk.position.set(cx, cy, cz); rk.scale.set(sx0, sy0, sz0); rk.castShadow = true; wf.add(rk);
    }
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 8.5), new THREE.MeshStandardMaterial({ color: 0x9ce6f7, emissive: 0x3b8ea8, emissiveIntensity: .2, transparent: true, opacity: .82, roughness: .1, side: THREE.DoubleSide }));
    fall.position.set(0, 4.2, 1.0); fall.rotation.x = -.14; wf.add(fall);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(4.2, 20), new THREE.MeshStandardMaterial({ color: 0x67b8d4, transparent: true, opacity: .84, roughness: .08 }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(0, .18, 3.2); wf.add(pool);
    this._add(wf);

    // 5. Western riverside flower arbor & bench (-48, -14)
    const ax = -48, az = -14, ay = this.terrain.baseHeight(ax, az);
    const arbor = new THREE.Group(); arbor.name = 'western-riverside-arbor'; arbor.position.set(ax, ay, az);
    const trim = new THREE.MeshStandardMaterial({ color: 0xc99c72, roughness: .88 });
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(.18, 2.8, .18), wood);
      p.position.set(side * 1.4, 1.4, 0); p.castShadow = true; arbor.add(p);
    }
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(3.3, .2, .35), trim);
    topBar.position.set(0, 2.85, 0); topBar.castShadow = true; arbor.add(topBar);
    const benchSeat = new THREE.Mesh(new THREE.BoxGeometry(2.2, .12, .56), trim);
    benchSeat.position.set(0, .5, 0); benchSeat.castShadow = true; arbor.add(benchSeat);
    const benchBack = new THREE.Mesh(new THREE.BoxGeometry(2.2, .45, .08), wood);
    benchBack.position.set(0, .82, -.24); arbor.add(benchBack);
    this.seats.push({ id: 'west-arbor', label: 'Riverside Arbor Bench', x: ax, y: ay + .4, z: az + .38, face: 0 });
    this._add(arbor);
  }

  // ---- small instanced environmental details: path pebbles, clovers, stumps ----------
  _buildSmallDetails() {
    const dummy = new THREE.Object3D(), col = new THREE.Color();

    // 1. Path border pebbles hugging path edges naturally
    const pebMax = 110;
    const pebGeo = new THREE.IcosahedronGeometry(.18, 0);
    const pebMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .92, flatShading: true });
    const pebbles = new THREE.InstancedMesh(pebGeo, pebMat, pebMax);
    pebbles.name = 'path-border-pebbles';
    pebbles.receiveShadow = true;
    let pi = 0;
    for (const line of this.pathLines) {
      for (let i = 2; i < line.length - 2 && pi < pebMax; i += 3) {
        const a = line[i - 1], b = line[i + 1];
        const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len, nz = dx / len;
        const side = (pi % 2 ? 1 : -1);
        const off = 1.48 + this.random() * .32;
        const px = line[i][0] + nx * off * side, pz = line[i][1] + nz * off * side;
        if (this.life.riverQuery(px, pz).edge < 1.2) continue;
        const py = this.terrain.baseHeight(px, pz);
        const sc = .65 + this.random() * .85;
        dummy.position.set(px, py + .05 * sc, pz);
        dummy.rotation.set(this.random() * .3, this.random() * 6.28, this.random() * .3);
        dummy.scale.set(sc * 1.25, sc * .55, sc);
        dummy.updateMatrix();
        pebbles.setMatrixAt(pi, dummy.matrix);
        pebbles.setColorAt(pi, col.setHSL(.09 + this.random() * .03, .08 + this.random() * .06, .52 + this.random() * .16));
        pi++;
      }
    }
    for (let i = pi; i < pebMax; i++) { pebbles.setMatrixAt(i, this._zero.matrix); pebbles.setColorAt(i, col.setHex(0x999999)); }
    pebbles.instanceMatrix.needsUpdate = true; if (pebbles.instanceColor) pebbles.instanceColor.needsUpdate = true;
    this._add(pebbles);

    // 2. Cute daisy & clover micro-clusters around cozy hubs
    const hubs = [CABIN, CAMPFIRE, FLOWER_GARDEN, TEA_CABIN, { x: 8, z: POND.z }];
    const clCount = 150;
    const clovers = new THREE.InstancedMesh(new THREE.SphereGeometry(.11, 6, 5), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .75 }), clCount);
    clovers.name = 'meadow-daisy-clusters';
    const clCols = [0xfff8e6, 0xffd1e3, 0xffe88d, 0xd8f0c8];
    for (let i = 0; i < clCount; i++) {
      const hub = hubs[i % hubs.length];
      const a = this.random() * 6.28, r = 3.2 + this.random() * 9.5;
      const cx = hub.x + Math.cos(a) * r, cz = hub.z + Math.sin(a) * r;
      if (this._pathDist(cx, cz) < 1.5 || Math.hypot(cx - POND.x, cz - POND.z) < POND.r + .5) {
        clovers.setMatrixAt(i, this._zero.matrix);
        clovers.setColorAt(i, col.setHex(0xffffff));
        continue;
      }
      const cy = this.terrain.baseHeight(cx, cz);
      const sc = .65 + this.random() * .65;
      dummy.position.set(cx, cy + .09, cz);
      dummy.rotation.set(0, this.random() * 6.28, 0);
      dummy.scale.set(sc * 1.1, sc * .45, sc * 1.1);
      dummy.updateMatrix();
      clovers.setMatrixAt(i, dummy.matrix);
      clovers.setColorAt(i, col.setHex(clCols[i % clCols.length]));
    }
    clovers.instanceMatrix.needsUpdate = true; if (clovers.instanceColor) clovers.instanceColor.needsUpdate = true;
    this._add(clovers);

    // 3. Cute woodland tree stumps with tiny cap mushrooms
    const stCount = 12;
    const stumps = new THREE.InstancedMesh(new THREE.CylinderGeometry(.32, .42, .52, 8), new THREE.MeshStandardMaterial({ color: 0x7d573c, roughness: .95 }), stCount);
    const stumpTops = new THREE.InstancedMesh(new THREE.CircleGeometry(.3, 8), new THREE.MeshStandardMaterial({ color: 0xd9bb8e, roughness: .9 }), stCount);
    const stumpMush = new THREE.InstancedMesh(new THREE.SphereGeometry(.11, 7, 5), new THREE.MeshStandardMaterial({ color: 0xe36b64, roughness: .8 }), stCount);
    stumps.name = 'woodland-stumps'; stumpTops.name = 'woodland-stump-rings'; stumpMush.name = 'woodland-stump-mushrooms';
    stumps.castShadow = stumps.receiveShadow = true;
    const spots = this._spots(stCount, 5);
    for (let i = 0; i < stCount; i++) {
      if (i >= spots.length) {
        stumps.setMatrixAt(i, this._zero.matrix); stumpTops.setMatrixAt(i, this._zero.matrix); stumpMush.setMatrixAt(i, this._zero.matrix);
        continue;
      }
      const p = spots[i], py = this.terrain.baseHeight(p.x, p.z), sc = .85 + this.random() * .45;
      dummy.position.set(p.x, py + .24 * sc, p.z); dummy.rotation.set(0, this.random() * 6.28, 0); dummy.scale.setScalar(sc); dummy.updateMatrix();
      stumps.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x, py + .505 * sc, p.z); dummy.rotation.set(-Math.PI / 2, 0, 0); dummy.scale.setScalar(sc); dummy.updateMatrix();
      stumpTops.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x + .28 * sc, py + .14 * sc, p.z + .2 * sc); dummy.rotation.set(0, 0, 0); dummy.scale.set(sc, sc * .65, sc); dummy.updateMatrix();
      stumpMush.setMatrixAt(i, dummy.matrix);
      this.colliders.push({ x: p.x, z: p.z, r: .42 * sc });
    }
    [stumps, stumpTops, stumpMush].forEach((m) => { m.instanceMatrix.needsUpdate = true; this._add(m); });
  }

  // ---- trees ---------------------------------------------------------------------------
  _accept(x, z, treeGap) {
    if (Math.abs(x) > 93 || Math.abs(z) > 93) return false;
    if (Math.hypot(x, z) < 14 || Math.hypot(x - RIVER_SEAT.x, z - RIVER_SEAT.z) < 7.5) return false;
    if (Math.hypot(x - CABIN.x, z - CABIN.z) < 17) return false;
    if (Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z) < 9) return false;
    if (Math.hypot(x - FLOWER_GARDEN.x, z - FLOWER_GARDEN.z) < 11.5) return false;
    if (Math.hypot(x - TEA_CABIN.x, z - TEA_CABIN.z) < 11) return false;
    if (Math.hypot(x - VIEWPOINT.x, z - VIEWPOINT.z) < 10.5) return false;
    if (Math.hypot(x - MUSHROOM_GROVE.x, z - MUSHROOM_GROVE.z) < 9.5) return false;
    if (SMALL_PONDS.some((p) => Math.hypot(x - p.x, z - p.z) < 9)) return false;
    const b = this.life.bridgeInfo;
    if (Math.hypot(x - b.x, z - b.z) < 10) return false;
    if (this.life.riverQuery(x, z).edge < 3.2) return false;
    if (this.details._pathDistance(x, z) < 3.4 || this._pathDist(x, z) < 3.2) return false;
    for (const p of this.environment.treeData) if (Math.hypot(x - p.x, z - p.z) < treeGap) return false;
    for (const p of this.placed) if (Math.hypot(x - p[0], z - p[1]) < treeGap) return false;
    return true;
  }

  _spots(count, gap) {
    const out = [];
    for (let i = 0, tries = 0; i < count && tries < count * 60; tries++) {
      const x = (this.random() - .5) * 184, z = (this.random() - .5) * 184;
      if (!this._accept(x, z, gap)) continue;
      this.placed.push([x, z]); out.push({ x, z }); i++;
    }
    return out;
  }

  _mesh(geo, mat, count, name, shadow = true) {
    const m = new THREE.InstancedMesh(geo, mat, count); m.name = name; m.castShadow = shadow; m.receiveShadow = true; return this._add(m);
  }

  _buildTrees() {
    const dummy = new THREE.Object3D(), col = new THREE.Color(), env = this.environment, uT = env.timeUniform;
    const leafMat = () => { const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .88, flatShading: true }); addSway(m, uT, .03, '.8', 1.2); return m; };
    const set = (mesh, i, x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) => {
      dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
    };
    const finish = (...meshes) => meshes.forEach((m) => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
    const terr = (x, z) => this.terrain.baseHeight(x, z);

    // Birch bark texture with dark horizontal lenticels
    const bCanvas = document.createElement('canvas'); bCanvas.width = 64; bCanvas.height = 128;
    const bx = bCanvas.getContext('2d');
    bx.fillStyle = '#f2ede2'; bx.fillRect(0, 0, 64, 128);
    bx.fillStyle = '#4c4640';
    for (let i = 0; i < 24; i++) bx.fillRect((i * 17) % 44, (i * 19) % 124, 10 + (i % 4) * 5, 2);
    const birchBarkTex = new THREE.CanvasTexture(bCanvas);
    birchBarkTex.wrapS = birchBarkTex.wrapT = THREE.RepeatWrapping; birchBarkTex.repeat.set(1, 3);

    // pines: four layered drooping boughs on a bark trunk (rooted deep into terrain)
    const pines = this._spots(46, 3.2), pn = pines.length;
    const pTrunk = this._mesh(new THREE.CylinderGeometry(.14, .30, 2.45, 7), new THREE.MeshStandardMaterial({ color: 0x7a5a42, map: env.barkTexture || null, roughness: .96 }), pn, 'pine-trunks');
    const pm = leafMat(), cones = [0, 1, 2, 3].map((k) => this._mesh(new THREE.ConeGeometry(1.3, 1.55, 8), pm, pn, 'pine-cones-' + k));
    pines.forEach((p, i) => {
      const s = .85 + this.random() * .85, y = terr(p.x, p.z), ry = this.random() * 6;
      set(pTrunk, i, p.x, y + .48 * s, p.z, s, s, s, ry);
      set(cones[0], i, p.x, y + 1.85 * s, p.z, 1.24 * s, .95 * s, 1.24 * s, ry);
      set(cones[1], i, p.x, y + 2.65 * s, p.z, .98 * s, .9 * s, .98 * s, ry + .5);
      set(cones[2], i, p.x, y + 3.4 * s, p.z, .74 * s, .8 * s, .74 * s, ry + 1.1);
      set(cones[3], i, p.x, y + 4.05 * s, p.z, .48 * s, .72 * s, .48 * s, ry + 1.7);
      col.setHSL(.36 + this.random() * .05, .42, .22 + this.random() * .08);
      cones.forEach((c) => c.setColorAt(i, col));
      this.colliders.push({ x: p.x, z: p.z, r: .5 * s });
    });
    finish(pTrunk, ...cones);

    // birches: pale lenticel trunks with airy golden-green crowns (rooted deep into terrain)
    const birches = this._spots(26, 3), bn = birches.length;
    const bTrunk = this._mesh(new THREE.CylinderGeometry(.09, .18, 3.9, 7), new THREE.MeshStandardMaterial({ color: 0xffffff, map: birchBarkTex, roughness: .9 }), bn, 'birch-trunks');
    const bm = leafMat(), crowns = [0, 1, 2, 3].map((k) => this._mesh(new THREE.IcosahedronGeometry(.95, 1), bm, bn, 'birch-crown-' + k));
    birches.forEach((p, i) => {
      const s = .85 + this.random() * .6, y = terr(p.x, p.z);
      set(bTrunk, i, p.x, y + 1.25 * s, p.z, s, s, s);
      set(crowns[0], i, p.x, y + 3.6 * s, p.z, .95 * s, 1.15 * s, .95 * s);
      set(crowns[1], i, p.x + .55 * s, y + 3.1 * s, p.z - .25 * s, .72 * s, .8 * s, .72 * s);
      set(crowns[2], i, p.x - .45 * s, y + 3.9 * s, p.z + .35 * s, .64 * s, .72 * s, .64 * s);
      set(crowns[3], i, p.x + .12 * s, y + 4.45 * s, p.z - .1 * s, .52 * s, .58 * s, .52 * s);
      col.setHSL(.20 + this.random() * .07, .48, .47 + this.random() * .12);
      crowns.forEach((c) => c.setColorAt(i, col));
      this.colliders.push({ x: p.x, z: p.z, r: .3 * s });
    });
    finish(bTrunk, ...crowns);

    // cherry-blossom trees: around the home and both bridge ends, plus a few in the meadow
    const bi = this.life.bridgeInfo, off = bi.half + 5;
    const fixed = [[-56, 38], [-33, 31], [-57, 50], [-29, 54], [-48, 59], [-36, 59],
      [bi.x + bi.nx * off + bi.dx * 5, bi.z + bi.nz * off + bi.dz * 5], [bi.x + bi.nx * off - bi.dx * 5, bi.z + bi.nz * off - bi.dz * 5],
      [bi.x - bi.nx * off + bi.dx * 5, bi.z - bi.nz * off + bi.dz * 5], [bi.x - bi.nx * off - bi.dx * 5, bi.z - bi.nz * off - bi.dz * 5]]
      .filter((p) => this._pathDist(p[0], p[1]) > 3).map((p) => ({ x: p[0], z: p[1] }));
    fixed.forEach((p) => this.placed.push([p.x, p.z]));
    const cherries = fixed.concat(this._spots(5, 6)), cn = cherries.length;
    const cTrunk = this._mesh(new THREE.CylinderGeometry(.18, .35, 2.65, 7), new THREE.MeshStandardMaterial({ color: 0x6b4a3a, map: env.barkTexture || null, roughness: 1 }), cn, 'cherry-trunks');
    const blossoms = this._mesh(new THREE.IcosahedronGeometry(.9, 1), leafMat(), cn * 5, 'cherry-blossoms');
    cherries.forEach((p, i) => {
      const s = 1 + this.random() * .5, y = terr(p.x, p.z);
      set(cTrunk, i, p.x, y + .58 * s, p.z, s, s, s, this.random() * 6);
      for (let j = 0; j < 5; j++) {
        const a = j * 1.26 + this.random(), r = j === 4 ? 0 : 1.0 * s, h = (j === 4 ? 3.9 : 3.0 + (j % 2) * .45) * s;
        set(blossoms, i * 5 + j, p.x + Math.cos(a) * r, y + h, p.z + Math.sin(a) * r, (1.15 + this.random() * .3) * s, (.85 + this.random() * .2) * s, (1.1 + this.random() * .3) * s, a);
        col.setHSL(.94 + this.random() * .04, .58 + this.random() * .15, .78 + this.random() * .08); blossoms.setColorAt(i * 5 + j, col);
      }
      this.colliders.push({ x: p.x, z: p.z, r: .45 * s });
    });
    finish(cTrunk, blossoms);

    // weeping willows gracefully overhanging the pond & riverbanks
    const willowSpots = [
      { x: 33.8, z: -23.5 }, { x: 26.2, z: -29.2 }, { x: -33.5, z: 16.8 },
      { x: -24.5, z: -17.5 }, { x: 43.2, z: -21.8 }, { x: 61.8, z: 36.2 },
    ];
    const wn = willowSpots.length;
    const wTrunk = this._mesh(new THREE.CylinderGeometry(.22, .42, 3.15, 7), new THREE.MeshStandardMaterial({ color: 0x735640, map: env.barkTexture || null, roughness: .96 }), wn, 'willow-trunks');
    const wCrown = this._mesh(new THREE.IcosahedronGeometry(1.5, 1), leafMat(), wn, 'willow-crowns');
    const wFronds = this._mesh(new THREE.CylinderGeometry(.08, .22, 2.6, 5), leafMat(), wn * 7, 'willow-fronds');
    willowSpots.forEach((p, i) => {
      const y = terr(p.x, p.z), s = 1.15 + (i % 2) * .25;
      set(wTrunk, i, p.x, y + .85 * s, p.z, s, s, s, i * 1.1);
      set(wCrown, i, p.x, y + 3.2 * s, p.z, 1.3 * s, .9 * s, 1.3 * s);
      col.setHSL(.28 + (i % 3) * .02, .44, .41);
      wCrown.setColorAt(i, col);
      for (let j = 0; j < 7; j++) {
        const a = (j / 7) * Math.PI * 2 + i * .4, r = 1.45 * s;
        set(wFronds, i * 7 + j, p.x + Math.cos(a) * r, y + 2.0 * s, p.z + Math.sin(a) * r, s, s, s, a, .12 * Math.sin(a), -.12 * Math.cos(a));
        col.setHSL(.27 + (j % 2) * .03, .45, .44);
        wFronds.setColorAt(i * 7 + j, col);
      }
      this.colliders.push({ x: p.x, z: p.z, r: .6 * s });
    });
    finish(wTrunk, wCrown, wFronds);

    // Horizon perimeter forest ring framing the entire sanctuary valley
    const rimSpots = [];
    for (let i = 0; i < 88; i++) {
      const a = (i / 88) * Math.PI * 2 + (this.random() - .5) * .05;
      const rad = 99 + this.random() * 14;
      const rx = Math.max(-114, Math.min(114, Math.cos(a) * rad * 1.15));
      const rz = Math.max(-114, Math.min(114, Math.sin(a) * rad * 1.15));
      rimSpots.push({ x: rx, z: rz, s: 1.4 + this.random() * 1.1 });
    }
    const rTrunk = this._mesh(new THREE.CylinderGeometry(.2, .38, 2.8, 6), pTrunk.material, rimSpots.length, 'rim-trunks', false);
    const rCone1 = this._mesh(new THREE.ConeGeometry(1.5, 2.4, 7), pm, rimSpots.length, 'rim-cones-1', false);
    const rCone2 = this._mesh(new THREE.ConeGeometry(1.1, 2.1, 7), pm, rimSpots.length, 'rim-cones-2', false);
    rimSpots.forEach((p, i) => {
      const y = terr(p.x, p.z), s = p.s;
      set(rTrunk, i, p.x, y + .6 * s, p.z, s, s, s);
      set(rCone1, i, p.x, y + 2.6 * s, p.z, s, s, s);
      set(rCone2, i, p.x, y + 3.8 * s, p.z, s, s, s);
      col.setHSL(.34 + this.random() * .06, .48, .28 + this.random() * .1);
      rCone1.setColorAt(i, col); rCone2.setColorAt(i, col);
    });
    finish(rTrunk, rCone1, rCone2);
  }

  _buildBushes() {
    const n = 90, dummy = new THREE.Object3D(), col = new THREE.Color();
    const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .94, flatShading: true });
    addSway(bushMat, this.environment.timeUniform, .04, '1.2', .4);
    const bushes = this._mesh(new THREE.IcosahedronGeometry(.66, 1), bushMat, n * 3, 'meadow-bushes');
    const berries = this._mesh(new THREE.SphereGeometry(.105, 7, 6), new THREE.MeshStandardMaterial({ color: 0xd8434f, roughness: .42 }), n * 4, 'meadow-berries', false);
    const bushBlossoms = this._mesh(new THREE.SphereGeometry(.13, 7, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .7 }), n * 3, 'meadow-bush-blossoms', false);
    this.berryMesh = berries;
    let bi = 0, fi = 0;
    const flowerCols = [0xff9ec4, 0xd8c4f5, 0xfff0a6, 0xffffff];
    for (let i = 0, tries = 0; i < n && tries < n * 40; tries++) {
      const x = (this.random() - .5) * 184, z = (this.random() - .5) * 184;
      if (Math.hypot(x, z) < 9 || Math.hypot(x - RIVER_SEAT.x, z - RIVER_SEAT.z) < 6.5 || this.life.riverQuery(x, z).edge < 1.8 || this._pathDist(x, z) < 2.2 || this.details._pathDistance(x, z) < 2.2) continue;
      if (Math.hypot(x - CABIN.x, z - CABIN.z) < 9 || Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z) < 8 || Math.hypot(x - FLOWER_GARDEN.x, z - FLOWER_GARDEN.z) < 9.5 || Math.hypot(x - TEA_CABIN.x, z - TEA_CABIN.z) < 9 || Math.hypot(x - VIEWPOINT.x, z - VIEWPOINT.z) < 9 || Math.hypot(x - this.life.bridgeInfo.x, z - this.life.bridgeInfo.z) < 8) continue;
      const s = .7 + this.random() * .7, y = this.terrain.baseHeight(x, z), rot = this.random() * 6;
      const hue = .27 + this.random() * .08, light = .3 + this.random() * .13;
      // Three overlapping foliage lobes per shrub for natural leafy volume
      const lobes = [[0, .38 * s, 0, 1.15, .85, 1.0], [.42 * s, .28 * s, .18 * s, .82, .72, .8], [-.38 * s, .26 * s, -.22 * s, .78, .68, .78]];
      lobes.forEach(([ox, oy, oz, sx, sy, sz], k) => {
        const rx = ox * Math.cos(rot) - oz * Math.sin(rot), rz = ox * Math.sin(rot) + oz * Math.cos(rot);
        dummy.position.set(x + rx, y + oy, z + rz); dummy.rotation.set(0, rot + k, 0); dummy.scale.set(s * sx, s * sy, s * sz); dummy.updateMatrix();
        bushes.setMatrixAt(i * 3 + k, dummy.matrix);
        bushes.setColorAt(i * 3 + k, col.setHSL(hue, .44, light + .02 + k * .02));
      });
      if (i % 3 === 0) {
        const spots = [];
        for (let j = 0; j < 4; j++) {
          const a = j * 1.7 + i;
          const bx = x + Math.cos(a) * .68 * s, by = y + (.5 + (j % 2) * .16) * s, bz = z + Math.sin(a) * .68 * s;
          dummy.position.set(bx, by, bz); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1); dummy.updateMatrix();
          berries.setMatrixAt(bi, dummy.matrix);
          spots.push({ index: bi, x: bx, y: by, z: bz });
          bi++;
        }
        this.berryBushes.push({ x, y, z, s, spots, pickedAt: -999 });
      } else {
        for (let j = 0; j < 3; j++) {
          const a = j * 2.1 + rot;
          dummy.position.set(x + Math.cos(a) * .64 * s, y + (.52 + (j % 2) * .15) * s, z + Math.sin(a) * .64 * s);
          dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(.85 + .35 * s); dummy.updateMatrix();
          bushBlossoms.setMatrixAt(fi, dummy.matrix);
          bushBlossoms.setColorAt(fi, col.setHex(flowerCols[(i + j) % flowerCols.length]));
          fi++;
        }
      }
      i++;
    }
    for (let i = bi; i < n * 4; i++) berries.setMatrixAt(i, this._zero.matrix);
    for (let i = fi; i < n * 3; i++) { bushBlossoms.setMatrixAt(i, this._zero.matrix); bushBlossoms.setColorAt(i, col.setHex(0xffffff)); }
    bushes.instanceMatrix.needsUpdate = true; if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
    berries.instanceMatrix.needsUpdate = true;
    bushBlossoms.instanceMatrix.needsUpdate = true; if (bushBlossoms.instanceColor) bushBlossoms.instanceColor.needsUpdate = true;
  }

  forageBush(bush, tm) {
    if (!bush || tm - bush.pickedAt < 40) return false;
    bush.pickedAt = tm;
    for (const sp of bush.spots) this.berryMesh.setMatrixAt(sp.index, this._zero.matrix);
    this.berryMesh.instanceMatrix.needsUpdate = true;
    return true;
  }

  // ---- campfire clearing & picnic blanket --------------------------------------------------
  _buildCampfire() {
    const cx = CAMPFIRE.x, cz = CAMPFIRE.z, cy = this.terrain.baseHeight(cx, cz);
    const camp = new THREE.Group();
    camp.name = 'meadow-campfire-clearing';
    camp.position.set(cx, cy, cz);

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8b867a, roughness: .96, flatShading: true });
    const stoneGeo = new THREE.IcosahedronGeometry(.22, 0);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const st = new THREE.Mesh(stoneGeo, stoneMat);
      st.position.set(Math.cos(a) * .95, .1, Math.sin(a) * .95);
      st.scale.set(1.2, .7, .9);
      st.rotation.y = a;
      st.castShadow = st.receiveShadow = true;
      camp.add(st);
    }

    const logMat = new THREE.MeshStandardMaterial({ color: 0x6f4c34, roughness: 1 });
    const logGeo = new THREE.CylinderGeometry(.11, .13, 1.35, 7);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + .2;
      const lg = new THREE.Mesh(logGeo, logMat);
      lg.position.set(Math.cos(a) * .18, .18, Math.sin(a) * .18);
      lg.rotation.z = Math.PI / 2 - .28;
      lg.rotation.y = a;
      lg.castShadow = true;
      camp.add(lg);
    }

    const ember = new THREE.Mesh(new THREE.CircleGeometry(.65, 14),
      new THREE.MeshBasicMaterial({ color: 0xff6b2b }));
    ember.rotation.x = -Math.PI / 2; ember.position.y = .04; camp.add(ember);

    this.flames = [];
    const flameColors = [0xffa630, 0xffd15c, 0xff6b2b];
    for (let i = 0; i < 3; i++) {
      const fl = new THREE.Mesh(new THREE.ConeGeometry(.24 - i * .04, .75 - i * .12, 7),
        new THREE.MeshBasicMaterial({ color: flameColors[i], transparent: true, opacity: .88 }));
      fl.position.set((i - 1) * .14, .4 + i * .06, (i % 2 ? .1 : -.08));
      camp.add(fl);
      this.flames.push(fl);
    }

    this.fireLight = new THREE.PointLight(0xff9b42, 1.1, 20);
    this.fireLight.position.set(0, 1.1, 0);
    camp.add(this.fireLight);

    // Four cozy log benches around the firepit for larger friend gatherings.
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x9b6e49, roughness: .94 });
    for (const [lx, lz, rotY, fx, fz, face, id, label] of [
      [-2.75, 0, Math.PI / 2, -2.55, 0, Math.PI / 2, 'camp-w', 'West Log Seat'],
      [2.75, 0, Math.PI / 2, 2.55, 0, -Math.PI / 2, 'camp-e', 'East Log Seat'],
      [0, -2.75, 0, 0, -2.55, 0, 'camp-n', 'North Log Seat'],
    ]) {
      const bench = new THREE.Mesh(new THREE.CylinderGeometry(.28, .3, 2.5, 8), seatMat);
      bench.position.set(lx, .28, lz);
      bench.rotation.z = Math.PI / 2;
      bench.rotation.y = rotY;
      bench.castShadow = bench.receiveShadow = true;
      camp.add(bench);
      this.colliders.push({ x: cx + lx * 1.08, z: cz + lz * 1.08, r: .5 });
      const sy = this.terrain.baseHeight(cx + fx, cz + fz) + .45;
      this.seats.push({ id, label, x: cx + fx, y: sy, z: cz + fz, face });
    }

    // Checkered picnic blanket + teapot nearby.
    const bx = 0, bz = 3.8;
    const blanket = new THREE.Mesh(new THREE.BoxGeometry(2.8, .05, 2.2),
      new THREE.MeshStandardMaterial({ color: 0xf6b8cf, roughness: .98 }));
    blanket.position.set(bx, .04, bz); blanket.receiveShadow = true; camp.add(blanket);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.82, .06, .45),
      new THREE.MeshStandardMaterial({ color: 0xfff3f7, roughness: .98 }));
    stripe.position.set(bx, .045, bz); camp.add(stripe);
    const basket = new THREE.Mesh(new THREE.BoxGeometry(.65, .42, .48),
      new THREE.MeshStandardMaterial({ color: 0xc99661, roughness: .92 }));
    basket.position.set(bx + .65, .26, bz - .35); basket.castShadow = true; camp.add(basket);
    const pot = new THREE.Mesh(new THREE.SphereGeometry(.22, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x8fd3ff, roughness: .4 }));
    pot.position.set(bx - .45, .24, bz + .2); pot.castShadow = true; camp.add(pot);

    this._add(camp);
    this.colliders.push({ x: cx, z: cz, r: 1.05 });
  }

  // ---- fish, ripples and chimney smoke -----------------------------------------------------
  _buildFishAndRipples() {
    const fishGeo = new THREE.SphereGeometry(.2, 8, 6);
    this.fish = [0xc9d6df, 0xf0a15c, 0xd7e3e8].map((color, i) => {
      const m = new THREE.Mesh(fishGeo, new THREE.MeshStandardMaterial({ color, roughness: .35, metalness: .2 })); m.scale.set(1.8, .7, .7); m.visible = false;
      this._add(m); return { m, t: 2 + i * 3, age: -1, x: 0, z: 0, y: 0, dx: 0, dz: 0 };
    });
    const ringGeo = new THREE.RingGeometry(.2, .27, 20);
    this.rings = [];
    for (let i = 0; i < 16; i++) {
      const r = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xf4ffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
      r.rotation.x = -Math.PI / 2; r.visible = false; this._add(r); this.rings.push({ m: r, age: -1, max: 1 });
    }
    this._ringI = 0;
    // ducks (and anything else in MeadowLife) borrow these ripple rings
    this.life.rippleHook = (x, y, z, max) => this.ring(x, y, z, max);
  }

  ring(x, y, z, max = 1.2) {
    const r = this.rings[this._ringI++ % this.rings.length];
    r.age = 0; r.max = max; r.m.position.set(x, y, z); r.m.visible = true;
  }

  _buildSmoke() {
    this.smoke = [];
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(.4, 8, 6), new THREE.MeshBasicMaterial({ color: 0xf1ece6, transparent: true, opacity: 0, depthWrite: false }));
      this._add(m); this.smoke.push(m);
    }
  }

  // ---- queries used by the game --------------------------------------------------------------
  nearHomeDoor(x, z) { return Math.abs(z - CABIN.z) < 1.5 && x < CABIN.x - 1.5 && x > CABIN.x - 5.3; }

  // 'river' | 'pond' | null: is the ground at (x,z) underwater (and not on a deck / stone)?
  waterKind(x, z) {
    const t = this.terrain;
    if (t.mode !== 'garden' || t.height(x, z) - t.baseHeight(x, z) > .2) return null;
    if (this.life.inRiver(x, z)) return 'river';
    for (const p of SMALL_PONDS) { const a = (x - p.x) / p.rx, b = (z - p.z) / p.rz; if (a * a + b * b < .8) return 'pond'; }
    return null;
  }

  // Open water within `reach` of dry ground at (x, z): used for skipping pebbles and floating boats.
  // Returns { kind: 'river' | 'pond', x, y, z, dx, dz } (dx/dz point from the player toward the water) or null.
  shoreSpot(x, z, reach = 3) {
    if (this.terrain.mode !== 'garden' || this.waterKind(x, z)) return null;
    for (let r = 1; r <= reach; r += .75) {
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4, wx = x + Math.cos(a) * r, wz = z + Math.sin(a) * r, kind = this.waterKind(wx, wz);
        if (!kind) continue;
        let y;
        if (kind === 'river') y = this.life.riverWaterY[this.life.riverQuery(wx, wz).index] + .04;
        else y = this.terrain.baseHeight(wx, wz) + .24;
        return { kind, x: wx, y, z: wz, dx: Math.cos(a), dz: Math.sin(a) };
      }
    }
    return null;
  }

  // 0..1 how near the player is to water: drives the stream ambience.
  waterProximity(x, z) {
    const river = 1 - clamp01(this.life.riverQuery(x, z).edge / 22);
    const pond = 1 - clamp01((Math.hypot(x - POND.x, z - POND.z) - POND.rx) / 14);
    return Math.max(river, pond);
  }

  campfireProximity(x, z) {
    return 1 - clamp01(Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z) / 16);
  }

  zoneAt(x, z) {
    const b = this.life.bridgeInfo;
    if (Math.hypot(x - CABIN.x, z - CABIN.z) < 15) return '🏡 Bear Home';
    if (Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z) < 9.5) return '🔥 Campfire Clearing';
    if (Math.hypot(x - b.x, z - b.z) < 9) return '🌉 Timber Bridge';
    if (Math.hypot(x - RIVER_SEAT.x, z - RIVER_SEAT.z) < 8) return '🪑 Riverside View';
    if (Math.hypot(x - FLOWER_GARDEN.x, z - FLOWER_GARDEN.z) < 11) return '🌺 Flower Garden';
    if (Math.hypot(x - TEA_CABIN.x, z - TEA_CABIN.z) < 10) return '🍵 Woodland Tea Cabin';
    if (Math.hypot(x - VIEWPOINT.x, z - VIEWPOINT.z) < 11) return '⛰️ Mountain Viewpoint';
    if (Math.hypot(x - MUSHROOM_GROVE.x, z - MUSHROOM_GROVE.z) < 10) return '🍄 Mushroom Grove';
    if (Math.hypot(x + 46, z + 30) < 9) return '🪨 Stepping Stones';
    if (z < -36) return '🌲 Whispering Woods';
    return '🌸 Sunlit Meadow';
  }

  // Footstep surface for the audio: 'water' | 'wood' | 'stone' | 'dirt' | 'grass'.
  surfaceAt(x, z) {
    const w = this.water || this.waterKind(x, z);
    if (w) return 'water';
    const p = this.terrain.platformAt(x, z);
    if (p) return p;
    if (this._pathDist(x, z) < 1.2 || this.details._pathDistance(x, z) < 1.2) return 'dirt';
    return 'grass';
  }

  update(dt, tm, night, ix, iy, iz, moving) {
    const audio = this.game.audio, t = this.terrain;
    this.water = this.waterKind(ix, iz);
    // lanterns glow brighter as it gets dark
    const glow = .3 + 1.5 * night;
    this.lanternMaterial.emissiveIntensity = glow;
    if (this.life.lanternMaterial) this.life.lanternMaterial.emissiveIntensity = glow;
    // campfire flicker, embers and berry bush respawn
    if (this.flames) {
      this.flames.forEach((fl, i) => {
        const sc = .85 + .22 * Math.sin(tm * (8 + i * 2.3) + i);
        fl.scale.set(1, sc, 1);
        fl.rotation.z = Math.sin(tm * 6 + i) * .12;
      });
      if (this.fireLight) this.fireLight.intensity = (.9 + 1.4 * night) * (.92 + .12 * Math.sin(tm * 11));
      this._emberT -= dt;
      if (this._emberT <= 0 && this.game.particles && Math.hypot(ix - CAMPFIRE.x, iz - CAMPFIRE.z) < 28) {
        this._emberT = .28;
        const cy = this.terrain.baseHeight(CAMPFIRE.x, CAMPFIRE.z) + .7;
        this.game.particles.spawn(CAMPFIRE.x + (Math.sin(tm * 7) * .2), cy, CAMPFIRE.z + (Math.cos(tm * 5) * .2), {
          color: 0xffb347, vx: Math.sin(tm * 3) * .35, vy: 1.4, vz: Math.cos(tm * 4) * .35, gravity: -.3, life: .95, scale: .55,
        });
      }
    }
    if (this.berryBushes.length) {
      let dirty = false;
      const dummy = this._zero;
      for (const b of this.berryBushes) {
        if (b.pickedAt > -900 && tm - b.pickedAt >= 40) {
          b.pickedAt = -999;
          for (const sp of b.spots) {
            dummy.position.set(sp.x, sp.y, sp.z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.setScalar(1);
            dummy.updateMatrix();
            this.berryMesh.setMatrixAt(sp.index, dummy.matrix);
          }
          dirty = true;
        }
      }
      dummy.position.set(0, -50, 0); dummy.scale.setScalar(0); dummy.updateMatrix();
      if (dirty) this.berryMesh.instanceMatrix.needsUpdate = true;
    }
    // wading ripples around the bear
    this._rippleT -= dt;
    if (this.water && moving && this._rippleT <= 0) {
      this._rippleT = .24;
      this.ring(ix, (this.water === 'pond' ? this.pondY : t.baseHeight(ix, iz) + .2) + .04, iz, 1.1);
    }
    for (const r of this.rings) {
      if (r.age < 0) continue;
      r.age += dt;
      const u = r.age / 1.1;
      if (u >= 1) { r.age = -1; r.m.visible = false; continue; }
      const s = .5 + u * r.max * 2; r.m.scale.set(s, s, s); r.m.material.opacity = .5 * (1 - u);
    }
    // fish leap out of nearby water every few seconds
    for (const f of this.fish) {
      if (f.age < 0) {
        f.t -= dt;
        if (f.t > 0) continue;
        f.t = 4 + this.random() * 9;
        let x, z, y;
        if (this.random() < .5) {
          const base = this.life._nearestRiverIndex(ix, iz), i = Math.max(1, Math.min(this.life.riverPath.length - 2, base + Math.round((this.random() - .5) * 8)));
          const p = this.life.riverPath[i], d = this.life._dirAt(this.life.riverPath, i), lat = (this.random() - .5) * this.life.riverWidthAt(i);
          x = p[0] - d.dz * lat; z = p[1] + d.dx * lat; y = t.baseHeight(x, z) + .22; f.dx = d.dx; f.dz = d.dz;
        } else { const a = this.random() * 6.28, r = 1 + this.random() * 2.2; x = POND.x + Math.cos(a) * r; z = POND.z + Math.sin(a) * r; y = this.pondY; f.dx = Math.cos(a + 1.57); f.dz = Math.sin(a + 1.57); }
        if (Math.hypot(x - ix, z - iz) > 32 || t.height(x, z) - t.baseHeight(x, z) > .2) continue;
        f.x = x; f.z = z; f.y = y; f.age = 0; f.m.visible = true;
        const near = 1 - clamp01(Math.hypot(x - ix, z - iz) / 32);
        this.ring(x, y + .04, z, 1.4); if (audio) audio.splash(.35 * near);
        continue;
      }
      f.age += dt;
      const u = f.age / .85;
      if (u >= 1) {
        f.age = -1; f.m.visible = false;
        this.ring(f.x + f.dx * 1.1, f.y + .04, f.z + f.dz * 1.1, 1.5);
        if (audio) audio.splash(.3 * (1 - clamp01(Math.hypot(f.x - ix, f.z - iz) / 32)));
        continue;
      }
      f.m.position.set(f.x + f.dx * u * 1.1, f.y + Math.sin(Math.PI * u) * 1.0, f.z + f.dz * u * 1.1);
      f.m.rotation.set(0, Math.atan2(f.dx, f.dz) - Math.PI / 2, Math.cos(Math.PI * u) * .9);
    }
    // chimney smoke (rotated -90 deg: local (3.25, -2.8) -> (+2.8, +3.25))
    const c = this.details.cabin.position;
    this.smoke.forEach((m, i) => {
      const u = (tm * .16 + i / this.smoke.length) % 1;
      m.position.set(c.x + 2.8 + u * 1.6 + Math.sin(tm * .7 + i) * .15, c.y + 9.1 + u * 4.6, c.z + 3.25 + Math.cos(tm * .5 + i) * .12);
      const s = .45 + u * 1.5; m.scale.set(s, s, s); m.material.opacity = .42 * Math.sin(Math.PI * u) * (1 - u * .4);
    });
  }
}
