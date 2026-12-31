// 跳躍：見定める→ためらう／すんなり（身軽な猫はためらわず、次々に跳び移る）→かがむ→後ろ脚で蹴る→放物線→着地で沈む。よじ登りと、前脚からの飛びおりも
import * as THREE from 'three';
import { mk, LEGS } from './pose.js';
import { clamp, lerp, smooth } from './util.js';
import { jumpNeed } from './surf.js';
const g = 9.81, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const P = {
  see: mk({ hy: .96, cy: .99, np: .55, hp: .60, tp: -.25, tw: .16, tf: .7, ear: -.25, lid: 0, whk: .3 }),
  crouch: mk({ hy: .52, cy: .66, sb: .55, np: .60, hp: .62, Bz: .045, Ba: -.42, Bk: .15, Fz: .012, Fa: -.15, tp: -.10, tw: .05, ear: -.2, lid: 0 }),
  push: mk({ fly: 1, hy: 1.02, cy: 1.02, sb: -.42, np: .40, hp: .35, up: .9, Fpl: 0, Fz: .035, Fy: .05, Fa: .5, tp: -.35, lid: 0 }),
  fly1: mk({ fly: 1, hy: 1, cy: 1, up: .8, sb: -.30, np: .30, hp: .25, Fpl: 0, Fz: .075, Fy: .055, Fa: -.15, Fs: .8, Bpl: 0, Bz: -.085, By: -.012, Ba: 1.05, tp: -.25, lid: 0, ear: -.1 }),
  fly2: mk({ fly: 1, hy: 1, cy: 1, up: .12, sb: .42, np: .10, hp: -.10, Fpl: 0, Fz: .060, Fy: .004, Fa: -.10, Fs: 1, Bpl: 0, Bz: .062, By: .040, Ba: .35, tp: .25, lid: 0 }),
  hang: mk({ fly: 1, hy: 1, cy: 1, up: 1.18, sb: -.10, np: .35, hp: .45, Fpl: 0, Fz: .10, Fy: .08, Fcl: 1, Fs: 1, Bpl: 0, Bz: .02, By: .03, Ba: .2, Bcl: 1, tp: -.6, lid: 0 }),
  land: mk({ hy: .62, cy: .60, sb: .45, np: -.05, Fz: .012, Bz: .030, Ba: -.30, tp: .45, tt: .2, lid: .1 }),
  peer: mk({ hy: .86, cy: .66, sb: .20, np: -.85, hp: -.78, Bz: .015, Fz: .030, Fa: -.15, tp: -.05, tw: .14, tf: .8, ear: -.2, lid: 0, whk: .35 }),
  creep: mk({ hy: .80, up: -.62, sb: .05, np: -.35, hp: -.25, pz: .045, Bz: .030, Ba: -.50, Fz: .075, Fy: -.12, Fa: -.30, tp: .30, tw: .03, lid: 0 }),
  fall1: mk({ fly: 1, hy: 1, cy: 1, up: -.72, sb: -.12, np: .10, hp: .20, Fpl: 0, Fz: .070, Fy: -.004, Fa: -.10, Fs: .9, Bpl: 0, Bz: -.050, By: .012, Ba: .8, tp: .55, lid: 0 }),
  fall2: mk({ fly: 1, hy: 1, cy: 1, up: -.48, sb: .22, np: .22, hp: .15, Fpl: 0, Fz: .045, Fy: -.010, Fa: -.05, Fs: 1.2, Bpl: 0, Bz: .040, By: .045, Ba: .3, tp: .7, lid: 0 }),
  touch: mk({ hy: 1.18, cy: .62, sb: .30, np: .10, hp: .05, Fz: .020, Fa: .25, Fs: 1.2, Bpl: 0, Bz: .060, By: .050, Ba: .3, tp: .8, lid: .1 }) };
