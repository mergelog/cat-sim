// 姿勢ソルバー：数十個のパラメータから全身の骨を解く（背骨チェーン＋四肢IK＋尾の接地と慣性）
import * as THREE from 'three';
import { BONES, BI, TAILN, JAW_OPEN, ROM } from './rig.js';
import { clamp, lerp, smooth } from './util.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const AX = V(1, 0, 0), AY = V(0, 1, 0), AZ = V(0, 0, 1);

export const LEGS = ['FL', 'FR', 'BL', 'BR'];
const SWA = [.3, -.3, .6, -.6, .95, -.95, 1.35, -1.35, 1.8, -1.8], SWB = [.2, -.2, .4, -.4, .6, -.6], SWF = [.3, -.3, .6, -.6, .95, -.95];
const TAILOFF = [['pelvis', .056], ['sp1', .056], ['tibBL', .036], ['tibBR', .036], ['pawBL', .024], ['pawBR', .024], ['toeBL1', .022], ['toeBR1', .022], ['toeFL1', .020], ['toeFR1', .020], ['pawFL', .020], ['pawFR', .020]];
export const SITW = {}; for (const [k, ...v] of [['pelvis', .16, .05, 0], ['sp1', .13, .05, 0], ['sp2', .05, .03, 0], ['belly', .05, 0, 0], ['femBL', .35, 0, .35], ['femBR', .35, 0, .35], ['tibBL', .20, 0, .25], ['tibBR', .20, 0, .25]]) SITW[BI[k]] = v; // 横・縦・前後。腰は少しだけ広げ、丸みは太ももで出す
// 体
const BODY = { hy: 1, cy: 1, pz: 0, px: 0, yaw: 0, roll: 0, sb: 0, sy: 0, st: 0, np: 0, ny: 0, nr: 0, hp: 0, hyw: 0, hr: 0, nk: 0,
  tp: -.45, tc: .06, tt: .1, ty: 0, tyc: 0, tw: .12, tf: .35, tpuff: 0, jaw: 0, tgo: 0, tgu: 0, tgs: 0, lid: .16, lidL: 0, lidR: 0, pu: 0, tn: 0, sq: 0, ey: 0, ex: 0, ear: 0, earL: 0, earR: 0, flat: 0, whk: 0, breath: 1, up: 0, fly: 0 };
// 脚：x外, y上, z前（安静時の足位置から, m）, a手首・足首の角度, pl接地(1)/体に対して自由(0), k膝の開き, c指の曲げ, s指の開き, cl爪
// w 木の面など、決まった一点（this.cw）に足裏を当てる
// q 地面から浮かせ、手首の力を抜く（足先の行き先は地面基準のまま）, n 手首のそらし, r 前腕のひねり, m 足先を口もとへ運ぶ, u外 v上 d前 は口もとからのずれ
export const LEG = { x: 0, y: 0, z: 0, a: 0, pl: 1, k: 0, c: 0, s: 0, cl: 0, q: 0, n: 0, r: 0, m: 0, u: 0, v: 0, d: 0, w: 0 };
export const KEYS = [...Object.keys(BODY), ...LEGS.flatMap(l => Object.keys(LEG).map(k => l + k))];
export const REST = Object.assign({}, BODY, ...LEGS.map(l => Object.fromEntries(Object.entries(LEG).map(([k, v]) => [l + k, v]))));
// F/B は左右共通の短縮指定
export const mk = (o = {}, base = REST) => {
  const p = { ...base };
  for (const k in o) if (k in p) p[k] = o[k];
    else if (/^[FB][a-z]/.test(k)) { p[k[0] + 'L' + k.slice(1)] = o[k]; p[k[0] + 'R' + k.slice(1)] = o[k]; } else throw Error('pose key ' + k);
  return p;
};
export const copyPose = (d, s) => { for (const k of KEYS) d[k] = s[k]; return d; };
export const mixPose = (d, a, b, t) => { for (const k of KEYS) d[k] = a[k] + (b[k] - a[k]) * t; return d; };

// 全身の二次遅れ系：部位ごとに固有振動数と減衰を持たせ、力が伝わるように遅れて付いてくる
const GRP = {}; const grp = (ks, f, z) => ks.split(' ').forEach(k => { GRP[k] = [f * 6.2832, z]; });
grp('hy cy up fly', 2.7, .78); grp('pz px', 2.4, .9); grp('roll st yaw', 2.3, .82); grp('sb sy', 2.2, .8); grp('np ny nr nk', 2.8, .82); grp('hp hyw hr', 3.8, .85); grp('ear earL earR flat', 6.5, .62); grp('tp tc tt ty tyc tpuff', 2.0, .8); grp('tw tf breath tn', 1.2, 1); grp('jaw tgo tgu tgs whk sq pu', 8, 1); grp('ey ex', 9, 1); grp('lid lidL lidR', 5, 1);
const LEGF = [5.5 * 6.2832, .95], LK = Object.fromEntries(LEGS.flatMap(l => Object.keys(LEG).map(k => [l + k, l])));
export class Body2 {
  constructor() { this.v = {}; for (const k of KEYS) this.v[k] = 0; this.on = false; }
  step(P, T, dt, fast = 1) {
    if (!this.on) { copyPose(P, T); this.on = true; return; }
    for (const k of KEYS) { const l = LK[k]; const g = l ? LEGF : GRP[k] || LEGF, w = g[0] * (l ? Math.max(fast, T[l + 'pl'] > .5 ? 1.6 : 1) : fast), d = T[k] - P[k]; const v = (this.v[k] + dt * w * w * d) / (1 + 2 * g[1] * w * dt + w * w * dt * dt); this.v[k] = v; P[k] += v * dt; }
  }
}
// 各部位の動き出しの順番（しゃがむ時は腰から、立つ時は胸から）
const PART = {}; for (const k of KEYS) PART[k] = LK[k] ? 5 : 'hy pz px roll yaw'.split(' ').includes(k) ? 0 : 'sb sy st'.split(' ').includes(k) ? 1 : k === 'cy' || k === 'up' ? 2 : 'np ny nr nk'.split(' ').includes(k) ? 3 : /^t/.test(k) ? 6 : 4;
const DOWN = [0, .06, .15, .16, .12, 0, .10], RISE = [.17, .08, 0, .03, .0, 0, .14], q5 = t => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
const RISEUP = [.02, .10, .06, .05, .02, 0, .14], FEETUP = [[.10, .40], [.58, .42], [.40, .44], [.20, .44]]; // お座りから立つ時は、まず腰が上がってかかとが離れ、それから後ろ足を引く
const FEET = [[0, .46], [.30, .46], [.50, .46], [.16, .46]]; // 足は一本ずつ踏み替える
const FEETW = [[.02, .70], [.16, .72], [.56, .38], [.38, .38]], FEETD = [[.20, .64], [.10, .64], [.16, .38], [.32, .38]]; // 木に手をかける時は、体を起こしてから後ろ足を踏み込む。おりる時は、後ろ足を引いてから手をおろす
const FEETIN = [[.12, .42], [.34, .42], [.02, .40], [.25, .40]];
export function blendPose(out, A, T, t, down) {
  // 腰をおろす時は、先に後ろ足を腹の下へ踏み入れてから、その上へ腰が沈み、同時にかかとが着く。先に腰が落ちると、膝が床の後ろ側へつぶれてしまう
  const tuck = down && A.BLpl > .5 && T.BLpl > .5 ? smooth(.015, .10, (T.BLz + T.BRz - A.BLz - A.BRz) / 2) * smooth(.05, .3, A.hy - T.hy) : 0, up = A.hy < .45 && T.hy > A.hy + .12 && Math.abs(T.roll) < .5, cl = Math.abs(T.FLw - A.FLw) > .5 && Math.max(A.up, T.up) > .5 ? Math.sign(T.FLw - A.FLw) : 0, FT = cl > 0 ? FEETW : cl < 0 ? FEETD : up ? FEETUP : tuck > .5 ? FEETIN : FEET, o = down ? DOWN : up ? RISEUP : RISE, w = o.map(x => q5((t - x) / (1 - .17))), dl = .17 * tuck, wy = tuck ? q5((t - dl) / (1 - dl - .04)) : w[0];
  for (const k of KEYS) { const p = PART[k]; if (p !== 5) out[k] = A[k] + (T[k] - A[k]) * (cl && k === 'hy' ? q5(cl > 0 ? (t - .54) / .44 : t / .40) : cl && k === 'pz' ? q5(cl > 0 ? (t - .36) / .58 : t / .58) : cl && p !== 0 && p !== 6 ? q5(cl > 0 ? t / .74 : (t - .24) / .76) : k === 'hy' || k === 'sb' && tuck ? wy : w[p]); }
  if (A.BLpl > .5 && T.BLpl > .5 && Math.abs(T.BLa - A.BLa) > 1.5) out.hy += .16 * Math.sin(Math.PI * clamp(t * 1.15)) ** 2; // 後ろ足を投げ出す時は、いったん腰を浮かせて脚を後ろへ通す
  LEGS.forEach((l, i) => { let fold = 0; const u = clamp((t - FT[i][0]) / FT[i][1]), k = q5(u), d = Math.hypot(T[l + 'x'] - A[l + 'x'], T[l + 'z'] - A[l + 'z']); for (const n in LEG) out[l + n] = A[l + n] + (T[l + n] - A[l + n]) * (n === 'a' && i > 1 ? (up ? lerp(k, Math.max(k, w[0]), smooth(.66, .92, T.hy)) : tuck ? lerp(k, Math.max(k * .45, wy), tuck) : k) : k); if (i < 2 && Math.abs(T[l + 'a'] - A[l + 'a']) > 1.2 && Math.min(A[l + 'pl'], T[l + 'pl']) > .5) { const b = smooth(0, .28, u) * (1 - smooth(.70, 1, u)); fold = b; out[l + 'q'] = Math.max(out[l + 'q'], b); out[l + 'y'] += .006 * b; } if (i > 1 && Math.abs(T[l + 'a'] - A[l + 'a']) > 1.5 && Math.min(A[l + 'pl'], T[l + 'pl']) > .5) { const b = smooth(0, .22, u) * (1 - smooth(.72, 1, u)); out[l + 'q'] = Math.max(out[l + 'q'], b); out[l + 'y'] += .010 * b; } /* 前足をしまう時・出す時は、手首の力を抜いて持ち上げてから置く */ if (d > .008) out[l + 'y'] += Math.sin(u * Math.PI) * Math.min(.026, .006 + d * .42) * (1 - fold) * Math.min(A[l + 'pl'], T[l + 'pl']); });
  // 寝返りや横倒しの間、脚は体に引き寄せられ、体といっしょに回る
  const ro = Math.min(1, Math.abs(T.roll - A.roll) / 1.2); if (ro > .3) { const m = Math.sin(Math.PI * clamp(t)) * ro; for (const l of LEGS) { out[l + 'y'] += .020 * m * (1 - out[l + 'pl']); if (l[0] === 'F') out[l + 'z'] += .010 * m * (1 - out[l + 'pl']); } }
}

