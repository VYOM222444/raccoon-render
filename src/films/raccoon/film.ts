// The raccoon film ("What would you do?", Busted Again test): the starter's machinery with our own cast (critter.ts),
// sets (world.ts: an orange convertible on an invented sunset boulevard) and shots, timed from words.json (take 1,
// gaps tightened). Keep: the Shot fields, the camera helpers, join(), frame()'s motion blur and dissolves, ink, grade.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { Critter as Actor, CPose as Pose } from './critter';
import { Sky } from '../../engine/sky';
import { easeInOutCubic, easeInOutSine, easeOutCubic, lerp, noise1, remap, smoothstep } from '../../engine/util';
import { Word } from '../../types';
import { buildWorld, BACK, BLOCK, DRIVER, DRIVER_HEAD, World } from './world';
import { CardTimes } from './Cards';
import { EnvKind, Look, LOOKS, Mode, skyLight, TRIM } from './looks';
import words from './words.json';
import beats from './beats.json';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D = 6 / 30; // a dissolve's length: round 14, 6 frames (RicksClips r2: ~0.2 s)
/** fov is vertical, in degrees. A 9x16 frame is 0.56 as wide as it is tall: line things up in depth, not side by side. */
export interface Cam { pos: THREE.Vector3; tgt: THREE.Vector3; fov?: number; roll?: number }

// ---------------------------------------------------------------- shots
export interface Shot {
  id: string; // a name you'll recognise in the logs
  a: number; // start and end, seconds: always from W
  b: number;
  dissolve?: boolean; // comes in on a dissolve of D (else a cut): keep them for changes of place
  look: Look;
  cam: (t: number) => Cam;
  act?: (t: number, f: Film) => void; // place the cast (f.put) and move anything that moves
  blur?: number; // motion-blur subframes at quality 1 (default 2, raised on fast moves)
  shutter?: number; // in frames; unset = adaptive (blur only on fast moves)
  shutterMax?: number; // a ceiling on the adaptive shutter: a face stays readable through a fast move
  grade?: (t: number) => Partial<Grade>; // on top of the look's grade
  aperture?: number; // depth of field (0, the default, is off); the focus is where the camera aims
  hand?: number; // the handheld wobble's strength (1 = default, 0 = locked off)
  time?: (t: number) => number; // round 7: show the world at another moment (a flash-forward in the hook)
  focus?: (t: number) => number; // a focus distance override, metres
  part?: (t: number) => Shot; // set by join(): the part on screen at t, for its look, action, lens and handheld
  mix?: (t: number) => { A: Shot; B: Shot; k: number } | null; // set by join(): inside the move, both parts and how far along
}

// ---------------------------------------------------------------- joins: two shots as one camera move
// The reference's cut rate is usually far under one cut per line (the worked example's reference 5.5 to 21 a minute;
// a starter film that cuts on every line measured 36). A join turns a cut into a camera move: shot A until `at`, then
// a move of `blend` seconds into shot B, the cast switching to B's places at `at`, inside the move's motion blur.
// What reverse-video's cut detector still counts as a cut (all found by measuring, none visible on stills):
// - a move under about 0.7 s (a 0.3 s whip measured as a hard cut): keep `blend` at 0.7 to 1.4 s;
// - the light switching in one frame inside a smooth move: here the whole look blends inside the move (every light,
//   the cast's tint, the fog, bloom, depth of field and the grade), so give each shot its own look freely;
// - someone vanishing in front of the lens when the cast switch: put the same people in both shots, or keep the
//   path clear of them (`lift` cranes the camera over heads on the way);
// - a camera that turns 100 degrees or more: a slid aim point passes under the lens and the move looks at the floor;
//   `turn` turns the camera on the short arc instead. Only where the aims are far apart: turning every join made
//   more hard cuts, not fewer.
// Check a join on the measured render (scripts/cutspots.py on its work folder, or the detector's cut list), never on
// stills: three rounds of a test film "passed" on stills a few frames apart and the detector still counted the cut.
/** Two shots as one camera move into B, centred on `at` (seconds, from W). */
function join(A: Shot, B: Shot, at: number, blend = 0.9, lift = 0, turn = false): Shot {
  const cam = (t: number): Cam => {
    if (t <= at - blend / 2) return A.cam(t);
    if (t >= at + blend / 2) return B.cam(t);
    const k = easeInOutCubic(remap(t, at - blend / 2, at + blend / 2));
    const ca = A.cam(t);
    const cb = B.cam(t);
    const pos = ca.pos.clone().lerp(cb.pos, k);
    pos.y += lift * Math.sin(Math.PI * k); // a crane over heads on the way
    const da = ca.tgt.clone().sub(ca.pos);
    const db = cb.tgt.clone().sub(cb.pos);
    let tgt = ca.tgt.clone().lerp(cb.tgt, k);
    if (turn && da.angleTo(db) > 1.75) {
      // yaw on the short arc, pitch and aim distance, from the moving camera
      const la = da.length();
      const lb = db.length();
      const ya = Math.atan2(da.x, da.z);
      let dy = Math.atan2(db.x, db.z) - ya;
      while (dy > Math.PI) dy -= 2 * Math.PI;
      while (dy < -Math.PI) dy += 2 * Math.PI;
      const yaw = ya + dy * k;
      const pitch = lerp(Math.asin(da.y / la), Math.asin(db.y / lb), k);
      tgt = pos.clone().add(V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(lerp(la, lb, k)));
    }
    return { pos, tgt, fov: lerp(ca.fov ?? 50, cb.fov ?? 50, k), roll: lerp(ca.roll ?? 0, cb.roll ?? 0, k) };
  };
  const mix = (t: number): { A: Shot; B: Shot; k: number } | null => {
    if (Math.abs(t - at) < blend / 2) return { A, B, k: easeInOutCubic(remap(t, at - blend / 2, at + blend / 2)) };
    const x = t < at ? A : B;
    return x.mix ? x.mix(t) : null;
  };
  // a joined shot can join again: part and mix look inside
  const part = (t: number): Shot => {
    const x = t < at ? A : B;
    return x.part ? x.part(t) : x;
  };
  return { ...A, id: `${A.id} + ${B.id}`, b: B.b, dissolve: A.dissolve, cam, part, mix, blur: Math.max(A.blur ?? 2, B.blur ?? 2, 3) };
}
/** Join the shot whose id starts with `id` to the one after it, in place. */
function joinAt(L: Shot[], id: string, at: number, blend = 0.9, lift = 0, turn = false) {
  const i = L.findIndex((x) => x.id.startsWith(id));
  if (i < 0 || i + 1 >= L.length) throw new Error(`starter: no shot "${id}" with a shot after it to join`);
  L.splice(i, 2, join(L[i], L[i + 1], at, blend, lift, turn));
}

// ---------------------------------------------------------------- camera helpers. mill also has bez (a curved move),
// keyPath (one camera through many keyframes) and shake (impacts): copy them from films/mill/film.ts as you need them
/** A straight move from p0 to p1 between times a and b. */
function move(t: number, a: number, b: number, p0: THREE.Vector3, p1: THREE.Vector3, ease = easeInOutCubic) {
  return p0.clone().lerp(p1, ease(remap(t, a, b)));
}
/** A slow gimbal drift: a little life in a camera that would otherwise sit still. */
function drift(p: THREE.Vector3, t: number, k = 1) {
  return p.clone().add(V(noise1(t * 0.6, 11) * 0.03 * k, noise1(t * 0.5, 12) * 0.02 * k, noise1(t * 0.55, 13) * 0.03 * k));
}
/** Handheld: a small aim and roll wobble at 2 to 6 Hz, the same angle near or far. renderShot applies it to every
 *  shot at the shot's `hand` (mill: the reference's frame-to-frame jitter is 0.5 to 2.5% of the frame's width). */
function handheld(c: Cam, t: number, k = 1) {
  const d = c.pos.distanceTo(c.tgt);
  const a = 0.006 * k;
  const yaw = (noise1(t * 2.4, 21) + 0.6 * noise1(t * 5.5, 22)) * a;
  const pitch = (noise1(t * 2.2, 23) + 0.6 * noise1(t * 4.7, 24)) * a * 0.8;
  const fw = c.tgt.clone().sub(c.pos).normalize();
  const r = fw.clone().cross(V(0, 1, 0)).normalize();
  const u = r.clone().cross(fw).normalize();
  c.tgt = c.tgt.clone().addScaledVector(r, yaw * d).addScaledVector(u, pitch * d);
  c.roll = (c.roll ?? 0) + noise1(t * 1.2, 25) * 0.005 * k;
  return c;
}

