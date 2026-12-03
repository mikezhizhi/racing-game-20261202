// Sunset Ridge Grand Prix — tuning constants: one clear job, every number the game plays by.
// World units are pixels; speeds are pixels per second. Display speed converts px/s to km/h.
export const WORLD = { width: 2600, height: 1700 };

export const RACE = {
  laps: 3,
  cars: 4,
  gates: 8,
  countdownSeconds: 3,
};

export const TRACK = {
  roadHalfWidth: 58,
  curbHalfWidth: 66,
  // Closed loop of control points; Catmull-Rom turns them into the racing line.
  control: [
    [520, 1420], [1020, 1440], [1520, 1400], [1980, 1260], [2260, 1020],
    [2320, 680], [2140, 420], [1720, 340], [1300, 430], [1010, 300],
    [660, 380], [400, 620], [340, 980], [430, 1260],
  ],
  sampleStep: 7,
};

export const CAR = {
  length: 36,
  width: 20,
  radius: 17,
  engine: 430,
  brake: 700,
  reverseTop: 170,
  drag: 0.22,
  grip: 8.5,
  driftGrip: 1.4,
  steerRate: 2.7,
  offTrackEngine: 0.45,
  offTrackTop: 250,
  kmhPerPxs: 0.38,
};

// The four drivers: the player plus three rivals with their own cars and skill.
export const DRIVERS = [
  { name: 'YOU', color: '#ff7a1a', dark: '#c24e00', top: 645, accel: 1.0, skill: 1.0, player: true },
  { name: 'MIKA', color: '#19c2b8', dark: '#0d7d78', top: 632, accel: 0.99, skill: 0.97 },
  { name: 'RAVI', color: '#8b5cf6', dark: '#5b34b8', top: 640, accel: 0.98, skill: 0.96 },
  { name: 'SOFIA', color: '#a3e635', dark: '#65a30d', top: 625, accel: 1.0, skill: 0.95 },
];

export const BEST_KEY = 'sunset-ridge-grand-prix-best-ms';
export const STEP = 1 / 60;
