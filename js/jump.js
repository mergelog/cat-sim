// 跳躍：見定める→（ためらう）→後ろ足を前足のすぐ後ろへ踏み寄せ、腰を沈めながら前足を片方ずつ浮かせる→後ろ脚を伸ばし切って蹴る→体の重心は放物線→前足から着く
// →前足を支えに腰が前へ流れ、背中を丸めて後ろ足を引き寄せる→沈んで受けとめ、前足を一歩ずつ踏み出しながら立ち直る。上がる・渡る・おりる、のどれも同じ流れで、角度と深さだけが変わる
import * as THREE from 'three';
import { mk, LEGS, REST, copyPose } from './pose.js';
import { clamp, lerp, smooth } from './util.js';
import { surfY } from './surf.js';
import { ground, blocked } from './nav.js';
import { hit } from './solid.js';
const G = 9.81, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const P = {
  see: mk({ hy: .97, cy: .93, sb: .08, pz: .018, np: -.10, hp: .05, tp: -.60, tc: .02, tw: .07, tf: .7, ear: -.25, lid: 0, whk: .35 }),
  peer: mk({ hy: .88, cy: .66, sb: .20, np: -.85, hp: -.78, Bz: .015, Fz: .030, Fa: -.15, tp: -.05, tw: .14, tf: .8, ear: -.2, lid: 0, whk: .35 }) };
// 点 [時刻, 値] を、行きすぎも速度の段差もない曲線で結ぶ。m0 は出だしの速さ
const curve = (K, t, m0 = 0) => { const n = K.length; if (n < 2 || t >= K[n - 1][0]) return K[n - 1][1]; if (t <= K[0][0]) return K[0][1]; let i = 0; while (t > K[i + 1][0]) i++; const d = j => (K[j + 1][1] - K[j][1]) / (K[j + 1][0] - K[j][0]), m = j => { if (j === 0) return m0; if (j === n - 1) return 0; const a = d(j - 1), b = d(j); if (a * b <= 0) return 0; const h = K[j][0] - K[j - 1][0], k = K[j + 1][0] - K[j][0]; return 3 * (h + k) / ((2 * k + h) / a + (k + 2 * h) / b); }; const h = K[i + 1][0] - K[i][0]; return herm(K[i][1], m(i), K[i + 1][1], m(i + 1), h, (t - K[i][0]) / h); };
const herm = (a, va, b, vb, T, u) => { u = clamp(u); const u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * T * va + (3 * u2 - 2 * u3) * b + (u3 - u2) * T * vb; };
const rot = (a, z, y) => [z * Math.cos(a) - y * Math.sin(a), z * Math.sin(a) + y * Math.cos(a)]; // 横から見た回転（前 z・上 y）
const ROOT = ['hy', 'cy', 'pz', 'px', 'up', 'fly'], K0 = .375; // K0：背中を丸めたぶん、胴の傾きと骨盤の傾きがずれる割合
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

export class Jump {
  // to:{x,y,z,plat} j:必要な初速など hes:ためらいの強さ0..1
  constructor(m, to, j, then, onAbort) { this.m = m; this.to = to; this.j = j; this.then = then; this.onAbort = onAbort; this.t = 0; this.ph = 'align'; this.air = false; this.dn = to.y < m.pos.y - .12; const b = m.c.temper.bold, ag = this.ag = m.ag || 0, f = Math.max(0, m.c.body.fat), r = m.r; this.effort = clamp(j.r); this.yaw = Math.atan2(to.x - m.pos.x, to.z - m.pos.z);
    const ph = clamp(.06 + .75 * smooth(.55, .98, j.r) + .30 * (.7 - b) + .10 * f) * (1 - ag); this.hes = this.dn && r() < ph ? 1 + (r() * (1 + 2 * ph) | 0) : 0; this.abort = !m.wish && this.hes > 1 && r() < .10 + .30 * smooth(.75, 1, j.r); this.seeT = this.hes ? .7 + r() * .8 : lerp(.16 + r() * .40, .02 + r() * .06, ag);
    this.lead = r() < .5 ? 0 : 1; this.side = this.lead ? -1 : 1; this.hold = lerp(.10 + .55 * r(), 0, ag); // 先に出る前足、着地のあとの一息
    const q = to.plat, ux = this.ux = Math.sin(this.yaw), uz = this.uz = Math.cos(this.yaw), room = k => { let d = 0; while (d < .6 && to.x + ux * k * d > q.x0 && to.x + ux * k * d < q.x1 && to.z + uz * k * d > q.z0 && to.z + uz * k * d < q.z1) d += .01; return d; }; this.ins = q ? room(-1) : .6; this.far = q ? room(1) : .6; // 乗る台の、手前の縁まで・奥の縁まで
    this.foot = LEGS.map(() => ({ p: new THREE.Vector3(), a: 0, o: new THREE.Vector3(), g: new THREE.Vector3(), t0: 9, t1: 9 })); this.pose = null; }
  set(ph, pose, mix) { this.ph = ph; this.t = 0; if (pose) this.m.begin(this.pose = P[pose], mix); }
  get T() { return this.pose; }
  get gaze() { return this.ph !== 'align' && !(this.ph === 'land' && this.t > this.Ts * .5); } // 跳ぶ先から目を離さない
  floor(x, z) { const q = this.to.plat; return q ? surfY(q, clamp(x, q.x0, q.x1), clamp(z, q.z0, q.z1)) : ground(x, z, this.to.y + .3); }

