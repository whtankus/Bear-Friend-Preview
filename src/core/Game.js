import * as THREE from 'three';
import { Disposer } from './Disposer.js';
import { GameLoop } from './GameLoop.js';
import { createRng, requireElement } from './util.js';
import { createShared } from './shared.js';
import { Terrain } from '../world/Terrain.js';
import { createLighting } from '../world/Lighting.js';
import { Environment } from '../world/Environment.js';
import { MeadowLife } from '../world/MeadowLife.js';
import { Petals } from '../world/Petals.js';
import { LivingRoom } from '../world/LivingRoom.js';
import { DayNightCycle } from '../world/DayNightCycle.js';
import { SkyDome } from '../world/SkyDome.js';
import { WorldExtras } from '../world/WorldExtras.js';
import { BearFactory, applyBearAccessory, applyBearColor } from '../characters/Bear.js';
import { Bunny } from '../characters/Bunny.js';
import { CompanionController } from '../characters/CompanionController.js';
import { MemorySpark } from '../characters/MemorySpark.js';
import { Player } from '../player/Player.js';
import { PlayerInput } from '../player/PlayerInput.js';
import { CameraController } from '../camera/CameraController.js';
import { AudioManager } from '../systems/AudioManager.js';
import { SaveManager } from '../systems/SaveManager.js';
import { QuestManager } from '../systems/QuestManager.js';
import { CollectibleManager } from '../systems/CollectibleManager.js';
import { ParticleSystem } from '../systems/ParticleSystem.js';
import { InteractionManager } from '../systems/InteractionManager.js';
import { Emotes } from '../interactions/Emotes.js';
import { Menus } from '../ui/Menus.js';
import { HUD } from '../ui/HUD.js';
import { applySettings } from '../ui/Settings.js';
import { OnlineService, createOnlineClient } from '../services/OnlineService.js';
import { MultiplayerRoomService } from '../features/multiplayer/MultiplayerRoomService.js';
import { ChatSystem } from '../features/chat/ChatSystem.js';
import { HoldHandsSystem } from '../features/multiplayer/HoldHandsSystem.js';

const SKY = 0xfde2e4;
const FIXED_STEP = 1 / 60;
const WORLD_SEED = 7;

// Composition root. Builds every system, wires them together and owns the
// lifecycle (start / dispose). Systems receive the Game and read their
// collaborators from it lazily, so construction order only matters where it
// feeds the seeded RNG (see the notes below).
export class Game {
  constructor({ onFatalError } = {}) {
    this.onFatalError = onFatalError;
    this.disposer = new Disposer();
    this._disposed = false;
    try {
      this._init();
    } catch (err) {
      this.dispose();   // release whatever was set up before the failure
      throw err;
    }
  }

