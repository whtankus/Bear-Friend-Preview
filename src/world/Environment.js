import * as THREE from 'three';
import { MeadowDetails } from './MeadowDetails.js';
import { WeatherSystem } from './WeatherSystem.js';

// Wind sway injected into an instanced material's vertex shader. `timeUniform`
// is shared so one assignment per frame animates every swaying mesh.
const glslFloat = (v) => {
  const s = String(v);
  return s.includes('.') ? s : s + '.0';
};

export function addSway(material, timeUniform, amp, freq, offset) {
  const a = glslFloat(amp), f = glslFloat(freq), o = glslFloat(offset), az = glslFloat(amp * .6);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uT = timeUniform;
    shader.vertexShader = 'uniform float uT;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n#ifdef USE_INSTANCING\nfloat ph=uT*' + f +
      '+instanceMatrix[3].x*0.45+instanceMatrix[3].z*0.35;\ntransformed.x+=sin(ph)*' + a +
      '*(position.y+' + o + ');\ntransformed.z+=cos(ph*0.8)*' + az +
      '*(position.y+' + o + ');\n#endif');
  };
}

// Build a single BufferGeometry containing a natural 5-blade curved grass tuft
// so each instanced draw renders a lush clump of swaying blades.
function createGrassTuftGeometry() {
  const blades = [
    { ox: 0, oz: 0, h: .82, w: .085, lean: .12, ry: 0 },
    { ox: .08, oz: .05, h: .68, w: .075, lean: .18, ry: 1.25 },
    { ox: -.07, oz: .06, h: .72, w: .075, lean: .16, ry: 2.5 },
    { ox: -.06, oz: -.08, h: .64, w: .07, lean: .19, ry: 3.8 },
    { ox: .07, oz: -.06, h: .74, w: .075, lean: .15, ry: 5.1 },
  ];
  const pos = [];
  const norm = [];
  for (const b of blades) {
    const cs = Math.cos(b.ry), sn = Math.sin(b.ry);
    const hw = b.w * .5;
    // Lower quad (two triangles) + upper tip triangle for gentle curve
    const p0 = [b.ox - hw * cs, 0, b.oz - hw * sn];
    const p1 = [b.ox + hw * cs, 0, b.oz + hw * sn];
    const midX = b.ox + sn * b.lean * .4, midZ = b.oz - cs * b.lean * .4;
    const p2 = [midX - hw * .55 * cs, b.h * .55, midZ - hw * .55 * sn];
    const p3 = [midX + hw * .55 * cs, b.h * .55, midZ + hw * .55 * sn];
    const p4 = [b.ox + sn * b.lean, b.h, b.oz - cs * b.lean];
    const nx = sn, nz = -cs;
    const pushTri = (a, c, d) => {
      pos.push(...a, ...c, ...d);
      norm.push(nx, .35, nz, nx, .35, nz, nx, .35, nz);
    };
    pushTri(p0, p1, p3);
    pushTri(p0, p3, p2);
    pushTri(p2, p3, p4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(norm), 3));
  return geo;
}