// 体重を受けている度合い
const held = (P, l) => clamp(P[l + 'pl']) * (1 - clamp(P[l + 'q'])) * (1 - clamp(P[l + 'm'])) * (1 - clamp(P[l + 'w']));
// 関節の限界には、ぶつかるのではなく手前から柔らかく近づく
const soft = (x, a, b) => { const m = (a + b) / 2, h = (b - a) / 2, u = (x - m) / h, k = Math.abs(u); return k < .8 ? x : m + h * Math.sign(u) * (.8 + .2 * Math.tanh((k - .8) / .2)); };
// 二本の骨が角度 t をなす時の、両端の距離
const gap = (a, b, t) => Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(t));
// 関節の向きが行ったり来たりし始めたら動きを弱め、落ち着いたら戻す（足場の縁などで判定が入れ替わり続けても、手足が震えない）
const calm = (o, a) => { o.ck = Math.abs(a) > 1.2 ? 1 : a * (o.ca || 0) < 0 ? Math.max(.02, (o.ck ?? 1) * .55) : Math.min(1, (o.ck ?? 1) * 1.04); if (Math.abs(a) > .004) o.ca = a; return o.ck; };
const HEADS = [[.004, .012, .040], [-.004, .046, .026], [-.012, .066, .015]], c1 = V(), c2 = V(), c3 = V(), c4 = Q(), c5 = V(), c6 = V(), c7 = V();
const t1 = V(), t2 = V(), t3 = V(), q1 = Q(), q2 = Q(), q3 = Q(), m1 = new THREE.Matrix4(), one = V(1, 1, 1), sc = V();
const basis = (out, x, u) => { // 軸xと方向uから直交基底
  t1.copy(u).normalize(); t2.copy(x).addScaledVector(t1, -x.dot(t1)).normalize(); t3.crossVectors(t2, t1); return out.makeBasis(t2, t1, t3);
};
const mA = new THREE.Matrix4(), mB = new THREE.Matrix4();
const alignQ = (out, xr, ur, xc, uc) => { basis(mA, xr, ur).invert(); basis(mB, xc, uc).multiply(mA); return out.setFromRotationMatrix(mB); };

// 肘・膝は、付け根と足先を結ぶ軸 d のまわりの円周上にある。向き n の成分を lim 以下に収める、いちばん小さな回転角（連続な式で解くので、段つきに跳ばない）
const swing = (n, lim, A, d, b, lc, ls, st, key, X) => { const m0 = n.dot(b), m1 = n.dot(w1_.crossVectors(d, b)), m = Math.hypot(m0, m1) * ls; if (m < 1e-7) return 0; const q = (lim - n.dot(A) - n.dot(d) * lc) / m, t0 = Math.atan2(m1, m0); if (Math.cos(t0) <= q) return 0; if (q <= -1) return t0 > 0 ? t0 - Math.PI : t0 + Math.PI; const a = Math.acos(clamp(q, -1, 1)), u = wrapA(t0 + a), v = wrapA(t0 - a), h = st ? (st[key] || 0) * .3 : 0, sd = X ? .7 * (Math.sin(u) - Math.sin(v)) * X.dot(w1_) + .7 * (Math.cos(u) - Math.cos(v)) * X.dot(b) : 0; const up = Math.abs(u) - h - sd < Math.abs(v) + h; if (st) st[key] = up ? 1 : -1; return up ? u : v; }; // どちら回りに避けるかは、体の外側（X）と、前のコマの側を優先する
const wrapA = a => a > Math.PI ? a - 6.283185 : a < -Math.PI ? a + 6.283185 : a, w1_ = V(), w2_ = V(), w3_ = V(), w4_ = Q(), tqN = Q(), NY = V(0, -1, 0), UY = V(0, 1, 0);
// 向き b（軸 d に垂直）を、前のコマの向きから筋肉の速さで追わせる。体（qb）に付いた座標で覚えるので、寝返りでも向きが裏返らない
const chase = (st, key, b, d, qb, w, mx, dt) => { const o = st[key]; if (o && dt > 0) { const v = w2_.copy(o).applyQuaternion(qb); v.addScaledVector(d, -v.dot(d)); const L = v.length(); if (L > .12) { v.divideScalar(L); let an = Math.atan2(w3_.crossVectors(v, b).dot(d), v.dot(b)); const g = key + 'G', q = key + 'W'; if (Math.abs(an) > 2.4 && st[g] && Math.sign(an) !== st[g]) an -= Math.sign(an) * 6.283185; st[g] = Math.sign(an); let r = 0; const h = dt / Math.ceil(dt / .017); for (let i = Math.round(dt / h); i > 0; i--) { let s = ((st[q] || 0) + h * w * w * (an - r)) / (1 + 2 * w * h + w * w * h * h); s = clamp(s, -mx, mx); st[q] = s; r += s * h; } b.copy(v).applyAxisAngle(d, r); } else st[key + 'W'] = 0; } (st[key] || (st[key] = V())).copy(b).applyQuaternion(w4_.copy(qb).invert()); };
// ベクトルの臨界減衰ばね
const follow = (st, key, t, w, dt) => { const x = st[key] || (st[key] = V().copy(t)), v = st[key + 'v'] || (st[key + 'v'] = V()); if (dt > 0) { const h = Math.min(dt, .05); v.addScaledVector(t, h * w * w).addScaledVector(x, -h * w * w).divideScalar(1 + 2 * w * h + w * w * h * h); x.addScaledVector(v, h); } return x; };
export class Solver {
  constructor(view) { this.swg = [0, 0, 0, 0];
    this.px = [0, 0, 0, 0]; this.view = view; this.rig = view.rig; const J = this.rig.J; this.S = this.rig.S;
    this.R = Object.fromEntries(Object.entries(J).map(([k, p]) => [k, V(...p)]));
    this.p = BONES.map(() => V()); this.q = BONES.map(() => Q()); this.tail = Array.from({ length: TAILN + 1 }, () => V()); this.tw = null;
    this.scale = BONES.map(() => 1); this.breath = 0; this.yawQ = Q(); this.head = V(); this.headDir = V(0, 0, 1); this.hdL = V(0, 0, 1); this.mouth = V(); this.tip = null;
    this.qr = Q(); this.g = () => 0; this.slope = Q();
    this.halfW = (.047 * this.rig.W + Math.max(0, this.rig.body.fat) * .022) * this.S + this.rig.body.fluff * .001 * this.S; this.bo = V(); this.bv = V(); this.bw = V();
  }
  // 骨 i を親 (pp,pq) から位置決め
  att(n, par, q) { const i = BI[n], j = BI[par]; this.p[i].copy(this.R[n]).sub(this.R[par]).applyQuaternion(this.q[j]).add(this.p[j]); if (q) this.q[i].copy(q); else this.q[i].copy(this.q[j]); return i; }

  // 物や仲間に足が入りこまないように押し出す。押し出す量はなめらかに変える（角をかすめた瞬間に、脚が跳ねない）
  clear(st, key, T, r, feet, lift, w) { const a = w1_.copy(T); this.tip(T, r, feet, lift); const d = w2_.subVectors(T, a); if (!st[key] && d.lengthSq() < 1e-10) return; T.copy(a).add(follow(st, key, d, w, this.dt)); if (st[key].lengthSq() < 1e-9 && st[key + 'v'].lengthSq() < 1e-6) st[key] = st[key + 'v'] = null; }

