// One racing car: arcade physics with a velocity vector, so a handbrake turn really slides.
// The car keeps a forward speed and a lateral slide; grip bleeds the slide away, slowly
// while drifting. Off the asphalt the engine is weak and the grass drags hard.

import { CAR, TRACK } from './config.js';
import { nearestOnTrack } from './track.js';

/** A car at a starting pose, with its driver's tuning. */
export function createCar(driver, x, y, angle) {
  return {
    driver,
    x, y, angle,
    vx: 0, vy: 0,
    steer: 0,
    drifting: false,
    offTrack: false,
    trackIndex: 0,
    progress: 0,
    lap: 0,
    gate: 0,
    finished: false,
    finishTime: 0,
    wrongWay: false,
    wrongWayTime: 0,
    bump: 0,
  };
}

/** Forward speed along the car's nose, in px/s. */
export function forwardSpeed(car) {
  return car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
}

/** Lateral slide speed, in px/s; large when the car is drifting. */
export function lateralSpeed(car) {
  return -car.vx * Math.sin(car.angle) + car.vy * Math.cos(car.angle);
}

/**
 * Advance one car one fixed step. `drive` is { throttle 0..1, brake 0..1, steer -1..1,
 * handbrake bool }. Returns true while the car is sliding sideways hard enough to smoke.
 */
export function stepCar(car, drive, dt, track) {
  const speed = forwardSpeed(car);
  const onTrack = nearestOnTrack(track, car.x, car.y, car.trackIndex);
  car.trackIndex = onTrack.index;
  car.offTrack = onTrack.dist > TRACK.roadHalfWidth;
  const top = car.driver.top * (car.offTrack ? CAR.offTrackTop / car.driver.top : 1);
  const engine = CAR.engine * car.driver.accel * (car.offTrack ? CAR.offTrackEngine : 1);

  // Steering bites most at middle speed and almost nothing standing still.
  const steerAuthority = Math.min(1, Math.abs(speed) / 140) * (1 - Math.min(0.45, Math.abs(speed) / 2400));
  car.steer = drive.steer;
  car.angle += drive.steer * CAR.steerRate * steerAuthority * dt * (speed < 0 ? -1 : 1);

  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  if (drive.throttle > 0 && speed < top) {
    car.vx += forwardX * engine * drive.throttle * dt;
    car.vy += forwardY * engine * drive.throttle * dt;
  }
  if (drive.brake > 0) {
    if (speed > 20) {
      car.vx -= forwardX * CAR.brake * drive.brake * dt;
      car.vy -= forwardY * CAR.brake * drive.brake * dt;
    } else if (speed > -CAR.reverseTop) {
      car.vx -= forwardX * engine * 0.6 * drive.brake * dt;
      car.vy -= forwardY * engine * 0.6 * drive.brake * dt;
    }
  }

  // Grip: the sideways slide decays fast on asphalt, slowly with the handbrake down.
  const grip = drive.handbrake ? CAR.driftGrip : CAR.grip;
  const slide = lateralSpeed(car);
  const decay = Math.exp(-grip * dt);
  const kept = slide * decay;
  const fwd = forwardSpeed(car);
  car.vx = forwardX * fwd - forwardY * kept;
  car.vy = forwardY * fwd + forwardX * kept;

  // Drag and the grass's extra pull.
  const drag = Math.exp(-(CAR.drag + (car.offTrack ? 1.1 : 0)) * dt);
  car.vx *= drag;
  car.vy *= drag;

  car.x += car.vx * dt;
  car.y += car.vy * dt;
  if (car.bump > 0) car.bump -= dt;

  car.drifting = drive.handbrake && Math.abs(lateralSpeed(car)) > 110 && Math.abs(forwardSpeed(car)) > 180;
  return car.drifting;
}

/** Push two overlapping cars apart and trade a little speed, like a racing bump. */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = CAR.radius * 2 - 4;
  if (dist === 0 || dist >= min) return false;
  const nx = dx / dist;
  const ny = dy / dist;
  const push = (min - dist) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const impulse = -rel * 0.55;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
    a.bump = 0.35;
    b.bump = 0.35;
    return true;
  }
  return false;
}
