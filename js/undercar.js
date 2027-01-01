// 車の下：軽トラの下へ、身を低くしてもぐりこむ。日かげで休んだり、外を見張ったり、昼寝をしたりして、気が向いた側から出てくる
import * as THREE from 'three';
import { ground, blocked, linked, direct } from './nav.js';
import { segFree } from './solid.js';
import { normalAt } from './terrain.js';
import { BYNAME, variant } from './gestures.js';
import { calm, free } from './park.js';
import { clamp, lerp } from './util.js';
export const cars = [], UNDER = .34, HALF = .72, LONG = 1.62; // 車の一覧・車台の下の高さ・幅の半分・長さの半分
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
// 車の下でとれる、背の低い姿勢と、そこでのしぐさ
const LOW = new Set(['loaf', 'sphinx', 'curl', 'side', 'crouch', 'flop', 'melt', 'kotatsu']);
const DO = { rest: ['香箱をくむ', '耳だけ音のほうへ', 'スフィンクス座り', '車の下でひと休み', '前脚に顎をのせる', 'うつぶせで前脚をのばす', '舌をしまい忘れる'], look: ['車の下でひと休み', '暗がりを見すえる', '物かげをのぞきこむ', 'しっぽをばたんばたん', '耳だけ音のほうへ'], nap: ['香箱でうとうと', '丸くなって眠る（アンモナイト）', '横になる', '横向きで熟睡', '前脚に顎をのせる'] };

// 車を一台おぼえる（town.js が置いた時に呼ぶ）。a：車の左右、b：前後
export function addCar(x, z, turn, y) { const c = { x, z, turn, y, by: null, doors: [], poi: null, W: turn ? (a, b) => [x + b, z - a] : (a, b) => [x + a, z + b], L: turn ? (X, Z) => [z - Z, X - x] : (X, Z) => [X - x, Z - z] }; cars.push(c); return c; }
// 道ができてから、もぐりこめる口をさがす。塀や物でふさがった側は使わない
export function openCars(poi) { for (const c of cars) { const clear = (P, a, b) => { const g = ground(...P); return !blocked(...P) && linked(...P) && Math.abs(g - c.y) < .12 && segFree(...P, ...c.W(a, b), Math.max(g, c.y) + .05, c.y + UNDER - .02, .11); }; const D = [];
    for (const s of [1, -1]) for (const b of [0, .42, -.42]) { const P = c.W(s * 1.14, b); if (clear(P, 0, b)) D.push({ P, side: s, b }); } for (const s of [1, -1]) for (const a of [0, .24, -.24]) { const P = c.W(a, s * 2.10); if (clear(P, a, 0)) D.push({ P, end: s, a }); }
    c.doors = D; if (!D.length) continue; c.poi = []; const seen = new Set(); for (const d of D) { const k = d.side ? 's' + d.side : 'e' + d.end; if (seen.has(k)) continue; seen.add(k); const m = c.W(0, 0), p = poi('car', d.P[0], d.P[1], { car: c, door: d, yaw: Math.atan2(m[0] - d.P[0], m[1] - d.P[1]) }); c.poi.push(p); } } }

// いちばん近い空き車の口と、そこへ歩いていく手前の場所
export function nearCar(a) { let b = null, m = 1e9; for (const c of cars) if (!c.by) for (const p of c.poi || []) { const d = Math.hypot(p.x - a.pos.x, p.z - a.pos.z) + a.r() * 2; if (d < m && p.by == null) { m = d; b = p; } } if (!b) return null; const s = [b.x - b.car.x, b.z - b.car.z], l = Math.hypot(...s); let x = b.x, z = b.z; for (const e of [1.5, 1.1, .7]) { const X = b.x + s[0] / l * e, Z = b.z + s[1] / l * e; if (!blocked(X, Z) && direct(X, Z, b.x, b.z)) { x = X; z = Z; break; } } return { p: b, x, z }; }

