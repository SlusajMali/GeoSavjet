// "Ink in water" hero: a small WebGL2 fluid solver (stable-fluids method, after Pavel Dobryakov's MIT-licensed
// WebGL fluid simulation) tuned for the water palette: teal, light blue and cyan ink on midnight black,
// never warm, violet, magenta or rainbow. An invisible auto-cursor circles the centre forever,
// the real pointer (mouse or touch) stirs the water. Quality drops by itself on weak GPUs, the loop stops
// off screen and in hidden tabs, and with reduced motion only one still frame is drawn. A mouse also leaves a short trail of
// tiny sparkles (never on touch, never with reduced motion), drawn in the same loop.

export interface Fluid {
  destroy(): void;
  /** a soft burst of ink from a screen point (client pixels), used when the visitor selects something */
  pulse(clientX: number, clientY: number, strength?: number): void;
}

interface Quality {
  sim: number;
  dye: number;
}
const LEVELS: Quality[] = [
  { sim: 160, dye: 720 },
  { sim: 128, dye: 512 },
  { sim: 96, dye: 384 },
  { sim: 64, dye: 256 },
];

const BACK = [2 / 255, 7 / 255, 10 / 255];

const VERT = `#version 300 es
precision highp float;
in vec2 aPosition;
out vec2 vUv; out vec2 vL; out vec2 vR; out vec2 vT; out vec2 vB;
uniform vec2 texelSize;
void main(){
  vUv = aPosition * 0.5 + 0.5;
  vL = vUv - vec2(texelSize.x, 0.0); vR = vUv + vec2(texelSize.x, 0.0);
  vT = vUv + vec2(0.0, texelSize.y); vB = vUv - vec2(0.0, texelSize.y);
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vUv; in vec2 vL; in vec2 vR; in vec2 vT; in vec2 vB;
out vec4 outColor;
`;

const FRAG = {
  clear: `uniform sampler2D uTexture; uniform float value;
    void main(){ outColor = value * texture(uTexture, vUv); }`,
  splat: `uniform sampler2D uTarget; uniform float aspectRatio; uniform vec3 color; uniform vec2 point; uniform float radius;
    void main(){
      vec2 p = vUv - point; p.x *= aspectRatio;
      vec3 s = exp(-dot(p, p) / radius) * color;
      outColor = vec4(texture(uTarget, vUv).xyz + s, 1.0);
    }`,
  advect: `uniform sampler2D uVelocity; uniform sampler2D uSource; uniform vec2 texelSize; uniform float dt; uniform float dissipation;
    void main(){
      vec2 coord = vUv - dt * texture(uVelocity, vUv).xy * texelSize;
      outColor = dissipation * texture(uSource, coord);
    }`,
  divergence: `uniform sampler2D uVelocity;
    void main(){
      float L = texture(uVelocity, vL).x; float R = texture(uVelocity, vR).x;
      float T = texture(uVelocity, vT).y; float B = texture(uVelocity, vB).y;
      vec2 C = texture(uVelocity, vUv).xy;
      if (vL.x < 0.0) L = -C.x; if (vR.x > 1.0) R = -C.x;
      if (vT.y > 1.0) T = -C.y; if (vB.y < 0.0) B = -C.y;
      outColor = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
    }`,
  curl: `uniform sampler2D uVelocity;
    void main(){
      float L = texture(uVelocity, vL).y; float R = texture(uVelocity, vR).y;
      float T = texture(uVelocity, vT).x; float B = texture(uVelocity, vB).x;
      outColor = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);
    }`,
  vorticity: `uniform sampler2D uVelocity; uniform sampler2D uCurl; uniform float curl; uniform float dt;
    void main(){
      float L = texture(uCurl, vL).x; float R = texture(uCurl, vR).x;
      float T = texture(uCurl, vT).x; float B = texture(uCurl, vB).x; float C = texture(uCurl, vUv).x;
      vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
      force /= length(force) + 0.0001; force *= curl * C; force.y *= -1.0;
      vec2 v = texture(uVelocity, vUv).xy + force * dt;
      outColor = vec4(clamp(v, -1000.0, 1000.0), 0.0, 1.0);
    }`,
  pressure: `uniform sampler2D uPressure; uniform sampler2D uDivergence;
    void main(){
      float L = texture(uPressure, vL).x; float R = texture(uPressure, vR).x;
      float T = texture(uPressure, vT).x; float B = texture(uPressure, vB).x;
      float div = texture(uDivergence, vUv).x;
      outColor = vec4((L + R + B + T - div) * 0.25, 0.0, 0.0, 1.0);
    }`,
  gradient: `uniform sampler2D uPressure; uniform sampler2D uVelocity;
    void main(){
      float L = texture(uPressure, vL).x; float R = texture(uPressure, vR).x;
      float T = texture(uPressure, vT).x; float B = texture(uPressure, vB).x;
      vec2 v = texture(uVelocity, vUv).xy - vec2(R - L, T - B);
      outColor = vec4(v, 0.0, 1.0);
    }`,
  display: `uniform sampler2D uTexture; uniform vec2 texelSize; uniform vec3 back; uniform float shade;
    void main(){
      vec3 c = texture(uTexture, vUv).rgb;
      float dx = length(texture(uTexture, vR).rgb) - length(texture(uTexture, vL).rgb);
      float dy = length(texture(uTexture, vT).rgb) - length(texture(uTexture, vB).rgb);
      vec3 n = normalize(vec3(dx, dy, length(texelSize)));
      float diffuse = clamp(dot(n, vec3(0.0, 0.0, 1.0)) + 0.72, 0.72, 1.0);
      c = mix(c, c * diffuse, shade);
      // keep the hue when bright ink piles up: compress by the strongest channel, never towards white
      float mx = max(max(c.r, c.g), max(c.b, 0.0001));
      c *= (1.0 - exp(-mx * 1.1)) / mx;
      outColor = vec4(back + c * 0.4, 1.0);
    }`,
};

