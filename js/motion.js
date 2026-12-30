// 体の動き：姿勢のつなぎ、踏み替えて曲がる歩行、跳躍、視線
import * as THREE from 'three';
import { Solver, Body2, REST, LEGS, copyPose, mixPose, blendPose, mk } from './pose.js';
import { POST, GEST, BYNAME } from './gestures.js';
import { ground, blocked } from './nav.js';
import { surfY, inside, jumpV } from './surf.js';
import { Jump } from './jump.js';
import { normalAt } from './terrain.js';
import { clamp, lerp, smooth, rng, noise2, TAU } from './util.js';
export const wrap = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const UP = new THREE.Vector3(0, 1, 0), _a = new THREE.Vector3(), _n = new THREE.Vector3();
const ROLLED = { side: 1, curl: 1, back: 1, halfroll: 1 }, LOW = { sphinx: 1, loaf: 1, flop: 1, crouch: .5, eat: .4, squat: .5 };
const FAST = new Set(['ぶるぶるっと体をふる', '後ろ脚で耳をかく', '後ろ脚で首をかく', 'カカカッと鳴く（クラッキング）', 'くしゃみ', '夢を見て足がぴくぴく', 'けりけり（蹴りぐるみ）', 'ぬれた前脚をふる', '砂をほる', '飛びかかる', '空中ジャンプキャッチ', 'おしりをふりふり', '左右から猫パンチ', 'しゃっくり', '物音にはっと振り向く', '急に走りだす前のためこみ', '立ちあがって虫をつかまえる']);
export const GAITS = { 歩く: .52, しっぽを立てて歩く: .56, 忍び足: .22, 小走り: 1.55, 全力で駆ける: 4.4 };