// ---------------------------------------------------------------- the word times we cut on (YOURS: your words)
const WORDS = words as Word[];
/** When the nth saying of a word starts, in words.json. It throws if the word isn't there: after a new script or take,
 *  fix W and every shot follows (each shot's a, b and action times come from W, never from raw seconds). */
function at(w: string, n = 0) {
  const hit = WORDS.filter((x) => x.w === w)[n];
  if (!hit) throw new Error(`starter: "${w}" (#${n}) is not in words.json: update W in film.ts`);
  return hit.s;
}
const W = {
  open: 0,
  getaway: at('getaway'),
  bank: at('bank'),
  one: at('one'),
  never: at('never'),
  crew: at('The'),
  laughed: at('laughed'),
  jumps: at('jumps'),
  pops: at('pops'),
  swerve: at('swerve'),
  dontStop: at("Don't"),
  tire: at('What', 1),
  dont2: at("Don't", 1),
  stop2: at('Stop'),
  today: at('So'),
  four: at('four'),
  dive: at('dive'),
  andFloor: at('and', 1),
  floor: at('floor'),
  star1: at('star'),
  oneStar: at('One'),
  twoStars: at('Two'),
  star2: at('stars'),
  by: at('By'),
  five: at('five'),
  heli: at('helicopter'),
  hundred: at('hundred'),
  then: at('And'),
  steps: at('steps'),
  right: at('Right'),
  two2: at('Two', 1),
  my: at('My'),
  she1: at('She'),
  she2: at('She', 1),
  pizza: at('pizza'),
  rule: at('Rule'),
  so: at('So', 1),
  a: at('A'),
  b: at('B'),
  c: at('C'),
  comment: at('Comment'),
  end: WORDS[WORDS.length - 1].e + 0.4, // round 20: 0.6 -> 0.4 (talking share)
};
/** The music's beats in film time (beats.json: Pajero Chase, added in the apps starting at 0:02, 123 bpm, librosa).
 *  beat(t) moves a cut to the nearest beat when one is within `max` s, else leaves it on its word. */
const BEATS = beats as number[];
function beat(t: number, max = 0.25) {
  let best = t;
  for (const b of BEATS) if (Math.abs(b - t) <= max && Math.abs(b - t) < Math.abs(best - t || 9)) best = b;
  return best;
}
/** The chase cuts (12–24 s), snapped to the beat (round 1). Words keep their own times in W. */
const C = {
  today: beat(W.today), four: beat(W.four), andFloor: beat(W.andFloor), oneStar: beat(W.oneStar),
  by: beat(W.by), heli: beat(W.heli), hundred: beat(W.hundred), then: beat(W.then),
};
export const DURATION = W.end;
const FLASH = 0.4; // round 7: the flash-forward's length

/** Lip sync on the words (mill's viseme): a new mouth shape every 2 frames inside a word (1 closed smile, 2 small open,
 *  3 teeth, 4 "O"), a closed smile between. Only for a character saying the words; a narrator off screen needs none. */
function mouth(t: number) {
  for (const x of WORDS) {
    if (t < x.s - 0.03 || t >= x.e) continue;
    const k = Math.floor((t - x.s + 0.03) * 15);
    const h = Math.abs(Math.sin(k * 12.9898 + x.s * 78.233) * 43758.5453) % 1;
    return k === 0 ? 2 : h < 0.4 ? 3 : h < 0.65 ? 2 : h < 0.85 ? 4 : 1;
  }
  return 1;
}

/** The car's speed (m/s) through the film: cruising in the hook, parked at the bank, flooring it to the chase,
 *  slowing almost to a stop when he sees her, rolling again for the question. */
function speed(t: number) {
  if (t < W.today - 0.2) return 14;
  if (t < W.floor) return 0;
  if (t < W.floor + 1.2) return 32 * easeInOutCubic(remap(t, W.floor, W.floor + 1.2));
  if (t < W.then) return 32;
  // round 1 (script B): she steps off the curb, he stands on the brake and stops just short of her
  if (t < W.right) return 32 * (1 - easeOutCubic(remap(t, W.then, W.right)));
  return 0;
}
const DT = 1 / 240;
const DIST: number[] = [0];
for (let i = 1; i * DT < W.end + 1; i++) DIST.push(DIST[i - 1] + speed(i * DT) * DT);
/** Metres the car has driven by t. */
export function dist(t: number) {
  const i = Math.max(0, Math.min(DIST.length - 1, t / DT));
  const i0 = Math.floor(i);
  return lerp(DIST[i0], DIST[Math.min(DIST.length - 1, i0 + 1)], i - i0);
}
/** Round 10: the cast lurch with the car: pushed back when he floors it, thrown forward when he brakes for mom
 *  (ref: characters act; ours sat still through a 0 → 32 m/s launch and a hard stop). Metres, +z = forward. */
function jolt(t: number) {
  const a = (speed(t + 0.06) - speed(t - 0.06)) / 0.12; // m/s^2
  const z = Math.max(-0.12, Math.min(0.16, -a * 0.0035));
  return V(0, -Math.abs(z) * 0.4, z);
}
export const CARD_TIMES: CardTimes = { q: W.so, a: W.a, b: W.b, c: W.c, comment: W.comment };

const HEAD = DRIVER_HEAD;
const CREW_X = [-0.6, -0.2, 0.22, 0.62];
const crewSeat = (i: number) => V(CREW_X[i], 0.62, BACK.z - 0.05);
/** Where crook i is as he dives from the bank door into the back seat: an arc, landing on his word. */
function crewDive(i: number, t: number) {
  const t0 = W.dive - 0.35 + i * 0.32;
  const k = easeInOutSine(remap(t, t0, t0 + 0.9));
  const from = V(8.2 - i * 0.2, 0.2, -1.6 + i * 0.6);
  const p = from.lerp(crewSeat(i), k);
  p.y += Math.sin(Math.PI * k) * 1.5;
  return { p, k };
}


/** Round 19 (14 Dec): the cast act out each line (ref, all 6 reels: characters do what the line says, faces change;
 *  ours sat still while the narrator talked). on(t, a, b) is 0 outside [a, b], easing to 1 inside over `ramp` s. */
function on(t: number, a: number, b: number, ramp = 0.12) {
  return easeInOutSine(Math.max(0, Math.min(1, (t - a) / ramp, (b - t) / ramp)));
}
/** The driver's acting on top of his shot's pose: slams "never stop", shakes his head on "Don't. Stop.", leans into
 *  "floor it", hands off the wheel on "Right in front of me", yanks the wheel on "swerve", points at us on "Comment". */
function driverActs(t: number): Partial<Pose> {
  const o: Partial<Pose> = {};
  const nv = on(t, W.never - 0.05, W.crew - 0.1);
  const shake = on(t, W.dontStop, W.tire - 0.1) + on(t, W.dont2, W.today - 0.1);
  const fl = on(t, W.floor - 0.05, W.floor + 0.9);
  const rt = on(t, W.right - 0.05, W.two2 + 0.1); // round 36: hands stay up to the cut (v24: dropping them at 23.33 measured as a cut)
  const sw = on(t, W.swerve - 0.1, W.c - 0.1);
  o.lean = -0.1 * nv + 0.16 * fl - 0.14 * rt + 0.18 * sw * Math.sin((t - W.swerve) * 7);
  o.tilt = 0.16 * shake * Math.sin((t - W.dontStop) * 16) - 0.08 * nv;
  if (rt > 0.5) o.arms = 'up';
  if (sw > 0.5) o.turn = -0.55;
  if (t >= W.comment - 0.05) { o.arms = 'point'; o.turn = 0; }
  return o;
}
/** The crew's acting: rock with laughter on "The crew laughed", the talker points at the driver and hops on "jumps",
 *  everyone jumps on "pops", arms up in shock on "Right in front of me", waving at mom on "C, ... the crew". */
function crewActs(i: number, talker: number, t: number): Partial<Pose> {
  const o: Partial<Pose> = {};
  const laugh = on(t, W.laughed - 0.1, W.jumps - 0.4);
  o.lean = 0.14 * laugh * Math.sin(t * 11 + i * 1.3);
  const jp = on(t, W.jumps - 0.02, W.jumps + 0.35, 0.1);
  const pp = on(t, W.pops - 0.02, W.pops + 0.4, 0.1);
  o.bob = -55 * (i === talker ? jp : 0) - 45 * pp;
  if (i === talker && t > W.laughed + 0.3 && t < W.dont2) { o.arms = 'point'; o.lean = (o.lean ?? 0) - 0.1; }
  if (pp > 0.3) o.arms = 'up';
  return o;
}