// Sparkles: a few tiny glints that trail a fine pointer over the water. One point per particle, drawn additively right after the
// fluid frame inside the same loop and canvas, so they cost one small draw call and sit under every panel and the map.
const SPARK_VERT = `#version 300 es
precision highp float;
in vec4 aSpark; // x, y in clip space, size in px, alpha
out float vA;
void main(){
  vA = aSpark.w;
  gl_PointSize = aSpark.z;
  gl_Position = vec4(aSpark.xy, 0.0, 1.0);
}`;
const SPARK_FRAG = `#version 300 es
precision mediump float;
in float vA;
out vec4 outColor;
void main(){
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float core = exp(-dot(p, p) * 9.0);
  // a faint four-point glint: thin cross through the core
  float cross = exp(-abs(p.x) * 14.0) * exp(-abs(p.y) * 2.6) + exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 2.6);
  float a = clamp(core + 0.45 * cross, 0.0, 1.0) * vA;
  // off-white core towards the palette cyan (#66C2FF) at the rim
  vec3 c = mix(vec3(0.4, 0.76, 1.0), vec3(0.99, 0.99, 1.0), core);
  outColor = vec4(c * a, a);
}`;
const SPARK_CAP = 22;
const SPARK_EVERY = 34; // ms between two new sparkles while the pointer moves

interface Prog {
  program: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null>;
}
interface Target {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  w: number;
  h: number;
  attach(unit: number): number;
}
interface Double {
  w: number;
  h: number;
  read: Target;
  write: Target;
  swap(): void;
}

function hsv(h: number, s: number, v: number): [number, number, number] {
  const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  switch (i % 6) {
    case 0: return [v, t, p];
    case 1: return [q, v, p];
    case 2: return [p, v, t];
    case 3: return [p, q, v];
    case 4: return [t, p, v];
    default: return [v, p, q];
  }
}

/** Ink in the water palette only: sky blue and its darker and lighter shades (hue 0.55 to 0.59), never warm, violet or rainbow. */
function ink(): [number, number, number] {
  const h = 0.55 + Math.random() * 0.04;
  return hsv(h, 0.66 + Math.random() * 0.2, 0.5 + Math.random() * 0.34);
}

