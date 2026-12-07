import * as THREE from "../vendor/three.module.js";

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function angleLerp(a, b, t) {
  let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return a + d * t;
}

const BOT_NAMES = [
  "VIPER", "HAVOC", "ROOK", "MANTIS", "JACKAL", "ORION",
  "CINDER", "WRAITH", "TALON", "KODIAK", "NOMAD", "ECHO"
];

export class Bot {
  constructor(scene, world, spawn, index, hooks = {}) {
    this.scene = scene;
    this.world = world;
    this.hooks = hooks;
    this.index = index;
    this.name = BOT_NAMES[index % BOT_NAMES.length];
    this.respawnHome = new THREE.Vector2(spawn.x, spawn.z);
    this.pos = new THREE.Vector3(spawn.x, world.heightAt(spawn.x, spawn.z), spawn.z);
    world.resolveCircle(this.pos, 0.4);
    this.pos.y = world.heightAt(this.pos.x, this.pos.z);

    this.health = 100;
    this.maxHealth = 100;
    this.alive = true;
    this.removed = false;
    this.deathTime = 0;
    this.fallDir = Math.random() < 0.5 ? -1 : 1;
    this.engaged = false;
    this.canSee = false;
    this.nextShot = 1.2 + Math.random() * 2.5;
    this.decisionTimer = 0;
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.wanderTarget = new THREE.Vector2(this.pos.x, this.pos.z);
    this.wanderTimer = 0;
    this.stuckTime = 0;
    this.lastPos = this.pos.clone();
    this.phase = Math.random() * TAU;
    this.moving = false;
    this.hitFlash = 0;
    this.muzzleTimer = 0;
    this.deadReported = false;

    this.materials = [];
    this.group = new THREE.Group();
    this.group.position.copy(this.pos);
    this.group.rotation.y = Math.atan2(-this.pos.x, -this.pos.z);
    scene.add(this.group);

    this.buildModel();
    this.buildHealthBar();
    this.chooseWanderTarget();
  }

  mat(color, roughness = 0.88, metalness = 0.04) {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    this.materials.push(m);
    return m;
  }

  buildModel() {
    const shirtColors = [0x5d6545, 0x6b5c43, 0x4f5a57, 0x70634a, 0x555544];
    const pantsColors = [0x333a34, 0x3d3a30, 0x2d3439, 0x4a4436];
    const shirt = this.mat(shirtColors[this.index % shirtColors.length]);
    const pants = this.mat(pantsColors[this.index % pantsColors.length]);
    const vest = this.mat(0x2d332f, 0.72, 0.16);
    const skin = this.mat(0xb08c69, 0.95);
    const helmet = this.mat(0x3b4437, 0.7, 0.2);
    const boot = this.mat(0x242620, 0.95);
    const strap = this.mat(0x74533a, 0.95);
    const rifleMat = this.mat(0x252a27, 0.5, 0.45);
    const rifleWood = this.mat(0x6c4a2e, 0.9);
    const red = new THREE.MeshStandardMaterial({ color: 0xb63b32, roughness: 0.85 });
    this.materials.push(red);

    const addMesh = (parent, geo, mat, x, y, z) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };

    // Legs (pivot at the hip).
    this.legL = new THREE.Group();
    this.legL.position.set(-0.14, 0.78, 0);
    this.group.add(this.legL);
    addMesh(this.legL, new THREE.CapsuleGeometry(0.105, 0.44, 4, 6), pants, 0, -0.36, 0);
    addMesh(this.legL, new THREE.BoxGeometry(0.2, 0.13, 0.31), boot, 0, -0.7, -0.05);

    this.legR = new THREE.Group();
    this.legR.position.set(0.14, 0.78, 0);
    this.group.add(this.legR);
    addMesh(this.legR, new THREE.CapsuleGeometry(0.105, 0.44, 4, 6), pants, 0, -0.36, 0);
    addMesh(this.legR, new THREE.BoxGeometry(0.2, 0.13, 0.31), boot, 0, -0.7, -0.05);

    // Torso + tactical vest.
    addMesh(this.group, new THREE.BoxGeometry(0.44, 0.54, 0.25), shirt, 0, 1.06, 0);
    addMesh(this.group, new THREE.BoxGeometry(0.48, 0.36, 0.3), vest, 0, 1.1, 0);
    addMesh(this.group, new THREE.BoxGeometry(0.15, 0.13, 0.33), strap, 0, 1.25, 0);
    // Backpack.
    addMesh(this.group, new THREE.BoxGeometry(0.32, 0.4, 0.18), this.mat(0x4b4738), 0, 1.13, 0.2);
    // Red armband marks hostiles at a glance.
    addMesh(this.group, new THREE.BoxGeometry(0.09, 0.095, 0.24), red, -0.25, 1.19, 0);