  update(dt) {
    const ag = this.ag, m = this.m, to = this.to; this.t += dt; const t = this.t; this.dt = dt;
    if (this.ph === 'align') return; // 向きをそろえるのは Motion の足踏み
    if (this.ph === 'see') { if (this.wob) { const u = t / this.wt; this.bob = Math.sin(clamp(u) * Math.PI); if (u > 1) { this.wob = false; this.hes--; if (this.hes <= 0 && this.abort) { this.done = true; m.jump = null; return this.onAbort(); } this.set('see', this.dn ? 'peer' : 'see', .4); this.seeT = .35 + m.r() * .9; } } else { this.bob = 0; if (t > this.seeT) { if (this.hes > 0) { this.wob = true; this.t = 0; this.wt = .7 + m.r() * .6; this.side = m.r() < .5 ? -1 : 1; } else this.gather(); } } return; }
    if (this.ph === 'crouch') { if (t >= this.Tc) this.takeoff(); return; }
    // ここから先は、蹴り始めからの通し時間 c で進む
    this.c += dt; const c = this.c, yw = wrap(this.yaw - m.yaw); if (this.ph !== 'land') m.hd = m.yaw += yw * (1 - Math.exp(-dt * 9)); // 向きの残りは空中で合わせる
    if (this.ph === 'push' && c >= this.tP) { this.ph = 'fly'; this.t = c - this.tP; this.air = true; }
    if (this.ph === 'fly' && c >= this.tF) { this.ph = 'touch'; this.t = c - this.tF; }
    if (this.ph === 'touch' && c >= this.tH) this.ground();
    if (this.ph === 'land') { if (c >= this.tE) return this.end(); } else this.root(c);
  }
  end() { const m = this.m, f = this.then; m.jump = null; m.gt = 0; m.flow = this.ag > .5 ? m.w.time + .5 : 0; m.begin(m.standPose(), lerp(.55, .32, this.ag)); f && f(); }

  // ---- 踏み切る前：足をそろえ、腰を沈める ----
  plan(i, t0, t1, x, z) { const f = this.foot[i]; f.o.copy(f.p); f.g.set(x, 0, z); f.t0 = t0; f.t1 = t1; f.a0 = f.a; }
  gather() {
    const m = this.m, S = m.S, e = this.effort, ag = this.ag, dn = this.dn, T = this.Tc = dn ? lerp(.44, .25, ag) + .06 * smooth(.5, 1.5, m.pos.y - this.to.y) * (1 - ag) : lerp(.46 + .08 * e, .22, ag); this.ph = 'crouch'; this.t = 0; this.pose = copyPose({}, REST); m.mixT = 1; const F = m.P, st = this.st = clamp((this.to.y - m.pos.y) / .9); // st：どれだけ真上へ跳ぶか
    { const q = m.plat; let d = .02; if (q) while (d < .6 && m.pos.x + this.ux * d > q.x0 && m.pos.x + this.ux * d < q.x1 && m.pos.z + this.uz * d > q.z0 && m.pos.z + this.uz * d < q.z1) d += .01; this.lip = q ? d : 9; } // 踏み切る台の縁まで
    const look = this.look = clamp(Math.atan2(this.to.y + .08 - m.pos.y - .24 * S, Math.hypot(this.to.x - m.pos.x, this.to.z - m.pos.z) - .1), -1.0, 1.0);
    LEGS.forEach((l, i) => { const f = this.foot[i], k = i % 2 ? -1 : 1, b = m.s.R['ball' + l]; m.footW(i, f.p); f.p.y = Math.max(0, F[l + 'y']) * S; f.a = F[l + 'a']; f.lift = 9; f.t0 = f.t1 = 9; const fore = i < 2, z = b.z + (fore ? .004 : dn ? .142 : .100 - .012 * st) * S, w = m.toW(b.x + k * .002 * S, z, _w), o = (i % 2) === this.lead; if (Math.hypot(w.x - f.p.x, w.z - f.p.z) > .012 || f.p.y > .002) fore ? this.plan(i, 0, .30 * T, w.x, w.z) : this.plan(i, (o ? .02 : .24) * T, (o ? .40 : .62) * T, w.x, w.z); if (fore) f.lift = (dn ? (o ? .36 : .52) : (o ? .60 : .72)) * T; }); // 前足は最後に、片方ずつ浮く
    const C = this.K = {}, key = (k, ...v) => { C[k] = [[0, F[k] ?? 0], ...v.map(([u, x]) => [u * T, x])]; };
    if (dn) { key('hy', [.45, .96], [1, .86]); key('cy', [.45, .77], [1, .57]); key('pz', [.5, .030], [1, .070]); key('sb', [.45, .42], [1, .10]); key('np', [.5, -.75], [1, -.45]); key('hp', [.5, -.70], [1, -.45]); key('tp', [.5, .05], [1, .35]); }
    else { const lo = lerp(.70, .54, e); key('hy', [.35, .95], [.84, lo], [1, lo + .02]); key('cy', [.35, .88], [.60, .78], [1, lerp(.90, 1.0, st)]); key('pz', [.40, .036], [.80, .022], [1, .034]); key('sb', [.45, .46], [.84, .66], [1, .48]); key('np', [.55, lerp(-.22, .40, st)], [1, lerp(.06, .62, st)]); key('hp', [.5, look * .8], [1, look * .8 + .08]); key('tp', [.5, -.70], [1, -.42]); }
    key('px', [1, 0]); key('sy', [1, 0]); key('st', [1, 0]); key('ny', [1, 0]); key('hyw', [1, 0]); key('tc', [1, .02]); key('tt', [1, .08]); key('ty', [1, 0]); key('tw', [1, .03]); key('ear', [1, -.2]); key('whk', [1, .35]); key('lid', [1, 0]);
  }

