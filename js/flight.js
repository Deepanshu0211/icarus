/* ==========================================================================
   ICARUS: epilogue, "Now you fly"
   Hold to rise, let go to glide. Stay beside Daedalus on the middle way long
   enough and you reach Sicily together. Fly too high and the wax melts;
   fly too low and the spray soaks the feathers.
   Works with mouse (hold anywhere on the scene), touch (hold the button)
   and keyboard (hold Space or Enter on the button).
   Exposed as window.IcarusFlight.
   ========================================================================== */
(function () {
  "use strict";

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const GOAL = 7;          // seconds kept beside the father to reach Sicily
  const HIGH = 0.68;       // above this the sun softens the wax
  const LOW = 0.14;        // below this the spray reaches the feathers
  const NEAR = 0.12;       // how close counts as "beside your father"
  const RING = 2 * Math.PI * 46;
  const SPRITES = Array.from({ length: 32 }, (_, i) => `assets/feathers/fall-${i + 1}.webp`);
  const MESSAGES = {
    ready: "Keep close to Daedalus to reach Sicily.",
    high: "Too high. The wax is softening.",
    mid: "The middle way. Stay close.",
    apart: "Find your father.",
    low: "Too low. The spray is reaching the feathers.",
  };

  function init() {
    const stage = document.querySelector("[data-flight]");
    if (!stage) return;
    const q = (sel) => stage.querySelector(sel);
    const son = q(".flight__son");
    const father = q(".flight__father");
    const hold = q("[data-flight-hold]");
    const holdLabel = q(".flight__hold-label");
    const ring = q("[data-flight-progress]");
    const heatFill = q("[data-flight-heat]");
    const heatGlow = q(".flight__heat");
    const bloom = q(".sky__bloom");
    const sun = q(".sky__sun");
    const cloudsL = q(".sky__clouds--left");
    const cloudsR = q(".sky__clouds--right");
    const paper = q(".sky__paper");
    const feathers = q(".flight__feathers");
    const status = q(".flight__status");
    const result = q("[data-flight-result]");
    const verdict = q("[data-flight-verdict]");
    const again = q("[data-flight-again]");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cue = (type) => document.dispatchEvent(new CustomEvent("icarus:cue", { detail: { type } }));
    const yOf = (alt) => 0.12 + (1 - alt) * 0.7; // altitude to a fraction of the scene's height

    ring.style.strokeDasharray = RING;
    let s;
    let message = "";

    const say = (key) => {
      if (message === key) return;
      message = key;
      status.textContent = MESSAGES[key];
    };

    function reset() {
      s = { alt: 0.5, vel: 0, heat: 0, wet: 0, kept: 0, t: 0, phase: "ready", holding: false, shed: 0, fall: 0, exit: 0, spin: 0 };
      result.hidden = true;
      stage.classList.remove("is-flying");
      hold.hidden = false;
      holdLabel.textContent = "Hold to fly";
      feathers.textContent = "";
      message = "";
      say("ready");
      render(0.5);
    }

    /* ---------- feathers coming loose ---------- */

    function shed(burst = false) {
      if (feathers.childElementCount > 20) return;
      const img = new Image();
      img.src = SPRITES[Math.floor(Math.random() * SPRITES.length)];
      img.alt = "";
      feathers.appendChild(img);
      const r = son.getBoundingClientRect();
      const sr = stage.getBoundingClientRect();
      const x0 = r.left - sr.left + r.width * (0.3 + Math.random() * 0.4);
      const y0 = r.top - sr.top + r.height * (0.25 + Math.random() * 0.35);
      if (!window.gsap || reduce) { setTimeout(() => img.remove(), 600); return; }
      gsap.fromTo(img, { x: x0, y: y0, rotation: Math.random() * 360, opacity: 1 }, {
        x: x0 - (burst ? 40 : 80) - Math.random() * (burst ? 420 : 260),
        y: y0 + 160 + Math.random() * (burst ? 420 : 300),
        rotation: "+=" + (Math.random() * 400 - 200),
        opacity: 0,
        duration: 2.2 + Math.random() * 1.8,
        ease: "sine.in",
        onComplete: () => img.remove(),
      });
    }

    /* ---------- endings ---------- */

    function finish(kind) {
      s.phase = kind;
      s.holding = false;
      hold.classList.remove("is-holding");
      const lines = {
        sun: "You flew too close to the sun.",
        sea: "The sea took your wings.",
        won: "You kept to the middle way. Together, you reached Sicily.",
      };
      if (kind === "won") cue("land");
      else {
        cue("ignite");
        for (let i = 0; i < 12; i++) setTimeout(() => shed(true), i * 60);
        setTimeout(() => cue("splash"), 1500);
      }
      const hadFocus = document.activeElement === hold;
      setTimeout(() => {
        hold.hidden = true;
        verdict.textContent = lines[kind];
        status.textContent = lines[kind];
        result.hidden = false;
        if (hadFocus) again.focus({ preventScroll: true });
      }, kind === "won" ? 1800 : 2000);
    }

    /* ---------- the flight itself ---------- */

    function step(dt) {
      s.t += dt;
      const fAlt = 0.5 + Math.sin(s.t * 0.6) * 0.035;

      if (s.phase === "ready") {
        s.alt += (fAlt - s.alt) * Math.min(1, dt * 2);
      } else if (s.phase === "flying") {
        s.vel += (s.holding ? 0.95 : -0.7) * dt;
        s.vel *= Math.pow(0.3, dt);
        s.vel = clamp(s.vel, -0.34, 0.34);
        s.alt += s.vel * dt;
        if (s.alt > 1) { s.alt = 1; s.vel = Math.min(0, s.vel); }
        if (s.alt < 0) { s.alt = 0; s.vel = Math.max(0, s.vel); }

        s.heat = clamp(s.alt > HIGH ? s.heat + (s.alt - HIGH + 0.08) * 0.75 * dt : s.heat - 0.16 * dt);
        s.wet = s.alt < LOW ? s.wet + dt : Math.max(0, s.wet - dt * 0.8);
        const beside = Math.abs(s.alt - fAlt) < NEAR;
        if (beside) s.kept = Math.min(GOAL, s.kept + dt);

        if (s.alt > HIGH) say("high");
        else if (s.alt < LOW + 0.04) say("low");
        else say(beside ? "mid" : "apart");

        if (s.heat > 0.45) {
          s.shed += dt * s.heat * 5;
          while (s.shed > 1) { s.shed -= 1; shed(); }
        }
        if (s.heat > 0.5 && !s.warned) { s.warned = true; cue("danger"); }
        if (s.heat < 0.3) s.warned = false;

        if (s.heat >= 1) finish("sun");
        else if (s.wet > 2.2) finish("sea");
        else if (s.kept >= GOAL) finish("won");
      } else if (s.phase === "won") {
        s.exit += dt * (0.25 + s.exit * 1.2); // the two of them glide away towards Sicily
        s.alt += (fAlt - s.alt) * Math.min(1, dt * 2);
      } else {
        s.fall += dt * (0.4 + s.fall * 1.6);   // tumbling into the sea
        s.alt -= s.fall * dt * 1.4;
        s.spin += dt * 90;
      }
      render(fAlt);
    }

    function render(fAlt) {
      const H = stage.clientHeight;
      const W = stage.clientWidth;
      const heat = s.heat;
      const wobble = heat > 0.55 ? Math.sin(s.t * 28) * heat * 2.5 : 0;
      const away = s.exit * W;
      son.style.transform = `translate3d(${away}px, ${yOf(s.alt) * H}px, 0) rotate(${-s.vel * 60 + wobble + s.spin}deg)`;
      father.style.transform = `translate3d(${away * 0.92}px, ${yOf(fAlt) * H}px, 0) rotate(${Math.cos(s.t * 0.6) * 2}deg)`;
      ring.style.strokeDashoffset = RING * (1 - s.kept / GOAL);
      heatFill.style.transform = `scaleY(${heat})`;
      heatGlow.style.opacity = (heat * 0.9).toFixed(3);
      // the camera rises with him: sky layers drift by depth, the sun swells as he nears it
      const lift = (s.alt - 0.5) * H;
      if (paper) paper.style.transform = `translate3d(0, ${lift * 0.04}px, 0)`;
      if (sun) sun.style.transform = `translate3d(0, ${lift * 0.12}px, 0) scale(${1 + Math.max(0, s.alt - 0.4) * 0.35})`;
      if (bloom) bloom.style.transform = `translate3d(0, ${lift * 0.12}px, 0) scale(${1 + s.alt * 0.5 + heat * 0.4})`;
      if (cloudsL) cloudsL.style.transform = `translate3d(${Math.sin(s.t * 0.15) * 30}px, ${lift * 0.3}px, 0)`;
      if (cloudsR) cloudsR.style.transform = `translate3d(${Math.cos(s.t * 0.12) * 30}px, ${lift * 0.24}px, 0)`;
      if (window.IcarusSound) window.IcarusSound.flight = { active: visible, alt: clamp(s.alt), heat, vel: s.vel };
    }

    /* ---------- input ---------- */

    const press = (e) => {
      if (s.phase !== "ready" && s.phase !== "flying") return;
      if (e && e.cancelable) e.preventDefault();
      s.holding = true;
      hold.classList.add("is-holding");
      if (s.phase === "ready") { s.phase = "flying"; holdLabel.textContent = "Flying"; stage.classList.add("is-flying"); }
    };
    const release = () => {
      if (!s.holding) return;
      s.holding = false;
      hold.classList.remove("is-holding");
    };

    hold.addEventListener("pointerdown", (e) => {
      if (hold.setPointerCapture) { try { hold.setPointerCapture(e.pointerId); } catch (err) { /* not capturable */ } }
      press(e);
    });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach((t) => hold.addEventListener(t, release));
    hold.addEventListener("keydown", (e) => {
      if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); press(); }
    });
    hold.addEventListener("keyup", (e) => {
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); release(); }
    });
    hold.addEventListener("click", (e) => e.preventDefault());
    hold.addEventListener("contextmenu", (e) => e.preventDefault());
    // with a mouse, holding anywhere on the scene works too
    stage.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0 || e.target.closest("button, a")) return;
      press(e);
    });
    window.addEventListener("pointerup", release);
    window.addEventListener("blur", release);
    again.addEventListener("click", () => { reset(); hold.focus({ preventScroll: true }); });

    /* ---------- run only while the scene is on screen ---------- */

    let visible = false;
    let raf = 0;
    let last = 0;
    const frame = (now) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      step(dt);
      raf = requestAnimationFrame(frame);
    };
    const start = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };
    const stop = () => {
      cancelAnimationFrame(raf); raf = 0; release();
      if (window.IcarusSound && window.IcarusSound.flight) window.IcarusSound.flight.active = false;
    };

    reset();
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting && entry.intersectionRatio > 0.35;
        if (visible) start(); else stop();
      }, { threshold: [0, 0.35, 0.6] }).observe(stage);
    } else {
      visible = true;
      start();
    }
  }

  window.IcarusFlight = { init };
})();
