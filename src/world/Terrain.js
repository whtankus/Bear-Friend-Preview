import * as THREE from 'three';

// Shared river centerline anchors and pond sites so Terrain, MeadowLife,
// MeadowDetails, and WorldExtras align to the exact same water geography.
export const RIVER_ANCHORS = [[-138, -46], [-112, -40], [-88, -35], [-64, -27], [-42, -31], [-19, -21], [4, -24], [27, -14], [51, -18], [76, -7], [96, 1], [118, 7], [142, 14]];
export const MAIN_POND = { x: 24, z: -18, r: 9.5 };
export const SMALL_PONDS = [{ x: -39, z: 12, rx: 5.2, rz: 3.8 }, { x: 57, z: 39, rx: 4.1, rz: 3.1 }];

export function buildRiverPath() {
  const catmull = (p0, p1, p2, p3, t) => .5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
  const path = [];
  for (let i = 0; i < RIVER_ANCHORS.length - 1; i++) {
    const p0 = RIVER_ANCHORS[Math.max(0, i - 1)];
    const p1 = RIVER_ANCHORS[i];
    const p2 = RIVER_ANCHORS[i + 1];
    const p3 = RIVER_ANCHORS[Math.min(RIVER_ANCHORS.length - 1, i + 2)];
    for (let j = 0; j < 8; j++) {
      const t = j / 8;
      path.push([catmull(p0[0], p1[0], p2[0], p3[0], t), catmull(p0[1], p1[1], p2[1], p3[1], t)]);
    }
  }
  path.push(RIVER_ANCHORS[RIVER_ANCHORS.length - 1]);
  return path;
}

const RIVER_PATH = buildRiverPath();
const riverWidthAtIndex = (i) => 2.15 + Math.sin(i * .19) * .22 + Math.sin(i * .071) * .2;
const smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Ground mesh and the height function used by everything that stands on it.
// `mode` ('garden' | 'room') lives here because height() is flat (0) indoors.
export class Terrain {
  constructor(scene) {
    this.mode = 'garden';
    // Walkable raised surfaces (bridge, dock, stepping stones): { fn(x,z)->y|null, kind }.
    // They are registered after the world is built so height() includes them at runtime.
    this.platforms = [];

    const geo = new THREE.PlaneGeometry(340, 340, 200, 200);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const shoreColor = new THREE.Color();
    const woodsColor = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), h = this.height(x, z);
      pos.setY(i, h);

      // Base meadow palette with deeper, atmospheric fantasy grass mottling.
      const hue = .28 + .028 * Math.sin(x * .26) * Math.cos(z * .24);
      const sat = .42 + .06 * Math.sin(x * .15 - z * .18);
      const light = .41 + h * .016 + .035 * Math.sin(x * .75 + z * .65);
      c.setHSL(hue, sat, Math.max(.22, Math.min(.60, light)));

      // Whispering Woods & outer deep-forest mossy floor (north woods or outer glades).
      const woodsT = Math.max(smoothstep(-20, -48, z), smoothstep(78, 118, Math.hypot(x, z)) * .85);
      if (woodsT > 0) {
        woodsColor.setHSL(.315 + .02 * Math.sin(x * .3), .38, .27 + .032 * Math.cos(x * .4 + z * .4));
        c.lerp(woodsColor, woodsT * .64);
      }