  _init() {
    // One seeded RNG for the whole game. The meadow layout depends on the exact
    // draw order below (terrain -> trees -> flowers -> clouds -> grass -> water
    // -> stars -> fireflies -> petals -> blossoms), so do not reorder it.
    this.rng = createRng(WORLD_SEED);

    // renderer, scene, camera, lights
    const canvas = requireElement('c');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.FogExp2(SKY, .009);
    this.camera = new THREE.PerspectiveCamera(55, 1, .1, 400);
    this.lights = createLighting(this.scene);
    this.sky = new SkyDome(this.scene);

    // world
    this.terrain = new Terrain(this.scene);
    this.environment = new Environment(this.scene, this.rng, this.terrain);
    this.meadowLife = new MeadowLife(this.scene, this.terrain);
    this.environment.gardenObjects.push(...this.meadowLife.objects);
    this.environment.colliders.push(...this.meadowLife.animals.filter((animal) => !animal.userData.swimmer).map((animal) => ({ x: animal.userData.baseX, z: animal.userData.baseZ, r: .68 })) );
    // the connected home, paths, dock, extra trees and bush life, then the walkable
    // surfaces (bridge deck, dock, stepping stones) become part of the ground height
    this.extras = new WorldExtras(this);
    this.environment.gardenObjects.push(...this.extras.objects);
    this.environment.colliders.push(...this.meadowLife.colliders, ...this.extras.colliders);
    this.terrain.platforms.push(...this.meadowLife.surfaces, ...this.extras.surfaces);

    // characters
    this.shared = createShared();
    this.bearFactory = new BearFactory(this.scene, this.shared);
    this.playerBear = this.bearFactory.makeBear(0xa1704a, 0xdcb78f, false, 0, 0x7e5236);
    this.companionBear = null;
    this.companion = null;
    this.bunny = new Bunny(this.scene, this.bearFactory, this.terrain, this.rng);

    this.petals = new Petals(this.scene, this.rng, this.terrain);
    this.room = new LivingRoom(this.scene, this.shared);
    this.dayNight = new DayNightCycle({
      scene: this.scene, hemi: this.lights.hemi, sun: this.lights.sun, cloudMaterial: this.environment.cloudMaterial, sky: this.sky });
    this.spark = new MemorySpark(this.scene);
    this.particles = new ParticleSystem(this.scene);

    // player, camera, input
    this.cameraRig = new CameraController(this.camera, this.terrain);
    this.player = new Player(this, this.playerBear);
    this.input = new PlayerInput({
      disposer: this.disposer,
      canvas,
      stickEl: requireElement('stick'),
      knobEl: requireElement('knob'),
      jumpEl: requireElement('jump'),
      onJump: () => this.player.physics.bufferJump(),
      onLook: (dx, dy) => this.cameraRig.rotate(dx, dy),
      onZoom: (dy) => this.cameraRig.zoom(dy),
    });

    // systems and UI
    this.audio = new AudioManager({ disposer: this.disposer, rng: this.rng });
    this.save = new SaveManager();
    this.quests = new QuestManager(this);
    this.emotes = new Emotes(this);
    let onlineClient = null;
    try { onlineClient = createOnlineClient(); } catch (error) { console.warn('Bear-Friend online mode is unavailable.', error); }
    this.online = new OnlineService(this, onlineClient);
    this.rooms = new MultiplayerRoomService(this.online);
    this.chat = new ChatSystem(this);
    this.holdHands = new HoldHandsSystem(this);
    this.menus = new Menus(this);
    this.online.onChange = () => {
      if (this.menus?.current === 'friends' || this.menus?.current === 'multiplayer') this.menus.render();
      this.hud?.refresh();
    };
    this.hud = new HUD(this);
    this.interaction = new InteractionManager(this);
    this.fadeEl = document.getElementById('fade');
    this._fading = false;
    this._doorCd = 0;
    this.collectibles = new CollectibleManager(this);

    // initial state
    const P = this.player.physics;
    this.cameraRig.snapTo(P.x, P.y, P.z);
    this.setMode('room');
    applyBearColor(this.playerBear, this.save.data.fur);
    applyBearAccessory(this.playerBear, this.save.data.acc || 0);
    applySettings(this);
    this.hud.refresh();

    this.disposer.on(window, 'resize', () => this.resize());
    this.resize();

    this.loop = new GameLoop({
      fixedStep: FIXED_STEP,
      step: (dt) => this.player.fixedUpdate(dt),
      frame: (dt, alpha, tm) => this._frame(dt, alpha, tm),
      onError: (err) => { if (this.onFatalError) this.onFatalError(err, 'Something went wrong. Please reload the page.'); },
    });
  }

  start() {
    this.loop.start();
  }

  // Switch between the living room ('room') and the meadow ('garden').
  // spawn: { x, z, face } (optional). Garden spawns in front of the home's door,
  // the room spawns just inside its door.
  setMode(mode, spawn) {
    if (this.interaction) this.interaction.standUp();
    const P = this.player.physics;
    const sp = spawn || (mode === 'room' ? { x: 0, z: 5, face: Math.PI } : this.extras.spawn);
    this.terrain.mode = mode;
    this.environment.setGardenVisible(mode === 'garden');
    this.room.group.visible = mode === 'room';
    if (mode === 'room') {
      // Keep sky clouds & stars visible outside LivingRoom's windows and open door
      this.environment.stars.visible = true;
      this.environment.clouds.forEach((c) => { c.visible = true; });
    }
    this.petals.points.visible = mode === 'garden';
    this.scene.fog.density = mode === 'room' ? .0045 : .0085;
    P.resetTo(sp.x, sp.z);
    P.face = P.pf = sp.face;
    if (this.companion) this.companion.reset(sp.x - 2.5, sp.z + 2.5);
    this.bunny.reset(sp.x + 3, sp.z + 3);
    this.cameraRig.lookBehind(sp.face);
    this.cameraRig.snapTo(P.x, P.y, P.z);
    this.hud.setModeLabel(mode);
    this.collectibles.scatterAll();
    this.dayNight.apply(this.dayNight.t);
    this.spark.placeNear(P.x, P.y, P.z);
  }

