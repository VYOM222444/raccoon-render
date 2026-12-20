// The raccoon film's sets: an orange convertible on "Palm Boulevard", an invented cartoon coastal town at sunset
// (palm trees, pastel shops, neon signs). GTA-inspired in mood only: no real map, logos, characters or game UI.
// Units are metres, y is up. The car sits at the origin facing +z (the camera mostly sits ahead of it, looking back
// at the driver); the street runs away towards -z, and `street` scrolls past the parked car to make it drive.
import * as THREE from 'three';
import { boxUVs, canvasTexture } from '../../engine/paint';
import { rng } from '../../engine/util';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const R = rng(77);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Busted Again's brand orange, the car's paint. */
export const BRAND = '#FF9500';
/** The driver's seat: where the raccoon's feet go (seated, the dash hides his legs). Driver on the car's left (+x). */
export const DRIVER = V(0.42, 0.42, -0.22);
export const DRIVER_HEAD = V(0.42, 1.42, -0.22);
/** The back seat: the crew sit across it. */
export const BACK = V(0, 0.4, -1.25);
/** Towards the low sun: behind the car, a little to the left, so the town is backlit and the sky glows. */
export const SUN_DIR = V(-0.25, 0.2, -1).normalize();
/** How long one block of the street is: the scroll wraps on it, so the town never runs out. */
export const BLOCK = 48;

function mesh(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, x = 0, y = 0, z = 0, shadow = true) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  o.receiveShadow = true;
  parent.add(o);
  return o;
}
function box(w: number, h: number, d: number, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, x: number, y: number, z: number) {
  const g = new THREE.BoxGeometry(w, h, d);
  boxUVs(g, w, h, d, R);
  return mesh(g, m, parent, x, y, z);
}
const mat = (color: string, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

/** A neon sign: thick glowing tube letters and a tube border on a dark board, readable at phone size (owner, 8 Dec:
 *  "big readable neon"). Its glow follows Look.lamp through `neon` (emissiveIntensity). */
function neonSign(text: string, color: string, w: number, h: number) {
  const cw = 1024;
  const ch = Math.round((cw * h) / w);
  const tex = canvasTexture(cw, ch, (c) => {
    c.fillStyle = '#140c1e';
    c.fillRect(0, 0, cw, ch);
    const tube = (draw: () => void, lw: number) => {
      c.lineJoin = 'round';
      c.shadowColor = color;
      c.shadowBlur = 40;
      c.strokeStyle = color;
      c.lineWidth = lw;
      draw();
      c.shadowBlur = 0;
      c.strokeStyle = '#ffffff';
      c.lineWidth = lw * 0.35;
      draw();
    };
    tube(() => c.strokeRect(18, 18, cw - 36, ch - 36), 14);
    let size = Math.round(ch * 0.62);
    c.font = `900 ${size}px Inter`;
    while (c.measureText(text).width > cw * 0.86) c.font = `900 ${(size -= 4)}px Inter`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.shadowColor = color;
    c.shadowBlur = 50;
    c.fillStyle = color;
    c.fillText(text, cw / 2, ch / 2 + size * 0.04);
    c.shadowBlur = 0;
    c.fillStyle = '#fff8f0';
    c.globalAlpha = 0.55;
    c.fillText(text, cw / 2, ch / 2 + size * 0.04);
  });
  return new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 1.6, roughness: 0.4 });
}

/** A little cartoon car: a rounded body, a cabin, four wheels, lights. Faces +z. */

/** A rounded box (round 1, owner: "the cars look like boxes"). */
function rbox(w: number, h: number, d: number, r: number, m: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number) {
  return mesh(new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2, h / 2, d / 2) * 0.999), m, parent, x, y, z);
}
/** The details that make a box read as a car: wheels (tyre, hubcap, arch shadow), round head and tail lights with
 *  chrome rims, a grille, bumpers both ends, side mirrors and a door seam. w = body width, l = length, y0 = sill. */
