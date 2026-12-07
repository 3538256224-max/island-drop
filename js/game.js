import * as THREE from "../vendor/three.module.js";
import { World } from "./world.js";
import { Bot } from "./bots.js";
import { audio } from "./audio.js";

/* ================================================================
   ISLAND DROP — main game loop
   ================================================================ */

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
const easeInOut = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const AUTOSTART = params.get("autostart") === "1";
const SKIP_INTRO = params.get("skipintro") === "1";
const FREEZE = params.get("freeze") === "1";

const UI = {
  canvas: $("game"),
  loading: $("loading"),
  loadFill: $("loadFill"),
  loadText: $("loadText"),
  menu: $("menu"),
  hud: $("hud"),
  deployBtn: $("deployBtn"),
  pause: $("pause"),
  resumeBtn: $("resumeBtn"),
  quitBtn: $("quitBtn"),
  endScreen: $("endScreen"),
  replayBtn: $("replayBtn"),
  menuBtn: $("menuBtn"),
  mobileNotice: $("mobileNotice"),
  mobileClose: $("mobileClose"),
  fatal: $("fatal"),
  fatalText: $("fatalText"),
  healthFill: $("healthFill"),
  healthValue: $("healthValue"),
  armorFill: $("armorFill"),
  armorValue: $("armorValue"),
  medCount: $("medCount"),
  ammoMag: $("ammoMag"),
  ammoReserve: $("ammoReserve"),
  weaponName: $("weaponName"),
  weaponType: $("weaponType"),
  fireMode: $("fireMode"),
  ammoType: $("ammoType"),
  magPips: $("magPips"),
  reloadTrack: $("reloadTrack"),
  reloadFill: $("reloadFill"),
  aliveCount: $("aliveCount"),
  killCount: $("killCount"),
  zoneState: $("zoneState"),
  zoneTimer: $("zoneTimer"),
  zoneDot: $("zoneDot"),
  zoneWarning: $("zoneWarning"),
  blueVignette: $("blueVignette"),
  damageVignette: $("damageVignette"),
  compassStrip: $("compassStrip"),
  compassHeading: $("compassHeading"),
  crosshair: $("crosshair"),
  hitmarker: $("hitmarker"),
  chutePanel: $("chutePanel"),
  altitude: $("altitude"),
  chuteFill: $("chuteFill"),
  healPanel: $("healPanel"),
  healFill: $("healFill"),
  healTime: $("healTime"),
  killfeed: $("killfeed"),
  minimap: $("minimap"),
  bigMap: $("bigMap"),
  bigMapWrap: $("bigMapWrap"),
  gridCoords: $("gridCoords"),
  announce: $("announce"),
  announceTitle: $("announceTitle"),
  announceSub: $("announceSub"),
  scopeOverlay: $("scopeOverlay"),
  muteBtn: $("muteBtn"),
  muteWave: $("muteWave"),
  muteSlash: $("muteSlash"),
  pauseKills: $("pauseKills"),
  pauseAlive: $("pauseAlive"),
  pauseTime: $("pauseTime"),
  endTitle: $("endTitle"),
  endKicker: $("endKicker"),
  endSub: $("endSub"),
  endPlace: $("endPlace"),
  endKills: $("endKills"),
  endDamage: $("endDamage"),
  endTime: $("endTime"),
  menuSensitivity: $("menuSensitivity"),
  pauseSensitivity: $("pauseSensitivity"),
  menuSensValue: $("menuSensValue"),
  pauseSensValue: $("pauseSensValue"),
  weaponHud: document.querySelector(".weapon-hud"),
  zonePanel: document.querySelector(".zone-panel"),
  minimapShell: document.querySelector(".minimap-shell")
};

const game = {
  mode: "loading",
  matchTime: 0,
  endTimer: 0,
  won: false,
  kills: 0,
  damageDealt: 0,
  shotsFired: 0,
  menuAngle: 0,
  lastTs: 0,
  mapOpen: false,
  mapAccum: 0,
  effects: [],
  sensitivity: 1,
  graceUntil: 7,
  pendingEnd: false,
  announcedFinal: false,
  lowHealthPulse: 0
};

const player = {
  pos: new THREE.Vector3(),
  vel: new THREE.Vector3(),
  yaw: 0,
  pitch: 0,
  alive: true,
  health: 100,
  armor: 100,
  meds: 3,
  onGround: true,
  crouched: false,
  crouchAmount: 0,
  sprinting: false,
  ads: false,
  adsAmount: 0,
  parachute: false,
  chuteStartY: 0,
  swimming: false,
  healing: false,
  healTimer: 0,
  healDuration: 3.2,
  damageFlash: 0,
  shake: 0,
  bobPhase: 0,
  recoilPitch: 0,
  recoilYaw: 0,
  weaponKick: 0,
  swayX: 0,
  swayY: 0,
  stepTimer: 0,
  zoneAcc: 0,
  scoped: false
};

const weapons = {
  m416: {
    key: "m416",
    name: "M416",
    type: "ASSAULT RIFLE",
    caliber: "5.56 MM",
    auto: true,
    magSize: 30,
    ammo: 30,
    reserve: 150,
    fireInterval: 60 / 730,
    damage: 34,
    reloadTime: 2.15,
    spreadHip: 1.55,
    spreadAds: 0.16,
    moveSpread: 0.95,
    recoilPitch: 0.0105,
    recoilYaw: 0.0055,
    fovAds: 52,
    audioKind: "m416",
    hipPos: new THREE.Vector3(0.325, -0.205, -0.63),
    adsPos: new THREE.Vector3(0, -0.132, -0.56),
    hipRot: new THREE.Euler(0.015, -0.02, 0.01),
    adsRot: new THREE.Euler(0, 0, 0),
    nextFire: 0,
    reloading: false,
    reloadRemaining: 0,
    autoReloadAt: 0,
    model: null,
    muzzle: null,
    flash: null
  },
  kar98: {
    key: "kar98",
    name: "Kar98k",
    type: "BOLT-ACTION RIFLE",
    caliber: "7.62 MM",
    auto: false,
    magSize: 5,
    ammo: 5,
    reserve: 35,
    fireInterval: 1.38,
    damage: 94,
    reloadTime: 3.0,
    spreadHip: 2.5,
    spreadAds: 0.025,
    moveSpread: 1.8,
    recoilPitch: 0.052,
    recoilYaw: 0.012,
    fovAds: 25,
    audioKind: "kar98",
    hipPos: new THREE.Vector3(0.335, -0.205, -0.65),
    adsPos: new THREE.Vector3(0, -0.104, -0.58),
    hipRot: new THREE.Euler(0.015, -0.02, 0.012),
    adsRot: new THREE.Euler(0, 0, 0),
    nextFire: 0,
    reloading: false,
    reloadRemaining: 0,
    autoReloadAt: 0,
    model: null,
    muzzle: null,
    flash: null
  }
};

let currentWeaponKey = "m416";
let renderer;
let scene;
let camera;
let world;
let zone;
let weaponRoot;
let glowTexture;

const bots = [];
const keys = Object.create(null);
const mouse = { left: false, right: false };
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpV3 = new THREE.Vector3();
const tmpF = new THREE.Vector3();
const tmpR = new THREE.Vector3();

/* ================================================================
   Zone system
   ================================================================ */
class ZoneSystem {
  constructor(sceneObj) {
    this.scene = sceneObj;
    this.phases = [
      { wait: 38, shrink: 30, radius: 155 },
      { wait: 32, shrink: 28, radius: 105 },
      { wait: 28, shrink: 24, radius: 62 },
      { wait: 25, shrink: 20, radius: 32 }
    ];
    const geo = new THREE.CylinderGeometry(1, 1, 110, 128, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x3d8dff,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: true
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.y = 38;
    this.mesh.renderOrder = 3;
    this.mesh.frustumCulled = false;
    sceneObj.add(this.mesh);
    this.onEvent = null;
    this.reset();
  }

  reset() {
    this.stage = 0;
    this.state = "wait";
    this.timer = this.phases[0].wait;
    this.radius = 225;
    this.damage = 1.3;
    this.center = new THREE.Vector3(0, 0, 0);
    this.fromCenter = this.center.clone();
    this.fromRadius = this.radius;
    this.targetCenter = new THREE.Vector3();
    this.targetRadius = this.phases[0].radius;
    this.chooseTarget(0);
    this.syncMesh();
  }

  chooseTarget(index) {
    const nextR = this.phases[index].radius;
    const maxShift = Math.max(5, this.radius - nextR - 16);
    const a = Math.random() * TAU;
    const d = Math.sqrt(Math.random()) * maxShift;
    this.targetCenter.set(this.center.x + Math.cos(a) * d, 0, this.center.z + Math.sin(a) * d);
    this.targetRadius = nextR;
  }

  update(dt) {
    if (this.state === "wait") {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.state = "shrink";
        this.timer = this.phases[this.stage].shrink;
        this.fromCenter.copy(this.center);
        this.fromRadius = this.radius;
        this.damage = 1.4 + this.stage * 1.55;
        if (this.onEvent) this.onEvent({ type: "shrink", stage: this.stage, total: this.phases.length });
      }
    } else if (this.state === "shrink") {
      this.timer -= dt;
      const p = clamp(1 - this.timer / this.phases[this.stage].shrink, 0, 1);
      const e = easeInOut(p);
      this.radius = lerp(this.fromRadius, this.targetRadius, e);
      this.center.lerpVectors(this.fromCenter, this.targetCenter, e);
      if (this.timer <= 0) {
        this.center.copy(this.targetCenter);
        this.radius = this.targetRadius;
        this.stage++;
        if (this.stage < this.phases.length) {
          this.state = "wait";
          this.timer = this.phases[this.stage].wait;
          this.chooseTarget(this.stage);
        } else {
          this.state = "final";
          this.timer = 0;
          this.damage = 7;
        }
      }
    }
    this.syncMesh();
  }

