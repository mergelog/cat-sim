// 姿勢ソルバー：数十個のパラメータから全身の骨を解く（背骨チェーン＋四肢IK＋尾の接地と慣性）
import * as THREE from 'three';
import { BONES, BI, TAILN, JAW_OPEN } from './rig.js';
import { clamp, lerp, smooth } from './util.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const AX = V(1, 0, 0), AY = V(0, 1, 0), AZ = V(0, 0, 1);

export const LEGS = ['FL', 'FR', 'BL', 'BR'];
// 体
const BODY = { hy: 1, cy: 1, pz: 0, px: 0, yaw: 0, roll: 0, sb: 0, sy: 0, st: 0, np: 0, ny: 0, nr: 0, hp: 0, hyw: 0, hr: 0, nk: 0,
  tp: -.45, tc: .06, tt: .1, ty: 0, tyc: 0, tw: .12, tf: .35, tpuff: 0, jaw: 0, tgo: 0, tgu: 0, lid: .16, sq: 0, ey: 0, ex: 0, ear: 0, earL: 0, earR: 0, flat: 0, whk: 0, breath: 1, up: 0, fly: 0 };
// 脚：x外, y上, z前（安静時の足位置から, m）, a手首・足首の角度, pl接地(1)/自由(0), k膝の開き, c指の曲げ, s指の開き, cl爪
const LEG = { x: 0, y: 0, z: 0, a: 0, pl: 1, k: 0, c: 0, s: 0, cl: 0 };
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
grp('hy cy up fly', 2.7, .78); grp('pz px', 2.4, .9); grp('roll st yaw', 2.3, .82); grp('sb sy', 2.2, .8); grp('np ny nr nk', 2.8, .82); grp('hp hyw hr', 3.8, .85); grp('ear earL earR flat', 6.5, .62); grp('tp tc tt ty tyc tpuff', 2.0, .8); grp('tw tf breath', 1.2, 1); grp('jaw tgo tgu whk sq', 8, 1); grp('ey ex', 9, 1); grp('lid', 5, 1);
const LEGF = [5.5 * 6.2832, .95], LK = Object.fromEntries(LEGS.flatMap(l => Object.keys(LEG).map(k => [l + k, l])));
export class Body2 {
  constructor() { this.v = {}; for (const k of KEYS) this.v[k] = 0; this.on = false; }
  step(P, T, dt, fast = 1) {
    if (!this.on) { copyPose(P, T); this.on = true; return; }
    for (const k of KEYS) { const l = LK[k]; if (l && T[l + 'pl'] > .5) { P[k] = T[k]; this.v[k] = 0; continue; } const g = l ? LEGF : GRP[k] || LEGF, w = g[0] * fast, d = T[k] - P[k]; const v = (this.v[k] + dt * w * w * d) / (1 + 2 * g[1] * w * dt + w * w * dt * dt); this.v[k] = v; P[k] += v * dt; }
  }
}
// 各部位の動き出しの順番（しゃがむ時は腰から、立つ時は胸から）
const PART = {}; for (const k of KEYS) PART[k] = LK[k] ? 5 : 'hy pz px roll yaw'.split(' ').includes(k) ? 0 : 'sb sy st'.split(' ').includes(k) ? 1 : k === 'cy' || k === 'up' ? 2 : 'np ny nr nk'.split(' ').includes(k) ? 3 : /^t/.test(k) ? 6 : 4;
const DOWN = [0, .06, .15, .16, .12, 0, .10], RISE = [.17, .08, 0, .03, .0, 0, .14], q5 = t => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
const FEET = [[0, .46], [.30, .46], [.50, .46], [.16, .46]]; // 足は一本ずつ踏み替える
export function blendPose(out, A, T, t, down) {
  const o = down ? DOWN : RISE, w = o.map(x => q5((t - x) / (1 - .17)));
  for (const k of KEYS) { const p = PART[k]; if (p !== 5) out[k] = A[k] + (T[k] - A[k]) * w[p]; }
  LEGS.forEach((l, i) => { const u = clamp((t - FEET[i][0]) / FEET[i][1]), k = q5(u), d = Math.hypot(T[l + 'x'] - A[l + 'x'], T[l + 'z'] - A[l + 'z']); for (const n in LEG) out[l + n] = A[l + n] + (T[l + n] - A[l + n]) * k; if (d > .004) out[l + 'y'] += Math.sin(u * Math.PI) * Math.min(.026, .006 + d * .42) * Math.min(A[l + 'pl'], T[l + 'pl']); });
}