function carDetails(g: THREE.Object3D, w: number, l: number, y0: number, wheelR = 0.36) {
  const tyre = mat('#18141c', 0.85);
  const hub = new THREE.MeshStandardMaterial({ color: '#dcdce6', roughness: 0.2, metalness: 0.8 });
  const arch = new THREE.MeshStandardMaterial({ color: '#120e16', roughness: 1, side: THREE.DoubleSide });
  const chrome = new THREE.MeshStandardMaterial({ color: '#eeeef4', roughness: 0.15, metalness: 0.9 });
  const wz = l / 2 - wheelR - 0.38;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const t = mesh(new THREE.CylinderGeometry(wheelR, wheelR, 0.28, 24), tyre, g, sx * (w / 2 - 0.1), wheelR, sz * wz);
    t.rotation.z = Math.PI / 2;
    const h = mesh(new THREE.CylinderGeometry(wheelR * 0.55, wheelR * 0.55, 0.03, 20), hub, g, sx * (w / 2 + 0.05), wheelR, sz * wz, false);
    h.rotation.z = Math.PI / 2;
    const a = mesh(new THREE.CircleGeometry(wheelR + 0.08, 24, 0, Math.PI), arch, g, sx * (w / 2 + 0.006), wheelR + 0.02, sz * wz, false);
    a.rotation.y = sx * Math.PI / 2;
  }
  const head = new THREE.MeshStandardMaterial({ color: '#fffbe0', emissive: '#fff2b8', emissiveIntensity: 1.0 }); // round 49: was 1.4 (0.75 read as lights off) (the headlights bloomed into white blobs close up: v34 1.4–1.6 s)
  const tail = new THREE.MeshStandardMaterial({ color: '#ff3040', emissive: '#ff2030', emissiveIntensity: 1.3 });
  for (const sx of [-1, 1]) {
    const hl = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 20), head, g, sx * (w / 2 - 0.3), y0 + 0.3, l / 2 + 0.01, false);
    hl.rotation.x = Math.PI / 2;
    const rim = mesh(new THREE.TorusGeometry(0.135, 0.022, 8, 24), chrome, g, sx * (w / 2 - 0.3), y0 + 0.3, l / 2 + 0.04, false);
    rim.rotation.z = 0;
    rbox(0.34, 0.13, 0.06, 0.03, tail, g, sx * (w / 2 - 0.28), y0 + 0.32, -l / 2 - 0.01);
    // side mirror
    rbox(0.08, 0.1, 0.16, 0.03, chrome, g, sx * (w / 2 + 0.06), y0 + 0.62, l * 0.12);
  }
  rbox(0.62, 0.2, 0.05, 0.04, mat('#1c1820', 0.5), g, 0, y0 + 0.26, l / 2 + 0.01); // grille
  rbox(w + 0.06, 0.12, 0.14, 0.05, chrome, g, 0, y0 + 0.05, l / 2 + 0.04); // front bumper
  rbox(w + 0.06, 0.12, 0.14, 0.05, chrome, g, 0, y0 + 0.05, -l / 2 - 0.04); // rear bumper
  for (const sx of [-1, 1]) box(0.01, 0.42, 0.02, mat('#1c1820', 0.7), g, sx * (w / 2 + 0.004), y0 + 0.3, 0.1); // door seam
}

function cartoonCar(parent: THREE.Object3D, color: string, x: number, z: number, flip = false) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  if (flip) g.rotation.y = Math.PI;
  parent.add(g);
  const body = new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.2 });
  rbox(1.8, 0.62, 3.8, 0.22, body, g, 0, 0.62, 0); // the body, rounded
  rbox(1.5, 0.56, 2.0, 0.24, body, g, 0, 1.18, -0.25); // the cabin
  const glass = new THREE.MeshStandardMaterial({ color: '#3a5a86', roughness: 0.08, metalness: 0.6 });
  rbox(1.53, 0.36, 1.7, 0.12, glass, g, 0, 1.2, -0.25); // side windows (inset band)
  rbox(1.36, 0.38, 2.03, 0.12, glass, g, 0, 1.2, -0.25); // windshield + rear window
  box(0.06, 0.38, 0.06, body, g, 0.77, 1.2, -0.25); box(0.06, 0.38, 0.06, body, g, -0.77, 1.2, -0.25); // door pillars
  carDetails(g, 1.8, 3.8, 0.31);
  return g;
}

/** A palm: a leaning trunk in ringed segments and a crown of drooping fronds. */
function palm(parent: THREE.Object3D, x: number, z: number, h: number, lean: number, R: () => number) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = R() * 6.28;
  parent.add(g);
  const bark = mat('#8a6446', 0.9);
  const ring = mat('#6a4a34', 0.9);
  const n = 9;
  let p = V(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const k = i / n;
    const q = V(lean * k * k * h * 0.35, (h * (i + 1)) / n, 0);
    const seg = new THREE.CylinderGeometry(0.15 - 0.05 * k, 0.17 - 0.05 * k, p.distanceTo(q), 8);
    const m = mesh(seg, i % 2 ? bark : ring, g, (p.x + q.x) / 2, (p.y + q.y) / 2, 0);
    m.lookAt(g.localToWorld(q.clone()));
    m.rotateX(Math.PI / 2);
    p = q;
  }
  const frondM = new THREE.MeshStandardMaterial({ color: '#2f9a4a', roughness: 0.7, side: THREE.DoubleSide });
  const frondM2 = new THREE.MeshStandardMaterial({ color: '#4fbf5a', roughness: 0.7, side: THREE.DoubleSide });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + R() * 0.3;
    const len = 2.2 + R() * 0.8;
    // a frond: a long thin leaf shape, bent down by rotating its vertices along its length
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.quadraticCurveTo(len * 0.5, 0.38, len, 0);
    shape.quadraticCurveTo(len * 0.5, -0.38, 0, 0);
    const geo = new THREE.ShapeGeometry(shape, 8);
    const pos = geo.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const u = pos.getX(v) / len;
      pos.setZ(v, pos.getY(v));
      pos.setY(v, -u * u * 1.3 + u * 0.5);
    }
    geo.computeVertexNormals();
    const f = mesh(geo, i % 2 ? frondM : frondM2, g, p.x, p.y, p.z, true);
    f.rotation.y = a;
  }
  mesh(new THREE.SphereGeometry(0.26, 10, 8), mat('#5a3a22', 0.8), g, p.x, p.y - 0.1, p.z);
}

