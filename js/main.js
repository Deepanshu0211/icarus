/* ==========================================================================
   ICARUS: main
   Boot order: environment checks, smooth scroll, UI (cursor, sound),
   loader, hero, then the scroll-driven chapters.
   ========================================================================== */
(function () {
  "use strict";

  const html = document.documentElement;
  const q = (sel, root = document) => root.querySelector(sel);
  const qa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const hasGSAP = !!(window.gsap && window.ScrollTrigger);
  const A = window.IcarusAnimations;
  const Sound = window.IcarusSound;

  let lenis = null;

  /* ---------- scrolling ---------- */

  function initLenis() {
    if (reduceMotion || !window.Lenis) return null;
    const instance = new window.Lenis({ lerp: 0.065, wheelMultiplier: 0.8, touchMultiplier: 1.4, smoothWheel: true });
    instance.on("scroll", ScrollTrigger.update);
    gsap.ticker.add((time) => instance.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
    return instance;
  }

  function scrollToTarget(target, duration) {
    if (lenis) {
      lenis.scrollTo(target, {
        duration: duration || 2.2,
        easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
      });
      return;
    }
    const top = typeof target === "number" ? target : target.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top, behavior: reduceMotion ? "auto" : "smooth" });
  }

  function initAnchors() {
    qa('a[href^="#"]').forEach((link) => {
      link.addEventListener("click", (e) => {
        const id = link.getAttribute("href");
        const target = id === "#top" ? 0 : id.length > 1 && document.querySelector(id);
        if (target === null || target === false) return;
        e.preventDefault();
        scrollToTarget(target);
        if (history.replaceState) history.replaceState(null, "", id === "#top" ? location.pathname : id);
      });
    });
  }

  function initBackToTop() {
    const btn = q("[data-back-to-top]");
    if (!btn) return;
    btn.addEventListener("click", () => {
      scrollToTarget(0, 3.6);
      if (history.replaceState) history.replaceState(null, "", location.pathname);
      q("#main").focus({ preventScroll: true });
    });
  }

  /* ---------- cursor ---------- */

  /**
   * The cursor is a graphite pencil: a precise dot, a ring that lags behind and
   * stretches with speed, a faint pencil line that fades behind it, and buttons
   * that lean towards it.
   */
  function initCursor() {
    if (!finePointer || reduceMotion) return;
    html.classList.add("has-cursor");
    const cursor = q(".cursor");
    const dot = q(".cursor__dot", cursor);
    const ring = q(".cursor__ring", cursor);
    const label = q(".cursor__label", cursor);
    const hint = q(".cursor__hint", cursor);

    // pencil trail
    const trail = document.createElement("canvas");
    trail.className = "cursor__trail";
    cursor.prepend(trail);
    const ctx = trail.getContext("2d");
    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      trail.width = innerWidth * dpr;
      trail.height = innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    window.addEventListener("resize", fit);

    const LIFE = 520; // ms a stroke of the trail stays on the paper
    const points = [];
    const m = { x: -100, y: -100 };
    const r = { x: -100, y: -100, sx: 1, sy: 1, a: 0 };
    let pressed = 0, pressTo = 0, hovering = false, drawn = false;

    cursor.classList.add("is-hidden");
    window.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      m.x = e.clientX; m.y = e.clientY;
      if (r.x < -50) { r.x = m.x; r.y = m.y; }
      points.push({ x: m.x, y: m.y, t: performance.now() });
      if (points.length > 40) points.shift();
      cursor.classList.remove("is-hidden");
    }, { passive: true });
    document.addEventListener("mouseout", (e) => { if (!e.relatedTarget) cursor.classList.add("is-hidden"); });
    window.addEventListener("pointerdown", () => { pressTo = 1; });
    window.addEventListener("pointerup", () => { pressTo = 0; });

    gsap.ticker.add(() => {
      const now = performance.now();
      // dot: nearly instant; ring: eased and stretched along its velocity
      dot.style.transform = `translate3d(${m.x}px, ${m.y}px, 0)`;
      const vx = (m.x - r.x) * 0.16, vy = (m.y - r.y) * 0.16;
      r.x += vx; r.y += vy;
      const speed = Math.min(Math.hypot(vx, vy) / 22, 1) * (hovering ? 0 : 1);
      r.sx += (1 + speed * 0.55 - r.sx) * 0.2;
      r.sy += (1 - speed * 0.3 - r.sy) * 0.2;
      if (speed > 0.04) r.a = Math.atan2(vy, vx) * 57.2958;
      pressed += (pressTo - pressed) * 0.25;
      const p = 1 - pressed * 0.22;
      ring.style.transform = `translate3d(${r.x}px, ${r.y}px, 0) rotate(${r.a}deg) scale(${r.sx * p}, ${r.sy * p}) rotate(${-r.a}deg)`;
      if (hint) hint.style.transform = `translate3d(${r.x}px, ${r.y}px, 0)`;

      // trail: a fading graphite line through the recent points
      while (points.length && now - points[0].t > LIFE) points.shift();
      if (!points.length && !drawn) return;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      drawn = points.length > 1;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        const life = 1 - (now - b.t) / LIFE;
        ctx.strokeStyle = `rgba(52, 44, 34, ${(life * life * 0.32).toFixed(3)})`;
        ctx.lineWidth = 0.6 + life * 1.1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    });

    // hover states
    const interactive = "a, button, [data-cursor]";
    document.addEventListener("pointerover", (e) => {
      const t = e.target.closest(interactive);
      const zone = e.target.closest("[data-cursor-hint]");
      cursor.classList.toggle("has-hint", !!zone && !t);
      if (zone && hint) hint.textContent = zone.dataset.cursorHint;
      if (!t) return;
      hovering = true;
      cursor.classList.add("is-hover");
      cursor.classList.toggle("is-soft", !!t.closest(".loader, .sound-toggle"));
      label.textContent = t.dataset.cursor || "Go";
    });
    document.addEventListener("pointerout", (e) => {
      const t = e.target.closest(interactive);
      if (t && !t.contains(e.relatedTarget)) { hovering = false; cursor.classList.remove("is-hover"); }
    });

    // magnetic buttons: they lean a little towards the pointer
    qa(".loader__choices button, .sound-toggle, .flight__again, .to-top__arrow").forEach((el) => {
      const mx = gsap.quickTo(el, "x", { duration: 0.6, ease: "power3.out" });
      const my = gsap.quickTo(el, "y", { duration: 0.6, ease: "power3.out" });
      el.addEventListener("pointermove", (e) => {
        const b = el.getBoundingClientRect();
        mx((e.clientX - (b.left + b.width / 2)) * 0.3);
        my((e.clientY - (b.top + b.height / 2)) * 0.3);
      });
      el.addEventListener("pointerleave", () => {
        gsap.to(el, { x: 0, y: 0, duration: 0.9, ease: "elastic.out(1, 0.45)", overwrite: true });
      });
    });
  }

  /* ---------- static fallback (no GSAP, or reduced motion) ---------- */

  function staticMode() {
    html.classList.add("is-static");
    const loader = q(".loader");
    if (loader) loader.remove();
  }

  /* ---------- boot ---------- */

  function boot() {
    initAnchors();
    initBackToTop();
    if (Sound) Sound.bindToggles();
    if (window.IcarusFlight) window.IcarusFlight.init();
    // the WebGL sea (falls back to the drawn canvas sea when WebGL is not available)
    const seaOn = !!(window.IcarusSea && window.IcarusSea.init({ animate: !reduceMotion }));
    if (window.IcarusGulls) window.IcarusGulls.init({ animate: !reduceMotion });
    if (seaOn && (reduceMotion || !hasGSAP || !A)) window.IcarusSea.state.reveal = 1;

    if (!hasGSAP || !A) { staticMode(); return; }

    gsap.registerPlugin(ScrollTrigger);
    if (window.SplitText) gsap.registerPlugin(window.SplitText);

    if (reduceMotion) {
      staticMode();
      A.warning(false, true);
      if (!seaOn) A.icariaSea(false);
      return;
    }

    html.classList.add("has-motion");
    if (window.IcarusHeroSky) window.IcarusHeroSky.init();
    if (window.IcarusHeroShed) window.IcarusHeroShed.init();
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    if (!location.hash) window.scrollTo(0, 0);

    lenis = initLenis();
    if (lenis) lenis.stop();

    initCursor();

    // pinned chapters first, in page order, so every trigger below them measures the pin spacing
    const mm = gsap.matchMedia();
    mm.add({ mobile: "(max-width: 760px)", desktop: "(min-width: 761px)" }, (ctx) => {
      const { mobile } = ctx.conditions;
      A.story(mobile);
      A.warning(mobile);
      A.ascent(mobile);
      A.fall(mobile);
      A.icaria(mobile);
    });
    A.textReveals();
    A.ending();
    A.letterbox();

    const onChoice = Sound && Sound.supported ? (withSound) => { if (withSound) Sound.enable(); } : null;
    A.loader(() => {
      A.heroMotes();
      A.heroIntro(() => {
        A.heroIdle();
        A.heroScroll();
        if (finePointer) A.heroPointer();
      }, () => {
        // scrolling is released as the picture opens
        if (lenis) lenis.start();
        if (location.hash) {
          const target = q(location.hash);
          if (target) setTimeout(() => scrollToTarget(target, 1.6), 400);
        }
      });
    }, onChoice);

    window.addEventListener("load", () => ScrollTrigger.refresh());
  }

  boot();
})();
