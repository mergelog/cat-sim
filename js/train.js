// 遊園地の北側と、園内を一周するミニ列車：線路・駅・トンネル・芝生の広場。猫は駅で待ち、客車に乗って一周し、反対側のホームへ降りる
import * as THREE from 'three';
import { addBox, addCyl } from './solid.js';
import { PARK } from './terrain.js';
import { clamp, lerp, TAU } from './util.js';
import { BI } from './rig.js';
import { bodyPts, shift } from './contact.js';
import { blocked, direct } from './nav.js';
import { park, quad, beam, drum, ball, plate, poly, calm, free } from './park.js';
const Y = PARK.y, DK = .40, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// ===== 線路：角を丸めた一周の道すじ。進む向きは、南 → 東 → 北 → 西の駅 =====
export const TRACK = (() => {
  const C = [[76.6, 104.4, 4], [110.6, 104.4, 5], [110.6, 76.5, 5], [125.4, 76.5, 5], [125.4, 17.5, 11], [76.6, 17.5, 11]], D = .1, pts = [], n = C.length;
  const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  for (let i = 0; i < n; i++) { const p = C[i], a = dir(C[(i + n - 1) % n], p), b = dir(p, C[(i + 1) % n]), R = p[2], cx = p[0] - a[0] * R + b[0] * R, cz = p[1] - a[1] * R + b[1] * R; for (let k = 0; k <= 40; k++) { const t = k / 40 * Math.PI / 2, s = Math.sin(t), c = Math.cos(t); pts.push([cx - b[0] * R * c + a[0] * R * s, cz - b[1] * R * c + a[1] * R * s]); } }
  const S = [0]; for (let i = 1; i <= pts.length; i++) { const a = pts[i - 1], b = pts[i % pts.length]; S.push(S[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); } const L = S[pts.length], N = Math.round(L / D), d = L / N, X = new Float32Array(N), Z = new Float32Array(N);
  for (let i = 0, j = 0; i < N; i++) { const s = i * d; while (S[j + 1] < s) j++; const t = (s - S[j]) / (S[j + 1] - S[j] || 1), a = pts[j], b = pts[(j + 1) % pts.length]; X[i] = lerp(a[0], b[0], t); Z[i] = lerp(a[1], b[1], t); }
  const pos = s => { const u = (((s % L) + L) % L) / d, i = Math.floor(u) % N, j = (i + 1) % N, t = u - Math.floor(u); return [lerp(X[i], X[j], t), lerp(Z[i], Z[j], t)]; };
  const at = s => { const [x, z] = pos(s), a = pos(s - .1), b = pos(s + .1), l = Math.hypot(b[0] - a[0], b[1] - a[1]); return { x, z, tx: (b[0] - a[0]) / l, tz: (b[1] - a[1]) / l }; };
  // 近くの線路までの距離を、すぐに引ける表
  const G = new Map(), key = (x, z) => Math.floor(x) * 4096 + Math.floor(z); for (let i = 0; i < N; i += 5) for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) { const x = Math.floor(X[i]) + a, z = Math.floor(Z[i]) + b, k = key(x, z), e = Math.hypot(X[i] - x - .5, Z[i] - z - .5), o = G.get(k); if (!o || e < o[1]) G.set(k, [i, e]); }
  const near = (x, z) => { const o = G.get(key(x, z)); if (!o) return null; let b = o[0], m = 1e9; for (let k = -14; k <= 14; k++) { const i = (o[0] + k + N) % N, e = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (e < m) { m = e; b = i; } } const q = at(b * d); return { s: b * d, u: (x - q.x) * -q.tz + (z - q.z) * q.tx, d: Math.sqrt(m) }; };
  return { L, pos, at, near };
})();
const LEN = 1.62, PITCH = 1.46, NC = 4, OFF = i => LEN + .74 + i * PITCH, TAIL = OFF(NC - 1) + .7, ZS = 63, FRONT = ZS + (OFF(0) + OFF(NC - 1)) / 2, XS = 76.6;
// 猫との間合い。車体の箱（原点から見た後ろ端・前端・半幅・高さ）、列車が通る幅の半分、猫が待つ線までの距離、車列の前後のはみ出し
const HULL = [[-.76, .93, .36, 1.06], ...Array.from({ length: NC }, (_, i) => [i === NC - 1 ? -.93 : -.66, .80, .46, .68])] /* 連結のすき間も、通れない所とみなす */, WAY = .52, LINE = .95, NOSE = .14, REAR = TAIL + .25;
const TUN = [97, 104]; // 猫のトンネル（北の辺の、x の範囲）

// 乗っている猫を、客車といっしょに運ぶ。向きも、地面に固定した足としっぽの位置も、いっしょに回す
export const carry = (a, x0, z0, x1, z1, r) => { const c = Math.cos(r), s = Math.sin(r), mv = p => { const x = p.x - x0, z = p.z - z0; p.x = x1 + x * c + z * s; p.z = z1 - x * s + z * c; }; mv(a.pos); for (const l of [a.plant, a.lift]) for (const p of l) mv(p); if (a.s.tw) for (const p of a.s.tw) mv(p); a.yaw += r; a.hd += r; if (a.face != null) a.face += r; a.v.group.position.set(a.pos.x, a.pos.y + a.hop, a.pos.z); };

// 横に寝た筒。ax：'x' か 'z'
const tube = (B, x, y, z, r, l, col, mid, ax = 'z', s = 20, cap = col) => { const P = (a, e, k = 1) => { const u = Math.sin(a) * r * k, v = Math.cos(a) * r * k; return ax === 'z' ? [x + u, y + v, z + e * l / 2] : [x + e * l / 2, y + v, z + u]; }, O = (a) => ax === 'z' ? [Math.sin(a), Math.cos(a), 0] : [0, Math.cos(a), Math.sin(a)]; for (let i = 0; i < s; i++) { const a = i / s * TAU, b = (i + 1) / s * TAU; quad(B, [P(a, -1), P(b, -1), P(b, 1), P(a, 1)], [[a * r, 0], [b * r, 0], [b * r, l], [a * r, l]], col, mid, O((a + b) / 2)); for (const e of [1, -1]) quad(B, [P(0, e, 0), P(a, e), P(b, e)], [[0, 0], [r, 0], [0, r]], cap, mid, ax === 'z' ? [0, 0, e] : [e, 0, 0]); } };
// 猫耳：前を向いた三角の板
const ear = (B, x, y, z, w, h, col, inn, mid) => { const s = Math.sign(x), b = [[x - w / 2, y, z], [x + w / 2, y, z]], t = [x + s * w * .18, y + h, z - .01], k = .05; for (const e of [1, -1]) quad(B, [[...b[0].slice(0, 2), z + e * k / 2], [...b[1].slice(0, 2), z + e * k / 2], [t[0], t[1], z]], [[0, 0], [w, 0], [w / 2, h]], col, mid, [0, .1, e]); quad(B, [[x - w * .24, y + .02, z + k * .62], [x + w * .28, y + .02, z + k * .62], [t[0], y + h * .68, z + k * .3]], [[0, 0], [w, 0], [w / 2, h]], inn, mid, [0, 0, 1]); };