export interface World {
  /** everything outside the car: moved along z to make the car drive (Film sets street.position.z) */
  street: THREE.Group;
  /** the neon signs and shop windows: their glow follows Look.lamp */
  neon: THREE.MeshStandardMaterial[];
  /** the "RULE #1" card hanging from the mirror: swings with the car */
  rule: THREE.Group;
  /** the steering wheel: turns with the road */
  wheel: THREE.Group;
  /** oncoming cars (in street space): the film moves them towards the camera faster than the street */
  traffic: { car: THREE.Group; z0: number }[];
  parked: THREE.Object3D[];
  /** where the townsfolk stand, in street space (the film stands a critter on each) */
  walkers: THREE.Vector3[];
  car: THREE.Group;
  bank: THREE.Group;
  alarm: THREE.MeshStandardMaterial;
  alarmLight: THREE.PointLight;
  /** round 8: mom's paper lunch bag with a note (world space), the "lunch" word prop */
  lunch: THREE.Group;
  /** four cash bags (in the car's space): hidden until the heist */
  bags: THREE.Group[];
  /** redraw the heat meter: n stars lit, flash 0..1 */
  drawHeat: (n: number, flash: number) => void;
  cap: THREE.Group;
  police: { car: THREE.Group; red: THREE.MeshStandardMaterial; blue: THREE.MeshStandardMaterial }[];
  heli: THREE.Group;
  rotor: THREE.Group;
  beam: THREE.Mesh;
  spot: THREE.Mesh;
}

