import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { ELEMENTS, LANTHANID_Z, ACTINID_Z } from './data.js';

// ---------- layout ----------
const SPACING = 2.2;
const TILE = 1.7;

// metal vs nonmetal (for material treatment)
const NONMETALS = new Set(['H','B','C','N','O','F','Ne','P','S','Cl','Ar','Se','Br','Kr','I','Xe','At','Rn','Si','Ge','As','Sb','Te']);

function gridPos(el) {
  const [z] = el;
  const fBlock = LANTHANID_Z.includes(z) || ACTINID_Z.includes(z);
  let col, row;
  if (fBlock) {
    // pull-out rows below the main body, starting at the group-3 column
    const idx = (z - 57) % 15;      // 57..71 and 89..103 -> 0..14
    col = idx + 3;
    row = LANTHANID_Z.includes(z) ? 8.9 : 10.1;
  } else {
    col = el[3];
    row = el[4];
  }
  const x = (col - 9.5) * SPACING;
  const y = (4.6 - row) * SPACING;  // period 1 on top, f-rows below
  return new THREE.Vector3(x, y, 0);
}

// ---------- scene ----------
const canvas = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e14);
scene.fog = new THREE.Fog(0x0b0e14, 60, 120);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 300);
camera.position.set(0, -2, 42);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 6;
controls.maxDistance = 100;

scene.add(new THREE.AmbientLight(0x334, 0.5));
const key = new THREE.DirectionalLight(0xffffff, 1.6);
key.position.set(8, 14, 20);
scene.add(key);
const rim = new THREE.DirectionalLight(0x88aaff, 0.5);
rim.position.set(-12, -6, -10);
scene.add(rim);

// ---------- element tiles ----------
const tileGeo = new RoundedBoxGeometry(TILE, TILE, 0.4, 3, 0.09);
const labelGeo = new THREE.PlaneGeometry(TILE * 0.92, TILE * 0.92);
const tiles = [];

function makeLabel(el) {
  const [z, sym, name] = el;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.textAlign = 'center';
  g.shadowColor = 'rgba(0,0,0,0.6)';
  g.shadowBlur = 8;
  g.font = '700 108px system-ui, sans-serif';
  g.fillText(sym, 128, 148);
  g.font = '600 34px system-ui, sans-serif';
  g.fillText(z, 128, 52);
  g.font = '500 30px system-ui, sans-serif';
  g.fillText(name, 128, 224);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
}

for (const el of ELEMENTS) {
  const [z, sym, name, group, period, phase, hex, form] = el;
  const isMetal = !NONMETALS.has(sym);
  const isGas = phase === 'g' || phase === 'n';
  const isLiquid = phase === 'l';
  const isSynthetic = phase === 'a';

  const color = new THREE.Color(hex);
  const mat = new THREE.MeshStandardMaterial({ color });

  if (isGas) {
    // gases: translucent, glassy, faint self-glow
    mat.transparent = true;
    mat.opacity = phase === 'n' ? 0.3 : 0.45;
    mat.metalness = 0.1;
    mat.roughness = 0.15;
    mat.emissive = color.clone().multiplyScalar(0.55);
    mat.emissiveIntensity = 0.75;
  } else if (isLiquid) {
    mat.metalness = isMetal ? 0.95 : 0.3;
    mat.roughness = 0.12;
  } else if (isSynthetic) {
    mat.metalness = isMetal ? 0.75 : 0.2;
    mat.roughness = 0.4;
    mat.emissive = color.clone();
    mat.emissiveIntensity = 0.15; // pulsing in the loop
  } else if (isMetal) {
    mat.metalness = 0.92;
    mat.roughness = 0.28;
  } else {
    mat.metalness = 0.05;
    mat.roughness = 0.75;
  }

  const mesh = new THREE.Mesh(tileGeo, mat);
  const pos = gridPos(el);
  mesh.position.copy(pos);
  scene.add(mesh);

  const label = new THREE.Mesh(labelGeo, makeLabel(el));
  label.position.set(pos.x, pos.y, 0.21);
  scene.add(label);

  tiles.push({
    el, mesh, label, pos,
    phase, isGas, isLiquid, isSynthetic,
    baseEmissive: mat.emissiveIntensity ?? 0,
    pulseOffset: Math.random() * Math.PI * 2,
    hoverT: 0,
  });
}

// f-block separator labels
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
  m.position.set(-16.4, y, 0.1);
  scene.add(m);
}
addSeriesLabel('Lanthanides', (4.6 - 8.9) * SPACING);
addSeriesLabel('Actinides', (4.6 - 10.1) * SPACING);

// ---------- interaction ----------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let hovered = null;
let selected = null;
const focusTarget = new THREE.Vector3(0, 0, 0);
let focusing = false;

const card = document.getElementById('card');

function pick(ev) {
  pointer.x = (ev.clientX / innerWidth) * 2 - 1;
  pointer.y = -(ev.clientY / innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(tiles.map(t => t.mesh), false);
  if (!hits.length) return null;
  return tiles.find(t => t.mesh === hits[0].object);
}

renderer.domElement.addEventListener('pointermove', ev => {
  const t = pick(ev);
  if (t !== hovered) {
    hovered = t;
    renderer.domElement.style.cursor = t ? 'pointer' : 'grab';
  }
});

renderer.domElement.addEventListener('click', ev => {
  const t = pick(ev);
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
  card.querySelector('.meta').textContent = `No. ${z} · period ${period}${phase === 'n' ? '' : ` · ${phaseName}`}`;
  card.querySelector('.form').textContent = form;
});

function clearSelection() {
  selected = null;
  card.style.display = 'none';
  focusTarget.set(0, 0, 0);
  focusing = true;
}

addEventListener('keydown', ev => { if (ev.key === 'Escape') clearSelection(); });

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- loop ----------
const clock = new THREE.Clock();
const _v = new THREE.Vector3();

function animate() {
  requestAnimationFrame(animate);
  const t = clock.getElapsedTime();

  for (const tile of tiles) {
    // hover scale
    const want = (tile === hovered || tile === selected) ? 1 : 0;
    tile.hoverT += (want - tile.hoverT) * 0.18;
    const s = 1 + tile.hoverT * 0.12;
    tile.mesh.scale.setScalar(s);

    // gases shimmer slightly
    if (tile.isGas) {
      tile.mesh.material.opacity = (tile.el[5] === 'n' ? 0.3 : 0.45) + Math.sin(t * 1.7 + tile.pulseOffset) * 0.05;
    }
    // liquids sway
    if (tile.isLiquid) {
      tile.mesh.position.y = tile.pos.y + Math.sin(t * 2.2 + tile.pulseOffset) * 0.06;
    }
    // synthetic elements pulse faintly
    if (tile.isSynthetic) {
      tile.mesh.material.emissiveIntensity = 0.1 + 0.12 * (0.5 + 0.5 * Math.sin(t * 2.4 + tile.pulseOffset));
    }
    // keep label glued in front (liquid bobbing)
    tile.label.position.y = tile.mesh.position.y;
    tile.label.scale.setScalar(s);
  }

  // camera focus easing toward selection / home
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