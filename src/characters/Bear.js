import * as THREE from 'three';

// Fur / outline colour pairs offered in Settings (index stored in the save).
export const BEAR_COLORS = [['#a1704a', '#7e5236'], ['#fff3e4', '#dcc9b4'], ['#d9a05b', '#9c6a2e'], ['#e9a0a6', '#b36c75'], ['#9aa0ab', '#6c727d']];

// Unlockable accessories worn by the player bear (index stored in the save).
export const BEAR_ACCESSORIES = [
  { id: 'none', name: 'None', icon: '🐻', req: 0 },
  { id: 'scarf', name: 'Cozy Scarf', icon: '🧣', req: 10 },
  { id: 'flower', name: 'Flower Crown', icon: '🌸', req: 25 },
  { id: 'hat', name: 'Straw Sunhat', icon: '👒', req: 45 },
  { id: 'pack', name: 'Explorer Pack', icon: '🎒', req: 70 },
  { id: 'crown', name: 'Starlight Crown', icon: '👑', req: 100 },
];

// Builds the player's bear and the white bunny's shared cartoon-style character meshes.
export class BearFactory {
  constructor(scene, shared) {
    this.scene = scene;
    this.sphere = shared.sphere;
    const mat = shared.mat;
    this.mat = mat;
    // Materials shared by every character (created once, reused).
    this.nose = mat(0x4a3027);
    this.eye = mat(0x2e1f19);
    this.inner = mat(0xe7a98f);
    this.cheek = mat(0xf0a3b4);
    this.pad = mat(0xf0a3b4);
    this.bowMat = null;
    this.white = mat(0xffffff);
  }

  // A scaled sphere parented to `parent`; `outline` (optional) adds a slightly
  // larger back-faced shell for the cartoon outline.
  blob(parent, material, r, x, y, z, sx = 1, sy = 1, sz = 1, outline = null) {
    const o = new THREE.Mesh(this.sphere, material);
    o.scale.set(r * sx, r * sy, r * sz);
    o.position.set(x, y, z);
    o.castShadow = true;
    if (outline) {
      const h = new THREE.Mesh(this.sphere, outline);
      h.scale.setScalar(1.055);
      o.add(h);
    }
    parent.add(o);
    return o;
  }

