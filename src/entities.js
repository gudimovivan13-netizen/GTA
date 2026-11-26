/* Модели и спавны: люди, машины, пикапы, эффекты */

import * as THREE from 'three';

import { CFG, G, rand, randi, pick, clamp, lerp, dist2d, yawFromDir } from './state.js';

import { scene, GEO, MAT, matOf } from './gfx.js';

import { roadPoint, pointInColliders } from './city.js';

import { playerPos } from './player.js';

var CAR_SPECS = {
  sedan:  { max: 26, acc: 9,  hp: 100, name: 'Седан' },
  sports: { max: 37, acc: 14, hp: 90,  name: 'Феникс GT' },
  taxi:   { max: 26, acc: 9,  hp: 100, name: 'Такси' },
  truck:  { max: 20, acc: 6,  hp: 190, name: 'Фургон' },
  police: { max: 32, acc: 12, hp: 130, name: 'Патрульная машина' },
};

var CAR_COLORS = [0xc23b2e, 0x2e5fc2, 0x2e8a3e, 0xd9d9d9, 0x22262b, 0xd98e2b, 0x7a3fa0, 0x35b6b0];

function makeHuman(o) {
  o = o || {};
  const skin = o.skin !== undefined ? o.skin : pick([0xc8a070, 0x8a5a3a, 0xe0b890, 0x6b4226]);
  const shirt = o.shirt !== undefined ? o.shirt : pick([0x3e6b8a, 0x8a3e3e, 0x4a7a3e, 0x7a6a3e, 0x555a62, 0x8a5a8a, 0x2f2f35]);
  const pants = o.pants !== undefined ? o.pants : pick([0x2a2a30, 0x3a4250, 0x4a4038, 0x25303a]);
  const g = new THREE.Group();
  const mk = (mat, sx, sy, sz, x, y, z) => {
    const m = new THREE.Mesh(GEO.box, mat);
    m.scale.set(sx, sy, sz); m.position.set(x, y, z);
    g.add(m); return m;
  };
  const skinM = matOf(skin), shirtM = matOf(shirt), pantsM = matOf(pants);
  mk(pantsM, 0.26, 0.8, 0.26, -0.14, 0.4, 0);   // ноги (статичные части)
  mk(pantsM, 0.26, 0.8, 0.26, 0.14, 0.4, 0);
  mk(shirtM, 0.52, 0.62, 0.3, 0, 1.11, 0);      // торс
  mk(skinM, 0.3, 0.3, 0.3, 0, 1.62, 0);         // голова
  if (o.cop) mk(matOf(o.swat ? 0x1a1f28 : 0x22304a), 0.34, 0.1, 0.34, 0, 1.82, 0); // фуражка
  const lArm = new THREE.Group(), rArm = new THREE.Group();
  lArm.position.set(-0.34, 1.36, 0); rArm.position.set(0.34, 1.36, 0);
  const la = new THREE.Mesh(GEO.box, shirtM); la.scale.set(0.16, 0.62, 0.16); la.position.y = -0.31; lArm.add(la);
  const ra = new THREE.Mesh(GEO.box, shirtM); ra.scale.set(0.16, 0.62, 0.16); ra.position.y = -0.31; rArm.add(ra);
  const lh = new THREE.Mesh(GEO.box, skinM); lh.scale.set(0.12, 0.14, 0.12); lh.position.y = -0.68; lArm.add(lh);
  const rh = new THREE.Mesh(GEO.box, skinM); rh.scale.set(0.12, 0.14, 0.12); rh.position.y = -0.68; rArm.add(rh);
  g.add(lArm); g.add(rArm);
  const legL = new THREE.Group(), legR = new THREE.Group();
  legL.position.set(-0.14, 0.8, 0); legR.position.set(0.14, 0.8, 0);
  const ll = new THREE.Mesh(GEO.box, pantsM); ll.scale.set(0.24, 0.8, 0.24); ll.position.y = -0.4; legL.add(ll);
  const rl = new THREE.Mesh(GEO.box, pantsM); rl.scale.set(0.24, 0.8, 0.24); rl.position.y = -0.4; legR.add(rl);
  g.add(legL); g.add(legR);
  g.userData.parts = { lArm, rArm, legL, legR };
  return g;
}

