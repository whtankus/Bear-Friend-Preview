import * as THREE from 'three';

// Shared river centerline anchors and pond sites so Terrain, MeadowLife,
// MeadowDetails, and WorldExtras align to the exact same water geography.
export const RIVER_ANCHORS = [[-88, -35], [-64, -27], [-42, -31], [-19, -21], [4, -24], [24, -18], [51, -18], [76, -7], [96, 1]];
export const MAIN_POND = { x: 24, z: -18, r: 14.5 };
export const SMALL_PONDS = [{ x: -39, z: 12, rx: 5.4, rz: 4.0 }, { x: 57, z: 39, rx: 4.3, rz: 3.3 }];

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

    const geo = new THREE.PlaneGeometry(240, 240, 128, 128);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const shoreColor = new THREE.Color();
    const woodsColor = new THREE.Color();
    const stoneColor = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), h = this.baseHeight(x, z);
      pos.setY(i, h);

      // Base sunlit meadow palette with natural earthy grass mottling.
      const hue = .275 + .028 * Math.sin(x * .22) * Math.cos(z * .21);
      const sat = .41 + .06 * Math.sin(x * .13 - z * .16);
      const light = .46 + h * .016 + .038 * Math.sin(x * .65 + z * .55);
      c.setHSL(hue, sat, Math.max(.26, Math.min(.66, light)));

      // Whispering Woods mossy forest floor (north side z < -24).
      const woodsT = smoothstep(-20, -46, z);
      if (woodsT > 0) {
        woodsColor.setHSL(.305 + .02 * Math.sin(x * .28), .37, .34 + .035 * Math.cos(x * .38 + z * .38));
        c.lerp(woodsColor, woodsT * .6);
      }

      // Mountain Viewpoint rocky alpine meadow tint on higher slopes.
      const mtnT = smoothstep(2.6, 5.4, h) * smoothstep(35, 65, Math.hypot(x - 66, z + 58) < 35 ? 65 : 0);
      if (mtnT > 0) {
        stoneColor.setHSL(.10, .12, .52 + .04 * Math.sin(x * .5 + z * .5));
        c.lerp(stoneColor, mtnT * .55);
      }

      // River & woodland pond sandy/pebbly shoreline and wet silt beds.
      const rd = this._riverDist(x, z);
      const riverBankT = 1 - smoothstep(1.8, 5.6, rd.dist);
      const riverBedT = 1 - smoothstep(.9, 2.7, rd.dist);
      let smallPondBankT = 0, smallPondBedT = 0;
      for (const sp of SMALL_PONDS) {
        const d = Math.hypot((x - sp.x) / sp.rx, (z - sp.z) / sp.rz);
        smallPondBankT = Math.max(smallPondBankT, 1 - smoothstep(.78, 1.35, d));
        smallPondBedT = Math.max(smallPondBedT, 1 - smoothstep(.45, .95, d));
      }
      const bankT = Math.max(riverBankT, smallPondBankT);
      const bedT = Math.max(riverBedT, smallPondBedT);
      if (bankT > 0) {
        shoreColor.setHSL(.115, .29, .55);
        c.lerp(shoreColor, bankT * .68);
      }
      if (bedT > 0) {
        shoreColor.setHSL(.155, .22, .32);
        c.lerp(shoreColor, bedT * .74);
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
    if (z > 16 || z < -52) return { dist: 60, width: 2.2 };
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
    // Gently level clearings around Bear Home (-42, 42), Campfire (-18, 4), Flower Garden (42, 24), and Tea Cabin (16, -54).
    const homeFlat = smoothstep(5, 16, Math.hypot(x + 42, z - 42));
    const campFlat = smoothstep(4.5, 11.5, Math.hypot(x + 18, z - 4));
    const gardenFlat = smoothstep(5, 14, Math.hypot(x - 42, z - 24));
    const cabinFlat = smoothstep(5, 14, Math.hypot(x - 16, z + 54));
    const hills = (Math.sin(x * .045) * Math.cos(z * .05) * 2.2 + Math.sin(x * .12 + z * .1) * .5) * k;
    const homeBase = (Math.sin(-42 * .045) * Math.cos(42 * .05) * 2.2 + Math.sin(-42 * .12 + 42 * .1) * .5);
    let h = hills * homeFlat + homeBase * (1 - homeFlat);
    h = h * (.35 + .65 * campFlat);
    h = h * (.45 + .55 * gardenFlat);
    h = h * (.42 + .58 * cabinFlat);

    // Scenic Mountain Viewpoint hill in the northeast (64, -56) with a flat summit terrace.
    const mtnD = Math.hypot(x - 64, z + 56);
    if (mtnD < 32) {
      h += (1 - smoothstep(7.5, 32, mtnD)) * 3.8;
    }

    // Continuous winding river channel carved naturally across the valley.
    const rd = this._riverDist(x, z);
    const riverCarve = 1.18 * Math.exp(-(rd.dist * rd.dist) / (rd.width * rd.width * 2.3));
    h -= riverCarve;

    // Two woodland pond basins.
    for (const sp of SMALL_PONDS) {
      const nx = (x - sp.x) / sp.rx, nz = (z - sp.z) / sp.rz;
      const d2 = nx * nx + nz * nz;
      if (d2 < 4.5) h -= 1.25 * Math.exp(-d2 * 1.15);
    }

    // Soft rolling hills framing the outer valley edge beyond playable bounds.
    const edge = Math.max(Math.abs(x), Math.abs(z));
    if (edge > 94) {
      const ridge = smoothstep(94, 120, edge);
      h += ridge * (5.2 + 1.8 * Math.sin(x * .08) * Math.cos(z * .07));
    }
    return h;
  }

  get boundX() { return this.mode === 'room' ? 13 : 100; }
  get boundZ() { return this.mode === 'room' ? 10 : 100; }
}
