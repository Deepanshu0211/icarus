/* ==========================================================================
   ICARUS · the wings come apart near the sun
   --------------------------------------------------------------------------
   In the hero, the closer the pointer comes to the sun, the more feathers
   work loose from the wings and drift down. The wing nearer the sun sheds
   first. A tap near the sun tears a handful free at once.
   Feathers fall like leaves: sway, tilt, a breath of wind from the pointer.

   Exposed as window.IcarusHeroShed: { init() -> boolean }
   ========================================================================== */
(() => {
  "use strict";

  const SUN = [0.729, 0.228];     // the drawn sun, as a fraction of the sky canvas
  const SPRITES = [1, 2, 4, 5, 7, 9, 12, 14, 17, 19, 22, 25, 28, 31].map((n) => `assets/feathers/fall-${n}.webp`);
  const MAX = 70;

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function init() {
    const hero = document.querySelector(".hero");
    const body = hero && hero.querySelector(".figure--hero .figure__body");
    if (!hero || !body) return false;

    const canvas = document.createElement("canvas");
    canvas.className = "hero__shed";
    canvas.setAttribute("aria-hidden", "true");
    hero.appendChild(canvas);
    const ctx = canvas.getContext("2d");

    /* ---------- sprites ---------- */
    const sprites = SPRITES.map((src) => { const im = new Image(); im.src = src; return im; });

    /* ---------- where the wings are: opaque pixels of the drawing, away from the body ---------- */
    let wingPts = [];
    const sampleWings = () => {
      const W = 224, H = Math.round(224 * body.naturalHeight / body.naturalWidth) || 126;
      const c = document.createElement("canvas");
      c.width = W; c.height = H;
      const x = c.getContext("2d", { willReadFrequently: true });
      try {
        x.drawImage(body, 0, 0, W, H);
        const d = x.getImageData(0, 0, W, H).data;
        for (let j = 0; j < H; j += 2) {
          for (let i = 0; i < W; i += 2) {
            const fx = i / W, fy = j / H;
            const wing = (fx < 0.4 && fy < 0.62) || (fx > 0.6 && fy < 0.58);
            if (wing && d[(j * W + i) * 4 + 3] > 200) wingPts.push([fx, fy]);
          }
        }
      } catch (e) { /* tainted or not ready: fall back below */ }
      if (!wingPts.length) {
        for (let k = 0; k < 80; k++) wingPts.push(Math.random() < 0.5 ? [rand(0.06, 0.36), rand(0.1, 0.5)] : [rand(0.64, 0.95), rand(0.08, 0.45)]);
      }
    };
    if (body.complete && body.naturalWidth) sampleWings(); else body.addEventListener("load", sampleWings, { once: true });

    /* ---------- size ---------- */
    let W = 0, H = 0, dpr = 1;
    const resize = () => {
      const r = hero.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = r.width; H = r.height;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    };
    resize();
    new ResizeObserver(resize).observe(hero);

    /* ---------- the pointer ---------- */
    const ptr = { x: -9999, y: -9999, vx: 0, vy: 0, in: false };
    let lastMove = 0;
    hero.addEventListener("pointermove", (e) => {
      const r = hero.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top, t = performance.now();
      const dt = Math.max(16, t - lastMove) / 1000;
      if (ptr.in) { ptr.vx = (x - ptr.x) / dt; ptr.vy = (y - ptr.y) / dt; }
      ptr.x = x; ptr.y = y; ptr.in = true; lastMove = t;
    }, { passive: true });
    hero.addEventListener("pointerleave", () => { ptr.in = false; ptr.vx = ptr.vy = 0; });

    // the sun moves with the sky's parallax: follow the WebGL sky canvas if it is there
    const sunPos = () => {
      const sky = hero.querySelector(".hero__gl") || hero.querySelector(".sky__sun") || hero;
      const r = sky.getBoundingClientRect(), h = hero.getBoundingClientRect();
      return [r.left - h.left + r.width * SUN[0], r.top - h.top + r.height * SUN[1]];
    };

    /* ---------- feathers ---------- */
    const feathers = [];
    const spawn = (heat, burst) => {
      if (feathers.length >= MAX || !wingPts.length) return;
      const br = body.getBoundingClientRect(), h = hero.getBoundingClientRect();
      const [sx, sy] = sunPos();
      // pick a few wing points and keep the one nearest the sun: the near wing goes first
      let best = null, bestD = Infinity;
      for (let k = 0; k < 3; k++) {
        const p = wingPts[(Math.random() * wingPts.length) | 0];
        const x = br.left - h.left + p[0] * br.width, y = br.top - h.top + p[1] * br.height;
        const dd = Math.hypot(x - sx, y - sy);
        if (dd < bestD) { bestD = dd; best = [x, y]; }
      }
      const im = sprites[(Math.random() * sprites.length) | 0];
      const s = H * rand(0.03, 0.055) * (burst ? 1.1 : 1);
      const away = Math.sign(best[0] - sx) || 1;
      feathers.push({
        x: best[0], y: best[1], im, s,
        vx: away * rand(10, 40) * (burst ? 2.2 : 1) + rand(-12, 12),
        vy: rand(-30, 6) * (burst ? 2 : 1),
        fall: H * rand(0.045, 0.085),             // terminal drift, px a second
        sway: rand(0.9, 1.6), swayA: rand(18, 42), ph: rand(0, 6.28),
        rot: rand(-1.4, 1.4), spin: rand(-0.6, 0.6),
        age: 0, ember: heat > 0.55 || burst ? rand(0.7, 1.2) : 0,
      });
    };

    /* ---------- loop ---------- */
    let visible = true, heat = 0, acc = 0, last = 0;
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(hero);

    hero.addEventListener("pointerdown", (e) => {
      if (!ready()) return;
      const r = hero.getBoundingClientRect();
      const [sx, sy] = sunPos();
      const d = Math.hypot(e.clientX - r.left - sx, e.clientY - r.top - sy) / H;
      const n = d < 0.25 ? 9 : d < 0.45 ? 3 : 0;
      for (let i = 0; i < n; i++) spawn(1, true);
    }, { passive: true });

    const ready = () => !document.querySelector(".loader") && !document.documentElement.classList.contains("is-curtain");

    const tick = () => {
      const t = performance.now() / 1000;
      const dt = Math.min(0.1, last ? t - last : 0.016);
      last = t;
      if (!visible) return;

      // heat: how close the pointer is to the sun
      let target = 0;
      if (ptr.in && ready()) {
        const [sx, sy] = sunPos();
        const d = Math.hypot(ptr.x - sx, ptr.y - sy) / H;
        target = Math.pow(clamp(1 - d / 0.6, 0, 1), 1.6);
      }
      heat += (target - heat) * (1 - Math.exp(-dt * 3));
      acc += heat * heat * 8 * dt;                // up to about eight feathers a second at the sun
      while (acc >= 1) { acc -= 1; spawn(heat, false); }
      ptr.vx *= Math.exp(-dt * 6); ptr.vy *= Math.exp(-dt * 6);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (!feathers.length) return;

      for (let i = feathers.length - 1; i >= 0; i--) {
        const f = feathers[i];
        f.age += dt;
        // leaf-fall: settle to a slow drift, sway side to side and tilt into each swing
        f.vy += (f.fall - f.vy) * (1 - Math.exp(-dt * 0.9));
        f.vx *= Math.exp(-dt * 0.7);
        const sw = Math.sin(f.age * f.sway + f.ph);
        let wx = 0, wy = 0;
        // the pointer's passing stirs the air
        const dx = f.x - ptr.x, dy = f.y - ptr.y, near = Math.exp(-(dx * dx + dy * dy) / (H * H * 0.012));
        if (near > 0.01) { wx = ptr.vx * near * 0.9; wy = ptr.vy * near * 0.6; f.spin += (ptr.vx * near) * 0.0004; }
        f.x += (f.vx + sw * f.swayA + wx) * dt;
        f.y += (f.vy * (0.75 + 0.25 * Math.abs(Math.cos(f.age * f.sway + f.ph))) + wy) * dt;
        f.rot += f.spin * dt;
        const tilt = f.rot + sw * 0.55;
        const life = Math.min(1, f.age / 0.35) * clamp((H + 40 - f.y) / (H * 0.2), 0, 1);
        if (life <= 0 && f.age > 0.4 || f.age > 22 || f.x < -80 || f.x > W + 80) { feathers.splice(i, 1); continue; }

        const im = f.im;
        if (!im.complete || !im.naturalWidth) continue;
        const w = f.s, h = f.s * im.naturalHeight / im.naturalWidth;
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(tilt);
        ctx.globalAlpha = life * 0.85;
        ctx.drawImage(im, -w / 2, -h / 2, w, h);
        // the edge nearest the sun still glows for a moment
        if (f.ember > 0 && f.age < f.ember) {
          const a = (1 - f.age / f.ember) * 0.55 * life;
          const g = ctx.createRadialGradient(w * 0.38, 0, 0, w * 0.38, 0, w * 0.32);
          g.addColorStop(0, `rgba(255, 176, 92, ${a})`);
          g.addColorStop(1, "rgba(255, 176, 92, 0)");
          ctx.globalAlpha = 1;
          ctx.fillStyle = g;
          ctx.fillRect(w * 0.06, -w * 0.32, w * 0.64, w * 0.64);
        }
        ctx.restore();
      }
    };
    if (window.gsap) gsap.ticker.add(tick);
    else { const loop = () => { tick(); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
    return true;
  }

  window.IcarusHeroShed = { init };
})();