  // ---- 蹴り始め：着く場所から逆算して、体の道すじを決める ----
  // 横から見た背骨。骨盤を原点に、胴の中点・股関節・肩
  spine(up, sb) { const R = this.m.s.R, d = (a, b) => [R[a].z - R[b].z, R[a].y - R[b].y]; let a = up, z = 0, y = 0, p = 'pelvis'; for (const n of ['sp1', 'sp2', 'sp3', 'chest']) { const v = rot(a, ...d(n, p)); z += v[0]; y += v[1]; a -= sb / 4; p = n; } const h = rot(up, ...d('femBL', 'pelvis')), s = rot(a, ...d('humFL', 'chest')); return { mid: [z / 2, y / 2], hip: h, sh: [z + s[0], y + s[1]], ch: [z, y], ca: a }; }
  takeoff() {
    const m = this.m, S = m.S, to = this.to, dn = this.dn, ag = this.ag, R = m.s.R, ux = this.ux, uz = this.uz; this.O = m.pos.clone(); const D = Math.hypot(to.x - m.pos.x, to.z - m.pos.z), dh = to.y - m.pos.y, len = (a, b) => R[a].distanceTo(R[b]);
    const Hm = this.Hm = (R.pelvis.y + R.chest.y) / 2, cz = this.cz = (R.pelvis.z + R.chest.z) / 2, y0 = m.pos.y, loc = this.loc(); // 胴の中点（ほぼ重心）を、跳ぶ向きの距離 s と高さ y で追う
    const s0 = loc.s, h0 = loc.y, w0 = this.w0 = loc.w, vs0 = clamp(this.vs || 0, -.2, .8), vy0 = clamp(this.vy || 0, -.5, .5), sb0 = m.P.sb, th0 = loc.pit - K0 * sb0;
    // 足の着く所：後ろ足は縁の少し内側、前足はその前。狭い台では、縁の内側に寄せて集める
    const wd = this.ins + this.far, mg = Math.min(.040 * S + .008, wd * .2), run = to.plat ? 0 : this.runway(D, dh); let hh = Math.max(-m.fb + run, -this.ins + mg), fin = hh + m.fb; if (fin + m.fa > this.far - mg) { fin = clamp((this.far - this.ins) / 2 + (m.fb - m.fa) / 2, hh, fin); } const ff = Math.min(hh + (.115 - .02 * smooth(.3, 1, dh)) * S, this.far - mg);
    const sH = D + hh, sF = D + ff, sE = D + fin, at = s => [this.O.x + ux * s, this.O.z + uz * s], yF = this.floor(...at(sF)), yH = this.floor(...at(sH)), yE = this.floor(...at(sE)); this.sE = sE; this.yE = yE; this.sR = D - this.ins;
    const drop = Math.max(0, -dh), lvl = smooth(1.0, .2, dh), sbL = dn ? -.10 : -.22, sbF = .30, sbH = lerp(1.22, 1.02, ag), thF = dn ? -.34 - .30 * smooth(.25, 1.3, drop) : lerp(-.10, -.34, lvl), thH = dn ? -.20 : -.14, be = dn ? lerp(1.15, 1.32, smooth(.3, 1.2, drop)) : lerp(1.25, 1.02, lvl);
    const LB = len('pawBL', 'ballBL') + .96 * (len('femBL', 'tibBL') + len('tibBL', 'pawBL')), LF = len('pawFL', 'ballFL') * .9 + .93 * (len('humFL', 'radFL') + len('radFL', 'pawFL')), b = [2, 3].map(i => this.su(this.foot[i].p)), sB = (b[0] + b[1]) / 2, yB = y0 + R.ballBL.y, edge = D - this.ins;
    const cF = this.spine(thF + K0 * sbF, sbF), CF = [sF - LF * Math.cos(be) - cF.sh[0] + cF.mid[0], yF + R.ballFL.y + LF * Math.sin(be) - cF.sh[1] + cF.mid[1]];
    let phi = dn ? .1 : .75, q = null, CL, thL; for (let k = 0; k < 5; k++) { // 蹴り出す角度と、体を離す位置は互いに決めあう
      const psi = dn ? .54 : clamp(phi * .95 + .06, .62, 1.38); thL = dn ? -.30 - .34 * smooth(.3, 1.2, drop) : clamp(phi * .86 - .04, .22, 1.18); const c = this.spine(thL + K0 * sbL, sbL), E = LB * (dn ? .90 : .985); CL = [sB + E * Math.cos(psi) - c.hip[0] + c.mid[0], yB + E * Math.sin(psi) - c.hip[1] + c.mid[1]]; const H = Math.max(.04, CF[0] - CL[0]), rise = CF[1] - CL[1]; q = null;
      if (dn) { const vy = lerp(.10, .55, smooth(.35, 1.0, H)) + Math.sqrt(2 * G * Math.max(0, rise + .01)), T = (vy + Math.sqrt(Math.max(0, vy * vy - 2 * G * rise))) / G; q = { vy, T, vx: H / T, v: Math.hypot(vy, H / T) }; }
      else for (let h = .012; h < .5; h += .012) { const e = Math.max(rise, 0) + h, vy = Math.sqrt(2 * G * e), T = vy / G + Math.sqrt(2 * (e - rise) / G), vx = H / T, v = Math.hypot(vx, vy), yc = to.y + .10 * S - CL[1]; if (yc > 0 && h < .48) { const d = vy * vy - 2 * G * yc; if (d > 0 && CL[0] + vx * (vy - Math.sqrt(d)) / G > edge - .070 * S) continue; } /* 縁より高く上がるまで、体が台の側面に当たらない弧だけを選ぶ */ const c = v + 1.1 * T; if (!q || c < q.c) q = { v, vx, vy, T, c }; }
      phi = Math.atan2(q.vy, q.vx); }
    this.psi = dn ? .54 : clamp(phi * .95 + .06, .62, 1.38); const d = Math.hypot(CL[0] - s0, CL[1] - h0), tP = this.tP = clamp(2.5 * d / q.v, .075, dn ? .16 : .20), tF = this.tF = tP + q.T, vyF = q.vy - G * q.T, imp = this.imp = clamp((-vyF - .6) / 3.6);
    const YH = yH + lerp(.84, .72, imp) * Hm, SH = Math.min(sH + .035 * S, sF - .03 * S), vsH = .34 * q.vx, vyH = Math.max(-.45, .22 * vyF), Th = clamp(1.25 * 2 * (SH - CF[0]) / (q.vx + vsH), .085, .17), tH = this.tH = tF + Th, k = this.k = lerp(1.25, .80, ag) * (.75 + .25 * S), Ts = this.Ts = (ag > .5 && m.steps?.length ? .37 : .60) * k + this.hold; /* 身軽な猫は、立ち直りながらもう次へ動きだす */ this.tE = tH + Ts;
    this.Q = { s0, h0, vs0, vy0, CL, CF, q, SH, YH, vsH, vyH, vyF }; this.fh = [[0, (h0 - y0) / Hm], [tP + .35 * q.T, 1], [tF, 1], [tH, (YH - yE) / Hm]]; this.fz = [[0, (loc.z - cz) / S], [tP + .35 * q.T, 0], [tF - .1 * q.T, 0], [tH, (SH - sE - cz) / S]]; this.fx = [[0, loc.x / S], [tP, 0]]; this.y0 = y0;
    // 体の各部。時刻ごとの形を並べ、あいだは途切れない曲線でつなぐ
    const F = m.F, C = this.K = {}, mid = tP + .45 * q.T, key = (n, ...v) => { C[n] = [[0, F[n] ?? 0], ...v]; C[n].m = m.body.v[n] || 0; }, A = (...x) => x, st = smooth(.15, .9, dh), i2 = .5 + .5 * imp;
    this.th = [[0, th0], [tP + .015, thL], [mid, lerp(thL, thF, .5)], [tF, thF], [tH, thH]];
    key('sb', A(tP, sbL), A(mid, dn ? .10 : .14), A(tF, sbF), A(tH, sbH), A(tH + .11 * k, 1.0), A(tH + .32 * k, .34), A(tH + .58 * k, 0));
    key('np', A(tP, dn ? -.20 : lerp(.26, .62, st)), A(mid, dn ? .05 : lerp(.04, .30, st)), A(tF, dn ? .05 : -.16), A(tH, -.42 * i2 - .10), A(tH + .12 * k, -.42 * i2), A(tH + .36 * k, .06), A(tH + .60 * k, .04));
    key('hp', A(tP, dn ? -.35 : lerp(.02, .34, st)), A(mid, dn ? -.30 : lerp(-.12, .02, st)), A(tF, dn ? -.12 : -.34), A(tH, -.34), A(tH + .14 * k, -.26), A(tH + .38 * k, .06), A(tH + .60 * k, 0));
    key('tp', A(tP, dn ? .25 : -.38), A(mid, dn ? .45 : -.10), A(tF, dn ? .60 : .04), A(tH, dn ? .50 : .12), A(tH + .16 * k, -.20), A(tH + .34 * k, -.58), A(tH + .60 * k, -.30)); key('tc', A(mid, 0), A(tH, .02), A(tH + .4 * k, .01), A(tH + .6 * k, -.03)); key('tt', A(tF, .05), A(tH + .6 * k, .24));
    { const s = this.side; key('ty', A(tF, 0), A(tH + .10 * k, .30 * s), A(tH + .34 * k, -.20 * s), A(tH + .58 * k, 0)); key('roll', A(tP, 0), A(tF, 0), A(tH + .05 * k, .05 * s), A(tH + .28 * k, -.025 * s), A(tH + .5 * k, 0)); key('hyw', A(tH + .36 * k, 0), A(tH + .58 * k, .22 * s * (1 - ag))); } // 着いた勢いを、尾と腰のゆれで逃がす
    for (const n of ['sy', 'st', 'ny', 'yaw', 'nr', 'hr', 'nk', 'tyc']) key(n, A(tP, 0)); key('tw', A(tH, .02), A(tH + .6 * k, .14)); key('ear', A(tP, -.15), A(tF, .10), A(tH + .1 * k, .18), A(tH + .4 * k, -.12)); key('whk', A(tF, .4), A(tH + .5 * k, .1)); key('lid', A(tF, .04), A(tF + .05, .30 + .35 * imp), A(tH + .12 * k, .06), A(tH + .6 * k, .12));
    // 浮いた足：胸・骨盤からみた [前, 上] のずれと、手首・足首の伸び n
    this.leg = { Fz: [[0, dn ? .150 : .030], [tP, dn ? .135 : .062], [mid, dn ? .125 : .105], [tF, .125]], Fy: [[0, dn ? .085 : .050], [tP, dn ? .060 : .066], [mid, dn ? .045 : .060], [tF, .030]], Fn: [[0, dn ? 0 : -.45], [tP, dn ? .1 : -.25], [mid, .15], [tF, .45]], Bz: dn ? [[tP, -.075], [tP + .30 * q.T, -.050], [tP + .75 * q.T, -.020], [tF, .004], [tH, .065]] : [[tP, -.165], [tP + .40 * q.T, -.138], [tP + .80 * q.T, -.090], [tF, -.022], [tH, .065]], By: dn ? [[tP, .030], [tP + .30 * q.T, .078], [tP + .75 * q.T, .066], [tF, .058], [tH, .040]] : [[tP, .078], [tP + .40 * q.T, .044], [tP + .80 * q.T, lerp(.030, .052, st)], [tF, .056], [tH, .040]], Bn: [[tP, dn ? .35 : .65], [mid, dn ? .15 : .55], [tF, .15], [tH, 0]], s: [[0, 0], [mid, .5], [tF, 1.1], [tH + .1 * k, .7], [tH + .5 * k, 0]] };
    LEGS.forEach((l, i) => { const f = this.foot[i], fore = i < 2, sg = i % 2 ? -1 : 1, o = (i % 2) === this.lead, bx = R['ball' + l].x + sg * (fore ? .002 : .006) * S; f.off = fore ? 0 : tP + (o ? 0 : .012); f.on = fore ? tF + (o ? -.006 : .020) : tH + (o ? .018 : -.010); f.z0 = f.p.clone(); f.z0.y = y0; f.a0 = f.a; const s = (fore ? sF + (o ? .012 : -.010) * S : sH + (o ? .008 : -.012) * S), W = (s, x) => { const v = new THREE.Vector3(this.O.x + ux * s + uz * x, 0, this.O.z + uz * s - ux * x); v.y = this.floor(v.x, v.z); return v; }; f.z1 = W(s, bx); f.z2 = W(sE + (fore ? m.fa : -m.fb), R['ball' + l].x); const mv = Math.hypot(f.z2.x - f.z1.x, f.z2.z - f.z1.z) > .018; f.t0 = mv ? tH + (fore ? (o ? .07 : .20) : (o ? .40 : .30)) * k : 99; f.t1 = f.t0 + (fore ? .15 : .13) * k; }); // z0 踏み切り・z1 着地・z2 立ち直った時の位置
    this.ph = 'push'; this.t = 0; this.c = 0; this.root(0);
  }
  // 高い所からおりる時は、台の側面に後ろ足をこすらないだけ前へ跳ぶ。着く先がふさがっていれば、その手前まで
  runway(D, dh) { const m = this.m, S = m.S, to = this.to; if (!this.dn) return .02 * S; const want = clamp(.95 * Math.sqrt(S) * Math.sqrt(2 * Math.max(.1, -dh) / G) + .40 * S - D, .02, .55); for (let e = want; e > .03; e -= .05) { let ok = true; for (const d of [e * .5, e, e + m.fa]) { const x = to.x + this.ux * d, z = to.z + this.uz * d, g = ground(x, z, to.y + .3); if (Math.abs(g - to.y) > .07 || blocked(x, z) || hit(x, z, g + .05, g + .34, .11) > 0) { ok = false; break; } } if (ok) return e; } return .02; }
  su(p) { return (p.x - this.O.x) * this.ux + (p.z - this.O.z) * this.uz; }
  // いまの骨盤と胸の位置、骨盤の傾き。画面の外で骨を解いていない猫は、姿勢の値から見積もる
  body() { const m = this.m, p = m.s.p, R = m.s.R, F = m.F; if (m.solved && m.s.pit != null) return { x: (p[0].x + p[4].x) / 2, py: p[0].y, pz: p[0].z, cy: p[4].y, cz: p[4].z, pit: m.s.pit }; const S = m.S, fly = F.fly > .5, hy = F.hy * R.pelvis.y, cy = F.cy * R.chest.y, pit = fly ? F.up : Math.asin(clamp((cy - hy) / (R.chest.z - R.pelvis.z), -.98, .98)) + F.sb * .33, X = this.spine(pit, F.sb), my = (hy + cy) / 2, mz = (R.pelvis.z + R.chest.z) / 2 + F.pz * S; return { x: F.px * S, py: my - X.mid[1], pz: mz - X.mid[0], cy: my + X.ch[1] - X.mid[1], cz: mz + X.ch[0] - X.mid[0], pit }; }
  // いまの胴の中点
  loc() { const m = this.m, b = this.body(), x = b.x, y = (b.py + b.cy) / 2, z = (b.pz + b.cz) / 2, c = Math.cos(m.yaw), s = Math.sin(m.yaw), X = m.pos.x + x * c + z * s, Z = m.pos.z - x * s + z * c, O = this.O || m.pos; return { x, z, pit: b.pit, y: m.pos.y + y, s: (X - O.x) * this.ux + (Z - O.z) * this.uz, w: (X - O.x) * this.uz - (Z - O.z) * this.ux }; }
  // 胴の中点の道すじ：蹴り→放物線→前足を支えに受けとめる
  path(c) { const Q = this.Q, { tP, tF, tH } = this, q = Q.q; if (c < tP) return [herm(Q.s0, Q.vs0, Q.CL[0], q.vx, tP, c / tP), herm(Q.h0, Q.vy0, Q.CL[1], q.vy, tP, c / tP)]; if (c < tF) { const t = c - tP; return [Q.CL[0] + q.vx * t, Q.CL[1] + q.vy * t - G * t * t / 2]; } const t = c - tF, T = tH - tF, Ty = Math.min(T, Math.max(.05, 2.9 * (Q.CF[1] - Q.YH) / Math.max(.3, -Q.vyF))); return [herm(Q.CF[0], q.vx, Q.SH, Q.vsH, T, t / T), herm(Q.CF[1], Q.vyF, Q.YH, Q.vyH * (Ty < T ? 0 : 1), Ty, t / Ty)]; }
  root(c) { const m = this.m, S = m.S, [s, y] = this.path(c), h = this.hh = curve(this.fh, c), pz = this.pz = curve(this.fz, c), px = this.px = curve(this.fx, c), w = this.w0 * (1 - smooth(0, this.tF, c)), X = this.O.x + this.ux * s + this.uz * w, Z = this.O.z + this.uz * s - this.ux * w, a = m.yaw, lz = this.cz + pz * S, lx = px * S; m.pos.set(X - lx * Math.cos(a) - lz * Math.sin(a), y - h * this.Hm, Z + lx * Math.sin(a) - lz * Math.cos(a)); }

