// Renders NASA's Landsat 8 model (NASA 3D Resources, no copyright) at 24 x 24 px for 13 yaw angles and
// packs the frames into one sprite sheet. Run headless via tools/cdp.mjs and save window.__sheet().
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";

const Q = new URLSearchParams(location.search);
const N = 13, PX = Number(Q.get("px") ?? 24);
const num = (k, d) => (Q.has(k) ? Number(Q.get(k)) : d);
const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(PX, PX, false);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xdde8ff, 0x1a2230, 1.4));
const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(-2, 3, 4); scene.add(key);
const fill = new THREE.DirectionalLight(0xcfe0ff, num("fill", 2.2)); fill.position.set(1.5, -1, 3); scene.add(fill);
const back = new THREE.DirectionalLight(0xffffff, 1.6); back.position.set(2, 1, -3); scene.add(back); // lights the panel's far face
const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 100);

// the NASA file is Draco-compressed; the decoder ships with three (Apache-2.0), served from node_modules in dev
const draco = new DRACOLoader().setDecoderPath("/node_modules/three/examples/jsm/libs/draco/gltf/");
const gltf = await new GLTFLoader().setDRACOLoader(draco).loadAsync("/models/landsat8.glb");
const model = gltf.scene;
model.traverse((o) => {
  if (o.isMesh) {
    const m = o.material;
    if (m) { m.metalness = Math.min(m.metalness ?? 0, 0.2); m.roughness = Math.max(m.roughness ?? 1, 0.55); }
  }
});
const pivot = new THREE.Group(); pivot.add(model); scene.add(pivot);
const box = new THREE.Box3().setFromObject(model);
const c = box.getCenter(new THREE.Vector3()); model.position.sub(c);
const r = box.getSize(new THREE.Vector3()).length() / 2;
const dist = num("dist", 2.45);
camera.position.set(0, r * 0.5 * dist / 2.4, r * dist); camera.lookAt(0, 0, 0);
const base = { x: num("rx", 0.4), y: num("ry", 2.3), z: num("rz", 0.3) }; // three-quarter view, body forward
pivot.rotation.set(base.x, base.y, base.z);

const sheet = document.createElement("canvas"); sheet.width = PX * N; sheet.height = PX;
const sctx = sheet.getContext("2d");
for (let i = 0; i < N; i++) {
  const yaw = (-30 + i * 5) * (Math.PI / 180); // gentle banking: -30 .. +30 degrees
  pivot.rotation.y = yaw + base.y;
  renderer.render(scene, camera);
  sctx.drawImage(renderer.domElement, i * PX, 0);
}
// preview at 4x, nearest neighbour, so a person can check the frames
const prev = document.createElement("canvas"); prev.width = sheet.width * 4; prev.height = sheet.height * 4;
const pctx = prev.getContext("2d"); pctx.imageSmoothingEnabled = false;
pctx.fillStyle = "#05090F"; pctx.fillRect(0, 0, prev.width, prev.height);
pctx.drawImage(sheet, 0, 0, prev.width, prev.height);
document.body.append(prev);
window.__sheet = () => sheet.toDataURL("image/png");
window.__preview = () => prev.toDataURL("image/png");
window.__ready = true;
