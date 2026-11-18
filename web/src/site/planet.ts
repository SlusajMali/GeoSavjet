// The planet scene behind the landing page and (dimmed, low) behind Ekološka svijest.
// NASA Blue Marble / Black Marble on a sphere, noise clouds, a halo, stars, a green radar ping on Montenegro and GEO orbiting the planet.
// "landing": the whole choreography is driven by one number, scroll progress 0 to 1 (options.progress).
// "backdrop": the first pose of the landing (the limb of the Earth low on the screen), slowly turning, no marker, no orbit, no satellite.
import * as THREE from "three";

export interface PlanetOptions {
  mode?: "landing" | "backdrop";
  /** scroll progress 0..1, read every frame. Landing: the choreography. Backdrop: a slow drift upwards. */
  progress?: () => number;
  /** the GEO element that rides the orbit (landing only); it gets class "show" while it is in view and not behind the planet */
  satellite?: HTMLElement | null;
  /** when set, the planet hands the orbit pose (page px, scale, visibility 0..1) to this callback each frame instead of writing the
   *  satellite's transform and opacity itself, so the page can blend GEO out of the orbit inside this same frame loop */
  onSatellite?: (pose: { px: number; py: number; k: number; vis: number }, dt: number) => void;
  /** 0..1, applied as canvas opacity over the black page (backdrop uses it to stay calm) */
  dim?: number;
  /** frame rate cap, 0 = every frame */
  fps?: number;
  /** pin the pose for screenshots: ?debug&at=0.5&orb=1.2&scan */
  debug?: { at: number | null; orb: number | null; scan: boolean };
}

export interface Planet {
  resize(): void;
  dispose(): void;
}

const R = 1.95, RO = 2.85, MNE = { lat: 42.7, lon: 19.3 };
const ALPHA = (-(MNE.lon + 90) * Math.PI) / 180, BETA = (MNE.lat * Math.PI) / 180;
const cl = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const sm = (x: number) => { x = cl(x); return x * x * (3 - 2 * x); };
type Stop = { p: number; v: number };
function sample(st: Stop[], p: number) {
  for (let i = 0; i < st.length - 1; i++) {
    if (p <= st[i + 1].p) return lerp(st[i].v, st[i + 1].v, sm((p - st[i].p) / (st[i + 1].p - st[i].p)));
  }
  return st[st.length - 1].v;
}
const SX: Stop[] = [{ p: 0, v: 0 }, { p: 0.24, v: -3.0 }, { p: 0.5, v: 2.3 }, { p: 0.77, v: 3.4 }, { p: 1, v: 3.4 }];
const SY: Stop[] = [{ p: 0, v: -5.3 }, { p: 0.24, v: 0.35 }, { p: 0.5, v: 0.1 }, { p: 0.77, v: 0.05 }, { p: 1, v: 0.05 }];
const SS: Stop[] = [{ p: 0, v: 2.15 }, { p: 0.24, v: 1.0 }, { p: 0.5, v: 1.0 }, { p: 0.77, v: 2.3 }, { p: 1, v: 2.3 }];

const SN = `vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x,289.0);}vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){const vec2 C=vec2(1.0/6.0,1.0/3.0);const vec4 D=vec4(0.0,0.5,1.0,2.0);vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.0-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);vec3 x1=x0-i1+1.0*C.xxx;vec3 x2=x0-i2+2.0*C.xxx;vec3 x3=x0-1.0+3.0*C.xxx;i=mod(i,289.0);
vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));float n_=1.0/7.0;vec3 ns=n_*D.wyz-D.xzx;vec4 j=p-49.0*floor(p*ns.z*ns.z);vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.0*x_);vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.0-abs(x)-abs(y);vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);vec4 s0=floor(b0)*2.0+1.0;vec4 s1=floor(b1)*2.0+1.0;vec4 sh=-step(h,vec4(0.0));vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;vec4 m=max(0.5-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);m=m*m;return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));}`;

