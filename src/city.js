/* Генерация города, спецздания, маркеры, радар-карта */

import * as THREE from 'three';

import { CFG, G, rand, randi, clamp, dist2d, mulberry32 } from './state.js';

import { scene, GEO, MAT, matOf, makeMarkerMesh, makeSignTex } from './gfx.js';

import { makeHuman, spawnParkedCar, addPickup } from './entities.js';

var SPECIALS = {
  '40|40': 'gun', '-40|40': 'food', '120|-40': 'hosp', '-40|-120': 'police',
  '40|-120': 'spray', '120|40': 'taxi', '-120|-40': 'pizza', '-120|120': 'chop',
  '-280|40': 'market', '200|-280': 'market', '-200|200': 'market',
};

var POI_DEF = {
  gun:    { name: 'Оружейка «Барс»',      color: 0xff8c1a, mx: 10,  mz: 40,   col: '#ff8c1a' },
  food:   { name: 'БургерМэтт',            color: 0x7fe06a, mx: -10, mz: 40,   col: '#7fe06a' },
  hosp:   { name: 'Горбольница №1',        color: 0xff5a5a, mx: 90,  mz: -40,  col: '#ff5a5a' },
  police: { name: 'Полицейский участок',   color: 0x4f8cff, mx: -10, mz: -120, col: '#4f8cff' },
  spray:  { name: 'АвтоСпрей',             color: 0x6ad8e0, mx: 10,  mz: -120, col: '#6ad8e0' },
  taxi:   { name: 'Таксопарк №1',          color: 0xffd23f, mx: 90,  mz: 40,   col: '#ffd23f' },
  pizza:  { name: 'Пиццерия «Марио»',      color: 0xff8ac2, mx: -90, mz: -40,  col: '#ff8ac2' },
  chop:   { name: 'Гараж-Скупка',          color: 0xb0b8c4, mx: -90, mz: 120,  col: '#b0b8c4' },
  market: { name: 'Продукты 24',            color: 0xffb347, mx: 0,    mz: 0,    col: '#ffb347' },
};

var SPECIAL_BOX = {
  gun: 0x4a4f57, food: 0x7a4a2f, hosp: 0xcfd4da, police: 0x3a4a6b,
  spray: 0x2f6f6a, taxi: 0x57534a, pizza: 0x8a3a4a, chop: 0x4a443f,
  market: 0x2e5a3a,
};

var SPECIAL_SIGN = {
  gun: ['ОРУЖЕЙКА', '#1a1d22', '#ffb347'], food: ['БУРГЕРМАТТ', '#3a2214', '#ffd23f'],
  hosp: ['+ ГОСПИТАЛЬ +', '#e8e8e8', '#d02a2a'], police: ['ПОЛИЦИЯ', '#16223a', '#7fb2ff'],
  spray: ['АВТОСПРЕЙ', '#0e3030', '#7fe8e0'], taxi: ['ТАКСОПАРК', '#26241c', '#ffd23f'],
  pizza: ['ПИЦЦЕРИЯ', '#3a1420', '#ff9ac8'], chop: ['СКУПКА АВТО', '#1c1916', '#c9d3de'],
  market: ['ПРОДУКТЫ 24', '#14261a', '#ffd23f'],
};

function getZoneName(x, z) {
  if (Math.abs(x) < 170 && Math.abs(z) < 170) return 'ЦЕНТР';
  if (x < 0 && z < 0) return 'ДОКЛЕНД';
  if (x >= 0 && z < 0) return 'ВОСТОЧНАЯ ПРОМЗОНА';
  if (x < 0 && z >= 0) return 'ЗАПАДНЫЙ ПАРК';
  return 'САУТ-САЙД';
}

function addCollider(x, z, w, d) { G.colliders.push({ x1: x - w / 2, z1: z - d / 2, x2: x + w / 2, z2: z + d / 2 }); }

function pointInColliders(x, z, pad) {
  pad = pad || 0;
  for (const c of G.colliders) if (x > c.x1 - pad && x < c.x2 + pad && z > c.z1 - pad && z < c.z2 + pad) return true;
  return false;
}

function sidewalkPoint(nearX, nearZ, minD, maxD) {
  for (let i = 0; i < 24; i++) {
    const axis = Math.random() < 0.5 ? 'x' : 'z';
    const k = randi(-5, 5);
    const C = k * CFG.CELL;
    const along = clamp((axis === 'x' ? nearX : nearZ) + rand(minD, maxD) * (Math.random() < 0.5 ? 1 : -1), -430, 430);
    const side = Math.random() < 0.5 ? 10 : -10;
    const x = axis === 'x' ? along : C + side;
    const z = axis === 'x' ? C + side : along;
    if (!pointInColliders(x, z, 0.4)) return { x, z };
  }
  return { x: nearX + 12, z: nearZ };
}