/** A continuous camera through keyframes (from films/mill: Catmull-Rom through positions and targets, monotone-cubic
 *  timing so the speed changes smoothly). Round 22: their long takes travel place to place without a cut. */
type Key = { t: number; pos: THREE.Vector3; tgt: THREE.Vector3; fov: number };
function keyPath(keys: Key[]) {
  const n = keys.length;
  const cp = new THREE.CatmullRomCurve3(keys.map((k) => k.pos), false, 'centripetal');
  const ct = new THREE.CatmullRomCurve3(keys.map((k) => k.tgt), false, 'centripetal');
  const xs = keys.map((k) => k.t);
  const ys = keys.map((_, i) => i / (n - 1));
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m: number[] = [d[0]];
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  m.push(d[n - 2]);
  const u = (t: number) => {
    if (t <= xs[0]) return 0;
    if (t >= xs[n - 1]) return 1;
    let i = 0;
    while (t > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const q = (t - xs[i]) / h;
    const h00 = 2 * q * q * q - 3 * q * q + 1, h10 = q * q * q - 2 * q * q + q, h01 = -2 * q * q * q + 3 * q * q, h11 = q * q * q - q * q;
    return h00 * ys[i] + h10 * h * m[i] + h01 * ys[i + 1] + h11 * h * m[i + 1];
  };
  const fovAt = (t: number) => {
    if (t <= xs[0]) return keys[0].fov;
    if (t >= xs[n - 1]) return keys[n - 1].fov;
    let i = 0;
    while (t > xs[i + 1]) i++;
    return lerp(keys[i].fov, keys[i + 1].fov, easeInOutCubic((t - xs[i]) / (xs[i + 1] - xs[i])));
  };
  return (t: number): Cam => {
    const k = u(t);
    return { pos: drift(cp.getPoint(k), t), tgt: ct.getPoint(k), fov: fovAt(t) };
  };
}
/** Round 33: jump cuts. Theirs cut mostly by jumps (46.7–83.3% of cuts, measured): the same framing, a small snap on a
 *  stressed word, while the move goes on. After each time, the camera sits a little to one side (offsets add up). */
function jumps(cam: (t: number) => Cam, js: { t: number; d?: THREE.Vector3; aim?: THREE.Vector3; fov?: number }[]) {
  // round 34: reverse-video calls a cut a jump only when the two frames line up as the same picture shifted or
  // zoomed < 6% (ECC match ≥ 0.78): so a jump turns the aim and zooms a little; it barely moves the lens (no parallax)
  return (t: number): Cam => {
    const c = cam(t);
    let pos = c.pos.clone();
    let tgt = c.tgt.clone();
    let fov = c.fov ?? 40;
    for (const j of js) if (t >= j.t) { if (j.d) pos = pos.add(j.d); if (j.aim) tgt = tgt.add(j.aim); fov += j.fov ?? 0; }
    return { ...c, pos, tgt, fov };
  };
}
/** The shot list: 17 shots, every time from the words (W), joined camera moves where the place stays the same. */
function shots(L: Look): Shot[] {
  const driver = (face: Pose['face'], extra: Partial<Pose> = {}) => (t: number, f: Film) =>
    f.put('rocky', DRIVER.clone().add(jolt(t)), { face, arms: 'wheel', turn: 0.25, talk: mouth(t), ...extra, ...driverActs(t) });
  const crew = (talker: number) => (t: number, f: Film) => {
    for (let i = 0; i < 4; i++) {
      const a = crewActs(i, talker, t);
      f.put(CREWS[i], crewSeat(i).add(jolt(t)), { face: i === talker && mouth(t) > 1 ? 'smug' : 'laugh', arms: i % 2 ? 'up' : 'down', talk: i === talker ? mouth(t) : 1, ...a, bob: 6 * Math.sin(t * 14 + i) + (a.bob ?? 0) });
    }
  };
  /** Stopped in front of mom (round 1, script B): him, the crew and the bags, the heat still on, mom in the road. */
  const stopAct = (face: Pose['face'], glasses: boolean, talk?: number) => (t: number, f: Film) => {
    f.put('rocky', DRIVER.clone().add(jolt(t)), { face, arms: 'wheel', turn: 0.25, talk: talk ?? Math.min(mouth(t), 2), glasses, ...driverActs(t) });
    if (t >= W.she2 - 0.05) {
      // round 17: from "She thinks I deliver pizza" on, he wears the SLICE EXPRESS cap
      const c = f.world.cap;
      c.visible = true;
      c.position.copy(DRIVER_HEAD).add(V(0, 0.17, 0.06)).add(jolt(t));
      c.rotation.set(0.3, Math.PI, 0);
      c.scale.setScalar(1.15);
    }
    for (let i = 0; i < 4; i++) f.put(CREWS[i], crewSeat(i).add(jolt(t)), { face: 'shock', arms: on(t, W.right - 0.05, W.my) > 0.5 ? 'up' : 'down', bob: 2 * Math.sin(t * 6 + i), lean: -0.12 * on(t, W.right - 0.05, W.my) }); // no laughing now; round 19: arms up as they stop
    f.world.bags.forEach((g, i) => { g.visible = true; g.position.set(CREW_X[i], 0.62, BACK.z + 0.25); });
    f.heat(5, Math.sin(t * Math.PI * 6) > 0 ? 1 : 0);
    f.chase(t);
    const walk = on(t, W.steps - 0.1, W.right + 0.6, 0.15); // round 19: she walks, not glides
    f.put('mom', momAt(t), { face: 'laugh', arms: t < W.my ? 'bagwave' : 'bags', wave: t * 1.8, bob: -14 * walk * Math.abs(Math.sin(t * 9)), lean: 0.06 * walk * Math.sin(t * 9) });
    if (t >= W.she1 - 0.05) {
      // round 8: from "She walked six blocks to bring me lunch" she holds the lunch bag up in front of her
      f.world.lunch.visible = true;
      f.world.lunch.position.copy(momAt(t).add(V(0.0, 0.4 + 0.02 * Math.sin(t * 5), 0.3)));
      f.world.lunch.rotation.set(0, 0, 0.08 * Math.sin(t * 3));
    }
  };
  const chaseAct = (t: number, f: Film) => {
    driver('determined')(t, f);
    crew(-1)(t, f);
    f.world.bags.forEach((g, i) => { g.visible = true; g.position.set(CREW_X[i], 0.62, BACK.z + 0.25); });
    f.heat(t >= W.five ? 5 : 2, Math.sin(t * Math.PI * 6) > 0 ? 1 : 0);
    f.chase(t);
  };
  const cashAct = (t: number, f: Film) => {
          driver('smug')(t, f);
          f.world.bags.forEach((g, i) => {
            const t0 = W.bank + 0.02 + i * 0.1; // round 24: lands sooner; round 22: dropped from out of frame, after the camera is up
            const k = remap(t, t0, t0 + 0.32);
            g.visible = t >= t0;
            g.position.set(-0.55 + i * 0.37, lerp(4.4, 0.62, k * k) + (k >= 1 ? 0.06 * Math.max(0, Math.sin((t - t0 - 0.32) * 18)) * Math.exp(-(t - t0 - 0.32) * 8) : 0), BACK.z + (i % 2) * 0.12);
            g.rotation.set(0, 0, (1 - k) * (i % 2 ? 0.6 : -0.5)); // the $ towards the camera (round 24: the one-move camera comes from the front: y 0)
          });
        };
  const S: Shot[] = [
    {
      // HOOK 1: his sunglasses, close, as he starts the claim
      // round 7: the hook opens on a flash of the climax (RicksClips r4: the payoff first, 7 shots in 3 s): mom in
      // the road in front of the orange car, 0.4 s, before the story starts
      id: 'hook: flash of mom', a: W.open, b: FLASH, look: L, hand: 1.2, time: (t) => W.she1 + 0.3 + t * 0.5,
      cam: (t) => ({ pos: drift(V(0.25, 0.6, 9.6 - 1.5 * (t - W.she1)), t), tgt: V(0.6, 0.95, 3.0), fov: 40 }), // t is already the remapped time
      act: stopAct('worried', false, 1),
    },
    {
      id: 'hook: the shades', a: FLASH, b: W.getaway, look: L, hand: 0.8,
      cam: (t) => ({ pos: drift(move(t, FLASH, W.getaway, V(0.2, 1.52, 1.0), V(0.28, 1.48, 0.8)), t), tgt: HEAD.clone().add(V(-0.04, 0.02, 0)), fov: 26 }),
      act: driver('smug'),
    },
    {
      // round 22: HOOK 2–4 as ONE travelling camera (seen r4 0:06.5–0:11.0: their camera carries one move across
      // several lines, place to place, where ours cut on every line): low in front of the car on "getaway", up over the
      // windscreen looking down at the cash dropping into the back seat on "bank jobs", down to the RULE #1 card on
      // "one rule", then back to his face for "I never stop". Was three shots (two cuts).
      id: 'hook: the getaway car (one move)', a: W.getaway, b: W.crew, look: L, hand: 0.9,
      cam: keyPath([
        { t: W.getaway, pos: V(-1.7, 0.55, 7.6), tgt: V(0.2, 1.0, 0), fov: 38 },
        { t: W.bank - 0.45, pos: V(-1.3, 0.8, 5.4), tgt: V(0.1, 1.0, 0), fov: 38 },
        { t: W.bank, pos: V(-0.9, 2.4, 3.4), tgt: V(0, 0.9, -0.5), fov: 40 }, // up before the bags fall (stills: they passed the lens)
        { t: W.bank + 0.4, pos: V(-0.5, 3.0, 1.4), tgt: V(0, 0.7, BACK.z), fov: 40 },
        { t: W.one - 0.3, pos: V(-0.2, 2.85, 0.3), tgt: V(0, 0.7, BACK.z), fov: 40 } /* round 40: higher, over the pink headrests */, // round 24: closer on the landed cash, the $ readable
        { t: W.one + 0.12, pos: V(0.25, 2.45, 1.3), tgt: V(-0.36, 1.42, 0.48), fov: 40 }, // round 48: forward over the headrests before dropping to the card
        { t: W.one + 0.5, pos: V(0.45, 1.8, 1.55), tgt: V(-0.36, 1.42, 0.48), fov: 40 }, // round 23: from the right (the sun glare off the dash blew out the frame from the left)
        { t: W.never + 0.35, pos: V(0.3, 1.98, 2.45), tgt: HEAD.clone().add(V(-0.2, -0.05, 0)), fov: 38 }, // round 25: stays right of the card (v13: the glare flashed on the way back left: a cut at 3.8 s)
        { t: W.crew, pos: V(0.3, 2.0, 2.55), tgt: HEAD.clone().add(V(-0.2, -0.05, 0)), fov: 38 },
      ]),
      act: (t, f) => (t < W.bank - 0.15 ? driver('smug')(t, f) : t < W.one ? cashAct(t, f) : (cashAct(t, f), driver('determined')(t, f))),
    },
    {
      // the foil: the crew in the back seat laughs at the rule ("What if a cop jumps in front of you?")
      // round 21: runs on through his "Don't stop" (the driver-only shot cut: one cut fewer; talker quiet from there)
      id: 'crew laughs: a cop', a: W.crew, b: W.tire, look: L, hand: 1.2,
      cam: jumps((t) => ({ pos: drift(move(t, W.crew, W.tire, V(-0.15, 1.8, 0.3), V(-0.05, 1.9, 0.12)), t), tgt: V(0, 1.12, BACK.z), fov: 64 }), [
        { t: W.crew + 0.43, aim: V(0.12, -0.02, 0), fov: -1.5 }, // "laughed"
        { t: W.crew + 1.64, aim: V(-0.18, 0.02, 0), fov: -2.5 }, // "jumps"
        { t: W.dontStop, aim: V(0.1, 0, 0), fov: -1.5 }, // "Don't stop"
      ]),
      act: (t, f) => crew(t < W.dontStop ? 1 : -1)(t, f),
    },
    {
      id: 'crew laughs: a tyre', a: W.tire, b: W.dont2, look: L, hand: 1.2,
      cam: (t) => ({ pos: drift(move(t, W.tire, W.dont2, V(2.3, 1.15, -0.7), V(2.05, 1.2, -0.95)), t), tgt: V(-0.1, 1.15, BACK.z), fov: 46 }), // round 16: a new angle (was the same framing as the first crew shot)
      act: crew(2),
    },
    {
      // "Don't. Stop." : closer each word
      id: "driver: don't. stop.", a: W.dont2, b: C.today, look: L, hand: 0.5,
      // round 38: a jump on "Stop" (was a 0.35 s push-in that never counted as a cut; theirs snap on the stressed word)
      cam: jumps((t) => ({ pos: drift(V(0.28, 1.54, 1.35), t), tgt: HEAD.clone().add(V(-0.02, 0.0, 0)), fov: 32 }), [
        { t: W.stop2, aim: V(0.035, 0.01, 0), fov: -1.5 },
      ]),
      act: driver('determined'),
    },
    {
      // round 26: the bank as ONE orbit round the car (was three shots: the alarm / the crew dives in / floor it): wide
      // from the front-left with the bank's alarm on "So today the alarm screams", along the left side as the four dive
      // in, round the back to the rear-right as he floors it. A dissolve in (new place), then no cut until the heat meter.
      id: 'bank (one orbit)', a: C.today, b: C.oneStar, dissolve: true, look: L, hand: 1.2, shutterMax: 0.6,
      cam: jumps(keyPath([
        { t: C.today, pos: V(-4.6, 1.7, 9.6), tgt: V(3.2, 2.6, -1), fov: 50 },
        { t: C.four - 0.3, pos: V(-4.2, 1.9, 7.4), tgt: V(2.4, 2.0, -1), fov: 50 },
        { t: C.four + 0.5, pos: V(-4.4, 1.6, 0.5), tgt: V(1.8, 1.2, -0.8), fov: 48 },
        { t: C.andFloor - 0.2, pos: V(-3.0, 1.6, -5.2), tgt: V(1.8, 1.2, -0.6), fov: 46 },
        { t: C.andFloor + 0.4, pos: V(0.6, 1.5, -6.4), tgt: V(0, 0.95, 0.4), fov: 44 },
        { t: C.oneStar, pos: V(2.7, 1.25, -4.4), tgt: V(0, 0.95, 0.4), fov: 44 },
      ]), [
        // round 45: the orbit settles on the alarm, snapping on "alarm" and "screams" (theirs jump inside slow drifts)
        { t: W.today + 0.81, aim: V(0.35, 0.15, 0), fov: -1.5 },
        { t: W.today + 1.14, aim: V(-0.5, -0.1, 0), fov: -1.5 },
      ]),
      act: (t, f) => {
        if (t < C.four) ((t, f) => {
        f.world.bank.visible = true;
        const on = Math.sin(t * Math.PI * 7) > 0 ? 1 : 0.15;
        f.world.alarm.emissiveIntensity = 3 * on;
        f.world.alarmLight.intensity = 6 * on;
        driver('worried')(t, f);
      })(t, f);
        else if (t < C.andFloor) ((t, f) => {
        f.world.bank.visible = true;
        const on = Math.sin(t * Math.PI * 7) > 0 ? 1 : 0.15;
        f.world.alarm.emissiveIntensity = 3 * on;
        f.world.alarmLight.intensity = 6 * on;
        driver('determined')(t, f);
        for (let i = 0; i < 4; i++) {
          const { p, k } = crewDive(i, t);
          f.put(CREWS[i], p, { face: k >= 1 ? 'laugh' : 'shock', arms: k > 0 && k < 1 ? 'up' : 'bags', bob: 4 * Math.sin(t * 16 + i) });
          const g = f.world.bags[i];
          g.visible = k >= 1;
          g.position.set(CREW_X[i], 0.62, BACK.z + 0.25);
          g.rotation.z = 0;
        }
      })(t, f);
        else ((t, f) => {
        driver('determined')(t, f); f.world.bank.visible = true; // the bank stays (no pop out)
        crew(-1)(t, f);
        f.world.bags.forEach((g, i) => { g.visible = true; g.position.set(CREW_X[i], 0.62, BACK.z + 0.25); });
      })(t, f);
      },
    },
    {
      // "One star. Two stars.": our heat meter on the dash lights up, the road rushing at the windscreen
      id: 'heat meter', a: C.oneStar, b: C.by, look: L, hand: 1.4,
      cam: jumps((t) => ({ pos: drift(V(0.15, 1.78, -1.05), t, 1.5), tgt: V(0.0, 1.1, 0.4), fov: lerp(50, 43, remap(t, W.oneStar, W.by)) }), [{ t: W.star2 - 0.24, aim: V(0.12, 0.02, 0), fov: -1.5 }]), // round 1: wider, the HEAT label fits
      act: (t, f) => {
        const n = (t >= W.star1 ? 1 : 0) + (t >= W.star2 ? 1 : 0);
        f.heat(n, 0);
      },
    },
    {
      // round 25: the chase as ONE flight (was three shots: above / behind the police / the front wheel; theirs cut
      // to a new-looking frame only 2–14 times a video): from above and ahead of the car on "By Palm Boulevard", tilt up
      // to the helicopter and its searchlight on "helicopter", then swoop down to the front wheel for "a hundred and forty".
      id: 'the chase (one flight)', a: C.by, b: C.then, look: L, hand: 1.5, shutterMax: 0.6,
      cam: keyPath([
        { t: C.by, pos: V(1.4, 4.4, 10), tgt: V(0, 1.6, -6), fov: 50 },
        { t: W.heli - 0.2, pos: V(1.1, 3.7, 8.6), tgt: V(0.1, 1.8, -6), fov: 50 },
        { t: W.heli + 0.35, pos: V(0.9, 3.4, 8.0), tgt: V(0.2, 3.2, -8), fov: 52 },
        { t: C.hundred, pos: V(-0.6, 1.7, 6.6), tgt: V(0, 1.1, -2), fov: 46 },
        { t: C.hundred + 0.6, pos: V(-1.8, 0.48, 4.4), tgt: V(0.1, 0.95, 0), fov: 38 },
        { t: C.then, pos: V(-1.5, 0.5, 3.7), tgt: V(0.1, 0.95, 0), fov: 38 },
      ]),
      act: chaseAct,
    },
    // ---- round 1, script B: the rule gets tested by the one person he can't run over (cinema-skill shot rules:
    // long lens and a slow push for the step-off, shallow focus on the faces, no cut on the reveal before it lands)
    {
      // "And then... she steps off the curb.": over his shoulder, the car braking, a slow push on her (slow motion)
      id: 'she steps off the curb', a: C.then, b: W.right, dissolve: true, look: L, hand: 0.4, // round 14: the chase dissolves into the slow moment
      cam: jumps((t) => ({ pos: drift(momAt(t).add(V(0.9, 0.95, 3.2)), t, 0.5), tgt: momAt(t).add(V(-1.0, 0.75, -1.5)), fov: lerp(38, 44, easeInOutSine(remap(t, C.then, W.right))) }), [{ t: W.right - 1.13, aim: V(0.25, 0.08, 0), fov: -1.5 }]), // round 41: close on her, from ahead, the car coming in behind her (v28: she was small in the frame) // round 38's jump on "curb" undone (v27: never counted)
      act: (t, f) => { stopAct('shock', true)(t, f); (f.world.beam.material as THREE.MeshBasicMaterial).opacity *= 0.25; }, // round 50: the searchlight beam faint here (v37 20.8–22.2: its pale wedges hazed the top of the slow moment)
    },
    {
      // "Right in front of me.": his face, the brake, shades still on
      id: 'right in front of me', a: W.right, b: W.two2, look: L, hand: 0.6,
      cam: jumps((t) => ({ pos: drift(move(t, W.right, W.two2, V(0.3, 1.55, 1.45), V(0.34, 1.52, 1.1)), t), tgt: HEAD.clone().add(V(-0.02, 0.02, 0)), fov: 32 }), [{ t: W.right + 0.32, aim: V(-0.04, 0.015, 0), fov: -1 }, { t: W.right + 0.6, aim: V(0.03, -0.012, 0), fov: -1 }]),
      act: stopAct('shock', true, 4),
    },
    {
      // "Two grocery bags.": HER face, close, smiling, waving with the bags (she has no idea)
      id: 'mom close-up', a: W.two2, b: W.my, look: L, hand: 0.5, aperture: 0.6,
      cam: jumps((t) => ({ pos: drift(momAt(t).add(V(-0.35, 0.92, -1.9 + 0.4 * remap(t, W.two2, W.my))), t, 0.5), tgt: momAt(t).add(V(0, 0.86, 0)), fov: 30 }), [{ t: W.two2 + 0.28, aim: V(-0.07, 0.02, 0), fov: -1 }, { t: W.my - 0.53, aim: V(0.06, 0.02, 0), fov: -1 }]),
      act: stopAct('shock', true),
    },
    {
      // "My mom." + "She walked six blocks to bring me lunch." as ONE move (round 32; was two shots): the punch-in on
      // his face on "My", then a pull-back out through the windscreen, past her shoulder, to low and wide: her small in
      // front of the big orange car. Still looking back at the car all the way (no turn).
      id: 'my mom + lunch (one move)', a: W.my, b: W.she2, look: L, hand: 0.5,
      cam: keyPath([
        { t: W.my - 0.05, pos: V(0.3, 1.54, 1.25), tgt: HEAD.clone().add(V(-0.02, 0.02, 0)), fov: 30 },
        { t: W.my + 0.2, pos: V(0.36, 1.5, 0.85), tgt: HEAD.clone().add(V(-0.02, 0.02, 0)), fov: 30 },
        { t: W.she1 - 0.3, pos: V(0.36, 1.5, 0.9), tgt: HEAD.clone().add(V(-0.02, 0.02, 0)), fov: 30 },
        { t: W.she1 + 0.35, pos: V(-0.2, 1.95, 2.3), tgt: V(0.3, 1.2, 0.2), fov: 36 }, // up over the bonnet (stills: it ran through it)
        { t: W.she1 + 0.62, pos: V(-0.45, 2.05, 3.7), tgt: V(0.4, 1.0, 1.6), fov: 38 }, // round 51: stays above the bonnet (v38 25.8: the lens went into it)
        { t: W.she1 + 0.95, pos: V(-0.9, 1.75, 5.4), tgt: V(0.5, 0.95, 2.6), fov: 40 },
        { t: W.she1 + 1.6, pos: V(0.2, 0.55, 10.0), tgt: V(0.6, 0.95, 3.0), fov: 42 },
        { t: W.she2, pos: V(0.3, 0.6, 9.2), tgt: V(0.6, 0.95, 3.0), fov: 42 },
      ]),
      act: stopAct('worried', false, 1),
    },
    {
      // round 30: "She thinks I deliver pizza. Rule number one: never stop." as ONE camera move (was two shots joined:
      // the join measured as a cut in v15–v17, a haze switching in mid-move): his face in the SLICE EXPRESS cap, then a
      // slow drift left and back to the RULE #1 card swinging in front of him.
      id: 'the pizza cap + rule #1 (one move)', a: W.she2, b: W.so, look: L, hand: 0.5,
      cam: jumps(keyPath([
        { t: W.she2, pos: V(0.3, 1.62, 1.75), tgt: HEAD.clone().add(V(-0.02, 0.12, 0)), fov: 34 },
        { t: W.rule - 0.5, pos: V(0.34, 1.6, 1.45), tgt: HEAD.clone().add(V(-0.02, 0.12, 0)), fov: 34 },
        { t: W.rule + 0.4, pos: V(-0.45, 1.57, 2.35), tgt: V(-0.56, 1.5, 0.49), fov: 34 }, // round 42: the whole card in frame
        { t: W.so, pos: V(-0.55, 1.54, 2.05), tgt: V(-0.58, 1.52, 0.49), fov: 33 },
      ]), [{ t: W.she2 + 0.66, aim: V(0.11, 0.04, 0), fov: -1.2 }]),
      act: stopAct('worried', false, 1),
    },
    {
      // round 27: the question as ONE flight (was three shots + a join that measured as two cuts): his face on "So what
      // would you do?" → up over the car looking down → behind the car, her in the headlights, on "A, stop for her" →
      // over the right side → high in front, the open lane, on "B, swerve and keep going". Then the cut to the crew (C).
      id: 'the question (one flight)', a: W.so, b: W.comment, look: L, hand: 0.7,
      cam: (() => {
        const mom = momAt(W.a).add(V(0, 0.6, 0));
        return keyPath([
          // round 31: each quarter-turn ≥ 0.9 s (v19 strip 32.0: a 0.6 s swing round the back corner measured as cuts); round 28: round the sides at head height, never over the top (v16: looking straight down flipped the view
          // = cuts at 32.0, 32.2, 33.3)
          { t: W.so, pos: V(-0.1, 2.0, 3.0), tgt: HEAD.clone().add(V(-0.2, 0.15, 0)), fov: 44 },
          { t: W.a - 0.1, pos: V(-3.8, 2.4, 0.4), tgt: V(0, 1.1, 0), fov: 44 },
          { t: W.a + 0.55, pos: V(-0.6, 3.0, -5.0), tgt: mom, fov: 36 },
          { t: W.b + 0.65, pos: V(5.2, 3.6, -0.6), tgt: V(0, 0.9, 0), fov: 44 },
          { t: W.c - 0.1, pos: V(2.8, 5.2, 6.5), tgt: V(0, 0.5, -1.5), fov: 48 },
          // round 31: on down into the car to the crew for "C" (was its own shot: one cut fewer), still looking back
          { t: W.c + 0.6, pos: V(0.6, 2.4, 2.6), tgt: V(0, 1.4, -1.0), fov: 56 },
          { t: W.c + 1.5, pos: V(-0.12, 1.32, 0.5), tgt: V(0, 1.85, BACK.z), fov: 64 },
          { t: W.comment, pos: V(-0.08, 1.28, 0.3), tgt: V(0, 1.85, BACK.z), fov: 64 },
        ]);
      })(),
      act: (t, f) => (t >= W.c ? ((t, f) => { stopAct('worried', false, 1)(t, f); for (let i = 0; i < 4; i++) f.put(CREWS[i], crewSeat(i), { face: 'smug', arms: 'wave', wave: t * 1.6 + i * 0.3, bob: 4 * Math.sin(t * 10 + i), lean: 0.08 * Math.sin(t * 4 + i) }); f.world.bags.forEach((g) => { g.visible = false; }); })(t, f) : t < W.b ? stopAct('worried', false, 1)(t, f) : stopAct('determined', false, 1)(t, f)),
    },
    {
      // "Comment A, B or C.": back on his face, looking at us
      id: 'comment', a: W.comment, b: W.end, look: L, hand: 0.5,
      cam: jumps((t) => ({ pos: drift(move(t, W.comment, W.end, V(0.3, 1.55, 1.5), V(0.33, 1.53, 1.15)), t), tgt: HEAD.clone().add(V(-0.02, 0.02, 0)), fov: 32 }), [
        { t: W.end - 1.14, aim: V(-0.03, 0.01, 0), fov: -1.5 }, // "B" (round 33: a jump on each option)
        { t: W.end - 0.79, aim: V(-0.035, 0.01, 0), fov: -1 }, // "or" (round 47)
        { t: W.end - 0.54, aim: V(0.04, -0.01, 0), fov: -1.2 }, // "C" (a snap back out: the push-in had his face cut off)
      ]),
      act: stopAct('worried', false, 1),
    },
  ];
  joinAt(S, 'the question (one flight)', W.comment, 1.0); // round 31: the flight now ends on the crew (was 'C: the crew'); // round 18: one pull-back from the crew to his face (median shot 1.17 s, ref 1.4–1.8)
  // round 20: cuts/min 44.8 (v9) vs the reels' 16.9–39.3: three more joins, each between shots with the same cast (two more tried and undone: see REVISIONS round 20)
  joinAt(S, 'hook: the shades', W.getaway, 0.8); // pull back from his shades to the car on the boulevard
  joinAt(S, 'crew laughs: a cop', W.tire, 1.6, 0.6); // round 40: lift 0.6 over the headrests; // round 28: 1.0 -> 1.6 s (cutspots v15 7.97: peak 0.57 mid-move, too fast) // round 21: one move out of the back seat to the low side angle (both crew-only)
  return S;
}
/** Mom (round 1, script B): on the right-hand kerb as the car brakes, then she steps off it into his lane, slowly
 *  (the slow motion), ending ~2.8 m in front of the bumper where the car stops. */
function momAt(t: number) {
  const zStop = 5.0 + (dist(W.right) - dist(W.then));
  const k = easeInOutSine(remap(t, W.steps - 0.1, W.right + 0.6));
  const x = lerp(7.8, 0.9, k);
  return V(x, x > 7.05 ? 0.18 : 0, zStop - (dist(t) - dist(W.then)));
}

/** Blend two looks (or grades) k of the way from a to b: numbers, number arrays, '#rrggbb' colours and Vector3s blend,
 *  plain objects (the sky) blend field by field, everything else (envKind, the shadow box) switches at halfway. */
function blendObj(a: object, b: object, k: number): object {
  const A = a as Record<string, unknown>;
  const B = b as Record<string, unknown>;
  const o: Record<string, unknown> = { ...(k < 0.5 ? A : B) };
  for (const key of Object.keys(B)) {
    const x = A[key];
    const y = B[key];
    if (typeof x === 'number' && typeof y === 'number') o[key] = lerp(x, y, k);
    else if (Array.isArray(x) && Array.isArray(y) && key !== 'shadow') o[key] = y.map((v: number, i: number) => lerp(x[i] as number, v, k));
    else if (typeof x === 'string' && typeof y === 'string' && /^#[0-9a-f]{6}$/i.test(x) && /^#[0-9a-f]{6}$/i.test(y)) o[key] = '#' + new THREE.Color(x).lerp(new THREE.Color(y), k).getHexString();
    else if (x instanceof THREE.Vector3 && y instanceof THREE.Vector3) o[key] = x.clone().lerp(y, k).normalize();
    else if (x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x) && !(x instanceof THREE.Vector3)) o[key] = blendObj(x, y, k);
  }
  return o;
}

// ---------------------------------------------------------------- the film
type Who = 'rocky' | 'mom' | 'crew1' | 'crew2' | 'crew3' | 'crew4';
const CREWS: Who[] = ['crew1', 'crew2', 'crew3', 'crew4'];

export class Film {
  core: Core;
  scene = new THREE.Scene();
  world: World;
  sky = new Sky();
  cast: Record<Who, Actor>;
  hemi = new THREE.HemisphereLight();
  key = new THREE.DirectionalLight('#ffffff', 1);
  fog = new THREE.FogExp2('#000000', 0.01);
  env: Record<EnvKind, THREE.Texture>;
  readonly shots: Shot[];
  private folk: Actor[] = [];
  private trim: Partial<Grade>;
  private placed = new Set<Who>();
  private redraw = true;
  private curT = 0;
  private probeCams = [new THREE.PerspectiveCamera(), new THREE.PerspectiveCamera()];

  static create(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }, mode: Mode) {
    return new Film(canvas, o, mode);
  }

  private constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }, mode: Mode) {
    this.core = new Core(canvas, o);
    this.shots = shots(LOOKS[mode]);
    this.trim = TRIM[mode];
    this.env = skyLight(this.core.renderer);
    const s = this.scene;
    s.fog = this.fog;
    s.add(this.hemi, this.key, this.key.target, this.sky.mesh);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(4096, 4096);
    this.key.shadow.bias = -0.0003;
    this.key.shadow.normalBias = 0.025;
    this.key.shadow.camera.near = 1;
    this.key.shadow.camera.far = 140;
    
    this.world = buildWorld(s);
    // YOURS: the cast. Design your own (engine.md, "The cast"): colours, hat, hair, height, extras and a seed
    this.cast = {
      // the narrator: grey fur, a teal palm-print shirt, sunglasses (ours: brand-orange car, teal shirt, pink lenses)
      rocky: new Actor({ fur: '#8e8c9c', furLight: '#eeeaf2', shirt: '#1fb5a8', print: '#ffd84a', glasses: true, height: 1.25, seed: 31 }),
      // mom: lighter fur, a pink headscarf, a lilac cardigan, two grocery bags
      mom: new Actor({ fur: '#a8a4b4', furLight: '#f6f2f8', shirt: '#b8a8ff', print: '#ffffff', scarf: '#ff9ec0', height: 1.15, seed: 41 }),
      // the crew: four crooks in striped tees and knit beanies
      crew1: new Actor({ fur: '#6a6878', furLight: '#dcd8e4', shirt: '#2a2430', print: '#f4f0e8', beanie: '#e0301e', height: 1.1, seed: 51 }),
      crew2: new Actor({ fur: '#8a7a6a', furLight: '#efe4d8', shirt: '#3a4a8a', beanie: '#1fb5a8', height: 1.15, seed: 52 }),
      crew3: new Actor({ fur: '#5a5a66', furLight: '#d8d4e0', shirt: '#2a2430', print: '#ff9500', beanie: '#ffd84a', height: 1.05, seed: 53 }),
      crew4: new Actor({ fur: '#7a7a8a', furLight: '#e8e4ee', shirt: '#4a2a3a', beanie: '#7a5aff', height: 1.12, seed: 54 }),
    };
    for (const a of Object.values(this.cast)) {
      s.add(a.mesh, a.blob);
      a.hide();
    }
    // townsfolk: the same raccoon rig in other colours, standing on the sidewalks (owner, 8 Dec: "life on the street")
    const furs = ['#8e8c9c', '#a08a70', '#7a7a8a', '#b09a88', '#6a6878'];
    const shirts = ['#ff4f8a', '#ffd84a', '#7a5aff', '#4fe08a', '#ff7a2a', '#3ad0ff', '#ffffff'];
    this.folk = this.world.walkers.map((_, i) => {
      const a = new Actor({ fur: furs[i % furs.length], furLight: '#eeeaf2', shirt: shirts[(i * 3) % shirts.length], print: i % 2 ? '#ffffff' : undefined, glasses: i % 3 === 0, scarf: i % 7 === 3 ? '#ff9ec0' : undefined, height: 1.0 + (i % 4) * 0.08, seed: 100 + i });
      s.add(a.mesh, a.blob);
      a.hide();
      return a;
    });
    this.core.collect(s); // last: every mesh built so far gets its normal material for the ink pass
  }

  /** Place a character with its feet at p, facing the camera, in a Pose (engine/cast.ts: face, arms, turn, walk, talk). */
  put(who: Who, p: THREE.Vector3, pose: Pose, flip = false) {
    const a = this.cast[who];
    a.place(p.x, p.y, p.z, this.core.camera, flip);
    if (this.redraw) a.draw(this.alive(who, pose)); // drawn once a frame, not per motion-blur subframe
    this.placed.add(who);
  }

  private heatKey = '';
  /** The heat meter: n stars lit, flashing when full (redrawn only when it changes). */
  heat(n: number, flash: number) {
    const k = `${n}/${flash}`;
    if (k !== this.heatKey) {
      this.heatKey = k;
      this.world.drawHeat(n, flash);
    }
  }

  /** The chase: two police cars behind, lights flashing; the helicopter above them, its searchlight on our car. */
  chase(t: number) {
    const w = this.world;
    w.police.forEach((p, i) => {
      p.car.visible = true;
      p.car.position.set(i ? 1.8 : -1.6, 0, -(i ? 16 : 9) + 1.5 * Math.sin(t * 1.3 + i * 2));
      p.car.rotation.y = 0.05 * Math.sin(t * 2.1 + i);
      const on = Math.sin(t * Math.PI * 6 + i * 1.5) > 0;
      p.red.emissiveIntensity = on ? 4 : 0.3;
      p.blue.emissiveIntensity = on ? 0.3 : 4;
    });
    const h = V(2.5 + 0.8 * Math.sin(t * 0.7), 10 + 0.5 * Math.sin(t * 1.1), -11 + 1.2 * Math.sin(t * 0.5));
    w.heli.visible = true;
    w.heli.position.copy(h);
    w.heli.rotation.set(0.25, 0.15 * Math.sin(t * 0.6), 0.05 * Math.sin(t * 0.9));
    w.rotor.rotation.y = t * 40;
    const target = V(0.1, 0, 0.2);
    const len = h.distanceTo(target);
    w.beam.visible = w.spot.visible = true;
    w.beam.scale.set(1, len, 1);
    w.beam.position.copy(h).lerp(target, 0.5);
    w.beam.quaternion.setFromUnitVectors(V(0, 1, 0), h.clone().sub(target).normalize());
    w.spot.position.set(target.x, 0.03, target.z);
    // round 30: the beam fades when the lens is at or inside its cone (v15–v17: close to the car the camera looked
    // through the cone's wall and the whole frame washed pale; crossing the wall measured as a cut at 28.97 s)
    const cp = this.core.camera.position;
    const axis = target.clone().sub(h);
    const u = Math.min(1, Math.max(0, cp.clone().sub(h).dot(axis) / axis.lengthSq()));
    const r = 2.2 * u; // the cone's radius at that height
    const d = cp.distanceTo(h.clone().add(axis.multiplyScalar(u)));
    (w.beam.material as THREE.MeshBasicMaterial).opacity = 0.16 * smoothstep(r + 0.5, r + 4.5, d); // round 37: wider (v25 stills 33.6: still pale from 5 m)
  }

  /** Nobody is ever still: a slow sway, breathing and a blink every 3.2 s, each actor on his own phase. */
  private alive(who: Who, pose: Pose): Pose {
    const T = this.curT;
    const ph = 1.7 * (Object.keys(this.cast).indexOf(who) + 1);
    const closed = pose.face === 'laugh';
    return {
      ...pose,
      tilt: (pose.tilt ?? 0) + 0.05 * Math.sin(T * 1.6 + ph) + 0.02 * Math.sin(T * 3.3 + 2 * ph),
      lean: (pose.lean ?? 0) + 0.02 * Math.sin(T * 1.05 + 3 * ph),
      bob: (pose.bob ?? 0) + 2.5 * Math.sin(T * 2.3 + ph) + 3 * Math.sin(T * 17 + ph), // + the road's rumble
      blink: pose.blink || (!closed && (T + ph * 0.61) % 3.2 < 0.09),
    };
  }

  /** The shots on screen at t and their weights (two during a dissolve). */
  private shotsAt(t: number): [Shot, number][] {
    const out: [Shot, number][] = [];
    const S = this.shots;
    for (let i = 0; i < S.length; i++) {
      const s = S[i];
      const inD = s.dissolve ? D / 2 : 0;
      const outD = S[i + 1]?.dissolve ? D / 2 : 0;
      if (t < s.a - inD || t >= s.b + outD) continue;
      let w = 1;
      if (inD > 0 && t < s.a + inD) w = remap(t, s.a - inD, s.a + inD);
      if (outD > 0 && t > s.b - outD) w = Math.min(w, 1 - remap(t, s.b - outD, s.b + outD));
      if (w > 0.001) out.push([s, w]);
    }
    if (!out.length) out.push([S[S.length - 1], 1]);
    return out;
  }

  private setLook(look: Look, cam: Cam) {
    const s = this.scene;
    this.hemi.color.set(look.hemiSky);
    this.hemi.groundColor.set(look.hemiGround);
    this.hemi.intensity = look.hemi;
    s.environment = this.env[look.envKind];
    s.environmentIntensity = look.env;
    this.key.color.set(look.keyColor);
    this.key.intensity = look.key;
    const [cx, cz, half] = look.shadow;
    this.key.target.position.set(cx, 0, cz);
    this.key.position.set(cx, 0, cz).addScaledVector(look.keyDir, 60);
    const sc = this.key.shadow.camera;
    if (sc.right !== half) {
      sc.left = sc.bottom = -half;
      sc.right = sc.top = half;
      sc.updateProjectionMatrix();
    }
    this.fog.color.set(look.fog);
    this.fog.density = look.fogDensity;
    const u = this.sky.mat.uniforms;
    const k = look.sky;
    u.uTop.value.set(k.top);
    u.uHorizon.value.set(k.horizon);
    u.uBottom.value.set(k.bottom);
    u.uCloudCol.value.set(k.cloudCol);
    [u.uClouds.value, u.uStars.value, u.uMoon.value, u.uBands.value, u.uRanges.value] = [k.clouds, k.stars, k.moon, k.bands, 0];
    this.sky.mesh.position.copy(cam.pos); // the dome follows the camera: it's at infinity
    // the set's practicals: neon and shop windows glow with Look.lamp
    for (const m of this.world.neon) m.emissiveIntensity = 1.6 * look.lamp;
    for (const a of Object.values(this.cast)) {
      (a.colorMat.uniforms.uTint.value as THREE.Color).setRGB(...look.tint);
      (a.colorMat.uniforms.uRim.value as THREE.Color).setRGB(0.35, 0.18, 0.05); // the low sun's warm rim
    }
    for (const a of this.folk) (a.colorMat.uniforms.uTint.value as THREE.Color).setRGB(...look.tint);
  }

  /** Point a camera along a Cam (the film's camera, or a probe for the shutter). */
  private aim(q: THREE.PerspectiveCamera, c: Cam) {
    q.fov = c.fov ?? 50;
    q.updateProjectionMatrix();
    q.position.copy(c.pos);
    q.up.set(0, 1, 0);
    q.lookAt(c.tgt);
    if (c.roll) q.rotateZ(c.roll);
    q.updateMatrixWorld();
  }

  /** How far the picture moves over the shutter, in output pixels: the most-moving of 27 probe points 2.5, 5 and 15 m
   *  out along the frame's rays (mill round 64). Drives the adaptive shutter and the number of subframes. */
  private shutterPx(shot: Shot, t0: number, t1: number) {
    const { W: w, H } = this.core;
    const [a, b] = this.probeCams;
    for (const [q, tt] of [[a, t0], [b, t1]] as [THREE.PerspectiveCamera, number][]) {
      q.aspect = w / H;
      this.aim(q, handheld(shot.cam(tt), tt, shot.hand ?? 1));
    }
    let px = 0;
    for (const nx of [-0.8, 0, 0.8])
      for (const ny of [-0.8, 0, 0.8])
        for (const d of [2.5, 5, 15]) {
          const v = V(nx, ny, 0.5).unproject(a).sub(a.position).normalize().multiplyScalar(d).add(a.position);
          const p0 = v.clone().project(a);
          const p1 = v.clone().project(b);
          if (Math.abs(p1.z) <= 1) px = Math.max(px, Math.hypot(((p1.x - p0.x) * w) / 2, ((p1.y - p0.y) * H) / 2));
        }
    return px;
  }

  private renderShot(shot: Shot, t: number, weight: number) {
    if (shot.time) t = shot.time(t); // round 7: flash-forward
    // a thumbnail can set its own fixed camera (Film.tsx's `thumbCam` prop); unset for the film
    const tc = (globalThis as { __thumbCam?: { pos: number[]; tgt: number[]; fov: number } | null }).__thumbCam;
    // a joined shot: the part on screen for the action, lens and handheld; inside the move, the two looks blended
    const bl = this.blendAt(shot, t);
    const p: Shot = { ...(shot.part ? shot.part(t) : shot), look: bl.look, aperture: bl.aperture };
    const cam = tc ? { pos: V(tc.pos[0], tc.pos[1], tc.pos[2]), tgt: V(tc.tgt[0], tc.tgt[1], tc.tgt[2]), fov: tc.fov } : handheld(shot.cam(t), t, p.hand ?? 1);
    this.aim(this.core.camera, cam); // before act: put() turns the cast to face this camera
    this.placed.clear();
    this.curT = t;
    const w = this.world;
    const d = dist(t);
    w.street.position.z = -(d % BLOCK); // the town slides past the car; identical blocks, so the wrap doesn't show
    const v = speed(t);
    w.rule.rotation.z = (0.12 * Math.sin(t * 3.1) + 0.05 * Math.sin(t * 7.3)) * (v > 1 ? 1 : 0.3);
    w.rule.rotation.x = 0.1 + 0.06 * Math.sin(t * 2.3);
    w.wheel.rotation.z = 0.08 * Math.sin(t * 1.3);
    // reset the shot-only props: each shot's act turns on what it shows
    w.bank.visible = false;
    w.alarmLight.intensity = 0;
    w.cap.visible = false;
    w.cap.position.set(-0.5, 1.0, 0.38); w.cap.rotation.set(0, -0.5, 0); w.cap.scale.setScalar(1);
    w.lunch.visible = false;
    for (const g of w.bags) g.visible = false;
    for (const pc of w.police) pc.car.visible = false;
    w.heli.visible = w.beam.visible = w.spot.visible = false;
    // oncoming traffic in the other lane, at their own speed, wrapping between 50 m ahead and 110 m behind
    // round 43: parked cars along the kerb hide while within 3 m of the lens (v30 21.9 s: the camera following mom ran
    // through a parked red car = two cuts)
    {
      const cp = this.core.camera.position;
      const wp = new THREE.Vector3();
      for (const pc of w.parked) {
        pc.visible = true;
        pc.getWorldPosition(wp);
        pc.visible = !(Math.abs(wp.z - cp.z) < 3.2 && Math.abs(wp.x - cp.x) < 1.6);
      }
    }
    for (const [i, c] of w.traffic.entries()) {
      const z = c.z0 - d - 12 * (1 + 0.15 * i) * t;
      c.car.position.z = ((((z + 110) % 160) + 160) % 160) - 110;
      // round 20: a car never drives through the lens (v9 0:13.95: a purple car filled the frame for 3 frames on "bags",
      // the bank shot's camera stands in the oncoming lane). Hidden while it is within 6 m of the camera along the road.
      const cp = this.core.camera.position;
      c.car.visible = !(Math.abs(c.car.position.z - cp.z) < 6 && Math.abs(c.car.position.x - cp.x) < 2.5);
    }
    // townsfolk: stand them up facing the camera, each with an idle pose; skip ones behind the camera
    const faces = ['neutral', 'smug', 'laugh', 'worried', 'shock'] as const;
    const cz = this.core.camera.position.z;
    for (const [i, a] of this.folk.entries()) {
      const p0 = w.walkers[i].clone();
      p0.z += w.street.position.z;
      // round 1: nobody stands next to mom (a passer-by in shades read as the driver)
      const nearMom = t >= C.then - 0.1 && p0.distanceTo(momAt(t)) < 3;
      if (nearMom || Math.abs(p0.z - cz) < 1.5 || p0.distanceTo(this.core.camera.position) < 5 || p0.z < -120 || p0.z > 120) {
        a.hide();
        continue;
      }
      a.place(p0.x, p0.y, p0.z, this.core.camera);
      if (this.redraw) a.draw({ face: faces[i % faces.length], arms: i % 4 === 1 ? 'wave' : i % 6 === 2 ? 'bags' : 'down', wave: t * 1.5 + i, bob: 3 * Math.sin(t * 2 + i) });
    }
    p.act?.(t, this);
    for (const k of Object.keys(this.cast) as Who[]) if (!this.placed.has(k)) this.cast[k].hide();
    this.sky.mat.uniforms.uTime.value = t; // the clouds drift
    this.setLook(p.look, cam);
    this.scene.updateMatrixWorld();
    this.core.view(this.scene, weight, {
      clear: new THREE.Color(p.look.clear),
      ink: p.look.ink,
      inkFar: 60,
      bloom: p.look.bloom,
      bloomThreshold: p.look.bloomThreshold,
      focus: p.focus ? p.focus(t) : cam.pos.distanceTo(cam.tgt),
      aperture: p.aperture ?? 0,
    });
  }

  /** The look at t: a plain shot's own; inside a join's move, the two parts' looks blended (numbers, colours,
   *  directions and the sky), so the light never switches in one frame (the detector counts that as a cut). */
  private blendAt(s0: Shot, t: number): { look: Look; aperture: number } {
    const m = s0.mix ? s0.mix(t) : null;
    if (!m) {
      const x = s0.part ? s0.part(t) : s0;
      return { look: x.look, aperture: x.aperture ?? 0 };
    }
    const a = this.blendAt(m.A, t);
    const b = this.blendAt(m.B, t);
    return { look: blendObj(a.look, b.look, m.k) as Look, aperture: lerp(a.aperture, b.aperture, m.k) };
  }

  /** Draw the frame at t seconds. quality 0: one subframe (stills, previews); 1: each shot's motion blur. */
  frame(t: number, fps: number, quality: number) {
    const shots = this.shotsAt(t);
    // a dissolve's two shots go into two accumulators, are graded on their own and mixed on screen (mill round 79)
    const two = shots.length === 2;
    this.core.begin();
    shots.forEach(([shot, w], li) => {
      this.core.setLayer(two ? li : 0);
      let n = quality > 0 ? shot.blur ?? 2 : 1;
      // the adaptive shutter (mill rounds 91 and 109): 0.15 of a frame on slow moves rising to 0.3 on fast ones (25 to
      // 70 px a frame), so drifts stay crisp and whips streak; enough subframes to sit at most 5 px apart (up to 24)
      const fast = shot.shutter === undefined && quality > 0 ? smoothstep(25, 70, this.shutterPx(shot, t - 0.5 / fps, t + 0.5 / fps)) : 0;
      const shutter = Math.min(shot.shutterMax ?? 1, shot.shutter ?? lerp(0.15, 0.3, fast)) / fps;
      if (n > 1) n = Math.max(n, Math.min(24, Math.ceil(this.shutterPx(shot, t - shutter / 2, t + shutter / 2) / 5)));
      for (let s = 0; s < n; s++) {
        this.redraw = s === 0;
        this.renderShot(shot, n > 1 ? t + ((s + 0.5) / n - 0.5) * shutter : t, (two ? 1 : w) / n);
      }
    });
    this.core.setLayer(0);
    const gradeOf = (s0: Shot): Grade => {
      const m = s0.mix ? s0.mix(t) : null;
      if (m) return blendObj(gradeOf(m.A), gradeOf(m.B), m.k) as Grade; // inside a join's move the grade travels too
      const s = s0.part ? s0.part(t) : s0;
      const g: Grade = { ...DEFAULT_GRADE, ...s.look.grade, ...(s.grade ? s.grade(t) : {}) };
      for (const k of ['exposure', 'gamma', 'lift', 'contrast', 'sat'] as const) g[k] = (g[k] ?? 1) * (this.trim[k] ?? 1);
      return g;
    };
    if (two) {
      const [[s0, w0], [s1, w1]] = shots;
      this.core.finish(gradeOf(s0), gradeOf(s1), w1 / Math.max(1e-6, w0 + w1));
    } else this.core.finish(gradeOf(shots[0][0]));
  }

  dispose() {
    this.core.dispose();
  }
}