const t1 = V(), t2 = V(), t3 = V(), q1 = Q(), q2 = Q(), q3 = Q(), m1 = new THREE.Matrix4(), one = V(1, 1, 1), sc = V();
const basis = (out, x, u) => { // 軸xと方向uから直交基底
  t1.copy(u).normalize(); t2.copy(x).addScaledVector(t1, -x.dot(t1)).normalize(); t3.crossVectors(t2, t1); return out.makeBasis(t2, t1, t3);
};
const mA = new THREE.Matrix4(), mB = new THREE.Matrix4();
const alignQ = (out, xr, ur, xc, uc) => { basis(mA, xr, ur).invert(); basis(mB, xc, uc).multiply(mA); return out.setFromRotationMatrix(mB); };

export class Solver {
  constructor(view) {
    this.view = view; this.rig = view.rig; const J = this.rig.J; this.S = this.rig.S;
    this.R = Object.fromEntries(Object.entries(J).map(([k, p]) => [k, V(...p)]));
    this.p = BONES.map(() => V()); this.q = BONES.map(() => Q()); this.tail = Array.from({ length: TAILN + 1 }, () => V()); this.tw = null;
    this.scale = BONES.map(() => 1); this.breath = 0; this.yawQ = Q(); this.head = V(); this.headDir = V(0, 0, 1);
    this.qr = Q(); this.g = () => 0; this.slope = Q();
    this.halfW = (.047 * this.rig.W + Math.max(0, this.rig.body.fat) * .022) * this.S + this.rig.body.fluff * .001 * this.S; this.bo = V(); this.bv = V(); this.bw = V();
  }
  // 骨 i を親 (pp,pq) から位置決め
  att(n, par, q) { const i = BI[n], j = BI[par]; this.p[i].copy(this.R[n]).sub(this.R[par]).applyQuaternion(this.q[j]).add(this.p[j]); if (q) this.q[i].copy(q); else this.q[i].copy(this.q[j]); return i; }

