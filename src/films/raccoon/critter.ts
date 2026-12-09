// Our raccoon cast: a cartoon animal drawn on a 2D canvas and stood in the 3D world as a billboard, the same way the
// kit's Actor works (so it fogs, tints and inks with the set), but our own design: a wedge-shaped raccoon head with
// cheek fluff, a black mask, round ears, a ringed tail and a loud shirt. No round white head, no stick limbs: the
// reference's cast is not copied (handoff 8 Dec: "no round-head stick-figure look-alike").
import * as THREE from 'three';
import { rng } from '../../engine/util';

export type CFace = 'neutral' | 'smug' | 'laugh' | 'shock' | 'worried' | 'determined';
export type CArms = 'wheel' | 'down' | 'up' | 'wave' | 'bags' | 'point' | 'bagwave';

export interface CritterSpec {
  fur: string; // body grey
  furLight: string; // brows, muzzle, chest
  shirt: string;
  print?: string; // palm-leaf print on the shirt
  height?: number; // metres, feet to ear tips
  glasses?: boolean; // sunglasses by default
  scarf?: string; // mom's headscarf
  beanie?: string; // the crew's knit caps
  seed?: number;
}
export interface CPose {
  face: CFace;
  arms?: CArms;
  talk?: number; // 1 closed, 2 small open, 3 wide, 4 "O"
  turn?: number; // -1..1
  look?: number;
  bob?: number;
  tilt?: number;
  lean?: number;
  blink?: boolean;
  glasses?: boolean; // overrides the spec
  wave?: number; // wave phase
}

