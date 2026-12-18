// Scenes: bedroom (with or without rain), night meadow, campfire and sea of clouds.
(function (SL) {
  'use strict';
  const { rr, ri, pick, chance, clamp, lerp, TAU } = SL;
  const N = (x) => SL.noise(x);

  // ——— sky helpers ———
  function makeStars(n, yMax) {
    const out = [];
    for (let i = 0; i < n; i++) {
      out.push({ x: Math.random(), y: Math.pow(Math.random(), 1.25) * yMax, r: rr(0.4, 1.5), ph: rr(0, TAU), sp: rr(0.12, 0.45), a: rr(0.3, 0.9) });
    }
    return out;
  }
  function drawStars(ctx, stars, x0, y0, w, h, T, H, alpha = 1) {
    ctx.save();
    ctx.fillStyle = '#fff0da';
    for (const s of stars) {
      ctx.globalAlpha = s.a * (0.62 + 0.38 * Math.sin(T * s.sp + s.ph)) * alpha;
      ctx.beginPath();
      ctx.arc(x0 + s.x * w, y0 + s.y * h, (s.r * H) / 800, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
  function drawMoon(ctx, x, y, r, crescent) {
    const c = SL.makeCanvas(r * 2.4, r * 2.4);
    const m = c.getContext('2d');
    const cx = r * 1.2, cy = r * 1.2;
    const g = m.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
    g.addColorStop(0, '#fff4df');
    g.addColorStop(1, '#ead2ae');
    m.fillStyle = g;
    m.beginPath();
    m.arc(cx, cy, r, 0, TAU);
    m.fill();
    m.fillStyle = 'rgba(180,150,120,0.18)';
    for (const [dx, dy, rr2] of [[-0.3, 0.1, 0.18], [0.25, -0.25, 0.12], [0.15, 0.35, 0.1], [-0.1, -0.4, 0.07]]) {
      m.beginPath();
      m.arc(cx + dx * r, cy + dy * r, rr2 * r, 0, TAU);
      m.fill();
    }
    if (crescent) {
      m.globalCompositeOperation = 'destination-out';
      m.beginPath();
      m.arc(cx + r * 0.45, cy - r * 0.2, r * 0.9, 0, TAU);
      m.fill();
    }
    ctx.drawImage(c, x - cx, y - cy);
  }
  function wisp(ctx, x, y, w, h, a, color = '#e9d3c6') {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w, h);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, SL.rgba(color, a));
    g.addColorStop(1, SL.rgba(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  function vgrad(ctx, y0, y1, stops) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    stops.forEach(([o, c]) => g.addColorStop(o, c));
    return g;
  }

  // ——— base ———
  class Scene {
    constructor(name) {
      this.name = name;
      this.props = [];
      this.creatures = [];
      this.sleepy = 0.2;
      this.floorTop = 0.62; this.floorBot = 0.985;
      this.sBack = 0.78; this.sFront = 1.12;
      this.walk = { x: [0.12, 0.88], z: [0.25, 0.9] };
      this.napZ = null;
      this.tint = '#a08a96';
      this.activities = [];
      this.weights = {};
      this.audio = { name, opts: {} };
    }
    persp(z) { return lerp(0.78, 1, z); }
    scaleAt(z) { return lerp(this.sBack, this.sFront, z); }
    project(x, z) {
      const s = this.scaleAt(z);
      return { X: this.W * 0.5 + (x - 0.5) * this.W * this.persp(z), Y: lerp(this.floorTop, this.floorBot, z) * this.H, s, u: this.U * s };
    }
    xu(z, u) { return (this.U * this.scaleAt(z) * u) / (this.W * this.persp(z)); }
    screenToX(fx, z) { return 0.5 + (fx - 0.5) / this.persp(z); }
    resize(W, H) {
      this.W = W; this.H = H;
      this.U = Math.min(H, W * 0.8) * 0.085; // size unit (keeps them from growing too big in portrait)
      const v = SL.makeCanvas(W, H);
      const x = v.getContext('2d');
      const g = x.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.35, W / 2, H * 0.55, Math.max(W, H) * 0.78);
      g.addColorStop(0, 'rgba(8,4,8,0)');
      g.addColorStop(1, 'rgba(8,4,8,0.62)');
      x.fillStyle = g;
      x.fillRect(0, 0, W, H);
      this.vignette = v;
      this.build();
    }
    build() {}
    prop(kind) { return this.props.find((p) => p.kind === kind); }
    propsOf(kind) { return this.props.filter((p) => p.kind === kind); }
    freeSpot(c, minD = 0.14, zr) {
      let best = null, bestScore = -1;
      for (let i = 0; i < 16; i++) {
        const x = rr(this.walk.x[0], this.walk.x[1]);
        const z = rr(...(zr || this.walk.z));
        let score = 1;
        for (const o of this.creatures) {
          if (o === c) continue;
          const d = Math.hypot((x - o.x) * 1.6, z - o.z);
          score = Math.min(score, d / minD);
        }
        for (const p of this.props) {
          if (!p.avoid) continue;
          const d = Math.hypot((x - p.x) / p.avoid[0], (z - (p.z + (p.avoid[2] || 0))) / p.avoid[1]);
          if (d < 1) score = Math.min(score, d * 0.5);
        }
        if (score > bestScore) { bestScore = score; best = [x, z]; }
        if (score >= 1) break;
      }
      return best;
    }
    populate(cast) {
      const n = Math.min(cast.length, ri(2, 3));
      const specs = SL.shuffle(cast).slice(0, n);
      this.creatures = [];
      for (const s of specs) {
        const c = new SL.Creature(s, 0.5, 0.6);
        this.creatures.push(c);
        const [x, z] = this.freeSpot(c, 0.2);
        c.x = x; c.z = z;
        if (chance(this.sleepy * 0.55)) SL.startAsleep(this, c);
        else SL.assignActivity(this, c);
      }
    }
    onYawn(c, T) {
      for (const o of this.creatures) {
        if (o !== c && !o.sleeping && !o.yawnAt && T - o.lastYawn > 25 && chance(0.5)) o.yawnAt = T + rr(3, 9);
      }
    }
    update(dt, T) {
      for (const c of this.creatures) {
        c.update(dt, this, T);
        if (!c.busy()) SL.assignActivity(this, c);
      }
      this.updateFx(dt, T);
    }
    updateFx() {}
    render(ctx, T, g) {
      this.drawBg(ctx, T, g);
      const items = [];
      for (const p of this.props) {
        if (p.drawBack) items.push([p.z - 1e-4, () => p.drawBack(ctx, this, T)]);
        if (p.drawFront) items.push([p.z + 1e-4, () => p.drawFront(ctx, this, T)]);
      }
      for (const c of this.creatures) items.push([c.drawZ != null ? c.drawZ : c.z, () => c.draw(ctx, this, T, g.breath)]);
      items.sort((a, b) => a[0] - b[0]);
      for (const it of items) it[1]();
      this.drawFg(ctx, T, g);
      for (const c of this.creatures) c.drawZs(ctx, this);
      this.grade(ctx, T, g);
    }
    drawBg() {}
    drawFg() {}
    lights() { return []; }
    grade(ctx, T, g) {
      const { W, H } = this;
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = this.tint;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      for (const L of this.lights(T, g)) {
        if (L.a <= 0.002) continue;
        SL.glow(ctx, L.x, L.y, L.r, L.c, L.a);
      }
      // soft halo around each plushie so they read well even in a dark scene
      for (const c of this.creatures) {
        const p = this.project(c.x, c.z);
        const R = p.u * c.size;
        const e = (c.p.lift + c.baseElev + c.hopElev) * p.u;
        SL.glow(ctx, p.X, p.Y - e - R * 0.9 * (1 - c.p.lie * 0.35), R * 2.1, '#f6e4d4', 0.085);
      }
      ctx.globalCompositeOperation = 'source-over';
      this.drawAfterGrade(ctx, T, g);
      ctx.drawImage(this.vignette, 0, 0);
      ctx.restore();
    }
    drawAfterGrade() {}
  }

  // ======================= BEDROOM =======================
  class Bed {
    constructor(x, z) { this.kind = 'bed'; this.x = x; this.z = z; this.busy = null; this.avoid = [0.2, 0.12, 0.04]; }
    anchor() { return { x: this.x, z: this.z, elev: 1.3, tilt: 0 }; }
    drawBack(ctx, sc) {
      const p = sc.project(this.x, this.z), u = p.u, X = p.X, Y = p.Y, bw = 3.8 * u;
      ctx.fillStyle = '#5a3d35';
      SL.roundRect(ctx, X - bw / 2 - 0.15 * u, Y - 3.1 * u, bw + 0.3 * u, 2.8 * u, 0.7 * u);
      ctx.fill();
      ctx.fillStyle = '#684840';
      SL.roundRect(ctx, X - bw / 2 + 0.2 * u, Y - 2.8 * u, bw - 0.4 * u, 1.9 * u, 0.5 * u);
      ctx.fill();
      ctx.fillStyle = '#e2d2c2';
      SL.roundRect(ctx, X - bw / 2, Y - 1.35 * u, bw, 0.6 * u, 0.25 * u);
      ctx.fill();
      const g = ctx.createRadialGradient(X - 0.3 * u, Y - 1.75 * u, 0, X, Y - 1.6 * u, 1.3 * u);
      g.addColorStop(0, '#f6ece0');
      g.addColorStop(1, '#d9c7b5');
      ctx.fillStyle = g;
      SL.ellipse(ctx, X, Y - 1.62 * u, 1.15 * u, 0.4 * u);
      ctx.fill();
    }
    drawFront(ctx, sc) {
      const p = sc.project(this.x, this.z), u = p.u, X = p.X, Y = p.Y, bw = 3.95 * u;
      const occ = this.busy && this.busy.mount === this ? this.busy : null;
      const cx = occ ? sc.project(occ.x, occ.z).X : X;
      const bump = occ ? 0.6 * u * clamp(occ.p.lie, 0.3, 1) : 0;
      const top = Y - 1.0 * u;
      const x0 = X - bw / 2, x1 = X + bw / 2;
      ctx.beginPath();
      ctx.moveTo(x0, top + 0.1 * u);
      const pts = 24;
      for (let i = 0; i <= pts; i++) {
        const xx = lerp(x0, x1, i / pts);
        const d = (xx - cx) / (1.25 * u);
        const yy = top - bump * Math.exp(-d * d) + Math.sin(i * 0.9) * 0.03 * u;
        ctx.lineTo(xx, yy);
      }
      ctx.lineTo(x1, Y + 0.2 * u);
      ctx.quadraticCurveTo(X, Y + 0.32 * u, x0, Y + 0.2 * u);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, top - bump, 0, Y + 0.3 * u);
      g.addColorStop(0, '#957381');
      g.addColorStop(1, '#6d4f5c');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,235,225,0.09)';
      ctx.lineWidth = u * 0.05;
      for (let i = -8; i < 12; i++) {
        ctx.beginPath();
        ctx.moveTo(x0 + i * 0.5 * u, top - u);
        ctx.lineTo(x0 + i * 0.5 * u + 1.6 * u, Y + 0.4 * u);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(240,225,210,0.5)';
      ctx.fillRect(x0, top - bump - 0.1 * u, bw, 0.2 * u + bump * 0.2);
      ctx.restore();
      ctx.fillStyle = '#4b332b';
      SL.roundRect(ctx, x0 - 0.1 * u, Y + 0.15 * u, bw + 0.2 * u, 0.35 * u, 0.1 * u);
      ctx.fill();
    }
  }

  class Beanbag {
    constructor(x, z) { this.kind = 'beanbag'; this.x = x; this.z = z; this.busy = null; this.avoid = [0.09, 0.08]; }
    anchor() { return { x: this.x, z: this.z, elev: 0.42, tilt: -0.04 }; }
    drawBack(ctx, sc) {
      const p = sc.project(this.x, this.z), u = p.u;
      const g = ctx.createRadialGradient(p.X - 0.4 * u, p.Y - 0.9 * u, 0.1 * u, p.X, p.Y - 0.4 * u, 1.6 * u);
      g.addColorStop(0, '#b47e57');
      g.addColorStop(1, '#6f4630');
      ctx.fillStyle = g;
      SL.ellipse(ctx, p.X, p.Y - 0.55 * u, 1.35 * u, 0.85 * u);
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,35,25,0.35)';
      ctx.lineWidth = u * 0.04;
      ctx.beginPath();
      ctx.arc(p.X + 0.2 * u, p.Y - 0.2 * u, 1.1 * u, 3.6, 5.2);
      ctx.stroke();
    }
    drawFront(ctx, sc) {
      const p = sc.project(this.x, this.z), u = p.u;
      const g = ctx.createLinearGradient(0, p.Y - 0.5 * u, 0, p.Y);
      g.addColorStop(0, '#a5704c');
      g.addColorStop(1, '#6a432e');
      ctx.fillStyle = g;
      SL.ellipse(ctx, p.X, p.Y - 0.18 * u, 1.3 * u, 0.32 * u);
      ctx.fill();
    }
  }

  class Bedroom extends Scene {
    constructor(rain = false) {
      super(rain ? 'rainy' : 'bedroom');
      this.rain = rain;
      this.floorTop = 0.66; this.floorBot = 0.985;
      this.sBack = 0.82; this.sFront = 1.15;
      this.walk = { x: [0.1, 0.9], z: [0.22, 0.92] };
      this.tint = '#a8919c';
      this.audio = { name: 'bedroom', opts: { rain: this.rain } };
      this.stars = makeStars(45, 0.6);
      this.win = { x0: 0.12, x1: 0.36, y0: 0.13, y1: 0.5 };
      this.mx = rr(0.55, 0.8);
      this.props = [new Bed(0.74, 0.04), new Beanbag(0.16, 0.66)];
      this.bulbs = [];
      for (let i = 0; i < 14; i++) this.bulbs.push({ u: i / 13, ph: rr(0, TAU), sp: rr(0.2, 0.45), c: pick(['#ffcf8a', '#ffb38a', '#ffd9a8', '#f7a78f']) });
      this.drops = [];
      this.lights8 = [];
      for (let i = 0; i < 4; i++) this.lights8.push({ x: rr(0.05, 0.95), w: rr(0.03, 0.06), ph: rr(0, 1) });
      this.activities = ['bedNap', 'beanSit', 'windowGaze'];
      this.weights = { nap: 0.6 };
    }
    winCenterX() { return (this.win.x0 + this.win.x1) / 2; }
    build() {
      const { W, H } = this;
      const c = SL.makeCanvas(W, H), x = c.getContext('2d');
      const ft = this.floorTop * H;
      x.fillStyle = vgrad(x, 0, ft, [[0, '#3a2733'], [1, '#4f3741']]);
      x.fillRect(0, 0, W, ft);
      // wallpaper: tiny dots
      x.fillStyle = 'rgba(255,230,210,0.045)';
      const step = H * 0.05;
      let row = 0;
      for (let yy = step * 0.6; yy < ft - step * 0.3; yy += step, row++) {
        for (let xx = (row % 2) * step * 0.5; xx < W; xx += step) {
          x.beginPath();
          x.arc(xx, yy, H * 0.003, 0, TAU);
          x.fill();
        }
      }
      // bookshelf
      const sx0 = 0.6 * W, sx1 = 0.86 * W, sy = 0.33 * H;
      let bx = sx0 + H * 0.01;
      const cols = ['#7d5a5a', '#5f6a5a', '#8a6f4f', '#6d5a78', '#9a7f6a', '#6a5048'];
      while (bx < sx0 + (sx1 - sx0) * 0.62) {
        const bw = rr(0.012, 0.022) * H, bh = rr(0.05, 0.075) * H;
        x.fillStyle = pick(cols);
        x.fillRect(bx, sy - bh, bw, bh);
        x.fillStyle = 'rgba(255,240,220,0.12)';
        x.fillRect(bx + bw * 0.2, sy - bh * 0.8, bw * 0.6, bh * 0.08);
        bx += bw + H * 0.002;
      }
      // little plant pot
      const px = sx0 + (sx1 - sx0) * 0.8;
      x.fillStyle = '#8a5a44';
      x.beginPath();
      x.moveTo(px - H * 0.025, sy - H * 0.045);
      x.lineTo(px + H * 0.025, sy - H * 0.045);
      x.lineTo(px + H * 0.018, sy);
      x.lineTo(px - H * 0.018, sy);
      x.fill();
      x.fillStyle = '#4f5f4a';
      for (let i = 0; i < 7; i++) {
        SL.ellipse(x, px + rr(-0.03, 0.03) * H, sy - H * rr(0.06, 0.1), H * 0.016, H * 0.03, rr(-0.8, 0.8));
        x.fill();
      }
      x.fillStyle = '#6a4a3c';
      x.fillRect(sx0, sy, sx1 - sx0, H * 0.012);
      x.fillStyle = 'rgba(0,0,0,0.18)';
      x.fillRect(sx0, sy + H * 0.012, sx1 - sx0, H * 0.008);
      // baseboard + floor
      x.fillStyle = '#2e2026';
      x.fillRect(0, ft - H * 0.014, W, H * 0.016);
      x.fillStyle = vgrad(x, ft, H, [[0, '#3f2c25'], [1, '#2a1d19']]);
      x.fillRect(0, ft, W, H - ft);
      x.strokeStyle = 'rgba(0,0,0,0.2)';
      x.lineWidth = Math.max(1, H * 0.0015);
      for (let i = -16; i <= 16; i++) {
        x.beginPath();
        x.moveTo(W / 2 + i * W * 0.07 * 0.78, ft);
        x.lineTo(W / 2 + i * W * 0.07, H);
        x.stroke();
      }
      // rug
      const rp = this.project(0.47, 0.58);
      x.save();
      x.translate(rp.X, rp.Y);
      x.fillStyle = '#6b4241';
      SL.ellipse(x, 0, 0, W * 0.27, H * 0.085);
      x.fill();
      x.fillStyle = '#7d524c';
      SL.ellipse(x, 0, 0, W * 0.23, H * 0.068);
      x.fill();
      x.setLineDash([H * 0.006, H * 0.01]);
      x.strokeStyle = 'rgba(220,180,150,0.35)';
      x.lineWidth = H * 0.003;
      SL.ellipse(x, 0, 0, W * 0.19, H * 0.052);
      x.stroke();
      x.restore();
      // nightstand + lamp
      const ns = this.project(0.95, 0.02), u = ns.u;
      x.fillStyle = '#563c31';
      SL.roundRect(x, ns.X - 0.75 * u, ns.Y - 1.7 * u, 1.5 * u, 1.7 * u, 0.12 * u);
      x.fill();
      x.fillStyle = 'rgba(0,0,0,0.2)';
      x.fillRect(ns.X - 0.6 * u, ns.Y - 1.1 * u, 1.2 * u, 0.04 * u);
      x.fillStyle = '#c9a77a';
      SL.ellipse(x, ns.X, ns.Y - 1.35 * u, 0.06 * u, 0.06 * u);
      x.fill();
      x.fillStyle = '#7a5a48';
      x.fillRect(ns.X - 0.05 * u, ns.Y - 2.6 * u, 0.1 * u, 0.9 * u);
      SL.ellipse(x, ns.X, ns.Y - 1.72 * u, 0.3 * u, 0.08 * u);
      x.fill();
      x.fillStyle = '#efcf9f';
      x.beginPath();
      x.moveTo(ns.X - 0.35 * u, ns.Y - 3.3 * u);
      x.lineTo(ns.X + 0.35 * u, ns.Y - 3.3 * u);
      x.lineTo(ns.X + 0.6 * u, ns.Y - 2.55 * u);
      x.lineTo(ns.X - 0.6 * u, ns.Y - 2.55 * u);
      x.closePath();
      x.fill();
      this.lampPos = { x: ns.X, y: ns.Y - 2.8 * u, u };
      this.bg = c;

      // window sky with distant rooftops
      const wx0 = this.win.x0 * W, wy0 = this.win.y0 * H;
      const ww = (this.win.x1 - this.win.x0) * W, wh = (this.win.y1 - this.win.y0) * H;
      const s = SL.makeCanvas(ww, wh), y = s.getContext('2d');
      y.fillStyle = vgrad(y, 0, wh, this.rain ? [[0, '#1b1522'], [1, '#33263a']] : [[0, '#1a1226'], [1, '#3e2643']]);
      y.fillRect(0, 0, ww, wh);
      if (!this.rain) drawMoon(y, ww * this.mx, wh * 0.24, wh * 0.085, false);
      let rx = 0;
      while (rx < ww) {
        const bw = rr(0.12, 0.25) * ww, bh = rr(0.12, 0.3) * wh;
        y.fillStyle = '#150e18';
        y.fillRect(rx, wh - bh, bw, bh);
        if (chance(0.6)) {
          y.beginPath();
          y.moveTo(rx - bw * 0.05, wh - bh);
          y.lineTo(rx + bw / 2, wh - bh - bh * 0.35);
          y.lineTo(rx + bw * 1.05, wh - bh);
          y.fill();
        }
        for (let k = 0; k < 3; k++) {
          if (chance(0.45)) {
            y.fillStyle = SL.rgba('#ffc98a', rr(0.35, 0.7));
            y.fillRect(rx + rr(0.15, 0.75) * bw, wh - bh + rr(0.25, 0.7) * bh, ww * 0.018, wh * 0.03);
            y.fillStyle = '#150e18';
          }
        }
        rx += bw + rr(0, 0.04) * ww;
      }
      this.winSky = s;
      this.wrect = { x: wx0, y: wy0, w: ww, h: wh };
      if (!this.drops.length) {
        for (let i = 0; i < 26; i++) this.drops.push({ x: Math.random(), y: Math.random(), r: rr(0.5, 1.4), v: 0, stick: rr(0, 3) });
      }
    }
    updateFx(dt) {
      if (!this.rain) return;
      for (const d of this.drops) {
        d.stick -= dt;
        if (d.stick <= 0) {
          d.v = SL.approach(d.v, rr(0.02, 0.09), 2, dt);
          if (chance(dt * 0.3)) d.stick = rr(0.5, 4);
        } else d.v = SL.approach(d.v, 0, 4, dt);
        d.y += d.v * dt;
        if (d.y > 1.05) { d.y = -0.05; d.x = Math.random(); d.r = rr(0.5, 1.4); }
      }
    }
    drawBg(ctx, T) {
      const { W, H } = this;
      ctx.drawImage(this.bg, 0, 0);
      const { x, y, w, h } = this.wrect;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.drawImage(this.winSky, x, y);
      drawStars(ctx, this.stars, x, y, w, h * 0.6, T, H, this.rain ? 0.25 : 1);
      for (let k = 0; k < 3; k++) {
        const px = (((T * 0.0045 + k * 0.41) % 1.5) - 0.25) * w;
        wisp(ctx, x + px, y + h * (0.18 + k * 0.12), w * 0.22, h * 0.035, this.rain ? 0.12 : 0.08, this.rain ? '#8c7a88' : '#d9c3c0');
      }
      if (this.rain) {
        ctx.strokeStyle = 'rgba(210,200,215,0.10)';
        ctx.lineWidth = Math.max(1, H * 0.0012);
        ctx.beginPath();
        for (let i = 0; i < 40; i++) {
          const rx = ((i * 0.6180339 + Math.floor(T * 0.8 + i * 0.37) * 0.137) % 1) * w;
          const ry = (((T * 0.5 + i * 0.173) % 1) * 1.2 - 0.1) * h;
          ctx.moveTo(x + rx, y + ry);
          ctx.lineTo(x + rx - h * 0.006, y + ry + h * 0.06);
        }
        ctx.stroke();
        for (const d of this.drops) {
          const dx = x + d.x * w, dy = y + d.y * h, r = (d.r * H) / 400;
          ctx.fillStyle = 'rgba(220,210,225,0.18)';
          ctx.fillRect(dx - r * 0.25, dy - r * 8, r * 0.5, r * 8);
          ctx.fillStyle = 'rgba(235,225,240,0.4)';
          SL.ellipse(ctx, dx, dy, r, r * 1.2);
          ctx.fill();
        }
      }
      ctx.restore();
      // window frame
      const fw = H * 0.014;
      ctx.strokeStyle = '#5d4337';
      ctx.lineWidth = fw;
      ctx.strokeRect(x, y, w, h);
      ctx.lineWidth = fw * 0.6;
      ctx.beginPath();
      ctx.moveTo(x + w / 2, y);
      ctx.lineTo(x + w / 2, y + h);
      ctx.moveTo(x, y + h * 0.45);
      ctx.lineTo(x + w, y + h * 0.45);
      ctx.stroke();
      ctx.fillStyle = '#6a4c3e';
      ctx.fillRect(x - fw * 1.5, y + h + fw * 0.3, w + fw * 3, fw * 1.2);
      // curtains swaying very slowly
      for (const side of [-1, 1]) {
        const cx = side < 0 ? x - fw : x + w + fw;
        const cw = w * 0.2;
        const sway = N(T * 0.05 + side * 9) * cw * 0.12;
        ctx.beginPath();
        ctx.moveTo(cx - side * cw * 0.15, y - fw * 2);
        ctx.lineTo(cx + side * cw * 0.85, y - fw * 2);
        ctx.quadraticCurveTo(cx + side * cw * 0.3 + sway, y + h * 0.55, cx + side * cw * 0.55 + sway * 1.5, y + h * 1.12);
        ctx.lineTo(cx - side * cw * 0.25 + sway, y + h * 1.12);
        ctx.closePath();
        const g = ctx.createLinearGradient(cx - cw, 0, cx + cw, 0);
        g.addColorStop(0, '#6e4651');
        g.addColorStop(0.5, '#86596a');
        g.addColorStop(1, '#6e4651');
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(40,20,30,0.25)';
        ctx.lineWidth = H * 0.002;
        for (let k = 1; k < 4; k++) {
          ctx.beginPath();
          ctx.moveTo(cx + side * cw * 0.2 * k, y);
          ctx.lineTo(cx + side * cw * 0.2 * k + sway * k * 0.4, y + h * 1.1);
          ctx.stroke();
        }
      }
      ctx.fillStyle = '#4a3229';
      ctx.fillRect(x - w * 0.26, y - fw * 2.6, w * 1.52, fw * 0.8);
      // string lights
      const gx0 = 0.03 * W, gx1 = 0.58 * W, gy = 0.055 * H;
      ctx.strokeStyle = 'rgba(30,20,25,0.7)';
      ctx.lineWidth = Math.max(1, H * 0.0018);
      ctx.beginPath();
      for (let i = 0; i <= 30; i++) {
        const t = i / 30;
        const px = lerp(gx0, gx1, t), py = gy + Math.sin(Math.PI * t) * H * 0.05;
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.stroke();
      this.bulbPos = [];
      for (const b of this.bulbs) {
        const px = lerp(gx0, gx1, b.u), py = gy + Math.sin(Math.PI * b.u) * H * 0.05 + H * 0.008;
        this.bulbPos.push([px, py, b]);
        ctx.fillStyle = b.c;
        SL.ellipse(ctx, px, py, H * 0.0055, H * 0.008);
        ctx.fill();
      }
    }
    lights(T, g) {
      const H = this.H, out = [];
      const lp = this.lampPos;
      out.push({ x: lp.x, y: lp.y, r: H * 0.6, c: '#ffae66', a: 0.26 + 0.05 * g.breath });
      out.push({ x: lp.x, y: lp.y, r: H * 0.09, c: '#ffd9a0', a: 0.4 });
      for (const [px, py, b] of this.bulbPos || []) {
        out.push({ x: px, y: py, r: H * 0.035, c: b.c, a: 0.22 + 0.16 * Math.sin(T * b.sp + b.ph) });
      }
      const { x, y, w, h } = this.wrect;
      out.push({ x: x + w / 2, y: y + h * 0.6, r: H * 0.42, c: '#d8c3b0', a: this.rain ? 0.05 : 0.08 });
      return out;
    }
  }

  // ======================= MEADOW =======================
  class Tree {
    constructor(x, z, side) {
      this.kind = 'tree'; this.x = x; this.z = z; this.side = side; this.avoid = [0.05, 0.05];
      this.blobs = [[0, -5.3, 1.9], [-1.4, -4.7, 1.4], [1.35, -4.8, 1.5], [-0.6, -6.4, 1.4], [0.9, -6.2, 1.3], [-1.9, -5.6, 1.0], [1.9, -5.7, 1.0]];
      this.seed = rr(0, 100);
    }
    attach(sc) {
      const p = sc.project(this.x, this.z);
      return { x: p.X + this.side * 0.18 * p.u, y: p.Y - 2.6 * p.u, u: p.u, Y: p.Y };
    }
    drawBack(ctx, sc, T) {
      const p = sc.project(this.x, this.z), u = p.u, X = p.X, Y = p.Y;
      ctx.fillStyle = '#2b201c';
      ctx.beginPath();
      ctx.moveTo(X - 0.3 * u, Y);
      ctx.quadraticCurveTo(X - 0.15 * u, Y - 2.5 * u, X - 0.14 * u, Y - 4.6 * u);
      ctx.lineTo(X + 0.14 * u, Y - 4.6 * u);
      ctx.quadraticCurveTo(X + 0.15 * u, Y - 2.5 * u, X + 0.3 * u, Y);
      ctx.fill();
      const sw = N(T * 0.08 + this.seed) * 0.12 * u;
      for (const [dx, dy, r] of this.blobs) {
        const bx = X + dx * u + sw * (-dy / 6), by = Y + dy * u;
        const g = ctx.createRadialGradient(bx - r * 0.3 * u, by - r * 0.4 * u, 0, bx, by, r * u);
        g.addColorStop(0, '#36402f');
        g.addColorStop(1, '#1d241b');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bx, by, r * u, 0, TAU);
        ctx.fill();
      }
    }
  }

  class Hammock {
    constructor(a, b) {
      this.kind = 'hammock'; this.a = a; this.b = b; this.busy = null;
      this.x = (a.x + b.x) / 2; this.z = a.z + 0.003;
    }
    swing(T) {
      const occ = this.busy && this.busy.mount === this;
      return Math.sin((T * TAU) / 7.5) * (occ ? 1 : 0.5);
    }
    anchor(T, sc) {
      const s = this.swing(T);
      return { x: this.x + sc.xu(this.z, s * 0.14), z: this.z, elev: 1.25, tilt: s * 0.045 };
    }
    geo(sc, T) {
      const A = this.a.attach(sc), B = this.b.attach(sc);
      const p = sc.project(this.x, this.z), u = p.u;
      const s = this.swing(T) * 0.14 * u;
      const ea = { x: A.x + (B.x - A.x) * 0.16, y: p.Y - 1.75 * u };
      const eb = { x: B.x - (B.x - A.x) * 0.16, y: p.Y - 1.75 * u };
      return { A, B, ea, eb, mx: (ea.x + eb.x) / 2 + s, Y: p.Y, u };
    }
    drawBack(ctx, sc, T) {
      const { A, B, ea, eb, mx, Y, u } = this.geo(sc, T);
      ctx.strokeStyle = '#a58d74';
      ctx.lineWidth = 0.05 * u;
      ctx.beginPath();
      ctx.moveTo(A.x, A.y); ctx.lineTo(ea.x, ea.y);
      ctx.moveTo(B.x, B.y); ctx.lineTo(eb.x, eb.y);
      ctx.stroke();
      ctx.fillStyle = '#6e4a40';
      ctx.beginPath();
      ctx.moveTo(ea.x, ea.y);
      ctx.quadraticCurveTo(mx, Y - 2.1 * u, eb.x, eb.y);
      ctx.quadraticCurveTo(mx, Y - 0.5 * u, ea.x, ea.y);
      ctx.fill();
    }
    drawFront(ctx, sc, T) {
      const { ea, eb, mx, Y, u } = this.geo(sc, T);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(ea.x, ea.y);
      ctx.quadraticCurveTo(mx, Y - 1.35 * u, eb.x, eb.y);
      ctx.quadraticCurveTo(mx, Y - 0.45 * u, ea.x, ea.y);
      ctx.closePath();
      ctx.fillStyle = '#d9c3a5';
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = '#b06b55';
      const span = eb.x - ea.x;
      for (let i = 0; i < 9; i += 2) ctx.fillRect(ea.x + (span * i) / 9, Y - 3 * u, span / 9, 4 * u);
      const g = ctx.createLinearGradient(0, Y - 1.4 * u, 0, Y - 0.5 * u);
      g.addColorStop(0, 'rgba(255,240,220,0.15)');
      g.addColorStop(1, 'rgba(40,20,20,0.35)');
      ctx.fillStyle = g;
      ctx.fillRect(ea.x, Y - 2 * u, span, 2 * u);
      ctx.restore();
    }
  }

  class Fence {
    constructor(x, z) { this.kind = 'fence'; this.x = x; this.z = z; this.busy = null; this.avoid = [0.1, 0.06]; }
    drawBack(ctx, sc) {
      const p = sc.project(this.x, this.z), u = p.u, X = p.X, Y = p.Y;
      ctx.fillStyle = '#5a4335';
      for (const dx of [-1.1, 0, 1.1]) {
        SL.roundRect(ctx, X + dx * u - 0.09 * u, Y - 1.15 * u, 0.18 * u, 1.15 * u, 0.05 * u);
        ctx.fill();
      }
      for (const yy of [0.8, 0.42]) {
        SL.roundRect(ctx, X - 1.4 * u, Y - yy * u - 0.07 * u, 2.8 * u, 0.13 * u, 0.05 * u);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,230,200,0.12)';
      ctx.fillRect(X - 1.4 * u, Y - 0.87 * u, 2.8 * u, 0.03 * u);
    }
  }

  class Meadow extends Scene {
    constructor() {
      super('meadow');
      this.floorTop = 0.6; this.floorBot = 0.985;
      this.sBack = 0.7; this.sFront = 1.15;
      this.walk = { x: [0.08, 0.92], z: [0.3, 0.92] };
      this.tint = '#978aa2';
      this.stars = makeStars(150, 0.55);
      this.flies = [];
      for (let i = 0; i < 22; i++) this.flies.push({ x: Math.random(), y: rr(0.45, 0.95), ph: rr(0, TAU), sp: rr(0.25, 0.6), seed: rr(0, 300) });
      const tl = new Tree(0.63, 0.18, 1), tr = new Tree(0.91, 0.18, -1);
      this.props = [tl, tr, new Hammock(tl, tr), new Fence(0.3, 0.5)];
      this.activities = ['hammock', 'sheep', 'stargaze', 'firefly'];
      this.mx = rr(0.12, 0.3);
    }
    build() {
      const { W, H } = this;
      const c = SL.makeCanvas(W, H), x = c.getContext('2d');
      const ft = this.floorTop * H;
      x.fillStyle = vgrad(x, 0, ft, [[0, '#140e1f'], [0.45, '#271b34'], [0.8, '#4b3046'], [1, '#6a4448']]);
      x.fillRect(0, 0, W, ft + 2);
      drawMoon(x, this.mx * W, 0.17 * H, 0.055 * H, true);
      const hill = (base, amp, col, seed) => {
        x.fillStyle = col;
        x.beginPath();
        x.moveTo(0, H);
        for (let i = 0; i <= 80; i++) {
          const t = i / 80;
          x.lineTo(t * W, base * H - (N(t * 3 + seed) * 0.5 + 0.5) * amp * H);
        }
        x.lineTo(W, H);
        x.fill();
      };
      hill(0.57, 0.08, '#30233a', 10);
      hill(0.6, 0.05, '#272030', 40);
      x.fillStyle = vgrad(x, ft, H, [[0, '#2c3126'], [1, '#1c2019']]);
      x.fillRect(0, ft, W, H - ft);
      // grass tufts and tiny flowers
      for (let i = 0; i < 160; i++) {
        const z = Math.random(), p = this.project(Math.random() * 1.2 - 0.1, z);
        x.strokeStyle = SL.rgba(chance(0.5) ? '#3a4331' : '#1a1f17', 0.8);
        x.lineWidth = Math.max(1, p.u * 0.03);
        for (let k = 0; k < 5; k++) {
          const a = -Math.PI / 2 + rr(-0.6, 0.6);
          x.beginPath();
          x.moveTo(p.X, p.Y);
          x.lineTo(p.X + Math.cos(a) * p.u * 0.35, p.Y + Math.sin(a) * p.u * 0.35);
          x.stroke();
        }
        if (chance(0.18)) {
          x.fillStyle = SL.rgba(pick(['#e8d5c8', '#e2c4d0', '#efe2b8']), 0.6);
          x.beginPath();
          x.arc(p.X, p.Y - p.u * 0.35, p.u * 0.06, 0, TAU);
          x.fill();
        }
      }
      this.bg = c;
      this.grass = [];
      for (let i = 0; i < 260; i++) this.grass.push({ x: Math.random(), h: rr(0.03, 0.1), w: rr(0.003, 0.006), s: rr(0, 50), c: pick(['#1b2118', '#232a1f', '#161b14']) });
    }
    updateFx(dt, T) {
      for (const f of this.flies) {
        f.x += N(T * 0.05 + f.seed) * 0.012 * dt;
        f.y += N(T * 0.05 + f.seed + 90) * 0.008 * dt;
        if (f.x < -0.05) f.x = 1.05; if (f.x > 1.05) f.x = -0.05;
        f.y = clamp(f.y, 0.4, 0.98);
      }
    }
    drawBg(ctx, T) {
      const { W, H } = this;
      ctx.drawImage(this.bg, 0, 0);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, this.floorTop * H * 0.9);
      ctx.clip();
      drawStars(ctx, this.stars, 0, 0, W, H, T, H);
      ctx.restore();
      for (let k = 0; k < 4; k++) {
        const px = (((T * 0.0025 + k * 0.31) % 1.6) - 0.3) * W;
        wisp(ctx, px, H * (0.12 + k * 0.08), W * 0.18, H * 0.02, 0.06, '#d9c0c8');
      }
    }
    drawFg(ctx, T) {
      const { W, H } = this;
      for (const g of this.grass) {
        const bx = g.x * W, by = H * 1.01;
        const bend = N(T * 0.12 + g.x * 3) * 0.5 + N(T * 0.4 + g.s) * 0.12;
        const h = g.h * H;
        ctx.strokeStyle = g.c;
        ctx.lineWidth = g.w * H;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx + bend * h * 0.2, by - h * 0.6, bx + bend * h * 0.55, by - h);
        ctx.stroke();
      }
    }
    lights(T, g) {
      const { W, H } = this, out = [];
      out.push({ x: this.mx * W, y: 0.17 * H, r: H * 0.32, c: '#efdcc0', a: 0.15 + 0.04 * g.breath });
      for (const f of this.flies) {
        const p = Math.max(0, Math.sin(T * f.sp + f.ph));
        const a = p * p;
        out.push({ x: f.x * W, y: f.y * H, r: H * 0.03, c: '#ffd98a', a: a * 0.45 });
        out.push({ x: f.x * W, y: f.y * H, r: H * 0.006, c: '#fff1c4', a: a * 0.9 });
      }
      return out;
    }
  }

  // ======================= CAMPFIRE =======================
  class Fire {
    constructor(x, z) { this.kind = 'fire'; this.x = x; this.z = z; this.avoid = [0.12, 0.1]; }
    drawBack(ctx, sc) {
      const p = sc.project(this.x, this.z), u = p.u, X = p.X, Y = p.Y;
      for (let i = 0; i < 9; i++) {
        const a = Math.PI + (i / 8) * Math.PI;
        ctx.fillStyle = i % 2 ? '#4a3d3a' : '#564743';
        SL.ellipse(ctx, X + Math.cos(a) * 1.05 * u, Y + Math.sin(a) * 0.32 * u, 0.28 * u, 0.2 * u);
        ctx.fill();
      }
      ctx.fillStyle = '#4a3020';
      for (const r of [-0.35, 0.35]) {
        ctx.save();
        ctx.translate(X, Y - 0.15 * u);
        ctx.rotate(r);
        SL.roundRect(ctx, -0.9 * u, -0.12 * u, 1.8 * u, 0.24 * u, 0.12 * u);
        ctx.fill();
        ctx.restore();
      }
    }
    drawFront(ctx, sc, T) {
      this.drawFlames(ctx, sc, T);
      this.drawFrontStones(ctx, sc);
    }
    drawFlames(ctx, sc, T, k = 1) {
      const p = sc.project(this.x, this.z), u = p.u * k, X = p.X, Y = p.Y - 0.2 * p.u;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const tongues = [[-0.42, 1.3, '#ff7a3a'], [0.4, 1.4, '#ff8a3e'], [0, 2.1, '#ff9a48'], [-0.2, 1.6, '#ffb45a'], [0.2, 1.7, '#ffb45a'], [0, 1.1, '#ffe0a0']];
      tongues.forEach(([dx, hh, col], k) => {
        const h = (hh + 0.45 * N(T * 1.1 + k * 7.3)) * u;
        const sw = N(T * 0.8 + k * 3.1) * 0.3 * u;
        const w = (k === 5 ? 0.22 : 0.36) * u;
        const g = ctx.createLinearGradient(0, Y, 0, Y - h);
        g.addColorStop(0, SL.rgba(col, 0.75));
        g.addColorStop(0.6, SL.rgba(col, 0.35));
        g.addColorStop(1, SL.rgba(col, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(X + dx * u - w, Y);
        ctx.quadraticCurveTo(X + dx * u - w * 0.8 + sw * 0.4, Y - h * 0.55, X + dx * u + sw, Y - h);
        ctx.quadraticCurveTo(X + dx * u + w * 0.8 + sw * 0.4, Y - h * 0.55, X + dx * u + w, Y);
        ctx.closePath();
        ctx.fill();
      });
      ctx.restore();
    }
    drawFrontStones(ctx, sc) {
      const p = sc.project(this.x, this.z), u = p.u, X = p.X;
      for (let i = 0; i < 7; i++) {
        const a = (i / 6) * Math.PI;
        ctx.fillStyle = i % 2 ? '#5d4b45' : '#6a5650';
        SL.ellipse(ctx, X + Math.cos(a) * 1.1 * u, p.Y + Math.sin(a) * 0.3 * u, 0.3 * u, 0.22 * u);
        ctx.fill();
      }
    }
  }

  class Log {
    constructor(x, z) { this.kind = 'log'; this.x = x; this.z = z; this.busy = null; this.avoid = [0.09, 0.06]; }
    anchor() { return { x: this.x, z: this.z, elev: 0.5, tilt: 0 }; }
    drawBack(ctx, sc) {
      const p = sc.project(this.x, this.z), u = p.u, X = p.X, Y = p.Y;
      const g = ctx.createLinearGradient(0, Y - 0.6 * u, 0, Y);
      g.addColorStop(0, '#6e4d36');
      g.addColorStop(1, '#3f2a1e');
      ctx.fillStyle = g;
      SL.roundRect(ctx, X - 1.3 * u, Y - 0.6 * u, 2.6 * u, 0.6 * u, 0.3 * u);
      ctx.fill();
      ctx.strokeStyle = 'rgba(30,18,12,0.4)';
      ctx.lineWidth = 0.03 * u;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.moveTo(X - 1.1 * u + i * 0.45 * u, Y - 0.45 * u);
        ctx.lineTo(X - 0.8 * u + i * 0.45 * u, Y - 0.45 * u);
        ctx.stroke();
      }
      ctx.fillStyle = '#9a7a5a';
      SL.ellipse(ctx, X - 1.3 * u, Y - 0.3 * u, 0.14 * u, 0.3 * u);
      ctx.fill();
    }
  }

  class Tent {
    constructor(x, z) { this.kind = 'tent'; this.x = x; this.z = z; this.avoid = [0.12, 0.08]; }
    drawBack(ctx, sc) {
      const p = sc.project(this.x, this.z), u = p.u, X = p.X, Y = p.Y;
      ctx.fillStyle = '#7d6048';
      ctx.beginPath();
      ctx.moveTo(X - 2.4 * u, Y);
      ctx.lineTo(X, Y - 3.0 * u);
      ctx.lineTo(X + 2.4 * u, Y);
      ctx.fill();
      ctx.fillStyle = '#5e4534';
      ctx.beginPath();
      ctx.moveTo(X, Y - 3.0 * u);
      ctx.lineTo(X + 2.4 * u, Y);
      ctx.lineTo(X + 1.0 * u, Y);
      ctx.fill();
      ctx.fillStyle = '#c98a4e';
      ctx.beginPath();
      ctx.moveTo(X - 0.7 * u, Y);
      ctx.lineTo(X, Y - 1.9 * u);
      ctx.lineTo(X + 0.7 * u, Y);
      ctx.fill();
      this.glowAt = { x: X, y: Y - 0.7 * u, u };
    }
  }

  class Campfire extends Scene {
    constructor() {
      super('campfire');
      this.floorTop = 0.58; this.floorBot = 0.985;
      this.sBack = 0.72; this.sFront = 1.15;
      this.walk = { x: [0.1, 0.9], z: [0.3, 0.92] };
      this.tint = '#806c76';
      this.stars = makeStars(220, 0.5);
      this.embers = [];
      this.fire = new Fire(0.5, 0.42);
      this.props = [this.fire, new Log(0.26, 0.5), new Log(0.75, 0.55), new Tent(0.14, 0.1)];
      this.activities = ['logSit', 'fireNap'];
      this.weights = { wander: 0.6, nap: 0.6 };
      this.napZ = [0.66, 0.9];
    }
    build() {
      const { W, H } = this;
      const c = SL.makeCanvas(W, H), x = c.getContext('2d');
      const ft = this.floorTop * H;
      x.fillStyle = vgrad(x, 0, ft, [[0, '#0e0a13'], [0.7, '#1f1622'], [1, '#2e2027']]);
      x.fillRect(0, 0, W, ft + 2);
      // faint Milky Way
      x.save();
      x.translate(W * 0.5, H * 0.2);
      x.rotate(-0.35);
      const mw = x.createLinearGradient(0, -H * 0.08, 0, H * 0.08);
      mw.addColorStop(0, 'rgba(230,200,210,0)');
      mw.addColorStop(0.5, 'rgba(230,200,210,0.06)');
      mw.addColorStop(1, 'rgba(230,200,210,0)');
      x.fillStyle = mw;
      x.fillRect(-W, -H * 0.08, W * 2, H * 0.16);
      x.fillStyle = 'rgba(255,240,230,0.5)';
      for (let i = 0; i < 400; i++) {
        x.globalAlpha = rr(0.1, 0.5);
        x.fillRect(rr(-W, W), rr(-1, 1) * rr(0, 1) * H * 0.07, 1, 1);
      }
      x.restore();
      const pines = (base, hmin, hmax, col, gap) => {
        x.fillStyle = col;
        let px = -W * 0.05;
        while (px < W * 1.05) {
          const h = rr(hmin, hmax) * H, w = h * 0.42;
          const by = base * H;
          for (let t = 0; t < 3; t++) {
            const ty = by - (h * t) / 3.2;
            const tw = w * (1 - t * 0.25);
            x.beginPath();
            x.moveTo(px - tw / 2, ty);
            x.lineTo(px, ty - h * 0.5);
            x.lineTo(px + tw / 2, ty);
            x.fill();
          }
          x.fillRect(px - w * 0.05, by - h * 0.05, w * 0.1, h * 0.1);
          px += w * rr(gap, gap + 0.4);
        }
      };
      pines(0.6, 0.12, 0.2, '#171119', 0.45);
      pines(0.62, 0.15, 0.27, '#110c12', 0.55);
      x.fillStyle = vgrad(x, ft, H, [[0, '#2a1f1b'], [1, '#191210']]);
      x.fillRect(0, ft, W, H - ft);
      const fp = this.project(this.fire.x, this.fire.z);
      x.save();
      x.translate(fp.X, fp.Y);
      x.scale(1, 0.32);
      const cg = x.createRadialGradient(0, 0, 0, 0, 0, W * 0.38);
      cg.addColorStop(0, 'rgba(90,65,50,0.7)');
      cg.addColorStop(1, 'rgba(90,65,50,0)');
      x.fillStyle = cg;
      x.beginPath();
      x.arc(0, 0, W * 0.38, 0, TAU);
      x.fill();
      x.restore();
      for (let i = 0; i < 40; i++) {
        const p = this.project(Math.random(), Math.random());
        x.fillStyle = SL.rgba(pick(['#4a3a33', '#3a2d27']), 0.8);
        SL.ellipse(x, p.X, p.Y, p.u * rr(0.05, 0.14), p.u * rr(0.03, 0.07));
        x.fill();
      }
      this.bg = c;
    }
    updateFx(dt, T) {
      if (this.embers.length < 30 && chance(dt * 2.5)) {
        const p = this.project(this.fire.x, this.fire.z);
        this.embers.push({ x: (p.X + rr(-0.4, 0.4) * p.u) / this.W, y: (p.Y - 1.2 * p.u) / this.H, vy: rr(0.025, 0.05), life: rr(2.5, 4.5), age: 0, s: rr(0, 100) });
      }
      for (const e of this.embers) {
        e.age += dt;
        e.y -= e.vy * dt;
        e.x += N(T * 0.6 + e.s) * 0.01 * dt;
      }
      this.embers = this.embers.filter((e) => e.age < e.life);
    }
    drawBg(ctx, T) {
      const { W, H } = this;
      ctx.drawImage(this.bg, 0, 0);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, H * 0.52);
      ctx.clip();
      drawStars(ctx, this.stars, 0, 0, W, H, T, H);
      ctx.restore();
    }
    lights(T, g) {
      const { W, H } = this, out = [];
      const p = this.project(this.fire.x, this.fire.z);
      const f = 0.85 + 0.15 * N(T * 2.2) + 0.05 * g.breath;
      out.push({ x: p.X, y: p.Y - p.u, r: H * 0.85, c: '#ff9a4d', a: 0.36 * f });
      out.push({ x: p.X, y: p.Y - p.u, r: H * 0.18, c: '#ffc277', a: 0.35 * f });
      const t = this.prop('tent').glowAt;
      if (t) out.push({ x: t.x, y: t.y, r: t.u * 3, c: '#ffb066', a: 0.22 });
      for (const e of this.embers) {
        const a = Math.sin(Math.PI * (e.age / e.life));
        out.push({ x: e.x * W, y: e.y * H, r: H * 0.006, c: '#ffcf80', a: a * 0.9 });
        out.push({ x: e.x * W, y: e.y * H, r: H * 0.02, c: '#ff9a4d', a: a * 0.25 });
      }
      return out;
    }
  }

  // ======================= CLOUDS =======================
  // Illustrated cloud bank: rows of overlapping opaque puffs, horizontally seamless
  function cloudBank(w, h, rows) {
    const c = SL.makeCanvas(w, h), x = c.getContext('2d');
    for (const row of rows) {
      const y = row.y * h, r = row.r * h;
      const bumps = [];
      let px = 0;
      while (px < w) {
        bumps.push([px, y + rr(-0.35, 0.35) * r, r * rr(0.75, 1.25)]);
        px += r * rr(0.7, 1.1);
      }
      const g = x.createLinearGradient(0, y - r * 1.3, 0, h);
      g.addColorStop(0, row.light);
      g.addColorStop(Math.min(0.99, (r * 1.6) / (h - y + r * 1.3)), row.dark);
      g.addColorStop(1, row.deep || row.dark);
      x.fillStyle = g;
      x.fillRect(0, y, w, h - y);
      for (const [bx, by, br] of bumps) {
        for (const dx of [0, -w, w]) {
          const cx = bx + dx;
          if (cx + br < 0 || cx - br > w) continue;
          x.beginPath();
          x.arc(cx, by, br, 0, TAU);
          x.fill();
        }
      }
      // moonlight on the crests
      for (const [bx, by, br] of bumps) {
        for (const dx of [0, -w, w]) {
          const cx = bx + dx;
          if (cx + br < 0 || cx - br > w) continue;
          const hg = x.createRadialGradient(cx - br * 0.25, by - br * 0.55, 0, cx - br * 0.25, by - br * 0.55, br * 0.9);
          hg.addColorStop(0, SL.rgba(row.light, 0.55));
          hg.addColorStop(1, SL.rgba(row.light, 0));
          x.fillStyle = hg;
          x.beginPath();
          x.arc(cx, by, br, 0, TAU);
          x.fill();
        }
      }
      x.fillStyle = g;
    }
    return c;
  }

  class CloudPillow {
    constructor(x, z) {
      this.kind = 'pillow'; this.x = x; this.z = z; this.busy = null; this.avoid = [0.1, 0.07];
      this.puffs = [];
      for (let i = 0; i < 9; i++) this.puffs.push([rr(-1.3, 1.3), rr(-0.5, 0), rr(0.45, 0.75)]);
      this.puffs.sort((a, b) => a[1] - b[1]);
    }
    anchor() { return { x: this.x, z: this.z, elev: 0.55, tilt: 0 }; }
    drawPuffs(ctx, sc, front) {
      const p = sc.project(this.x, this.z), u = p.u;
      for (const [dx, dy, r] of this.puffs) {
        if (front !== dy > -0.25) continue;
        const px = p.X + dx * u, py = p.Y - 0.4 * u + dy * u;
        const g = ctx.createRadialGradient(px - r * 0.2 * u, py - r * 0.4 * u, 0, px, py, r * u);
        g.addColorStop(0, '#f1dcd9');
        g.addColorStop(0.75, '#cfaeb7');
        g.addColorStop(1, '#b8949f');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r * u, 0, TAU);
        ctx.fill();
      }
    }
    drawBack(ctx, sc) { this.drawPuffs(ctx, sc, false); }
    drawFront(ctx, sc) { this.drawPuffs(ctx, sc, true); }
  }

  class Clouds extends Scene {
    constructor() {
      super('clouds');
      this.floorTop = 0.62; this.floorBot = 0.98;
      this.sBack = 0.75; this.sFront = 1.12;
      this.walk = { x: [0.12, 0.88], z: [0.25, 0.9] };
      this.tint = '#a9929f';
      this.stars = makeStars(130, 0.5);
      this.lanterns = [];
      this.nextLantern = 3;
      this.props = [new CloudPillow(0.28, 0.42), new CloudPillow(0.74, 0.6)];
      this.activities = ['float', 'pillowNap', 'lanternWatch'];
      this.mx = rr(0.62, 0.82);
    }
    build() {
      const { W, H } = this;
      const c = SL.makeCanvas(W, H), x = c.getContext('2d');
      x.fillStyle = vgrad(x, 0, H, [[0, '#170f24'], [0.3, '#2b1b39'], [0.5, '#4e3150'], [0.62, '#7a4b5e'], [1, '#8a5a66']]);
      x.fillRect(0, 0, W, H);
      drawMoon(x, this.mx * W, 0.16 * H, 0.06 * H, true);
      this.bg = c;
      this.far = cloudBank(W * 2, H * 0.3, [{ y: 0.55, r: 0.09, light: '#6f4a60', dark: '#4a2f47' }]);
      this.near = cloudBank(W * 2, H * 0.3, [{ y: 0.6, r: 0.11, light: '#94687e', dark: '#664359' }]);
      this.sea = cloudBank(W * 2, H * 0.52, [
        { y: 0.16, r: 0.07, light: '#c9a6b2', dark: '#8e6b80' },
        { y: 0.36, r: 0.1, light: '#d6b5bd', dark: '#957186', deep: '#7a5a70' },
        { y: 0.62, r: 0.14, light: '#e0c1c6', dark: '#9d798d', deep: '#7e5d73' },
      ]);
    }
    updateFx(dt) {
      this.nextLantern -= dt;
      if (this.nextLantern <= 0 && this.lanterns.length < 7) {
        this.nextLantern = rr(9, 20);
        this.lanterns.push({ x: rr(0.05, 0.95), y: 1.05, s: rr(0.6, 1.1), v: rr(0.008, 0.014), seed: rr(0, 100) });
      }
      for (const l of this.lanterns) l.y -= l.v * dt * l.s;
      this.lanterns = this.lanterns.filter((l) => l.y > -0.1);
    }
    strip(ctx, img, y, speed, T) {
      const w = img.width;
      const off = ((T * speed * this.W) % w + w) % w;
      ctx.drawImage(img, -off, y);
      ctx.drawImage(img, w - off, y);
    }
    drawBg(ctx, T) {
      const { W, H } = this;
      ctx.drawImage(this.bg, 0, 0);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, H * 0.55);
      ctx.clip();
      drawStars(ctx, this.stars, 0, 0, W, H, T, H);
      ctx.restore();
      this.strip(ctx, this.far, H * 0.36, 0.002, T);
      this.drawLanterns(ctx, T, true);
      this.strip(ctx, this.near, H * 0.42, 0.004, T);
      this.strip(ctx, this.sea, H * 0.54, 0.0015, T);
    }
    drawLanterns(ctx, T, far) {
      const { W, H } = this;
      for (const l of this.lanterns) {
        if (far !== l.s < 0.8) continue;
        const lx = l.x * W + N(T * 0.1 + l.seed) * W * 0.02, ly = l.y * H, s = H * 0.022 * l.s;
        const g = ctx.createLinearGradient(0, ly - s, 0, ly + s);
        g.addColorStop(0, '#ffd59a');
        g.addColorStop(1, '#e99b5a');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(lx - s * 0.55, ly - s);
        ctx.lineTo(lx + s * 0.55, ly - s);
        ctx.quadraticCurveTo(lx + s * 0.85, ly, lx + s * 0.45, ly + s);
        ctx.lineTo(lx - s * 0.45, ly + s);
        ctx.quadraticCurveTo(lx - s * 0.85, ly, lx - s * 0.55, ly - s);
        ctx.fill();
        l.px = lx; l.py = ly; l.ps = s;
      }
    }
    drawFg(ctx, T) { this.drawLanterns(ctx, T, false); }
    lights(T, g) {
      const { W, H } = this, out = [];
      out.push({ x: this.mx * W, y: 0.16 * H, r: H * 0.35, c: '#f2dcc2', a: 0.16 + 0.04 * g.breath });
      out.push({ x: W * 0.5, y: H * 0.75, r: H * 0.7, c: '#e8b8a8', a: 0.06 });
      for (const l of this.lanterns) {
        if (l.px == null) continue;
        out.push({ x: l.px, y: l.py, r: l.ps * 5, c: '#ffb066', a: 0.35 });
        out.push({ x: l.px, y: l.py, r: l.ps * 1.4, c: '#ffe2b0', a: 0.4 });
      }
      return out;
    }
  }

  class RainyBedroom extends Bedroom {
    constructor() { super(true); }
  }

  // exposed so other art styles (js/drawn.js) can reuse the scene logic
  SL._classes = { Scene, Bed, Beanbag, Bedroom, RainyBedroom, Tree, Hammock, Fence, Meadow, Fire, Log, Tent, Campfire, CloudPillow, Clouds };
  SL.SCENES = { bedroom: Bedroom, rainy: RainyBedroom, meadow: Meadow, campfire: Campfire, clouds: Clouds };
  // Shown in the scene picker
  SL.SCENE_INFO = [
    { key: 'bedroom', title: 'Cozy bedroom', sound: 'Soft room tone' },
    { key: 'rainy', title: 'Rainy night', sound: 'Rain on the window' },
    { key: 'meadow', title: 'Night meadow', sound: 'Breeze and crickets' },
    { key: 'campfire', title: 'Campfire', sound: 'Crackling fire' },
    { key: 'clouds', title: 'Above the clouds', sound: 'Airy hush, more lullaby' },
  ];
})(window.SL);
