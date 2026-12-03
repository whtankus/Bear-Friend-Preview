import * as THREE from 'three';
import { RIVER_ANCHORS } from './Terrain.js';

// Ambient meadow life: a winding river, pond inlet, timber bridge, woodland animals,
// frogs, soaring swallows, dragonflies, bees, and moths.
export class MeadowLife {
  constructor(scene, terrain) {
    this.scene = scene; this.terrain = terrain; this.objects = [];
    this.animals = []; this.insects = []; this.frogs = []; this.birds = []; this.seed = 0x1a2b3c4d;
    this._river(); this._animals(); this._insects(); this._biospaceCritters();
  }
  random() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  add(object) { this.scene.add(object); this.objects.push(object); return object; }
  _river() {
    const anchors = RIVER_ANCHORS;
    const catmull = (p0,p1,p2,p3,t) => .5 * (2*p1 + (-p0+p2)*t + (2*p0-5*p1+4*p2-p3)*t*t + (-p0+3*p1-3*p2+p3)*t*t*t);
    const path = [];
    for (let i=0;i<anchors.length-1;i++) {
      const p0=anchors[Math.max(0,i-1)],p1=anchors[i],p2=anchors[i+1],p3=anchors[Math.min(anchors.length-1,i+2)];
      for(let j=0;j<8;j++){const t=j/8;path.push([catmull(p0[0],p1[0],p2[0],p3[0],t),catmull(p0[1],p1[1],p2[1],p3[1],t)]);}
    }
    path.push(anchors[anchors.length-1]);
    const widthAt = (i) => 2.15+Math.sin(i*.19)*.22+Math.sin(i*.071)*.2;
    this.riverPath = path; this.riverWidthAt = widthAt;

    // Smooth centerline water elevation inside the carved river bed, blending
    // seamlessly to the exact pond water elevation where the river meets the pond.
    const pondWaterY = this.terrain.height(24, -18) + 1.4;
    const rawY = path.map((p) => this.terrain.height(p[0], p[1]) + .62);
    const smoothedY = rawY.map((_, i) => {
      let sum = 0, cnt = 0;
      for (let k = -2; k <= 2; k++) {
        const j = Math.max(0, Math.min(rawY.length - 1, i + k));
        sum += rawY[j]; cnt++;
      }
      return sum / cnt;
    });
    const waterY = smoothedY.map((ry, i) => {
      const dp = Math.hypot(path[i][0] - 24, path[i][1] + 18);
      if (dp >= 15) return ry;
      const t = Math.max(0, Math.min(1, (15 - dp) / 6));
      const s = t * t * (3 - 2 * t);
      return ry * (1 - s) + pondWaterY * s;
    });
    this.riverWaterY = waterY;

    const vertices=[],uvs=[],indices=[],shoreVertices=[],shoreIndices=[],foamVertices=[],foamUvs=[],foamIndices=[];
    let run = 0;
    for(let i=0;i<path.length;i++){
      const p=path[i],a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)];
      const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz)||1,nx=-dz/len,nz=dx/len;
      if(i>0) run += Math.hypot(p[0]-path[i-1][0],p[1]-path[i-1][1]);
      // Widen the river gently where it opens into the pond lagoon
      const dp = Math.hypot(p[0] - 24, p[1] + 18);
      const lagoonT = dp < 13 ? Math.max(0, Math.min(1, (13 - dp) / 4.5)) : 0;
      const width = widthAt(i) + lagoonT * 1.4;
      // Tuck the river ribbon just beneath the pond surface inside the pond disk
      // so the two translucent water meshes meet seamlessly with zero double-alpha seam.
      const submerge = dp < 9.0 ? Math.max(0, Math.min(1, (9.0 - dp) / 2.2)) * .06 : 0;
      const y = waterY[i] - submerge;
      for(const side of [-1,1]) {
        const x=p[0]+nx*width*side,z=p[1]+nz*width*side;
        vertices.push(x,y,z); uvs.push(side<0?0:1, run/4);
        const fx=p[0]+nx*(width*.92)*side,fz=p[1]+nz*(width*.92)*side;
        foamVertices.push(fx,y+.015,fz); foamUvs.push(side<0?0:1, run/3);
      }
      // Left and right natural bank strips (skip inside the open pond so no bank cuts across the pond)
      for (const side of [-1, 1]) {
        const ix0 = p[0] + nx * (width * .88) * side, iz0 = p[1] + nz * (width * .88) * side;
        const ox0 = p[0] + nx * (width + 1.45) * side, oz0 = p[1] + nz * (width + 1.45) * side;
        const inPond = Math.hypot(ix0 - 24, iz0 + 18) < 9.2;
        shoreVertices.push(ix0, inPond ? pondWaterY - .8 : y - .12, iz0, ox0, inPond ? pondWaterY - .8 : this.terrain.height(ox0, oz0) + .05, oz0);
      }
      if(i<path.length-1){
        const q=i*2;
        indices.push(q,q+1,q+2,q+1,q+3,q+2);
        foamIndices.push(q,q+1,q+2,q+1,q+3,q+2);
        const sq = i * 4;
        const skipL = Math.hypot(path[i][0] - 24, path[i][1] + 18) < 8.6 || Math.hypot(path[i+1][0] - 24, path[i+1][1] + 18) < 8.6;
        if (!skipL) {
          shoreIndices.push(sq, sq + 1, sq + 4, sq + 1, sq + 5, sq + 4);
          shoreIndices.push(sq + 2, sq + 6, sq + 3, sq + 3, sq + 6, sq + 7);
        }
      }
    }
    // Flowing water: streaky aqua + foam texture whose offset slides along the river every frame.
    let flowMap = null, foamMap = null;
    if (typeof document !== 'undefined') {
      const c=document.createElement('canvas');c.width=128;c.height=256;
      const x=c.getContext('2d');x.fillStyle='#bfe8f5';x.fillRect(0,0,128,256);
      for(let i=0;i<84;i++){
        const px=this.random()*128,py=this.random()*256,l=14+this.random()*36;
        x.strokeStyle=i%3?'rgba(110,190,220,.45)':'rgba(255,255,255,.88)';x.lineWidth=1+this.random()*2.2;
        x.beginPath();x.moveTo(px,py);x.quadraticCurveTo(px+(this.random()-.5)*7,py+l*.5,px+(this.random()-.5)*4,py+l);x.stroke();
      }
      flowMap=new THREE.CanvasTexture(c);flowMap.wrapS=flowMap.wrapT=THREE.RepeatWrapping;

      const fc=document.createElement('canvas');fc.width=64;fc.height=128;
      const fx=fc.getContext('2d');fx.clearRect(0,0,64,128);
      for(let i=0;i<24;i++){
        const edge = i % 2 ? 4 + this.random() * 6 : 54 + this.random() * 6;
        const py = this.random() * 128;
        fx.strokeStyle='rgba(255,255,255,.55)';fx.lineWidth=1.5;
        fx.beginPath();fx.moveTo(edge,py);fx.lineTo(edge+(this.random()-.5)*3,py+10+this.random()*14);fx.stroke();
      }
      foamMap=new THREE.CanvasTexture(fc);foamMap.wrapS=foamMap.wrapT=THREE.RepeatWrapping;
    }
    this.flowTexture = flowMap;
    this.foamTexture = foamMap;
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(vertices),3));
    geo.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(uvs),2));geo.setIndex(indices);geo.computeVertexNormals();
    const river=this.add(new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:0x5ba8c4,map:flowMap,transparent:true,opacity:.84,roughness:.12,metalness:.12,side:THREE.DoubleSide})));
    river.name='meadow-river';river.receiveShadow=true;

    const foamGeo=new THREE.BufferGeometry();foamGeo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(foamVertices),3));
    foamGeo.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(foamUvs),2));foamGeo.setIndex(foamIndices);foamGeo.computeVertexNormals();
    const foam=this.add(new THREE.Mesh(foamGeo,new THREE.MeshBasicMaterial({map:foamMap,color:0xf3fcff,transparent:true,opacity:.55,depthWrite:false,side:THREE.DoubleSide})));
    foam.name='meadow-river-foam';

    const bankGeo=new THREE.BufferGeometry();bankGeo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(shoreVertices),3));bankGeo.setIndex(shoreIndices);bankGeo.computeVertexNormals();
    const banks=this.add(new THREE.Mesh(bankGeo,new THREE.MeshStandardMaterial({color:0xa39c76,roughness:.98,side:THREE.DoubleSide})));
    banks.name='meadow-river-natural-banks';banks.receiveShadow=true;

    // A broad, curved inlet starts on the actual river ribbon and fans into the
    // pond. Its first section matches the river width, avoiding the old visible gap.
    const inletStart = this._nearestRiverIndex(27, -14);
    const inletPts = [
      path[inletStart],
      [26.25, -15.15],
      [25.25, -16.35],
      [24.15, -17.35],
    ];
    const inletWidths = [widthAt(inletStart) * .98, 2.45, 2.72, 3.05];
    const iv = [], iu = [], ii = [];
    for (let i = 0; i < inletPts.length; i++) {
      const p = inletPts[i], a = inletPts[Math.max(0, i - 1)], b = inletPts[Math.min(inletPts.length - 1, i + 1)];
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len, w = inletWidths[i];
      const iy = pondWaterY - .018;
      iv.push(p[0] - nx * w, iy, p[1] - nz * w, p[0] + nx * w, iy, p[1] + nz * w);
      iu.push(0, i * .45, 1, i * .45);
      if (i < inletPts.length - 1) { const q = i * 2; ii.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
    const inletGeo = new THREE.BufferGeometry();
    inletGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(iv), 3));
    inletGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(iu), 2));
    inletGeo.setIndex(ii); inletGeo.computeVertexNormals();
    const inlet = this.add(new THREE.Mesh(inletGeo, river.material));
    inlet.name = 'meadow-pond-inlet';

    this.riverGlints=[];
    for(let i=0;i<24;i++){
      const idx = Math.floor(i/(24-1)*(path.length-1));
      const point=path[idx],next=path[Math.min(path.length-1,idx+1)];
      const glint=new THREE.Mesh(new THREE.PlaneGeometry(.95+(i%3)*.4,.06),
        new THREE.MeshBasicMaterial({color:0xf0fcff,transparent:true,opacity:.3,side:THREE.DoubleSide,depthWrite:false}));
      glint.rotation.x=-Math.PI/2;glint.rotation.z=-Math.atan2(next[1]-point[1],next[0]-point[0]);
      glint.position.set(point[0],waterY[idx]+.025,point[1]);
      glint.userData={baseX:point[0],baseZ:point[1],phase:i*.7};
      this.add(glint);this.riverGlints.push(glint);
    }
    this.surfaces = []; this.colliders = [];
    this._bridge(path, widthAt);
    this._steppingStones(path, widthAt);
    this._riverBanksDressing(path, widthAt);
  }
  // Nearest river index to a point, with the distance from that point to the water's edge.
  riverQuery(x, z) {
    const p = this.riverPath; let best = Infinity, bi = 0;
    for (let i = 0; i < p.length - 1; i++) {
      const ax = p[i][0], az = p[i][1], dx = p[i+1][0] - ax, dz = p[i+1][1] - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
      if (d < best) { best = d; bi = t > .5 ? i + 1 : i; }
    }
    return { edge: best - this.riverWidthAt(bi), index: bi };
  }
  inRiver(x, z) { return this.riverQuery(x, z).edge < 0; }
  _nearestRiverIndex(x, z) {
    let best = Infinity, bi = 0;
    this.riverPath.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - z); if (d < best) { best = d; bi = i; } });
    return bi;
  }
  _dirAt(path, i) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    return { dx: dx / len, dz: dz / len };
  }
  // A real, walkable arched timber bridge: planks follow an arch profile, the player's
  // ground height follows it through terrain.platforms, and the rails are solid.
  _bridge(path, widthAt) {
    const idx = this._nearestRiverIndex(3, -23), c = path[idx], d = this._dirAt(path, idx);
    const nx = -d.dz, nz = d.dx;                                // bridge axis crosses the river
    const half = widthAt(idx) + 3.9, base = this.riverWaterY[idx] - .02, hw = 1.7;
    const top = (s) => base + .45 + .95 * (1 - (s / half) * (s / half));
    this.bridgeInfo = { x: c[0], z: c[1], nx, nz, dx: d.dx, dz: d.dz, half, base, top };
    this.surfaces.push({ kind: 'wood', fn: (x, z) => {
      const rx = x - c[0], rz = z - c[1], s = rx * nx + rz * nz, l = rx * d.dx + rz * d.dz;
      if (Math.abs(s) > half || Math.abs(l) > hw + .25) return null;
      return top(s);
    } });
    const bridge = new THREE.Group(); bridge.name = 'river-wooden-bridge';
    bridge.position.set(c[0], 0, c[1]); bridge.rotation.y = Math.atan2(nx, nz);
    const woods = [0x9b704d, 0xa77c56, 0x8d6644].map(color => new THREE.MeshStandardMaterial({ color, roughness: .94 }));
    const dark = new THREE.MeshStandardMaterial({ color: 0x6e4e36, roughness: 1 });
    const plankGeo = new THREE.BoxGeometry(hw * 2, .3, .5), beamGeo = new THREE.BoxGeometry(.24, .26, .7);
    const postGeo = new THREE.BoxGeometry(.13, .95, .13), railGeo = new THREE.BoxGeometry(.11, .11, .8);
    const pierGeo = new THREE.CylinderGeometry(.17, .2, 1, 8);
    const put = (geo, mat, x, y, z, rx = 0, cast = true) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx;
      m.castShadow = cast; m.receiveShadow = true; bridge.add(m); return m;
    };
    const slope = (s) => Math.atan(-1.9 * s / (half * half));
    const steps = Math.ceil(half * 2 / .55);
    for (let i = 0; i < steps; i++) {
      const s = -half + (i + .5) * (half * 2 / steps), t = top(s);
      put(plankGeo, woods[i % 3], 0, t - .15, s, -slope(s));
      for (const side of [-1, 1]) put(beamGeo, dark, side * 1.15, t - .38, s, -slope(s), false);
    }
    // Heavy cross-beams and diagonal braces make the bridge read as a solid
    // hand-built structure rather than a row of floating planks.
    for (let s = -half + .35; s <= half - .25; s += 1.9) {
      put(beamGeo, dark, 0, top(s) - .43, s, 0, true).scale.set(1.45, 1, 1.35);
      for (const side of [-1, 1]) {
        const brace = put(new THREE.BoxGeometry(.13, .13, .95), woods[2],
          side * .92, top(s) - .53, s, side * -.28, true);
        brace.rotation.y = side * .12;
      }
    }
    for (let s = -half + .5; s <= half - .45; s += .95) {
      for (const side of [-1, 1]) {
        put(postGeo, woods[1], side * (hw + .02), top(s) + .47, s);
        this.colliders.push({ x: c[0] + d.dx * side * (hw + .02) + nx * s, z: c[1] + d.dz * side * (hw + .02) + nz * s, r: .1 });
      }
    }
    for (const side of [-1, 1]) {
      for (let s = -half + .5; s < half - .9; s += .95) {
        const mid = s + .475, len = Math.hypot(.95, top(s + .95) - top(s));
        const rail = put(railGeo, woods[2], side * (hw + .02), (top(s) + top(s + .95)) / 2 + .93, mid, -Math.atan2(top(s + .95) - top(s), .95), false);
        rail.scale.z = len / .8;
        // solid rail between posts so the bear cannot slip through at an angle
        this.colliders.push({ x: c[0] + d.dx * side * (hw + .02) + nx * mid, z: c[1] + d.dz * side * (hw + .02) + nz * mid, r: .1 });
      }
    }
    for (const s of [-half * .5, 0, half * .5]) for (const side of [-1, 1]) {
      const bottom = base - 1.1, topY = top(s) - .45, h = topY - bottom;
      const pier = put(pierGeo, dark, side * 1.15, bottom + h / 2, s); pier.scale.y = h;
    }
    this.add(bridge);
    this.bridge = bridge;
    // warm lanterns on the end posts, brightened at night by WorldExtras
    this.lanternMaterial = new THREE.MeshStandardMaterial({ color: 0xffe4a8, emissive: 0xffb84d, emissiveIntensity: .35 });
    for (const end of [-1, 1]) for (const side of [-1, 1]) {
      const s = end * (half - .55), lamp = new THREE.Mesh(new THREE.SphereGeometry(.14, 8, 6), this.lanternMaterial);
      lamp.position.set(side * (hw + .02), top(s) + 1.05, s); bridge.add(lamp);
    }
  }
  _steppingStones(path, widthAt) {
    const idx = this._nearestRiverIndex(-46, -30), c = path[idx], d = this._dirAt(path, idx);
    const nx = -d.dz, nz = d.dx, w = widthAt(idx), waterY = this.riverWaterY[idx];
    const geo = new THREE.CylinderGeometry(1, 1.14, .56, 10);
    const mat = new THREE.MeshStandardMaterial({ color: 0x9c9a8c, roughness: .95, flatShading: true });
    const foamMat = new THREE.MeshBasicMaterial({ color: 0xf4fcff, transparent: true, opacity: .38, side: THREE.DoubleSide, depthWrite: false });
    const n = 6, span = (w + 1.4) * 2;
    this.stones = [];
    for (let i = 0; i < n; i++) {
      const s = -span / 2 + i * span / (n - 1), jitter = Math.sin(i * 2.3) * .55;
      const x = c[0] + nx * s + d.dx * jitter, z = c[1] + nz * s + d.dz * jitter, r = .62 + (i % 2) * .12, y = waterY - .04;
      const m = new THREE.Mesh(geo, mat); m.scale.set(r, 1, r); m.position.set(x, y - .02, z); m.castShadow = m.receiveShadow = true;
      this.add(m); this.stones.push({ x, z, r });
      const collar = new THREE.Mesh(new THREE.RingGeometry(r * 1.04, r * 1.28, 16), foamMat);
      collar.rotation.x = -Math.PI / 2; collar.position.set(x, waterY + .018, z); this.add(collar);
      this.surfaces.push({ kind: 'stone', fn: (px, pz) => (Math.hypot(px - x, pz - z) < r + .1 ? y + .26 : null) });
    }
  }
  _riverBanksDressing(path, widthAt) {
    // reeds with cattail heads, bank rocks and floating lily pads along the river
    const reedCount = 170, dummy = new THREE.Object3D(), color = new THREE.Color();
    const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(.018, .03, 1.2, 5), new THREE.MeshStandardMaterial({ color: 0x6f9b57, roughness: 1 }), reedCount);
    const heads = new THREE.InstancedMesh(new THREE.CylinderGeometry(.055, .055, .3, 7), new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 1 }), reedCount);
    const rocks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), 64);
    const pads = new THREE.InstancedMesh(new THREE.CircleGeometry(.5, 10), new THREE.MeshStandardMaterial({ color: 0x78a96b, roughness: .9, side: THREE.DoubleSide }), 22);
    const bridgeIdx = this._nearestRiverIndex(this.bridgeInfo.x, this.bridgeInfo.z);
    let r = 0, k = 0, p = 0;
    for (let i = 1; i < path.length - 1 && r < reedCount; i++) {
      if (Math.abs(i - bridgeIdx) < 3) continue;
      const dir = this._dirAt(path, i), nx = -dir.dz, nz = dir.dx, w = widthAt(i);
      for (const side of [-1, 1]) {
        if (this.random() < .45) continue;
        for (let j = 0; j < 3 && r < reedCount; j++) {
          const off = w + .25 + this.random() * 1.1, along = (this.random() - .5) * 1.8;
          const x = path[i][0] + nx * off * side + dir.dx * along, z = path[i][1] + nz * off * side + dir.dz * along;
          if (Math.hypot(x - 24, z + 18) < 9.5) continue;
          const g = this.terrain.height(x, z), sc = .75 + this.random() * .7, tilt = (this.random() - .5) * .22;
          dummy.position.set(x, g + .6 * sc, z); dummy.rotation.set(tilt, 0, tilt); dummy.scale.set(1, sc, 1); dummy.updateMatrix(); stems.setMatrixAt(r, dummy.matrix);
          dummy.position.set(x + tilt * .6 * sc, g + 1.22 * sc, z - tilt * .6 * sc); dummy.updateMatrix(); heads.setMatrixAt(r, dummy.matrix);
          r++;
        }
        if (k < 64 && this.random() < .5) {
          const off = w + .1 + this.random() * .7, x = path[i][0] + nx * off * side, z = path[i][1] + nz * off * side;
          if (Math.hypot(x - 24, z + 18) >= 9.4) {
            const sc = .22 + this.random() * .38;
            dummy.position.set(x, this.terrain.height(x, z) + sc * .25, z); dummy.rotation.set(this.random(), this.random() * 6, 0); dummy.scale.set(sc * 1.3, sc * .8, sc); dummy.updateMatrix();
            rocks.setMatrixAt(k, dummy.matrix); rocks.setColorAt(k, color.setHSL(.1, .07 + this.random() * .06, .4 + this.random() * .15)); k++;
          }
        }
      }
      if (p < 22 && i % 3 === 0 && this.random() < .8) {
        const lat = (this.random() - .5) * w * 1.2, x = path[i][0] + nx * lat, z = path[i][1] + nz * lat;
        dummy.position.set(x, this.riverWaterY[i] + .02, z); dummy.rotation.set(-Math.PI / 2, 0, this.random() * 6);
        const sc = .7 + this.random() * .6; dummy.scale.set(sc, sc, 1); dummy.updateMatrix(); pads.setMatrixAt(p++, dummy.matrix);
      }
    }
    dummy.position.set(0, -50, 0); dummy.scale.setScalar(0); dummy.updateMatrix();
    for (let i = r; i < reedCount; i++) { stems.setMatrixAt(i, dummy.matrix); heads.setMatrixAt(i, dummy.matrix); }
    for (let i = k; i < 64; i++) { rocks.setMatrixAt(i, dummy.matrix); rocks.setColorAt(i, color.setHex(0x888888)); }
    for (let i = p; i < 22; i++) pads.setMatrixAt(i, dummy.matrix);
    [[stems, 'river-reed-stems'], [heads, 'river-cattail-heads'], [rocks, 'river-bank-rocks'], [pads, 'river-lily-pads']].forEach(([m, name]) => {
      m.name = name; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.castShadow = name === 'river-bank-rocks'; this.add(m);
    });
  }
  _animal(kind,x,z,color,variant=0) {
    const root=new THREE.Group();root.name='meadow-npc-'+kind;
    const fur=new THREE.MeshStandardMaterial({color,roughness:.94});
    const furLight=new THREE.MeshStandardMaterial({color:kind==='deer'?0xe5bd8c:kind==='fox'?0xe8a06a:0xf7e9c9,roughness:.96});
    const dark=new THREE.MeshStandardMaterial({color:kind==='duck'?0x493b30:0x342720,roughness:.92});
    const eyeMat=new THREE.MeshStandardMaterial({color:0x171411,roughness:.24});
    const shine=new THREE.MeshBasicMaterial({color:0xffffff});
    const noseMat=new THREE.MeshStandardMaterial({color:kind==='duck'?0xd98b36:0x30231d,roughness:.55});
    const bodyRig=new THREE.Group();root.add(bodyRig);
    const sphere=new THREE.SphereGeometry(1,20,14);
    const part=(parent,material,pos,scale,geometry=sphere)=>{
      const mesh=new THREE.Mesh(geometry,material);mesh.position.set(...pos);mesh.scale.set(...scale);
      mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;
    };
    const limb=(parent,material,x,y,z,upper,lower,hoofMaterial=dark)=>{
      const pivot=new THREE.Group();pivot.position.set(x,y,z);parent.add(pivot);
      part(pivot,material,[0,-upper*.48,0],[.105,upper*.62,.115]);
      const knee=new THREE.Group();knee.position.y=-upper*.88;pivot.add(knee);
      part(knee,material,[0,-lower*.42,0],[.075,lower*.58,.085]);
      part(knee,hoofMaterial,[0,-lower*.86,.025],[.095,.075,.12]);
      return {pivot,knee};
    };
    let head,tail,wings=[],ears=[],legs=[],eyes=[];
    if(kind==='deer'){
      part(bodyRig,fur,[0,1.02,-.04],[.48,.5,.82]);
      part(bodyRig,furLight,[0,.83,.39],[.34,.22,.38]);
      const neck=new THREE.Group();neck.position.set(0,1.18,.48);neck.rotation.x=-.34;bodyRig.add(neck);
      part(neck,fur,[0,.38,.04],[.25,.55,.27]);
      head=new THREE.Group();head.position.set(0,.83,.11);neck.add(head);
      part(head,fur,[0,.02,.13],[.29,.3,.32]);
      part(head,furLight,[0,-.12,.39],[.2,.15,.27]);
      part(head,noseMat,[0,-.11,.61],[.085,.065,.08]);
      for(const side of [-1,1]){
        eyes.push(part(head,eyeMat,[side*.235,.09,.29],[.045,.055,.035]));
        part(head,shine,[side*.245,.112,.32],[.014,.016,.012]);
        const ear=part(head,fur,[side*.34,.27,.02],[.12,.075,.24]);ear.rotation.z=side*.42;ears.push(ear);
        part(head,furLight,[side*.35,.28,.04],[.065,.035,.16]).rotation.z=side*.42;
        if(variant!==2){
          const antlerBase=new THREE.Group();antlerBase.position.set(side*.13,.28,-.01);head.add(antlerBase);
          const branch=(a,b,r=.045)=>{
            const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],length=Math.hypot(dx,dy,dz);
            const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r*.65,r,length,7),furLight);
            mesh.position.set((a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5);
            mesh.rotation.z=Math.atan2(dx,dy);mesh.rotation.x=Math.atan2(-dz,Math.hypot(dx,dy));mesh.castShadow=true;antlerBase.add(mesh);
          };
          branch([0,0,0],[side*.06,.38,0],.055);
          branch([side*.04,.2,0],[side*.19,.34,.015],.035);
          branch([side*.05,.28,0],[-side*.1,.4,.015],.03);
        }
      }
      tail=part(bodyRig,fur,[0,1.08,-.86],[.12,.14,.22]);
      for(const side of [-1,1])for(const z of [-.52,.5])legs.push(limb(bodyRig,fur,side*.29,.78,z,.42,.43));
    } else if(kind==='fox'){
      part(bodyRig,fur,[0,.73,-.04],[.42,.39,.78]);
      part(bodyRig,furLight,[0,.52,.35],[.29,.17,.43]);
      const chest=new THREE.Group();chest.position.set(0,.78,.47);chest.rotation.x=-.18;bodyRig.add(chest);
      part(chest,fur,[0,.22,0],[.22,.38,.23]);
      head=new THREE.Group();head.position.set(0,.55,.18);chest.add(head);
      part(head,fur,[0,0,.05],[.3,.27,.31]);
      part(head,furLight,[0,-.13,.34],[.19,.13,.32]);
      part(head,noseMat,[0,-.09,.62],[.07,.06,.08]);
      for(const side of [-1,1]){
        const ear=part(head,fur,[side*.19,.32,.02],[.105,.24,.1],new THREE.ConeGeometry(1,1,9));ears.push(ear);
        part(head,dark,[side*.205,.31,.085],[.05,.14,.035]);
        eyes.push(part(head,eyeMat,[side*.22,.075,.24],[.04,.05,.03]));
        part(head,shine,[side*.23,.092,.265],[.012,.014,.01]);
      }
      tail=new THREE.Group();tail.position.set(0,.8,-.67);bodyRig.add(tail);
      const tailBase=part(tail,fur,[0,.02,-.35],[.22,.22,.52]);tailBase.rotation.x=-.62;
      const tailTip=part(tail,furLight,[0,.19,-.69],[.18,.18,.23]);tailTip.rotation.x=-.62;
      for(const side of [-1,1])for(const z of [-.48,.43])legs.push(limb(bodyRig,fur,side*.25,.51,z,.29,.31));
    } else {
      part(bodyRig,fur,[0,.53,-.02],[.39,.43,.62]);
      part(bodyRig,furLight,[0,.44,.34],[.28,.24,.34]);
      const neck=new THREE.Group();neck.position.set(0,.7,.35);neck.rotation.x=-.22;bodyRig.add(neck);
      part(neck,fur,[0,.21,.02],[.17,.34,.18]);
      head=new THREE.Group();head.position.set(0,.48,.1);neck.add(head);
      part(head,fur,[0,0,.04],[.22,.2,.23]);
      part(head,noseMat,[0,-.045,.28],[.19,.075,.23],new THREE.ConeGeometry(1,1,8));
      for(const side of [-1,1])part(head,dark,[side*.065,-.015,.45],[.018,.012,.012]);
      for(const side of [-1,1]){
        eyes.push(part(head,eyeMat,[side*.17,.075,.17],[.027,.035,.025]));
        part(head,shine,[side*.177,.088,.19],[.009,.01,.008]);
        const wing=part(bodyRig,fur,[side*.34,.61,-.05],[.12,.25,.4]);wing.rotation.z=side*.18;wings.push(wing);
      }
      for(const side of [-1,1]){
        const foot=part(bodyRig,noseMat,[side*.2,.16,.08],[.07,.12,.2]);foot.rotation.x=-.25;
      }
      tail=part(bodyRig,fur,[0,.65,-.59],[.12,.12,.22]);
      for(const side of [-1,1])legs.push(limb(bodyRig,fur,side*.2,.28,-.12,.12,.13,noseMat));
    }
    root.position.set(x,this.terrain.height(x,z),z);this.add(root);
    root.userData={kind,variant,baseX:x,baseZ:z,phase:this.random()*Math.PI*2,head,bodyRig,tail,legs,wings,ears,eyes,
      speed:0,roamRadius:kind==='deer'?5.5:kind==='fox'?4.2:2.6,seed:this.random()*100,friendlyT:0,hopT:0};
    this.animals.push(root);
    return root;
  }
  _animals() {
    this._animal('deer',-35,18,0xb77b4e,0);
    this._animal('fox',48,28,0xc96f3d,0);
    this._animal('deer',68,-47,0xc18b5a,2);
    for(let i=0;i<3;i++)this._animal('duck',-12+i*2.8,-26+i*.8,0xd9b879,i);
  }
  _insects() {
    const dragonColors = [0x45c8d8, 0x5ea2f2, 0x6cd89e, 0xe8a84a];
    const mothColors = [0xfff2c8, 0xd8ead0, 0xdfc8f5];
    const sphereGeo = new THREE.SphereGeometry(.04, 6, 5);
    const wingGeo = new THREE.SphereGeometry(.085, 6, 5);
    const wingMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .7, side: THREE.DoubleSide });
    const beeStripeMat = new THREE.MeshStandardMaterial({ color: 0x2e231c, roughness: .85 });
    const beeGoldMat = new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: .75 });
    const dfWingMat = new THREE.MeshBasicMaterial({ color: 0xdcf7ff, transparent: true, opacity: .62, side: THREE.DoubleSide });

    for (let i = 0; i < 38; i++) {
      const group = new THREE.Group();
      let kind = 'moth';
      let x = (this.random() - .5) * 94, z = (this.random() - .5) * 94;
      let left, right, left2 = null, right2 = null;

      if (i < 14) {
        kind = 'dragonfly';
        const col = dragonColors[i % dragonColors.length];
        const mat = new THREE.MeshStandardMaterial({ color: col, roughness: .35, metalness: .3 });
        const thorax = new THREE.Mesh(sphereGeo, mat);
        thorax.scale.set(1.1, 1.0, 1.4);
        const tail = new THREE.Mesh(new THREE.CylinderGeometry(.014, .022, .26, 6), mat);
        tail.rotation.x = Math.PI / 2; tail.position.z = -.16;
        const head = new THREE.Mesh(sphereGeo, mat);
        head.scale.set(1.1, 1.0, 1.0); head.position.z = .07;
        left = new THREE.Mesh(wingGeo, dfWingMat);
        right = new THREE.Mesh(wingGeo, dfWingMat);
        left.position.set(-.11, .02, .01); right.position.set(.11, .02, .01);
        left.scale.set(1.5, .14, .42); right.scale.set(1.5, .14, .42);
        left2 = new THREE.Mesh(wingGeo, dfWingMat);
        right2 = new THREE.Mesh(wingGeo, dfWingMat);
        left2.position.set(-.095, .015, -.05); right2.position.set(.095, .015, -.05);
        left2.scale.set(1.3, .14, .36); right2.scale.set(1.3, .14, .36);
        group.add(thorax, tail, head, left, right, left2, right2);

        if (i < 9) {
          const rp = this.riverPath[Math.floor((i / 9) * (this.riverPath.length - 1))];
          x = rp[0] + (this.random() - .5) * 2.4;
          z = rp[1] + (this.random() - .5) * 2.4;
        } else {
          const a = (i - 9) * 1.25;
          x = 24 + Math.cos(a) * (3 + this.random() * 5);
          z = -18 + Math.sin(a) * (3 + this.random() * 5);
        }
      } else if (i < 28) {
        kind = 'bee';
        const body = new THREE.Mesh(sphereGeo, beeGoldMat);
        body.scale.set(1.05, 1.05, 1.55);
        const stripe = new THREE.Mesh(sphereGeo, beeStripeMat);
        stripe.scale.set(1.12, 1.12, .55); stripe.position.z = -.02;
        const head = new THREE.Mesh(sphereGeo, beeStripeMat);
        head.scale.set(.85, .85, .85); head.position.z = .065;
        left = new THREE.Mesh(wingGeo, wingMat);
        right = new THREE.Mesh(wingGeo, wingMat);
        left.position.set(-.065, .035, 0); right.position.set(.065, .035, 0);
        left.scale.set(.85, .16, .62); right.scale.set(.85, .16, .62);
        group.add(body, stripe, head, left, right);
        if (i < 17) {
          x = -42 + (this.random() - .5) * 12;
          z = 42 + (this.random() - .5) * 10;
        }
      } else {
        kind = 'moth';
        const mMat = new THREE.MeshBasicMaterial({ color: mothColors[i % mothColors.length], transparent: true, opacity: .88, side: THREE.DoubleSide });
        const body = new THREE.Mesh(sphereGeo, beeStripeMat);
        body.scale.set(.6, .6, 1.4);
        left = new THREE.Mesh(wingGeo, mMat);
        right = new THREE.Mesh(wingGeo, mMat);
        left.position.set(-.08, .01, 0); right.position.set(.08, .01, 0);
        left.scale.set(1.15, .16, .95); right.scale.set(1.15, .16, .95);
        group.add(body, left, right);
      }

      group.name = 'meadow-insect-' + kind;
      group.position.set(x, this.terrain.height(x, z) + (kind === 'dragonfly' ? .85 : 1.35), z);
      group.userData = { kind, x, z, phase: this.random() * Math.PI * 2, left, right, left2, right2 };
      this.add(group);
      this.insects.push(group);
    }
  }
  _biospaceCritters() {
    // Pond frogs resting along the main pond and woodland pond shores
    const frogMat = new THREE.MeshStandardMaterial({ color: 0x62a854, roughness: .75 });
    const frogBelly = new THREE.MeshStandardMaterial({ color: 0xc9df9a, roughness: .85 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1e1916, roughness: .2 });
    const frogSpots = [[21.4, -15.4], [27.2, -19.5], [-38.5, 11.2], [56.2, 38.4]];
    frogSpots.forEach(([fx, fz], idx) => {
      const frog = new THREE.Group();
      frog.name = 'pond-frog';
      const body = new THREE.Mesh(new THREE.SphereGeometry(.16, 10, 8), frogMat);
      body.scale.set(1.1, .75, 1.25); body.position.y = .11;
      const belly = new THREE.Mesh(new THREE.SphereGeometry(.12, 8, 6), frogBelly);
      belly.scale.set(1.0, .6, 1.0); belly.position.set(0, .08, .03);
      frog.add(body, belly);
      for (const s of [-1, 1]) {
        const eyeBump = new THREE.Mesh(new THREE.SphereGeometry(.048, 8, 6), frogMat);
        eyeBump.position.set(s * .075, .21, .11);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(.026, 6, 5), eyeMat);
        pupil.position.set(s * .078, .225, .145);
        const leg = new THREE.Mesh(new THREE.SphereGeometry(.08, 8, 6), frogMat);
        leg.scale.set(.65, .55, 1.3); leg.position.set(s * .14, .06, -.05);
        frog.add(eyeBump, pupil, leg);
      }
      const baseY = idx < 2 ? this.terrain.height(24, -18) + 1.43 : this.terrain.height(fx, fz) + .68;
      frog.position.set(fx, baseY, fz);
      frog.rotation.y = this.random() * 6.28;
      frog.userData = { baseY, phase: idx * 1.7 };
      this.add(frog);
      this.frogs.push(frog);
    });

    // Soaring meadow swallows circling high over the sunlit valley
    const birdBodyMat = new THREE.MeshStandardMaterial({ color: 0x43516b, roughness: .85 });
    const birdWingMat = new THREE.MeshStandardMaterial({ color: 0x5c6d8a, roughness: .85, side: THREE.DoubleSide });
    for (let i = 0; i < 6; i++) {
      const bird = new THREE.Group();
      bird.name = 'valley-bird';
      const body = new THREE.Mesh(new THREE.SphereGeometry(.14, 8, 6), birdBodyMat);
      body.scale.set(.7, .65, 2.1);
      const wingGeo = new THREE.BoxGeometry(.68, .03, .22);
      const lw = new THREE.Mesh(wingGeo, birdWingMat);
      lw.position.x = -.34;
      const rw = new THREE.Mesh(wingGeo, birdWingMat);
      rw.position.x = .34;
      bird.add(body, lw, rw);
      const cx = (i % 2 ? 12 : -14), cz = (i < 3 ? -10 : 14);
      const radius = 16 + (i % 3) * 8, alt = 19 + (i % 3) * 3.5;
      bird.userData = { cx, cz, radius, alt, speed: .22 + (i % 3) * .04, phase: i * 1.15, lw, rw };
      bird.position.set(cx + radius, alt, cz);
      this.add(bird);
      this.birds.push(bird);
    }
  }
  befriend(animal) {
    if (!animal || !animal.userData) return;
    animal.userData.friendlyT = 30;
    animal.userData.hopT = .65;
    animal.userData.speed = 0;
  }
  update(dt,time,ix,iz,mode,sprinting=false) {
    const visible=mode==='garden';this.objects.forEach(object=>object.visible=visible);if(!visible)return;
    if(this.flowTexture){this.flowTexture.offset.y-=dt*.36;}
    if(this.foamTexture){this.foamTexture.offset.y-=dt*.44;}
    this.riverGlints.forEach((glint)=>{const p=glint.userData.phase;glint.position.x=glint.userData.baseX+Math.sin(time*.35+p)*.16;glint.material.opacity=.12+.22*(.5+.5*Math.sin(time*1.4+p));});
    this.animals.forEach(group=>{
      const u=group.userData,p=u.phase,kind=u.kind;
      u.friendlyT=Math.max(0,u.friendlyT-dt);
      u.hopT=Math.max(0,u.hopT-dt);
      const dx=ix-group.position.x,dz=iz-group.position.z,playerDistance=Math.hypot(dx,dz);
      const startleDist=sprinting?(kind==='duck'?3.2:4.8):(kind==='duck'?2.2:2.6);
      const startled=u.friendlyT<=0&&playerDistance<startleDist;
      const curious=!startled&&playerDistance<5.5;
      const fleeAngle=Math.atan2(-dx,-dz);
      const lookAngle=Math.atan2(dx,dz);
      const wanderAngle=u.seed+Math.sin(time*.13+p)*.9+Math.cos(time*.071+p)*.55;
      const desiredAngle=startled?fleeAngle:(curious?lookAngle:wanderAngle);
      const targetSpeed=startled?(kind==='deer'?4.2:kind==='fox'?3.4:1.7):(curious?.08:(kind==='duck'?.22:.55+Math.sin(time*.3+p)*.16));
      const turn= Math.atan2(Math.sin(desiredAngle-group.rotation.y),Math.cos(desiredAngle-group.rotation.y));
      group.rotation.y+=turn*Math.min(1,dt*(startled?5:curious?3:1.4));
      u.speed+=(targetSpeed-u.speed)*(1-Math.exp(-dt*(startled?5:2.5)));
      const roam=Math.hypot(group.position.x-u.baseX,group.position.z-u.baseZ);
      if(!startled&&roam>u.roamRadius){u.seed=Math.atan2(u.baseX-group.position.x,u.baseZ-group.position.z);}
      const stride=u.speed*dt;
      group.position.x+=Math.sin(group.rotation.y)*stride;
      group.position.z+=Math.cos(group.rotation.y)*stride;
      group.position.x=Math.max(-98,Math.min(98,group.position.x));
      group.position.z=Math.max(-98,Math.min(98,group.position.z));
      const ground=this.terrain.height(group.position.x,group.position.z);
      const gait=Math.sin(time*(kind==='duck'?5: u.speed>1.2?9:3)+p);
      const walking=u.speed>.65;
      const happyHop=u.hopT>0?Math.sin((1-u.hopT/.65)*Math.PI)*.42:0;
      group.position.y=ground+happyHop+(kind==='duck'?.045+Math.sin(time*2.3+p)*.045:Math.abs(gait)*.035*(walking?1:.3));
      u.bodyRig.rotation.z=walking?Math.sin(time*(startled?8:4)+p)*.035:Math.sin(time*.7+p)*.018;
      u.bodyRig.rotation.x=walking?Math.sin(time*(startled?9:4.5)+p)*.045:Math.sin(time*.8+p)*.025;
      u.bodyRig.scale.y=1+Math.sin(time*2.1+p)*.012;
      const blink=Math.pow(Math.max(0,Math.cos(time*.83+p*2)),34);
      u.eyes.forEach(eye=>{eye.scale.y=(kind==='duck'?.035:kind==='deer'?.055:.05)*(1-.88*blink);});
      if(u.head){
        const grazing=!startled&&kind!=='duck'&&Math.sin(time*.22+p)>.76;
        const alert=startled?-.12:0;
        const nod=kind==='duck'?Math.sin(time*2.1+p)*.055:Math.sin(time*1.1+p)*.035;
        u.head.rotation.x+=( (grazing?.42:alert+nod)-u.head.rotation.x )*Math.min(1,dt*2.2);
        u.head.rotation.z=Math.sin(time*.8+p)*.025;
      }
      u.legs.forEach((leg,index)=>{
        const phase=p+(index===0||index===3?0:Math.PI);
        const swing=walking?Math.sin(time*(startled?10:6)+phase)*.48:Math.sin(time*1.3+phase)*.025;
        leg.pivot.rotation.x=swing;
        leg.knee.rotation.x=walking?Math.max(0,-swing)*.8:0;
      });
      if(u.tail)u.tail.rotation.x=Math.sin(time*(startled?8:1.8)+p)*(startled?.28:.09);
      if(kind==='duck')u.wings.forEach((wing,index)=>{wing.rotation.z=(index===0?-1:1)*(.18+Math.sin(time*3+p)*.035+(startled?Math.abs(Math.sin(time*11+p))*.2:0));});
      if(kind==='deer')u.ears.forEach((ear,index)=>{ear.rotation.z=(index===0?-1:1)*(.42+Math.sin(time*2.2+p+index)*.06);});
    });

    this.insects.forEach((group) => {
      const u = group.userData, p = u.phase;
      if (u.kind === 'dragonfly') {
        const hover = Math.sin(time * .4 + p) > .35 ? .25 : 1.0;
        const nx = u.x + Math.sin(time * 1.1 + p) * 1.45 * hover;
        const nz = u.z + Math.cos(time * .85 + p * 1.2) * 1.25 * hover;
        const ny = this.terrain.height(u.x, u.z) + .92 + Math.sin(time * 2.7 + p) * .18;
        group.rotation.y = Math.atan2(nx - group.position.x, nz - group.position.z);
        group.position.set(nx, ny, nz);
        const flap = Math.sin(time * 34 + p) * .55;
        u.left.rotation.z = flap; u.right.rotation.z = -flap;
        if (u.left2 && u.right2) { u.left2.rotation.z = -flap * .85; u.right2.rotation.z = flap * .85; }
      } else if (u.kind === 'bee') {
        const nx = u.x + Math.sin(time * 1.8 + p) * .95;
        const nz = u.z + Math.sin(time * 3.6 + p) * .65;
        const ny = this.terrain.height(u.x, u.z) + .85 + Math.sin(time * 3.1 + p) * .28;
        group.rotation.y = Math.atan2(nx - group.position.x, nz - group.position.z);
        group.position.set(nx, ny, nz);
        const flap = Math.sin(time * 38 + p) * .72;
        u.left.rotation.z = flap; u.right.rotation.z = -flap;
      } else {
        const nx = u.x + Math.sin(time * .75 + p) * .85;
        const nz = u.z + Math.cos(time * .58 + p) * .72;
        group.position.set(nx, this.terrain.height(u.x, u.z) + 1.25 + Math.sin(time * 2 + p) * .4, nz);
        const flap = Math.sin(time * 18 + p) * .75;
        u.left.rotation.z = flap; u.right.rotation.z = -flap;
      }
    });

    this.frogs.forEach((frog) => {
      const u = frog.userData, hop = Math.max(0, Math.sin(time * .9 + u.phase) - .85) * 6.6;
      frog.position.y = u.baseY + Math.sin(hop * Math.PI) * .22;
      frog.scale.y = 1 + Math.sin(time * 3.2 + u.phase) * .05;
    });

    this.birds.forEach((bird) => {
      const u = bird.userData, ang = time * u.speed + u.phase;
      const bx = u.cx + Math.cos(ang) * u.radius;
      const bz = u.cz + Math.sin(ang) * u.radius;
      bird.position.set(bx, u.alt + Math.sin(time * .6 + u.phase) * 1.2, bz);
      bird.rotation.y = -ang;
      const flap = Math.sin(time * 5.2 + u.phase) * .32;
      u.lw.rotation.z = flap; u.rw.rotation.z = -flap;
    });
  }
}
