// The instrument, drawn twice from the same dimensions: cut in half for the cutaway, and whole, inside a lit chamber, for the ride.
// The ions fly in the plane z = 0. The cutaway takes away everything in front of it, so nothing they can hit is missing.
import * as THREE from 'three';
import { DIM as D } from './physics.js';
import { ION_VERT, ION_FRAG, PATH_VERT, PATH_FRAG, GRID_VERT, GRID_FRAG } from './shaders.js';

const PI = Math.PI, V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const RINGS = 13, RING_W = 5;                 // rings that make the mirror's even field; only their number and width are for looks
const TUBE_R = 70, TUBE = [-168, 160];        // the lit chamber, only for the ride

/** A disc or ring around the x axis, from r0 to r1 and u0 to u1. half: only the part behind z = 0. Returns [metal, cut faces]. */
function solid(r0, r1, u0, u1, half) {
  const n = half ? 64 : 128, a0 = half ? PI : 0, da = (half ? PI : 2 * PI) / n;
  const make = () => ({ pos: [], nor: [], idx: [] }), skin = make(), cut = make();
  const strip = (g, points) => { const o = g.pos.length / 3; for (const [p, q] of points) { g.pos.push(...p); g.nor.push(...q); } for (let i = 0; i < points.length - 2; i += 2) g.idx.push(o + i, o + i + 1, o + i + 2, o + i + 1, o + i + 3, o + i + 2); };
  const around = (f) => { const l = []; for (let i = 0; i <= n; i++) { const a = a0 + da * i; l.push(...f(Math.cos(a), Math.sin(a))); } return l; };
  for (const [r, s] of [[r1, 1], [r0, -1]]) if (r) strip(skin, around((c, q) => [[[u0, r * c, r * q], [0, s * c, s * q]], [[u1, r * c, r * q], [0, s * c, s * q]]]));
  for (const [u, s] of [[u0, -1], [u1, 1]]) strip(skin, around((c, q) => [[[u, r0 * c, r0 * q], [s, 0, 0]], [[u, r1 * c, r1 * q], [s, 0, 0]]]));
  if (half) for (const s of [1, -1]) strip(cut, [[r0, u0], [r0, u1], [r1, u0], [r1, u1]].map(([r, u]) => [[u, s * r, 0], [0, 0, 1]]));
  return [skin, cut].map(({ pos, nor, idx }) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g; });
}

// ── Microchannel plates: two thin glass plates full of tiny tilted channels, their tilts opposed, in a metal ring with an anode behind ──
const PITCH = .8, SLANT = .27;                // mm between channels: far coarser than the real thing, so they can be seen
function mcpTextures() {
  const paint = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t; };
  const face = paint(128, 222, (g) => {
    g.fillStyle = '#b9bcc6'; g.fillRect(0, 0, 128, 222);
    for (const [x, y] of [[64, 111], [0, 0], [128, 0], [0, 222], [128, 222]]) { g.fillStyle = '#4b5060'; g.beginPath(); g.arc(x, y, 50, 0, 7); g.fill(); g.fillStyle = '#0b0d13'; g.beginPath(); g.arc(x, y - 7, 43, 0, 7); g.fill(); }
  });
  const side = paint(8, 64, (g) => { g.fillStyle = '#c3c6cf'; g.fillRect(0, 0, 8, 64); g.fillStyle = '#12141b'; g.fillRect(0, 12, 8, 40); });
  return { face, side };
}
/** Lay the textures out by position, so every channel is the same size. */
function mcpUV(g, slant) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) uv.set(slant === undefined ? [p.getZ(i) / PITCH, p.getY(i) / PITCH / Math.sqrt(3)] : [.5, (p.getY(i) + slant * p.getX(i)) / PITCH], i * 2);
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}

