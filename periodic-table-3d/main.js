import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { ELEMENTS, LANTHANID_Z, ACTINID_Z } from './data.js';
import { REACT, REAGENTS, REAGENT_SET, intensityInfo } from './reactivity.js';

// ---------- constants ----------
const SPACING = 2.6;
const TILE = 1.9;

// deterministic per-element pseudo-random (seeded by Z)
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NONMETALS = new Set(['H','B','C','N','O','F','Ne','P','S','Cl','Ar','Se','Br','Kr','I','Xe','At','Rn','Si','Ge','As','Sb','Te']);

// metals soft enough to be stored as lumps rather than ingots
const SOFT_METALS = new Set(['Li','Na','K','Rb','Cs','Ga','In','Sn','Pb','Tl']);

// ---------- layout ----------
function gridPos(el) {
  const [z] = el;
  const fBlock = LANTHANID_Z.includes(z) || ACTINID_Z.includes(z);
  let col, row;
  if (fBlock) {
    const idx = (z - 57) % 15;
    col = idx + 3;
    row = LANTHANID_Z.includes(z) ? 8.9 : 10.1;
  } else {
    col = el[3];
    row = el[4];
  }
  const x = (col - 9.5) * SPACING;
  const y = (4.6 - row) * SPACING;
  return new THREE.Vector3(x, y, 0);
}

// ---------- scene ----------
const canvas = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e14);
scene.fog = new THREE.Fog(0x0b0e14, 70, 140);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 300);
camera.position.set(0, -2, 50);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 5;
controls.maxDistance = 110;

scene.add(new THREE.AmbientLight(0x445, 0.6));
const key = new THREE.DirectionalLight(0xffffff, 1.6);
key.position.set(8, 14, 20);
scene.add(key);
const rim = new THREE.DirectionalLight(0x88aaff, 0.5);
rim.position.set(-12, -6, -10);
scene.add(rim);

// ---------- shared textures ----------
function radialTexture(inner, outer, softness = 0.55) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 6, 64, 64, 64);
  grad.addColorStop(0, inner);
  grad.addColorStop(softness, outer);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}
const puffTex = radialTexture('rgba(255,255,255,0.85)', 'rgba(255,255,255,0.30)');
const glowTex = radialTexture('rgba(255,255,255,0.9)', 'rgba(255,255,255,0.25)', 0.4);

// ---------- label sprites ----------
function makeLabelSprite(el) {
  const [z, sym, name] = el;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.shadowColor = 'rgba(0,0,0,0.65)';
  g.shadowBlur = 8;
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.font = '700 104px system-ui, sans-serif';
  g.fillText(sym, 128, 146);
  g.font = '600 32px system-ui, sans-serif';
  g.fillText(z, 128, 50);
  g.font = '500 28px system-ui, sans-serif';
  g.fillText(name, 128, 222);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  spr.scale.set(TILE * 0.9, TILE * 0.9, 1);
  return spr;
}

// ---------- solid builders ----------
// cast ingot: trapezoidal bar (wider at the base) — the classic metal form
function ingotGeometry(rand) {
  const w = 1.05, h = 0.62, d = 0.72;
  const geo = new THREE.BoxGeometry(w, h, d, 2, 2, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    // taper: top narrower than bottom (draft angle like a cast ingot)
    const taper = 1 - 0.22 * ((y + h / 2) / h);
    pos.setX(i, pos.getX(i) * taper);
    // slight roughness on faces
    pos.setX(i, pos.getX(i) + (rand() - 0.5) * 0.02);
    pos.setZ(i, pos.getZ(i) + (rand() - 0.5) * 0.02);
  }
  geo.computeVertexNormals();
  return geo;
}