  syncMesh() {
    this.mesh.position.set(this.center.x, 38, this.center.z);
    this.mesh.scale.set(this.radius, 1, this.radius);
    this.mesh.material.opacity = this.state === "shrink" ? 0.17 : 0.12;
  }

  outside(x, z) {
    return Math.hypot(x - this.center.x, z - this.center.z) > this.radius;
  }
}

/* ================================================================
   Boot
   ================================================================ */
function nextFrame() {
  return new Promise(resolve => requestAnimationFrame(() => resolve()));
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function setLoad(pct, text) {
  UI.loadFill.style.width = `${pct}%`;
  if (text) UI.loadText.textContent = text;
}

async function boot() {
  try {
    setLoad(6, "BOOTING RENDERER");
    await nextFrame();
    initRenderer();
    setLoad(18, "CARVING THE ISLAND");
    await nextFrame();
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.04, 1200);
    camera.rotation.order = "YXZ";
    scene.add(camera);

    world = new World(scene, renderer);
    setLoad(52, "PLACING COMPOUNDS");
    await nextFrame();

    createWeaponModels();
    setLoad(68, "DEPLOYING OPERATORS");
    await nextFrame();

    createBots();
    zone = new ZoneSystem(scene);
    zone.onEvent = evt => {
      announce(`ZONE ${evt.stage + 1} CLOSING`, "MOVE TO THE SAFE AREA", 2800);
      audio.zoneAlert();
    };
    buildCompass();
    setupUI();
    setupInput();
    loadSensitivity();
    window.__ISLAND = { game, player, bots, weapons, world, zone, camera, scene, renderer, startGame, tryFire, switchWeapon };
    setLoad(94, "FINALIZING DROP");
    await delay(240);
    setLoad(100, "READY");
    await delay(260);
    UI.loading.classList.add("hidden");
    UI.menu.classList.remove("hidden");
    game.mode = "menu";
    game.lastTs = performance.now() / 1000;
    if (matchMedia("(pointer: coarse)").matches) UI.mobileNotice.classList.remove("hidden");
    if (AUTOSTART) setTimeout(() => startGame(false, SKIP_INTRO), 120);
    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    UI.loading.classList.add("hidden");
    UI.fatal.classList.remove("hidden");
    UI.fatalText.textContent = `3D renderer failed to start: ${err && err.message ? err.message : err}`;
  }
}

function initRenderer() {
  renderer = new THREE.WebGLRenderer({
    canvas: UI.canvas,
    antialias: true,
    powerPreference: "high-performance",
    stencil: false
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  window.addEventListener("resize", onResize);
}

function onResize() {
  if (!camera || !renderer) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
  renderer.setSize(window.innerWidth, window.innerHeight);
}

/* ================================================================
   Weapons
   ================================================================ */
function makeGlowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,240,1)");
  g.addColorStop(0.15, "rgba(255,225,150,.95)");
  g.addColorStop(0.4, "rgba(255,160,60,.45)");
  g.addColorStop(1, "rgba(255,120,20,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function weaponMat(color, roughness = 0.55, metalness = 0.35) {
  const c = new THREE.Color(color);
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive: c.clone().multiplyScalar(0.1),
    emissiveIntensity: 0.65
  });
}

function addBox(parent, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addCylinder(parent, radius, length, mat, x, y, z, axis = "z", segments = 10) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, segments), mat);
  m.position.set(x, y, z);
  if (axis === "z") m.rotation.x = Math.PI / 2;
  else if (axis === "x") m.rotation.z = Math.PI / 2;
  parent.add(m);
  return m;
}

function createWeaponModels() {
  glowTexture = makeGlowTexture();
  weaponRoot = new THREE.Group();
  weaponRoot.renderOrder = 8;
  camera.add(weaponRoot);
  const weaponLight = new THREE.PointLight(0xffe8cc, 1.8, 2.4, 2);
  weaponLight.position.set(0.12, 0.22, 0.08);
  camera.add(weaponLight);

  weapons.m416.model = buildM416();
  weapons.kar98.model = buildKar98();
  weapons.m416.muzzle = weapons.m416.model.userData.muzzle;
  weapons.kar98.muzzle = weapons.kar98.model.userData.muzzle;
  weapons.m416.model.visible = true;
  weapons.kar98.model.visible = false;
  weaponRoot.visible = false;
  for (const key of Object.keys(weapons)) {
    weaponRoot.add(weapons[key].model);
    const w = weapons[key];
    w.flash = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xffdf9e,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthTest: false,
      depthWrite: false
    }));
    w.flash.scale.set(0.34, 0.34, 1);
    w.flash.visible = false;
    w.flash.renderOrder = 12;
    w.muzzle.add(w.flash);
  }
}

function buildM416() {
  const g = new THREE.Group();
  const black = weaponMat(0x424c45, 0.5, 0.35);
  const dark = weaponMat(0x2a332d, 0.42, 0.42);
  const tan = weaponMat(0xaf9670, 0.78, 0.06);
  const steel = weaponMat(0x727b74, 0.35, 0.6);
  const rubber = weaponMat(0x2b302b, 0.9, 0.03);

  addBox(g, 0.115, 0.13, 0.43, black, 0, 0, -0.01);
  addBox(g, 0.092, 0.1, 0.34, tan, 0, 0.004, -0.36);
  addBox(g, 0.055, 0.055, 0.25, dark, 0, 0.018, -0.61);
  addCylinder(g, 0.019, 0.18, steel, 0, 0.018, -0.76);
  addCylinder(g, 0.028, 0.07, dark, 0, 0.018, -0.86);
  addBox(g, 0.09, 0.22, 0.13, dark, 0, -0.15, -0.04, -0.22);
  addBox(g, 0.065, 0.16, 0.085, rubber, 0, -0.125, 0.12, 0.3);
  addBox(g, 0.05, 0.05, 0.18, steel, 0, 0.028, 0.24);
  addBox(g, 0.25, 0.055, 0.09, tan, 0, -0.002, -0.21);
  addBox(g, 0.032, 0.055, 0.035, dark, 0, 0.088, 0.06);
  addBox(g, 0.045, 0.085, 0.035, dark, 0, 0.1, -0.5);
  addBox(g, 0.055, 0.022, 0.3, steel, 0, 0.067, -0.08);
  addBox(g, 0.042, 0.03, 0.06, steel, 0.064, 0.025, -0.02);
  addBox(g, 0.06, 0.075, 0.04, dark, 0, -0.045, 0.19);
  // Compact skeleton stock + butt plate.
  addBox(g, 0.065, 0.065, 0.17, black, 0, 0.008, 0.31);
  addBox(g, 0.085, 0.12, 0.035, black, 0, -0.004, 0.405);
  addBox(g, 0.05, 0.03, 0.14, dark, 0, -0.055, 0.3, 0.16);
  // Front sight ears.
  addBox(g, 0.012, 0.06, 0.03, dark, -0.027, 0.1, -0.48);
  addBox(g, 0.012, 0.06, 0.03, dark, 0.027, 0.1, -0.48);

  // Gloved hand at the grip, sized small enough to stay out of the sight line.
  const glove = weaponMat(0x33372f, 0.92, 0.02);
  addBox(g, 0.095, 0.085, 0.12, glove, 0.042, -0.125, 0.075, 0.18, 0, 0.1);
  addBox(g, 0.05, 0.045, 0.075, glove, 0.012, -0.09, 0.055, 0.18);
  addBox(g, 0.105, 0.065, 0.11, glove, -0.006, -0.035, -0.295, 0.12);

  g.scale.setScalar(0.36);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.018, -0.92);
  g.add(muzzle);
  g.userData.muzzle = muzzle;
  g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return g;
}

