// Plushies: pre-rendered furry body sprite + face, arms and feet drawn live.
(function (SL) {
  'use strict';
  const { rr, clamp, lerp, ease, approach, TAU } = SL;
  const REF = 150; // reference body radius in the sprite (px)
  SL.PLUSH_R = REF;

  const ellipseShape = (a) => ({ x: Math.cos(a), y: Math.sin(a) });
  const blobShape = (a) => {
    const c = Math.cos(a), s = Math.sin(a);
    const e = 2 / 2.6;
    const x = Math.sign(c) * Math.pow(Math.abs(c), e);
    const y = Math.sign(s) * Math.pow(Math.abs(s), e);
    return { x: x * (1 + 0.07 * y), y };
  };

  // Draws a shaded shape with a fuzzy fur edge
  function furBlob(ctx, o) {
    const N = 140;
    const rot = o.rot || 0;
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const tr = (p, k = 1) => {
      const x = p.x * o.rx * k, y = p.y * o.ry * k;
      return { x: o.cx + x * cr - y * sr, y: o.cy + x * sr + y * cr };
    };
    const L = Math.max(o.rx, o.ry);
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < N; i++) {
      const q = tr(o.shape((i / N) * TAU));
      i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y);
    }
    ctx.closePath();
    const g = ctx.createRadialGradient(o.cx - o.rx * 0.35, o.cy - o.ry * 0.45, L * 0.05, o.cx, o.cy, L * 1.3);
    g.addColorStop(0, o.light);
    g.addColorStop(0.5, o.base);
    g.addColorStop(1, o.shade);
    ctx.fillStyle = g;
    ctx.fill();

    // inner texture
    ctx.save();
    ctx.clip();
    ctx.lineCap = 'round';
    const count = Math.floor(((o.rx * o.ry) / (REF * REF)) * 2600 * (o.density || 1));
    for (let i = 0; i < count; i++) {
      const px = o.cx + rr(-1.05, 1.05) * o.rx;
      const py = o.cy + rr(-1.05, 1.05) * o.ry;
      const ang = Math.atan2(py - o.cy + o.ry * 0.7, px - o.cx) + rr(-0.7, 0.7);
      const len = rr(0.03, 0.08) * L;
      ctx.strokeStyle = Math.random() < 0.55 ? 'rgba(255,255,255,0.08)' : 'rgba(70,45,40,0.055)';
      ctx.lineWidth = rr(0.008, 0.016) * L;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len);
      ctx.stroke();
    }
    // bottom occlusion
    const og = ctx.createLinearGradient(0, o.cy, 0, o.cy + o.ry);
    og.addColorStop(0, 'rgba(80,50,45,0)');
    og.addColorStop(1, 'rgba(80,50,45,0.2)');
    ctx.fillStyle = og;
    ctx.fillRect(o.cx - L * 2, o.cy, L * 4, L * 2);
    ctx.restore();

    // fur edge (short and soft, like fleece)
    const E = Math.floor((o.edge || 1000) * 1.3 * (L / REF));
    ctx.lineCap = 'round';
    ctx.filter = `blur(${(L / REF) * 0.9}px)`;
    for (let i = 0; i < E; i++) {
      const a = Math.random() * TAU;
      const p = o.shape(a);
      const nl = Math.hypot(p.x, p.y) || 1;
      const nx = p.x / nl, ny = p.y / nl;
      const inner = tr(p, rr(0.9, 0.98));
      const outer = tr({ x: p.x + rr(-0.04, 0.04), y: p.y + rr(-0.04, 0.04) }, 1 + rr(0.01, (o.furLen || 0.075) * 0.6));
      const lit = clamp(0.5 - 0.6 * (nx * 0.55 + ny * 0.83), 0, 1);
      ctx.strokeStyle = SL.mix(o.shade, o.light, lit * 0.8 + 0.15);
      ctx.globalAlpha = rr(0.35, 0.8);
      ctx.lineWidth = rr(0.016, 0.03) * L;
      ctx.beginPath();
      ctx.moveTo(inner.x, inner.y);
      ctx.lineTo(outer.x, outer.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  const spriteCache = {};
  SL.buildPlush = function (spec) {
    if (spriteCache[spec.name]) return spriteCache[spec.name];
    const R = REF;
    const W = R * 3.4, H = R * 3.7;
    const cx = W / 2, cy = H - R * 1.2;
    const c = SL.makeCanvas(W, H);
    const x = c.getContext('2d');
    const base = spec.color;
    const light = SL.shade(base, 0.45);
    const shade = SL.mix(base, '#7d5c60', 0.42);
    const inner = '#e9b9b4';
    const col = { base, light, shade };

    if (spec.ears === 'bear') {
      for (const s of [-1, 1]) {
        furBlob(x, { cx: cx + s * R * 0.64, cy: cy - R * 0.78, rx: R * 0.3, ry: R * 0.28, shape: ellipseShape, edge: 380, furLen: 0.12, ...col });
        x.fillStyle = SL.rgba(inner, 0.55);
        SL.ellipse(x, cx + s * R * 0.64, cy - R * 0.78, R * 0.15, R * 0.13);
        x.fill();
      }
    } else if (spec.ears === 'bunny') {
      for (const s of [-1, 1]) {
        const ex = cx + s * R * 0.4, ey = cy - R * 1.28;
        furBlob(x, { cx: ex, cy: ey, rx: R * 0.21, ry: R * 0.5, rot: s * 0.24, shape: ellipseShape, edge: 420, furLen: 0.1, ...col });
        x.fillStyle = SL.rgba(inner, 0.5);
        SL.ellipse(x, ex + s * R * 0.02, ey + R * 0.04, R * 0.09, R * 0.33, s * 0.24);
        x.fill();
      }
    } else if (spec.ears === 'cat') {
      for (const s of [-1, 1]) {
        furBlob(x, {
          cx: cx + s * R * 0.55, cy: cy - R * 0.85, rx: R * 0.26, ry: R * 0.3, rot: s * 0.35,
          shape: (a) => { const p = ellipseShape(a); return { x: p.x * (1 - 0.45 * Math.max(0, -p.y)), y: p.y * (p.y < 0 ? 1.25 : 1) }; },
          edge: 300, furLen: 0.1, ...col,
        });
      }
    }

    // body
    furBlob(x, { cx, cy, rx: R, ry: R * 0.96, shape: blobShape, edge: 1300, furLen: 0.08, ...col });
    // lighter tummy
    const bg = x.createRadialGradient(cx, cy + R * 0.32, 0, cx, cy + R * 0.32, R * 0.6);
    bg.addColorStop(0, SL.rgba(light, 0.35));
    bg.addColorStop(1, SL.rgba(light, 0));
    x.fillStyle = bg;
    x.fillRect(cx - R, cy - R * 0.4, R * 2, R * 1.4);

    if (spec.ears === 'tuft') {
      x.lineCap = 'round';
      for (let i = 0; i < 26; i++) {
        const sx = cx + rr(-0.12, 0.12) * R, sy = cy - R * 0.9;
        const ang = -Math.PI / 2 + rr(-0.7, 0.7);
        const len = rr(0.18, 0.34) * R;
        x.strokeStyle = SL.mix(shade, light, rr(0.4, 1));
        x.lineWidth = rr(0.02, 0.035) * R;
        x.beginPath();
        x.moveTo(sx, sy);
        x.quadraticCurveTo(sx + Math.cos(ang) * len * 0.6, sy + Math.sin(ang) * len, sx + Math.cos(ang + 0.6) * len, sy + Math.sin(ang) * len * 1.05);
        x.stroke();
      }
    }

    // arm and foot
    const arm = SL.makeCanvas(R * 0.62, R * 0.8);
    furBlob(arm.getContext('2d'), { cx: R * 0.31, cy: R * 0.4, rx: R * 0.19, ry: R * 0.29, shape: ellipseShape, edge: 260, furLen: 0.12, ...col });
    const foot = SL.makeCanvas(R * 0.74, R * 0.52);
    const fcol = { base: SL.mix(base, shade, 0.15), light, shade };
    furBlob(foot.getContext('2d'), { cx: R * 0.37, cy: R * 0.26, rx: R * 0.26, ry: R * 0.17, shape: ellipseShape, edge: 220, furLen: 0.1, ...fcol });

    const sp = { canvas: c, cx, cy, R, arm, foot };
    spriteCache[spec.name] = sp;
    return sp;
  };

  SL.CAST = [
    { name: 'Cloud', color: '#f4efe7', ears: 'bear', size: 1.0 },
    { name: 'Lilac', color: '#ebe1ee', ears: 'bunny', size: 0.9 },
    { name: 'Crumb', color: '#f5e5d6', ears: 'tuft', size: 0.84 },
    { name: 'Mist', color: '#eeebe6', ears: 'none', size: 1.08 },
    { name: 'Pip', color: '#f1e6dc', ears: 'bear', size: 0.7 },
    { name: 'Flake', color: '#f7f4ef', ears: 'cat', size: 0.86 },
  ];

  const NEUTRAL = { sit: 0, lie: 0, yawn: 0, armL: 0, armR: 0, armIn: 0, tilt: 0, lift: 0, lean: 0, eye: 0.72 };
  SL.NEUTRAL = NEUTRAL;

  class Creature {
    constructor(spec, x, z) {
      this.spec = spec;
      this.name = spec.name;
      this.size = spec.size;
      this.sprite = SL.buildPlush(spec);
      this.x = x; this.z = z;
      this.facing = SL.chance(0.5) ? 1 : -1;
      this.face = 0;
      this.p = { ...NEUTRAL, lieSide: 1, lookX: 0, lookY: 0 };
      this.t = { ...this.p };
      this.rate = 1.5;
      this.plan = []; this.step = null;
      this.sleeping = false;
      this.mount = null; this.drawZ = null;
      this.baseElev = 0; this.hopElev = 0; this.mountTilt = 0;
      this.walkPhase = rr(0, 10); this.moving = false; this.moveAmt = 0; this.floatOn = 0; this.floatAmt = 0;
      this.swayOn = 0; this.swayAmt = 0;
      this.blink = 0; this.nextBlink = rr(2, 6);
      this.breathOff = rr(0, 12);
      this.sleepBreath = 0;
      this.zs = []; this.nextZ = rr(0.5, 2);
      this.gaze = null; this.gazeSeed = rr(0, 500);
      this.yawnAt = 0; this.lastYawn = -999;
      this.lastAct = null; this.actName = '';
      this.walkMul = rr(0.85, 1.1) / Math.sqrt(this.size);
    }

    busy() { return !!(this.step || this.plan.length); }
    setPlan(steps, name) {
      this.plan = steps.slice();
      this.step = null;
      this.actName = name || '';
    }

    update(dt, sc, T) {
      // Pending contagious yawn
      if (this.yawnAt && T >= this.yawnAt) {
        this.yawnAt = 0;
        const s = this.step;
        if (!this.sleeping && !this.mount && (!s || s.wait != null)) {
          if (s && s.wait != null) {
            this.plan.unshift({ wait: Math.max(0, s.wait - s.el) });
            this.step = null;
          }
          this.plan.unshift(...SL.yawnSteps());
        }
      }

      this.moving = false;
      let guard = 0;
      while (guard++ < 8) {
        if (!this.step) {
          if (!this.plan.length) break;
          this.step = this.plan.shift();
          this.step.el = 0;
          this.step.started = false;
        }
        if (this.run(this.step, dt, sc, T)) {
          const instant = this.step.call || this.step.gazeTo !== undefined;
          this.step = null;
          if (!instant) break; // instant steps chain within the same frame
        } else break;
      }

      if (this.mount) {
        const a = this.mount.anchor(T, sc);
        this.x = approach(this.x, a.x, 5, dt);
        this.z = approach(this.z, a.z, 5, dt);
        this.baseElev = approach(this.baseElev, a.elev, 5, dt);
        this.mountTilt = approach(this.mountTilt, a.tilt || 0, 5, dt);
      } else {
        this.mountTilt = approach(this.mountTilt, 0, 3, dt);
      }

      // Gaze
      if (this.gaze) {
        this.t.lookX = this.gaze.x; this.t.lookY = this.gaze.y;
      } else {
        this.t.lookX = SL.noise(T * 0.04 + this.gazeSeed) * 0.9;
        this.t.lookY = SL.noise(T * 0.03 + this.gazeSeed + 50) * 0.5;
      }

      for (const k in this.t) this.p[k] = approach(this.p[k], this.t[k], k === 'lookX' || k === 'lookY' ? 0.8 : this.rate, dt);

      this.moveAmt = approach(this.moveAmt, this.moving ? 1 : 0, 4, dt);
      this.floatAmt = approach(this.floatAmt, this.floatOn, 0.6, dt);
      this.swayAmt = approach(this.swayAmt, this.swayOn, 0.5, dt);
      this.sleepBreath = approach(this.sleepBreath, this.sleeping ? 1 : 0, 0.4, dt);
      const lookFace = this.gaze && this.gaze.x ? this.gaze.x * 0.3 : 0;
      this.face = approach(this.face, (this.facing * 0.5 + lookFace) * (1 - this.p.lie * 0.6), 1.6, dt);

      if (!this.sleeping) {
        this.nextBlink -= dt;
        if (this.nextBlink <= 0) {
          this.blink = 1;
          this.nextBlink = rr(2.5, 7) * (1 + sc.sleepy);
        }
      }
      this.blink = Math.max(0, this.blink - dt * 2.4);

      if (this.sleeping && this.p.eye < 0.1) {
        this.nextZ -= dt;
        if (this.nextZ <= 0) {
          this.nextZ = rr(3.2, 5);
          this.zs.push({ age: 0, dx: rr(-0.15, 0.15), life: rr(6, 8), size: rr(0.8, 1.1), ph: rr(0, TAU) });
        }
      }
      for (const z of this.zs) z.age += dt;
      if (this.zs.length && this.zs[0].age > this.zs[0].life) this.zs.shift();
    }

    run(s, dt, sc, T) {
      s.el += dt;
      if (!s.started) {
        s.started = true;
        if (s.call) { s.call(this, sc, T); return true; }
        if (s.pose) {
          Object.assign(this.t, s.pose);
          this.rate = s.rate || 2.6 / (s.dur || 1.5);
        }
      }
      if (s.walk) return this.doWalk(s, dt, sc);
      if (s.pose) return s.el >= (s.dur || 1.5);
      if (s.wait != null) return s.el >= s.wait;
      if (s.waitFor) return s.waitFor() || s.el > (s.timeout || 40);
      if (s.glide) return this.doGlide(s, sc, T);
      if (s.hop) return this.doHop(s);
      return true;
    }

    doWalk(s, dt, sc) {
      const [tx, tz] = s.walk;
      const asp = sc.W / sc.H;
      const dx = (tx - this.x) * asp, dz = (tz - this.z) * 0.55;
      const d = Math.hypot(dx, dz);
      if (d < 0.004) return true;
      const sp = (s.speed || 0.065) * this.walkMul * (1 - 0.35 * sc.sleepy);
      const st = Math.min(d, sp * dt);
      this.x += ((dx / d) * st) / asp;
      this.z += ((dz / d) * st) / 0.55;
      if (Math.abs(dx) > 0.01) this.facing = Math.sign(dx);
      if (!s.float) {
        this.moving = true;
        this.walkPhase += dt * 5.2 * (1 - 0.25 * sc.sleepy);
      }
      return false;
    }

    doGlide(s, sc, T) {
      const g = s.glide;
      if (!g.from) {
        g.from = { x: this.x, z: this.z, e: this.baseElev };
        if (g.prop) {
          const a = g.prop.anchor(T, sc);
          g.to = [a.x, a.z];
          g.elev = a.elev;
        }
      }
      const u = ease(s.el / g.dur);
      this.x = lerp(g.from.x, g.to[0], u);
      this.z = lerp(g.from.z, g.to[1], u);
      this.baseElev = lerp(g.from.e, g.elev || 0, u) + Math.sin(Math.PI * u) * 0.35;
      if (Math.abs(g.to[0] - g.from.x) > 0.01) this.facing = Math.sign(g.to[0] - g.from.x);
      return s.el >= g.dur;
    }

    doHop(s) {
      const h = s.hop;
      if (!h.from) h.from = { x: this.x, z: this.z };
      const u = clamp(s.el / h.dur, 0, 1);
      const e = ease(u);
      this.x = lerp(h.from.x, h.to[0], e);
      this.z = lerp(h.from.z, h.to[1], e);
      this.hopElev = Math.sin(Math.PI * e) * h.h;
      this.facing = Math.sign(h.to[0] - h.from.x) || this.facing;
      if (u >= 1) { this.hopElev = 0; return true; }
      return false;
    }

    draw(ctx, sc, T, breathG) {
      const pr = sc.project(this.x, this.z);
      const U = pr.u;
      const R = U * this.size;
      const P = this.p;
      const floatBob = this.floatAmt * (Math.sin(T * 0.55 + this.breathOff) * 0.14 + 0.05);
      const elev = (P.lift + this.hopElev + this.baseElev + floatBob) * U;
      const X = pr.X, Y = pr.Y;

      // breathing: awake ones follow the guided rhythm; sleepers breathe slower and deeper
      const bSleep = SL.breathAt((T + this.breathOff) / 12, 0.42);
      const b = lerp(breathG, bSleep, this.sleepBreath);
      const amp = lerp(0.03, 0.05, this.sleepBreath);
      const ph = Math.abs(Math.sin(this.walkPhase));
      const bob = this.moveAmt * ph * 0.07;
      const land = this.moveAmt * (1 - ph) * 0.035;
      const sx = 1 + amp * 0.5 * b + land * 0.7 + P.lie * 0.34 + P.sit * 0.05;
      const sy = 1 + amp * b - land - P.lie * 0.34 - P.sit * 0.07;

      // shadow
      const shK = clamp(1 - elev / (U * 4), 0.25, 1);
      const shg = ctx.createRadialGradient(X, Y, 0, X, Y, R * 1.25);
      shg.addColorStop(0, `rgba(12,6,10,${0.6 * shK})`);
      shg.addColorStop(1, 'rgba(15,8,12,0)');
      ctx.save();
      ctx.fillStyle = shg;
      ctx.translate(X, Y);
      ctx.scale(1 + P.lie * 0.4, 0.22);
      ctx.beginPath();
      ctx.arc(0, 0, R * 1.25, 0, TAU);
      ctx.fill();
      ctx.restore();

      const sway = Math.sin(T * 0.55 + this.breathOff) * 0.06 * this.swayAmt;
      ctx.save();
      ctx.translate(X, Y - elev - bob * R);
      ctx.rotate(P.tilt + P.lean + sway + this.mountTilt + P.lieSide * P.lie * 0.1 + this.moveAmt * Math.sin(this.walkPhase) * 0.035);
      ctx.scale(sx, sy);

      const sp = this.sprite;
      const k = R / sp.R;

      // feet (behind the body when standing, in front when sitting)
      const drawFeet = () => {
        for (const s of [-1, 1]) {
          const lift = this.moveAmt * Math.max(0, Math.sin(this.walkPhase + (s > 0 ? 0 : Math.PI))) * 0.14 * R;
          const dangle = this.floatAmt * 0.06 * R;
          const fx = s * R * lerp(0.38, 0.48, P.sit);
          const fy = -R * 0.07 + R * 0.06 * P.sit + dangle - lift;
          const fs = (1 + P.sit * 0.25) * k;
          const fw = sp.foot.width * fs, fh = sp.foot.height * fs;
          ctx.drawImage(sp.foot, fx - fw / 2, fy - fh / 2, fw, fh);
        }
      };
      if (P.sit < 0.5) drawFeet();

      ctx.drawImage(sp.canvas, -sp.cx * k, -(sp.cy + sp.R * 0.96) * k, sp.canvas.width * k, sp.canvas.height * k);

      if (P.sit >= 0.5) drawFeet();

      // face
      const fx = this.face * 0.24 * R + P.lookX * 0.05 * R;
      const fy = -R * 1.0 + P.lookY * 0.05 * R;
      const closure = this.blink > 0 ? Math.sin(Math.PI * this.blink) : 0;
      const open = clamp(P.eye * (1 - closure), 0, 1);
      for (const s of [-1, 1]) {
        const ex = fx + s * R * 0.3, ey = fy;
        if (open > 0.14) {
          ctx.fillStyle = '#2b1f24';
          SL.ellipse(ctx, ex, ey, R * 0.072, R * 0.11 * open);
          ctx.fill();
          if (open > 0.4) {
            ctx.fillStyle = 'rgba(255,250,240,0.85)';
            SL.ellipse(ctx, ex - R * 0.022, ey - R * 0.045 * open, R * 0.022, R * 0.022);
            ctx.fill();
          }
        } else {
          ctx.strokeStyle = '#3a2a2f';
          ctx.lineWidth = R * 0.026;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(ex, ey - R * 0.025, R * 0.07, 0.15 * Math.PI, 0.85 * Math.PI);
          ctx.stroke();
        }
      }
      // cheeks
      ctx.fillStyle = 'rgba(238,150,150,0.30)';
      for (const s of [-1, 1]) {
        SL.ellipse(ctx, fx + s * R * 0.5, fy + R * 0.16, R * 0.13, R * 0.075);
        ctx.fill();
      }
      // mouth
      const mx = fx, my = fy + R * 0.17;
      if (P.yawn > 0.06) {
        const y = P.yawn;
        ctx.fillStyle = '#4a2a31';
        SL.ellipse(ctx, mx, my + R * 0.05 * y, R * (0.045 + 0.04 * y), R * (0.03 + 0.12 * y));
        ctx.fill();
        ctx.fillStyle = 'rgba(226,130,135,0.9)';
        SL.ellipse(ctx, mx, my + R * 0.12 * y, R * 0.035 * y, R * 0.035 * y);
        ctx.fill();
      } else {
        ctx.strokeStyle = '#5a3a40';
        ctx.lineWidth = R * 0.02;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(mx - R * 0.034, my, R * 0.034, 0.1 * Math.PI, 0.9 * Math.PI);
        ctx.moveTo(mx + R * 0.068, my + R * 0.005);
        ctx.arc(mx + R * 0.034, my, R * 0.034, 0.1 * Math.PI, 0.9 * Math.PI);
        ctx.stroke();
      }

      // arms
      const aw = sp.arm.width * k, ah = sp.arm.height * k;
      for (const s of [-1, 1]) {
        const raise = s < 0 ? P.armL : P.armR;
        const sxh = s * R * lerp(0.8, 0.42, P.armIn);
        const syh = -R * 0.78;
        const rot = -s * (0.32 + raise * 2.55) + s * P.armIn * 0.9 + this.floatAmt * -s * 0.25;
        ctx.save();
        ctx.translate(sxh, syh);
        ctx.rotate(rot);
        ctx.drawImage(sp.arm, -aw / 2, -ah * 0.18, aw, ah);
        ctx.restore();
      }
      ctx.restore();
    }

    drawZs(ctx, sc) {
      if (!this.zs.length) return;
      const pr = sc.project(this.x, this.z);
      const R = pr.u * this.size;
      const elev = (this.p.lift + this.baseElev) * pr.u;
      ctx.save();
      ctx.fillStyle = '#f6e7d2';
      ctx.textAlign = 'center';
      for (const z of this.zs) {
        const u = z.age / z.life;
        const a = Math.sin(Math.PI * u) * 0.75;
        const zx = pr.X + R * (0.55 + z.dx + Math.sin(z.age * 0.7 + z.ph) * 0.15 + u * 0.4);
        const zy = pr.Y - elev - R * (1.6 + this.p.lie * -0.5 + u * 1.5);
        ctx.globalAlpha = a;
        ctx.font = `600 ${Math.round(R * (0.28 + u * 0.2) * z.size)}px ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif`;
        ctx.fillText('z', zx, zy);
      }
      ctx.restore();
    }
  }
  SL.Creature = Creature;
})(window.SL);
