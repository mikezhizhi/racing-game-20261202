// Boot and the one loop: input is read every frame, the race advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and results.
//
// ?seed=N fixes the track dressing and the rivals' jitter. ?shot=start|play|race|finish
// (with &seed=N) stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { advanceRace, createRace, playerKmh, resetRace } from './race.js';
import { driveAi } from './ai.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const random = createRandom(seed);
const race = createRace(random);
const renderer = createRenderer(canvas, race.track, createRandom(seed + 7));
const audio = createAudio();

// A handle for the play-test driver: the live race state, read-only from the page.
window.__race = race;

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, race, random);
  let painted = 0;
  function paint() {
    renderer.draw(race, scene.screen, scene.bestMs, true);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  window.__screen = () => screen;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let raceNow = 0;
  let lastCountdown = -1;
  let lastLapCount = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    audio.unlock();
    resetRace(race);
    raceNow = 0;
    accumulator = 0;
    lastCountdown = -1;
    lastLapCount = 0;
    screen = SCREEN_PLAY;
    announce('Sunset Ridge Grand Prix. Three laps. Good luck.');
  }

  function finishRace() {
    screen = SCREEN_OVER;
    if (race.bestLap !== null && (best === 0 || race.bestLap < best)) {
      best = race.bestLap;
      saveBest(best);
    }
    announce(`Race complete. Best lap ${race.bestLap === null ? 'none' : `${Math.round(race.bestLap)} milliseconds`}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_OVER || screen === SCREEN_PAUSED)) {
      startRace();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startRace();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Racing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) return;
    if (race.phase === 'countdown') {
      const whole = Math.ceil(race.countdown);
      if (whole !== lastCountdown && whole > 0) {
        lastCountdown = whole;
        audio.beep(660);
      }
    }
    const wasRunning = race.phase === 'running';
    // ?autopilot=1 is the demo mode: the autopilot drives the player's car too, so the
    // game can be watched (and play-tested) without touching the keyboard.
    const playerDrive = params.get('autopilot') ? driveAi(race.cars[0], race, random) : input.drive();
    const drives = race.cars.map((car, i) => (i === 0 ? playerDrive : driveAi(car, race, random)));
    raceNow += STEP * 1000;
    const event = advanceRace(race, drives, STEP, raceNow);
    if (race.phase === 'running' && !wasRunning) audio.go();
    if (event === 'bump') audio.bump();
    const laps = race.lapTimes[0].length;
    if (laps > lastLapCount) {
      lastLapCount = laps;
      audio.fanfare();
      announce(`Lap ${laps + 1} of 3.`);
    }
    if (event === 'finished') finishRace();
    // Engine and skid sounds follow the player's car.
    const player = race.cars[0];
    const rpm = Math.min(1, Math.abs(playerKmh(race)) / 250);
    audio.engine(rpm, screen === SCREEN_PLAY && race.phase !== 'finished');
    audio.skid(player.drifting ? 1 : player.offTrack && Math.hypot(player.vx, player.vy) > 150 ? 0.5 : 0);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(race, screen, best);
  }

  // Leaving the tab pauses a running race rather than letting rivals drive off unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Sunset Ridge Grand Prix. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
