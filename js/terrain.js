// 地形：海岸・町の台地・川・森・山。1m格子の高さ配列と、材質マスクを作る
import * as THREE from 'three';
import { clamp, lerp, smooth, fbm2, noise2, noise3, cell3, rng } from './util.js';
import { stdMat, U } from './env.js';

export const W = 900, HW = W / 2, N = W + 1;
export const H = new Float32Array(N * N);
export const riverX = z => 118 + 42 * Math.sin(z * .0125 + .4) + 15 * Math.sin(z * .031 + 1);
export const riverY = z => z > 215 ? -.12 : .1 + 3.0 * smooth(215, 60, z) + 9 * smooth(80, -160, z) + 46 * smooth(-150, -440, z);
export const riverW = z => 5.2 + 1.6 * Math.sin(z * .05) + 9 * smooth(150, 235, z);
export const coastZ = x => 206 + 20 * Math.sin(x * .011 + 1) + 10 * Math.sin(x * .029) + (x < -55 && x > -175 ? -6 : 0);
export const TOWN = { x0: -172, x1: 66, z0: 42, z1: 172 };
export const SHRINE = { x: -232, z: 40, r: 26, y: 24 };
export const PORT = { x0: -168, x1: -62, z: 186 };
export const PARK = { x0: 74, x1: 114, z0: 78, z1: 107, y: 6.15, cx: 91, cz: 97.5 }; // 猫の遊園地（はじめの敷地）
export const PARK_N = { x0: 74, x1: 128, z0: 14, z1: 78 }; // 北へ広げた敷地。川べりの集会所をよけて、L字につながる
const inR = (r, x, z, m) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m;
export const POND = { x: 114.5, z: 31, a: 5.5, b: 3.8 }; // 魚の池（楕円）
export const inPark = (x, z, m = 0) => inR(PARK, x, z, m) || inR(PARK_N, x, z, m);
export const STREETS_Z = [74, 112, 150], STREETS_X = [-150, -104, -58, -12, 34];
const rect = (x, z, r, f) => { const dx = Math.max(r.x0 - x, x - r.x1, 0), dz = Math.max(r.z0 - z, z - r.z1, 0); return 1 - smooth(0, f, Math.hypot(dx, dz)); };
const parkK = (x, z, f) => Math.max(rect(x, z, PARK, f), rect(x, z, PARK_N, f));
const townY = (x, z) => 4.2 + (172 - z) * .018;

