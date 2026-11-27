/* Полицейский вертолёт (4–5★): прожектор, пулемёт, можно сбить */

import * as THREE from 'three';

import { G, rand, randi, clamp, dist2d, yawFromDir } from './state.js';

import { scene, GEO, matOf } from './gfx.js';

import { addFx, addTracer } from './entities.js';

import { addHeat, damagePlayer } from './wanted.js';

import { fireBullet } from './combat.js';

import { playerPos } from './player.js';

import { AU } from './audio.js';

import { notify } from './hud.js';

var heli = null;

var heliRespawnT = 0;   // пауза после сбитого вертолёта

var coneGeo = null;

var UP = new THREE.Vector3(0, 1, 0);

function makeHeliMesh() {
  const g = new THREE.Group();
  const bodyM = matOf(0x24365c);
  const body = new THREE.Mesh(GEO.box, bodyM);
  body.scale.set(2.3, 1.7, 4.6); body.position.y = 1.1;
  g.add(body);
  const glass = new THREE.Mesh(GEO.box, matOf(0x9fc4e8));
  glass.scale.set(1.7, 1.0, 1.2); glass.position.set(0, 1.2, 2.5);
  g.add(glass);
  const tail = new THREE.Mesh(GEO.box, bodyM);
  tail.scale.set(0.5, 0.45, 3.4); tail.position.set(0, 1.5, -3.6);
  g.add(tail);
  const fin = new THREE.Mesh(GEO.box, bodyM);
  fin.scale.set(0.14, 1.2, 0.7); fin.position.set(0, 2.0, -5.1);
  g.add(fin);
  // полозья
  for (const sx of [-1.0, 1.0]) {
    const skid = new THREE.Mesh(GEO.box, matOf(0x1a1c20));
    skid.scale.set(0.16, 0.14, 3.6); skid.position.set(sx, 0.1, 0);
    g.add(skid);
  }
  // мигающий маяк
  const beacon = new THREE.Mesh(GEO.box, matOf(0xff2222));
  beacon.scale.set(0.24, 0.18, 0.24); beacon.position.set(0, 2.0, 0.6);
  g.add(beacon);
  // винты
  const rotorHub = new THREE.Group();
  rotorHub.position.set(0, 2.15, 0);
  const rotor = new THREE.Mesh(GEO.box, matOf(0x14161a));
  rotor.scale.set(9.4, 0.07, 0.55);
  rotorHub.add(rotor);
  const rotor2 = new THREE.Mesh(GEO.box, matOf(0x14161a));
  rotor2.scale.set(0.55, 0.07, 9.4);
  rotorHub.add(rotor2);
  g.add(rotorHub);
  const tailRotor = new THREE.Mesh(GEO.box, matOf(0x14161a));
  tailRotor.scale.set(0.06, 1.7, 0.3); tailRotor.position.set(0.3, 2.0, -5.1);
  g.add(tailRotor);
  g.userData.rotor = rotorHub;
  g.userData.tailRotor = tailRotor;
  return g;
}

function spawnHeli() {
  const pp = playerPos();
  const mesh = makeHeliMesh();
  const a = rand(0, Math.PI * 2);
  mesh.position.set(pp.x + Math.cos(a) * 70, 46, pp.z + Math.sin(a) * 70);
  scene.add(mesh);
  // прожектор (цель — игрок, обновляется каждый кадр)
  const spot = new THREE.SpotLight(0xfff2c9, 1.7, 140, 0.3, 0.5, 1);
  spot.position.set(mesh.position.x, mesh.position.y, mesh.position.z);
  scene.add(spot);
  scene.add(spot.target);
  spot.target.position.set(pp.x, 0, pp.z);
  // видимый конус света от брюха вертолёта до земли
  if (!coneGeo) coneGeo = new THREE.CylinderGeometry(0.25, 3.6, 1, 12, 1, true);
  const cone = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: 0xfff2c9, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide }));
  cone.visible = false;
  scene.add(cone);
  heli = {
    mesh, spot, cone, hp: 140, maxHp: 140,
    state: 'arrive', circleA: a, shootCd: rand(1.2, 2.2),
    crashT: 0, leaveT: 0, smokeT: 0,
  };
  notify('★★★★ Полиция подняла ВЕРТОЛЁТ — светит прожектором!', 'bad');
  AU.heliSet(true);
  AU.alarm();
}

function removeHeli(silent) {
  if (!heli) return;
  scene.remove(heli.mesh);
  scene.remove(heli.cone);
  scene.remove(heli.spot);
  scene.remove(heli.spot.target);
  heli = null;
  AU.heliSet(false);
  if (!silent) notify('Вертолёт отлетел', '');
}

