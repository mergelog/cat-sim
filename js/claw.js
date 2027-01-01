// 爪とぎ：前足を木の面そのものに固定し、左右交互に引きおろす。体のほうが、足の位置と力に合わせて動く
import * as THREE from 'three';
import { clamp, lerp, smooth, TAU } from './util.js';
const win = (u, a, b, c = b, d = 1) => smooth(a, b, u) * (1 - smooth(c, d, u));
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// 姿勢ごとの構え。kz 肩から木の面までの距離・kh 肩から爪をかける所までの高さ（床と縁では前への距離）・A 引く幅（いずれも腕の長さが1）, s 左右の開き(m), f 一秒に引く回数（片手）
export const CLAW = {
  scratchPost: { on: 'v', kz: .56, kh: .90, A: .20, s: .024, f: 1.15, hi: .8, fl: .62 },
  scratchLow: { on: 'v', kz: .58, kh: .76, A: .21, s: .026, f: 1.25, hi: .8, fl: .62 },
  scratchHug: { on: 'v', kz: .50, kh: .70, A: .20, s: .046, f: 1.05, hi: .9, fl: .62 },
  scratchFloor: { on: 'h', kz: .88, A: .18, s: .027, f: 1.35, hi: .30, fl: .35 },
  scratchEdge: { on: 'e', kz: .44, A: .17, s: .028, f: 1.2, hi: .25, fl: .35 },
};
// 肩と木の面との間合い。短い脚の猫でも、手首と肘の厚みぶんは空ける
export const room = (C, arm, S) => C.kz * lerp(arm, Math.max(arm, .1486 * S), .8);
export const CLAWS = Object.keys(CLAW);

// ---- 手の運び ----
// act 0..1：とぐ勢い。0 では、両手を木にかけたまま止まる
function stroke(P, t, c, act, C, seed, amp = 1) {
  const K = c.claw || (c.claw = { lt: 0, ph: seed, e: 0, L: { h: .6, l: 0, p: 0 }, R: { h: .6, l: 0, p: 0 }, up: 0, dn: 0, n: 0 }); let dt = t - K.lt; if (dt < 0 || dt > .3) dt = .016; K.lt = t; K.up = K.dn = 0;
  K.e += (act - K.e) * (1 - Math.exp(-dt * 7)); K.ph += dt * C.f * K.e * (1 + .16 * Math.sin(t * 1.7 + seed * 9));
  for (const [q, o] of [['L', 0], ['R', .5]]) { const s = K[q], n = Math.floor(K.ph + o), p = K.ph + o - n, D = .56, lo = 1 - 2 * (.72 + .28 * hash(n, seed + o)) * amp; // 爪をかけて、体重をのせながら引きおろし、離して戻す
    if (n !== s.n) { if (s.n != null && K.e > .35) K.n++; s.n = n; } if (p < D) { const u = p / D, e = u * u * (1.9 - .9 * u); s.h = lerp(1, lo, e); s.l = 0; s.p = win(u, 0, .22, .72, 1) * K.e; } else { const u = (p - D) / (1 - D); s.h = lerp(lo, 1, smooth(.06, .96, u)); s.l = Math.sin(Math.PI * smooth(0, 1, u)) * K.e; s.p = 0; } }
  const { L, R } = K, d = L.p - R.p, b = L.p + R.p, v = C.on === 'v'; K.d = d;
  // 引く側の肩が沈み、背中と頭が逆へ逃げる
  P.st -= .075 * d; P.sy += (v ? .05 : .07) * d; P.roll += .018 * d; P.hyw -= .07 * d; P.hr += .05 * d; P.hp += .05 * (b - .7) * K.e; P.sb += .05 * (b - .7) * K.e; P.hy -= .012 * b; if (v) P.up -= .018 * b; else { P.pz -= .007 * b; P.cy -= .02 * b; }
  for (const q of ['FL', 'FR']) { const s = K[q[1]]; P[q + 'c'] += .30 * s.p - .15 * s.l; P[q + 'cl'] = lerp(.55, 1, Math.max(s.p, K.e * .6)); P[q + 's'] = .5 + .7 * s.p; }
  P.ear += .30 * K.e; P.lid = Math.max(P.lid, .22 + .16 * K.e); P.whk += .15 * K.e; P.tw += .06 * K.e; return K;
}
// 何回か続けてとぎ、短く手を休めて、またとぐ
const bouts = (t, dur, seed) => { let x = .25, i = 0, a = 0; while (x < dur && i < 9) { const n = 1.5 + 1.9 * hash(i, seed), g = .25 + .65 * hash(i, seed + 3); if (t > x && t < x + n) a = 1; x += n + g; i++; } return a * (1 - smooth(dur - .5, dur - .15, t)); };
const lickP = (P, t, f, w) => { const n = (t * f) % 1, o = win(n, 0, .25, .55, .9); P.jaw = Math.max(P.jaw, (.17 + .10 * o) * w); P.tgo = Math.max(P.tgo, (.25 + .75 * o) * w); P.tgu = (-.1 + .75 * smooth(.2, .8, n)) * w; return Math.sin(n * TAU); };
// 片手を口もとへ。もう片方の手は木にかけたまま
const toMouth = (P, l, m, v) => { const k = l === 'FL' ? 1 : -1; P[l + 'm'] = m; P[l + 'cl'] *= 1 - m; P[l + 's'] *= 1 - m * .4; P.st += .05 * k * m; P.hyw += .16 * k * m; P.hp += (v ? -.50 : -.18) * m; P.np += (v ? -.22 : .10) * m; P.hr += .10 * k * m; };