export function buildWorld(scene: THREE.Scene): World {
  const root = new THREE.Group();
  scene.add(root);
  const neon: THREE.MeshStandardMaterial[] = [];

  // ---------------- the car: an orange convertible, no roof, a windshield frame without glass (cartoon)
  const car = new THREE.Group();
  root.add(car);
  const paintM = new THREE.MeshStandardMaterial({ color: BRAND, roughness: 0.55, metalness: 0.1 }) // round 29: was 0.28 / 0.25: the low sun blew the hood out white (v16 17–19 s, also the 2.7 s and 3.8 s glare);
  const chrome = new THREE.MeshStandardMaterial({ color: '#e8e8f0', roughness: 0.15, metalness: 0.9 });
  const leather = mat('#f3e2c4', 0.55);
  const dark = mat('#2a2230', 0.7);
  rbox(1.9, 0.6, 4.3, 0.22, paintM, car, 0, 0.62, 0); // the body, rounded (round 1)
  carDetails(car, 1.9, 4.3, 0.32, 0.38);
  const hood = rbox(1.82, 0.12, 1.5, 0.05, paintM, car, 0, 0.92, 1.3); // the hood, sloping down to the nose
  hood.rotation.x = 0.07;
  rbox(1.82, 0.12, 1.3, 0.05, paintM, car, 0, 0.92, -1.45); // the rear deck
    box(1.94, 0.1, 0.12, chrome, car, 0, 0.48, 2.17); // the front bumper
  // the cabin: floor, dashboard, seats
  box(1.7, 0.05, 2.4, dark, car, 0, 0.36, -0.4);
  box(1.76, 0.24, 0.42, dark, car, 0, 0.88, 0.42); // the dashboard
  box(1.6, 0.04, 0.12, chrome, car, 0, 1.0, 0.34); // its chrome lip
  for (const x of [-0.42, 0.42]) {
    box(0.62, 0.16, 0.62, leather, car, x, 0.5, -0.25); // seat
    box(0.62, 0.72, 0.16, leather, car, x, 0.86, -0.6); // backrest
    box(0.32, 0.18, 0.12, leather, car, x, 1.32, -0.62); // headrest
  }
  box(1.6, 0.18, 0.6, leather, car, 0, 0.52, -1.25); // the back bench
  box(1.6, 0.6, 0.16, leather, car, 0, 0.82, -1.62);
  // the steering wheel, facing the driver
  const wheel = new THREE.Group();
  wheel.position.set(0.42, 0.98, 0.14);
  wheel.rotation.x = -0.95; // laid back, so the camera ahead and above sees his face over it
  car.add(wheel);
  mesh(new THREE.TorusGeometry(0.2, 0.028, 10, 40), mat('#1e1a22', 0.4), wheel);
  for (const a of [0, 2.1, 4.2]) {
    const sp = mesh(new THREE.BoxGeometry(0.2, 0.03, 0.02), dark, wheel, Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0);
    sp.rotation.z = a;
  }
  // the windshield frame (no glass: a cartoon convertible)
  // no windshield frame: its bar crossed his chest from the camera on the hood (look-check round 2)
  // the mirror and the card hanging from it: RULE #1 / NEVER STOP
  const rule = new THREE.Group();
  rule.position.set(-0.4, 1.2, 0.48); // left of the caption, which sits at 72% under him // clipped to the dash beside the wheel, standing up
  car.add(rule);
  const ruleTex = canvasTexture(512, 400, (c) => {
    c.fillStyle = '#fff6e0';
    c.fillRect(0, 0, 512, 400);
    c.strokeStyle = '#17121a';
    c.lineWidth = 16;
    c.strokeRect(10, 10, 492, 380);
    c.textAlign = 'center';
    c.fillStyle = '#e0301e';
    c.font = '900 120px Inter';
    c.fillText('RULE #1', 256, 160);
    c.fillStyle = '#17121a';
    c.font = '900 76px Inter';
    c.fillText('NEVER STOP', 256, 300);
  });
  mesh(new THREE.BoxGeometry(0.02, 0.2, 0.02), dark, rule, 0, 0.1, 0, false); // the clip's stem
  const card = mesh(new THREE.PlaneGeometry(0.36, 0.28), new THREE.MeshStandardMaterial({ map: ruleTex, roughness: 0.7 }), rule, 0, 0.32, 0.01, false);
  mesh(new THREE.PlaneGeometry(0.36, 0.28), mat('#f4ecdc', 0.7), rule, 0, 0.32, 0.0, false).rotation.y = Math.PI; // round 12: a plain back (the text read mirrored from behind)
  card.rotation.y = 0.3;

  // ---------------- the street (scrolls): road, sidewalks, palms, shops with neon. Five IDENTICAL blocks (each one
  // laid out from the same seed), so the film can wrap the scroll every BLOCK metres without a visible jump.
  const street = new THREE.Group();
  root.add(street);
  const LEN = 300;
  const roadTex = canvasTexture(256, 512, (c) => {
    c.fillStyle = '#4a4458';
    c.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 1400; i++) {
      c.fillStyle = `rgba(${R() > 0.5 ? 255 : 0},${R() > 0.5 ? 255 : 0},255,0.05)`;
      c.fillRect(R() * 256, R() * 512, 2, 2);
    }
    c.fillStyle = '#ffd84a';
    c.fillRect(120, 0, 6, 512);
    c.fillRect(132, 0, 6, 512);
    c.fillStyle = '#f4f0e8';
    for (const x of [30, 220]) for (let y = 0; y < 512; y += 128) c.fillRect(x, y, 6, 64);
  }, [1, LEN / 12]);
  const roadG = new THREE.PlaneGeometry(14, LEN);
  roadG.rotateX(-Math.PI / 2);
  const road = mesh(roadG, new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.85 }), street, 0, 0, 0, false);
  road.receiveShadow = true;
  const walkM = mat('#c9ccd8', 0.85); // round 1: cool concrete (warmth was +0.27 vs ref +0.09)
  for (const sx of [-1, 1]) {
    mesh(new THREE.BoxGeometry(5, 0.18, LEN), walkM, street, sx * 9.5, 0.09, 0, false);
    mesh(new THREE.BoxGeometry(0.25, 0.2, LEN), mat('#f4f0e8', 0.6), street, sx * 7.05, 0.1, 0, false); // the kerb
  }
  const pastel = ['#ff9ec0', '#9ee8d0', '#ffd0a0', '#b8a8ff', '#fff0a0', '#8fd8ff'];
  const signs: [string, string][] = [['TACOS', '#ff4fa0'], ['MOTEL', '#4ff0ff'], ['SURF SHOP', '#ffe04f'], ['DONUTS', '#ff7a2a'], ['ARCADE', '#c06fff'], ['PIZZA', '#4fff8a'], ['DINER', '#ff4f4f'], ['ICE CREAM', '#ff9ef0']];
  const carCols = ['#3ad0ff', '#ff4f8a', '#f4e04a', '#7a5aff', '#4fe08a', '#ffffff', '#ff6a2a'];
  const walkers: THREE.Vector3[] = [];
  const parked: THREE.Object3D[] = []; // round 43: the film hides any that pass through the lens
  const signMats = signs.map(([txt, nc]) => neonSign(txt, nc, 6, 1.8));
  neon.push(...signMats);
  // round 13: the shop windows were flat glowing rectangles: a lit interior instead (shelves of goods, a counter,
  // mullions, a glint), same warm glow
  const shopTex = canvasTexture(512, 160, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 160);
    g.addColorStop(0, '#ffe6b8'); g.addColorStop(1, '#f0b878');
    c.fillStyle = g; c.fillRect(0, 0, 512, 160);
    const goods = ['#e85a6a', '#4fb0e8', '#f4d04a', '#7ad07a', '#b07ae8', '#ff9a4a'];
    for (const y of [34, 74]) {
      c.fillStyle = '#9a6a48'; c.fillRect(0, y + 22, 512, 5); // shelf
      for (let x = 8; x < 500; x += 22 + R() * 10) { c.fillStyle = goods[Math.floor(R() * goods.length)]; const h = 12 + R() * 10; c.fillRect(x, y + 22 - h, 14, h); }
    }
    c.fillStyle = '#b07a52'; c.fillRect(0, 120, 512, 40); // counter
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.beginPath(); c.moveTo(60, 160); c.lineTo(140, 0); c.lineTo(175, 0); c.lineTo(95, 160); c.fill(); // glint
    c.fillStyle = '#3a2a30';
    for (const x of [0, 168, 336, 506]) c.fillRect(x, 0, 6, 160); // mullions
    c.fillRect(0, 0, 512, 6); c.fillRect(0, 154, 512, 6);
  });
  const win = new THREE.MeshStandardMaterial({ color: '#ffffff', map: shopTex, emissive: '#ffffff', emissiveMap: shopTex, emissiveIntensity: 0.55, roughness: 0.2 });
  // round 5: facade detail (v2: shops were flat single-colour slabs; RicksClips sets are dense with texture and props).
  // A white tile tinted by each shop's pastel: stucco speckle, a framed window with a sill and a shade, a floor band,
  // pilasters. UVs are metres (boxUVs), so one tile = 4 m x 3.2 m.
  const facadeTex = canvasTexture(256, 205, (c) => {
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 256, 205);
    for (let i = 0; i < 900; i++) {
      c.fillStyle = `rgba(0,0,0,${0.03 + R() * 0.05})`;
      c.fillRect(R() * 256, R() * 205, 2, 2);
    }
    c.fillStyle = 'rgba(0,0,0,0.16)';
    c.fillRect(0, 190, 256, 15); // floor band
    c.fillRect(0, 0, 10, 205);
    c.fillRect(246, 0, 10, 205); // pilasters
    c.fillStyle = '#f6f2ec';
    c.fillRect(70, 38, 116, 104); // window frame
    c.fillStyle = '#34406e';
    c.fillRect(80, 48, 96, 84); // glass
    c.fillStyle = 'rgba(255,255,255,0.22)';
    c.beginPath(); c.moveTo(84, 128); c.lineTo(120, 52); c.lineTo(136, 52); c.lineTo(100, 128); c.fill(); // glint
    c.fillStyle = '#f6f2ec';
    c.fillRect(126, 48, 5, 84); // mullion
    c.fillRect(62, 140, 132, 10); // sill
    c.fillStyle = 'rgba(0,0,0,0.25)';
    c.fillRect(80, 48, 96, 20); // shade half down
  }, [0.25, 1 / 3.2]);
  facadeTex.wrapS = facadeTex.wrapT = THREE.RepeatWrapping;
  for (let b = 0; b < 5; b++) {
    const z0 = 2 * BLOCK + 20 - b * BLOCK;
    const r = rng(900); // the same layout every block
    let si = 0;
    for (const sx of [-1, 1]) {
      // shops: pastel boxes with a glowing window, an awning and a big neon sign on a pole, behind the sidewalk
      for (let z = z0; z > z0 - BLOCK; z -= 12) {
        const w = 10 + r() * 2;
        const h = 5 + r() * 5;
        const col = pastel[Math.floor(r() * pastel.length)];
        const shop = box(8, h, w, new THREE.MeshStandardMaterial({ color: col, roughness: 0.8, map: facadeTex }), street, sx * 16, h / 2, z - w / 2);
        shop.castShadow = false;
        const wm = mesh(new THREE.PlaneGeometry(w * 0.7, 2.0), win, street, sx * 11.98, 1.6, z - w / 2, false);
        wm.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
        const k = si++ % signs.length;
        const sg = mesh(new THREE.PlaneGeometry(6, 1.8), signMats[(k + (sx > 0 ? 4 : 0)) % signs.length], street, sx * 11.2, h + 1.2, z - w / 2, false);
        sg.rotation.y = sx > 0 ? -Math.PI / 2 + 0.9 : Math.PI / 2 - 0.9;
        box(0.18, 1.2, 0.18, mat('#2a2230', 0.5), street, sx * 11.2, h + 0.1, z - w / 2);
        const aw = box(1.4, 0.12, w * 0.8, mat(signs[k][1], 0.6), street, sx * 11.4, 3.0, z - w / 2);
        aw.rotation.z = sx * -0.35;
      }
      for (let z = z0 - 4; z > z0 - BLOCK; z -= 12) palm(street, sx * (8.2 + r() * 0.6), z, 7 + r() * 2.5, (r() - 0.5) * 2 + sx * 0.6, r);
      // parked cars along the curb, and (middle blocks only) townsfolk on the sidewalk
      for (let z = z0 - 9; z > z0 - BLOCK; z -= 16) parked.push(cartoonCar(street, carCols[Math.floor(r() * carCols.length)], sx * 5.6, z - r() * 4, r() > 0.5));
      for (let z = z0 - 2; z > z0 - BLOCK; z -= 7 + r() * 5) {
        const x = sx * (9.2 + r() * 1.6);
        if (b >= 1 && b <= 3) walkers.push(V(x, 0.18, z));
      }
    }
  }
  // oncoming traffic in the other lane (world space: the film moves them)
  const traffic = [0, 1, 2, 3].map((i) => ({ car: cartoonCar(root, carCols[(i * 3 + 1) % carCols.length], -2.6, 0, true), z0: 30 - i * 40 }));

  // ---------------- the bank (shown only at the heist; world space, beside the parked car on the right)
  const bank = new THREE.Group();
  bank.position.set(10.6, 0, -1);
  root.add(bank);
  const stone = mat('#f2e6d2', 0.8);
  box(3, 12, 18, stone, bank, 1.5, 6, 0); // the facade block
  box(1.2, 1.2, 18.6, mat('#e4d4bc', 0.7), bank, 0.2, 12.2, 0); // the cornice
  for (let i = -3; i <= 3; i++) {
    const col = mesh(new THREE.CylinderGeometry(0.4, 0.45, 8.5, 16), stone, bank, -0.6, 4.6, i * 2.4);
    col.castShadow = true;
  }
  box(1.6, 0.6, 18, mat('#e4d4bc', 0.7), bank, -0.5, 9.1, 0); // the lintel over the columns
  box(0.2, 3.6, 3.2, mat('#3a2a2a', 0.5), bank, -0.05, 1.8, 0); // the door
  for (let st = 0; st < 3; st++) box(2 - st * 0.4, 0.2, 8, stone, bank, -1.4 + st * 0.3, 0.1 + st * 0.2, 0); // steps
  const bankTex = canvasTexture(1024, 256, (c) => {
    c.fillStyle = '#1f6a4a';
    c.fillRect(0, 0, 1024, 256);
    c.strokeStyle = '#f4d47a';
    c.lineWidth = 14;
    c.strokeRect(14, 14, 996, 228);
    c.fillStyle = '#f4d47a';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '900 150px Inter';
    c.fillText('$ PALM BANK $', 512, 134);
  });
  const sign = mesh(new THREE.PlaneGeometry(10, 2.5), new THREE.MeshStandardMaterial({ map: bankTex, roughness: 0.6 }), bank, -1.35, 10.6, 0, false);
  sign.rotation.y = -Math.PI / 2;
  // the alarm: a red bell light over the door (the film flashes it)
  const alarm = new THREE.MeshStandardMaterial({ color: '#ff2a2a', emissive: '#ff1010', emissiveIntensity: 0 });
  const bell = mesh(new THREE.SphereGeometry(0.55, 20, 12), alarm, bank, -0.5, 4.3, 0, false);
  bell.scale.set(0.7, 1, 1);
  const alarmLight = new THREE.PointLight('#ff3020', 0, 8, 2);
  alarmLight.position.set(-1.5, 4.3, 0);
  bank.add(alarmLight);
  bank.visible = false;

  // ---------------- props in the car: cash bags on the back seat, the heat meter on the dash, the pizza cap
  const bagM = mat('#e6d6b2', 0.9); // round 6: pale canvas, not onion-brown
  const billM = mat('#4fb86a', 0.6);
  const dollarTex = canvasTexture(256, 256, (c) => {
    c.clearRect(0, 0, 256, 256);
    c.fillStyle = '#1f6a2a';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '900 200px Inter';
    c.fillText('$', 128, 138);
  });
  const dollarM = new THREE.MeshStandardMaterial({ map: dollarTex, transparent: true, roughness: 0.8, depthWrite: false });
  const bags: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group();
    car.add(g);
    const sack = mesh(new THREE.SphereGeometry(0.22, 16, 12), bagM, g, 0, 0.2, 0);
    sack.scale.set(1.15, 0.95, 0.95); // squat sack
    mesh(new THREE.CylinderGeometry(0.035, 0.06, 0.1, 8), bagM, g, 0, 0.46, 0); // a tied neck (round 1: the cone read as an onion)
    // round 6: cash bills fanning out of the neck instead of the flared top (the bags still read as onions in v2 at 1.7 s)
    for (const [bx, rz] of [[-0.045, 0.35], [0, 0], [0.045, -0.35]] as [number, number][]) {
      const bill = box(0.11, 0.16, 0.015, billM, g, bx, 0.56, 0);
      bill.rotation.z = rz;
    }
    mesh(new THREE.TorusGeometry(0.07, 0.02, 6, 12), mat('#7a4a2a', 0.8), g, 0, 0.42, 0).rotation.x = Math.PI / 2;
    const d = mesh(new THREE.PlaneGeometry(0.3, 0.3), dollarM, g, 0, 0.3, 0.19, false); // round 1: higher, clear of the seat back
    d.renderOrder = 2;
    d.layers.set(1); // round 1: off the ink pass, no outline box around the $
    g.scale.setScalar(1.3); // round 1: bigger, so the $ reads
    g.visible = false;
    bags.push(g);
  }
  // round 8: mom's lunch bag, a brown paper bag with a heart note taped on (the "lunch" word prop)
  const lunch = new THREE.Group();
  root.add(lunch);
  const paper = mat('#c9955a', 0.95);
  box(0.26, 0.3, 0.16, paper, lunch, 0, 0, 0);
  box(0.26, 0.06, 0.04, paper, lunch, 0, 0.17, 0).rotation.x = 0.4; // the folded top
  const noteTex = canvasTexture(256, 200, (c) => {
    c.fillStyle = '#fff6c8';
    c.fillRect(0, 0, 256, 200);
    c.fillStyle = '#e8304a';
    c.textAlign = 'center';
    c.font = '900 58px Fredoka, Inter';
    c.fillText('LUNCH', 128, 82);
    c.font = '900 72px Fredoka, Inter';
    c.fillText('\u2665', 128, 168);
  });
  mesh(new THREE.PlaneGeometry(0.2, 0.16), new THREE.MeshStandardMaterial({ map: noteTex, roughness: 0.7 }), lunch, 0, 0.01, 0.085, false);
  lunch.scale.setScalar(0.8);
  lunch.visible = false;
  // the heat meter: our own gauge on the dash (5 stars that light up), facing the driver and tilted up
  const heatCv = document.createElement('canvas');
  heatCv.width = 1024;
  heatCv.height = 320;
  const heatTex = new THREE.CanvasTexture(heatCv);
  heatTex.colorSpace = THREE.SRGBColorSpace;
  const heatM = new THREE.MeshStandardMaterial({ map: heatTex, emissiveMap: heatTex, emissive: '#ffffff', emissiveIntensity: 0.9, roughness: 0.4 });
  const heat = mesh(new THREE.PlaneGeometry(0.62, 0.2), heatM, car, 0.0, 1.12, 0.4, false);
  heat.rotation.set(0, Math.PI, 0);
  heat.rotateX(-0.6);
  box(0.66, 0.24, 0.04, mat('#1a1420', 0.5), car, 0, 1.11, 0.43).rotation.x = 0.6; // its housing, seen from the front // faces the driver (-z), leaning back
  const drawHeat = (n: number, flash: number) => {
    const c = heatCv.getContext('2d')!;
    c.fillStyle = '#140c1e';
    c.fillRect(0, 0, 1024, 320);
    c.strokeStyle = n >= 5 && flash > 0.5 ? '#ff3a3a' : '#ff9500';
    c.lineWidth = 16;
    c.strokeRect(10, 10, 1004, 300);
    c.fillStyle = '#ff9500';
    c.font = '900 64px Inter';
    c.textAlign = 'left';
    c.fillText('HEAT', 40, 90);
    for (let i = 0; i < 5; i++) {
      const cx = 150 + i * 180;
      const cy = 200;
      c.beginPath();
      for (let k = 0; k < 10; k++) {
        const rr = k % 2 ? 34 : 78;
        const a = -Math.PI / 2 + (k * Math.PI) / 5;
        c.lineTo(cx + rr * Math.cos(a), cy + rr * Math.sin(a));
      }
      c.closePath();
      const lit = i < n;
      c.fillStyle = lit ? (n >= 5 && flash > 0.5 ? '#ff3a3a' : '#ffd84a') : '#3a2e48';
      c.fill();
      c.lineWidth = 8;
      c.strokeStyle = lit ? '#fff4c0' : '#5a4a6a';
      c.stroke();
    }
    heatTex.needsUpdate = true;
  };
  drawHeat(0, 0);
  // the pizza cap on the passenger side of the dash: the twist's prop, with an invented pizzeria's name
  const cap = new THREE.Group();
  cap.position.set(-0.5, 1.0, 0.38);
  cap.rotation.y = -0.5; // the brim and badge towards the driver's side
  car.add(cap);
  const capM = mat('#e0301e', 0.6);
  const dome = mesh(new THREE.SphereGeometry(0.16, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), capM, cap, 0, 0, 0);
  dome.scale.set(1, 0.8, 1.05);
  const brim = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 20, 1, false, 0, Math.PI), capM, cap, 0, 0.005, -0.1);
  brim.scale.set(1, 1, 1.2);
  const capTex = canvasTexture(512, 192, (c) => {
    c.fillStyle = '#fff6e0';
    c.beginPath();
    c.roundRect(6, 6, 500, 180, 40);
    c.fill();
    c.fillStyle = '#e0301e';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '900 72px Inter';
    c.fillText('SLICE', 256, 66);
    c.font = '900 52px Inter';
    c.fillText('EXPRESS', 256, 140);
  });
  const badge = mesh(new THREE.PlaneGeometry(0.2, 0.075), new THREE.MeshStandardMaterial({ map: capTex, transparent: true, roughness: 0.6 }), cap, 0, 0.08, -0.155, false);
  badge.rotation.set(-0.35, Math.PI, 0);

  // ---------------- the chase: two police cars and a helicopter with a searchlight (world space, the film moves them)
  const police: { car: THREE.Group; red: THREE.MeshStandardMaterial; blue: THREE.MeshStandardMaterial }[] = [];
  for (let i = 0; i < 2; i++) {
    const pc = cartoonCar(root, '#f4f4f8', 0, -12, false);
    const red = new THREE.MeshStandardMaterial({ color: '#ff2a2a', emissive: '#ff1010', emissiveIntensity: 2 });
    const blue = new THREE.MeshStandardMaterial({ color: '#2a5aff', emissive: '#1040ff', emissiveIntensity: 2 });
    rbox(1.2, 0.08, 0.34, 0.04, mat('#22222c', 0.5), pc, 0, 1.5, -0.2); // light bar base
    rbox(0.5, 0.16, 0.3, 0.07, red, pc, -0.3, 1.6, -0.2);
    rbox(0.5, 0.16, 0.3, 0.07, blue, pc, 0.3, 1.6, -0.2);
    rbox(1.83, 0.34, 1.5, 0.1, mat('#1a1a2a', 0.5), pc, 0, 0.66, 0.2); // black doors band
    rbox(1.82, 0.08, 1.0, 0.04, mat('#1a1a2a', 0.5), pc, 0, 0.94, 1.35); // black hood stripe
    pc.visible = false;
    police.push({ car: pc, red, blue });
  }
  const heli = new THREE.Group();
  root.add(heli);
  const heliM = mat('#2a3a5a', 0.4);
  const hb = mesh(new THREE.SphereGeometry(1.2, 20, 14), heliM, heli, 0, 0, 0);
  hb.scale.set(1, 0.85, 1.5);
  mesh(new THREE.SphereGeometry(0.9, 16, 10), new THREE.MeshStandardMaterial({ color: '#8fd8ff', roughness: 0.1, metalness: 0.4 }), heli, 0, 0.1, 0.9).scale.set(0.9, 0.7, 0.7);
  const tail = mesh(new THREE.CylinderGeometry(0.12, 0.3, 3.4, 10), heliM, heli, 0, 0.2, -2.6);
  tail.rotation.x = Math.PI / 2;
  box(0.1, 0.9, 0.5, heliM, heli, 0, 0.6, -4.2);
  for (const x of [-0.7, 0.7]) box(0.08, 0.08, 2.6, mat('#1a1a22', 0.4), heli, x, -1.25, 0);
  const rotor = new THREE.Group();
  rotor.position.set(0, 1.15, 0);
  heli.add(rotor);
  for (const a of [0, Math.PI / 2]) {
    const bl = box(7.5, 0.05, 0.28, mat('#1a1a22', 0.4), rotor, 0, 0, 0);
    bl.rotation.y = a;
  }
  const beamM = new THREE.MeshBasicMaterial({ color: '#fff4c8', transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const beam = new THREE.Mesh(new THREE.ConeGeometry(2.2, 1, 24, 1, true), beamM);
  beam.renderOrder = 3;
  root.add(beam);
  const spotM = new THREE.MeshBasicMaterial({ color: '#fff4c8', transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const spot = new THREE.Mesh(new THREE.CircleGeometry(2.4, 32), spotM);
  spot.rotation.x = -Math.PI / 2;
  spot.position.y = 0.03;
  spot.renderOrder = 3;
  root.add(spot);
  heli.visible = beam.visible = spot.visible = false;

  // the sea at the end of the boulevard and far hills, under the sun
  const sea = new THREE.PlaneGeometry(600, 300);
  sea.rotateX(-Math.PI / 2);
  mesh(sea, new THREE.MeshStandardMaterial({ color: '#3a6ad8', roughness: 0.15, metalness: 0.3 }), root, 0, -0.05, -330, false);
  const sun = mesh(new THREE.SphereGeometry(14, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe0a0').multiplyScalar(2.2), fog: false }), root, 0, 0, 0, false);
  sun.position.copy(SUN_DIR.clone().multiplyScalar(420));
  sun.castShadow = false;
  return { street, neon, rule, wheel, traffic, parked, walkers, car, bank, alarm, alarmLight, bags, lunch, drawHeat, cap, police, heli, rotor, beam, spot };
}