function rawH(x, z) {
  const c = coastZ(x), d = c - z; // 海岸からの距離（陸が正）
  let h = d < 0 ? -.2 + d * .055 - smooth(0, 60, -d) * 4 : lerp(-.2, 2.6, smooth(0, 34, d)) + smooth(30, 60, d) * 1.6;
  h += smooth(26, 5, Math.abs(d - 12)) * .10 * noise2(x * .3, z * .3, 3);
  const inl = smooth(60, 190, d);
  h += inl * (5 * fbm2(x * .012, z * .012, 7) + 7) * .55 + smooth(10, 60, d) * fbm2(x * .05, z * .05, 9) * .7;
  const hill = smooth(-10, -200, z);
  h += hill * (16 + 26 * (fbm2(x * .011, z * .011, 11) * .5 + .5) + fbm2(x * .06, z * .06, 12) * 2.6);
  const mt = smooth(-190, -420, z + 40 * noise2(x * .01, 0, 13));
  if (mt > 0) { let r = 0, a = 1, f = .0085; for (let i = 0; i < 5; i++) { r += a * (1 - Math.abs(noise2(x * f, z * f, 20 + i) * 1.6)); a *= .48; f *= 2.05; } h += mt * (24 + 72 * Math.max(0, r - .55)); }
  // 神社の丘
  const sd = Math.hypot(x - SHRINE.x, z - SHRINE.z); h = lerp(h, SHRINE.y + noise2(x * .2, z * .2, 5) * .04, smooth(74, SHRINE.r, sd) ** 1.25);
  // 町は平らに
  h = lerp(h, townY(x, z), rect(x, z, TOWN, 26));
  h = lerp(h, PARK.y, parkK(x, z, 7));
  if (x > PORT.x0 - 8 && x < PORT.x1 + 8 && z > 168) h = lerp(h, z < PORT.z + 1.2 ? 1.7 : -3.4, rect(x, z, { x0: PORT.x0, x1: PORT.x1, z0: 178, z1: 260 }, 7));
  // 川
  const rx = Math.abs(x - riverX(z)), rw = riverW(z), wy = riverY(z), n = noise2(x * .22, z * .22, 31);
  const bank = wy + .75 + smooth(rw, rw + 14, rx) * 1.0 + n * .16; h = lerp(bank, h, smooth(rw + 5, rw + 34, rx));
  h = lerp(h, PARK.y, parkK(x, z, 7) * smooth(rw + 10, rw + 19, rx)); // 園内は、川岸のなだらかな下りより平らさを優先する
  h = lerp(wy - .55 - .55 * smooth(rw, 0, rx) + n * .18, h, smooth(rw - 1.4, rw + 1.8, rx + n * .7));
  if (Math.abs(x - POND.x) < 8 && Math.abs(z - POND.z) < 6) h -= .66 * smooth(1.0, .74, Math.hypot((x - POND.x) / POND.a, (z - POND.z) / POND.b));
  return h;
}
export function height(x, z) {
  const u = clamp(x + HW, 0, W - 1e-3), v = clamp(z + HW, 0, W - 1e-3), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * N + i;
  return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + N] * (1 - a) + H[k + N + 1] * a) * b;
}
export const normalAt = (x, z, out, e = .8) => out.set(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)).normalize();
export const inWater = (x, z) => { const h = height(x, z); return h < 0.02 && z > 150 ? 0.02 - h : Math.abs(x - riverX(z)) < riverW(z) + 3 ? riverY(z) - h : -1; };

