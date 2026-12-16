// 100% generative Web Audio: pink/brown noise, per-scene ambiences
// and a slow pentatonic lullaby whose notes thin out as the night goes on.
(function (SL) {
  'use strict';
  const { rr, pick, chance } = SL;
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function noiseBuffer(ctx, type, seconds) {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const f = Math.floor(sr * 0.1);
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        if (type === 'white') d[i] = w * 0.5;
        else if (type === 'pink') {
          b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856;
          b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
          d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
          b6 = w * 0.115926;
        } else {
          last = (last + 0.02 * w) / 1.02;
          d[i] = last * 3.5;
        }
      }
      // click-free loop: crossfade the tail into the head
      for (let i = 0; i < f; i++) {
        const t = i / f;
        d[i] = d[i] * t + d[len - f + i] * (1 - t);
      }
    }
    return { buf, loopEnd: (len - f) / sr };
  }

  function impulse(ctx, secs, decay) {
    const len = Math.floor(ctx.sampleRate * secs);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }

  class Engine {
    constructor() {
      this.ctx = null;
      this.vol = 0.6;
      this.muted = false;
      this.musicOn = true;
      this.fade = 1;
      this.layer = null;
    }

    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = (this.ctx = new AC());
      this.master = ctx.createGain();
      this.master.gain.value = 0;
      const soft = ctx.createBiquadFilter();
      soft.type = 'lowpass';
      soft.frequency.value = 8000;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -20;
      comp.ratio.value = 3;
      comp.attack.value = 0.05;
      comp.release.value = 0.6;
      this.master.connect(soft).connect(comp).connect(ctx.destination);

      this.reverb = ctx.createConvolver();
      this.reverb.buffer = impulse(ctx, 5.5, 2.6);
      const rv = ctx.createGain();
      rv.gain.value = 0.8;
      this.reverb.connect(rv).connect(this.master);

      this.nb = {
        pink: noiseBuffer(ctx, 'pink', 10),
        brown: noiseBuffer(ctx, 'brown', 10),
        white: noiseBuffer(ctx, 'white', 4),
      };

      // Brown-noise bed that "breathes" with the guided rhythm (like slow waves)
      const s = this.loop('brown');
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      this.breathGain = ctx.createGain();
      this.breathGain.gain.value = 0.08;
      s.connect(lp).connect(this.breathGain).connect(this.master);

      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = this.musicOn ? 1 : 0;
      this.musicBus.connect(this.master);
      this.music = new Music(this);

      if (this.pending) this.setScene(...this.pending);
      this.applyVolume(4);
    }

    resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume(); }
    suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }

    loop(kind) {
      const nb = this.nb[kind];
      const s = this.ctx.createBufferSource();
      s.buffer = nb.buf;
      s.loop = true;
      s.loopStart = 0;
      s.loopEnd = nb.loopEnd;
      s.start(this.ctx.currentTime, Math.random() * nb.loopEnd * 0.9);
      return s;
    }

    applyVolume(tau = 0.6) {
      if (!this.ctx) return;
      const v = this.muted ? 0 : Math.pow(this.vol, 1.6) * 1.6 * this.fade;
      this.master.gain.setTargetAtTime(v, this.ctx.currentTime, tau);
    }
    setVolume(v) { this.vol = v; this.applyVolume(); }
    setMuted(m) { this.muted = m; this.applyVolume(0.4); }
    setFade(f) {
      if (Math.abs(f - this.fade) < 0.005) return;
      this.fade = f;
      this.applyVolume(1.5);
    }
    setMusic(on) {
      this.musicOn = on;
      if (this.ctx) this.musicBus.gain.setTargetAtTime(on ? (this.layer ? this.layer.music : 1) : 0, this.ctx.currentTime, 1.5);
    }

    setScene(name, opts, fadeSec = 14) {
      if (!this.ctx) { this.pending = [name, opts, 4]; return; }
      const ctx = this.ctx;
      const old = this.layer;
      if (old) {
        old.out.gain.setTargetAtTime(0, ctx.currentTime, fadeSec / 4);
        setTimeout(() => old.stop(), (fadeSec + 3) * 1000);
      }
      const L = (LAYERS[name] || LAYERS.bedroom)(this, opts || {});
      L.out.gain.value = 0;
      L.out.connect(this.master);
      L.out.gain.setTargetAtTime(1, ctx.currentTime, fadeSec / 4);
      this.layer = L;
      if (this.musicOn) this.musicBus.gain.setTargetAtTime(L.music, ctx.currentTime, fadeSec / 3);
    }

    // called ~10 times per second
    tick(breath, night) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      this.breathGain.gain.setTargetAtTime(0.05 + 0.09 * breath, now, 0.25);
      if (this.layer) this.layer.tick(now, night);
      this.music.tick(now, night);
    }

    blip(dest, t, o) {
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.freq, t);
      if (o.drop) osc.frequency.exponentialRampToValueAtTime(o.freq * o.drop, t + o.dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(o.gain, t + (o.attack || 0.004));
      g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
      const p = ctx.createStereoPanner();
      p.pan.value = o.pan || 0;
      osc.connect(g).connect(p).connect(dest);
      if (o.rev) {
        const r = ctx.createGain();
        r.gain.value = o.rev;
        p.connect(r).connect(this.reverb);
      }
      osc.start(t);
      osc.stop(t + o.dur + 0.05);
    }

    burst(dest, t, o) {
      const ctx = this.ctx;
      const nb = this.nb.white;
      const s = ctx.createBufferSource();
      s.buffer = nb.buf;
      const f = ctx.createBiquadFilter();
      f.type = o.ftype || 'highpass';
      f.frequency.value = o.freq;
      f.Q.value = o.q || 0.7;
      const g = ctx.createGain();
      g.gain.setValueAtTime(o.gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
      const p = ctx.createStereoPanner();
      p.pan.value = o.pan || 0;
      s.connect(f).connect(g).connect(p).connect(dest);
      s.start(t, Math.random() * 3);
      s.stop(t + o.dur + 0.02);
    }
  }

  function makeLayer(E, music = 1) {
    const ctx = E.ctx;
    const out = ctx.createGain();
    const L = {
      out, music, srcs: [], timers: [],
      noise(kind, type, freq, gain, q = 0.7) {
        const s = E.loop(kind);
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = freq;
        f.Q.value = q;
        const g = ctx.createGain();
        g.gain.value = gain;
        s.connect(f).connect(g).connect(out);
        this.srcs.push(s);
        return { f, g };
      },
      lfo(param, rate, depth) {
        const o = ctx.createOscillator();
        o.frequency.value = rate;
        const g = ctx.createGain();
        g.gain.value = depth;
        o.connect(g).connect(param);
        o.start();
        this.srcs.push(o);
      },
      every(min, max, fn) { this.timers.push({ min, max, fn, next: ctx.currentTime + rr(min, max) }); },
      tick(now, night) {
        for (const tm of this.timers) {
          if (tm.next < now - 1) tm.next = now + rr(tm.min, tm.max);
          while (tm.next < now + 0.3) {
            tm.fn(tm.next, night);
            tm.next += rr(tm.min, tm.max);
          }
        }
      },
      stop() {
        for (const s of this.srcs) { try { s.stop(); } catch (e) { /* already stopped */ } }
        this.timers = [];
        out.disconnect();
      },
    };
    return L;
  }

  const LAYERS = {
    bedroom(E, o) {
      const L = makeLayer(E, o.rain ? 0.8 : 1);
      L.noise('pink', 'lowpass', 900, 0.1, 0.3); // soft room "fan" tone
      if (o.rain) {
        L.noise('pink', 'bandpass', 1300, 0.34, 0.35);
        L.noise('white', 'highpass', 3800, 0.022);
        const body = L.noise('brown', 'lowpass', 300, 0.12);
        L.lfo(body.g.gain, 0.05, 0.04);
        L.every(0.07, 0.45, (t) => {
          E.blip(L.out, t, { freq: rr(1500, 3200), drop: 0.7, dur: rr(0.03, 0.06), gain: rr(0.004, 0.016), pan: rr(-0.8, 0.8), rev: 0.4 });
        });
      }
      return L;
    },
    meadow(E) {
      const L = makeLayer(E, 1);
      const wind = L.noise('brown', 'lowpass', 380, 0.24);
      L.lfo(wind.f.frequency, 0.035, 170);
      const gust = L.noise('pink', 'bandpass', 650, 0.06, 0.4);
      L.lfo(gust.g.gain, 0.021, 0.045);
      const crickets = [0, 1, 2].map(() => ({ f: rr(4200, 4900), pan: rr(-0.8, 0.8), g: rr(0.003, 0.007) }));
      L.every(0.6, 2.6, (t, night) => {
        if (chance(night * 0.5)) return; // they quiet down
        const c = pick(crickets);
        const n = pick([2, 3, 3, 4]);
        for (let i = 0; i < n; i++) E.blip(L.out, t + i * 0.05, { freq: c.f, dur: 0.028, gain: c.g, pan: c.pan, attack: 0.004, rev: 0.25 });
      });
      return L;
    },
    campfire(E) {
      const L = makeLayer(E, 0.85);
      const rumble = L.noise('brown', 'lowpass', 220, 0.3);
      L.lfo(rumble.g.gain, 0.31, 0.05);
      L.noise('pink', 'bandpass', 500, 0.05, 0.5);
      L.every(0.04, 0.4, (t) => {
        E.burst(L.out, t, { freq: rr(1200, 4200), dur: rr(0.004, 0.022), gain: rr(0.02, 0.09), pan: rr(-0.3, 0.3) });
        if (chance(0.07)) E.burst(L.out, t + 0.01, { ftype: 'bandpass', freq: rr(400, 900), q: 1.2, dur: 0.06, gain: 0.12, pan: rr(-0.2, 0.2) });
      });
      // distant crickets in the forest too
      L.every(1.5, 4, (t) => {
        const f = rr(4300, 4700);
        for (let i = 0; i < 3; i++) E.blip(L.out, t + i * 0.05, { freq: f, dur: 0.028, gain: 0.0035, pan: rr(-0.9, 0.9), rev: 0.4 });
      });
      return L;
    },
    clouds(E) {
      const L = makeLayer(E, 1.3);
      const air = L.noise('pink', 'bandpass', 700, 0.16, 0.4);
      L.lfo(air.f.frequency, 0.03, 300);
      L.lfo(air.g.gain, 0.017, 0.05);
      L.noise('white', 'highpass', 6500, 0.005);
      return L;
    },
  };

  // Generative lullaby: kalimba/music-box notes over slow pads (D pentatonic)
  class Music {
    constructor(E) {
      this.E = E;
      const ctx = (this.ctx = E.ctx);
      this.out = ctx.createGain();
      this.out.gain.value = 0.9;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2400;
      this.out.connect(lp).connect(E.musicBus);
      const send = ctx.createGain();
      send.gain.value = 0.7;
      lp.connect(send).connect(E.reverb);
      this.scale = [50, 52, 54, 57, 59, 62, 64, 66, 69, 71, 74];
      this.prog = [[50, 57, 62], [47, 54, 62], [43, 50, 59], [45, 52, 57], [52, 59, 62]];
      this.chordIx = 0;
      this.deg = 5;
      this.nextNote = ctx.currentTime + 3;
      this.nextChord = ctx.currentTime + 0.2;
      this.pads = [];
    }
    tick(now, night) {
      if (now + 0.5 > this.nextChord) {
        this.chord(Math.max(now, this.nextChord));
        this.nextChord += rr(22, 38);
      }
      if (now + 0.5 > this.nextNote) {
        const t = Math.max(now, this.nextNote);
        if (Math.random() > 0.22 + night * 0.3) this.note(t, night);
        this.nextNote = t + rr(1.4, 4.0) * (1 + night * 0.9);
      }
    }
    chord(t) {
      const ctx = this.ctx;
      for (const p of this.pads) {
        p.g.gain.cancelScheduledValues(t);
        p.g.gain.setTargetAtTime(0, t, 3);
        p.oscs.forEach((o) => o.stop(t + 15));
      }
      this.pads = [];
      let ix;
      do { ix = Math.floor(Math.random() * this.prog.length); } while (ix === this.chordIx && this.prog.length > 1);
      this.chordIx = ix;
      for (const m of this.prog[ix]) {
        const g = ctx.createGain();
        g.gain.value = 0;
        g.gain.setTargetAtTime(0.022, t, 3);
        const pan = ctx.createStereoPanner();
        pan.pan.value = rr(-0.5, 0.5);
        g.connect(pan).connect(this.out);
        const oscs = [];
        for (const [type, det, mult] of [['sine', 0, 0.5], ['triangle', rr(-6, 6), 0.5], ['sine', rr(-4, 4), 1]]) {
          const o = ctx.createOscillator();
          o.type = type;
          o.frequency.value = mtof(m) * mult;
          o.detune.value = det;
          const og = ctx.createGain();
          og.gain.value = type === 'triangle' ? 0.35 : 0.6;
          o.connect(og).connect(g);
          o.start(t);
          oscs.push(o);
        }
        this.pads.push({ g, oscs });
      }
    }
    note(t, night) {
      const ctx = this.ctx;
      const step = pick([-2, -1, -1, 0, 1, 1, 2]);
      this.deg = SL.clamp(this.deg + step, 2, this.scale.length - 1);
      if (this.deg > 8 && chance(0.5)) this.deg -= 2;
      const f = mtof(this.scale[this.deg]);
      const vel = rr(0.6, 1) * (1 - night * 0.35);
      const pan = rr(-0.4, 0.4);
      const voice = (freq, gain, dur) => {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = freq;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(gain * vel, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        o.connect(g).connect(p).connect(this.out);
        o.start(t);
        o.stop(t + dur + 0.1);
      };
      voice(f, 0.05, 4.2);
      voice(f * 2, 0.012, 1.2);
      voice(f * 3.01, 0.004, 0.6);
    }
  }

  SL.Audio = Engine;
})(window.SL);
