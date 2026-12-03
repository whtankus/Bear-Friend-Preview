import * as THREE from 'three';

// The 3D living room: unified Bear Home cottage interior (cream-blush plaster,
// oak wainscoting & timber rafters, pitched roof ceiling, stone fireplace hearth,
// front/side/back glass windows, open doorway) connected directly to a live 3D
// exterior yard, picket fence, dirt path, cherry blossoms, and rolling meadow vista.
export class LivingRoom {
  constructor(scene, shared) {
    const T = THREE, { sphere: sph, mat } = shared;
    this.colliders = [];
    this.bulbs = [];
    this.hearthFlames = [];
    this.swayTrees = [];
    this.group = new T.Group();
    scene.add(this.group);
    const RM = this.group, COL = this.colliders, bulbs = this.bulbs;

    const tex = (w, h, fn, rx, ry) => {
      const k = document.createElement('canvas'); k.width = w; k.height = h; fn(k.getContext('2d'));
      const t = new T.CanvasTexture(k); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4;
      return t;
    };
    const box = (w, h, d, col, x, y, z, parent = RM) => {
      const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat(col));
      m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m);
      return m;
    };
    const plane = (w, h, m, x, y, z, ry, parent = RM) => {
      const o = new T.Mesh(new T.PlaneGeometry(w, h), m);
      o.position.set(x, y, z); o.rotation.y = ry || 0; o.receiveShadow = true; parent.add(o);
      return o;
    };

    const wallMat = new T.MeshStandardMaterial({
      map: tex(64, 64, (c) => {
        c.fillStyle = '#f8e5ea'; c.fillRect(0, 0, 64, 64);
        c.fillStyle = '#f2d6df'; c.fillRect(0, 0, 14, 64);
        c.fillRect(32, 0, 14, 64);
      }, 6, 1),
      roughness: .94,
    });
    const wainscotMat = new T.MeshStandardMaterial({
      map: tex(64, 64, (c) => {
        c.fillStyle = '#d9b289'; c.fillRect(0, 0, 64, 64);
        c.strokeStyle = '#c4986c'; c.lineWidth = 2;
        for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(i * 16, 0); c.lineTo(i * 16, 64); c.stroke(); }
      }, 8, 1),
      roughness: .9,
    });
    const glassMat = new T.MeshStandardMaterial({
      color: 0xdcf4ff, roughness: .1, metalness: .1, transparent: true, opacity: .22, side: T.DoubleSide, depthWrite: false,
    });

    // Hardwood floor matching Bear Home's exterior foyer
    const floor = plane(28, 22, new T.MeshStandardMaterial({
      map: tex(128, 128, (c) => {
        c.fillStyle = '#e6c199'; c.fillRect(0, 0, 128, 128); c.strokeStyle = '#cf9f74'; c.lineWidth = 3;
        for (let i = 0; i < 4; i++) {
          c.beginPath(); c.moveTo(0, i * 32); c.lineTo(128, i * 32); c.stroke();
          c.beginPath(); c.moveTo(i % 2 ? 32 : 96, i * 32); c.lineTo(i % 2 ? 32 : 96, i * 32 + 32); c.stroke();
        }
      }, 7, 5.5), roughness: .88,
    }), 0, 0, 0, 0);
    floor.rotation.x = -Math.PI / 2;

    // Pierced wall segments around real transparent windows
    const wallSegment = (w, h, x, y, z, ry = 0) => {
      const m = new T.Mesh(new T.BoxGeometry(w, h, .35), wallMat);
      m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; RM.add(m);
      return m;
    };
    const buildWindowFrame = (x, y, z, w, h, ry = 0) => {
      const wg = new T.Group(); wg.position.set(x, y, z); wg.rotation.y = ry;
      box(w + .4, .24, .48, 0xfff6f2, 0, -h / 2 - .1, 0, wg);
      box(w + .3, .22, .38, 0xfff6f2, 0, h / 2 + .1, 0, wg);
      box(.2, h, .38, 0xfff6f2, -w / 2 - .08, 0, 0, wg);
      box(.2, h, .38, 0xfff6f2, w / 2 + .08, 0, 0, wg);
      box(.14, h, .16, 0xfff6f2, 0, 0, 0, wg);
      box(w, .14, .16, 0xfff6f2, 0, 0, 0, wg);
      const pane = new T.Mesh(new T.PlaneGeometry(w, h), glassMat);
      wg.add(pane);
      // Blush cottage curtains on both sides
      box(.85, h + .4, .26, 0xf6b8cf, -w / 2 - .55, .1, .2, wg);
      box(.85, h + .4, .26, 0xf6b8cf, w / 2 + .55, .1, .2, wg);
      RM.add(wg);
    };

    // Back wall (z = -11) with large central picture window (x: -3.1..3.1, y: 1.9..6.5)
    wallSegment(10.9, 9, -8.55, 4.5, -11);
    wallSegment(10.9, 9, 8.55, 4.5, -11);
    wallSegment(6.2, 1.9, 0, .95, -11);
    wallSegment(6.2, 2.5, 0, 7.75, -11);
    buildWindowFrame(0, 4.2, -10.95, 6.0, 4.4, 0);

    // Front wall (z = +11) with open center doorway & twin flanking windows matching exterior
    wallSegment(4.3, 9, -11.85, 4.5, 11);
    wallSegment(4.3, 9, 11.85, 4.5, 11);
    wallSegment(3.6, 9, -3.5, 4.5, 11);
    wallSegment(3.6, 9, 3.5, 4.5, 11);
    wallSegment(4.4, 2.3, -7.5, 1.15, 11);
    wallSegment(4.4, 2.3, 7.5, 1.15, 11);
    wallSegment(4.4, 2.5, -7.5, 7.75, 11);
    wallSegment(4.4, 2.5, 7.5, 7.75, 11);
    wallSegment(3.6, 3.6, 0, 7.2, 11);
    buildWindowFrame(-7.5, 4.4, 10.92, 4.2, 4.0, Math.PI);
    buildWindowFrame(7.5, 4.4, 10.92, 4.2, 4.0, Math.PI);

    // Door frame & swung-open planked wooden door matching Bear Home exterior
    box(3.8, .35, .45, 0xc99c72, 0, 5.55, 10.85);
    box(.28, 5.4, .48, 0xc99c72, -1.72, 2.7, 10.78);
    box(.28, 5.4, .48, 0xc99c72, 1.72, 2.7, 10.78);
    const exitDoor = new T.Group(); exitDoor.position.set(-1.55, 0, 10.78); exitDoor.rotation.y = -.92; RM.add(exitDoor);
    const doorLeaf = new T.Mesh(new T.BoxGeometry(3.05, 5.25, .22), mat(0x8b5e42)); doorLeaf.position.set(1.52, 2.65, 0); doorLeaf.castShadow = true; exitDoor.add(doorLeaf);
    for (let i = 0; i < 4; i++) { const plank = new T.Mesh(new T.BoxGeometry(.035, 4.85, .025), mat(0xc99c72)); plank.position.set(.35 + i * .78, 2.65, .13); exitDoor.add(plank); }
    const knob = new T.Mesh(new T.SphereGeometry(.11, 10, 8), mat(0xe7c477)); knob.position.set(2.72, 2.55, .18); exitDoor.add(knob);

    // Side walls (x = -14, x = +14) with matching side cottage windows at z = -2.1
    for (const sx of [-14, 14]) {
      const sign = sx < 0 ? 1 : -1;
      wallSegment(6.4, 9, sx, 4.5, -7.8, Math.PI / 2);
      wallSegment(10.6, 9, sx, 4.5, 5.7, Math.PI / 2);
      wallSegment(5.0, 2.3, sx, 1.15, -2.1, Math.PI / 2);
      wallSegment(5.0, 2.5, sx, 7.75, -2.1, Math.PI / 2);
      buildWindowFrame(sx - sign * .06, 4.4, -2.1, 4.8, 4.0, sign * Math.PI / 2);
    }

    // Honey-oak timber corner posts, wainscoting & baseboards
    for (const sx of [-13.8, 13.8]) for (const sz of [-10.8, 10.8]) box(.45, 9.2, .45, 0x8b5e42, sx, 4.6, sz);
    const wainscot = (w, h, d, x, y, z) => {
      const m = new T.Mesh(new T.BoxGeometry(w, h, d), wainscotMat);
      m.position.set(x, y, z); m.receiveShadow = true; RM.add(m);
    };
    wainscot(10.8, 1.6, .16, -8.5, .8, -10.8); wainscot(10.8, 1.6, .16, 8.5, .8, -10.8);
    wainscot(6.2, 1.6, .16, 0, .8, -10.8);
    wainscot(12.2, 1.6, .16, -7.9, .8, 10.8); wainscot(12.2, 1.6, .16, 7.9, .8, 10.8);
    wainscot(.16, 1.6, 21.8, -13.8, .8, 0); wainscot(.16, 1.6, 21.8, 13.8, .8, 0);
    box(28, .4, .25, 0xfff6f2, 0, .2, -10.75); box(12.2, .4, .25, 0xfff6f2, -7.9, .2, 10.75); box(12.2, .4, .25, 0xfff6f2, 7.9, .2, 10.75);

    // Pitched cottage ceiling + exposed oak rafters + gable peaks (fully enclosed overhead)
    const ceilMat = new T.MeshStandardMaterial({ color: 0xf4dfe3, roughness: .95 });
    const leftCeil = new T.Mesh(new T.BoxGeometry(16.2, .35, 23.2), ceilMat);
    leftCeil.position.set(-7.1, 11.2, 0); leftCeil.rotation.set(0, 0, .31); RM.add(leftCeil);
    const rightCeil = new T.Mesh(new T.BoxGeometry(16.2, .35, 23.2), ceilMat);
    rightCeil.position.set(7.1, 11.2, 0); rightCeil.rotation.set(0, 0, -.31); RM.add(rightCeil);
    for (const gz of [-11.0, 11.0]) {
      const gg = new T.BufferGeometry();
      gg.setAttribute('position', new T.BufferAttribute(new Float32Array([-14.2, 8.9, gz, 14.2, 8.9, gz, 0, 13.6, gz]), 3));
      gg.setIndex([0, 1, 2]); gg.computeVertexNormals();
      RM.add(new T.Mesh(gg, new T.MeshStandardMaterial({ color: 0xf8e5ea, roughness: .94, side: T.DoubleSide })));
    }
    box(.5, .5, 22.8, 0x8b5e42, 0, 13.45, 0);
    for (let z = -8; z <= 8; z += 4) {
      box(27.8, .28, .28, 0x8b5e42, 0, 8.95, z);
    }

    // Cozy stone fireplace hearth on the back-right (matching the exterior chimney)
    box(3.4, 8.8, 1.4, 0x978e82, 8.4, 4.4, -10.2);
    box(3.8, .28, 1.7, 0x8b5e42, 8.4, 3.3, -10.05);
    box(1.9, 1.9, .75, 0x3b2d28, 8.4, 1.0, -9.82);
    const hFlameMat = new T.MeshBasicMaterial({ color: 0xffa638, transparent: true, opacity: .9 });
    for (let i = 0; i < 3; i++) {
      const fl = new T.Mesh(new T.ConeGeometry(.24 - i * .04, .75 - i * .12, 7), hFlameMat);
      fl.position.set(8.1 + i * .3, .55, -9.65); RM.add(fl);
      this.hearthFlames.push(fl);
    }
    this.hearthLight = new T.PointLight(0xffa458, .65, 16);
    this.hearthLight.position.set(8.4, 1.4, -8.8); RM.add(this.hearthLight);

    // Framed bear portraits on the back wall
    const face = (c, bg, fur, ol, muz) => {
      c.fillStyle = bg; c.fillRect(0, 0, 128, 104);
      const ci = (x, y, r, f, st) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = f; c.fill(); if (st) { c.strokeStyle = st; c.lineWidth = 3; c.stroke(); } };
      ci(34, 26, 13, fur, ol); ci(94, 26, 13, fur, ol); ci(34, 27, 6, '#f0a3b4'); ci(94, 27, 6, '#f0a3b4');
      ci(64, 58, 40, fur, ol); ci(64, 70, 17, muz); ci(64, 64, 5, '#4a3027'); ci(48, 52, 4.5, '#2e1f19'); ci(80, 52, 4.5, '#2e1f19');
      ci(35, 66, 7, 'rgba(240,163,180,.8)'); ci(93, 66, 7, 'rgba(240,163,180,.8)');
      c.strokeStyle = '#4a3027'; c.lineWidth = 2.5; c.beginPath(); c.arc(64, 70, 7, .15 * Math.PI, .85 * Math.PI); c.stroke();
    };
    [[-6.8, '#fbe9d9', '#a1704a', '#7e5236', '#dcb78f'], [-10.4, '#e4f1fa', '#fffaf2', '#dcc9b4', '#f3e3d0']].forEach((f) => {
      box(2.7, 2.2, .15, 0xd9b48f, f[0], 5.2, -10.75);
      plane(2.3, 1.8, new T.MeshBasicMaterial({ map: tex(128, 104, (c) => face(c, f[1], f[2], f[3], f[4]), 1, 1) }), f[0], 5.2, -10.66, 0);
    });

    // Rug, lamp, plant, cushions and cocoa mug.
    const rug = new T.Mesh(new T.CircleGeometry(1, 48), mat(0xefb4c8));
    rug.rotation.x = -Math.PI / 2; rug.scale.set(7.5, 5.5, 1); rug.position.y = .02; rug.receiveShadow = true; RM.add(rug);
    const rr = new T.Mesh(new T.RingGeometry(.93, 1, 48), mat(0xfff3f6));
    rr.rotation.x = -Math.PI / 2; rr.scale.set(7.5, 5.5, 1); rr.position.y = .03; RM.add(rr);
    box(.1, 4.2, .1, 0xc9a27a, 11.5, 2.1, -8); box(1, .12, 1, 0xc9a27a, 11.5, .06, -8);
    const shade = new T.Mesh(new T.CylinderGeometry(.55, .95, 1.1, 20, 1, true),
      new T.MeshStandardMaterial({ color: 0xffeec4, emissive: 0xffe3a8, emissiveIntensity: .45, side: T.DoubleSide }));
    shade.position.set(11.5, 4.6, -8); shade.castShadow = true; RM.add(shade);
    const lampLight = new T.PointLight(0xffdfb0, .55, 18);
    lampLight.position.set(11.5, 4.3, -8); RM.add(lampLight);
    const ceilLight = new T.PointLight(0xffebd1, .32, 24);
    ceilLight.position.set(0, 8.2, 0); RM.add(ceilLight);

    // Cozy wooden bookshelf along the left wall (south of the side window).
    box(1.1, 3.8, 3.2, 0xc99c72, -13.3, 1.9, 4.2);
    for (const sy of [1.1, 2.1, 3.1]) box(1.16, .12, 3.1, 0xb3845a, -13.28, sy, 4.2);
    const bookCols = [0xff9ec0, 0x8fd3ff, 0xffe08a, 0xb8e0a8, 0xc9a6ff];
    for (let i = 0; i < 10; i++) {
      const row = i < 5 ? 2.55 : 1.55, z = 3.3 + (i % 5) * .45;
      box(.45, .68 + (i % 2) * .12, .22, bookCols[i % bookCols.length], -13.12, row, z);
    }
    const miniPot = new T.Mesh(new T.CylinderGeometry(.24, .18, .38, 10), mat(0xe9a58c));
    miniPot.position.set(-13.2, 4.0, 4.2); RM.add(miniPot);
    const miniLeaf = new T.Mesh(sph, mat(0x74bd7c));
    miniLeaf.scale.set(.26, .28, .26); miniLeaf.position.set(-13.2, 4.32, 4.2); RM.add(miniLeaf);

    const pot = new T.Mesh(new T.CylinderGeometry(.6, .45, .9, 14), mat(0xe9a58c));
    pot.position.set(-11.5, .45, -8); pot.castShadow = true; RM.add(pot);
    [[-.25, 0x6fbf7f, -.35], [.25, 0x7fcf8f, .35], [0, 0x5fb272, 0]].forEach((l) => {
      const m = new T.Mesh(sph, mat(l[1]));
      m.scale.set(.28, 1, .28); m.position.set(-11.5 + l[0], 1.8, -8); m.rotation.z = l[2]; m.castShadow = true; RM.add(m);
    });
    box(2.6, .35, 1.1, 0xf7c6d4, 6, .18, 5);
    [[-.5, .85, 0xffd6e2, .3], [.55, .8, 0xd9c7f5, -.3]].forEach((q) => {
      const m = new T.Mesh(sph, mat(q[2]));
      m.scale.set(.75, .7, .55); m.position.set(6 + q[0], q[1], 5); m.rotation.z = q[3]; m.castShadow = true; RM.add(m);
    });
    const mug = new T.Mesh(new T.CylinderGeometry(.34, .3, .7, 14), mat(0xffffff));
    mug.position.set(-4, .35, 6); mug.castShadow = true; RM.add(mug);
    const cocoa = new T.Mesh(new T.CircleGeometry(.3, 14), mat(0xc9926b));
    cocoa.rotation.x = -Math.PI / 2; cocoa.position.set(-4, .71, 6); RM.add(cocoa);
    const hd = new T.Mesh(new T.TorusGeometry(.2, .05, 6, 12), mat(0xffffff));
    hd.position.set(-3.62, .38, 6); RM.add(hd);
    this.steam = [0, 1, 2].map(() => {
      const m = new T.Mesh(new T.SphereGeometry(.09, 8, 6), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .6 }));
      RM.add(m);
      return m;
    });
    COL.push({ x: -11.5, z: -8, r: .8 }, { x: 11.5, z: -8, r: .7 }, { x: -4, z: 6, r: .35 }, { x: -13.1, z: 4.2, r: .95 }, { x: 8.4, z: -9.8, r: 1.1 });
    this.cocoaPos = { x: -4, z: 6 };
    this.cushionSeat = { x: 6, z: 4.9, face: Math.PI };
    this.windowPos = { x: 0, z: -10 };

    // Pastel fairy lights.
    const bm = [0xffd36b, 0xff9ec0, 0xc9a6ff, 0x8fd3ff].map((c) => new T.MeshBasicMaterial({ color: c })), bgm = new T.SphereGeometry(.17, 10, 8);
    function garland(ax, az, bx, bz, y0) {
      const n = 12, pts = new Float32Array((n + 1) * 3);
      for (let i = 0; i <= n; i++) {
        const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = y0 - 1.1 * 4 * t * (1 - t);
        pts.set([x, y, z], i * 3);
        if (i > 0 && i < n) { const b = new T.Mesh(bgm, bm[i % 4]); b.position.set(x, y - .1, z); RM.add(b); bulbs.push(b); }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(pts, 3));
      RM.add(new T.Line(g, new T.LineBasicMaterial({ color: 0xc9a27a })));
    }
    garland(-13.6, -10.8, 13.6, -10.8, 8.4); garland(-13.8, -10.4, -13.8, 10.4, 8.4); garland(13.8, -10.4, 13.8, 10.4, 8.4);

    this._buildConnectedExterior(RM, box, sph, mat);
  }

  _buildConnectedExterior(RM, box, sph, mat) {
    const T = THREE;
    const out = new T.Group(); out.name = 'living-room-connected-exterior'; RM.add(out);

    // Wide surrounding sunlit meadow grass plane outside the house
    const yard = new T.Mesh(new T.PlaneGeometry(240, 240), new T.MeshStandardMaterial({ color: 0x84b566, roughness: .96 }));
    yard.rotation.x = -Math.PI / 2; yard.position.y = -.22; yard.receiveShadow = true; out.add(yard);

    // Front porch step, welcome mat, and dirt garden path curving into the meadow
    box(6.2, .22, 2.4, 0xd6b38b, 0, -.06, 12.1, out);
    const matMesh = new T.Mesh(new T.PlaneGeometry(2.8, 1.3), mat(0xb85c6a));
    matMesh.rotation.x = -Math.PI / 2; matMesh.position.set(0, .06, 12.1); out.add(matMesh);
    for (let i = 0; i < 16; i++) {
      const pz = 13.8 + i * 2.2, px = Math.sin(i * .25) * 4.5;
      const step = new T.Mesh(new T.CircleGeometry(1.75, 14), new T.MeshStandardMaterial({ color: 0xb99572, roughness: .98 }));
      step.rotation.x = -Math.PI / 2; step.position.set(px, -.19, pz); out.add(step);
    }

    // Matching white picket fence, mailbox & lantern posts outside the front door
    for (let x = -16; x <= 16; x += .9) {
      if (Math.abs(x) < 3.0) continue;
      box(.2, 1.7, .12, 0xf2e6d0, x, .65, 18.5, out);
    }
    box(13, .12, .12, 0xe3d3b8, -9.5, .95, 18.5, out); box(13, .12, .12, 0xe3d3b8, 9.5, .95, 18.5, out);
    box(.2, 2.0, .2, 0x8b5e42, 7.6, .8, 15.6, out);
    box(.85, .6, 1.1, 0x4d78a8, 7.6, 1.9, 15.6, out);

    this.porchLanternMat = new T.MeshStandardMaterial({ color: 0xffe4a8, emissive: 0xffb84d, emissiveIntensity: .4 });
    for (const sx of [-3.4, 3.4]) {
      box(.22, 3.6, .22, 0x8b5e42, sx, 1.6, 13.6, out);
      const bulb = new T.Mesh(new T.SphereGeometry(.32, 10, 8), this.porchLanternMat);
      bulb.position.set(sx, 3.5, 13.6); out.add(bulb);
    }

    // Exterior window flower boxes directly under the front & back windows
    const flCols = [0xff9ec0, 0xfff2a8, 0xd9c7f5, 0xff8d7a];
    [[-7.5, 11.45, 0], [7.5, 11.45, 0], [0, -11.45, 0]].forEach(([fx, fz]) => {
      box(4.2, .75, .8, 0x8b5e42, fx, 1.85, fz, out);
      for (let i = 0; i < 6; i++) {
        const fl = new T.Mesh(sph, mat(flCols[i % flCols.length]));
        fl.scale.setScalar(.24); fl.position.set(fx - 1.5 + i * .6, 2.38, fz); out.add(fl);
      }
    });

    // Cherry blossoms, pines, shrubs, and rolling meadow hills visible out every window & door
    const treeSpots = [
      [-12, 25, 'cherry', 1.4], [14, 24, 'cherry', 1.5], [-24, 16, 'pine', 1.7], [24, 14, 'pine', 1.6],
      [-10, -24, 'cherry', 1.6], [11, -26, 'pine', 1.8], [0, -34, 'cherry', 1.5], [-24, -14, 'pine', 1.7],
      [25, -10, 'cherry', 1.5], [-26, 2, 'cherry', 1.4], [26, 4, 'pine', 1.6], [4, 38, 'pine', 1.9],
      [-18, 42, 'cherry', 1.7], [22, 40, 'pine', 1.8],
    ];
    treeSpots.forEach(([tx, tz, kind, sc], idx) => {
      const tg = new T.Group(); tg.position.set(tx, -.22, tz);
      const tr = new T.Mesh(new T.CylinderGeometry(.32 * sc, .48 * sc, 2.8 * sc, 7), mat(0x7c583f));
      tr.position.y = 1.4 * sc; tg.add(tr);
      if (kind === 'cherry') {
        const cMat = mat(idx % 2 ? 0xffb3cd : 0xffc9dc);
        [[0, 3.7, 0, 2.0], [-1.1, 3.1, .6, 1.4], [1.1, 3.2, -.5, 1.4]].forEach(([ox, oy, oz, r]) => {
          const c = new T.Mesh(new T.IcosahedronGeometry(r * sc, 1), cMat);
          c.position.set(ox * sc, oy * sc, oz * sc); tg.add(c);
        });
      } else {
        const pMat = mat(0x4b7d4b);
        [[2.8, 2.3], [4.3, 1.8], [5.6, 1.3]].forEach(([oy, r]) => {
          const c = new T.Mesh(new T.ConeGeometry(r * sc, 2.5 * sc, 7), pMat);
          c.position.y = oy * sc; tg.add(c);
        });
      }
      tg.userData = { phase: idx * .9 };
      out.add(tg);
      this.swayTrees.push(tg);
    });

    // Distant glistening pond & rolling valley hills visible out the back & front windows
    const pondPreview = new T.Mesh(new T.CircleGeometry(14, 32),
      new T.MeshStandardMaterial({ color: 0x6ec2de, roughness: .15, transparent: true, opacity: .88 }));
    pondPreview.rotation.x = -Math.PI / 2; pondPreview.position.set(22, -.16, 46); out.add(pondPreview);

    const hillMat = new T.MeshStandardMaterial({ color: 0x72a35a, roughness: .98 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const hill = new T.Mesh(new T.SphereGeometry(26, 14, 10), hillMat);
      hill.scale.set(1.8, .34, 1.2);
      hill.position.set(Math.cos(a) * 92, -1.5, Math.sin(a) * 92);
      out.add(hill);
    }
  }

  animate(tm, night = 0) {
    this.bulbs.forEach((b, i) => b.scale.setScalar(1 + .28 * Math.sin(tm * 2.2 + i * .9)));
    this.steam.forEach((m, i) => {
      const u = (tm * .35 + i / 3) % 1;
      m.position.set(-4 + Math.sin(tm + i) * .1, .95 + u * 1.1, 6);
      m.material.opacity = .6 * (1 - u);
      m.scale.setScalar(.6 + u);
    });
    this.hearthFlames.forEach((fl, i) => {
      fl.scale.set(1, .85 + .25 * Math.sin(tm * (8 + i * 2) + i), 1);
      fl.rotation.z = Math.sin(tm * 5 + i) * .12;
    });
    if (this.hearthLight) this.hearthLight.intensity = .62 + .12 * Math.sin(tm * 10);
    if (this.porchLanternMat) this.porchLanternMat.emissiveIntensity = .35 + 1.45 * night;
    this.swayTrees.forEach((t) => {
      t.rotation.z = Math.sin(tm * .8 + t.userData.phase) * .018;
    });
  }
}