// soft metal lump (alkali metals are soft enough to cut with a knife)
function lumpGeometry(rand) {
  const geo = new THREE.IcosahedronGeometry(0.52, 2);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = 1 + (rand() - 0.5) * 0.35;
    v.multiplyScalar(n);
    v.y *= 0.75; // squashed
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

// crystal cluster: several angular shards merged into one geometry
function crystalGeometry(rand, count = 5, spread = 0.42) {
  const parts = [];
  for (let i = 0; i < count; i++) {
    const shard = i === 0
      ? new THREE.OctahedronGeometry(0.34 + rand() * 0.12, 0)
      : new THREE.OctahedronGeometry(0.14 + rand() * 0.16, 0);
    // stretch shards into prisms
    shard.scale(0.7 + rand() * 0.6, 1.2 + rand() * 1.4, 0.7 + rand() * 0.6);
    const ang = rand() * Math.PI * 2;
    const r = i === 0 ? 0 : spread * (0.4 + rand() * 0.8);
    shard.rotateX((rand() - 0.5) * 0.9);
    shard.rotateZ((rand() - 0.5) * 0.9);
    shard.translate(Math.cos(ang) * r, (rand() - 0.5) * 0.3, Math.sin(ang) * r * 0.6);
    parts.push(shard);
  }
  const merged = mergeGeometries(parts, false);
  merged.computeVertexNormals();
  return merged;
}

// flake stack (graphite): thin offset plates
function flakeGeometry(rand) {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const plate = new THREE.CylinderGeometry(0.42 - i * 0.05, 0.46 - i * 0.05, 0.07, 7);
    plate.rotateZ((rand() - 0.5) * 0.25);
    plate.rotateX((rand() - 0.5) * 0.25);
    plate.translate((rand() - 0.5) * 0.16, -0.28 + i * 0.15, (rand() - 0.5) * 0.1);
    parts.push(plate);
  }
  const merged = mergeGeometries(parts, false);
  merged.computeVertexNormals();
  return merged;
}

// waxy chunk (phosphorus)
function waxGeometry(rand) {
  const geo = new THREE.DodecahedronGeometry(0.5, 1);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    v.multiplyScalar(1 + (rand() - 0.5) * 0.22);
    pos.setXYZ(i, v.x, v.y * 0.85, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function solidMesh(el, rand) {
  const [z, sym, name, group, period, phase, hex] = el;
  const isMetal = !NONMETALS.has(sym);
  const color = new THREE.Color(hex);
  const mat = new THREE.MeshStandardMaterial({ color });

  let geo;
  if (isMetal) {
    mat.metalness = 0.92;
    mat.roughness = 0.26;
    geo = SOFT_METALS.has(sym) ? lumpGeometry(rand) : ingotGeometry(rand);
  } else if (sym === 'C') {
    mat.metalness = 0.35;
    mat.roughness = 0.5;
    geo = flakeGeometry(rand);
  } else if (sym === 'P') {
    mat.metalness = 0.05;
    mat.roughness = 0.6;
    geo = waxGeometry(rand);
  } else if (sym === 'S' || sym === 'I' || sym === 'Se' || sym === 'Pb') {
    // S: bright yellow octahedra; I: violet crystals; Se: gray crystals; Pb handled as metal-ish below
    mat.metalness = 0.1;
    mat.roughness = 0.45;
    geo = crystalGeometry(rand, sym === 'S' ? 6 : 5, 0.4);
    if (sym === 'I') { mat.color.set(hex); mat.emissive = color.clone().multiplyScalar(0.25); }
  } else {
    // other solid nonmetals/metalloids: faceted mineral chunks
    mat.metalness = 0.15;
    mat.roughness = 0.55;
    geo = crystalGeometry(rand, 4, 0.35);
  }

  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.set((rand() - 0.5) * 0.5, rand() * Math.PI * 2, (rand() - 0.5) * 0.4);
  mesh.position.y = -0.15;
  return mesh;
}

// ---------- liquid builder: glass beaker + sloshing fluid ----------
const BEAKER_R = 0.62;
const BEAKER_H = 1.15;

function liquidGroup(el, rand) {
  const [z, sym, name, group, period, phase, hex] = el;
  const isMetalLiquid = sym === 'Hg';
  const color = new THREE.Color(hex);
  const group3 = new THREE.Group();

  // glass beaker (open cylinder + base disc)
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0,
    roughness: 0.05,
    transmission: 0.95,
    thickness: 0.25,
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(BEAKER_R, BEAKER_R * 0.96, BEAKER_H, 24, 1, true),
    glassMat
  );
  wall.position.y = BEAKER_H / 2 - 0.55;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(BEAKER_R * 0.96, BEAKER_R * 0.96, 0.08, 24), glassMat);
  base.position.y = -0.55 + 0.04;
  group3.add(wall, base);

  // fluid: tall cylinder clipped by a tilting plane -> sloshing surface.
  // Fluid sits INSIDE the beaker (radius < wall) so the glass reads as glass.
  const fill = 0.72; // fraction of beaker height
  const fluidR = BEAKER_R * 0.88;
  const beakerBottom = -0.47; // top of the beaker base disc
  const surfaceY = beakerBottom + BEAKER_H * fill;
  const headroom = 0.35; // extra height above the surface for slosh
  const fluidH = (surfaceY - beakerBottom) + headroom;
  const fluidGeo = new THREE.CylinderGeometry(fluidR, fluidR * 0.98, fluidH, 24);
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const fluidMat = new THREE.MeshPhysicalMaterial({
    color,
    metalness: isMetalLiquid ? 0.9 : 0.05,
    roughness: isMetalLiquid ? 0.12 : 0.3,
    clearcoat: isMetalLiquid ? 1 : 0.4,
    clearcoatRoughness: 0.15,
    emissive: color.clone().multiplyScalar(isMetalLiquid ? 0 : 0.25),
    transparent: true,
    opacity: isMetalLiquid ? 1 : 0.95,
    clippingPlanes: [clipPlane],
    side: THREE.DoubleSide,
  });
  const fluid = new THREE.Mesh(fluidGeo, fluidMat);
  fluid.position.y = beakerBottom + fluidH / 2;
  group3.add(fluid);

  // faint vapor wisps above bromine
  if (sym === 'Br') {
    const vapor = new THREE.Sprite(new THREE.SpriteMaterial({
      map: puffTex, color: 0x7a2f1a, transparent: true, opacity: 0.4, depthWrite: false,
    }));
    vapor.scale.set(1.5, 1.1, 1);
    vapor.position.y = 0.95;
    group3.add(vapor);
  }

  return { group: group3, fluid, clipPlane, fluidY: surfaceY, container: group3, rand, phase: 'l' };
}

