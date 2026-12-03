// Drawing only: the race state and the current screen in, pixels out. The camera follows
// the player's car and opens up with speed; the title shot frames the whole circuit. The
// HUD — lap, time, speed, positions, minimap — is painted in the same canvas, so a
// screenshot always shows the race as the player sees it.

import { CAR, RACE, TRACK, WORLD } from './config.js';
import { formatTime, playerKmh, playerLap, playerPosition } from './race.js';
import { nearestOnTrack } from './track.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const SUNSET = { grass: '#5d7a3a', grassDark: '#527033', asphalt: '#33373f', asphaltLight: '#3b4048', edge: '#e8e6df', curbRed: '#c9402e', curbWhite: '#f2f0e8' };

/** A rounded rectangle path, for car bodies and panels. */
function roundRect(context, x, y, width, height, radius) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

export function createRenderer(canvas, track, seedRandom) {
  const context = canvas.getContext('2d');
  const camera = { x: WORLD.width / 2, y: WORLD.height / 2, zoom: 0.5 };
  const skids = [];
  const dust = [];
  const decorations = buildDecorations(seedRandom);

  /** Trees, tyre stacks, grandstands and grass patches, placed away from the asphalt. */
  function buildDecorations(random) {
    const trees = [];
    const stacks = [];
    const patches = [];
    for (let i = 0; i < 90; i += 1) {
      const x = 60 + random() * (WORLD.width - 120);
      const y = 60 + random() * (WORLD.height - 120);
      if (nearestOnTrack(track, x, y, 0).dist < 150) continue;
      trees.push({ x, y, r: 14 + random() * 16 });
    }
    for (let i = 0; i < 26; i += 1) {
      const x = 60 + random() * (WORLD.width - 120);
      const y = 60 + random() * (WORLD.height - 120);
      const near = nearestOnTrack(track, x, y, 0);
      if (near.dist < 95 || near.dist > 190) continue;
      stacks.push({ x, y, r: 9 + random() * 4 });
    }
    for (let i = 0; i < 160; i += 1) {
      patches.push({ x: random() * WORLD.width, y: random() * WORLD.height, r: 20 + random() * 60 });
    }
    return { trees, stacks, patches };
  }

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align = 'left', weight = 600) {
    const key = `${weight}:${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function strokeTrackPath(track) {
    context.beginPath();
    context.moveTo(track.points[0][0], track.points[0][1]);
    for (let i = 1; i < track.points.length; i += 1) context.lineTo(track.points[i][0], track.points[i][1]);
    context.closePath();
  }

  function drawWorld(race) {
    const track = race.track;
    // Grass, with soft darker patches for texture.
    context.fillStyle = SUNSET.grass;
    context.fillRect(camera.viewX - 40, camera.viewY - 40, camera.viewW + 80, camera.viewH + 80);
    context.fillStyle = SUNSET.grassDark;
    for (const patch of decorations.patches) {
      if (patch.x < camera.viewX - 80 || patch.x > camera.viewX + camera.viewW + 80) continue;
      if (patch.y < camera.viewY - 80 || patch.y > camera.viewY + camera.viewH + 80) continue;
      context.globalAlpha = 0.35;
      context.beginPath();
      context.arc(patch.x, patch.y, patch.r, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    // Curb ring: white under red dashes, so the edge reads red/white all round.
    context.lineJoin = 'round';
    context.lineCap = 'round';
    strokeTrackPath(track);
    context.lineWidth = TRACK.curbHalfWidth * 2;
    context.strokeStyle = SUNSET.curbWhite;
    context.stroke();
    strokeTrackPath(track);
    context.setLineDash([34, 34]);
    context.strokeStyle = SUNSET.curbRed;
    context.stroke();
    context.setLineDash([]);
    // Asphalt with pale edge lines.
    strokeTrackPath(track);
    context.lineWidth = TRACK.roadHalfWidth * 2;
    context.strokeStyle = SUNSET.edge;
    context.stroke();
    strokeTrackPath(track);
    context.lineWidth = TRACK.roadHalfWidth * 2 - 10;
    context.strokeStyle = SUNSET.asphalt;
    context.stroke();
    // Start/finish chequers across the road at the start pose.
    const start = track.start;
    context.save();
    context.translate(start.x, start.y);
    context.rotate(start.angle);
    const square = 14.5;
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        context.fillStyle = (row + col) % 2 === 0 ? '#111111' : '#f5f5f5';
        context.fillRect(-TRACK.roadHalfWidth + col * square, -square + row * square, square, square);
      }
    }
    context.restore();
    // Trees, tyre stacks and the grandstand by the start straight.
    for (const tree of decorations.trees) {
      context.fillStyle = '#3c5a24';
      context.beginPath();
      context.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#4d7031';
      context.beginPath();
      context.arc(tree.x - tree.r * 0.2, tree.y - tree.r * 0.2, tree.r * 0.65, 0, Math.PI * 2);
      context.fill();
    }
    for (const stack of decorations.stacks) {
      context.fillStyle = '#22252b';
      context.beginPath();
      context.arc(stack.x, stack.y, stack.r, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#3a3e46';
      context.beginPath();
      context.arc(stack.x, stack.y, stack.r * 0.55, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = '#7a5c38';
    context.fillRect(560, 1560, 420, 46);
    context.fillStyle = '#e8b64c';
    for (let i = 0; i < 24; i += 1) {
      context.fillRect(572 + i * 17, 1568, 9, 9);
    }
    context.fillStyle = '#5b4630';
    context.fillRect(560, 1606, 420, 8);
    // Skid marks, fading.
    for (const mark of skids) {
      context.globalAlpha = Math.max(0, mark.life) * 0.55;
      context.strokeStyle = '#1c1e22';
      context.lineWidth = 5;
      context.beginPath();
      context.moveTo(mark.x1, mark.y1);
      context.lineTo(mark.x2, mark.y2);
      context.stroke();
    }
    context.globalAlpha = 1;
    for (const puff of dust) {
      context.globalAlpha = Math.max(0, puff.life) * 0.5;
      context.fillStyle = '#cbb98a';
      context.beginPath();
      context.arc(puff.x, puff.y, puff.r, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawCar(car) {
    const length = CAR.length;
    const width = CAR.width;
    context.save();
    context.translate(car.x, car.y);
    context.rotate(car.angle);
    context.fillStyle = 'rgba(0,0,0,0.3)';
    context.beginPath();
    context.ellipse(2, 3, length / 2 + 2, width / 2 + 2, 0, 0, Math.PI * 2);
    context.fill();
    // Wheels: the fronts turn with the steering.
    context.fillStyle = '#14161a';
    const wheelAngle = car.steer * 0.35;
    for (const [wx, wy, front] of [[12, -width / 2], [12, width / 2], [-12, -width / 2], [-12, width / 2]]) {
      context.save();
      context.translate(wx, wy);
      if (front) context.rotate(wheelAngle);
      context.fillRect(-6, -3, 12, 6);
      context.restore();
    }
    // Body: the driver's colour, a darker nose stripe and a cabin.
    context.fillStyle = car.bump > 0 ? '#ffffff' : car.driver.color;
    roundRect(context, -length / 2, -width / 2, length, width, 6);
    context.fill();
    context.fillStyle = car.driver.dark;
    context.fillRect(2, -width / 2 + 2, length / 2 - 4, width - 4);
    context.fillStyle = '#1d2733';
    roundRect(context, -4, -width / 2 + 4, 14, width - 8, 3);
    context.fill();
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(-length / 2 + 7, 0, 5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#14161a';
    context.font = `700 9px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(car.driver.name === 'YOU' ? '7' : car.driver.name[0], -length / 2 + 7, 0.5);
    context.restore();
    // Name tag above the car.
    context.font = `700 13px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    context.fillStyle = car.driver.player ? '#ffffff' : 'rgba(255,255,255,0.85)';
    context.fillText(car.driver.name, car.x, car.y - 24);
  }

  function drawMinimap(race, x, y, width, height) {
    const track = race.track;
    context.fillStyle = 'rgba(12,14,18,0.72)';
    roundRect(context, x, y, width, height, 10);
    context.fill();
    const minX = 300;
    const minY = 260;
    const scale = Math.min(width / 2080, height / 1240);
    const ox = x + (width - 1980 * scale) / 2;
    const oy = y + (height - 1180 * scale) / 2;
    context.strokeStyle = '#e8e6df';
    context.lineWidth = 5;
    context.lineJoin = 'round';
    context.beginPath();
    track.points.forEach((point, i) => {
      const px = ox + (point[0] - minX) * scale;
      const py = oy + (point[1] - minY) * scale;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    });
    context.closePath();
    context.stroke();
    for (const car of race.cars) {
      context.fillStyle = car.driver.color;
      context.beginPath();
      context.arc(ox + (car.x - minX) * scale, oy + (car.y - minY) * scale, car.driver.player ? 6 : 4.5, 0, Math.PI * 2);
      context.fill();
      if (car.driver.player) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 2;
        context.stroke();
      }
    }
  }

  function drawHud(race, bestMs) {
    const w = canvas.width;
    const h = canvas.height;
    const player = race.cars[0];
    const lapTimes = race.lapTimes[0];
    const lastLap = lapTimes.length > 0 ? lapTimes[lapTimes.length - 1] : null;
    // Lap and times, top left.
    context.fillStyle = 'rgba(12,14,18,0.72)';
    roundRect(context, 16, 14, 250, 108, 12);
    context.fill();
    text(`LAP ${playerLap(race)}/${RACE.laps}`, 32, 52, 34, '#ffffff', 'left', 800);
    text(`TIME ${formatTime(race.elapsed)}`, 32, 84, 19, '#e8e6df');
    text(`LAST ${formatTime(lastLap)}   BEST ${formatTime(bestMs)}`, 32, 108, 15, '#b9bec7');
    // Position tower, top right.
    context.fillStyle = 'rgba(12,14,18,0.72)';
    roundRect(context, w - 216, 14, 200, 140, 12);
    context.fill();
    text(`P${playerPosition(race)} / ${RACE.cars}`, w - 32, 52, 34, '#ffffff', 'right', 800);
    race.standings.forEach((car, i) => {
      // Gap in seconds at racing speed: progress is already cumulative across laps.
      const gap = i === 0 ? 'LEADER' : `+${((race.standings[0].progress - car.progress) / 450).toFixed(1)}s`;
      text(`${i + 1}. ${car.driver.name}`, w - 196, 82 + i * 20, 15, car.driver.player ? '#ffb066' : '#e8e6df');
      text(gap, w - 32, 82 + i * 20, 15, '#b9bec7', 'right');
    });
    // Speed, bottom left.
    context.font = `800 64px ${FONT}`;
    const speedText = String(playerKmh(race));
    text(speedText, 32, h - 36, 64, '#ffffff', 'left', 800);
    text('km/h', 32 + context.measureText(speedText).width + 12, h - 36, 20, '#e8e6df');
    const speedFrac = Math.min(1, Math.abs(playerKmh(race)) / 250);
    context.fillStyle = 'rgba(255,255,255,0.25)';
    roundRect(context, 32, h - 24, 220, 8, 4);
    context.fill();
    context.fillStyle = player.drifting ? '#ffb020' : '#ff7a1a';
    roundRect(context, 32, h - 24, 220 * speedFrac, 8, 4);
    context.fill();
    // Minimap, bottom right.
    drawMinimap(race, w - 236, h - 164, 220, 148);
    // Controls hint, bottom centre.
    text('W A S D drive · SPACE drift · P pause · R restart · M mute', w / 2, h - 14, 14, 'rgba(255,255,255,0.65)', 'center');
    // Centre messages.
    if (race.phase === 'running' && player.wrongWay) {
      text('WRONG WAY', w / 2, 150, 40, '#ff5340', 'center', 800);
    } else if (race.messageTime > 0) {
      text(race.message, w / 2, 150, 40, '#ffd23e', 'center', 800);
    }
    if (race.phase === 'countdown') {
      const lit = RACE.countdownSeconds - Math.floor(race.countdown);
      for (let i = 0; i < RACE.countdownSeconds; i += 1) {
        context.fillStyle = i < lit ? '#ff3b30' : 'rgba(255,255,255,0.25)';
        context.beginPath();
        context.arc(w / 2 - 60 + i * 60, 190, 24, 0, Math.PI * 2);
        context.fill();
      }
      text('GET READY', w / 2, 250, 26, '#ffffff', 'center', 800);
    }
  }

  function drawTitle(race, bestMs) {
    const w = canvas.width;
    const h = canvas.height;
    const gradient = context.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, 'rgba(20,12,20,0.55)');
    gradient.addColorStop(0.55, 'rgba(20,12,20,0.15)');
    gradient.addColorStop(1, 'rgba(20,12,20,0.6)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, w, h);
    text('SUNSET RIDGE', w / 2, 128, 64, '#ffffff', 'center', 800);
    text('G R A N D   P R I X', w / 2, 168, 26, '#ffb066', 'center', 700);
    text('3 laps · 4 drivers · one sunset circuit — brake early, drift the hairpin, own the line', w / 2, 208, 18, '#f2ede4', 'center');
    text('↑ W accelerate · ↓ S brake · ← → steer · SPACE handbrake drift', w / 2, h - 96, 17, '#f2ede4', 'center');
    text('Press SPACE or click to start', w / 2, h - 58, 20, '#ffd23e', 'center', 700);
    if (bestMs !== null) text(`Best lap ${formatTime(bestMs)}`, w / 2, h - 30, 16, '#e8e6df', 'center');
  }

  function drawPanel(title, lines, prompt) {
    const w = canvas.width;
    const h = canvas.height;
    const width = 620;
    const height = 150 + lines.length * 36;
    const x = (w - width) / 2;
    const y = (h - height) / 2;
    context.fillStyle = 'rgba(12,14,18,0.88)';
    roundRect(context, x, y, width, height, 16);
    context.fill();
    context.strokeStyle = '#ff7a1a';
    context.lineWidth = 3;
    roundRect(context, x, y, width, height, 16);
    context.stroke();
    text(title, w / 2, y + 62, 40, '#ffffff', 'center', 800);
    lines.forEach((line, i) => text(line, w / 2, y + 108 + i * 36, 19, '#e8e6df', 'center'));
    text(prompt, w / 2, y + height - 28, 18, '#ffd23e', 'center', 700);
  }

  /** Record drift smoke and grass dust from this frame's car states. */
  function recordEffects(race) {
    for (const car of race.cars) {
      const speed = Math.hypot(car.vx, car.vy);
      if (car.drifting) {
        const backX = car.x - Math.cos(car.angle) * 14;
        const backY = car.y - Math.sin(car.angle) * 14;
        const sideX = -Math.sin(car.angle);
        const sideY = Math.cos(car.angle);
        skids.push({ x1: backX + sideX * 9, y1: backY + sideY * 9, x2: backX + sideX * 9 - car.vx * 0.02, y2: backY + sideY * 9 - car.vy * 0.02, life: 1 });
        skids.push({ x1: backX - sideX * 9, y1: backY - sideY * 9, x2: backX - sideX * 9 - car.vx * 0.02, y2: backY - sideY * 9 - car.vy * 0.02, life: 1 });
        if (skids.length > 500) skids.splice(0, skids.length - 500);
      }
      if (car.offTrack && speed > 150) {
        dust.push({ x: car.x - Math.cos(car.angle) * 12, y: car.y - Math.sin(car.angle) * 12, r: 5 + Math.random() * 7, life: 1 });
        if (dust.length > 120) dust.splice(0, dust.length - 120);
      }
    }
    for (const mark of skids) mark.life -= 0.004;
    for (const puff of dust) puff.life -= 0.03;
    while (skids.length > 0 && skids[0].life <= 0) skids.shift();
    while (dust.length > 0 && dust[0].life <= 0) dust.shift();
  }

  /** Paint one frame: world through the camera, then the HUD or a panel for the screen. */
  function draw(race, screen, bestMs, snap = false) {
    resize();
    const w = canvas.width;
    const h = canvas.height;
    const player = race.cars[0];
    let targetX;
    let targetY;
    let targetZoom;
    if (screen === SCREEN_TITLE) {
      targetX = WORLD.width / 2;
      targetY = WORLD.height / 2;
      targetZoom = Math.min(w / 2800, h / 1900);
    } else {
      const speed = Math.hypot(player.vx, player.vy);
      targetX = player.x + player.vx * 0.28;
      targetY = player.y + player.vy * 0.28;
      const base = Math.min(w / 1150, h / 720);
      targetZoom = base * (1.12 - Math.min(0.3, speed / 2400));
    }
    if (snap) {
      camera.x = targetX;
      camera.y = targetY;
      camera.zoom = targetZoom;
    } else {
      camera.x += (targetX - camera.x) * 0.1;
      camera.y += (targetY - camera.y) * 0.1;
      camera.zoom += (targetZoom - camera.zoom) * 0.08;
    }
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) recordEffects(race);
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#2b1d16';
    context.fillRect(0, 0, w, h);
    camera.viewW = w / camera.zoom;
    camera.viewH = h / camera.zoom;
    camera.viewX = camera.x - camera.viewW / 2;
    camera.viewY = camera.y - camera.viewH / 2;
    context.setTransform(camera.zoom, 0, 0, camera.zoom, w / 2 - camera.x * camera.zoom, h / 2 - camera.y * camera.zoom);
    drawWorld(race);
    const ordered = [...race.cars].sort((a, b) => (a.lap * race.track.length + a.progress) - (b.lap * race.track.length + b.progress));
    for (const car of ordered) drawCar(car);
    context.setTransform(1, 0, 0, 1, 0, 0);
    if (screen === SCREEN_TITLE) {
      drawTitle(race, bestMs);
      return;
    }
    drawHud(race, bestMs);
    if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The lights are waiting for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const lines = race.standings.map((car, i) => {
        const player = race.cars[0];
        const total = car.finished ? formatTime(car.finishTime) : `+${((player.progress - car.progress) / 450).toFixed(1)}s`;
        const best = race.lapTimes[race.cars.indexOf(car)].length > 0
          ? formatTime(Math.min(...race.lapTimes[race.cars.indexOf(car)]))
          : '--:--.---';
        return `${i + 1}.  ${car.driver.name}    ${total}    best ${best}`;
      });
      const playerPlace = race.standings.indexOf(player) + 1;
      drawPanel(playerPlace === 1 ? 'YOU WIN THE SUNSET RIDGE' : 'RACE COMPLETE', lines, 'Press R to race again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