function makeCar(type, color) {
  const spec = CAR_SPECS[type];
  const g = new THREE.Group();
  const bodyM = matOf(color !== undefined ? color : (type === 'taxi' ? 0xe8c11c : type === 'police' ? 0xf2f2f2 : pick(CAR_COLORS)));
  const low = type === 'sports';
  const body = new THREE.Mesh(GEO.box, bodyM);
  body.scale.set(type === 'truck' ? 2.3 : 2.0, low ? 0.5 : 0.6, type === 'truck' ? 5.4 : 4.4);
  body.position.y = low ? 0.5 : 0.55;
  g.add(body);
  const cabin = new THREE.Mesh(GEO.box, MAT.glass);
  cabin.scale.set(type === 'truck' ? 2.0 : 1.7, low ? 0.42 : 0.52, type === 'truck' ? 1.6 : low ? 1.8 : 2.2);
  cabin.position.set(0, (low ? 0.5 : 0.55) + (low ? 0.21 : 0.26) + (low ? 0.2 : 0.24), type === 'truck' ? 1.4 : -0.1);
  g.add(cabin);
  const wheels = [], frontWheels = [];
  const wz = type === 'truck' ? 1.95 : 1.45;
  for (const [wx, wzz, front] of [[-0.95, wz, 1], [0.95, wz, 1], [-0.95, -wz, 0], [0.95, -wz, 0]]) {
    const wm = new THREE.Mesh(GEO.cyl, matOf(0x181a1e));
    wm.rotation.z = Math.PI / 2;
    const pivot = new THREE.Group();
    pivot.position.set(wx, 0.38, wzz);
    pivot.add(wm);
    g.add(pivot);
    wheels.push(wm);
    if (front) frontWheels.push(pivot);
  }
  const hl = new THREE.Mesh(GEO.box, MAT.head);
  hl.scale.set(1.5, 0.16, 0.08); hl.position.set(0, (low ? 0.5 : 0.55), (type === 'truck' ? 5.4 : 4.4) / 2 + 0.02);
  g.add(hl);
  const tl = new THREE.Mesh(GEO.box, MAT.tail);
  tl.scale.set(1.5, 0.16, 0.08); tl.position.set(0, (low ? 0.5 : 0.55), -(type === 'truck' ? 5.4 : 4.4) / 2 - 0.02);
  g.add(tl);
  let bar = null;
  if (type === 'police') {
    const base = new THREE.Mesh(GEO.box, matOf(0x1a1a1a));
    base.scale.set(0.9, 0.12, 0.4); base.position.set(0, 1.42, -0.1); g.add(base);
    const r = new THREE.Mesh(GEO.box, MAT.barR); r.scale.set(0.4, 0.16, 0.34); r.position.set(-0.22, 1.55, -0.1); g.add(r);
    const b = new THREE.Mesh(GEO.box, MAT.barB); b.scale.set(0.4, 0.16, 0.34); b.position.set(0.22, 1.55, -0.1); g.add(b);
    bar = { r, b };
  }
  if (type === 'taxi') {
    const s = new THREE.Mesh(GEO.box, matOf(0xffd23f));
    s.scale.set(0.7, 0.22, 0.3); s.position.set(0, 1.42, -0.1); g.add(s);
  }
  const car = {
    mesh: g, type, spec, hp: spec.hp, maxHp: spec.hp,
    speed: 0, yaw: 0, steerVis: 0,
    ai: 'parked', driver: null,
    dir: { x: 0, z: 1 }, lanePerp: 0, nextJ: 0, axis: 'x', blockedT: 0, honkT: 0,
    wheels, frontWheels, bar,
    smokeT: 0, burnT: 0, blown: false, sirenOn: false,
    engaged: false, droppedCops: false, hitCd: 0, ramCd: 0,
    fleeTimer: 0, isMissionCar: false,
  };
  return car;
}

