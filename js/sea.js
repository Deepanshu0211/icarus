/* ==========================================================================
   ICARUS: the sea (WebGL)
   One engraved sea, drawn in a fragment shader on a fixed canvas behind the
   page. Its horizon is the Icaria horizon line, wherever that is on screen:
   while Icaria is pinned the sea lies under the sky; as Icaria scrolls away the
   horizon rises out of view and the ending and the footer float on open water.

   The water is engraved: lines of constant distance, bent by the waves, broken
   into dashes, thicker on the shadowed slopes, with a path of glints under the
   evening light. Moving the pointer over the water leaves rings that spread out.
   The feathers in Icaria sample the same water in JavaScript, so they ride it.

   Exposed as window.IcarusSea: { init({ animate }) -> boolean, state }
   ========================================================================== */
(function () {
  "use strict";

  const C = 0.42;      // camera constant: depth z = C / (distance below the horizon, in screen heights)
  const P0 = 0.62;     // past this far below the horizon the view flattens to a steady top-down sea
  const AMP = 1.0;     // how strongly the wave height bends the engraved lines
  const DENSITY = 78;  // engraved lines per unit of depth
  const RIPPLES = 16;
  const CALMS = 8;     // text blocks the water calms down behind
  const LIGHT_X = 0.64; // where the evening light sits over the horizon (fraction of width)

  const state = { reveal: 0 };

  /* ---------- the water, shared by the shader and the feathers ---------- */

  // depth along the water for a point py screen heights below the horizon
  function depthAt(py) {
    if (py < P0) return C / Math.max(py, 1e-4);
    return C / P0 - (py - P0) * (C / (P0 * P0));
  }
  // how many screen heights the surface moves per unit of depth, at that point
  function slopeAt(py) {
    return py < P0 ? (py * py) / C : (P0 * P0) / C;
  }
  function widthAt(py) {
    return py < P0 ? C / Math.max(py, 1e-4) : C / P0;
  }

  function baseHeight(x, z, t) {
    return 0.0105 * Math.sin(x * 4.1 + z * 8.6 + t * 1.05)
      + 0.0062 * Math.sin(-x * 9.3 + z * 15.2 + t * 1.55)
      + 0.0031 * Math.sin(x * 21.0 + z * 31.0 - t * 2.3)
      + 0.0018 * Math.sin(x * 43.0 - z * 52.0 + t * 3.1);
  }

  function rippleHeight(x, z, t, rip) {
    let h = 0;
    for (let i = 0; i < RIPPLES; i++) {
      const r = rip[i];
      const age = t - r[2];
      if (r[3] <= 0 || age < 0 || age > 5) continue;
      const d = Math.hypot(x - r[0], z - r[1]);
      const front = age * 0.34;
      const env = Math.exp(-Math.pow((d - front) * 11, 2)) * Math.exp(-age * 0.9) * r[3];
      h += env * Math.sin((d - front) * 60) * 0.014;
    }
    return h;
  }

  /* ---------- shaders ---------- */

  const VERT = `
    attribute vec2 aPos;
    void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
  `;

  const FRAG = `
    #extension GL_OES_standard_derivatives : enable
    precision highp float;
    uniform vec2 uRes;        // canvas size in device pixels
    uniform float uDpr;
    uniform float uHorizon;   // horizon, in css px from the top of the viewport
    uniform float uTime;
    uniform float uReveal;
    uniform vec4 uRip[${RIPPLES}];
    uniform vec4 uCalm[${CALMS}];   // x0, y0, x1, y1 in css px

    const float C = ${C.toFixed(3)};
    const float P0 = ${P0.toFixed(3)};
    const float AMP = ${AMP.toFixed(3)};
    const float DENSITY = ${DENSITY.toFixed(1)};

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }

    float depthAt(float py) { return py < P0 ? C / max(py, 1e-4) : C / P0 - (py - P0) * (C / (P0 * P0)); }
    float widthAt(float py) { return py < P0 ? C / max(py, 1e-4) : C / P0; }

    float height(vec2 p) {
      float t = uTime;
      float h = 0.0105 * sin(p.x * 4.1 + p.y * 8.6 + t * 1.05)
              + 0.0062 * sin(-p.x * 9.3 + p.y * 15.2 + t * 1.55)
              + 0.0031 * sin(p.x * 21.0 + p.y * 31.0 - t * 2.3)
              + 0.0018 * sin(p.x * 43.0 - p.y * 52.0 + t * 3.1);
      for (int i = 0; i < ${RIPPLES}; i++) {
        vec4 r = uRip[i];
        float age = t - r.z;
        if (r.w <= 0.0 || age < 0.0 || age > 5.0) continue;
        float d = length(p - r.xy);
        float front = age * 0.34;
        float env = exp(-pow((d - front) * 11.0, 2.0)) * exp(-age * 0.9) * r.w;
        h += env * sin((d - front) * 60.0) * 0.014;
      }
      return h;
    }

    void main() {
      vec2 css = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;   // css px, from the top-left
      float H = uRes.y / uDpr;
      float W = uRes.x / uDpr;
      float py = (css.y - uHorizon) / H;                                 // screen heights below the horizon
      if (py < -0.004) { gl_FragColor = vec4(0.0); return; }
      float pyc = max(py, 0.0005);

      float z = depthAt(pyc);
      float x = (css.x - W * 0.5) / H * widthAt(pyc);
      vec2 p = vec2(x, z);
      float h = height(p);
      float e = 0.004;
      float hz = (height(p + vec2(0.0, e)) - height(p - vec2(0.0, e))) / (2.0 * e);
      float hx = (height(p + vec2(e, 0.0)) - height(p - vec2(e, 0.0))) / (2.0 * e);

      // engraved lines of constant distance, bent by the waves
      float v = (z - h * AMP) * DENSITY;
      float fw = fwidth(v);
      float shade = clamp(0.42 + hz * 0.55 - hx * 0.12, 0.0, 1.0);        // slopes turned from the light are darker
      float deep = smoothstep(0.42, 1.0, pyc);                            // open water under the ending and footer: finer, lighter
      float w = mix(0.05, 0.34, shade) * mix(1.0, 0.42, deep);
      float dist = abs(fract(v + 0.5) - 0.5);
      float line = 1.0 - smoothstep(w - fw, w + fw, dist);
      // where the lines crowd together (towards the horizon) let them settle into an even grey
      line = mix(line, w * 2.0, smoothstep(0.25, 0.7, fw));

      // the burin lifts now and then: broken strokes
      float idx = floor(v + 0.5);
      float n = noise(vec2(css.x / H * 34.0 + idx * 3.7, idx * 1.31));
      line *= smoothstep(0.18 + 0.24 * deep, 0.32 + 0.24 * deep, n + shade * 0.25);

      // a path of glints under the evening light
      float lx = W * ${LIGHT_X.toFixed(2)};
      float spread = 0.018 + 0.42 * pyc;
      float path = exp(-pow((css.x - lx) / H / spread, 2.0)) * smoothstep(1.4, 0.0, pyc);
      float sparkle = smoothstep(0.62, 0.95, noise(vec2(css.x / H * 90.0, v * 0.6)) - hz * 0.35);
      float scatter = smoothstep(0.83, 0.97, noise(vec2(css.x / H * 70.0, v * 0.45 + uTime * 0.15))) * deep * 0.7;
      float glint = path * sparkle + scatter;
      line *= 1.0 - glint * 0.95;

      // the water lies still and pale behind the words
      float calm = 0.0;
      for (int i = 0; i < ${CALMS}; i++) {
        vec4 r = uCalm[i];
        vec2 c = (r.xy + r.zw) * 0.5;
        vec2 hs = (r.zw - r.xy) * 0.5 + vec2(26.0, 14.0);
        vec2 q = abs(css - c) - hs;
        float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
        calm = max(calm, 1.0 - smoothstep(-24.0, 70.0, sd));
      }
      line *= 1.0 - calm * 0.84;
      glint *= 1.0 - calm * 0.55;

      // haze and the line of the horizon itself
      float haze = exp(-pyc * 26.0);
      float horizonLine = exp(-pow(py * H / 1.1, 2.0));
      float inkA = (line * mix(0.62, 0.3, deep) + (0.05 + 0.08 * smoothstep(0.0, 0.5, pyc) * (1.0 - deep * 0.8)) * (1.0 - calm * 0.7)) * (1.0 - haze * 0.55)
                 + haze * 0.09 + horizonLine * 0.55;
      inkA = clamp(inkA, 0.0, 1.0) * uReveal;
      float lightA = clamp(glint * 0.75 + haze * 0.12 * path, 0.0, 1.0) * uReveal;

      vec3 ink = vec3(0.141, 0.122, 0.094);
      vec3 light = vec3(0.985, 0.962, 0.905);
      float a = inkA + lightA * (1.0 - inkA);
      vec3 col = (ink * inkA + light * lightA * (1.0 - inkA));
      gl_FragColor = vec4(col, a);                                       // premultiplied
    }
  `;

  /* ---------- setup ---------- */

  function init({ animate }) {
    const horizonEl = document.querySelector(".icaria__horizon");
    if (!horizonEl) return false;
    const canvas = document.createElement("canvas");
    canvas.className = "sea";
    canvas.setAttribute("aria-hidden", "true");
    const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false })
      || canvas.getContext("experimental-webgl");
    if (!gl || !gl.getExtension("OES_standard_derivatives")) return false;

    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
      return s;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return false;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const U = {};
    ["uRes", "uDpr", "uHorizon", "uTime", "uReveal", "uRip", "uCalm"].forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });

    document.body.prepend(canvas);
    document.documentElement.classList.add("has-sea");

    let dpr = 1, W = 0, H = 0;
    const fit = () => {
      dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 760 ? 1.25 : 1.5);
      W = window.innerWidth; H = window.innerHeight;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    fit();
    window.addEventListener("resize", () => { fit(); dirty = true; });

    /* ---------- pointer: rings on the water ---------- */

    const rip = Array.from({ length: RIPPLES }, () => [0, 0, -99, 0]);
    const ripFlat = new Float32Array(RIPPLES * 4);
    let ripI = 0, lastRip = 0, lastX = 0, lastY = 0;
    const clock = () => performance.now() / 1000;
    let t0 = clock();
    const now = () => (animate ? clock() - t0 : 0);
    let horizon = horizonEl.getBoundingClientRect().top;

    function addRipple(cx, cy, strength) {
      const py = (cy - horizon) / H;
      if (py < 0.01) return;
      const z = depthAt(py);
      const x = (cx - W / 2) / H * widthAt(py);
      rip[ripI] = [x, z, now(), strength];
      ripI = (ripI + 1) % RIPPLES;
    }
    if (animate) {
      window.addEventListener("pointermove", (e) => {
        const t = clock();
        const moved = Math.hypot(e.clientX - lastX, e.clientY - lastY);
        if (t - lastRip < 0.07 || moved < 6) return;
        lastRip = t; lastX = e.clientX; lastY = e.clientY;
        addRipple(e.clientX, e.clientY, Math.min(1.1, 0.6 + moved / 50));
      }, { passive: true });
      window.addEventListener("pointerdown", (e) => addRipple(e.clientX, e.clientY, 1.4), { passive: true });
    }

    /* ---------- feathers ride the water ---------- */

    const floats = Array.from(document.querySelectorAll(".icaria__float"));
    const stage = document.querySelector("#icaria .stage");
    const bobs = floats.map((f, i) => {
      let bob = f.querySelector(".icaria__bob");
      if (!bob) {
        bob = document.createElement("span");
        bob.className = "icaria__bob";
        bob.append(...f.children);
        f.append(bob);
      }
      return { bob, py: parseFloat(f.dataset.py), xf: parseFloat(f.style.getPropertyValue("--x")) / 100, ph: i * 1.7 };
    });

    function floatFeathers(t) {
      const sw = stage ? stage.clientWidth : W;
      bobs.forEach((b) => {
        const drift = animate ? Math.sin(t * 0.13 + b.ph) * 10 * (0.5 + b.py * 3) : 0;
        const sx = b.xf * sw + drift;
        const z = depthAt(b.py);
        const k = widthAt(b.py) / H;
        const toPx = AMP * slopeAt(b.py) * H;
        const hAt = (px) => {
          const x = (px - sw / 2) * k;
          return baseHeight(x, z, t) + rippleHeight(x, z, t, rip);
        };
        const y = -hAt(sx) * toPx;
        const tilt = Math.atan2(-(hAt(sx + 8) - hAt(sx - 8)) * toPx, 16) * 57.3;
        b.bob.style.transform = `translate3d(${drift.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${tilt.toFixed(1)}deg)`;
      });
    }

    /* ---------- feathers out at sea float; the water calms behind the text ---------- */

    const FLOAT_SEL = "[data-float]"; // the feathers: text stays still
    const CALM_SEL = ".ending__title, .footer__index, .to-top, .footer__base, .footer__word";
    let floaters = [], calms = [], scanAt = 0;
    const calmFlat = new Float32Array(CALMS * 4).fill(-9999);
    const scan = () => {
      floaters = Array.from(document.querySelectorAll(FLOAT_SEL)).map((el) => {
        const old = floaters.find((f) => f.el === el);
        return old || { el, k: parseFloat(el.dataset.float || "0.3"), dy: 0 };
      });
      calms = Array.from(document.querySelectorAll(CALM_SEL)).slice(0, CALMS);
    };
    scan();

    function floatAll(t) {
      if (performance.now() - scanAt > 1000) { scanAt = performance.now(); scan(); }
      // read every position first, then write, so layout is measured once per frame
      const reads = floaters.map((f) => {
        const b = f.el.getBoundingClientRect();
        return { f, cx: b.left + b.width / 2, cy: b.top + b.height / 2 - f.dy, on: b.bottom > -40 && b.top < H + 40 };
      });
      calmFlat.fill(-9999);
      calms.forEach((el, i) => {
        const b = el.getBoundingClientRect();
        if (b.bottom < -80 || b.top > H + 80 || !b.width) return;
        calmFlat.set([b.left, b.top, b.right, b.bottom], i * 4);
      });
      reads.forEach(({ f, cx, cy, on }) => {
        const py = (cy - horizon) / H;
        if (!on || py < 0.02) {
          if (f.dy) { f.el.style.translate = ""; f.el.style.rotate = ""; f.dy = 0; }
          return;
        }
        const z = depthAt(py);
        const k = widthAt(py) / H;
        const toPx = AMP * slopeAt(py) * H * f.k;
        const hAt = (px) => { const x = (px - W / 2) * k; return baseHeight(x, z, t) + rippleHeight(x, z, t, rip); };
        const dy = -hAt(cx) * toPx;
        const tilt = Math.max(-9, Math.min(9, Math.atan2(-(hAt(cx + 24) - hAt(cx - 24)) * toPx, 48) * 57.3));
        f.dy = dy;
        f.el.style.translate = `0 ${dy.toFixed(1)}px`;
        f.el.style.rotate = `${tilt.toFixed(2)}deg`;
      });
    }

    /* ---------- render ---------- */

    let dirty = true, lastH = -1, lastReveal = -1;
    function render() {
      horizon = horizonEl.getBoundingClientRect().top;
      const visible = horizon < H + 4;
      canvas.style.visibility = visible ? "visible" : "hidden";
      if (!visible) return;
      if (animate) floatAll(now());
      else if (performance.now() - scanAt > 300) { scanAt = performance.now(); calmFlat.fill(-9999); scan(); calms.forEach((el, i) => { const b = el.getBoundingClientRect(); calmFlat.set([b.left, b.top, b.right, b.bottom], i * 4); }); dirty = true; }
      if (!animate && !dirty && horizon === lastH && state.reveal === lastReveal) return;
      dirty = false; lastH = horizon; lastReveal = state.reveal;
      const t = now();
      rip.forEach((r, i) => ripFlat.set(r, i * 4));
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(U.uRes, canvas.width, canvas.height);
      gl.uniform1f(U.uDpr, dpr);
      gl.uniform1f(U.uHorizon, horizon);
      gl.uniform1f(U.uTime, t);
      gl.uniform1f(U.uReveal, state.reveal);
      gl.uniform4fv(U.uRip, ripFlat);
      gl.uniform4fv(U.uCalm, calmFlat);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (horizon > -H * 0.2) floatFeathers(t);
    }
    if (window.gsap) gsap.ticker.add(render);
    else {
      const loop = () => { render(); requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
    }
    return true;
  }

  window.IcarusSea = { init, state };
})();
