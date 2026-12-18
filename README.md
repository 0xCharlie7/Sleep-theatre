# Sleep Theatre

### ▶ [Watch it live: 0xcharlie7.github.io/Sleep-theatre](https://0xcharlie7.github.io/Sleep-theatre/)

**A TV channel to fall asleep to.** Soft, huggable plushies live out their night across slowly changing scenes, with warm light, generative sound and a sleep timer that gently fades everything to black.

Three art styles: **Hand-drawn** (painted sprites), **Classic** (everything drawn in code) and **3D** (real-time Three.js scenes with depth). No frameworks, no build step: everything runs in the browser with Canvas 2D and the Web Audio API.

### Hand-drawn (default)

![Hand-drawn bedroom](docs/screenshots/drawn-bedroom.jpg)

| Meadow | Campfire | Above the clouds |
|---|---|---|
| ![Hand-drawn meadow](docs/screenshots/drawn-meadow.jpg) | ![Hand-drawn campfire](docs/screenshots/drawn-campfire.jpg) | ![Hand-drawn clouds](docs/screenshots/drawn-clouds.jpg) |

### Classic

| Bedroom | Meadow |
|---|---|
| ![Classic bedroom](docs/screenshots/bedroom.jpg) | ![Classic meadow](docs/screenshots/meadow.jpg) |
| **Campfire** | **Above the clouds** |
| ![Classic campfire](docs/screenshots/campfire.jpg) | ![Classic clouds](docs/screenshots/clouds.jpg) |

### 3D

| Bedroom | Meadow |
|---|---|
| ![3D bedroom](docs/screenshots/3d-bedroom.jpg) | ![3D meadow](docs/screenshots/3d-meadow.jpg) |
| **Campfire** | **Above the clouds** |
| ![3D campfire](docs/screenshots/3d-campfire.jpg) | ![3D clouds](docs/screenshots/3d-clouds.jpg) |

### Scene picker

![Scene picker with the art-style switch](docs/screenshots/picker.png)

## Quick start

