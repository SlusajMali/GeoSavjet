// Photoreal Earth for the spike. Every pixel of the planet comes from licensed imagery (see design/ASSETS.md):
// NASA Blue Marble Next Generation (day), NASA Black Marble 2016 (night), NASA Blue Marble 2002 clouds,
// a Copernicus Sentinel-2 mosaic over Montenegro, and Natural Earth vectors. The shader only lights it.
import * as THREE from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";

const DEG = Math.PI / 180;
export const TARGET = { lon: 19.3, lat: 42.8 };
export const SPIN0 = -1.15; // spin angle of the hero still and of the first live frame
const SPIN_SPEED = 0.03; // rad per second, about 3.5 minutes per turn
const FOV = 30;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const inOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const range = (p, a, b) => clamp01((p - a) / (b - a));

// Same mapping as three.js SphereGeometry: u = 0 at lon -180 on the -X axis, v = 1 at the north pole.
function ll2xyz(lon, lat, r) {
  const phi = (lon + 180) * DEG, th = (90 - lat) * DEG;
  return [-Math.cos(phi) * Math.sin(th) * r, Math.cos(th) * r, Math.sin(phi) * Math.sin(th) * r];
}

const globeVert = /* glsl */ `
  varying vec2 vUv; varying vec3 vN; varying vec3 vP;
  void main() {
    vUv = uv;
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vP = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

const globeFrag = /* glsl */ `
  uniform sampler2D dayMap, nightMap, cloudMap, waterMap, euMap, meMap;
  uniform vec4 euB, meB;           // lonW, latS, lonE, latN
  uniform vec3 sunDir;
  uniform float cloudU, cloudShadow, nightGain, meDetail, exposure;
  varying vec2 vUv; varying vec3 vN; varying vec3 vP;

  float feather(vec2 uv, float f) {
    vec2 e = min(uv, 1.0 - uv);
    return smoothstep(0.0, f, min(e.x, e.y));
  }
  void main() {
    vec3 N = normalize(vN);
    vec3 L = normalize(sunDir);
    vec3 V = normalize(cameraPosition - vP);
    float ndl = dot(N, L);
    vec2 ll = vec2(vUv.x * 360.0 - 180.0, vUv.y * 180.0 - 90.0);

    vec3 day = texture2D(dayMap, vUv).rgb;
    vec2 euUv = (ll - euB.xy) / (euB.zw - euB.xy);
    vec3 eu = texture2D(euMap, clamp(euUv, 0.0, 1.0)).rgb;
    day = mix(day, eu, feather(euUv, 0.05));
    vec2 meUv = (ll - meB.xy) / (meB.zw - meB.xy);
    vec3 me = texture2D(meMap, clamp(meUv, 0.0, 1.0)).rgb;
    day = mix(day, me, feather(meUv, 0.1) * meDetail);

    float water = texture2D(waterMap, vUv).r;
    day *= mix(1.0, 0.78, water);                       // the BMNG sea reads brighter than seen from orbit

    float lit = smoothstep(-0.08, 0.45, ndl);
    float shadow = texture2D(cloudMap, vec2(vUv.x + cloudU, vUv.y)).r;
    vec3 col = day * lit * (1.0 - cloudShadow * 0.35 * smoothstep(0.15, 0.8, shadow));

    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 70.0) * water * smoothstep(0.0, 0.3, ndl);
    col += vec3(1.0, 0.93, 0.82) * spec * 0.55;

    float dark = 1.0 - smoothstep(-0.18, 0.06, ndl);
    col += texture2D(nightMap, vUv).rgb * dark * nightGain;

    float fres = pow(1.0 - max(dot(N, V), 0.0), 2.6);    // limb haze of the real atmosphere, day side only
    col = mix(col, vec3(0.30, 0.52, 0.95) * lit, fres * 0.38 * smoothstep(-0.1, 0.4, ndl));

    gl_FragColor = vec4(col * exposure, 1.0);
    #include <colorspace_fragment>
  }`;

const cloudFrag = /* glsl */ `
  uniform sampler2D cloudMap; uniform vec3 sunDir; uniform float opacity, cloudU;
  varying vec2 vUv; varying vec3 vN; varying vec3 vP;
  void main() {
    vec3 N = normalize(vN);
    float ndl = dot(N, normalize(sunDir));
    float a = texture2D(cloudMap, vec2(vUv.x + cloudU, vUv.y)).r;
    a = smoothstep(0.12, 0.95, a);
    float lit = smoothstep(-0.12, 0.5, ndl);
    vec3 c = vec3(0.97, 0.98, 1.0) * (0.04 + 0.96 * lit);
    gl_FragColor = vec4(c, a * opacity * (0.25 + 0.75 * smoothstep(-0.2, 0.1, ndl)));
    #include <colorspace_fragment>
  }`;

const atmoFrag = /* glsl */ `
  uniform vec3 sunDir; uniform float strength;
  varying vec2 vUv; varying vec3 vN; varying vec3 vP;
  void main() {
    vec3 N = normalize(vN);
    vec3 V = normalize(cameraPosition - vP);
    // back faces of a 1.035 shell: N.V runs from 0 at the shell edge to -0.258 at the planet limb
    float rim = pow(clamp(-dot(N, V) / 0.258, 0.0, 1.0), 2.2) * 0.5;
    float sun = smoothstep(-0.3, 0.6, dot(N, normalize(sunDir)));
    gl_FragColor = vec4(vec3(0.33, 0.56, 1.0) * rim * sun * strength, 1.0);
    #include <colorspace_fragment>
  }`;

export async function createEarth(canvas, { onReady, base = "/" } = {}) {
  // opaque canvas on --night: no alpha compositing artefacts at the limb, and stills carry the page ground
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setClearColor(0x05090f, 1);
  let dprCap = 2;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.001, 100);
  camera.position.set(0, 0, 5);

  const tex = new THREE.TextureLoader();
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const load = (name, srgb = true) => tex.loadAsync(base + "textures/" + name).then((t) => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = aniso;
    return t;
  });
  const [dayMap, nightMap, cloudMap, waterMap, euMap, meMap, vectors] = await Promise.all([
    load("earth_day_4k.webp"), load("earth_night_4k.webp"), load("earth_clouds_4k.jpg", false),
    load("earth_water_2k.png", false), load("patch_eu.webp"), load("patch_me.webp"),
    fetch(base + "textures/vectors.json").then((r) => r.json()),
  ]);
  const meta = await fetch(base + "textures/textures-report.json").then((r) => r.json());
  for (const t of [euMap, meMap]) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
  for (const t of [dayMap, nightMap, cloudMap, waterMap]) { t.wrapS = THREE.RepeatWrapping; }

  const sun = new THREE.Vector3();
  const uniforms = {
    dayMap: { value: dayMap }, nightMap: { value: nightMap }, cloudMap: { value: cloudMap }, waterMap: { value: waterMap },
    euMap: { value: euMap }, meMap: { value: meMap },
    euB: { value: new THREE.Vector4(...meta.patch_eu_bounds) },
    meB: { value: new THREE.Vector4(...meta.patch_me_bounds) },
    sunDir: { value: sun }, cloudU: { value: 0 }, cloudShadow: { value: 1 }, nightGain: { value: 1.25 }, meDetail: { value: 1 }, exposure: { value: 1 },
  };

  // groups: tilt (z) -> lat (x) -> spin (y) -> globe
  const tilt = new THREE.Group(), latG = new THREE.Group(), spinG = new THREE.Group();
  scene.add(tilt); tilt.add(latG); latG.add(spinG);
  const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 192, 96),
    new THREE.ShaderMaterial({ uniforms, vertexShader: globeVert, fragmentShader: globeFrag }));
  spinG.add(globe);

  const cloudUniforms = { cloudMap: { value: cloudMap }, sunDir: { value: sun }, opacity: { value: 1 }, cloudU: uniforms.cloudU };
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(1.006, 160, 80), new THREE.ShaderMaterial({
    uniforms: cloudUniforms, vertexShader: globeVert, fragmentShader: cloudFrag, transparent: true, depthWrite: false,
  }));
  spinG.add(clouds);

  const atmoUniforms = { sunDir: { value: sun }, strength: { value: 1 } };
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(1.035, 96, 48), new THREE.ShaderMaterial({
    uniforms: atmoUniforms, vertexShader: globeVert, fragmentShader: atmoFrag, side: THREE.BackSide,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  tilt.add(atmo);

  // Natural Earth: Montenegro outline (--ink, 2 px, drawn on at the end) and faint land borders (--sky, 1 px)
  const outlineMats = [];
  let outlineLen = 0;
  for (const ring of vectors.montenegro) {
    const pts = []; for (const [lo, la] of ring) pts.push(...ll2xyz(lo, la, 1.0007));
    const g = new LineGeometry(); g.setPositions(pts);
    const m = new LineMaterial({ color: 0xe8eef3, linewidth: 2, transparent: true, dashed: true, dashScale: 1, depthWrite: false });
    const line = new Line2(g, m); line.computeLineDistances();
    const d = line.geometry.attributes.instanceDistanceEnd.array; const len = d[d.length - 1];
    outlineLen = Math.max(outlineLen, len); m.userData.len = len;
    outlineMats.push(m); spinG.add(line);
  }
  const seg = [];
  for (const l of vectors.borders) for (let i = 0; i < l.length - 1; i++) seg.push(...ll2xyz(l[i][0], l[i][1], 1.0006), ...ll2xyz(l[i + 1][0], l[i + 1][1], 1.0006));
  const bGeo = new LineSegmentsGeometry(); bGeo.setPositions(seg);
  const bMat = new LineMaterial({ color: 0x7dafe8, linewidth: 1, transparent: true, opacity: 0, depthWrite: false });
  const borders = new LineSegments2(bGeo, bMat); spinG.add(borders);

  // ---- state
  let w = 1, h = 1, progress = 0, spin = SPIN0, startSpin = SPIN0, delta = 0, scrolled = false;
  const targetSpin = Math.PI / 2 - (TARGET.lon + 180) * DEG;
  const heroSun = new THREE.Vector3(0.8, -0.62, -0.1).normalize(); // lit crescent lower right: the disc top under the text stays night
  const endSun = new THREE.Vector3(0.35, 0.55, 0.9).normalize();

  function layout() {
    const phone = w / h < 0.8;
    // hero: Earth about 70vh across (110vw on a phone), centre-low
    const diam = phone ? 1.1 * w : 0.7 * h;
    const rNdc = diam / h;
    const ang = Math.atan(rNdc * Math.tan((FOV / 2) * DEG));
    const d0 = 1 / Math.sin(ang);
    const centreY = phone ? 0.69 : 0.75; // desktop: headline over space, lede over the night side
    // end: Montenegro (about 190 km tall, 160 km wide, 1 unit = 6371 km) fills most of the screen
    const hFit = (190 / 6371) / 0.78 / (2 * Math.tan((FOV / 2) * DEG));
    const wFit = (165 / 6371) / (phone ? 0.92 : 0.62) / (2 * Math.tan((FOV / 2) * DEG) * (w / h));
    const h1 = Math.max(hFit, wFit);
    const endX = phone ? 0 : 0.17; // shift right on desktop so the text column sits over space and scrim
    const endY = phone ? 0.31 : 0.5; // phone: keep Montenegro above the text block
    return { d0, h1, centreY, endX, endY, phone };
  }
  let L = layout();

  function resize(nw = canvas.clientWidth, nh = canvas.clientHeight) {
    w = Math.max(1, nw); h = Math.max(1, nh);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    L = layout();
    for (const m of [...outlineMats, bMat]) m.resolution.set(w, h);
    apply();
  }

  function apply() {
    const p = progress;
    const er = inOutCubic(range(p, 0.02, 0.72));   // turn toward Montenegro
    const ez = smooth(range(p, 0.08, 0.97));        // descend
    const s = scrolled ? startSpin + delta * er : spin;
    spinG.rotation.y = s;
    latG.rotation.x = lerp(0.36, TARGET.lat * DEG, er);
    tilt.rotation.z = lerp(-0.32, 0, er);
    const dist = 1 + Math.exp(lerp(Math.log(L.d0 - 1), Math.log(L.h1), ez));
    camera.position.set(0, 0, dist);
    camera.near = Math.max(0.0004, (dist - 1) * 0.2); camera.far = dist + 2;
    const cy = lerp(L.centreY, L.endY, smooth(range(p, 0.05, 0.75)));
    const cx = lerp(0.5, 0.5 + L.endX, smooth(range(p, 0.45, 0.95)));
    camera.setViewOffset(w, h, -(cx - 0.5) * w, -(cy - 0.5) * h, w, h);
    camera.updateProjectionMatrix();
    sun.copy(heroSun).lerp(endSun, smooth(range(p, 0.1, 0.7))).normalize();
    cloudUniforms.opacity.value = 1 - smooth(range(p, 0.16, 0.44));
    uniforms.exposure.value = lerp(1, 1.16, smooth(range(p, 0.5, 0.95)));
    uniforms.cloudShadow.value = cloudUniforms.opacity.value;
    atmoUniforms.strength.value = 1 - smooth(range(p, 0.55, 0.9));
    bMat.opacity = 0.42 * smooth(range(p, 0.55, 0.78));
    const f = smooth(range(p, 0.86, 0.985));
    for (const m of outlineMats) {
      m.opacity = f > 0 ? 1 : 0;
      m.dashSize = Math.max(1e-6, m.userData.len * f * 1.001);
      m.gapSize = m.userData.len * 2;
    }
  }

  const stats = { frames: 0, renderMs: [], intervals: [], dprSteps: [] };
  let dirty = true;
  // weak GPU guard: if 45 rendered frames average over 24 ms, step the pixel ratio down (2 -> 1.5 -> 1)
  let win = [], lastRender = 0;
  function adapt(now) {
    const gap = now - lastRender; lastRender = now;
    if (gap > 100) { win = []; return; } // idle gaps (render on demand) are not frame cost
    win.push(gap);
    if (win.length < 45) return;
    const avg = win.reduce((a, b) => a + b, 0) / win.length; win = [];
    const pr = renderer.getPixelRatio();
    if (avg > 24 && pr > 1) { dprCap = Math.max(1, pr - 0.5); resize(w, h); stats.dprSteps.push([Math.round(avg), pr]); }
  }
  let last = performance.now(), raf = 0, running = false;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    stats.intervals.push(now - last); if (stats.intervals.length > 600) stats.intervals.shift();
    last = now;
    // render on demand: once the spin is frozen and the clouds have faded, frames only change with scroll
    const cloudsVisible = cloudUniforms.opacity.value > 0.001;
    if (!scrolled) spin += dt * SPIN_SPEED;
    if (cloudsVisible) uniforms.cloudU.value = (uniforms.cloudU.value + dt * 0.0009) % 1;
    if (scrolled && !cloudsVisible && !dirty) return;
    dirty = false;
    apply();
    adapt(now);
    const t0 = performance.now();
    renderer.render(scene, camera);
    stats.renderMs.push(performance.now() - t0); if (stats.renderMs.length > 600) stats.renderMs.shift();
    stats.frames++;
  }

  function setProgress(p) {
    p = clamp01(p);
    if (p > 0.0005 && !scrolled) {
      scrolled = true; startSpin = spin;
      let d = (targetSpin - startSpin) % (2 * Math.PI);
      if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
      delta = d;
    } else if (p <= 0.0005 && scrolled) {
      scrolled = false; spin = startSpin;
    }
    if (p !== progress) dirty = true;
    progress = p;
    if (!running) { apply(); renderer.render(scene, camera); }
  }

  resize();
  renderer.render(scene, camera);
  onReady?.();

  return {
    renderer, stats,
    start() { if (!running) { running = true; last = performance.now(); raf = requestAnimationFrame(frame); } },
    stop() { running = false; cancelAnimationFrame(raf); },
    resize, setProgress,
    // still for the fallbacks, rendered from this canvas
    still(p, type = "image/webp", q = 0.9) {
      const saved = { progress, spin, startSpin, delta, scrolled, cu: uniforms.cloudU.value };
      spin = SPIN0; scrolled = false; progress = 0; uniforms.cloudU.value = 0;
      setProgress(p); apply(); renderer.render(scene, camera);
      const url = canvas.toDataURL(type, q);
      ({ progress, spin, startSpin, delta, scrolled } = saved); uniforms.cloudU.value = saved.cu;
      return url;
    },
  };
}