  _buildAccessories(body, head) {
    const mat = this.mat;
    const blob = this.blob.bind(this);
    const accessories = [null];

    // 1: Cozy Scarf
    const scarf = new THREE.Group();
    scarf.name = 'bear-acc-scarf';
    const scarfMat = mat(0xf26d85), stripeMat = mat(0xfff1d6);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.45, .11, 8, 18), scarfMat);
    ring.rotation.x = Math.PI / 2; ring.position.set(0, 1.38, .02); ring.castShadow = true; scarf.add(ring);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(.18, .45, .07), scarfMat);
    tail.position.set(.24, 1.12, .42); tail.rotation.set(-.18, 0, -.25); tail.castShadow = true; scarf.add(tail);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(.19, .08, .08), stripeMat);
    trim.position.set(.28, .97, .45); trim.rotation.set(-.18, 0, -.25); scarf.add(trim);
    scarf.visible = false;
    body.add(scarf);
    accessories.push(scarf);

    // 2: Flower Crown
    const flower = new THREE.Group();
    flower.name = 'bear-acc-flower';
    const leafMat = mat(0x6fb56c);
    const petalCols = [0xff9ec0, 0xfff2a8, 0xc9a6ff, 0x8fd3ff, 0xffb38a].map((c) => mat(c));
    const centerMat = mat(0xf7c948);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const fx = Math.cos(a) * .42, fz = Math.sin(a) * .42;
      blob(flower, petalCols[i % petalCols.length], .1, fx, .54, fz, 1, .6, 1);
      blob(flower, centerMat, .045, fx, .58, fz);
      const la = a + .45;
      blob(flower, leafMat, .07, Math.cos(la) * .41, .51, Math.sin(la) * .41, 1.2, .4, .7);
    }
    flower.visible = false;
    head.add(flower);
    accessories.push(flower);

    // 3: Straw Sunhat
    const hat = new THREE.Group();
    hat.name = 'bear-acc-hat';
    const straw = mat(0xf0d28a), band = mat(0xff8fb5);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(.76, .8, .05, 18), straw);
    brim.position.set(0, .58, .03); brim.rotation.x = -.08; brim.castShadow = true; hat.add(brim);
    const crownMesh = new THREE.Mesh(new THREE.CylinderGeometry(.32, .38, .28, 16), straw);
    crownMesh.position.set(0, .74, .01); crownMesh.rotation.x = -.08; crownMesh.castShadow = true; hat.add(crownMesh);
    const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(.37, .39, .07, 16), band);
    ribbon.position.set(0, .64, .02); ribbon.rotation.x = -.08; hat.add(ribbon);
    hat.visible = false;
    head.add(hat);
    accessories.push(hat);

    // 4: Explorer Pack
    const pack = new THREE.Group();
    pack.name = 'bear-acc-pack';
    const packMat = mat(0x74a376), flapMat = mat(0x5b825d), buckleMat = mat(0xf2c96b);
    blob(pack, packMat, .36, 0, .98, -.64, 1.05, 1.15, .65);
    blob(pack, flapMat, .28, 0, 1.18, -.7, 1.1, .55, .6);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(.12, .12, .05), buckleMat);
    buckle.position.set(0, 1.02, -.92); pack.add(buckle);
    pack.visible = false;
    body.add(pack);
    accessories.push(pack);

    // 5: Starlight Crown
    const crown = new THREE.Group();
    crown.name = 'bear-acc-crown';
    const gold = new THREE.MeshStandardMaterial({ color: 0xffd25a, emissive: 0xffae2b, emissiveIntensity: .25, roughness: .35, metalness: .3 });
    const gem = new THREE.MeshStandardMaterial({ color: 0xff7eb3, emissive: 0xff5a9d, emissiveIntensity: .4, roughness: .25 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(.28, .26, .12, 12), gold);
    base.position.set(0, .63, 0); crown.add(base);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(.07, .22, 6), gold);
      tip.position.set(Math.cos(a) * .23, .76, Math.sin(a) * .23); crown.add(tip);
    }
    blob(crown, gem, .065, 0, .65, .28);
    crown.visible = false;
    head.add(crown);
    accessories.push(crown);

    return accessories;
  }

  // Returns the bear rig: { root, body, head, fur, ol, ph, ph0, sg, armL, armR, legL, legR, ... }.
  makeBear(furColor, muzzleColor, bow, phase0, outlineColor) {
    const { mat, nose, eye, inner, cheek, pad, white } = this;
    // The pink bow material is created only for an actual bow-wearing bear.
    // This keeps the single-player bear setup free of an unused GPU material.
    if (bow && !this.bowMat) this.bowMat = mat(0xf27fa6);
    const bowMat = this.bowMat;
    const blob = this.blob.bind(this);
    const fur = mat(furColor), muz = mat(muzzleColor);
    const ol = new THREE.MeshBasicMaterial({ color: outlineColor, side: THREE.BackSide });
    const root = new THREE.Group(), body = new THREE.Group();
    root.name = bow ? 'bear-companion-root' : 'bear-player-root';
    body.name = 'bear-body-rig';
    root.add(body);
    this.scene.add(root);

    blob(body, fur, .6, 0, .95, 0, 1, 1.1, .95, ol);
    blob(body, muz, .4, 0, .9, .38, 1, 1.05, .5);
    blob(body, fur, .18, 0, .6, -.58, 1, 1, 1, ol);

    const head = new THREE.Group();
    head.position.set(0, 1.85, 0);
    body.add(head);
    blob(head, fur, .62, 0, 0, 0, 1, 1, 1, ol);
    blob(head, fur, .2, -.46, .5, 0, 1, 1, 1, ol);
    blob(head, fur, .2, .46, .5, 0, 1, 1, 1, ol);
    blob(head, inner, .11, -.46, .5, .12);
    blob(head, inner, .11, .46, .5, .12);
    blob(head, muz, .28, 0, -.14, .5, 1, .8, .9);
    blob(head, nose, .09, 0, -.02, .76, 1.2, .85, .8);
    const smile = new THREE.Mesh(new THREE.TorusGeometry(.085, .013, 6, 14, Math.PI), nose);
    smile.rotation.z = Math.PI;
    smile.position.set(0, -.13, .74);
    head.add(smile);
    const eyeL = blob(head, eye, .085, -.22, .1, .55);
    const eyeR = blob(head, eye, .085, .22, .1, .55);
    const shineL = blob(head, white, .03, -.19, .14, .62);
    const shineR = blob(head, white, .03, .25, .14, .62);
    blob(head, cheek, .12, -.38, -.1, .47, 1.1, .65, .4);
    blob(head, cheek, .12, .38, -.1, .47, 1.1, .65, .4);
    if (bow) {
      blob(head, bowMat, .13, .16, .58, .3, 1.3, .8, .6);
      blob(head, bowMat, .13, .4, .58, .3, 1.3, .8, .6);
      blob(head, bowMat, .07, .28, .58, .33);
    }
    const accessories = bow ? [] : this._buildAccessories(body, head);

    const limb = (x, y, r, len, hand) => {
      const g = new THREE.Group();
      g.position.set(x, y, 0);
      body.add(g);
      blob(g, fur, r, 0, -len, 0, 1, 1.3, 1, ol);
      if (hand) {
        blob(g, fur, .17, 0, -.52, .04, 1, 1, 1, ol);
        blob(g, pad, .075, 0, -.52, .17, 1, .9, .5);
      } else {
        blob(g, fur, .21, 0, -.4, .1, 1, .7, 1.3, ol);
        [-.09, 0, .09].forEach((q) => blob(g, pad, .05, q, -.42, .36));
      }
      return g;
    };
    return {
      root, body, head, fur, ol, ph: 0, ph0: phase0, sg: false,
      eyeL, eyeR, shineL, shineR, accessories,
      armL: limb(-.66, 1.35, .2, .22, 1), armR: limb(.66, 1.35, .2, .22, 1),
      legL: limb(-.3, .55, .26, .2), legR: limb(.3, .55, .26, .2),
    };
  }
}

// Apply one of the BEAR_COLORS pairs to a bear rig.
export function applyBearColor(bear, index) {
  const f = BEAR_COLORS[index] || BEAR_COLORS[0];
  bear.fur.color.set(f[0]);
  bear.ol.color.set(f[1]);
}

// Show only the selected accessory on a bear rig.
export function applyBearAccessory(bear, index) {
  if (!bear || !bear.accessories) return;
  for (let i = 0; i < bear.accessories.length; i++) {
    const item = bear.accessories[i];
    if (item) item.visible = i === index;
  }
}
