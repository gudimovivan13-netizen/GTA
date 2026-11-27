/* ИИ: трафик, полиция, пешеходы, бандиты, спавны */

import * as THREE from 'three';

import { G, CFG, rand, randi, pick, clamp, dist2d, angDiff, yawFromDir, lerp } from './state.js';

import { tmpV } from './gfx.js';

import { resolveHuman, stepCarPhysics } from './physics.js';

import { removeHuman, removeCar, killHuman, fireBullet } from './combat.js';

import { damagePlayer, busted } from './wanted.js';

import { playerPos, playerSpeed } from './player.js';

import { AU } from './audio.js';

import { spawnFootCop, nextJunction, addFx, spawnPed, spawnTrafficCar } from './entities.js';

import { pointInColliders } from './city.js';

import { gripNow } from './weather.js';

function animateHuman(h, spd, dt) {
  const parts = h.mesh.userData.parts;
  const sw = Math.sin(h.walkPhase || 0) * clamp(spd / 4, 0, 1) * 0.6;
  parts.legL.rotation.x = sw; parts.legR.rotation.x = -sw;
  if (!h.aimPose) { parts.lArm.rotation.x = -sw; parts.rArm.rotation.x = sw; }
  if (spd < 0.1) { parts.legL.rotation.x *= 0.8; parts.legR.rotation.x *= 0.8; }
}

function scarePed(h, x, z) { if (h.type !== 'ped' || h.dead) return; h.state = 'flee'; h.fleeT = 7; h.threatX = x; h.threatZ = z; }

function scareArea(x, z, radius) {
  for (const p of G.peds) if (!p.dead && dist2d(p.mesh.position.x, p.mesh.position.z, x, z) < radius) scarePed(p, x, z);
}

function pedAI(p, dt) {
  const pos = p.mesh.position;
  if (p.dead) {
    p.deadT += dt;
    p.mesh.rotation.x = Math.max(-Math.PI / 2, p.mesh.rotation.x - dt * 7);
    if (p.deadT > 20) removeHuman(G.peds, p);
    return;
  }
  const parts = p.mesh.userData.parts;
  let spd = 0;
  if (p.state === 'flee') {
    p.fleeT -= dt;
    if (p.fleeT <= 0) { p.state = 'walk'; }
    else {
      const dx = pos.x - p.threatX, dz = pos.z - p.threatZ;
      const yaw = yawFromDir(dx, dz);
      p.yaw = lerp(p.yaw, yaw, 1 - Math.exp(-dt * 6));
      spd = 5.6;
    }
  }
  if (p.state === 'walk') {
    const along = p.axis === 'x' ? pos.x : pos.z;
    if (Math.abs(along - p.nextJ) < 3) {
      const curSign = p.dirSign;
      if (Math.random() < 0.55) {
        p.nextJ = nextJunction(p.nextJ + curSign * 2, curSign);
      } else {
        const newSign = Math.random() < 0.5 ? 1 : -1;
        const jAlong = p.nextJ;
        if (p.axis === 'x') { p.axis = 'z'; p.roadC = jAlong; }
        else { p.axis = 'x'; p.roadC = jAlong; }
        p.dirSign = newSign;
        p.laneSide = Math.random() < 0.5 ? 10 : -10;
        p.nextJ = nextJunction(p.axis === 'x' ? pos.x : pos.z, newSign);
      }
    }
    const ahead = along + 6 * p.dirSign;
    const tx = p.axis === 'x' ? ahead : p.roadC + p.laneSide;
    const tz = p.axis === 'x' ? p.roadC + p.laneSide : ahead;
    const yaw = yawFromDir(tx - pos.x, tz - pos.z);
    p.yaw = lerp(p.yaw, yaw, 1 - Math.exp(-dt * 5));
    spd = 1.7;
  }
  if (spd > 0) {
    let nx = pos.x + Math.sin(p.yaw) * spd * dt;
    let nz = pos.z + Math.cos(p.yaw) * spd * dt;
    const res = resolveHuman(nx, nz, 0.42);
    pos.x = res[0]; pos.z = res[1];
    if (p.state === 'walk' && pointInColliders(pos.x, pos.z, 0.3)) { p.dirSign *= -1; p.nextJ = nextJunction(p.axis === 'x' ? pos.x : pos.z, p.dirSign); }
  }
  p.walkPhase += spd * dt * 2.4;
  animateHuman(p, spd, dt);
  if (dist2d(pos.x, pos.z, playerPos().x, playerPos().z) > 230) removeHuman(G.peds, p);
}