  solve(P, dt, yaw, pos) {
    this.dt = dt;
    const { R, S, p, q, g } = this, B = BI, H0 = R.pelvis.y, C0 = R.chest.y;
    const s3 = P.sb / 4, y3 = P.sy / 4, w3 = P.st / 4;
    const chain = pitch => {
      q[B.pelvis].setFromAxisAngle(AY, P.yaw).multiply(q1.setFromAxisAngle(AX, -pitch)).multiply(q1.setFromAxisAngle(AZ, P.roll + (this.rollX || 0)));
      let par = 'pelvis';
      for (const n of ['sp1', 'sp2', 'sp3', 'chest']) {
        const i = B[n], j = B[par]; p[i].copy(R[n]).sub(R[par]).applyQuaternion(q[j]).add(p[j]);
        q[i].copy(q[j]).multiply(q1.setFromAxisAngle(AX, s3)).multiply(q1.setFromAxisAngle(AY, y3)).multiply(q1.setFromAxisAngle(AZ, w3 + (this.stX || 0))); par = n;
      }
      return p[B.chest].y - p[B.pelvis].y;
    };
    const px = P.px * S, pz = R.pelvis.z + P.pz * S, F4 = this.walk && !this.free ? this.fg : null; let gh, gc; if (F4) { const a = (F4[0] + F4[1]) / 2, b = (F4[2] + F4[3]) / 2, za = R.ballFL.z + (P.FLz + P.FRz) / 2 * S, zb = R.ballBL.z + (P.BLz + P.BRz) / 2 * S, m = clamp((a - b) / Math.max(za - zb, .12 * S), -.62, .95), /* 段をおりる時も、体が真下を向くほどには傾かない */ c = (a + b) / 2, z = (za + zb) / 2; gh = c + m * (pz - z); gc = c + m * (R.chest.z + P.pz * S - z); } else { gh = this.free ? 0 : g(px, pz); gc = this.free ? 0 : g(px, R.chest.z + P.pz * S); }
    { // 段差：腰と胸の高さは、足が乗った段に合わせてなめらかに上がり下がりする
      const o = this.gb0, up = pos ? pos.y : 0, d = o && this.walk ? up - o[2] : 0, k = 1 - Math.exp(-dt * (F4 ? 26 + 16 * (this.spd || 0) : 11)), lm = .11 * S, f = (v, t) => Math.abs(t - v) > 1 || !(dt > 0) ? t : clamp(v + (t - v) * k, t - lm, t + lm); if (o && !this.free && !o[3]) { gh = f(o[0] - d, gh); gc = f(o[1] - d, gc); } this.gb0 = [gh, gc, up, this.free]; }
    // 荷重：地面に着いている足の側へ体重が移り、浮かせた側の肩と腰がわずかに落ちる
    const ld = this.load || (this.load = [1, 1, 1, 1]); let cx = 0, cw = 1e-3; LEGS.forEach((l, i) => { const k = i % 2 ? -1 : 1, w = held(P, l) * (1 - smooth(.004, .026, P[l + 'y'])); ld[i] += (w - ld[i]) * (1 - Math.exp(-dt * 11)); cx += ld[i] * (R['ball' + l].x / S + k * P[l + 'x']); cw += ld[i]; });
    const lie = 1 - smooth(.35, .62, Math.min(P.hy, P.cy)), stf = (1 - lie) * (1 - Math.min(1, Math.abs(P.roll))), shx = clamp(cx / cw * .42, -.014, .014) * stf * S;
    const dropF = (ld[0] - ld[1]) * .060 * stf, dropB = (ld[2] - ld[3]) * .050 * stf; this.rollX = dropB; this.stX = (dropF - dropB) / 4;
    // 体幹の接地：体の太さぶん持ち上げる
    const cr = Math.cos(P.roll), sr = Math.abs(Math.sin(P.roll)), up = Math.max(cr, 0), dn = Math.max(-cr, 0);
    const rp = Math.hypot(sr * this.halfW * .95, (up * (.058 + .012 * Math.max(0, this.rig.body.fat)) + dn * .036) * S), rC = P.roll + P.st, uC = Math.max(Math.cos(rC), 0), nC = Math.max(-Math.cos(rC), 0), rc = Math.hypot(Math.sin(rC) * this.halfW, (uC * .078 + nC * .030) * S); // 胸は、ねじれのぶん腰と違う向きで床に着く
    const un = !this.free && !this.quick && Math.abs(P.roll) < .8 && this.view.under, wR = smooth(.42, .15, Math.abs(P.roll)), wF = un ? wR * (1 - smooth(.455, .52, P.cy)) * smooth(.3, .5, Math.abs(P.FLa)) * smooth(2, 1.5, P.FLa) * Math.max(smooth(.070, .084, P.FLz), smooth(.6, .8, P.hy)) /* 香箱とスフィンクスは、前脚で胸を少し浮かせる */ : 0, wK = un ? wR * (1 - smooth(.42, .50, P.hy)) : 0; if (!un) this.lF = this.lK = 0; else { this.lF ||= 0; this.lK ||= 0; }
    let hy = Math.max(P.hy * H0, rp * (1 - .4 * wK)) + gh + (this.lK0 = this.lK), cy = Math.max(P.cy * C0, rc * (1 - .4 * wF)) + gc + this.lF;
    if (!this.free && Math.abs(P.roll) < .8 && P.up < .3) { // しゃがみこむ深さの限界：膝とかかとが畳みきる高さより、腰は下がらない
      const L = R.femBL.distanceTo(R.tibBL), Dm = .60 * L; let need = 0; for (const [l, k] of [['BL', 1], ['BR', -1]]) { const w = held(P, l) * (this.swg[l === 'BL' ? 2 : 3] ? .6 : 1); if (w < .05 || P[l + 'a'] > .8) continue; const c = Math.cos(P[l + 'a']), n = Math.sin(P[l + 'a']), v = R['paw' + l].y - R['ball' + l].y, u = R['paw' + l].z - R['ball' + l].z, ay = R['ball' + l].y + v * c - u * n, az = R['ball' + l].z + P[l + 'z'] * S + v * n + u * c + (this.arm?.[l]?.zl || 0), dz = R.femBL.z - R.pelvis.z + pz - az; need = Math.max(need, (ay + Math.sqrt(Math.max(0, Dm * Dm - dz * dz)) + R.pelvis.y - R.femBL.y + gh - hy) * w); }
      this.lim = this.dt > 0 ? (this.lim || 0) + (Math.max(0, need) - (this.lim || 0)) * (1 - Math.exp(-dt * 30)) : Math.max(0, need); hy += this.lim * smooth(.8, .5, Math.abs(P.roll)); }
    p[B.pelvis].set(px + shx, hy, pz);
    // 足が届かない高さに体があると足が浮く。届くところまで肩や腰を下げて解き直す
    const upW = Math.max(smooth(.02, .34, Math.abs(P.up)), smooth(.01, .4, P.fly)); let pit = 0; const cy0 = cy, hy0 = hy; if (upW > .6 && !this.free) { const e = Math.exp(-dt * 7); this.sF = (this.sF || 0) * e; this.sK = (this.sK || 0) * e; cy = cy0 - this.sF; hy = hy0 - this.sK; p[B.pelvis].y = hy; } /* 上体を起こしきる途中で、届かせるための下げ幅が一度に消えないようにする */ for (let it = 0; it < 5; it++) {
    let a = Math.asin(clamp((cy - hy) / (R.chest.z - R.pelvis.z), -.98, .98)) + P.sb * .33, d = .02, f0 = chain(a) - (cy - hy);
    for (let i = 0; i < 6 && Math.abs(f0) > 2e-4; i++) { const f1 = chain(a + d) - (cy - hy), k = (f1 - f0) / d; const st = clamp(-f0 / (Math.abs(k) < .02 ? .02 * Math.sign(k || 1) : k), -.5, .5); a = clamp(a + st, -1.75, 1.75); f0 = chain(a) - (cy - hy); d = .01; }
    pit = lerp(a, P.up, upW); this.pit = pit; if (upW > .6 || this.free || it === 4) break; const F = Math.max(this.short(P, 'FL', 1), this.short(P, 'FR', -1)), K = Math.max(this.short(P, 'BL', 1), this.short(P, 'BR', -1)); const fin = () => { const ease = (c, t) => c + (t - c) * (1 - Math.exp(-dt * (this.walk && t < c ? .8 : 13))); /* 歩行中は一歩ごとに沈まず、必要なぶん低い姿勢を保つ */ const mx = this.walk ? .026 * S : 1; this.sF = ease(this.sF || 0, Math.min(mx, cy0 - cy)); this.sK = ease(this.sK || 0, Math.min(mx, hy0 - hy)); cy = cy0 - this.sF; hy = hy0 - this.sK; p[B.pelvis].y = hy; it = 3; }; if ((F < 5e-4 && K < 5e-4) || it === 3) { fin(); continue; } if (F > 0) cy = Math.max(rc + gc, cy - F * 1.12); if (K > 0) { hy = Math.max(rp + gh, hy - K * 1.12); p[B.pelvis].y = hy; } }
    if (P.fly > .01) { // 空中では重心まわりに回る
      chain(pit); const mx = (p[B.pelvis].x + p[B.chest].x) / 2, my = (p[B.pelvis].y + p[B.chest].y) / 2, mz = (p[B.pelvis].z + p[B.chest].z) / 2, f = clamp(P.fly); p[B.pelvis].x += ((this.free ? P.px * S : 0) - mx) * f; p[B.pelvis].y += (((P.hy * H0 + P.cy * C0) / 2) - my) * f; p[B.pelvis].z += ((R.pelvis.z + R.chest.z) / 2 + (this.free ? P.pz * S : 0) - mz) * f; chain(pit); }
    else if (upW > 0) { chain(pit); const low = Math.min(p[B.chest].y - rc - gc, 0); p[B.pelvis].y -= low; chain(pit); }

    if (un) { // 寝そべった時は、皮膚の一番低い点が床に触れる高さに合わせる
      const k = 1 - Math.exp(-dt * 7), low = l => { let m = 9; for (const w of l) { let y = 0, x = 0, z = 0; for (const [b, a, u, v, s] of w) { const j = b === B.belly ? B.sp2 : b; t1.set(u, v, s); if (j !== b) { t1.x += R.belly.x - R.sp2.x; t1.y += R.belly.y - R.sp2.y; t1.z += R.belly.z - R.sp2.z; } t1.applyQuaternion(q[j]); x += (t1.x + p[j].x) * a; y += (t1.y + p[j].y) * a; z += (t1.z + p[j].z) * a; } m = Math.min(m, y - g(x, z)); } return m; }, lim = .034 * S;
      this.lF += wF > .01 ? clamp((-.003 * S - low(un[0])) * k, -.02, .02) * wF : -this.lF * k; this.lK += wK > .01 ? clamp((-.005 * S - low(un[1])) * k, -.02, .02) * wK : -this.lK * k; this.lF = clamp(this.lF, -lim, lim); this.lK = clamp(this.lK, -lim, lim); { const w = smooth(.6, .3, Math.abs(P.roll)) * smooth(-.6, -.85, Math.max(P.BLa, P.BRa)) * Math.min(P.BLpl, P.BRpl), L = R.femBL.distanceTo(R.tibBL); this.lK = Math.max(this.lK, lerp(-lim, .022 * S + .56 * L + R.pelvis.y - R.femBL.y + gh - (hy0 - this.lK0), w)); } }

    // 首と頭：地面基準の向き(nk=0)と、背骨の延長としての向き(nk=1)を混ぜる。胴に頭が食い込む時は、触れるところまで曲げを戻す
    const nk = clamp(P.nk), hl = this.hl || (this.hl = Q()), lq = this.lq || (this.lq = Q()), neck = (f, up = 0) => { /* up：床をよけるために首ごと起こす角度。体がどちらへ転がっていても、世界の上へ向けて起こす */ if (up) { const n = w1_.set(0, 0, 1).applyQuaternion(q[B.neck1]); n.set(-n.z, 0, n.x); const L = n.length(); if (L < .2) n.set(1, 0, 0).applyQuaternion(q[B.chest]); lq.setFromAxisAngle(n.normalize(), up); }
      const e = v => v * f, np = P.np > -.45 ? P.np : lerp(-.45, P.np, f), hp = P.hp > -.4 ? P.hp : lerp(-.4, P.hp, f), qa = this.qa || (this.qa = Q()); qa.setFromAxisAngle(AY, e(P.ny)).multiply(q1.setFromAxisAngle(AX, -np)).multiply(q1.setFromAxisAngle(AZ, P.nr));
      const rel = (j, g) => this.qr.copy(q[j]).multiply(q1.setFromAxisAngle(AX, -np * g)).multiply(q1.setFromAxisAngle(AY, e(P.ny) * g));
      this.att('neck1', 'chest'); rel(B.chest, .5); q[B.neck1].slerp(qa, .55).slerp(this.qr, nk); const n0 = up ? w4_.copy(q[B.neck1]) : null; if (up) q[B.neck1].premultiply(tqN.identity().slerp(lq, .6));
      this.att('neck2', 'neck1', n0); rel(B.neck2, .5); q[B.neck2].slerp(qa, .8).slerp(this.qr, nk); if (up) { q[B.neck2].premultiply(lq); }
      this.att('head', 'neck2'); if (up) q[B.neck2].premultiply(tqN.copy(lq).invert()); hl.setFromAxisAngle(AY, e(P.hyw)).multiply(q1.setFromAxisAngle(AX, -hp)).multiply(q1.setFromAxisAngle(AZ, P.hr));
      this.qr.copy(q[B.neck2]).multiply(hl); q[B.head].copy(hl).slerp(this.qr, nk);
      const an = q[B.neck2].angleTo(q[B.head]); if (an > 1.15) q[B.head].slerp(q[B.neck2], 1 - 1.15 / an); if (up) { q[B.neck2].premultiply(lq); q[B.head].premultiply(lq); } }; // 首の曲げすぎを制限
    let nf = 1; neck(1); const hug = (.001 + .020 * (this.hug || 0)) * S; /* なめる時は、口もとが毛に埋まるぶんを許す */ if (this.headIn() > hug) { let lo = 0, hi = 1; for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; neck(m); if (this.headIn() > hug) hi = m; else lo = m; } nf = lo; } this.nf = this.nf == null || !(dt > 0) ? nf : this.nf + (nf - this.nf) * (1 - Math.exp(-dt * (nf < this.nf ? 14 : 5))); neck(this.nf);
    // 頭が地面にめり込まない
    { const hd = p[B.head], need = () => { const c = t1.set(0, 0, .035 * S).applyQuaternion(q[B.head]).add(hd); return g(c.x, c.z) + .031 * S * (1 + this.rig.body.fluff * .02) - c.y; }; const set = k => { neck(this.nf, k * 1.1); return need(); }; let up = 0, low = need(); // まず首を起こして避け、残りだけを持ち上げる（首は伸ばさない）
      if (low > .002 * S) { if (set(1) < .002 * S) { let lo = 0, hi = 1; for (let k = 0; k < 7; k++) { const m = (lo + hi) / 2; if (set(m) > .002 * S) lo = m; else hi = m; } up = hi; } } this.nu = this.nu == null || !(dt > 0) ? up : this.nu + (up - this.nu) * (1 - Math.exp(-dt * (up > this.nu ? 26 : 6))); low = set(this.nu > .001 ? this.nu : 0);
      low = clamp(low, 0, .018 * S); this.nl = !(dt > 0) ? low : (this.nl || 0) + (low - (this.nl || 0)) * (1 - Math.exp(-dt * 20)); if (this.nl > 1e-4) for (const n of ['neck1', 'neck2', 'head']) p[B[n]].y += this.nl * (n === 'neck1' ? .3 : n === 'neck2' ? .7 : 1); }
    const hq = q[B.head];
    this.att('jaw', 'head', q1.copy(hq).multiply(q3.setFromAxisAngle(AX, -JAW_OPEN - .045 + P.jaw)));
    const to = clamp(P.tgo) * .020 * S;
    ['tng1', 'tng2', 'tng3'].forEach((n, i) => { const par = i ? 'tng' + i : 'jaw'; const j = this.att(n, par); q[j].copy(q[B[par]]).multiply(q1.setFromAxisAngle(AX, P.tgo * (i ? .55 : .02) - P.tgu * (i ? 1.0 : .25))).multiply(q3.setFromAxisAngle(AY, P.tgs * (i ? .5 : .2))); p[j].add(t1.set(0, 0, i ? to * .3 : to).applyQuaternion(q[B.jaw])); const sh = 1 - smooth(.02, .16, P.jaw + P.tgo * .3); if (!i) p[j].add(t1.set(0, .003 * S * sh, -.014 * S * sh).applyQuaternion(q[B.jaw])); if (!i) p[j].add(t1.set(0, .0062 * S * this.rig.body.head * smooth(.25, .75, P.jaw), 0).applyQuaternion(q[B.jaw])); /* 大きく開けた時、舌は下あごの上に乗る */ this.scale[j] = 1 - .35 * sh; });
    for (const s of ['L', 'R']) {
      const k = s === 'L' ? 1 : -1, e = P['ear' + s] + P.ear; // 正:後ろ向き
      this.att('ear' + s, 'head', q1.copy(hq).multiply(q3.setFromAxisAngle(AY, k * (e * 1.0 + P.flat * .75))).multiply(q3.setFromAxisAngle(AZ, -k * (P.flat * .95 + Math.max(0, e) * .18))).multiply(q3.setFromAxisAngle(AX, -P.flat * .55 - e * .1)));
      this.att('eye' + s, 'head', q1.copy(hq).multiply(q3.setFromAxisAngle(AY, P.ey - k * .17)).multiply(q3.setFromAxisAngle(AX, -P.ex)));
    }