  // ---- 後ろ足も着いた：体の高さと前後を引きつぎ、沈んでから立ち直る ----
  ground() { const m = this.m, S = m.S, R = m.s.R, k = this.k, b = this.body(), i = this.imp, L = this.last || {}, dt = Math.max(this.dt, .004), y0 = m.pos.y; this.ph = 'land'; this.t = this.c - this.tH; this.air = false; m.plat = this.to.plat || null; m.pos.set(this.O.x + this.ux * this.sE, 0, this.O.z + this.uz * this.sE); m.pos.y = this.floor(m.pos.x, m.pos.z); const d = y0 - m.pos.y, hy = (b.py + d) / R.pelvis.y, cy = (b.cy + d) / R.chest.y, pz = this.pz, v = (a, b, n) => clamp((a - (b ?? a)) / dt, -n, n), c = this.tH, lo = lerp(.72, .56, i), V = [v(hy, L.hy, 6), v(cy, L.cy, 6), v(pz, L.pz, 2)];
    this.H = { hy: Object.assign([[c, hy], [c + .09 * k, lo + .04], [c + .17 * k, lo], [c + .34 * k, .88], [c + .52 * k, 1.01], [c + .62 * k, 1]], { m: V[0] }), cy: Object.assign([[c, cy], [c + .08 * k, lo - .02], [c + .16 * k, lo], [c + .32 * k, .90], [c + .50 * k, 1.01], [c + .62 * k, 1]], { m: V[1] }), pz: Object.assign([[c, pz], [c + .16 * k, pz * .62], [c + .38 * k, 0]], { m: V[2] }) }; }