// ---------- gas builder: cloud of drifting puffs ----------
function gasGroup(el, rand) {
  const [z, sym, name, group, period, phase, hex] = el;
  const color = new THREE.Color(hex);
  const group3 = new THREE.Group();
  const isNoble = phase === 'n';
  const puffs = [];

  const n = isNoble ? 8 : 10;
  const baseOpacity = isNoble ? 0.20 : 0.38;
  const mat = new THREE.SpriteMaterial({
    map: puffTex,
    color,
    transparent: true,
    opacity: baseOpacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  for (let i = 0; i < n; i++) {
    const spr = new THREE.Sprite(mat.clone());
    const s = 0.6 + rand() * 0.8;
    spr.scale.set(s, s * (0.75 + rand() * 0.4), 1);
    const ang = rand() * Math.PI * 2;
    const r = 0.15 + rand() * 0.62;
    spr.position.set(Math.cos(ang) * r, (rand() - 0.5) * 0.9, Math.sin(ang) * r * 0.5);
    spr.userData = {
      baseX: spr.position.x, baseY: spr.position.y, baseZ: spr.position.z,
      speed: 0.4 + rand() * 0.8,
      phase: rand() * Math.PI * 2,
      amp: 0.06 + rand() * 0.12,
      orbit: (rand() - 0.5) * 0.5,
    };
    puffs.push(spr);
    group3.add(spr);
  }

  // neon: faint red-orange glow halo
  if (sym === 'Ne') {
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xff5a3c, transparent: true, opacity: 0.28,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    halo.scale.set(2.1, 2.1, 1);
    group3.add(halo);
    group3.userData.halo = halo;
  }

  return { group: group3, puffs, baseOpacity, rand, phase };
}

// ---------- synthetic/radioactive: ingot with pulse (reuse solid, flag for loop) ----------
// handled via solidMesh + pulsing flag

// ---------- build all elements ----------
const tiles = [];
const pickMeshes = [];

for (const el of ELEMENTS) {
  const [z, sym, name, group, period, phase, hex, form] = el;
  const rand = mulberry32(z * 7919 + 13);
  const pos = gridPos(el);
  const container = new THREE.Group();
  container.position.copy(pos);
  scene.add(container);

  const tile = {
    el, container, pos, phase, form,
    isGas: phase === 'g' || phase === 'n',
    isLiquid: phase === 'l',
    isSynthetic: phase === 'a',
    hoverT: 0,
    dimT: 0, // 0 = full, 1 = fully dimmed (non-reactive with selection)
    pulseOffset: rand() * Math.PI * 2,
  };

  if (tile.isLiquid) {
    const liq = liquidGroup(el, rand);
    container.add(liq.group);
    tile.liquid = liq;
  } else if (tile.isGas) {
    const gas = gasGroup(el, rand);
    container.add(gas.group);
    tile.gas = gas;
  } else {
    // solids and synthetics: their solid natural form
    const solid = solidMesh(el, rand);
    container.add(solid);
    tile.solid = solid;
  }

  // label floats in front
  const label = makeLabelSprite(el);
  label.position.set(0, 0, TILE * 0.75);
  container.add(label);

  // collect every material in the tile for dimming
  const mats = [];
  container.traverse(o => {
    if (o.material) {
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of list) {
        if (mats.includes(m)) continue;
        m.userData.baseOpacity = m.opacity;
        mats.push(m);
      }
    }
  });
  tile.mats = mats;

  // invisible pick target covering the cell
  const pick = new THREE.Mesh(
    new THREE.BoxGeometry(TILE * 1.05, TILE * 1.05, TILE * 1.1),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  container.add(pick);
  pickMeshes.push(pick);
  pick.userData.tile = tile;

  tiles.push(tile);
}

// f-block labels
function addSeriesLabel(text, y) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(160,172,196,0.9)';
  g.font = '600 34px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillText(text, 256, 44);
  const tex = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 0.55),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  m.position.set(-19.5, y, 0.1);
  scene.add(m);
}
addSeriesLabel('Lanthanides', (4.6 - 8.9) * SPACING);
addSeriesLabel('Actinides', (4.6 - 10.1) * SPACING);

