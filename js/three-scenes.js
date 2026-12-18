// "3D" art style: the same five scenes rebuilt in real 3D with Three.js (js/vendor/three.min.js).
// Plushies keep the exact same brain (js/creature.js + js/activities.js): they walk on a real
// ground plane, so moving in `z` now means walking towards or away from the camera.
// Each scene renders into one shared WebGL canvas that is then drawn into the main 2D canvas,
// so crossfades, night dimming and the sleep timer work exactly as in the other styles.
(function (SL) {
  'use strict';
  const T3 = window.THREE;
  if (!T3) return;
  // Skip the style entirely on devices without WebGL
  try {
    const t = document.createElement('canvas');
    if (!(t.getContext('webgl2') || t.getContext('webgl'))) return;
  } catch (e) { return; }

  const C = SL._classes;
  const { rr, pick, clamp, lerp, TAU } = SL;
  const N = (x) => SL.noise(x);
  const V3 = T3.Vector3;

  // World layout: normalized scene coords (x 0..1 across, z 0..1 back→front) map onto a ground plane
  const WD = 10, DD = 8, UW = 0.5; // world width, depth, world size of one "creature unit"
  const wx = (x) => (x - 0.5) * WD;
  const wz = (z) => lerp(-DD / 2, DD / 2, z);

  // ——— shared renderer ———
  let renderer = null;
  function getRenderer(W, H) {
    if (!renderer) {
      renderer = new T3.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(1);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T3.PCFSoftShadowMap;
      renderer.outputColorSpace = T3.SRGBColorSpace;
      renderer.toneMapping = T3.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.3;
    }
    if (renderer._w !== W || renderer._h !== H) {
      renderer.setSize(W, H, false);
      renderer._w = W; renderer._h = H;
    }
    return renderer;
  }

  // ——— helpers ———
  const std = (color, o = {}) => new T3.MeshStandardMaterial({
    color, roughness: o.rough != null ? o.rough : 0.92, metalness: 0, flatShading: !!o.flat,
    emissive: o.emissive != null ? o.emissive : 0x000000, emissiveIntensity: o.ei != null ? o.ei : 1,
    transparent: !!o.transparent, opacity: o.opacity != null ? o.opacity : 1, side: o.side || T3.FrontSide, map: o.map || null,
  });
  const basic = (color, o = {}) => new T3.MeshBasicMaterial({ color, transparent: !!o.transparent, opacity: o.opacity != null ? o.opacity : 1, map: o.map || null, side: o.side || T3.FrontSide, blending: o.add ? T3.AdditiveBlending : T3.NormalBlending, depthWrite: o.add ? false : true, fog: o.fog !== false });
  const plushMat = (color) => new T3.MeshPhysicalMaterial({ color, roughness: 0.95, metalness: 0, sheen: 1, sheenRoughness: 0.55, sheenColor: new T3.Color(0xfff0e4) });
  function mesh(geo, mat, cast = true, receive = true) {
    const m = new T3.Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = receive;
    return m;
  }
  function canvasTex(w, h, draw, repeat) {
    const c = SL.makeCanvas(w, h);
    draw(c.getContext('2d'), w, h);
    const t = new T3.CanvasTexture(c);
    t.colorSpace = T3.SRGBColorSpace;
    if (repeat) { t.wrapS = t.wrapT = T3.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
    t.anisotropy = 4;
    return t;
  }
  let glowTex = null;
  function glowSprite(color, size, opacity = 1) {
    if (!glowTex) {
      glowTex = canvasTex(64, 64, (x) => {
        const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(0.22, 'rgba(255,255,255,0.55)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g;
        x.fillRect(0, 0, 64, 64);
      });
    }
    const s = new T3.Sprite(new T3.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, blending: T3.AdditiveBlending, depthWrite: false }));
    s.scale.set(size, size, 1);
    return s;
  }
  function skyDome(stops, extra) {
    const tex = canvasTex(32, 512, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h);
      stops.forEach(([o, c]) => g.addColorStop(o, c));
      x.fillStyle = g;
      x.fillRect(0, 0, w, h);
    });
    const m = new T3.Mesh(new T3.SphereGeometry(90, 32, 16), new T3.MeshBasicMaterial({ map: tex, side: T3.BackSide, fog: false, depthWrite: false }));
    m.renderOrder = -10;
    if (extra) extra(m);
    return m;
  }
  function stars(n, opts = {}) {
    const groups = [];
    for (let k = 0; k < 3; k++) {
      const pos = [];
      for (let i = 0; i < n / 3; i++) {
        const th = rr(0, TAU), ph = rr(opts.minEl || 0.12, 1.45);
        const r = 85;
        pos.push(Math.cos(th) * Math.cos(ph) * r, Math.sin(ph) * r, Math.sin(th) * Math.cos(ph) * r - 10);
      }
      const g = new T3.BufferGeometry();
      g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3));
      const p = new T3.Points(g, new T3.PointsMaterial({ color: 0xfff0da, size: rr(0.25, 0.4), sizeAttenuation: true, transparent: true, opacity: 0.8, fog: false, depthWrite: false }));
      p.userData.ph = rr(0, TAU);
      groups.push(p);
    }
    return groups;
  }
  function moonTex(crescent) {
    return canvasTex(256, 256, (x) => {
      const g = x.createRadialGradient(110, 110, 10, 128, 128, 110);
      g.addColorStop(0, '#fff6e2');
      g.addColorStop(1, '#ead2ae');
      x.fillStyle = g;
      x.beginPath();
      x.arc(128, 128, 110, 0, TAU);
      x.fill();
      x.fillStyle = 'rgba(180,150,120,0.16)';
      [[90, 140, 22], [160, 100, 14], [150, 170, 12]].forEach(([a, b, r]) => { x.beginPath(); x.arc(a, b, r, 0, TAU); x.fill(); });
      if (crescent) {
        x.globalCompositeOperation = 'destination-out';
        x.beginPath();
        x.arc(175, 100, 100, 0, TAU);
        x.fill();
      }
    });
  }
  function moon(pos, size, crescent) {
    const g = new T3.Group();
    const s = new T3.Sprite(new T3.SpriteMaterial({ map: moonTex(crescent), fog: false, depthWrite: false }));
    s.scale.set(size, size, 1);
    g.add(s);
    const halo = glowSprite(0xf2dcc2, size * 4, 0.35);
    halo.material.fog = false;
    g.add(halo);
    g.position.copy(pos);
    g.renderOrder = -5;
    return g;
  }
  function moonLight(scene, pos, color = 0xd9c8e0, intensity = 0.6) {
    const l = new T3.DirectionalLight(color, intensity);
    l.position.copy(pos);
    l.castShadow = true;
    l.shadow.mapSize.set(1024, 1024);
    const s = l.shadow.camera;
    s.left = -9; s.right = 9; s.top = 9; s.bottom = -9; s.near = 1; s.far = 80;
    l.shadow.bias = -0.0008;
    l.shadow.radius = 4;
    scene.add(l);
    scene.add(l.target);
    return l;
  }

  // ——— plushie ———
  const KIND_COLORS = { bear: 0xf4eee6, bunny: 0xece2ef, cat: 0xf6e6d8, tuft: 0xf1ede8 };
  const darkMat = new T3.MeshBasicMaterial({ color: 0x2b1f24 });
  const pinkMat = new T3.MeshBasicMaterial({ color: 0xee9a9a, transparent: true, opacity: 0.5, depthWrite: false });
  const innerEar = new T3.MeshStandardMaterial({ color: 0xe8b3b0, roughness: 1 });
  const tongueMat = new T3.MeshBasicMaterial({ color: 0xe08890 });

  class Plush3D {
    constructor(c) {
      this.c = c;
      const kind = c.spec.k3;
      const m = plushMat(c.spec.color3 || KIND_COLORS[kind]);
      this.root = new T3.Group();
      this.body = new T3.Group();
      this.root.add(this.body);
      const torso = mesh(new T3.SphereGeometry(1, 40, 28), m);
      torso.scale.set(1, 0.92, 0.9);
      torso.position.y = 0.92;
      this.body.add(torso);
      // ears
      const ear = (geo, x, y, rz, inner) => {
        const e = mesh(geo, m);
        e.position.set(x, y, -0.05);
        e.rotation.z = rz;
        this.body.add(e);
        if (inner) {
          const i = mesh(inner, innerEar, false, false);
          i.position.set(x * 0.98, y + (inner.parameters && inner.parameters.length ? 0 : -0.01), 0.12);
          i.rotation.z = rz;
          i.scale.z = 0.35;
          this.body.add(i);
        }
      };
      for (const s of [-1, 1]) {
        if (kind === 'bear') ear(new T3.SphereGeometry(0.3, 20, 14), s * 0.62, 1.62, 0, new T3.SphereGeometry(0.16, 16, 10));
        if (kind === 'bunny') ear(new T3.CapsuleGeometry(0.17, 0.7, 6, 14), s * 0.34, 2.05, -s * 0.2, new T3.CapsuleGeometry(0.08, 0.5, 4, 10));
        if (kind === 'cat') ear(new T3.ConeGeometry(0.26, 0.46, 18), s * 0.52, 1.72, -s * 0.38, new T3.ConeGeometry(0.13, 0.26, 12));
      }
      if (kind === 'tuft') {
        const t = mesh(new T3.TorusGeometry(0.1, 0.045, 8, 16, Math.PI * 1.5), m);
        t.position.set(0, 1.86, 0.05);
        this.body.add(t);
      }
      // face
      // body is an ellipsoid (1, 0.92, 0.9) centred at y=0.92: put each feature right on its surface
      const surf = (x, y) => 0.9 * Math.sqrt(Math.max(0, 1 - x * x - ((y - 0.92) / 0.92) ** 2));
      this.face = new T3.Group();
      this.face.position.set(0, 1.0, 0);
      this.body.add(this.face);
      this.eyes = []; this.closed = [];
      for (const s of [-1, 1]) {
        const e = new T3.Mesh(new T3.SphereGeometry(0.085, 16, 12), darkMat);
        e.position.set(s * 0.28, 0, surf(0.28, 1.0) + 0.01);
        e.scale.set(1, 1.4, 0.45);
        this.face.add(e);
        this.eyes.push(e);
        const hl = new T3.Mesh(new T3.SphereGeometry(0.022, 8, 6), new T3.MeshBasicMaterial({ color: 0xfffaf0 }));
        hl.position.set(-0.025, 0.035, 0.07);
        e.add(hl);
        const cl = new T3.Mesh(new T3.TorusGeometry(0.065, 0.016, 8, 18, Math.PI), darkMat);
        cl.position.set(s * 0.28, -0.01, surf(0.28, 1.0) + 0.02);
        cl.rotation.z = Math.PI;
        this.face.add(cl);
        this.closed.push(cl);
        const ch = new T3.Mesh(new T3.CircleGeometry(0.12, 20), pinkMat);
        ch.position.set(s * 0.5, -0.17, surf(0.5, 0.83) + 0.015);
        ch.rotation.y = s * 0.55;
        ch.scale.y = 0.6;
        this.face.add(ch);
      }
      this.smile = new T3.Group();
      for (const s of [-1, 1]) {
        const a = new T3.Mesh(new T3.TorusGeometry(0.032, 0.012, 6, 12, Math.PI), darkMat);
        a.rotation.z = Math.PI;
        a.position.set(s * 0.032, -0.17, surf(0.04, 0.83) + 0.01);
        this.smile.add(a);
      }
      this.face.add(this.smile);
      this.mouth = new T3.Mesh(new T3.SphereGeometry(0.06, 14, 10), darkMat);
      this.mouth.position.set(0, -0.2, surf(0, 0.8) - 0.01);
      const tongue = new T3.Mesh(new T3.SphereGeometry(0.035, 10, 8), tongueMat);
      tongue.position.set(0, -0.45, 0.4);
      this.mouth.add(tongue);
      this.face.add(this.mouth);
      // arms and feet
      this.arms = [];
      for (const s of [-1, 1]) {
        const pivot = new T3.Group();
        pivot.position.set(s * 0.8, 1.02, 0.12);
        const a = mesh(new T3.SphereGeometry(0.2, 16, 12), m);
        a.scale.set(0.85, 1.3, 0.85);
        a.position.y = -0.22;
        pivot.add(a);
        this.body.add(pivot);
        this.arms.push(pivot);
      }
      this.feet = [];
      for (const s of [-1, 1]) {
        const f = mesh(new T3.SphereGeometry(0.24, 16, 12), m);
        f.scale.set(1, 0.6, 1.2);
        f.position.set(s * 0.4, 0.1, 0.4);
        this.body.add(f);
        this.feet.push(f);
      }
      this.yaw = 0;
    }
    update(T, breathG, dt) {
      const c = this.c, P = c.p;
      const s = UW * c.size;
      const floatBob = c.floatAmt * (Math.sin(T * 0.55 + c.breathOff) * 0.14 + 0.05);
      const elev = (P.lift + c.hopElev + c.baseElev + floatBob) * UW;
      const ph = Math.abs(Math.sin(c.walkPhase));
      const bob = c.moveAmt * ph * 0.07 * s * 2;
      this.root.position.set(wx(c.x), elev + bob, wz(c.z));
      this.root.scale.setScalar(s);
      // turn: a little towards the walking direction / gaze, never fully sideways
      const target = c.face * 0.7;
      this.yaw += (target - this.yaw) * Math.min(1, dt * 2.5);
      this.root.rotation.y = this.yaw;
      const sway = Math.sin(T * 0.55 + c.breathOff) * 0.06 * c.swayAmt;
      this.root.rotation.z = -(P.tilt + P.lean + sway + c.mountTilt + P.lieSide * P.lie * 0.16 + c.moveAmt * Math.sin(c.walkPhase) * 0.035);
      // breathing + squash (same maths as the 2D plushies)
      const bSleep = SL.breathAt((T + c.breathOff) / 12, 0.42);
      const b = lerp(breathG, bSleep, c.sleepBreath);
      const amp = lerp(0.03, 0.05, c.sleepBreath);
      const land = c.moveAmt * (1 - ph) * 0.035;
      const sx = 1 + amp * 0.5 * b + land * 0.7 + P.lie * 0.32 + P.sit * 0.05;
      const sy = 1 + amp * b - land - P.lie * 0.36 - P.sit * 0.07;
      this.body.scale.set(sx, sy, sx + P.lie * 0.1);
      // eyes
      const closure = c.blink > 0 ? Math.sin(Math.PI * c.blink) : 0;
      const open = clamp(P.eye * (1 - closure), 0, 1);
      const shut = open <= 0.14;
      for (const e of this.eyes) { e.visible = !shut; e.scale.y = 1.4 * Math.max(open, 0.15); }
      for (const e of this.closed) e.visible = shut;
      this.face.position.x = P.lookX * 0.07;
      this.face.position.y = 1.0 + P.lookY * 0.05;
      const yawn = P.yawn > 0.06;
      this.mouth.visible = yawn;
      this.smile.visible = !yawn;
      if (yawn) this.mouth.scale.set(0.8 + P.yawn * 0.6, 0.6 + P.yawn * 2.2, 0.5);
      // arms
      this.arms.forEach((a, i) => {
        const sgn = i ? 1 : -1;
        const raise = i ? P.armR : P.armL;
        a.rotation.z = sgn * (0.3 + raise * 2.5 + c.floatAmt * 0.25);
        a.rotation.x = -P.armIn * 1.1;
      });
      // feet: forward when sitting, stepping when walking, dangling when floating
      this.feet.forEach((f, i) => {
        const lift = c.moveAmt * Math.max(0, Math.sin(c.walkPhase + (i ? 0 : Math.PI))) * 0.14;
        f.position.set((i ? 1 : -1) * lerp(0.4, 0.46, P.sit), 0.1 + lift + P.sit * 0.05 - c.floatAmt * 0.06, lerp(0.4, 0.68, P.sit));
      });
    }
  }

  // ——— base 3D scene ———
  class Scene3D extends C.Scene {
    constructor(name) {
      super(name);
      this.is3d = true;
      this.walk = { x: [0.14, 0.86], z: [0.22, 0.9] };
      this.plushes = new Map();
      this.anim = [];
      this.camBase = new V3(0, 3.4, 10.5);
      this.camLook = new V3(0, 0.95, 0);
    }
    screenToX(fx) { return fx; }
    xu(z, u) { return (u * UW) / WD; }
    project(x, z) {
      const cam = this.camera;
      const a = new V3(wx(x), 0, wz(z)).project(cam);
      const b = new V3(wx(x), UW, wz(z)).project(cam);
      const X = ((a.x + 1) / 2) * this.W, Y = ((1 - a.y) / 2) * this.H;
      return { X, Y, s: 1, u: Math.abs(Y - ((1 - b.y) / 2) * this.H) };
    }
    build() {
      if (!this.scene3) {
        this.scene3 = new T3.Scene();
        this.camera = new T3.PerspectiveCamera(38, this.W / this.H, 0.1, 220);
        this.camera.position.copy(this.camBase);
        this.camera.lookAt(this.camLook);
        this.setup(this.scene3);
        // soft warm fill from the viewer's side so faces always read, even when backlit
        const fill = new T3.DirectionalLight(0xffe6d8, this.fill != null ? this.fill : 1.0);
        fill.position.set(1.5, 5, 14);
        this.scene3.add(fill);
      }
      this.camera.aspect = this.W / this.H;
      // keep the floor in frame on narrow screens
      this.camera.fov = this.W / this.H < 1.2 ? 52 : 38;
      this.camera.updateProjectionMatrix();
    }
    populate() { super.populate(SL.CAST_3D); }
    every(fn) { this.anim.push(fn); }
    render(ctx, T, g) {
      const { W, H } = this;
      for (const c of this.creatures) {
        let p = this.plushes.get(c);
        if (!p) { p = new Plush3D(c); this.plushes.set(c, p); this.scene3.add(p.root); }
        p.update(T, g.breath, 1 / 30);
      }
      for (const fn of this.anim) fn(T, g);
      const cam = this.camera;
      cam.position.set(this.camBase.x + Math.sin(T * 0.031) * 0.7, this.camBase.y + Math.sin(T * 0.022) * 0.15, this.camBase.z + Math.sin(T * 0.017) * 0.3);
      cam.lookAt(this.camLook);
      cam.updateMatrixWorld();
      const r = getRenderer(W, H);
      r.render(this.scene3, cam);
      ctx.drawImage(r.domElement, 0, 0, W, H);
      for (const c of this.creatures) c.drawZs(ctx, this);
      ctx.drawImage(this.vignette, 0, 0);
    }
    dispose() {
      if (!this.scene3) return;
      this.scene3.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
        for (const m of ms) { if (m.map && m.map !== glowTex) m.map.dispose(); m.dispose(); }
      });
      this.scene3 = null;
    }
    addStars(scene, n, minEl) {
      const groups = stars(n, { minEl });
      groups.forEach((p) => scene.add(p));
      this.every((T) => groups.forEach((p, i) => { p.material.opacity = 0.55 + 0.35 * Math.sin(T * (0.2 + i * 0.07) + p.userData.ph); }));
    }
  }

  // anchor-based prop (bed, beanbag, hammock, logs, pillows): plain data the activities understand
  const prop = (kind, x, z, elevU, extra = {}) => Object.assign({ kind, x, z, busy: null, anchor() { return { x: this.x, z: this.z, elev: elevU, tilt: 0 }; } }, extra);

  // ======================= BEDROOM (+ rainy) =======================
  class Bedroom3D extends Scene3D {
    constructor(rain = false) {
      super(rain ? 'rainy' : 'bedroom');
      this.rain = rain;
      this.audio = { name: 'bedroom', opts: { rain } };
      this.walk = { x: [0.12, 0.84], z: [0.3, 0.9] };
      this.activities = ['bedNap', 'beanSit', 'windowGaze'];
      this.weights = { nap: 0.6 };
      this.camLook = new V3(0, 1.3, 0);
      this.camBase = new V3(0, 3.3, 10.2);
      this.props = [
        prop('bed', 0.75, 0.16, 1.25, { avoid: [0.2, 0.16, 0] }),
        prop('beanbag', 0.17, 0.62, 0.95, { avoid: [0.09, 0.08] }),
      ];
    }
    winCenterX() { return 0.5 + -3.2 / WD; }
    setup(S) {
      S.fog = new T3.Fog(0x1a1016, 14, 40);
      S.background = new T3.Color(0x120a10);
      S.add(new T3.HemisphereLight(0xa88aa0, 0x3a2820, this.rain ? 1.0 : 1.15));
      // floor with planks
      const wood = canvasTex(512, 512, (x, w, h) => {
        x.fillStyle = '#4a3026';
        x.fillRect(0, 0, w, h);
        for (let i = 0; i < 8; i++) {
          x.fillStyle = SL.mix('#4a3026', i % 2 ? '#5a3a2c' : '#3d271f', 0.6);
          x.fillRect(0, i * 64, w, 62);
          x.fillStyle = 'rgba(0,0,0,0.25)';
          x.fillRect(0, i * 64 + 62, w, 2);
          x.fillRect(rr(0, w), i * 64, 2, 64);
        }
      }, [3, 4]);
      const floor = mesh(new T3.PlaneGeometry(18, 14), std(0xffffff, { map: wood, rough: 0.8 }), false, true);
      floor.rotation.x = -Math.PI / 2;
      floor.position.z = 1;
      S.add(floor);
      // walls
      const paper = canvasTex(256, 256, (x, w, h) => {
        x.fillStyle = '#5a3f4a';
        x.fillRect(0, 0, w, h);
        x.fillStyle = 'rgba(255,225,210,0.07)';
        for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { x.beginPath(); x.arc(i * 42 + (j % 2) * 21 + 10, j * 42 + 10, 3, 0, TAU); x.fill(); }
      }, [5, 2]);
      const wallMat = std(0xffffff, { map: paper, rough: 1 });
      const back = mesh(new T3.PlaneGeometry(18, 8), wallMat, false, true);
      back.position.set(0, 4, -4.5);
      S.add(back);
      for (const s of [-1, 1]) {
        const side = mesh(new T3.PlaneGeometry(14, 8), wallMat, false, true);
        side.position.set(s * 8, 4, 2);
        side.rotation.y = -s * Math.PI / 2;
        S.add(side);
      }
      const base = mesh(new T3.BoxGeometry(18, 0.25, 0.1), std(0x2e1e24));
      base.position.set(0, 0.12, -4.45);
      S.add(base);
      // window: night (or rainy) sky behind the glass
      const wx0 = -3.2, wy = 3.0, ww = 3.0, wh = 2.4;
      const skyTex = canvasTex(512, 410, (x, w, h) => {
        const g = x.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, this.rain ? '#1c1624' : '#1b1228');
        g.addColorStop(1, this.rain ? '#3a2e40' : '#4a2c4c');
        x.fillStyle = g;
        x.fillRect(0, 0, w, h);
        if (!this.rain) {
          x.fillStyle = '#fff0da';
          for (let i = 0; i < 60; i++) { x.globalAlpha = rr(0.3, 0.9); x.fillRect(rr(0, w), rr(0, h * 0.6), 2, 2); }
          x.globalAlpha = 1;
          x.fillStyle = '#f6e6c8';
          x.beginPath(); x.arc(w * 0.7, h * 0.25, 30, 0, TAU); x.fill();
        }
        let rx = 0;
        while (rx < w) {
          const bw = rr(50, 110), bh = rr(60, 140);
          x.fillStyle = '#150e18';
          x.fillRect(rx, h - bh, bw, bh);
          for (let k = 0; k < 3; k++) if (Math.random() < 0.5) { x.fillStyle = 'rgba(255,200,140,0.7)'; x.fillRect(rx + rr(10, bw - 20), h - bh + rr(15, bh - 30), 10, 14); }
          rx += bw + rr(0, 20);
        }
      });
      const sky = new T3.Mesh(new T3.PlaneGeometry(ww, wh), new T3.MeshBasicMaterial({ map: skyTex }));
      sky.position.set(wx0, wy, -4.48);
      S.add(sky);
      // rain on the glass: a small canvas redrawn every frame
      if (this.rain) {
        const rc = SL.makeCanvas(256, 205);
        const rctx = rc.getContext('2d');
        const rtex = new T3.CanvasTexture(rc);
        const drops = Array.from({ length: 34 }, () => ({ x: Math.random(), y: Math.random(), r: rr(1.5, 3.5), v: 0, stick: rr(0, 3) }));
        const glass = new T3.Mesh(new T3.PlaneGeometry(ww, wh), new T3.MeshBasicMaterial({ map: rtex, transparent: true }));
        glass.position.set(wx0, wy, -4.46);
        S.add(glass);
        let last = 0;
        this.every((T) => {
          const dt = Math.min(0.1, T - last || 0); last = T;
          rctx.clearRect(0, 0, 256, 205);
          rctx.strokeStyle = 'rgba(215,205,225,0.18)';
          rctx.lineWidth = 1;
          rctx.beginPath();
          for (let i = 0; i < 40; i++) {
            const rx = ((i * 0.618 + Math.floor(T * 0.8 + i * 0.37) * 0.137) % 1) * 256;
            const ry = (((T * 0.5 + i * 0.173) % 1) * 1.2 - 0.1) * 205;
            rctx.moveTo(rx, ry); rctx.lineTo(rx - 1, ry + 12);
          }
          rctx.stroke();
          for (const d of drops) {
            d.stick -= dt;
            if (d.stick <= 0) { d.v += (rr(0.02, 0.09) - d.v) * 0.1; if (Math.random() < dt * 0.3) d.stick = rr(0.5, 4); } else d.v *= 0.9;
            d.y += d.v * dt;
            if (d.y > 1.05) { d.y = -0.05; d.x = Math.random(); }
            rctx.fillStyle = 'rgba(230,220,240,0.2)';
            rctx.fillRect(d.x * 256 - 0.5, d.y * 205 - d.r * 6, 1, d.r * 6);
            rctx.fillStyle = 'rgba(240,232,248,0.55)';
            rctx.beginPath(); rctx.arc(d.x * 256, d.y * 205, d.r, 0, TAU); rctx.fill();
          }
          rtex.needsUpdate = true;
        });
      }
      const frameMat = std(0x5d4337);
      [[0, wh / 2, ww + 0.25, 0.14], [0, -wh / 2, ww + 0.25, 0.14], [0, 0, ww, 0.08]].forEach(([dx, dy, w, h]) => {
        const b = mesh(new T3.BoxGeometry(w, h, 0.14), frameMat); b.position.set(wx0 + dx, wy + dy, -4.42); S.add(b);
      });
      [[-ww / 2, 0.14], [ww / 2, 0.14], [0, 0.08]].forEach(([dx, w]) => {
        const b = mesh(new T3.BoxGeometry(w, wh + 0.2, 0.14), frameMat); b.position.set(wx0 + dx, wy, -4.42); S.add(b);
      });
      const sill = mesh(new T3.BoxGeometry(ww + 0.6, 0.12, 0.4), std(0x6a4c3e)); sill.position.set(wx0, wy - wh / 2 - 0.12, -4.3); S.add(sill);
      // curtains, swaying very slowly
      const cloth = canvasTex(64, 256, (x, w, h) => {
        const g = x.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, '#6e4651'); g.addColorStop(0.5, '#8e6070'); g.addColorStop(1, '#6e4651');
        x.fillStyle = g; x.fillRect(0, 0, w, h);
      }, [3, 1]);
      for (const s of [-1, 1]) {
        const cur = mesh(new T3.PlaneGeometry(1.0, 3.4, 8, 1), std(0xffffff, { map: cloth, side: T3.DoubleSide }), true, true);
        cur.position.set(wx0 + s * (ww / 2 + 0.35), wy - 0.3, -4.3);
        const pos = cur.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 9) * 0.06);
        S.add(cur);
        this.every((T) => { cur.rotation.x = N(T * 0.05 + s * 9) * 0.03; });
      }
      // moonlight / grey rain light through the window
      const wl = new T3.SpotLight(this.rain ? 0x9a90b0 : 0xc8b8d8, this.rain ? 6 : 9, 16, 0.7, 0.8, 1.2);
      wl.position.set(wx0, wy + 1, -3.8);
      wl.target.position.set(wx0 + 1.2, 0, 1.5);
      S.add(wl); S.add(wl.target);
      // shelf with books and a plant
      const shelf = mesh(new T3.BoxGeometry(3.2, 0.1, 0.5), std(0x6a4a3c)); shelf.position.set(2.6, 3.4, -4.25); S.add(shelf);
      const bookCols = [0x7d5a5a, 0x5f6a5a, 0x8a6f4f, 0x6d5a78, 0x9a7f6a];
      let bx = 1.2;
      while (bx < 3.2) { const h = rr(0.45, 0.7), w = rr(0.12, 0.2); const b = mesh(new T3.BoxGeometry(w, h, 0.35), std(pick(bookCols))); b.position.set(bx, 3.45 + h / 2, -4.25); S.add(b); bx += w + 0.02; }
      const pot = mesh(new T3.CylinderGeometry(0.2, 0.15, 0.3, 16), std(0x8a5a44)); pot.position.set(3.75, 3.6, -4.25); S.add(pot);
      for (let i = 0; i < 6; i++) { const l = mesh(new T3.SphereGeometry(0.14, 10, 8), std(0x4f5f4a)); l.position.set(3.75 + rr(-0.2, 0.2), 3.85 + rr(0, 0.3), -4.25 + rr(-0.1, 0.1)); l.scale.set(1, 1.5, 0.6); S.add(l); }
      // rug
      const rug = mesh(new T3.CylinderGeometry(2.4, 2.4, 0.03, 48), std(0x7a4c48, {
        map: canvasTex(256, 256, (x) => { x.fillStyle = '#7a4c48'; x.fillRect(0, 0, 256, 256); x.strokeStyle = 'rgba(220,180,150,0.4)'; x.lineWidth = 4; x.setLineDash([8, 10]); x.beginPath(); x.arc(128, 128, 96, 0, TAU); x.stroke(); x.beginPath(); x.arc(128, 128, 60, 0, TAU); x.stroke(); }),
      }), false, true);
      rug.scale.z = 0.62;
      rug.position.set(0, 0.015, 0.6);
      S.add(rug);
      // bed
      const bed = new T3.Group();
      const bwood = std(0x6a4632);
      const frame = mesh(new T3.BoxGeometry(2.5, 0.35, 3.4), bwood); frame.position.y = 0.38; bed.add(frame);
      for (const [lx, lz] of [[-1.15, -1.6], [1.15, -1.6], [-1.15, 1.6], [1.15, 1.6]]) { const l = mesh(new T3.BoxGeometry(0.16, 0.25, 0.16), bwood); l.position.set(lx, 0.12, lz); bed.add(l); }
      const head = mesh(new T3.BoxGeometry(2.6, 1.5, 0.18), bwood); head.position.set(0, 1.2, -1.75); bed.add(head);
      const matt = mesh(new T3.BoxGeometry(2.3, 0.3, 3.2), std(0xe6d8c8)); matt.position.y = 0.7; bed.add(matt);
      const pillow = mesh(new T3.SphereGeometry(0.6, 20, 12), std(0xf2e8dc)); pillow.scale.set(1.4, 0.35, 0.6); pillow.position.set(0, 0.92, -1.25); bed.add(pillow);
      const quilt = mesh(new T3.BoxGeometry(2.45, 0.16, 2.1), std(0x9a6a78)); quilt.position.set(0, 0.92, 0.5); bed.add(quilt);
      const drop = mesh(new T3.BoxGeometry(2.45, 0.6, 0.1), std(0x8a5e6c)); drop.position.set(0, 0.68, 1.58); bed.add(drop);
      bed.position.set(wx(0.75), 0, wz(0.16) - 0.9);
      S.add(bed);
      // creature in bed lies near the pillow, under the quilt's top edge
      this.props[0].anchor = function () { return { x: 0.75, z: 0.16 - 1.4 / DD, elev: 1.55, tilt: 0 }; };
      // beanbag
      const bean = mesh(new T3.SphereGeometry(0.9, 28, 18), std(0xc08a3e, { rough: 1 })); bean.scale.set(1.1, 0.6, 1); bean.position.set(wx(0.17), 0.45, wz(0.62) - 0.15); S.add(bean);
      // nightstand + lamp (the warm key light, breathing slowly)
      const ns = mesh(new T3.BoxGeometry(1.0, 1.1, 0.9), std(0x5a3c31)); ns.position.set(4.7, 0.55, -3.9); S.add(ns);
      const lb = mesh(new T3.CylinderGeometry(0.06, 0.14, 0.6, 12), std(0xd8c8b0)); lb.position.set(4.7, 1.4, -3.9); S.add(lb);
      const shade = mesh(new T3.CylinderGeometry(0.28, 0.45, 0.5, 20, 1, true), std(0xf0d0a0, { emissive: 0xffb060, ei: 0.9, side: T3.DoubleSide }), false, false);
      shade.position.set(4.7, 1.9, -3.9); S.add(shade);
      const lamp = new T3.PointLight(0xffb070, 16, 20, 1.2);
      lamp.position.set(4.7, 1.85, -3.75);
      lamp.castShadow = true;
      lamp.shadow.mapSize.set(1024, 1024);
      lamp.shadow.bias = -0.002;
      lamp.shadow.radius = 5;
      S.add(lamp);
      const lg = glowSprite(0xffc080, 2.4, 0.55); lg.position.copy(shade.position); S.add(lg);
      this.every((T, g) => { lamp.intensity = 15 + 3 * g.breath; lg.material.opacity = 0.45 + 0.15 * g.breath; });
      // fairy lights along the top of the back wall
      const bulbs = [];
      for (let i = 0; i < 16; i++) {
        const t = i / 15, x = lerp(-6.5, 1.5, t), y = 6.2 - Math.sin(Math.PI * t) * 0.45;
        const col = pick([0xffcf8a, 0xffb38a, 0xffd9a8, 0xf7a78f]);
        const b = new T3.Mesh(new T3.SphereGeometry(0.05, 8, 6), new T3.MeshBasicMaterial({ color: col }));
        b.position.set(x, y, -4.4); S.add(b);
        const gs = glowSprite(col, 0.6, 0.5); gs.position.set(x, y, -4.35); S.add(gs);
        bulbs.push({ gs, ph: rr(0, TAU), sp: rr(0.2, 0.45) });
      }
      this.every((T) => bulbs.forEach((b) => { b.gs.material.opacity = 0.3 + 0.25 * Math.sin(T * b.sp + b.ph); }));
    }
  }
  class Rainy3D extends Bedroom3D { constructor() { super(true); } }

  // ======================= MEADOW =======================
  function grassField(S, n, area, colA, colB, scene, size = 1) {
    const geo = new T3.PlaneGeometry(0.07, 0.55, 1, 4);
    geo.translate(0, 0.275, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 0.55; pos.setX(i, pos.getX(i) * (1 - y * 0.9)); }
    const mat = std(colA, { side: T3.DoubleSide, rough: 1 });
    const uTime = { value: 0 };
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uTime;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 ip = instanceMatrix[3];
        float h = position.y / 0.55;
        transformed.x += sin(uTime * 0.9 + ip.x * 0.35 + ip.z * 0.2) * 0.12 * h * h;
        transformed.z += cos(uTime * 0.6 + ip.x * 0.2) * 0.05 * h * h;`);
    };
    const inst = new T3.InstancedMesh(geo, mat, n);
    inst.receiveShadow = true;
    const m = new T3.Matrix4(), q = new T3.Quaternion(), e = new T3.Euler(), s = new V3(), p = new V3();
    const cA = new T3.Color(colA), cB = new T3.Color(colB), cc = new T3.Color();
    for (let i = 0; i < n; i++) {
      p.set(rr(area[0], area[1]), 0, rr(area[2], area[3]));
      e.set(rr(-0.15, 0.15), rr(0, TAU), rr(-0.15, 0.15));
      q.setFromEuler(e);
      const k = rr(0.6, 1.4) * size;
      s.set(k, k * rr(0.8, 1.3), k);
      m.compose(p, q, s);
      inst.setMatrixAt(i, m);
      inst.setColorAt(i, cc.copy(cA).lerp(cB, Math.random()));
    }
    S.add(inst);
    scene.every((T) => { uTime.value = T; });
    return inst;
  }

  class Meadow3D extends Scene3D {
    constructor() {
      super('meadow');
      this.audio = { name: 'meadow', opts: {} };
      this.activities = ['hammock', 'sheep', 'stargaze', 'firefly'];
      this.walk = { x: [0.1, 0.9], z: [0.3, 0.92] };
      this.props = [
        prop('hammock', 0.75, 0.2, 1.9),
        { kind: 'tree', x: 0.58, z: 0.2, avoid: [0.05, 0.05] },
        { kind: 'tree', x: 0.92, z: 0.2, avoid: [0.05, 0.05] },
        { kind: 'fence', x: 0.3, z: 0.5, busy: null, avoid: [0.12, 0.06] },
      ];
    }
    setup(S) {
      S.fog = new T3.Fog(0x2a1d30, 18, 70);
      S.add(skyDome([[0, '#120c1d'], [0.4, '#2a1d38'], [0.5, '#5a3a4c'], [0.53, '#2a2030'], [1, '#1a1418']]));
      this.addStars(S, 600, 0.12);
      S.add(moon(new V3(-28, 26, -60), 9, false));
      S.add(new T3.HemisphereLight(0xa898c0, 0x34402a, 1.2));
      moonLight(S, new V3(-9, 15, 7), 0xe8d8ec, 1.3);
      const groundTex = canvasTex(256, 256, (x) => { x.fillStyle = '#34402c'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 1500; i++) { x.fillStyle = Math.random() < 0.5 ? 'rgba(80,100,60,0.25)' : 'rgba(20,28,16,0.25)'; x.fillRect(rr(0, 256), rr(0, 256), 3, 3); } }, [12, 12]);
      const ground = mesh(new T3.PlaneGeometry(160, 160), std(0xffffff, { map: groundTex, rough: 1 }), false, true);
      ground.rotation.x = -Math.PI / 2;
      S.add(ground);
      // distant hills
      for (let i = 0; i < 9; i++) {
        const h = mesh(new T3.SphereGeometry(1, 24, 12), std(i % 2 ? 0x2a2434 : 0x241e2c, { rough: 1 }), false, false);
        h.scale.set(rr(14, 24), rr(3, 7), rr(6, 10));
        h.position.set(-50 + i * 13 + rr(-4, 4), -1, -45 - rr(0, 10));
        S.add(h);
      }
      grassField(S, 2600, [-14, 14, -10, 6], 0x55663f, 0x7a8a58, this, 0.55);
      // flowers
      for (let i = 0; i < 70; i++) { const f = new T3.Mesh(new T3.SphereGeometry(0.04, 6, 4), new T3.MeshBasicMaterial({ color: pick([0xe8d5c8, 0xe2c4d0, 0xefe2b8]) })); f.position.set(rr(-12, 12), rr(0.2, 0.45), rr(-9, 5)); S.add(f); }
      // two trees with a hammock between them
      const tree = (x, z) => {
        const g = new T3.Group();
        const trunk = mesh(new T3.CylinderGeometry(0.2, 0.34, 3.2, 12), std(0x3a2a22));
        trunk.position.y = 1.6; g.add(trunk);
        const leaf = std(0x41583f, { rough: 1 });
        for (const [dx, dy, dz, r] of [[0, 3.8, 0, 1.25], [-0.9, 3.4, 0.2, 0.95], [0.9, 3.5, -0.1, 1.0], [-0.3, 4.5, 0, 0.9], [0.5, 4.3, 0.3, 0.8], [0.2, 3.6, 0.7, 0.8]]) {
          const c = mesh(new T3.IcosahedronGeometry(r, 2), leaf); c.position.set(dx, dy, dz); g.add(c);
        }
        g.position.set(x, 0, z);
        S.add(g);
        this.every((T) => { g.rotation.z = N(T * 0.07 + x) * 0.012; });
        return g;
      };
      const tz = wz(0.2), tx1 = wx(0.58), tx2 = wx(0.92);
      tree(tx1, tz); tree(tx2, tz);
      const ham = new T3.Group();
      const span = tx2 - tx1 - 0.9;
      const stripes = canvasTex(256, 64, (x) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#b06b55' : '#dcc6a8'; x.fillRect(i * 32, 0, 32, 64); } });
      // a shallow sling: an arc of a wide cylinder, centred on its lowest point
      const cloth = mesh(new T3.CylinderGeometry(1.0, 1.0, span, 24, 1, true, Math.PI * 1.225, Math.PI * 0.55), std(0xffffff, { map: stripes, side: T3.DoubleSide }));
      cloth.rotation.z = Math.PI / 2;
      cloth.position.y = 0;
      ham.add(cloth);
      const ropeMat = new T3.LineBasicMaterial({ color: 0xa58d74 });
      for (const s of [-1, 1]) {
        const g = new T3.BufferGeometry().setFromPoints([new V3(s * span / 2, -0.65, 0.76), new V3(s * (span / 2 + 0.45), -0.2, 0), new V3(s * span / 2, -0.65, -0.76)]);
        ham.add(new T3.Line(g, ropeMat));
      }
      ham.position.set((tx1 + tx2) / 2, 2.0, tz);
      S.add(ham);
      const hp = this.props[0];
      hp.swing = (T) => Math.sin((T * TAU) / 7.5) * (hp.busy && hp.busy.mount === hp ? 1 : 0.5);
      hp.anchor = (T) => { const s = hp.swing(T); return { x: 0.75 + (s * 0.12) / WD, z: 0.2, elev: 2.3, tilt: s * 0.05 }; };
      this.every((T) => { const s = hp.swing(T); ham.rotation.x = s * 0.06; ham.position.x = (tx1 + tx2) / 2 + s * 0.06; });
      // fence
      const fence = new T3.Group();
      const fw = std(0x6a5040);
      for (const dx of [-1.1, 0, 1.1]) { const p = mesh(new T3.BoxGeometry(0.16, 1.15, 0.16), fw); p.position.set(dx, 0.57, 0); fence.add(p); }
      for (const y of [0.8, 0.42]) { const r = mesh(new T3.BoxGeometry(2.6, 0.12, 0.1), fw); r.position.set(0, y, 0.06); fence.add(r); }
      fence.position.set(wx(0.3), 0, wz(0.5));
      S.add(fence);
      // fireflies
      const flies = Array.from({ length: 26 }, () => {
        const s = glowSprite(0xffd98a, 0.55, 0);
        s.userData = { x: rr(-9, 9), y: rr(0.3, 2.2), z: rr(-7, 4), ph: rr(0, TAU), sp: rr(0.25, 0.6), seed: rr(0, 300) };
        S.add(s);
        return s;
      });
      this.every((T) => flies.forEach((f) => {
        const u = f.userData;
        f.position.set(u.x + N(T * 0.05 + u.seed) * 2.5, u.y + N(T * 0.07 + u.seed + 40) * 0.5, u.z + N(T * 0.04 + u.seed + 90) * 2);
        const p = Math.max(0, Math.sin(T * u.sp + u.ph));
        f.material.opacity = p * p * 0.95;
      }));
    }
  }

  // ======================= CAMPFIRE =======================
  class Campfire3D extends Scene3D {
    constructor() {
      super('campfire');
      this.audio = { name: 'campfire', opts: {} };
      this.activities = ['logSit', 'fireNap'];
      this.weights = { wander: 0.6, nap: 0.6 };
      this.napZ = [0.66, 0.9];
      this.walk = { x: [0.12, 0.88], z: [0.3, 0.92] };
      this.props = [
        { kind: 'fire', x: 0.5, z: 0.42, avoid: [0.12, 0.1] },
        prop('log', 0.27, 0.5, 1.15, { avoid: [0.1, 0.06] }),
        prop('log', 0.74, 0.55, 1.15, { avoid: [0.1, 0.06] }),
        { kind: 'tent', x: 0.1, z: 0.08, avoid: [0.14, 0.12] },
      ];
    }
    setup(S) {
      S.fog = new T3.Fog(0x120c12, 14, 50);
      S.add(skyDome([[0, '#0b0810'], [0.45, '#1d1420'], [0.5, '#2e2027'], [0.52, '#120c10'], [1, '#0a0708']], (m) => {
        // faint milky way painted on the dome
        const t = m.material.map.image.getContext('2d');
        t.fillStyle = 'rgba(230,200,210,0.05)'; t.fillRect(8, 60, 16, 120);
      }));
      this.addStars(S, 900, 0.1);
      S.add(new T3.HemisphereLight(0x6a5a78, 0x2a1c16, 0.6));
      moonLight(S, new V3(8, 18, -10), 0x9a8ab0, 0.25);
      const dirt = canvasTex(256, 256, (x) => { x.fillStyle = '#3a2a22'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 1200; i++) { x.fillStyle = Math.random() < 0.5 ? 'rgba(90,70,55,0.3)' : 'rgba(20,14,10,0.3)'; x.fillRect(rr(0, 256), rr(0, 256), 3, 3); } }, [10, 10]);
      const ground = mesh(new T3.PlaneGeometry(140, 140), std(0xffffff, { map: dirt, rough: 1 }), false, true);
      ground.rotation.x = -Math.PI / 2;
      S.add(ground);
      grassField(S, 1200, [-16, 16, -12, 6], 0x3a4630, 0x4e5a3a, this, 0.45);
      // pine forest around the clearing
      const pineMat = [std(0x22302a, { rough: 1 }), std(0x283628, { rough: 1 })];
      for (let i = 0; i < 70; i++) {
        const a = rr(Math.PI * 0.95, Math.PI * 2.05), r = rr(15, 32);
        const x = Math.cos(a) * r * 1.3, z = Math.sin(a) * r * 0.8 - 6;
        if (z > 2) continue;
        const h = rr(4, 7.5), g = new T3.Group();
        for (let t = 0; t < 3; t++) { const c = mesh(new T3.ConeGeometry(h * 0.32 * (1 - t * 0.22), h * 0.5, 10), pick(pineMat)); c.position.y = h * 0.3 + t * h * 0.22; g.add(c); }
        const tr = mesh(new T3.CylinderGeometry(0.12, 0.18, h * 0.3, 6), std(0x2a1d16)); tr.position.y = h * 0.15; g.add(tr);
        g.position.set(x, 0, z);
        S.add(g);
      }
      for (let i = 0; i < 5; i++) { const m = mesh(new T3.ConeGeometry(rr(14, 22), rr(10, 16), 5), std(0x1a1520, { rough: 1, flat: true }), false, false); m.position.set(-50 + i * 25, 4, -70); S.add(m); }
      // tent with a lantern inside
      const tent = mesh(new T3.ConeGeometry(1.7, 2.3, 4, 1, true), std(0x9a7a58, { side: T3.DoubleSide }));
      tent.rotation.y = Math.PI / 4; tent.position.set(wx(0.1), 1.15, wz(0.08)); S.add(tent);
      const tl = new T3.PointLight(0xffb066, 3, 6, 1.5); tl.position.set(wx(0.1), 0.7, wz(0.08)); S.add(tl);
      const tg = glowSprite(0xffb066, 2.2, 0.35); tg.position.set(wx(0.1), 0.8, wz(0.08) + 0.9); S.add(tg);
      // fire: stones, crossed logs, flames, flickering light, embers
      const fx = wx(0.5), fz = wz(0.42);
      const stone = std(0x5a4c48, { rough: 1 });
      for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU; const s = mesh(new T3.DodecahedronGeometry(rr(0.18, 0.26), 1), stone); s.position.set(fx + Math.cos(a) * 0.85, 0.12, fz + Math.sin(a) * 0.85); S.add(s); }
      const lw = std(0x4a3020);
      for (const r of [0.5, -0.5, 1.6]) { const l = mesh(new T3.CylinderGeometry(0.1, 0.12, 1.4, 8), lw); l.rotation.z = Math.PI / 2 - 0.25; l.rotation.y = r; l.position.set(fx, 0.22, fz); S.add(l); }
      const flames = [];
      [[0, 1.4, 0xff8a3e, 0.32], [-0.18, 1.0, 0xff7a3a, 0.24], [0.2, 1.1, 0xffa050, 0.24], [0, 0.8, 0xffe0a0, 0.16], [0.08, 0.95, 0xffc070, 0.18]].forEach(([dx, h, col, r], k) => {
        const f = new T3.Mesh(new T3.ConeGeometry(r, h, 12, 1, true), basic(col, { transparent: true, opacity: 0.75, add: true }));
        f.position.set(fx + dx, 0.3 + h / 2, fz + rr(-0.1, 0.1));
        f.userData = { h, k, dx };
        S.add(f);
        flames.push(f);
      });
      const fl = new T3.PointLight(0xff9a4d, 30, 22, 1.6);
      fl.position.set(fx, 1.1, fz);
      fl.castShadow = true;
      fl.shadow.mapSize.set(1024, 1024);
      fl.shadow.bias = -0.003;
      fl.shadow.radius = 6;
      S.add(fl);
      const fg = glowSprite(0xffa050, 3.2, 0.55); fg.position.set(fx, 0.8, fz); S.add(fg);
      const embers = Array.from({ length: 26 }, () => { const s = glowSprite(0xffc070, 0.16, 0); s.userData = { age: rr(0, 4), life: rr(2.5, 4.5), x: 0, z: 0, seed: rr(0, 100) }; S.add(s); return s; });
      let last = 0;
      this.every((T, g) => {
        const dt = Math.min(0.1, T - last || 0); last = T;
        const f = 0.85 + 0.15 * N(T * 2.2) + 0.05 * g.breath;
        fl.intensity = 28 * f;
        fg.material.opacity = 0.45 * f;
        flames.forEach((m) => { const u = m.userData; const s = 1 + 0.25 * N(T * 1.1 + u.k * 7.3); m.scale.set(1 + 0.1 * N(T * 1.5 + u.k), s, 1); m.position.y = 0.3 + (u.h * s) / 2; m.position.x = fx + u.dx + N(T * 0.8 + u.k * 3) * 0.06; });
        embers.forEach((e) => {
          const u = e.userData; u.age += dt;
          if (u.age > u.life) { u.age = 0; u.x = fx + rr(-0.3, 0.3); u.z = fz + rr(-0.3, 0.3); }
          const t = u.age / u.life;
          e.position.set(u.x + N(T * 0.6 + u.seed) * 0.4, 0.8 + t * 3.5, u.z);
          e.material.opacity = Math.sin(Math.PI * t) * 0.9;
        });
      });
      // log seats
      for (const p of [this.props[1], this.props[2]]) {
        const l = mesh(new T3.CylinderGeometry(0.3, 0.32, 2.3, 14), std(0x6a4a34));
        l.rotation.z = Math.PI / 2; l.position.set(wx(p.x), 0.3, wz(p.z) - 0.05); S.add(l);
      }
    }
  }

  // ======================= CLOUDS =======================
  class Clouds3D extends Scene3D {
    constructor() {
      super('clouds');
      this.audio = { name: 'clouds', opts: {} };
      this.activities = ['float', 'pillowNap', 'lanternWatch'];
      this.walk = { x: [0.14, 0.86], z: [0.25, 0.9] };
      this.props = [prop('pillow', 0.28, 0.42, 1.3, { avoid: [0.1, 0.07] }), prop('pillow', 0.74, 0.6, 1.3, { avoid: [0.1, 0.07] })];
      this.camBase = new V3(0, 3.8, 10.5);
    }
    setup(S) {
      S.fog = new T3.Fog(0x9a7080, 18, 80);
      S.add(skyDome([[0, '#150e22'], [0.28, '#2a1b38'], [0.42, '#5a3654'], [0.5, '#b07a80'], [0.56, '#9a7080'], [1, '#6a4a5a']]));
      this.addStars(S, 500, 0.25);
      S.add(moon(new V3(30, 30, -60), 10, true));
      S.add(new T3.HemisphereLight(0xf0d8e4, 0x9a7088, 1.3));
      moonLight(S, new V3(10, 14, 6), 0xffe8e0, 1.1);
      // sea of clouds: layered soft puffs, slowly drifting
      const geo = new T3.IcosahedronGeometry(1, 3);
      const mat = std(0xffffff, { rough: 1 });
      const n = 700;
      const sea = new T3.InstancedMesh(geo, mat, n);
      sea.receiveShadow = true;
      const m = new T3.Matrix4(), q = new T3.Quaternion(), s = new V3(), p = new V3();
      const cc = new T3.Color(), cA = new T3.Color(0xfbe8ea), cB = new T3.Color(0xd8b4c4);
      for (let i = 0; i < n; i++) {
        const z = rr(-50, 9), far = clamp(-z / 50, 0, 1);
        const r = rr(0.7, 1.6) * (1 + far * 2.2);
        const top = rr(0, 1) < 0.5;
        p.set(rr(-26, 26) * (1 + far * 1.2), (top ? -r * 0.45 : -r * 0.85) + rr(-0.1, 0.15) - far * 2.2, z);
        s.set(r * rr(1.1, 1.6), r * rr(0.55, 0.75), r * rr(0.9, 1.2));
        m.compose(p, q, s);
        sea.setMatrixAt(i, m);
        sea.setColorAt(i, cc.copy(cA).lerp(cB, rr(0, 0.5) + far * 0.3));
      }
      S.add(sea);
      this.every((T) => { sea.position.x = Math.sin(T * 0.01) * 2; });
      // the floor they stand on: an invisible flat plane that still receives shadows
      const shadowFloor = new T3.Mesh(new T3.PlaneGeometry(40, 30), new T3.ShadowMaterial({ opacity: 0.18 }));
      shadowFloor.rotation.x = -Math.PI / 2; shadowFloor.position.y = 0.01; shadowFloor.receiveShadow = true; S.add(shadowFloor);
      // cloud pillows
      for (const pp of this.props) {
        const g = new T3.Group();
        for (let i = 0; i < 8; i++) { const b = mesh(new T3.IcosahedronGeometry(rr(0.45, 0.7), 3), std(0xf0d8dc, { rough: 1 })); b.position.set(rr(-0.9, 0.9), rr(0.1, 0.4), rr(-0.4, 0.4)); b.scale.y = 0.75; g.add(b); }
        g.position.set(wx(pp.x), 0, wz(pp.z) - 0.1);
        S.add(g);
      }
      // sky lanterns rising
      const lanterns = Array.from({ length: 8 }, (_, i) => {
        const g = new T3.Group();
        const body = new T3.Mesh(new T3.CylinderGeometry(0.18, 0.13, 0.35, 10), basic(0xffc887));
        const gl = glowSprite(0xffb066, 1.6, 0.6);
        g.add(body); g.add(gl);
        g.userData = { x: rr(-14, 14), z: rr(-20, 2), y: rr(-4, 14), v: rr(0.12, 0.25), seed: rr(0, 100) };
        S.add(g);
        return g;
      });
      let last = 0;
      this.every((T) => {
        const dt = Math.min(0.1, T - last || 0); last = T;
        lanterns.forEach((l) => {
          const u = l.userData; u.y += u.v * dt;
          if (u.y > 22) { u.y = -4; u.x = rr(-14, 14); u.z = rr(-20, 2); }
          l.position.set(u.x + N(T * 0.1 + u.seed) * 1.2, u.y, u.z);
        });
      });
    }
  }

  // ——— cast ———
  SL.CAST_3D = [
    { name: 'Cloud (3D)', k3: 'bear', size: 1.0 },
    { name: 'Lilac (3D)', k3: 'bunny', size: 0.92, color3: 0xece0f0 },
    { name: 'Flake (3D)', k3: 'cat', size: 0.88 },
    { name: 'Crumb (3D)', k3: 'tuft', size: 0.86, color3: 0xf6e4d4 },
    { name: 'Pip (3D)', k3: 'bear', size: 0.72, color3: 0xf2e6dc },
    { name: 'Mist (3D)', k3: 'tuft', size: 1.04 },
  ];
  // 3D plushies have no 2D sprite
  const prevBuild = SL.buildPlush;
  SL.buildPlush = (spec) => (spec.k3 ? {} : prevBuild(spec));

  SL.STYLES = SL.STYLES || { classic: SL.SCENES };
  SL.STYLES['3d'] = { bedroom: Bedroom3D, rainy: Rainy3D, meadow: Meadow3D, campfire: Campfire3D, clouds: Clouds3D };
  SL.STYLE_INFO = SL.STYLE_INFO || [{ key: 'classic', title: 'Classic' }];
  SL.STYLE_INFO.push({ key: '3d', title: '3D' });
})(window.SL);
