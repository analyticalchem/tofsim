// Checks the flights.  Run: node check-physics.mjs
import { fly, beam, speed, potential, DIM } from './js/physics.js';
let bad = 0; const ok = (what, pass) => { if (!pass) bad++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${what}`); };
// Reference flights from a separate ion-optics program: m/z, eV, landing time (us), turning point (mm)
for (const [m, eV, t, turn] of [[100, 1, 12.4991, 65.236], [100, 51, 12.4961, 69.308], [110, 1, 13.1092, 65.236], [110, 51, 13.106, 69.308]]) {
  const f = fly(m, eV); ok(`m/z ${m}, ${eV} eV: lands at ${f.tEnd.toFixed(5)} us (${t}), turns at ${f.turn.toFixed(3)} mm (${turn})`, f.fate === 'detector' && Math.abs(f.tEnd - t) < 6e-5 && Math.abs(f.turn - turn) < 2e-3);
}
for (const [m, eV, t] of [[100, 1, 5.60766], [100, 51, 5.40876], [110, 1, 5.88136], [110, 51, 5.67276]]) { const f = fly(m, eV, 0); ok(`linear, m/z ${m}, ${eV} eV: lands at ${f.tEnd.toFixed(5)} us (${t})`, f.fate === 'linear' && Math.abs(f.tEnd - t) < 2e-5); }
ok('both modes start halfway between the plate and the grid', [1200, 0].every((V) => Math.hypot(fly(100, 1, V).at(0)[0] - DIM.pusher.x, fly(100, 1, V).at(0)[1] - DIM.pusher.y) < 1e-9) && Math.abs(potential(DIM.pusher.x, 0) - 800) < 1e-9);
{ const a = fly(100, 1), b = fly(100, 1, 0); let off = 0; for (let t = 0; t < a.tMirror; t += .001) off = Math.max(off, Math.hypot(a.at(t)[0] - b.at(t)[0], a.at(t)[1] - b.at(t)[1])); ok('both modes leave at the same angle', off < 1e-9); }
// Energy is conserved along a flight, and the pieces join
const f = fly(100, 25), total = 25 + potential(f.at(0)[0], 1200); let worst = 0, jump = 0, was = f.at(0);
for (let t = .001; t < f.tEnd - .001; t += .001) { if (f.edges.some((e) => Math.abs(e - t) < 2e-3)) { was = f.at(t); continue; } const [x, y] = f.at(t), a = f.at(t - 1e-5), b = f.at(t + 1e-5), v = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2e-5, E = .5 * 100 * v * v / (speed(1, 1) ** 2 / 2); worst = Math.max(worst, Math.abs(E + potential(x, 1200, y) - total)); jump = Math.max(jump, Math.hypot(x - was[0], y - was[1])); was = [x, y]; }
ok(`total energy stays within ${worst.toFixed(1)} eV of ${total.toFixed(1)} (the plot ignores the source's tilt)`, worst < 3); ok(`no jumps: largest step ${jump.toFixed(3)} mm in 1 ns`, jump < .06);
ok('times grow with the square root of m/z', Math.abs(fly(400, 9).tEnd / fly(100, 9).tEnd - 2) < 1e-9);
ok('mass does not change the path', Math.abs(fly(50, 30).turn - fly(200, 30).turn) < 1e-9);
ok('linear: every ion reaches the linear detector', beam(100, 50, 0).every((b) => b.fate === 'linear'));
console.log('\nLanding times of a whole beam, 50 eV spread (us):   first     last   spread (ns)');
for (const V of [0, 700, 820, 840, 860, 900, 950, 975, 1000, 1025, 1050, 1100, 1200, 1300, 1400]) for (const m of [100, 110]) {
  const b = beam(m, 50, V), t = b.map((x) => x.t), n = (f) => b.filter((x) => x.fate === f).length;
  console.log(`  mirror ${String(V).padStart(4)} V  m/z ${m}   ${Math.min(...t).toFixed(4).padStart(9)} ${Math.max(...t).toFixed(4).padStart(9)} ${((Math.max(...t) - Math.min(...t)) * 1000).toFixed(1).padStart(8)}   detector ${n('detector')}, back ${n('back')}, missed ${n('missed')}${V ? '' : `, linear ${n('linear')}`}`);
}
console.log(bad ? `\n${bad} FAILED` : '\nAll checks passed'); process.exit(bad ? 1 : 0);