// 材質マスク：R草 G砂/砂利 B落ち葉 A舗装・道
export const MS = 1800, mask = new Uint8Array(MS * MS * 4);
export const PATHS = []; // [x0,z0,x1,z1,幅,種類(1:舗装 .55:土)]
const segD = (x, z, s) => { const ax = s[2] - s[0], az = s[3] - s[1], t = clamp(((x - s[0]) * ax + (z - s[1]) * az) / (ax * ax + az * az || 1)); return Math.hypot(x - s[0] - ax * t, z - s[1] - az * t); };
export async function buildTerrain(tick) {
  for (let j = 0; j < N; j++) { for (let i = 0; i < N; i++) H[j * N + i] = rawH(i - HW, j - HW); if (j % 60 === 0) await tick(j / N * .5); }
  for (const z of STREETS_Z) PATHS.push([TOWN.x0 - 4, z, z === 112 ? 190 : 60, z, z === 112 ? 5.2 : 3.6, 1]);
  for (const x of STREETS_X) PATHS.push([x, 46, x, 168, 3.0, 1]);
  const way = (pts, w, k) => { for (let i = 0; i < pts.length - 1; i++) PATHS.push([...pts[i], ...pts[i + 1], w, k]); };
  way([[-172, 74], [-190, 66], [-200, 58], [-206, 50]], 2.6, .8); way([[-150, 46], [-146, 10], [-120, -40], [-128, -90], [-90, -140], [-84, -190], [-40, -236], [-20, -290], [22, -330]], 1.7, .5);
  way([[-12, 46], [0, 6], [44, -26], [70, -70], [54, -120], [-20, -150], [-90, -140]], 1.5, .5); way([[60, 74], [69, 64], [69, 12], [70, -30], [70, -70]], 1.5, .5); way([[190, 112], [220, 90], [230, 30], [200, -40]], 1.6, .5);
  way([[34, 168], [40, 186], [60, 196]], 2, .5); way([[-58, 168], [-60, 182], [-150, 182]], 3, 1);
  way([[91, 111], [91, 102]], 3.4, 1); way([[91.5, 92.4], [92.6, 79], [95, 64], [99.2, 51]], 2.4, .8); way([[79.6, 63], [88, 57], [97, 49]], 1.9, .8); way([[97.4, 43.6], [91.5, 41.4], [87, 39]], 1.7, .8); way([[101, 41], [101, 30], [99, 21]], 1.9, .8); way([[106, 46], [111.6, 49.4], [115.4, 56], [116, 64.6], [116.4, 66.4]], 1.9, .8); way([[104.8, 42.4], [109.4, 38.8], [112.9, 36.2]], 1.7, .8); way([[88.5, 93.5], [83.5, 89.4]], 1.9, .8); way([[93.5, 93.5], [98, 89], [102.3, 87.4]], 1.9, .8); way([[86, 98.5], [84.6, 100.2], [79, 100.4]], 1.5, .55); way([[96, 95], [98.2, 94]], 1.5, .55); way([[96.6, 98.4], [99, 98.4]], 1.7, .55);
  const buckets = new Map(); PATHS.forEach((s, i) => { for (let a = Math.floor((Math.min(s[0], s[2]) - 6) / 20); a <= (Math.max(s[0], s[2]) + 6) / 20; a++) for (let b = Math.floor((Math.min(s[1], s[3]) - 6) / 20); b <= (Math.max(s[1], s[3]) + 6) / 20; b++) { const k = a * 1000 + b; buckets.has(k) || buckets.set(k, []); buckets.get(k).push(s); } });
  for (let j = 0; j < MS; j++) {
    const z = (j + .5) / MS * W - HW;
    for (let i = 0; i < MS; i++) {
      const x = (i + .5) / MS * W - HW, o = (j * MS + i) * 4, h = height(x, z), nn = noise2(x * .35, z * .35, 40), n2 = noise2(x * .07, z * .07, 41);
      const c = coastZ(x) - z, rx = Math.abs(x - riverX(z)) - riverW(z), town = rect(x, z, TOWN, 4), sh = Math.hypot(x - SHRINE.x, z - SHRINE.z);
      let sand = smooth(46 + n2 * 10, 30 + n2 * 10, c) * (1 - rect(x + nn * 3, z + nn * 2, { x0: PORT.x0 - 6, x1: PORT.x1 + 4, z0: 166, z1: 260 }, 9)), grav = smooth(5.5 + nn * 2.5, 2.2 + nn * 2, rx), pave = 0;
      const L = buckets.get(Math.floor(x / 20) * 1000 + Math.floor(z / 20)); if (L) for (const s of L) pave = Math.max(pave, s[5] * smooth(s[4] / 2 + .35, s[4] / 2 - .35, segD(x, z, s) + nn * (s[5] === 1 ? .03 : .45)));
      if (x > PORT.x0 - 4 && x < PORT.x1 + 4 && z > 176 && h > .5) pave = 1;
      if (sh < SHRINE.r - 6) { grav = Math.max(grav, smooth(SHRINE.r - 6, SHRINE.r - 9, sh + nn)); }
      let forest = smooth(-4 + n2 * 14, -24 + n2 * 14, z) * (1 - town); if (x < -180 || x > 70) forest = Math.max(forest, smooth(150 + n2 * 20, 120 + n2 * 20, z)); forest *= 1 - smooth(70, 110, h) * .8;
      if (inPark(x, z, 6)) { forest *= 1 - parkK(x, z, 5); if (Math.hypot(x - 101, z - 46) < 5.2 || (Math.abs(x - 86.5) < 2.7 && Math.abs(z - 36.5) < 2.2) || Math.hypot(x - PARK.cx, z - PARK.cz) < 5.7 || (Math.abs(x - 83.5) < 4 && Math.abs(z - 85.4) < 3.1) || (Math.abs(x - 81.2) < 3.5 && Math.abs(z - 97.5) < 1.75) || (Math.abs(x - 100.66) < 1.6 && Math.abs(z - 98.4) < 1.4) || (Math.abs(x - 102.3) < 2.9 && Math.abs(z - 84) < 2.2)) pave = Math.max(pave, .6); }
      if (Math.abs(x - POND.x) < 7 && Math.abs(z - POND.z) < 5) grav = Math.max(grav, smooth(1.10, 1.0, Math.hypot((x - POND.x) / POND.a, (z - POND.z) / POND.b)));
      let grass = 1 - Math.max(sand, grav, pave); grass *= 1 - town * (.18 + .34 * smooth(-.2, .3, nn));
      mask[o] = clamp(grass * (1 - forest * .45)) * 255; mask[o + 1] = Math.max(sand, grav) * (1 - pave) * 255; mask[o + 2] = forest * (1 - pave) * 255; mask[o + 3] = pave * 255;
    }
    if (j % 100 === 0) await tick(.5 + j / MS * .5);
  }
}
export const maskAt = (x, z, c) => { const i = clamp((x + HW) / W * MS | 0, 0, MS - 1), j = clamp((z + HW) / W * MS | 0, 0, MS - 1); return mask[(j * MS + i) * 4 + c] / 255; };