function buildKar98() {
  const g = new THREE.Group();
  const wood = weaponMat(0x81562f, 0.78, 0.04);
  const woodDark = weaponMat(0x5a3a20, 0.84, 0.04);
  const steel = weaponMat(0x3b413c, 0.38, 0.6);
  const dark = weaponMat(0x1d211e, 0.46, 0.45);
  const glass = new THREE.MeshStandardMaterial({ color: 0x15252b, roughness: 0.16, metalness: 0.7 });

  addBox(g, 0.085, 0.115, 0.82, wood, 0, -0.015, 0.07);
  addBox(g, 0.09, 0.14, 0.3, woodDark, 0, -0.035, 0.39);
  addBox(g, 0.078, 0.088, 0.27, steel, 0, 0.025, -0.19);
  addBox(g, 0.088, 0.09, 0.22, dark, 0, 0.018, 0.17);
  addCylinder(g, 0.018, 0.56, steel, 0, 0.03, -0.59);
  addBox(g, 0.036, 0.045, 0.205, dark, 0.06, 0.008, 0.05, 0, 0, -0.3);
  addCylinder(g, 0.041, 0.25, dark, 0, 0.132, -0.08);
  addCylinder(g, 0.047, 0.035, dark, 0, 0.132, -0.205);
  addCylinder(g, 0.047, 0.035, dark, 0, 0.132, 0.045);
  addCylinder(g, 0.033, 0.012, glass, 0, 0.132, -0.222);
  addBox(g, 0.02, 0.055, 0.04, dark, 0, 0.085, -0.13);
  addBox(g, 0.02, 0.055, 0.04, dark, 0, 0.085, -0.02);
  addBox(g, 0.028, 0.075, 0.035, dark, 0, 0.085, -0.46);
  addBox(g, 0.05, 0.05, 0.12, steel, 0.055, 0.035, 0.18, 0, 0, -0.55);

  g.scale.setScalar(0.4);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.03, -0.92);
  g.add(muzzle);
  g.userData.muzzle = muzzle;
  g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return g;
}

/* ================================================================
   Bots
   ================================================================ */
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function createBots() {
  const groups = [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11], [12, 13, 14, 15], [16, 17, 18]];
  const counts = [3, 2, 3, 2, 2];
  const spawns = [];
  groups.forEach((group, i) => {
    const picks = shuffle(group.slice()).slice(0, counts[i]);
    for (const idx of picks) spawns.push(world.botSpawns[idx]);
  });
  const hooks = {
    onBotShot: onBotShot,
    onDeath: onBotDeath
  };
  spawns.forEach((spawn, i) => {
    const bot = new Bot(scene, world, spawn, i, hooks);
    bot.nextShot = 8 + Math.random() * 3;
    bots.push(bot);
  });
}

function onBotShot(bot, muzzle, end, hit, damage) {
  if (game.mode !== "playing" || !player.alive) return;
  spawnTracer(muzzle, end, 0xffbd72, 0.07, 0.52);
  audio.distantShot();
  if (hit) {
    spawnImpact(end, "blood");
    damagePlayer(damage, "bot");
  }
}

function onBotDeath(bot, info) {
  if (info.weapon === "ZONE") {
    addKillFeed("ZONE", bot.name, "BLUE ZONE", false);
  } else {
    game.kills++;
    addKillFeed("YOU", bot.name, info.weapon, info.headshot);
    audio.kill();
  }
  UI.aliveCount.textContent = String(bots.filter(b => b.alive).length + 1);
  UI.killCount.textContent = String(game.kills);
  if (bots.every(b => !b.alive) && !game.pendingEnd && player.alive) {
    queueEnd(true);
  }
}

/* ================================================================
   Match flow
   ================================================================ */
function startGame(withPointerLock, skipIntro = false) {
  if (game.mode !== "menu") return;
  audio.resume();
  UI.menu.classList.add("hidden");
  UI.pause.classList.add("hidden");
  UI.endScreen.classList.add("hidden");
  UI.hud.classList.remove("hidden");
  UI.bigMapWrap.classList.add("hidden");
  UI.chutePanel.classList.remove("show");
  UI.healPanel.classList.remove("show");
  game.mapOpen = false;
  game.mode = "playing";
  game.matchTime = 0;
  game.kills = 0;
  game.damageDealt = 0;
  game.shotsFired = 0;
  game.pendingEnd = false;
  game.won = false;
  game.endTimer = 0;
  game.graceUntil = 7;
  game.lowHealthPulse = 0;
  game.mapAccum = 0;
  uiCache.health = -1;
  uiCache.armor = -1;
  uiCache.ammo = -1;
  uiCache.reserve = -1;
  uiCache.weapon = "";
  uiCache.alive = -1;
  uiCache.kills = -1;

  const requested = parseInt(params.get("spawn"), 10);
  const spawnIndex = Number.isFinite(requested)
    ? clamp(requested, 0, world.spawnPoints.length - 1)
    : AUTOSTART ? 0 : Math.floor(Math.random() * world.spawnPoints.length);
  const spawn = world.spawnPoints[spawnIndex];
  const ground = world.heightAt(spawn.x, spawn.z);

  player.pos.set(spawn.x, ground + (skipIntro ? 0.02 : 38), spawn.z);
  player.vel.set(0, 0, 0);
  let nearestFlat = world.flats[0];
  let nearestDist = Infinity;
  for (const f of world.flats) {
    const d = Math.hypot(f.x - spawn.x, f.z - spawn.z);
    if (d < nearestDist) { nearestDist = d; nearestFlat = f; }
  }
  player.yaw = Math.atan2(-(nearestFlat.x - spawn.x), -(nearestFlat.z - spawn.z));
  player.pitch = -0.08;
  player.alive = true;
  player.health = 100;
  player.armor = 100;
  player.meds = 3;
  player.onGround = skipIntro;
  player.crouched = false;
  player.crouchAmount = 0;
  player.sprinting = false;
  player.ads = false;
  player.adsAmount = 0;
  player.parachute = !skipIntro;
  player.chuteStartY = player.pos.y;
  player.swimming = false;
  player.healing = false;
  player.healTimer = 0;
  player.damageFlash = 0;
  player.shake = 0;
  player.bobPhase = 0;
  player.recoilPitch = 0;
  player.recoilYaw = 0;
  player.weaponKick = 0;
  player.swayX = 0;
  player.swayY = 0;
  player.stepTimer = 0;
  player.zoneAcc = 0;
  player.scoped = false;

  for (const key of Object.keys(weapons)) {
    const w = weapons[key];
    w.ammo = w.magSize;
    w.reserve = key === "m416" ? 150 : 35;
    w.reloading = false;
    w.reloadRemaining = 0;
    w.nextFire = 0;
    w.autoReloadAt = 0;
  }
  currentWeaponKey = "m416";
  weapons.m416.model.visible = true;
  weapons.kar98.model.visible = false;
  weaponRoot.visible = !player.parachute;
  UI.scopeOverlay.classList.remove("show");
  UI.chutePanel.classList.toggle("show", player.parachute);
  UI.compassStrip.style.transform = "translateX(0)";
  refreshWeaponUI();
  zone.reset();

  for (const bot of bots) {
    bot.nextShot = 8 + Math.random() * 3;
  }

  if (skipIntro) {
    player.pos.y = ground;
    landPlayer(true);
    announce("BOOTS ON THE GROUND", `${spawn.name} — 12 HOSTILES REMAIN`, 2200);
  } else {
    announce("DROP IN", "STEER WITH WASD — LOOK WITH MOUSE", 2200);
  }

  game.lastTs = performance.now() / 1000;
  if (withPointerLock) requestPointerLock();
}

function landPlayer(silent = false) {
  if (!player.parachute) return;
  player.parachute = false;
  const ground = world.heightAt(player.pos.x, player.pos.z);
  player.pos.y = Math.max(ground, -0.25);
  player.vel.set(0, 0, 0);
  player.onGround = true;
  player.chuteStartY = player.pos.y;
  UI.chutePanel.classList.remove("show");
  weaponRoot.visible = true;
  if (!silent) {
    audio.land();
    player.shake = 0.35;
    announce("LANDED", "CLEAR THE COMPOUND. WATCH THE BLUE ZONE.", 2200);
  }
}

function queueEnd(won) {
  if (game.mode !== "playing" || game.pendingEnd) return;
  game.pendingEnd = true;
  game.mode = "ending";
  game.endTimer = won ? 1.8 : 1.15;
  game.won = won;
  mouse.left = false;
  mouse.right = false;
  UI.bigMapWrap.classList.add("hidden");
  game.mapOpen = false;
  if (document.pointerLockElement) document.exitPointerLock();
  if (won) {
    announce("WINNER WINNER CHICKEN DINNER", "THE ISLAND IS YOURS", 4000);
    audio.kill();
  } else {
    announce("YOU DIED", "BETTER LUCK NEXT DROP", 4000);
  }
}