    // Arms.
    this.armL = new THREE.Group();
    this.armL.position.set(-0.29, 1.26, 0);
    this.group.add(this.armL);
    addMesh(this.armL, new THREE.CapsuleGeometry(0.075, 0.34, 4, 6), shirt, 0, -0.22, 0).rotation.z = 0.16;

    this.armR = new THREE.Group();
    this.armR.position.set(0.29, 1.26, 0);
    this.group.add(this.armR);
    addMesh(this.armR, new THREE.CapsuleGeometry(0.075, 0.34, 4, 6), shirt, 0, -0.22, 0).rotation.z = -0.24;

    // Head + helmet.
    addMesh(this.group, new THREE.SphereGeometry(0.16, 10, 8), skin, 0, 1.56, 0);
    const helm = addMesh(
      this.group,
      new THREE.SphereGeometry(0.19, 10, 6, 0, TAU, 0, Math.PI * 0.62),
      helmet, 0, 1.6, -0.005
    );
    helm.scale.set(1, 0.9, 1.05);
    // Simple goggles.
    addMesh(this.group, new THREE.BoxGeometry(0.22, 0.055, 0.045), this.mat(0x151a1a, 0.3, 0.4), 0, 1.57, -0.15);

    // Rifle held across the chest.
    this.rifle = new THREE.Group();
    this.rifle.position.set(0.19, 1.13, -0.16);
    this.rifle.rotation.z = -0.08;
    this.group.add(this.rifle);
    addMesh(this.rifle, new THREE.BoxGeometry(0.065, 0.085, 0.46), rifleMat, 0, 0, -0.13);
    addMesh(this.rifle, new THREE.BoxGeometry(0.025, 0.025, 0.42), rifleMat, 0, 0.02, -0.52);
    addMesh(this.rifle, new THREE.BoxGeometry(0.08, 0.15, 0.1), rifleWood, 0, -0.06, 0.1);
    addMesh(this.rifle, new THREE.BoxGeometry(0.055, 0.15, 0.08), rifleMat, 0, -0.1, -0.18);
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0, 0.02, -0.75);
    this.rifle.add(this.muzzle);
    this.muzzleFlash = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 6, 4),
      new THREE.MeshBasicMaterial({ color: 0xffc76a, transparent: true, opacity: 0.9 })
    );
    this.muzzleFlash.visible = false;
    this.muzzle.add(this.muzzleFlash);

    this.group.traverse(o => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
  }

  buildHealthBar() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 16;
    this.barCanvas = c;
    this.barCtx = c.getContext("2d");
    this.barTexture = new THREE.CanvasTexture(c);
    this.barTexture.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: this.barTexture, transparent: true, depthTest: true, depthWrite: false });
    this.barSprite = new THREE.Sprite(mat);
    this.barSprite.position.set(0, 2.04, 0);
    this.barSprite.scale.set(0.72, 0.09, 1);
    this.barSprite.visible = false;
    this.group.add(this.barSprite);
    this.drawHealthBar();
  }

  drawHealthBar() {
    const ctx = this.barCtx;
    ctx.clearRect(0, 0, 128, 16);
    ctx.fillStyle = "rgba(0,0,0,.72)";
    ctx.fillRect(0, 0, 128, 16);
    ctx.fillStyle = "rgba(255,255,255,.18)";
    ctx.fillRect(2, 2, 124, 12);
    const pct = clamp(this.health / this.maxHealth, 0, 1);
    const color = pct > 0.55 ? "#b8df72" : pct > 0.25 ? "#f1b94b" : "#ec5848";
    ctx.fillStyle = color;
    ctx.fillRect(2, 2, 124 * pct, 12);
    ctx.fillStyle = "rgba(255,255,255,.4)";
    ctx.fillRect(2, 2, 124, 1);
    this.barTexture.needsUpdate = true;
  }

  chooseWanderTarget() {
    const a = Math.random() * TAU;
    const r = 4 + Math.random() * 15;
    let x = this.respawnHome.x + Math.cos(a) * r;
    let z = this.respawnHome.y + Math.sin(a) * r;
    if (this.world.heightAt(x, z) < 0.9) {
      x = this.respawnHome.x;
      z = this.respawnHome.y;
    }
    this.wanderTarget.set(x, z);
    this.wanderTimer = 5 + Math.random() * 8;
  }

  getEye(out = new THREE.Vector3()) {
    return out.set(this.pos.x, this.pos.y + 1.54, this.pos.z);
  }

  getHitSpheres() {
    return [
      { x: this.pos.x, y: this.pos.y + 1.61, z: this.pos.z, r: 0.28, part: "head" },
      { x: this.pos.x, y: this.pos.y + 1.12, z: this.pos.z, r: 0.44, part: "body" },
      { x: this.pos.x, y: this.pos.y + 0.62, z: this.pos.z, r: 0.38, part: "legs" }
    ];
  }

  takeDamage(amount, part = "body", weapon = "M416") {
    if (!this.alive) return false;
    this.health -= amount;
    this.hitFlash = 0.1;
    this.barSprite.visible = true;
    this.drawHealthBar();
    if (this.health <= 0) {
      this.health = 0;
      this.die({ headshot: part === "head", weapon, source: "player" });
      return true;
    }
    // Getting shot makes the bot snap toward the shooter.
    this.decisionTimer = 0;
    this.wanderTimer = 0;
    return false;
  }

  die(info = {}) {
    if (!this.alive) return;
    this.alive = false;
    this.deathTime = 0;
    this.barSprite.visible = false;
    this.muzzleFlash.visible = false;
    this.fallDir = info.fallDir || this.fallDir;
    if (this.hooks.onDeath) this.hooks.onDeath(this, info);
  }

  shoot(player) {
    const eye = this.getEye();
    const target = new THREE.Vector3(player.pos.x, player.pos.y + 1.3, player.pos.z);
    const dist = eye.distanceTo(target);
    const hitChance = clamp(
      0.74 - dist * 0.0052 - (player.sprinting ? 0.11 : 0) + (player.crouched ? 0.07 : 0),
      0.24, 0.82
    );
    const hit = Math.random() < hitChance;
    const end = target.clone();
    if (!hit) {
      end.x += (Math.random() - 0.5) * 1.8;
      end.y += (Math.random() - 0.3) * 1.2;
      end.z += (Math.random() - 0.5) * 1.8;
    } else {
      end.x += (Math.random() - 0.5) * 0.18;
      end.z += (Math.random() - 0.5) * 0.18;
    }

    this.group.updateMatrixWorld(true);
    const muzzle = new THREE.Vector3();
    this.muzzle.getWorldPosition(muzzle);
    this.muzzleFlash.visible = true;
    this.muzzleFlash.scale.setScalar(0.8 + Math.random() * 0.7);
    this.muzzleTimer = 0.055;

    const damage = hit ? 6.5 + Math.random() * 5.5 : 0;
    if (this.hooks.onBotShot) {
      this.hooks.onBotShot(this, muzzle, end, hit, damage);
    }
  }

  update(dt, player, zone, now) {
    if (this.removed) return;
    if (!this.alive) {
      this.deathTime += dt;
      const t = Math.min(1, this.deathTime * 3.1);
      const ease = 1 - Math.pow(1 - t, 3);
      this.group.rotation.z = this.fallDir * ease * (Math.PI / 2);
      this.group.position.y = this.pos.y + 0.02;
      if (this.deathTime > 3.2) this.group.position.y = this.pos.y + 0.02 - (this.deathTime - 3.2) * 0.22;
      if (this.deathTime > 6) {
        this.removed = true;
        this.scene.remove(this.group);
      }
      return;
    }

    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);
    if (this.muzzleTimer <= 0) this.muzzleFlash.visible = false;
    const flash = this.hitFlash > 0;
    for (const m of this.materials) {
      if (!m.emissive) continue;
      if (flash) m.emissive.setHex(0x7a1b12);
      else m.emissive.setHex(0x000000);
    }

    const dx = player.pos.x - this.pos.x;
    const dz = player.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const eye = this.getEye();
    const playerEye = new THREE.Vector3(player.pos.x, player.pos.y + (player.crouched ? 1.1 : 1.55), player.pos.z);
    this.canSee = player.alive && !player.parachute && dist < 78 && !this.world.segmentBlocked(eye, playerEye);
    this.engaged = this.canSee && dist < 72;

    const insideZone = !zone || Math.hypot(this.pos.x - zone.center.x, this.pos.z - zone.center.z) <= zone.radius - 3;
    const zoneTooClose = zone && Math.hypot(this.pos.x - zone.center.x, this.pos.z - zone.center.z) > zone.radius - 8;

    let moveX = 0;
    let moveZ = 0;
    let speed = 2.6;

    if (!insideZone && zone) {
      const toX = zone.center.x - this.pos.x;
      const toZ = zone.center.z - this.pos.z;
      const d = Math.hypot(toX, toZ) || 1;
      moveX = toX / d;
      moveZ = toZ / d;
      speed = 4.3;
      this.engaged = false;
    } else if (this.engaged) {
      if (dist > 24) {
        moveX = dx / dist;
        moveZ = dz / dist;
        speed = 3.0;
      } else if (dist < 9) {
        moveX = -dx / dist;
        moveZ = -dz / dist;
        speed = 2.8;
      } else {
        // Strafe around the player while holding a medium distance.
        const perpX = -dz / dist;
        const perpZ = dx / dist;
        moveX = perpX * this.strafeDir * 0.85 + (dx / dist) * 0.06;
        moveZ = perpZ * this.strafeDir * 0.85 + (dz / dist) * 0.06;
        speed = 2.1;
      }
      if (this.decisionTimer <= 0) {
        this.decisionTimer = 2.2 + Math.random() * 2.8;
        if (Math.random() < 0.35) this.strafeDir *= -1;
      }
    } else {
      this.decisionTimer -= dt;
      this.wanderTimer -= dt;
      const tx = this.wanderTarget.x - this.pos.x;
      const tz = this.wanderTarget.y - this.pos.z;
      const td = Math.hypot(tx, tz);
      if (td < 1.4 || this.wanderTimer <= 0) this.chooseWanderTarget();
      else {
        moveX = tx / td;
        moveZ = tz / td;
        speed = 2.1;
      }
    }

    if (zoneTooClose && !this.engaged) speed += 1.2;

    this.moving = Math.hypot(moveX, moveZ) > 0.05;
    if (this.moving) {
      let nx = this.pos.x + moveX * speed * dt;
      let nz = this.pos.z + moveZ * speed * dt;
      if (this.world.heightAt(nx, nz) < 0.65) {
        // Slide along the shoreline instead of walking into the sea.
        nx = this.pos.x + moveZ * this.strafeDir * speed * dt;
        nz = this.pos.z - moveX * this.strafeDir * speed * dt;
        if (this.world.heightAt(nx, nz) < 0.65) {
          nx = this.pos.x;
          nz = this.pos.z;
          this.chooseWanderTarget();
        }
      }
      this.pos.x = nx;
      this.pos.z = nz;
      this.world.resolveCircle(this.pos, 0.38, 1.65);
      this.pos.y = this.world.heightAt(this.pos.x, this.pos.z);

      this.phase += dt * (speed * 2.6);
      this.legL.rotation.x = Math.sin(this.phase) * 0.58;
      this.legR.rotation.x = -Math.sin(this.phase) * 0.58;
      this.armL.rotation.x = -Math.sin(this.phase) * 0.3;
      this.armR.rotation.x = Math.sin(this.phase) * 0.12;
      this.group.position.set(this.pos.x, this.pos.y + Math.abs(Math.sin(this.phase * 2)) * 0.025, this.pos.z);
    } else {
      this.legL.rotation.x = lerp(this.legL.rotation.x, 0, dt * 7);
      this.legR.rotation.x = lerp(this.legR.rotation.x, 0, dt * 7);
      this.armL.rotation.x = lerp(this.armL.rotation.x, 0, dt * 7);
      this.armR.rotation.x = lerp(this.armR.rotation.x, 0, dt * 7);
      this.group.position.set(this.pos.x, this.pos.y, this.pos.z);
    }

    // Face the player while fighting, otherwise face travel direction.
    let facing;
    if (this.engaged) facing = Math.atan2(-dx, -dz);
    else if (this.moving) facing = Math.atan2(-moveX, -moveZ);
    else facing = this.group.rotation.y;
    this.group.rotation.y = angleLerp(this.group.rotation.y, facing, Math.min(1, dt * 9));
    this.group.rotation.z = 0;

    // Detect being physically stuck and pick a new direction.
    const moved = Math.hypot(this.pos.x - this.lastPos.x, this.pos.z - this.lastPos.z);
    if (this.moving && moved < speed * dt * 0.25) this.stuckTime += dt;
    else this.stuckTime = Math.max(0, this.stuckTime - dt * 2);
    if (this.stuckTime > 1.1) {
      this.stuckTime = 0;
      this.chooseWanderTarget();
      this.strafeDir *= -1;
    }
    this.lastPos.copy(this.pos);

    if (this.engaged && now >= this.nextShot && player.alive) {
      this.shoot(player);
      this.nextShot = now + 0.9 + Math.random() * 1.75;
    }

    if (this.health < 100 && this.hitFlash <= 0) this.barSprite.visible = true;
  }
}