export const clawFns = {
  plain: (P, t, d, c, C, r, sd) => { stroke(P, t, c, bouts(t, d, r), C, r); },
  // とぐ → 片手をなめる → またとぐ
  lick: (P, t, d, c, C, r, sd) => { const a = d * .26, b = d * .74, m = win(t, a, a + .9, b - .9, b), v = C.on === 'v', l = sd > 0 ? 'FL' : 'FR'; const K = stroke(P, t, c, t < a - .25 || t > b + .1 ? 1 - smooth(d - .5, d - .15, t) : 0, C, r); K.dn = m; if (!v) { P.cy += (C.on === 'e' ? .0 : .20) * m; P.pz -= .012 * m; P.sb += .18 * m; } toMouth(P, l, m, v); const h = smooth(.7, 1, m); if (h > .02) P.hp += .08 * lickP(P, t, 1.8, h) * h; P.lid = Math.max(P.lid, .55 * m); P.ear -= .2 * m; },
  // とぐ → 手を止めてあたりを見て、木のにおいをかぐ → またとぐ
  look: (P, t, d, c, C, r, sd) => { const a = d * .26, k = (x, y) => win(t, a + (d * .48) * x, a + (d * .48) * (x + .14), a + (d * .48) * (y - .14), a + (d * .48) * y), m = k(0, .36), n = k(.28, .62), s = k(.58, 1), v = C.on === 'v'; stroke(P, t, c, t < a - .2 || t > d * .76 ? 1 - smooth(d - .5, d - .15, t) : 0, C, r); P.hyw += sd * (.80 * m - .50 * n); P.ny += sd * (.28 * m - .15 * n); P.hp += .12 * (m + n) * (v ? -1 : 1); P.ear -= .35 * (m + n); P.lid *= 1 - .7 * Math.max(m, n); P.hp += (v ? -.15 : -.42) * s; P.np += (v ? -.28 : -.42) * s; P.pz += (v ? .010 : .004) * s; P.sq += .2 * s * (.5 + .5 * Math.sin(t * 3.4 * TAU)); P.whk += .35 * s; },
  // ひととおりとぎ、最後に手を高く（遠く）かけて、背中をぐっと伸ばす
  stretch: (P, t, d, c, C, r) => { const a = d * .34, m = win(t, a, a + 1.0, d - 1.3, d - .25), v = C.on === 'v', K = stroke(P, t, c, t < a - .2 ? 1 : 0, C, r); K.up = m; P.hy += (v ? .07 : .02) * m; P.sb -= (v ? .20 : .22) * m; if (v) P.up += .05 * m; else if (C.on === 'e') { P.up -= .16 * m; P.hy -= .03 * m; } else { P.cy -= .09 * m; P.pz -= .004 * m; } P.hp += .22 * m; for (const l of ['FL', 'FR']) { P[l + 's'] += 1.1 * m; P[l + 'cl'] = lerp(P[l + 'cl'], 1, m); } const y = win(t, a + .7, a + 1.3, a + 1.7, a + 2.4); P.jaw = Math.max(P.jaw, .75 * y); P.tgo = Math.max(P.tgo, .35 * y); P.tgu = Math.max(P.tgu, .4 * y); P.lid = Math.max(P.lid, .9 * y, .5 * m); P.tp += .25 * m; P.tn += .10 * m; },
  // ひととおりとぎ、残った爪のさやを歯ではがす
  bite: (P, t, d, c, C, r, sd) => { const a = d * .30, m = win(t, a, a + .7, d - .9, d - .2), v = C.on === 'v', l = sd > 0 ? 'FL' : 'FR'; const K = stroke(P, t, c, t < a - .2 ? 1 : 0, C, r); K.dn = m; if (!v) { P.cy += (C.on === 'e' ? 0 : .20) * m; P.pz -= .012 * m; P.sb += .18 * m; } toMouth(P, l, m, v); P[l + 's'] += 1.3 * m; P[l + 'cl'] = Math.max(P[l + 'cl'], m); const h = smooth(.75, 1, m) * (.55 + .45 * Math.sin(t * 1.3)), n = Math.sin(t * 3.4 * TAU); P.jaw = Math.max(P.jaw, (.13 + .10 * n) * h); P.hr += (-.22 + .07 * n) * h * (sd > 0 ? 1 : -1); P.hp += .03 * n * h; P.lid = Math.max(P.lid, .6 * m); },
};

