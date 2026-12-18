// "Hand-drawn" art style: the same five scenes, behaviours, particles and sounds as the classic
// style, but drawn with hand-painted sprites (backgrounds, props and plushies) cut out of
// AI-generated illustrations. Faces, flames, rain, fireflies, embers and lanterns stay in code
// so they keep animating; lighting and breathing work exactly as in the classic scenes.
(function (SL) {
  'use strict';
  const C = SL._classes;
  const N = (x) => SL.noise(x);
  const { rr, clamp } = SL;

  // ——— assets ———
  const FILES = [
    'bg-bedroom', 'bg-rainy', 'bg-meadow', 'bg-campfire', 'bg-clouds',
    'bed', 'beanbag', 'log', 'fire', 'pillow', 'tree', 'fence', 'grass',
    'paw', 'plush-bear', 'plush-bunny', 'plush-cat', 'plush-tuft',
  ].map((n) => n + '.webp');
  const IMG = {};
  SL.drawnReady = Promise.all(FILES.map((f) => new Promise((res) => {
    const i = new Image();
    i.onload = res;
    i.onerror = res;
    i.src = 'assets/drawn/' + f;
    IMG[f.replace(/\.\w+$/, '')] = i;
  })));
  const has = (n) => IMG[n] && IMG[n].naturalWidth > 0;
  const ready = () => FILES.every((f) => has(f.replace(/\.\w+$/, '')));

  // Where things are inside each painting (fractions of the image), measured on the art
  const ART = {
    bedroom: { floor: 0.668, win: [0.137, 0.05, 0.42, 0.46], lamp: [0.924, 0.41], garland: [0.06, 0.95, 0.026] },
    rainy: { floor: 0.634, win: [0.078, 0.0, 0.43, 0.434], lamp: [0.924, 0.373] },
    meadow: { floor: 0.64, moon: [0.207, 0.174] },
    campfire: { floor: 0.625, tent: [0.115, 0.52] },
    clouds: { floor: 0.61, moon: [0.84, 0.18] },
    plush: {
      bear: { bodyW: 0.9892, bottom: 0.9938, cx: 0.4988 },
      bunny: { bodyW: 0.9705, bottom: 0.9866, cx: 0.4982 },
      cat: { bodyW: 0.9711, bottom: 0.9819, cx: 0.4982 },
      tuft: { bodyW: 0.97, bottom: 0.9818, cx: 0.4981 },
    },
    treeTrunkX: 0.4993,
  };

  // ——— plushies ———
  const plushCache = {};
  function plushSprite(kind) {
    if (plushCache[kind]) return plushCache[kind];
    const im = IMG['plush-' + kind], m = ART.plush[kind];
    const W = im.naturalWidth, H = im.naturalHeight;
    const c = SL.makeCanvas(W, H);
    c.getContext('2d').drawImage(im, 0, 0);
    const R = (W * m.bodyW) / 2;
    const bottom = H * m.bottom;
    const paw = (w, h) => {
      const k = SL.makeCanvas(w, h);
      k.getContext('2d').drawImage(IMG.paw, 0, 0, w, h);
      return k;
    };
    return (plushCache[kind] = { canvas: c, cx: W * m.cx, cy: bottom - R * 0.96, R, arm: paw(R * 0.4, R * 0.5), foot: paw(R * 0.55, R * 0.4) });
  }
  const classicBuild = SL.buildPlush;
  SL.buildPlush = (spec) => (spec.drawn ? plushSprite(spec.drawn) : classicBuild(spec));

  SL.DRAWN_CAST = [
    { name: 'Cloud (drawn)', drawn: 'bear', size: 1.0 },
    { name: 'Lilac (drawn)', drawn: 'bunny', size: 0.92 },
    { name: 'Flake (drawn)', drawn: 'cat', size: 0.88 },
    { name: 'Crumb (drawn)', drawn: 'tuft', size: 0.86 },
    { name: 'Pip (drawn)', drawn: 'bear', size: 0.72 },
    { name: 'Mist (drawn)', drawn: 'tuft', size: 1.04 },
  ];

  // ——— helpers ———
  // Draw a sprite standing on the ground at (X, Y), `w` wide
  function sprite(ctx, name, X, Y, w, opts = {}) {
    const im = IMG[name];
    if (!im || !im.naturalWidth) return 0;
    const h = (w * im.naturalHeight) / im.naturalWidth;
    ctx.save();
    ctx.translate(X, Y);
    if (opts.rot) ctx.rotate(opts.rot);
    if (opts.flip) ctx.scale(-1, 1);
    ctx.drawImage(im, -w * (opts.ax != null ? opts.ax : 0.5), -h, w, h);
    ctx.restore();
    return h;
  }

  // Mixin: turns a classic scene class into its hand-drawn twin
  function drawn(Base, key, extra) {
    return class extends Base {
      constructor() {
        super();
        this.art = ART[key];
        if (extra.init) extra.init.call(this);
      }
      populate() {
        if (ready()) return super.populate(SL.DRAWN_CAST);
        SL.drawnReady.then(() => super.populate(SL.DRAWN_CAST));
      }
      build() {
        if (!ready()) { this.bg = null; SL.drawnReady.then(() => this.W && this.build()); return; }
        const { W, H } = this;
        const im = IMG['bg-' + key];
        // cover-fit the painting; the scene's floor follows the painted horizon
        const s = Math.max(W / im.naturalWidth, H / im.naturalHeight);
        const dw = im.naturalWidth * s, dh = im.naturalHeight * s;
        const ox = (W - dw) / 2, oy = (H - dh) / 2;
        const c = SL.makeCanvas(W, H);
        c.getContext('2d').drawImage(im, ox, oy, dw, dh);
        this.bg = c;
        this.ip = (fx, fy) => ({ x: ox + dw * fx, y: oy + dh * fy });
        this.floorTop = clamp((oy + dh * this.art.floor) / H, 0.5, 0.75);
        if (extra.build) extra.build.call(this);
      }
      drawBg(ctx, T, g) {
        if (this.bg) ctx.drawImage(this.bg, 0, 0);
        else { ctx.fillStyle = '#1a1220'; ctx.fillRect(0, 0, this.W, this.H); }
        if (this.bg && extra.drawBg) extra.drawBg.call(this, ctx, T, g);
      }
      drawFg(ctx, T, g) { if (this.bg && extra.drawFg) extra.drawFg.call(this, ctx, T, g); }
      lights(T, g) { return this.bg ? extra.lights.call(this, T, g) : []; }
    };
  }

  // ======================= BEDROOM (+ RAINY) =======================
  class DrawnBed extends C.Bed {
    anchor() { return { x: this.x, z: this.z, elev: 1.95, tilt: 0 }; }
    geo(sc) {
      const p = sc.project(this.x, this.z), u = p.u, w = 5.3 * u;
      const im = IMG.bed;
      return { p, u, w, h: (w * im.naturalHeight) / im.naturalWidth, X: p.X, Y: p.Y + 0.45 * u };
    }
    drawBack(ctx, sc) {
      const { X, Y, w } = this.geo(sc);
      sprite(ctx, 'bed', X, Y, w);
    }
    // when someone is in bed, redraw the lower blanket on top of them so they look tucked in
    drawFront(ctx, sc) {
      const occ = this.busy && this.busy.mount === this ? this.busy : null;
      if (!occ || occ.p.lie < 0.3) return;
      const { X, Y, w, h, u } = this.geo(sc);
      const top = Y - h * 0.5;
      const cx = sc.project(occ.x, occ.z).X;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(X - w / 2, Y);
      ctx.lineTo(X - w / 2, top + 0.15 * u);
      for (let i = 0; i <= 20; i++) {
        const xx = X - w / 2 + (w * i) / 20;
        const d = (xx - cx) / (1.3 * u);
        ctx.lineTo(xx, top - 0.35 * u * Math.exp(-d * d) + Math.sin(i * 1.3) * 0.03 * u);
      }
      ctx.lineTo(X + w / 2, Y);
      ctx.closePath();
      ctx.clip();
      sprite(ctx, 'bed', X, Y, w);
      ctx.restore();
    }
  }

  class DrawnBeanbag extends C.Beanbag {
    anchor() { return { x: this.x, z: this.z, elev: 0.75, tilt: -0.04 }; }
    drawBack(ctx, sc) {
      const p = sc.project(this.x, this.z);
      sprite(ctx, 'beanbag', p.X, p.Y + 0.15 * p.u, 2.6 * p.u);
    }
    drawFront() {}
  }

  const bedroomExtra = {
    init() {
      this.props = [new DrawnBed(0.74, 0.04), new DrawnBeanbag(0.16, 0.66)];
      this.tint = this.rain ? '#cbbcc8' : '#d6c3cc';
      this.twinkles = [];
      for (let i = 0; i < 16; i++) this.twinkles.push({ u: i / 15, ph: rr(0, 6.3), sp: rr(0.2, 0.45) });
    },
    build() {
      const [x0, y0, x1, y1] = this.art.win;
      const a = this.ip(x0, y0), b = this.ip(x1, y1);
      this.wr = { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
      if (!this.drops.length) {
        for (let i = 0; i < 30; i++) this.drops.push({ x: Math.random(), y: Math.random(), r: rr(0.5, 1.4), v: 0, stick: rr(0, 3) });
      }
    },
    drawBg(ctx, T) {
      if (!this.rain) return;
      const { x, y, w, h } = this.wr, H = this.H;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.strokeStyle = 'rgba(215,205,225,0.13)';
      ctx.lineWidth = Math.max(1, H * 0.0012);
      ctx.beginPath();
      for (let i = 0; i < 46; i++) {
        const rx = ((i * 0.6180339 + Math.floor(T * 0.8 + i * 0.37) * 0.137) % 1) * w;
        const ry = (((T * 0.5 + i * 0.173) % 1) * 1.2 - 0.1) * h;
        ctx.moveTo(x + rx, y + ry);
        ctx.lineTo(x + rx - h * 0.006, y + ry + h * 0.06);
      }
      ctx.stroke();
      for (const d of this.drops) {
        const dx = x + d.x * w, dy = y + d.y * h, r = (d.r * H) / 400;
        ctx.fillStyle = 'rgba(225,215,232,0.16)';
        ctx.fillRect(dx - r * 0.25, dy - r * 8, r * 0.5, r * 8);
        ctx.fillStyle = 'rgba(238,230,245,0.38)';
        SL.ellipse(ctx, dx, dy, r, r * 1.2);
        ctx.fill();
      }
      ctx.restore();
    },
    lights(T, g) {
      const H = this.H, out = [];
      const L = this.ip(...this.art.lamp);
      out.push({ x: L.x, y: L.y, r: H * 0.6, c: '#ffae66', a: 0.22 + 0.05 * g.breath });
      out.push({ x: L.x, y: L.y, r: H * 0.08, c: '#ffd9a0', a: 0.3 });
      if (this.art.garland) {
        const [gx0, gx1, gy] = this.art.garland;
        for (const t of this.twinkles) {
          const p = this.ip(gx0 + (gx1 - gx0) * t.u, gy);
          out.push({ x: p.x, y: p.y, r: H * 0.03, c: '#ffcf8a', a: 0.12 + 0.12 * Math.sin(T * t.sp + t.ph) });
        }
      }
      const { x, y, w, h } = this.wr;
      out.push({ x: x + w / 2, y: y + h * 0.6, r: H * 0.4, c: '#d8c3b0', a: this.rain ? 0.04 : 0.07 });
      return out;
    },
  };
  const BedroomBase = class extends C.Bedroom { constructor() { super(false); } winCenterX() { return this.wr ? (this.wr.x + this.wr.w / 2) / this.W : 0.25; } };
  const RainyBase = class extends C.Bedroom { constructor() { super(true); } winCenterX() { return this.wr ? (this.wr.x + this.wr.w / 2) / this.W : 0.25; } };
  const DrawnBedroom = drawn(BedroomBase, 'bedroom', bedroomExtra);
  const DrawnRainy = drawn(RainyBase, 'rainy', bedroomExtra);

  // ======================= MEADOW =======================
  class DrawnTree extends C.Tree {
    drawBack(ctx, sc, T) {
      const p = sc.project(this.x, this.z), u = p.u;
      const im = IMG.tree, h = 8.4 * u, w = (h * im.naturalWidth) / im.naturalHeight;
      ctx.save();
      ctx.translate(p.X, p.Y + 0.15 * u);
      ctx.rotate(N(T * 0.07 + this.seed) * 0.012);
      ctx.scale(this.side, 1);
      ctx.drawImage(im, -w * ART.treeTrunkX, -h, w, h);
      ctx.restore();
    }
  }
  class DrawnFence extends C.Fence {
    drawBack(ctx, sc) {
      const p = sc.project(this.x, this.z);
      sprite(ctx, 'fence', p.X, p.Y + 0.08 * p.u, 3.0 * p.u);
    }
  }
  const DrawnMeadow = drawn(C.Meadow, 'meadow', {
    init() {
      this.tint = '#cdbccb';
      const tl = new DrawnTree(0.63, 0.18, 1), tr = new DrawnTree(0.91, 0.18, -1);
      this.props = [tl, tr, new C.Hammock(tl, tr), new DrawnFence(0.3, 0.5)];
      this.flies = this.flies.slice(0, 18);
    },
    drawFg(ctx, T) {
      const im = IMG.grass, { W, H } = this;
      const layers = [{ h: 0.17, flip: -1, ph: 7, a: 0.85, x: -0.08 }, { h: 0.22, flip: 1, ph: 0, a: 1, x: -0.04 }];
      for (const L of layers) {
        const h = H * L.h, w = W * 1.14;
        const sk = N(T * 0.11 + L.ph) * 0.07 + N(T * 0.37 + L.ph * 3) * 0.015;
        ctx.save();
        ctx.globalAlpha = L.a;
        ctx.translate(W / 2, H + 2);
        ctx.transform(1, 0, -sk, 1, 0, 0);
        ctx.scale(L.flip, 1);
        ctx.drawImage(im, -W / 2 + W * L.x, -h, w, h);
        ctx.restore();
      }
    },
    lights(T, g) {
      const H = this.H, m = this.ip(...this.art.moon), out = [];
      out.push({ x: m.x, y: m.y, r: H * 0.3, c: '#efdcc0', a: 0.1 + 0.03 * g.breath });
      for (const f of this.flies) {
        const p = Math.max(0, Math.sin(T * f.sp + f.ph)), a = p * p;
        out.push({ x: f.x * this.W, y: f.y * H, r: H * 0.03, c: '#ffd98a', a: a * 0.45 });
        out.push({ x: f.x * this.W, y: f.y * H, r: H * 0.006, c: '#fff1c4', a: a * 0.9 });
      }
      return out;
    },
  });

  // ======================= CAMPFIRE =======================
  class DrawnFire extends C.Fire {
    drawBack(ctx, sc) {
      const p = sc.project(this.x, this.z);
      sprite(ctx, 'fire', p.X, p.Y + 0.35 * p.u, 2.8 * p.u);
    }
    drawFront(ctx, sc, T) { this.drawFlames(ctx, sc, T, 0.95); }
  }
  class DrawnLog extends C.Log {
    constructor(x, z, flip) { super(x, z); this.flip = flip; }
    anchor() { return { x: this.x, z: this.z, elev: 0.8, tilt: 0 }; }
    drawBack(ctx, sc) {
      const p = sc.project(this.x, this.z);
      sprite(ctx, 'log', p.X, p.Y + 0.1 * p.u, 2.7 * p.u, { flip: this.flip });
    }
  }
  const DrawnCampfire = drawn(C.Campfire, 'campfire', {
    init() {
      this.tint = '#bfaeb6';
      this.fire = new DrawnFire(0.5, 0.42);
      // the tent is part of the painting: keep an invisible prop so nobody walks through it
      this.props = [this.fire, new DrawnLog(0.27, 0.5, false), new DrawnLog(0.74, 0.55, true), { kind: 'tent', x: 0.08, z: 0.05, avoid: [0.14, 0.12] }];
    },
    lights(T, g) {
      const H = this.H, out = [];
      const p = this.project(this.fire.x, this.fire.z);
      const f = 0.85 + 0.15 * N(T * 2.2) + 0.05 * g.breath;
      out.push({ x: p.X, y: p.Y - p.u, r: H * 0.8, c: '#ff9a4d', a: 0.3 * f });
      out.push({ x: p.X, y: p.Y - p.u, r: H * 0.16, c: '#ffc277', a: 0.3 * f });
      const t = this.ip(...this.art.tent);
      out.push({ x: t.x, y: t.y, r: H * 0.12, c: '#ffb066', a: 0.16 + 0.04 * N(T * 0.5) });
      for (const e of this.embers) {
        const a = Math.sin(Math.PI * (e.age / e.life));
        out.push({ x: e.x * this.W, y: e.y * H, r: H * 0.006, c: '#ffcf80', a: a * 0.9 });
        out.push({ x: e.x * this.W, y: e.y * H, r: H * 0.02, c: '#ff9a4d', a: a * 0.25 });
      }
      return out;
    },
  });

  // ======================= CLOUDS =======================
  class DrawnPillow extends C.CloudPillow {
    anchor() { return { x: this.x, z: this.z, elev: 0.65, tilt: 0 }; }
    drawBack(ctx, sc) {
      const p = sc.project(this.x, this.z);
      sprite(ctx, 'pillow', p.X, p.Y + 0.25 * p.u, 3.1 * p.u);
    }
    drawFront() {}
  }
  const DrawnClouds = drawn(C.Clouds, 'clouds', {
    init() {
      this.tint = '#d4c2cc';
      this.props = [new DrawnPillow(0.28, 0.42), new DrawnPillow(0.74, 0.6)];
      this.mists = [0, 1, 2, 3].map((i) => ({ y: 0.5 + i * 0.03, sp: rr(0.002, 0.005), off: rr(0, 1), w: rr(0.25, 0.4) }));
    },
    drawBg(ctx, T) {
      // slow wisps drifting along the horizon, then the far lanterns
      const { W, H } = this;
      for (const m of this.mists) {
        const x = (((T * m.sp + m.off) % 1.6) - 0.3) * W;
        SL.glow(ctx, x, H * m.y, W * m.w * 0.5, '#e8c8cc', 0.07);
      }
      this.drawLanterns(ctx, T, true);
    },
    drawFg(ctx, T) { this.drawLanterns(ctx, T, false); },
    lights(T, g) {
      const H = this.H, m = this.ip(...this.art.moon), out = [];
      out.push({ x: m.x, y: m.y, r: H * 0.32, c: '#f2dcc2', a: 0.12 + 0.04 * g.breath });
      for (const l of this.lanterns) {
        if (l.px == null) continue;
        out.push({ x: l.px, y: l.py, r: l.ps * 5, c: '#ffb066', a: 0.35 });
        out.push({ x: l.px, y: l.py, r: l.ps * 1.4, c: '#ffe2b0', a: 0.4 });
      }
      return out;
    },
  });

  SL.STYLES = {
    classic: SL.SCENES,
    drawn: { bedroom: DrawnBedroom, rainy: DrawnRainy, meadow: DrawnMeadow, campfire: DrawnCampfire, clouds: DrawnClouds },
  };
  // order shown in the picker; the first one is the default
  SL.STYLE_INFO = [
    { key: 'drawn', title: 'Hand-drawn' },
    { key: 'classic', title: 'Classic' },
  ];
})(window.SL);
