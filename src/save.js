/* Сохранения в localStorage */

import { CFG, G, clamp } from './state.js';

import { playerPos } from './player.js';

import { WEAPON_ORDER } from './combat.js';

function saveGame() {
  if (G.hp <= 0) return; // не сохраняем мёртвого игрока
  try {
    const s = {
      money: G.money, hp: G.hp, armor: G.armor, dayT: G.dayT,
      weapons: {}, curWeapon: G.curWeapon,
      missionIdx: G.missionIdx, packagesGot: G.packagesGot, stats: G.stats,
      pos: [playerPos().x, playerPos().z],
    };
    for (const w of WEAPON_ORDER) if (G.weapons[w] && G.weapons[w].owned) s.weapons[w] = { ammo: w === 'fist' ? 0 : G.weapons[w].ammo };
    localStorage.setItem(CFG.SAVE_KEY, JSON.stringify(s));
  } catch (e) {}
}

function loadGame() {
  try {
    const raw = localStorage.getItem(CFG.SAVE_KEY);
    if (!raw) return false;
    const s = JSON.parse(raw);
    G.money = s.money !== undefined ? s.money : 500;
    G.moneyShown = G.money;
    G.hp = s.hp !== undefined ? clamp(s.hp, 1, 100) : 100;
    G.armor = s.armor || 0;
    G.dayT = s.dayT || 9 / 24;
    G.curWeapon = 'fist';
    for (const w in s.weapons || {}) G.weapons[w] = { owned: true, ammo: s.weapons[w].ammo || 0 };
    if (s.curWeapon && G.weapons[s.curWeapon] && G.weapons[s.curWeapon].owned) G.curWeapon = s.curWeapon;
    G.missionIdx = s.missionIdx || 0;
    G.packagesGot = s.packagesGot || 0;
    Object.assign(G.stats, s.stats || {});
    if (s.pos) G.spawnPos = { x: clamp(s.pos[0], -430, 430), z: clamp(s.pos[1], -430, 430) };
    return true;
  } catch (e) { return false; }
}

function resetSave() {
  try { localStorage.removeItem(CFG.SAVE_KEY); } catch (e) {}
  location.reload();
}

export { saveGame, loadGame, resetSave };