/** colors: one per mass. labels: the element that holds the parts' names. */
export function makeScene(colors, labels) {
  const scene = new THREE.Scene(), halves = new THREE.Group(), whole = new THREE.Group(); scene.add(halves, whole);
  scene.background = new THREE.Color(.018, .021, .026);
  const std = (r, g, b, o) => new THREE.MeshStandardMaterial({ color: new THREE.Color(r, g, b), side: THREE.DoubleSide, ...o });
  const steel = std(.68, .66, .63, { metalness: 1, roughness: .34 }), nickel = std(.66, .60, .50, { metalness: 1, roughness: .36 }), cutFace = std(.13, .16, .20, { roughness: .75 });
  const mcp = mcpTextures(), plateFace = std(1, 1, 1, { map: mcp.face, metalness: .45, roughness: .32 }), plateCut = std(1, 1, 1, { map: mcp.side, metalness: .2, roughness: .5 });
  const wires = (uPitch) => new THREE.ShaderMaterial({ vertexShader: GRID_VERT, fragmentShader: GRID_FRAG, uniforms: { uPitch: { value: uPitch } }, transparent: true, depthWrite: false, side: THREE.DoubleSide });

  // ── Parts ──
  const S = D.pusher, E = D.detector, F = D.linear, RIM = E.r + 2.7, pushers = [], M = D.mirror, R = D.mirrorR, step = M / (RINGS + 1);
  for (const [group, half] of [[halves, true], [whole, false]]) {
    const place = (x, y, tilt) => { const g = new THREE.Group(); g.position.set(x, y, 0); g.rotation.z = tilt; group.add(g); return g; };
    const add = (g, m, r0, r1, u0, u1) => { const [skin, cut] = solid(r0, r1, u0, u1, half); g.add(new THREE.Mesh(skin, m)); if (half) g.add(new THREE.Mesh(cut, cutFace)); };
    const grid = (g, r, u, pitch) => { const m = new THREE.Mesh(solid(0, r, u, u, half)[0], wires(pitch)); m.renderOrder = 1; g.add(m); };
    const pusher = place(S.x, S.y, S.up), mirror = place(0, 0, 0); pushers.push(pusher);
    for (const { x, y, tilt, face, r } of [E, F]) {
      const g = place(x, y, tilt), thick = 1.3;
      for (const [u, slant] of [[face, SLANT], [face - thick - .35, -SLANT]]) { const [skin, cut] = solid(0, r, u - thick, u, half); g.add(new THREE.Mesh(mcpUV(skin), plateFace)); if (half) g.add(new THREE.Mesh(mcpUV(cut, slant), plateCut)); }
      add(g, nickel, 0, r - .6, face - 4.6, face - 4); add(g, steel, r + .03, RIM, face - 5.2, face + .8); add(g, steel, r - .7, r + .1, face + .2, face + .8);
      for (let i = 0; i < 8; i++) { const a = (i + .5) * PI / 4, q = Math.sin(a) * (r + 1.5); if (half && q > 0) continue; const s = new THREE.Mesh(new THREE.CylinderGeometry(.62, .62, .5, 20).rotateZ(PI / 2), nickel); s.position.set(face + 1.05, Math.cos(a) * (r + 1.5), q); g.add(s); }
    }
    add(pusher, nickel, 0, S.r + 1.4, -S.half - 1.4, -S.half); add(pusher, nickel, S.r - .4, S.r + 1.4, S.half - .5, S.half + .5); grid(pusher, S.r - .4, S.half, .8);
    add(mirror, nickel, R, R + RING_W, -.8, .8); grid(mirror, R, 0, 1.6);
    for (let i = 1; i <= RINGS; i++) add(mirror, steel, R, R + RING_W, i * step - .8, i * step + .8);
    add(mirror, steel, 0, R + RING_W, M, M + 1.8);
  }
  // The chamber: a dark tube with rows of light panels, so the ride has something to move past
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(TUBE_R, TUBE_R, TUBE[1] - TUBE[0], 96, 1, false).rotateZ(PI / 2).translate((TUBE[0] + TUBE[1]) / 2, 0, 0), std(.035, .04, .05, { metalness: .4, roughness: .7, side: THREE.BackSide }));
  whole.add(tube);
  const spots = []; for (let x = TUBE[0] + 14; x < TUBE[1] - 8; x += 24) for (let k = 0; k < 4; k++) spots.push([x, (k + .5) * PI / 2]);
  for (const [w, l, lift, m] of [[13, 18, .3, std(.30, .31, .32, { metalness: 1, roughness: .4 })], [11, 16, .5, new THREE.MeshBasicMaterial({ color: new THREE.Color(.62, .72, .9), side: THREE.DoubleSide })]]) {
    const p = new THREE.InstancedMesh(new THREE.PlaneGeometry(l, w), m, spots.length), o = new THREE.Object3D(); o.rotation.order = 'XYZ';
    spots.forEach(([x, a], i) => { o.position.set(x, (TUBE_R - lift - .3) * Math.cos(a), (TUBE_R - lift - .3) * Math.sin(a)); o.rotation.set(a + PI / 2, 0, 0); o.updateMatrix(); p.setMatrixAt(i, o.matrix); }); whole.add(p);
  }
  for (const [c, power, x, y, z] of [[[1, .97, .92], 2.2, 40, 160, 120], [[.80, .90, 1], .9, 140, 20, 60]]) { const l = new THREE.DirectionalLight(new THREE.Color(...c), power); l.position.set(x, y, z); scene.add(l); }
  scene.environmentIntensity = .75;

  // ── Ions: a slow and a fast one of each mass. Paths: one for the slow ions and one for the fast, because mass doesn't change the path. ──
  const dots = colors.flatMap((color) => [0, 1].map((ring) => {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ vertexShader: ION_VERT, fragmentShader: ION_FRAG, uniforms: { uColor: { value: color }, uPower: { value: 1 }, uSize: { value: 5 }, uRing: { value: ring } }, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false }));
    d.frustumCulled = false; d.renderOrder = 3 + ring; scene.add(d); return d;
  }));
  const N = 600, SIDES = 8, lines = [[.85, .82, .74], [1, .98, .92]].map((c) => {
    const g = new THREE.BufferGeometry(), idx = [];
    for (const [name, size] of [['position', 3], ['normal', 3], ['time', 1], ['along', 1]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array((N + 1) * SIDES * size), size));
    for (let i = 0; i < N; i++) for (let j = 0; j < SIDES; j++) { const a = i * SIDES + j, b = i * SIDES + (j + 1) % SIDES; idx.push(a, a + SIDES, b, b, a + SIDES, b + SIDES); }
    g.setIndex(idx);
    const l = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: PATH_VERT, fragmentShader: PATH_FRAG, uniforms: { uColor: { value: V(...c) }, uNow: { value: 0 }, uR: { value: .2 }, uDash: { value: 0 } }, transparent: true }));
    l.frustumCulled = false; l.renderOrder = 2; halves.add(l); return l;
  });
  let lead = [];
  /** flights: [slow, fast] of the lighter mass, which is always the first to reach any point. */
  function setPaths(flights) {
    lead = flights;
    flights.forEach((f, n) => {
      const { position: P, normal: Q, time: T, along: A } = lines[n].geometry.attributes, at = (i) => f.at(f.tEnd * i / N); let s = 0;
      for (let i = 0; i <= N; i++) {
        const [x, y] = at(i), a = at(Math.max(i - 1, 0)), b = at(Math.min(i + 1, N)), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
        s += Math.hypot(x - a[0], y - a[1]);
        for (let j = 0; j < SIDES; j++) { const g = 2 * PI * j / SIDES, k = i * SIDES + j; P.setXYZ(k, x, y, 0); Q.setXYZ(k, nx * Math.cos(g), ny * Math.cos(g), Math.sin(g)); T.setX(k, f.tEnd * i / N); A.setX(k, s); }
      }
      P.needsUpdate = Q.needsUpdate = T.needsUpdate = A.needsUpdate = true;
    });
  }
  /** Which masses to draw: one true or false per mass. The paths go when nothing is drawn. */
  const setShown = (on) => { dots.forEach((d, i) => { d.visible = on[i >> 1]; }); lines.forEach((l) => { l.visible = on.some(Boolean); }); };
  /** Put the ions where they are at time t. flights: in the order of the results table. */
  function place(flights, t) {
    flights.forEach((f, i) => { const [x, y] = f.at(t); dots[i].position.set(x, y, 0); });
    lines.forEach((l, n) => { l.material.uniforms.uNow.value = t >= lead[n].tEnd ? 1e9 : t; });
  }
  /** Aim the pusher: up at the mirror, or down to pass under it. */
  let linear = false;
  const setLinear = (on) => { linear = on; for (const g of pushers) g.rotation.z = on ? S.down : S.up; };

  // ── The cutaway's camera: fixed, with the picture fitted to the space the panels leave free ──
  const cutCam = new THREE.PerspectiveCamera(), target = V(-8, -20);
  const names = [['Pusher', S.x, S.y - S.r - 4], ['Mirror', M * .35, R + RING_W], ['Detector', E.x, E.y + RIM], ['Linear detector', F.x, F.y - RIM], ['Back plate', M, R + RING_W]].map(([text, x, y]) => { const el = document.createElement('span'); el.textContent = text; el.className = y < 0 ? 'below' : 'above'; labels.append(el); return { at: V(x, y), el }; });
  const setNames = (hitsBack) => { names[1].el.textContent = linear ? 'Mirror, not used' : 'Mirror'; names[2].el.textContent = linear ? 'Detector, not used' : 'Detector'; names[3].el.textContent = linear ? 'Linear detector' : 'Linear detector, not used'; names[4].el.hidden = !hitsBack; };
  const H = R + RING_W, corners = [];
  for (const x of [0, M + 1.8]) corners.push(V(x, H), V(x, -H), V(x, 0, -H)); for (const { x, y } of [E, F]) for (const u of [-5, 3]) for (const s of [1, -1]) corners.push(V(x + u, y + s * RIM)); corners.push(V(S.x - 6, S.y - S.r - 2));
  function outlineAt(roll) {
    cutCam.position.set(-10, 170, 430); cutCam.up.set(0, 1, 0); cutCam.lookAt(target); cutCam.rotateZ(roll); cutCam.updateMatrixWorld();
    const p = corners.map((c) => c.clone().applyMatrix4(cutCam.matrixWorldInverse)), x = p.map((c) => -c.x / c.z), y = p.map((c) => -c.y / c.z);
    return { roll, x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y) };
  }
  const flat = outlineAt(0), steep = outlineAt(-60 * PI / 180);      // steep: for tall, narrow windows such as phones
  function fit(w, h, panels) {
    const edge = (list, hi) => [...new Set(list.map((v) => Math.min(Math.max(v, 0), hi)))], pad = 16, head = 34; let best = null;
    const xs0 = edge([0, ...panels.map((p) => p.right)], w), xs1 = edge([w, ...panels.map((p) => p.left)], w), ys0 = edge([0, ...panels.map((p) => p.bottom)], h), ys1 = edge([h, ...panels.map((p) => p.top)], h);
    const consider = (l, r, t, b) => { for (const o of [flat, steep]) { const k = Math.min((r - l - 2 * pad) / (o.x1 - o.x0), (b - t - pad - head) / (o.y1 - o.y0)), score = o === steep ? k / 1.4 : k; if (k > 0 && (!best || score > best.score)) best = { k, score, o, l, r, t, b }; } };
    for (const l of xs0) for (const r of xs1) if (r > l) for (const t of ys0) for (const b of ys1) if (b > t && !panels.some((p) => p.left < r && p.right > l && p.top < b && p.bottom > t)) consider(l, r, t, b);
    if (!best) consider(0, w, 0, h);
    if (!best) return;
    const { k, o, l, r, t, b } = best, left = (o.x0 + o.x1) / 2 - (l + r) / 2 / k, top = (o.y0 + o.y1) / 2 + (t + head + b - pad) / 2 / k, near = 150, mm = k / cutCam.position.distanceTo(target);
    outlineAt(o.roll); cutCam.near = near; cutCam.far = 1200;
    cutCam.projectionMatrix.makePerspective(left * near, (left + w / k) * near, top * near, (top - h / k) * near, near, 1200); cutCam.projectionMatrixInverse.copy(cutCam.projectionMatrix).invert();
    lines.forEach((l, i) => { l.material.uniforms.uR.value = 1 / mm; l.material.uniforms.uDash.value = i * 14 / mm; }); dotSize = 6 * Math.max(.8, 5.5 / mm);
    for (const { at, el } of names) { const p = at.clone().project(cutCam), half = el.offsetWidth / 2 + 4; el.style.left = `${Math.min(Math.max((p.x + 1) / 2 * w, l + half), r - half)}px`; el.style.top = `${(1 - p.y) / 2 * h}px`; }
  }

  // ── The ride's camera: behind the ions, swinging round past them as they turn in the mirror ──
  const rideCam = new THREE.PerspectiveCamera(72, 1, .2, 800); let dotSize = 6; const { smootherstep, lerp } = THREE.MathUtils;
  function ride(flights, t, w, h) {
    const back = flights.filter((f) => f.fate !== 'back'), group = back.length ? back : flights, mean = (g) => group.reduce((s, f) => s + g(f), 0) / group.length;       // follow the ions that turn, if any do
    const x = mean((f) => f.at(t)[0]), y = mean((f) => f.at(t)[1]), p = V(0, 0), look = V(x, y); let off = 1 - smootherstep(x, S.x + 6, -48);
    if (linear) {                                                // straight behind, low and a little to one side, so the camera passes under the mirror too
      const c = Math.cos(S.down), s = Math.sin(S.down); p.set(x - 24 * c, y - 24 * s + 2, 7); look.set(x + 10 * c, y + 10 * s, 0);
    } else {
      let around = 0;
      if (back.length) { const turn = mean((f) => f.tTurn), half = (turn - mean((f) => f.tMirror)) * .42; around = PI * smootherstep(t, turn - half, turn + half); }
      const side = Math.sin(around), far = lerp(lerp(24, 36, around / PI), 14.5, side);
      p.set(Math.min(x - far * Math.cos(around), M - 5), y + lerp(5, 3.5, side), far * side * .98);       // never past the back plate, which would hide the ions
      const reach = Math.hypot(p.y, p.z), room = R - 3; if (p.x > -3 && reach > room) { p.y *= room / reach; p.z *= room / reach; }      // nor out through the rings
      if (t > mean((f) => f.tMirror)) off = 0;
      look.x += 10 * Math.cos(around) * (1 - off);
    }
    p.lerp(V(x + 6, y + 15, 26), off); look.lerp(V(x, y), off);       // start beside the pusher, and drop in behind the ions once they have left it
    rideCam.position.copy(p); rideCam.up.set(0, 1, 0); rideCam.lookAt(look);
    if (rideCam.aspect !== w / h) { rideCam.aspect = w / h; rideCam.fov = w < h ? 88 : 68; rideCam.setViewOffset(w, h, 0, -h * .07, w, h); }       // a little low, clear of the panels
  }
  /** Get everything ready to draw one view. */
  function show(riding) { halves.visible = !riding; whole.visible = riding; for (const d of dots) d.material.uniforms.uSize.value = riding ? 6 * .55 : dotSize; return riding ? rideCam : cutCam; }
  return { scene, setPaths, setShown, place, setLinear, setNames, fit, ride, show, light(studio) { studio.mapping = THREE.EquirectangularReflectionMapping; scene.environment = studio; } };
}
