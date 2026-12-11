/* ==========================================================================
   ICARUS: score
   A quiet film score generated live with the Web Audio API (no audio files).
   String ensemble chords in D minor move through a progression per chapter,
   with low strings beneath, a high choir-like air, a harp that answers the
   story, and a few dramatic hits (a low brass swell, a timpani, a riser).
   Wind, fire and the sea stay far back in the mix.
   The scroll chooses the chapter and its intensity; story moments send
   "icarus:cue" events. Exposed as window.IcarusSound.
   ========================================================================== */
(function () {
  "use strict";

  const AC = window.AudioContext || window.webkitAudioContext;
  const S = { supported: !!AC, on: false };
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  const MASTER = 0.5; // overall level: a score under the story, not over it

  // chords as MIDI notes, voiced around the middle of a string section
  const PROG = {
    calm:    [[50, 53, 57, 62], [46, 50, 53, 58], [41, 48, 53, 57], [48, 52, 55, 60]], // Dm  Bb  F   C
    story:   [[50, 53, 57, 64], [43, 50, 55, 58], [46, 53, 58, 62], [45, 52, 57, 61]], // Dm9 Gm  Bb  A
    warning: [[50, 53, 57, 62], [43, 50, 55, 58], [46, 50, 53, 58], [45, 49, 52, 57]], // Dm  Gm  Bb  A
    ascent:  [[50, 57, 62, 65], [53, 60, 65, 69], [48, 55, 60, 67], [46, 53, 58, 65]], // Dm  F   C   Bb  (open, rising)
    fall:    [[46, 53, 58, 62], [43, 50, 55, 58], [50, 53, 57, 62], [45, 52, 57, 61]], // Bb  Gm  Dm  A
    ending:  [[50, 53, 57, 62], [46, 50, 53, 58], [43, 50, 55, 58], [50, 57, 62, 66]], // Dm  Bb  Gm  D major
    flight:  [[50, 53, 57, 62], [46, 50, 53, 58], [48, 52, 55, 60], [45, 49, 52, 57]], // Dm  Bb  C   A
  };

  let ctx = null;
  let master, verbIn, noise, vib, analyser;
  const bus = {};
  let section = "calm";
  let step = -1;
  let current = PROG.calm[0];
  let nextChord = 0;
  let nextHarp = 0;
  let level = { ap: 0, fp: 0 };
  let timer = null;
  let ticking = false;
  let lastY = 0;
  let speed = 0;
  let toggles = [];

  /* ---------- building blocks ---------- */

  const gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const filter = (type, f, q = 0.7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };

  function pinkNoise(seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      }
    }
    return buf;
  }

  /** A dark concert-hall tail: decaying noise, smoothed so the highs die first. */
  function hall(seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const k = 0.55 - 0.45 * t; // the tail gets darker as it fades
        lp += k * ((Math.random() * 2 - 1) - lp);
        d[i] = lp * Math.pow(1 - t, 2.4) * (i < 200 ? i / 200 : 1);
      }
    }
    return buf;
  }

  function noiseLoop() {
    const s = ctx.createBufferSource();
    s.buffer = noise; s.loop = true;
    s.start(0, Math.random() * 3);
    return s;
  }

  function lfo(freq, depth, param, type = "sine") {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.value = freq;
    const g = gain(depth);
    o.connect(g); g.connect(param); o.start();
    return g;
  }

  function set(param, value, time = 0.8) {
    param.setTargetAtTime(value, ctx.currentTime, time);
  }

  /* ---------- the orchestra ---------- */

  function build() {
    ctx = new AC();
    noise = pinkNoise(6);

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -24; comp.knee.value = 18; comp.ratio.value = 3.5;
    comp.attack.value = 0.05; comp.release.value = 0.6;
    const top = filter("lowpass", 9000, 0.5);
    master = gain(0);
    master.connect(top); top.connect(comp); comp.connect(ctx.destination);
    analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
    comp.connect(analyser);

    const verb = ctx.createConvolver();
    verb.buffer = hall(6.5);
    verbIn = gain(1);
    const verbOut = gain(0.55);
    verbIn.connect(verb); verb.connect(verbOut); verbOut.connect(master);

    // shared vibrato for the strings
    const v = ctx.createOscillator(); v.frequency.value = 4.6;
    vib = gain(5); v.connect(vib); v.start();

    // strings: chords fade into here, through two gentle low-passes
    bus.stringsIn = gain(1);
    bus.stringsF = filter("lowpass", 900, 0.6);
    const soft = filter("lowpass", 3200, 0.5);
    bus.strings = gain(0);
    bus.stringsIn.connect(bus.stringsF); bus.stringsF.connect(soft); soft.connect(bus.strings);
    bus.strings.connect(master);
    const sSend = gain(0.75); bus.strings.connect(sSend); sSend.connect(verbIn);

    // low strings
    bus.lowIn = gain(1);
    const lowF = filter("lowpass", 420, 0.6);
    bus.low = gain(0);
    bus.lowIn.connect(lowF); lowF.connect(bus.low); bus.low.connect(master);
    const lSend = gain(0.35); bus.low.connect(lSend); lSend.connect(verbIn);

    // air: a high, breathing choir-like layer, mostly reverb
    bus.airIn = gain(1);
    const breathe = gain(0.7);
    lfo(0.18, 0.3, breathe.gain);
    bus.air = gain(0);
    bus.airIn.connect(breathe); breathe.connect(bus.air);
    bus.air.connect(verbIn);
    const aDry = gain(0.25); bus.air.connect(aDry); aDry.connect(master);

    // harp
    bus.harp = gain(1);
    bus.harp.connect(master);
    const hSend = gain(0.9); bus.harp.connect(hSend); hSend.connect(verbIn);

    // hits (brass swell, timpani, riser)
    bus.hits = gain(1);
    bus.hits.connect(master);
    const hitSend = gain(0.6); bus.hits.connect(hitSend); hitSend.connect(verbIn);

    // atmosphere, far back
    const wf = filter("bandpass", 420, 0.6);
    bus.wind = gain(0);
    noiseLoop().connect(wf); wf.connect(bus.wind); bus.wind.connect(master);
    lfo(0.07, 140, wf.frequency);
    bus.windF = wf;

    const sf = filter("lowpass", 380, 0.5);
    const swell = gain(0.5);
    lfo(0.08, 0.4, swell.gain);
    bus.sea = gain(0);
    noiseLoop().connect(sf); sf.connect(swell); swell.connect(bus.sea); bus.sea.connect(master);
    const seaSend = gain(0.4); bus.sea.connect(seaSend); seaSend.connect(verbIn);

    const ff = filter("bandpass", 700, 0.5);
    const flick = gain(0.7);
    lfo(3.1, 0.25, flick.gain, "triangle");
    lfo(0.7, 0.2, flick.gain);
    bus.fire = gain(0);
    noiseLoop().connect(ff); ff.connect(flick); flick.connect(bus.fire); bus.fire.connect(master);
  }

  /** One chord for the whole ensemble: slow bow attack, long release, a little movement inside. */
  function chord(notes, dur) {
    const t = ctx.currentTime + 0.05;
    const attack = Math.min(3.2, dur * 0.55);
    const release = 5;
    const end = t + dur + release + 0.2;

    const env = (g, peak) => {
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + attack);
      g.gain.setValueAtTime(peak, t + dur);
      g.gain.linearRampToValueAtTime(0, t + dur + release);
    };
    const voice = (type, f, lvl, dest, detune = 0, vibrato = true) => {
      const o = ctx.createOscillator();
      o.type = type; o.frequency.value = f; o.detune.value = detune + (Math.random() * 4 - 2);
      if (vibrato) {
        vib.connect(o.detune);
        o.onended = () => { try { vib.disconnect(o.detune); } catch (e) { /* already gone */ } };
      }
      const g = gain(lvl);
      o.connect(g); g.connect(dest);
      o.start(t); o.stop(end);
    };

    const strings = gain(0); strings.connect(bus.stringsIn); env(strings, 1);
    notes.forEach((m) => [-8, 0, 8].forEach((d) => voice("sawtooth", mtof(m), 0.016, strings, d)));

    const low = gain(0); low.connect(bus.lowIn); env(low, 1);
    voice("sawtooth", mtof(notes[0] - 12), 0.05, low, -4, false);
    voice("triangle", mtof(notes[0] - 12), 0.08, low, 4, false);
    voice("sine", mtof(notes[0] - 24), 0.07, low, 0, false);

    const air = gain(0); air.connect(bus.airIn); env(air, 1);
    const top = notes[notes.length - 1];
    voice("sine", mtof(top + 12), 0.03, air, -6);
    voice("sine", mtof(top + 12), 0.03, air, 6);
    voice("triangle", mtof(notes[1] + 24), 0.012, air, 0);
  }

  /** A harp string: bright edge that darkens, long natural decay. */
  function harp(m, vel = 0.5, when = 0) {
    const t = ctx.currentTime + when;
    const f0 = mtof(m);
    const f = filter("lowpass", f0 * 7, 0.4);
    f.frequency.setValueAtTime(f0 * 7, t);
    f.frequency.exponentialRampToValueAtTime(f0 * 1.5, t + 2.2);
    const g = gain(0);
    f.connect(g); g.connect(bus.harp);
    [[1, "triangle", 1], [2, "sine", 0.28], [3, "sine", 0.07]].forEach(([k, type, v]) => {
      const o = ctx.createOscillator();
      o.type = type; o.frequency.value = f0 * k;
      const og = gain(v);
      o.connect(og); og.connect(f);
      o.start(t); o.stop(t + 4.6);
    });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel * 0.075, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0004, t + 4.4);
  }

  /** Arpeggio from the chord that is playing now, an octave or two up. */
  function arpeggio(count = 3, gap = 0.42, up = 12, vel = 0.45, descending = false) {
    const tones = current.map((m) => m + up).concat(current.slice(1, 3).map((m) => m + up + 12));
    tones.sort((a, b) => (descending ? b - a : a - b));
    const startAt = Math.floor(Math.random() * Math.max(1, tones.length - count));
    for (let i = 0; i < count; i++) harp(tones[(startAt + i) % tones.length], vel * (1 - i * 0.08), i * gap);
  }

  /** The low brass swell films use for a turn in the story. */
  function brass(root = 38, peak = 0.13) {
    const t = ctx.currentTime;
    const f = filter("lowpass", 160, 1.2);
    f.frequency.setValueAtTime(160, t);
    f.frequency.linearRampToValueAtTime(1100, t + 1.2);
    f.frequency.exponentialRampToValueAtTime(220, t + 5);
    const g = gain(0);
    f.connect(g); g.connect(bus.hits);
    [[0, -7], [0, 7], [7, 0], [12, 3], [-12, 0]].forEach(([iv, d]) => {
      const o = ctx.createOscillator();
      o.type = "sawtooth"; o.frequency.value = mtof(root + iv); o.detune.value = d;
      const og = gain(iv === -12 ? 0.5 : 0.3);
      o.connect(og); og.connect(f);
      o.start(t); o.stop(t + 6.5);
    });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.9);
    g.gain.exponentialRampToValueAtTime(0.001, t + 6.2);
  }

  /** Soft-headed timpani. */
  function timpani(peak = 0.32) {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(mtof(38) * 1.06, t);
    o.frequency.exponentialRampToValueAtTime(mtof(38), t + 0.25);
    const g = gain(0);
    o.connect(g); g.connect(bus.hits);
    g.gain.linearRampToValueAtTime(peak, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 3.6);
    o.start(t); o.stop(t + 3.8);
    const s = ctx.createBufferSource(); s.buffer = noise;
    const nf = filter("lowpass", 260, 0.5);
    const ng = gain(0);
    s.connect(nf); nf.connect(ng); ng.connect(bus.hits);
    ng.gain.linearRampToValueAtTime(peak * 1.2, t + 0.01);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    s.start(t, Math.random() * 3, 1);
  }

  /** A slow rise of air, for the moment the wax catches. */
  function riser(dur = 3.2, peak = 0.07) {
    const t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = noise;
    const f = filter("bandpass", 300, 0.9);
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(3000, t + dur);
    const g = gain(0);
    s.connect(f); f.connect(g); g.connect(bus.hits);
    g.gain.linearRampToValueAtTime(peak, t + dur * 0.85);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.6);
    s.start(t, Math.random() * 2, dur + 0.8);
  }

  /* ---------- the conductor ---------- */

  const chordLength = () => ({
    calm: 8, story: 7, warning: 6, ascent: 6.5 - 2.5 * level.ap, fall: 5, ending: 9, flight: 6,
  }[section]);

  function conduct() {
    if (!ctx || !S.on) return;
    const now = ctx.currentTime;
    if (now >= nextChord - 0.1) {
      const prog = PROG[section];
      step = (step + 1) % prog.length;
      current = prog[step];
      if (section === "ascent" && level.ap > 0.55) current = current.map((m, i, a) => (i === a.length - 1 ? m + 12 : m));
      const len = chordLength();
      chord(current, len);
      nextChord = now + len;
    }
    if (now >= nextHarp) {
      const calmFlight = section === "flight" && S.flight && S.flight.heat < 0.3 && S.flight.alt > 0.3 && S.flight.alt < 0.7;
      if (section === "calm" || section === "story" || section === "ending" || calmFlight) {
        arpeggio(Math.random() < 0.5 ? 3 : 4, 0.5, 12, section === "ending" ? 0.5 : 0.4);
        nextHarp = now + 4 + Math.random() * 4;
      } else if (section === "ascent") {
        arpeggio(4, 0.28 - 0.1 * level.ap, 12 + (level.ap > 0.5 ? 12 : 0), 0.35);
        nextHarp = now + 3 - level.ap;
      } else {
        nextHarp = now + 2;
      }
    }
  }

  /** Moving to a new chapter: its progression starts with the next bar, a little sooner than usual. */
  function enter(name) {
    if (name === section) return;
    section = name;
    step = -1;
    if (ctx) nextChord = Math.min(nextChord, ctx.currentTime + 1.5);
  }

  /* ---------- the mix follows the scroll ---------- */

  let pins = null;
  function findPins() {
    if (!window.ScrollTrigger) return {};
    const by = (id) => ScrollTrigger.getAll().find((s) => s.pin && s.trigger && s.trigger.id === id);
    return { myth: by("myth"), warning: by("warning"), ascent: by("ascent"), fall: by("fall") };
  }

  function mix() {
    if (!ctx) return;
    if (!pins || !pins.fall) pins = findPins();
    const H = window.innerHeight;
    const y = window.scrollY;
    speed = speed * 0.94 + clamp(Math.abs(y - lastY) / (H * 0.03)) * 0.06;
    lastY = y;

    const { myth, warning, ascent, fall } = pins;
    const prog = (st) => (st ? clamp(st.progress) : 0);
    const ap = prog(ascent), fp = prog(fall), wp = prog(warning);
    level = { ap, fp };

    let name = "calm";
    if (fall && y > fall.end + H * 0.4) name = "ending";
    else if (fall && y >= fall.start - H * 0.3) name = "fall";
    else if (ascent && y >= ascent.start - H * 0.5) name = "ascent";
    else if (warning && y >= warning.start - H * 0.5) name = "warning";
    else if (myth && y >= myth.start - H * 0.4) name = "story";
    const fl = S.flight;
    if (fl && fl.active) name = "flight";
    enter(name);

    const ending = document.querySelector(".ending");
    const endVis = ending ? clamp(1 - ending.getBoundingClientRect().top / H) : 0;

    let strings = 0.55, cutoff = 850, low = 0.45, air = 0.1, wind = 0.025 + 0.04 * speed, fire = 0, sea = 0;
    switch (name) {
      case "story": strings = 0.5; cutoff = 950; break;
      case "warning": strings = 0.55; cutoff = 950 + 700 * wp; low = 0.6; air = 0.1 + 0.2 * wp; break;
      case "ascent":
        strings = 0.5 + 0.25 * ap; cutoff = 950 + 2300 * ap; low = 0.5;
        air = 0.15 + 0.55 * smooth(0.25, 1, ap); wind = 0.04 + 0.08 * ap + 0.04 * speed;
        fire = 0.05 * smooth(0.85, 1, ap);
        break;
      case "fall":
        strings = 0.75 * (1 - smooth(0.78, 0.97, fp)) + 0.12; cutoff = 3200 * (1 - fp) + 450;
        low = 0.75 - 0.3 * smooth(0.8, 1, fp); air = 0.6 * (1 - smooth(0, 0.35, fp));
        wind = 0.05 + 0.14 * Math.sin(Math.PI * clamp(fp * 1.05));
        fire = 0.12 * smooth(0, 0.04, fp) * (1 - smooth(0.2, 0.5, fp));
        sea = 0.32 * smooth(0.5, 0.9, fp);
        break;
      case "flight":
        strings = 0.5; cutoff = 800 + 2400 * fl.alt; low = 0.45; air = 0.1 + 0.5 * fl.alt;
        wind = 0.03 + 0.18 * Math.min(1, Math.abs(fl.vel) * 3); fire = 0.14 * fl.heat;
        sea = 0.3 * clamp((0.3 - fl.alt) / 0.3);
        break;
      case "ending": strings = 0.45; cutoff = 750; low = 0.35; air = 0.22; sea = 0.18 * endVis; wind = 0.02; break;
      default: break;
    }
    set(bus.strings.gain, strings, 1.2);
    set(bus.stringsF.frequency, cutoff, 0.9);
    set(bus.low.gain, low, 1.2);
    set(bus.air.gain, air, 1.4);
    set(bus.wind.gain, wind, 0.8);
    set(bus.windF.frequency, 380 + 900 * (name === "fall" ? 1 - fp : ap), 1);
    set(bus.fire.gain, fire, 0.6);
    set(bus.sea.gain, sea, 1.4);
  }

  /* ---------- story cues ---------- */

  let lastCue = 0;
  function cue(detail) {
    if (!S.on || !ctx) return;
    const now = ctx.currentTime;
    switch (detail.type) {
      case "title": // the title card: a low swell rising out of silence
        riser(2.6, 0.03);
        brass(38, 0.055);
        break;
      case "intro":
        timpani(0.22);
        arpeggio(4, 0.6, 12, 0.45);
        break;
      case "panel":
      case "note":
        if (now - lastCue < 0.8) return; // never a flurry
        lastCue = now;
        arpeggio(2, 0.35, detail.low ? 0 : 12, 0.4, !!detail.low);
        break;
      case "danger": brass(38, 0.1); break;
      case "ignite": riser(3, 0.06); brass(34, 0.14); break;
      case "splash": timpani(0.36); break;
      case "land":
        enter("ending");
        arpeggio(4, 0.7, 12, 0.5);
        break;
      default: break;
    }
  }

  /* ---------- switching on and off ---------- */

  function renderToggles() {
    toggles.forEach((btn) => {
      btn.setAttribute("aria-pressed", String(S.on));
      const label = btn.querySelector(".sound-toggle__label");
      if (label) label.textContent = S.on ? "Sound on" : "Sound off";
    });
  }

  S.enable = function () {
    if (!S.supported) return;
    const fresh = !ctx;
    if (fresh) build();
    ctx.resume();
    S.on = true;
    master.gain.cancelScheduledValues(ctx.currentTime);
    set(master.gain, MASTER, fresh ? 2.2 : 1); // a slow fade in, like a film opening
    pins = null;
    nextChord = ctx.currentTime + 0.1;
    nextHarp = ctx.currentTime + 3;
    if (!ticking && window.gsap) { gsap.ticker.add(mix); ticking = true; }
    if (!timer) timer = setInterval(conduct, 200);
    renderToggles();
  };

  S.disable = function () {
    S.on = false;
    renderToggles();
    if (!ctx) return;
    set(master.gain, 0, 0.5);
    if (ticking) { gsap.ticker.remove(mix); ticking = false; }
    clearInterval(timer); timer = null;
    setTimeout(() => { if (!S.on && ctx) ctx.suspend(); }, 2500);
  };

  S.toggle = () => (S.on ? S.disable() : S.enable());

  /** Loudness check for development: level of the last ~40 ms in dBFS. */
  S.meter = function () {
    if (!analyser) return null;
    const d = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(d);
    let sum = 0, peak = 0;
    for (const v of d) { sum += v * v; peak = Math.max(peak, Math.abs(v)); }
    return { rms: Math.round(10 * Math.log10(sum / d.length + 1e-12)), peak: Math.round(20 * Math.log10(peak + 1e-12)), section };
  };

  S.bindToggles = function () {
    toggles = Array.from(document.querySelectorAll("[data-sound-toggle]"));
    if (!S.supported) { toggles.forEach((t) => t.remove()); return; }
    toggles.forEach((btn) => btn.addEventListener("click", S.toggle));
    renderToggles();
  };

  document.addEventListener("icarus:cue", (e) => cue(e.detail || {}));

  document.addEventListener("visibilitychange", () => {
    if (!ctx || !S.on) return;
    if (document.hidden) ctx.suspend(); else ctx.resume();
  });

  window.IcarusSound = S;
})();
