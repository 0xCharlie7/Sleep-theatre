// Shared helpers: randomness, interpolation, noise, color.
window.SL = window.SL || {};
(function (SL) {
  'use strict';
  const TAU = Math.PI * 2;
  SL.TAU = TAU;

  const rr = (a, b) => a + Math.random() * (b - a);
  SL.rr = rr;
  SL.ri = (a, b) => Math.floor(rr(a, b + 1));
  SL.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  SL.chance = (p) => Math.random() < p;
  SL.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  SL.lerp = (a, b, t) => a + (b - a) * t;
  SL.ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * SL.clamp(t, 0, 1));
  // Smooth exponential approach (framerate independent)
  SL.approach = (cur, tgt, rate, dt) => cur + (tgt - cur) * (1 - Math.exp(-rate * dt));

  SL.weighted = (list) => {
    let total = 0;
    for (const [w] of list) total += Math.max(0, w);
    if (total <= 0) return list.length ? list[0][1] : null;
    let r = Math.random() * total;
    for (const [w, v] of list) {
      r -= Math.max(0, w);
      if (r <= 0) return v;
    }
    return list[list.length - 1][1];
  };

  SL.shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  // Smooth 1D value noise (-1..1). Every session gets its own table, so it never repeats.
  SL.makeNoise = function () {
    const N = 512;
    const v = new Float32Array(N);
    for (let i = 0; i < N; i++) v[i] = Math.random() * 2 - 1;
    return (x) => {
      const i = Math.floor(x);
      const f = x - i;
      const a = v[((i % N) + N) % N];
      const b = v[(((i + 1) % N) + N) % N];
      const u = f * f * (3 - 2 * f);
      return a + (b - a) * u;
    };
  };
  const n1 = SL.makeNoise();
  SL.noise = (x) => n1(x) * 0.65 + n1(x * 2.13 + 31.7) * 0.25 + n1(x * 4.37 + 77.1) * 0.1;

  // Color
  SL.hex = (h) => {
    h = h.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  };
  const toHex = (r, g, b) =>
    '#' + [r, g, b].map((v) => Math.round(SL.clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  SL.rgba = (h, a = 1) => {
    const [r, g, b] = SL.hex(h);
    return `rgba(${r},${g},${b},${a})`;
  };
  SL.mix = (h1, h2, t) => {
    const a = SL.hex(h1), b = SL.hex(h2);
    return toHex(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
  };
  SL.shade = (h, amt) => (amt > 0 ? SL.mix(h, '#ffffff', amt) : SL.mix(h, '#000000', -amt));

  // Guided breathing: inhale 40% of the cycle, exhale 60% (4 s / 6 s at 6 breaths/min).
  SL.breathAt = (phase, inhale = 0.4) => {
    const p = phase - Math.floor(phase);
    return p < inhale ? SL.ease(p / inhale) : 1 - SL.ease((p - inhale) / (1 - inhale));
  };

  SL.makeCanvas = (w, h) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  };

  SL.roundRect = (ctx, x, y, w, h, r) => {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  SL.ellipse = (ctx, x, y, rx, ry, rot = 0) => {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU);
  };

  // Soft light blob
  SL.glow = (ctx, x, y, r, color, a) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, SL.rgba(color, a));
    g.addColorStop(0.4, SL.rgba(color, a * 0.35));
    g.addColorStop(1, SL.rgba(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
})(window.SL);