function showEnd(won) {
  game.mode = "ended";
  UI.hud.classList.add("hidden");
  UI.scopeOverlay.classList.remove("show");
  UI.blueVignette.style.opacity = "0";
  UI.damageVignette.style.opacity = "0";
  UI.zoneWarning.classList.remove("show");
  UI.endScreen.classList.remove("hidden");
  UI.endScreen.classList.toggle("lost", !won);
  UI.endKicker.innerHTML = won ? "<i></i> MATCH COMPLETE // VICTORY" : "<i></i> MATCH COMPLETE // ELIMINATED";
  UI.endTitle.innerHTML = won
    ? "WINNER<br><em>WINNER</em><br>CHICKEN DINNER"
    : "BETTER LUCK<br><em>NEXT DROP</em>";
  UI.endSub.textContent = won
    ? "Last operator standing. The island is yours."
    : "You were eliminated. The blue zone waits for no one.";
  const aliveBots = bots.filter(b => b.alive).length;
  UI.endPlace.textContent = won ? "#1" : `#${aliveBots + 1}`;
  UI.endKills.textContent = String(game.kills);
  UI.endDamage.textContent = String(Math.round(game.damageDealt));
  UI.endTime.textContent = formatTime(game.matchTime);
}

function pauseGame() {
  if (game.mode !== "playing") return;
  game.mode = "paused";
  mouse.left = false;
  mouse.right = false;
  for (const k of Object.keys(keys)) keys[k] = false;
  UI.pause.classList.remove("hidden");
  UI.pauseKills.textContent = String(game.kills);
  UI.pauseAlive.textContent = String(bots.filter(b => b.alive).length + 1);
  UI.pauseTime.textContent = formatTime(game.matchTime);
  if (game.mapOpen) toggleMap(false);
  if (document.pointerLockElement) document.exitPointerLock();
}

function resumeGame() {
  if (game.mode !== "paused") return;
  UI.pause.classList.add("hidden");
  game.mode = "playing";
  game.lastTs = performance.now() / 1000;
  requestPointerLock();
}

/* ================================================================
   Input
   ================================================================ */
function setupInput() {
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", () => {
    for (const k of Object.keys(keys)) keys[k] = false;
    mouse.left = false;
    mouse.right = false;
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && game.mode === "playing") pauseGame();
  });
  UI.canvas.addEventListener("mousedown", onMouseDown);
  window.addEventListener("mouseup", onMouseUp);
  document.addEventListener("mousemove", onMouseMove);
  UI.canvas.addEventListener("contextmenu", e => e.preventDefault());
  UI.canvas.addEventListener("wheel", e => {
    if (game.mode !== "playing") return;
    e.preventDefault();
    switchWeapon(currentWeaponKey === "m416" ? "kar98" : "m416");
  }, { passive: false });
  document.addEventListener("pointerlockchange", () => {
    if (document.pointerLockElement !== UI.canvas && game.mode === "playing") {
      pauseGame();
    }
  });
  document.addEventListener("pointerlockerror", () => {
    announce("MOUSE CAPTURE BLOCKED", "CLICK THE GAME TO RETRY", 2600);
  });
}

function onKeyDown(e) {
  if (e.code === "Escape") {
    if (game.mapOpen) {
      toggleMap(false);
      e.preventDefault();
      return;
    }
    if (game.mode === "playing") {
      pauseGame();
      e.preventDefault();
    }
    return;
  }
  if (e.code === "KeyN") {
    toggleMute();
    return;
  }
  if (game.mode !== "playing") return;
  if (e.code === "Space" || e.code === "Tab") e.preventDefault();
  keys[e.code] = true;
  if (e.repeat) return;
  switch (e.code) {
    case "KeyM":
      toggleMap();
      e.preventDefault();
      break;
    case "KeyR":
      startReload();
      break;
    case "KeyH":
      useMed();
      break;
    case "Digit1":
      switchWeapon("m416");
      break;
    case "Digit2":
      switchWeapon("kar98");
      break;
    case "Space":
      if (player.onGround && !player.parachute && !player.swimming) {
        player.vel.y = 7.1;
        player.onGround = false;
      }
      break;
  }
}

function onKeyUp(e) {
  keys[e.code] = false;
}

function onMouseDown(e) {
  if (game.mode !== "playing") return;
  const locked = document.pointerLockElement === UI.canvas;
  if (!locked && !AUTOSTART) {
    requestPointerLock();
    return;
  }
  if (e.button === 0) {
    mouse.left = true;
    tryFire();
  } else if (e.button === 2) {
    mouse.right = true;
    e.preventDefault();
  }
}

function onMouseUp(e) {
  if (e.button === 0) mouse.left = false;
  if (e.button === 2) mouse.right = false;
}

function onMouseMove(e) {
  if (game.mode !== "playing") return;
  if (document.pointerLockElement !== UI.canvas && !AUTOSTART) return;
  const zoomScale = camera.fov / 76;
  const dx = e.movementX || 0;
  const dy = e.movementY || 0;
  const sens = game.sensitivity * 0.00215 * zoomScale;
  player.yaw -= dx * sens;
  player.pitch -= dy * sens;
  player.pitch = clamp(player.pitch, -1.42, 1.42);
  player.swayX = clamp(player.swayX - dx * 0.00022, -0.02, 0.02);
  player.swayY = clamp(player.swayY - dy * 0.00018, -0.015, 0.015);
}

function requestPointerLock() {
  if (AUTOSTART) return;
  if (document.pointerLockElement === UI.canvas) return;
  try {
    const p = UI.canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
  } catch (err) {
    console.warn("Pointer lock failed", err);
  }
}

function toggleMap(force) {
  if (game.mode !== "playing") return;
  const next = typeof force === "boolean" ? force : !game.mapOpen;
  game.mapOpen = next;
  UI.bigMapWrap.classList.toggle("hidden", !next);
  if (next) {
    drawMap(UI.bigMap, true);
    audio.ui();
  }
}

function toggleMute() {
  const muted = audio.toggleMute();
  UI.muteSlash.style.display = muted ? "" : "none";
  UI.muteWave.style.display = muted ? "none" : "";
  if (game.mode === "playing") announce(muted ? "AUDIO MUTED" : "AUDIO ON", "PRESS N TO TOGGLE", 1300);
}

/* ================================================================
   Player update
   ================================================================ */
function updatePlayer(dt) {
  if (!player.alive) return;

  const forwardX = -Math.sin(player.yaw);
  const forwardZ = -Math.cos(player.yaw);
  const rightX = Math.cos(player.yaw);
  const rightZ = -Math.sin(player.yaw);
  const ix = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const iz = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);

  tmpF.set(forwardX * iz + rightX * ix, 0, forwardZ * iz + rightZ * ix);
  if (tmpF.lengthSq() > 1) tmpF.normalize();

  player.crouched = !!keys.KeyC && !player.parachute;
  player.crouchAmount = damp(player.crouchAmount, player.crouched ? 1 : 0, 12, dt);
  player.ads = !!mouse.right && !player.parachute && !player.sprinting && !player.healing && !player.swimming && game.mode === "playing";
  player.adsAmount = damp(player.adsAmount, player.ads ? 1 : 0, 13, dt);
  player.sprinting = !!(keys.ShiftLeft || keys.ShiftRight) && iz > 0 && !player.crouched && !player.ads && !player.healing && !player.parachute;

  if (player.parachute) {
    const steerSpeed = 7.2;
    player.vel.x = damp(player.vel.x, tmpF.x * steerSpeed, 2.8, dt);
    player.vel.z = damp(player.vel.z, tmpF.z * steerSpeed, 2.8, dt);
    player.pos.x += player.vel.x * dt;
    player.pos.z += player.vel.z * dt;
    world.resolveCircle(player.pos, 0.36, 1.7);
    player.pos.y -= 8.6 * dt;
    const ground = world.heightAt(player.pos.x, player.pos.z);
    if (player.pos.y <= ground + 0.08) landPlayer(false);
    return;
  }

  let speed = 5.15;
  if (player.crouched) speed = 2.65;
  else if (player.sprinting) speed = 7.45;
  else if (player.ads) speed = 2.6;
  if (player.healing) speed *= 0.36;

  const groundBefore = world.heightAt(player.pos.x, player.pos.z);
  player.swimming = groundBefore < -0.45 && player.pos.y < 0.8;

  if (player.swimming) {
    speed = 2.2;
    player.vel.x = damp(player.vel.x, tmpF.x * speed, 4.5, dt);
    player.vel.z = damp(player.vel.z, tmpF.z * speed, 4.5, dt);
    player.vel.y = 0;
    player.pos.x += player.vel.x * dt;
    player.pos.z += player.vel.z * dt;
    world.resolveCircle(player.pos, 0.36, 1.7);
    player.pos.y = damp(player.pos.y, 0.28, 5.5, dt);
    player.onGround = false;
    player.bobPhase += dt * 3;
  } else {
    const accel = player.onGround ? 15 : 3.6;
    player.vel.x = damp(player.vel.x, tmpF.x * speed, accel, dt);
    player.vel.z = damp(player.vel.z, tmpF.z * speed, accel, dt);
    player.vel.y -= 24 * dt;

    player.pos.x += player.vel.x * dt;
    player.pos.z += player.vel.z * dt;
    const r = Math.hypot(player.pos.x, player.pos.z);
    if (r > 239) {
      player.pos.x *= 239 / r;
      player.pos.z *= 239 / r;
    }
    world.resolveCircle(player.pos, 0.36, 1.7);
    const ground = world.heightAt(player.pos.x, player.pos.z);
    player.pos.y += player.vel.y * dt;

    if (player.pos.y <= ground) {
      const landingSpeed = -player.vel.y;
      player.pos.y = ground;
      player.vel.y = 0;
      if (!player.onGround && landingSpeed > 5) player.shake = Math.min(0.35, landingSpeed * 0.025);
      player.onGround = true;
    } else if (player.pos.y > ground + 0.12) {
      player.onGround = false;
    }

    const horizontal = Math.hypot(player.vel.x, player.vel.z);
    if (player.onGround && horizontal > 0.7) {
      player.bobPhase += dt * (4.7 + horizontal * 0.82);
      player.stepTimer -= dt;
      if (player.stepTimer <= 0) {
        audio.step(player.sprinting);
        player.stepTimer = player.sprinting ? 0.31 : 0.44;
      }
    }
  }

  player.damageFlash = Math.max(0, player.damageFlash - dt * 1.75);
  player.shake = damp(player.shake, 0, 8, dt);
  player.recoilPitch = damp(player.recoilPitch, 0, 8.5, dt);
  player.recoilYaw = damp(player.recoilYaw, 0, 8.5, dt);
  player.swayX = damp(player.swayX, 0, 5, dt);
  player.swayY = damp(player.swayY, 0, 5, dt);
  player.weaponKick = damp(player.weaponKick, 0, 14, dt);
}

