// The glass model house (or storey building) with live panels. Draws only when something changes.
import * as THREE from "three";
import { OrbitControls } from "./lib/addons/OrbitControls.js";
import { RoomEnvironment } from "./lib/addons/RoomEnvironment.js";

const MAX = 140, PW = 1.1, PL = 1.82; // panel about 2 m2
const FLOORS = 5, FLOOR_H = 3;
const rad = THREE.MathUtils.degToRad;

export function createModel(host) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  host.append(renderer.domElement);
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  const cam = new THREE.PerspectiveCamera(32, 1, 0.5, 300);
  cam.position.set(13, 13, 25);
  const ctl = new OrbitControls(cam, renderer.domElement);
  Object.assign(ctl, { enableZoom: false, enablePan: false, minPolarAngle: 0.5, maxPolarAngle: 1.45, rotateSpeed: 0.7, enableDamping: true });
  renderer.domElement.style.touchAction = "pan-y"; // a thumb can still scroll the page
  renderer.domElement.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") renderer.domElement.style.cursor = "grabbing"; });
  addEventListener("pointerup", () => (renderer.domElement.style.cursor = "grab"));
  renderer.domElement.style.cursor = "grab";

  const sunLight = new THREE.DirectionalLight(0xfff2cf, 2.2);
  sunLight.position.set(6, 22, 24);
  scene.add(sunLight);

  // ground: plain round plot, ring and the four sides in words
  const ground = new THREE.Group();
  scene.add(ground);
  const plot = new THREE.Mesh(new THREE.CircleGeometry(1, 72), new THREE.MeshBasicMaterial({ color: 0x35202f }));
  plot.rotation.x = -Math.PI / 2;
  plot.position.y = -0.02;
  ground.add(plot);
  const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 96 }, (_, i) => new THREE.Vector3(Math.cos((i / 96) * Math.PI * 2), 0, Math.sin((i / 96) * Math.PI * 2)))), new THREE.LineBasicMaterial({ color: 0xe8a6a2 }));
  ground.add(ring);
  const words = [["jug", 0, 1], ["sjever", 0, -1], ["istok", 1, 0], ["zapad", -1, 0]].map(([t, x, z]) => {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 80;
    const g = c.getContext("2d");
    const tex = new THREE.CanvasTexture(c);
    const write = () => { g.clearRect(0, 0, 256, 80); g.font = "700 54px Nunito, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#F4DAD5"; g.fillText(t, 128, 42); tex.needsUpdate = true; };
    write();
    document.fonts?.load("700 54px Nunito").then(() => { write(); ask(); }).catch(() => {});
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: z < 0, depthWrite: false, toneMapped: false, sizeAttenuation: false }));
    s.renderOrder = 5;
    s.userData = { x, z };
    scene.add(s);
    return s;
  });
  // the sun's path over the south side, east to west, with the midday sun on it
  const arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 49 }, (_, i) => { const a = (i / 48) * Math.PI; return new THREE.Vector3(Math.cos(a), Math.sin(a) * 0.8, Math.sin(a) * 0.6); })), new THREE.LineDashedMaterial({ color: 0xf8d84a, dashSize: 0.03, gapSize: 0.03, transparent: true, opacity: 0.75 }));
  arc.computeLineDistances();
  scene.add(arc);
  const sun = new THREE.Mesh(new THREE.SphereGeometry(0.62, 24, 16), new THREE.MeshBasicMaterial({ color: 0xf8d84a, toneMapped: false }));
  scene.add(sun);

  // the building
  const B = new THREE.Group();
  scene.add(B);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x9fdcf2, metalness: 0.1, roughness: 0.03, transparent: true, opacity: 0.16, envMapIntensity: 1.7, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
  const roofGlass = glass.clone();
  roofGlass.opacity = 0.24;
  const line = new THREE.LineBasicMaterial({ color: 0xd9f1fa, transparent: true, opacity: 0.85 });
  const faint = new THREE.LineBasicMaterial({ color: 0xd9f1fa, transparent: true, opacity: 0.34 });
  const slabMat = new THREE.MeshStandardMaterial({ color: 0x7fb4c8, roughness: 0.8, transparent: true, opacity: 0.22, depthWrite: false });
  const boxG = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const prism = new THREE.BufferGeometry(); // gable, ridge along x, unit size
  prism.setAttribute("position", new THREE.Float32BufferAttribute([
    -.5, 0, .5, .5, 0, .5, .5, 1, 0, -.5, 0, .5, .5, 1, 0, -.5, 1, 0, // south slope
    .5, 0, -.5, -.5, 0, -.5, -.5, 1, 0, .5, 0, -.5, -.5, 1, 0, .5, 1, 0, // north slope
    .5, 0, .5, .5, 0, -.5, .5, 1, 0, -.5, 0, -.5, -.5, 0, .5, -.5, 1, 0], 3));
  prism.computeVertexNormals();
  const mesh = (g, m, edge = line) => { const o = new THREE.Mesh(g, m); if (edge) o.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), edge)); B.add(o); return o; };
  const body = mesh(boxG, glass), roof = mesh(prism, roofGlass);
  const core = mesh(boxG, slabMat, faint);
  const slabs = Array.from({ length: FLOORS + 1 }, () => mesh(boxG, slabMat, faint));
  const openings = Array.from({ length: 64 }, () => { const o = mesh(boxG, glass, faint); o.visible = false; return o; });

  // panels: navy cells with light lines, so one panel stays countable
  const pc = document.createElement("canvas");
  pc.width = 96; pc.height = 160;
  const pg = pc.getContext("2d");
  pg.fillStyle = "#17457E"; pg.fillRect(0, 0, 96, 160);
  pg.strokeStyle = "#6FA3D6"; pg.lineWidth = 2;
  for (let i = 1; i < 4; i++) { pg.beginPath(); pg.moveTo(i * 24, 0); pg.lineTo(i * 24, 160); pg.stroke(); }
  for (let i = 1; i < 6; i++) { pg.beginPath(); pg.moveTo(0, i * 26.7); pg.lineTo(96, i * 26.7); pg.stroke(); }
  pg.strokeStyle = "#D6E8F6"; pg.lineWidth = 9; pg.strokeRect(0, 0, 96, 160);
  const ptex = new THREE.CanvasTexture(pc);
  ptex.colorSpace = THREE.SRGBColorSpace;
  ptex.anisotropy = 8;
  const face = new THREE.MeshStandardMaterial({ map: ptex, emissiveMap: ptex, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.35, metalness: 0.2 });
  const rim = new THREE.MeshStandardMaterial({ color: 0xc9dbe8, roughness: 0.5 });
  const panels = new THREE.InstancedMesh(new THREE.BoxGeometry(PW - 0.06, 0.09, PL - 0.06), [rim, rim, face, rim, rim, rim], MAX);
  panels.frustumCulled = false;
  B.add(panels);

  // target state and the state on screen (eased toward the target)
  const T = { kind: "house", panels: 14, tilt: 30, side: 0 };
  const S = { w: 10, tilt: 30, side: 0, flat: 0 };
  const born = new Float32Array(MAX);
  let raf = 0;

  const DEPTH = 5.9; // half depth of the house, three panel rows fit at any tilt
  const cols = () => (T.kind === "house" ? Math.max(7, Math.ceil(T.panels / 3)) : Math.max(13, Math.ceil(T.panels / 5)));
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), K = new THREE.Vector3(), E = new THREE.Euler();

  function place() {
    const house = T.kind === "house", W = S.w, t = rad(S.tilt);
    const depth = house ? DEPTH * 2 : 13, wall = house ? 3.2 : FLOORS * FLOOR_H;
    const ridge = Math.max(0.02, DEPTH * Math.tan(t));
    body.scale.set(W, wall, depth);
    roof.visible = house;
    roof.position.y = wall;
    roof.scale.set(W + 0.6, ridge, depth + 0.5);
    core.position.set(house ? -W * 0.18 : 0, 0.02, house ? -1.2 : 0);
    core.scale.set(house ? 0.12 : 4, house ? wall : wall, house ? depth * 0.62 : 4);
    slabs.forEach((s, i) => {
      s.visible = house ? i < 2 : true;
      const o = house ? 0 : 0.5;
      s.scale.set(W + o, 0.16, depth + o);
      s.position.y = i * (house ? wall : FLOOR_H) - 0.08;
    });
    let k = 0;
    const win = (x, y, w, h, z) => { const o = openings[k++]; if (!o) return; o.visible = true; o.position.set(x, y, z); o.scale.set(w, h, 0.1); };
    const n = Math.floor((W - 1.4) / 2.6);
    for (let f = 0; f < (house ? 1 : FLOORS); f++)
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 2.6, door = f === 0 && i === Math.floor(n / 2);
        win(x, f * FLOOR_H + (door ? 0.1 : 1), door ? 1.1 : 1.5, door ? 2.2 : 1.35, depth / 2 + 0.02);
      }
    for (; k < openings.length; k++) openings[k].visible = false;

    const per = cols(), rows = Math.ceil(T.panels / per);
    const slope = DEPTH / Math.cos(t);
    for (let i = 0; i < MAX; i++) {
      const row = Math.floor(i / per), inRow = i < Math.floor(T.panels / per) * per || T.panels % per === 0 ? per : T.panels % per;
      const x = ((i % per) - (inRow - 1) / 2) * PW;
      if (house) {
        const d = (slope - rows * PL) / 2 + (row + 0.5) * PL; // distance from the ridge down the slope
        P.set(x, wall + ridge - d * Math.sin(t) + 0.12 * Math.cos(t) + 0.05, d * Math.cos(t) + 0.12 * Math.sin(t));
      } else P.set(x, wall + 0.2 + (PL / 2) * Math.sin(t), -4.8 + row * 2.4);
      E.set(t, 0, 0);
      Q.setFromEuler(E);
      const b = born[i];
      K.setScalar(i < T.panels || b > 0.01 ? (b > 0.01 ? 0.86 + 0.14 * b : 0) : 0);
      M.compose(P, Q, K);
      panels.setMatrixAt(i, M);
    }
    panels.count = T.panels;
    panels.instanceMatrix.needsUpdate = true;
    B.rotation.y = -rad(S.side);

    const R = house ? Math.max(9.6, W * 0.55 + 3.6) : Math.max(12.5, W * 0.56 + 4);
    plot.scale.setScalar(R);
    ring.scale.setScalar(R);
    words.forEach((s) => { s.position.set(s.userData.x * (R + 2.3), 0.4, s.userData.z * (R + 2.3)); const u = 2 * Math.tan(rad(cam.fov / 2)) * 25 / Math.max(1, host.clientHeight); s.scale.set(u * 3.2, u, 1); });
    const ar = house ? 1.6 : 2.3;
    arc.scale.set(R, R * ar, R * 0.75);
    sun.position.set(0, R * 0.8 * ar, R * 0.45);
    ctl.target.lerp(P.set(0, house ? 4.6 : 9.2, 0), 0.25);
    const fov = Math.tan(rad(cam.fov / 2));
    const want = Math.max((R + 3.4) / (fov * cam.aspect), ((house ? 10.2 : 17) + (R - (house ? 9.6 : 12.5)) * 1.5) / fov);
    const v = cam.position.clone().sub(ctl.target);
    const dist = v.length() + (want - v.length()) * 0.22;
    cam.position.copy(ctl.target).add(v.setLength(dist));
    return Math.abs(want - dist) > 0.05 || ctl.target.distanceTo(P.set(0, house ? 4.6 : 9.2, 0)) > 0.02;
  }

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  function tick() {
    raf = 0;
    const k = calm.matches ? 1 : 0.2;
    let more = false;
    const wantW = cols() * PW + 1.2;
    const turn = ((T.side - S.side + 540) % 360) - 180;
    for (const [key, d] of [["w", wantW - S.w], ["tilt", T.tilt - S.tilt], ["side", turn]]) {
      S[key] += Math.abs(d) < 0.02 ? d : d * k;
      if (Math.abs(d) >= 0.02) more = true;
    }
    for (let i = 0; i < MAX; i++) {
      const to = i < T.panels ? 1 : 0, d = to - born[i];
      if (d) { born[i] = Math.abs(d) < 0.02 || calm.matches || to === 0 ? to : born[i] + d * 0.22; more = true; }
    }
    if (place()) { more = true; if (calm.matches) for (let i = 0; i < 60; i++) place(); }
    if (ctl.update()) more = true;
    renderer.render(scene, cam);
    if (more) ask();
  }
  const ask = () => { raf ||= requestAnimationFrame(tick); };
  ctl.addEventListener("change", ask);
  new ResizeObserver(() => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    ask();
  }).observe(host);
  document.fonts?.ready.then(ask);
  for (let i = 0; i < T.panels; i++) born[i] = 1;

  return {
    set(next) {
      if (next.kind && next.kind !== T.kind) next.kind === "house" ? cam.position.set(13, 13, 25) : cam.position.set(24, 38, 42);
      Object.assign(T, next); T.panels = Math.min(MAX, T.panels); ask();
    },
  };
}