// ---------- reagent beakers (H2O, acids, O2, NaOH) ----------
// One beaker per reagent, parked below the table. Clickable like elements.
const REAGENT_BEAKER_Y = -17.5;
const REAGENT_SPACING = 4.6;
const reagentTiles = [];

function reagentLabel(sym, name) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.shadowColor = 'rgba(0,0,0,0.65)';
  g.shadowBlur = 8;
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.font = '700 72px system-ui, sans-serif';
  g.fillText(sym, 128, 120);
  g.font = '500 30px system-ui, sans-serif';
  g.fillText(name, 128, 190);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  spr.scale.set(TILE * 1.1, TILE * 1.1, 1);
  return spr;
}

function reagentBeaker(sym, name, idx) {
  const rand = mulberry32(sym.length * 131 + 7);
  const liq = liquidGroup([0, sym, name, 0, 0, 'l', '#7ab8d8', 'reagent'], rand);
  // tint the fluid per reagent
  const tints = { H2O: 0x7ab8d8, HCl: 0xd8e8f0, H2SO4: 0xe8e0c0, HNO3: 0xf0e8d0, aquaRegia: 0xe8a838, NaOH: 0xc8d8e8 };
  liq.fluid.material.color.setHex(tints[sym] ?? 0x7ab8d8);
  const container = new THREE.Group();
  const x = (idx - (REAGENTS.length - 1) / 2) * REAGENT_SPACING;
  container.position.set(x, REAGENT_BEAKER_Y, 0);
  container.add(liq.group);
  const label = reagentLabel(sym, name);
  label.position.set(0, 0, TILE * 0.75);
  container.add(label);
  const pick = new THREE.Mesh(
    new THREE.BoxGeometry(TILE * 1.05, TILE * 1.05, TILE * 1.1),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  container.add(pick);
  const tile = {
    el: [0, sym, name, 0, 0, 'l', '#7ab8d8', 'reagent'],
    container, pos: container.position, phase: 'l', form: 'reagent',
    isGas: false, isLiquid: true, isSynthetic: false, isReagent: true,
    hoverT: 0, dimT: 0, pulseOffset: rand() * Math.PI * 2,
    liquid: liq,
  };
  const mats = [];
  container.traverse(o => {
    if (o.material) {
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of list) {
        if (mats.includes(m)) continue;
        m.userData.baseOpacity = m.opacity;
        mats.push(m);
      }
    }
  });
  tile.mats = mats;
  pick.userData.tile = tile;
  pickMeshes.push(pick);
  reagentTiles.push(tile);
  scene.add(container);
  return tile;
}