    { // 腹のたるみ：体の加速に遅れて揺れる
      const j = this.att('belly', 'sp2'), Yq = q2.setFromAxisAngle(AY, yaw), w = t1.copy(p[j]).applyQuaternion(Yq).add(pos), L = (.010 + .010 * Math.max(0, this.rig.body.fat)) * S, W = 3.1 * 6.2832, z = .20;
      if (!this.bOn || this.bw.distanceToSquared(w) > .04) { this.bw.copy(w); this.bv.set(0, 0, 0); this.bOn = true; }
      const h = Math.min(dt, .04); t2.copy(w).sub(this.bw).multiplyScalar(h * W * W).add(this.bv).divideScalar(1 + 2 * z * W * h + W * W * h * h); this.bv.copy(t2); this.bw.addScaledVector(t2, h);
      const o = t3.copy(this.bw).sub(w); if (o.length() > L) { o.setLength(L); this.bw.copy(w).add(o); } o.y *= 1.2; p[j].add(o.applyQuaternion(Yq.invert())); }
    { const o = this.view.mats.own, sh = this.view.shape.rig, e = v => { const c = clamp((v - .10) / .86 + P.sq * .35); return [lerp(-.05, sh.AU + .42 * sh.AL, c), lerp(0, .58 * sh.AL, c) + P.sq * .16]; }, L = e(clamp(P.lid + P.lidL)), Rr = e(clamp(P.lid + P.lidR)); o.uLidA.value.set(L[0], L[1], Rr[0], Rr[1]); o.uLid.value = Math.sin(clamp(sh.AU - Math.min(L[0], Rr[0]), -.4, 1)); }

    // 尾
    this.solveTail(P, dt, yaw, pos);
    // 四肢
    { const sn = clamp((p[B.chest].y - p[B.pelvis].y) / Math.max(.05, p[B.chest].distanceTo(p[B.pelvis]))); this.sitW = smooth(.42, .82, sn) * smooth(.62, .42, P.hy) * (1 - upW * .6); this.sitK = this.sitK == null ? this.sitW : this.sitK + (this.sitW - this.sitK) * (1 - Math.exp(-dt * 6)); } // どれだけ「お座り」か
    this.tuck = P.sb > 1.5 && Math.abs(P.roll) > .8; for (let i = 0; i < 4; i++) this.leg(P, LEGS[i], i < 2, i % 2 ? -1 : 1); for (const l of ['FL', 'FR']) { const a = this.arm[l]; if (a) { a.sg0 = a.sg; if (a.dl) (a.dl0 || (a.dl0 = V())).copy(a.dl); } } this.tOK = true;