export class Train {
  constructor() {
    this.s0 = TRACK.near(XS, FRONT).s; this.s = this.s0; this.v = 0; this.gone = 0; this.st = 'stop'; this.t = 0; this.hold = 0; this.max = 2.0; this.stuck = 0; this.hot = 0; this.clack = 0; this.len = TAIL; this.lap = 0; this.nearCats = []; this.fans = new Set(); this.eye = new THREE.Vector3();
    this.loco = { x: XS, z: 0, yaw: 0 }; this.cars = Array.from({ length: NC }, (_, i) => ({ i, off: OFF(i), x: XS, z: 0, yaw: 0, rider: null, wait: null, busy: null, plat: { x0: 0, x1: 0, z0: 0, z1: 0, y: Y + DK, type: 'gondola', small: 1, links: [], gnd: [] } })); this.place();
  }
  at(off, w) { const a = TRACK.pos(this.s - off + w), b = TRACK.pos(this.s - off - w); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(a[0] - b[0], a[1] - b[1])]; }
  place() {
    { const [x, z, y] = this.at(LEN / 2, .5); Object.assign(this.loco, { x, z, yaw: y }); }
    for (const c of this.cars) { const [x, z, y] = this.at(c.off, .42), a = c.rider?.a; if (a && a.plat === c.plat) carry(a, c.x, c.z, x, z, wrap(y - c.yaw)); c.x = x; c.z = z; c.yaw = y; const p = c.plat; p.x0 = x - .46; p.x1 = x + .46; p.z0 = z - .46; p.z1 = z + .46; }
  }
  door(c) { return { x0: c.x - .36, x1: c.x + .36, z0: c.z - .42, z1: c.z + .42, y: Y + DK }; }
  // 駅で待つ猫のために、遠くにいる列車を、駅の少し手前まで進める（画面が暗転している間だけ使う）
  call() { this.hold = 45; if (this.st === 'stop') return; const r = TRACK.L - this.gone; if (r > 15) { this.gone += r - 15; this.s += r - 15; this.v = Math.max(this.v, 1.6); this.place(); for (const [a, q] of this.around(this.agents)) { const t = TRACK.at(q.s), e = this.gapTo(q.s); if (q.d < 1.1 && e > -REAR - 1 && e < 4 && !a.plat) { const T = this.haven(a, q); if (T) { a.pos.x = T[0]; a.pos.z = T[1]; a.path = a.resume = null; } } } } }
  get riders() { return this.cars.some(c => c.rider || c.wait); }
  // ===== 猫と列車がぶつからないようにする =====
  // 1) 猫は、渡り終える前に列車が来るなら手前で待つ　2) 線路の上や線路ぎわの猫は、列車が近づくと離れる。列車は手前で止まって待つ
  // 3) それでも体が残っていれば、車体はそこへ進まない（advance）。最後に、食い込んだぶんを外へ逃がす（guard）
  gapTo(s) { let e = (s - this.s) % TRACK.L; if (e < -TRACK.L / 2) e += TRACK.L; if (e > TRACK.L / 2) e -= TRACK.L; return e; }
  // 体の各部を [x, z, 高さ, 半径] で並べる。尾の先まで含める
  pts(a) { const L = [], c = Math.cos(a.yaw), s = Math.sin(a.yaw), y = a.pos.y + a.hop - Y, add = (q, r) => L.push([a.pos.x + q.x * c + q.z * s, a.pos.z - q.x * s + q.z * c, y + q.y, r]); for (const q of bodyPts(a)) add({ x: q[0], y: q[1], z: q[2] }, q[3]); if (a.solved) { for (const k of TIPS) add(a.s.p[BI[k]], .022); } else { const S = a.S; add({ x: 0, y: .2 * S, z: a.fa + .11 * S }, .03); add({ x: 0, y: .2 * S, z: -a.fb - .10 * S }, .03); add({ x: 0, y: .12 * S, z: -a.fb - .22 * S }, .03); } return L; }
  // いまの車体に、どれだけ食い込んでいるか。pad は余白。out があれば、車体の外へ出る向きも返す
  bite(L, pad = 0, out = null) { let m = 0; const V = [this.loco, ...this.cars]; for (let i = 0; i < V.length; i++) { const o = V[i], [z0, z1, hw, h] = HULL[i], C = Math.cos(o.yaw), K = Math.sin(o.yaw); for (const [x, z, y, r] of L) { const dx = x - o.x, dz = z - o.z; if (dx * dx + dz * dz > 2.2 || y - r > h || y + r < .07) continue; const u = dx * C - dz * K, v = dx * K + dz * C, R = r + pad, d = Math.min(hw + R - Math.abs(u), z1 + R - v, v - z0 + R); if (d > m) { m = d; if (out) { const lat = d > hw + R - Math.abs(u) - 1e-6, g = lat ? Math.sign(u) || 1 : d > z1 + R - v - 1e-6 ? 1 : -1; out.d = d; out.i = i; out.x = (lat ? C : K) * g; out.z = (lat ? -K : C) * g; } } } } return m; }
  // 線路の近くにいる猫。乗っている猫と乗り降り中の猫は数えない
  around(agents) { const N = this.nearCats; N.length = 0; for (const a of agents || []) { a.onRail = false; if (a.ride?.kind === 'train' && a.ride.ph !== 'wait' || Math.abs(a.pos.y - Y) > .75) continue; const q = TRACK.near(a.pos.x, a.pos.z); if (!q || q.d > 4.2) continue; a.onRail = q.d < 1.2; if (!a.onRail) a.hurry = false; N.push([a, q]); } return N; }
  // これから歩く道が線路にかかる所を先読みする。[線に着くまでの道のり, 渡り終えるまでの道のり, 線路のどこか, いちばん近づく距離]
  ahead(a, q, far) { let x = a.pos.x, z = a.pos.z, l = 0, l1 = q.d < LINE ? 0 : -1, s = q.s, m = 9; for (const p of a.path) { const L = Math.hypot(p[0] - x, p[1] - z), n = Math.max(1, Math.ceil(L / .2)); for (let i = 1; i <= n; i++) { const X = x + (p[0] - x) * i / n, Z = z + (p[1] - z) * i / n, k = TRACK.near(X, Z), d = k ? k.d : 9; l += L / n; m = Math.min(m, d); if (l1 < 0 && d < LINE) { l1 = l; s = k.s; } else if (l1 >= 0 && d >= LINE) return [l1, l, s, m]; if (l1 < 0 && l > far) return null; } x = p[0]; z = p[1]; } return l1 < 0 ? null : [l1, l + 1.5, s, m]; }
  watch(agents, dt) {
    let gap = 99, who = null; for (const [a, q] of this.around(agents)) {
      const e = this.gapTo(q.s); if (e < -REAR - 2 || e > 26) { this.calm(a); continue; }
      // 体のどこかが、列車の通る幅に入っているか
      let side = 9, g = 99; if (q.d < 1.5) { const t = TRACK.at(q.s); for (const [x, z, y, r] of this.pts(a)) { if (y - r > 1.06) continue; const dx = x - t.x, dz = z - t.z, u = Math.abs(dz * t.tx - dx * t.tz) - r; if (u < side) side = u; if (u < WAY) g = Math.min(g, e + dx * t.tx + dz * t.tz - r - NOSE); } }
      if (side < WAY && g > -.25 && g < 14 && g < gap) { gap = g; who = a; }
      const close = e > -REAR - .3 && e < 3 + this.v * 4; if (side < WAY || q.d < LINE - .05 && !a.path) { if (close) this.leaveRail(a, q, dt); else a.railT = 0; continue; }
      if (!a.path || a.jump || a.plat) { if (close && q.d < 2.6 && !a.path && !a.lookAt && !a.ride && !a.gest.tags.includes('sleep')) this.gaze(a); else if (!close) this.calm(a); continue; }
      // 渡る前の猫：着く頃と渡り終える頃に、列車がそこにいるかを見くらべる
      const P = this.ahead(a, q, 2.4 + a.speed * 1.2); if (!P || P[3] > .72) { this.calm(a); continue; } const f = this.gapTo(P[2]), v = Math.max(a.speed, a.v0 * .8, .3), vt = Math.max(this.v, .25), t0 = P[0] / v, t1 = (P[1] + .3) / v + .4, T0 = (f - 1.0) / Math.max(this.v, this.max), T1 = (f + REAR + .7) / vt;
      if (f < -REAR - .7 || t1 < T0 || t0 > T1) { this.calm(a); continue; } if (P[0] > .28 + a.speed * a.speed / 12) continue; /* 止まりきれる所まで来たら、しっかり止まる */
      a.wait = Math.max(a.wait || 0, .3); a.hard = true; this.gaze(a); this.sitDown(a, T1 - t0); }
    this.stuck = gap < 2.2 && this.v < .1 ? this.stuck + dt : 0; if (this.stuck > 1.2 && who && !(this.rang > 0)) { this.bell = 1; this.rang = 6; } this.rang = (this.rang || 0) - dt;
    return gap; }
  // 通りすぎる列車を目で追う
  gaze(a) { if (!a.lookAt) { a.lookAt = this.eye; this.fans.add(a); } a.fanT = .5; } calm(a) { a.railT = 0; }
  unfan(dt) { for (const a of this.fans) if ((a.fanT -= dt) < 0 || a.lookAt !== this.eye) { if (a.lookAt === this.eye) a.lookAt = null; this.fans.delete(a); } }
  // 長く待つ時は、腰をおろして待つこともある
  sitDown(a, t) { if (a.sitN === this.lap) return; a.sitN = this.lap; if (t < 2.5 || a.duet || a.lit || a.cross || a.ride || a.r() > .45) return; a.resume = { path: a.path, v0: a.v0, mood: a.wk || '歩く', goal: a.goal, steps: a.steps, keep: true }; a.path = null; a.play(['すわる', '姿勢よくすわって見渡す', 'しっぽを立てて挨拶'][a.r() * 3 | 0], Math.min(t, 7) + a.r()); }
  // 線路から離れる。渡っている途中なら、そのまま急いで渡りきる
  leaveRail(a, q, dt) { if (a.jump || a.cross || a.ride && a.ride.kind !== 'train') return; if (a.out > 0 && a.path) { a.out -= dt; return; } a.railT = (a.railT || 0) + dt; if (a.railT < (a.railD ??= .15 + a.r() * .55)) return;
    if (a.path && !a.lit && !a.duet && !a.plat) { const P = this.ahead(a, q, 2), f = this.gapTo(q.s) - NOSE; /* 先頭がまだ来ていなくて、余裕をもって渡りきれる時だけ */ if (P && P[1] < 1.9 && f > .7 && (P[1] + .3) / Math.max(a.speed, 1.2) < (f - .4) / Math.max(this.v, .25)) { if (!a.hurry) { a.hurry = true; a.wait = Math.min(a.wait || 0, .05); if (a.pq) { a.pq = [a.seg('t', 7, 3, 2.5)]; a.pc = null; } else a.v0 = Math.max(a.v0, 1.2 * a.S); } a.railT = 0; a.out = 1.2; return; } }
    if (a.duet) a.endDuet(); if (a.lit) a.endLight(); const T = this.haven(a, q); a.railD = null; a.hurry = false; if (!T) { a.railT = 0; return; } const G = a.goal; if (G) { G.by = null; if (G.src) G.src.by = null; } a.path = a.resume = a.face = a.after = a.steps = a.back = null; a.queue = []; a.reach = null; a.exact = a.replan = false; a._last = null; a.goal = { type: 'look', x: T[0], z: T[1], plat: a.plat, yaw: Math.atan2(TRACK.pos(q.s)[0] - T[0], TRACK.pos(q.s)[1] - T[1]) }; a.go4([T], '歩く', 1.15 * a.S); a.pauseAt = 99; a.out = 4; a.railT = 0; }
  // 逃げ先：いまいる側の、すぐ横。ふさがっていれば、前後へずらすか反対側
  haven(a, q) { const sd = q.u < 0 ? -1 : 1; if (a.plat) { if (a.plat !== this.east && a.plat !== this.west) return null; const p = a.plat, s = a.pos.x > XS ? 1 : -1, x = clamp(XS + s * (1.05 + a.r() * .5), p.x0 + .2, p.x1 - .2), z = clamp(a.pos.z + (a.r() - .5) * .5, p.z0 + .3, p.z1 - .3); return [x, z]; }
    for (const k of [sd, -sd]) for (const ds of [0, .8, -.8, 1.8, -1.8, 3.2, 5, 7.5]) for (const u of [1.35 + a.r() * .35, 1.1]) { const t = TRACK.at(q.s + ds), x = t.x - t.tz * u * k, z = t.z + t.tx * u * k; if (!blocked(x, z) && (TRACK.near(x, z)?.d ?? 9) > 1.02 && direct(a.pos.x, a.pos.z, x, z)) return [x, z]; } return null; }
  // 線路をまたぐ跳び移りは、列車を突き抜けるので通れなくする（足場のつながりを調べた直後に呼ぶ）
  cut(S) { const over = (a, b, y) => { if (y > Y + 1.7) return false; for (let i = 0; i <= 12; i++) { const k = TRACK.near(lerp(a[0], b[0], i / 12), lerp(a[1], b[1], i / 12)); if (k && k.d < .62) return true; } return false; }; for (const p of S) { p.links = p.links.filter(l => !over(l.a, l.b, Math.min(l.ya, l.yb))); p.gnd = p.gnd.filter(l => !over(l.g, l.b, l.gy)); } }
  // m だけ進む。猫の体に近づきすぎる車体があれば、その手前で止まる
  advance(m) { const N = this.nearCats.filter(([a, q]) => q.d < 1.7).map(([a]) => this.pts(a)), b = N.map(L => this.bite(L, .03)); this.s += m; this.gone += m; this.place(); if (N.some((L, i) => { const c = this.bite(L, .03); return c > 0 && c > b[i] + 1e-4; })) { this.s -= m; this.gone -= m; this.place(); this.v = 0; return 0; } return m; }
  // 猫が動いたあとの仕上げ：車体に触れた体を、外へずらす
  guard() { for (const [a] of this.nearCats) { if (a.ride?.kind === 'train' && a.ride.ph !== 'wait') continue; const o = {}; for (let k = 0; k < 8; k++) { if (this.bite(this.pts(a), .004, o) <= 0) break; const d = Math.min(o.d + .002, .25); if (k > 2) { const V = o.i ? this.cars[o.i - 1] : this.loco, C = Math.cos(V.yaw), K = Math.sin(V.yaw), g = (a.pos.x - V.x) * C - (a.pos.z - V.z) * K < 0 ? -1 : 1; o.x = C * g; o.z = -K * g; } /* 行き場がなければ、横へ出す */ shift(a, o.x * d, o.z * d, o.x * d, o.z * d); a.v.group.position.x = a.pos.x; a.v.group.position.z = a.pos.z; } } }
  update(dt, t, on, agents) {
    const C = this.cars; this.agents = agents; this.bell = 0; this.eye.set(C[0].x, Y + .45, C[0].z); this.unfan(dt); this.hold = Math.max(0, this.hold - dt);
    if (this.st === 'stop') { this.v = 0; this.t += dt; let go = this.t > 7;
      for (const c of C) { const r = c.rider; if (r) { if (r.ph === 'on' && r.done) { r.off(c); go = false; } else if (r.ph !== 'on' || !r.set) go = false; } else if (c.wait?.ready) { c.wait.stop(c); this.hold = 0; go = false; } }
      this.around(agents); if (go && !(this.hold > 0)) { this.lap++; this.st = 'run'; this.gone = 0; this.bell = 2; } }
    else { const rem = TRACK.L - this.gone, gap = this.watch(agents, dt) - .75; let w = Math.min(this.max, Math.sqrt(2 * .32 * Math.max(0, rem)) + .03), hard = false; if (gap < 8) { const q = gap < .05 ? 0 : Math.sqrt(2 * .9 * gap); if (q < w) { w = q; hard = true; } }
      this.v = w > this.v ? Math.min(w, this.v + .30 * dt) : Math.max(w, this.v - (hard ? 2.6 : .8) * dt); const m = this.advance(Math.min(this.v * dt, rem)); this.clack += m;
      if (rem - m < .004) { this.s = this.s0; this.gone = 0; this.v = 0; this.st = 'stop'; this.t = 0; this.bell = 1; for (const c of C) if (c.rider?.ph === 'on') c.rider.done = true; this.place(); } }
    if (!this.m) return; const l = this.loco, p = C[1]; this.vis = on(p.x, Y + .6, p.z, 6); this.ms.forEach((m, i) => { const c = i ? C[i - 1] : l; if (this.vis || m.visible !== this.vis) { m.position.set(c.x, Y, c.z); m.rotation.y = c.yaw; } m.visible = this.vis || !this.hid; });
  }
  init(scene, Builder, M, mat) {
    const red = 0xb8463a, cream = 0xe8dcc4, dark = 0x2e3336, brass = 0xc79a45, wood = 0x9a7750, ms = this.ms = []; this.m = true; this.hid = false;
    const wheels = (B, zs, r = .13) => { for (const z of zs) for (const s of [1, -1]) { tube(B, s * .27, r + .035, z, r, .05, dark, M.metal, 'x', 16, 0x6d7376); tube(B, s * .30, r + .035, z, r * .35, .03, brass, M.metal, 'x', 10); } };
    { const B = new Builder(); B.at(0, 0, 0); B.soft = true; // 機関車：顔は猫
      B.box(0, .17, 0, .60, .10, 1.50, dark, M.metal); wheels(B, [-.5, -.05, .42], .14); tube(B, 0, .58, .22, .30, .96, red, M.lacquer, 'z', 28); for (const z of [-.15, .2, .52]) tube(B, 0, .58, z, .307, .035, brass, M.metal, 'z', 28);
      tube(B, 0, .60, .74, .35, .10, cream, M.lacquer, 'z', 32); for (const s of [1, -1]) { ear(B, s * .21, .86, .74, .22, .24, cream, 0xdb9d92, M.lacquer); const e = [s * .14, .67, .795]; tube(B, e[0], e[1], .79, .068, .03, brass, M.metal, 'z', 18); ball(B, e[0], e[1], .785, .058, 0xffd98a, M.lamp, 12); B.box(e[0], e[1] - .045, .842, .018, .09, .01, 0x1c1815, M.lacquer); for (const k of [-1, 0, 1]) beam(B, [s * .13, .545 + k * .012, .80], [s * .44, .55 + k * .05, .82], .009, 0x3a2b1f, M.lacquer); beam(B, [0, .525, .80], [s * .075, .49, .80], .014, 0x3a2b1f, M.lacquer); }
      plate(B, poly([[-.04, .58], [.04, .58], [0, .535], [-.04, .58]]), .79, .025, 0xc98a86, M.lacquer); for (const x of [-.1, 0, .1]) B.box(x * .9, .875, .74, .035, .07, .10, 0xb9793f, M.lacquer);
      B.cyl(0, .84, .42, .075, .065, .18, dark, M.metal, 16); B.cyl(0, 1.0, .42, .075, .12, .09, dark, M.metal, 16); ball(B, 0, .90, .08, .085, brass, M.metal, 12);
      B.box(0, .27, -.48, .66, .36, .50, red, M.lacquer); B.box(0, .63, -.48, .69, .03, .53, cream, M.lacquer); for (const s of [1, -1]) for (const z of [-.25, -.71]) B.box(s * .30, .66, z, .045, .42, .045, red, M.lacquer); B.box(0, 1.08, -.48, .80, .05, .66, cream, M.lacquer); B.box(0, 1.13, -.48, .60, .035, .50, red, M.lacquer);
      B.box(0, .12, .80, .58, .09, .06, red, M.lacquer); for (const s of [-.2, -.1, 0, .1, .2]) beam(B, [s, .19, .82], [s * 1.2, .05, .92], .025, brass, M.metal); ms.push(B.mesh(mat)); }
    const cols = [0xd3a03c, 0x5b8a68, 0x3f79ad, 0xc27a86];
    for (const c of this.cars) { const B = new Builder(), k = cols[c.i % 4]; B.at(0, 0, 0); B.soft = true; // 客車：左右が乗り口
      B.box(0, .20, 0, .56, .10, 1.20, dark, M.metal); wheels(B, [-.38, .38]); B.box(0, .30, 0, .84, .075, 1.26, k, M.lacquer); B.box(0, .375, 0, .78, .025, 1.18, 0xc8b593, M.cloth);
      for (const s of [1, -1]) { B.box(0, .375, s * .615, .84, .27, .035, k, M.lacquer); B.box(0, .645, s * .615, .88, .03, .06, cream, M.lacquer); for (const q of [1, -1]) { B.box(s * .405, .375, q * .52, .03, .22, .20, k, M.lacquer); B.box(s * .405, .595, q * .52, .05, .03, .22, cream, M.lacquer); ball(B, s * .425, .34, q * .50, .03, brass, M.metal, 8); } for (const q of [-.026, .026]) ball(B, s * .425, .335, q * 3, .012, cream, M.lacquer, 6); ball(B, s * .424, .332, 0, .032, cream, M.lacquer, 8); }
      beam(B, [0, .25, .60], [0, .25, .78], .05, dark, M.metal);
      if (c.i === NC - 1) for (let i = 0; i < 12; i++) { const q = t => [Math.sin(t * 2.6) * .10, .42 + t * .62, -.66 - Math.sin(t * 2.4) * .16]; beam(B, q(i / 12), q((i + 1.2) / 12), .085 - i * .002, i > 9 ? cream : i % 3 === 2 ? 0x8a5630 : 0xb9793f, M.cloth); }
      ms.push(B.mesh(mat)); }
    for (const m of ms) { m.geometry.computeBoundingSphere(); scene.add(m); }
  }
}
const TIPS = ['t2', 't4', 't6', 't8'];
const meet = (p, q) => ({ x0: Math.min(p.x0, q.x0), x1: Math.max(p.x1, q.x1), z0: Math.max(p.z0, q.z0), z1: Math.min(p.z1, q.z1), y: q.y, type: 'deck', small: 1, links: [], gnd: [] });