  solve(P, dt, yaw, pos) {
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
    const px = P.px * S, pz = R.pelvis.z + P.pz * S, gh = this.free ? 0 : g(px, pz), gc = this.free ? 0 : g(px, R.chest.z + P.pz * S);
    // 荷重：地面に着いている足の側へ体重が移り、浮かせた側の肩と腰がわずかに落ちる
    const ld = this.load || (this.load = [1, 1, 1, 1]); let cx = 0, cw = 1e-3; LEGS.forEach((l, i) => { const k = i % 2 ? -1 : 1, w = clamp(P[l + 'pl']) * (1 - smooth(.004, .026, P[l + 'y'])); ld[i] += (w - ld[i]) * (1 - Math.exp(-dt * 11)); cx += ld[i] * (k * R['ball' + l].x * k / S * k + k * P[l + 'x']); cw += ld[i]; });
    const lie = 1 - smooth(.35, .62, Math.min(P.hy, P.cy)), stf = (1 - lie) * (1 - Math.min(1, Math.abs(P.roll))), shx = clamp(cx / cw * .42, -.014, .014) * stf * S;
    const dropF = (ld[0] - ld[1]) * .060 * stf, dropB = (ld[2] - ld[3]) * .050 * stf; this.rollX = dropB; this.stX = (dropF - dropB) / 4;
    // 体幹の接地：体の太さぶん持ち上げる
    const cr = Math.cos(P.roll), sr = Math.abs(Math.sin(P.roll)), up = Math.max(cr, 0), dn = Math.max(-cr, 0);
    const rp = Math.hypot(sr * this.halfW * .95, (up * (.058 + .012 * Math.max(0, this.rig.body.fat)) + dn * .036) * S), rc = Math.hypot(sr * this.halfW, (up * .078 + dn * .030) * S);
    let hy = Math.max(P.hy * H0, rp) + gh, cy = Math.max(P.cy * C0, rc) + gc;
    p[B.pelvis].set(px + shx, hy, pz);
    let a = Math.asin(clamp((cy - hy) / (R.chest.z - R.pelvis.z), -.98, .98)) + P.sb * .33, d = .02, f0 = chain(a) - (cy - hy);
    for (let i = 0; i < 6 && Math.abs(f0) > 2e-4; i++) { const f1 = chain(a + d) - (cy - hy), k = (f1 - f0) / d; const st = clamp(-f0 / (Math.abs(k) < .02 ? .02 * Math.sign(k || 1) : k), -.5, .5); a = clamp(a + st, -1.75, 1.75); f0 = chain(a) - (cy - hy); d = .01; }
    if (P.fly > .01) { // 空中では重心まわりに回る
      chain(P.up); const mx = (p[B.pelvis].x + p[B.chest].x) / 2, my = (p[B.pelvis].y + p[B.chest].y) / 2, mz = (p[B.pelvis].z + p[B.chest].z) / 2, f = clamp(P.fly); p[B.pelvis].x -= mx * f; p[B.pelvis].y += (((P.hy * H0 + P.cy * C0) / 2) - my) * f; p[B.pelvis].z += ((R.pelvis.z + R.chest.z) / 2 - mz) * f; chain(P.up); }
    else if (P.up) { chain(P.up); const low = Math.min(p[B.chest].y - rc - gc, 0); p[B.pelvis].y -= low; chain(P.up); }

    // 首と頭：地面基準の向き(nk=0)と、背骨の延長としての向き(nk=1)を混ぜる
    const qa = q2.setFromAxisAngle(AY, P.ny).multiply(q1.setFromAxisAngle(AX, -P.np)).multiply(q1.setFromAxisAngle(AZ, P.nr)).clone(), nk = clamp(P.nk);
    const rel = (i, j, f) => this.qr.copy(q[j]).multiply(q1.setFromAxisAngle(AX, -P.np * f)).multiply(q1.setFromAxisAngle(AY, P.ny * f));
    this.att('neck1', 'chest'); rel(0, B.chest, .5); q[B.neck1].slerp(qa, .55).slerp(this.qr, nk);
    this.att('neck2', 'neck1'); rel(0, B.neck1, .5); q[B.neck2].slerp(qa, .8).slerp(this.qr, nk);
    this.att('head', 'neck2'); const hl = q3.setFromAxisAngle(AY, P.hyw).multiply(q1.setFromAxisAngle(AX, -P.hp)).multiply(q1.setFromAxisAngle(AZ, P.hr));
    this.qr.copy(q[B.neck2]).multiply(hl); q[B.head].copy(hl).slerp(this.qr, nk);
    // 首の曲げすぎを制限
    { const an = q[B.neck2].angleTo(q[B.head]); if (an > 1.15) q[B.head].slerp(q[B.neck2], 1 - 1.15 / an); }
    // 頭が地面にめり込まない
    { const hd = p[B.head], ctr = t1.set(0, 0, .035 * S).applyQuaternion(q[B.head]).add(hd), lim = g(ctr.x, ctr.z) + .031 * S * (1 + this.rig.body.fluff * .02), low = lim - ctr.y; if (low > 0) { for (const n of ['neck1', 'neck2', 'head']) p[B[n]].y += low * (n === 'neck1' ? .3 : n === 'neck2' ? .7 : 1); } }
    const hq = q[B.head];
    this.att('jaw', 'head', q1.copy(hq).multiply(q3.setFromAxisAngle(AX, -JAW_OPEN - .045 + P.jaw)));
    const to = clamp(P.tgo) * .020 * S;
    ['tng1', 'tng2', 'tng3'].forEach((n, i) => { const par = i ? 'tng' + i : 'jaw'; const j = this.att(n, par); q[j].copy(q[B[par]]).multiply(q1.setFromAxisAngle(AX, P.tgo * (i ? .55 : .02) - P.tgu * (i ? 1.0 : .25))); p[j].add(t1.set(0, 0, i ? to * .3 : to).applyQuaternion(q[B.jaw])); const sh = 1 - smooth(.02, .16, P.jaw + P.tgo * .3); if (!i) p[j].add(t1.set(0, .003 * S * sh, -.014 * S * sh).applyQuaternion(q[B.jaw])); this.scale[j] = 1 - .35 * sh; });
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
    { const o = this.view.mats.own, sh = this.view.shape.rig, c = clamp((P.lid - .10) / .86 + P.sq * .35), w = lerp(-.05, sh.AU + .42 * sh.AL, c); o.uLidA.value.set(w, lerp(0, .58 * sh.AL, c) + P.sq * .16); o.uLid.value = Math.sin(clamp(sh.AU - w, -.4, 1)); }

    // 尾
    this.solveTail(P, dt, yaw, pos);
    // 四肢
    for (let i = 0; i < 4; i++) this.leg(P, LEGS[i], i < 2, i % 2 ? -1 : 1);

    // 行列へ書き出し
    this.breath += dt * (P.breath || 1) * 2.2; const br = 1 + Math.sin(this.breath) * .016, Y = this.yawQ.setFromAxisAngle(AY, yaw), bones = this.view.bones;
    for (let i = 0; i < BONES.length; i++) {
      const M = bones[i].matrixWorld; t1.copy(p[i]).applyQuaternion(Y); q1.multiplyQuaternions(Y, q[i]);
      const b = i >= B.sp1 && i <= B.sp3 ? br : i === B.chest ? 1 + (br - 1) * .5 : 1; M.compose(t1, q1, i >= B.t0 && i <= B.t8 && P.tpuff ? sc.set(1 + P.tpuff, 1 + P.tpuff, 1) : i >= B.tng1 && i <= B.tng3 ? sc.setScalar(this.scale[i]) : sc.set(b, b, 1));
    }
    this.head.copy(p[B.head]).applyQuaternion(Y); this.headDir.set(0, 0, 1).applyQuaternion(hq).applyQuaternion(Y);
  }

