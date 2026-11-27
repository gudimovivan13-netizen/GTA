/* Сюжетные миссии дяди Вовы */

import * as THREE from 'three';

import { G, clamp, dist2d, rand, randi, yawFromDir, fmtMoney } from './state.js';

import { notify } from './hud.js';

import { AU } from './audio.js';

import { showModal, closeModal } from './ui.js';

import { playerPos } from './player.js';

import { scene, GEO, matOf, makeMarkerMesh } from './gfx.js';

import { makeCar, spawnParkedCar, spawnGang } from './entities.js';

import { sidewalkPoint, roadPoint } from './city.js';

import { killHuman } from './combat.js';

import { saveGame } from './save.js';

var stepMarkerMesh = null;

function placeStepMarker(x, z, color) {
  clearStepMarker();
  stepMarkerMesh = makeMarkerMesh(color || 0xffd23f);
  stepMarkerMesh.position.set(x, 0.8, z);
  scene.add(stepMarkerMesh);
  G.markers.push({ mesh: stepMarkerMesh, x, z, r: -1, poi: 'step' }); // r:-1 — не интерактивный
}

function clearStepMarker() {
  if (stepMarkerMesh) { scene.remove(stepMarkerMesh); stepMarkerMesh = null; }
  G.markers = G.markers.filter((m) => m.poi !== 'step');
}

function talkGiver() {
  if (G.activeMission) { notify('Сначала закончи текущее задание!', 'bad'); return; }
  if (G.missionIdx >= MISSIONS.length) {
    showModal('Дядя Вова', 'Город твой, брат. Легенда Саут-Сайда! Заходи на чай, поговорим о старом.<br><br>Свободная игра продолжается: такси, курьерка, скупка, пакеты — всё твоё.',
      [{ label: 'Уйти', cls: 'bye', fn: closeModal }]);
    return;
  }
  const m = MISSIONS[G.missionIdx];
  showModal('Миссия ' + (G.missionIdx + 1) + '/' + MISSIONS.length + ': ' + m.title,
    '<b>Дядя Вова:</b> «' + m.brief + '»',
    [{ label: 'Взяться за дело (' + fmtMoney(m.reward) + ')', fn: () => { closeModal(); missionStart(G.missionIdx); } },
     { label: 'Позже', cls: 'bye', fn: closeModal }]);
}

function missionStart(idx) {
  const def = MISSIONS[idx];
  G.activeMission = { def, idx, step: -1, data: {}, timer: 0, curText: '', blip: null };
  nextStep(G.activeMission);
  notify('НОВОЕ ЗАДАНИЕ: ' + def.title, 'gold');
}

function nextStep(ms) {
  clearStepMarker();
  ms.blip = null;
  ms.timer = 0; ms.timerOn = false;
  ms.step++;
  const st = ms.def.steps[ms.step];
  if (!st) { missionComplete(); return; }
  if (st.start) st.start(ms);
  ms.curText = typeof st.text === 'function' ? st.text(ms) : st.text;
  if (st.time) { ms.timer = st.time; ms.timerOn = true; }
}

function missionComplete() {
  const ms = G.activeMission;
  clearStepMarker();
  G.money += ms.def.reward;
  G.stats.missionsDone++;
  G.missionIdx = Math.max(G.missionIdx, ms.idx + 1);
  notify('МИССИЯ ВЫПОЛНЕНА: +' + fmtMoney(ms.def.reward), 'gold');
  AU.cash(); AU.blip();
  const wasLast = ms.idx === MISSIONS.length - 1;
  G.activeMission = null;
  saveGame();
  if (wasLast) {
    showModal('ФИНАЛ', 'Вова поднимает стакан: «Этой ночью Саут-Сайд стал твоим. Мы начинали с гонок за пятерку — а теперь полиция шепчет твоё имя.<br><br>ГОРОД ТВОЙ, БРАТ.»<br><br>Свободная игра продолжается: такси, курьерка, скупка, 12 скрытых пакетов и 5 звёзд розыска ждут своего героя.',
      [{ label: 'Легенда!', fn: closeModal }]);
  }
}

