// Ion flights through a reflectron time-of-flight mass spectrometer. Lengths in mm, times in microseconds, singly charged ions.
// x runs from the pusher to the mirror, 0 at the mirror's entrance; y is up. Every ion stays in the plane z = 0.
// Every field is even, so each part of a flight is a parabola or a straight line, and the times are exact.
// Left out: the lens effect of real grid wires, ions lost on the grids, gas, and ions pushing on each other.
const ACC = 1.602176634e-19 / 1.66053907e-27 * 1e-6;             // mm/us^2 for 1 V/mm and m/z 1
const RAD = Math.PI / 180;
export const DIM = {
  // Pusher: an even field between a plate and a grid. The ions start halfway between them, at x, y, and the pusher turns about that
  // point: up toward the mirror, or down to pass under it. half: from there to the plate and to the grid.
  pusher: { x: -96, y: -15.4124, half: 3.947605, r: 6.52, up: 3 * RAD, down: -9.2 * RAD },
  mirror: 98, mirrorR: 19,                                       // entrance grid at 0, back plate here
  // Detectors: x, y is a point behind the middle of the face; the face looks along tilt
  detector: { x: -131.449, y: 9.9, tilt: -3 * RAD, face: 1.3183, r: 12.52 },
  linear: { x: 119.3014, y: -50.2838, tilt: 170.8 * RAD, face: 1.3183, r: 12.52 }
};
export const PUSH_V = 1600, MIRROR_V = 1200, SLOW_EV = 1;
export const speed = (m, eV) => Math.sqrt(2 * eV * ACC / m);

/** Voltage at x along the flight, for the energy plot (the pusher's small tilt is left out). y matters only near the pusher: returning ions pass above it. */
export function potential(x, mirrorV, y = DIM.pusher.y) {
  const { x: X, y: Y, half: H, r } = DIM.pusher;
  return x >= 0 ? mirrorV * Math.min(x / DIM.mirror, 1) : Math.abs(y - Y) < r && Math.abs(x - X) < H ? PUSH_V * (X + H - x) / (2 * H) : 0;
}
/** The time to cover a distance d from speed v at constant acceleration a; undefined if it never gets there. */
const cover = (d, v, a) => { if (Math.abs(a) < 1e-9) return d / v; const q = v * v + 2 * a * d; return q < 0 ? undefined : (Math.sqrt(q) - v) / a; };

/**
 * Fly one ion of mass m that starts with eV of energy toward the grid. mirrorV: voltage on the mirror's back plate. 0 is the linear
 * mode: the pusher aims down, and the ions fly straight under the mirror to the linear detector.
 * fate: 'detector', 'linear', 'back' (through the mirror onto its back plate) or 'missed'. turn: how deep it went into the mirror.
 * at(t) gives [x, y] at any time; it stays where it landed.
 */
export function fly(m, eV, mirrorV = MIRROR_V) {
  const k = ACC / m, S = DIM.pusher, tilt = mirrorV ? S.up : S.down, c = Math.cos(tilt), s = Math.sin(tilt), legs = [];
  let tTurn, t = 0, x = S.x, y = S.y, vx = speed(m, eV) * c, vy = speed(m, eV) * s;
  const go = (dt, ax = 0, ay = 0) => { legs.push({ t, x, y, vx, vy, ax, ay }); x += vx * dt + ax * dt * dt / 2; y += vy * dt + ay * dt * dt / 2; vx += ax * dt; vy += ay * dt; t += dt; };
  const land = (E, fate, ...more) => {                           // straight on to a detector's face
    const p = Math.cos(E.tilt), q = Math.sin(E.tilt); go((E.face - (x - E.x) * p - (y - E.y) * q) / (vx * p + vy * q));
    return done(Math.abs(-(x - E.x) * q + (y - E.y) * p) <= E.r ? fate : 'missed', ...more);
  };
  const done = (fate, turn, tMirror) => ({ m, eV, fate, turn, tMirror, tTurn, edges: legs.map((l) => l.t), tEnd: t, end: [x, y], at(time) {
    const T = Math.min(Math.max(time, 0), t); let l = legs[0]; for (const g of legs) if (g.t <= T) l = g;
    const d = T - l.t; return [l.x + l.vx * d + l.ax * d * d / 2, l.y + l.vy * d + l.ay * d * d / 2];
  } });
  const a = k * PUSH_V / (2 * S.half); go(cover(S.half, Math.hypot(vx, vy), a), a * c, a * s);
  if (!mirrorV) return land(DIM.linear, 'linear', 0, -x / vx + t);
  go(-x / vx); const tMirror = t, b = -k * mirrorV / DIM.mirror, through = cover(DIM.mirror, vx, b);
  if (through !== undefined) { go(through, b); return done('back', DIM.mirror, tMirror); }
  const turn = -vx * vx / (2 * b); tTurn = t - vx / b; go(-2 * vx / b, b);
  return land(DIM.detector, 'detector', turn, tMirror);
}
/** Landing times of a whole beam of one mass: n ions, their starting energies spread evenly from slow to slow + spread. */
export const beam = (m, spread, mirrorV, n = 400) => Array.from({ length: n }, (_, i) => fly(m, SLOW_EV + spread * i / (n - 1), mirrorV)).map(({ tEnd, fate }) => ({ t: tEnd, fate }));