      // River & pond sandy/pebbly shoreline and wet silt beds.
      const rd = this._riverDist(x, z);
      const riverBankT = 1 - smoothstep(1.6, 5.2, rd.dist);
      const riverBedT = 1 - smoothstep(.8, 2.5, rd.dist);
      const pondDist = Math.hypot(x - MAIN_POND.x, z - MAIN_POND.z);
      const mainPondBankT = 1 - smoothstep(7.2, 11.4, pondDist);
      const mainPondBedT = 1 - smoothstep(4.5, 8.6, pondDist);
      let smallPondBankT = 0, smallPondBedT = 0;
      for (const sp of SMALL_PONDS) {
        const d = Math.hypot((x - sp.x) / sp.rx, (z - sp.z) / sp.rz);
        smallPondBankT = Math.max(smallPondBankT, 1 - smoothstep(.78, 1.32, d));
        smallPondBedT = Math.max(smallPondBedT, 1 - smoothstep(.45, .95, d));
      }
      const bankT = Math.max(riverBankT, mainPondBankT, smallPondBankT);
      const bedT = Math.max(riverBedT, mainPondBedT, smallPondBedT);
      if (bankT > 0) {
        shoreColor.setHSL(.12, .28, .56);
        c.lerp(shoreColor, bankT * .68);
      }
      if (bedT > 0) {
        shoreColor.setHSL(.16, .20, .34);
        c.lerp(shoreColor, bedT * .72);
      }

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    this.mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .96 }));
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);
  }

  _riverDist(x, z) {
    let best = Infinity, bi = 0;
    for (let i = 0; i < RIVER_PATH.length - 1; i++) {
      const ax = RIVER_PATH[i][0], az = RIVER_PATH[i][1];
      const dx = RIVER_PATH[i + 1][0] - ax, dz = RIVER_PATH[i + 1][1] - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
      if (d < best) { best = d; bi = t > .5 ? i + 1 : i; }
    }
    return { dist: best, width: riverWidthAtIndex(bi) };
  }

  // Terrain height at (x, z). Includes pond basins, river valley channel, and outer ridge.
  height(x, z) {
    if (this.mode === 'room') return 0;
    let h = this.baseHeight(x, z);
    for (const p of this.platforms) {
      const y = p.fn(x, z);
      if (y !== null && y > h) h = y;
    }
    return h;
  }

  // Which walkable surface ('wood' | 'stone') the player stands on, or null for open ground.
  platformAt(x, z) {
    if (this.mode === 'room') return null;
    const base = this.baseHeight(x, z);
    let best = base + .08, kind = null;
    for (const p of this.platforms) {
      const y = p.fn(x, z);
      if (y !== null && y > best) { best = y; kind = p.kind; }
    }
    return kind;
  }

  // Natural ground only (no bridge/dock): used to tell wading from walking on a deck.
  baseHeight(x, z) {
    const k = Math.min(1, Math.hypot(x, z) / 18);
    // Gently level clearings around Bear Home (-42, 42), Campfire (-18, 4), and outer landmarks so builds sit flush.
    const homeFlat = smoothstep(5, 16, Math.hypot(x + 42, z - 42));
    const campFlat = smoothstep(3.5, 10, Math.hypot(x + 18, z - 4));
    const gladeFlat = smoothstep(5, 14, Math.hypot(x + 92, z + 88));
    const shrineFlat = smoothstep(5, 14, Math.hypot(x - 96, z + 86));
    const hollowFlat = smoothstep(5, 14, Math.hypot(x + 108, z - 62));
    const hills = (Math.sin(x * .045) * Math.cos(z * .05) * 2.2 + Math.sin(x * .12 + z * .1) * .5) * k;
    const homeBase = (Math.sin(-42 * .045) * Math.cos(42 * .05) * 2.2 + Math.sin(-42 * .12 + 42 * .1) * .5);
    let h = hills * homeFlat + homeBase * (1 - homeFlat);
    h = h * (.35 + .65 * campFlat) * (.45 + .55 * gladeFlat) * (.45 + .55 * shrineFlat) * (.45 + .55 * hollowFlat);

    // Lavender Lookout gentle scenic hill in the southeast (102, 72)
    const lookoutDist = Math.hypot(x - 102, z - 72);
    if (lookoutDist < 24) {
      h += (1 - smoothstep(6, 24, lookoutDist)) * 2.6;
    }

    // Main pond basin near (24, -18) smoothly merged with the winding river channel
    // so the river opens naturally into the pond without double-carving a pit.
    const pondCarve = 2.55 * Math.exp(-((x - MAIN_POND.x) * (x - MAIN_POND.x) + (z - MAIN_POND.z) * (z - MAIN_POND.z)) / 74);
    const rd = this._riverDist(x, z);
    const riverCarve = 1.08 * Math.exp(-(rd.dist * rd.dist) / (rd.width * rd.width * 2.1));
    h -= Math.max(pondCarve, riverCarve);

    // Two woodland pond basins.
    for (const sp of SMALL_PONDS) {
      const nx = (x - sp.x) / sp.rx, nz = (z - sp.z) / sp.rz;
      const d2 = nx * nx + nz * nz;
      if (d2 < 4.5) h -= 1.25 * Math.exp(-d2 * 1.15);
    }

    // Soft rolling hills framing the outer valley edge beyond playable bounds.
    const edge = Math.max(Math.abs(x), Math.abs(z));
    if (edge > 140) {
      const ridge = smoothstep(140, 170, edge);
      h += ridge * (6.4 + 2.1 * Math.sin(x * .07) * Math.cos(z * .06));
    }
    return h;
  }

  get boundX() { return this.mode === 'room' ? 13 : 148; }
  get boundZ() { return this.mode === 'room' ? 10 : 148; }
}