// タイル状の地表テクスチャ（0草地 1砂 2落ち葉 3舗装 4岩）：RGB=色味, A=高さ
export let groundTex, heightTex, maskTex;
export async function buildGroundTex(tick) {
  const S = 512, L = 5, d = new Uint8Array(S * S * 4 * L), TAUs = Math.PI * 2;
  const T = (x, y, f, s) => { const X = x * f, Y = y * f; return X; };
  // 周期ノイズ
  const pn = (u, v, f, s) => { const X = u * f, Y = v * f, i = Math.floor(X), j = Math.floor(Y), a = X - i, b = Y - j, m = (p, q) => { let h = Math.imul(((p % f) + f) % f, 374761393) ^ Math.imul(((q % f) + f) % f, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }, A = a * a * (3 - 2 * a), B = b * b * (3 - 2 * b); return lerp(lerp(m(i, j), m(i + 1, j), A), lerp(m(i, j + 1), m(i + 1, j + 1), A), B); };
  const pc = (u, v, f, s) => { const X = u * f, Y = v * f, i = Math.floor(X), j = Math.floor(Y); let d1 = 9, d2 = 9, id = 0; for (let p = -1; p < 2; p++) for (let q = -1; q < 2; q++) { const I = (((i + p) % f) + f) % f, J = (((j + q) % f) + f) % f; const r = rng(I * 7919 + J * 104729 + s); const dx = i + p + r() - X, dy = j + q + r() - Y, e = Math.hypot(dx, dy); if (e < d1) { d2 = d1; d1 = e; id = r(); } else if (e < d2) d2 = e; } return [d1, d2, id]; };
  const pf = (u, v, f, s, o = 4) => { let r = 0, a = .5; for (let i = 0; i < o; i++) { r += a * pn(u, v, f, s + i); f *= 2; a *= .5; } return r; };
  // 落ち葉：実際の葉形を重ねて描く（上下左右がつながる）
  const lv = (() => { const mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c.getContext('2d', { willReadFrequently: true }); }, a = mk(), b = mk(), r = rng(808); a.fillStyle = '#3a2c1e'; a.fillRect(0, 0, S, S); b.fillStyle = '#222'; b.fillRect(0, 0, S, S); const P = [[122, 84, 48], [98, 72, 46], [150, 112, 62], [86, 70, 44], [132, 92, 60], [110, 104, 58], [74, 56, 40]];
    for (let i = 0; i < 1500; i++) { const x = r() * S, y = r() * S, L = 11 + r() * 15, w = L * (.26 + r() * .22), t = r() * TAUs, p = P[r() * P.length | 0], v = .55 + r() * .6, hh = 40 + i / 1500 * 170 | 0; for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { const X = x + ox, Y = y + oy; if (X < -30 || X > S + 30 || Y < -30 || Y > S + 30) continue; for (const [g, sh] of [[a, 0], [b, 1]]) { g.save(); g.translate(X, Y); g.rotate(t); const path = () => { g.beginPath(); g.moveTo(-L, 0); g.bezierCurveTo(-L * .4, -w * 1.4, L * .5, -w * 1.2, L, 0); g.bezierCurveTo(L * .5, w * 1.2, -L * .4, w * 1.4, -L, 0); }; if (sh) { g.fillStyle = `rgb(${hh},${hh},${hh})`; path(); g.fill(); g.strokeStyle = `rgb(${hh - 30},${hh - 30},${hh - 30})`; } else { g.fillStyle = 'rgba(20,14,8,.55)'; g.translate(1.6, 2); path(); g.fill(); g.translate(-1.6, -2); const gr = g.createLinearGradient(0, -w, 0, w); gr.addColorStop(0, `rgb(${p.map(q => q * v * 1.15 | 0)})`); gr.addColorStop(1, `rgb(${p.map(q => q * v * .72 | 0)})`); g.fillStyle = gr; path(); g.fill(); g.strokeStyle = 'rgba(215,180,120,.35)'; } g.lineWidth = .8; g.beginPath(); g.moveTo(-L * 1.25, 0); g.lineTo(L * .9, 0); g.stroke(); g.restore(); } } }
    return [a.getImageData(0, 0, S, S).data, b.getImageData(0, 0, S, S).data]; })();
  for (let l = 0; l < L; l++) {
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const u = i / S, v = j / S, o = (l * S * S + j * S + i) * 4; let c, h;
      const f = pf(u, v, 8, l * 50, 6), g = pf(u, v, 64, l * 50 + 9, 3);
      if (l === 0) { h = f * .6 + g * .5; const t = pf(u, v, 6, 99); c = [.30 + .16 * t, .27 + .13 * t, .15 + .06 * t].map(q => q * (.6 + .8 * g)); }
      else if (l === 1) { const p = pc(u, v, 26, 3), peb = p[2] > .84 ? smooth(.34, .22, p[0] + (g - .5) * .28 + (f - .4) * .3) * (.4 + p[2] * .6) : 0; h = .3 + .3 * f + .3 * g + peb * .22; c = [.68, .61, .49].map((q, k) => lerp(q * (.72 + .35 * g + .15 * f), .42 + p[2] * .2 - k * .03, peb)); }
      else if (l === 2) { const q = (j * S + i) * 4, k = lv[0][q] / 255, z = 1; c = [lv[0][q] / 255, lv[0][q + 1] / 255, lv[0][q + 2] / 255].map(v => Math.sqrt(v) * v ** .5 * (.82 + .3 * g)); h = lv[1][q] / 255; }
      else if (l === 3) { const p = pc(u, v, 60, 21); h = .35 + .12 * p[2] * smooth(.6, .3, p[0]) + .45 * g; const q = .30 + .14 * p[2] * smooth(.6, .2, p[0]) + .10 * f; c = [q, q * .985, q * .95]; }
      else { const p = pc(u, v, 7, 31), cr = smooth(0, .09, p[1] - p[0]); h = (.3 + .7 * f) * (.55 + .45 * cr); const q = .30 + .28 * f + .06 * p[2]; c = [q, q * .97, q * .91].map((z, k) => z * (.7 + .3 * cr)); const mo = smooth(.55, .7, pf(u, v, 5, 77)); c = [lerp(c[0], .20, mo * .5), lerp(c[1], .24, mo * .5), lerp(c[2], .11, mo * .5)]; }
      d[o] = clamp(c[0]) * 255; d[o + 1] = clamp(c[1]) * 255; d[o + 2] = clamp(c[2]) * 255; d[o + 3] = clamp(h) * 255;
    }
    await tick(l / L);
  }
  groundTex = new THREE.DataArrayTexture(d, S, S, L); groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping; groundTex.minFilter = THREE.LinearMipmapLinearFilter; groundTex.magFilter = THREE.LinearFilter; groundTex.generateMipmaps = true; groundTex.anisotropy = 8; groundTex.needsUpdate = true;
  heightTex = new THREE.DataTexture(H, N, N, THREE.RedFormat, THREE.FloatType); heightTex.needsUpdate = true;
  maskTex = new THREE.DataTexture(mask, MS, MS); maskTex.magFilter = THREE.LinearFilter; maskTex.minFilter = THREE.LinearMipmapLinearFilter; maskTex.generateMipmaps = true; maskTex.needsUpdate = true;
  Object.assign(TU, { uGT: { value: groundTex }, uHT: { value: heightTex }, uMT: { value: maskTex } });
}
export const TU = {};
export const GLSL_H = /* glsl */`uniform sampler2D uHT;uniform sampler2D uMT;
float hAt(vec2 p){vec2 q=clamp(p+${HW}.,0.,${W - 1}.99);ivec2 i=ivec2(q);vec2 f=fract(q);return mix(mix(texelFetch(uHT,i,0).r,texelFetch(uHT,i+ivec2(1,0),0).r,f.x),mix(texelFetch(uHT,i+ivec2(0,1),0).r,texelFetch(uHT,i+ivec2(1,1),0).r,f.x),f.y);}
vec4 mAt(vec2 p){return textureLod(uMT,(p+${HW}.)/${W}.,0.);}`;