export class CarRide {
  constructor(a, c, d) { this.a = a; this.c = c; this.kind = 'car'; this.door = d; this.ph = 'peek'; this.t = 0; this.T = 0; this.free = false; this.n = new THREE.Vector3(0, 1, 0); const r = a.r, h = a.w.hour, t = a.c.temper; c.by = this; a.ride = this; this.ending = false; this.want = null; this.hot = h > 10.5 && h < 15.5;
    this.mood = r() < (this.hot ? .55 : .25) + .25 * t.lazy ? 'nap' : r() < .5 ? 'rest' : 'look'; this.stay = (this.mood === 'nap' ? 60 : 30) + r() * (this.mood === 'nap' ? 110 : 80); this.move = r() < .35 ? .3 + r() * .4 : 9; // 途中で場所を変えることもある
    calm(a); this.peek = r() < .6 ? 1.6 + r() * 2.6 : 0; if (this.peek) a.play('物かげをのぞきこむ', this.peek); else this.enter(); }
  // 天井までの高さ。ここに頭や背中が届かないよう、体を低くする（motion.js の duck）
  get roof() { const a = this.a, [u, v] = this.c.L(a.pos.x, a.pos.z), m = a.fa + .16 * a.S; return Math.abs(u) < HALF + m && Math.abs(v) < LONG + m ? this.c.y + UNDER - a.pos.y : 9; }
  // カメラの向き：口の外側の向きと、タイヤに隠れないか
  get face() { const d = this.door, c = this.c; return Math.atan2(d.P[0] - c.x, d.P[1] - c.z); }
  sees(X, Z) { const [u0, v0] = this.c.L(this.a.pos.x, this.a.pos.z), [u1, v1] = this.c.L(X, Z); for (let i = 1; i < 30; i++) { const u = Math.abs(lerp(u0, u1, i / 30)), v = Math.abs(lerp(v0, v1, i / 30)); if (Math.abs(u - .60) < .16 && Math.abs(v - 1.05) < .34) return false; } return true; }
  g(X, Z) { return clamp(ground(X, Z, this.a.pos.y + .3) - this.a.pos.y, -.15, .15); }
  get say() { return this.ph === 'peek' ? '車の下をのぞきこむ' : this.ph === 'in' ? '車の下にもぐりこむ' : this.ph === 'out' ? '車の下から出てくる' : this.ph === 'shift' ? '車の下で場所をかえる' : '車の下で　' + this.a.gest.name; }
  walk(P, v) { const a = this.a; calm(a); a.exact = true; this.to = P[P.length - 1]; this.t = 0; this.tries = 0; a.go4(P.map(p => [...p]), '忍び足', v * a.S); a.pauseAt = 99; }
  there(d = .14) { const a = this.a, late = this.t > 16; if (!late && a.path) return false; a.path = a.resume = null; if (late) { a.pos.x = this.to[0]; a.pos.z = this.to[1]; } else if (Math.hypot(this.to[0] - a.pos.x, this.to[1] - a.pos.z) > d && this.tries++ < 2) { a.go4([[...this.to]], '忍び足', .26 * a.S); return false; } return true; }
  // 休む場所と向き。[左右, 前後] の通り道を返す。タイヤ（四すみ）の間は通らない
  spot() { const r = this.a.r, S = this.a.S, k = r(), m = .24 + .16 * S; if (k < .42) { const s = this.door.side ? (r() < .62 ? -this.door.side : this.door.side) : r() < .5 ? 1 : -1, b = (r() - .5) * .8; return { P: [[-s * .10, b], [s * (HALF - m), b]], b }; } if (k < .72) { const e = this.door.end ? (r() < .6 ? -this.door.end : this.door.end) : r() < .5 ? 1 : -1, a = (r() - .5) * .5; return { P: [[a, e * .35], [a, e * (LONG - m - .04)]], b: e * .35 }; } const a = (r() - .5) * .3, b = (r() - .5) * .8, s = r() < .5 ? 1 : -1; return r() < .5 ? { P: [[a, b - s * .22], [a, b]], b } : { P: [[a - s * .22, b], [a, b]], b }; } // 横の口から外を向く・前後の口から外を向く・奥のほう
  enter() { const a = this.a, c = this.c, d = this.door, q = this.spot(), W = p => c.W(...p); this.ph = 'in'; this.seat = q; const In = d.side ? [d.side * .30, d.b] : [d.a, d.end * 1.0]; const L = [In]; if (d.side) { if (Math.abs(q.P[0][1] - d.b) > .15) L.push([0, d.b]); } else if (Math.abs(q.P[0][0] - d.a) > .15) L.push([d.a, d.end * .4]); this.walk([...L, ...q.P].map(W), .34 + a.r() * .08); }
  leave() { const a = this.a, c = this.c, r = a.r, [u, v] = c.L(a.pos.x, a.pos.z), L = c.doors.filter(d => !blocked(...d.P)), f = L.filter(d => d !== this.door && (d.side ? Math.sign(u) === d.side : Math.sign(v) === d.end)), d = (f.length && r() < .65 ? f : L)[0 | r() * (f.length && r() < .65 ? f.length : L.length)] || L[0] || this.door; this.ph = 'out'; const P = []; if (d.side) { if (Math.abs(v) > .5) P.push([clamp(u, -.28, .28), Math.sign(v) * .45]); if (Math.abs(v - d.b) > .12) P.push([0, d.b]); } else { if (Math.abs(u) > .28) P.push([0, clamp(v, -.45, .45)]); P.push([d.a, d.end * .5]); } this.walk([...P.map(p => c.W(...p)), d.P], r() < .2 ? .62 : .34); }
  end(want) { this.ending = true; if (want) this.want = want; if (this.ph === 'peek') { const a = this.a; this.cancel(); free(a); a.goal = { type: 'look', x: a.pos.x, z: a.pos.z }; a.queue = ['watch']; want ? a.play(want) : a.next(); } }
  next() { const a = this.a; if (this.ph === 'peek') return this.enter(); if (this.ph !== 'rest') return; if (this.ending || this.T > this.stay) return this.leave(); if (this.T / this.stay > this.move) { this.move = 9; const q = this.seat = this.spot(), [u, v] = this.c.L(a.pos.x, a.pos.z), P = []; if (Math.abs(v) > .5) P.push([clamp(u, -.28, .28), Math.sign(v) * .45]); this.ph = 'shift'; return this.walk([...P, [clamp(u, -.2, .2), q.P[0][1]], ...q.P].map(p => this.c.W(...p)), .28); }
    const r = a.r, k = this.T > this.stay * .8 ? 'rest' : r() < .72 ? this.mood : ['rest', 'look'][r() * 2 | 0], L = DO[k].filter(n => n !== a.gest.name && (BYNAME[n].ps || [BYNAME[n].posture]).some(p => LOW.has(p))), n = this.T < .1 && r() < .5 ? '車の下でひと休み' : L[r() * L.length | 0], g = BYNAME[n]; a.play(variant(g, a.gest.posture, r, p => LOW.has(p)), k === 'nap' ? 14 + r() * 20 : undefined); }
  update(dt) {
    const a = this.a, c = this.c; this.t += dt; const [u, v] = c.L(a.pos.x, a.pos.z), m = a.fa + .22 * a.S; this.free = this.ph !== 'peek' && Math.abs(u) < HALF + m && Math.abs(v) < LONG + m; if (this.free) { const y = ground(a.pos.x, a.pos.z); a.pos.y = lerp(a.pos.y, y, 1 - Math.exp(-dt * 16)); normalAt(a.pos.x, a.pos.z, this.n, .25); }
    if (this.ph === 'peek') { if (this.t > this.peek + 3) this.enter(); return; }
    if (this.ph === 'in' || this.ph === 'shift') { if (!this.there()) return; this.ph = 'rest'; if (this.ending) return this.leave(); this.next(); return; }
    if (this.ph === 'rest') { this.T += dt; if (this.ending && a.gt > .8) this.leave(); return; }
    if (this.ph === 'out') { if (!this.there(.3)) return; const w = this.want, r = a.r; this.cancel(); free(a); a.goal = { type: 'look', x: a.pos.x, z: a.pos.z }; a.trip = Math.max(a.trip, 1); a.queue = [['stretch', 'ぶるぶるっと体をふる', 'groom', 'watch'][r() * 4 | 0], ...(r() < .5 ? ['watch'] : [])]; if (r() < .15) a.burst = true; w ? a.play(w) : a.next(); } }
  cancel() { if (this.c.by === this) this.c.by = null; this.free = false; this.a.ride = null; calm(this.a); }
}