function updateCamera(dt) {
  if (!camera) return;
  const bobAmount = player.onGround && !player.parachute ? Math.min(1, Math.hypot(player.vel.x, player.vel.z) / 6) : 0;
  const bob = Math.sin(player.bobPhase) * 0.026 * bobAmount + Math.sin(player.bobPhase * 2) * 0.011 * bobAmount;
  const eye = 1.72 - player.crouchAmount * 0.58 + bob;
  camera.position.set(player.pos.x, player.pos.y + eye, player.pos.z);
  const roll = (keys.KeyD ? -1 : 0) + (keys.KeyA ? 1 : 0);
  camera.rotation.set(
    player.pitch + player.recoilPitch,
    player.yaw + player.recoilYaw,
    roll * 0.006 + (Math.random() - 0.5) * player.shake * 0.03,
    "YXZ"
  );
  let targetFov = 76;
  if (player.parachute) targetFov = 82;
  else if (player.adsAmount > 0.01) {
    const w = weapons[currentWeaponKey];
    targetFov = lerp(76, w.fovAds, player.adsAmount);
  }
  const nextFov = damp(camera.fov, targetFov, 10, dt);
  if (Math.abs(nextFov - camera.fov) > 0.005) {
    camera.fov = nextFov;
    camera.updateProjectionMatrix();
  }
}

/* ================================================================
   Weapons / shooting
   ================================================================ */
function currentWeapon() {
  return weapons[currentWeaponKey];
}

function calculateSpread() {
  const w = currentWeapon();
  let spread = lerp(w.spreadHip, w.spreadAds, player.adsAmount);
  const move = clamp(Math.hypot(player.vel.x, player.vel.z) / 6, 0, 1.35);
  spread += move * w.moveSpread * (1 - player.adsAmount * 0.6);
  if (!player.onGround && !player.swimming) spread += 2.4;
  if (player.crouched) spread *= 0.72;
  return spread;
}

function updateWeaponState(dt) {
  const w = currentWeapon();
  if (w.reloading) {
    w.reloadRemaining -= dt;
    if (w.reloadRemaining <= 0) finishReload();
  }
  if (w.autoReloadAt && game.matchTime >= w.autoReloadAt && w.ammo <= 0 && !w.reloading) {
    w.autoReloadAt = 0;
    startReload();
  }
  if (mouse.left && w.auto && game.mode === "playing" && !game.mapOpen) tryFire();

  if (player.healing) {
    player.healTimer -= dt;
    if (player.healTimer <= 0) {
      player.healing = false;
      player.health = Math.min(100, player.health + 65);
      player.meds = Math.max(0, player.meds - 1);
      audio.heal();
      UI.healPanel.classList.remove("show");
      updateVitals();
      announce("HEALED", "FIRST AID APPLIED", 1200);
    }
  }
}

function tryFire() {
  if (game.mode !== "playing" || game.mapOpen || !player.alive || player.parachute || player.healing || player.swimming) return;
  const w = currentWeapon();
  if (w.reloading) return;
  const now = game.matchTime;
  if (now < w.nextFire) return;
  if (w.ammo <= 0) {
    audio.empty();
    w.nextFire = now + 0.25;
    if (w.reserve > 0) startReload();
    return;
  }

  w.ammo--;
  w.nextFire = now + w.fireInterval;
  game.shotsFired++;
  audio.shot(w.audioKind);

  const adsScale = 1 - player.adsAmount * 0.35;
  player.recoilPitch += w.recoilPitch * adsScale * (player.crouched ? 0.8 : 1);
  player.recoilYaw += (Math.random() - 0.5) * w.recoilYaw * 2;
  player.weaponKick = Math.min(1, player.weaponKick + (w.key === "kar98" ? 1.3 : 0.8));
  player.shake = Math.min(0.45, player.shake + (w.key === "kar98" ? 0.16 : 0.045));
  game.muzzleTimer = 0.045;
  w.flash.visible = true;
  w.flash.material.rotation = Math.random() * TAU;
  w.flash.scale.setScalar(0.27 + Math.random() * 0.15);

  if (w.ammo <= 0) w.autoReloadAt = now + 0.42;
  resolveShot(w);
  updateAmmo();
}

function resolveShot(w) {
  camera.updateMatrixWorld(true);
  const origin = camera.getWorldPosition(new THREE.Vector3());
  const dir = camera.getWorldDirection(new THREE.Vector3());
  const spreadRad = THREE.MathUtils.degToRad(calculateSpread());
  if (spreadRad > 0.0001) {
    const right = new THREE.Vector3().crossVectors(dir, camera.up).normalize();
    const up = new THREE.Vector3().crossVectors(right, dir).normalize();
    const angle = spreadRad * Math.sqrt(Math.random());
    const phi = Math.random() * TAU;
    dir.addScaledVector(right, Math.cos(phi) * angle).addScaledVector(up, Math.sin(phi) * angle).normalize();
  }

  const env = world.rayEnvironment(origin, dir, 320);
  let hitDist = env ? env.distance : 320;
  let hitBot = null;
  let hitPart = null;
  let hitPoint = env ? env.point.clone() : origin.clone().addScaledVector(dir, 320);

  for (const bot of bots) {
    if (!bot.alive || bot.removed) continue;
    for (const sphere of bot.getHitSpheres()) {
      const t = raySphere(origin, dir, sphere.x, sphere.y, sphere.z, sphere.r);
      if (t !== null && t > 0.18 && t < hitDist) {
        hitDist = t;
        hitBot = bot;
        hitPart = sphere.part;
        hitPoint = origin.clone().addScaledVector(dir, t);
      }
    }
  }

  if (hitBot) {
    if (hitPart === "body" && hitPoint.y > hitBot.pos.y + 1.45) hitPart = "head";
    const head = hitPart === "head";
    const leg = hitPart === "legs";
    const multiplier = head ? 2.15 : leg ? 0.72 : 1;
    const distFalloff = hitDist > 110 ? 0.85 : 1;
    const damage = w.damage * multiplier * distFalloff;
    game.damageDealt += Math.min(damage, hitBot.health);
    spawnImpact(hitPoint, "blood");
    spawnTracer(getMuzzleWorld(), hitPoint, 0xffd28a, 0.09, 0.8);
    showHitmarker(head);
    audio.hit(head);
    hitBot.takeDamage(damage, hitPart, w.name);
  } else {
    spawnTracer(getMuzzleWorld(), hitPoint, 0xffd28a, 0.08, 0.76);
    if (env) {
      spawnImpact(hitPoint, env.type);
    }
  }
  updateAmmo();
}

function getMuzzleWorld() {
  const w = currentWeapon();
  const v = new THREE.Vector3();
  if (w.muzzle) w.muzzle.getWorldPosition(v);
  else camera.getWorldPosition(v);
  return v;
}

