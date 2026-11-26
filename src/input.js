/* Клавиатура, мышь, pointer lock */

import { G } from './state.js';

import { AU } from './audio.js';

import { onResize } from './gfx.js';

import { notify } from './hud.js';

import { onEscKey, openPause } from './ui.js';

import { doInteract } from './interact.js';

import { taxiToggle } from './jobs.js';

import { selectWeapon } from './player.js';

var INPUT = { keys: {}, mdx: 0, mdy: 0, lmb: false, rmb: false, wheel: 0, locked: false, lastCX: 0, lastCY: 0, hasClient: false };

function keyDown(code) { return !!INPUT.keys[code]; }

function initInput(canvas) {
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'Tab') e.preventDefault();
    if (!e.repeat) {
      if (e.code === 'Escape') { onEscKey(); }
      else if (e.code === 'KeyE') { if (G.mode === 'play') doInteract(); }
      else if (e.code === 'KeyT') { if (G.mode === 'play') taxiToggle(); }
      else if (e.code === 'KeyM') { AU.setMuted(!G.muted); notify(G.muted ? '🔊 Звук выключен' : '🔊 Звук включён'); }
      else if (e.code === 'KeyH') { if (G.mode === 'play' && G.inCar) { AU.horn(); } }
      else if (/^Digit[1-4]$/.test(e.code)) { selectWeapon(parseInt(e.code.slice(5)) - 1); }
    }
    INPUT.keys[e.code] = true;
  });
  document.addEventListener('keyup', (e) => { INPUT.keys[e.code] = false; });
  window.addEventListener('blur', () => { INPUT.keys = {}; INPUT.lmb = false; INPUT.rmb = false; });

  canvas.addEventListener('mousedown', (e) => {
    if (G.mode !== 'play') return;
    if (!INPUT.locked) { tryLock(canvas); }
    if (e.button === 0) INPUT.lmb = true;
    if (e.button === 2) INPUT.rmb = true;
  });
  document.addEventListener('mouseup', (e) => {
    if (e.button === 0) INPUT.lmb = false;
    if (e.button === 2) INPUT.rmb = false;
  });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('mousemove', (e) => {
    if (G.mode !== 'play' || G.modalOpen) return;
    if (INPUT.locked) { INPUT.mdx += e.movementX || 0; INPUT.mdy += e.movementY || 0; }
    else if (INPUT.hasClient && (INPUT.lmb || INPUT.rmb || keyDown('ShiftLeft'))) {
      INPUT.mdx += e.clientX - INPUT.lastCX; INPUT.mdy += e.clientY - INPUT.lastCY;
    }
    INPUT.lastCX = e.clientX; INPUT.lastCY = e.clientY; INPUT.hasClient = true;
  });
  document.addEventListener('wheel', (e) => { if (G.mode === 'play') { INPUT.wheel += Math.sign(e.deltaY); e.preventDefault(); } }, { passive: false });
  document.addEventListener('pointerlockchange', () => {
    INPUT.locked = (document.pointerLockElement === canvas);
    if (INPUT.locked) INPUT.everLocked = true;
    if (!INPUT.locked && INPUT.everLocked && G.mode === 'play' && !G.modalOpen) openPause();
  });
  window.addEventListener('resize', onResize);
}

function tryLock(canvas) {
  if (canvas.requestPointerLock) {
    try {
      const p = canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch (e) {}
  }
}

function consumeMouse() { const r = { dx: INPUT.mdx, dy: INPUT.mdy }; INPUT.mdx = 0; INPUT.mdy = 0; return r; }

export { INPUT, keyDown, initInput, tryLock, consumeMouse };
