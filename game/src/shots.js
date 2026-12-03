// The screenshot scenes behind ?shot=start|play|race|finish. Each one plays the real race
// forward from a fresh grid with the autopilot driving every car, so the frame is what a
// real race looks like and the same seed always gives the same frame.

import { STEP } from './config.js';
import { advanceRace, resetRace } from './race.js';
import { driveAi } from './ai.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const PLAY_LAP = 1;
const PLAY_PROGRESS = 0.2;
const RACE_MIN = 0.32;
const RACE_MAX = 0.42;
const LIMIT_SECONDS = 600;

/** Drive every car with the autopilot for one fixed step; `now` is the race clock in ms. */
function autopilotStep(race, random, dt, now) {
  const drives = race.cars.map((car) => driveAi(car, race, random));
  return advanceRace(race, drives, dt, now);
}

/** Skip the lights: the shot scenes start with the race already running. */
function startRunning(race) {
  race.phase = 'running';
  race.goTime = 0;
  race.countdown = 0;
  race.lapStart = race.cars.map(() => 0);
}

/**
 * Set `race` to the named scene and return the screen to draw over it and the best lap
 * to show. Unknown names stage the start scene.
 */
export function stageShot(name, race, random) {
  resetRace(race);
  if (name !== 'play' && name !== 'race' && name !== 'finish') {
    return { screen: SCREEN_TITLE, bestMs: null };
  }
  startRunning(race);
  let now = 0;
  const trackLength = race.track.length;
  for (let step = 0; step < LIMIT_SECONDS / STEP; step += 1) {
    now += STEP * 1000;
    autopilotStep(race, random, STEP, now);
    const player = race.cars[0];
    if (name === 'play' && player.lap >= PLAY_LAP && player.progress > trackLength * (PLAY_LAP + PLAY_PROGRESS)) {
      break;
    }
    if (name === 'race' && player.lap === 0 && player.progress > trackLength * RACE_MIN && player.progress < trackLength * RACE_MAX) {
      break;
    }
    if (name === 'finish' && race.phase === 'finished') break;
  }
  if (name === 'finish') return { screen: SCREEN_OVER, bestMs: race.bestLap };
  return { screen: SCREEN_PLAY, bestMs: race.bestLap };
}
