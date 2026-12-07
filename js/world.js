import * as THREE from "../vendor/three.module.js";

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(size, draw, repeat = 1) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function rayAABB(ox, oy, oz, dx, dy, dz, box) {
  let tmin = 0;
  let tmax = Infinity;
  for (const axis of ["x", "y", "z"]) {
    const o = axis === "x" ? ox : axis === "y" ? oy : oz;
    const d = axis === "x" ? dx : axis === "y" ? dy : dz;
    const mn = axis === "x" ? box.minX : axis === "y" ? box.minY : box.minZ;
    const mx = axis === "x" ? box.maxX : axis === "y" ? box.maxY : box.maxZ;
    if (Math.abs(d) < 1e-8) {
      if (o < mn || o > mx) return null;
    } else {
      let t1 = (mn - o) / d;
      let t2 = (mx - o) / d;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmin;
}

export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.group = new THREE.Group();
    scene.add(this.group);

    this.colliders = [];
    this.cylinderColliders = [];
    this.treePositions = [];
    this.buildingFootprints = [];
    this.waterMeshes = [];
    this.clouds = [];
    this._time = 0;

    this.flats = [
      { name: "ALPHA", x: 62, z: -18, r: 31, h: 0 },
      { name: "BRAVO", x: -76, z: 64, r: 28, h: 0 },
      { name: "CHARLIE", x: -96, z: -62, r: 26, h: 0 },
      { name: "DELTA", x: 24, z: 112, r: 25, h: 0 },
      { name: "ECHO", x: 132, z: 42, r: 23, h: 0 }
    ];
    for (const f of this.flats) f.h = this.rawHeight(f.x, f.z);

    this.spawnPoints = [
      { x: 42, z: 8, name: "ALPHA OUTSKIRTS" },
      { x: -54, z: 46, name: "BRAVO FIELDS" },
      { x: 15, z: 92, name: "DELTA RIDGE" },
      { x: 116, z: 28, name: "ECHO APPROACH" },
      { x: -70, z: -48, name: "CHARLIE ROAD" }
    ];

    this.botSpawns = [
      { x: 73, z: -17 }, { x: 76, z: -22 }, { x: 57, z: -27 }, { x: 83, z: -18 },
      { x: -84, z: 62 }, { x: -73, z: 55 }, { x: -60, z: 70 }, { x: -86, z: 70 },
      { x: -90, z: -64 }, { x: -95, z: -69 }, { x: -103, z: -60 }, { x: -112, z: -57 },
      { x: 18, z: 110 }, { x: 29, z: 119 }, { x: 40, z: 109 }, { x: 44, z: 101 },
      { x: 122, z: 40 }, { x: 140, z: 45 }, { x: 130, z: 49 }
    ];

    this.buildSky();
    this.buildLighting();
    this.buildTerrain();
    this.buildWater();
    this.buildDistantLand();
    this.buildTrees();
    this.buildRocks();
    this.buildBuildings();
    this.buildProps();
    this.buildClouds();
    this.buildMapTexture();

    this.sunTargetPos = new THREE.Vector3();
  }

  /* ---------------------------------------------------------------- */
  /* Terrain                                                          */
  /* ---------------------------------------------------------------- */
  rawHeight(x, z) {
    const r = Math.hypot(x, z);
    const fade = 1 - smoothstep(142, 238, r);
    const base = -4.6 + 13.2 * fade;
    const ridge =
      (5.3 * Math.sin(x * 0.026 + 0.55) +
        3.8 * Math.cos(z * 0.031 - 0.8) +
        2.15 * Math.sin((x + z) * 0.055)) * fade;
    const detail =
      (0.82 * Math.sin(x * 0.173) * Math.cos(z * 0.161) +
        0.34 * Math.sin(x * 0.39 + z * 0.24)) * fade;
    return base + ridge + detail;
  }

  heightAt(x, z) {
    let h = this.rawHeight(x, z);
    for (const f of this.flats) {
      const d = Math.hypot(x - f.x, z - f.z);
      if (d < f.r) {
        const t = 1 - smoothstep(f.r * 0.56, f.r, d);
        h = lerp(h, f.h, t);
      }
    }
    return h;
  }

  slopeAt(x, z) {
    const e = 1.4;
    const dx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const dz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    return Math.hypot(dx, dz) / (e * 2);
  }

  flatAt(x, z) {
    let best = null;
    let bestD = Infinity;
    for (const f of this.flats) {
      const d = Math.hypot(x - f.x, z - f.z);
      if (d < f.r + 6 && d < bestD) { best = f; bestD = d; }
    }
    return best;
  }

  buildTerrain() {
    const size = 500;
    const seg = 156;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = [];
    const cSand = new THREE.Color(0xc8b17b);
    const cWet = new THREE.Color(0x8f8b65);
    const cGrass = new THREE.Color(0x4e6b34);
    const cGrassDark = new THREE.Color(0x34492a);
    const cRock = new THREE.Color(0x777463);
    const cHigh = new THREE.Color(0x777b62);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = this.heightAt(x, z);
      pos.setY(i, h);

      const slope = this.slopeAt(x, z);
      const n = Math.sin(x * 0.33 + z * 0.21) * 0.5 + Math.sin(x * 0.11 - z * 0.28) * 0.5;
      if (h < 0.45) tmp.copy(cWet).lerp(cSand, clamp(h / 0.45, 0, 1));
      else if (h < 1.6) tmp.copy(cSand);
      else if (h < 9.5) tmp.copy(cSand).lerp(cGrass, smoothstep(1.6, 8.0, h));
      else if (h < 17.5) tmp.copy(cGrass).lerp(cGrassDark, smoothstep(9.5, 17.0, h));
      else tmp.copy(cGrassDark).lerp(cHigh, smoothstep(18, 24, h));
      if (slope > 0.55) tmp.lerp(cRock, clamp((slope - 0.55) * 1.9, 0, 0.85));
      tmp.offsetHSL(0, 0, n * 0.028);
      colors.push(tmp.r, tmp.g, tmp.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const groundTexture = canvasTexture(256, (ctx, s) => {
      ctx.fillStyle = "#d9d6c7";
      ctx.fillRect(0, 0, s, s);
      const rng = mulberry32(999);
      for (let i = 0; i < 5200; i++) {
        const v = 175 + Math.floor(rng() * 70);
        ctx.fillStyle = `rgba(${v},${v},${Math.floor(v * 0.94)},${0.12 + rng() * 0.25})`;
        const x = rng() * s;
        const y = rng() * s;
        ctx.fillRect(x, y, 1 + rng() * 2, 1 + rng() * 3);
      }
    }, 60);
    groundTexture.colorSpace = THREE.NoColorSpace;

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: groundTexture,
      roughness: 0.96,
      metalness: 0.02
    });
    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.receiveShadow = true;
    this.terrain.castShadow = false;
    this.group.add(this.terrain);
  }

  buildWater() {
    const geo = new THREE.PlaneGeometry(1100, 1100, 70, 70);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const base = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      base[i * 3] = pos.getX(i);
      base[i * 3 + 1] = pos.getY(i);
      base[i * 3 + 2] = pos.getZ(i);
    }
    const mat = new THREE.MeshStandardMaterial({
      color: 0x2b7e91,
      roughness: 0.22,
      metalness: 0.22,
      transparent: true,
      opacity: 0.9,
      envMapIntensity: 1
    });
    const water = new THREE.Mesh(geo, mat);
    water.position.y = -0.04;
    water.receiveShadow = true;
    water.renderOrder = 2;
    this.group.add(water);
    this.water = water;
    this.waterBase = base;
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(760, 32, 20);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color(0x5b98c8) },
        uHorizon: { value: new THREE.Color(0xe8d8bc) },
        uLow: { value: new THREE.Color(0xb9c6c9) },
        uSunDir: { value: new THREE.Vector3(-0.55, 0.55, 0.35).normalize() },
        uSunColor: { value: new THREE.Color(0xffe1a9) }
      },
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith, uHorizon, uLow, uSunColor;
        uniform vec3 uSunDir;
        varying vec3 vWorld;
        void main() {
          vec3 dir = normalize(vWorld);
          float h = dir.y;
          vec3 col = mix(uLow, uHorizon, smoothstep(-0.08, 0.03, h));
          col = mix(col, uZenith, smoothstep(0.03, 0.62, h));
          float sun = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sun, 1200.0) * 4.0;
          col += uSunColor * pow(sun, 18.0) * 0.14;
          float band = sin(h * 95.0 + dir.x * 4.0) * 0.5 + 0.5;
          col += vec3(0.035, 0.045, 0.03) * band * smoothstep(0.05, 0.4, h) * 0.3;
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.frustumCulled = false;
    this.group.add(this.sky);
    this.scene.fog = new THREE.FogExp2(0xb9c8c8, 0.0029);
    this.scene.background = new THREE.Color(0xb9c8c8);
  }

  buildLighting() {
    const hemi = new THREE.HemisphereLight(0xd8ecf4, 0x4b5136, 1.22);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff0d2, 2.55);
    sun.position.set(-65, 105, 50);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -78;
    sun.shadow.camera.right = 78;
    sun.shadow.camera.top = 78;
    sun.shadow.camera.bottom = -78;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 300;
    sun.shadow.bias = -0.00055;
    sun.shadow.normalBias = 0.035;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sun = sun;
    this.sunOffset = new THREE.Vector3(-65, 105, 50);

    const fill = new THREE.DirectionalLight(0xa9c7e5, 0.35);
    fill.position.set(80, 45, -90);
    this.scene.add(fill);
  }

  buildDistantLand() {
    const rng = mulberry32(4421);
    const mat = new THREE.MeshBasicMaterial({ color: 0x8ea3a6, fog: true });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + rng() * 0.16;
      const r = 355 + rng() * 120;
      const h = 22 + rng() * 72;
      const geo = new THREE.ConeGeometry(48 + rng() * 60, h, 5 + Math.floor(rng() * 2));
      const m = new THREE.Mesh(geo, mat);
      m.position.set(Math.cos(a) * r, -12 + h * 0.5, Math.sin(a) * r);
      m.rotation.y = rng() * TAU;
      m.scale.z = 0.65 + rng() * 0.7;
      this.group.add(m);
    }
  }

  buildTrees() {
    const rng = mulberry32(202604);
    const count = 210;
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.36, 3.3, 5);
    trunkGeo.translate(0, 1.65, 0);
    const leafGeo = new THREE.ConeGeometry(1.65, 3.1, 6);
    leafGeo.translate(0, 4.1, 0);
    const leafGeo2 = new THREE.ConeGeometry(1.18, 2.7, 6);
    leafGeo2.translate(0, 5.55, 0);

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b4731, roughness: 1, flatShading: true });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f5c31, roughness: 0.92, flatShading: true });
    const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x4a6938, roughness: 0.92, flatShading: true });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    const leaves = new THREE.InstancedMesh(leafGeo, leafMat, count);
    const leaves2 = new THREE.InstancedMesh(leafGeo2, leafMat2, count);
    trunks.castShadow = leaves.castShadow = leaves2.castShadow = true;
    trunks.receiveShadow = leaves.receiveShadow = leaves2.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < count * 40) {
      attempts++;
      const a = rng() * TAU;
      const r = 18 + Math.sqrt(rng()) * 196;
      let x = Math.cos(a) * r;
      let z = Math.sin(a) * r;
      const h = this.heightAt(x, z);
      if (h < 1.35 || h > 18.5) continue;
      if (this.slopeAt(x, z) > 0.95) continue;
      if (this.flats.some(f => Math.hypot(x - f.x, z - f.z) < f.r + 1.5)) continue;
      if (this.spawnPoints.some(p => Math.hypot(x - p.x, z - p.z) < 7)) continue;
      for (let j = 0; j < placed; j++) {
        if (Math.hypot(x - this.treePositions[j].x, z - this.treePositions[j].z) < 4.2) { x = NaN; break; }
      }
      if (Number.isNaN(x)) continue;

      const s = 0.72 + rng() * 0.8;
      dummy.position.set(x, h, z);
      dummy.rotation.set(0, rng() * TAU, 0);
      dummy.scale.set(s, s * (0.85 + rng() * 0.35), s);
      dummy.updateMatrix();
      trunks.setMatrixAt(placed, dummy.matrix);
      leaves.setMatrixAt(placed, dummy.matrix);
      leaves2.setMatrixAt(placed, dummy.matrix);
      color.setHSL(0.23 + rng() * 0.04, 0.26 + rng() * 0.16, 0.29 + rng() * 0.12);
      leaves.setColorAt(placed, color);
      color.offsetHSL(0.01, 0, 0.05);
      leaves2.setColorAt(placed, color);
      this.treePositions.push({ x, z, r: 0.62 * s, h });
      this.cylinderColliders.push({ x, z, r: 0.52 * s, minY: h, maxY: h + 8 });
      placed++;
    }
    trunks.count = leaves.count = leaves2.count = placed;
    trunks.instanceMatrix.needsUpdate = true;
    leaves.instanceMatrix.needsUpdate = true;
    leaves2.instanceMatrix.needsUpdate = true;
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
    if (leaves2.instanceColor) leaves2.instanceColor.needsUpdate = true;
    this.group.add(trunks, leaves, leaves2);
  }

  buildRocks() {
    const rng = mulberry32(87012);
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x8a8778, roughness: 0.98, flatShading: true });
    const count = 95;
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.castShadow = mesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < count * 30) {
      attempts++;
      const a = rng() * TAU;
      const r = 22 + Math.sqrt(rng()) * 190;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const h = this.heightAt(x, z);
      if (h < 0.6 || h > 17) continue;
      if (this.flats.some(f => Math.hypot(x - f.x, z - f.z) < f.r * 0.85)) continue;
      const s = 0.5 + Math.pow(rng(), 2) * 2.1;
      dummy.position.set(x, h + s * 0.25, z);
      dummy.rotation.set(rng() * 0.6, rng() * TAU, rng() * 0.6);
      dummy.scale.set(s * (0.8 + rng() * 0.55), s * (0.55 + rng() * 0.4), s * (0.8 + rng() * 0.5));
      dummy.updateMatrix();
      mesh.setMatrixAt(placed, dummy.matrix);
      color.setHSL(0.12, 0.04 + rng() * 0.06, 0.42 + rng() * 0.16);
      mesh.setColorAt(placed, color);
      if (s > 1.15) {
        this.cylinderColliders.push({ x, z, r: s * 0.72, minY: h, maxY: h + s });
      }
      placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);

    // Low bushes add silhouette variety without extra collision.
    const bushGeo = new THREE.IcosahedronGeometry(1, 0);
    const bushMat = new THREE.MeshStandardMaterial({ color: 0x49622f, roughness: 1, flatShading: true });
    const bushes = new THREE.InstancedMesh(bushGeo, bushMat, 150);
    bushes.castShadow = true;
    let b = 0;
    for (let i = 0; i < 480 && b < 150; i++) {
      const a = rng() * TAU;
      const r = 26 + Math.sqrt(rng()) * 180;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const h = this.heightAt(x, z);
      if (h < 1.4) continue;
      if (this.flats.some(f => Math.hypot(x - f.x, z - f.z) < f.r + 2)) continue;
      const s = 0.45 + rng() * 0.9;
      dummy.position.set(x, h + s * 0.28, z);
      dummy.rotation.set(0, rng() * TAU, 0);
      dummy.scale.set(s * 1.3, s * 0.7, s * 1.15);
      dummy.updateMatrix();
      bushes.setMatrixAt(b++, dummy.matrix);
    }
    bushes.count = b;
    bushes.instanceMatrix.needsUpdate = true;
    this.group.add(bushes);

    // Grass tufts — cheap instanced detail that gives the open ground scale.
    const bladeGeo = new THREE.ConeGeometry(0.16, 0.72, 3, 1);
    bladeGeo.translate(0, 0.36, 0);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x607b3d, roughness: 1, flatShading: true });
    const grass = new THREE.InstancedMesh(bladeGeo, bladeMat, 520);
    grass.castShadow = false;
    grass.receiveShadow = false;
    let gCount = 0;
    for (let i = 0; i < 1400 && gCount < 520; i++) {
      const a = rng() * TAU;
      const r = 12 + Math.sqrt(rng()) * 190;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const h = this.heightAt(x, z);
      if (h < 1.3 || h > 19) continue;
      if (this.flats.some(f => Math.hypot(x - f.x, z - f.z) < f.r + 1)) continue;
      const s = 0.55 + rng() * 1.4;
      dummy.position.set(x, h, z);
      dummy.rotation.set(0, rng() * TAU, 0);
      dummy.scale.set(s * 0.9, s * (0.65 + rng() * 0.8), s * 0.9);
      dummy.updateMatrix();
      grass.setMatrixAt(gCount++, dummy.matrix);
    }
    grass.count = gCount;
    grass.instanceMatrix.needsUpdate = true;
    this.group.add(grass);
  }

  /* ---------------------------------------------------------------- */
  /* Buildings & props                                                */
  /* ---------------------------------------------------------------- */
  addCollider(x, z, w, d, minY, maxY) {
    this.colliders.push({
      minX: x - w / 2, maxX: x + w / 2,
      minZ: z - d / 2, maxZ: z + d / 2,
      minY, maxY
    });
  }

  buildBuildings() {
    this.wallMats = {
      concrete: new THREE.MeshStandardMaterial({ color: 0x99927e, roughness: 0.96, metalness: 0.02 }),
      plaster: new THREE.MeshStandardMaterial({ color: 0xa9a18a, roughness: 0.95 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x796046, roughness: 0.98 }),
      metal: new THREE.MeshStandardMaterial({ color: 0x66706c, roughness: 0.7, metalness: 0.35 })
    };
    this.roofMat = new THREE.MeshStandardMaterial({ color: 0x4c4c43, roughness: 0.8, metalness: 0.22 });
    this.trimMat = new THREE.MeshStandardMaterial({ color: 0x4b4034, roughness: 0.9 });
    this.doorMat = new THREE.MeshStandardMaterial({ color: 0x332d26, roughness: 0.95 });
    this.glassMat = new THREE.MeshStandardMaterial({ color: 0x17242a, roughness: 0.25, metalness: 0.5 });
    this.woodMat = new THREE.MeshStandardMaterial({ color: 0x80613e, roughness: 0.95 });
    this.sandbagMat = new THREE.MeshStandardMaterial({ color: 0x9a8a65, roughness: 1 });

    this.addBuilding({ x: 62, z: -18, w: 15, d: 9, h: 4.4, mat: "metal", roof: "flat", front: true });
    this.addBuilding({ x: 79, z: -28, w: 6.8, d: 6, h: 3.1, mat: "plaster", rot: 0 });
    this.addBuilding({ x: -76, z: 64, w: 10.5, d: 8, h: 3.5, mat: "plaster" });
    this.addBuilding({ x: -63, z: 78, w: 11, d: 8, h: 3.8, mat: "wood" });
    this.addBuilding({ x: -96, z: -62, w: 9.5, d: 7, h: 3.3, mat: "concrete" });
    this.addBuilding({ x: -108, z: -52, w: 6.2, d: 5.6, h: 3.0, mat: "wood" });
    this.addBuilding({ x: 24, z: 112, w: 7.4, d: 6.8, h: 3.2, mat: "plaster" });
    this.addBuilding({ x: 36, z: 103, w: 6.2, d: 5.8, h: 2.9, mat: "wood" });
    this.addBuilding({ x: 132, z: 42, w: 13, d: 8, h: 4.2, mat: "metal" });

    // A couple of open-topped concrete firing positions.
    this.addBunker(49, -7);
    this.addBunker(-87, 56);
  }

  addBuilding({ x, z, w, d, h, mat = "plaster", rot = 0, front = true }) {
    const base = this.heightAt(x, z);
    const g = new THREE.Group();
    g.position.set(x, base, z);
    g.rotation.y = rot;
    this.group.add(g);

    const wallMat = this.wallMats[mat];
    const t = 0.28;
    const doorW = 1.8;
    const doorH = 2.25;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), this.concreteFloorMat || (this.concreteFloorMat = new THREE.MeshStandardMaterial({ color: 0x777367, roughness: 1 })));
    floor.position.y = 0.06;
    floor.receiveShadow = true;
    g.add(floor);

    const wall = (lx, lz, ww, dd, hh, yy, collision = true) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(ww, hh, dd), wallMat);
      m.position.set(lx, yy, lz);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
      if (collision) {
        // Buildings are axis-aligned in this demo.
        this.addCollider(x + lx, z + lz, ww, dd, base, base + yy + hh / 2);
      }
      return m;
    };

    // Four walls with a doorway in the +Z face.
    if (front) {
      const seg = (w - doorW) / 2;
      const leftX = -(w / 2) + seg / 2;
      const rightX = (w / 2) - seg / 2;
      wall(leftX, d / 2 - t / 2, seg, t, h, h / 2);
      wall(rightX, d / 2 - t / 2, seg, t, h, h / 2);
      wall(0, d / 2 - t / 2, doorW, t, h - doorH, doorH + (h - doorH) / 2);
    } else {
      wall(0, d / 2 - t / 2, w, t, h, h / 2);
    }
    wall(0, -d / 2 + t / 2, w, t, h, h / 2);
    wall(-w / 2 + t / 2, 0, t, d - t * 2, h, h / 2);
    wall(w / 2 - t / 2, 0, t, d - t * 2, h, h / 2);

    // Roof.
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 0.22, d + 0.9), this.roofMat);
    roof.position.y = h + 0.11;
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);

    // Roof lip / corrugation lines.
    for (let i = -Math.floor(w / 2); i <= Math.floor(w / 2); i += 2) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, d + 0.9), this.trimMat);
      rib.position.set(i, h + 0.27, 0);
      rib.castShadow = true;
      g.add(rib);
    }

    // Corner posts + door frame.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.17, h + 0.25, 0.17), this.trimMat);
        post.position.set(sx * (w / 2 - 0.05), (h + 0.25) / 2, sz * (d / 2 - 0.05));
        post.castShadow = true;
        g.add(post);
      }
    }
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, doorH, 0.12), this.trimMat);
      post.position.set(sx * doorW / 2, doorH / 2, d / 2 + 0.04);
      g.add(post);
    }

    // Window slits.
    for (const side of [-1, 1]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.75, 1.35), this.glassMat);
      win.position.set(side * (w / 2 + 0.02), Math.min(h - 0.8, 2.15), 0);
      g.add(win);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 1.45), this.trimMat);
      bar.position.set(side * (w / 2 + 0.06), Math.min(h - 0.8, 2.15), 0);
      g.add(bar);
    }

    // Interior crate / table, kept near a corner.
    if (w > 7) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.9, 1.15), this.woodMat);
      crate.position.set(-w / 2 + 1.5, 0.51, -d / 2 + 1.4);
      crate.castShadow = crate.receiveShadow = true;
      g.add(crate);
    }

    this.buildingFootprints.push({ x, z, w, d, rot });
  }

  addBunker(x, z) {
    const base = this.heightAt(x, z);
    const g = new THREE.Group();
    g.position.set(x, base, z);
    this.group.add(g);
    const mat = new THREE.MeshStandardMaterial({ color: 0x8e8a76, roughness: 1 });
    const h = 1.25;
    const walls = [
      [0, 2.7, 7.2, 0.55], [0, -2.7, 7.2, 0.55],
      [-3.35, 0, 0.55, 5.4], [3.35, 0, 0.55, 5.4]
    ];
    for (const [lx, lz, ww, dd] of walls) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(ww, h, dd), mat);
      m.position.set(lx, h / 2, lz);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      this.addCollider(x + lx, z + lz, ww, dd, base, base + h);
    }
    const floor = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.12, 5.4), this.concreteFloorMat);
    floor.position.y = 0.05;
    g.add(floor);
    // Sandbag steps.
    for (let i = 0; i < 3; i++) {
      const bag = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.28, 0.65), this.sandbagMat);
      bag.position.set(-2.2 + i * 0.45, 0.18 + i * 0.24, 3.0);
      bag.rotation.y = 0.1;
      bag.castShadow = true;
      g.add(bag);
    }
  }

  addCrate(x, z, size = 0.9, y = null) {
    const base = y === null ? this.heightAt(x, z) : y;
    const m = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), this.woodMat);
    m.position.set(x, base + size / 2, z);
    m.rotation.y = Math.random() * 0.2;
    m.castShadow = m.receiveShadow = true;
    this.group.add(m);
    this.addCollider(x, z, size, size, base, base + size);
    // Metal straps.
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x34342f, roughness: 0.7, metalness: 0.5 });
    for (const off of [-size * 0.3, size * 0.3]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(size + 0.03, 0.05, 0.06), strapMat);
      strap.position.set(x, base + size * 0.5, z + off);
      this.group.add(strap);
    }
  }

  addBarrel(x, z) {
    const base = this.heightAt(x, z);
    const mat = new THREE.MeshStandardMaterial({ color: 0x42544c, roughness: 0.7, metalness: 0.35 });
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.05, 10), mat);
    m.position.set(x, base + 0.525, z);
    m.castShadow = m.receiveShadow = true;
    this.group.add(m);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 5, 12), this.trimMat);
    rim.position.set(x, base + 0.85, z);
    rim.rotation.x = Math.PI / 2;
    this.group.add(rim);
    this.cylinderColliders.push({ x, z, r: 0.48, minY: base, maxY: base + 1.05 });
  }

  buildProps() {
    // Alpha
    this.addCrate(54, -12, 1.0);
    this.addCrate(55.2, -12.1, 0.85, this.heightAt(55.2, -12.1) + 0.9);
    this.addCrate(69, -31, 1.0);
    this.addBarrel(72, -12);
    this.addBarrel(73.1, -12.7);
    this.addBarrel(53, -26);
    // Bravo
    this.addCrate(-70, 60, 1.0);
    this.addCrate(-69, 61.1, 0.9);
    this.addBarrel(-81, 57);
    this.addBarrel(-57, 72);
    this.addCrate(-58, 84, 1.1);
    // Charlie
    this.addCrate(-101, -66, 1.0);
    this.addBarrel(-91, -56);
    this.addBarrel(-90, -55);
    this.addCrate(-111, -49, 0.9);
    // Delta
    this.addCrate(29, 107, 1.0);
    this.addBarrel(19, 116);
    this.addCrate(41, 99, 0.9);
    // Echo
    this.addCrate(137, 38, 1.1);
    this.addCrate(136, 39.2, 0.9, this.heightAt(136, 39.2) + 1.0);
    this.addBarrel(127, 47);
    this.addBarrel(126, 46);

    // Scattered cover on the open island.
    const rng = mulberry32(9130);
    for (let i = 0; i < 18; i++) {
      const a = rng() * TAU;
      const r = 32 + rng() * 155;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (this.flats.some(f => Math.hypot(x - f.x, z - f.z) < f.r * 0.7)) continue;
      if (this.spawnPoints.some(p => Math.hypot(x - p.x, z - p.z) < 11)) continue;
      if (this.heightAt(x, z) < 1.2) continue;
      if (rng() > 0.45) this.addCrate(x, z, 0.75 + rng() * 0.5);
      else this.addBarrel(x, z);
    }
  }

  buildClouds() {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, 512, 256);
    const rng = mulberry32(771);
    for (let i = 0; i < 18; i++) {
      const x = 70 + rng() * 372;
      const y = 100 + rng() * 70;
      const r = 35 + rng() * 70;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, "rgba(255,255,255,.82)");
      grad.addColorStop(0.5, "rgba(245,248,248,.42)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.66, depthWrite: false, fog: true });
    for (let i = 0; i < 12; i++) {
      const s = new THREE.Sprite(mat);
      const a = rng() * TAU;
      const r = 120 + rng() * 420;
      s.position.set(Math.cos(a) * r, 105 + rng() * 80, Math.sin(a) * r);
      s.scale.set(100 + rng() * 150, 35 + rng() * 55, 1);
      this.group.add(s);
      this.clouds.push(s);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Physics / queries                                                */
  /* ---------------------------------------------------------------- */
  resolveCircle(pos, radius, headHeight = 1.7) {
    for (const c of this.colliders) {
      if (pos.y > c.maxY - 0.05 || pos.y + headHeight < c.minY) continue;
      const nx = clamp(pos.x, c.minX, c.maxX);
      const nz = clamp(pos.z, c.minZ, c.maxZ);
      let dx = pos.x - nx;
      let dz = pos.z - nz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius) continue;
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2);
        const push = radius - d;
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
      } else {
        // Center inside the box: push out along the shallowest side.
        const px = Math.min(pos.x - c.minX, c.maxX - pos.x);
        const pz = Math.min(pos.z - c.minZ, c.maxZ - pos.z);
        if (px < pz) pos.x = pos.x - c.minX < c.maxX - pos.x ? c.minX - radius : c.maxX + radius;
        else pos.z = pos.z - c.minZ < c.maxZ - pos.z ? c.minZ - radius : c.maxZ + radius;
      }
    }
    for (const c of this.cylinderColliders) {
      if (pos.y > c.maxY || pos.y + headHeight < c.minY) continue;
      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      const rr = radius + c.r;
      const d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        pos.x += (dx / d) * (rr - d);
        pos.z += (dz / d) * (rr - d);
      }
    }
  }

  segmentBlocked(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.05) return false;
    const inv = 1 / dist;
    for (const c of this.colliders) {
      const t = rayAABB(a.x, a.y, a.z, dx * inv, dy * inv, dz * inv, c);
      if (t !== null && t > 0.05 && t < dist - 0.2) return true;
    }
    const steps = Math.ceil(dist / 2.2);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = a.x + dx * t;
      const y = a.y + dy * t;
      const z = a.z + dz * t;
      if (this.heightAt(x, z) + 0.2 > y) return true;
    }
    return false;
  }

  rayEnvironment(origin, dir, maxDist = 320) {
    let best = maxDist;
    let type = "air";
    let point = null;

    // March the height field.
    const step = 0.65;
    let prevY = origin.y;
    for (let t = 0.8; t < best; t += step) {
      const x = origin.x + dir.x * t;
      const y = origin.y + dir.y * t;
      const z = origin.z + dir.z * t;
      const h = this.heightAt(x, z);
      if (y <= h && prevY > h - 0.1) {
        best = t;
        type = "terrain";
        point = new THREE.Vector3(x, Math.max(y, h), z);
        break;
      }
      prevY = y;
      if (t > 240 && dir.y > -0.02) break;
    }

    for (const c of this.colliders) {
      const t = rayAABB(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, c);
      if (t !== null && t > 0.25 && t < best) {
        best = t;
        type = "wall";
        point = origin.clone().addScaledVector(dir, t);
      }
    }

    if (!point) {
      // Water surface.
      if (dir.y < -1e-5 && origin.y > 0) {
        const t = -origin.y / dir.y;
        if (t > 0.5 && t < best) {
          best = t;
          type = "water";
          point = origin.clone().addScaledVector(dir, t);
          point.y = 0;
        }
      }
    }

    if (!point) return null;
    return { point, distance: best, type };
  }

  /* ---------------------------------------------------------------- */
  /* Map                                                              */
  /* ---------------------------------------------------------------- */
  buildMapTexture() {
    const size = 384;
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const worldSize = 500;
    for (let py = 0; py < size; py++) {
      const z = (py / (size - 1) - 0.5) * worldSize;
      for (let px = 0; px < size; px++) {
        const x = (px / (size - 1) - 0.5) * worldSize;
        const h = this.heightAt(x, z);
        let r, g, b;
        if (h < 0) {
          const d = clamp(-h / 9, 0, 1);
          r = lerp(30, 9, d); g = lerp(83, 49, d); b = lerp(94, 63, d);
        } else if (h < 1.4) {
          const t = h / 1.4;
          r = lerp(142, 173, t); g = lerp(141, 155, t); b = lerp(103, 106, t);
        } else if (h < 7) {
          const t = (h - 1.4) / 5.6;
          r = lerp(173, 83, t); g = lerp(155, 106, t); b = lerp(106, 58, t);
        } else if (h < 14) {
          const t = (h - 7) / 7;
          r = lerp(83, 61, t); g = lerp(106, 78, t); b = lerp(58, 47, t);
        } else {
          const t = clamp((h - 14) / 8, 0, 1);
          r = lerp(107, 132, t); g = lerp(104, 124, t); b = lerp(86, 99, t);
        }
        const n = (Math.sin(x * 0.71 + z * 0.43) * 0.5 + Math.sin(x * 0.37 - z * 0.61) * 0.5) * 5;
        const i = (py * size + px) * 4;
        data[i] = clamp(r + n, 0, 255);
        data[i + 1] = clamp(g + n, 0, 255);
        data[i + 2] = clamp(b + n, 0, 255);
        data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Roads / paths between compounds.
    ctx.save();
    ctx.strokeStyle = "rgba(168,151,105,.5)";
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 4]);
    const pts = this.flats.map(f => this.worldToMap(f.x, f.z, size));
    ctx.beginPath();
    for (const p of pts) { ctx.lineTo(p.x, p.y); }
    ctx.stroke();
    ctx.restore();

    // Building footprints.
    const mapScale = size / 500;
    for (const f of this.buildingFootprints) {
      const p = this.worldToMap(f.x, f.z, size);
      const fw = f.w * mapScale;
      const fd = f.d * mapScale;
      ctx.fillStyle = "rgba(47,42,37,.82)";
      ctx.strokeStyle = "rgba(225,215,190,.55)";
      ctx.lineWidth = 1;
      ctx.fillRect(p.x - fw / 2, p.y - fd / 2, fw, fd);
      ctx.strokeRect(p.x - fw / 2, p.y - fd / 2, fw, fd);
    }

    this.mapCanvas = c;
  }

  worldToMap(x, z, size) {
    return {
      x: (x / 500 + 0.5) * size,
      y: (z / 500 + 0.5) * size
    };
  }

  /* ---------------------------------------------------------------- */
  /* Frame update                                                     */
  /* ---------------------------------------------------------------- */
  update(dt, focus) {
    this._time += dt;
    const t = this._time;
    if (this.water) {
      const pos = this.water.geometry.attributes.position;
      const base = this.waterBase;
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3];
        const z = base[i * 3 + 2];
        pos.setY(i, Math.sin(x * 0.08 + t * 0.85) * 0.075 + Math.cos(z * 0.11 + t * 0.62) * 0.06);
      }
      pos.needsUpdate = true;
      this._waterFrame = (this._waterFrame || 0) + 1;
      if (this._waterFrame % 2 === 0) this.water.geometry.computeVertexNormals();
    }
    if (focus) {
      this.sun.position.copy(focus).add(this.sunOffset);
      this.sun.target.position.copy(focus);
      this.sun.target.updateMatrixWorld();
      this.sky.position.set(focus.x, 0, focus.z);
    }
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.position.x += dt * (0.45 + (i % 4) * 0.12);
      if (c.position.x > 520) c.position.x = -520;
    }
  }
}
