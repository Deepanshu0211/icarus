/* ==========================================================================
   ICARUS: the hero sky (WebGL)
   A living sun and clouds, painted in a shader underneath the engraved sun
   and clouds, inside the hero's sky canvas (so they share its parallax and zoom).

   The sun: a white-hot core, a flickering corona and slow rays. It flares as the
   pointer comes near, its rays lean towards the pointer, and a click makes it burst.
   The clouds: drifting, domain-warped noise lit from the sun's side. The pointer
   parts them as it passes and they close again behind it.

   Exposed as window.IcarusHeroSky: { init() -> boolean }
   ========================================================================== */
(function () {
  "use strict";

  const SUN = [0.729, 0.228]; // the drawn sun, as a fraction of the sky canvas (from the top-left)
  const TRAIL = 12;

  const VERT = `
    attribute vec2 aPos;
    void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
  `;

  const FRAG = `
    precision highp float;
    uniform vec2 uRes;
    uniform float uTime;
    uniform vec2 uSun;      // fraction, from the top-left
    uniform vec2 uMouse;    // fraction, from the top-left
    uniform float uHover;   // 0..1, pointer present
    uniform float uFlare;   // 0..1, decays after a click
    uniform float uIntro;   // 0..1
    uniform vec4 uTrail[${TRAIL}]; // x, y (fraction), time, strength

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    float fbm(vec2 p) {
      float v = 0.0, a = 0.5;
      mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
      for (int i = 0; i < 5; i++) { v += a * noise(p); p = m * p; a *= 0.5; }
      return v;
    }
    // softer, for the clouds: fewer, gentler octaves
    float soft(vec2 p) {
      float v = 0.0, a = 0.55;
      mat2 m = mat2(1.5, 1.05, -1.05, 1.5);
      for (int i = 0; i < 4; i++) { v += a * noise(p); p = m * p + vec2(3.1, 1.7); a *= 0.45; }
      return v;
    }

    void main() {
      vec2 uv = gl_FragCoord.xy / uRes;
      vec2 f = vec2(uv.x, 1.0 - uv.y);                 // from the top-left, like the page
      float aspect = uRes.x / uRes.y;
      vec2 P = vec2(f.x * aspect, f.y);
      vec2 S = vec2(uSun.x * aspect, uSun.y);
      vec2 M = vec2(uMouse.x * aspect, uMouse.y);
      float t = uTime;

      /* ---------- the sun ---------- */
      vec2 ds = P - S;
      float d = length(ds);
      float ang = atan(ds.y, ds.x);
      float near = exp(-length(M - S) * 3.2) * uHover;          // how close the pointer is to the sun
      vec2 toM = normalize(M - S + 1e-5);
      float lean = max(0.0, dot(normalize(ds + 1e-5), toM));     // rays reach towards the pointer
      float heat = 1.0 + near * 0.9 + uFlare * 1.4;

      float corona = 0.75 + 0.25 * noise(vec2(ang * 5.0 + t * 0.15, d * 18.0 - t * 0.9));
      float core = smoothstep(0.07 * heat, 0.0, d);
      float glow = (exp(-d * 10.0 / heat) * 0.75 + exp(-d * 3.4 / sqrt(heat)) * 0.32) * corona;
      float rays = pow(max(0.0, sin(ang * 14.0 + fbm(vec2(ang * 2.0, t * 0.08)) * 6.0 + t * 0.05)), 8.0);
      rays += 0.6 * pow(max(0.0, sin(ang * 23.0 - t * 0.07 + 1.7)), 12.0);
      rays *= exp(-d * (3.6 - lean * near * 1.8)) * (0.22 + 0.5 * lean * near + uFlare * 0.4);

      float sunA = clamp(core + glow * 0.62 + rays * 0.55, 0.0, 0.92);
      vec3 sunC = mix(vec3(0.92, 0.66, 0.36), vec3(1.0, 0.975, 0.92), clamp(core + exp(-d * 14.0) * 0.8, 0.0, 1.0));

      /* ---------- the clouds ---------- */
      vec2 c = P * vec2(1.05, 1.75);
      // the pointer parts the clouds in soft, wide strokes; they close again slowly behind it
      vec2 push = vec2(0.0);
      for (int i = 0; i < ${TRAIL}; i++) {
        vec4 tr = uTrail[i];
        float age = t - tr.z;
        if (tr.w <= 0.0 || age < 0.0 || age > 8.0) continue;
        vec2 v = P - vec2(tr.x * aspect, tr.y);
        float fall = exp(-dot(v, v) / 0.028);
        float heal = smoothstep(8.0, 0.0, age) * (1.0 - exp(-age * 6.0));   // eases in, then fades away
        push += normalize(v + 1e-5) * tr.w * fall * heal * 0.05;
      }
      c -= push * 2.0;
      // slow drift; the warp evolves even more slowly, so the forms roll rather than boil
      c.x += t * 0.011;
      c += vec2(sin(t * 0.21 + P.y * 3.0), cos(t * 0.17 + P.x * 2.0)) * 0.006 * exp(-d * 5.0);  // a breath of heat near the sun
      vec2 warp = vec2(soft(c * 0.6 + vec2(0.0, t * 0.006)), soft(c * 0.6 + vec2(5.2, 1.3) - t * 0.005)) - 0.5;
      vec2 cw = c + warp * 0.55;
      float dens = soft(cw);
      // where clouds gather: a low bank and high wisps, thinner behind the title
      float low = smoothstep(0.3, 0.75, f.y);
      float high = smoothstep(0.0, 0.14, f.y) * smoothstep(0.4, 0.14, f.y) * 0.7;
      float title = 1.0 - 0.72 * exp(-pow((f.x - 0.26) / 0.26, 2.0) - pow((f.y - 0.55) / 0.22, 2.0));
      float cover = smoothstep(0.37, 0.63, dens);
      float shape = cover * cover * (3.0 - 2.0 * cover) * max(low, high) * title;   // soft shoulders, no hard rims
      // light from the sun's side: compare with the density a little towards the sun
      float toward = soft(cw + normalize(S - P + 1e-5) * 0.09);
      float lit = smoothstep(-0.07, 0.09, dens - toward);
      // undersides: where there is less cloud just below, the base is in shadow
      float below = soft(cw + vec2(0.0, 0.11));
      float base = smoothstep(0.0, 0.13, dens - below);
      float thick = smoothstep(0.56, 0.74, dens);                               // thicker cloud, deeper shade
      float warm = exp(-d * 3.0);
      vec3 shadow = vec3(0.5, 0.465, 0.41);
      vec3 light = mix(vec3(1.0, 0.992, 0.968), vec3(1.0, 0.92, 0.76), warm * 0.6);   // brighter than the paper
      vec3 cloudC = mix(shadow, light, clamp(lit * 0.9 + 0.04 - thick * 0.22, 0.0, 1.0));
      cloudC *= 1.0 - base * 0.2;
      cloudC = mix(cloudC, vec3(1.0, 0.95, 0.86), warm * 0.28 * heat * (1.0 - thick));
      float cloudA = shape * 0.9;

      /* ---------- clouds in front of the sun ---------- */
      float a = cloudA + sunA * (1.0 - cloudA);
      vec3 col = cloudC * cloudA + sunC * sunA * (1.0 - cloudA);
      float dither = (hash(gl_FragCoord.xy + fract(t)) - 0.5) / 255.0;
      gl_FragColor = vec4(col + dither, a + dither) * uIntro;     // premultiplied
    }
  `;

  function init() {
    const hero = document.querySelector(".hero");
    const skyCanvas = hero && hero.querySelector(".sky__canvas");
    if (!skyCanvas) return false;
    const canvas = document.createElement("canvas");
    canvas.className = "sky__layer hero__gl";
    canvas.dataset.depth = "8";
    canvas.setAttribute("aria-hidden", "true");
    const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) return false;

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
    const U = {};
    ["uRes", "uTime", "uSun", "uMouse", "uHover", "uFlare", "uIntro", "uTrail"].forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });

    // between the paper and the engraved sun, so the line art sits over the light
    const paper = skyCanvas.querySelector(".sky__paper");
    if (paper) paper.after(canvas); else skyCanvas.prepend(canvas);

    const fit = () => {
      const scale = window.innerWidth < 760 ? 0.55 : 0.8;
      const w = skyCanvas.clientWidth, h = skyCanvas.clientHeight;
      canvas.width = Math.max(2, Math.round(w * scale));
      canvas.height = Math.max(2, Math.round(h * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    fit();
    window.addEventListener("resize", fit);

    /* ---------- the pointer ---------- */
    const mouse = { x: SUN[0], y: SUN[1] + 0.4, tx: SUN[0], ty: SUN[1] + 0.4 };
    let hover = 0, hoverTo = 0, flare = 0;
    const trail = Array.from({ length: TRAIL }, () => [0, 0, -99, 0]);
    const trailFlat = new Float32Array(TRAIL * 4);
    let ti = 0, lastT = 0, lastX = 0, lastY = 0;
    const start = performance.now() / 1000;
    const now = () => performance.now() / 1000 - start;
    const toFrac = (e) => {
      const b = canvas.getBoundingClientRect();
      return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height];
    };
    hero.addEventListener("pointermove", (e) => {
      const [x, y] = toFrac(e);
      mouse.tx = x; mouse.ty = y; hoverTo = 1;
      const t = now();
      const moved = Math.hypot(e.clientX - lastX, e.clientY - lastY);
      if (t - lastT > 0.05 && moved > 4) {
        trail[ti] = [x, y, t, Math.min(1.4, 0.4 + moved / 40)];
        ti = (ti + 1) % TRAIL;
        lastT = t; lastX = e.clientX; lastY = e.clientY;
      }
    }, { passive: true });
    hero.addEventListener("pointerleave", () => { hoverTo = 0; });
    hero.addEventListener("pointerdown", (e) => {
      const [x, y] = toFrac(e);
      const near = Math.hypot((x - SUN[0]) * 1.78, y - SUN[1]);
      flare = Math.min(1, flare + (near < 0.25 ? 1 : 0.4));
      trail[ti] = [x, y, now(), 2.2];
      ti = (ti + 1) % TRAIL;
      document.dispatchEvent(new CustomEvent("icarus:cue", { detail: { type: near < 0.25 ? "ignite" : "panel" } }));
    }, { passive: true });

    /* ---------- render, only while the hero is on screen ---------- */
    let visible = true, intro = 0, last = 0;
    const ease = (rate, dt) => 1 - Math.exp(-rate * dt);   // the same glide at any frame rate
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(hero);

    const render = () => {
      if (!visible) return;
      const t = now();
      const dt = Math.min(0.1, last ? t - last : 0.016);
      last = t;
      // fade in once the opening curtain lifts
      if (!document.querySelector(".loader") && !document.documentElement.classList.contains("is-curtain")) intro = Math.min(1, intro + dt * 0.55);
      else if (!document.querySelector(".loader")) intro = Math.min(0.6, intro + dt * 0.3);
      mouse.x += (mouse.tx - mouse.x) * ease(2.6, dt);
      mouse.y += (mouse.ty - mouse.y) * ease(2.6, dt);
      hover += (hoverTo - hover) * ease(1.8, dt);
      flare *= Math.exp(-dt * 2.2);
      trail.forEach((r, i) => trailFlat.set(r, i * 4));
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(U.uRes, canvas.width, canvas.height);
      gl.uniform1f(U.uTime, t);
      gl.uniform2f(U.uSun, SUN[0], SUN[1]);
      gl.uniform2f(U.uMouse, mouse.x, mouse.y);
      gl.uniform1f(U.uHover, hover);
      gl.uniform1f(U.uFlare, flare);
      gl.uniform1f(U.uIntro, intro);
      gl.uniform4fv(U.uTrail, trailFlat);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    if (window.gsap) gsap.ticker.add(render);
    else { const loop = () => { render(); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
    document.documentElement.classList.add("has-hero-sky");
    return true;
  }

  window.IcarusHeroSky = { init };
})();