  solveTail(P, dt, yaw, pos) {
    const { R, S, p, q, g } = this, B = BI, L = this.rig.tl, T = this.tail, t = this.time = (this.time || 0) + dt;
    this.att('t0', 'pelvis'); T[0].copy(p[B.t0]); const abs = .85 * (1 - Math.min(1, Math.abs(P.roll) * .8)), cur = q[B.pelvis].clone().multiply(q1.setFromAxisAngle(AX, P.tp)).slerp(q3.setFromAxisAngle(AX, P.tp), abs).premultiply(q1.setFromAxisAngle(AY, P.ty));
    const first = !this.tw, Y = q2.setFromAxisAngle(AY, yaw).clone(), iY = Y.clone().invert(); if (first) this.tw = T.map(() => V());
    const ideal = this.ti || (this.ti = Array.from({ length: TAILN }, () => Q()));
    for (let i = 0; i < TAILN; i++) {
      const u = i / TAILN, wv = P.tw * Math.sin(t * 6.283 * P.tf - i * .55) * (.25 + u);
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
      const gy = g(T[i].x, T[i].z) + .010 * S; if (T[i].y < gy) T[i].y = gy;
    }
    for (let i = 0; i < TAILN; i++) { p[B.t0 + i].copy(T[i]); const id = t1.set(0, 0, -1).applyQuaternion(ideal[i]); t2.copy(T[i + 1]).sub(T[i]).normalize(); q[B.t0 + i].setFromUnitVectors(id, t2).multiply(ideal[i]); }
  }