function raySphere(origin, dir, cx, cy, cz, radius) {
  const ox = cx - origin.x;
  const oy = cy - origin.y;
  const oz = cz - origin.z;
  const tca = ox * dir.x + oy * dir.y + oz * dir.z;
  if (tca < 0) return null;
  const d2 = ox * ox + oy * oy + oz * oz - tca * tca;
  const r2 = radius * radius;
  if (d2 > r2) return null;
  const thc = Math.sqrt(r2 - d2);
  const t = tca - thc;
  return t > 0 ? t : tca + thc;
}

function startReload() {
  if (game.mode !== "playing" || player.parachute) return;
  const w = currentWeapon();
  if (w.reloading || w.ammo >= w.magSize || w.reserve <= 0) return;
  w.reloading = true;
  w.reloadRemaining = w.reloadTime;
  w.autoReloadAt = 0;
  audio.reload();
  UI.fireMode.textContent = "RELOADING";
  UI.fireMode.style.color = "var(--amber)";
  announce("RELOADING", w.name.toUpperCase(), 700);
}

function finishReload() {
  const w = currentWeapon();
  w.reloading = false;
  const need = w.magSize - w.ammo;
  const take = Math.min(need, w.reserve);
  w.ammo += take;
  w.reserve -= take;
  w.reloadRemaining = 0;
  w.nextFire = game.matchTime + 0.18;
  UI.fireMode.style.color = "";
  updateAmmo();
  refreshWeaponMeta();
}

function switchWeapon(key) {
  if (key === currentWeaponKey || !weapons[key] || game.mode !== "playing") return;
  const old = currentWeapon();
  old.reloading = false;
  old.reloadRemaining = 0;
  old.flash.visible = false;
  old.model.visible = false;
  currentWeaponKey = key;
  const w = weapons[key];
  w.model.visible = true;
  w.nextFire = game.matchTime + 0.35;
  w.flash.visible = false;
  player.adsAmount = 0;
  player.ads = false;
  player.scoped = false;
  UI.scopeOverlay.classList.remove("show");
  audio.ui();
  refreshWeaponUI();
}

function useMed() {
  if (game.mode !== "playing" || !player.alive || player.healing || player.parachute) return;
  if (player.meds <= 0 || player.health >= 100) {
    announce(player.meds <= 0 ? "NO FIRST AID" : "HEALTH IS FULL", "", 1000);
    return;
  }
  player.healing = true;
  player.healTimer = player.healDuration;
  UI.healPanel.classList.add("show");
  UI.healFill.style.width = "0%";
  audio.heal();
}

function damagePlayer(amount, source) {
  if (game.mode !== "playing" || !player.alive) return;
  let dmg = amount;
  if (source !== "zone" && player.armor > 0) {
    const absorb = Math.min(player.armor, dmg * 0.5);
    player.armor -= absorb;
    dmg -= absorb;
  }
  player.health -= dmg;
  player.damageFlash = Math.min(1, player.damageFlash + (source === "zone" ? 0.16 : 0.62));
  player.shake = Math.min(0.5, player.shake + (source === "zone" ? 0.03 : 0.12));
  if (source !== "zone") audio.hurt();
  updateVitals();
  if (player.health <= 0) {
    player.health = 0;
    player.alive = false;
    player.healing = false;
    UI.healPanel.classList.remove("show");
    queueEnd(false);
  }
}

/* ================================================================
   Bots & zone
   ================================================================ */
function updateBots(dt) {
  const zoneInfo = { center: zone.center, radius: zone.radius };
  for (const bot of bots) {
    if (FREEZE) continue;
    bot.update(dt, player, zoneInfo, game.matchTime);
    if (!bot.alive) continue;
    if (zone.outside(bot.pos.x, bot.pos.z)) {
      bot.zoneAcc = (bot.zoneAcc || 0) + dt * zone.damage;
      if (bot.zoneAcc >= 0.9) {
        bot.zoneAcc = 0;
        bot.takeDamage(1.3, "body", "ZONE");
      }
    } else {
      bot.zoneAcc = 0;
    }
  }
}

function updateZoneDamage(dt) {
  const outside = zone.outside(player.pos.x, player.pos.z);
  UI.zoneWarning.classList.toggle("show", outside);
  UI.zonePanel.classList.toggle("outside", outside);
  UI.blueVignette.style.opacity = outside ? "0.85" : "0";
  if (!outside || !player.alive) {
    player.zoneAcc = 0;
    return;
  }
  player.zoneAcc += dt * zone.damage;
  if (player.zoneAcc >= 1) {
    player.zoneAcc = 0;
    damagePlayer(1.1, "zone");
  }
}

/* ================================================================
   Effects
   ================================================================ */
function addEffect(obj, life, updateFn) {
  scene.add(obj);
  game.effects.push({ obj, life, max: life, update: updateFn });
}

function spawnTracer(from, to, color, life, opacity) {
  const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  const line = new THREE.Line(geo, mat);
  line.frustumCulled = false;
  addEffect(line, life, e => {
    e.obj.material.opacity = opacity * (e.life / e.max);
  });
}

function spawnImpact(point, type) {
  const palette = {
    blood: 0xa82a20,
    terrain: 0xb5a276,
    wall: 0xffbc6d,
    water: 0xa8ddeb,
    air: 0x777777
  };
  const color = palette[type] || palette.terrain;
  const count = type === "blood" ? 9 : 7;
  const positions = new Float32Array(count * 3);
  const velocities = [];
  for (let i = 0; i < count; i++) {
    positions[i * 3] = point.x;
    positions[i * 3 + 1] = point.y;
    positions[i * 3 + 2] = point.z;
    velocities.push(new THREE.Vector3(
      (Math.random() - 0.5) * 2.2,
      Math.random() * 2.3 + 0.3,
      (Math.random() - 0.5) * 2.2
    ));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color,
    size: type === "blood" ? 0.11 : 0.08,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    sizeAttenuation: true
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  addEffect(points, 0.48, (e, dt) => {
    const attr = e.obj.geometry.attributes.position;
    for (let i = 0; i < count; i++) {
      velocities[i].y -= 8 * dt;
      attr.array[i * 3] += velocities[i].x * dt;
      attr.array[i * 3 + 1] += velocities[i].y * dt;
      attr.array[i * 3 + 2] += velocities[i].z * dt;
    }
    attr.needsUpdate = true;
    e.obj.material.opacity = e.life / e.max;
  });

  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture,
    color,
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  }));
  sprite.position.copy(point);
  sprite.scale.setScalar(type === "blood" ? 0.34 : 0.25);
  addEffect(sprite, 0.14, (e, dt) => {
    e.obj.material.opacity = 0.65 * (e.life / e.max);
    e.obj.scale.multiplyScalar(1 + dt * 2);
  });
}

function updateEffects(dt) {
  for (let i = game.effects.length - 1; i >= 0; i--) {
    const e = game.effects[i];
    e.life -= dt;
    if (e.life <= 0) {
      scene.remove(e.obj);
      if (e.obj.geometry) e.obj.geometry.dispose();
      if (e.obj.material) {
        if (e.obj.material.map && e.obj.material.map !== glowTexture) e.obj.material.map.dispose();
        e.obj.material.dispose();
      }
      game.effects.splice(i, 1);
    } else if (e.update) {
      e.update(e, dt);
    }
  }
}

function showHitmarker(headshot) {
  UI.hitmarker.classList.remove("show", "head");
  void UI.hitmarker.offsetWidth;
  UI.hitmarker.classList.add("show");
  if (headshot) UI.hitmarker.classList.add("head");
}

/* ================================================================
   HUD
   ================================================================ */
const uiCache = {
  health: -1,
  armor: -1,
  ammo: -1,
  reserve: -1,
  weapon: "",
  alive: -1,
  kills: -1
};

function updateVitals() {
  const hp = Math.max(0, Math.ceil(player.health));
  const armor = Math.max(0, Math.ceil(player.armor));
  if (hp !== uiCache.health) {
    uiCache.health = hp;
    UI.healthValue.textContent = String(hp);
    UI.healthFill.style.width = `${hp}%`;
    UI.healthFill.classList.toggle("low", hp <= 45);
    UI.healthFill.classList.toggle("critical", hp <= 20);
  }
  if (armor !== uiCache.armor) {
    uiCache.armor = armor;
    UI.armorValue.textContent = String(armor);
    UI.armorFill.style.width = `${armor}%`;
  }
  UI.medCount.textContent = String(player.meds);
}

function updateAmmo() {
  const w = currentWeapon();
  if (w.ammo !== uiCache.ammo) {
    uiCache.ammo = w.ammo;
    UI.ammoMag.textContent = String(w.ammo);
    UI.ammoMag.classList.toggle("low", w.ammo > 0 && w.ammo <= Math.ceil(w.magSize * 0.2));
    UI.ammoMag.classList.toggle("empty", w.ammo === 0);
    const pips = UI.magPips.children;
    for (let i = 0; i < pips.length; i++) pips[i].classList.toggle("spent", i >= w.ammo);
  }
  if (w.reserve !== uiCache.reserve) {
    uiCache.reserve = w.reserve;
    UI.ammoReserve.textContent = String(w.reserve);
  }
}