function roadPoint(nearX, nearZ, minD, maxD) {
  for (let i = 0; i < 24; i++) {
    const axis = Math.random() < 0.5 ? 'x' : 'z';
    const k = randi(-5, 5);
    const C = k * CFG.CELL;
    const along = clamp((axis === 'x' ? nearX : nearZ) + rand(minD, maxD) * (Math.random() < 0.5 ? 1 : -1), -430, 430);
    const lane = (Math.random() < 0.5 ? 4 : -4);
    const x = axis === 'x' ? along : C + lane;
    const z = axis === 'x' ? C + lane : along;
    return { x, z, axis, C };
  }
  return { x: nearX, z: nearZ, axis: 'x', C: 0 };
}

function addBuilding(x, z, w, d, h, matIdx) {
  const mesh = new THREE.Mesh(GEO.box, MAT.facades[matIdx % MAT.facades.length]);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, h / 2 + 0.16, z);
  scene.add(mesh);
  addCollider(x, z, w, d);
  G.mapRects.push({ x, z, w, d, c: '#33373d' });
}

var SIGN_FACES = {
  gun: -1, food: 1, hosp: -1, police: 1, spray: -1, taxi: -1, pizza: 1, chop: -1,
  market: 1,
};

function buildSpecialBlock(bx, bz, kind) {
  const def = POI_DEF[kind];
  const h = kind === 'police' ? 16 : 12;
  const box = new THREE.Mesh(GEO.box, matOf(SPECIAL_BOX[kind]));
  box.scale.set(40, h, 40);
  box.position.set(bx, h / 2 + 0.16, bz);
  scene.add(box);
  addCollider(bx, bz, 40, 40);
  G.mapRects.push({ x: bx, z: bz, w: 40, d: 40, c: def.col });
  // вывеска
  const face = SIGN_FACES[kind];
  const sign = new THREE.Mesh(GEO.plane, new THREE.MeshLambertMaterial({ map: makeSignTex(SPECIAL_SIGN[kind][0], SPECIAL_SIGN[kind][1], SPECIAL_SIGN[kind][2]), emissive: 0x555555, emissiveIntensity: 0.4 }));
  sign.scale.set(30, 6.5, 1);
  sign.position.set(bx + face * 20.3, h - 2.4, bz);
  sign.rotation.y = face * Math.PI / 2;
  scene.add(sign);
  // маркер входа
  const mx = kind === 'market' ? bx + 10 : def.mx;
  const mz = kind === 'market' ? bz : def.mz;
  const m = makeMarkerMesh(def.color);
  m.position.set(mx, 0.8, mz);
  scene.add(m);
  G.markers.push({ mesh: m, x: mx, z: mz, r: 2.6, poi: kind, robCd: 0 });
  G.pois[kind] = { x: mx, z: mz, name: def.name };
}

function buildParkBlock(bx, bz) {
  const slab = new THREE.Mesh(GEO.box, matOf(0x3c5c33));
  slab.scale.set(64, 0.16, 64);
  slab.position.set(bx, 0.08, bz);
  scene.add(slab);
  G.mapRects.push({ x: bx, z: bz, w: 64, d: 64, c: '#2e4d2a' });
  for (let i = 0; i < 9; i++) {
    const tx = bx + rand(-24, 24), tz = bz + rand(-24, 24);
    parkTreeSpots.push([tx, tz]);
  }
}

var parkTreeSpots = [];

var treeSpots = [];