The easiest way is the [live version](https://0xcharlie7.github.io/Sleep-theatre/), hosted on GitHub Pages straight from the `main` branch. Nothing to install.

To run it locally, open `index.html` in any modern browser. That's it.

To watch it on a TV, tablet or phone on the same network, serve the folder:

```bash
python3 -m http.server 8080
# then open http://<your-computer-ip>:8080 on the other device
```

Pick a sleep timer, press **Good night**, then choose an art style (Hand-drawn, Classic or 3D) and a scene. Best in landscape and fullscreen.

### Controls

| Key | Action |
|---|---|
| `F` | Fullscreen |
| `M` | Mute / unmute |
| `B` | Lullaby on / off |
| `N` | Skip to the next scene |
| `A` | Auto-change scenes on / off (off by default) |

Controls appear when you move the mouse or touch the screen and hide themselves after a few seconds. Volume, lullaby and timer choices are remembered.

## What you'll see

- **Six plushies** (Cloud, Lilac, Crumb, Mist, Pip and Flake) with fleece-like fur, blushing cheeks and slow-blinking eyes. They breathe, yawn, stretch, sit, lie down, cuddle up in pairs and doze off with little floating *z*'s.
- **Five scenes, each with its own soundscape**, chosen from a picker with live previews:
  - **Cozy bedroom**: bed, beanbag, string lights, a lamp, soft room tone.
  - **Rainy night**: the same bedroom with rain running down the window.
  - **Night meadow**: a hammock between two trees, a fence to hop over ("counting sheep"), fireflies, swaying grass.
  - **Campfire**: logs to sit on and warm their paws, a tent, drifting embers.
  - **Above the clouds**: they float, nap on cloud pillows and watch sky lanterns rise.
- **Three art styles**, each with the same five scenes, behaviours, particles and sounds. *Hand-drawn* (the default) uses painted backgrounds, props and plushies (AI-generated illustrations, cut out and animated in code). *Classic* is drawn entirely in code. *3D* rebuilds every scene in real 3D with Three.js: perspective, soft shadows, a slowly drifting camera, and plushies that walk towards and away from you. Auto-change only moves between scenes of the style you picked.
- **Stay or wander.** By default you stay in the scene you picked. Turn on auto-change (the loop button, or `A`) and it moves to a new scene every 4–7 minutes with a 16-second crossfade; the sound crossfades too. The arrow button skips to another scene right away.
- **It never repeats.** Activities are picked at random with weights, durations vary, and all idle motion is driven by smooth noise seeded fresh every session.
- **The night progresses.** Over time the plushies sleep more and move slower, the picture dims, the music thins out and (with auto-change on) scenes last longer. With a timer, the last 20% fades to black and silence, and the screen wake lock is released.

## Why it should make you sleepy

Each element is there for a reason. Where the evidence is weaker, that's stated.

| Element | Why | Reference |
|---|---|---|
| **Guided breathing at ~6 breaths/min** (4 s in, 6 s out), slowing to ~5/min | Slow paced breathing increased vagal activity and improved sleep quality in people with insomnia. The lamp/fire/moon glow, the background noise and the awake plushies all breathe at this pace so you can sync without thinking about it. | Tsai et al., 2015, *Psychophysiology* |
| **Pink and brown noise bed** | Pink noise has been linked to deeper, more stable slow-wave sleep. Note: the strongest studies use pulses phase-locked to slow waves, not continuous noise. Here it works as a gentle masking background. | Ngo et al., 2013, *Neuron*; Papalambros et al., 2017, *Front. Hum. Neurosci.* |
| **Slow, percussion-free pentatonic lullaby** at low volume | Listening to music may improve subjective sleep quality in adults with insomnia. | Jespersen et al., 2022, Cochrane Review |
| **Warm, dark palette with no strong blues; brightness slowly drops** | Light at night, especially blue-ish light, suppresses melatonin and delays the circadian clock. | Chang et al., 2015, *PNAS* |
| **Contagious yawns** | Seeing someone yawn makes you yawn. When one plushie yawns, the others may catch it, and so might you. | Provine, 1986, *Ethology* |
| **Nothing sudden**: no cuts, no jump scares, slow motion, nature sounds (rain, wind, crickets, fire) | Predictable, low-arousal content. Crickets and rain also calm down as the night goes on. | General sleep-hygiene guidance |

Binaural beats were deliberately left out: the evidence is thin and they require headphones.

## How it works

```
index.html            UI: intro, scene picker, controls, end screen
css/styles.css
js/util.js            randomness, smooth noise, color helpers, breathing curve
js/creature.js        plushie sprite generation, face/arms/feet, step-based animation
js/activities.js      what they do: nap, hammock, counting sheep, campfire, floating…
js/scenes.js          the classic scenes, their props and lighting (+ SL.SCENE_INFO for the picker)
js/drawn.js           the hand-drawn style: same scenes rebuilt from painted sprites (SL.STYLES)
js/three-scenes.js    the 3D style: same scenes and plushie brains, rendered with Three.js
js/vendor/three.min.js  Three.js r160 (MIT), bundled so it works offline
js/audio.js           Web Audio engine: per-scene ambiences + generative lullaby
js/director.js        night clock, guided breathing, scene changes, auto-change, sleep timer
js/main.js            30 fps loop, picker, controls, Screen Wake Lock
assets/previews/      picker thumbnails (classic: <key>.jpg, hand-drawn: drawn-<key>.jpg, 3D: 3d-<key>.jpg)
assets/drawn/         hand-drawn backgrounds, props and plushies (WebP with transparency)
```

**Styles.** `SL.STYLES` maps each art style to its own set of scene classes with the same keys (`bedroom`, `rainy`, `meadow`, `campfire`, `clouds`). The director builds scenes from the chosen style only, so auto-change never mixes styles. Every style reuses the same plushie brains (`js/creature.js`, `js/activities.js`), audio and night clock; only the drawing changes.

**Rendering: Classic.** Each plushie's body is pre-rendered once into an offscreen canvas: a squircle with a radial gradient for volume, a few thousand tiny strokes for fleece texture, and a blurred ring of short strokes for the fuzzy edge. Face, arms and feet are drawn live on top so they can blink, yawn, stretch and walk. Scene backgrounds are cached; only moving parts (stars, rain, grass, flames, clouds) are redrawn. A final grading pass multiplies the whole frame by a warm tint and adds light pools with additive blending, so everything shares the same lighting.

**Rendering: Hand-drawn.** `js/drawn.js` subclasses each classic scene and swaps the code-drawn art for painted sprites: a cover-fitted background per scene (its painted horizon sets where the floor is), cut-out props (bed, beanbag, logs, fire ring, tree, fence, cloud pillows, foreground grass) and four plushie bodies plus a paw used for arms and feet. Faces are still drawn in code on top, so blinking, yawning and sleeping work the same. Rain, fireflies, flames, embers and lanterns stay procedural so they keep moving; grass layers sway with a skew from their bottom edge.

**Rendering: 3D.** `js/three-scenes.js` builds each scene with Three.js primitives: a real ground plane, walls or sky dome, PBR materials with a velvet sheen on the plushies, soft shadows, a warm key light (lamp, fire, moon) that breathes with the guided rhythm, and a slowly drifting camera. The plushie's normalized `(x, z)` maps to world coordinates, so walking in `z` really moves towards or away from the camera. One shared WebGL renderer draws each scene, which is then copied into the main 2D canvas, so crossfades, night dimming, the sleep timer and the floating *z*'s work exactly as in the other styles. Grass sways in a vertex shader; scenes free their GPU memory when they fade out.

**Animation.** Every plushie runs a small queue of steps (`walk`, `pose`, `wait`, `glide`, `hop`, `call`, `waitFor`). Pose values ease exponentially toward their targets, which keeps all motion soft. When the queue empties, `assignActivity` picks the next activity from common and scene-specific ones, weighted by how far into the night we are, and avoids repeating the last one. Some activities reserve props (only one plushie in the bed or hammock at a time) and some involve two plushies (cuddling).

**Depth.** All styles share the same ground plane: `x` across, `z` into the screen. In the 2D styles `project(x, z)` gives screen position and scale, and props and plushies are depth-sorted each frame; props have a back and a front layer, so a plushie can sit *inside* a hammock or *under* a blanket. In 3D the depth buffer does this for free.

**Audio.** Everything is synthesized: looping noise buffers with click-free crossfaded loop points, filtered and modulated with LFOs into rain, wind, fire, room tone and air; crickets, raindrops and fire crackles are scheduled as short events; the lullaby is a kalimba-like voice walking over a D-pentatonic scale on top of slow detuned pads, through a generated convolution reverb.

## Extending it

- **New plushie:** add one line to `SL.CAST` in `js/creature.js` (`name`, `color`, `ears`: `bear` | `bunny` | `cat` | `tuft` | `none`, `size`). For the other styles, add it to `SL.DRAWN_CAST` in `js/drawn.js` (with a `plush-<kind>.webp` body) and to `SL.CAST_3D` in `js/three-scenes.js` (`k3`: `bear` | `bunny` | `cat` | `tuft`).
- **New scene:** create a class extending `Scene` in `js/scenes.js` (`build`, `drawBg`, `drawFg`, `lights`, props), register it in `SL.SCENES` and `SL.SCENE_INFO`, add a 16:9 thumbnail to `assets/previews/<key>.jpg`, add its activities in `js/activities.js` and an ambience in `LAYERS` in `js/audio.js`. Then add its twins: a `drawn(...)` class in `js/drawn.js` (background and sprites in `assets/drawn/`, thumbnail `drawn-<key>.jpg`) and a `Scene3D` subclass in `js/three-scenes.js` (thumbnail `3d-<key>.jpg`), each registered under the same key in `SL.STYLES`.
- **New art style:** add an entry to `SL.STYLES` (key → scene classes) and to `SL.STYLE_INFO` (the order there is the order in the picker; the first one is the default).
- **New activity:** add an entry to `SL.ACTS` with a weight function `w(sleepiness)` and a `build(scene, plushie)` that returns a list of steps, then list it in the scene's `activities`.

For debugging, the director is exposed as `window.sleepTheatre` (try `sleepTheatre.nextScene()`).

## Browser support

Recent Chrome, Edge, Firefox and Safari (desktop and mobile). Audio starts after the first tap, as browsers require. The Screen Wake Lock API keeps the screen on where supported. The 3D style needs WebGL; on devices without it the 3D option is simply not shown. It is the heaviest style, so on very old phones or TVs Hand-drawn or Classic will run smoother.

## References

- Tsai, H. J. et al. (2015). Efficacy of paced breathing for insomnia: enhances vagal activity and improves sleep quality. *Psychophysiology*.
- Ngo, H.-V. V. et al. (2013). Auditory closed-loop stimulation of the sleep slow oscillation enhances memory. *Neuron*.
- Papalambros, N. A. et al. (2017). Acoustic enhancement of sleep slow oscillations and concomitant memory improvement in older adults. *Frontiers in Human Neuroscience*.
- Jespersen, K. V. et al. (2022). Listening to music for insomnia in adults. *Cochrane Database of Systematic Reviews*.
- Chang, A.-M. et al. (2015). Evening use of light-emitting eReaders negatively affects sleep, circadian timing, and next-morning alertness. *PNAS*.
- Provine, R. R. (1986). Yawning as a stereotyped action pattern and releasing stimulus. *Ethology*.

## Credits

- Hand-drawn art: illustrations generated with AI image models (via ElevenLabs), then cut out and animated in code.
- 3D: [Three.js](https://threejs.org) r160, MIT licence (`js/vendor/three.LICENSE`).
- Everything else (plushies, scenes, sound, music) is generated procedurally in the browser.

Sleep Theatre is a relaxation aid, not a medical device. If you have ongoing trouble sleeping, talk to a healthcare professional.