// ---- 木の面の上の一点（猫から見た座標） ----
const N = new THREE.Vector3(), Z = new THREE.Vector3(), X = new THREE.Vector3(), mt = new THREE.Matrix4(), qx = new THREE.Quaternion(), AX = new THREE.Vector3(1, 0, 0);
const put = (o, x, y, z, n, f, off, tilt, turn, flat) => { o.p.set(x, y, z).addScaledVector(n, off); Z.copy(f).addScaledVector(X.crossVectors(n, f), turn).normalize(); X.crossVectors(n, Z); o.q.setFromRotationMatrix(mt.makeBasis(X, n, Z)).multiply(qx.setFromAxisAngle(AX, tilt)); o.w.copy(o.q).multiply(qx.setFromAxisAngle(AX, -flat)); }; // q 足の指の向き・w 手首の向き（手のひらまで面に寝かせる）
const UP = new THREE.Vector3(0, 1, 0), FW = new THREE.Vector3(0, 0, 1);
// w: 木の種類 {r,x,z} 円柱 / {nx,nz,x,z} 平らな面 / {nx,nz,x,z,y} 縁 / null その場の床。face は、猫の正面にある面までの距離
export function clawPoint(out, w, C, F, K, k, S, m) { // m: Motion
  const s = K ? K[k > 0 ? 'L' : 'R'] : { h: .6, l: 0, p: 0 }, up = K ? K.up : 0, dn = K ? K.dn : 0, arm = F.arm, x = k * C.s * S * (1 + .25 * s.l), h = lerp(s.h, 1, up) * C.A * arm + up * C.hi * .24 * arm - (C.on === 'v' ? dn * .46 * arm : 0), lift = .010 * S + .020 * S * s.l, tilt = .22 * s.p - .42 * s.l, turn = -k * .10, flat = C.fl * (1 - .7 * s.l);
  if (C.on === 'v') { const y = F.y + C.kh * arm + h; let z = F.z + room(C, arm, S); N.set(0, 0, -1); if (w?.r) { const c = m.toL(w, out.p), a = clamp((x - c.x) / (w.r + .010 * S), -.92, .92), q = Math.sqrt(1 - a * a); N.set(a, 0, -q); put(out, c.x + a * w.r, y, c.z - q * w.r, N, UP, lift, tilt, turn, flat); return out; } if (w) { const c = m.toL(w, out.p), cs = Math.cos(m.yaw), sn = Math.sin(m.yaw); N.set(w.nx * cs - w.nz * sn, 0, w.nx * sn + w.nz * cs); z = c.z - (x - c.x) * N.x / Math.min(-.3, N.z); } put(out, x, y, z, N, UP, lift, tilt, turn, flat); return out; }
  if (C.on === 'e') { let z = F.z + room(C, arm, S); const y = w ? w.y - m.pos.y : .36 * S; if (w) { const c = m.toL(w, out.p), cs = Math.cos(m.yaw), sn = Math.sin(m.yaw), a = w.nx * cs - w.nz * sn, b = w.nx * sn + w.nz * cs; z = c.z - (x - c.x) * a / Math.min(-.3, b); } put(out, x, y, z + (.014 * S + C.A * arm) + h, UP, FW, lift, tilt, turn, flat); return out; }
  let z = F.z + room(C, arm, S) + h, X0 = x; const p = m.plat; if (p) { const w = m.toW(x, z, out.p), i = .03, a = clamp(w.x, p.x0 + i, p.x1 - i), b = clamp(w.z, p.z0 + i, p.z1 - i); if (a !== w.x || b !== w.z) { w.x = a; w.z = b; m.toL(w, w); X0 = w.x; z = w.z; } } /* 縁側やベンチの縁から、手がはみ出さない */ put(out, X0, m.g(X0, z), z, UP, FW, lift, tilt, turn, flat); return out;
}
// 木の面と肩との距離（縁と床では使わない）
export const clawGap = (w, m, v) => { if (!w) return null; const c = m.toL(w, v); if (w.r) return c.z - w.r; const cs = Math.cos(m.yaw), sn = Math.sin(m.yaw); return c.z + c.x * (w.nx * cs - w.nz * sn) / Math.min(-.3, w.nx * sn + w.nz * cs); };