function refreshWeaponUI() {
  const w = currentWeapon();
  UI.weaponName.textContent = w.name;
  UI.weaponType.textContent = w.type;
  UI.ammoType.textContent = w.caliber;
  UI.fireMode.textContent = w.auto ? "AUTO" : "BOLT";
  UI.fireMode.style.color = "";
  UI.ammoMag.textContent = String(w.ammo);
  UI.ammoReserve.textContent = String(w.reserve);
  UI.magPips.innerHTML = "";
  const pips = Math.min(w.magSize, 30);
  for (let i = 0; i < pips; i++) {
    const i2 = document.createElement("i");
    UI.magPips.appendChild(i2);
  }
  uiCache.ammo = -1;
  uiCache.reserve = -1;
  updateAmmo();
}

function refreshWeaponMeta() {
  const w = currentWeapon();
  UI.fireMode.textContent = w.reloading ? "RELOADING" : w.auto ? "AUTO" : "BOLT";
  UI.fireMode.style.color = w.reloading ? "var(--amber)" : "";
}

function updateWeapon(dt) {
  if (!weaponRoot) return;
  const w = currentWeapon();
  weaponRoot.visible = game.mode === "playing" || game.mode === "paused" || game.mode === "ending";
  if (player.parachute) weaponRoot.visible = false;
  player.scoped = currentWeaponKey === "kar98" && player.adsAmount > 0.82 && !player.parachute;
  UI.scopeOverlay.classList.toggle("show", player.scoped);
  weaponRoot.visible = weaponRoot.visible && !player.scoped;

  for (const key of Object.keys(weapons)) {
    weapons[key].model.visible = key === currentWeaponKey;
    weapons[key].flash.visible = weapons[key].flash.visible && game.muzzleTimer > 0 && key === currentWeaponKey;
  }

  const ads = player.adsAmount;
  const basePos = tmpV.copy(w.hipPos).lerp(w.adsPos, ads);
  const moveAmt = clamp(Math.hypot(player.vel.x, player.vel.z) / 7, 0, 1);
  const bob = Math.sin(player.bobPhase) * 0.009 * moveAmt * (1 - ads * 0.75);
  const bobY = Math.cos(player.bobPhase * 2) * 0.006 * moveAmt * (1 - ads * 0.75);
  const reloadProgress = w.reloading ? 1 - w.reloadRemaining / w.reloadTime : 0;
  const reloadLift = w.reloading ? Math.sin(reloadProgress * Math.PI) : 0;
  const sprintTilt = player.sprinting ? 1 : 0;

  w.model.position.set(
    basePos.x + player.swayX + bob + sprintTilt * 0.11,
    basePos.y + player.swayY + bobY - reloadLift * 0.19 - sprintTilt * 0.06,
    basePos.z + player.weaponKick * 0.075 + sprintTilt * 0.03
  );
  w.model.rotation.set(
    w.hipRot.x * (1 - ads) + w.adsRot.x * ads + player.weaponKick * 0.1 - reloadLift * 0.55,
    w.hipRot.y * (1 - ads) + w.adsRot.y * ads + player.swayX * 2 + sprintTilt * 0.35,
    w.hipRot.z * (1 - ads) + w.adsRot.z * ads + reloadLift * 0.55 + sprintTilt * 0.1
  );

  if (game.muzzleTimer > 0) {
    game.muzzleTimer -= dt;
    if (game.muzzleTimer <= 0) {
      for (const key of Object.keys(weapons)) weapons[key].flash.visible = false;
    }
  }
  if (w.reloading) refreshWeaponMeta();
  UI.reloadTrack.classList.toggle("show", w.reloading);
  if (w.reloading) UI.reloadFill.style.width = `${clamp((1 - w.reloadRemaining / w.reloadTime) * 100, 0, 100)}%`;
}

function updateHUD(dt) {
  const w = currentWeapon();
  updateVitals();
  updateAmmo();

  const spread = calculateSpread();
  UI.crosshair.style.setProperty("--gap", `${(5.5 + spread * 4.2).toFixed(1)}px`);
  UI.crosshair.classList.toggle("ads", player.adsAmount > 0.55);
  UI.crosshair.classList.toggle("scoped", player.scoped);
  UI.crosshair.classList.toggle("reloading", w.reloading);

  const hp = Math.ceil(player.health);
  UI.damageVignette.style.opacity = `${(player.damageFlash * 0.85).toFixed(3)}`;
  game.lowHealthPulse = hp;
  if (hp <= 25 && player.alive) {
    UI.damageVignette.style.opacity = `${Math.max(player.damageFlash * 0.85, 0.22 + Math.sin(performance.now() * 0.006) * 0.08)}`;
  }  UI.chutePanel.classList.toggle("show", player.parachute);
  if (player.parachute) {
    const ground = world.heightAt(player.pos.x, player.pos.z);
    const alt = Math.max(0, player.pos.y - ground);
    UI.altitude.textContent = `${Math.round(alt)} M`;
    const total = Math.max(1, player.chuteStartY - ground);
    UI.chuteFill.style.width = `${clamp((alt / total) * 100, 0, 100)}%`;
  }

  UI.healPanel.classList.toggle("show", player.healing);
  if (player.healing) {
    UI.healFill.style.width = `${clamp((1 - player.healTimer / player.healDuration) * 100, 0, 100)}%`;
    UI.healTime.textContent = player.healTimer.toFixed(1);
  }

  UI.weaponHud.style.opacity = player.parachute ? "0" : "1";
  UI.killCount.textContent = String(game.kills);
  const alive = bots.filter(b => b.alive).length + (player.alive ? 1 : 0);
  if (alive !== uiCache.alive) {
    uiCache.alive = alive;
    UI.aliveCount.textContent = String(alive);
  }

  if (zone.state === "wait") {
    UI.zoneState.textContent = `ZONE ${zone.stage + 1} · SHRINK IN`;
    UI.zoneTimer.textContent = formatTime(Math.ceil(zone.timer));
    UI.zoneDot.className = "zone-dot";
  } else if (zone.state === "shrink") {
    UI.zoneState.textContent = `ZONE ${zone.stage + 1} · CLOSING`;
    UI.zoneTimer.textContent = formatTime(Math.ceil(zone.timer));
    UI.zoneDot.className = "zone-dot shrinking";
  } else {
    UI.zoneState.textContent = "FINAL ZONE";
    UI.zoneTimer.textContent = "--:--";
    UI.zoneDot.className = "zone-dot danger";
  }
  if (!player.alive) UI.blueVignette.style.opacity = "0";

  const heading = ((-player.yaw * 180 / Math.PI) % 360 + 360) % 360;
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const dir = dirs[Math.round(heading / 45) % 8];
  UI.compassHeading.innerHTML = `${dir}&nbsp;&nbsp;${String(Math.round(heading) % 360).padStart(3, "0")}°`;
  const band = UI.compassStrip.parentElement.clientWidth || 400;
  UI.compassStrip.style.transform = `translateX(${band / 2 - (heading + 180) * 3}px)`;

  const gx = clamp(Math.floor((player.pos.x / 500 + 0.5) * 6), 0, 5);
  const gz = clamp(Math.floor((player.pos.z / 500 + 0.5) * 6), 0, 5);
  UI.gridCoords.textContent = `GRID ${gx}-${gz}`;

  game.mapAccum += dt;
  if (game.mapAccum > 0.09) {
    game.mapAccum = 0;
    drawMap(UI.minimap, false);
    if (game.mapOpen) drawMap(UI.bigMap, true);
  }
}

/* ================================================================
   Compass / map
   ================================================================ */
function buildCompass() {
  const labels = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SW", 270: "W", 315: "NW" };
  const frag = document.createDocumentFragment();
  for (let d = -180; d <= 540; d += 5) {
    const norm = ((d % 360) + 360) % 360;
    const major = norm % 45 === 0;
    const tick = document.createElement("div");
    tick.className = `compass-tick${major ? " major" : ""}`;
    tick.style.left = `${(d + 180) * 3}px`;
    if (major) {
      const s = document.createElement("span");
      s.textContent = labels[norm] || String(norm);
      tick.appendChild(s);
    }
    frag.appendChild(tick);
  }
  UI.compassStrip.appendChild(frag);
  UI.compassStrip.style.width = `${720 * 3}px`;
}

