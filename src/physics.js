/* Рейкасты, выталкивание из AABB, физика машины */

import { CFG, G, clamp, lerp, dist2d, rand } from './state.js';

import { damageCar, addHeat, damagePlayer } from './wanted.js';

import { killHuman } from './combat.js';

import { scarePed } from './ai.js';

import { notify } from './hud.js';

import { AU } from './audio.js';

import { addFx } from './entities.js';

import { gripNow } from './weather.js';

function rayAABB(ox, oy, oz, dx, dy, dz, box, tMax) {
  let tmin = 0, tmax = tMax;
  const mins = [box.x1, 0, box.z1], maxs = [box.x2, box.h || 30, box.z2];
  const o = [ox, oy, oz], d = [dx, dy, dz];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-8) { if (o[i] < mins[i] || o[i] > maxs[i]) return null; continue; }
    let t1 = (mins[i] - o[i]) / d[i], t2 = (maxs[i] - o[i]) / d[i];
    if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin;
}

function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const lx = cx - ox, ly = cy - oy, lz = cz - oz;
  const t = lx * dx + ly * dy + lz * dz;
  if (t < 0) return null;
  const d2 = lx * lx + ly * ly + lz * lz - t * t;
  if (d2 > r * r) return null;
  const tHit = t - Math.sqrt(r * r - d2);
  return tHit > 0 ? tHit : 0.01;
}

function circleVsAABB(x, z, r, box) {
  const cx = clamp(x, box.x1, box.x2), cz = clamp(z, box.z1, box.z2);
  const dx = x - cx, dz = z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 > r * r) return null;
  if (d2 > 1e-9) { const d = Math.sqrt(d2), push = r - d; return [dx / d * push, dz / d * push]; }
  // центр внутри — выталкиваем по ближайшей грани
  const l = x - box.x1, rr = box.x2 - x, tt = z - box.z1, bb = box.z2 - z;
  const m = Math.min(l, rr, tt, bb);
  if (m === l) return [-(l + r), 0];
  if (m === rr) return [rr + r, 0];
  if (m === tt) return [0, -(tt + r)];
  return [0, bb + r];
}

function resolveHuman(x, z, r) {
  for (const box of G.colliders) {
    const p = circleVsAABB(x, z, r, box);
    if (p) { x += p[0]; z += p[1]; }
  }
  for (const c of G.cars) {
    if (c.blown && false) continue;
    const cp = c.mesh.position;
    const dx = x - cp.x, dz = z - cp.z;
    const d = Math.hypot(dx, dz);
    const rr = r + 1.9;
    if (d < rr && d > 1e-4) { x = cp.x + dx / d * rr; z = cp.z + dz / d * rr; }
  }
  x = clamp(x, -CFG.BOUND, CFG.BOUND); z = clamp(z, -CFG.BOUND, CFG.BOUND);
  return [x, z];
}