function copAI(c, dt) {
  const pos = c.mesh.position;
  const pp = playerPos();
  if (c.dead) {
    c.deadT += dt;
    c.mesh.rotation.x = Math.max(-Math.PI / 2, c.mesh.rotation.x - dt * 7);
    if (c.deadT > 18) removeHuman(G.cops, c);
    return;
  }
  const d = dist2d(pos.x, pos.z, pp.x, pp.z);
  if (d > 110 || G.stars === 0) { removeHuman(G.cops, c); return; }
  let spd = 0;
  c.aimPose = false;
  if (G.stars >= 2 && d < 16) {
    spd = 0;
    c.aimPose = true;
    c.yaw = yawFromDir(pp.x - pos.x, pp.z - pos.z);
    c.shootCd -= dt;
    if (c.shootCd <= 0) {
      c.shootCd = (c.type === 'swat' ? 0.7 : 1.05) + rand(0, 0.4);
      enemyShoot(c, c.type === 'swat' ? 12 : 7);
    }
  } else {
    const desired = yawFromDir(pp.x - pos.x, pp.z - pos.z);
    c.yaw += angDiff(desired, c.yaw) * Math.min(1, dt * 8);
    spd = d > 2.2 ? (G.stars >= 3 ? 5.6 : 4.9) : 0;
  }
  // арест
  if (!G.inCar && d < 2.1 && playerSpeed() < 2.6 && G.stars > 0) {
    c.bustT += dt;
    if (c.bustT > 1.0) busted();
  } else c.bustT = Math.max(0, c.bustT - dt);
  if (spd > 0) {
    const nx = pos.x + Math.sin(c.yaw) * spd * dt;
    const nz = pos.z + Math.cos(c.yaw) * spd * dt;
    const res = resolveHuman(nx, nz, 0.42);
    pos.x = res[0]; pos.z = res[1];
  }
  c.walkPhase += spd * dt * 2.6;
  animateHuman(c, spd, dt);
  if (c.aimPose) c.mesh.userData.parts.rArm.rotation.x = -1.35;
}

function gangAI(e, dt) {
  const pos = e.mesh.position;
  const pp = playerPos();
  if (e.dead) {
    e.deadT += dt;
    e.mesh.rotation.x = Math.max(-Math.PI / 2, e.mesh.rotation.x - dt * 7);
    if (e.deadT > 18) removeHuman(G.enemies, e);
    return;
  }
  const d = dist2d(pos.x, pos.z, pp.x, pp.z);
  if (!e.aggro && d < 16) e.aggro = true;
  let spd = 0;
  e.aimPose = false;
  if (e.aggro) {
    if (d > 13) {
      const desired = yawFromDir(pp.x - pos.x, pp.z - pos.z);
      e.yaw += angDiff(desired, e.yaw) * Math.min(1, dt * 7);
      spd = 4.6;
    } else {
      e.aimPose = true;
      e.yaw = yawFromDir(pp.x - pos.x, pp.z - pos.z);
      e.shootCd -= dt;
      if (e.shootCd <= 0) { e.shootCd = 1.1 + rand(0, 0.5); enemyShoot(e, 9); }
    }
  } else {
    e.wanderT -= dt;
    if (e.wanderT <= 0) { e.wanderT = rand(2, 5); e.yaw = rand(0, Math.PI * 2); }
    if (dist2d(pos.x, pos.z, e.wx, e.wz) > 10) { e.yaw = yawFromDir(e.wx - pos.x, e.wz - pos.z); spd = 1.6; }
    else spd = 0.8;
  }
  if (spd > 0) {
    const res = resolveHuman(pos.x + Math.sin(e.yaw) * spd * dt, pos.z + Math.cos(e.yaw) * spd * dt, 0.42);
    pos.x = res[0]; pos.z = res[1];
  }
  e.walkPhase += spd * dt * 2.4;
  animateHuman(e, spd, dt);
  if (e.aimPose) e.mesh.userData.parts.rArm.rotation.x = -1.35;
}