REAGENTS.forEach(([sym, name], idx) => reagentBeaker(sym, name, idx));

// ---------- interaction ----------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let hovered = null;
let selected = null;
const focusTarget = new THREE.Vector3(0, 0, 0);
let focusing = false;

// ---------- reaction beams ----------
const beamGroup = new THREE.Group();
scene.add(beamGroup);
const beams = []; // { line, tile, intensity, phase }

function buildBeams(tile) {
  clearBeams();
  const sym = tile.el[1];
  const react = REACT.get(sym);
  if (!react) return;
  const from = tile.container.position;
  for (const [other, intensity] of react) {
    const otherTile = tiles.find(t => t.el[1] === other) || reagentTiles.find(t => t.el[1] === other);
    if (!otherTile) continue;
    const info = intensityInfo(intensity);
    if (!info) continue;
    const to = otherTile.container.position;
    // stop the beam at the target's surface, not its center: pull the end
    // point back toward the source by ~0.9 tile units
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    dir.normalize();
    const end = to.clone().addScaledVector(dir, -0.9);
    const start = from.clone().addScaledVector(dir, 0.9);
    const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const mat = new THREE.LineBasicMaterial({
      color: info.color, transparent: true, opacity: 0.3 + intensity * 0.18,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.userData = { intensity, phase: Math.random() * Math.PI * 2, baseOpacity: mat.opacity };
    beamGroup.add(line);
    beams.push({ line, tile: otherTile, intensity });
  }
}

function clearBeams() {
  for (const b of beams) {
    beamGroup.remove(b.line);
    b.line.geometry.dispose();
    b.line.material.dispose();
  }
  beams.length = 0;
}

const card = document.getElementById('card');

function pickTile(ev) {
  pointer.x = (ev.clientX / innerWidth) * 2 - 1;
  pointer.y = -(ev.clientY / innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(pickMeshes, false);
  if (!hits.length) return null;
  return hits[0].object.userData.tile;
}

renderer.domElement.addEventListener('pointermove', ev => {
  const t = pickTile(ev);
  if (t !== hovered) {
    hovered = t;
    renderer.domElement.style.cursor = t ? 'pointer' : 'grab';
  }
});

renderer.domElement.addEventListener('click', ev => {
  const t = pickTile(ev);
  if (!t) { clearSelection(); return; }
  selected = t;
  focusTarget.copy(t.pos);
  focusing = true;
  const [z, sym, name, group, period, phase, hex, form] = t.el;
  card.style.display = 'block';
  card.querySelector('.sym').textContent = sym;
  card.querySelector('.sym').style.color = hex;
  card.querySelector('.name').textContent = name;
  const phaseName = { s: 'Solid', l: 'Liquid', g: 'Gas', n: 'Noble gas', a: 'Radioactive / synthetic' }[phase];
  card.querySelector('.meta').textContent = REAGENT_SET.has(sym)
    ? 'Reagent'
    : `No. ${z} · period ${period} · ${phaseName}`;
  card.querySelector('.form').textContent = form;

  // reactivity: dim non-reactive tiles, draw beams to reactive ones
  const react = REACT.get(sym) || new Map();
  for (const tile of tiles) {
    tile.dimTarget = react.has(tile.el[1]) ? 0 : 1;
  }
  for (const rt of reagentTiles) {
    rt.dimTarget = react.has(rt.el[1]) ? 0 : 1;
  }
  buildBeams(t);
  showReactivityList(t);
});

function showReactivityList(tile) {
  const sym = tile.el[1];
  const react = REACT.get(sym) || new Map();
  const entries = [...react.entries()]
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);
  const list = document.getElementById('react-list');
  list.innerHTML = '';
  if (!entries.length) {
    list.innerHTML = '<div class="rx-none">No common RTP reactions</div>';
    return;
  }
  for (const [other, v] of entries) {
    const info = intensityInfo(v);
    const row = document.createElement('div');
    row.className = 'rx-row';
    row.innerHTML = `<span class="rx-dot" style="background:${info.color}"></span>` +
      `<span class="rx-sym">${other}</span>` +
      `<span class="rx-v">${info.label}</span>`;
    list.appendChild(row);
  }
}

function clearSelection() {
  selected = null;
  card.style.display = 'none';
  document.getElementById('react-list').innerHTML = '';
  clearBeams();
  for (const tile of tiles) tile.dimTarget = 0;
  for (const rt of reagentTiles) rt.dimTarget = 0;
  focusTarget.set(0, 0, 0);
  focusing = true;
}

addEventListener('keydown', ev => { if (ev.key === 'Escape') clearSelection(); });

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- dimming ----------
const _dimColor = new THREE.Color(0x3a4050);

function applyDim(tile) {
  const d = tile.dimT;
  for (const m of tile.mats) {
    if (m.userData.baseColor === undefined) {
      // snapshot on first use (before any dimming is applied)
      m.userData.baseColor = m.color ? m.color.clone() : null;
      m.userData.baseTransparent = m.transparent;
      m.userData.baseEmissiveIntensity = m.emissiveIntensity ?? 0;
    }
    if (d < 0.01) {
      // restore
      if (m.userData.baseColor && m.color) m.color.copy(m.userData.baseColor);
      if (m.userData.baseOpacity !== undefined) m.opacity = m.userData.baseOpacity;
      m.transparent = m.userData.baseTransparent;
      if (m.emissiveIntensity !== undefined) m.emissiveIntensity = m.userData.baseEmissiveIntensity;
      continue;
    }
    if (m.color && m.userData.baseColor) {
      m.color.copy(m.userData.baseColor).lerp(_dimColor, d * 0.85);
    }
    if (m.userData.baseOpacity !== undefined) {
      m.opacity = m.userData.baseOpacity * (1 - d * 0.75);
      m.transparent = true;
    }
    if (m.emissiveIntensity !== undefined) {
      m.emissiveIntensity = m.userData.baseEmissiveIntensity * (1 - d);
    }
  }
}

// ---------- animation ----------
window.__pt = { scene, tiles, camera, renderer, controls, THREE };
const clock = new THREE.Clock();
const _normal = new THREE.Vector3();
const _surfacePoint = new THREE.Vector3();

function animate() {
  requestAnimationFrame(animate);
  const t = clock.getElapsedTime();

  for (const tile of tiles) {
    // hover / selection scale
    const want = (tile === hovered || tile === selected) ? 1 : 0;
    tile.hoverT += (want - tile.hoverT) * 0.18;
    tile.container.scale.setScalar(1 + tile.hoverT * 0.12);

    // dimming: non-reactive tiles fade toward gray/translucent
    const dimWant = tile.dimTarget ?? 0;
    tile.dimT += (dimWant - tile.dimT) * 0.12;
    applyDim(tile);

    if (tile.isLiquid) {
      // sloshing: tilt the clip plane with two superposed waves.
      // Clipping planes are WORLD space. Build the plane through the surface
      // point using the CONTAINER's matrix (not the fluid's): the fluid mesh
      // wobbles with rotation.z, and a rotated matrix would drag the surface
      // point up/down, flipping which side gets clipped.
      const { clipPlane, fluidY, fluid, container } = tile.liquid;
      const tilt = Math.sin(t * 2.1 + tile.pulseOffset) * 0.16 + Math.sin(t * 3.7 + tile.pulseOffset * 2) * 0.07;
      // three.js keeps the half-space where dot(n, p) + c > 0, so the normal
      // must point DOWN for the fluid to pool below the surface plane.
      _normal.set(-tilt, -1, -Math.sin(t * 1.6 + tile.pulseOffset) * 0.06).normalize();
      _surfacePoint.set(0, fluidY, 0).applyMatrix4(container.matrixWorld);
      clipPlane.normal.copy(_normal);
      clipPlane.constant = -_normal.dot(_surfacePoint);
      fluid.rotation.z = -tilt * 0.35;
    }

    if (tile.isGas) {
      for (const spr of tile.gas.puffs) {
        const u = spr.userData;
        spr.position.x = u.baseX + Math.sin(t * u.speed + u.phase) * u.amp;
        spr.position.y = u.baseY + Math.sin(t * u.speed * 0.7 + u.phase * 1.3) * u.amp * 1.4;
        spr.position.z = u.baseZ + Math.cos(t * u.speed * 0.5 + u.phase) * u.amp * 0.5;
        // slow orbit around cell center
        const a = t * u.orbit * 0.3;
        const ca = Math.cos(a), sa = Math.sin(a);
        const px = spr.position.x, pz = spr.position.z;
        spr.position.x = px * ca - pz * sa;
        spr.position.z = px * sa + pz * ca;
        // breathing opacity
        spr.material.opacity = tile.gas.baseOpacity * (0.75 + 0.25 * Math.sin(t * 1.3 + u.phase));
      }
      if (tile.gas.group.userData.halo) {
        tile.gas.group.userData.halo.material.opacity = 0.2 + 0.12 * (0.5 + 0.5 * Math.sin(t * 2.2 + tile.pulseOffset));
      }
    }

    if (tile.isSynthetic && tile.solid) {
      tile.solid.material.emissive = tile.solid.material.emissive || new THREE.Color();
      const c = new THREE.Color(tile.el[6]);
      tile.solid.material.emissive.copy(c);
      tile.solid.material.emissiveIntensity = 0.08 + 0.14 * (0.5 + 0.5 * Math.sin(t * 2.4 + tile.pulseOffset));
      tile.solid.rotation.y += 0.004;
    }
  }

  // reagent beakers: same slosh + dim as liquid tiles
  for (const tile of reagentTiles) {
    const want = (tile === hovered || tile === selected) ? 1 : 0;
    tile.hoverT += (want - tile.hoverT) * 0.18;
    tile.container.scale.setScalar(1 + tile.hoverT * 0.12);
    const dimWant = tile.dimTarget ?? 0;
    tile.dimT += (dimWant - tile.dimT) * 0.12;
    applyDim(tile);
    const { clipPlane, fluidY, fluid, container } = tile.liquid;
    const tilt = Math.sin(t * 2.1 + tile.pulseOffset) * 0.16;
    _normal.set(-tilt, -1, 0).normalize();
    _surfacePoint.set(0, fluidY, 0).applyMatrix4(container.matrixWorld);
    clipPlane.normal.copy(_normal);
    clipPlane.constant = -_normal.dot(_surfacePoint);
    fluid.rotation.z = -tilt * 0.35;
  }

  // reaction beams: pulse faster/brighter with intensity
  for (const b of beams) {
    const pulse = 0.5 + 0.5 * Math.sin(t * (1.5 + b.intensity * 1.6) + b.line.userData.phase);
    b.line.material.opacity = b.line.userData.baseOpacity * (0.55 + 0.45 * pulse);
  }

  if (focusing) {
    controls.target.lerp(focusTarget, 0.06);
    if (controls.target.distanceTo(focusTarget) < 0.02) {
      controls.target.copy(focusTarget);
      focusing = false;
    }
  }

  controls.update();
  renderer.render(scene, camera);
}
animate();