export class Motion {
  constructor(view, idx, world) {
    this.v = view; this.c = view.cat; this.i = idx; this.w = world; this.r = rng(this.c.seed * 31 + 7); this.s = new Solver(view); this.S = this.s.S; const R = this.s.R; this.fa = R.ballFL.z; this.fb = -R.ballBL.z; this.FL = this.fa + this.fb;
    this.pos = new THREE.Vector3(); this.yaw = this.hd = this.r() * TAU; this.om = 0; this.body = new Body2(); this.P = copyPose({}, REST); this.F = copyPose({}, REST); this.A = copyPose({}, REST); this.M = copyPose({}, REST); this.T = copyPose({}, REST);
    this.gest = GEST[0]; this.gt = 0; this.gd = 5; this.mixT = 1; this.mixD = 1; this.down = false; this.speed = 0; this.path = null; this.plat = null; this.mv = 0; this.moving = false; this.ph = this.r();
    this.plant = LEGS.map(() => new THREE.Vector3()); this.lift = LEGS.map(() => new THREE.Vector3()); this.st = [1, 1, 1, 1]; this.cx = [0, 0, 0, 0]; this.cz = [0, 0, 0, 0]; this.look = { y: 0, p: 0, ty: 0, tp: 0, n: 0, cam: false }; this.lookAt = null; this.blink = 1; this.hop = 0; this.jump = null; this.V = jumpV(this.c); this.sinkT = 0; this.ctx = {}; this.dil = .3; this.face = null; this.wait = 0; this.v0 = .5; this.mood = '歩く'; this.lean = 0; this.leanT = 0; this.sway = this.r() * 100;
    this.g = (x, z) => { if (this.jump && (this.jump.air || this.jump.ph === 'push' || this.jump.ph === 'climb')) return this.jump.dn ? -9 : -.6; const s = Math.sin(this.yaw), c = Math.cos(this.yaw), X = this.pos.x + x * c + z * s, Z = this.pos.z - x * s + z * c; if (this.plat) return inside(this.plat, X, Z, .035) ? surfY(this.plat, X, Z) - this.pos.y : Math.max(ground(X, Z) - this.pos.y, -1.2); return clamp(ground(X, Z) - this.pos.y, -.12, .12); }; this.s.g = this.g;
  }
  // ---- 仕草の切り替え。寝転ぶ・起き上がる時は、いったん伏せを経由する ----
  play(g, dur, mix) {
    if (typeof g === 'string') g = BYNAME[g]; if (!g) return; const from = this.via ? this.via.to : this.gest.posture, to = g.posture; this.via = null; this.gest = g; this.gt = 0; this.gd = dur || g.dur * (.8 + .5 * this.r());
    if (!!ROLLED[from] !== !!ROLLED[to] && this.vis) { const p = ROLLED[to] ? 'sphinx' : 'sphinx'; this.via = { pose: POST[p], to: p, d: 1.15 }; this.begin(POST[p], 1.15); } else this.begin(POST[to], mix);
    if (g.dur < 1e8) this.w.onGesture?.(this, g); }
  begin(T, mix) { copyPose(this.A, this.F); for (const l of LEGS) for (const k of ['x', 'y', 'z', 'a', 'pl', 'k', 'c', 's', 'cl']) this.A[l + k] = this.P[l + k]; this.mixT = 0; this.down = T.hy < this.F.hy - .02; const d = Math.abs(T.hy - this.F.hy) + Math.abs(T.cy - this.F.cy) * .8 + Math.abs(T.roll - this.F.roll) * .5 + Math.abs(T.sb - this.F.sb) * .25 + Math.abs(T.up - this.F.up) * .6; this.mixD = mix || clamp(.55 + d * .95, .5, 2.1) * Math.sqrt(this.S); }
  toW(x, z, o) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); return o.set(this.pos.x + x * c + z * s, 0, this.pos.z - x * s + z * c); }
  toL(w, o) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw), X = w.x - this.pos.x, Z = w.z - this.pos.z; return o.set(X * c - Z * s, 0, X * s + Z * c); }
  footW(i, o) { const l = LEGS[i], k = i % 2 ? -1 : 1, b = this.s.R['ball' + l]; return this.toW(b.x + k * this.P[l + 'x'] * this.S, b.z + this.P[l + 'z'] * this.S, o); }
  go4(path, mood, v0) { // 歩き出す
    const low = 1 - Math.min(this.F.hy, this.F.cy), rolled = ROLLED[this.gest.posture]; this.path = path; this.mood = mood; this.v0 = v0 ?? GAITS[mood] * (.75 + .25 * this.S) * Math.sqrt(this.c.body.leg) * (1 - .10 * clamp(this.c.body.fat, 0, 1.3)) * (.92 + .16 * this.r()); this.face = null; this.play(BYNAME[mood], 1e9); this.wait = this.moving ? 0 : rolled ? 2.0 : low > .2 ? this.mixD * .80 : .12; this.pauseAt = 4 + this.r() * 14; }
  startFeet() { LEGS.forEach((l, i) => { this.footW(i, this.plant[i]); this.st[i] = 1; const b = this.s.R['ball' + l], k = i % 2 ? -1 : 1; this.cx[i] = b.x + k * this.P[l + 'x'] * this.S; this.cz[i] = b.z + this.P[l + 'z'] * this.S; }); this.moving = true; this.ph = this.r() < .5 ? .30 : .80; }
  standPose() { return this.via ? this.via.pose : POST[this.gest.posture]; }
  startJump(to, j, then, onAbort) { this.path = null; this.face = null; this.jump = new Jump(this, to, j, then, onAbort); if (this.gest.posture !== 'stand') this.play('歩く', 1e9); }
  get air() { return !!(this.jump && this.jump.air); }
  // 前脚（胸）が進む向きへ動き、骨盤は牽かれて付いてくる：その場で滑って回ることはない
  steer(td, v, dt, sharp = 1) { const e = wrap(td - this.hd), wm = Math.min(lerp(1.75, 2.5, smooth(.4, 1.6, v)) * sharp, 9 / Math.max(v, .5)); this.om += (clamp(e * 3.2, -wm, wm) - this.om) * (1 - Math.exp(-dt * 8)); this.hd += this.om * dt; const b = wrap(this.hd - this.yaw); if (Math.abs(b) > 1.0) this.hd = this.yaw + Math.sign(b) * 1.0; return e; }
  advance(v, dt) { const S = this, s = Math.sin(S.yaw), c = Math.cos(S.yaw), fx = S.pos.x + s * S.fa + Math.sin(S.hd) * v * dt, fz = S.pos.z + c * S.fa + Math.cos(S.hd) * v * dt, rx = S.pos.x - s * S.fb, rz = S.pos.z - c * S.fb, y0 = S.yaw; S.yaw = y0 + wrap(Math.atan2(fx - rx, fz - rz) - y0); S.yr = wrap(S.yaw - y0) / Math.max(dt, 1e-4); S.pos.x = fx - Math.sin(S.yaw) * S.fa; S.pos.z = fz - Math.cos(S.yaw) * S.fa; }

  update(dt, vis) {
    this.vis = vis; const P = this.P, T = this.T, M = this.M, S = this.S, ctx = this.ctx; this.gt += this.via ? 0 : dt; let v = 0, want = false, sharp = 1, side = 0, back = 0; this.yr = 0;
    this.think?.(dt);
    // ---- どう動くか ----
    const J = this.jump;
    if (J && J.ph === 'align') { const e = wrap(J.yaw - this.yaw); J.t += dt; if (Math.abs(e) > .20 && J.t < 7) { want = true; v = .14 * S; this.steer(J.yaw, v, dt, 1.15); } else { this.play(J.dn ? 'ふわりと飛びおりる' : '高い所へ跳びのる', 99); J.set('see', J.dn ? 'peer' : 'see', .45); } }
    else if (J) J.update(dt);
    else if (this.path && this.wait > 0) this.wait -= dt;
    else if (this.path) {
      const p = this.path[0], dx = p[0] - this.pos.x, dz = p[1] - this.pos.z, d = Math.hypot(dx, dz), last = this.path.length === 1, td = Math.atan2(dx, dz); want = true; if (d < .55) sharp = 1.35; const e = this.steer(td, this.speed, dt, sharp), ae = Math.abs(e);
      v = this.v0 * clamp(1.25 - ae * .62, .28, 1); if (last && !this.passing) v = Math.min(v, .12 + d * 1.5); if (d < .5 && ae > .9) v = Math.min(v, .17 * S); this.pauseAt -= dt;
      if (d < (last ? .10 : .32 + this.speed * .15) || (last && d < .30 && ae > 1.1) || (!last && d < .6 && ae > 1.6)) { this.path.shift(); if (!this.path.length) { this.path = null; this.onPathEnd(); } } else this.onWalk?.(dt, last);
    } else if (this.face != null) { const e = wrap(this.face - this.yaw); if (Math.abs(e) < .13 || (this.plat && this.plat.along && Math.abs(e) < 1.2)) { this.face = null; this.onFaced(); } else { if (this.gest.posture !== 'stand' && this.gest.posture !== 'proud') this.play('歩く', 1e9); if (this.mixT > .55 || this.moving) { want = true; v = .15 * S; this.steer(this.face, v, dt, 1.1); } } }
    else if (ctx.spin) { want = true; v = .30 * S; this.hd += 0; this.om = ctx.spin * .62; this.hd += this.om * dt; const b = wrap(this.hd - this.yaw); if (b > 1) this.hd = this.yaw + 1; }
    else if (Math.abs(ctx.side || 0) > .02 || (Math.abs(ctx.adv || 0) > .02 && !(ctx.hop > .01))) { want = true; side = ctx.side || 0; back = ctx.adv || 0; }
    else if (!this.via && this.gt > this.gd) this.onGestureEnd();
    // 速度は慣性を持って変わる
    this.speed += (v - this.speed) * (1 - Math.exp(-dt * (v > this.speed ? 3.4 : 5.5))); if (!want) this.speed = 0;
    if (want && !this.moving) this.startFeet(); if (!want && this.moving) { this.moving = false; if (this.mixT > .02) this.begin(this.jump?.T || this.standPose(), null); } // 止まった足の位置から踏み替える
    if (want && this.moving) { if (side || back) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); this.pos.x += (s * back + c * side) * dt; this.pos.z += (c * back - s * side) * dt; } else this.advance(this.speed, dt); } else if (!this.jump || !this.jump.air) { this.om *= Math.exp(-dt * 6); this.hd = this.yaw + wrap(this.hd - this.yaw) * Math.exp(-dt * 3.2); if (ctx.adv && ctx.hop > .01) { this.pos.x += Math.sin(this.yaw) * ctx.adv * dt; this.pos.z += Math.cos(this.yaw) * ctx.adv * dt; } }

    // ---- 目標の姿勢 ----
    const g = this.gest; ctx.hop = ctx.adv = ctx.spin = ctx.side = 0; const jp = this.jump, special = jp?.T || (this.via ? this.via.pose : null); copyPose(T, special || POST[g.posture]);
    if (!special && g.fn) { const u = clamp(this.gt / this.gd), e = Math.min(1, Math.min(this.gt, this.gd - this.gt) / .55); g.fn(T, this.gt, u, smooth(0, 1, e), ctx); }
    if (jp && jp.T) jp.tune(T);
    if (this.plat && !jp && this.plat.along && !T.nk) { for (const l of LEGS) T[l + 'x'] -= .010; }
    this.mixT += dt / this.mixD; if (jp && jp.T && jp.ph !== 'see') mixPose(M, this.A, T, smooth(0, 1, this.mixT)); else if (this.mixT < 1) blendPose(M, this.A, T, this.mixT, this.down); else copyPose(M, T);
    if (this.via && (this.via.d -= dt) < 0) { this.via = null; this.begin(POST[g.posture], null); }
    this.life(dt, M, vis);
    // 首の大きなひねりは背骨まで伝わる
    { const h = clamp(M.hyw, -2, 2) * (1 - clamp(M.nk)); M.sy += h * .10; M.ny += clamp(h * .16, -.2, .2); M.st += clamp(M.hr, -.6, .6) * .06; M.earL += clamp(-h * .12, -.1, .2); M.earR += clamp(h * .12, -.1, .2); }
    this.lean += (this.leanT - this.lean) * (1 - Math.exp(-dt * 3)); if (Math.abs(this.lean) > .01) { M.roll += -.17 * this.lean; M.hr += -.42 * this.lean; M.hyw += .32 * this.lean; M.sy += .10 * this.lean; M.lid = Math.max(M.lid, .75 * Math.abs(this.lean)); }
    this.body.step(this.F, M, Math.min(dt, .06), jp && jp.T ? (jp.ph === 'see' ? 1.3 : jp.ph === 'crouch' || jp.ph === 'creep' ? 2.0 : jp.ph === 'land' ? 1.7 : 4.2) : FAST.has(g.name) ? 2.8 : 1); copyPose(P, this.F); if (jp) jp.legs(P); this.edgeFeet(P);
    if (this.blink < .20) P.lid = Math.max(P.lid, 1 - Math.abs(this.blink - .10) / .10);
    this.mv += ((this.moving ? 1 : 0) - this.mv) * (1 - Math.exp(-dt * 7)); if (this.moving) { this.gait(P, dt, side, back); this.edgeFeet(P); } else if (this.mv > .02) this.overlay(P, this.mv, this.speed);
    // ---- 位置と高さ ----
    const fr = jp && (jp.air || jp.ph === 'push' || jp.ph === 'climb' || jp.ph === 'fly'); if (this.plat && !fr) { const p = this.plat, m = .02; this.pos.x = clamp(this.pos.x, p.x0 + m, p.x1 - m); this.pos.z = clamp(this.pos.z, p.z0 + m, p.z1 - m); }
    this.hop = ctx.hop || 0; if (!fr) { const y = this.plat ? surfY(this.plat, this.pos.x, this.pos.z) : ground(this.pos.x, this.pos.z); this.pos.y = Math.abs(y - this.pos.y) > .5 ? y : lerp(this.pos.y, y, 1 - Math.exp(-dt * 16)); }
    this.v.group.position.set(this.pos.x, this.pos.y + this.hop, this.pos.z); this.s.free = !!fr;
    if (vis) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw), n = _n; if (fr) this.s.slope.identity(); else if (this.plat) { const r = this.plat.roof; if (r && Math.abs(this.pos.z - r.zc) > .13) { n.set(0, 1, Math.sign(this.pos.z - r.zc) * r.k).normalize(); const x = n.x * c - n.z * s, z = n.x * s + n.z * c; this.s.slope.setFromUnitVectors(UP, n.set(x, n.y, z)); } else this.s.slope.identity(); } else { normalAt(this.pos.x, this.pos.z, n, .25); const x = n.x * c - n.z * s, z = n.x * s + n.z * c; this.s.slope.setFromUnitVectors(UP, n.set(x, n.y, z).normalize()); } this.s.solve(P, Math.min(dt, .05), this.yaw, this.v.group.position); const o = this.v.mats.own; o.uWhisk.value = P.whk * .8; o.uDil.value = this.dil; o.uGlow.value = this.glow || 0; }
  }

  // 塀や棟の上では、足が縁からはみ出さない
  edgeFeet(P) { const p = this.plat, j = this.jump; if (!p || (j && (j.air || j.ph === 'push' || j.ph === 'climb'))) return; LEGS.forEach((l, i) => { if (P[l + 'pl'] < .6 || (j && j.ph !== 'land' && i < 2)) return; const k = i % 2 ? -1 : 1, b = this.s.R['ball' + l], w = this.toW(b.x + k * P[l + 'x'] * this.S, b.z + P[l + 'z'] * this.S, _a), x = clamp(w.x, p.x0 + .012, p.x1 - .012), z = clamp(w.z, p.z0 + .012, p.z1 - .012); if (x === w.x && z === w.z) return; w.x = x; w.z = z; const q = this.toL(w, _a); P[l + 'x'] = k * (q.x - b.x) / this.S; P[l + 'z'] = (q.z - b.z) / this.S; }); }

  // 四足の歩容。足は接地している間ずっと地面に固定され、浮いた足だけが次の着地点へ運ばれる
  gait(P, dt, side, back) {
    const S = this.S, lat = side || back, v = lat ? Math.hypot(side, back) : this.speed, bd = lat ? 0 : wrap(this.hd - this.yaw), om = lat ? 0 : this.om, Lg = Math.sqrt(this.c.body.leg), gal = smooth(2.5, 3.3, v), tro = smooth(.95, 1.35, v) * (1 - gal);
    let per = lerp(lerp(clamp(1.02 - v * .62 / S, .52, 1.10), .42, tro), .35, gal) * (.6 + .4 * Lg) * (.7 + .3 * S); per = Math.min(per, .62 / Math.max(.3, Math.abs(om)) * (1 + v)); const duty = lerp(lerp(.67, .50, tro), .32, gal), ofs = [[.25, .75, 0, .5], [0, .5, .5, 0], [.50, .60, .0, .08]], sel = gal > .5 ? 2 : tro > .5 ? 1 : 0, half = per * duty * .5;
    let hurry = 1; const pf = bd * .62, ph = -bd * .38, l1 = _a; const tgt = [];
    for (let i = 0; i < 4; i++) { const fr = i < 2, l = LEGS[i], rest = this.s.R['ball' + l], cz = fr ? this.fa : -this.fb, f = fr ? pf : ph, w = fr ? om : this.yr || 0, nar = lerp(1, .70, clamp(v / .5) * .7 + .3 * gal), rx = rest.x * nar, rz = rest.z - cz + (fr ? .010 : .014 * gal) * S, cs = Math.cos(f), sn = Math.sin(f), ax = rx * cs + rz * sn, az = cz - rx * sn + rz * cs; // 胸／骨盤の向きに合わせた基準位置
      const vx = lat ? side : fr ? v * Math.sin(bd) : 0, vz = lat ? back : v * Math.cos(bd); tgt.push([ax + (vx + w * (az - cz + (fr ? .03 : 0))) * half * 1.02, az + (vz - w * ax) * half * 1.02, ax, az]);
      if (this.st[i]) { this.toL(this.plant[i], l1); const e = Math.hypot(l1.x - ax, l1.z - az), lim = v * half + .045 * S; if (e > lim) hurry = Math.max(hurry, 1 + (e - lim) / (.03 * S) * .8); } }
    this.ph = (this.ph + dt / per * Math.min(hurry, 2.2)) % 1; const stalk = this.mood === '忍び足' && this.path;
    for (let i = 0; i < 4; i++) { const l = LEGS[i], k = i % 2 ? -1 : 1, p = (this.ph + ofs[sel][i]) % 1, fr = i < 2, rest = this.s.R['ball' + l], [tx, tz, ax, az] = tgt[i]; let x, z, y = 0, a = 0, c = 0;
      if (p < duty) { if (!this.st[i]) { this.st[i] = 1; this.toW(this.cx[i], this.cz[i], this.plant[i]); } this.toL(this.plant[i], l1); x = l1.x; z = l1.z; const e = Math.hypot(x - ax, z - az), m = .155 * S + v * half; if (e > m) { x = ax + (x - ax) * m / e; z = az + (z - az) * m / e; } const u = p / duty; a = smooth(.60, 1, u) * (fr ? .50 : .62) * clamp(v / .35) - .10 * (1 - smooth(0, .16, u)) * clamp(v / .5); }
      else { if (this.st[i]) { this.st[i] = 0; this.lift[i].copy(this.plant[i]); } const u = (p - duty) / (1 - duty), e = u * u * u * (u * (u * 6 - 15) + 10) * .6 + (u * u * (3 - 2 * u)) * .4; this.toL(this.lift[i], l1); x = lerp(l1.x, tx, e); z = lerp(l1.z, tz, e); x += k * Math.sin(u * Math.PI) * .004 * S; const st = Math.hypot(tx - l1.x, tz - l1.z) / S; y = Math.pow(Math.sin(Math.pow(u, .78) * Math.PI), 1.2) * (.010 + Math.min(.020, st * .12) + .014 * tro + .036 * gal) * Lg * (stalk ? 1.5 : 1); const f = clamp(st / .10); a = (Math.sin(Math.pow(u, .72) * Math.PI) * (fr ? 1.05 : .72) + .55 * (1 - smooth(0, .22, u)) - smooth(.74, 1, u) * .16) * f; c = Math.sin(u * Math.PI) * .45 * f; }
      this.cx[i] = x; this.cz[i] = z; P[l + 'x'] = k * (x - rest.x) / S; P[l + 'z'] = (z - rest.z) / S; P[l + 'y'] = y; P[l + 'a'] = a; P[l + 'c'] = c; P[l + 'pl'] = 1; P[l + 's'] = P[l + 'cl'] = 0; }
    P.sy += bd; P.yaw += -bd * .42; P.ny += clamp(om * .10, -.25, .25) + bd * .35; P.hyw += clamp(om * .20, -.5, .5) + bd * .75; P.ty += -clamp(om * .16, -.35, .35) - bd * .3; P.roll += clamp(om * v * .035, -.16, .16); this.gv = [gal, tro]; this.overlay(P, this.mv, v);
  }
  overlay(P, mv, v) { // 歩行に伴う背骨・肩・腰・頭・尾のうねり
    const [gal, tro] = this.gv || [0, 0], a = this.ph * TAU, am = mv * Math.min(1, v / .45), wk = 1 - gal, fat = 1 + .5 * clamp(this.c.body.fat, 0, 1.5);
    P.sy += .075 * Math.sin(a + .4) * am * wk; P.yaw += -.045 * Math.sin(a + .4) * am * wk; P.roll += .034 * fat * Math.sin(a) * am * wk; P.st += -.060 * Math.sin(a + .9) * am * wk; P.hy += (.016 * Math.sin(a * 2 + .5) + .020 * tro * Math.sin(a * 2 + 1.2) + .055 * gal * Math.sin(a - .3)) * am; P.cy += (.014 * Math.sin(a * 2 + 2.3) + .020 * tro * Math.sin(a * 2 + 1.6) - .015 - .055 * gal * Math.sin(a + .9)) * am; P.sb += (gal * (.25 + .66 * Math.sin(a + 1.9)) + .045 * Math.sin(a * 2 + 1)) * am; P.pz += .004 * Math.sin(a * 2 + .2) * am * wk;
    P.np += (-.12 * gal - .08 * tro + .030 * Math.sin(a * 2 + 3.4) * wk) * am; P.hp += (-.03 - .018 * Math.sin(a * 2 + 3.4) * wk) * am; P.hyw += -.020 * Math.sin(a + .4) * am; P.tyc += .010 * Math.sin(a - .6) * am * wk; P.ear += .25 * gal * am; P.tp += gal * .25 * am; }

  // 視線・まばたき・瞳孔・耳・体の微かな揺れ
  life(dt, P, vis) {
    const L = this.look, w = this.w, r = this.r, t = this.sway += dt; L.n -= dt; const free = P.nk < .1 && P.lid < .62 && Math.abs(P.roll) < .3 && !['groom', 'eat', 'drink', 'sniff', 'dig', 'odd', 'hunt'].some(k => this.gest.tags.includes(k));
    if (L.n < 0) { L.n = .8 + r() * 3.6; const cd = w.cam ? w.cam.distanceTo(this.pos) : 99; L.cam = r() < (cd < 4 ? .22 : 0); if (!L.cam) { L.ty = r() < .4 ? 0 : (r() - .5) * 1.5; L.tp = (r() - .5) * .35; } }
    let ty = L.ty, tp = L.tp, f = free ? (this.moving ? .5 : 1) : 0; const at = this.lookAt || (L.cam ? w.cam : null); if (at) { const dx = at.x - this.pos.x, dz = at.z - this.pos.z; ty = wrap(Math.atan2(dx, dz) - this.yaw); tp = Math.atan2(at.y - this.pos.y - .24 * this.S, Math.hypot(dx, dz)) - P.hp; if (this.lookAt) f = P.lid < .8 ? 1 : 0; if (Math.abs(ty) > 1.4) { if (L.cam && !this.lookAt) L.cam = false; ty = clamp(ty, -1.4, 1.4); } }
    const k = 1 - Math.exp(-dt * 7); L.y += (ty * f - L.y) * k; L.p += (tp * f - L.p) * k; P.hyw += L.y * .72; P.ny += L.y * .30; P.hp += L.p * .8; P.ey += clamp((ty * f - L.y) * .8, -.35, .35); P.ex += clamp(L.p * .2, -.2, .2);
    const lie = P.hy < .6 ? .4 : 1; P.px += .0035 * noise2(t * .23, 1) * lie; P.pz += .003 * noise2(t * .19, 2) * lie; P.cy += .010 * noise2(t * .3, 3) * lie; P.np += .04 * noise2(t * .27, 4); P.hp += .03 * noise2(t * .41, 5); P.hr += .05 * noise2(t * .22, 6); P.st += .02 * noise2(t * .2, 7) * lie;
    this.blink -= dt; if (this.blink < 0) this.blink = 2.2 + r() * 5;
    this.et = (this.et || 0) - dt; if (this.et < 0) { this.et = 1 + r() * 4; this.eL = (r() - .4) * .8; this.eR = (r() - .4) * .8; } P.earL += (this.eL || 0) * .7; P.earR += (this.eR || 0) * .7;
    const ex = ['hunt', 'play', 'threat'].some(k => this.gest.tags.includes(k)) ? .28 : 0; this.dil = lerp(this.dil, clamp(lerp(.92, w.sunny > .5 ? .30 : .50, smooth(.03, .7, w.light)) + ex, .12, 1), dt * 1.5);
  }
}