function buildWorld() {
  const rng = mulberry32(20261126);
  // земля, вода, холмы
  const grass = new THREE.Mesh(GEO.plane, matOf(0x33502f));
  grass.rotation.x = -Math.PI / 2; grass.scale.set(1000, 1000, 1); grass.position.y = -0.06;
  scene.add(grass);
  const asphalt = new THREE.Mesh(GEO.plane, matOf(0x3b3e44));
  asphalt.rotation.x = -Math.PI / 2; asphalt.scale.set(880, 880, 1);
  scene.add(asphalt);
  const water = new THREE.Mesh(GEO.plane, new THREE.MeshLambertMaterial({ color: 0x1a3a5c }));
  water.rotation.x = -Math.PI / 2; water.scale.set(2600, 2600, 1); water.position.y = -0.4;
  scene.add(water);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + rng();
    const r = rand(560, 730);
    const hill = new THREE.Mesh(GEO.sphere, matOf(0x2c4a28));
    hill.scale.set(rand(90, 170), rand(26, 44), rand(90, 170));
    hill.position.set(Math.cos(a) * r, -6, Math.sin(a) * r);
    scene.add(hill);
  }

  // дорожная разметка (инстансы)
  const dashMat = new THREE.MeshLambertMaterial({ color: 0xd9c96a });
  const dashPos = [];
  for (let k = -5; k <= 5; k++) {
    const C = k * CFG.CELL;
    for (let a = -432; a <= 432; a += 9) {
      if (Math.abs(((a % CFG.CELL) + CFG.CELL) % CFG.CELL) < 12 || Math.abs((((a % CFG.CELL) + CFG.CELL) % CFG.CELL) - CFG.CELL) < 12) continue;
      dashPos.push([a, C, 0]);
      dashPos.push([C, a, 1]);
    }
  }
  const dashes = new THREE.InstancedMesh(GEO.plane, dashMat, dashPos.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pp = new THREE.Vector3();
  const qFlat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  dashPos.forEach((p, i) => {
    if (p[2] === 0) { sc.set(3.2, 0.3, 1); q.copy(qFlat); }
    else { sc.set(0.3, 3.2, 1); q.copy(qFlat); q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2))); }
    pp.set(p[0], 0.03, p[1]);
    m4.compose(pp, q, sc);
    dashes.setMatrixAt(i, m4);
  });
  scene.add(dashes);

  // кварталы
  const parkSet = new Set();
  const generic = [];
  for (let kx = -5; kx < 5; kx++) for (let kz = -5; kz < 5; kz++) {
    const key = (40 + 80 * kx) + '|' + (40 + 80 * kz);
    if (SPECIALS[key]) continue; generic.push(key);
  }
  while (parkSet.size < 6 && generic.length) parkSet.add(generic[Math.floor(rng() * generic.length)]);

  for (let kx = -5; kx < 5; kx++) for (let kz = -5; kz < 5; kz++) {
    const bx = 40 + 80 * kx, bz = 40 + 80 * kz;
    const key = bx + '|' + bz;
    const slab = new THREE.Mesh(GEO.box, matOf(0x8f9094));
    slab.scale.set(64, 0.16, 64);
    slab.position.set(bx, 0.08, bz);
    scene.add(slab);
    if (SPECIALS[key]) { buildSpecialBlock(bx, bz, SPECIALS[key]); continue; }
    if (parkSet.has(key)) { buildParkBlock(bx, bz); continue; }
    // дома
    const rects = [];
    const nB = 2 + Math.floor(rng() * 2);
    const downtown = Math.abs(bx) < 170 && Math.abs(bz) < 170;
    for (let i = 0; i < nB; i++) {
      for (let tr = 0; tr < 14; tr++) {
        const w = 14 + rng() * 12, d = 14 + rng() * 12;
        const cx = bx + (rng() - 0.5) * (44 - w), cz = bz + (rng() - 0.5) * (44 - d);
        let ok = true;
        for (const r of rects) if (Math.abs(cx - r.x) < (w + r.w) / 2 + 2 && Math.abs(cz - r.z) < (d + r.d) / 2 + 2) { ok = false; break; }
        if (!ok) continue;
        let h = 9 + rng() * 13;
        if (downtown) h += 12 + rng() * 26;
        rects.push({ x: cx, z: cz, w, d });
        addBuilding(cx, cz, w, d, h, Math.floor(rng() * MAT.facades.length));
        break;
      }
    }
    // деревья на углах тротуаров
    for (let c = 0; c < 2; c++) {
      const corner = [[-28, -28], [28, -28], [-28, 28], [28, 28]][Math.floor(rng() * 4)];
      treeSpots.push([bx + corner[0], bz + corner[1]]);
    }
  }
  // деревья парков + обычные
  for (const p of parkTreeSpots) treeSpots.push(p);
  const trunkMat = matOf(0x5a4632), folMat = matOf(0x2e5c2a);
  const trunks = new THREE.InstancedMesh(GEO.cyl, trunkMat, treeSpots.length);
  const fols = new THREE.InstancedMesh(GEO.sphere, folMat, treeSpots.length);
  treeSpots.forEach((p, i) => {
    const s = rand(0.85, 1.3);
    m4.compose(pp.set(p[0], 1.3 * s, p[1]), q.identity(), sc.set(0.4, 2.6 * s, 0.4)); trunks.setMatrixAt(i, m4);
    m4.compose(pp.set(p[0], (2.6 + 1.1) * s, p[1]), q.identity(), sc.set(3.2 * s, 3.4 * s, 3.2 * s)); fols.setMatrixAt(i, m4);
  });
  scene.add(trunks); scene.add(fols);

  // фонари на перекрёстках
  const lampPos = [];
  for (let kx = -5; kx <= 5; kx++) for (let kz = -5; kz <= 5; kz++) {
    lampPos.push([kx * CFG.CELL + 10, kz * CFG.CELL + 10]);
    lampPos.push([kx * CFG.CELL - 10, kz * CFG.CELL - 10]);
  }
  const poleMat = matOf(0x33363b);
  const poles = new THREE.InstancedMesh(GEO.cyl, poleMat, lampPos.length);
  const heads = new THREE.InstancedMesh(GEO.sphere, MAT.lamp, lampPos.length);
  lampPos.forEach((p, i) => {
    m4.compose(pp.set(p[0], 2.6, p[1]), q.identity(), sc.set(0.22, 5.2, 0.22)); poles.setMatrixAt(i, m4);
    m4.compose(pp.set(p[0], 5.3, p[1]), q.identity(), sc.set(0.55, 0.55, 0.55)); heads.setMatrixAt(i, m4);
  });
  scene.add(poles); scene.add(heads);

  // припаркованные машины (детерминированно)
  const pRng = mulberry32(777);
  const placed = [];
  for (let i = 0; i < CFG.PARKED_MAX; i++) {
    const axis = pRng() < 0.5 ? 'x' : 'z';
    const k = Math.floor(pRng() * 11) - 5;
    const C = k * CFG.CELL;
    const along = (pRng() - 0.5) * 860;
    const lane = pRng() < 0.5 ? 6.4 : -6.4;
    const x = axis === 'x' ? along : C + lane;
    const z = axis === 'x' ? C + lane : along;
    let tooClose = false;
    for (const p of placed) if (dist2d(x, z, p[0], p[1]) < 18) tooClose = true;
    if (tooClose) continue;
    placed.push([x, z]);
    const r = pRng();
    const type = r < 0.5 ? 'sedan' : r < 0.65 ? 'taxi' : r < 0.78 ? 'sports' : r < 0.9 ? 'truck' : 'police';
    spawnParkedCar(type, x, z, axis === 'x' ? Math.PI / 2 : 0);
  }
  // такси у таксопарка
  spawnParkedCar('taxi', 85, 24, Math.PI / 2);
  spawnParkedCar('taxi', 85, 40, Math.PI / 2);
  spawnParkedCar('taxi', 85, 56, Math.PI / 2);
  // учебная машина для миссии 1 (рядом со стартом)
  spawnParkedCar('sedan', 86.4, -20, Math.PI / 2);

  // дядя Вова — дает миссии
  const gv = makeHuman({ shirt: 0x6b2f2f, pants: 0x2a2a30, skin: 0xc8a070 });
  gv.position.set(14, 0, 26);
  gv.rotation.y = Math.PI;
  scene.add(gv);
  G.giver = { x: 14, z: 26, npc: gv };
  const gm = makeMarkerMesh(0xffd23f);
  gm.position.set(14, 0.8, 22);
  scene.add(gm);
  G.markers.push({ mesh: gm, x: 14, z: 22, r: 2.4, poi: 'giver' });

  // скрытые пакеты
  for (let i = 0; i < CFG.PACKAGES; i++) {
    const p = sidewalkPointFromRng(pRng);
    addPickup('package', p.x, p.z, 150, i);
  }

  buildRadarMap();
}