const PLANET_VS = `varying vec2 vUv;varying vec3 vN;varying vec3 vV;void main(){vUv=uv;vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`;
// detail patch (Europe, Mediterranean, N Africa) cut from the full-resolution NASA maps by data-prep/scripts/30_planet_patch.py
const PATCH = { lon0: -12, lon1: 42, lat0: 28, lat1: 58 };
const PLANET_FS = `uniform sampler2D dayMap;uniform sampler2D nightMap;uniform sampler2D dayPatch;uniform sampler2D nightPatch;uniform float patchK;uniform vec4 patchBox;uniform vec3 sun;varying vec2 vUv;varying vec3 vN;varying vec3 vV;
  void main(){vec3 N=normalize(vN),V=normalize(vV);float ndl=dot(N,sun);
   vec3 day=texture2D(dayMap,vUv).rgb;vec3 night=texture2D(nightMap,vUv).rgb;
   vec2 pu=(vUv-patchBox.xy)/patchBox.zw;vec2 pc=clamp(pu,0.,1.);
   vec2 e=min(pu,1.-pu);float pm=smoothstep(0.,.06,min(e.x,e.y))*patchK;
   day=mix(day,texture2D(dayPatch,pc).rgb,pm);night=mix(night,texture2D(nightPatch,pc).rgb,pm);
   float dayAmt=smoothstep(-.05,.35,ndl);float nightF=smoothstep(.18,-.30,ndl);float lightsF=smoothstep(.30,-.35,ndl);
   float water=smoothstep(-.005,.03,day.b-max(day.r,day.g));
   vec3 ocean=mix(day,vec3(.03,.12,.30),water*.55);
   vec3 col=ocean*(.5+.75*max(ndl,0.));
   col=mix(col,col*.07,nightF);
   col+=night*vec3(1.7,1.35,.9)*lightsF*1.5;
   vec3 H=normalize(sun+V);float g=pow(max(dot(N,H),0.),260.);col+=g*water*dayAmt*.3*vec3(1.,.97,.88);
   float rim=pow(1.-max(dot(V,N),0.),2.6);col=mix(col,vec3(.46,.64,1.),rim*.6*(.35+.65*dayAmt));
   gl_FragColor=vec4(col,1.);}`;
const CLOUD_VS = `varying vec3 vP;varying vec3 vN;varying vec3 vV;void main(){vP=position;vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`;
const CLOUD_FS = `uniform float t;uniform vec3 sun;varying vec3 vP;varying vec3 vN;varying vec3 vV;${SN}
  void main(){vec3 p=normalize(vP)*2.2;float n=snoise(p+vec3(t*.05,0.,t*.03))*.6+snoise(p*2.3-vec3(0.,t*.04,0.))*.3+snoise(p*5.1)*.1;
   float a=smoothstep(.12,.62,n)*.62;float ndl=dot(normalize(vN),sun);float lit=.12+.88*smoothstep(-.25,.35,ndl);
   float edge=pow(1.-max(dot(normalize(vV),normalize(vN)),0.),3.);
   gl_FragColor=vec4(vec3(1.)*lit,a*(.35+.65*lit)*(1.-edge*.4));}`;
const HALO_FS = `uniform vec3 c;uniform float k;varying vec2 vUv;void main(){float d=length(vUv-.5)*2.;float a=pow(clamp(1.-d,0.,1.),2.4);gl_FragColor=vec4(c*a*k,a);}`;
const STAR_VS = `attribute float seed;attribute float bright;uniform float t;uniform vec2 res;varying float vT;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vT=bright*(.6+.4*sin(t*1.2+seed));gl_PointSize=max(1.6*res.y/900.*(90./max(-mv.z,1.)),1.);gl_Position=projectionMatrix*mv;}`;
const STAR_FS = `varying float vT;void main(){vec2 p=gl_PointCoord-.5;float l=length(p);if(l>.5)discard;gl_FragColor=vec4(vec3(.8,.88,1.),smoothstep(.5,0.,l)*vT);}`;
const MARK_VS = `uniform vec2 res;varying float vF;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vec3 vn=normalize(normalMatrix*normalize(position));vF=smoothstep(.15,.5,dot(vn,normalize(-mv.xyz)));gl_PointSize=max(56.*res.y/900.*(7./max(-mv.z,1.)),3.);gl_Position=projectionMatrix*mv;}`;
const MARK_FS = `uniform float t;varying float vF;void main(){if(vF<.001)discard;vec2 p=gl_PointCoord-.5;float dd=length(p)*2.;if(dd>1.)discard;float core=smoothstep(.22,0.,dd);float ph=fract(t*.5);float ring=smoothstep(.07,0.,abs(dd-ph))*(1.-ph);gl_FragColor=vec4(.36,.82,.55,clamp(core+ring,0.,1.)*vF);}`;

