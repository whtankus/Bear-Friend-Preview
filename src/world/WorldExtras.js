import * as THREE from 'three';
import { addSway } from './Environment.js';

export const CABIN = { x: -42, z: 42 };
export const CAMPFIRE = { x: -18, z: 4 };
const POND = { x: 24, z: -18 };
const SMALL_PONDS = [{ x: -39, z: 12, rx: 5.2, rz: 3.8 }, { x: 57, z: 39, rx: 4.1, rz: 3.1 }];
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
    this.doorPos = { x: CABIN.x, z: CABIN.z + 5.6 };
    this.spawn = { x: CABIN.x, z: CABIN.z + 8.8, face: 0 };
    this.mailboxPos = { x: -34.6, z: 49.5 };
    this._rippleT = 0;
    this._emberT = 0;
    this._zero = new THREE.Object3D();
    this._zero.position.set(0, -50, 0);
    this._zero.scale.setScalar(0);
    this._zero.updateMatrix();
    this.pondY = this.terrain.baseHeight(POND.x, POND.z) + 1.4;
    this.lanternMaterial = new THREE.MeshStandardMaterial({ color: 0xffe4a8, emissive: 0xffb84d, emissiveIntensity: .35 });

    this._buildPaths();
    this._clearBuildAreas();
    this._buildCabinGarden();
    this._buildDock();
    this._buildPondStoneSeat();
    this._buildNewLandmarks();
    this._buildTrees();
    this._buildBushes();
    this._buildForestFloorDetails();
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
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xb99572, roughness: .98, side: THREE.DoubleSide }));
    m.name = name; m.receiveShadow = true;
    this.pathLines.push(c);
    return this._add(m);
  }

  // ---- paths linking the home, the meadow trail and the bridge -------------------------
  _buildPaths() {
    this._ribbon([[CABIN.x, CABIN.z + 9], [-37, 49], [-31, 44], [-27, 37], [-21, 30], [-14, 25], [-10, 22]], 1.3, 'path-home-to-meadow');
    const b = this.life.bridgeInfo, e = b.half + .3;
    const ends = [[b.x + b.nx * e, b.z + b.nz * e], [b.x - b.nx * e, b.z - b.nz * e]].sort((p, q) => q[1] - p[1]);
    const north = ends[0], south = ends[1];
    const dir = [south[0] - b.x, south[1] - b.z], dl = Math.hypot(dir[0], dir[1]) || 1;
    this._ribbon([[2, 1], [.5, -7], [(north[0] + 1) / 2, (north[1] - 9) / 2], north], 1.3, 'path-trail-to-bridge');
    this._ribbon([south, [south[0] + dir[0] / dl * 5 + 1.5, south[1] + dir[1] / dl * 5], [8, -40], [14, -48]], 1.3, 'path-bridge-to-woods');
    // Expanded paths to new explorable clearings and landmarks
    this._ribbon([[14, -48], [38, -56], [62, -68], [82, -78], [96, -86]], 1.15, 'path-woods-to-shrine');
    this._ribbon([[-46, -34], [-62, -48], [-78, -68], [-92, -88]], 1.05, 'path-stones-to-glade');
    this._ribbon([[-54, 46], [-72, 52], [-90, 58], [-108, 62]], 1.05, 'path-home-to-hollow');
    this._ribbon([[36, 18], [58, 34], [78, 54], [92, 66], [102, 72]], 1.15, 'path-meadow-to-lookout');
  }

  // Remove base-world trees and rocks that would sit on the home, bridge, campfire or new paths.
  _clearBuildAreas() {
    const env = this.environment, b = this.life.bridgeInfo, dead = new Set();
    const blocked = (x, z) => Math.hypot(x - CABIN.x, z - CABIN.z) < 14 || Math.hypot(x - b.x, z - b.z) < 8
      || Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z) < 6.5
      || Math.hypot(x - 18, z - POND.z) < 6 || this._pathDist(x, z) < 2.6;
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

  // ---- the home: door, gable, sign, window flower boxes, fence, mailbox, lanterns ----
  _buildCabinGarden() {
    const cabin = this.details.cabin, bx = CABIN.x, bz = CABIN.z;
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
    // solid walls with a gap at the door
    const cols = [], put = (x, z) => cols.push({ x: bx + x, z: bz + z, r: .3 });
    for (let t = -4.9; t <= 4.9; t += 1.2) { put(t, -4.75); put(-4.75, t); put(4.75, t); if (Math.abs(t) > 2.5) put(t, 4.75); }
    put(-2.6, 4.75); put(2.6, 4.75);
    this.colliders.push(...cols);
    // picket fence around the front yard (gap for the path and gate)
    const segs = [[-52, 54, -46, 54], [-38, 54, -32, 54], [-52, 54, -52, 44], [-32, 54, -32, 51]];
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
    // mailbox
    const mb = new THREE.Group(); mb.position.set(-34.6, this.terrain.height(-34.6, 49.5), 49.5); mb.name = 'home-mailbox';
    board(mb, .1, 1.1, .1, wood, 0, .55, 0);
    board(mb, .5, .36, .7, new THREE.MeshStandardMaterial({ color: 0x4d78a8, roughness: .7 }), 0, 1.2, 0);
    board(mb, .05, .24, .05, new THREE.MeshStandardMaterial({ color: 0xd9534f }), .3, 1.4, -.1);
    this._add(mb); this.colliders.push({ x: -34.6, z: 49.5, r: .25 });
    // flower planters either side of the door and lantern posts
    const flowerPalette = [0xff9ec0, 0xfff2a8, 0xd9c7f5, 0xff8d7a], flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(.13, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .7 }), 28);
    let fi = 0, col = new THREE.Color();
    for (const side of [-1, 1]) {
      const px = bx + side * 3.8, pz = bz + 6.0, g = this.terrain.height(px, pz);
      const box = board(this.scene, 2.4, .5, .8, wood, px, g + .25, pz); this.objects.push(box);
      for (let i = 0; i < 14; i++) {
        dummy.position.set(px + (i / 13 - .5) * 2.1, g + .62 + (i % 3) * .05, pz + ((i % 2) - .5) * .35); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(.8 + (i % 4) * .12); dummy.updateMatrix();
        flowers.setMatrixAt(fi, dummy.matrix); flowers.setColorAt(fi, col.setHex(flowerPalette[(i + (side > 0 ? 2 : 0)) % 4])); fi++;
      }
      const lamp = new THREE.Group(); lamp.position.set(bx + side * 2.55, this.terrain.height(bx + side * 2.55, bz + 7.6), bz + 7.6);
      board(lamp, .12, 2.1, .12, wood, 0, 1.05, 0);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(.2, 10, 8), this.lanternMaterial); bulb.position.set(0, 2.25, 0); lamp.add(bulb);
      this._add(lamp); this.colliders.push({ x: bx + side * 2.55, z: bz + 7.6, r: .2 });
    }
    flowers.name = 'home-planter-flowers'; flowers.instanceMatrix.needsUpdate = true; if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true; this._add(flowers);
    // a log pile and chopping stump beside the cabin
    const logMat = new THREE.MeshStandardMaterial({ color: 0x7c5539, roughness: 1 }), endMat = new THREE.MeshStandardMaterial({ color: 0xd8b98a, roughness: 1 });
    const pile = new THREE.Group(); pile.position.set(bx + 6.6, this.terrain.height(bx + 6.6, bz - 1), bz - 1); pile.name = 'home-log-pile';
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4 - r; c++) {
      const lg = new THREE.Mesh(new THREE.CylinderGeometry(.22, .22, 1.8, 8), logMat); lg.rotation.x = Math.PI / 2; lg.position.set(c * .46 + r * .23 - .7, .25 + r * .4, 0); lg.castShadow = true; pile.add(lg);
      const cap = new THREE.Mesh(new THREE.CircleGeometry(.2, 8), endMat); cap.position.set(c * .46 + r * .23 - .7, .25 + r * .4, .91); pile.add(cap);
    }
    this._add(pile); this.colliders.push({ x: bx + 6.6, z: bz - 1, r: 1.0 });
  }

  // ---- pond dock ------------------------------------------------------------------------
  _buildDock() {
    const x0 = 13.4, x1 = 21.9, zc = POND.z, top = this.pondY + .55, dock = new THREE.Group(); dock.name = 'pond-dock';
    const wood = [0x9b704d, 0xa77c56, 0x8d6644].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: .94 }));
    const plank = new THREE.BoxGeometry(.5, .14, 2.5), post = new THREE.CylinderGeometry(.12, .15, 2.3, 8);
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; dock.add(m); return m; };
    for (let x = x0, i = 0; x <= x1; x += .55, i++) add(plank, wood[i % 3], x, top - .07, zc);
    for (const x of [x0 + .6, (x0 + x1) / 2, x1 - .3]) for (const side of [-1, 1]) add(post, wood[2], x, top - 1.05, zc + side * 1.2);
    const bench = new THREE.Group(); bench.position.set(x1 - 1.2, top, zc + 1.0);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.6, .12, .5), wood[0]); seat.position.y = .5; seat.castShadow = true; bench.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.6, .45, .08), wood[0]); back.position.set(0, .85, .22); bench.add(back);
    for (const sx of [-.65, .65]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(.1, .5, .4), wood[2]); leg.position.set(sx, .25, 0); bench.add(leg); }
    dock.add(bench);
    const lamp = add(new THREE.CylinderGeometry(.06, .06, 1.7, 6), wood[2], x1 - .1, top + .85, zc - 1.1);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(.18, 10, 8), this.lanternMaterial); bulb.position.set(x1 - .1, top + 1.8, zc - 1.1); dock.add(bulb);
    this._add(dock);
    this.surfaces.push({ kind: 'wood', fn: (x, z) => (x > x0 - .2 && x < x1 + .2 && Math.abs(z - zc) < 1.35 ? top : null) });
    this.colliders.push({ x: x1 - .4, z: zc + 1.0, r: .45 });
    this.seats.push({ id: 'dock', label: 'Dock Bench', x: x1 - 1.2, y: top + .38, z: zc + .65, face: Math.PI });
    // small reeds around the pond
    const reeds = new THREE.InstancedMesh(new THREE.CylinderGeometry(.02, .035, 1.3, 5), new THREE.MeshStandardMaterial({ color: 0x6d9a55, roughness: 1 }), 46);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 46; i++) {
      const a = this.random() * Math.PI * 2, r = 7.3 + this.random() * 1.2, x = POND.x + Math.cos(a) * r, z = POND.z + Math.sin(a) * r;
      const onDock = x > x0 - 1 && x < x1 + 1 && Math.abs(z - zc) < 2.2;
      const s = onDock ? 0 : .7 + this.random() * .7;
      dummy.position.set(x, this.terrain.baseHeight(x, z) + .6 * s, z); dummy.rotation.set((this.random() - .5) * .2, 0, (this.random() - .5) * .2); dummy.scale.set(1, s, 1); dummy.updateMatrix();
      reeds.setMatrixAt(i, dummy.matrix);
    }
    reeds.name = 'pond-reeds'; reeds.instanceMatrix.needsUpdate = true; this._add(reeds);
  }

  // ---- natural two-place stone seat beside the pond -----------------------------------
  _buildPondStoneSeat() {
    const x = 25.2, z = -29.1, ground = this.terrain.height(x, z);
    const group = new THREE.Group();
    group.name = 'pond-double-stone-seat';
    group.position.set(x, ground, z);
    const stone = new THREE.MeshStandardMaterial({ color: 0x8b9180, roughness: .98, flatShading: true });
    const worn = new THREE.MeshStandardMaterial({ color: 0xa4a58f, roughness: 1, flatShading: true });
    const moss = new THREE.MeshStandardMaterial({ color: 0x647d55, roughness: 1 });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(4.25, .48, 1.05), stone);
    slab.position.set(0, .52, 0); slab.castShadow = slab.receiveShadow = true; group.add(slab);
    const back = new THREE.Mesh(new THREE.BoxGeometry(4.25, 1.12, .34), worn);
    back.position.set(0, 1.22, -.39); back.rotation.x = -.08; back.castShadow = true; group.add(back);
    for (const sx of [-1.72, 1.72]) {
      const support = new THREE.Mesh(new THREE.BoxGeometry(.62, .78, .92), stone);
      support.position.set(sx, .39, .02); support.castShadow = support.receiveShadow = true; group.add(support);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(.72, .12, 1.02), worn);
      cap.position.set(sx, .82, .02); group.add(cap);
    }
    for (let i = 0; i < 5; i++) {
      const patch = new THREE.Mesh(new THREE.SphereGeometry(.13 + (i % 2) * .04, 7, 5), moss);
      patch.scale.set(1.6, .22, .75);
      patch.position.set(-1.55 + i * .76, .78, .48 + Math.sin(i * 1.7) * .12);
      group.add(patch);
    }
    this._add(group);
    // Two bear-sized sitting positions fit along the same broad stone slab.
    this.seats.push({ id: 'pond-stone-seat', label: 'Stone Pond Seat', x, y: ground + .77, z: z + .1, face: Math.PI });
  }

  // ---- new explorable clearings and landmarks ------------------------------------------
  _buildNewLandmarks() {
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x7d8476, roughness: .96, flatShading: true });
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x567349, roughness: .98 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7d5338, roughness: .94 });
    this.glowMushroomMat = new THREE.MeshStandardMaterial({
      color: 0x8ef2d8, emissive: 0x3bd4b4, emissiveIntensity: .35, roughness: .45,
    });
    const addMesh = (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
      m.castShadow = true; m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    const addLanternPost = (parent, x, z) => {
      const y = this.terrain.baseHeight(x, z);
      addMesh(parent, new THREE.CylinderGeometry(.09, .13, 2.2, 7), woodMat, x, y + 1.0, z);
      addMesh(parent, new THREE.BoxGeometry(.45, .1, .12), woodMat, x + .18, y + 2.02, z);
      addMesh(parent, new THREE.BoxGeometry(.26, .34, .26), this.lanternMaterial, x + .34, y + 1.8, z);
      this.colliders.push({ x, z, r: .25 });
    };

    // 1. Moonlit Fern Glade (-92, -88): mossy stone circle, stone lantern, log bench
    const glade = new THREE.Group();
    glade.name = 'landmark-fern-glade';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const sx = -92 + Math.cos(a) * 5.2, sz = -88 + Math.sin(a) * 5.2;
      const sy = this.terrain.baseHeight(sx, sz);
      const rock = addMesh(glade, new THREE.IcosahedronGeometry(.62 + (i % 2) * .18, 0), i % 2 ? stoneMat : mossMat, sx, sy + .22, sz, 0, a, 0);
      rock.scale.set(1.2, .75, 1);
      this.colliders.push({ x: sx, z: sz, r: .65 });
    }
    const gy = this.terrain.baseHeight(-92, -88);
    const log = addMesh(glade, new THREE.CylinderGeometry(.32, .35, 3.0, 8), woodMat, -92, gy + .28, -91.2, 0, 0, Math.PI / 2);
    log.castShadow = true;
    this.seats.push({ id: 'glade-log', label: 'Mossy Glade Log', x: -92, y: gy + .6, z: -91.1, face: 0 });
    this.colliders.push({ x: -92, z: -91.2, r: .7 });
    addLanternPost(glade, -88.2, -85.5);
    this._add(glade);

    // 2. Starlight Shrine (96, -86): stone wishing well with roof, glowing rim & bench
    const shrine = new THREE.Group();
    shrine.name = 'landmark-starlight-shrine';
    const sy = this.terrain.baseHeight(96, -86);
    addMesh(shrine, new THREE.CylinderGeometry(1.55, 1.7, .95, 12), stoneMat, 96, sy + .45, -86);
    addMesh(shrine, new THREE.CylinderGeometry(1.2, 1.2, .2, 12), new THREE.MeshStandardMaterial({ color: 0x3b7d9e, roughness: .18, metalness: .2 }), 96, sy + .82, -86);
    addMesh(shrine, new THREE.TorusGeometry(1.42, .08, 6, 16), this.glowMushroomMat, 96, sy + .95, -86, Math.PI / 2);
    for (const dx of [-1.25, 1.25]) addMesh(shrine, new THREE.CylinderGeometry(.1, .12, 2.3, 7), woodMat, 96 + dx, sy + 1.9, -86);
    addMesh(shrine, new THREE.ConeGeometry(2.1, 1.15, 4), woodMat, 96, sy + 3.4, -86, 0, Math.PI / 4);
    addMesh(shrine, new THREE.SphereGeometry(.18, 8, 6), this.lanternMaterial, 96, sy + 2.5, -86);
    this.colliders.push({ x: 96, z: -86, r: 1.75 });
    addMesh(shrine, new THREE.BoxGeometry(2.6, .42, .85), stoneMat, 96, sy + .35, -82.2);
    this.seats.push({ id: 'shrine-bench', label: 'Shrine Stone Bench', x: 96, y: sy + .58, z: -82.2, face: Math.PI });
    this.colliders.push({ x: 96, z: -82.2, r: .7 });
    this._add(shrine);

    // 3. Lavender Lookout (102, 72): hill overlook bench & lantern
    const lookout = new THREE.Group();
    lookout.name = 'landmark-lavender-lookout';
    const ly = this.terrain.baseHeight(102, 72);
    addMesh(lookout, new THREE.BoxGeometry(2.8, .36, .88), woodMat, 102, ly + .45, 72, 0, -.65, 0);
    this.seats.push({ id: 'lookout-bench', label: 'Lookout Bench', x: 102, y: ly + .66, z: 72, face: -Math.PI * .72 });
    this.colliders.push({ x: 102, z: 72, r: .8 });
    addLanternPost(lookout, 104.8, 70.2);
    this._add(lookout);

    // 4. Secret Willow Hollow (-108, 62): quiet bench, lantern & willow
    const hollow = new THREE.Group();
    hollow.name = 'landmark-willow-hollow';
    const hy = this.terrain.baseHeight(-108, 62);
    addMesh(hollow, new THREE.BoxGeometry(2.6, .36, .85), woodMat, -108, hy + .45, 62, 0, .4, 0);
    this.seats.push({ id: 'hollow-bench', label: 'Willow Hollow Bench', x: -108, y: hy + .66, z: 62, face: .4 });
    this.colliders.push({ x: -108, z: 62, r: .8 });
    addLanternPost(hollow, -105.2, 64.5);
    this._add(hollow);
  }

  _buildForestFloorDetails() {
    const dummy = new THREE.Object3D(), col = new THREE.Color();
    const uT = this.environment.timeUniform;
    // Swaying forest ferns in Whispering Woods and outer glades
    const fernMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .88, side: THREE.DoubleSide });
    addSway(fernMat, uT, .1, '1.4', 0);
    const fn = 220;
    const ferns = this._mesh(new THREE.ConeGeometry(.42, .65, 5), fernMat, fn, 'forest-ferns', false);
    for (let i = 0; i < fn; i++) {
      let x, z;
      if (i < 55) {
        const a = this.random() * 6.28, r = 3 + this.random() * 14;
        x = -92 + Math.cos(a) * r; z = -88 + Math.sin(a) * r;
      } else {
        x = (this.random() - .5) * 260;
        z = -28 - this.random() * 108;
      }
      if (this.life.riverQuery(x, z).edge < 2.2 || this._pathDist(x, z) < 1.8) {
        dummy.position.set(0, -50, 0); dummy.scale.setScalar(0);
      } else {
        const s = .75 + this.random() * .85;
        dummy.position.set(x, this.terrain.baseHeight(x, z) + .24 * s, z);
        dummy.rotation.set(.15, this.random() * 6.28, .12);
        dummy.scale.set(s * 1.15, s, s * 1.15);
      }
      dummy.updateMatrix();
      ferns.setMatrixAt(i, dummy.matrix);
      ferns.setColorAt(i, col.setHSL(.30 + this.random() * .05, .45, .24 + this.random() * .1));
    }
    ferns.instanceMatrix.needsUpdate = true;
    if (ferns.instanceColor) ferns.instanceColor.needsUpdate = true;

    // Glowing twilight mushrooms near Whispering Woods, Fern Glade, and Shrine
    const mn = 90;
    const caps = this._mesh(new THREE.SphereGeometry(.16, 8, 6), this.glowMushroomMat, mn, 'glowing-mushrooms', false);
    for (let i = 0; i < mn; i++) {
      let x, z;
      if (i < 35) {
        const a = this.random() * 6.28, r = 2 + this.random() * 10;
        x = -92 + Math.cos(a) * r; z = -88 + Math.sin(a) * r;
      } else if (i < 60) {
        const a = this.random() * 6.28, r = 3 + this.random() * 10;
        x = 96 + Math.cos(a) * r; z = -86 + Math.sin(a) * r;
      } else {
        x = (this.random() - .5) * 200;
        z = -34 - this.random() * 85;
      }
      if (this.life.riverQuery(x, z).edge < 2.0 || this._pathDist(x, z) < 1.6) {
        dummy.position.set(0, -50, 0); dummy.scale.setScalar(0);
      } else {
        const s = .6 + this.random() * .8;
        dummy.position.set(x, this.terrain.baseHeight(x, z) + .12 * s, z);
        dummy.rotation.set(0, this.random() * 6.28, 0);
        dummy.scale.set(s, s * .68, s);
      }
      dummy.updateMatrix();
      caps.setMatrixAt(i, dummy.matrix);
    }
    caps.instanceMatrix.needsUpdate = true;
  }

  // ---- trees ---------------------------------------------------------------------------
  _accept(x, z, treeGap) {
    if (Math.abs(x) > 140 || Math.abs(z) > 140) return false;
    if (Math.hypot(x, z) < 14 || Math.hypot(x - POND.x, z - POND.z) < 14) return false;
    if (Math.hypot(x - CABIN.x, z - CABIN.z) < 16) return false;
    if (Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z) < 7) return false;
    if (Math.hypot(x + 92, z + 88) < 11 || Math.hypot(x - 96, z + 86) < 11) return false;
    if (Math.hypot(x - 102, z - 72) < 10 || Math.hypot(x + 108, z - 62) < 11) return false;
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
      const x = (this.random() - .5) * 280, z = (this.random() - .5) * 280;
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
    const pines = this._spots(96, 3.2), pn = pines.length;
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
    const birches = this._spots(50, 3), bn = birches.length;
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

    // Horizon perimeter forest ring framing the entire expanded sanctuary valley
    const rimSpots = [];
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2 + (this.random() - .5) * .05;
      const rad = 146 + this.random() * 18;
      const rx = Math.max(-164, Math.min(164, Math.cos(a) * rad * 1.12));
      const rz = Math.max(-164, Math.min(164, Math.sin(a) * rad * 1.12));
      rimSpots.push({ x: rx, z: rz, s: 1.5 + this.random() * 1.2 });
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
    const n = 135, dummy = new THREE.Object3D(), col = new THREE.Color();
    const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .94, flatShading: true });
    addSway(bushMat, this.environment.timeUniform, .04, '1.2', .4);
    const bushes = this._mesh(new THREE.IcosahedronGeometry(.66, 1), bushMat, n * 3, 'meadow-bushes');
    const berries = this._mesh(new THREE.SphereGeometry(.105, 7, 6), new THREE.MeshStandardMaterial({ color: 0xd8434f, roughness: .42 }), n * 4, 'meadow-berries', false);
    const bushBlossoms = this._mesh(new THREE.SphereGeometry(.13, 7, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .7 }), n * 3, 'meadow-bush-blossoms', false);
    this.berryMesh = berries;
    let bi = 0, fi = 0;
    const flowerCols = [0xff9ec4, 0xd8c4f5, 0xfff0a6, 0xffffff];
    for (let i = 0, tries = 0; i < n && tries < n * 40; tries++) {
      const x = (this.random() - .5) * 272, z = (this.random() - .5) * 272;
      if (Math.hypot(x, z) < 9 || Math.hypot(x - POND.x, z - POND.z) < 11 || this.life.riverQuery(x, z).edge < 1.8 || this._pathDist(x, z) < 2 || this.details._pathDistance(x, z) < 2) continue;
      if (Math.hypot(x - CABIN.x, z - CABIN.z) < 9 || Math.hypot(x - CAMPFIRE.x, z - CAMPFIRE.z) < 6.5 || Math.hypot(x - this.life.bridgeInfo.x, z - this.life.bridgeInfo.z) < 8) continue;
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

    // Two cozy log benches beside the fire.
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x9b6e49, roughness: .94 });
    for (const [side, label] of [[-1, 'West Log Seat'], [1, 'East Log Seat']]) {
      const lx = side * 2.55;
      const bench = new THREE.Mesh(new THREE.CylinderGeometry(.28, .3, 2.3, 8), seatMat);
      bench.position.set(lx, .28, 0);
      bench.rotation.x = Math.PI / 2;
      bench.castShadow = bench.receiveShadow = true;
      camp.add(bench);
      this.colliders.push({ x: cx + lx, z: cz, r: .55 });
      const sy = this.terrain.baseHeight(cx + lx, cz) + .45;
      this.seats.push({ id: 'camp-' + (side < 0 ? 'w' : 'e'), label, x: cx + lx, y: sy, z: cz, face: side < 0 ? Math.PI / 2 : -Math.PI / 2 });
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
    for (let i = 0; i < 8; i++) {
      const r = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xf4ffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
      r.rotation.x = -Math.PI / 2; r.visible = false; this._add(r); this.rings.push({ m: r, age: -1, max: 1 });
    }
    this._ringI = 0;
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
  nearHomeDoor(x, z) { return Math.abs(x - CABIN.x) < 1.5 && z < CABIN.z + 5.3 && z > CABIN.z + 1.5; }

  // 'river' | 'pond' | null: is the ground at (x,z) underwater (and not on a deck / stone)?
  waterKind(x, z) {
    const t = this.terrain;
    if (t.mode !== 'garden' || t.height(x, z) - t.baseHeight(x, z) > .2) return null;
    if (this.life.inRiver(x, z)) return 'river';
    if (Math.hypot(x - POND.x, z - POND.z) < 9.2 && t.baseHeight(x, z) < this.pondY - .1) return 'pond';
    for (const p of SMALL_PONDS) { const a = (x - p.x) / p.rx, b = (z - p.z) / p.rz; if (a * a + b * b < .8) return 'pond'; }
    return null;
  }

  // 0..1 how near the player is to water: drives the stream ambience.
  waterProximity(x, z) {
    const river = 1 - clamp01(this.life.riverQuery(x, z).edge / 22);
    const pond = 1 - clamp01((Math.hypot(x - POND.x, z - POND.z) - 8) / 18);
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
    if (Math.hypot(x - 19, z - POND.z) < 9.5) return '🪷 Pond Dock';
    if (Math.hypot(x + 46, z + 30) < 9) return '🪨 Stepping Stones';
    if (Math.hypot(x + 92, z + 88) < 14) return '🌿 Moonlit Fern Glade';
    if (Math.hypot(x - 96, z + 86) < 14) return '🌠 Starlight Shrine';
    if (Math.hypot(x - 102, z - 72) < 14) return '🪻 Lavender Lookout';
    if (Math.hypot(x + 108, z - 62) < 14) return '🪵 Secret Willow Hollow';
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
    // lanterns & twilight mushrooms glow brighter as it gets dark
    const glow = .3 + 1.5 * night;
    this.lanternMaterial.emissiveIntensity = glow;
    if (this.glowMushroomMat) this.glowMushroomMat.emissiveIntensity = .25 + 1.35 * night;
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
        } else { const a = this.random() * 6.28, r = 2 + this.random() * 5; x = POND.x + Math.cos(a) * r; z = POND.z + Math.sin(a) * r; y = this.pondY; f.dx = Math.cos(a + 1.57); f.dz = Math.sin(a + 1.57); }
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
    // chimney smoke
    const c = this.details.cabin.position;
    this.smoke.forEach((m, i) => {
      const u = (tm * .16 + i / this.smoke.length) % 1;
      m.position.set(c.x + 3.25 + u * 1.6 + Math.sin(tm * .7 + i) * .15, c.y + 9.1 + u * 4.6, c.z - 2.8 + Math.cos(tm * .5 + i) * .12);
      const s = .45 + u * 1.5; m.scale.set(s, s, s); m.material.opacity = .42 * Math.sin(Math.PI * u) * (1 - u * .4);
    });
  }
}