export function terrainMeshes(scene) {
  const mat = stdMat({ roughness: .95 }, {
    uniforms: TU, key: 'ter', fragHead: /* glsl */`precision highp sampler2DArray;uniform sampler2DArray uGT;uniform sampler2D uMT;float gH;vec2 gU;float gRough;
vec4 gt(vec2 p,float l){vec4 a=texture(uGT,vec3(p*.62,l));vec4 b=texture(uGT,vec3(p.yx*.147+.37,l));return vec4(a.rgb*(.55+.9*b.a)*1.0,a.a);}`,
    frag: /* glsl */`{vec2 p=vWPos.xz;vec4 m=texture(uMT,(p+${HW}.)/${W}.);float dist=length(vWPos-cameraPosition);
 vec3 gn=normalize(vWNor);float steep=1.-gn.y;float rock=smoothstep(.26,.42,steep+(vn(p*.4)-.5)*.16);float snow=0.;
 vec4 g=gt(p,0.),s=gt(p*1.3,1.),l=gt(p,2.),a=gt(p*3.1,3.);
 vec4 r=gn.y>.75?gt(p*.5,4.):(abs(gn.x)>abs(gn.z)?gt(vWPos.zy*.5,4.):gt(vWPos.xy*.5,4.));
 // 高さブレンド
 float n1=vn(p*.11),n2=vn(p*.9);
 vec3 gc=mix(vec3(.085,.115,.036),vec3(.165,.160,.066),n1)*(.62+.75*n2);gc=mix(g.rgb*g.rgb*1.1,gc,smoothstep(.12,.55,m.r+(g.a-.5)*.7));
 gc=mix(gc,gc*vec3(.95,1.05,.9),1.);
 vec3 c=gc;float h=g.a*.6,ro=.95;
 float wl=clamp(m.b*1.25+(l.a-.5)*.8-.25,0.,1.)*(1.-.35*smoothstep(.45,.75,vn(p*.17+7.)));c=mix(c,mix(l.rgb*l.rgb,vec3(dot(l.rgb*l.rgb,vec3(.33))),.30)*1.15+vec3(0.,.004,0.),wl);h=mix(h,l.a,wl);
 float ws=smoothstep(.3,.7,m.g+(s.a-.5)*.5);vec3 sc=s.rgb*s.rgb;float river=step(vWPos.z,175.);sc=mix(sc,sc*vec3(.62,.64,.66),river*.8);c=mix(c,sc,ws);h=mix(h,s.a,ws);
 float wa=smoothstep(.35,.6,m.a+(a.a-.5)*.25);float dirt=smoothstep(.75,.55,m.a);vec3 ac=mix(a.rgb*a.rgb*1.25,g.rgb*g.rgb*1.25*vec3(.92,.90,.84),dirt);c=mix(c,ac,wa);h=mix(h,mix(a.a,g.a,dirt),wa);
 rock*=1.-wa;c=mix(c,r.rgb*r.rgb*1.3,rock);h=mix(h,r.a*2.,rock);
 // 波打ち際の濡れ
 float wet=smoothstep(.55,.05,vWPos.y+.12*sin(uTime*.5+p.x*.05))*step(150.,p.y);c*=mix(1.,.5,wet);ro=mix(ro,.28,wet);
 diffuseColor.rgb=c;gH=h*mix(1.,.0,smoothstep(8.,45.,dist));gRough=ro;}`,
    rough: 'roughnessFactor=gRough;',
    normal: /* glsl */`{vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);vec3 R1=cross(dy,normal),R2=cross(normal,dx);float dt=dot(dx,R1);vec2 dh=vec2(dFdx(gH),dFdy(gH))*.016;vec3 gr=sign(dt)*(dh.x*R1+dh.y*R2);normal=normalize(abs(dt)*normal-gr);}`,
  });
  const CN = 12, CS = W / CN, steps = [1, 3, 7.5].map(s => Math.round(CS / s)), chunks = [];
  const idxs = steps.map(n => { const ix = [], w = n + 3; for (let j = 0; j < n + 2; j++) for (let i = 0; i < n + 2; i++) { const a = j * w + i; ix.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); } return new THREE.BufferAttribute(new Uint32Array(ix), 1); });
  const mk = (cx, cz, l) => {
    const n = steps[l], w = n + 3, P = new Float32Array(w * w * 3), Q = new Float32Array(w * w * 3), v = new THREE.Vector3();
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const ed = i === 0 || j === 0 || i === w - 1 || j === w - 1, x = cx + clamp(i - 1, 0, n) / n * CS, z = cz + clamp(j - 1, 0, n) / n * CS, o = (j * w + i) * 3; P[o] = x; P[o + 1] = height(x, z) - (ed ? 1.2 + l * 1.5 : 0); P[o + 2] = z; normalAt(x, z, v, l ? 1.8 : .9); Q[o] = v.x; Q[o + 1] = v.y; Q[o + 2] = v.z; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); g.setIndex(idxs[l]); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = l < 2 && cz < -100; return m;
  };
  for (let a = 0; a < CN; a++) for (let b = 0; b < CN; b++) { const x = -HW + a * CS, z = -HW + b * CS, c = { x: x + CS / 2, z: z + CS / 2, x0: x, z0: z, m: [null, null, null], l: -1 }; chunks.push(c); }
  const update = cam => { let made = 0; for (const c of chunks) { const d = Math.hypot(cam.x - c.x, cam.z - c.z), l = d < 72 ? 0 : d < 210 ? 1 : 2; if (l === c.l) continue; if (!c.m[l]) { if (made > 1 && c.l >= 0) continue; made++; c.m[l] = mk(c.x0, c.z0, l); scene.add(c.m[l]); } c.m.forEach((m, i) => { if (m) m.visible = i === l; }); c.l = l; } };
  // 遠景の稜線（地図の外側）
  const R = [], RI = [], seg = 160; for (let r = 0; r < 7; r++) for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, rad = 560 + r * 190, x = Math.cos(a) * rad, z = Math.sin(a) * rad, s = smooth(.35, -.25, Math.sin(a)); let e = 0, am = 1, f = .0022; for (let k = 0; k < 5; k++) { e += am * (1 - Math.abs(noise2(x * f, z * f, 60 + k) * 1.6)); am *= .5; f *= 2.1; } R.push(x, s * (e * (55 + r * 42) - 30) - 26 * (1 - s) - (r === 0 ? 30 : 0), z); }
  for (let r = 0; r < 6; r++) for (let i = 0; i < seg; i++) { const a = r * (seg + 1) + i, b = a + seg + 1; RI.push(a, a + 1, b, a + 1, b + 1, b); }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(R, 3)); rg.setIndex(RI); rg.computeVertexNormals();
  const rm = new THREE.Mesh(rg, stdMat({ color: 0xffffff }, { key: 'ridge', frag: 'float rk=smoothstep(.55,.35,normalize(vWNor).y+vn(vWPos.xz*.02)*.2);diffuseColor.rgb=mix(vec3(.045,.075,.028)*(.6+.8*vn(vWPos.xz*.06)),vec3(.2,.19,.17),rk);' })); rm.frustumCulled = false; scene.add(rm);
  return { update, mat };
}