export function createPlanet(canvas: HTMLCanvasElement, options: PlanetOptions = {}): Planet {
  const mode = options.mode ?? "landing";
  const backdrop = mode === "backdrop";
  const dbg = options.debug ?? null;
  const manual = dbg && dbg.at !== null ? dbg.at : null;
  const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const satEl = backdrop ? null : options.satellite ?? null;
  const minDt = options.fps ? 1 / options.fps : 0;
  if (options.dim !== undefined) canvas.style.opacity = String(options.dim);

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !backdrop });
  } catch {
    return { resize() {}, dispose() {} }; // no WebGL: the page stays black, nothing else breaks
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, backdrop ? 1.25 : 2));
  renderer.setClearColor(0x03070f, 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 200);
  camera.position.set(0, 0, 8);

  const world = new THREE.Group(), yaw = new THREE.Group(), tilt = new THREE.Group(), spin = new THREE.Group();
  scene.add(world); world.add(yaw); yaw.add(tilt); tilt.add(spin);
  const loader = new THREE.TextureLoader();
  const maxA = renderer.capabilities.getMaxAnisotropy();
  const base = import.meta.env.BASE_URL;
  const tex = (u: string) => { const t = loader.load(base + u); t.anisotropy = maxA; t.colorSpace = THREE.NoColorSpace; return t; };
  const SUN = new THREE.Vector3(-0.9, 0.18, 0.4).normalize();
  const dummy = new THREE.Texture();
  const patchBox = new THREE.Vector4((PATCH.lon0 + 180) / 360, (PATCH.lat0 + 90) / 180, (PATCH.lon1 - PATCH.lon0) / 360, (PATCH.lat1 - PATCH.lat0) / 180);

  const planetMat = new THREE.ShaderMaterial({
    uniforms: { dayMap: { value: tex("tex/earth_day_s.jpg") }, nightMap: { value: tex("tex/earth_night_s.jpg") }, dayPatch: { value: dummy }, nightPatch: { value: dummy }, patchK: { value: 0 }, patchBox: { value: patchBox }, sun: { value: SUN } },
    vertexShader: PLANET_VS, fragmentShader: PLANET_FS,
  });
  const planet = new THREE.Mesh(new THREE.SphereGeometry(R, backdrop ? 96 : 128, backdrop ? 72 : 96), planetMat);
  spin.add(planet);

  // detail patch loads after first paint and fades in once both files are decoded (landing only: the backdrop never zooms in)
  let patchK = 0, patchGoal = 0;
  if (!backdrop) {
    const load = () => {
      let n = 0;
      const done = () => { if (++n === 2 && !dead) patchGoal = 1; };
      const p = (u: string, key: "dayPatch" | "nightPatch") => loader.load(base + u, (t) => { t.anisotropy = maxA; t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; planetMat.uniforms[key].value = t; done(); });
      p("tex/earth_day_eu.webp", "dayPatch"); p("tex/earth_night_eu.webp", "nightPatch");
    };
    const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(load, { timeout: 2500 }); else setTimeout(load, 800);
  }

  const cloudMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, sun: { value: SUN } }, vertexShader: CLOUD_VS, fragmentShader: CLOUD_FS });
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(R * 1.012, 96, 72), cloudMat);
  spin.add(clouds);

  const haloMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { c: { value: new THREE.Vector3(0.18, 0.42, 1) }, k: { value: 2.6 } },
    vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`, fragmentShader: HALO_FS,
  });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), haloMat);
  halo.scale.setScalar(R * 2.35);
  world.add(halo);

  const res = () => new THREE.Vector2(innerWidth, innerHeight);
  const starsMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, res: { value: res() } }, vertexShader: STAR_VS, fragmentShader: STAR_FS });
  {
    const n = 1400, pos = new Float32Array(n * 3), seed = new Float32Array(n), br = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * 6.2832, r = Math.sqrt(1 - u * u);
      pos.set([90 * r * Math.cos(a), 90 * u, 90 * r * Math.sin(a)], i * 3);
      seed[i] = Math.random() * 6.28; br[i] = 0.35 + Math.random() * 0.65;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
    g.setAttribute("bright", new THREE.BufferAttribute(br, 1));
    scene.add(new THREE.Points(g, starsMat));
  }

  // Montenegro marker (green radar ping)
  const ll = (B: number, L: number) => { B *= Math.PI / 180; L *= Math.PI / 180; return new THREE.Vector3(Math.cos(B) * Math.cos(L), Math.sin(B), -Math.cos(B) * Math.sin(L)); };
  const markMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, res: { value: res() } }, vertexShader: MARK_VS, fragmentShader: MARK_FS });
  const mk = new THREE.Points(new THREE.BufferGeometry().setFromPoints([ll(MNE.lat, MNE.lon).multiplyScalar(R * 1.012)]), markMat);
  spin.add(mk);
  mk.visible = !backdrop;

  // orbit ring
  const orbit = new THREE.Group();
  orbit.rotation.set(1.05, 0, 0.5);
  world.add(orbit);
  {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 256; i++) { const a = (i / 256) * 6.2832; pts.push(new THREE.Vector3(Math.cos(a) * RO, 0, Math.sin(a) * RO)); }
    orbit.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x8fb0ff, transparent: true, opacity: 0.28 })));
  }
  orbit.visible = !backdrop;

  // ---- per frame state ----
  let curP = 0, curX = 0, curY = 0, curS = 2.15, entry = 0, spinPh = 0, orbA = 1.2, tNow = 0;
  const ENTRY = RM || manual !== null || backdrop ? 0 : 1.9;
  let entryT = ENTRY ? 0 : ENTRY + 1;

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    markMat.uniforms.res.value.set(innerWidth, innerHeight);
    starsMat.uniforms.res.value.set(innerWidth, innerHeight);
  }
  resize();
  addEventListener("resize", resize);

  const cp = new THREE.Vector3(), sp = new THREE.Vector3(), c0 = new THREE.Vector3(), tmp = new THREE.Vector3();
  // the satellite's place on the page and whether the planet hides it
  function satAt(a: number) {
    tmp.set(Math.cos(a) * RO, 0, Math.sin(a) * RO);
    orbit.localToWorld(sp.copy(tmp));
    const Rw = R * curS, dd = sp.clone().sub(cp), f = cp.clone().sub(c0);
    const A = dd.dot(dd), B = 2 * f.dot(dd), C = f.dot(f) - Rw * Rw, disc = B * B - 4 * A * C;
    let hid = false;
    if (disc > 0) { const t1 = (-B - Math.sqrt(disc)) / (2 * A); hid = t1 > 0 && t1 < 1; }
    const v = sp.clone().project(camera), px = (v.x * 0.5 + 0.5) * innerWidth, py = (-v.y * 0.5 + 0.5) * innerHeight, k = cl(8 / cp.distanceTo(sp), 0.5, 1.6);
    let cr = 0, gap = 0;
    // going behind the planet: hide as soon as the wing nearest the limb is 26 px from the planet edge (the centre test alone hid it too late)
    const view = c0.clone().sub(cp), Dc = view.length();
    view.normalize();
    const depth = sp.clone().sub(c0).dot(view);
    tmp.set(Math.cos(a + 0.03) * RO, 0, Math.sin(a + 0.03) * RO);
    orbit.localToWorld(tmp);
    const away = tmp.sub(c0).dot(view) > depth;
    if (Dc > Rw) {
      const Rpx = ((innerHeight / 2) / Math.tan((camera.fov * Math.PI) / 360)) * Rw / Math.sqrt(Dc * Dc - Rw * Rw);
      const cv = c0.clone().project(camera), cx = (cv.x * 0.5 + 0.5) * innerWidth, cy = (-cv.y * 0.5 + 0.5) * innerHeight;
      const dx = px - cx, dy = py - cy, dist = Math.hypot(dx, dy) || 1;
      const hw = ((satEl?.offsetWidth || 150) * k) / 2, hh = ((satEl?.offsetHeight || 150) * k) / 2;
      const ext = (hw * Math.abs(dx)) / dist + (hh * Math.abs(dy)) / dist;
      cr = dist - Rpx; gap = dist - ext - Rpx;
      if (!hid && away && depth > 0 && gap < 26) hid = true;
    }
    return { px, py, k, hid, cr, gap };
  }

  const FADE_ARC = 0.36; // radians of orbit, about 1.1 s at the orbit speed
  let satVis = 0, scanned = false, raf = 0, last = performance.now(), acc = 0, dead = false;
  function frame(now: number) {
    if (dead) return;
    raf = requestAnimationFrame(frame);
    const rawDt = (now - last) / 1000;
    acc += rawDt; last = now;
    if (minDt && acc < minDt - 0.002) return;
    const dt = Math.min(0.05, acc); acc = 0;

    tNow = manual !== null ? 2.0 : tNow + dt;
    const target = manual !== null ? cl(manual) : cl(options.progress ? options.progress() : 0);
    curP = manual !== null ? target : curP + (target - curP) * Math.min(1, dt * 4.5);

    let tx: number, ty: number, ts: number, p = curP;
    if (backdrop) {
      // the Earth big, low and to the right of centre so its limb and glow show below the photo; scroll lifts it a little
      tx = 1.1; ty = -5.0 + 0.5 * p; ts = 2.5; p = 0;
    } else {
      const sx = cl(innerWidth / 1200, 0.5, 1);
      tx = sample(SX, p) * sx; ty = sample(SY, p); ts = sample(SS, p);
    }
    if (manual !== null) { curX = tx; curY = ty; curS = ts; }
    else { const k = Math.min(1, dt * 3.2); curX += (tx - curX) * k; curY += (ty - curY) * k; curS += (ts - curS) * k; }
    if (entryT <= ENTRY) { entryT += dt; const e = 1 - Math.pow(1 - cl(entryT / ENTRY), 3); entry = -6.5 * (1 - e); } else entry = 0;
    if (!RM) spinPh += dt * (backdrop ? 0.025 : 0.05);
    world.position.set(curX, curY + entry, 0);
    world.scale.setScalar(curS);
    const t3 = sm((p - 0.5) / 0.27);
    tilt.rotation.x = lerp(0.32, BETA, t3);
    tilt.rotation.z = 0.22 * (1 - t3);
    yaw.rotation.y = Math.atan2(camera.position.x - world.position.x, camera.position.z) * t3; // turn the target spot toward the camera, not just toward +z
    spin.rotation.y = ALPHA + (1 - sm(p * 1.25)) * (2.6 + spinPh);
    cloudMat.uniforms.t.value = tNow; markMat.uniforms.t.value = tNow; starsMat.uniforms.t.value = tNow;
    halo.quaternion.copy(camera.quaternion);
    clouds.rotation.y = tNow * 0.012;

    if (satEl) {
      // satellite on the orbit ring, projected to the page
      orbA = manual !== null ? dbg?.orb ?? 1.2 : orbA + (RM ? 0 : dt * 0.32);
      cp.copy(camera.position); c0.copy(world.position);
      const S = satAt(orbA);
      if (dbg?.scan && !scanned) {
        scanned = true;
        scene.updateMatrixWorld(true); camera.updateMatrixWorld(true);
        const out: string[] = []; let prev: ReturnType<typeof satAt> | null = null;
        for (let a = 0; a < 6.2832; a += 0.004) {
          const q = satAt(a);
          if (prev !== null && q.hid !== prev.hid) out.push(`${q.hid ? "HIDE" : "SHOW"} orb=${a.toFixed(3)} centerDistMinusR=${q.cr.toFixed(1)} wingGap=${q.gap.toFixed(1)} px=${q.px.toFixed(0)},${q.py.toFixed(0)}`);
          prev = q;
        }
        const pre = document.createElement("pre"); pre.id = "scan"; pre.textContent = out.join("|"); document.body.appendChild(pre);
      }
      if (!options.onSatellite) satEl.style.transform = `translate(${S.px.toFixed(1)}px,${S.py.toFixed(1)}px) translate(-50%,-50%) scale(${S.k.toFixed(3)})`;
      // smooth fade: the hide and show events are looked up along the orbit, so the satellite fades out over the last FADE_ARC radians before it hides
      // and fades in over the first FADE_ARC radians after it shows again (a short time ease on top, so nothing ever pops)
      let f = S.hid ? 0 : 1;
      if (!S.hid) {
        for (let d = 0.03; d <= FADE_ARC; d += 0.03) { if (satAt(orbA + d).hid) { f = Math.min(f, (d - 0.03) / FADE_ARC); break; } }
        for (let d = 0.03; d <= FADE_ARC; d += 0.03) { if (satAt(orbA - d).hid) { f = Math.min(f, (d - 0.03) / FADE_ARC); break; } }
      }
      const goal = entry <= -3 || !Number.isFinite(f) ? 0 : f * f * (3 - 2 * f);
      if (!Number.isFinite(satVis)) satVis = 0; // the very first frame can have stale matrices
      satVis += (goal - satVis) * Math.min(1, Math.max(0, dt * 14));
      if (options.onSatellite) options.onSatellite({ px: S.px, py: S.py, k: S.k, vis: satVis }, dt);
      else satEl.style.opacity = satVis < 0.004 ? "0" : satVis.toFixed(3);
    }
    if (patchK !== patchGoal) { patchK = Math.min(patchGoal, patchK + dt * 1.5); planetMat.uniforms.patchK.value = patchK; }
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);

  return {
    resize,
    dispose() {
      dead = true;
      cancelAnimationFrame(raf);
      removeEventListener("resize", resize);
      renderer.dispose();
    },
  };
}