function heliShoot(dt) {
  heli.shootCd -= dt;
  if (heli.shootCd > 0) return;
  heli.shootCd = rand(0.9, 1.6);
  const hp = heli.mesh.position;
  const pp = playerPos();
  const dist = dist2d(hp.x, hp.z, pp.x, pp.z);
  if (dist > 90) return;
  const origin = new THREE.Vector3(hp.x, hp.y - 1.2, hp.z);
  const jitter = 0.03 + dist * 0.0009;
  const dir = new THREE.Vector3(pp.x - origin.x, (G.inCar ? 1.0 : 1.2) - origin.y, pp.z - origin.z).normalize();
  dir.x += (Math.random() - 0.5) * jitter * 2;
  dir.y += (Math.random() - 0.5) * jitter;
  dir.z += (Math.random() - 0.5) * jitter * 2;
  dir.normalize();
  AU.gun('rifle');
  const muzzle = new THREE.Vector3(hp.x + dir.x * 3, hp.y - 1.4, hp.z + dir.z * 3);
  addTracer(muzzle, muzzle.clone().add(dir.clone().multiplyScalar(120)));
  fireBullet(origin, dir, 8, heli);
}

function updateHeli(dt) {
  if (!heli) {
    if (heliRespawnT > 0) heliRespawnT -= dt;
    if ((G.mode === 'play' || G.mode === 'modal') && G.stars >= 4 && heliRespawnT <= 0) spawnHeli();
    return;
  }
  const pp = playerPos();
  const pos = heli.mesh.position;
  if (heli.crashT > 0) {
    // падение
    heli.crashT += dt;
    heli.spot.intensity = 0;
    heli.mesh.rotation.y += dt * 9;
    heli.mesh.rotation.z += dt * 3;
    pos.y -= (14 + heli.crashT * 26) * dt;
    pos.x += Math.sin(heli.crashT * 3) * dt * 6;
    heli.smokeT -= dt;
    if (heli.smokeT <= 0) { heli.smokeT = 0.09; addFx('smoke', pos.x, pos.y, pos.z, rand(1, 2), 1.2, 3); }
    heli.cone.visible = false;
    if (pos.y <= 1.6) {
      AU.boom();
      addFx('fire', pos.x, 1.4, pos.z, 3.4, 0.5);
      for (let i = 0; i < 7; i++) addFx('smoke', pos.x + rand(-2, 2), 1.5, pos.z + rand(-2, 2), rand(1, 2), rand(0.8, 1.6), 2.4);
      if (G.mode === 'play' && dist2d(pp.x, pp.z, pos.x, pos.z) < 9) damagePlayer(85, 'boom');
      G.stats.heliDown = (G.stats.heliDown || 0) + 1;
      notify('ВЕРТОЛЁТ СБИТ! Полиция в ярости', 'gold');
      removeHeli(true);
      heliRespawnT = 10;
      return;
    }
    return;
  }
  // исчезновение при спаде розыска
  if (G.stars < 4) {
    heli.leaveT += dt;
    heli.spot.intensity = 0;
    heli.cone.visible = false;
    pos.y += 16 * dt;
    if (heli.leaveT > 1.6 || pos.y > 90) { removeHeli(true); notify('Вертолёт теряет тебя из виду', ''); }
    return;
  }
  heli.leaveT = 0;
  // барражирование над игроком
  heli.circleA += dt * 0.3;
  const tx = pp.x + Math.cos(heli.circleA) * 20;
  const tz = pp.z + Math.sin(heli.circleA) * 20;
  const ty = 40 + Math.sin(G.t * 0.7) * 2.5;
  pos.x += (tx - pos.x) * Math.min(1, dt * 1.1);
  pos.y += (ty - pos.y) * Math.min(1, dt * 1.4);
  pos.z += (tz - pos.z) * Math.min(1, dt * 1.1);
  heli.mesh.rotation.y = yawFromDir(pp.x - pos.x, pp.z - pos.z);
  heli.mesh.userData.rotor.rotation.y += dt * 26;
  heli.mesh.userData.tailRotor.rotation.x += dt * 34;
  // прожектор: светим на игрока, конус соединяет вертолёт с землёй
  heli.spot.position.set(pos.x, pos.y - 0.6, pos.z);
  heli.spot.target.position.set(pp.x, 0, pp.z);
  heli.spot.target.updateMatrixWorld();
  const hy = pos.y - 1.0;
  const dirV = new THREE.Vector3(pp.x - pos.x, -hy, pp.z - pos.z);
  const len = Math.max(1, dirV.length());
  dirV.normalize();
  heli.cone.visible = true;
  heli.cone.scale.set(1, len, 1);
  heli.cone.position.set(pos.x + dirV.x * len / 2, hy + dirV.y * len / 2, pos.z + dirV.z * len / 2);
  heli.cone.quaternion.setFromUnitVectors(UP, dirV.clone().negate());
  // огонь на 5★
  if (G.stars >= 5 && G.mode === 'play') heliShoot(dt);
  // звук с расстоянием
  AU.heliTick(G.t, dist2d(pos.x, pos.z, pp.x, pp.z));
}

function heliHit(dmg, hx, hy, hz) {
  if (!heli || heli.crashT > 0) return false;
  heli.hp -= dmg;
  addFx('spark', hx, hy, hz, 0.4, 0.2);
  if (heli.hp <= 0) {
    heli.crashT = 0.001;
    addHeat(0.8, hx, hz);
    notify('Вертолёт повреждён — идёт вниз!', 'gold');
    AU.boom();
  }
  return true;
}

function getHeli() { return heli; }

export { updateHeli, heliHit, getHeli };