function makeBarkTexture(baseHex, streakHex) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = baseHex;
  x.fillRect(0, 0, 64, 128);
  x.strokeStyle = streakHex;
  for (let i = 0; i < 36; i++) {
    x.lineWidth = 1 + (i % 3) * .8;
    const px = ((i * 19) % 60) + 2;
    const py = (i * 23) % 90;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(px + ((i % 2) ? 2 : -2), py + 24 + (i % 4) * 8);
    x.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

const FIREFLIES = 70;

function pondOutline(angle, scale = 1) {
  const irregular = 1 + .055 * Math.sin(angle * 3 + .45) + .035 * Math.cos(angle * 2 - .8) + .018 * Math.sin(angle * 5);
  return {
    x: Math.cos(angle) * 9.0 * irregular * scale,
    y: Math.sin(angle) * 8.55 * (1 + .04 * Math.cos(angle * 3 + .7)) * scale,
  };
}

function createPondSurfaceGeometry(innerScale = 1, outerScale = null) {
  const geometry = new THREE.BufferGeometry();
  const positions = [], normals = [], uvs = [];
  const count = 96;
  for (let i = 0; i < count; i++) {
    const a0 = i / count * Math.PI * 2, a1 = (i + 1) / count * Math.PI * 2;
    const p0 = pondOutline(a0, innerScale), p1 = pondOutline(a1, innerScale);
    const c = { x: 0, y: 0 };
    const tri = outerScale === null
      ? [c, p0, p1]
      : [pondOutline(a0, outerScale), pondOutline(a1, outerScale), p1,
         pondOutline(a0, outerScale), p1, p0];
    for (const p of tri) {
      positions.push(p.x, p.y, 0);
      normals.push(0, 0, 1);
      uvs.push(.5 + p.x / 22, .5 + p.y / 22);
    }
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  return geometry;
}

function createNaturalPondGeometry() {
  return createPondSurfaceGeometry(1);
}

function createNaturalPondShoreGeometry() {
  return createPondSurfaceGeometry(.985, 1.11);
}

// The meadow: trees, flowers, clouds, grass, pond, stars and fireflies.
// IMPORTANT: pieces are built in original order and draw from a shared seeded RNG.
export class Environment {
  constructor(scene, rng, terrain) {
    this.scene = scene;
    this.rng = rng;
    this.terrain = terrain;
    this.timeUniform = { value: 0 };
    this._dummy = new THREE.Object3D();
    this._color = new THREE.Color();

    this.colliders = [];
    this._buildTrees();
    this._buildTreeDetails();
    this._buildFlowers();
    this._buildClouds();
    this._buildGrass();
    this._buildWater();
    this._buildStars();
    this._buildFireflies();
    this.details = new MeadowDetails(scene, terrain);
    this.weather = new WeatherSystem(scene, terrain);
    this.colliders.push(...this.details.colliders);

    this.gardenObjects = [terrain.mesh, this.trunk, this.branches, this.leaf1, this.leaf2, this.leaf3, this.leafCrown, this.treeRoots,
      this.flowers, this.extraFlowers, ...this.clouds, this.grass, this.meadowTufts, this.water, this.pondGlowRing, this.stars, this.fireflies,
      ...this.details.objects, this.weather.drops];
  }

  _buildTrees() {
    const { rng, terrain, scene, _dummy: dum, _color: c } = this;
    const N = 90;
    this.treeData = [];
    this.barkTexture = makeBarkTexture('#b68664', 'rgba(84, 52, 34, .42)');
    this.trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(.2, .38, 2.35, 7),
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: this.barkTexture, roughness: .96 }), N);
    const leafGeo = new THREE.IcosahedronGeometry(1, 1);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .88, flatShading: true });
    addSway(leafMat, this.timeUniform, .035, '.9', 1.4);
    this.leaf1 = new THREE.InstancedMesh(leafGeo, leafMat, N);
    this.leaf2 = new THREE.InstancedMesh(leafGeo, leafMat, N);
    for (let i = 0; i < N; i++) {
      let x, z;
      do { x = (rng() - .5) * 190; z = (rng() - .5) * 190; }
      while (Math.hypot(x, z) < 10 || Math.hypot(x - 24, z + 18) < 10 || Math.hypot(x + 42, z - 42) < 17);
      const s = .8 + rng() * 1.1, y = terrain.height(x, z), r = rng() * 6;
      dum.rotation.set(0, r, 0);
      dum.scale.setScalar(s);
      dum.position.set(x, y + .48 * s, z); dum.updateMatrix(); this.trunk.setMatrixAt(i, dum.matrix);
      dum.scale.set(s * 1.02, s * 1.18, s * .98);
      dum.position.set(x, y + 2.65 * s, z); dum.updateMatrix(); this.leaf1.setMatrixAt(i, dum.matrix);
      dum.scale.set(s * .76, s * .88, s * .74);
      dum.position.set(x, y + 3.55 * s, z); dum.updateMatrix(); this.leaf2.setMatrixAt(i, dum.matrix);
      if (rng() < .28) c.setHSL(.94 + rng() * .04, .58, .77);
      else c.setHSL(.285 + rng() * .07, .42, .42 + rng() * .09);
      this.leaf1.setColorAt(i, c);
      c.offsetHSL(0, .02, .05);
      this.leaf2.setColorAt(i, c);
      // Record the already-generated transform without drawing from the shared
      // RNG; new branches/canopies must not reshuffle later meadow systems.
      this.treeData.push({ x, z, y, scale: s, rotation: r, type: i % 4 });
      this.colliders.push({ x, z, r: .72 * s });
    }
    [this.trunk, this.leaf1, this.leaf2].forEach((m) => { m.castShadow = true; m.receiveShadow = true; scene.add(m); });
  }

  _buildTreeDetails() {
    const { scene, _dummy: dum } = this;
    const count = this.treeData.length;
    const branchMaterial = this.trunk.material;
    this.branches = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(.045, .14, 1.25, 5), branchMaterial, count * 4
    );
    const canopyGeometry = new THREE.IcosahedronGeometry(.92, 1);
    const canopyMaterial = this.leaf1.material;
    this.leaf3 = new THREE.InstancedMesh(canopyGeometry, canopyMaterial, count * 4);
    this.leafCrown = new THREE.InstancedMesh(canopyGeometry, canopyMaterial, count);
    this.treeRoots = new THREE.InstancedMesh(
      new THREE.ConeGeometry(.54, .95, 7), branchMaterial, count
    );
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const tree = this.treeData[i], s = tree.scale;
      this.leaf1.getColorAt(i, color);
      const branchCount = 2 + (tree.type % 3);
      const canopyWidth = [1.18, .88, 1.34, 1.02][tree.type];
      dum.position.set(tree.x, tree.y + .06 * s, tree.z);
      dum.rotation.set(0, tree.rotation, 0);
      dum.scale.set(s * 1.05, s * .9, s * 1.05);
      dum.updateMatrix();
      this.treeRoots.setMatrixAt(i, dum.matrix);

      dum.scale.set(s * canopyWidth, s * (1.12 + tree.type * .045), s * (1.02 + (tree.type % 2) * .12));
      dum.position.set(tree.x, tree.y + (2.55 + tree.type * .12) * s, tree.z); dum.updateMatrix(); this.leaf1.setMatrixAt(i, dum.matrix);
      dum.scale.set(s * canopyWidth * .76, s * [1.05, 1.28, .86, 1.16][tree.type], s * canopyWidth * .72);
      dum.position.set(tree.x, tree.y + (3.45 + (tree.type % 2) * .28) * s, tree.z); dum.updateMatrix(); this.leaf2.setMatrixAt(i, dum.matrix);
      for (let j = 0; j < branchCount; j++) {
        const angle = tree.rotation + j * Math.PI * 2 / branchCount;
        dum.position.set(
          tree.x + Math.cos(angle) * .46 * s,
          tree.y + 1.55 * s,
          tree.z + Math.sin(angle) * .46 * s
        );
        dum.rotation.set(Math.cos(angle) * .78, -angle, Math.sin(angle) * .78);
        dum.scale.set(s * .72, s * .76, s * .72);
        dum.updateMatrix();
        this.branches.setMatrixAt(i * 4 + j, dum.matrix);

        dum.position.set(
          tree.x + Math.cos(angle) * .78 * s,
          tree.y + 3.25 * s,
          tree.z + Math.sin(angle) * .78 * s
        );
        dum.rotation.set(0, angle, 0);
        dum.scale.setScalar(s * .68);
        dum.updateMatrix();
        this.leaf3.setMatrixAt(i * 4 + j, dum.matrix);
        this.leaf3.setColorAt(i * 4 + j, color);
      }

      // Unused branch/canopy slots default to an identity matrix at the world origin
      // (a stray green blob next to the spawn point), so hide them.
      dum.position.set(0, -50, 0); dum.rotation.set(0, 0, 0); dum.scale.setScalar(0); dum.updateMatrix();
      for (let j = branchCount; j < 4; j++) {
        this.branches.setMatrixAt(i * 4 + j, dum.matrix);
        this.leaf3.setMatrixAt(i * 4 + j, dum.matrix);
        this.leaf3.setColorAt(i * 4 + j, color);
      }
      dum.position.set(tree.x + (tree.type - 1.5) * .12 * s, tree.y + (3.95 + tree.type * .08) * s, tree.z);
      dum.rotation.set(0, tree.rotation, 0);
      dum.scale.set(s * [.72, .9, .65, .82][tree.type], s * [.8, .72, .96, .84][tree.type], s * [.78, .86, .7, .92][tree.type]);
      dum.updateMatrix();
      this.leafCrown.setMatrixAt(i, dum.matrix);
      this.leafCrown.setColorAt(i, color);
    }

    [this.branches, this.leaf3, this.leafCrown, this.treeRoots].forEach((mesh) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      scene.add(mesh);
    });
  }

  _buildFlowers() {
    const { rng, terrain, scene, _dummy: dum, _color: c } = this;
    const N = 420, palette = [0xff9ec0, 0xffc9dc, 0xfff2a8, 0xd9c7f5, 0xbfe6ff];
    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .7 });
    addSway(flowerMat, this.timeUniform, .12, '1.5', .15);
    this.flowers = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.16, 0), flowerMat, N);
    for (let i = 0; i < N; i++) {
      let x, z;
      do { x = (rng() - .5) * 180; z = (rng() - .5) * 180; }
      while (Math.hypot(x, z) < 3 || Math.hypot(x - 24, z + 18) < 9);
      dum.rotation.set(0, 0, 0);
      dum.scale.setScalar(.7 + rng() * .8);
      dum.position.set(x, terrain.height(x, z) + .2, z);
      dum.updateMatrix();
      this.flowers.setMatrixAt(i, dum.matrix);
      this.flowers.setColorAt(i, c.set(palette[i % 5]));
    }
    scene.add(this.flowers);

    // Extra wildflowers across the expanded valley & Lavender Lookout using an isolated PRNG.
    const M = 650;
    let seed = 0x9933cc11;
    const lrand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const extraPalette = [0xff9ec0, 0xc3a6f0, 0xffe885, 0x9ed9ff, 0xf7b2d9, 0xb58df2];
    this.extraFlowers = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.15, 0), flowerMat, M);
    for (let i = 0; i < M; i++) {
      let x = 0, z = 0;
      if (i < 110) {
        // Dense lavender & blossom patch on Lavender Lookout (102, 72)
        const a = lrand() * 6.28, r = 2.5 + lrand() * 14;
        x = 102 + Math.cos(a) * r; z = 72 + Math.sin(a) * r;
      } else {
        x = (lrand() - .5) * 276; z = (lrand() - .5) * 276;
      }
      if (Math.hypot(x - 24, z + 18) < 10 || (terrain._riverDist && terrain._riverDist(x, z).dist < 2.8)) {
        dum.position.set(0, -50, 0); dum.scale.setScalar(0);
      } else {
        dum.rotation.set(0, lrand() * 6.28, 0);
        dum.scale.setScalar(.65 + lrand() * .85);
        dum.position.set(x, terrain.height(x, z) + .18, z);
      }
      dum.updateMatrix();
      this.extraFlowers.setMatrixAt(i, dum.matrix);
      this.extraFlowers.setColorAt(i, c.set(i < 110 ? (i % 3 === 0 ? 0xb58df2 : 0xc9b0f7) : extraPalette[i % extraPalette.length]));
    }
    this.extraFlowers.instanceMatrix.needsUpdate = true;
    if (this.extraFlowers.instanceColor) this.extraFlowers.instanceColor.needsUpdate = true;
    scene.add(this.extraFlowers);
  }

  _buildClouds() {
    const { rng, scene } = this;
    this.cloudMaterial = new THREE.MeshStandardMaterial({ color: 0xfff5f7, roughness: 1, flatShading: true, fog: false });
    const geo = new THREE.IcosahedronGeometry(1, 0);
    this.clouds = [];
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      for (let j = 0; j < 4; j++) {
        const m = new THREE.Mesh(geo, this.cloudMaterial);
        m.scale.set(4 + rng() * 3, 2 + rng() * 1.2, 3 + rng() * 2);
        m.position.set(j * 4 - 6, rng() * 1.5, rng() * 3);
        g.add(m);
      }
      g.position.set((rng() - .5) * 220, 38 + rng() * 16, (rng() - .5) * 220);
      this.clouds.push(g);
      scene.add(g);
    }
  }

  _buildGrass() {
    const { rng, terrain, scene, _dummy: dum, _color: c } = this;
    const N = 2600;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .92, side: THREE.DoubleSide });
    const tuftGeo = createGrassTuftGeometry();
    addSway(mat, this.timeUniform, .22, '1.9', 0);
    this.grass = new THREE.InstancedMesh(tuftGeo, mat, N);
    const inWaterOrCabin = (x, z) => {
      if (Math.hypot(x + 42, z - 42) < 6.4) return true;
      if (terrain._riverDist && terrain._riverDist(x, z).dist < 2.6) return true;
      if (Math.hypot(x + 39, z - 12) < 5.0 || Math.hypot(x - 57, z - 39) < 4.0) return true;
      return false;
    };
    for (let i = 0; i < N; i++) {
      let x, z;
      do { x = (rng() - .5) * 190; z = (rng() - .5) * 190; }
      while (Math.hypot(x - 24, z + 18) < 9.5);
      const ry = rng() * 6, sy = .75 + rng() * .95, colHue = .265 + rng() * .065, colL = .40 + rng() * .12;
      if (inWaterOrCabin(x, z)) {
        dum.position.set(0, -50, 0); dum.scale.setScalar(0);
      } else {
        dum.rotation.set(0, ry, 0);
        dum.scale.set(1.05, sy, 1.05);
        dum.position.set(x, terrain.height(x, z) - .06, z);
      }
      dum.updateMatrix();
      this.grass.setMatrixAt(i, dum.matrix);
      this.grass.setColorAt(i, c.setHSL(colHue, .44, colL));
    }
    scene.add(this.grass);

    // Extra dense lush grass tufts around meadow, riverbanks, pond shores, and expanded forest edges
    // using an isolated deterministic PRNG so the main world RNG stays untouched.
    const M = 6500;
    let seed = 0x7711aa33;
    const lrand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    this.meadowTufts = new THREE.InstancedMesh(tuftGeo, mat, M);
    for (let i = 0; i < M; i++) {
      let x = 0, z = 0, ok = false;
      for (let t = 0; t < 12; t++) {
        x = (lrand() - .5) * 276;
        z = (lrand() - .5) * 276;
        if (Math.hypot(x - 24, z + 18) >= 9.6 && !inWaterOrCabin(x, z)) { ok = true; break; }
      }
      if (!ok) {
        dum.position.set(0, -50, 0); dum.scale.setScalar(0);
      } else {
        const sc = .85 + lrand() * 1.1;
        dum.rotation.set(0, lrand() * 6.28, 0);
        dum.scale.set(1.15, sc, 1.15);
        dum.position.set(x, terrain.height(x, z) - .06, z);
      }
      dum.updateMatrix();
      this.meadowTufts.setMatrixAt(i, dum.matrix);
      this.meadowTufts.setColorAt(i, c.setHSL(.26 + lrand() * .07, .43 + lrand() * .09, .34 + lrand() * .15));
    }
    this.meadowTufts.instanceMatrix.needsUpdate = true;
    if (this.meadowTufts.instanceColor) this.meadowTufts.instanceColor.needsUpdate = true;
    scene.add(this.meadowTufts);
  }

  _buildWater() {
    const { rng, terrain, scene } = this;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    {
      const x = canvas.getContext('2d');
      x.fillStyle = '#5ba8c4';
      x.fillRect(0, 0, 256, 256);
      if (typeof x.createRadialGradient === 'function') {
        const g = x.createRadialGradient(128, 128, 18, 128, 128, 128);
        g.addColorStop(0, '#448fad');
        g.addColorStop(.62, '#5ba8c4');
        g.addColorStop(.88, '#77bfd6');
        g.addColorStop(1, '#9ad6e3');
        x.fillStyle = g;
        x.fillRect(0, 0, 256, 256);
      }
      x.strokeStyle = 'rgba(255,255,255,.45)';
      x.lineWidth = 2;
      for (let i = 0; i < 18; i++) {
        const px = rng() * 256, py = rng() * 256, r = 8 + rng() * 16;
        x.beginPath(); x.arc(px, py, r, .2, 2.3); x.stroke();
      }
    }
    this.waterTexture = new THREE.CanvasTexture(canvas);
    this.waterTexture.wrapS = this.waterTexture.wrapT = THREE.RepeatWrapping;
    this.waterTexture.repeat.set(3, 3);
    const wy = terrain.height(24, -18) + 1.4;
    this.water = new THREE.Mesh(createNaturalPondGeometry(),
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: this.waterTexture, transparent: true, opacity: .84, roughness: .09, metalness: .14 }));
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.set(24, wy, -18);
    scene.add(this.water);

    // Subtle sunlit shallow shore shimmer ring around the pond edge.
    this.pondGlowRing = new THREE.Mesh(createNaturalPondShoreGeometry(),
      new THREE.MeshBasicMaterial({ color: 0xecfcff, transparent: true, opacity: .18, side: THREE.DoubleSide, depthWrite: false }));
    this.pondGlowRing.rotation.x = -Math.PI / 2;
    this.pondGlowRing.position.set(24, wy + .012, -18);
    scene.add(this.pondGlowRing);
  }

  _buildStars() {
    const { rng, scene } = this;
    const n = 260, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = rng() * 6.28, v = .15 + rng() * .85, r = 160;
      a.set([Math.cos(u) * Math.sqrt(1 - v * v) * r, v * r, Math.sin(u) * Math.sqrt(1 - v * v) * r], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({
      color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.frustumCulled = false;
    scene.add(this.stars);
  }

  _buildFireflies() {
    const { rng, scene } = this;
    this._ffPos = new Float32Array(FIREFLIES * 3);
    this._ffGeo = new THREE.BufferGeometry();
    for (let i = 0; i < FIREFLIES * 3; i++) this._ffPos[i] = (rng() - .5) * 50;
    this._ffGeo.setAttribute('position', new THREE.BufferAttribute(this._ffPos, 3));
    this.fireflies = new THREE.Points(this._ffGeo, new THREE.PointsMaterial({
      color: 0xfff0a0, size: .42, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.fireflies.frustumCulled = false;
    scene.add(this.fireflies);
  }

  setGardenVisible(visible) {
    this.gardenObjects.forEach((o) => { o.visible = visible; });
  }

  animate(dt, tm, night, ix = 0, iz = 0, mode = this.terrain.mode) {
    this.details.update(dt, tm);
    this.weather.update(dt, tm, ix, iz, mode);
    this.timeUniform.value = tm;
    this.waterTexture.offset.x += dt * .02;
    this.waterTexture.offset.y += dt * .012;
    this.stars.material.opacity = night;
  }

  updateFireflies(dt, tm, ix, iz, mode, night) {
    const ff = this.fireflies, a = this._ffPos, rng = this.rng, H = this.terrain;
    const on = mode === 'garden' && night > .03;
    ff.visible = on;
    if (!on) return;
    ff.material.opacity = night * (.65 + .35 * Math.sin(tm * 3));
    for (let i = 0; i < FIREFLIES; i++) {
      let x = a[i * 3] + Math.sin(tm * .7 + i) * dt * .6, z = a[i * 3 + 2] + Math.cos(tm * .5 + i * 1.3) * dt * .6;
      if (Math.abs(x - ix) > 25 || Math.abs(z - iz) > 25) { x = ix + (rng() - .5) * 50; z = iz + (rng() - .5) * 50; }
      a[i * 3] = x;
      a[i * 3 + 1] = H.height(x, z) + 1.1 + .5 * Math.sin(tm * 1.3 + i * 1.7);
      a[i * 3 + 2] = z;
    }
    this._ffGeo.attributes.position.needsUpdate = true;
  }

  driftClouds(dt) {
    this.clouds.forEach((g, i) => {
      g.position.x += dt * (.6 + i * .08);
      if (g.position.x > 130) g.position.x = -130;
    });
  }
}
