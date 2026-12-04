// Drawn example scene in place of the real map: land is dimmed, three settlements stay lit, buildings stand in 3D coloured by yearly yield.
import * as THREE from "three";

/** Same ramp as web/src/site/solarni/ramp.ts: lightness rises with the value, so the order survives colour blindness. */
export const RAMP = [[23, 63, 115], [29, 110, 148], [31, 143, 138], [95, 180, 110], [189, 208, 79], [248, 216, 74]];
export const DOMAIN = [4000, 24000];
export function rampAt(v) {
  const x = Math.max(0, Math.min(1, (v - DOMAIN[0]) / (DOMAIN[1] - DOMAIN[0]))) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(x));
  return RAMP[i].map((c, k) => Math.round(c + (RAMP[i + 1][k] - c) * (x - i)));
}
const rng = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export function createMap(host, labels, onPick, onHover) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  host.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05090d);
  scene.fog = new THREE.Fog(0x05090d, 70, 150);
  const cam = new THREE.PerspectiveCamera(34, 1, 1, 400);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x44505c, 2));
  const l = new THREE.DirectionalLight(0xffffff, 1.7);
  l.position.set(-30, 50, 40);
  scene.add(l);
  const root = new THREE.Group();
  scene.add(root);

  const boxG = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const roofG = new THREE.BufferGeometry();
  roofG.setAttribute("position", new THREE.Float32BufferAttribute([-.5, 0, .5, .5, 0, .5, .5, 1, 0, -.5, 0, .5, .5, 1, 0, -.5, 1, 0, .5, 0, -.5, -.5, 0, -.5, -.5, 1, 0, .5, 0, -.5, -.5, 1, 0, .5, 1, 0, .5, 0, .5, .5, 0, -.5, .5, 1, 0, -.5, 0, -.5, -.5, 0, .5, -.5, 1, 0], 3));
  roofG.computeVertexNormals();
  const lam = () => new THREE.MeshLambertMaterial({ color: 0xffffff });
  let bodies, roofs, list = [], sel = -1, centers = [];

  function build(seed, yieldPerKwp) {
    root.clear();
    const r = rng(seed);
    list = [];
    // dim land: low relief, a river and forest, never competing with the settlements
    const g = new THREE.PlaneGeometry(220, 220, 70, 70).rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), far = Math.max(0, Math.hypot(x * 0.9, z) - 34);
      pos.setY(i, far * (0.1 + 0.12 * (Math.sin(x * 0.16 + seed) + Math.cos(z * 0.13 + x * 0.06))));
    }
    g.computeVertexNormals();
    root.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0x0c151a, flatShading: true })));
    const riverPts = Array.from({ length: 9 }, (_, i) => new THREE.Vector3(-26 + Math.sin(i * 0.9 + seed) * 4 + i * 1.6, 0.06, -62 + i * 16));
    const curve = new THREE.CatmullRomCurve3(riverPts), strip = [], N = 80;
    for (let i = 0; i < N; i++) {
      const a = curve.getPoint(i / N), b = curve.getPoint((i + 1) / N), w = 1.5;
      strip.push(a.x - w, .06, a.z, a.x + w, .06, a.z, b.x + w, .06, b.z, a.x - w, .06, a.z, b.x + w, .06, b.z, b.x - w, .06, b.z);
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.Float32BufferAttribute(strip, 3));
    root.add(new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0x0d2531, side: THREE.DoubleSide })));
    centers = [[-4, 10, 13], [17, -14, 10], [-12, -24, 8.5]].map(([x, z, R]) => ({ x: x + (r() - 0.5) * 3, z: z + (r() - 0.5) * 3, R }));
    const inLit = (x, z, m = 1) => centers.some((c) => Math.hypot(x - c.x, z - c.z) < c.R * m);
    const trees = new THREE.InstancedMesh(new THREE.ConeGeometry(0.7, 2, 5).translate(0, 1, 0), new THREE.MeshLambertMaterial({ color: 0x122219 }), 420);
    const M = new THREE.Matrix4();
    for (let i = 0; i < 420; i++) {
      let x, z;
      do { x = (r() - 0.5) * 84; z = (r() - 0.6) * 80; } while (inLit(x, z, 1.25) || Math.abs(x + 24 - (z + 62) * 0.1) < 5 || Math.sin(x * 0.2) + Math.cos(z * 0.17) < -0.1);
      const far = Math.max(0, Math.hypot(x * 0.9, z) - 34), y = far * (0.1 + 0.12 * (Math.sin(x * 0.16 + seed) + Math.cos(z * 0.13 + x * 0.06)));
      M.makeScale(0.7 + r() * 0.6, 0.7 + r() * 0.8, 0.7 + r() * 0.6).setPosition(x, y, z);
      trees.setMatrixAt(i, M);
    }
    root.add(trees);
    // lit settlements
    centers.forEach((c, ci) => {
      const sh = new THREE.Shape(), n = 22;
      for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, R = c.R * (1 + 0.13 * Math.sin(a * 3 + ci) + 0.08 * Math.cos(a * 5 + seed)); sh[i ? "lineTo" : "moveTo"](Math.cos(a) * R, Math.sin(a) * R); }
      const m = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4d4149 }));
      m.position.set(c.x, 0.1, c.z);
      root.add(m);
      const ang = r() * 0.7 - 0.35, roads = [];
      const road = (x0, z0, x1, z1) => { const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz), px = (-dz / L) * 0.32, pz = (dx / L) * 0.32; roads.push(x0 + px, 0, z0 + pz, x1 + px, 0, z1 + pz, x1 - px, 0, z1 - pz, x0 + px, 0, z0 + pz, x1 - px, 0, z1 - pz, x0 - px, 0, z0 - pz); };
      const cs = Math.cos(ang), sn = Math.sin(ang), at = (u, v) => [c.x + u * cs - v * sn, c.z + u * sn + v * cs];
      for (let k = -1; k <= 1; k++) { const h = Math.sqrt(c.R ** 2 - (k * c.R * 0.52) ** 2) * 0.96; road(...at(-h, k * c.R * 0.52), ...at(h, k * c.R * 0.52)); }
      road(...at(0, -c.R * 0.95), ...at(0, c.R * 0.95));
      const qg = new THREE.BufferGeometry();
      qg.setAttribute("position", new THREE.Float32BufferAttribute(roads, 3));
      const q = new THREE.Mesh(qg, new THREE.MeshBasicMaterial({ color: 0x8f7f86, side: THREE.DoubleSide }));
      q.position.y = 0.16;
      root.add(q);
      for (let k = -1; k <= 1; k++) for (const s of [-1, 1]) {
        const v = k * c.R * 0.52 + s * c.R * 0.17;
        for (let u = -c.R; u < c.R; u += 2.35) {
          if (Math.hypot(u, v) > c.R * 0.86 || Math.abs(u) < 1.3 || r() < 0.12) continue;
          const apt = ci === 0 && r() < 0.13;
          const [x, z] = at(u + (r() - 0.5) * 0.4, v + (r() - 0.5) * 0.4);
          const turn = -ang + (r() < 0.25 ? Math.PI / 2 : 0), m2 = apt ? 70 + r() * 40 : 18 + r() * 36; // usable roof
          const side = ((Math.round((-turn * 180) / Math.PI / 45) * 45 + 540) % 360) - 180;
          const loss = [1, 0.95, 0.83][Math.min(2, Math.round(Math.abs(side) / 45))] ?? 0.7;
          list.push({ x, z, turn, apt, m2, side, ci, w: apt ? 2 : 1.15 + (m2 - 18) / 60, d: apt ? 1.5 : 1.25, h: apt ? 2.6 + r() * 1.6 : 0.75 + r() * 0.35, kwh: Math.round(((m2 / 2) * 0.43 * yieldPerKwp * loss) / 100) * 100 });
        }
      }
    });
    bodies = new THREE.InstancedMesh(boxG, lam(), list.length);
    roofs = new THREE.InstancedMesh(roofG, lam(), list.length);
    const o = new THREE.Object3D(), col = new THREE.Color();
    list.forEach((b, i) => {
      o.position.set(b.x, 0.14, b.z); o.rotation.y = b.turn; o.scale.set(b.w, b.h, b.d); o.updateMatrix();
      bodies.setMatrixAt(i, o.matrix);
      o.position.y = 0.14 + b.h; o.scale.set(b.w * 1.12, b.apt ? 0.12 : 0.62, b.d * 1.15); o.updateMatrix();
      roofs.setMatrixAt(i, o.matrix);
    });
    root.add(bodies, roofs);
    paint();
    sel = -1;
    frame();
  }
  const col = new THREE.Color();
  function paint() {
    list.forEach((b, i) => {
      col.setRGB(...rampAt(b.kwh).map((v) => v / 255), THREE.SRGBColorSpace);
      roofs.setColorAt(i, col);
      col.multiplyScalar(0.62);
      bodies.setColorAt(i, col);
    });
    if (sel >= 0) { col.set(0xfc734d); bodies.setColorAt(sel, col); }
    roofs.instanceColor.needsUpdate = bodies.instanceColor.needsUpdate = true;
  }
  // selected house: an orange frame on the ground around it, the roof keeps its data colour
  const mark = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => new THREE.Vector3(x, 0, z))), new THREE.LineBasicMaterial({ color: 0xfc734d }));
  const pin = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.2, 4).rotateX(Math.PI).translate(0, 0.6, 0), new THREE.MeshBasicMaterial({ color: 0xfc734d }));
  scene.add(mark, pin);

  const v = new THREE.Vector3();
  function frame() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    cam.aspect = w / h;
    const back = Math.max(1, 1.16 / cam.aspect), tall = cam.aspect < 1; // phones: the legend lies over the lower edge
    cam.position.set(2, 46 * back, 58 * back);
    scene.fog.near = 70 * back;
    scene.fog.far = 150 * back;
    cam.lookAt(2, 0, tall ? 4 : -3.5);
    cam.updateProjectionMatrix();
    draw();
  }
  function draw() {
    const s = list[sel];
    mark.visible = pin.visible = !!s;
    if (s) { mark.position.set(s.x, 0.3, s.z); mark.rotation.y = s.turn; mark.scale.set(s.w * 0.9, 1, s.d * 0.95); pin.position.set(s.x, s.h + 1.1, s.z); }
    renderer.render(scene, cam);
    centers.forEach((c, i) => { v.set(c.x, 0, c.z - c.R * 1.02).project(cam); labels[i].style.transform = `translate(-50%,-100%) translate(${((v.x + 1) / 2) * host.clientWidth}px,${((1 - v.y) / 2) * host.clientHeight}px)`; });
  }
  const ray = new THREE.Raycaster(), m = new THREE.Vector2();
  const hit = (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    m.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    ray.setFromCamera(m, cam);
    return ray.intersectObjects([roofs, bodies])[0]?.instanceId ?? -1;
  };
  const pick = (i) => { if (i < 0) return; sel = i; paint(); draw(); onPick(list[i]); };
  renderer.domElement.addEventListener("click", (e) => { onHover(null); pick(hit(e)); });
  renderer.domElement.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const i = hit(e), r = host.getBoundingClientRect();
    renderer.domElement.style.cursor = i < 0 ? "default" : "pointer";
    onHover(i < 0 ? null : list[i], e.clientX - r.left, e.clientY - r.top);
  });
  renderer.domElement.addEventListener("pointerleave", () => onHover(null));
  new ResizeObserver(frame).observe(host);
  return { build, next: (ci) => { const ids = list.map((b, i) => [b, i]).filter(([b]) => ci === undefined || b.ci === ci).map(([, i]) => i); pick(ids[(ids.indexOf(sel) + 1) % ids.length]); }, pickIn: (ci) => { const ids = list.map((b, i) => [b, i]).filter(([b]) => b.ci === ci && !b.apt && b.side === 0); pick((ids[Math.floor(ids.length / 2)] ?? [0, 0])[1]); } };
}
