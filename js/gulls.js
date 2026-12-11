/* ==========================================================================
   ICARUS · gulls over Icaria
   --------------------------------------------------------------------------
   A few sea birds, drawn in pencil strokes like the rest of the art, circle
   over the water where Daedalus searches. They wheel in wide loops seen in
   perspective, flap in short bursts and glide, and fade into the haze with
   distance. Come near and they scatter, then drift back to their circles.
   A tap startles them all.

   Exposed as window.IcarusGulls: { init({ animate }) -> boolean }
   ========================================================================== */
(() => {
  "use strict";

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function init({ animate = true } = {}) {
    const section = document.querySelector("#icaria");
    const stage = section && section.querySelector(".stage");
    const horizonEl = section && section.querySelector(".icaria__horizon");
    const closeEl = section && section.querySelector(".icaria__close h2");
    if (!stage || !horizonEl) return false;

    const canvas = document.createElement("canvas");
    canvas.className = "icaria__gulls";
    canvas.setAttribute("aria-hidden", "true");
    const sea = stage.querySelector(".icaria__sea");
    sea ? sea.after(canvas) : stage.prepend(canvas);
    const ctx = canvas.getContext("2d");

    /* ---------- size ---------- */
    let W = 0, H = 0, dpr = 1, horizon = 0.64;
    const measure = () => {
      const r = stage.getBoundingClientRect();
      const hr = horizonEl.getBoundingClientRect();
      if (r.height) horizon = clamp((hr.top - r.top) / r.height, 0.3, 0.9);
    };
    const resize = () => {
      const r = stage.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = r.width; H = r.height;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      measure();
      draw(0);
    };

    /* ---------- the birds ---------- */
    const mobile = window.innerWidth < 760;
    // [centre x, centre y (fraction of the sky above the horizon), loop radius, depth 0 far .. 1 near, count]
    const flocks = mobile
      ? [[0.3, 0.72, 0.16, 0.25, 2], [0.62, 0.42, 0.2, 0.75, 2], [0.8, 0.8, 0.1, 0.1, 2]]
      : [[0.2, 0.74, 0.12, 0.2, 3], [0.46, 0.4, 0.16, 0.8, 2], [0.7, 0.58, 0.14, 0.5, 3], [0.88, 0.84, 0.07, 0.05, 2]];
    const gulls = [];
    flocks.forEach(([cx, cy, rad, depth, n]) => {
      for (let i = 0; i < n; i++) {
        gulls.push({
          cx: cx + rand(-0.03, 0.03), cy: cy + rand(-0.05, 0.05),
          rad: rad * rand(0.75, 1.25),
          depth: clamp(depth + rand(-0.12, 0.12), 0, 1),
          a: rand(0, Math.PI * 2),
          speed: rand(0.12, 0.2) * (Math.random() < 0.5 ? 1 : -1),
          flapPh: rand(0, 6.28), flapRate: rand(9, 12),
          burst: rand(0, 4),                       // when the next flapping burst starts
          flap: 0,
          ox: 0, oy: 0, vx: 0, vy: 0,              // scatter offset, springs back
          scare: 0, bank: 0,
          x: 0, y: 0,
        });
      }
    });

    /* ---------- the pointer ---------- */
    const ptr = { x: -9999, y: -9999, in: false };
    section.addEventListener("pointermove", (e) => {
      const r = stage.getBoundingClientRect();
      ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top; ptr.in = true;
    }, { passive: true });
    section.addEventListener("pointerleave", () => { ptr.in = false; });
    section.addEventListener("pointerdown", (e) => {
      const r = stage.getBoundingClientRect();
      const px = e.clientX - r.left, py = e.clientY - r.top;
      gulls.forEach((g) => {
        const dx = g.x - px, dy = g.y - py, d = Math.hypot(dx, dy) + 1;
        const k = 0.6 + 1.4 * Math.exp(-d / (H * 0.25));
        g.vx += (dx / d) * H * 0.5 * k;
        g.vy += (dy / d) * H * 0.3 * k - H * 0.15;
        g.scare = 1;
      });
    }, { passive: true });

    /* ---------- one bird, as two pencil strokes ---------- */
    const bird = (g, x, y, s, alpha) => {
      const f = g.flap;                             // -0.7 wings down .. 1 wings up
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(g.bank);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const up = s * (0.12 + 0.5 * f);              // how high the wing tip rides
      const mid = s * (0.34 + 0.32 * f);            // the bend at the wrist
      const pass = (w, a, j) => {
        ctx.lineWidth = w;
        ctx.strokeStyle = `rgba(29, 26, 22, ${a})`;
        ctx.beginPath();
        ctx.moveTo(-s, -up + j);
        ctx.quadraticCurveTo(-s * 0.5, -mid - s * 0.05 + j, 0, j);
        ctx.quadraticCurveTo(s * 0.5, -mid - s * 0.05 - j, s, -up - j);
        ctx.stroke();
      };
      const lw = Math.max(0.7, s * 0.1);
      pass(lw, alpha, 0);
      pass(lw * 0.55, alpha * 0.35, s * 0.04);      // a second, lighter pass, like a pencil going over it
      ctx.fillStyle = `rgba(29, 26, 22, ${alpha * 0.8})`;
      ctx.beginPath();
      ctx.ellipse(0, s * 0.02, s * 0.1, s * 0.06, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    /* ---------- loop ---------- */
    const reveal = () => {
      const S = window.IcarusSea && window.IcarusSea.state;
      return S && document.documentElement.classList.contains("has-sea") ? clamp(S.reveal, 0, 1) : 1;
    };

    let t0 = performance.now() / 1000, last = 0;
    function draw(dt) {
      const t = performance.now() / 1000 - t0;
      const rv = reveal();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (rv <= 0.001 || !W) return;
      const skyH = H * horizon;
      // the closing words: a bird passing behind them fades, so they stay clean
      let words = null;
      if (closeEl) {
        const o = parseFloat(getComputedStyle(closeEl).opacity) || 0;
        if (o > 0.05) {
          const sr = stage.getBoundingClientRect(), r = closeEl.getBoundingClientRect();
          const pad = H * 0.035;
          words = [r.left - sr.left - pad, r.top - sr.top - pad, r.right - sr.left + pad, r.bottom - sr.top + pad, o];
        }
      }

      // far birds first
      gulls.sort((a, b) => a.depth - b.depth);
      for (const g of gulls) {
        // the loop, seen from the side: wide across, shallow up and down
        g.a += g.speed * dt * (1 + g.scare * 1.5);
        const bx = (g.cx + Math.cos(g.a) * g.rad) * W;
        const by = g.cy * skyH + Math.sin(g.a) * g.rad * H * 0.22 + Math.sin(t * 0.3 + g.cx * 9) * H * 0.012;
        const nearSide = 0.5 + 0.5 * Math.sin(g.a);  // lower in the loop is closer to us
        const s = H * (0.006 + 0.016 * g.depth) * (0.85 + 0.3 * nearSide) * (mobile ? 1.25 : 1);

        // flapping in bursts, then a long glide; a scared bird beats hard
        g.burst -= dt;
        if (g.burst < -1.4) g.burst = rand(2.5, 6);
        const beating = g.burst < 0 || g.scare > 0.2;
        g.flapPh += dt * g.flapRate * (1 + g.scare * 0.8);
        const target = beating ? Math.sin(g.flapPh) * 0.85 + 0.1 : 0.18 + Math.sin(t * 1.3 + g.cx * 7) * 0.06;
        g.flap += (target - g.flap) * (1 - Math.exp(-dt * (beating ? 18 : 4)));

        // scatter from the pointer, then spring back to the loop
        if (ptr.in) {
          const dx = g.x - ptr.x, dy = g.y - ptr.y, d = Math.hypot(dx, dy) + 1;
          const reach = H * 0.16;
          if (d < reach) {
            const k = (1 - d / reach);
            g.vx += (dx / d) * k * H * 2.4 * dt;
            g.vy += ((dy / d) * k - 0.5 * k) * H * 1.6 * dt;
            g.scare = Math.min(1, g.scare + k * dt * 4);
          }
        }
        g.vx += -g.ox * 0.9 * dt; g.vy += -g.oy * 0.9 * dt;
        g.vx *= Math.exp(-dt * 1.4); g.vy *= Math.exp(-dt * 1.4);
        g.ox += g.vx * dt; g.oy += g.vy * dt;
        g.scare *= Math.exp(-dt * 0.7);

        const x = bx + g.ox, y = Math.min(by + g.oy, skyH - s);
        const heading = -Math.sin(g.a) * g.speed + g.vx / (H + 1) * 0.6;
        g.bank += (clamp(heading * 1.6 + g.vy / (H + 1) * 0.3, -0.45, 0.45) - g.bank) * (1 - Math.exp(-dt * 3));
        g.x = x; g.y = y;

        const haze = 0.32 + 0.6 * g.depth;          // the far ones are faint
        let quiet = 1;
        if (words) {
          const ex = Math.max(words[0] - x, 0, x - words[2]), ey = Math.max(words[1] - y, 0, y - words[3]);
          quiet = 1 - words[4] * 0.85 * (1 - Math.min(1, Math.hypot(ex, ey) / (H * 0.05)));
        }
        bird(g, x, y, s, haze * rv * quiet);
      }
    }

    let visible = false;
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) measure(); }).observe(section);
    new ResizeObserver(resize).observe(stage);
    resize();

    if (!animate) {
      // still: a single drawing, gliding, redrawn when the layout changes
      gulls.forEach((g) => { g.flap = 0.2; });
      window.addEventListener("resize", () => draw(0));
      return true;
    }
    const tick = () => {
      const t = performance.now() / 1000;
      const dt = Math.min(0.1, last ? t - last : 0.016);
      last = t;
      if (!visible) return;
      measure();
      draw(dt);
    };
    if (window.gsap) gsap.ticker.add(tick);
    else { const loop = () => { tick(); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
    return true;
  }

  window.IcarusGulls = { init };
})();
