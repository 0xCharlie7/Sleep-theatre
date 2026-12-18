// Boot, animation loop (30 fps: plenty for slow motion and easier on the battery) and UI.
(function (SL) {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const canvas = $('scene');
  const audio = new SL.Audio();
  const dir = new SL.Director(canvas, audio);
  window.sleepTheatre = dir; // handy for debugging from the console

  const prefs = (() => {
    try { return JSON.parse(localStorage.getItem('sleep-theatre') || '{}'); } catch (e) { return {}; }
  })();
  const savePrefs = () => {
    try { localStorage.setItem('sleep-theatre', JSON.stringify(prefs)); } catch (e) { /* no storage */ }
  };

  // ——— loop ———
  let last = performance.now();
  let audioTick = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = (now - last) / 1000;
    if (dt < 1 / 31) return;
    last = now;
    dir.step(dt);
    if (!dir.ended) dir.render();
    audioTick += dt;
    if (audioTick > 0.1) {
      audioTick = 0;
      audio.tick(dir.breath, dir.night);
      updateLeft();
    }
  }
  requestAnimationFrame(frame);
  window.addEventListener('resize', () => dir.resize());

  // ——— keep the screen on while playing ———
  let lock = null;
  async function wake(on) {
    try {
      if (on && 'wakeLock' in navigator && !lock) {
        lock = await navigator.wakeLock.request('screen');
        lock.addEventListener('release', () => { lock = null; });
      } else if (!on && lock) {
        await lock.release();
        lock = null;
      }
    } catch (e) { /* not supported */ }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && dir.running && !dir.ended) wake(true);
  });

  // ——— intro ———
  let chosen = prefs.timer != null ? prefs.timer : 45;
  const chips = [...$('intro-timer').querySelectorAll('button')];
  const markChips = () => chips.forEach((b) => b.classList.toggle('on', +b.dataset.min === chosen));
  markChips();
  chips.forEach((b) => b.addEventListener('click', () => { chosen = +b.dataset.min; markChips(); }));

  $('vol').value = prefs.vol != null ? prefs.vol : 60;
  audio.vol = $('vol').value / 100;
  audio.musicOn = prefs.music !== false;
  $('btn-music').classList.toggle('on', audio.musicOn);

  // ——— scene picker ———
  const list = $('scene-list');
  // the picker always opens on the first style (Hand-drawn); the choice applies to this session
  let style = (SL.STYLE_INFO && SL.STYLE_INFO[0].key) || 'classic';
  const thumb = (key) => `assets/previews/${style === 'classic' ? '' : style + '-'}${key}.jpg`;
  const styleBox = $('style-switch');
  for (const s of SL.STYLE_INFO || []) {
    const b = document.createElement('button');
    b.textContent = s.title;
    b.dataset.style = s.key;
    b.setAttribute('role', 'radio');
    b.addEventListener('click', () => { style = s.key; renderStyle(); });
    styleBox.appendChild(b);
  }
  if (!styleBox.children.length) styleBox.hidden = true;
  function renderStyle() {
    for (const b of styleBox.children) {
      b.classList.toggle('on', b.dataset.style === style);
      b.setAttribute('aria-checked', String(b.dataset.style === style));
    }
    for (const img of list.querySelectorAll('img[data-key]')) img.src = thumb(img.dataset.key);
  }
  const card = (key, title, sound, media) => {
    const b = document.createElement('button');
    b.className = 'scene-card';
    b.dataset.scene = key;
    b.innerHTML = `${media}<div class="meta"><strong>${title}</strong><span>${sound}</span></div>`;
    b.addEventListener('click', () => begin(key));
    list.appendChild(b);
  };
  for (const s of SL.SCENE_INFO) {
    card(s.key, s.title, s.sound, `<img class="thumb" data-key="${s.key}" alt="">`);
  }
  const mix = SL.SCENE_INFO.filter((s) => s.key !== 'bedroom').map((s) => `<img data-key="${s.key}" alt="">`).join('');
  card('random', 'Surprise me', 'A random scene', `<div class="mix">${mix}</div>`);
  renderStyle();

  let picking = false;
  function openPicker(on) {
    picking = on;
    $('intro').classList.toggle('hidden', on);
    $('picker').classList.toggle('hidden', !on);
    if (on) setTimeout(() => list.querySelector('button').focus({ preventScroll: true }), 50);
  }
  $('start').addEventListener('click', () => openPicker(true));
  $('back').addEventListener('click', () => openPicker(false));

  function begin(key) {
    if (key === 'random') key = SL.pick(SL.SCENE_INFO).key;
    picking = false;
    prefs.timer = chosen; savePrefs();
    $('timer').value = String(chosen);
    dir.start(chosen, key, style);
    $('picker').classList.add('hidden');
    wake(true);
    poke();
  }

  dir.onEnd = () => {
    $('end').classList.remove('hidden');
    $('controls').classList.add('hidden');
    audio.suspend();
    wake(false);
  };
  $('again').addEventListener('click', () => {
    $('end').classList.add('hidden');
    audio.resume();
    dir.start(+$('timer').value);
    wake(true);
  });

  // ——— controls ———
  function setMuted(m) {
    audio.setMuted(m);
    $('btn-sound').classList.toggle('off', m);
  }
  $('btn-sound').addEventListener('click', () => setMuted(!audio.muted));
  $('vol').addEventListener('input', (e) => {
    audio.setVolume(e.target.value / 100);
    if (audio.muted && e.target.value > 0) setMuted(false);
    prefs.vol = +e.target.value; savePrefs();
  });
  const toggleMusic = () => {
    audio.setMusic(!audio.musicOn);
    $('btn-music').classList.toggle('on', audio.musicOn);
    prefs.music = audio.musicOn; savePrefs();
  };
  $('btn-music').addEventListener('click', toggleMusic);
  $('timer').addEventListener('change', (e) => {
    dir.setTimer(+e.target.value);
    prefs.timer = +e.target.value; savePrefs();
    updateLeft();
  });
  $('btn-next').addEventListener('click', () => dir.nextScene());
  const toggleAuto = () => {
    dir.setAutoChange(!dir.autoChange);
    $('btn-auto').classList.toggle('on', dir.autoChange);
    $('btn-auto').setAttribute('aria-pressed', String(dir.autoChange));
    $('btn-auto').title = dir.autoChange ? 'Auto-change scenes: on (A)' : 'Auto-change scenes: off (A)';
  };
  $('btn-auto').addEventListener('click', toggleAuto);
  const toggleFs = () => {
    const d = document;
    if (!d.fullscreenElement && !d.webkitFullscreenElement) {
      const el = d.documentElement;
      (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el);
    } else {
      (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    }
  };
  $('btn-fs').addEventListener('click', toggleFs);

  function updateLeft() {
    const r = dir.remaining();
    $('left').textContent = r == null ? '' : `${Math.ceil(r / 60)}′`;
  }

  // show controls on mouse move or touch; they hide by themselves
  let hideT = null;
  function poke() {
    if (!dir.running || dir.ended) return;
    $('controls').classList.remove('hidden');
    document.body.classList.remove('idle');
    clearTimeout(hideT);
    hideT = setTimeout(() => {
      $('controls').classList.add('hidden');
      document.body.classList.add('idle');
    }, 3500);
  }
  ['mousemove', 'pointerdown', 'touchstart'].forEach((ev) => window.addEventListener(ev, poke, { passive: true }));

  window.addEventListener('keydown', (e) => {
    if (!dir.running) {
      if (picking && e.key === 'Escape') openPicker(false);
      else if (!picking && e.key === 'Enter') openPicker(true);
      return;
    }
    const k = e.key.toLowerCase();
    if (k === 'f') toggleFs();
    else if (k === 'm') setMuted(!audio.muted);
    else if (k === 'n') dir.nextScene();
    else if (k === 'b') toggleMusic();
    else if (k === 'a') toggleAuto();
    poke();
  });
})(window.SL);
