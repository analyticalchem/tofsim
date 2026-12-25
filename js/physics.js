// Ion flights through a reflectron time-of-flight mass spectrometer. Lengths in mm, times in microseconds, singly charged ions.
// x runs from the source to the mirror, 0 at the mirror's entrance; y is up. Every ion stays in the plane z = 0.
// Every field is even, so each part of a flight is a parabola or a straight line, and the times are exact.
// Left out: the lens effect of real grid wires, ions lost on the grids, gas, and ions pushing on each other.
const ACC = 1.602176634e-19 / 1.66053907e-27 * 1e-6;             // mm/us^2 for 1 V/mm and m/z 1
const RAD = Math.PI / 180;
export const DIM = {
  // Source: an even field from the repeller to a grid, tilted up. x, y: the middle of the repeller's back; the rest along its axis.
  source: { x: -40, y: -12.478, tilt: 3 * RAD, repeller: .34327, grid: 8.23848, r: 6.52 },
  start: { x: -39.6569, y: -12.4596 },                           // where every ion starts
  mirror: 98, mirrorR: 19,                                       // entrance grid at 0, back plate here
  detector: { x: -191.735, y: 15.7059, tilt: -3 * RAD, face: 1.3183, r: 12.52 }
};
export const SOURCE_V = 800, MIRROR_V = 1000, SLOW_EV = 1;
export const speed = (m, eV) => Math.sqrt(2 * eV * ACC / m);

/** Voltage at x along the flight, for the energy plot (the source's small tilt is left out). y matters only near the source: returning ions pass above it. */
export function potential(x, mirrorV, y = DIM.source.y) {
  const s = DIM.source, a = s.x + s.repeller, b = s.x + s.grid;
  return x >= 0 ? mirrorV * Math.min(x / DIM.mirror, 1) : Math.abs(y - s.y) < s.r && x < b && x > a - 3 ? SOURCE_V * Math.min(1, (b - x) / (b - a)) : 0;
}
/** The time to cover a distance d from speed v at constant acceleration a; undefined if it never gets there. */
const cover = (d, v, a) => { if (Math.abs(a) < 1e-9) return d / v; const q = v * v + 2 * a * d; return q < 0 ? undefined : (Math.sqrt(q) - v) / a; };

/**
 * Fly one ion of mass m that starts with eV of energy toward the grid. mirrorV: voltage on the mirror's back plate (0: off).
 * fate: 'detector', 'back' (through the mirror onto its back plate) or 'missed'. turn: how deep it went into the mirror.
 * at(t) gives [x, y] at any time; it stays where it landed.
 */
export function fly(m, eV, mirrorV = MIRROR_V) {
  const k = ACC / m, S = DIM.source, E = DIM.detector, c = Math.cos(S.tilt), s = Math.sin(S.tilt), legs = [];
  let tTurn, t = 0, x = DIM.start.x, y = DIM.start.y, vx = speed(m, eV) * c, vy = speed(m, eV) * s;
  const go = (dt, ax = 0, ay = 0) => { legs.push({ t, x, y, vx, vy, ax, ay }); x += vx * dt + ax * dt * dt / 2; y += vy * dt + ay * dt * dt / 2; vx += ax * dt; vy += ay * dt; t += dt; };
  const done = (fate, turn, tMirror) => ({ m, eV, fate, turn, tMirror, tTurn, edges: legs.map((l) => l.t), tEnd: t, end: [x, y], at(time) {
    const T = Math.min(Math.max(time, 0), t); let l = legs[0]; for (const g of legs) if (g.t <= T) l = g;
    const d = T - l.t; return [l.x + l.vx * d + l.ax * d * d / 2, l.y + l.vy * d + l.ay * d * d / 2];
  } });
  const a = k * SOURCE_V / (S.grid - S.repeller), u = (x - S.x) * c + (y - S.y) * s;
  go(cover(S.grid - u, Math.hypot(vx, vy), a), a * c, a * s);
  go(-x / vx); const tMirror = t, b = -k * mirrorV / DIM.mirror, through = cover(DIM.mirror, vx, b);
  if (through !== undefined) { go(through, b); return done('back', DIM.mirror, tMirror); }
  const turn = -vx * vx / (2 * b); tTurn = t - vx / b; go(-2 * vx / b, b);
  const p = Math.cos(E.tilt), q = Math.sin(E.tilt); go((E.face - (x - E.x) * p - (y - E.y) * q) / (vx * p + vy * q));
  return done(Math.abs(-(x - E.x) * q + (y - E.y) * p) <= E.r ? 'detector' : 'missed', turn, tMirror);
}
/** Landing times of a whole beam of one mass: n ions, their starting energies spread evenly from slow to slow + spread. */
export const beam = (m, spread, mirrorV, n = 400) => Array.from({ length: n }, (_, i) => fly(m, SLOW_EV + spread * i / (n - 1), mirrorV)).map(({ tEnd, fate }) => ({ t: tEnd, fate }));