function drawMap(canvas, big) {
  if (!canvas || !world) return;
  const ctx = canvas.getContext("2d");
  const size = canvas.width;
  ctx.clearRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(world.mapCanvas, 0, 0, size, size);

  const toPx = (x, z) => [ (x / 500 + 0.5) * size, (z / 500 + 0.5) * size ];
  const scale = size / 500;

  // Grid.
  ctx.save();
  ctx.strokeStyle = big ? "rgba(255,255,255,.13)" : "rgba(255,255,255,.11)";
  ctx.lineWidth = big ? 1 : 0.7;
  for (let i = 1; i < 6; i++) {
    const p = (i / 6) * size;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }
  ctx.restore();

  // Shade outside the play zone.
  const [zx, zy] = toPx(zone.center.x, zone.center.z);
  const zr = zone.radius * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, size, size);
  ctx.arc(zx, zy, zr, 0, TAU, true);
  ctx.fillStyle = "rgba(27,91,220,.18)";
  ctx.fill("evenodd");
  ctx.beginPath();
  ctx.arc(zx, zy, zr, 0, TAU);
  ctx.strokeStyle = "rgba(88,157,255,.95)";
  ctx.lineWidth = big ? 2.2 : 1.6;
  ctx.stroke();
  ctx.restore();

  // Next circle.
  if (zone.state === "wait" || zone.state === "shrink") {
    const [nx, ny] = toPx(zone.targetCenter.x, zone.targetCenter.z);
    const nr = zone.targetRadius * scale;
    ctx.save();
    ctx.setLineDash(big ? [7, 5] : [4, 3]);
    ctx.strokeStyle = "rgba(255,255,255,.85)";
    ctx.lineWidth = big ? 1.6 : 1;
    ctx.beginPath();
    ctx.arc(nx, ny, nr, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  // Enemies within 50 m.
  for (const bot of bots) {
    if (!bot.alive) continue;
    if (Math.hypot(bot.pos.x - player.pos.x, bot.pos.z - player.pos.z) > 50) continue;
    const [bx, by] = toPx(bot.pos.x, bot.pos.z);
    ctx.beginPath();
    ctx.arc(bx, by, big ? 5 : 3.2, 0, TAU);
    ctx.fillStyle = "#e65043";
    ctx.fill();
    ctx.lineWidth = big ? 2 : 1;
    ctx.strokeStyle = "rgba(255,255,255,.9)";
    ctx.stroke();
  }

  // Player arrow.
  if (player.alive) {
    const [px, py] = toPx(player.pos.x, player.pos.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-player.yaw);
    ctx.beginPath();
    const s = big ? 11 : 7;
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.68, s * 0.72);
    ctx.lineTo(0, s * 0.4);
    ctx.lineTo(-s * 0.68, s * 0.72);
    ctx.closePath();
    ctx.fillStyle = "#ffd15c";
    ctx.fill();
    ctx.lineWidth = big ? 2 : 1;
    ctx.strokeStyle = "#0a0d0e";
    ctx.stroke();
    ctx.restore();
  }

  if (big) {
    ctx.save();
    ctx.font = '600 20px "Barlow Condensed", sans-serif';
    ctx.fillStyle = "rgba(255,255,255,.82)";
    ctx.shadowColor = "rgba(0,0,0,.75)";
    ctx.shadowBlur = 4;
    for (const f of world.flats) {
      const [fx, fy] = toPx(f.x, f.z);
      ctx.fillText(f.name, fx + 10, fy - 8);
    }
    ctx.font = '600 14px "Rajdhani", sans-serif';
    ctx.fillStyle = "rgba(255,255,255,.4)";
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 6; j++) {
        if ((i + j) % 2 === 0) continue;
        const x = (i / 6) * size + 5;
        const y = (j / 6) * size + 15;
        ctx.fillText(`${i}${j}`, x, y);
      }
    }
    ctx.restore();
  } else {
    ctx.save();
    ctx.font = '700 18px "Rajdhani", sans-serif';
    ctx.fillStyle = "rgba(255,255,255,.8)";
    ctx.fillText("N", 8, 22);
    ctx.fillStyle = "rgba(255,255,255,.35)";
    ctx.fillText("50M", size - 54, size - 12);
    ctx.restore();
  }
}

/* ================================================================
   Announcements / feed / util
   ================================================================ */
let announceTimer = null;
function announce(title, sub, duration = 2000) {
  UI.announceTitle.textContent = title;
  UI.announceSub.textContent = sub || "";
  UI.announce.classList.add("show");
  if (announceTimer) clearTimeout(announceTimer);
  announceTimer = setTimeout(() => UI.announce.classList.remove("show"), duration);
}

function addKillFeed(killer, victim, weapon, headshot) {
  const entry = document.createElement("div");
  entry.className = "kill-entry";
  const k = document.createElement("span");
  k.className = "killer";
  k.textContent = killer;
  const wp = document.createElement("span");
  wp.className = "weapon";
  wp.textContent = weapon;
  const v = document.createElement("span");
  v.className = "victim";
  v.textContent = victim;
  entry.append(k);
  entry.append(wp);
  if (headshot) {
    const h = document.createElement("span");
    h.className = "head";
    h.textContent = "HEADSHOT";
    entry.append(h);
  }
  entry.append(v);
  UI.killfeed.prepend(entry);
  setTimeout(() => {
    entry.classList.add("out");
    setTimeout(() => entry.remove(), 450);
  }, 6000);
}

function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/* ================================================================
   UI setup / settings
   ================================================================ */
function setupUI() {
  UI.deployBtn.addEventListener("click", () => {
    audio.resume();
    startGame(true, false);
  });
  UI.resumeBtn.addEventListener("click", resumeGame);
  UI.quitBtn.addEventListener("click", () => { location.href = location.pathname; });
  UI.replayBtn.addEventListener("click", () => { location.href = `${location.pathname}?autostart=1&skipintro=1`; });
  UI.menuBtn.addEventListener("click", () => { location.href = location.pathname; });
  UI.muteBtn.addEventListener("click", toggleMute);
  UI.mobileClose.addEventListener("click", () => UI.mobileNotice.classList.add("hidden"));
  UI.menuSensitivity.addEventListener("input", e => setSensitivity(parseFloat(e.target.value)));
  UI.pauseSensitivity.addEventListener("input", e => setSensitivity(parseFloat(e.target.value)));
}

function loadSensitivity() {
  let v = 1;
  try {
    const saved = parseFloat(localStorage.getItem("islanddrop_sens"));
    if (Number.isFinite(saved)) v = clamp(saved, 0.35, 2.5);
  } catch (err) {}
  setSensitivity(v);
}

function setSensitivity(v) {
  game.sensitivity = clamp(v, 0.35, 2.5);
  UI.menuSensitivity.value = String(game.sensitivity);
  UI.pauseSensitivity.value = String(game.sensitivity);
  UI.menuSensValue.textContent = game.sensitivity.toFixed(2);
  UI.pauseSensValue.textContent = game.sensitivity.toFixed(2);
  try { localStorage.setItem("islanddrop_sens", String(game.sensitivity)); } catch (err) {}
}

/* ================================================================
   Main loop
   ================================================================ */
function loop(ts) {
  requestAnimationFrame(loop);
  const now = ts / 1000;
  let dt = now - game.lastTs;
  if (!Number.isFinite(dt) || dt < 0) dt = 0;
  dt = Math.min(dt, 0.05);
  game.lastTs = now;

  if (!renderer || !scene || !camera || !world) return;

  if (game.mode === "loading" || game.mode === "menu") {
    game.menuAngle += dt * 0.032;
    const r = 188;
    camera.position.set(Math.cos(game.menuAngle) * r, 58 + Math.sin(game.menuAngle * 0.7) * 3, Math.sin(game.menuAngle) * r);
    camera.lookAt(0, 9, 0);
    if (Math.abs(camera.fov - 58) > 0.02) {
      camera.fov = 58;
      camera.updateProjectionMatrix();
    }
    world.update(dt, new THREE.Vector3(0, 0, 0));
    renderer.render(scene, camera);
    return;
  }

  if (game.mode === "playing") {
    game.matchTime += dt;
    updatePlayer(dt);
    if (game.mode === "playing") {
      updateWeaponState(dt);
      updateBots(dt);
    }
    if (game.mode === "playing") {
      zone.update(dt);
      updateZoneDamage(dt);
    }
    updateWeapon(dt);
    updateEffects(dt);
    updateCamera(dt);
    updateHUD(dt);
  } else if (game.mode === "paused") {
    updateWeapon(0);
    world.update(dt, player.pos);
    if (game.mapOpen) drawMap(UI.bigMap, true);
  } else if (game.mode === "ending") {
    game.endTimer -= dt;
    updateEffects(dt);
    updateCamera(dt);
    updateHUD(dt);
    if (game.endTimer <= 0) showEnd(game.won);
  } else if (game.mode === "ended") {
    updateEffects(dt);
  }

  if (game.mode === "playing" || game.mode === "ending" || game.mode === "paused") {
    world.update(dt, player.pos);
  }
  renderer.render(scene, camera);
}

boot();