  tune(T) { // 目標姿勢
    const m = this.m; if (this.ph === 'see') { if (this.wob) { const b = this.bob; T.cy -= .14 * b; T.pz += .02 * b; T.FLz += this.side > 0 ? .035 * b : 0; T.FLy -= this.side > 0 ? .05 * b : 0; T.FRz += this.side < 0 ? .035 * b : 0; T.FRy -= this.side < 0 ? .05 * b : 0; T.hyw += .35 * this.side * Math.sin(this.t * 4) * (1 - b); } if (!this.dn) { const a = clamp(Math.atan2(this.to.y + .05 - m.pos.y - .24 * m.S, Math.hypot(this.to.x - m.pos.x, this.to.z - m.pos.z) - .1), -.9, 1.1); T.hp = a * .8; T.np = clamp(a * .95 - .05, -.5, .75); T.hp += .05 * Math.sin(this.t * 7) * (1 - this.ag); } return; } // 頭を小さく上下させて距離を測る
    const c = this.ph === 'crouch' ? this.t : this.c; for (const k in this.K) T[k] = curve(this.K[k], c, this.K[k].m || 0); }

  legs(F) { // 足の行き先は、地面の一点か、体からみた位置。離れる時と着く時は、その間をなめらかに移る
    if (this.ph === 'align' || this.ph === 'see') return; const m = this.m, S = m.S, R = m.s.R, air = this.ph !== 'crouch' && this.ph !== 'land', c = this.ph === 'crouch' ? this.t : this.c;
    if (air) { F.fly = 1; F.hy = F.cy = this.hh; F.pz = this.pz; F.px = this.px; F.up = curve(this.th, c) + K0 * F.sb; } else if (this.ph === 'land') { const H = this.H; F.fly = F.up = F.px = 0; F.hy = curve(H.hy, c, H.hy.m); F.cy = curve(H.cy, c, H.cy.m); F.pz = curve(H.pz, c, H.pz.m); } else { const L = this.loc(), q = this.pl; if (q && this.dt > 0) { this.vs = (L.s - q.s) / this.dt; this.vy = (L.y - q.y) / this.dt; } this.pl = L; }
    if (this.ph !== 'crouch') for (const k of ROOT) { m.F[k] = F[k]; m.body.v[k] = 0; } const bd = this.body(); if (air) this.last = { hy: (bd.py + m.pos.y - this.yE) / R.pelvis.y, cy: (bd.cy + m.pos.y - this.yE) / R.chest.y, pz: this.pz };
    // 体からみた足の位置は、いまの背骨の形から出す
    const X = this.spine(air ? F.up : bd.pit, F.sb), oz = air ? this.cz + F.pz * S - X.mid[0] : bd.pz, oy = air ? F.hy * this.Hm - X.mid[1] : bd.py, L = this.leg, dn = this.dn;
    LEGS.forEach((l, i) => { const f = this.foot[i], fore = i < 2, k = i % 2 ? -1 : 1, b = R['ball' + l]; let pin = 1, a = 0, cu = 0, n = 0, x, y, z, w = null, lift = 0;
      const step = (o, g, t0, t1, h) => { const u = clamp((c - t0) / (t1 - t0)), e = u * u * u * (u * (u * 6 - 15) + 10), s = Math.sin(Math.PI * u); w = _w.lerpVectors(o, g, e); lift = h * s * S; a = (fore ? .75 : .55) * s * (1 - .4 * u); cu = .35 * s; return u; };
      if (this.ph === 'crouch') { if (c >= f.t0 && f.t1 < 9) { const y0 = f.o.y; if (step(f.o, f.g, f.t0, f.t1, .020) >= 1) { f.p.copy(f.g); f.t0 = 9; } else { f.p.copy(w); } lift += y0 * (1 - clamp((c - f.t0) / (f.t1 - f.t0))); if (f.t0 === 9) lift = 0; } w = f.p; if (!fore) { const d = smooth(.45, .9, c / this.Tc); a += lerp(0, dn ? .25 : -.26, d); } f.a = a; pin = fore ? 1 - smooth(f.lift, f.lift + (dn ? .115 : .09) + .05 * (1 - this.ag), c) : 1; if (fore && pin < 1) { a += .5 * (1 - pin); } }
      else if (this.ph === 'land') { w = f.z1; a = fore ? lerp(-.10, .22, smooth(f.on, f.t0, c)) : lerp(-.10, -.30, smooth(0, .12, c - this.tH)) * (1 - smooth(.22, .45, (c - this.tH) / this.k)); if (c > f.t0) { const u = step(f.z1, f.z2, f.t0, f.t1, fore ? .024 : .018); a += lerp(fore ? .22 : 0, 0, clamp(u * 2)); } if (c < f.on) pin = smooth(f.on - .06, f.on, c); }
      else { const u = clamp(c / this.tP), rel = fore ? 0 : 1 - smooth(f.off, f.off + .055, c), on = smooth(f.on - .075, f.on, c); pin = Math.max(rel, on); w = rel > 0 ? f.z0 : f.z1; a = rel > 0 ? lerp(f.a0, Math.max(.35, 1.815 - this.psi), smooth(.05, 1, u)) : fore ? lerp(-.30, -.12, on) : -.05; if (on > 0) cu = -.15 * (1 - smooth(f.on, f.on + .05, c)); }
      // 接地の位置（体の向き基準）
      let gz = 0, gx = 0, gy = 0; if (w) { const v = m.toL(w, _v); gx = v.x; gz = v.z; gy = air ? w.y - m.pos.y : lift; }
      if (pin < 1) { let fz, fy, base, ang; if (this.ph === 'crouch') { fz = dn ? .150 : .034; fy = dn ? .085 : .052; n = dn ? .1 : -.45; } else if (fore) { fz = curve(L.Fz, c); fy = curve(L.Fy, c) + (i % 2 === this.lead ? .006 : -.004); fz += i % 2 === this.lead ? .006 : -.004; n = curve(L.Fn, c); } else { fz = curve(L.Bz, c) + (i % 2 === this.lead ? -.007 : .005); fy = curve(L.By, c); n = curve(L.Bn, c); } if (fore) { base = X.ch; ang = X.ca; } else { base = [0, 0]; ang = air ? F.up : bd.pit; } const par = R[fore ? 'chest' : 'pelvis'], v = rot(ang, b.z + fz * S - par.z, b.y + fy * S - par.y); z = oz + base[0] + v[0]; y = oy + base[1] + v[1] - b.y; x = b.x + k * .002 * S; if (!air) y -= m.g(x, z); if (pin > 0) { const over = dn && fore && this.ph === 'crouch', u = 1 - pin; x = lerp(x, gx, pin); if (over) { const Y = y + m.g(x, z), e = smooth(.42, 1, u); z = lerp(gz, z, smooth(0, .62, u)); y = lerp(gy, Y, e) + .016 * S * Math.sin(Math.PI * clamp(u * 1.5)); y -= m.g(x, z); } /* おりる時の前足は、縁を越えてから下へ伸ばす */ else { z = lerp(z, gz, pin); y = lerp(y, gy, pin); } } if (pin < .95) { const g0 = air ? 0 : m.g(x, z), s = z + (air ? this.su(m.pos) : 0); let Y = y + g0 + m.pos.y; const mg = (fore ? .030 : .012) * S; if (dn && this.ph !== 'touch') Y = Math.max(Y, (air ? this.y0 : m.pos.y) + .006 * S - Math.max(0, s - this.lip - mg) * 2.6); /* 縁を越えるまでは、足を下げない */ else if (air && this.to.plat && s > this.sR - .016 * S && Y < this.to.y + .004 * S) { if (this.to.y - Y < .09 * S) Y = this.to.y + .004 * S; else z -= s - this.sR + .016 * S; } /* 乗る台の側面に、足を入れない */ y = Y - g0 - m.pos.y; } } else { x = gx; y = gy; z = gz; }
      F[l + 'x'] = k * (x - b.x) / S; F[l + 'z'] = (z - b.z) / S; F[l + 'y'] = y / S; F[l + 'a'] = a; F[l + 'c'] = cu; F[l + 'pl'] = 1; F[l + 'q'] = 1 - pin; F[l + 'n'] = n * (1 - pin); F[l + 's'] = fore && L ? curve(L.s, c) : 0; for (const n of ['k', 'cl', 'r', 'm', 'u', 'v', 'd', 'w']) F[l + n] = 0; }); }
}