// 列車に乗る：ホームで待つ → 止まった客車へ歩いて乗りこむ → 一周 → 反対側のホームへ降りる
export class TrainRide {
  constructor(a, T, i) { this.a = a; this.T = T; this.kind = 'train'; this.door = i; this.ph = 'wait'; this.t = 0; this.n = 0; this.ready = true; this.done = this.set = false; a.ride = this; T.cars[i].wait = this; calm(a); this.next(); }
  get heading() { return this.ph === 'on' ? this.c.yaw : null; }
  get say() { const p = this.ph, T = this.T; if (p === 'wait') return '駅でミニ列車を待つ'; if (p === 'in') return 'ミニ列車に乗りこむ'; if (p === 'leave') return 'ミニ列車からおりる'; const c = this.c, m = T.st === 'stop' ? 'ミニ列車の出発を待つ' : c.z < 19 && c.x > TUN[0] && c.x < TUN[1] ? '猫のトンネルをくぐる' : T.stuck > .5 ? '線路の猫が通りすぎるのを待つ' : T.L0 - T.gone < 14 ? 'もうすぐ駅に着く' : 'ミニ列車で園内をひと回り', g = this.a.gest; return m + (g.tags[0] === 'ride' || g.dur > 1e8 ? '' : '　' + g.name); }
  next() { const a = this.a, L = this.ph === 'wait' ? ['watch', 'watch', 'rest', 'groom'] : ['watch', 'watch', 'high', 'rest', 'groom', 'curious']; if (this.ph === 'on' && this.n++ % 3 === 0) return a.play('列車の風にあたる'); a.play(a.choose(L[a.r() * L.length | 0]) || 'すわる'); }
  walk(p, x, z) { const a = this.a; calm(a); a.plat = p; this.to = [x, z]; this.t = 0; this.tries = 0; a.go4([[x, z]], '歩く', .36 * a.S); a.pauseAt = 99; }
  stop(c) { this.ph = 'in'; this.c = c; c.rider = this; c.wait = null; this.ready = false; this.walk(meet(this.T.east, this.T.door(c)), c.x, c.z); }
  off(c) { this.ph = 'leave'; this.walk(meet(this.T.west, this.T.door(c)), (this.T.west.x0 + this.T.west.x1) / 2, c.z); }
  update(dt) {
    const a = this.a, c = this.c; this.t += dt;
    if (this.ph === 'in' || this.ph === 'leave') { const d = Math.hypot(this.to[0] - a.pos.x, this.to[1] - a.pos.z), late = this.t > 16; if (!late && (a.path || a.resume)) return; if (!late && d > .16 && this.tries++ < 3) { a.go4([this.to], '歩く', .36 * a.S); return; } a.path = a.resume = null; if (late) { a.pos.x = this.to[0]; a.pos.z = this.to[1]; }
      if (this.ph === 'in') { this.ph = 'on'; this.t = 0; a.plat = c.plat; free(a); a.face = c.yaw + (a.r() < .75 ? 0 : Math.PI); a.after = () => { this.set = true; this.next(); }; }
      else { c.rider = null; a.plat = this.T.west; a.ride = null; a.goal = { type: 'look', x: a.pos.x, z: a.pos.z, plat: this.T.west }; a.trip = Math.max(a.trip, 1); a.queue = ['stretch', 'watch']; a.next(); } return; }
    if (this.ph === 'on') { if (!this.set && this.t > 8) { a.face = a.after = null; this.set = true; this.next(); } else if (this.set && !a.path && a.face == null && a.gest.dur > 1e8) this.next(); } }
  cancel() { const c = this.T.cars[this.door]; if (c.wait === this) c.wait = null; if (c.rider === this) c.rider = null; this.a.ride = null; calm(this.a); }
}