export function startFluid(canvas: HTMLCanvasElement, hero: HTMLElement): Fluid | null {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const gl = canvas.getContext("webgl2", { alpha: false, depth: false, stencil: false, antialias: false, powerPreference: "default" });
  if (!gl) return null;
  if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return null;

  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT);
  const progs = {} as Record<keyof typeof FRAG, Prog>;
  try {
    for (const k of Object.keys(FRAG) as (keyof typeof FRAG)[]) {
      const p = gl.createProgram()!;
      gl.attachShader(p, vs);
      gl.attachShader(p, compile(gl.FRAGMENT_SHADER, HEAD + FRAG[k]));
      gl.bindAttribLocation(p, 0, "aPosition");
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
      const u: Prog["u"] = {};
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
      for (let i = 0; i < n; i++) {
        const name = gl.getActiveUniform(p, i)!.name;
        u[name] = gl.getUniformLocation(p, name);
      }
      progs[k] = { program: p, u };
    }
  } catch {
    return null;
  }

  // full-screen quad
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(0);
  gl.disable(gl.BLEND);

  const blit = (target: { fbo: WebGLFramebuffer; w: number; h: number } | null) => {
    if (target) {
      gl.viewport(0, 0, target.w, target.h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    } else {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  };
  const use = (p: Prog) => gl.useProgram(p.program);

  const makeTarget = (w: number, h: number, internal: number, format: number): Target => {
    gl.activeTexture(gl.TEXTURE0);
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, gl.HALF_FLOAT, null);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex, fbo, w, h, attach: (unit) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); return unit; } };
  };
  const makeDouble = (w: number, h: number, internal: number, format: number): Double => {
    const d: Double = {
      w, h, read: makeTarget(w, h, internal, format), write: makeTarget(w, h, internal, format),
      swap() { const t = d.read; d.read = d.write; d.write = t; },
    };
    return d;
  };
  const freeTarget = (t: Target) => { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); };

  const coarse = matchMedia("(pointer:coarse)").matches || innerWidth < 700;
  let level = coarse ? 2 : 1;
  let velocity: Double, dye: Double, pressure: Double, divergence: Target, curl: Target;
  let simW = 0, simH = 0, dyeW = 0, dyeH = 0;

  const res = (base: number, aspect: number) => {
    const a = aspect < 1 ? 1 / aspect : aspect;
    const max = Math.round(base * a), min = Math.round(base);
    return aspect > 1 ? { w: max, h: min } : { w: min, h: max };
  };

  const build = () => {
    if (velocity) [velocity.read, velocity.write, dye.read, dye.write, pressure.read, pressure.write, divergence, curl].forEach(freeTarget);
    const aspect = gl.drawingBufferWidth / gl.drawingBufferHeight;
    const s = res(LEVELS[level].sim, aspect), d = res(LEVELS[level].dye, aspect);
    simW = s.w; simH = s.h; dyeW = d.w; dyeH = d.h;
    velocity = makeDouble(simW, simH, gl.RG16F, gl.RG);
    dye = makeDouble(dyeW, dyeH, gl.RGBA16F, gl.RGBA);
    pressure = makeDouble(simW, simH, gl.R16F, gl.RED);
    divergence = makeTarget(simW, simH, gl.R16F, gl.RED);
    curl = makeTarget(simW, simH, gl.R16F, gl.RED);
  };

  const size = () => {
    const dpr = Math.min(devicePixelRatio || 1, 1);
    const w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      return true;
    }
    return false;
  };

  const CURL = 42, SPLAT_R = 0.0022, VEL_DISS = 0.99, DYE_DISS = 0.987, P_DISS = 0.8, P_ITER = 18;

  const splat = (x: number, y: number, dx: number, dy: number, c: [number, number, number]) => {
    use(progs.splat);
    gl.uniform1i(progs.splat.u.uTarget, velocity.read.attach(0));
    gl.uniform1f(progs.splat.u.aspectRatio, canvas.width / canvas.height);
    gl.uniform2f(progs.splat.u.point, x, y);
    gl.uniform3f(progs.splat.u.color, dx, dy, 0);
    gl.uniform1f(progs.splat.u.radius, canvas.width / canvas.height > 1 ? SPLAT_R * (canvas.width / canvas.height) : SPLAT_R);
    blit(velocity.write); velocity.swap();
    gl.uniform1i(progs.splat.u.uTarget, dye.read.attach(0));
    gl.uniform3f(progs.splat.u.color, c[0], c[1], c[2]);
    blit(dye.write); dye.swap();
  };

  const burst = (n: number) => {
    for (let i = 0; i < n; i++) {
      const c = ink();
      const k = 5.5;
      splat(Math.random(), Math.random(), 900 * (Math.random() - 0.5), 900 * (Math.random() - 0.5), [c[0] * k, c[1] * k, c[2] * k]);
    }
  };

  const step = (dt: number) => {
    gl.disable(gl.BLEND);
    const ts = (p: Prog, w: number, h: number) => gl.uniform2f(p.u.texelSize, 1 / w, 1 / h);
    use(progs.curl); ts(progs.curl, simW, simH);
    gl.uniform1i(progs.curl.u.uVelocity, velocity.read.attach(0)); blit(curl);
    use(progs.vorticity); ts(progs.vorticity, simW, simH);
    gl.uniform1i(progs.vorticity.u.uVelocity, velocity.read.attach(0));
    gl.uniform1i(progs.vorticity.u.uCurl, curl.attach(1));
    gl.uniform1f(progs.vorticity.u.curl, CURL); gl.uniform1f(progs.vorticity.u.dt, dt);
    blit(velocity.write); velocity.swap();
    use(progs.divergence); ts(progs.divergence, simW, simH);
    gl.uniform1i(progs.divergence.u.uVelocity, velocity.read.attach(0)); blit(divergence);
    use(progs.clear);
    gl.uniform1i(progs.clear.u.uTexture, pressure.read.attach(0)); gl.uniform1f(progs.clear.u.value, P_DISS);
    blit(pressure.write); pressure.swap();
    use(progs.pressure); ts(progs.pressure, simW, simH);
    gl.uniform1i(progs.pressure.u.uDivergence, divergence.attach(0));
    for (let i = 0; i < (level >= 2 ? 12 : P_ITER); i++) {
      gl.uniform1i(progs.pressure.u.uPressure, pressure.read.attach(1));
      blit(pressure.write); pressure.swap();
    }
    use(progs.gradient); ts(progs.gradient, simW, simH);
    gl.uniform1i(progs.gradient.u.uPressure, pressure.read.attach(0));
    gl.uniform1i(progs.gradient.u.uVelocity, velocity.read.attach(1));
    blit(velocity.write); velocity.swap();
    use(progs.advect);
    ts(progs.advect, simW, simH);
    gl.uniform1i(progs.advect.u.uVelocity, velocity.read.attach(0));
    gl.uniform1i(progs.advect.u.uSource, velocity.read.attach(0));
    gl.uniform1f(progs.advect.u.dt, dt * 60 * 0.016);
    gl.uniform1f(progs.advect.u.dissipation, Math.pow(VEL_DISS, dt * 60));
    blit(velocity.write); velocity.swap();
    ts(progs.advect, dyeW, dyeH);
    gl.uniform1i(progs.advect.u.uVelocity, velocity.read.attach(0));
    gl.uniform1i(progs.advect.u.uSource, dye.read.attach(1));
    gl.uniform1f(progs.advect.u.dissipation, Math.pow(DYE_DISS, dt * 60));
    blit(dye.write); dye.swap();
  };

  const render = () => {
    use(progs.display);
    gl.uniform2f(progs.display.u.texelSize, 1 / dyeW, 1 / dyeH);
    gl.uniform3f(progs.display.u.back, BACK[0], BACK[1], BACK[2]);
    gl.uniform1f(progs.display.u.shade, coarse ? 0.6 : 1);
    gl.uniform1i(progs.display.u.uTexture, dye.read.attach(0));
    blit(null);
  };

  // ---- auto cursor (never stops) and real pointer
  // two invisible cursors circle the screen in opposite directions, so the ink keeps weaving
  const cursors = [
    { a: Math.random() * 6.28, speed: 0.026, fx: 1, fy: 0.93, rx: 0.4, ry: 0.36, prev: null as [number, number] | null, col: ink(), colAt: 0, k: 2.4 },
    { a: Math.random() * 6.28, speed: -0.019, fx: 1.13, fy: 0.87, rx: 0.3, ry: 0.28, prev: null as [number, number] | null, col: ink(), colAt: 0, k: 1.8 },
  ];
  const auto = (dt: number, now: number) => {
    for (const c of cursors) {
      c.a += c.speed * dt * 60;
      const breath = 0.72 + 0.28 * Math.sin(c.a * 0.37);
      const x = 0.5 + Math.cos(c.a * c.fx) * c.rx * breath, y = 0.5 + Math.sin(c.a * c.fy) * c.ry * breath;
      if (!c.prev) { c.prev = [x, y]; continue; }
      if (now - c.colAt > 140) { c.col = ink(); c.colAt = now; }
      splat(x, y, (x - c.prev[0]) * 6200, (y - c.prev[1]) * 6200, [c.col[0] * c.k, c.col[1] * c.k, c.col[2] * c.k]);
      c.prev = [x, y];
    }
  };

  // ---- sparkles (fine pointers only; the reduced-motion branch below never draws them)
  const sparkOn = !reduced && matchMedia("(hover: hover) and (pointer: fine)").matches;
  type Spark = { x: number; y: number; vx: number; vy: number; born: number; life: number; size: number };
  const sparks: Spark[] = [];
  let sparkProg: WebGLProgram | null = null, sparkVao: WebGLVertexArrayObject | null = null, sparkBuf: WebGLBuffer | null = null;
  const sparkData = new Float32Array(SPARK_CAP * 4);
  let lastSpark = 0;
  if (sparkOn) {
    try {
      const p = gl.createProgram()!;
      gl.attachShader(p, compile(gl.VERTEX_SHADER, SPARK_VERT));
      gl.attachShader(p, compile(gl.FRAGMENT_SHADER, SPARK_FRAG));
      gl.bindAttribLocation(p, 0, "aSpark");
      gl.linkProgram(p);
      if (gl.getProgramParameter(p, gl.LINK_STATUS)) {
        // its own vertex array, so the quad setup of the fluid passes stays untouched
        sparkVao = gl.createVertexArray();
        gl.bindVertexArray(sparkVao);
        sparkBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuf);
        gl.bufferData(gl.ARRAY_BUFFER, sparkData.byteLength, gl.DYNAMIC_DRAW);
        gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
        gl.enableVertexAttribArray(0);
        gl.bindVertexArray(null);
        sparkProg = p;
      }
    } catch {
      sparkProg = null;
    }
  }
  const spawn = (x: number, y: number, now: number) => {
    if (!sparkProg || now - lastSpark < SPARK_EVERY) return;
    lastSpark = now;
    if (sparks.length >= SPARK_CAP) sparks.shift();
    const a = Math.random() * 6.2832, r = Math.random() * 0.012;
    sparks.push({
      x: x + Math.cos(a) * r, y: y + Math.sin(a) * r,
      // a slow drift, slightly upwards, like glints rising off the surface
      vx: (Math.random() - 0.5) * 0.02, vy: 0.012 + Math.random() * 0.02,
      born: now, life: 520 + Math.random() * 380, size: 5 + Math.random() * 5,
    });
  };
  const drawSparks = (now: number, dt: number) => {
    if (!sparkProg || !sparks.length) return;
    while (sparks.length && now - sparks[0].born > sparks[0].life) sparks.shift();
    let n = 0;
    const scale = canvas.width / Math.max(1, canvas.clientWidth);
    for (const s of sparks) {
      const t = (now - s.born) / s.life;
      if (t >= 1 || t < 0) continue;
      s.x += s.vx * dt; s.y += s.vy * dt;
      // quick rise, long fade, and a soft twinkle
      const env = Math.min(1, t * 8) * (1 - t) * (1 - t);
      const tw = 0.75 + 0.25 * Math.sin(now * 0.03 + s.born);
      sparkData[n * 4] = s.x * 2 - 1;
      sparkData[n * 4 + 1] = s.y * 2 - 1;
      sparkData[n * 4 + 2] = s.size * scale * (0.7 + 0.3 * (1 - t));
      sparkData[n * 4 + 3] = env * tw * 0.85;
      n++;
    }
    if (!n) return;
    gl.useProgram(sparkProg);
    gl.bindVertexArray(sparkVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, sparkData, 0, n * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.POINTS, 0, n);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  };

  const ptr = { x: 0, y: 0, moved: false, dx: 0, dy: 0, c: ink(), t: 0 };
  let visible = true;
  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right || !visible) return;
    const x = (e.clientX - r.left) / r.width, y = 1 - (e.clientY - r.top) / r.height;
    if (ptr.t) { ptr.dx += (x - ptr.x) * 6000; ptr.dy += (y - ptr.y) * 6000; ptr.moved = true; }
    ptr.x = x; ptr.y = y; ptr.t = e.timeStamp;
    if (e.pointerType === "mouse" || e.pointerType === "pen") spawn(x, y, performance.now());
  };
  const onLeave = () => { ptr.t = 0; };
  addEventListener("pointermove", onMove, { passive: true });
  document.addEventListener("pointerleave", onLeave);

  // ---- loop
  let raf = 0, last = 0, destroyed = false, frames = 0, acc = 0, lastColor = 0;
  const frame = (now: number) => {
    raf = 0;
    if (destroyed) return;
    const raw = last ? now - last : 16;
    const dt = Math.min(0.033, raw / 1000);
    last = now;
    if (size()) build();
    auto(dt, now);
    if (ptr.moved) {
      if (now - lastColor > 90) { ptr.c = ink(); lastColor = now; }
      const k = 2.6;
      splat(ptr.x, ptr.y, ptr.dx, ptr.dy, [ptr.c[0] * k, ptr.c[1] * k, ptr.c[2] * k]);
      ptr.dx = ptr.dy = 0; ptr.moved = false;
    }
    step(dt);
    render();
    drawSparks(now, dt);
    // weak GPU: step the resolution down after a slow stretch
    acc += raw;
    frames++;
    if (frames === 50) {
      if (acc / frames > 27 && level < LEVELS.length - 1) { level++; build(); }
      frames = 0; acc = 0;
    }
    if (visible && !document.hidden) raf = requestAnimationFrame(frame);
    else last = 0;
  };
  const run = () => { if (!raf && !destroyed && !reduced) raf = requestAnimationFrame(frame); };

  size();
  build();
  burst(30);
  if (reduced) {
    // one still frame: let the burst settle under the orbit, in small chunks so the page never freezes, then stop
    level = Math.max(level, 2);
    build();
    burst(30);
    let n = 0, timer = 0;
    const settle = () => {
      for (let i = 0; i < 4 && n < 80; i++, n++) { auto(0.016, n * 16); step(0.016); }
      render();
      if (n < 80 && !destroyed) timer = window.setTimeout(settle, 0);
    };
    settle();
    const redraw = () => { if (size()) { build(); burst(30); n = 0; settle(); } else render(); };
    addEventListener("resize", redraw);
    return { destroy() { destroyed = true; clearTimeout(timer); removeEventListener("resize", redraw); }, pulse() { /* still frame only */ } };
  }

  const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) run(); }, { threshold: 0 });
  io.observe(hero);
  const onVis = () => { if (!document.hidden) run(); };
  document.addEventListener("visibilitychange", onVis);
  run();

  return {
    pulse(cx: number, cy: number, strength = 1) {
      if (!visible || document.hidden || destroyed) return;
      const r = canvas.getBoundingClientRect();
      const x = (cx - r.left) / r.width, y = 1 - (cy - r.top) / r.height;
      if (x < 0 || x > 1 || y < 0 || y > 1) return;
      const c = ink();
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * 6.2832 + Math.random() * 0.4;
        splat(x, y, Math.cos(a) * 520 * strength, Math.sin(a) * 520 * strength, [c[0] * 4.2, c[1] * 4.2, c[2] * 4.2]);
      }
      run();
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVis);
    },
  };
}
