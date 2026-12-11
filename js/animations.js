/* ==========================================================================
   ICARUS: animations
   Every GSAP timeline lives here. main.js decides which ones run.
   Story moments send "icarus:cue" events that sound.js turns into music.
   Exposed as window.IcarusAnimations.
   ========================================================================== */
(function () {
  "use strict";

  const q = (sel, root = document) => root.querySelector(sel);
  const qa = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const rand = (min, max) => gsap.utils.random(min, max);
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const vw = (n) => () => (window.innerWidth * n) / 100;
  const vh = (n) => () => (window.innerHeight * n) / 100;
  const cue = (type, detail = {}) =>
    document.dispatchEvent(new CustomEvent("icarus:cue", { detail: Object.assign({ type }, detail) }));

  /* ---------- shared helpers ---------- */

  /** Slow, endless drift for a loose feather. Each feather picks new targets on every cycle. */
  function floatPiece(el, i = 0, strength = 1) {
    return gsap.to(el, {
      x: () => rand(-10, 10) * strength,
      y: () => rand(-20, 20) * strength,
      rotation: () => rand(-14, 14) * strength,
      duration: () => rand(3.6, 6.4),
      ease: "sine.inOut",
      repeat: -1,
      yoyo: true,
      repeatRefresh: true,
      delay: i * 0.17,
    });
  }

  /** Line-by-line masked reveal. Returns the SplitText instance (or null). */
  function splitLines(el, opts = {}) {
    if (!window.SplitText) return null;
    return SplitText.create(el, {
      type: "lines",
      mask: "lines",
      linesClass: "line",
      autoSplit: !!opts.onSplit,
      onSplit: opts.onSplit,
    });
  }

  /** Captions arrive like film subtitles with a focus pull, and leave the same way. */
  function captionIn(tl, el, at) {
    tl.fromTo(el, { opacity: 0, y: 26, filter: "blur(10px)" }, { opacity: 1, y: 0, filter: "blur(0px)", duration: 1.1, ease: "power3.out" }, at);
  }
  function captionOut(tl, el, at) {
    tl.to(el, { opacity: 0, y: -18, filter: "blur(8px)", duration: 0.9, ease: "power2.in" }, at);
  }

  /* ---------- 0. loader, then the choice of sound ---------- */

  function loader(onReveal, onChoice) {
    const el = q(".loader");
    if (!el) { onReveal(); return; }
    const fill = q(".loader__fill", el);
    const bar = q(".loader__bar", el);
    const choices = q(".loader__choices", el);
    const tip = q(".loader__tip", el);
    const imgs = qa("img[data-preload]");
    const total = imgs.length || 1;
    const shown = { p: 0 };
    let loaded = 0;

    const render = () => { fill.style.transform = `scaleX(${shown.p})`; };
    const advance = (target, dur = 0.9) =>
      gsap.to(shown, { p: target, duration: dur, ease: "power2.out", overwrite: true, onUpdate: render });

    gsap.from(qa(".loader__kicker, .loader__word, .loader__bar", el), { opacity: 0, y: 18, duration: 1.1, stagger: 0.08, ease: "power3.out" });

    const images = new Promise((resolve) => {
      if (!imgs.length) resolve();
      imgs.forEach((img) => {
        const done = () => {
          loaded += 1;
          advance(loaded / total);
          if (loaded === total) resolve();
        };
        if (img.complete && img.naturalWidth) done();
        else {
          img.addEventListener("load", done, { once: true });
          img.addEventListener("error", done, { once: true });
        }
      });
    });
    const fonts = document.fonts ? document.fonts.ready : Promise.resolve();
    const minimum = new Promise((r) => setTimeout(r, 1300));
    const safety = new Promise((r) => setTimeout(r, 8000));

    const leave = (withSound) => {
      onChoice && onChoice(withSound); // inside the click, so audio is allowed to start
      qa("[data-enter]", el).forEach((btn) => { btn.disabled = true; });
      // the page goes to black, where the opening title card is waiting
      gsap.timeline({ onComplete: () => { el.remove(); onReveal(); } })
        .to(qa(".loader__inner > *", el), { opacity: 0, y: -16, duration: 0.7, stagger: 0.04, ease: "power3.in" })
        .to(el, { backgroundColor: "#1d1a16", duration: 1, ease: "power2.inOut" }, "-=0.25");
    };

    Promise.race([Promise.all([images, fonts, minimum]), safety]).then(() => {
      advance(1, 0.5).then(() => {
        const btns = qa("[data-enter]", el);
        if (!onChoice || !btns.length) { leave(false); return; }
        gsap.timeline()
          .to(bar, { opacity: 0, duration: 0.4 })
          .to([choices, tip], { autoAlpha: 1, duration: 0.9, stagger: 0.12, ease: "power2.out" });
        btns.forEach((b) => b.addEventListener("click", () => leave(b.dataset.enter === "sound"), { once: true }));
        btns[0].focus({ preventScroll: true });
      });
    });
  }

  /* ---------- 1. hero: an opening sequence ---------- */

  /**
   * Title card on black, then the frame opens like an aperture: first to a widescreen slit,
   * then to full frame, while the camera settles on the sky and the title is set letter by letter.
   * onOpen fires the moment the picture starts to open (scrolling is released there).
   */
  function heroIntro(onComplete, onOpen) {
    const html = document.documentElement;
    const hero = q(".hero");
    const curtain = q(".hero__curtain");
    const top = q(".hero__curtain-half--top");
    const bottom = q(".hero__curtain-half--bottom");
    const credit = q(".hero__credit");
    const title = q(".hero__title", hero);
    const lede = q(".hero__lede", hero);
    const split = window.SplitText ? SplitText.create(title, { type: "lines,words,chars", mask: "lines", linesClass: "line" }) : null;
    const ledeSplit = splitLines(lede);
    const O = 2.6; // the moment the frame opens

    html.classList.add("is-curtain");
    const tl = gsap.timeline({
      defaults: { ease: "expo.out" },
      onComplete() {
        split && split.revert();
        ledeSplit && ledeSplit.revert();
        onComplete && onComplete();
      },
    });

    // the title card
    tl.fromTo(credit, { opacity: 0, letterSpacing: "0.62em" }, { opacity: 1, letterSpacing: "0.4em", duration: 1.6, ease: "power2.out" }, 0.15)
      .call(() => cue("title"), null, 0.15)
      .to(credit, { opacity: 0, duration: 0.8, ease: "power2.in" }, 1.75);

    // the aperture
    if (curtain) {
      tl.call(() => { cue("intro"); onOpen && onOpen(); }, null, O)
        .to(top, { yPercent: -87, duration: 1.5, ease: "expo.inOut" }, O)
        .to(bottom, { yPercent: 87, duration: 1.5, ease: "expo.inOut" }, O)
        .to(top, { yPercent: -101, duration: 1.4, ease: "power3.inOut" }, O + 2.4)
        .to(bottom, { yPercent: 101, duration: 1.4, ease: "power3.inOut" }, O + 2.4)
        .call(() => html.classList.remove("is-curtain"), null, O + 3)
        .set(curtain, { display: "none" }, O + 3.9);
    } else {
      tl.call(() => { cue("intro"); onOpen && onOpen(); }, null, 0);
    }

    // the camera settles on the sky; layers arrive at their own pace
    tl.fromTo(q(".sky", hero), { scale: 1.28 }, { scale: 1, duration: 7.5, ease: "power3.out", transformOrigin: "62% 32%" }, O - 0.2)
      .fromTo(q(".sky__bloom", hero), { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 5, ease: "power2.out" }, O + 0.4)
      .fromTo(q(".sky__sun", hero), { opacity: 0, scale: 0.85, rotation: -10 }, { opacity: 1, scale: 1, rotation: 0, duration: 4.2, ease: "power3.out" }, O + 0.2)
      .fromTo(q(".sky__clouds--left", hero), { xPercent: -8, opacity: 0 }, { xPercent: 0, opacity: 1, duration: 4.5, ease: "power3.out" }, O + 0.3)
      .fromTo(q(".sky__clouds--right", hero), { xPercent: 8, opacity: 0 }, { xPercent: 0, opacity: 1, duration: 4.5, ease: "power3.out" }, O + 0.3)
      .fromTo(qa(".sky__feathers .piece", hero), { opacity: 0, y: -60, rotation: -30 }, { opacity: 1, y: 0, rotation: 0, duration: 3.4, stagger: 0.16, ease: "power3.out" }, O + 1.2)
      .fromTo(q(".figure--hero .figure__canvas"),
        { opacity: 0, yPercent: 14, scale: 0.86, filter: "blur(14px)" },
        { opacity: 1, yPercent: 0, scale: 1, filter: "blur(0px)", duration: 4.2, ease: "power3.out", clearProps: "filter" }, O + 0.6)
      .fromTo(qa(".figure--hero .piece"), { opacity: 0, y: -40, rotation: () => rand(-30, 30) }, { opacity: 1, y: 0, rotation: 0, duration: 3, stagger: 0.09, ease: "power3.out" }, O + 1.5)
      .fromTo(q(".hero__motes"), { opacity: 0 }, { opacity: 1, duration: 3, ease: "power2.out" }, O + 1)
      .fromTo(".sound-toggle", { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 1.4 }, O + 2.6)
      // the title, set letter by letter as the tracking closes up
      .fromTo(q(".hero__eyebrow .eyebrow__rule"), { scaleX: 0 }, { scaleX: 1, duration: 1.6, ease: "expo.inOut" }, O + 2.3)
      .fromTo(q(".hero__eyebrow"), { opacity: 0 }, { opacity: 1, duration: 1.4, ease: "power2.out" }, O + 2.4)
      .fromTo(title, { letterSpacing: "0.14em" }, { letterSpacing: "-0.015em", duration: 3.6, ease: "power3.out" }, O + 2.4)
      .from(split ? split.chars : title, { yPercent: 115, opacity: 0, filter: "blur(10px)", duration: 1.8, stagger: 0.035, ease: "power4.out" }, O + 2.5)
      .fromTo(q(".hero__copy--lede"), { borderTopColor: "rgba(29,26,22,0)" }, { borderTopColor: "rgba(29,26,22,0.2)", duration: 1.6, ease: "power2.out" }, O + 3.4)
      .from(ledeSplit ? ledeSplit.lines : lede, { yPercent: 100, opacity: 0, duration: 1.6, stagger: 0.1 }, O + 3.5)
;
    const cueEl = q(".scroll-cue");
    if (cueEl) tl.fromTo(cueEl, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 1.6 }, O + 3.9);

    return tl;
  }

  /** Breathing figure, drifting feathers, a turning sun, pulsing light and a slow handheld camera. */
  function heroIdle() {
    gsap.to(".figure--hero .figure__body", { y: -12, rotation: 0.6, duration: 4.4, ease: "sine.inOut", yoyo: true, repeat: -1 });
    qa(".figure--hero .piece").forEach((p, i) => floatPiece(p, i, 1));
    qa(".hero .sky__feathers .piece").forEach((p, i) => floatPiece(p, i, 1.3));
    gsap.to(".hero .sky__sun", { rotation: 3, duration: 22, ease: "sine.inOut", yoyo: true, repeat: -1 });
    gsap.to(".hero .sky__bloom", { scale: 1.1, opacity: 0.8, duration: 5.5, ease: "sine.inOut", yoyo: true, repeat: -1 });
    gsap.to(".hero .sky", { scale: 1.035, x: -14, y: 6, duration: 17, ease: "sine.inOut", yoyo: true, repeat: -1 });
  }

  /** Dust drifting in the sunlight: graphite specks far away, soft out-of-focus motes up close. */
  function heroMotes() {
    const canvas = q(".hero__motes");
    if (!canvas || !canvas.getContext) return;
    const hero = q(".hero");
    const c = canvas.getContext("2d");
    const count = window.innerWidth < 760 ? 34 : 72;
    let w = 0, h = 0;
    const resize = () => {
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const motes = Array.from({ length: count }, () => ({
      x: Math.random(), y: Math.random(), z: Math.pow(Math.random(), 1.6), ph: Math.random() * 6.28, sp: 0.4 + Math.random() * 0.8,
    }));
    let px = 0, py = 0, tx = 0, ty = 0, visible = true;
    hero.addEventListener("pointermove", (e) => { tx = e.clientX / window.innerWidth - 0.5; ty = e.clientY / window.innerHeight - 0.5; });
    if ("IntersectionObserver" in window) new IntersectionObserver(([en]) => { visible = en.isIntersecting; }).observe(hero);

    gsap.ticker.add((time, dt) => {
      if (!visible) return;
      const s = Math.min(dt, 50) / 1000;
      px += (tx - px) * 0.04; py += (ty - py) * 0.04;
      c.clearRect(0, 0, w, h);
      const sx = w * 0.73, sy = h * 0.25;
      for (const m of motes) {
        m.y -= ((6 + 22 * m.z) * m.sp * s) / h;
        if (m.y < -0.05) { m.y = 1.05; m.x = Math.random(); }
        const x = m.x * w + Math.sin(time * 0.35 + m.ph) * (6 + 16 * m.z) - px * 50 * m.z;
        const y = m.y * h - py * 30 * m.z;
        const lit = Math.max(0, 1 - Math.hypot(x - sx, y - sy) / (w * 0.45)); // closer to the sun, warmer and brighter
        const twinkle = 0.65 + 0.35 * Math.sin(time * 1.4 + m.ph * 3);
        const edge = Math.min(1, y / (h * 0.15), (h - y) / (h * 0.2));
        if (edge <= 0) continue;
        const r = Math.round(70 + 130 * lit), g = Math.round(58 + 92 * lit), b = Math.round(42 + 40 * lit);
        if (m.z > 0.86) {
          const rad = 5 + 9 * m.z;
          const grd = c.createRadialGradient(x, y, 0, x, y, rad);
          grd.addColorStop(0, `rgba(${r},${g},${b},${0.1 * twinkle * edge})`);
          grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
          c.fillStyle = grd;
          c.beginPath(); c.arc(x, y, rad, 0, 6.283); c.fill();
        } else {
          c.fillStyle = `rgba(${r},${g},${b},${(0.22 + 0.45 * m.z) * twinkle * edge})`;
          c.beginPath(); c.arc(x, y, 0.5 + 1.5 * m.z, 0, 6.283); c.fill();
        }
      }
    });
  }

  /** Layered pointer parallax: each layer carries a data-depth in px. */
  function heroPointer() {
    const hero = q(".hero");
    const opts = { duration: 1.8, ease: "power3.out" };
    const layers = qa("[data-depth]", hero).map((el) => ({
      d: parseFloat(el.dataset.depth),
      x: gsap.quickTo(el, "x", opts),
      y: gsap.quickTo(el, "y", opts),
    }));
    const fig = q(".figure--hero");
    const fx = gsap.quickTo(fig, "x", { duration: 2.2, ease: "power3.out" });
    const fy = gsap.quickTo(fig, "y", { duration: 2.2, ease: "power3.out" });
    const fr = gsap.quickTo(fig, "rotation", { duration: 2.6, ease: "power3.out" });

    const move = (nx, ny) => {
      layers.forEach((l) => { l.x(-nx * l.d); l.y(-ny * l.d * 0.6); });
      fx(nx * 34); fy(ny * 20); fr(nx * 1.4);
    };
    hero.addEventListener("pointermove", (e) => move(e.clientX / window.innerWidth - 0.5, e.clientY / window.innerHeight - 0.5));
    hero.addEventListener("pointerleave", () => move(0, 0));
  }

  /** Leaving the hero: Icarus flies up past the camera, the title parts, the sky sinks away. */
  function heroScroll() {
    const hero = q(".hero");
    gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: 1.2 } })
      .to(".figure--hero", { yPercent: -44, scale: 1.45 }, 0)
      .to(q(".figure--hero .figure__canvas"), { opacity: 0, duration: 0.35 }, 0.62)
      .to(q(".sky__canvas", hero), { yPercent: 12 }, 0)
      .to(q(".hero__line:first-child", hero), { xPercent: -14, opacity: 0 }, 0)
      .to(q(".hero__line:last-child", hero), { xPercent: 14, opacity: 0 }, 0)
      .to(qa(".hero__eyebrow, .hero__copy--lede, .scroll-cue"), { opacity: 0, y: -40, duration: 0.6 }, 0)
      .to(q(".hero__motes"), { opacity: 0, duration: 0.6 }, 0.2);
  }

  /* ---------- 2. the myth: a storyboard read sideways ---------- */

  function story(mobile) {
    const sec = q("#myth");
    const track = q(".story__track", sec);
    let ca = null;

    if (!mobile) {
      const dist = () => Math.max(0, track.scrollWidth - window.innerWidth);
      ca = gsap.to(track, {
        x: () => -dist(),
        ease: "none",
        scrollTrigger: {
          trigger: sec, start: "top top", end: () => "+=" + dist(),
          pin: true, scrub: 1.6, anticipatePin: 1, invalidateOnRefresh: true,
        },
      });
    }
    const trigger = (el) => (ca
      ? { trigger: el, containerAnimation: ca, start: "left 68%", toggleActions: "play none none none" }
      : { trigger: el, start: "top 75%", toggleActions: "play none none none" });

    const intro = q(".panel--intro", sec);
    const titleSplit = splitLines(q(".story__title", intro));
    gsap.timeline({ defaults: { ease: "expo.out" }, scrollTrigger: { trigger: sec, start: "top 70%", toggleActions: "play none none none" } })
      .from(q(".eyebrow__rule", intro), { scaleX: 0, duration: 1.6, ease: "expo.inOut" }, 0)
      .from(titleSplit ? titleSplit.lines : q(".story__title", intro), { yPercent: 105, opacity: titleSplit ? 1 : 0, duration: 1.6, stagger: 0.12 }, 0.2)
      .from(qa(".cast__row", intro), { opacity: 0, y: 24, duration: 1.2, stagger: 0.12 }, 0.6)
      .from(q(".story__hint", intro), { opacity: 0, x: -20, duration: 1.2 }, 1.1);

    const notes = [7, 9, 11];
    qa(".panel:not(.panel--intro)", sec).forEach((panel, i) => {
      const tl = gsap.timeline({ defaults: { ease: "expo.out" }, scrollTrigger: trigger(panel), onStart: () => cue("panel", { n: notes[i] }) });
      tl.from(q(".panel__title", panel), { opacity: 0, y: 16, duration: 1.1 }, 0)
        .from(q(".panel__line", panel), { opacity: 0, y: 30, duration: 1.4 }, 0.3);

      if (panel.classList.contains("panel--trapped")) {
        tl.from(q(".annotated img", panel), { clipPath: "inset(0% 100% 0% 0%)", duration: 1.8, ease: "expo.inOut" }, 0)
          .from(qa(".note", panel), { opacity: 0, duration: 0.8, stagger: 0.3, ease: "power2.out" }, 1.2)
          .from(qa(".note__text", panel), { y: 10, duration: 1, stagger: 0.3 }, 1.2);
      }

      if (panel.classList.contains("panel--ways")) {
        tl.from(qa(".way", panel), { opacity: 0, y: 40, duration: 1.3, stagger: 0.15 }, 0.1)
          .from(qa(".way__strike", panel), { clipPath: "inset(0% 100% 0% 0%)", duration: 0.9, stagger: 0.3, ease: "power3.inOut" }, 1)
          .from(q(".way--open .way__state svg", panel), { y: 10, opacity: 0, duration: 1, ease: "back.out(3)" }, 1.7);
      }

      if (panel.classList.contains("panel--wings")) {
        tl.from(q(".wing__art", panel), { clipPath: "inset(100% 0% 0% 0%)", y: 40, duration: 2, ease: "expo.inOut" }, 0)
          .from(q(".wing__wax", panel), { opacity: 0, duration: 1.2, ease: "power2.out" }, 1.6)
          .from(qa(".note", panel), { opacity: 0, duration: 0.8, stagger: 0.3, ease: "power2.out" }, 1.4)
          .from(qa(".note__text", panel), { y: 10, duration: 1, stagger: 0.3 }, 1.4);
      }
    });
    return ca;
  }

  /* ---------- 3. the warning: a flight map ---------- */

  function warning(mobile, staticOnly) {
    const sec = q("#warning");
    const map = q(".flightmap", sec);
    const solid = q(".flightmap__paths--solid", sec);
    const flyers = ["father", "son"].map((k) => {
      const el = q(`[data-flyer="${k}"]`, sec);
      const path = q(`.flightmap__paths--solid .path--${k}`, sec);
      return { el, img: q("img", el), path, len: path.getTotalLength() };
    });
    const REACH = 0.9;
    let danger = false;
    let current = staticOnly ? 1 : 0;

    const place = (p) => {
      current = p;
      const sx = map.clientWidth / 1000;
      const sy = map.clientHeight / 600;
      flyers.forEach((f) => {
        const d = clamp(p) * f.len * REACH; // stop short of the edge so the name labels fit
        const pt = f.path.getPointAtLength(d);
        const ahead = f.path.getPointAtLength(Math.min(f.len, d + 6));
        const behind = f.path.getPointAtLength(Math.max(0, d - 6));
        const ang = (Math.atan2((ahead.y - behind.y) * sy, (ahead.x - behind.x) * sx) * 180) / Math.PI;
        f.el.style.left = pt.x / 10 + "%";
        f.el.style.top = pt.y / 6 + "%";
        f.img.style.transform = `rotate(${ang * 0.55}deg)`;
      });
      if (!staticOnly) solid.style.clipPath = `inset(0 ${(1 - p * REACH) * 100}% 0 0)`;
      const isDanger = p > 0.66;
      if (isDanger !== danger) {
        danger = isDanger;
        flyers[1].el.classList.toggle("is-danger", danger);
        if (danger && !staticOnly) cue("danger");
      }
    };
    window.addEventListener("resize", () => place(current));
    place(current);
    if (staticOnly) return null;

    const state = { p: 0 };
    return gsap.to(state, {
      p: 1,
      ease: "none",
      onUpdate: () => place(state.p),
      scrollTrigger: {
        trigger: sec, start: "top top", end: () => "+=" + window.innerHeight * (mobile ? 1.3 : 1.7),
        pin: true, scrub: 1.5, anticipatePin: 1, invalidateOnRefresh: true,
      },
    });
  }

  /* ---------- 4. the ascent ---------- */

  function ascent(mobile) {
    const sec = q("#ascent");
    const back = q(".sky--ascent:not(.sky--front)", sec);
    const front = q(".sky--front", sec);
    const sun = q(".sky__sun", back);
    const glow = q(".sky__glow", back);
    const cl = q(".sky__clouds--left", front);
    const cr = q(".sky__clouds--right", front);
    const heavens = q(".ascent__heavens", sec);
    const crete = q(".ascent__crete", sec);
    const fig = q(".figure--ascent", sec);
    const caps = qa(".caption", sec);
    const marker = q(".altimeter__marker", sec);

    const dad = q(".figure--father", sec);
    gsap.to(q(".figure__body", fig), { y: -10, rotation: -0.8, duration: 3.6, ease: "sine.inOut", yoyo: true, repeat: -1 });
    if (dad) gsap.to(q(".figure__body", dad), { y: -8, rotation: 1, duration: 3.1, ease: "sine.inOut", yoyo: true, repeat: -1 });

    const tl = gsap.timeline({
      defaults: { ease: "none" },
      scrollTrigger: {
        trigger: sec,
        start: "top top",
        end: () => "+=" + window.innerHeight * (mobile ? 2.8 : 3.8),
        pin: true,
        scrub: 2,
        anticipatePin: 1,
        invalidateOnRefresh: true,
      },
    });

    tl.fromTo(crete, { yPercent: 0, scale: 1, opacity: 1 }, { yPercent: 75, scale: 0.7, opacity: 0, duration: 4.2, ease: "power1.in" }, 0)
      .fromTo(fig, { xPercent: 0, yPercent: 36, scale: 0.6, rotation: 5 }, { yPercent: 0, scale: 0.74, rotation: 0, duration: 4, ease: "sine.inOut" }, 0)
      .to(fig, { xPercent: mobile ? 6 : 14, yPercent: -14, scale: 0.6, rotation: -6, duration: 6, ease: "sine.inOut" }, 4)
      .fromTo(cl, { yPercent: -85 }, { yPercent: 60, duration: 5.2 }, 1.1)
      .fromTo(cr, { yPercent: -80 }, { yPercent: 55, duration: 6.8 }, 1.6)
      .fromTo(heavens, { yPercent: -95, scale: 0.86, opacity: 0 }, { yPercent: 0, scale: 1, opacity: 1, duration: 3.2, ease: "power2.out" }, 4.3)
      .to(heavens, { yPercent: 60, scale: 1.08, opacity: 0, duration: 2.6, ease: "power1.in" }, 7.5)
      .fromTo(sun, { scale: 1 }, { scale: 1.45, duration: 10, ease: "power1.in" }, 0)
      .fromTo(glow, { opacity: 0 }, { opacity: 1, duration: 4 }, 6)
      .fromTo(q(".heat", sec), { opacity: 0 }, { opacity: 1, duration: 3.5 }, 6.5)
      .fromTo(back, { scale: 1 }, { scale: 1.14, duration: 10, ease: "power1.inOut" }, 0)
      .fromTo(front, { scale: 1 }, { scale: 1.3, duration: 10, ease: "power1.inOut" }, 0)
      .fromTo(marker, { y: 0 }, { y: () => -marker.parentElement.clientHeight, duration: 10 }, 0);
    gsap.set([back, front], { transformOrigin: "68% 22%" });
    if (dad) {
      tl.fromTo(dad, { xPercent: -60, yPercent: 30, scale: 0.8, opacity: 0 }, { xPercent: 0, yPercent: 0, scale: 0.85, opacity: 1, duration: 2.4, ease: "power2.out" }, 0.3)
        .to(dad, { xPercent: -25, yPercent: 150, scale: 0.6, opacity: 0, duration: 3.6, ease: "power1.in" }, 3.3);
    }
    gsap.set(marker, { yPercent: 50, rotation: 45 });
    if (!mobile) heatHaze(tl.scrollTrigger);

    if (!mobile) {
      qa(".drift__f", sec).forEach((f, i) => {
        tl.fromTo(f, { y: 0, rotation: rand(-40, 40) }, { y: vh(130), rotation: rand(-200, 200), duration: rand(3.5, 5.5) }, 0.6 + i * 1.6);
      });
    }

    // each caption is a rising note
    const at = [0.3, 2.7, 5.2, 7.9];
    const rising = [0, 2, 4, 7];
    caps.forEach((c, i) => {
      captionIn(tl, c, at[i]);
      tl.call(() => cue("note", { n: rising[i] }), null, at[i] + 0.2);
      if (i < caps.length - 1) captionOut(tl, c, at[i] + 1.7);
    });
    tl.to({}, { duration: 0.6 });
    return tl;
  }

  /** Heat haze over the sun: a displacement filter whose strength follows the climb. */
  function heatHaze(st) {
    const map = document.querySelector("#heat-haze feDisplacementMap");
    const noise = document.querySelector("#heat-haze feTurbulence");
    if (!map || !noise || !st) return;
    const root = document.documentElement;
    let strength = 0, t = 0, last = 0;
    gsap.ticker.add((time) => {
      const target = st.isActive ? gsap.utils.clamp(0, 1, (st.progress - 0.45) / 0.5) : 0;
      strength += (target - strength) * 0.08;
      const on = strength > 0.01;
      root.classList.toggle("is-hazy", on);
      if (!on || time - last < 0.05) return; // about 20 updates a second is plenty for a shimmer
      last = time;
      t += 0.05;
      noise.setAttribute("baseFrequency", `${(0.006 + Math.sin(t * 0.7) * 0.0012).toFixed(5)} ${(0.028 + Math.sin(t * 1.3) * 0.004).toFixed(5)}`);
      map.setAttribute("scale", (strength * 26).toFixed(2));
    });
  }

  /* ---------- 5. the fall ---------- */

  function fall(mobile) {
    const sec = q("#fall");
    const sky = q(".sky--fall", sec);
    const sun = q(".sky__sun", sky);
    const glow = q(".sky__glow", sky);
    const cl = q(".sky__clouds--left", sky);
    const cr = q(".sky__clouds--right", sky);
    const sea = q(".fall__sea", sec);
    const fig = q(".figure--fall", sec);
    const body = q(".figure__body", fig);
    const pieces = qa(".piece", fig);
    const caps = qa(".caption", sec);
    const answer = q(".fall__answer", sec);
    const farDad = q(".figure--father-far", sec);

    const tl = gsap.timeline({
      defaults: { ease: "none" },
      scrollTrigger: {
        trigger: sec,
        start: "top top",
        end: () => "+=" + window.innerHeight * (mobile ? 3.3 : 4.6),
        pin: true,
        scrub: 2.2,
        anticipatePin: 1,
        invalidateOnRefresh: true,
      },
    });

    tl.fromTo(glow, { opacity: 1 }, { opacity: 0, duration: 4 }, 0)
      .fromTo(sun, { yPercent: 0, scale: 1.35, opacity: 1 }, { yPercent: -45, scale: 0.85, opacity: 0.12, duration: 8, ease: "power1.in" }, 0)
      .fromTo(cl, { yPercent: 85 }, { yPercent: -95, duration: 5, ease: "power1.in" }, 1.4)
      .fromTo(cr, { yPercent: 100 }, { yPercent: -90, duration: 6.4, ease: "power1.in" }, 2.4)
      .fromTo(sea, { yPercent: 70, scale: 0.86, opacity: 0 }, { yPercent: -8, scale: 1.05, opacity: 1, duration: 6.2, ease: "power1.out" }, 3.6)
      .fromTo(body, { y: 0, rotation: 0, scale: 1 }, { y: vh(mobile ? 62 : 72), rotation: 46, scale: 0.46, duration: 9.2, ease: "power2.in" }, 0)
      .to(body, { opacity: 0, duration: 1.1 }, 8.9)
      .fromTo(sky, { scale: 1.18, rotation: -2.5 }, { scale: 1, rotation: 1.5, duration: 9.4, ease: "sine.inOut" }, 0)
      .call(() => cue("ignite"), null, 0.25)
      .call(() => cue("splash"), null, 8.9);

    pieces.forEach((p, i) => {
      const start = 0.3 + (i / pieces.length) * 4.2 + rand(0, 0.5);
      const dur = rand(3.6, 5.6);
      tl.fromTo(p, { x: 0, y: 0, rotation: 0, opacity: 1 }, {
        x: vw(rand(-26, 12)),
        y: vh(rand(-22, 30)),
        rotation: rand(-220, 220),
        duration: dur,
        ease: "sine.out",
      }, start)
        .to(p, { opacity: 0, duration: 1.4 }, start + dur - 1.2);
    });

    // as he calls for his father, Daedalus is there, far off and too far away
    if (farDad) {
      tl.fromTo(farDad, { opacity: 0, xPercent: -30, yPercent: 15 }, { opacity: 0.85, xPercent: 0, yPercent: 0, duration: 2.6, ease: "sine.out" }, 4.8)
        .to(farDad, { opacity: 0, xPercent: 25, yPercent: -10, duration: 1.6, ease: "sine.in" }, 7.6);
    }
    // the sea's answer rises from behind the mountains of Crete
    if (answer) {
      tl.fromTo(answer, { y: 0 }, { y: () => -(sea.clientHeight * 0.14 + answer.offsetHeight), duration: 2, ease: "power2.out" }, 8.8);
    }

    // and every caption a falling one
    const at = [0.4, 2.8, 5.3];
    const falling = [7, 4, 2, 0];
    caps.forEach((c, i) => {
      captionIn(tl, c, at[i]);
      tl.call(() => cue("note", { n: falling[i], low: true }), null, at[i] + 0.2);
      captionOut(tl, c, i < caps.length - 1 ? at[i] + 1.7 : 8.3);
    });
    tl.to({}, { duration: 1.4 });
    return tl;
  }

  /* ---------- 5b. Icaria ---------- */

  /**
   * The sea, drawn live like an engraving: rows of broken wave strokes in
   * perspective (tight and faint at the horizon, long and dark up close), a slow
   * swell running through them. The feathers sample the same waves, so they ride them.
   * Returns a stop function; with animate false it draws one still frame.
   */
  function icariaSea(animate) {
    const sec = q("#icaria");
    const canvas = sec && q(".icaria__canvas", sec);
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const floats = qa(".icaria__float", sec);
    const HORIZON = 64; // percent of the stage
    let W = 0, H = 0;
    const depth = (d) => Math.pow(d, 1.7);
    const wave = (x, d, t) => {
      const k = 1 / (14 + 200 * d);
      const A = 0.35 + 11 * d * d;
      return A * (0.55 * Math.sin(x * k + t * 1.05 + d * 40) + 0.3 * Math.sin(x * k * 2.3 - t * 1.6 + d * 17)
        + 0.15 * Math.sin(x * k * 5.1 + t * 2.4 + d * 9))
        + d * 9 * Math.sin(x / 560 + t * 0.42);
    };
    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      W = canvas.clientWidth; H = canvas.clientHeight;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    // each feather rests at its own depth in the water
    const bobs = floats.map((f, i) => {
      const d = 0.16 + ((i * 0.37) % 1) * 0.8;
      f.style.top = `calc(${HORIZON}% + ${(depth(d) * (100 - HORIZON)).toFixed(2)}%)`;
      f.style.setProperty("--s", (0.45 + d * 1.15).toFixed(2));
      f.style.zIndex = Math.round(d * 10);
      let bob = q(".icaria__bob", f);
      if (!bob) {
        bob = document.createElement("span");
        bob.className = "icaria__bob";
        bob.append(...f.children);
        f.append(bob);
      }
      return { f, bob, d, x: parseFloat(f.style.getPropertyValue("--x")) / 100, ph: i * 1.7 };
    });

    function draw(t) {
      ctx.clearRect(0, 0, W, H);
      const tone = ctx.createLinearGradient(0, 0, 0, H);
      tone.addColorStop(0, "rgba(29, 26, 22, 0.035)");
      tone.addColorStop(1, "rgba(29, 26, 22, 0.13)");
      ctx.fillStyle = tone;
      ctx.fillRect(0, 0, W, H);
      ctx.lineCap = "round";
      const ROWS = 56;
      for (let i = 1; i <= ROWS; i++) {
        const d = i / ROWS;
        const y0 = depth(d) * H;
        const step = 3 + 6 * d;
        const f = 0.15 + d;
        ctx.lineWidth = 0.35 + 1.35 * d;
        ctx.strokeStyle = `rgba(36, 31, 24, ${(0.1 + 0.42 * d).toFixed(3)})`;
        ctx.beginPath();
        let pen = false;
        for (let x = -12; x <= W + 12; x += step) {
          const on = Math.sin(x * 0.004 / f + i * 12.7 + t * 0.12) + 0.6 * Math.sin(x * 0.017 / f + i * 3.1 - t * 0.2) > -0.3;
          const y = y0 + wave(x, d, t);
          if (on) { if (pen) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
          pen = on;
        }
        ctx.stroke();
        // paper-light catches the crests of the nearer swells
        if (d > 0.45) {
          ctx.strokeStyle = `rgba(250, 245, 232, ${(0.5 * d).toFixed(3)})`;
          ctx.lineWidth = 0.6 + d;
          ctx.beginPath();
          for (let x = -12; x <= W + 12; x += step) {
            const c = Math.sin(x * 0.009 / f + i * 5.3 + t * 0.3);
            if (c > 0.82) {
              const y = y0 + wave(x, d, t) - 1.6 - d * 1.5;
              ctx.moveTo(x, y);
              ctx.lineTo(x + step * 1.6, y + wave(x + step, d, t) - wave(x, d, t));
            }
          }
          ctx.stroke();
        }
      }
      // feathers ride the same water: height and tilt from the wave under them
      bobs.forEach((b) => {
        const drift = Math.sin(t * 0.13 + b.ph) * 14 * (0.4 + b.d);
        const x = b.x * W + drift;
        const y = wave(x, b.d, t);
        const tilt = Math.atan2(wave(x + 6, b.d, t) - wave(x - 6, b.d, t), 12) * 57.3;
        b.bob.style.transform = `translate3d(${drift.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${tilt.toFixed(1)}deg)`;
      });
    }

    fit();
    window.addEventListener("resize", () => { fit(); if (!animate) draw(0); });
    if (!animate) { draw(0); return; }
    let on = false, last = 0;
    const tick = (time) => {
      if (!on || time - last < 1 / 40) return; // about 40 frames a second
      last = time;
      draw(time);
    };
    gsap.ticker.add(tick);
    new IntersectionObserver(([e]) => { on = e.isIntersecting; }).observe(sec);
    draw(0);
  }

  function icaria(mobile) {
    const sec = q("#icaria");
    if (!sec) return null;
    const dad = q(".figure--searching", sec);
    const floats = qa(".icaria__float", sec);
    const caps = qa(".caption", sec);
    const close = q(".icaria__close", sec);

    const webglSea = document.documentElement.classList.contains("has-sea");
    if (!webglSea) icariaSea(true);
    const seaState = window.IcarusSea ? window.IcarusSea.state : { reveal: 1 };

    const tl = gsap.timeline({
      defaults: { ease: "none" },
      scrollTrigger: {
        trigger: sec,
        start: "top top",
        end: () => "+=" + window.innerHeight * (mobile ? 2.4 : 3),
        pin: true,
        scrub: 1.8,
        anticipatePin: 1,
        invalidateOnRefresh: true,
      },
    });

    tl.fromTo(q(".icaria__horizon", sec), { scaleX: 0 }, { scaleX: 1, duration: 1.6, ease: "power2.inOut" }, 0)
      .fromTo(q(".icaria__canvas", sec), { opacity: 0 }, { opacity: 1, duration: 1.6 }, 0.4)
      .fromTo(seaState, { reveal: 0 }, { reveal: 1, duration: 1.8, ease: "power1.inOut" }, 0.2)
      .fromTo(q(".icaria__isle", sec), { opacity: 0, yPercent: 30 }, { opacity: 0.5, yPercent: 0, duration: 2.2, ease: "power2.out" }, 0.6)
      .fromTo(q(".icaria__glow", sec), { opacity: 0 }, { opacity: 1, duration: 2.4 }, 0.3)
      // the father, slow and low over the water, searching
      .fromTo(dad, { xPercent: -90, yPercent: -20, scale: 0.9, rotation: -4, opacity: 0 }, {
        keyframes: {
          xPercent: [-90, -30, 30, 70, 110],
          yPercent: [-20, 6, 14, 2, -6],
          rotation: [-4, 3, 5, 0, -3],
          opacity: [0, 1, 1, 1, 0],
          easeEach: "sine.inOut",
        },
        scale: 0.8,
        duration: 7.6,
      }, 0.3);
    gsap.to(q(".figure__body", dad), { y: -7, rotation: 0.8, duration: 3.4, ease: "sine.inOut", yoyo: true, repeat: -1 });

    // feathers drift down and come to rest on the water, each leaving rings
    floats.forEach((f, i) => {
      const land = 1.4 + i * 0.55 + rand(0, 0.4);
      const img = q("img", f);
      tl.fromTo(f, { y: () => -window.innerHeight * 0.7, x: rand(-60, 60), opacity: 0 }, {
        keyframes: { y: [-0.7, -0.45, -0.22, -0.06, 0].map((k) => window.innerHeight * k), x: [rand(-60, 60), rand(-40, 40), rand(-25, 25), rand(-8, 8), 0], easeEach: "sine.inOut" },
        opacity: 1,
        duration: 2.4,
      }, land - 2.4)
        // come to rest lying on the water: turn each sprite so its long side is level
        .fromTo(img, { rotation: rand(-160, 160) }, {
          rotation: () => (img.naturalHeight > img.naturalWidth ? 90 : 0) + rand(-10, 10) + (Math.random() < 0.5 ? 180 : 0),
          duration: 2.4, ease: "sine.out",
        }, land - 2.4);
      qa(".icaria__ripple", f).forEach((rp, k) => {
        tl.fromTo(rp, { scale: 0.15, opacity: 0.7 }, { scale: 1.5 + k * 0.6, opacity: 0, duration: 2.2, ease: "power1.out" }, land + k * 0.5);
      });
    });

    const at = [0.4, 2.2];
    caps.forEach((c, i) => {
      captionIn(tl, c, at[i]);
      tl.call(() => cue("note", { n: [2, 0][i], low: true }), null, at[i] + 0.2);
      captionOut(tl, c, at[i] + 1.8);
    });
    tl.fromTo(close, { opacity: 0, y: 30, filter: "blur(10px)" }, { opacity: 1, y: 0, filter: "blur(0px)", duration: 1.6, ease: "power2.out" }, 3.9)
      .call(() => cue("panel"), null, 4)
      .to({}, { duration: 1.6 });
    return tl;
  }

  /* ---------- 6. ending + generic reveals ---------- */

  function textReveals() {
    qa('[data-reveal="lines"]').forEach((el) => {
      if (!window.SplitText) {
        gsap.from(el, { opacity: 0, y: 30, duration: 1.4, ease: "expo.out", scrollTrigger: { trigger: el, start: "top 88%", once: true } });
        return;
      }
      splitLines(el, {
        onSplit(self) {
          return gsap.from(self.lines, {
            yPercent: 105, duration: 1.5, ease: "expo.out", stagger: 0.09,
            scrollTrigger: { trigger: el, start: "top 88%", once: true },
          });
        },
      });
    });

    qa(".footer .eyebrow__rule, .stage__head .eyebrow__rule").forEach((el) => {
      gsap.from(el, { scaleX: 0, duration: 1.6, ease: "expo.inOut", scrollTrigger: { trigger: el, start: "top 92%", once: true } });
    });

    gsap.from(".warning__say", {
      opacity: 0, y: 20, duration: 1.4, ease: "expo.out", stagger: 0.2,
      scrollTrigger: { trigger: "#warning", start: "top 70%", once: true },
    });
  }

  function ending() {
    const sec = q(".ending");
    gsap.fromTo(q(".ending__feather", sec), { y: vh(-38), x: -40, rotation: -34, opacity: 0 }, {
      keyframes: {
        y: [vh(-38)(), vh(-24)(), vh(-12)(), vh(-4)(), 0],
        x: [-40, 34, -22, 10, 0],
        rotation: [-34, 20, -12, 5, 0],
        opacity: [0, 1, 1, 1, 1],
        easeEach: "sine.inOut",
      },
      ease: "none",
      scrollTrigger: { trigger: sec, start: "top 85%", end: "top 15%", scrub: 1.4, onLeave: () => cue("land") },
    });
    gsap.from(q(".ending__horizon", sec), {
      scaleX: 0, ease: "none",
      scrollTrigger: { trigger: q(".ending__horizon", sec), start: "top 92%", end: "top 55%", scrub: 1 },
    });
    gsap.from(".footer__word", {
      yPercent: 40, opacity: 0, ease: "none",
      scrollTrigger: { trigger: ".footer__word", start: "top bottom", end: "bottom bottom", scrub: 1 },
    });
  }

  function letterbox() {
    const bars = qa(".letterbox__bar");
    if (!bars.length) return;
    const pinOf = (id) => ScrollTrigger.getAll().find((st) => st.pin && st.trigger && st.trigger.id === id);
    ScrollTrigger.create({
      start: () => { const a = pinOf("ascent"); return a ? a.start - window.innerHeight * 0.25 : "max"; },
      end: () => { const f = pinOf("fall"); return f ? f.end + window.innerHeight * 0.15 : "max"; },
      invalidateOnRefresh: true,
      onToggle(self) {
        gsap.to(bars, { scaleY: self.isActive ? 1 : 0, duration: 1.6, ease: "expo.inOut", overwrite: true });
        document.documentElement.classList.toggle("is-letterbox", self.isActive);
      },
    });
  }

  window.IcarusAnimations = {
    letterbox, icaria, icariaSea,
    floatPiece, loader, heroIntro, heroIdle, heroMotes, heroPointer, heroScroll,
    story, warning, ascent, fall, textReveals, ending,
  };
})();