const INK = '#17121a';
const W = 512;
const H = 1024;
const RES = 2;
const FEET = 1000;
const TOP = 150; // ear tips
const vert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export class Critter {
  readonly mesh: THREE.Mesh;
  readonly blob: THREE.Mesh;
  readonly colorMat: THREE.ShaderMaterial;
  readonly normalMat: THREE.ShaderMaterial;
  readonly height: number;
  private ctx: CanvasRenderingContext2D;
  private tex: THREE.CanvasTexture;
  private last = '';
  private fluff: number[];

  constructor(readonly spec: CritterSpec) {
    const cv = document.createElement('canvas');
    cv.width = W * RES;
    cv.height = H * RES;
    this.ctx = cv.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 8;
    this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.height = (spec.height ?? 1.2) * (H / (FEET - TOP));
    const width = this.height * (W / H);
    const geo = new THREE.PlaneGeometry(width, this.height);
    geo.translate(0, this.height / 2 - this.height * ((H - FEET) / H), 0);
    this.colorMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.tex }, uTint: { value: new THREE.Color(1, 1, 1) }, uRim: { value: new THREE.Color(0, 0, 0) } },
      vertexShader: vert,
      fragmentShader: /* glsl */ `uniform sampler2D map; uniform vec3 uTint; uniform vec3 uRim; varying vec2 vUv;
        void main(){ vec4 c = texture2D(map, vUv); if (c.a < 0.5) discard;
          float rim = smoothstep(0.55, 0.95, vUv.x);
          gl_FragColor = vec4(c.rgb * uTint + uRim * rim * c.rgb, 1.0); }`,
      side: THREE.DoubleSide,
    });
    this.normalMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.tex } },
      vertexShader: vert,
      fragmentShader: /* glsl */ `uniform sampler2D map; varying vec2 vUv; void main(){ if (texture2D(map, vUv).a < 0.5) discard; gl_FragColor = vec4(0.5, 0.5, 1.0, 1.0); }`,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.colorMat);
    this.mesh.userData.normalMaterial = this.normalMat;
    this.mesh.castShadow = true;
    this.mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.tex, alphaTest: 0.5 });
    const bc = document.createElement('canvas');
    bc.width = bc.height = 128;
    const b = bc.getContext('2d')!;
    const gr = b.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(10,8,14,0.5)');
    gr.addColorStop(1, 'rgba(10,8,14,0)');
    b.fillStyle = gr;
    b.fillRect(0, 0, 128, 128);
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.9, width * 0.4), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bc), transparent: true, depthWrite: false }));
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.layers.set(1);
    const r = rng(spec.seed ?? 5);
    this.fluff = Array.from({ length: 16 }, () => r());
  }

  place(x: number, y: number, z: number, camera: THREE.Camera, flip = false) {
    this.mesh.position.set(x, y, z);
    this.blob.position.set(x, y + 0.02, z + 0.03);
    const c = camera.position;
    this.mesh.rotation.set(0, Math.atan2(c.x - x, c.z - z), 0);
    this.mesh.scale.x = flip ? -1 : 1;
    this.mesh.visible = true;
    this.blob.visible = true;
  }

  hide() {
    this.mesh.visible = false;
    this.blob.visible = false;
    this.mesh.position.set(0, -500, 0);
  }

  private ink(w = 11) {
    const c = this.ctx;
    c.strokeStyle = INK;
    c.lineWidth = w;
    c.stroke();
  }

  draw(p: CPose) {
    const key = JSON.stringify(p);
    if (key === this.last) return;
    this.last = key;
    const c = this.ctx;
    const s = this.spec;
    c.setTransform(RES, 0, 0, RES, 0, 0);
    c.clearRect(0, 0, W, H);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.save();
    c.translate(W / 2, p.bob ?? 0);
    c.translate(0, FEET);
    c.rotate(p.lean ?? 0);
    c.translate(0, -FEET);
    const turn = p.turn ?? 0;
    const arms = p.arms ?? 'down';

    // ---- the tail: ringed, curling up behind at the right
    c.save();
    c.beginPath();
    c.moveTo(70, 860);
    c.bezierCurveTo(200, 900, 250, 760, 205, 640);
    c.lineWidth = 64;
    c.strokeStyle = INK;
    c.stroke();
    c.lineWidth = 46;
    c.strokeStyle = s.fur;
    c.stroke();
    c.setLineDash([26, 22]);
    c.strokeStyle = '#2a2430';
    c.stroke();
    c.restore();

    // ---- legs: short, furry, dark paws
    for (const sd of [-1, 1]) {
      c.beginPath();
      c.moveTo(sd * 70, 800);
      c.quadraticCurveTo(sd * 84, 900, sd * 72, 975);
      c.lineWidth = 62;
      c.strokeStyle = INK;
      c.stroke();
      c.lineWidth = 44;
      c.strokeStyle = s.fur;
      c.stroke();
      c.fillStyle = '#2a2430';
      c.beginPath();
      c.ellipse(sd * 80, 985, 44, 20, 0, 0, Math.PI * 2);
      c.fill();
      this.ink(8);
    }

    // ---- the torso: a loud short-sleeved shirt over a pear-shaped body
    const torso = () => {
      c.beginPath();
      c.moveTo(-95, 560);
      c.bezierCurveTo(-150, 600, -150, 760, -118, 830);
      c.quadraticCurveTo(0, 860, 118, 830);
      c.bezierCurveTo(150, 760, 150, 600, 95, 560);
      c.quadraticCurveTo(0, 535, -95, 560);
      c.closePath();
    };
    torso();
    c.fillStyle = s.shirt;
    c.fill();
    c.save();
    torso();
    c.clip();
    // the print: palm leaves, the light from the upper left
    if (s.print) {
      const r = rng(s.seed ?? 5);
      c.fillStyle = s.print;
      for (let i = 0; i < 16; i++) {
        const x = -150 + r() * 300;
        const y = 560 + r() * 280;
        c.save();
        c.translate(x, y);
        c.rotate(r() * 6.28);
        for (let k = -2; k <= 2; k++) {
          c.beginPath();
          c.ellipse(0, -16, 7, 20, k * 0.5, 0, Math.PI * 2);
          c.fill();
        }
        c.restore();
      }
    }
    const g = c.createLinearGradient(-150, 560, 150, 840);
    g.addColorStop(0, 'rgba(255,255,255,0.22)');
    g.addColorStop(0.6, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(40,10,60,0.35)');
    c.fillStyle = g;
    c.fillRect(-160, 530, 320, 340);
    // the open collar and a light chest
    c.fillStyle = s.furLight;
    c.beginPath();
    c.moveTo(-40, 548);
    c.lineTo(0, 640);
    c.lineTo(40, 548);
    c.fill();
    c.restore();
    torso();
    this.ink(12);
    c.beginPath();
    c.moveTo(-58, 552);
    c.lineTo(-20, 600);
    c.moveTo(58, 552);
    c.lineTo(20, 600);
    this.ink(8);

    // ---- arms (fur, dark paws)
    const arm = (sd: number, hx: number, hy: number, ex: number, ey: number) => {
      c.beginPath();
      c.moveTo(sd * 112, 600);
      c.quadraticCurveTo(ex, ey, hx, hy);
      c.lineWidth = 50;
      c.strokeStyle = INK;
      c.stroke();
      c.lineWidth = 32;
      c.strokeStyle = s.fur;
      c.stroke();
      // the sleeve
      c.beginPath();
      c.ellipse(sd * 120, 612, 40, 34, sd * 0.5, 0, Math.PI * 2);
      c.fillStyle = s.shirt;
      c.fill();
      this.ink(9);
      c.beginPath();
      c.ellipse(hx, hy, 26, 22, 0, 0, Math.PI * 2);
      c.fillStyle = '#2a2430';
      c.fill();
      this.ink(7);
    };
    const wv = Math.sin((p.wave ?? 0) * Math.PI * 2);
    for (const sd of [-1, 1]) {
      if (arms === 'wheel') arm(sd, sd * 120, 735, sd * 175, 690);
      else if (arms === 'up') arm(sd, sd * 190, 330, sd * 200, 470);
      else if (arms === 'wave' && sd > 0) arm(sd, 205 + 25 * wv, 360, 220, 520);
      else if (arms === 'point' && sd > 0) arm(sd, 235, 520, 200, 560);
      else if (arms === 'bagwave' && sd > 0) arm(sd, 205 + 25 * wv, 360, 220, 520);
      else if (arms === 'bags' || arms === 'bagwave') {
        arm(sd, sd * 150, 760, sd * 170, 690);
        // a paper grocery bag held at the hip
        c.beginPath();
        c.rect(sd * 150 - 50, 730, 100, 120);
        c.fillStyle = '#d8b27a';
        c.fill();
        this.ink(8);
        for (let i = 0; i < 3; i++) {
          c.beginPath();
          c.ellipse(sd * 150 - 25 + i * 24, 728, 16, 22, 0, 0, Math.PI * 2);
          c.fillStyle = ['#6fbf4a', '#ff7a2a', '#f4e04a'][i];
          c.fill();
          this.ink(5);
        }
      } else arm(sd, sd * 140, 800, sd * 160, 700);
    }

    // ---- the head: a wedge (wide cheeks, a narrow muzzle), not a round ball
    c.save();
    c.translate(turn * 14, 0);
    c.rotate(p.tilt ?? 0);
    const hx = turn * 12;
    // ears
    for (const sd of [-1, 1]) {
      c.beginPath();
      c.ellipse(sd * 108, 238, 46, 54, sd * 0.35, 0, Math.PI * 2);
      c.fillStyle = s.fur;
      c.fill();
      this.ink(11);
      c.beginPath();
      c.ellipse(sd * 106, 246, 24, 30, sd * 0.35, 0, Math.PI * 2);
      c.fillStyle = '#3a2f3a';
      c.fill();
    }
    const head = () => {
      c.beginPath();
      c.moveTo(-118, 262);
      c.quadraticCurveTo(0, 205, 118, 262);
      // cheek fluff: zig-zags out to the right and left
      c.quadraticCurveTo(160, 330, 168, 395);
      c.lineTo(150 + this.fluff[0] * 10, 412);
      c.lineTo(170, 430);
      c.lineTo(140, 446);
      c.quadraticCurveTo(80, 520, 24 + hx, 540);
      c.quadraticCurveTo(0 + hx, 548, -24 + hx, 540);
      c.quadraticCurveTo(-80, 520, -140, 446);
      c.lineTo(-170, 430);
      c.lineTo(-150 - this.fluff[1] * 10, 412);
      c.lineTo(-168, 395);
      c.quadraticCurveTo(-160, 330, -118, 262);
      c.closePath();
    };
    head();
    c.fillStyle = s.fur;
    c.fill();
    c.save();
    head();
    c.clip();
    // light brows, the mask, the light muzzle
    c.fillStyle = s.furLight;
    for (const sd of [-1, 1]) {
      c.beginPath();
      c.ellipse(sd * 58 + hx, 318, 50, 22, sd * -0.25, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = '#211b25';
    c.beginPath();
    c.moveTo(-175, 360);
    c.quadraticCurveTo(-80, 330, hx, 372);
    c.quadraticCurveTo(80, 330, 175, 360);
    c.lineTo(175, 420);
    c.quadraticCurveTo(80, 440, hx + 20, 418);
    c.lineTo(hx - 20, 418);
    c.quadraticCurveTo(-80, 440, -175, 420);
    c.closePath();
    c.fill();
    c.fillStyle = s.furLight;
    c.beginPath();
    c.ellipse(hx, 478, 74, 64, 0, 0, Math.PI * 2);
    c.fill();
    const sh = c.createLinearGradient(-170, 250, 170, 540);
    sh.addColorStop(0, 'rgba(255,255,255,0.12)');
    sh.addColorStop(0.65, 'rgba(0,0,0,0)');
    sh.addColorStop(1, 'rgba(30,10,50,0.32)');
    c.fillStyle = sh;
    c.fillRect(-180, 200, 360, 360);
    c.restore();
    head();
    this.ink(12);

    // a headscarf (mom)
    if (s.scarf) {
      c.beginPath();
      c.moveTo(-150, 330);
      c.quadraticCurveTo(-150, 190, 0, 188);
      c.quadraticCurveTo(150, 190, 150, 330);
      c.quadraticCurveTo(0, 268, -150, 330);
      c.fillStyle = s.scarf;
      c.fill();
      this.ink(10);
      c.fillStyle = 'rgba(255,255,255,0.7)';
      for (let i = 0; i < 7; i++) {
        c.beginPath();
        c.arc(-100 + i * 33, 250 + Math.abs(i - 3) * 10, 7, 0, Math.PI * 2);
        c.fill();
      }
    }

    // a knit beanie (the crew): a dome over the forehead with a ribbed band and a pompom
    if (s.beanie) {
      c.beginPath();
      c.moveTo(-150, 318);
      c.quadraticCurveTo(-155, 175, 0, 170);
      c.quadraticCurveTo(155, 175, 150, 318);
      c.closePath();
      c.fillStyle = s.beanie;
      c.fill();
      this.ink(10);
      c.beginPath();
      c.rect(-156, 292, 312, 40);
      c.fillStyle = s.beanie;
      c.fill();
      this.ink(9);
      c.strokeStyle = 'rgba(0,0,0,0.25)';
      c.lineWidth = 5;
      for (let x = -140; x <= 140; x += 22) {
        c.beginPath();
        c.moveTo(x, 296);
        c.lineTo(x, 328);
        c.stroke();
      }
      c.beginPath();
      c.arc(0, 168, 26, 0, Math.PI * 2);
      c.fillStyle = '#f4f0e8';
      c.fill();
      this.ink(8);
    }

    // eyes or sunglasses
    const glasses = p.glasses ?? s.glasses ?? false;
    const ex = 58;
    if (glasses) {
      for (const sd of [-1, 1]) {
        const lx = sd * ex + hx;
        c.beginPath();
        c.moveTo(lx - 52, 368);
        c.lineTo(lx + 52, 368);
        c.quadraticCurveTo(lx + 50, 425, lx, 428);
        c.quadraticCurveTo(lx - 50, 425, lx - 52, 368);
        c.closePath();
        const lg = c.createLinearGradient(lx - 50, 368, lx + 40, 428);
        lg.addColorStop(0, '#2a1840');
        lg.addColorStop(0.5, '#120a1e');
        lg.addColorStop(1, '#3a1d6a');
        c.fillStyle = lg;
        c.fill();
        this.ink(9);
        // the sunset in the lenses: a pink-orange stripe and a glint
        c.save();
        c.clip();
        c.fillStyle = '#ff7a3a';
        c.beginPath();
        c.moveTo(lx - 60, 412);
        c.lineTo(lx + 60, 392);
        c.lineTo(lx + 60, 402);
        c.lineTo(lx - 60, 422);
        c.fill();
        c.fillStyle = '#ff5fa2';
        c.fillRect(lx - 60, 396, 120, 5);
        c.restore();
        c.fillStyle = 'rgba(255,255,255,0.9)';
        c.beginPath();
        c.ellipse(lx - 26, 380, 13, 5, -0.4, 0, Math.PI * 2);
        c.fill();
      }
      c.beginPath();
      c.moveTo(-8 + hx, 372);
      c.lineTo(8 + hx, 372);
      this.ink(9);
      c.beginPath();
      c.moveTo(-ex - 52 + hx, 372);
      c.lineTo(-160, 362);
      c.moveTo(ex + 52 + hx, 372);
      c.lineTo(160, 362);
      this.ink(8);
    } else {
      const shock = p.face === 'shock';
      for (const sd of [-1, 1]) {
        const lx = sd * ex + hx;
        if (p.blink || p.face === 'laugh') {
          c.beginPath();
          c.moveTo(lx - 22, 396);
          c.quadraticCurveTo(lx, 380, lx + 22, 396);
          c.strokeStyle = '#e9e5e2';
          c.lineWidth = 8;
          c.stroke();
          continue;
        }
        c.beginPath();
        c.ellipse(lx, 394, shock ? 30 : 24, shock ? 34 : 26, 0, 0, Math.PI * 2);
        c.fillStyle = '#e9e5e2'; // round 4: pure white bloomed into a glare in close-ups
        c.fill();
        c.beginPath();
        c.ellipse(lx + (p.look ?? 0) * 8, 398, shock ? 9 : 12, shock ? 10 : 14, 0, 0, Math.PI * 2);
        c.fillStyle = INK;
        c.fill();
        c.fillStyle = '#ffffff';
        c.beginPath();
        c.arc(lx + (p.look ?? 0) * 8 + 4, 392, 4, 0, Math.PI * 2);
        c.fill();
      }
    }
    // brows: their angle carries the mood
    const brow = { neutral: 0, smug: 0.25, laugh: -0.1, shock: -0.35, worried: -0.4, determined: 0.35 }[p.face];
    for (const sd of [-1, 1]) {
      c.save();
      c.translate(sd * 60 + hx, glasses ? 348 : 352 - (p.face === 'shock' ? 14 : 0));
      c.rotate(sd * brow);
      c.beginPath();
      c.moveTo(-26, 0);
      c.lineTo(26, 0);
      c.strokeStyle = INK;
      c.lineWidth = 13;
      c.stroke();
      c.restore();
    }
    // the nose and the mouth
    c.fillStyle = INK;
    c.beginPath();
    c.ellipse(hx, 452, 24, 15, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.5)';
    c.beginPath();
    c.ellipse(hx - 7, 447, 8, 4, -0.3, 0, Math.PI * 2);
    c.fill();
    const talk = p.talk ?? 1;
    const my = 492;
    c.beginPath();
    if (p.face === 'laugh' || talk === 3) {
      c.moveTo(hx - 36, my - 6);
      c.quadraticCurveTo(hx, my - 2, hx + 36, my - 6);
      c.quadraticCurveTo(hx, my + 48, hx - 36, my - 6);
      c.fillStyle = '#5a1624';
      c.fill();
      this.ink(8);
      c.fillStyle = '#ff7a8a';
      c.beginPath();
      c.ellipse(hx, my + 22, 14, 8, 0, 0, Math.PI * 2);
      c.fill();
    } else if (talk === 4 || p.face === 'shock') {
      c.ellipse(hx, my + 6, 16, 20, 0, 0, Math.PI * 2);
      c.fillStyle = '#5a1624';
      c.fill();
      this.ink(8);
    } else if (talk === 2) {
      c.ellipse(hx, my + 2, 22, 11, 0, 0, Math.PI * 2);
      c.fillStyle = '#5a1624';
      c.fill();
      this.ink(8);
    } else if (p.face === 'smug' || p.face === 'determined') {
      c.moveTo(hx - 30, my);
      c.quadraticCurveTo(hx + 4, my + 12, hx + 34, my - 10);
      this.ink(8);
    } else if (p.face === 'worried') {
      c.moveTo(hx - 26, my + 8);
      c.quadraticCurveTo(hx, my - 6, hx + 26, my + 8);
      this.ink(8);
    } else {
      c.moveTo(hx - 26, my);
      c.quadraticCurveTo(hx, my + 14, hx + 26, my);
      this.ink(8);
    }
    c.restore();
    c.restore();
    this.tex.needsUpdate = true;
  }
}
