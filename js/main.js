import * as THREE from 'three';
import { fly, beam, MIRROR_V, SLOW_EV } from './physics.js';
import { makeScene } from './scene.js';
import { makePost } from './post.js';
import { drawSpectrum, drawHill } from './charts.js';
import { makeResolution } from './resolution.js';

const $ = (id) => document.getElementById(id), q = new URLSearchParams(location.search), pos = $('pos'), play = $('play');
const RATE = 1;                                                  // microseconds of flight per second at 1x
const CSS = ['#6fb0ff', '#ff8a4a'], GLOW = [[.25, .60, 1.6], [1.7, .42, .14]].map((c) => new THREE.Vector3(...c));
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
const post = makePost(renderer), stage = makeScene(GLOW, $('names'));

async function studioTexture() {
  const b = new Uint8Array(await (await fetch('assets/studio-512.rgbe')).arrayBuffer()), W = 512, H = 256, half = new Uint16Array(W * H * 4);
  for (let i = 0; i < W * H; i++) { const s = Math.pow(2, b[i * 4 + 3] - 128) / 255; for (let c = 0; c < 3; c++) half[i * 4 + c] = THREE.DataUtils.toHalfFloat(Math.min(b[i * 4 + c] * s, 60)); half[i * 4 + 3] = 15360; }
  const t = new THREE.DataTexture(half, W, H, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

// ── The instrument's settings and the four flights: a slow and a fast ion of each mass ──
const NORMAL = { on: true, volts: MIRROR_V, spread: 50, masses: [100, 110] }, set = { ...NORMAL, show: [true, true] };      // show: which masses to draw; the examples leave it alone
const state = { t: 0, end: 1, playing: false, speed: 1, riding: false };
let flights = [], shown = [], beams = [], dirty = true, timer = 0;
const mirrorV = () => set.on ? set.volts : 0, setRange = (el, v) => { el.value = v; el.style.setProperty('--f', (el.value - el.min) / (el.max - el.min)); };
const ns = (us) => { const v = us * 1000; return v < 10 ? v.toFixed(1) : String(Math.round(v)); };
/** What the whole beam does, in words. Ions that land on the back plate count only when it is the detector. */
function describe() {
  const all = set.masses.map((m) => beam(m, set.spread, mirrorV())), want = set.on ? 'detector' : 'linear'; beams = all.map((b, k) => set.show[k] ? b.filter((i) => i.fate === want).map((i) => i.t) : []);
  const lost = all.map((b, i) => Math.round(100 * (b.filter((k) => k.fate !== want).length / b.length))), full = beams.every((b) => b.length), text = [];
  set.masses.forEach((m, i) => set.show[i] && text.push(beams[i].length ? `m/z ${m} arrives over ${ns(Math.max(...beams[i]) - Math.min(...beams[i]))} ns.` : `No m/z ${m} arrives.`));
  if (!set.show.some(Boolean)) text.push('Both masses are turned off.');
  else if (set.on && lost.some(Boolean)) text.push(`${lost[0]}% of the ions go through the mirror and hit its back plate.`);
  else if (full && set.masses[0] !== set.masses[1]) { const [a, b] = set.masses[0] < set.masses[1] ? beams : [beams[1], beams[0]], gap = Math.min(...b) - Math.max(...a); text.push(gap > 0 ? `There is a ${ns(gap)} ns gap between them.` : 'The two masses overlap.'); }
  $('whole').textContent = text.join(' '); dirty = true;
}
function apply(change = {}) {
  Object.assign(set, change); const V = mirrorV();
  document.querySelector(`[name=mode][value=${set.on ? 'on' : 'off'}]`).checked = true;
  setRange($('volts'), set.volts); $('volts').disabled = !set.on; $('voltsOut').textContent = set.on ? `${set.volts} V` : 'Not used'; $('past').hidden = !set.on;
  setRange($('spread'), set.spread); $('spreadOut').textContent = `${set.spread} eV`; set.masses.forEach((m, i) => { setRange($('m' + i), m); $('m' + i + 'Out').textContent = m; });
  flights = set.masses.flatMap((m) => [SLOW_EV, SLOW_EV + set.spread].map((eV) => fly(m, eV, V)));
  const every = set.show.every((s) => !s); shown = flights.filter((f, i) => every || set.show[i >> 1]);       // with both off, the clock and the ride's camera follow all four
  set.masses.forEach((m, i) => { $('ion' + i).textContent = `m/z ${m}`; }); flights.forEach((f, i) => { $('eV' + i).textContent = `${f.eV} eV`; $('at' + i).textContent = `${f.fate === 'back' && set.on ? 'Hits back plate, ' : f.fate === 'missed' ? 'Misses, ' : ''}${f.tEnd.toFixed(4)} µs`; });
  const light = shown.length > 2 && shown[2].m < shown[0].m ? 2 : 0; stage.setPaths([shown[light], shown[light + 1]]); stage.setShown(set.show);
  stage.setLinear(!set.on); stage.setNames(shown.some((f) => f.fate === 'back'));
  const f = state.end ? state.t / state.end : 0; state.end = Math.max(...shown.map((g) => g.tEnd)) + .5; pos.max = state.end; state.t = Math.min(change.show ? state.t : f * state.end, state.end);
  clearTimeout(timer); timer = setTimeout(describe, 60); fitAll();
}
const EXAMPLES = { focus: {}, off: { on: false }, high: { volts: 1400 }, low: { volts: 825 }, close: { masses: [100, 101] }, closeOff: { masses: [100, 101], on: false } };

// ── Views and size ──
let scale = +(q.get('scale') || 1); const adapt = makeResolution(scale);
function fitAll() { if (!state.riding) stage.fit(innerWidth, innerHeight, ['results', 'charts', 'settings', 'bar'].map((id) => $(id).getBoundingClientRect())); dirty = true; }
function resize() { const r = Math.min(devicePixelRatio || 1, 2) * scale, w = Math.round(innerWidth * r), h = Math.round(innerHeight * r); renderer.setPixelRatio(1); renderer.setSize(w, h, false); post.resize(w, h); fitAll(); }
const LABEL = { cut: 'A side cutaway of a reflectron: ions leave the pusher, and either turn around in the mirror and fly back to a detector, or pass straight under it to a second one. When each one lands is in the table.', ride: 'A ride with the ions from the pusher, either into the mirror, round, and back to the detector, or straight under the mirror to the linear detector.' };
let chartsWereOpen = false;
function setView(riding) {
  // The charts sit over the middle of the ride, so they close, and come back with the cutaway
  if (riding && !state.riding) { chartsWereOpen = $('charts').open; $('charts').open = false; } else if (!riding && state.riding && chartsWereOpen) $('charts').open = true;
  state.riding = riding; $('paths').hidden = riding; $('swap').textContent = riding ? 'Cutaway view' : 'Ride view'; $('names').hidden = riding; $('view').setAttribute('aria-label', riding ? LABEL.ride : LABEL.cut); fitAll();
}
$('swap').onclick = () => setView(!state.riding);

// ── Clear view: hides everything but the controls along the bottom, and gives the picture the whole window ──
let clear = false;
function setClear(on) { clear = on; document.body.classList.toggle('clear', on); $('panels').textContent = on ? 'Show panels' : 'Hide panels'; fitAll(); dirty = true; }
$('panels').onclick = () => setClear(!clear);
const watch = new ResizeObserver(fitAll); for (const id of ['results', 'charts', 'settings', 'bar']) watch.observe($(id));
addEventListener('resize', resize);

// ── Controls ──
const setPlaying = (on) => { if (on && state.t >= state.end) state.t = 0; state.playing = on; play.textContent = on ? 'Pause' : 'Fly'; dirty = true; };
play.onclick = () => setPlaying(!state.playing); pos.oninput = () => { state.t = +pos.value; dirty = true; }; $('speed').onchange = (e) => { state.speed = +e.target.value; };
document.querySelectorAll('.show').forEach((box, i) => { box.checked = true; box.onchange = () => { const show = [...set.show]; show[i] = box.checked; apply({ show }); }; });
$('volts').oninput = (e) => apply({ volts: +e.target.value }); $('spread').oninput = (e) => apply({ spread: +e.target.value });
for (const i of [0, 1]) $('m' + i).oninput = (e) => { const m = [...set.masses]; m[i] = +e.target.value; apply({ masses: m }); };
document.querySelectorAll('[name=mode]').forEach((r) => { r.onchange = () => apply({ on: r.value === 'on' }); });
$('example').onchange = (e) => { if (!e.target.value) return; apply({ ...NORMAL, ...EXAMPLES[e.target.value] }); state.t = 0; setPlaying(true); };
document.querySelectorAll('#settings input').forEach((c) => c.addEventListener('input', () => { $('example').value = ''; }));
addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.target.closest?.('button, select, summary, input:not([type=range])')) { e.preventDefault(); setPlaying(!state.playing); } });
if (matchMedia('(max-width: 700px)').matches) for (const id of ['settings', 'charts']) { $(id).open = false; $(id).name = 'panels'; }

