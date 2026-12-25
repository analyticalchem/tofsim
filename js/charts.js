// The two plots: arrivals at the detector, and the potential energy along the flight.
import { DIM as D, potential, MIRROR_V, PUSH_V } from './physics.js';
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', INK = '#f2f1ee', SOFT = '#c9c7c1', LINE = '#5a5853';
/** Set the canvas up for the screen's resolution. Returns a context in CSS pixels, or null while hidden. */
function ready(canvas) {
  const w = canvas.clientWidth, h = canvas.clientHeight, r = Math.min(devicePixelRatio || 1, 2); if (!w || !h) return null;
  if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
  const c = canvas.getContext('2d'); c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, w, h); c.font = `13px ${FONT}`; return { c, w, h };
}
const niceStep = (span) => { const p = 10 ** Math.floor(Math.log10(span)); return [.1, .2, .5, 1].map((k) => k * p).find((s) => span / s <= 6) || p; };

/** Arrivals: beams is one list of landing times per mass. Solid for ions that have landed by time t, faint for those still to come. */
export function drawSpectrum(canvas, beams, colors, names, t) {
  const g = ready(canvas); if (!g) return; const { c, w, h } = g, all = beams.flat(), L = 8, R = w - 8, B = h - 38, T = 24;
  c.strokeStyle = LINE; c.beginPath(); c.moveTo(L, B + .5); c.lineTo(R, B + .5); c.stroke();
  if (!all.length) { c.fillStyle = SOFT; c.fillText('No ions to show', L, T + 20); return; }
  const lo = Math.min(...all), hi = Math.max(...all), span = Math.max(1.2, (hi - lo) * 1.35), from = (lo + hi) / 2 - span / 2, X = (v) => L + (v - from) / span * (R - L), n = Math.floor((R - L) / 3);
  const bins = beams.map((b) => { const k = new Array(n).fill(0); for (const v of b) k[Math.min(n - 1, Math.floor((v - from) / span * n))]++; return k; }), top = Math.max(...bins.flat());
  c.textAlign = 'center'; const s = niceStep(span);
  for (let v = Math.ceil(from / s) * s; v <= from + span; v += s) { const x = X(v); c.strokeStyle = LINE; c.beginPath(); c.moveTo(x, B); c.lineTo(x, B + 5); c.stroke(); c.fillStyle = SOFT; if (x > 24 && x < w - 24) c.fillText(v.toFixed(s < .1 ? 2 : 1), x, B + 18); }
  c.fillText('Arrival time (µs)', w / 2, h - 4);
  bins.forEach((k, i) => k.forEach((v, j) => {
    if (!v) return; const y = (B - T) * v / top, x = L + j * (R - L) / n, landed = from + (j + .5) * span / n <= t; c.fillStyle = colors[i]; c.globalAlpha = landed ? .85 : .28; c.fillRect(x, B - y, (R - L) / n, y); c.globalAlpha = 1;
  }));
  beams.forEach((b, i) => { if (!b.length) return; const x = X((Math.min(...b) + Math.max(...b)) / 2), near = beams.length > 1 && beams.every((q) => q.length) && Math.abs(X(Math.min(...beams[0])) - X(Math.min(...beams[1]))) < 70; c.fillStyle = INK; c.textAlign = near ? (i ? 'left' : 'right') : 'center'; c.fillText(names[i], Math.min(Math.max(x + (near ? (i ? 6 : -6) : 0), 60), w - 60), T - 8); });
}

/** Potential energy against position, with the ions on it. It is the same hill for every ion. */
export function drawHill(canvas, mirrorV, ions) {
  const g = ready(canvas); if (!g) return; const { c, w, h } = g, L = 8, R = w - 8, B = h - 24, T = 22, x0 = -138, x1 = mirrorV ? 101 : 124, top = Math.max(MIRROR_V, mirrorV, PUSH_V), X = (x) => L + (x - x0) / (x1 - x0) * (R - L), Y = (v) => B - v / top * (B - T);
  c.beginPath(); c.moveTo(X(x0), Y(0)); for (let p = 0; p <= 600; p++) { const x = x0 + (x1 - x0) * p / 600; c.lineTo(X(x), Y(potential(x, mirrorV))); }
  c.lineTo(X(x1), B); c.lineTo(X(x0), B); c.closePath(); c.fillStyle = 'rgba(150,146,136,.28)'; c.fill();
  c.beginPath(); for (let p = 0; p <= 600; p++) { const x = x0 + (x1 - x0) * p / 600; c[p ? 'lineTo' : 'moveTo'](X(x), Y(potential(x, mirrorV))); } c.strokeStyle = SOFT; c.lineWidth = 2; c.stroke(); c.lineWidth = 1;
  c.fillStyle = SOFT; c.textAlign = 'left'; if (mirrorV) c.fillText('Detector', L, h - 6); c.textAlign = 'center'; c.fillText('Pusher', X(D.pusher.x) + (mirrorV ? 14 : 0), h - 6); if (mirrorV) c.fillText('Mirror', X(D.mirror / 2), h - 6); else { c.textAlign = 'right'; c.fillText('Linear detector', R, h - 6); c.textAlign = 'center'; }
  c.fillStyle = INK; c.fillText(`${PUSH_V} eV`, X(D.pusher.x - D.pusher.half), Y(PUSH_V) - 7); c.textAlign = 'right'; if (mirrorV) c.fillText(`${mirrorV} eV`, X(D.mirror), Y(mirrorV) - 7);
  for (const { x, y, color, fast } of ions) { c.beginPath(); c.arc(X(x), Y(potential(x, mirrorV, y)) - 6, 5, 0, 7); c.fillStyle = color; c.fill(); c.strokeStyle = fast ? '#fff' : '#111'; c.lineWidth = fast ? 2 : 1; c.stroke(); c.lineWidth = 1; }
}