function stepCarPhysics(car, dt, throttle, steer, hand) {
  const spec = car.spec;
  if (car.blown) { throttle = 0; steer = 0; }
  // продольная динамика
  if (throttle > 0) car.speed += spec.acc * dt * Math.max(0.25, 1 - car.speed / spec.max);
  else if (throttle < 0) {
    if (car.speed > 1) car.speed -= 20 * dt;
    else car.speed = Math.max(car.speed - spec.acc * 0.55 * dt, -spec.max * 0.35);
  } else {
    const dec = (2.2 + Math.abs(car.speed) * 0.22) * dt;
    car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), dec);
  }
  if (hand) car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 16 * dt);
  if (car.blown) car.speed = 0;
  // сцепление: на дожде руль вялый, машину тянет в занос
  const grip = gripNow();
  const slide = car.speed > 14 && grip < 0.9 && Math.abs(steer) > 0.3 && !hand;
  car.yaw += steer * 2.35 * clamp(car.speed / 7, -1, 1) * (hand ? 1.5 : 0.55 + 0.45 * grip) * dt;
  if (slide) car.yaw += Math.sign(steer) * 0.55 * clamp(Math.abs(car.speed) / 26, 0, 1) * (1 - grip) * 2 * dt;
  car.steerVis = lerp(car.steerVis, steer * 0.42, 1 - Math.exp(-dt * 8));
  // движение
  const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
  let x = car.mesh.position.x + fx * car.speed * dt;
  let z = car.mesh.position.z + fz * car.speed * dt;
  // столкновения со зданиями (передняя и задняя точки)
  for (const off of [1.7, -1.7]) {
    const px = x + fx * off, pz = z + fz * off;
    for (const box of G.colliders) {
      const p = circleVsAABB(px, pz, 1.15, box);
      if (p) {
        x += p[0]; z += p[1];
        const impact = Math.abs(car.speed);
        if (impact > 9 && !car.blown) damageCar(car, (impact - 9) * 2.2, car.driver === 'player');
        car.speed *= -0.25;
      }
    }
  }
  x = clamp(x, -CFG.BOUND, CFG.BOUND); z = clamp(z, -CFG.BOUND, CFG.BOUND);
  const dx = x - car.mesh.position.x, dz = z - car.mesh.position.z;
  car.mesh.position.x = x; car.mesh.position.z = z;
  if (slide && Math.random() < dt * 9) addFx('smoke', x - fx * 1.4, 0.16, z - fz * 1.4, 0.35, 0.4, 0.6);
  // машины ↔ машины
  for (const o of G.cars) {
    if (o === car) continue;
    const op = o.mesh.position;
    const ddx = x - op.x, ddz = z - op.z;
    const d = Math.hypot(ddx, ddz);
    if (d < 3.4 && d > 1e-4) {
      const push = (3.4 - d) / 2;
      const nx = ddx / d, nz = ddz / d;
      const oStatic = o.ai === 'parked' && o.driver !== 'player' ? 0.25 : 0.5;
      car.mesh.position.x += nx * push * 2 * (1 - oStatic); car.mesh.position.z += nz * push * 2 * (1 - oStatic);
      if (o.ai !== 'police' || true) { o.mesh.position.x -= nx * push * 2 * oStatic; o.mesh.position.z -= nz * push * 2 * oStatic; }
      const rel = Math.abs(car.speed - o.speed);
      if (rel > 7 && car.hitCd <= 0) {
        car.hitCd = 0.4;
        damageCar(car, (rel - 7) * 1.6, car.driver === 'player');
        damageCar(o, (rel - 7) * 1.6, car.driver === 'player');
        AU.thud();
        if (car.driver === 'player') shake(0.35);
      }
    }
  }
  car.hitCd -= dt;
  // машины ↔ пешеходы
  const aspd = Math.abs(car.speed);
  const hitPeds = (list) => {
    for (const h of list) {
      if (h.dead) continue;
      const hp = h.mesh.position;
      if (dist2d(hp.x, hp.z, x, z) < 2.4) {
        if (aspd > 6) {
          killHuman(h, car.driver === 'player');
          AU.thud();
          if (car.driver === 'player') { shake(0.3); addHeat(0.55, hp.x, hp.z); notify('Ты сбил человека!', 'bad'); }
        } else {
          const hx = hp.x - x, hz = hp.z - z, hd = Math.max(0.1, Math.hypot(hx, hz));
          hp.x += hx / hd * (2.4 - hd); hp.z += hz / hd * (2.4 - hd);
          if (h.type === 'ped') scarePed(h, x, z);
        }
      }
    }
  };
  hitPeds(G.peds); hitPeds(G.cops); hitPeds(G.enemies);
  // машина ↔ игрок пешком
  if (!G.inCar && !G.player.dead) {
    const pp = G.player.mesh.position;
    const d = dist2d(pp.x, pp.z, x, z);
    if (d < 2.3) {
      if (aspd > 8 && car.driver !== 'player') { damagePlayer((aspd - 8) * 3.5, 'car'); shake(0.5); }
      const nx = (pp.x - x) / Math.max(0.1, d), nz = (pp.z - z) / Math.max(0.1, d);
      pp.x = x + nx * 2.3; pp.z = z + nz * 2.3;
    }
  }
  // визуал
  car.mesh.rotation.y = car.yaw;
  for (const w of car.wheels) w.rotation.x += car.speed * dt / 0.38;
  for (const fw of car.frontWheels) fw.rotation.y = car.steerVis;
  // дым/огонь
  if (!car.blown && car.hp < car.maxHp * 0.35) {
    car.smokeT -= dt;
    if (car.smokeT <= 0) {
      car.smokeT = car.hp < car.maxHp * 0.15 ? 0.12 : 0.3;
      const bp = car.mesh.position;
      addFx(car.hp < car.maxHp * 0.15 ? 'fire' : 'smoke', bp.x + rand(-0.5, 0.5), 1.1, bp.z + rand(-1.5, 0), rand(0.4, 0.8), 0.9, 1.6);
    }
  }
}

function shake(v) { G.shake = Math.min(1, (G.shake || 0) + v); }

export { rayAABB, raySphere, circleVsAABB, resolveHuman, stepCarPhysics, shake };