const where = (t) => { const f = shown[0]; return t < f.edges[1] ? 'Leaving the pusher' : f.fate === 'linear' ? (t < f.tMirror ? 'Flying toward the detector' : t < f.tEnd ? 'Passing under the mirror' : 'At the linear detector') : t < f.tMirror ? 'Flying to the mirror' : f.fate === 'back' ? (t < f.tEnd ? 'Inside the mirror' : 'At the back plate') : t < f.tTurn ? 'Slowing down in the mirror' : t < f.edges[3] ? 'Leaving the mirror' : t < f.tEnd ? 'Flying to the detector' : 'At the detector'; };
function draw(now = 0) {
  const { t } = state; stage.place(flights, t); if (state.riding) stage.ride(shown, t, innerWidth, innerHeight);
  const names = set.masses.map((m) => `m/z ${m}`); if (!clear && $('charts').open) { drawSpectrum($('spectrum'), beams, CSS, names, t); drawHill($('hill'), mirrorV(), flights.map((f, i) => ({ x: f.at(t)[0], y: f.at(t)[1], color: CSS[i >> 1], fast: i % 2 })).filter((_, i) => set.show[i >> 1])); }
  setRange(pos, t); const w = `${t.toFixed(2)} µs`; $('clock').textContent = w; $('where').textContent = where(t); pos.setAttribute('aria-valuetext', `${w}. ${where(t)}`);
  post.uniforms.uTime.value = now * .001; post.render(stage.scene, stage.show(state.riding));
}
let last = 0, acc = 0, frames = 0;
function tick(now) {
  requestAnimationFrame(tick); const dt = Math.min((now - last) / 1000, .1); last = now;
  if (state.playing) {
    state.t += RATE * state.speed * dt; if (state.t >= state.end) { state.t = state.end; setPlaying(false); }
    acc += dt; frames++; if (acc > 1) { const fps = frames / acc; acc = frames = 0; if (!q.has('scale')) { const next = adapt(fps); if (next !== scale) { scale = next; resize(); } } }
  } else acc = frames = 0;
  if (state.playing || dirty) { dirty = false; draw(now); }
}
studioTexture().then((t) => {
  stage.light(t); apply(); if (q.has('t')) state.t = +q.get('t'); setView(q.get('view') === 'ride'); resize(); setClear(q.get('panels') === '0'); describe(); $('loading').remove(); requestAnimationFrame(tick);
}).catch((e) => { $('loading').textContent = 'The 3D view could not start: ' + e.message; });
window.look = { state, setClear, set, apply, setView, draw, stage, renderer, get flights() { return flights; }, get shown() { return shown; }, setT(t) { state.t = t; draw(); } };