function enemyShoot(shooter, dmg) {
  const pp = playerPos();
  const sp = shooter.mesh.position;
  const origin = tmpV.set(sp.x, 1.35, sp.z);
  const targetY = G.inCar ? 1.1 : 1.2;
  const dist = dist2d(sp.x, sp.z, pp.x, pp.z);
  const jitter = 0.025 + dist * 0.0016 + (G.inCar ? 0.012 : 0);
  const dir = new THREE.Vector3(pp.x - origin.x, targetY - origin.y, pp.z - origin.z).normalize();
  dir.x += (Math.random() - 0.5) * jitter * 2;
  dir.y += (Math.random() - 0.5) * jitter;
  dir.z += (Math.random() - 0.5) * jitter * 2;
  dir.normalize();
  AU.gun('pistol');
  fireBullet(origin, dir, dmg, shooter);
}

function trafficAI(car, dt) {
  const pos = car.mesh.position;
  const along = car.axis === 'x' ? pos.x : pos.z;
  let tx, tz;
  if (Math.abs(along - car.nextJ) < 16) { tx = car.axis === 'x' ? car.nextJ : car.lanePerp; tz = car.axis === 'x' ? car.lanePerp : car.nextJ; }
  else {
    const ahead = along + 14 * Math.sign(car.dir.x + car.dir.z);
    tx = car.axis === 'x' ? ahead : car.lanePerp;
    tz = car.axis === 'x' ? car.lanePerp : ahead;
  }
  const desired = yawFromDir(tx - pos.x, tz - pos.z);
  const steer = clamp(angDiff(desired, car.yaw) * 1.7, -1, 1);
  // препятствие впереди
  const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
  const probeX = pos.x + fx * 7.5, probeZ = pos.z + fz * 7.5;
  let blocked = false;
  for (const o of G.cars) {
    if (o === car) continue;
    if (dist2d(o.mesh.position.x, o.mesh.position.z, probeX, probeZ) < 5.2) { blocked = true; break; }
  }
  if (!blocked && !G.inCar && dist2d(G.player.mesh.position.x, G.player.mesh.position.z, probeX, probeZ) < 4.2) blocked = true;
  if (!blocked) {
    for (const list of [G.peds, G.cops]) for (const h of list) {
      if (!h.dead && dist2d(h.mesh.position.x, h.mesh.position.z, probeX, probeZ) < 3.6) { blocked = true; break; }
    }
  }
  let throttle;
  if (blocked) {
    throttle = car.speed > 0.6 ? -0.6 : 0;
    car.blockedT += dt;
    if (car.blockedT > 2.6 && car.honkT <= 0 && dist2d(pos.x, pos.z, playerPos().x, playerPos().z) < 55) { AU.horn(); car.honkT = 7; }
  } else {
    car.blockedT = 0;
    throttle = car.speed < 11 * gripNow() ? 0.9 : 0;
  }
  car.honkT -= dt;
  stepCarPhysics(car, dt, throttle, steer, false);
  // перекрёсток
  if (Math.abs(along - car.nextJ) < 2.6) {
    const opts = [];
    const curSign = Math.sign(car.dir.x + car.dir.z);
    if (Math.random() < 0.5) opts.push(curSign);
    const perpSigns = car.axis === 'x' ? [1, -1] : [1, -1];
    opts.push(pick(perpSigns));
    const newSign = pick(opts);
    if (newSign === curSign) {
      car.nextJ = nextJunction(car.nextJ + curSign * 2, curSign);
      if (car.axis === 'x') pos.z = car.lanePerp; else pos.x = car.lanePerp;
    } else {
      const jx = car.axis === 'x' ? car.nextJ : car.roadC;
      const jz = car.axis === 'x' ? car.roadC : car.nextJ;
      if (car.axis === 'x') { car.axis = 'z'; car.roadC = jx; car.dir = { x: 0, z: newSign }; car.lanePerp = jx - 4 * newSign; pos.x = car.lanePerp; car.yaw = yawFromDir(0, newSign); }
      else { car.axis = 'x'; car.roadC = jz; car.dir = { x: newSign, z: 0 }; car.lanePerp = jz + 4 * newSign; pos.z = car.lanePerp; car.yaw = yawFromDir(newSign, 0); }
      car.nextJ = nextJunction(car.axis === 'x' ? pos.x : pos.z, newSign);
    }
  }
}