    // 行列へ書き出し
    this.wst = clamp(upW) * smooth(.62, .42, P.hy) * (this.free ? 0 : 1); /* 上体を起こして座ると、胴の皮膚と脂肪が下がって腰のくびれが埋まる */ const sitW = this.sitW * (1 - .45 * this.wst); // 座ると腰まわりの肉が下へ寄り、お尻が広がる
    this.breath += dt * (P.breath || 1) * 2.2; const br = 1 + Math.sin(this.breath) * .016, Y = this.yawQ.setFromAxisAngle(AY, yaw), bones = this.view.bones;
    for (let i = 0; i < BONES.length; i++) {
      const M = bones[i].matrixWorld; t1.copy(p[i]).applyQuaternion(Y); q1.multiplyQuaternions(Y, q[i]);
      const wst = this.wst, b = i >= B.sp1 && i <= B.sp3 ? br * (1 + wst * (i === B.sp2 ? .17 : i === B.sp3 ? .10 : .05)) : i === B.belly ? 1 + wst * .20 : i === B.chest ? 1 + (br - 1) * .5 : 1, sw = sitW ? SITW[i] : null; M.compose(t1, q1, i >= B.t0 && i <= B.t8 && P.tpuff ? sc.set(1 + P.tpuff, 1 + P.tpuff, 1) : i >= B.tng1 && i <= B.tng3 ? sc.setScalar(this.scale[i]) : sw ? sc.set(b * (1 + sw[0] * sitW), b * (1 + sw[1] * sitW), 1 + sw[2] * sitW) : sc.set(b, b, 1));
    }
    this.head.copy(p[B.head]).applyQuaternion(Y); this.hdL.set(0, 0, 1).applyQuaternion(hq); this.headDir.copy(this.hdL).applyQuaternion(Y); this.mouth.set(0, -.021, .058).multiplyScalar(this.rig.hk * 1000).applyQuaternion(hq).add(p[B.head]);
  }

  solveTail(P, dt, yaw, pos) {
    const { R, S, p, q, g } = this, B = BI, L = this.rig.tl, T = this.tail, t = this.time = (this.time || 0) + dt;
    this.att('t0', 'pelvis'); T[0].copy(p[B.t0]); const abs = .85 * (1 - Math.min(1, Math.abs(P.roll) * .8)), cur = q[B.pelvis].clone().multiply(q1.setFromAxisAngle(AX, P.tp)).slerp(q3.setFromAxisAngle(AX, P.tp), abs).premultiply(q1.setFromAxisAngle(AY, P.ty));
    const first = !this.tw, Y = q2.setFromAxisAngle(AY, yaw).clone(), iY = Y.clone().invert(); if (first) this.tw = T.map(() => V());
    const ideal = this.ti || (this.ti = Array.from({ length: TAILN }, () => Q()));
    for (let i = 0; i < TAILN; i++) {
      const u = i / TAILN, wv = P.tw * Math.sin(t * 6.283 * P.tf - i * .55) * (.25 + u) + P.tn * 2 * Math.sin(t * 8.1 * P.tf - i * .9) * Math.max(0, u - .45) * 2;
      cur.multiply(q1.setFromAxisAngle(AX, P.tc + P.tt * smooth(.45, 1, u) * 2)).multiply(q1.setFromAxisAngle(AY, wv * .5)).premultiply(q1.setFromAxisAngle(AY, P.tyc)); ideal[i].copy(cur);
      const d = t1.set(0, 0, -1).applyQuaternion(cur); T[i + 1].copy(T[i]).addScaledVector(d, L);
      const gy = g(T[i + 1].x, T[i + 1].z) + .011 * S * (1 - u * .4) * Math.max(1, this.rig.body.tailR * .8);
      if (T[i + 1].y < gy) { T[i + 1].y = gy; t2.copy(T[i + 1]).sub(T[i]); const hz = Math.hypot(t2.x, t2.z) || 1e-5, vy = clamp(t2.y, -L, L), k = Math.sqrt(Math.max(0, L * L - vy * vy)) / hz; T[i + 1].set(T[i].x + t2.x * k, T[i].y + vy, T[i].z + t2.z * k); }
    }
    // 慣性：ばねでつながった鎖として、根元の動きが先端へ伝わり、行きすぎて戻る
    const TV = this.tv || (this.tv = T.map(() => V())), hh = Math.min(dt, .04);
    for (let i = 1; i <= TAILN; i++) {
      const w = t1.copy(T[i]).applyQuaternion(Y).add(pos), W = this.tw[i], f = lerp(7.5, 2.3, i / TAILN) * 6.2832, z = lerp(.85, .5, i / TAILN);
      if (first || W.distanceToSquared(w) > .12) { W.copy(w); TV[i].set(0, 0, 0); } else { t3.copy(w).sub(W).multiplyScalar(hh * f * f).add(TV[i]).divideScalar(1 + 2 * z * f * hh + f * f * hh * hh); TV[i].copy(t3); W.addScaledVector(t3, hh); }
      t2.copy(W).sub(pos).applyQuaternion(iY); const prev = T[i - 1]; t2.sub(prev).normalize(); T[i].copy(prev).addScaledVector(t2, L);
      const gy = g(T[i].x, T[i].z) + .010 * S; if (T[i].y < gy) T[i].y = gy; if (i > 2 && this.tOK) for (const [n, r] of TAILOFF) { const c = p[B[n]], X = T[i].x - c.x, Y0 = T[i].y - c.y, Z = T[i].z - c.z, R0 = r * S; if (Math.abs(Y0) > R0) continue; const h = Math.hypot(X, Z) || 1e-4, e = Math.sqrt(R0 * R0 - Y0 * Y0) - h; if (e > 0) { T[i].x += X / h * e; T[i].z += Z / h * e; } } if (this.tip && i > 1) this.tip(T[i], .011 * S, true);
    }
    for (let i = 0; i < TAILN; i++) { p[B.t0 + i].copy(T[i]); const id = t1.set(0, 0, -1).applyQuaternion(ideal[i]); t2.copy(T[i + 1]).sub(T[i]).normalize(); q[B.t0 + i].setFromUnitVectors(id, t2).multiply(ideal[i]); }
  }

  // 接地すべき足に、脚の長さがどれだけ足りないか
  short(P, l, k) { if (held(P, l) < .7 || this.swg[(l[0] === 'F' ? 0 : 2) + (k < 0 ? 1 : 0)]) return 0; const { R, S, p, q, g } = this, fr = l[0] === 'F', par = fr ? 'chest' : 'pelvis', n1 = (fr ? 'hum' : 'fem') + l, n2 = (fr ? 'rad' : 'tib') + l, n3 = 'paw' + l, nb = 'ball' + l, bx = R[nb].x + k * P[l + 'x'] * S, bz = R[nb].z + P[l + 'z'] * S;
    const w = t1.copy(R[n3]).sub(R[nb]).applyQuaternion(q1.copy(this.slope).multiply(q2.setFromAxisAngle(AX, P[l + 'a']))); w.x += bx; w.y += g(bx, bz) + R[nb].y + P[l + 'y'] * S; w.z += bz; const A = t2.copy(R[n1]).sub(R[par]).applyQuaternion(q[BI[par]]).add(p[BI[par]]), L = (R[n1].distanceTo(R[n2]) + R[n2].distanceTo(R[n3])) * .985; if (fr) this.shoulder(l, w, k, 1, A); const D = A.distanceTo(w); if (D <= L) return 0; const h = Math.hypot(A.x - w.x, A.z - w.z), v = A.y - w.y; return Math.min(.06 * S, v - Math.sqrt(Math.max(0, L * L - h * h))); }

  // ---- 自分の体との重なり ----
  // 点Xが胴の中か（背中側も「通れない側」とみなす）。中なら out に、その脚の側の脇・腹側・前後の端のうち近いほうへの押し出し量を入れて深さを返す
  trunkOut(X, k, m, out, mem, inner = false) { const { p, q, S } = this, f = Math.max(0, this.rig.body.fat); let bd = 1e9, bi = 0, bt = 0; for (let i = 0; i < 4; i++) { const a = p[i], b = p[i + 1], x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, L2 = x * x + y * y + z * z || 1e-9; let t = ((X.x - a.x) * x + (X.y - a.y) * y + (X.z - a.z) * z) / L2; t = clamp(t, i ? 0 : -1.2, i < 3 ? 1 : 2.4); const c = clamp(t), d = (X.x - a.x - x * c) ** 2 + (X.y - a.y - y * c) ** 2 + (X.z - a.z - z * c) ** 2; if (d < bd - 1e-9) { bd = d; bi = i; bt = t; } }
    const a = p[bi], b = p[bi + 1], F = c1.subVectors(b, a), L = F.length() || 1e-6; F.divideScalar(L); const qq = c4.copy(q[bi]).slerp(q[bi + 1], clamp(bt)), U = c2.set(0, 1, 0).applyQuaternion(qq); U.addScaledVector(F, -U.dot(F)).normalize(); const Rt = c3.crossVectors(U, F), t = bt * L, dx = X.x - a.x - F.x * t, dy = X.y - a.y - F.y * t, dz = X.z - a.z - F.z * t, u = dx * Rt.x + dy * Rt.y + dz * Rt.z, v = dx * U.x + dy * U.y + dz * U.z;
    const lat = this.halfW * (bi === 3 ? .88 : .96) + m, bel = (.083 + .010 * f - (bi === 0 ? .012 : 0)) * S + m; if (v < -bel || Math.abs(u) > lat || (inner && v > .022 * S + m)) return 0; const back = bi === 0 && bt < 0 ? .036 * S + m + t : 1e9, frt = bi === 3 && bt > 1 ? .050 * S + m - (t - L) : 1e9; if (back < 0 || frt < 0) return 0;
    const du = lat - k * u, dv = v + bel, C = [du, dv, frt, back]; let n = 0; for (let i = 1; i < 4; i++) if (C[i] < C[n]) n = i; if (this.tuck) { C[0] += .06 * S; C[2] = C[3] = 1e9; n = C[0] < C[1] ? 0 : 1; } if (mem) { if (mem.n != null && C[mem.n] < C[n] + .022 * S) n = mem.n; mem.n = n; } const e = C[n]; if (n === 0) out.copy(Rt).multiplyScalar(k * e); else if (n === 1) out.copy(U).multiplyScalar(-e); else out.copy(F).multiplyScalar(n === 2 ? e : -e); return inner ? Math.min(e, C[0], C[1], .022 * S + m - v) : Math.min(e, C[0], C[1]); }
  // 頭（頭蓋と口もと）の中か
  headOut(X, m, out) { const { p, q, S } = this, H = p[BI.head], e = S * this.rig.body.head; let r = 0; out.set(0, 0, 0); for (const [y, z, R] of HEADS) { const c = c1.set(0, y * e, z * e).applyQuaternion(q[BI.head]).add(H), d = c2.subVectors(X, c), L = d.length() || 1e-5, w = R * e + m - L; if (w > r) { r = w; out.copy(d).multiplyScalar(w / L); } } return r; }
  // 頭が胴に食い込む深さ
  headIn() { const { p, q, S } = this, H = p[BI.head], e = S * this.rig.body.head, h = this.halfW; let m = 0; for (const [y, z, R] of HEADS) { const c = c1.set(0, y * e, z * e).applyQuaternion(q[BI.head]).add(H); for (const [n, dy, r] of [[0, -.030, .98], [1, -.034, 1], [2, -.034, 1], [3, -.036, .94]]) { const b = c2.set(0, dy * S, 0).applyQuaternion(q[n]).add(p[n]); m = Math.max(m, R * e + h * r - c.distanceTo(b)); } } return m; }
  // 足先の行き先を、脚の長さの範囲で、体の外へ
  freeFoot(T, A, mx, k, mem, m, face) { const o = c5; for (let i = 0; i < 5; i++) { const L = c6.subVectors(T, A), D = L.length(); if (D > mx) T.copy(A).addScaledVector(L, mx / D); let n = 0; if (this.trunkOut(T, k, m, o, mem) > 0) { T.add(o); n = 1; } if (!this.tuck && !face && this.headOut(T, m, o) > 0) { T.add(o); n = 1; } if (!n) break; } return T; }

  // 肩：肩甲骨は胸郭の上で回り、わずかに滑る。腕の振りの三分の一を受けもつ（脚が届くかの判定と、実際の脚で同じ計算を使う）
  shoulder(l, W, k, up, A, commit) { const { R, S, p, q } = this, qb = q[BI.chest], pb = p[BI.chest], sc = 'scap' + l, M = this.arm || (this.arm = {}), st = M[l] || (M[l] = { fix: 0, lag: 0 }); if (!st.a0) { const r = c1.copy(R['paw' + l]).sub(R[sc]); st.a0 = Math.atan2(r.z, -r.y); st.off = V().copy(R['hum' + l]).sub(R[sc]); st.top = V().copy(R[sc]).sub(R.chest); const a = R['hum' + l].distanceTo(R['rad' + l]), b = R['rad' + l].distanceTo(R['paw' + l]); st.far = gap(a, b, ROM.elbow[1]); st.near = gap(a, b, .80); }
    const T0 = c2.copy(st.top).applyQuaternion(qb).add(pb), w = c3.copy(W).sub(T0).applyQuaternion(c4.copy(qb).invert()); let ph = Math.atan2(w.z, -w.y) - st.a0; if (ph < -2.2) ph += 6.2832; const s1 = soft(ph * .40 * smooth(.013, .049, Math.hypot(w.y, w.z) / S) + st.fix, -ROM.blade, ROM.blade), kS = st.sg0 == null || !(this.dt > 0) ? 1 : 1 - Math.exp(-this.dt * (this.walk || this.free ? 40 : 18)), sg = lerp(st.sg0 ?? s1, s1, kS), ab = clamp((w.x * k / S - .036) * 2, -.10, .16);
    const qs = (this.qs || (this.qs = Q())).copy(qb).multiply(q3.setFromAxisAngle(AX, -sg)).multiply(q3.setFromAxisAngle(AZ, k * ab)); A.copy(st.off).applyQuaternion(qs).add(T0); const d = c3.copy(W).sub(A), L = d.length(), g = clamp(L - st.far * .97, 0, ROM.glide * S) / (L || 1), li = this.load ? this.load[k > 0 ? 0 : 1] : 1; d.multiplyScalar(g); if (L < st.near) { const U = c1.set(0, 1, 0).applyQuaternion(qb); d.copy(W).sub(A); const m = -d.dot(U), h = clamp(-m + Math.sqrt(Math.max(0, m * m - L * L + st.near * st.near)), 0, .030 * S); d.copy(U).multiplyScalar(h); } /* 低くかがむと、肩甲骨が背中の上へせり上がる */ d.y += (li - .5) * .009 * S * up; if (this.dt > 0 && !this.walk && !this.free) { const o = st.dl0; if (o) d.lerp(w1_.copy(o).applyQuaternion(qb), Math.exp(-this.dt * 16)); if (commit) (st.dl || (st.dl = V())).copy(d).applyQuaternion(w4_.copy(qb).invert()); } A.add(d); if (commit) { p[BI[sc]].copy(T0).add(d); q[BI[sc]].copy(qs); st.sg = sg; } return A; }

  leg(P, l, front, k) {
    const { R, S, p, q } = this, fg = this.walk && !this.free && this.fg ? this.fg[(l[0] === 'F' ? 0 : 2) + (k < 0 ? 1 : 0)] : null, g = fg != null ? () => fg : this.hop > .002 ? (x, z) => this.g(x, z) - this.hop : this.g, // 歩いている間は、足ごとに踏んでいる段の高さを使う。跳ねている間、脚は床までの隙間を知っている
      st0 = (this.arm || (this.arm = {}))[l] || (this.arm[l] = { fix: 0, lag: 0 }), i4 = (front ? 0 : 2) + (k < 0 ? 1 : 0), kE = this.dt > 0 ? 1 - Math.exp(-this.dt * 6) : 1, B = BI, o = n => P[l + n], par = front ? 'chest' : 'pelvis', qb = q[B[par]], pb = p[B[par]];
    const n1 = (front ? 'hum' : 'fem') + l, n2 = (front ? 'rad' : 'tib') + l, n3 = 'paw' + l, nb = 'ball' + l;
    // 目標：接地 / 体に対して自由 / 地面基準のまま力を抜く / 口もと
    const bx = R[nb].x + k * o('x') * S, bz = R[nb].z + o('z') * S, a = o('a') - (front ? 0 : st0.da || 0), pl = clamp(o('pl')), mo = front ? clamp(o('m')) : 0, wq = front && this.cw ? clamp(o('w')) : 0, fq = Math.max(clamp(o('q')), front ? mo : clamp(o('m')), smooth(.01, .18, wq) * (1 - smooth(.86, .99, wq))) /* 床と木のあいだを運ぶ間は、腕の力を抜く */ * pl, hold = pl * (1 - fq), tk = front ? smooth(.7, 1.6, a) * hold : 0; // tk 香箱：手首を折りたたみ、足先を胸の下へしまう
    const ball = t1.set(bx, (this.free ? 0 : g(bx, bz)) + R[nb].y + o('y') * S, bz).clone(); if (hold > .5 && !this.free && !this.quick && !this.walk && Math.min(P.hy, P.cy) < .72 && Math.abs(P.roll) < .4 && P.hy > .4 && tk < .5) { c7.set(ball.x, ball.y + .030 * S, ball.z + (front ? -.004 : -.022) * S); const e = this.trunkOut(c7, k, .008 * S, c5, null, true); this.px[i4] += (Math.min(Math.max(e, 0), (front ? .035 : .008) * S) - this.px[i4]) * kE; } else this.px[i4] *= 1 - kE; ball.x += k * this.px[i4];
    const cw = front && this.cw ? clamp(o('w')) : 0, CW = cw > 0 ? this.cw[l] : null; if (CW) { const f = CW.p.y - ball.y > .12 * S ? 1 : 0, u = lerp(cw, smooth(0, .48, cw), f), v = lerp(cw, smooth(.16, 1, cw), f); ball.set(lerp(ball.x, CW.p.x, u), lerp(ball.y, CW.p.y, v), lerp(ball.z, CW.p.z, u)); } // 先に木へ寄せ、木に沿って上げる（肩の横を突っ切らない）
    if (mo > 0) { const e = S * this.rig.body.head; c7.set(k * (.009 + o('u')) * e, (-.027 + o('v')) * e, (.069 + o('d')) * e).applyQuaternion(q[B.head]).add(p[B.head]); ball.lerp(c7, mo); }
    if (this.tip && !this.free && hold > .3 && cw < .3) this.clear(st0, 'cB', ball, .017 * S, true, false, 40); const qp = q1.copy(this.slope).multiply(q2.setFromAxisAngle(AX, a)).clone(), sl = CW ? Q().copy(this.slope).slerp(CW.q, cw) : this.slope; if (CW) qp.slerp(CW.w, cw); const back = R[n3].clone().sub(R[nb]);
    const wr = back.clone().applyQuaternion(qp).add(ball);
    if (!front) { // 伏せた時は、ももを前へ倒し、かかとを股関節のすぐ下に畳む。脚の長さや太さが違っても股関節が体から外れないよう、足のほうを寄せる
      const w = hold > .5 && !this.free && !this.walk ? smooth(.49, .45, P.hy) * smooth(.62, .54, P.cy) * smooth(.6, .4, Math.abs(P.roll)) * smooth(-.6, -.85, o('a')) : 0; let t = 0; if (w > .001) { const A0 = c5.copy(R[n1]).sub(R[par]).applyQuaternion(qb).add(pb), L = R[n1].distanceTo(R[n2]), h = A0.y - wr.y, D = L * .60; t = (A0.z - Math.sqrt(Math.max((.08 * L) ** 2, D * D - h * h)) - wr.z) * w; } st0.zl = this.dt > 0 ? (st0.zl || 0) + (t - (st0.zl || 0)) * (1 - Math.exp(-this.dt * 9)) : t; ball.z += st0.zl; wr.z += st0.zl; }
    const fr = V(R[n3].x + k * o('x') * S, R[n3].y + o('y') * S, R[n3].z + o('z') * S).sub(R[par]).applyQuaternion(qb).add(pb); fr.y = Math.max(fr.y, g(fr.x, fr.z) + .010 * S);
    if (this.tip && pl < .9) this.clear(st0, 'cF', fr, this.free ? .024 * S : .014 * S, false, this.free, 45); const fb = (this.fbk || (this.fbk = {}))[l] || (this.fbk[l] = V());
    const u1 = t2.copy(R[n2]).sub(R[n1]).clone(), u2 = R[n3].clone().sub(R[n2]), l1 = u1.length(), l2 = u2.length(), loose = hold < .6 && !this.free && !this.direct /* direct：跳躍の前後。足の行き先は jump.js が決める */, mem = (this.side || (this.side = {}))[l] || (this.side[l] = {}), J = this.arm || (this.arm = {}), st = J[l] || (J[l] = { fix: 0, lag: 0 });
    const lo = gap(l1, l2, (front ? ROM.elbow : ROM.knee)[0]), hi = gap(l1, l2, (front ? ROM.elbow : ROM.knee)[1]), X = V(k, 0, 0).applyQuaternion(qb), A = V(), T = V(), d = V(), b = V(), ax = V(), E = V(), qf = Q(), qc = Q(); let D = 0, ca = 1, sa = 0; if (front) {
      const smoothH = !this.walk && !this.free && this.dt > 0, pf = st.qf ? qf.copy(qb).multiply(st.qf) : null; qc.copy(qp);
      if (pf) { let f = 2 * Math.atan2(c4.copy(pf).invert().multiply(qp).x, c4.w); f -= 6.2832 * Math.round(f / 6.2832); if (tk > .05 && f < -ROM.wristBack - .5) f += 6.2832; /* 香箱で深く折りたたんだ手首が、反対側へ跳ね返らない */ const f1 = clamp(f, -ROM.wristBack, lerp(ROM.wristPalm, ROM.wristTuck, tk)); if (f1 !== f) qc.multiply(c4.setFromAxisAngle(AX, f1 - f));
        if (fq > .001 || pl < .999) { const ff = lerp(.22 + .38 * smooth(1.7, .6, st.el || 1.7) - o('n'), a, smooth(.7, .3, pl)); c4.copy(pf).multiply(q3.setFromAxisAngle(c5.copy(u2).normalize(), -k * soft(o('r'), -ROM.supinate, ROM.supinate) * .8)).multiply(q3.setFromAxisAngle(AX, soft(ff + st.lag, -ROM.wristBackFree, ROM.wristPalm))); qc.slerp(c4, Math.max(fq, 1 - pl)); } }
      if (smoothH && st.qc) { const t = q3.copy(qc), an = st.qc.angleTo(t); qc.copy(st.qc).slerp(t, Math.min(1 - Math.exp(-this.dt * 24), 15 * this.dt / Math.max(an, 1e-4))); } } else qc.copy(qp);
    const place = () => { E.copy(A).addScaledVector(d, l1 * ca).addScaledVector(b, l1 * sa); }, turn = r => { b.applyAxisAngle(d, r); place(); }, axis = () => front ? ax.crossVectors(d, b) : ax.crossVectors(b, d);
    const cost = e => { let c = 0; for (const [a0, b0, f, m] of [[A, e, .62, .012], [A, e, 1, .013], [e, T, .35, .011], [e, T, .7, .010]]) { c7.copy(a0).lerp(b0, f); const x = this.trunkOut(c7, k, m * S, c5, null), y = this.headOut(c7, m * S, c6), z = g(c7.x, c7.z) + .012 * S - c7.y; c += Math.max(0, x) + Math.max(0, y) * (1 - mo) + Math.max(0, z); } return c; };
    const nIt = 1, tgt0 = V(), tq0 = V(); let ofs = null; const tn = r => { b.applyAxisAngle(d, r); }, flr = (m, mx = 9) => { for (let i = 0; i < 2; i++) { const r = swing(NY, -((fg != null ? Math.min(fg, this.gb0[l[0] === 'F' ? 1 : 0]) : g(E.x, E.z)) + m), A, d, b, l1 * ca, l1 * sa, st, 'fs', X); if (!r) break; tn(clamp(r, -mx, mx)); place(); if (mx < 9) break; } };
    for (let it = 0; it < nIt; it++) {
      // 手首の位置は、足先の位置と手首の曲がりから決まる
      wr.copy(back).applyQuaternion(front ? qc : qp).add(ball); if (!front) wr.z += 0; T.copy(fr).lerp(wr, pl).addScaledVector(fb, 1 - pl); tgt0.copy(T);
      if (front) this.shoulder(l, T, k, 1 - Math.min(1, Math.abs(P.roll)), A, true); else A.copy(R[n1]).sub(R[par]).applyQuaternion(qb).add(pb);
      if (loose) { if (it === 0 || fq > .01) { c5.copy(T); this.freeFoot(T, A, hi * .995, k, mem, (mo > .3 ? -.004 : .013) * S, mo > .3); } if (it === 0) { w2_.subVectors(T, tq0.copy(tgt0)).applyQuaternion(w4_.copy(qb).invert()); ofs = follow(st, 'of', w2_, 15, this.dt); } T.copy(fr).lerp(wr, pl).addScaledVector(fb, 1 - pl).add(tq0.copy(ofs).applyQuaternion(qb)); { const iq = w4_.copy(qb).invert(); w2_.copy(T).sub(pb).applyQuaternion(iq); T.copy(follow(st, 'tf', w2_, this.quick ? 40 : 30, this.dt)).applyQuaternion(qb).add(pb); } { const L = c5.subVectors(T, A), n = L.length(); if (n > hi * .995) T.copy(A).addScaledVector(L, hi * .995 / n); } } else { mem.n = null; if (st.of) { st.of.multiplyScalar(.8); st.ofv.set(0, 0, 0); } st.tf = null; st.tfv = null; }
      d.copy(T).sub(A); D = d.length(); d.divideScalar(D || 1);
      if (front && loose) { const c0 = d.dot(X), c = soft(c0, -.64, .78); if (c !== c0) { d.addScaledVector(X, -c0).normalize().multiplyScalar(Math.sqrt(1 - c * c)).addScaledVector(X, c); } } // 腕は真横や背中側へは回らない
      if (hold > .5 && !this.free && D < lo * 1.15) { const w = smooth(1.15, 1, D / lo); d.y -= .6 * w; d.normalize(); D = Math.max(D, lo); c5.copy(T).addScaledVector(d, -D).sub(A); A.add(c5); if (front) p[B['scap' + l]].add(c5); } // 関節が畳みきる前に、体のほうが上へ逃げる。足は床から動かさない
      const D1 = loose ? soft(D, lo, hi) : clamp(D, lo, hi); if (D1 !== D || (front && loose)) { D = D1; T.copy(A).addScaledVector(d, D); } ca = clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1); sa = Math.sqrt(1 - ca * ca);
      if (front) { // 肘は蝶番。軸は体を横切るので、いつも肋骨に沿って後ろへ曲がる
        c5.set(1, 0, 0).applyQuaternion(qb); b.crossVectors(c5, d); const el = b.length(); b.divideScalar(Math.max(el, 1e-3)); if (el < .45) { c6.set(0, -.6, -1).applyQuaternion(qb); c6.addScaledVector(d, -c6.dot(d)).normalize(); b.lerp(c6, smooth(.45, .1, el)); } b.addScaledVector(d, -b.dot(d)).normalize();
        const ot = c6.copy(X).addScaledVector(d, -X.dot(d)).normalize(), e0 = c5.copy(b); const al = clamp(.03 - o('k') + .12 * fq, -.6, 1.2);
        b.copy(e0).multiplyScalar(Math.cos(al)).addScaledVector(ot, Math.sin(al)).normalize(); const xa = X.dot(A); tn(swing(X, xa + Math.sin(ROM.abduct) * l1, A, d, b, l1 * ca, l1 * sa)); tn(swing(c6.copy(X).negate(), Math.sin(ROM.adduct) * l1 - xa, A, d, b, l1 * ca, l1 * sa));
      } else {
        ax.set(1, 0, 0).applyQuaternion(qb); ax.addScaledVector(d, -ax.dot(d)); if (ax.lengthSq() < .02) ax.set(0, 0, 1).applyQuaternion(qb).addScaledVector(d, -d.z); ax.normalize(); b.crossVectors(ax, d).negate();
        // 猫の膝は前を向く。深く畳むほど、腹のわきに沿うぶんだけわずかに外へ出る（横へは開かない）
        const fold = smooth(.80, .34, D / (l1 + l2)), out = (lerp(.002, .016, fold) + .010 * clamp(o('k'), -.5, .5) * fold + .004 * this.sitK) * S, om = c6.crossVectors(d, b), m0 = X.dot(b), m1 = X.dot(om), m = Math.hypot(m0, m1) * l1 * sa, q0 = m > 1e-6 ? (out - X.dot(d) * l1 * ca) / m : 2; if (Math.abs(q0) < 4) { const t0 = Math.atan2(m1, m0), a0 = Math.acos(clamp(q0, -1, 1)), u = wrapA(t0 + a0), v = wrapA(t0 - a0); tn(clamp(Math.abs(u) < Math.abs(v) ? u : v, -.9, .9)); } }
      place();
      flr(.015 * S); // 肘・膝が地面に潜らない
      if (front && (loose || (!this.free && !this.quick && Math.min(P.hy, P.cy) < .72))) { // 肘・膝の向き：すねや前腕が体を通らない角度を選ぶ
        const c0 = it ? 0 : cost(E), sw = this.sw || (this.sw = {}); if (!it) { let bestA = 0; if (c0 > (loose ? .001 : .006 * S) || sw[l]) { let bc = c0; for (const an of loose && Math.abs(P.roll) > .9 ? SWF : SWB) { const v = V().copy(b).applyAxisAngle(d, an), e = A.clone().addScaledVector(d, l1 * ca).addScaledVector(v, l1 * sa), c = cost(e) + Math.abs(an) * .0012 * S + Math.abs(an - (sw[l] || 0)) * .0012 * S; if (c < bc - 1e-5) { bc = c; bestA = an; } } } sw[l] = (sw[l] || 0) + (bestA - (sw[l] || 0)) * (1 - Math.exp(-this.dt * 9)); if (Math.abs(sw[l]) < .01) sw[l] = 0; } if (sw[l]) turn(sw[l]); }
      if (front && Math.abs(P.roll) < .9) { // 肘は胸の横に沿って後ろか下を向く。上げた前脚でも、肘が真横へ張ることはない
        const mx = (lerp(.024, .016, hold) + .09 * smooth(.35, .6, Math.abs(P.roll)) + .014 * cw) * S, r = swing(X, X.dot(A) + mx, A, d, b, l1 * ca, l1 * sa); if (r) { tn(r); place(); } if (Math.abs(P.roll) < .6) { const e = swing(UY, A.y + (.038 + .12 * cw) * S, A, d, b, l1 * ca, l1 * sa); if (e) { tn(e); place(); } } /* 肘は肩より上へは出ない */ if (!this.free) flr(.013 * S); }
      if (!it || front) { const fast = this.walk || this.quick || this.free; if (it === 0) st.b0 = st.bk ? V().copy(st.bk) : null; else if (st.b0) { st.bk.copy(st.b0); st.bkW = st.w0; } if (it === 0) st.w0 = st.bkW || 0; chase(st, 'bk', b, d, qb, fast ? 30 : 17, fast ? 24 : 13, this.dt); place(); if (!this.free) { flr((fast ? .012 : .006) * S, (fast ? 26 : 13) * this.dt); st.bk.copy(b).applyQuaternion(w4_.copy(qb).invert()); } } // 肘・膝の向きは筋肉の速さでしか回らない
      axis(); alignQ(q[B[n1]], AX, u1, ax, c5.subVectors(E, A)); alignQ(q[B[n2]], AX, u2, ax, c6.subVectors(T, E)); qf.copy(q[B[n2]]);
      if (!front) break;
      { const an = c5.copy(p[B['scap' + l]]).sub(A).angleTo(c6.copy(E).sub(A)), [x0, x1] = ROM.shoulder, er = an < x0 ? an - x0 : an > x1 ? an - x1 : 0; st.fix = clamp(st.fix * (it ? 1 : .9) + er * .4, -.5, .5); } // 上腕が限界まで回ったら、肩甲骨がゆずる
      (st.qf || (st.qf = Q())).copy(w4_.copy(qb).invert()).multiply(qf); st.el = Math.acos(clamp((l1 * l1 + l2 * l2 - D * D) / (2 * l1 * l2), -1, 1));
    }
    if (!front) { const h = c5.subVectors(E, T).angleTo(c6.copy(back).negate().applyQuaternion(qp)), e = hold > .5 && !this.free && !this.walk ? ROM.hock[0] + .22 - h : -1, t = e > 0 ? Math.min(.7, (st.da || 0) + e) : Math.min(st.da || 0, Math.max(0, (st.da || 0) + e + .1)); st.da = clamp((st.da || 0) + (t - (st.da || 0)) * (1 - Math.exp(-this.dt * 8)), 0, .7); { const lo = lerp(-1.29, -.98, smooth(.42, .50, P.hy)); /* しゃがむ姿勢では、かかとを床まで寝かせない */ if (o('a') - st.da < lo) st.da = Math.max(0, o('a') - lo); } }
    p[B[n1]].copy(A); p[B[n2]].copy(E); p[B[n3]].copy(T); const W = T;
    if (front) { if (this.dt > 0) { const vy = st.y == null ? 0 : (T.y - st.y) / this.dt; st.lag += (clamp(vy / S * -.9, -.45, .32) * Math.max(fq, 1 - pl) - st.lag) * (1 - Math.exp(-this.dt * 12)); st.y = T.y; } q[B[n3]].copy(qc); (st.qc || (st.qc = Q())).copy(qc); } // 手首は、速い前腕の動きに遅れて付いてくる
    else { const w = Math.max(fq, 1 - pl); if (w > .001) this.hang(P, l, k, w, pl, A, qb, ball, fr, u1, u2, qp, st, cost, mem); else { q[B[n3]].copy(qp); st.h = null; } }
    { // 骨がひとっ飛びに回らないための最後の歯止め。腕や脚が畳みきる瞬間など、向きが決まりにくい所を通る時も、筋肉の速さを超えない
      const H = st.hq || (st.hq = [Q(), Q(), Q()]), L = [q[B[n1]], q[B[n2]], q[B[n3]]], iq = w4_.copy(qb).invert(), on = st.hqOn && this.dt > 0; let hit = false; for (let i = 0; i < 3; i++) { const r = c4.copy(iq).multiply(L[i]); if (on) { const an = H[i].angleTo(r), m = (this.walk || this.free ? 62 : this.fast ? 27 : 15) * this.dt; if (an > m) { r.copy(q3.copy(H[i]).slerp(r, m / an)); hit = true; } } H[i].copy(r); if (hit) L[i].copy(qb).multiply(r); } st.hqOn = true; if (hit) { p[B[n2]].copy(u1).applyQuaternion(L[0]).add(p[B[n1]]); p[B[n3]].copy(u2).applyQuaternion(L[1]).add(p[B[n2]]); } }
    // 足先
    const Wp = p[B[n3]], bp = back.negate().clone().applyQuaternion(q[B[n3]]).add(Wp), tq = Q(); if (!this.free) { const v = c7.set(0, 0, .017 * S).add(back).applyQuaternion(q[B[n3]]), y = g(Wp.x + v.x, Wp.z + v.z) + .009 * S - Wp.y, L = v.length(), hz = Math.hypot(v.x, v.z), an = v.y < y && hz > 1e-4 ? Math.min(1.4, Math.asin(clamp(y / L, -1, 1)) - Math.asin(clamp(v.y / L, -1, 1))) * smooth(.6, .3, hold) : 0; st.fa = this.dt > 0 ? (st.fa || 0) + (an - (st.fa || 0)) * (1 - Math.exp(-this.dt * 16)) : an; if (st.fa > .002 && hz > 1e-4) { q[B[n3]].premultiply(c4.setFromAxisAngle(c5.set(-v.z / hz, 0, v.x / hz), st.fa)); bp.copy(back).applyQuaternion(q[B[n3]]).add(Wp); } } /* 投げ出した足先が床に潜らない */ tq.copy(q[B[n3]]).slerp(sl, hold * .92 * (1 - tk)); if (loose) { c7.set(0, 0, .016 * S).applyQuaternion(tq).add(bp); const m = .010 * S; let e = 0; c6.set(0, 0, 0); if (!this.tuck && mo < .3 && this.headOut(c7, m, c5) > 0) c6.add(c5); if (this.trunkOut(c7, k, m, c5, null) > 0) c6.add(c5); const nr = c6.lengthSq() < 1e-9 && !((!this.tuck && mo < .3 && this.headOut(c7, m + .006 * S, c5) > 0) || this.trunkOut(c7, k, m + .006 * S, c5, null) > 0), rt = 1 - Math.exp(-this.dt * 14); fb.addScaledVector(c6, rt); if (nr) fb.multiplyScalar(Math.exp(-this.dt * 3)); /* 押し出しと戻りの境目に遊びを持たせ、足先が触れたり離れたりして震えるのを防ぐ */ if (fb.length() > .07 * S) fb.setLength(.07 * S); } else fb.multiplyScalar(.8);
    for (let i = 0; i < 4; i++) {
      const tn = 'toe' + l + i, cn = 'claw' + l + i, ti = B[tn], ci = B[cn], w = i - 1.5;
      p[ti].copy(R[tn]).sub(R[nb]).applyQuaternion(tq).add(bp); q[ti].copy(tq).multiply(q2.setFromAxisAngle(AY, w * .22 * o('s'))).multiply(q2.setFromAxisAngle(AX, o('c')));
      const cl = o('cl'); p[ci].copy(R[cn]).sub(R[tn]).add(t2.set(0, (.0012 + .0012 * (1 - cl)) * S, -.0072 * S * (1 - cl))).applyQuaternion(q[ti]).add(p[ti]); q[ci].copy(q[ti]).multiply(q2.setFromAxisAngle(AX, cl * .35 - .2));
    }
  }

  // 力を抜いた後ろ脚：膝とかかとは腱でつながり、ひとつの曲がり具合で脚全体の形が決まる。足先に届く曲がり具合をさがし、脚を行き先へ向ける
  hang(P, l, k, w, pl, A, qb, ball, fr, u1, u2, qp, st, cost, mem) { const { R, S, p, q } = this, g = this.hop > .002 ? (x, z) => this.g(x, z) - this.hop : this.g, B = BI, n1 = 'fem' + l, n2 = 'tib' + l, n3 = 'paw' + l, u3 = V().copy(R['ball' + l]).sub(R[n3]), l1 = u1.length(), l2 = u2.length(), l3 = u3.length(), K0 = P[l + 'k'], ext = P[l + 'a'] * .55 * smooth(.75, .25, pl) + P[l + 'n'];
    const T = V().copy(R['ball' + l]).add(c5.set(k * P[l + 'x'] * S, P[l + 'y'] * S, P[l + 'z'] * S)).sub(R.pelvis).applyQuaternion(qb).add(p[B.pelvis]).lerp(ball, pl); const mo = clamp(P[l + 'm']); if (mo > 0) { const e = S * this.rig.body.head; T.lerp(w1_.set(k * (.034 + P[l + 'u']) * e, (.002 + P[l + 'v']) * e, (-.004 + P[l + 'd']) * e).applyQuaternion(q[B.head]).add(p[B.head]), mo); } T.y = Math.max(T.y, g(T.x, T.z) + .010 * S); if (this.tip) this.clear(st, 'cH', T, .014 * S, false, this.free, 45);
    const fold = x => { const e = clamp(x * .92 + .22 + ext, ROM.hock[0] + .07, ROM.hock[1] - .07), a = x - Math.PI, b = a + Math.PI - e, hx = l1 + l2 * Math.cos(a), hy = l2 * Math.sin(a), fx = hx + l3 * Math.cos(b), fy = hy + l3 * Math.sin(b); return [hx, hy, fx, fy, Math.hypot(fx, fy)]; };
    const x0 = ROM.knee[0] + .02, x1 = ROM.knee[1] - .02, far = fold(x1)[4]; if (!this.free) { const t0 = V().copy(T); this.freeFoot(T, A, far * .985, k, mem, .012 * S, mo > .3); const iq = w4_.copy(qb).invert(), of = follow(st, 'hof', w2_.subVectors(T, t0).applyQuaternion(iq), 15, this.dt); T.copy(t0).add(w3_.copy(of).applyQuaternion(qb)); const L = c5.subVectors(T, A), n = L.length(); if (n > far * .995) T.copy(A).addScaledVector(L, far * .995 / n); } const d = V().subVectors(T, A), D = d.length() || 1e-6; d.divideScalar(D); let lo = x0, hi = x1; for (let z = 0; z < 16; z++) { const m = (lo + hi) / 2; if (fold(m)[4] < D) lo = m; else hi = m; } const G = fold((lo + hi) / 2), f = Math.atan2(G[3], G[2]), ht = Math.atan2(G[1], G[0]), hr = Math.hypot(G[0], G[1]);
    const XX = V(1, 0, 0).applyQuaternion(qb), hc = V().crossVectors(d, XX), v = V(0, .25, 1).applyQuaternion(qb).normalize(); { const L = hc.length(); v.lerp(hc.divideScalar(L || 1), smooth(.1, .4, L)); } v.addScaledVector(XX, k * (.22 + K0)); v.addScaledVector(d, -v.dot(d)).normalize();
    const at = (r, x, o) => o.copy(A).addScaledVector(d, r * Math.cos(x - f)).addScaledVector(v, r * Math.sin(x - f)), Kn = V(), Hk = V(), pt = V(), v0 = V().copy(v);
    const bad = () => { at(l1, 0, Kn); at(hr, ht, Hk); let c = Math.max(0, g(Kn.x, Kn.z) + .013 * S - Kn.y) * 5 + Math.max(0, g(Hk.x, Hk.z) + .009 * S - Hk.y) * 2; for (const [a, b, t, m] of [[A, Kn, .62, .010], [A, Kn, 1, .012], [Kn, Hk, .5, .010], [Kn, Hk, 1, .009]]) { pt.copy(a).lerp(b, t); c += Math.max(0, this.trunkOut(pt, k, m * S, c5, null)) + Math.max(0, this.headOut(pt, m * S, c6)); } return c; };
    if (!this.free) { let bc = bad(), ba = 0; if (bc > .0008 || st.hs) for (const an of SWA) { v.copy(v0).applyAxisAngle(d, an); const c = bad() + Math.abs(an) * .0012 * S + Math.abs(an - (st.hs || 0)) * .0012 * S; if (c < bc - 1e-5) { bc = c; ba = an; } } st.hs = (st.hs || 0) + (ba - (st.hs || 0)) * (1 - Math.exp(-this.dt * 9)); if (Math.abs(st.hs) < .01) st.hs = 0; v.copy(v0).applyAxisAngle(d, st.hs); }
    chase(st, 'h', v, d, qb, this.quick || this.free ? 30 : 16, this.quick || this.free ? 24 : 12, this.dt);
    at(l1, 0, Kn); at(hr, ht, Hk); const F = at(G[4], f, V()), ax = V().crossVectors(v, d).normalize(), a = Q(), q0 = q[B[n1]], q1_ = q[B[n2]], q2_ = q[B[n3]].copy(qp);
    alignQ(a, AX, u1, ax, c5.subVectors(Kn, A)); q0.slerp(a, w); alignQ(a, AX, u2, ax, c5.subVectors(Hk, Kn)); q1_.slerp(a, w); alignQ(a, AX, u3, ax, c5.subVectors(F, Hk)); q2_.slerp(a, w);
    p[B[n2]].copy(u1).applyQuaternion(q0).add(A); p[B[n3]].copy(u2).applyQuaternion(q1_).add(p[B[n2]]); }
}