function missionFail(reason) {
  const ms = G.activeMission;
  if (!ms) return;
  clearStepMarker();
  if (ms.data.cleanup) for (const c of ms.data.cleanup) { if (c) scene.remove(c); }
  if (ms.data.car && !ms.data.car.blown) { ms.data.car.missionHook = null; }
  notify('ЗАДАНИЕ ПРОВАЛЕНО: ' + reason, 'bad');
  G.activeMission = null;
}

function missionUpdate(dt) {
  const ms = G.activeMission;
  if (!ms) return;
  if (ms.timerOn) {
    ms.timer -= dt;
    if (ms.timer <= 0) { missionFail('время вышло'); return; }
  }
  const st = ms.def.steps[ms.step];
  if (st && st.update) st.update(ms, dt);
  if (st) ms.curText = typeof st.text === 'function' ? st.text(ms) : st.text;
}

function missionOnGangKilled() {}

function missionOnEvaded() {}

function stGoto(getPos, text, opts) {
  opts = opts || {};
  return {
    text,
    start(ms) { const p = getPos(ms); placeStepMarker(p.x, p.z, opts.color); ms.blip = { x: p.x, z: p.z, color: opts.color || '#ffd23f' }; },
    update(ms, dt) {
      if (opts.blipFollow) { const p = getPos(ms); ms.blip = { x: p.x, z: p.z, color: opts.color || '#ffd23f' }; }
      const pp = playerPos();
      const p = getPos(ms);
      if (opts.inCar && !G.inCar) return;
      if (dist2d(pp.x, pp.z, p.x, p.z) < (opts.r || 6)) {
        if (opts.stop && Math.abs(G.inCar.speed) > 2.5) return;
        if (opts.onArrive) opts.onArrive(ms);
        nextStep(ms);
      }
    },
  };
}