function policeCarAI(car, dt) {
  const pos = car.mesh.position;
  const pp = playerPos();
  const tx = pp.x + G.player.velX * 0.5, tz = pp.z + G.player.velZ * 0.5;
  const d = dist2d(pos.x, pos.z, pp.x, pp.z);
  let throttle = 1, steer;
  if (!G.inCar && d < 12) {
    throttle = car.speed > 3 ? -0.8 : 0;
    if (d < 26 && !car.droppedCops && car.speed < 2) {
      car.droppedCops = true;
      const n = G.stars >= 4 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const side = i === 0 ? 1 : -1;
        const sx = pos.x + Math.cos(car.yaw) * 2.2 * side, sz = pos.z - Math.sin(car.yaw) * 2.2 * side;
        spawnFootCop(clamp(sx, -430, 430), clamp(sz, -430, 430), G.stars >= 4 && Math.random() < 0.5);
      }
    }
  } else {
    const desired = yawFromDir(tx - pos.x, tz - pos.z);
    steer = clamp(angDiff(desired, car.yaw) * 2.1, -1, 1);
    if (Math.abs(car.speed) < 0.8 && throttle > 0) car.stuckT = (car.stuckT || 0) + dt; else car.stuckT = 0;
    if (car.stuckT > 1.4) { car.reverseT = 0.9; car.stuckT = 0; }
    if (car.reverseT > 0) { car.reverseT -= dt; throttle = -1; steer = -steer; }
    if (Math.abs(pos.x) > 420 || Math.abs(pos.z) > 420) steer += 0.5;
  }
  stepCarPhysics(car, dt, throttle, steer || 0, false);
  if (d > 200) { // совсем отстали — пересоздадим ближе
    removeCar(car);
  }
}

function fleeCarAI(car, dt) {
  const pos = car.mesh.position;
  const pp = playerPos();
  const ax = pos.x - pp.x, az = pos.z - pp.z;
  const tx = pos.x + ax * 10, tz = pos.z + az * 10;
  const desired = yawFromDir(clamp(tx, -400, 400) - pos.x, clamp(tz, -400, 400) - pos.z);
  const steer = clamp(angDiff(desired, car.yaw) * 2, -1, 1);
  car.fleeTimer -= dt;
  if (Math.abs(pos.x) > 415 || Math.abs(pos.z) > 415) { // разворот у границы
    car.fleeTurn = (car.fleeTurn || 0) + 1;
  }
  stepCarPhysics(car, dt, 1, steer + (car.fleeTurn % 2 ? 0.6 : 0), false);
}

function updateCars(dt) {
  for (let i = G.cars.length - 1; i >= 0; i--) {
    const c = G.cars[i];
    const pp = playerPos();
    const d = dist2d(c.mesh.position.x, c.mesh.position.z, pp.x, pp.z);
    if (c.ai === 'traffic') {
      if (d > 260) { removeCar(c); continue; }
      trafficAI(c, dt);
    } else if (c.ai === 'police') {
      policeCarAI(c, dt);
    } else if (c.ai === 'flee') {
      fleeCarAI(c, dt);
    }
    if (c.blown) {
      c.burnT += dt;
      if (c.burnT < 8 && Math.random() < dt * 6) addFx('smoke', c.mesh.position.x + rand(-1, 1), 1.2, c.mesh.position.z + rand(-1, 1), rand(0.6, 1.2), 1.4, 2);
      if (c.burnT > 30 && c !== G.inCar) removeCar(c);
    }
  }
}

function updateSpawns(dt) {
  const pp = playerPos();
  if (G.peds.length < CFG.PED_MAX) spawnPed();
  let traffic = 0;
  for (const c of G.cars) if (c.ai === 'traffic') traffic++;
  if (traffic < CFG.TRAFFIC_MAX) spawnTrafficCar();
}

export { animateHuman, scarePed, scareArea, pedAI, copAI, gangAI, enemyShoot, trafficAI, policeCarAI, fleeCarAI, updateCars, updateSpawns };