function addCarToScene(car, x, z, yaw) {
  car.yaw = yaw;
  car.mesh.position.set(x, 0, z);
  car.mesh.rotation.y = yaw;
  scene.add(car.mesh);
  G.cars.push(car);
  return car;
}

function spawnParkedCar(type, x, z, yaw) {
  return addCarToScene(makeCar(type), x, z, yaw);
}

function spawnTrafficCar() {
  const px = playerPos().x, pz = playerPos().z;
  for (let tr = 0; tr < 8; tr++) {
    const rp = roadPoint(px, pz, 90, 180);
    const dx = rp.x - px, dz = rp.z - pz;
    if (Math.hypot(dx, dz) < 60) continue;
    let busy = false;
    for (const c of G.cars) if (dist2d(c.mesh.position.x, c.mesh.position.z, rp.x, rp.z) < 14) { busy = true; break; }
    if (busy) continue;
    const car = makeCar(pick(['sedan', 'sedan', 'taxi', 'sports', 'truck']));
    car.ai = 'traffic';
    car.roadC = rp.C;
    const dirSign = Math.random() < 0.5 ? 1 : -1;
    if (rp.axis === 'x') { car.dir = { x: dirSign, z: 0 }; car.axis = 'x'; car.lanePerp = rp.C + 4 * dirSign; car.yaw = yawFromDir(dirSign, 0); }
    else { car.dir = { x: 0, z: dirSign }; car.axis = 'z'; car.lanePerp = rp.C - 4 * dirSign; car.yaw = yawFromDir(0, dirSign); }
    if (rp.axis === 'x') car.mesh.position.set(rp.x, 0, car.lanePerp);
    else car.mesh.position.set(car.lanePerp, 0, rp.z);
    car.nextJ = nextJunction(rp.axis === 'x' ? rp.x : rp.z, dirSign);
    car.mesh.rotation.y = car.yaw;
    scene.add(car.mesh);
    G.cars.push(car);
    return car;
  }
  return null;
}

function nextJunction(along, dirSign) {
  return dirSign > 0 ? Math.ceil((along + 2) / CFG.CELL) * CFG.CELL : Math.floor((along - 2) / CFG.CELL) * CFG.CELL;
}

function spawnFootCop(x, z, swat) {
  const mesh = makeHuman({ shirt: swat ? 0x2a2f3a : 0x2b3f68, pants: swat ? 0x1a1f28 : 0x1e2a44, cop: true, swat });
  mesh.position.set(x, 0, z);
  scene.add(mesh);
  const cop = {
    mesh, type: swat ? 'swat' : 'cop', hp: swat ? 130 : 60, maxHp: swat ? 130 : 60,
    yaw: 0, speed: 0, state: 'chase', shootCd: rand(0.6, 1.4), bustT: 0, walkPhase: 0,
    dead: false, deadT: 0, moveT: 0, repathT: 0,
  };
  G.cops.push(cop);
  return cop;
}

function spawnGang(x, z) {
  const mesh = makeHuman({ shirt: 0x8a1f1f, pants: 0x1f1f24 });
  mesh.position.set(x, 0, z);
  scene.add(mesh);
  const e = {
    mesh, type: 'gang', hp: 70, maxHp: 70, yaw: 0, speed: 0, state: 'idle',
    shootCd: rand(0.8, 1.6), aggro: false, dead: false, deadT: 0, walkPhase: 0, wanderT: 0, wx: x, wz: z,
  };
  G.enemies.push(e);
  return e;
}

