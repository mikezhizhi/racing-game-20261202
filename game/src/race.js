// The race itself: countdown, lap and gate bookkeeping, timing, positions and the
// chequered flag. A car's lap counts only when it crosses the gates in order, so cutting
// a corner cannot steal a lap; positions rank by total progress along the circuit.

import { CAR, DRIVERS, RACE } from './config.js';
import { buildTrack, nearestOnTrack, pointAtProgress } from './track.js';
import { collideCars, createCar, forwardSpeed, stepCar } from './car.js';
import { assignLines } from './ai.js';

/** Format milliseconds as M:SS.mmm. */
export function formatTime(ms) {
  if (ms === null || ms === undefined) return '--:--.---';
  const total = Math.max(0, Math.round(ms));
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/** A fresh race: the track, four cars on the grid, clock stopped at the lights. */
export function createRace(random) {
  const track = buildTrack();
  const cars = [];
  DRIVERS.forEach((driver, i) => {
    const row = Math.floor(i / 2);
    const side = i % 2 === 0 ? -1 : 1;
    // Grid slots follow the road backwards from the line, so every car sits on the
    // asphalt and points down the straight, even where the road curves into the line.
    const pose = pointAtProgress(track, -24 - row * 52);
    const sideX = -Math.sin(pose.angle);
    const sideY = Math.cos(pose.angle);
    const x = pose.x + sideX * side * 30;
    const y = pose.y + sideY * side * 30;
    const car = createCar(driver, x, y, pose.angle);
    car.trackIndex = nearestOnTrack(track, x, y, 0).index;
    car.progress = -24 - row * 52;
    cars.push(car);
  });
  assignLines(cars);
  return {
    track,
    cars,
    random,
    phase: 'countdown',
    countdown: RACE.countdownSeconds,
    elapsed: 0,
    lapTimes: cars.map(() => []),
    lapStart: cars.map(() => 0),
    bestLap: null,
    bestLapDriver: null,
    standings: cars.map((car) => car),
    playerFinished: false,
    resultsAt: 0,
    message: '',
    messageTime: 0,
    finalLapAnnounced: false,
    goTime: 0,
  };
}

/** Put every car back on the grid and the clock back at the lights. */
export function resetRace(race) {
  const fresh = createRace(race.random);
  Object.assign(race, fresh);
}

/** Rank cars by total progress; the leader is first. Progress is already cumulative. */
export function computeStandings(race) {
  race.standings = [...race.cars].sort((a, b) => b.progress - a.progress);
}

/**
 * Advance the race clock and every car's lap bookkeeping one fixed step. `now` is the
 * race clock in ms. Returns 'finished' when the player crosses the line for the last time.
 */
export function stepRace(race, dt, now) {
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    if (race.countdown <= 0) {
      race.phase = 'running';
      race.goTime = now;
      race.lapStart = race.cars.map(() => now);
    }
    return null;
  }
  if (race.phase !== 'running') return null;
  race.elapsed = now - race.goTime;
  const gateSpan = race.track.length / RACE.gates;
  for (let i = 0; i < race.cars.length; i += 1) {
    const car = race.cars[i];
    if (car.finished) continue;
    const prevProgress = car.progress;
    const near = nearestOnTrack(race.track, car.x, car.y, car.trackIndex);
    car.trackIndex = near.index;
    // Progress is cumulative across laps, but the nearest point's progress wraps at
    // the line: compare wrapped values, then fold the difference into (-L/2, L/2].
    const wrappedPrev = ((prevProgress % race.track.length) + race.track.length) % race.track.length;
    let delta = near.progress - wrappedPrev;
    if (delta < -race.track.length / 2) delta += race.track.length;
    if (delta > race.track.length / 2) delta -= race.track.length;
    // A car that went backwards along the line is going the wrong way.
    if (delta < -2) {
      car.wrongWayTime += dt;
      if (car.wrongWayTime > 1.2) car.wrongWay = true;
    } else if (delta > 0.5) {
      car.wrongWayTime = 0;
      car.wrongWay = false;
    }
    car.progress += delta;
    // Gates: crossing the next gate in order moves the gate pointer; crossing the
    // start gate with every gate visited closes the lap.
    const gateIndex = Math.floor(car.progress / gateSpan);
    if (gateIndex > car.gate) {
      car.gate = gateIndex;
      if (car.gate % RACE.gates === 0 && car.gate > 0) {
        car.lap += 1;
        const lapMs = now - race.lapStart[i];
        race.lapTimes[i].push(lapMs);
        race.lapStart[i] = now;
        if (race.bestLap === null || lapMs < race.bestLap) {
          race.bestLap = lapMs;
          race.bestLapDriver = car.driver.name;
        }
        if (car.lap === RACE.laps) {
          car.finished = true;
          car.finishTime = now - race.goTime;
        }
      }
    }
  }
  computeStandings(race);
  const player = race.cars[0];
  if (player.lap === RACE.laps - 1 && !race.finalLapAnnounced) {
    race.finalLapAnnounced = true;
    race.message = 'FINAL LAP';
    race.messageTime = 2.5;
  }
  if (race.messageTime > 0) race.messageTime -= dt;
  if (player.finished && !race.playerFinished) {
    race.playerFinished = true;
    race.phase = 'finished';
    race.resultsAt = now;
    return 'finished';
  }
  return null;
}

/** The player's current lap, 1-based and capped at the race length. */
export function playerLap(race) {
  return Math.min(race.cars[0].lap + 1, RACE.laps);
}

/**
 * Advance the whole world one fixed step: every car drives, cars bump each other, then
 * the race clock and lap bookkeeping run. `drives` holds one drive input per car, in
 * cars order. `now` is the race clock in ms. Returns 'finished' when the player finishes.
 */
export function advanceRace(race, drives, dt, now) {
  if (race.phase === 'countdown') {
    // The cars hold their grid slots and rev while the lights count down.
    stepRace(race, dt, now);
    return null;
  }
  if (race.phase !== 'running') return null;
  let anyBump = false;
  for (let i = 0; i < race.cars.length; i += 1) {
    stepCar(race.cars[i], drives[i], dt, race.track);
  }
  for (let i = 0; i < race.cars.length; i += 1) {
    for (let j = i + 1; j < race.cars.length; j += 1) {
      if (collideCars(race.cars[i], race.cars[j])) anyBump = true;
    }
  }
  const event = stepRace(race, dt, now);
  return anyBump ? 'bump' : event;
}

/** The player's speed in km/h for the readout. */
export function playerKmh(race) {
  return Math.round(Math.abs(forwardSpeed(race.cars[0])) * CAR.kmhPerPxs);
}

/** The player's position in the field, 1-based. */
export function playerPosition(race) {
  return race.standings.indexOf(race.cars[0]) + 1;
}