  leg(P, l, front, k) {
    const { R, S, p, q, g } = this, B = BI, o = n => P[l + n], par = front ? 'chest' : 'pelvis', qb = q[B[par]], pb = p[B[par]];
    const n1 = (front ? 'hum' : 'fem') + l, n2 = (front ? 'rad' : 'tib') + l, n3 = 'paw' + l, nb = 'ball' + l;
    // 目標：接地 / 体に対して自由
    const bx = R[nb].x + k * o('x') * S, bz = R[nb].z + o('z') * S, a = o('a'), pl = clamp(o('pl'));
    const ball = t1.set(bx, (this.free ? 0 : g(bx, bz)) + R[nb].y + o('y') * S, bz).clone(), qp = q1.copy(this.slope).multiply(q2.setFromAxisAngle(AX, a)).clone();
    const wr = R[n3].clone().sub(R[nb]).applyQuaternion(qp).add(ball);
    const fr = V(R[n3].x + k * o('x') * S, R[n3].y + o('y') * S, R[n3].z + o('z') * S).sub(R[par]).applyQuaternion(qb).add(pb); fr.y = Math.max(fr.y, g(fr.x, fr.z) + .010 * S);
    const T = fr.lerp(wr, pl);
    // 肩甲骨の滑り／股関節
    const A = R[n1].clone().sub(R[par]).applyQuaternion(qb).add(pb);
    if (front) { const f = V(0, 0, 1).applyQuaternion(qb), dn = V(0, -1, 0).applyQuaternion(qb), r = t2.copy(T).sub(A); A.addScaledVector(f, clamp(r.dot(f) * .30, -.026 * S, .034 * S)).addScaledVector(dn, clamp((r.length() - .15 * S * this.rig.body.leg) * .5, -.010 * S, .022 * S)); const li = this.load ? this.load[k > 0 ? 0 : 1] : 1; A.y += (li - .5) * .011 * S * (1 - Math.min(1, Math.abs(P.roll))); }
    const u1 = t2.copy(R[n2]).sub(R[n1]).clone(), u2 = R[n3].clone().sub(R[n2]), l1 = u1.length(), l2 = u2.length();
    const d = T.clone().sub(A); let D = d.length(); d.divideScalar(D || 1); const mx = (l1 + l2) * .992; if (D > mx) { D = mx; T.copy(A).addScaledVector(d, D); } D = Math.max(D, Math.abs(l1 - l2) + .012 * S);
    const ax = V(1, 0, 0).applyQuaternion(qb); ax.addScaledVector(d, -ax.dot(d)); if (ax.lengthSq() < .02) ax.set(0, 0, 1).applyQuaternion(qb).addScaledVector(d, -d.z); ax.normalize().applyAxisAngle(d, -k * o('k') * (front ? 1 : -1));
    const b = V().crossVectors(ax, d); if (!front) b.negate();
    const ca = clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1), sa = Math.sqrt(1 - ca * ca);
    const E = A.clone().addScaledVector(d, l1 * ca).addScaledVector(b, l1 * sa);
    for (let i = 0; i < 10 && E.y < g(E.x, E.z) + .015 * S; i++) { const r = k * .22; ax.applyAxisAngle(d, -r * (front ? 1 : -1)); b.applyAxisAngle(d, -r * (front ? 1 : -1)); E.copy(A).addScaledVector(d, l1 * ca).addScaledVector(b, l1 * sa); } // 肘・膝が地面に潜らないよう外へ逃がす
    const W = A.clone().addScaledVector(d, D);
    p[B[n1]].copy(A); alignQ(q[B[n1]], AX, u1, ax, V().subVectors(E, A)); p[B[n2]].copy(E); alignQ(q[B[n2]], AX, u2, ax, V().subVectors(W, E)); p[B[n3]].copy(W);
    if (front) { const s = B['scap' + l]; this.att('scap' + l, 'chest'); p[s].add(t2.copy(A).sub(t3.copy(R[n1]).sub(R.chest).applyQuaternion(qb).add(pb)).multiplyScalar(.45)); }
    // 足先
    const qf = q[B[n2]].clone().multiply(q2.setFromAxisAngle(AX, a)); q[B[n3]].copy(qf).slerp(qp, pl);
    const bp = R[nb].clone().sub(R[n3]).applyQuaternion(q[B[n3]]).add(W), tq = q[B[n3]].clone().slerp(this.slope, pl * .92);
    for (let i = 0; i < 4; i++) {
      const tn = 'toe' + l + i, cn = 'claw' + l + i, ti = B[tn], ci = B[cn], w = i - 1.5;
      p[ti].copy(R[tn]).sub(R[nb]).applyQuaternion(tq).add(bp); q[ti].copy(tq).multiply(q2.setFromAxisAngle(AY, w * .22 * o('s'))).multiply(q2.setFromAxisAngle(AX, o('c')));
      const cl = o('cl'); p[ci].copy(R[cn]).sub(R[tn]).add(t2.set(0, (.0012 + .0012 * (1 - cl)) * S, -.0072 * S * (1 - cl))).applyQuaternion(q[ti]).add(p[ti]); q[ci].copy(q[ti]).multiply(q2.setFromAxisAngle(AX, cl * .35 - .2));
    }
  }
}
