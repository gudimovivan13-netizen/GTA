/* Конфиг, глобальное состояние, утилиты */

var CFG = {
  CELL: 80,            // шаг квартальной сетки (дорога каждые 80 м)
  ROAD_HALF: 8,        // половина ширины дороги
  SIDEWALK: 4,         // тротуар
  BOUND: 438,          // граница города
  FOG_FAR: 360,
  DAY_LEN: 300,        // секунд на игровые сутки
  PED_MAX: 26, TRAFFIC_MAX: 12, PARKED_MAX: 22,
  PACKAGES: 12,
  SAVE_KEY: 'gta_bratva_save_v1',
};

var G = {
  mode: 'start',       // start | play | pause | modal | dead | busted
  modalOpen: false,
  t: 0, dayT: 9 / 24,
  money: 500, moneyShown: 500,
  hp: 100, armor: 0,
  heat: 0,             // розыск: floor(heat) = звёзды (0..5)
  lastCrimeT: -999,
  inCar: null,
  curWeapon: 'fist',
  weapons: { fist: { owned: true, ammo: Infinity } },
  missionIdx: 0, activeMission: null,
  job: { taxi: null, courier: null, chop: null },
  rob: null,           // активное ограбление магазина
  packagesGot: 0,
  stats: { kills: 0, copKills: 0, missionsDone: 0, fares: 0, deliveries: 0, jacked: 0, carsBlown: 0 },
  muted: false,
  sens: 1,
  // мир (заполняется позже)
  colliders: [], cars: [], peds: [], cops: [], enemies: [],
  pickups: [], tracers: [], fx: [], markers: [],
  pois: {}, mapRects: [], mapCanvas: null,
  giver: null, saveTimer: 0,
};

function rand(a, b) { return a + Math.random() * (b - a); }

function randi(a, b) { return Math.floor(rand(a, b + 1)); }

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

function lerp(a, b, t) { return a + (b - a) * t; }

function dist2d(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return Math.hypot(dx, dz); }

function angNorm(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }

function angDiff(a, b) { return angNorm(a - b); }

function yawFromDir(dx, dz) { return Math.atan2(dx, dz); }

function fmtMoney(v) { return '$' + Math.round(v).toLocaleString('ru-RU'); }

function fmtTime(s) { s = Math.max(0, Math.ceil(s)); const m = Math.floor(s / 60); return m + ':' + String(s % 60).padStart(2, '0'); }

function mulberry32(seed) { let a = seed >>> 0; return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export { CFG, G, rand, randi, pick, clamp, lerp, dist2d, angNorm, angDiff, yawFromDir, fmtMoney, fmtTime, mulberry32 };
