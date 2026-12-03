import * as THREE from 'three';
import { SMALL_PONDS } from './Terrain.js';

// Additional meadow dressing is deliberately isolated from the game's seeded
// world RNG. New visual detail therefore cannot reshuffle existing trees,
// collectibles, petals, bunny destinations or saved-game behaviour.
export class MeadowDetails {
  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.objects = [];
    this.butterflies = [];
    this.ripples = [];
    this.glints = [];
    this.colliders = [];
    this.seed = 0x43dfe6a1;

    this._buildGroundSurface();
    this._buildPath();
    this._buildRocks();
    this._buildFlowerPatches();
    this._buildPondDetails();
    this._buildForestFloor();
    this._buildCabin();
    this._buildButterflies();
  }

  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  _add(object) {
    this.scene.add(object);
    this.objects.push(object);
    return object;
  }

  _buildGroundSurface() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#eff0d8';
    ctx.fillRect(0, 0, 512, 512);

    // Rich tileable meadow texture: fine grass blades, clover flecks, moss, and soft soil speckle.
    for (let i = 0; i < 2400; i++) {
      const x = this.random() * 512, y = this.random() * 512;
      ctx.strokeStyle = i % 5 === 0
        ? 'rgba(255,255,220,.36)'
        : i % 3 === 0
          ? 'rgba(64,106,52,.18)'
          : 'rgba(108,148,74,.15)';
      ctx.lineWidth = .7 + this.random() * 1.3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (this.random() - .5) * 7, y - 2.5 - this.random() * 7.5);
      ctx.stroke();
    }
    if (typeof ctx.fill === 'function') {
      for (let i = 0; i < 220; i++) {
        ctx.fillStyle = i % 3 === 0 ? 'rgba(84,128,58,.11)' : i % 2 ? 'rgba(130,164,82,.10)' : 'rgba(222,228,176,.16)';
        ctx.beginPath();
        ctx.arc(this.random() * 512, this.random() * 512, 2 + this.random() * 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    this.groundTexture = new THREE.CanvasTexture(canvas);
    this.groundTexture.wrapS = this.groundTexture.wrapT = THREE.RepeatWrapping;
    this.groundTexture.repeat.set(18, 18);
    this.groundTexture.anisotropy = 4;
    this.groundTexture.needsUpdate = true;
    this.terrain.mesh.material.map = this.groundTexture;
    this.terrain.mesh.material.roughness = .95;
    this.terrain.mesh.material.needsUpdate = true;
  }

  _pathDistance(x, z) {
    const anchors = this.pathAnchors;
    let best = Infinity;
    for (let i = 0; i < anchors.length - 1; i++) {
      const a = anchors[i], b = anchors[i + 1];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const length2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / length2));
      best = Math.min(best, Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t)));
    }
    return best;
  }

  _buildPath() {
    this.pathAnchors = [[-10, 22], [-5, 15], [-1, 8], [2, 1], [7, -5], [14, -11], [19, -14]];
    const centers = [];
    const catmull = (p0, p1, p2, p3, t) => .5 * (
      2 * p1 + (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t
    );
    for (let i = 0; i < this.pathAnchors.length - 1; i++) {
      const p0 = this.pathAnchors[Math.max(0, i - 1)];
      const p1 = this.pathAnchors[i];
      const p2 = this.pathAnchors[i + 1];
      const p3 = this.pathAnchors[Math.min(this.pathAnchors.length - 1, i + 2)];
      for (let j = 0; j < 8; j++) {
        const t = j / 8;
        centers.push([
          catmull(p0[0], p1[0], p2[0], p3[0], t),
          catmull(p0[1], p1[1], p2[1], p3[1], t),
        ]);
      }
    }
    centers.push(this.pathAnchors[this.pathAnchors.length - 1]);

    const left = [], right = [], halfWidth = 1.35;
    for (let i = 0; i < centers.length; i++) {
      const prev = centers[Math.max(0, i - 1)];
      const next = centers[Math.min(centers.length - 1, i + 1)];
      const dx = next[0] - prev[0], dz = next[1] - prev[1];
      const len = Math.hypot(dx, dz) || 1;
      const sx = -dz / len, sz = dx / len;
      const x = centers[i][0], z = centers[i][1];
      const lx = x + sx * halfWidth, lz = z + sz * halfWidth;
      const rx = x - sx * halfWidth, rz = z - sz * halfWidth;
      left.push([lx, this.terrain.height(lx, lz) + .075, lz]);
      right.push([rx, this.terrain.height(rx, rz) + .075, rz]);
    }

    const positions = [], normals = [], uvs = [];
    const triangle = (a, b, c) => {
      const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
      const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
      let nx = aby * acz - abz * acy;
      let ny = abz * acx - abx * acz;
      let nz = abx * acy - aby * acx;
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const length = Math.hypot(nx, ny, nz) || 1;
      nx /= length; ny /= length; nz /= length;
      for (const v of [a, b, c]) {
        positions.push(v[0], v[1], v[2]);
        normals.push(nx, ny, nz);
      }
      uvs.push(0, 0, 1, 0, 0, 1);
    };

    for (let i = 0; i < centers.length - 1; i++) {
      triangle(left[i], left[i + 1], right[i]);
      triangle(right[i], left[i + 1], right[i + 1]);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
    const pCanvas = document.createElement('canvas');
    pCanvas.width = pCanvas.height = 128;
    const px = pCanvas.getContext('2d');
    px.fillStyle = '#c49f79';
    px.fillRect(0, 0, 128, 128);
    if (typeof px.fill === 'function') {
      for (let i = 0; i < 180; i++) {
        px.fillStyle = i % 3 === 0 ? 'rgba(130,96,64,.22)' : i % 2 ? 'rgba(225,198,162,.24)' : 'rgba(155,142,126,.2)';
        px.beginPath();
        px.arc(this.random() * 128, this.random() * 128, 1 + this.random() * 2.5, 0, Math.PI * 2);
        px.fill();
      }
    }
    const pathTex = new THREE.CanvasTexture(pCanvas);
    pathTex.wrapS = pathTex.wrapT = THREE.RepeatWrapping;
    pathTex.repeat.set(1, 1);

    this.pathMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff, map: pathTex, roughness: .96, metalness: 0, side: THREE.DoubleSide,
    });
    this.path = new THREE.Mesh(geometry, this.pathMaterial);
    this.path.name = 'meadow-curving-dirt-path';
    this.path.receiveShadow = true;
    this._add(this.path);
  }

  _buildRocks() {
    const count = 112;
    const geometry = new THREE.IcosahedronGeometry(1, 1);
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .96, flatShading: true });
    this.rocks = new THREE.InstancedMesh(geometry, material, count);
    this.rocks.name = 'meadow-instanced-rocks';
    this.rocks.castShadow = true;
    this.rocks.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      let x = 0, z = 0, tries = 0;
      do {
        x = (this.random() - .5) * 176;
        z = (this.random() - .5) * 176;
        tries++;
      } while (tries < 40 && (
        Math.hypot(x, z) < 13 ||
        (this.terrain._riverDist && this.terrain._riverDist(x, z).dist < 3.6) ||
        this._pathDistance(x, z) < 4.1
      ));
      const scale = .38 + this.random() * .9;
      dummy.position.set(x, this.terrain.height(x, z) + scale * .27, z);
      dummy.rotation.set(this.random() * .4, this.random() * Math.PI * 2, this.random() * .4);
      dummy.scale.set(scale * (1 + this.random() * .35), scale * (.65 + this.random() * .3), scale);
      dummy.updateMatrix();
      this.rocks.setMatrixAt(i, dummy.matrix);
      color.setHSL(.08 + this.random() * .035, .08 + this.random() * .08, .37 + this.random() * .13);
      this.rocks.setColorAt(i, color);
      this.colliders.push({ x, z, r: scale * .72 });
    }
    this.rocks.instanceMatrix.needsUpdate = true;
    if (this.rocks.instanceColor) this.rocks.instanceColor.needsUpdate = true;
    this._add(this.rocks);
  }

  _buildFlowerPatches() {
    const count = 168, petalCount = count * 5;
    const palette = [0xffa9c8, 0xffd1a6, 0xd8c8f5, 0xb9dfec, 0xfff4df];
    const petalGeometry = new THREE.SphereGeometry(.1, 8, 6);
    const petalMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .8 });
    const centerGeometry = new THREE.SphereGeometry(.055, 8, 6);
    const centerMaterial = new THREE.MeshStandardMaterial({ color: 0xf5d16f, roughness: .7 });
    const stemGeometry = new THREE.CylinderGeometry(.018, .028, .24, 5);
    const stemMaterial = new THREE.MeshStandardMaterial({ color: 0x679b5b, roughness: 1 });
    const leafGeometry = new THREE.SphereGeometry(.075, 8, 6);
    const leafMaterial = new THREE.MeshStandardMaterial({ color: 0x7dae68, roughness: 1 });

    this.flowerPetals = new THREE.InstancedMesh(petalGeometry, petalMaterial, petalCount);
    this.flowerCenters = new THREE.InstancedMesh(centerGeometry, centerMaterial, count);
    this.flowerStems = new THREE.InstancedMesh(stemGeometry, stemMaterial, count);
    this.flowerLeaves = new THREE.InstancedMesh(leafGeometry, leafMaterial, count);
    this.flowerPetals.name = 'meadow-instanced-flower-petals';
    this.flowerCenters.name = 'meadow-instanced-flower-centers';
    this.flowerStems.name = 'meadow-instanced-flower-stems';
    this.flowerLeaves.name = 'meadow-instanced-flower-leaves';

    const dummy = new THREE.Object3D(), color = new THREE.Color();
    let petalIndex = 0;
    for (let i = 0; i < count; i++) {
      let x = 0, z = 0, tries = 0;
      do {
        x = (this.random() - .5) * 150;
        z = (this.random() - .5) * 150;
        tries++;
      } while (tries < 40 && (
        Math.hypot(x, z) < 10 ||
        (this.terrain._riverDist && this.terrain._riverDist(x, z).dist < 2.8) ||
        this._pathDistance(x, z) < 3.2
      ));

      const ground = this.terrain.height(x, z);
      const flowerY = ground + .27;
      const hue = palette[(this.random() * palette.length) | 0];
      for (let j = 0; j < 5; j++) {
        const angle = j * Math.PI * 2 / 5;
        dummy.position.set(x + Math.cos(angle) * .082, flowerY, z + Math.sin(angle) * .082);
        dummy.rotation.set(0, -angle, 0);
        dummy.scale.set(.105, .035, .068);
        dummy.updateMatrix();
        this.flowerPetals.setMatrixAt(petalIndex, dummy.matrix);
        color.setHex(hue);
        this.flowerPetals.setColorAt(petalIndex, color);
        petalIndex++;
      }

      dummy.position.set(x, ground + .11, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      this.flowerStems.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, flowerY + .035, z);
      dummy.updateMatrix();
      this.flowerCenters.setMatrixAt(i, dummy.matrix);

      const leafAngle = this.random() * Math.PI * 2;
      dummy.position.set(x + Math.cos(leafAngle) * .055, ground + .13, z + Math.sin(leafAngle) * .055);
      dummy.rotation.set(0, -leafAngle, -.25);
      dummy.scale.set(.11, .035, .055);
      dummy.updateMatrix();
      this.flowerLeaves.setMatrixAt(i, dummy.matrix);
    }

    for (const mesh of [this.flowerPetals, this.flowerCenters, this.flowerStems, this.flowerLeaves]) {
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this._add(mesh);
    }
  }

  _buildPondDetails() {
    const padCount = 11;
    this.lilyPads = new THREE.InstancedMesh(
      new THREE.CircleGeometry(.52, 12),
      new THREE.MeshStandardMaterial({ color: 0x6ca463, roughness: .86, side: THREE.DoubleSide }),
      padCount
    );
    this.lilyPads.name = 'pond-instanced-lily-pads';
    const lotusPetals = new THREE.InstancedMesh(
      new THREE.ConeGeometry(.14, .22, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .6 }),
      6
    );
    lotusPetals.name = 'pond-lotus-blossoms';
    const dummy = new THREE.Object3D(), col = new THREE.Color();
    let li = 0;
    for (let i = 0; i < padCount; i++) {
      const sp = SMALL_PONDS[i % SMALL_PONDS.length];
      const waterY = this.terrain.height(sp.x, sp.z) + 1.05;
      const angle = this.random() * Math.PI * 2;
      const rad = .4 + this.random() * 2.1;
      const lx = sp.x + Math.cos(angle) * rad, lz = sp.z + Math.sin(angle) * rad;
      dummy.position.set(lx, waterY + .035, lz);
      dummy.rotation.set(-Math.PI / 2, this.random() * Math.PI * 2, 0);
      const scale = .55 + this.random() * .55;
      dummy.scale.set(scale, scale * (.65 + this.random() * .35), 1);
      dummy.updateMatrix();
      this.lilyPads.setMatrixAt(i, dummy.matrix);
      if (i % 2 === 0 && li < 6) {
        dummy.position.set(lx, waterY + .11, lz);
        dummy.rotation.set(0, angle, 0);
        dummy.scale.set(1.0, .72, 1.0);
        dummy.updateMatrix();
        lotusPetals.setMatrixAt(li, dummy.matrix);
        lotusPetals.setColorAt(li, col.setHex(li % 2 ? 0xffb3cf : 0xfff3f8));
        li++;
      }
    }
    this.lilyPads.instanceMatrix.needsUpdate = true;
    lotusPetals.instanceMatrix.needsUpdate = true;
    if (lotusPetals.instanceColor) lotusPetals.instanceColor.needsUpdate = true;
    this._add(this.lilyPads);
    this._add(lotusPetals);

    // Submerged pebbles & ripples on the woodland pond
    const sp0 = SMALL_PONDS[0], spY = this.terrain.height(sp0.x, sp0.z) + 1.05;
    const pebbleMat = new THREE.MeshStandardMaterial({ color: 0x938d7e, roughness: .9, flatShading: true });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + .4, pr = 1.2 + (i % 3) * .8;
      const px = sp0.x + Math.cos(a) * pr, pz = sp0.z + Math.sin(a) * pr;
      const peb = new THREE.Mesh(new THREE.IcosahedronGeometry(.22 + (i % 3) * .06, 1), pebbleMat);
      peb.position.set(px, this.terrain.height(px, pz) + .08, pz);
      peb.scale.set(1.3, .45, 1.0);
      this._add(peb);
    }

    const rippleGeometry = new THREE.RingGeometry(.18, .23, 24);
    for (let i = 0; i < 3; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xf4ffff, transparent: true, opacity: .22, side: THREE.DoubleSide, depthWrite: false,
      });
      const ring = new THREE.Mesh(rippleGeometry, material);
      ring.name = 'pond-water-ripple';
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(sp0.x + (i - 1) * 1.1, spY + .025, sp0.z + (i % 2 ? .9 : -.9));
      this.ripples.push(ring);
      this._add(ring);
    }

    this._buildSmallPonds();

    const glintGeometry = new THREE.PlaneGeometry(2.4, .075);
    for (let i = 0; i < 4; i++) {
      const glint = new THREE.Mesh(glintGeometry, new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: .15, side: THREE.DoubleSide, depthWrite: false,
      }));
      glint.name = 'pond-sunlight-glint';
      glint.rotation.x = -Math.PI / 2;
      glint.rotation.z = (i - 1.5) * .16;
      glint.position.set(sp0.x - 1.8 + i * 1.1, spY + .045, sp0.z - 1 + (i % 2) * 1.4);
      this.glints.push(glint);
      this._add(glint);
    }
  }


  _buildSmallPonds() {
    const sites = [{ x: -39, z: 12, rx: 5.2, rz: 3.8 }, { x: 57, z: 39, rx: 4.1, rz: 3.1 }];
    sites.forEach((site, pondIndex) => {
      const y = this.terrain.height(site.x, site.z) + .74;
      const water = new THREE.Mesh(new THREE.CircleGeometry(1, 48),
        new THREE.MeshStandardMaterial({ color: pondIndex ? 0x6dc7d8 : 0x5cb3d1, roughness: .12, metalness: .1, transparent: true, opacity: .84, side: THREE.DoubleSide }));
      water.name = 'woodland-pond-' + pondIndex; water.rotation.x = -Math.PI / 2;
      water.scale.set(site.rx, site.rz, 1); water.position.set(site.x, y, site.z); this._add(water);
      const shore = new THREE.Mesh(new THREE.RingGeometry(.92, 1.15, 48),
        new THREE.MeshStandardMaterial({ color: 0xa49975, roughness: 1, side: THREE.DoubleSide }));
      shore.rotation.x = -Math.PI / 2; shore.scale.set(site.rx, site.rz, 1);
      shore.position.set(site.x, y - .06, site.z); this._add(shore);
      for (let i = 0; i < 14; i++) {
        const a = i * Math.PI * 2 / 14 + pondIndex * .3;
        const rx = site.x + Math.cos(a) * site.rx * 1.03, rz = site.z + Math.sin(a) * site.rz * 1.03;
        const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(.28 + (i % 3) * .1, 1),
          new THREE.MeshStandardMaterial({ color: i % 2 ? 0x858875 : 0xa39b83, roughness: 1, flatShading: true }));
        rock.position.set(rx, this.terrain.height(rx, rz) + .16, rz);
        rock.scale.set(1.2, .55, .95); rock.castShadow = true; this._add(rock);
      }
      // Small lily pads + blooms inside each woodland pond
      for (let i = 0; i < 4; i++) {
        const a = i * 1.6 + pondIndex;
        const pad = new THREE.Mesh(new THREE.CircleGeometry(.42, 10),
          new THREE.MeshStandardMaterial({ color: 0x6ea662, roughness: .88, side: THREE.DoubleSide }));
        pad.rotation.x = -Math.PI / 2;
        pad.position.set(site.x + Math.cos(a) * site.rx * .48, y + .025, site.z + Math.sin(a) * site.rz * .48);
        this._add(pad);
        if (i % 2 === 0) {
          const bloom = new THREE.Mesh(new THREE.SphereGeometry(.12, 8, 6),
            new THREE.MeshStandardMaterial({ color: i ? 0xffb3cf : 0xfff5fa, roughness: .65 }));
          bloom.scale.set(1, .6, 1);
          bloom.position.set(pad.position.x, y + .07, pad.position.z);
          this._add(bloom);
        }
      }
      for (let i = 0; i < 2; i++) {
        const ripple = new THREE.Mesh(new THREE.RingGeometry(.16, .21, 24),
          new THREE.MeshBasicMaterial({ color: 0xeaffff, transparent: true, opacity: .28, side: THREE.DoubleSide, depthWrite: false }));
        ripple.rotation.x = -Math.PI / 2;
        ripple.position.set(site.x + (i ? 1.1 : -1.2), y + .035, site.z + (i ? -.5 : .7));
        ripple.name = 'woodland-pond-ripple'; this.ripples.push(ripple); this._add(ripple);
      }
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const sx = site.x + Math.cos(a) * site.rx * .92, sz = site.z + Math.sin(a) * site.rz * .92;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(.035, .055, 1.05, 6),
          new THREE.MeshStandardMaterial({ color: 0x658d55, roughness: 1 }));
        stem.position.set(sx, this.terrain.height(sx, sz) + .48, sz);
        stem.rotation.z = Math.cos(a) * .16; stem.rotation.x = Math.sin(a) * .16; this._add(stem);
        const head = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, .32, 8),
          new THREE.MeshStandardMaterial({ color: 0x79583b, roughness: 1 }));
        head.position.copy(stem.position); head.position.y += .58; head.rotation.z = stem.rotation.z; this._add(head);
      }
    });
  }

  _buildForestFloor() {
    const leafGeo = new THREE.SphereGeometry(1, 7, 5);
    const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), 180);
    const dummy = new THREE.Object3D(), color = new THREE.Color();
    const palette = [0x8c9b54, 0xb1a46a, 0x6d8c54, 0xc28c68, 0x8b775d];
    for (let i = 0; i < 180; i++) {
      const x = (this.random() - .5) * 145, z = (this.random() - .5) * 145;
      dummy.position.set(x, this.terrain.height(x, z) + .025, z); dummy.rotation.y = this.random() * Math.PI * 2;
      const s = .12 + this.random() * .22; dummy.scale.set(s * 1.8, .025, s); dummy.updateMatrix();
      leaves.setMatrixAt(i, dummy.matrix); leaves.setColorAt(i, color.setHex(palette[i % palette.length]));
    }
    leaves.name = 'woodland-scattered-leaves'; leaves.instanceMatrix.needsUpdate = true;
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true; this._add(leaves);

    const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(.055, .08, .24, 7),
      new THREE.MeshStandardMaterial({ color: 0xe8ddc7, roughness: 1 }), 42);
    const caps = new THREE.InstancedMesh(new THREE.SphereGeometry(.16, 9, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9 }), 42);
    const capColors = [0xc96e65, 0xd8a75f, 0xb7a1d8];
    for (let i = 0; i < 42; i++) {
      const x = (this.random() - .5) * 140, z = (this.random() - .5) * 140, y = this.terrain.height(x, z);
      dummy.position.set(x, y + .12, z); dummy.scale.setScalar(.65 + this.random() * .8); dummy.updateMatrix(); stems.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, y + .3, z); dummy.scale.set(.8 + this.random() * .6, .55, .8 + this.random() * .6); dummy.updateMatrix(); caps.setMatrixAt(i, dummy.matrix);
      caps.setColorAt(i, color.setHex(capColors[i % capColors.length]));
    }
    stems.name = 'woodland-mushroom-stems'; caps.name = 'woodland-mushroom-caps';
    stems.instanceMatrix.needsUpdate = true; caps.instanceMatrix.needsUpdate = true;
    if (caps.instanceColor) caps.instanceColor.needsUpdate = true; this._add(stems); this._add(caps);

    for (let i = 0; i < 16; i++) {
      const x = (this.random() - .5) * 145, z = (this.random() - .5) * 145;
      const log = new THREE.Mesh(new THREE.CylinderGeometry(.22 + this.random() * .16, .28, 1.8 + this.random() * 1.8, 8),
        new THREE.MeshStandardMaterial({ color: i % 3 ? 0x76543b : 0x8d6848, roughness: 1 }));
      log.position.set(x, this.terrain.height(x, z) + .28, z); log.rotation.z = Math.PI / 2 + (this.random() - .5) * .2;
      log.rotation.y = this.random() * Math.PI; log.castShadow = true; this._add(log);
    }
    for (let i = 0; i < 22; i++) {
      const x = (this.random() - .5) * 145, z = (this.random() - .5) * 145, fern = new THREE.Group();
      fern.name = 'woodland-fern';
      for (let j = 0; j < 7; j++) {
        const frond = new THREE.Mesh(new THREE.ConeGeometry(.12, .95 + this.random() * .45, 5),
          new THREE.MeshStandardMaterial({ color: j % 2 ? 0x56834c : 0x79a45f, roughness: 1 }));
        const a = j * Math.PI * 2 / 7; frond.position.set(Math.cos(a) * .35, .42, Math.sin(a) * .35);
        frond.rotation.z = -Math.cos(a) * .65; frond.rotation.x = Math.sin(a) * .65; frond.castShadow = true; fern.add(frond);
      }
      fern.position.set(x, this.terrain.height(x, z), z); this._add(fern);
    }
  }

  _buildCabin() {
    // Cozy Bear Home cottage matching LivingRoom's palette, window layout,
    // hearth/chimney, pink rug, hardwood floor, and timber framing.
    const cabin = new THREE.Group(); cabin.name = 'bear-friend-forest-cabin';
    const plaster = new THREE.MeshStandardMaterial({ color: 0xf8e5ea, roughness: .94 });
    const wainscot = new THREE.MeshStandardMaterial({ color: 0xd9b289, roughness: .9 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x8b5e42, roughness: .94 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xc99c72, roughness: .88 });
    const cream = new THREE.MeshStandardMaterial({ color: 0xfff6f2, roughness: .88 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x995b5b, roughness: .92 });
    const stone = new THREE.MeshStandardMaterial({ color: 0x978e82, roughness: .98, flatShading: true });
    const curtainMat = new THREE.MeshStandardMaterial({ color: 0xf6b8cf, roughness: .92 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0xdcf4ff, roughness: .12, metalness: .1, transparent: true, opacity: .34 });
    const bx = -42, bz = 42, ground = this.terrain.height(bx, bz);
    const addBox = (w, h, d, material, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.castShadow = mesh.receiveShadow = true; cabin.add(mesh); return mesh;
    };

    // Stone plinth foundation + warm hardwood interior floor + matching pink oval rug
    addBox(11.2, .65, 10.8, stone, 0, .05, 0);
    addBox(9.6, .18, 9.2, new THREE.MeshStandardMaterial({ color: 0xe6c199, roughness: .88 }), 0, .35, 0);
    const rug = new THREE.Mesh(new THREE.CircleGeometry(1, 32), new THREE.MeshStandardMaterial({ color: 0xefb4c8, roughness: .95 }));
    rug.rotation.x = -Math.PI / 2; rug.scale.set(2.9, 2.1, 1); rug.position.set(0, .46, .2); cabin.add(rug);

    // Interior warm glow details visible through the open door & glass windows
    addBox(3.4, 1.3, 1.3, new THREE.MeshStandardMaterial({ color: 0xf7c6d4, roughness: .95 }), 2.2, 1.05, 1.6); // cushions
    const lampShade = new THREE.Mesh(new THREE.CylinderGeometry(.35, .58, .65, 14),
      new THREE.MeshStandardMaterial({ color: 0xffeec4, emissive: 0xffe3a8, emissiveIntensity: .65 }));
    lampShade.position.set(3.5, 3.1, -3.2); cabin.add(lampShade);
    // Stone fireplace hearth on the back-right matching the exterior chimney
    addBox(1.8, 3.6, 1.1, stone, 3.25, 2.1, -4.05);
    addBox(.95, 1.05, .55, new THREE.MeshBasicMaterial({ color: 0xff9b42 }), 3.25, 1.05, -3.6);

    // Back wall (-z) with a large central picture window
    addBox(3.6, 5.6, .48, plaster, -3.3, 3.1, -4.7);
    addBox(3.6, 5.6, .48, plaster, 3.3, 3.1, -4.7);
    addBox(3.0, 2.0, .48, plaster, 0, 1.3, -4.7);
    addBox(3.0, 1.4, .48, plaster, 0, 5.2, -4.7);
    addBox(10.2, 1.35, .52, wainscot, 0, 1.0, -4.72);

    // Front wall (+z) with central doorway & twin flanking windows
    addBox(1.8, 5.6, .48, plaster, -4.2, 3.1, 4.7);
    addBox(1.8, 5.6, .48, plaster, 4.2, 3.1, 4.7);
    addBox(1.2, 5.6, .48, plaster, -1.65, 3.1, 4.7);
    addBox(1.2, 5.6, .48, plaster, 1.65, 3.1, 4.7);
    addBox(1.65, 2.2, .48, plaster, -3.05, 1.4, 4.7);
    addBox(1.65, 2.2, .48, plaster, 3.05, 1.4, 4.7);
    addBox(1.65, 1.3, .48, plaster, -3.05, 5.25, 4.7);
    addBox(1.65, 1.3, .48, plaster, 3.05, 5.25, 4.7);
    addBox(3.6, 1.1, .48, plaster, 0, 5.35, 4.7);

    // Side walls (-x, +x) each with a central cottage window
    for (const sx of [-4.7, 4.7]) {
      addBox(.48, 5.6, 3.3, plaster, sx, 3.1, -3.15);
      addBox(.48, 5.6, 3.3, plaster, sx, 3.1, 3.15);
      addBox(.48, 2.2, 3.0, plaster, sx, 1.4, 0);
      addBox(.48, 1.3, 3.0, plaster, sx, 5.25, 0);
    }

    // Half-timber corner posts & cross beams for warm cottage cohesion
    for (const sx of [-4.85, 4.85]) for (const sz of [-4.85, 4.85]) addBox(.38, 5.7, .38, wood, sx, 3.1, sz);
    addBox(10.3, .28, .3, wood, 0, 5.85, 4.82); addBox(10.3, .28, .3, wood, 0, 5.85, -4.82);

    // Pitched dusty-rose cottage shingle roof, gables, eaves & stone/brick chimney
    addBox(6.4, .42, 12.2, roofMat, -2.75, 7.28, 0, 0, 0, .58);
    addBox(6.4, .42, 12.2, roofMat, 2.75, 7.28, 0, 0, 0, -.58);
    addBox(.4, .35, 12.3, wood, 0, 8.85, 0);
    addBox(1.2, 2.8, 1.2, stone, 3.25, 7.6, -2.8);
    addBox(1.4, .25, 1.4, trim, 3.25, 9.05, -2.8);

    // Door frame, porch overhang & steps
    addBox(.2, 4.6, .35, trim, -1.78, 2.6, 4.92);
    addBox(.2, 4.6, .35, trim, 1.78, 2.6, 4.92);
    addBox(4.3, .25, 2.1, roofMat, 0, 5.5, 5.75, .25, 0, 0);
    addBox(4.0, .26, 1.8, trim, 0, .32, 5.75);
    addBox(3.6, .18, .9, trim, 0, .14, 6.85);

    // Front twin windows + back picture window + side windows with curtains & glass
    const addWindow = (x, y, z, w, h, ry = 0) => {
      const wg = new THREE.Group(); wg.position.set(x, y, z); wg.rotation.y = ry;
      const box = (bw, bh, bd, mat, px, py, pz) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
        m.position.set(px, py, pz); m.castShadow = true; wg.add(m);
      };
      box(w + .26, .16, .26, cream, 0, -h / 2 - .05, .04);
      box(w + .22, .14, .18, cream, 0, h / 2 + .05, .04);
      box(.14, h, .18, cream, -w / 2 - .05, 0, .04);
      box(.14, h, .18, cream, w / 2 + .05, 0, .04);
      box(.08, h, .08, cream, 0, 0, .04);
      box(w, .08, .08, cream, 0, 0, .04);
      box(w, h, .04, glassMat, 0, 0, 0);
      box(.28, h * .95, .08, curtainMat, -w / 2 + .16, 0, -.08);
      box(.28, h * .95, .08, curtainMat, w / 2 - .16, 0, -.08);
      cabin.add(wg);
    };
    [-3.05, 3.05].forEach((wx) => addWindow(wx, 3.5, 4.78, 1.55, 1.9, 0));
    addWindow(0, 3.4, -4.78, 2.8, 2.1, Math.PI);
    addWindow(-4.78, 3.5, 0, 2.2, 1.9, -Math.PI / 2);
    addWindow(4.78, 3.5, 0, 2.2, 1.9, Math.PI / 2);

    const light = new THREE.PointLight(0xffcf82, 1.35, 15); light.position.set(0, 3.3, 3.5); cabin.add(light);
    const porchLight = new THREE.PointLight(0xffcf82, .95, 10); porchLight.position.set(0, 4.6, 5.7); cabin.add(porchLight);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe099 }));
    glow.position.set(0, 4.65, 5.5); cabin.add(glow);
    cabin.position.set(bx, ground, bz); this._add(cabin); this.cabin = cabin;
    this.colliders.push({ x: bx - 5.3, z: bz, r: 1.2 }, { x: bx + 5.3, z: bz, r: 1.2 },
      { x: bx, z: bz - 5.3, r: 1.2 }, { x: bx, z: bz + 5.3, r: 1.2 });
  }

  _buildButterflies() {
    const bodyGeometry = new THREE.SphereGeometry(.032, 8, 6);
    const foreWingGeo = new THREE.SphereGeometry(.125, 8, 6);
    const hindWingGeo = new THREE.SphereGeometry(.092, 8, 6);
    const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0x3b3132, roughness: .9 });
    const wingPalette = [
      [0xf59d42, 0xffd082], // Monarch amber
      [0x72c8f2, 0xb8e8ff], // Blue Morpho
      [0xff9dc4, 0xffd6e6], // Blossom pink
      [0xffe875, 0xfff5b8], // Brimstone yellow
    ];
    const wingMaterials = wingPalette.map(([a, b]) => [
      new THREE.MeshBasicMaterial({ color: a, side: THREE.DoubleSide, transparent: true, opacity: .94 }),
      new THREE.MeshBasicMaterial({ color: b, side: THREE.DoubleSide, transparent: true, opacity: .92 }),
    ]);

    for (let i = 0; i < 9; i++) {
      const group = new THREE.Group();
      group.name = 'meadow-butterfly';
      const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
      body.scale.set(.65, .65, 2.4);
      const [upperMat, lowerMat] = wingMaterials[i % wingMaterials.length];
      const leftPivot = new THREE.Group();
      const rightPivot = new THREE.Group();
      const lf = new THREE.Mesh(foreWingGeo, upperMat);
      lf.position.set(-.095, .02, .035); lf.scale.set(1.08, .12, .85);
      const lh = new THREE.Mesh(hindWingGeo, lowerMat);
      lh.position.set(-.075, .015, -.055); lh.scale.set(.9, .12, .82);
      leftPivot.add(lf, lh);

      const rf = new THREE.Mesh(foreWingGeo, upperMat);
      rf.position.set(.095, .02, .035); rf.scale.set(1.08, .12, .85);
      const rh = new THREE.Mesh(hindWingGeo, lowerMat);
      rh.position.set(.075, .015, -.055); rh.scale.set(.9, .12, .82);
      rightPivot.add(rf, rh);

      group.add(body, leftPivot, rightPivot);
      const x = (this.random() - .5) * 62;
      const z = (this.random() - .5) * 62;
      const y = this.terrain.height(x, z) + 1.05 + this.random() * 1.4;
      group.position.set(x, y, z);
      group.userData.baseY = y;
      group.userData.phase = this.random() * Math.PI * 2;
      group.userData.baseX = x;
      group.userData.baseZ = z;
      group.userData.leftWing = leftPivot;
      group.userData.rightWing = rightPivot;
      this.butterflies.push(group);
      this._add(group);
    }
  }

  update(dt, time) {
    this.ripples.forEach((ring, i) => {
      const phase = (time * .14 + i / this.ripples.length) % 1;
      const scale = .8 + phase * 3.2;
      ring.scale.set(scale, scale, scale);
      ring.material.opacity = .22 * (1 - phase);
    });
    this.glints.forEach((glint, i) => {
      glint.material.opacity = .09 + .07 * (.5 + .5 * Math.sin(time * 1.3 + i));
      glint.position.x += Math.sin(time * .4 + i) * dt * .025;
    });
    this.butterflies.forEach((group) => {
      const phase = group.userData.phase;
      group.position.x = group.userData.baseX + Math.sin(time * .45 + phase) * .65;
      group.position.z = group.userData.baseZ + Math.cos(time * .38 + phase) * .5;
      group.position.y = group.userData.baseY + Math.sin(time * 1.6 + phase) * .22;
      group.rotation.y = Math.sin(time * .35 + phase) * .6;
      const flap = Math.sin(time * 18 + phase) * .72;
      group.userData.leftWing.rotation.z = flap;
      group.userData.rightWing.rotation.z = -flap;
    });
  }
}
