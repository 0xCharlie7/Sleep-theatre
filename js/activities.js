// Activities: each one builds a sequence of steps. The director picks them at random,
// weighted by accumulated sleepiness, so the scene never plays out the same way twice.
(function (SL) {
  'use strict';
  const { rr, ri, pick, chance } = SL;
  const NEUTRAL = SL.NEUTRAL;

  const D = (a, b, sc, k = 1.5) => rr(a, b) * (1 + sc.sleepy * k);
  const call = (fn) => ({ call: fn });
  const gaze = (x, y) => call((c) => { c.gaze = x == null ? null : { x, y }; });
  const face = (f) => call((c) => { c.facing = f; });
  const reset = () => [call((c) => { c.swayOn = 0; c.floatOn = 0; c.gaze = null; }), { pose: { ...NEUTRAL }, dur: 2.2 }];

  const sleepSteps = (dur) => [
    call((c) => { c.sleeping = true; c.t.eye = 0; }),
    { wait: dur },
    call((c) => { c.sleeping = false; }),
  ];
  const yawn = () => [
    call((c, sc, T) => { c.lastYawn = T; sc.onYawn(c, T); }),
    { pose: { yawn: 1, eye: 0.1, armL: 0.35, armR: 0.35, tilt: rr(-0.07, 0.07) }, dur: 2.6 },
    { wait: rr(1.0, 1.8) },
    { pose: { yawn: 0, eye: 0.55, armL: 0, armR: 0, tilt: 0 }, dur: 2.8 },
  ];
  SL.yawnSteps = yawn;
  const maybeYawn = (p) => (chance(p) ? yawn() : []);

  // climb onto a prop (bed, hammock, log...) and get off again
  const mountOn = (prop, front) => [
    { walk: front },
    call((c) => { c.drawZ = prop.z; }),
    { glide: { prop, dur: 2.2 } },
    call((c) => { c.mount = prop; }),
  ];
  const getOff = (prop, front) => [
    call((c) => { c.mount = null; }),
    { glide: { to: front, elev: 0, dur: 2.2 } },
    call((c) => { c.drawZ = null; c.baseElev = 0; prop.busy = null; }),
  ];
  const wakeUp = (sc) => [
    { pose: { eye: 0.45 }, dur: 4 },
    { wait: D(3, 6, sc) },
    ...maybeYawn(0.5),
  ];

  const A = {};
  SL.ACTS = A;

  // ——— common ———
  A.wander = {
    interruptible: true,
    w: (s) => 1.0 - 0.75 * s,
    build(sc, c) {
      const st = [];
      for (let i = 0, n = ri(1, 2); i < n; i++) {
        st.push({ walk: sc.freeSpot(c) }, { wait: D(2, 5, sc) });
      }
      st.push(gaze(rr(-0.8, 0.8), rr(-0.8, 0.2)), { pose: { tilt: rr(-0.07, 0.07) }, dur: 2.5 }, { wait: D(3, 7, sc) });
      st.push(...reset());
      return st;
    },
  };

  A.sitLook = {
    w: () => 1.0,
    build(sc, c) {
      return [
        { walk: sc.freeSpot(c) },
        { pose: { sit: 1 }, dur: 2.6 },
        gaze(rr(-0.5, 0.5), -0.9),
        { pose: { eye: 0.6 }, dur: 2 },
        { wait: D(12, 24, sc) },
        ...(chance(0.4 + sc.sleepy * 0.5)
          ? [{ pose: { eye: 0.1, tilt: pick([-1, 1]) * 0.07 }, dur: 4 }, { wait: D(8, 16, sc) }, { pose: { eye: 0.6, tilt: 0 }, dur: 3 }]
          : []),
        ...maybeYawn(0.35),
        ...reset(),
      ];
    },
  };

  A.stretch = {
    w: () => 0.45,
    build(sc) {
      return [
        ...yawn(),
        { pose: { armL: 1, armR: 1, eye: 0.2, lift: 0.08 }, dur: 3.2 },
        { wait: 1.4 },
        { pose: { armL: 0, armR: 0, eye: 0.7, lift: 0 }, dur: 3 },
        { wait: D(2, 4, sc) },
      ];
    },
  };

  A.doze = {
    interruptible: true,
    w: (s) => 0.5 + 0.8 * s,
    build(sc) {
      return [
        { pose: { eye: 0.15 }, dur: 3 },
        call((c) => { c.swayOn = 1; }),
        { wait: D(10, 20, sc) },
        call((c) => { c.swayOn = 0; }),
        { pose: { eye: 0.7 }, dur: 2.5 },
      ];
    },
  };

  A.nap = {
    w: (s) => 0.4 + 2.4 * s,
    build(sc, c) {
      const side = pick([-1, 1]);
      return [
        { walk: sc.freeSpot(c, 0.16, sc.napZ) },
        { pose: { sit: 1 }, dur: 2.6 },
        { wait: D(2, 5, sc) },
        ...maybeYawn(0.6),
        { pose: { sit: 0.3, lie: 1, lieSide: side, eye: 0.3 }, dur: 4 },
        { pose: { eye: 0 }, dur: 3 },
        ...sleepSteps(D(35, 70, sc, 2.5)),
        ...wakeUp(sc),
        { pose: { lie: 0, sit: 1, eye: 0.55 }, dur: 3.5 },
        { wait: D(2, 5, sc) },
        ...reset(),
      ];
    },
  };

  A.cuddle = {
    pair: true,
    w: (s) => 0.35 + 1.3 * s,
    build(sc, c, o) {
      const [x, z] = sc.freeSpot(c, 0.25, sc.napZ);
      const off = sc.xu(z, 0.42 * (c.size + o.size));
      const plan = (pos, dir, partner, len) => [
        ...reset(),
        { walk: pos },
        call((m) => { m.arrived = true; }),
        { waitFor: () => partner.arrived, timeout: 30 },
        face(dir),
        { pose: { sit: 1 }, dur: 2.6 },
        { pose: { lean: dir * 0.14, eye: 0.35 }, dur: 4 },
        { pose: { eye: 0 }, dur: 3 },
        ...sleepSteps(len),
        { pose: { eye: 0.5 }, dur: 3 },
        { wait: rr(2, 4) },
        call((m) => { m.arrived = false; }),
        ...reset(),
      ];
      const len = D(30, 60, sc, 2);
      c.setPlan(plan([x - off, z], 1, o, len), 'cuddle');
      o.setPlan(plan([x + off, z], -1, c, len + rr(-4, 4)), 'cuddle');
    },
  };

  // ——— bedroom ———
  A.bedNap = {
    w: (s) => 1.0 + 2.5 * s,
    avail: (sc) => sc.prop('bed') && !sc.prop('bed').busy,
    build(sc, c) {
      const b = sc.prop('bed');
      b.busy = c;
      const front = [b.x + rr(-0.05, 0.05), b.z + 0.17];
      return [
        ...maybeYawn(0.5),
        ...mountOn(b, front),
        { pose: { lie: 1, lieSide: pick([-1, 1]), eye: 0.3 }, dur: 3.5 },
        { pose: { eye: 0 }, dur: 3 },
        ...sleepSteps(D(50, 100, sc, 3)),
        ...wakeUp(sc),
        { pose: { lie: 0, sit: 1, eye: 0.6 }, dur: 3.5 },
        { wait: rr(2, 4) },
        { pose: { sit: 0 }, dur: 1.5 },
        ...getOff(b, front),
        ...reset(),
      ];
    },
  };

  A.beanSit = {
    w: () => 1.1,
    avail: (sc) => !sc.prop('beanbag').busy,
    build(sc, c) {
      const b = sc.prop('beanbag');
      b.busy = c;
      const front = [b.x + 0.06, b.z + 0.12];
      const sleeps = chance(0.4 + sc.sleepy * 0.5);
      return [
        ...mountOn(b, front),
        face(1),
        { pose: { sit: 1, tilt: -0.05 }, dur: 3 },
        gaze(0.4, -0.3),
        { wait: D(10, 20, sc) },
        ...(sleeps
          ? [{ pose: { eye: 0.1, tilt: -0.1 }, dur: 4 }, ...sleepSteps(D(30, 60, sc, 2)), ...wakeUp(sc)]
          : [...yawn(), { wait: D(6, 12, sc) }]),
        { pose: { sit: 0, tilt: 0 }, dur: 2 },
        ...getOff(b, front),
        ...reset(),
      ];
    },
  };

  A.windowGaze = {
    w: () => 0.8,
    build(sc, c) {
      const wx = sc.screenToX(sc.winCenterX(), 0.24);
      const spot = [wx + rr(-0.06, 0.06), rr(0.22, 0.3)];
      return [
        { walk: spot },
        face(wx < c.x ? -1 : 1),
        gaze(-0.3, -1),
        { pose: { eye: 0.62 }, dur: 2 },
        { wait: D(15, 28, sc) },
        ...(chance(0.5) ? [{ pose: { sit: 1 }, dur: 3 }, { wait: D(10, 20, sc) }] : []),
        ...maybeYawn(0.5),
        ...reset(),
      ];
    },
  };

  // ——— meadow ———
  A.hammock = {
    w: (s) => 1.2 + 2.5 * s,
    avail: (sc) => !sc.prop('hammock').busy,
    build(sc, c) {
      const h = sc.prop('hammock');
      h.busy = c;
      const front = [h.x + rr(-0.04, 0.04), h.z + 0.14];
      return [
        ...mountOn(h, front),
        { pose: { lie: 1, lieSide: pick([-1, 1]), eye: 0.45 }, dur: 3.5 },
        gaze(0, -1),
        { wait: D(8, 15, sc) },
        { pose: { eye: 0 }, dur: 4 },
        ...sleepSteps(D(60, 120, sc, 3)),
        ...wakeUp(sc),
        { pose: { lie: 0, sit: 1, eye: 0.6 }, dur: 3.5 },
        { pose: { sit: 0 }, dur: 1.5 },
        ...getOff(h, front),
        ...reset(),
      ];
    },
  };

  // counting sheep: hop over the fence, slowly, again and again
  A.sheep = {
    w: (s) => 1.2 - 0.6 * s,
    avail: (sc) => !sc.prop('fence').busy,
    build(sc, c) {
      const f = sc.prop('fence');
      f.busy = c;
      const dx = sc.xu(f.z, 1.9);
      const back = f.z - 0.13;
      const dxb = sc.xu(back, 2.3);
      const st = [{ walk: [f.x - dx, f.z] }];
      for (let i = 0, n = ri(2, 4); i < n; i++) {
        st.push(
          { pose: { armL: 0.35, armR: 0.35, sit: 0.25 }, dur: 0.8 },
          { pose: { sit: 0 }, dur: 0.3 },
          { hop: { to: [f.x + dx, f.z], h: 1.6, dur: 2.4 } },
          { pose: { armL: 0, armR: 0, sit: 0.2 }, dur: 0.7 },
          { pose: { sit: 0 }, dur: 0.6 },
          { wait: rr(1, 2) },
        );
        if (i < n - 1) {
          st.push({ walk: [f.x + dxb, back] }, { walk: [f.x - dxb, back] }, { walk: [f.x - dx, f.z] }, face(1), { wait: rr(0.5, 1.5) });
        }
      }
      st.push(call(() => { f.busy = null; }), ...maybeYawn(0.6), ...reset());
      return st;
    },
  };

  A.stargaze = {
    w: (s) => 0.8 + 1.5 * s,
    build(sc, c) {
      return [
        { walk: sc.freeSpot(c, 0.16, sc.napZ) },
        { pose: { sit: 1 }, dur: 2.5 },
        { pose: { lie: 1, sit: 0.2, lieSide: pick([-1, 1]), eye: 0.6 }, dur: 4 },
        gaze(rr(-0.4, 0.4), -1),
        { wait: D(15, 25, sc) },
        { pose: { eye: 0 }, dur: 5 },
        ...sleepSteps(D(40, 80, sc, 2.5)),
        ...wakeUp(sc),
        { pose: { lie: 0, sit: 1 }, dur: 3.5 },
        ...reset(),
      ];
    },
  };

  A.firefly = {
    interruptible: true,
    w: (s) => 0.8 - 0.5 * s,
    build(sc, c) {
      const st = [];
      for (let i = 0, n = ri(2, 3); i < n; i++) {
        st.push(gaze(rr(-0.6, 0.6), rr(-1, -0.5)), { walk: sc.freeSpot(c), speed: 0.045 }, { wait: D(3, 6, sc) });
      }
      st.push(...reset());
      return st;
    },
  };

  // ——— campfire ———
  A.logSit = {
    w: (s) => 2.0 + 0.5 * s,
    avail: (sc) => sc.propsOf('log').some((l) => !l.busy),
    build(sc, c) {
      const l = pick(sc.propsOf('log').filter((p) => !p.busy));
      l.busy = c;
      const fire = sc.prop('fire');
      const dir = Math.sign(fire.x - l.x);
      const front = [l.x + dir * 0.05, l.z + 0.12];
      const sleeps = chance(0.35 + sc.sleepy * 0.55);
      return [
        ...mountOn(l, front),
        face(dir),
        { pose: { sit: 1 }, dur: 2.5 },
        { pose: { armL: 0.42, armR: 0.42, armIn: 0.6, eye: 0.55 }, dur: 3 },
        gaze(dir * 0.6, 0.2),
        { wait: D(15, 30, sc) },
        ...(sleeps
          ? [{ pose: { armL: 0, armR: 0, armIn: 0, eye: 0.15, tilt: dir * 0.06 }, dur: 4 }, ...sleepSteps(D(40, 80, sc, 2.5)), ...wakeUp(sc)]
          : [...yawn(), { wait: D(8, 15, sc) }]),
        { pose: { sit: 0, armL: 0, armR: 0, armIn: 0, tilt: 0 }, dur: 2 },
        ...getOff(l, front),
        ...reset(),
      ];
    },
  };

  A.fireNap = {
    w: (s) => 0.6 + 2.0 * s,
    build(sc, c) {
      const fire = sc.prop('fire');
      const spot = sc.freeSpot(c, 0.14, [0.66, 0.86]);
      return [
        { walk: spot },
        face(Math.sign(fire.x - spot[0]) || 1),
        { pose: { sit: 1 }, dur: 2.5 },
        gaze(Math.sign(fire.x - spot[0]) * 0.5, -0.2),
        { wait: D(8, 14, sc) },
        ...maybeYawn(0.6),
        { pose: { lie: 1, sit: 0.2, lieSide: pick([-1, 1]), eye: 0.25 }, dur: 4 },
        { pose: { eye: 0 }, dur: 3 },
        ...sleepSteps(D(40, 90, sc, 2.5)),
        ...wakeUp(sc),
        { pose: { lie: 0, sit: 1 }, dur: 3.5 },
        ...reset(),
      ];
    },
  };

  // ——— clouds ———
  A.float = {
    w: (s) => 1.4 - 0.6 * s,
    build(sc, c) {
      return [
        { pose: { lift: rr(0.8, 1.5), armL: 0.15, armR: 0.15 }, dur: 6, rate: 0.5 },
        call((m) => { m.floatOn = 1; }),
        { walk: sc.freeSpot(c), speed: 0.03, float: true },
        gaze(rr(-0.5, 0.5), -0.7),
        { wait: D(8, 14, sc) },
        { walk: sc.freeSpot(c), speed: 0.025, float: true },
        { pose: { eye: 0.3 }, dur: 4 },
        { wait: D(6, 12, sc) },
        call((m) => { m.floatOn = 0; }),
        { pose: { lift: 0, armL: 0, armR: 0 }, dur: 6, rate: 0.5 },
        ...reset(),
      ];
    },
  };

  A.pillowNap = {
    w: (s) => 1.0 + 2.5 * s,
    avail: (sc) => sc.propsOf('pillow').some((p) => !p.busy),
    build(sc, c) {
      const p = pick(sc.propsOf('pillow').filter((q) => !q.busy));
      p.busy = c;
      const front = [p.x + rr(-0.04, 0.04), p.z + 0.13];
      return [
        ...mountOn(p, front),
        { pose: { sit: 1 }, dur: 2.5 },
        ...maybeYawn(0.6),
        { pose: { lie: 1, sit: 0.2, lieSide: pick([-1, 1]), eye: 0.3 }, dur: 4 },
        { pose: { eye: 0 }, dur: 3 },
        ...sleepSteps(D(50, 100, sc, 3)),
        ...wakeUp(sc),
        { pose: { lie: 0, sit: 1 }, dur: 3.5 },
        { pose: { sit: 0 }, dur: 1.5 },
        ...getOff(p, front),
        ...reset(),
      ];
    },
  };

  A.lanternWatch = {
    w: () => 0.9,
    build(sc, c) {
      return [
        { walk: sc.freeSpot(c) },
        { pose: { sit: 1 }, dur: 2.5 },
        gaze(rr(-0.6, 0.6), -1),
        { pose: { eye: 0.65 }, dur: 2 },
        { wait: D(15, 30, sc) },
        ...maybeYawn(0.5),
        ...reset(),
      ];
    },
  };

  // When a scene starts late in the night, some of them are already asleep
  SL.startAsleep = function (sc, c) {
    const side = pick([-1, 1]);
    Object.assign(c.p, { lie: 1, sit: 0.3, lieSide: side, eye: 0 });
    Object.assign(c.t, { lie: 1, sit: 0.3, lieSide: side, eye: 0 });
    c.sleeping = true;
    c.sleepBreath = 1;
    c.setPlan([...sleepSteps(D(30, 80, sc, 2)), ...wakeUp(sc), { pose: { lie: 0, sit: 1 }, dur: 3.5 }, ...reset()], 'asleep');
  };

  SL.assignActivity = function (sc, c) {
    const s = sc.sleepy;
    const pool = ['wander', 'sitLook', 'stretch', 'doze', 'nap', 'cuddle', ...sc.activities];
    const cands = [];
    let partners = [];
    for (const name of pool) {
      const a = A[name];
      if (!a) continue;
      if (a.avail && !a.avail(sc, c)) continue;
      let w = a.w(s) * (sc.weights[name] || 1);
      if (c.lastAct === name) w *= 0.12;
      if (a.pair) {
        partners = sc.creatures.filter((o) => o !== c && !o.sleeping && !o.mount && (!o.busy() || (A[o.actName] && A[o.actName].interruptible)));
        if (!partners.length) continue;
      }
      cands.push([w, name]);
    }
    const name = SL.weighted(cands) || 'wander';
    const a = A[name];
    c.lastAct = name;
    if (a.pair) {
      const o = pick(partners);
      o.lastAct = name;
      a.build(sc, c, o);
    } else {
      c.setPlan(a.build(sc, c), name);
    }
  };
})(window.SL);
