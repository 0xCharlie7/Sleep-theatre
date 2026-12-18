// Director: night clock, guided breathing, scene changes with slow crossfades.
(function (SL) {
  'use strict';
  const { rr, clamp, ease } = SL;

  const FADE_SEC = 16; // crossfade between scenes (s)
  const NO_TIMER_SPAN = 45 * 60; // with no timer, the "night" matures over 45 min and stays there

  class Director {
    constructor(canvas, audio) {
      this.cv = canvas;
      this.ctx = canvas.getContext('2d');
      this.buf = document.createElement('canvas');
      this.bctx = this.buf.getContext('2d');
      this.audio = audio;
      this.T = rr(0, 1000);
      this.breathPhase = 0;
      this.breath = 0;
      this.night = 0;
      this.elapsed = 0;
      this.timerMin = 45;
      this.running = false;
      this.ended = false;
      this.dim = 0;
      this.fade = null;
      this.lastName = null;
      this.autoChange = false; // off by default: stay in the chosen scene
      // 'drawn' (hand-painted sprites, js/drawn.js), 'classic' (code-drawn) or '3d' (js/three-scenes.js)
      this.style = (SL.STYLE_INFO && SL.STYLE_INFO[0].key) || 'classic';
      this.resize();
      this.cur = this.make(this.nextName());
      this.sceneTime = 0;
      this.sceneDur = rr(240, 420);
    }

    nextName() {
      const cur = this.fade ? this.fade.next.name : this.cur && this.cur.name;
      const names = Object.keys(this.sceneSet()).filter((n) => n !== this.lastName && n !== cur);
      const n = SL.pick(names);
      this.lastName = n;
      return n;
    }

    sleepy() { return 0.15 + 0.85 * this.night; }

    sceneSet() {
      return (SL.STYLES && SL.STYLES[this.style]) || SL.SCENES;
    }

    make(name) {
      const set = this.sceneSet();
      const S = new (set[name] || SL.SCENES[name])();
      S.style = this.style;
      S.sleepy = this.sleepy();
      S.resize(this.W, this.H);
      S.populate(SL.CAST);
      return S;
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const W = Math.round(window.innerWidth * dpr), H = Math.round(window.innerHeight * dpr);
      if (W === this.W && H === this.H) return;
      this.W = W; this.H = H;
      this.cv.width = W; this.cv.height = H;
      this.buf.width = W; this.buf.height = H;
      if (this.cur) this.cur.resize(W, H);
      if (this.fade) this.fade.next.resize(W, H);
    }

    start(timerMin, sceneName, style) {
      if (style) this.style = style;
      this.timerMin = timerMin;
      this.elapsed = 0;
      this.running = true;
      this.ended = false;
      this.audio.init();
      this.audio.resume();
      this.sceneTime = 0;
      if (sceneName && (sceneName !== this.cur.name || this.cur.style !== this.style) && this.sceneSet()[sceneName]) {
        // slow crossfade from the scene behind the intro to the chosen one
        const next = this.make(sceneName);
        this.lastName = sceneName;
        this.fade = { t: FADE_SEC * 0.4, next };
        this.audio.setScene(next.audio.name, next.audio.opts, 5);
      } else {
        this.audio.setScene(this.cur.audio.name, this.cur.audio.opts, 5);
      }
    }

    setAutoChange(on) {
      this.autoChange = on;
      if (on) {
        this.sceneTime = 0;
        this.sceneDur = rr(240, 420) * (1 + this.night * 0.5);
      }
    }

    setTimer(min) {
      // keep the current point of the night
      const newTotal = min ? min * 60 : NO_TIMER_SPAN;
      const keep = min ? this.night : Math.min(this.night, 0.85) / 0.85;
      this.timerMin = min;
      this.elapsed = keep * newTotal;
      if (min && this.elapsed > newTotal * 0.8) this.elapsed = newTotal * 0.6;
    }

    remaining() {
      if (!this.timerMin) return null;
      return Math.max(0, this.timerMin * 60 - this.elapsed);
    }

    nextScene() {
      if (this.fade) return;
      const next = this.make(this.nextName());
      this.fade = { t: 0, next };
      this.audio.setScene(next.audio.name, next.audio.opts, FADE_SEC);
    }

    step(dt) {
      dt = Math.min(dt, 0.1);
      if (this.running && !this.ended) this.elapsed += dt;
      const total = this.timerMin ? this.timerMin * 60 : NO_TIMER_SPAN;
      const prog = clamp(this.elapsed / total, 0, 1);
      this.night = this.timerMin ? prog : prog * 0.85;

      // brightness drops slowly; with a timer, the last 20% fades to black
      let out = 0;
      if (this.timerMin && prog > 0.8) out = ease((prog - 0.8) / 0.2);
      this.dim = 0.34 * this.night + (1 - 0.34 * this.night) * out;
      this.audio.setFade((1 - 0.35 * this.night) * (1 - out));

      const ts = 1 - 0.25 * this.night;
      this.T += dt * ts;
      // guided breathing: 6/min at first, ~5.2/min at the end
      this.breathPhase += dt / (10 + 1.5 * this.night);
      this.breath = SL.breathAt(this.breathPhase);

      const sl = this.sleepy();
      this.cur.sleepy = sl;
      this.cur.update(dt * ts, this.T);
      if (this.fade) {
        this.fade.next.sleepy = sl;
        this.fade.next.update(dt * ts, this.T);
        this.fade.t += dt;
        if (this.fade.t >= FADE_SEC) {
          const old = this.cur;
          this.cur = this.fade.next;
          this.fade = null;
          if (old.dispose) old.dispose(); // free GPU memory of 3D scenes
          this.sceneTime = 0;
          this.sceneDur = rr(240, 420) * (1 + this.night * 0.5);
        }
      }

      this.sceneTime += dt;
      if (this.autoChange && !this.fade && out === 0 && this.sceneTime > this.sceneDur) this.nextScene();

      if (this.timerMin && prog >= 1 && this.running && !this.ended) {
        this.ended = true;
        if (this.onEnd) this.onEnd();
      }
    }

    render() {
      const { ctx, W, H } = this;
      const g = { breath: this.breath, night: this.night };
      if (this.dim < 0.999) {
        this.cur.render(ctx, this.T, g);
        if (this.fade) {
          this.bctx.clearRect(0, 0, W, H);
          this.fade.next.render(this.bctx, this.T, g);
          ctx.globalAlpha = ease(this.fade.t / FADE_SEC);
          ctx.drawImage(this.buf, 0, 0);
          ctx.globalAlpha = 1;
        }
      }
      if (this.dim > 0.001) {
        ctx.fillStyle = `rgba(0,0,0,${clamp(this.dim, 0, 1)})`;
        ctx.fillRect(0, 0, W, H);
      }
    }
  }

  SL.Director = Director;
})(window.SL);