function sidewalkPointFromRng(rng) {
  for (let i = 0; i < 24; i++) {
    const axis = rng() < 0.5 ? 'x' : 'z';
    const k = Math.floor(rng() * 11) - 5;
    const C = k * CFG.CELL;
    const along = (rng() - 0.5) * 830;
    const side = rng() < 0.5 ? 10 : -10;
    const x = axis === 'x' ? along : C + side;
    const z = axis === 'x' ? C + side : along;
    if (!pointInColliders(x, z, 0.4)) return { x, z };
  }
  return { x: 0, z: 20 };
}

function buildRadarMap() {
  const c = document.createElement('canvas');
  c.width = 960; c.height = 960;
  const x = c.getContext('2d');
  x.fillStyle = '#16324f'; x.fillRect(0, 0, 960, 960); // вода
  x.fillStyle = '#2c4626'; x.fillRect(40, 40, 880, 880); // остров
  x.fillStyle = '#23262b'; x.fillRect(40, 40, 880, 880); // кварталы
  x.fillStyle = '#565b62';
  for (let k = -5; k <= 5; k++) {
    const p = 480 + k * CFG.CELL;
    x.fillRect(p - CFG.ROAD_HALF, 40, CFG.ROAD_HALF * 2, 880);
    x.fillRect(40, p - CFG.ROAD_HALF, 880, CFG.ROAD_HALF * 2);
  }
  for (const r of G.mapRects) x.fillStyle = r.c, x.fillRect(480 + r.x - r.w / 2, 480 + r.z - r.d / 2, r.w, r.d);
  G.mapCanvas = c;
}

export { getZoneName, sidewalkPoint, roadPoint, sidewalkPointFromRng, pointInColliders, buildWorld };