var MISSIONS = [
  { // 1
    title: 'Первая работа',
    brief: 'Хочу проверить, на что ты годишься. Рядом стоит машина — садись и прокатись до Восточной промзоны. Не разбей её по дороге, она мне еще пригодится!',
    reward: 500,
    steps: [
      stGoto(() => ({ x: 86, z: -20 }), () => 'Подойди к припаркованной машине (жёлтая метка)', { r: 4 }),
      { text: 'Сядь в машину — жми <b>E</b> рядом с ней', update(ms, dt) { if (G.inCar) nextStep(ms); } },
      stGoto(() => ({ x: 240, z: 80 }), () => 'Доставь машину в Восточную промзону (метка на радаре)', { inCar: true, stop: true, r: 7, color: 0xffd23f }),
    ],
  },
  { // 2
    title: 'Угон века',
    brief: 'У клиента день рождения. Ему нужен «Феникс GT» — красная спортивная тачка стоит у Центра. Сигнализация там злющая, так что не удивляйся, если мусора зачухают. Гони машину в мой гараж-скупку.',
    reward: 1200,
    steps: [
      {
        text: 'Угони «Феникс GT» (синяя метка)',
        start(ms) {
          const car = spawnParkedCar('sports', 166, 36, Math.PI / 2);
          car.mesh.children[0].material = matOf(0xc23b2e); // красный кузов
          car.isMissionCar = true;
          ms.data.car = car;
          car.missionHook = () => { if (G.activeMission === ms) missionFail('машина уничтожена'); };
          placeStepMarker(166, 36, 0x4f8cff);
          ms.blip = { x: 166, z: 36, color: '#4f8cff' };
        },
        update(ms, dt) {
          ms.blip = { x: ms.data.car.mesh.position.x, z: ms.data.car.mesh.position.z, color: '#4f8cff' };
          if (G.inCar === ms.data.car && !ms.data.alarm) {
            ms.data.alarm = true;
            notify('Сигнализация! Полиция едет!', 'bad');
            G.heat = Math.max(G.heat, 1);
            G.lastCrimeT = G.t;
            nextStep(ms);
          }
        },
      },
      stGoto(() => G.pois.chop, () => 'Привези «Феникс GT» в Гараж-Скупку (серая метка)', { inCar: true, stop: true, r: 7, color: 0xb0b8c4 }),
    ],
  },
  { // 3
    title: 'Три тайника',
    brief: 'Была тут одна история... Трое пацанов спрятали по пакету по всему району, а сами сели. Живут они теперь за казённый счёт, а пакеты — мои. Забери три тайника за 3 минуты. Голомя! Бегом, на машине — как хочешь.',
    reward: 1500,
    steps: [
      {
        text: (ms) => 'Забери тайники: ' + ms.data.got + '/3 (жёлтые метки)',
        time: 180,
        start(ms) {
          ms.data.got = 0;
          ms.data.pts = [];
          const pp = playerPos();
          for (let i = 0; i < 3; i++) {
            const p = sidewalkPoint(pp.x, pp.z, 100 + i * 70, 180 + i * 90);
            const mesh = new THREE.Mesh(GEO.box, matOf(0x2fae5f));
            mesh.scale.set(0.6, 0.6, 0.6);
            mesh.position.set(p.x, 0.7, p.z);
            scene.add(mesh);
            ms.data.pts.push({ x: p.x, z: p.z, mesh });
            ms.data.cleanup = ms.data.cleanup || [];
            ms.data.cleanup.push(mesh);
          }
        },
        update(ms, dt) {
          const pp = playerPos();
          const alive = ms.data.pts.filter((p) => p.mesh);
          if (!alive.length) return;
          let nearest = alive[0];
          for (const p of alive) if (dist2d(pp.x, pp.z, p.x, p.z) < dist2d(pp.x, pp.z, nearest.x, nearest.z)) nearest = p;
          ms.blip = { x: nearest.x, z: nearest.z, color: '#ffd23f' };
          for (const p of ms.data.pts) {
            if (!p.mesh) continue;
            p.mesh.rotation.y += dt * 3;
            if (dist2d(pp.x, pp.z, p.x, p.z) < 3.2) {
              scene.remove(p.mesh); p.mesh = null;
              ms.data.got++;
              AU.blip();
              notify('Тайник ' + ms.data.got + '/3 найден!', 'gold');
            }
          }
          if (ms.data.got >= 3) nextStep(ms);
        },
      },
      stGoto(() => ({ x: 14, z: 22 }), () => 'Возвращайся к Вове', { r: 3 }),
    ],
  },
  { // 4
    title: 'Мокрое дело',
    brief: 'Три пса из банды «Северных» обнаглели: топят мой товар по ценам ниже плинтуса. Разговор с ними короткий — НАВСЕГДА. Оружие тебе в помощь. Мусора услышат стрельбу — будь готов уносить ноги.',
    reward: 2500,
    steps: [
      {
        text: (ms) => 'Устрани бандитов: ' + ms.data.dead + '/' + ms.data.total + ' (красные метки)',
        start(ms) {
          ms.data.total = 3; ms.data.dead = 0;
          ms.data.spawned = [];
          const pp = playerPos();
          for (let i = 0; i < 3; i++) {
            const p = sidewalkPoint(pp.x, pp.z, 60 + i * 50, 110 + i * 60);
            const e = spawnGang(p.x, p.z);
            e.aggro = true;
            ms.data.spawned.push(e);
          }
        },
        update(ms, dt) {
          const pp = playerPos();
          let nearest = null, nd = 1e9;
          for (const e of ms.data.spawned) {
            if (e.dead) continue;
            const d = dist2d(pp.x, pp.z, e.mesh.position.x, e.mesh.position.z);
            if (d < nd) { nd = d; nearest = e; }
          }
          ms.blip = nearest ? { x: nearest.mesh.position.x, z: nearest.mesh.position.z, color: '#ff5a3c' } : null;
          ms.data.dead = ms.data.spawned.filter((e) => e.dead).length;
          if (ms.data.dead >= ms.data.total) {
            G.heat = Math.max(G.heat, 1.6);
            G.lastCrimeT = G.t;
            notify('Дело сделано. Но полиция уже в курсе — уходи!', 'bad');
            nextStep(ms);
          }
        },
      },
      { text: 'Сбрось розыск: спрячься или заедь в АвтоСпрей (голубая метка)', update(ms, dt) { if (G.heat === 0) nextStep(ms); } },
    ],
  },
  { // 5
    title: 'Перехват',
    brief: 'Курьер «Северных» повёз деньги через весь город. Не дыши в затылок — просто останови его машину. НАВСЕГДА. Патронов не жалей, тачка у него быстрая.',
    reward: 4000,
    steps: [
      {
        text: 'Уничтожь машину курьера (красная метка)',
        start(ms) {
          const pp = playerPos();
          const rp = roadPoint(pp.x, pp.z, 90, 140);
          const car = makeCar('sports', 0x2e2e34);
          car.ai = 'flee';
          car.yaw = yawFromDir(rp.x - pp.x, rp.z - pp.z);
          car.mesh.position.set(rp.x, 0, rp.z);
          car.mesh.rotation.y = car.yaw;
          scene.add(car.mesh);
          G.cars.push(car);
          ms.data.car = car;
          car.missionHook = () => { if (G.activeMission === ms) nextStep(ms); };
        },
        update(ms, dt) {
          const c = ms.data.car;
          ms.blip = { x: c.mesh.position.x, z: c.mesh.position.z, color: '#ff5a3c' };
          if (dist2d(c.mesh.position.x, c.mesh.position.z, playerPos().x, playerPos().z) > 400) missionFail('курьер ушёл');
        },
      },
    ],
  },
  { // 6
    title: 'Последний забег',
    brief: '«Северные» вызывают на стрелку на старый склад в Саут-Сайде. Будет жирно — и горячо: они знают, что мы идём. Бери лучшую пушку, броню у „Барса“ — и поехали. После этого город перестанет спрашивать, чей он.',
    reward: 10000,
    steps: [
      stGoto(() => ({ x: 400, z: 400 }), () => 'Приедь на стрелку: склад в Саут-Сайде (метка)', { r: 8 }),
      {
        text: (ms) => 'Перестрелка: волна ' + ms.data.wave + '/2 (красные метки)',
        start(ms) {
          ms.data.wave = 1;
          ms.data.spawned = [];
          for (let i = 0; i < 4; i++) {
            const a = (i / 4) * Math.PI * 2;
            const e = spawnGang(400 + Math.cos(a) * 12, 400 + Math.sin(a) * 12);
            e.aggro = true;
            ms.data.spawned.push(e);
          }
        },
        update(ms, dt) {
          const pp = playerPos();
          let nearest = null, nd = 1e9;
          for (const e of ms.data.spawned) {
            if (e.dead) continue;
            const d = dist2d(pp.x, pp.z, e.mesh.position.x, e.mesh.position.z);
            if (d < nd) { nd = d; nearest = e; }
          }
          ms.blip = nearest ? { x: nearest.mesh.position.x, z: nearest.mesh.position.z, color: '#ff5a3c' } : null;
          if (ms.data.spawned.every((e) => e.dead)) {
            if (ms.data.wave === 1) {
              ms.data.wave = 2;
              ms.data.spawned = [];
              for (let i = 0; i < 4; i++) {
                const a = (i / 4) * Math.PI * 2 + 0.4;
                const e = spawnGang(400 + Math.cos(a) * 14, 400 + Math.sin(a) * 14);
                e.aggro = true;
                e.hp = e.maxHp = 90;
                ms.data.spawned.push(e);
              }
              notify('Вторая волна! Держись!', 'bad');
            } else {
              G.heat = 4.4; G.lastCrimeT = G.t;
              notify('СКЛАД ТВОЙ! Теперь уходи от 4 звёзд!', 'gold');
              nextStep(ms);
            }
          }
        },
      },
      { text: 'Сбрось 4 звезды: АвтоСпрей (голубая метка) или оторвись', update(ms, dt) { if (G.heat === 0) nextStep(ms); } },
    ],
  },
];

export { talkGiver, missionStart, missionUpdate, missionFail, missionOnGangKilled, missionOnEvaded, MISSIONS };
