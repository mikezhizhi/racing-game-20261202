// The rival drivers: each one chases a point ahead on the racing line, brakes for the
// bend it can see coming, and holds its own line through the pack. A touch of rubber
// banding keeps the field close for a whole race: a rival far ahead eases off, one far
// behind finds a little extra.

// The same driver steers the player's car in screenshot scenes (the autopilot).
import { bendAhead, pointAtProgress } from './track.js';
import { forwardSpeed } from './car.js';

/** Drive input for one car: { throttle, brake, steer, handbrake }. */
export function driveAi(car, race, random) {
  const track = race.track;
  const speed = forwardSpeed(car);
  const absSpeed = Math.abs(speed);
  // Look closer ahead than the car's speed would suggest: a short lookahead tracks the
  // racing line tightly through the hairpin instead of cutting across the grass.
  const lookAhead = 90 + absSpeed * 0.35;
  const lateral = car.driver.lineOffset ?? 0;
  const target = pointAtProgress(track, car.progress + lookAhead);
  const sideX = -Math.sin(target.angle);
  const sideY = Math.cos(target.angle);
  const tx = target.x + sideX * lateral;
  const ty = target.y + sideY * lateral;
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 3.2));

  // Brake early for a bend: the sharper the bend ahead, the lower the corner speed.
  const bend = Math.abs(bendAhead(track, car.progress, lookAhead));
  const cornerSpeed = 620 - Math.min(400, bend * 700);
  let throttle = 1;
  let brake = 0;
  if (absSpeed > cornerSpeed && bend > 0.08) {
    throttle = 0;
    brake = 1;
  }
  // Rubber banding against the player: close racing, never a runaway.
  const player = race.cars[0];
  if (car !== player) {
    const gap = player.progress - car.progress;
    if (gap < -700) throttle = Math.min(throttle, 0.82);
    else if (gap > 700) throttle = 1;
  }
  // A little human wobble so no two rivals drive the identical line.
  const wobble = (random() - 0.5) * 0.06;
  return { throttle, brake, steer: Math.max(-1, Math.min(1, steer + wobble)), handbrake: false };
}

/** Give each rival a fixed line offset so the field spreads across the road. */
export function assignLines(cars) {
  const offsets = [-26, 22, -8, 26];
  cars.forEach((car, i) => {
    car.driver = { ...car.driver, lineOffset: offsets[i % offsets.length] };
  });
}