function spawnPed() {
  const pp = playerPos();
  for (let tr = 0; tr < 10; tr++) {
    const axis = Math.random() < 0.5 ? 'x' : 'z';
    const C = randi(-5, 5) * CFG.CELL;
    const along = clamp((axis === 'x' ? pp.x : pp.z) + rand(55, 140) * (Math.random() < 0.5 ? 1 : -1), -430, 430);
    const side = Math.random() < 0.5 ? 10 : -10;
    const x = axis === 'x' ? along : C + side;
    const z = axis === 'x' ? C + side : along;
    if (dist2d(x, z, pp.x, pp.z) < 40) continue;
    if (pointInColliders(x, z, 0.4)) continue;
    const mesh = makeHuman({});
    mesh.position.set(x, 0, z);
    scene.add(mesh);
    const dirSign = Math.random() < 0.5 ? 1 : -1;
    const ped = {
      mesh, type: 'ped', hp: 30, yaw: 0, speed: 0, state: 'walk',
      axis, dirSign, laneSide: side, roadC: C,
      nextJ: nextJunction(along, dirSign),
      fleeT: 0, threatX: 0, threatZ: 0, dead: false, deadT: 0, walkPhase: rand(0, 6), deadFall: 0,
    };
    G.peds.push(ped);
    return;
  }
}

function addPickup(kind, x, z, val, idx) {
  let mesh;
  if (kind === 'cash') { mesh = new THREE.Mesh(GEO.box, matOf(0x7fe06a)); mesh.scale.set(0.55, 0.16, 0.4); }
  else if (kind === 'health') { mesh = new THREE.Mesh(GEO.box, matOf(0xe85858)); mesh.scale.set(0.45, 0.45, 0.45); }
  else if (kind === 'armor') { mesh = new THREE.Mesh(GEO.box, matOf(0x4f8cff)); mesh.scale.set(0.5, 0.5, 0.3); }
  else if (kind === 'ammo') { mesh = new THREE.Mesh(GEO.box, matOf(0xd9a441)); mesh.scale.set(0.45, 0.3, 0.35); }
  else { mesh = new THREE.Mesh(GEO.box, matOf(0x2fae5f)); mesh.scale.set(0.6, 0.6, 0.6); }
  mesh.position.set(x, 0.7, z);
  scene.add(mesh);
  G.pickups.push({ mesh, kind, val: val || 0, idx: idx !== undefined ? idx : -1, taken: false, respawnT: 0, baseY: 0.7 });
}

var FX_COLORS = { blood: 0x8a1010, spark: 0xffd23f, smoke: 0x3f434a, fire: 0xff7a20, muzzle: 0xfff2c9 };

function addFx(kind, x, y, z, scale, life, vy) {
  const m = new THREE.Mesh(GEO.sphere, new THREE.MeshBasicMaterial({ color: FX_COLORS[kind] || 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }));
  m.position.set(x, y, z);
  m.scale.setScalar(scale);
  scene.add(m);
  G.fx.push({ mesh: m, kind, life, maxLife: life, scale, vy: vy || 0, vx: 0, vz: 0 });
}

function addTracer(from, to) {
  const len = from.distanceTo(to);
  if (len < 0.5) return;
  const m = new THREE.Mesh(GEO.tracer, matOf(0xffe9a0));
  m.position.copy(from).lerp(to, 0.5);
  m.scale.set(1, 1, len);
  m.lookAt(to);
  scene.add(m);
  G.tracers.push({ mesh: m, life: 0.06 });
}

function addBloodDecal(x, z) {
  const m = new THREE.Mesh(GEO.plane, new THREE.MeshBasicMaterial({ color: 0x5a0d0d, transparent: true, opacity: 0.85, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = rand(0, 6.28);
  m.scale.set(rand(1.1, 1.8), rand(1.1, 1.8), 1);
  m.position.set(x, 0.045, z);
  scene.add(m);
  G.fx.push({ mesh: m, kind: 'decal', life: 22, maxLife: 22, scale: 1, vy: 0, vx: 0, vz: 0 });
}

export { CAR_SPECS, makeHuman, makeCar, addCarToScene, spawnParkedCar, spawnTrafficCar, nextJunction, spawnFootCop, spawnGang, spawnPed, addPickup, addFx, addTracer, addBloodDecal };