// ===== 北側を建てる =====
export function buildNorth({ scene, Builder, M, bld, det, flat, at, pp, plat, dish, lamps, greens }) {
  const T = park.train = new Train(), wood = 0x9a7750, dark = 0x5a4632, red = 0xb8463a, cream = 0xe8dcc4, da = (x, z, ry = 0) => det(x, z).at(x, Y, z, ry); T.L0 = TRACK.L;
  park.more.push({ init: mat => T.init(scene, Builder, M, mat), update: (...a) => T.update(...a) });

  // --- 線路：砂利・枕木・レール。猫が歩いて渡れる低さにする ---
  { const n = Math.round(TRACK.L / .4), e = TRACK.L / n, off = (q, u, y) => [q.x - q.tz * u, Y + y, q.z + q.tx * u]; let a = TRACK.at(0); for (let i = 0; i < n; i++) { const b = TRACK.at((i + 1) * e), m = TRACK.at((i + .5) * e), B = flat(m.x, m.z); B.at(0, 0, 0); B.soft = true; const v = i * e, st = (u0, y0, u1, y1, c, k, o) => quad(B, [off(a, u0, y0), off(a, u1, y1), off(b, u1, y1), off(b, u0, y0)], [[u0, v], [u1, v], [u1, v + e], [u0, v + e]], c, k, o);
      st(-.52, .035, .52, .035, 0x8f8a80, M.stone, [0, 1, 0]); for (const s of [1, -1]) { st(s * .52, .035, s * .72, -.03, 0x8f8a80, M.stone, [0, 1, 0]); st(s * .285, .075, s * .33, .075, 0xa9aeb0, M.metal, [0, 1, 0]); for (const [u, o] of [[.285, -1], [.33, 1]]) st(s * u, .03, s * u, .075, 0x6b5f55, M.metal, [-m.tz * s * o, 0, m.tx * s * o]); }
      const p = [off(m, -.44, .05), off(m, .44, .05)]; beam(B, p[0], p[1], .05, dark, M.wood, .13); if (i % 2 === 0) addBox(m.x, m.z, .52, e + .05, Math.atan2(m.tx, m.tz), Y - .1, Y + .035, { walk: true }); a = b; } }

  // --- 駅：東が乗り場、西が降り場 ---
  { const B = at(XS, ZS), L = 7.0, box = (x0, x1) => { B.box((x0 + x1) / 2, -.2, 0, x1 - x0, DK + .16, L, 0xa39d90, M.stone); B.soft = true; B.box((x0 + x1) / 2, DK - .04, 0, x1 - x0 + .03, .04, L + .03, 0xa88458, M.wood); B.soft = false; return plat(XS + x0, ZS - L / 2, XS + x1, ZS + L / 2, Y + DK, 'deck'); };
    T.east = box(.47, 2.62); T.west = box(-2.0, -.47); /* ホームの線路側の縁は、乗り降りの時だけ歩く */ T.east.keep = { ...T.east, x0: T.east.x0 + .30 }; T.west.keep = { ...T.west, x1: T.west.x1 - .30 }; addBox(XS, (FRONT + ZS - 3.7) / 2, .45, (FRONT - ZS + 4.0) / 2, 0, Y - .2, Y + .30); /* ホームの間の線路には、猫が入らない */ B.soft = true; for (const s of [1, -1]) B.box(s * .53, DK, 0, .07, .004, L, 0xe8d27a, M.plain); B.soft = false;
    for (const z of [-2.9, 0, 2.9]) B.cyl(2.38, DK, z, .055, .055, 1.72, red, M.lacquer, 12); B.soft = true; beam(B, [2.38, DK + 1.70, -3.2], [2.38, DK + 1.70, 3.2], .08, red, M.lacquer); for (const z of [-2.9, 0, 2.9]) { beam(B, [2.38, DK + 1.35, z], [1.3, DK + 1.86, z], .05, red, M.lacquer); beam(B, [2.38, DK + 1.35, z], [2.9, DK + 1.68, z], .05, red, M.lacquer); }
    for (const [x0, y0, x1, y1] of [[2.38, 1.78, .55, 2.02], [2.38, 1.78, 3.05, 1.90]]) for (let i = 0; i < 14; i++) { const z0 = (i / 14 - .5) * 7, z1 = ((i + 1) / 14 - .5) * 7, P = [[x0, DK + y0, z0], [x1, DK + y1, z0], [x1, DK + y1, z1], [x0, DK + y0, z1]], uv = [[0, 0], [1, 0], [1, .5], [0, .5]]; quad(B, P, uv, i % 2 ? cream : red, M.cloth, [0, 1, 0]); quad(B, P.map(p => [p[0], p[1] - .03, p[2]]), uv, 0xb9a888, M.cloth, [0, -1, 0]); }
    B.soft = false; B.box(2.2, DK, 1.45, .42, .26, 1.5, wood, M.wood); const bench = plat(XS + 1.99, ZS + .7, XS + 2.41, ZS + 2.2, Y + DK + .26, 'bench'); B.box(2.86, -.05, -1.2, .46, .25, .8, wood, M.wood); plat(XS + 2.64, ZS - 1.58, XS + 3.08, ZS - .82, Y + .20, 'crate', { small: 1 });
    for (const z of [-2.2, 2.2]) { const D = da(XS + 2.1, ZS + z); D.soft = true; beam(D, [0, DK + 1.78, 0], [0, DK + 1.58, 0], .014, 0x23272a, 0); ball(D, 0, DK + 1.52, 0, .08, 0xffd79a, M.lamp, 10); lamps.push([XS + 1.9, Y + 1.8, ZS + z, .8]); }
    // 駅名の看板
    const c = document.createElement('canvas'); c.width = 768; c.height = 192; const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c), draw = () => { g.fillStyle = '#efe5cd'; g.fillRect(0, 0, 768, 192); g.fillStyle = '#b8463a'; g.fillRect(0, 150, 768, 20); g.fillStyle = '#5b2a1c'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 104px "Zen Old Mincho","Hiragino Mincho ProN","Yu Mincho",serif'; g.fillText('ねこのえき', 384, 78); tex.needsUpdate = true; }; draw(); document.fonts?.load('700 104px "Zen Old Mincho"', 'ねこのえき').then(draw, () => { }); tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 4;
    const sm = park.stdMat({ map: tex, roughness: .7 }, { key: 'sign', end: 'outgoingLight+=diffuseColor.rgb*uNight*.35;' }); for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.76, .44), sm); m.position.set(XS + 2.38 + s * .035, Y + DK + 1.30, ZS - 1.45); m.rotation.y = s * Math.PI / 2; m.receiveShadow = true; scene.add(m); } B.soft = true; B.box(2.38, DK + 1.06, -1.45, .05, .48, 1.82, dark, M.wood); B.soft = false;
    T.cars.forEach(k => { const p = pp('train', XS + 1.42, k.z, { plat: T.east, yaw: -Math.PI / 2, door: k.i }); if (k.i === 1) park.pois.train = p; }); park.at.train = [XS + 4.2, ZS - .4]; pp('look', XS + 2.2, ZS + 1.45, { plat: bench, yaw: -1.57 }); }

  // --- 猫のトンネル：大きな猫が口をあけて寝そべる ---
  { const cx = (TUN[0] + TUN[1]) / 2, z = 17.5, L = TUN[1] - TUN[0], B = at(cx, z), R = 1.08, H = .62, or = 0xb9793f, n = 16, arc = (r, a) => [-Math.cos(a) * r, H + Math.sin(a) * r * 1.02]; for (const s of [1, -1]) addBox(cx, z + s * 1.20, L / 2, .14, 0, Y - .2, Y + 1.25); B.soft = true;
    for (let k = 0; k < 7; k++) { const x0 = (k / 7 - .5) * (L - .19), x1 = ((k + 1) / 7 - .5) * (L - .19), c = k % 2 ? 0x94602f : or; const pr = [[-1, 0], ...Array.from({ length: n + 1 }, (_, i) => [0, i / n * Math.PI]), [1, 0]]; const pt = (r, i) => i === 0 ? [-r, -.1] : i === n + 2 ? [r, -.1] : arc(r, pr[i][1]); for (let i = 0; i < n + 2; i++) { const a = pt(R + .24, i), b = pt(R + .24, i + 1), e = pt(R, i), f = pt(R, i + 1), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - H]; quad(B, [[x0, a[1], a[0]], [x1, a[1], a[0]], [x1, b[1], b[0]], [x0, b[1], b[0]]], [[x0, i * .2], [x1, i * .2], [x1, i * .2 + .2], [x0, i * .2 + .2]], c, M.plaster, [0, m[1] + .01, m[0]]); quad(B, [[x0, e[1], e[0]], [x1, e[1], e[0]], [x1, f[1], f[0]], [x0, f[1], f[0]]], [[x0, i * .2], [x1, i * .2], [x1, i * .2 + .2], [x0, i * .2 + .2]], 0x6b4a3a, M.plaster, [0, -m[1] - .01, -m[0]]); } }
    // 両端：顔（東。列車はこちらから入る）と、おしり（西）
    for (const s of [1, -1]) { const F = at(cx + s * L / 2, z, s * Math.PI / 2); F.soft = true; const W = R + .62, sh = new THREE.Shape(); sh.moveTo(-W, -.1); sh.lineTo(-W, 1.25); sh.quadraticCurveTo(-W, 2.75, 0, 2.75); sh.quadraticCurveTo(W, 2.75, W, 1.25); sh.lineTo(W, -.1); sh.lineTo(R, -.1); sh.lineTo(R, H); for (let i = 1; i <= n; i++) { const p = arc(R, Math.PI - i / n * Math.PI); sh.lineTo(...p); } sh.lineTo(-R, -.1); sh.lineTo(-W, -.1); plate(F, sh, -.1, .2, s > 0 ? cream : or, M.plaster);
      addBox(cx + s * L / 2, z + (R + W) / 2, .12, (W - R) / 2, 0, Y - .1, Y + 2.2); addBox(cx + s * L / 2, z - (R + W) / 2, .12, (W - R) / 2, 0, Y - .1, Y + 2.2);
      if (s > 0) { for (const k of [1, -1]) { ear(F, k * 1.08, 2.28, .0, .95, 1.05, or, 0xdb9d92, M.plaster); plate(F, oval(k * .72, 2.10, .22, .19), .09, .05, 0xe0a83a, M.lamp); plate(F, oval(k * .72, 2.10, .05, .17), .13, .03, 0x1c1815, M.lacquer); for (const j of [-1, 0, 1]) beam(F, [k * 1.22, 1.45 + j * .07, .12], [k * 2.15, 1.5 + j * .24, .22], .03, 0x3a2b1f, M.lacquer); plate(F, poly([[k * .42, 1.63], [k * .62, 1.52], [k * .48, 1.28], [k * .42, 1.63]]), .09, .05, 0xf6f2e6, M.lacquer); } plate(F, poly([[-.17, 1.94], [0, 2.0, .17, 1.94], [.1, 1.80, 0, 1.76], [-.1, 1.80, -.17, 1.94]]), .09, .07, 0xc98a86, M.lacquer); for (const x of [-.32, 0, .32]) plate(F, poly([[x - .07, 2.70 - Math.abs(x) * .2], [x + .07, 2.70 - Math.abs(x) * .2], [x * .9, 2.32], [x - .07, 2.70 - Math.abs(x) * .2]]), .09, .03, or, M.plaster); }
      else for (let i = 0; i < 16; i++) { const q = t => [.9 + Math.sin(t * 3) * .7, 1.9 + t * 2.0, .1 + Math.sin(t * 2.2) * .35]; beam(F, q(i / 16), q((i + 1.15) / 16), .30 - i * .006, i > 13 ? cream : i % 3 === 2 ? 0x8a5630 : or, M.plaster); } lamps.push([cx + s * (L / 2 + .6), Y + 2.3, z + 1.4, .6]); } }

  // --- 芝生の広場：巨大な毛糸玉と花壇 ---
  { const cx = 101, cz = 46, B = at(cx, cz), D = da(cx, cz), n = 48; for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, q = (t, r, y) => [Math.sin(t) * r, y, Math.cos(t) * r]; quad(flat(cx, cz).at(cx, Y, cz), [q(a, 2.5, .03), q(b, 2.5, .03), q(b, 5, .03), q(a, 5, .03)], [q(a, 2.5), q(b, 2.5), q(b, 5), q(a, 5)].map(p => [p[0], p[2]]), 0xb39a80, M.stone, [0, 1, 0]); } addCyl(cx, cz, 5, Y - .2, Y + .03, { walk: true });
    B.cyl(0, -.2, 0, 2.5, 2.45, .5, 0xa39d90, M.stone, 40); B.soft = true; drum(B, 0, .30, 0, 2.25, 2.25, .02, 0x4a3626, M.rope, 40); ball(B, 0, 1.38, 0, 1.15, red, M.rope, 26);
    for (let k = 0; k < 7; k++) { const u = new THREE.Vector3(Math.sin(k * 2.4), Math.cos(k * 1.3) * .9, Math.cos(k * 2.4)).normalize(), v = new THREE.Vector3(0, 1, .3).cross(u).normalize(), w = u.clone().cross(v), q = a => [v.x * Math.cos(a) * 1.16 + w.x * Math.sin(a) * 1.16, 1.38 + v.y * Math.cos(a) * 1.16 + w.y * Math.sin(a) * 1.16, v.z * Math.cos(a) * 1.16 + w.z * Math.sin(a) * 1.16]; for (let i = 0; i < 26; i++) beam(D, q(i / 26 * TAU), q((i + 1) / 26 * TAU), .055, k % 2 ? 0xd06a55 : 0x9c3a30, M.rope); }
    for (const s of [1, -1]) { beam(B, [s * .2, 2.3, .1], [s * 1.5, 3.1, .5], .07, 0xd9c49a, M.wood); ball(B, s * 1.5, 3.1, .5, .12, 0xd3a03c, M.lacquer, 10); } // 編み棒
    const fl = [0xe7c94f, 0xe58fa0, 0xf2efe4, 0xb07ac0, 0xe2725b]; for (let i = 0; i < 110; i++) { const a = i * 2.39996, r = 1.35 + .85 * ((i * 37 % 100) / 100), x = Math.sin(a) * r, z = Math.cos(a) * r, h = .42 + (i * 13 % 7) * .02; ball(D, x, h - .05, z, .075, 0x5f8a45, M.cloth, 6); ball(D, x, h + .03, z, .045, fl[i % 5], M.cloth, 6); }
    solidRing(cx, cz); pp('social', cx, cz + 3.8); pp('sun', cx - 3.6, cz - 1); pp('sun', cx + 3.5, cz + 1.4); }

  // --- 芝生、木かげ、ベンチ、街灯 ---
  for (const [x, z, r] of [[92.6, 66, .2], [88.2, 53.5, 2.2], [109, 52.6, -.5], [97.6, 30, 1.57], [119.2, 52.6, .2]]) { const c = Math.round(r / 1.5708) * 1.5708, w = Math.abs(Math.sin(c)) > .5, B = at(x, z, c); B.box(0, .30, 0, 1.3, .06, .42, wood, M.wood); for (const s of [1, -1]) B.box(s * .52, -.1, 0, .08, .40, .38, 0x4a5256, M.metal); B.soft = true; B.box(0, .52, -.20, 1.3, .22, .04, wood, M.wood); for (const s of [1, -1]) B.box(s * .52, .30, -.20, .06, .44, .04, 0x4a5256, M.metal); B.soft = false; const hx = w ? .2 : .64, hz = w ? .64 : .2, p = plat(x - hx, z - hz, x + hx, z + hz, Y + .36, 'bench'); pp('sun', x, z, { plat: p, yaw: c }); }
  for (const [x, z] of [[90.2, 79], [93.2, 69.5], [99.6, 55], [85.4, 57.2], [103.4, 36.5], [98.2, 24.5], [113.6, 46.4], [122.3, 58.5], [80.6, 68.4]]) { const B = at(x, z); B.cyl(0, -.3, 0, .05, .04, 2.9, 0x4a5256, M.metal, 10); B.soft = true; B.cyl(0, 2.55, 0, .10, .16, .24, 0xffd79a, M.lamp, 10); for (const s of [1, -1]) ear(B, s * .09, 2.80, 0, .11, .11, 0x4a5256, 0x4a5256, M.metal); drum(B, 0, 2.79, 0, .18, .10, .06, 0x4a5256, M.metal, 10); lamps.push([x, Y + 2.4, z, .9]); }
  for (const [x, z, k, s] of [[83.5, 51, 0, .74], [82, 41.5, 1, .82], [90.6, 33.4, 2, .70], [81.8, 27.5, 0, .68], [91, 25.4, 1, .74], [93.6, 38.6, 0, .62], [110.5, 25.2, 2, .78], [118.6, 26, 0, .72], [120.6, 37.5, 1, .80], [106.6, 35.6, 2, .64], [119.4, 66.6, 0, .74], [107.6, 69.4, 1, .70], [104.5, 66.6, 2, .68], [86.8, 72, 1, .66], [99.8, 72.4, 0, .60], [108, 59.6, 5, .62], [90.4, 46.4, 6, .58]]) greens.push([x, z, k, s, .245]);
  for (let i = 0; i < 34; i++) { const e = i < 7 ? [80.2, 31 + i * 1.3] : i < 14 ? [121.9, 27.5 + (i - 7) * 1.3] : i < 20 ? [106 + (i - 14) * 1.3, 21.2] : i < 27 ? [113.5 + (i - 20) * 1.3, 72.6] : [86.5 + (i - 27) * 1.25, 21.2]; greens.push([...e, 7 + i % 2, .62 + (i * 37 % 10) * .03, 0]); }
  for (const [t, x, z] of [['play', 89, 59], ['play', 109.5, 44], ['play', 109.5, 64.2], ['sun', 86.5, 44.5], ['sun', 97.5, 62.5], ['sun', 105.4, 31.6], ['sun', 117.5, 42.6], ['grass', 85.6, 30.6], ['grass', 105.6, 71], ['bed', 84.8, 52.4], ['bed', 119, 38.9], ['bed', 106.2, 68.2], ['sniff', 92.5, 30.6], ['sniff', 122.8, 65], ['sniff', 83, 74.2], ['social', 97.4, 36], ['hunt', 104, 58.6], ['look', 79.4, 36.8]]) pp(t, x, z);
  dish('food', 95.4, 53.4, 0, 0xd3a03c, false, { park: 1 }); dish('water', 96.0, 53.9, 0, 0x3f6f9c, true, { park: 1 });
  return { scene, Builder, M, bld, det, flat, at, pp, plat, dish, lamps, greens };
}
const oval = (x, y, a, b) => { const p = new THREE.Shape(); p.absellipse(x, y, a, b, 0, TAU, false, 0); return p; };
const solidRing = (x, z) => addCyl(x, z, 1.15, Y, Y + 2.5); // 毛糸玉