  // Walk through a door: fade out, switch between the room and the meadow, fade in.
  travel(mode) {
    if (this._fading || this._disposed) return;
    const from = this.terrain.mode;
    if (mode === from) return;
    if (this.interaction) this.interaction.standUp();
    const spawn = mode === 'room' ? { x: 0, z: 7.6, face: Math.PI } : this.extras.spawn;
    const enter = () => {
      this.setMode(mode, spawn);
      if (mode === 'garden') this.quests.track('visit');
    };
    this.audio.door();
    this._doorCd = 1.6;
    if (!this.fadeEl) { enter(); return; }
    this._fading = true;
    this.fadeEl.style.opacity = '1';
    this.disposer.timeout(() => {
      enter();
      this.fadeEl.style.opacity = '0';
      this.disposer.timeout(() => { this._fading = false; }, 380);
    }, 380);
  }

  // Footstep surface under (x, z) for the audio and wading.
  surfaceAt(x, z) {
    return this.terrain.mode === 'room' ? 'floor' : this.extras.surfaceAt(x, z);
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // Per-frame update + render. The order matches the original loop.
  _frame(dt, alpha, tm) {
    const terrain = this.terrain, P = this.player.physics, mode = terrain.mode;
    this.player.update(dt, alpha, tm);
    const { ix, iy, iz } = this.player;
    const bx = terrain.boundX, bz = terrain.boundZ;
    const sitting = !!(this.interaction && this.interaction.sitting);
    const sp = Math.hypot(P.vx, P.vz);
    const sprinting = !sitting && this.player._axes.run && sp > 5.4;

    if (this.companion) this.companion.update(dt, tm, ix, iz, P.face, bx, bz, this.emotes, sitting);
    this.bunny.update(dt, ix, iz, bx, bz);
    this.petals.update(dt, tm, ix, iz);
    this.collectibles.update(tm, dt);
    this.particles.update(dt);
    this.dayNight.setWeather(mode === 'garden' ? this.environment.weather.state : 'clear');
    this.dayNight.update(dt);
    const night = this.dayNight.night;
    if (mode === 'room') {
      // Keep indoor lighting cozy and balanced instead of flooding the room with harsh outdoor sun
      this.lights.hemi.intensity *= .56;
      this.lights.sun.intensity *= .42;
      this.room.animate(tm, night);
    }
    this.environment.animate(dt, tm, night, ix, iz, mode);
    this.meadowLife.update(dt, tm, ix, iz, mode, sprinting, night);
    this.environment.updateFireflies(dt, tm, ix, iz, mode, night);
    if (mode === 'garden') this.extras.update(dt, tm, night, ix, iy, iz, sp > 1);
    this.interaction.update(dt, tm);
    this.quests.checkLandmarks(P.x, P.z, mode);

    this._doorCd = Math.max(0, this._doorCd - dt);
    if (!this._fading && this._doorCd <= 0) {
      if (mode === 'garden' && this.extras.nearHomeDoor(P.x, P.z)) this.travel('room');
      else if (mode === 'room' && P.z > 9.4 && Math.abs(P.x) < 2.2) this.travel('garden');
    }
    const weather = this.environment.weather.state;
    this.hud.updateStatus(mode, this.dayNight, weather, mode === 'garden' ? this.extras.zoneAt(P.x, P.z) : '🏠 Bear Home');
    this.audio.ambient(dt, {
      indoors: mode === 'room', night,
      water: mode === 'garden' ? this.extras.waterProximity(ix, iz) : 0,
      rain: mode === 'garden' ? (weather === 'rain' ? 1 : weather === 'drizzle' ? .55 : 0) : 0,
      fire: mode === 'garden' ? this.extras.campfireProximity(ix, iz) : 0,
    });
    this.spark.update(dt, tm, ix, iy, iz, P.face, this.collectibles.items, night);
    this.cameraRig.update(dt, ix, iy, iz, { running: sprinting, sitting });
    this.dayNight.followPlayer(ix, iz);
    this.environment.driftClouds(dt);
    this.sky.follow(this.camera.position);
    this.online?.update(dt, tm);
    this.holdHands?.update(dt);
    this.chat?.update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  // Stop the loop, remove every listener/timer, close audio and free GPU memory.
  // Safe to call more than once, and on a partially constructed game.
  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    if (this.loop) this.loop.dispose();
    this.chat?.dispose();
    this.online?.dispose();
    this.disposer.dispose();
    if (this.scene) {
      this.scene.traverse((obj) => {
        if (obj.isInstancedMesh) obj.dispose();
        if (obj.geometry) obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
        for (const m of mats) {
          if (m.map) m.map.dispose();
          m.dispose();
        }
      });
    }
    if (this.renderer) this.renderer.dispose();
  }
}