export class Jump {
  // to:{x,y,z,plat} j:必要な初速など hes:ためらいの強さ0..1
  constructor(m, to, j, then, onAbort) { this.m = m; this.to = to; this.j = j; this.then = then; this.onAbort = onAbort; this.t = 0; this.ph = 'align'; this.air = false; this.dn = to.y < m.pos.y - .12; const S = m.S, b = m.c.temper.bold, ag = this.ag = m.ag || 0, f = Math.max(0, m.c.body.fat), r = m.r; this.effort = clamp(j.r); this.yaw = Math.atan2(to.x - m.pos.x, to.z - m.pos.z);
    const ph = clamp(.06 + .75 * smooth(.55, .98, j.r) + .30 * (.7 - b) + .10 * f) * (1 - ag); this.hes = r() < ph ? 1 + (r() * (1 + 2 * ph) | 0) : 0; this.abort = this.hes > 1 && r() < .10 + .30 * smooth(.75, 1, j.r); this.seeT = this.hes ? .7 + r() * .8 : lerp(.12 + r() * .35, .02 + r() * .06, ag); this.v = new THREE.Vector3(); this.p0 = new THREE.Vector3(); this.ins = 0; { const q = to.plat, ux = Math.sin(this.yaw), uz = Math.cos(this.yaw); if (q) while (this.ins < .6 && to.x - ux * this.ins > q.x0 && to.x - ux * this.ins < q.x1 && to.z - uz * this.ins > q.z0 && to.z - uz * this.ins < q.z1) this.ins += .02; } this.foot = LEGS.map(() => new THREE.Vector3()); }
  set(ph, pose, mix) { this.ph = ph; this.t = 0; if (pose) this.m.begin(this.pose = P[pose], mix); }
  get T() { return this.pose || null; }
  update(dt) {
    const ag = this.ag, m = this.m, S = m.S, to = this.to; this.t += dt; const t = this.t;
    if (this.ph === 'align') return; // 向きをそろえるのは Motion の足踏み
    if (this.ph === 'see') { if (this.wob) { const u = t / this.wt; this.bob = Math.sin(clamp(u) * Math.PI); if (u > 1) { this.wob = false; this.hes--; if (this.hes <= 0 && this.abort) { this.done = true; m.jump = null; return this.onAbort(); } this.set('see', this.dn ? 'peer' : 'see', .4); this.seeT = .35 + m.r() * .9; } } else { this.bob = 0; if (t > this.seeT) { if (this.hes > 0) { this.wob = true; this.t = 0; this.wt = .7 + m.r() * .6; this.side = m.r() < .5 ? -1 : 1; } else this.set(this.dn ? 'creep' : 'crouch', this.dn ? 'creep' : 'crouch', lerp(this.dn ? .34 + .12 * smooth(.6, 1.6, m.pos.y - to.y) : .30, this.dn ? .22 : .17, ag)); } } }
    else if (this.ph === 'crouch') { if (t > lerp(.26 + .10 * this.effort, .15 + .06 * this.effort, this.ag)) this.takeoff(); }
    else if (this.ph === 'creep') { const drop = m.pos.y - to.y; m.sinkT = Math.min(.10 * S, drop * .12) * smooth(0, lerp(.4, .25, this.ag), t); if (t > lerp(drop > .7 ? .46 : .24, drop > .7 ? .28 : .16, this.ag)) this.release(); }
    else if (this.ph === 'push') { const u = clamp(t / this.t3), e = u * u * (1.6 - .6 * u); m.pos.lerpVectors(this.p0, this.p1, e); if (u >= 1) { this.air = true; this.t0 = 0; this.set('fly', 'fly1', .10); } }
    else if (this.ph === 'fly') { const T = this.T1; if (ag > 0) m.hd = m.yaw += wrap(this.yaw - m.yaw) * (1 - Math.exp(-dt * 9 * ag)); /* 向きの残りは空中で合わせる */ m.pos.set(this.p1.x + this.v.x * t, this.p1.y + this.v.y * t - g * t * t / 2, this.p1.z + this.v.z * t); const u = t / T; if (!this.half && u > (this.dn ? .42 : .52) && !this.climb) { this.half = true; const k = this.t; this.m.begin(this.pose = P[this.dn ? 'fall2' : 'fly2'], T * .42); } if (u >= 1) { m.pos.copy(this.p2); if (this.climb) { LEGS.forEach((l, i) => { if (i < 2) this.foot[i].set(this.edge.x + (i ? -1 : 1) * .022 * S * Math.cos(m.yaw), to.y, this.edge.z - (i ? -1 : 1) * .022 * S * Math.sin(m.yaw)); }); this.set('climb', 'hang', .12); this.p0.copy(m.pos); } else this.touch(); } }
    else if (this.ph === 'climb') { const D = .52 + .22 * Math.max(0, m.c.body.fat), u = clamp((t - .10) / D), e = u * u * (3 - 2 * u); m.pos.set(lerp(this.p0.x, to.x, smooth(.45, 1, u)), lerp(this.p0.y, to.y, clamp(e * 1.12)), lerp(this.p0.z, to.z, smooth(.45, 1, u))); this.cu = u; if (u > .62 && !this.half) { this.half = true; m.begin(this.pose = P.fly2, .22); } if (u >= 1) this.touch(); }
    else if (this.ph === 'touch') { if (t > (this.dn ? .085 + .03 * this.effort : .04)) this.set('land', 'land', .11); }
    else if (this.ph === 'land') { if (t > lerp(.20 + .16 * this.effort, .10 + .08 * this.effort, this.ag)) { const f = this.then; m.jump = null; m.gt = 0; m.flow = this.ag > .5 ? m.w.time + .5 : 0; m.begin(m.standPose(), lerp(.5, .30, this.ag)); f && f(); } }
  }
  takeoff() { // 必要最小限の初速で跳ぶ。力の向きへ脚を伸ばし切ってから離れる
    const m = this.m, S = m.S, to = this.to, dx = to.x - m.pos.x, dz = to.z - m.pos.z, D = Math.hypot(dx, dz), ux = dx / (D || 1), uz = dz / (D || 1), dh = to.y - m.pos.y; this.climb = this.j.climb; const p2 = this.p2 = new THREE.Vector3(to.x, to.y, to.z); if (this.climb) { const e = this.ins + .135 * S + .02 * Math.max(0, m.c.body.fat); this.edge = new THREE.Vector3(to.x - ux * (this.ins - .035), to.y, to.z - uz * (this.ins - .035)); p2.set(to.x - ux * e, to.y - .40 * S, to.z - uz * e); }
    let q = null; const d3 = .125 * S; for (let k = 0, a = 1; k < 4; k++) { const H = Math.max(.05, Math.hypot(p2.x - m.pos.x, p2.z - m.pos.z) - d3 * Math.cos(a)), R = p2.y - m.pos.y - d3 * Math.sin(a); let b = null; for (let h = .02; h < .6; h += .02) { const e = Math.max(R, 0) + h, vy = Math.sqrt(2 * g * e), T = vy / g + Math.sqrt(2 * (e - R) / g), vx = H / T, v = Math.hypot(vx, vy); if (!b || v < b.v) b = { v, vx, vy, T }; } q = b; a = Math.atan2(q.vy, q.vx); q.a = a; }
    this.v.set(ux * q.vx, q.vy, uz * q.vx); this.T1 = q.T; this.p0.copy(m.pos); this.p1 = m.pos.clone().add(new THREE.Vector3(ux * Math.cos(q.a) * d3, Math.sin(q.a) * d3, uz * Math.cos(q.a) * d3)); this.t3 = clamp(2.5 * d3 / q.v, .075, .16); LEGS.forEach((l, i) => { m.footW(i, this.foot[i]); this.foot[i].y = m.pos.y; }); this.pitch = clamp(q.a * .82, .2, 1.15); this.set('push', 'push', .10); }
  release() { const m = this.m, S = m.S, to = this.to, dx = to.x - m.pos.x, dz = to.z - m.pos.z, D = Math.hypot(dx, dz), drop = m.pos.y - to.y, vy = .35 + .25 * smooth(0, .6, D - .4); this.p1 = m.pos.clone(); this.p2 = new THREE.Vector3(to.x, to.y, to.z); const T = (vy + Math.sqrt(vy * vy + 2 * g * drop)) / g; this.v.set(dx / T, vy, dz / T); this.T1 = T; this.air = true; this.pitch = -.72; this.set('fly', 'fall1', Math.min(.14, T * .4)); }
  touch() { const m = this.m; m.plat = this.to.plat || null; m.pos.set(this.to.x, this.to.y, this.to.z); this.air = false; this.climb = false; m.hd = m.yaw; m.sinkT = 0; if (this.dn) this.set('touch', 'touch', .06); else this.set('touch', 'land', .13); m.body.v.cy = -(this.dn ? 5.5 : 2.2) * this.effort; m.body.v.hy = -(this.dn ? 1.5 : 3) * this.effort; }
  tune(T) { // 目標姿勢の微調整
    const m = this.m; if (this.ph === 'see' && this.wob) { const b = this.bob; if (this.dn) { T.cy -= .14 * b; T.pz += .02 * b; T.FLz += this.side > 0 ? .035 * b : 0; T.FLy -= this.side > 0 ? .05 * b : 0; T.FRz += this.side < 0 ? .035 * b : 0; T.FRy -= this.side < 0 ? .05 * b : 0; T.hyw += .35 * this.side * Math.sin(this.t * 4) * (1 - b); } else { T.hy -= .34 * b; T.cy -= .20 * b; T.sb += .28 * b; T.roll += .05 * this.side * Math.sin(this.t * 9) * b; T.hp += .08 * Math.sin(this.t * 6); } }
    if (this.ph === 'see' && !this.dn) { const a = clamp(Math.atan2(this.to.y - m.pos.y - .22, .5) * .55, -.3, .5); T.hp += a - .3; T.np += (a - .3) * .5; }
    if (this.ph === 'crouch') { const e = .55 + .45 * this.effort; T.hy = lerp(.86, T.hy, e); T.cy = lerp(.92, T.cy, e); }
    if (this.ph === 'push') T.up = this.pitch * .8; if (this.ph === 'fly' && !this.half) T.up = this.pitch * (this.dn ? 1 : lerp(1, .55, clamp(this.t / this.T1 * 1.6))); if (this.climb && this.ph === 'climb' && !this.half) { const s = Math.sin(this.t * 34); T.BLz = .02 + .05 * Math.max(0, s); T.BLy = .03 + .035 * s; T.BRz = .02 + .05 * Math.max(0, -s); T.BRy = .03 - .035 * s; } }
  legs(F) { // 蹴る間は後ろ足、よじ登る間は前足を、その場に固定する
    const m = this.m, S = m.S, fix = (i, w) => { const l = LEGS[i], k = i % 2 ? -1 : 1, b = m.s.R['ball' + l], q = m.toL(this.foot[i], _v), y = (this.foot[i].y - m.pos.y) / S; F[l + 'x'] = k * (q.x - b.x) / S; F[l + 'z'] = (q.z - b.z) / S; F[l + 'y'] = y; F[l + 'pl'] = w; }; if (this.ph === 'push') { const u = clamp(this.t / this.t3); for (const i of [2, 3]) { fix(i, 1); F[LEGS[i] + 'a'] = lerp(-.3, 1.0, u); } } if (this.ph === 'climb' && !this.half) for (const i of [0, 1]) { fix(i, 1); F[LEGS[i] + 'a'] = -.5; F[LEGS[i] + 'cl'] = 1; } }
}
const _v = new THREE.Vector3();
