/* Круглый радар с метками */

import { G, lerp, dist2d } from './state.js';

import { camYaw, playerPos } from './player.js';

import { MISSIONS } from './missions.js';

import { HUD } from './hud.js';

var radarZoom = 0.62;

function drawRadar(dt) {
  const c = HUD.radar, ctx = c.getContext('2d');
  const wpx = c.width, h = c.height, cx = wpx / 2, cy = h / 2;
  const pp = playerPos();
  const yaw = G.inCar ? G.inCar.yaw : camYaw;
  const wantZoom = G.inCar && Math.abs(G.inCar.speed) > 14 ? 0.42 : 0.62;
  radarZoom = lerp(radarZoom, wantZoom, 0.05);
  ctx.clearRect(0, 0, wpx, h);
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, cx - 1, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#0d1820'; ctx.fillRect(0, 0, wpx, h);
  const a = yaw + Math.PI;
  const cosA = Math.cos(a), sinA = Math.sin(a);
  const S = radarZoom;
  ctx.translate(cx, cy);
  ctx.rotate(a);
  ctx.scale(S, S);
  ctx.translate(-(480 + pp.x), -(480 + pp.z));
  ctx.drawImage(G.mapCanvas, 0, 0);
  ctx.restore();
  const toRadar = (wx, wz) => {
    const dx = wx - pp.x, dz = wz - pp.z;
    return [cx + (dx * cosA - dz * sinA) * S, cy + (dx * sinA + dz * cosA) * S];
  };
  const blip = (wx, wz, color, size, clampEdge) => {
    let [x, y] = toRadar(wx, wz);
    const dx = x - cx, dy = y - cy;
    const d = Math.hypot(dx, dy);
    const maxR = cx - 8;
    if (d > maxR) {
      if (!clampEdge) return;
      x = cx + dx / d * maxR; y = cy + dy / d * maxR;
      size = size * 0.8;
    }
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x, y, size, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  };
  // POI
  const poiColors = { gun: '#ff8c1a', food: '#7fe06a', hosp: '#ff5a5a', spray: '#6ad8e0', taxi: '#ffd23f', pizza: '#ff8ac2', chop: '#b0b8c4', police: '#4f8cff' };
  for (const k in G.pois) blip(G.pois[k].x, G.pois[k].z, poiColors[k] || '#fff', 4, true);
  // пакеты
  for (const pk of G.pickups) if (pk.kind === 'package' && !pk.taken) blip(pk.mesh.position.x, pk.mesh.position.z, '#2fae5f', 2.5, false);
  // копы
  for (const cop of G.cops) if (!cop.dead) blip(cop.mesh.position.x, cop.mesh.position.z, '#4f8cff', 3, false);
  for (const car of G.cars) if (car.ai === 'police' && !car.blown) blip(car.mesh.position.x, car.mesh.position.z, '#4f8cff', 4, false);
  // цели миссий/работ
  const ms = G.activeMission;
  if (ms && ms.blip) blip(ms.blip.x, ms.blip.z, ms.blip.color, 5, true);
  if (ms && ms.data.spawned) for (const e of ms.data.spawned) if (!e.dead) blip(e.mesh.position.x, e.mesh.position.z, '#ff5a3c', 3, false);
  if (G.job.taxi) blip(G.job.taxi.x, G.job.taxi.z, '#ffd23f', 5, true);
  if (G.job.courier) { const p = G.job.courier.pts[G.job.courier.idx]; if (p) blip(p.x, p.z, '#ff8ac2', 5, true); }
  if (G.job.chop && !G.inCar) blip(G.job.chop.car.mesh.position.x, G.job.chop.car.mesh.position.z, '#4f8cff', 5, true);
  if (!ms && !G.job.taxi && !G.job.courier && G.missionIdx < MISSIONS.length) blip(14, 22, '#ffd23f', 5, true);
  // игрок — стрелка
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#000';
  ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
  HUD.radarBox.className = G.stars > 0 ? 'wanted' : '';
}

export { drawRadar };
