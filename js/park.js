// 猫の遊園地：巨大キャットタワー・巨大猫ハウス・本当に滑れるすべり台・本当に乗れる観覧車
import * as THREE from 'three';
import { addBox, addCyl } from './solid.js';
import { PARK, height } from './terrain.js';
import { clamp, lerp, smooth, srgb, TAU } from './util.js';
const Y = PARK.y, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const park = { wheel: null, train: null, pois: {}, at: {}, sliding: [], more: [], lite: false, q: { far: Infinity, shadow: true, bulb: 1 } }; // pois：遊具ごとの目的地。sliding：いま滑っている猫。q：画質ごとの、飾りの見える距離・影・電球の数
export const RIDES = { ferris: '観覧車', train: 'ミニ列車', slide: 'すべり台', tower: 'キャットタワー', house: '猫ハウス', merry: 'メリーゴーラウンド', walk: '空中回廊', pond: '魚の池', kotatsu: 'こたつ小屋' };

// ===== すべり台の道すじ：まっすぐ → 右へ半周 → まっすぐ =====
export const SLIDE = (() => {
  const X0 = 102.06, Z0 = 93, A = 3.6, R = 2.7, B = Math.PI * R, C = 3.2, L = A + B + C, top = 4.42, end = .34, D = .05, n = Math.round(L / D);
  const w = s => smooth(-.1, .9, s) * (1 - smooth(L - 4.4, L - 1.9, s)) * (1 - .62 * Math.exp(-(((s - 4.4) / .8) ** 2))), H = [0]; for (let i = 1; i <= n; i++) H.push(H[i - 1] + w((i - .5) * D) * D); const k = (top - end) / H[n];
  const h = s => { if (s <= 0) return Y + top; if (s >= L) return Y + end; const u = s / D, i = Math.min(n - 1, u | 0); return Y + top - k * lerp(H[i], H[i + 1], u - i); };
  const at = s => { if (s < A) return { x: X0 + s, z: Z0, tx: 1, tz: 0, k: 0 }; if (s < A + B) { const a = (s - A) / R; return { x: X0 + A + Math.sin(a) * R, z: Z0 + R - Math.cos(a) * R, tx: Math.cos(a), tz: Math.sin(a), k: 1 / R }; } return { x: X0 + A - (s - A - B), z: Z0 + 2 * R, tx: -1, tz: 0, k: 0 }; };
  return { L, h, at, turn: s => smooth(A - .8, A + .6, s) * (1 - smooth(A + B - .4, A + B + 1, s)), dh: s => (h(s + .06) - h(s - .06)) / .12 };
})();

// ===== 形づくりの道具 =====
const V3 = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
// 表の向き out が決まった面
export const quad = (B, p, uv, col, mid, out) => { if (dot(cross(sub(p[1], p[0]), sub(p[p.length - 1], p[0])), out) < 0) { p = p.slice().reverse(); uv = uv.slice().reverse(); } B.face(p, uv, srgb(col), mid); };
// 二点を結ぶ角材
export const beam = (B, a, b, w, col, mid, d = w) => { const t = unit(sub(b, a)), L = Math.hypot(...sub(b, a)), u = unit(Math.abs(t[1]) > .9 ? cross(t, [0, 0, 1]) : cross(t, [0, 1, 0])), v = cross(t, u), P = (e, i, j) => V3(V3(e, u, i * w / 2), v, j * d / 2); for (const [i, j, o] of [[1, 0, u], [-1, 0, u], [0, 1, v], [0, -1, v]]) { const q = i ? [P(a, i, -1), P(b, i, -1), P(b, i, 1), P(a, i, 1)] : [P(a, -1, j), P(b, -1, j), P(b, 1, j), P(a, 1, j)]; quad(B, q, [[0, 0], [0, L], [w, L], [w, 0]], col, mid, o.map(k => k * (i || j))); } for (const [e, s] of [[a, -1], [b, 1]]) quad(B, [P(e, -1, -1), P(e, 1, -1), P(e, 1, 1), P(e, -1, 1)], [[0, 0], [w, 0], [w, w], [0, w]], col, mid, t.map(k => k * s)); };
// 円盤（下から見上げても塞がっている）
export const drum = (B, x, y, z, r1, r2, h, col, mid, s = 24) => { B.cyl(x, y, z, r1, r2, h, col, mid, s); for (let i = 0; i < s; i++) { const a = i / s * TAU, b = (i + 1) / s * TAU; quad(B, [[x, y, z], [x + Math.sin(a) * r1, y, z + Math.cos(a) * r1], [x + Math.sin(b) * r1, y, z + Math.cos(b) * r1]], [[0, 0], [r1, 0], [0, r1]], col, mid, [0, -1, 0]); } };
export const ball = (B, x, y, z, r, col, mid, s = 10) => { for (let j = 0; j < s / 2; j++) for (let i = 0; i < s; i++) { const q = (u, v) => { const a = u / s * TAU, b = v / (s / 2) * Math.PI; return [x + Math.sin(b) * Math.sin(a) * r, y + Math.cos(b) * r, z + Math.sin(b) * Math.cos(a) * r]; }, p = j === 0 ? [q(i, 0), q(i, 1), q(i + 1, 1)] : j === s / 2 - 1 ? [q(i, j), q(i, j + 1), q(i + 1, j)] : [q(i, j), q(i, j + 1), q(i + 1, j + 1), q(i + 1, j)]; quad(B, p, p.map(e => [e[0], e[1]]), col, mid, sub(V3(p[0], p[2]), [2 * x, 2 * y, 2 * z])); } };
// 輪郭を厚みのある板にする
export const plate = (B, shape, z, d, col, mid) => { const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, curveSegments: 14 }), p = g.attributes.position, c = srgb(col); for (let i = 0; i < p.count; i += 3) { const q = [0, 1, 2].map(k => [p.getX(i + k), p.getY(i + k), p.getZ(i + k) + z]); B.face(q, q.map(e => [e[0] + e[2], e[1]]), c, mid); } g.dispose(); };
export const poly = pts => { const s = new THREE.Shape(); pts.forEach((p, i) => i ? p.length === 2 ? s.lineTo(...p) : s.quadraticCurveTo(...p) : s.moveTo(...p)); return s; };
const oval = (S, x, y, a, b) => { const p = new S(); p.absellipse(x, y, a, b, 0, TAU, false, 0); return p; };

// ===== 観覧車 =====
export class Wheel {
  constructor(cx, cz) { this.cx = cx; this.cz = cz; this.R = 6; this.hang = 1.05; this.deck = .62; this.hub = Y + this.deck + this.hang + this.R; this.N = 10; this.a = .2; this.om = 0; this.max = .072; this.dec = .03; this.wait = null; this.busy = null; this.g = []; }
  spot(i) { const a = this.a + i / this.N * TAU; return [this.cx + Math.sin(a) * this.R, this.hub - Math.cos(a) * this.R]; }
  init(scene, Builder, M, mat) {
    const { R, N } = this, B = new Builder(), D = new Builder(); B.at(0, 0, 0); B.soft = true; D.at(0, 0, 0); D.soft = true; const white = 0xdcdcd6, red = 0xb8463a;
    for (const z of [.53, -.53]) { for (const [r, n, w, c] of [[R, 50, .10, red], [R * .84, 40, .06, white], [R * .34, 20, .06, white]]) for (let i = 0; i < n; i++) { const p = a => [Math.sin(a) * r, Math.cos(a) * r, z]; beam(B, p(i / n * TAU), p((i + 1) / n * TAU), w, c, M.lacquer, .06); }
      for (let i = 0; i < N; i++) { const a = i / N * TAU, b = (i + .5) / N * TAU, c = (i + 1) / N * TAU; beam(B, [0, 0, z * .9], [Math.sin(a) * R, -Math.cos(a) * R, z], .07, white, M.lacquer); for (const e of [a, c]) beam(B, [Math.sin(e) * R * .84, -Math.cos(e) * R * .84, z], [Math.sin(b) * R, -Math.cos(b) * R, z], .035, white, M.lacquer); }
      for (let i = 0; i < 60; i += park.q.bulb) { const a = i / 60 * TAU; ball(D, Math.sin(a) * R, Math.cos(a) * R, z + Math.sign(z) * .06, .045, [0xffd79a, 0xffb0a0, 0xbfe0ff][i % 3], M.lamp, 6); } }
    for (let i = 0; i < N; i++) { const a = i / N * TAU; beam(B, [Math.sin(a) * R, -Math.cos(a) * R, -.56], [Math.sin(a) * R, -Math.cos(a) * R, .56], .05, 0x5c6165, M.metal); }
    for (let i = 0; i < 20; i++) { const a = i / 20 * TAU, b = (i + 1) / 20 * TAU, q = (t, r, z) => [Math.sin(t) * r, Math.cos(t) * r, z]; quad(B, [q(a, .34, -.62), q(b, .34, -.62), q(b, .34, .62), q(a, .34, .62)], [[0, 0], [.1, 0], [.1, 1], [0, 1]], red, M.lacquer, q(a, 1, 0)); for (const s of [1, -1]) quad(B, [[0, 0, s * .62], q(a, .34, s * .62), q(b, .34, s * .62)], [[0, 0], [.1, 0], [0, .1]], red, M.lacquer, [0, 0, s]); }
    // 中心の飾り：猫の顔
    for (const s of [1, -1]) { for (const e of [1, -1]) { quad(B, [[e * .10, .30, s * .63], [e * .33, .10, s * .63], [e * .33, .52, s * .63]], [[0, 0], [.1, 0], [0, .1]], red, M.lacquer, [0, 0, s]); ball(B, e * .13, .06, s * .63, .045, 0xffd27a, M.lamp, 8); } ball(B, 0, -.05, s * .63, .035, 0x2a2624, M.lacquer, 8); }
    this.rotor = B.mesh(mat); this.rotor.position.set(this.cx, this.hub, this.cz); scene.add(this.rotor); { const d = D.mesh(mat); d.castShadow = park.q.shadow; this.rotor.add(d); park.deco.push({ m: d, x: this.cx, y: this.hub, z: this.cz, r: R }); }
    const cols = [0xb8463a, 0xd3a03c, 0x5b8a68, 0x3f79ad, 0xc27a86];
    for (let i = 0; i < N; i++) { const G = new Builder(), c = cols[i % 5], f = -this.hang; G.at(0, 0, 0); G.soft = true;
      G.box(0, f - .07, 0, .94, .04, .80, c, M.lacquer); G.box(0, f - .03, 0, .90, .03, .78, 0xb9a888, M.cloth);
      for (const s of [1, -1]) { G.box(s * .455, f, 0, .03, .21, .80, c, M.lacquer); G.box(s * .455, f + .21, 0, .05, .025, .82, 0xe8e2d2, M.lacquer); for (const t of [1, -1]) { G.box(s * .36, f, t * .388, .19, .21, .024, c, M.lacquer); G.box(s * .36, f + .21, t * .388, .20, .025, .04, 0xe8e2d2, M.lacquer); G.box(s * .455, f, t * .388, .03, .80, .03, 0xe8e2d2, M.lacquer); } }
      G.box(0, f + .79, 0, 1.02, .05, .88, c, M.lacquer); drum(G, 0, f + .84, 0, .44, .20, .12, c, M.lacquer, 18); // 屋根と猫耳
      for (const s of [1, -1]) { const y = f + .84, e = [s * .33, y + .27, .02], b = [[s * .16, y, .10], [s * .46, y, .10], [s * .46, y, -.08], [s * .16, y, -.08]]; for (let k = 0; k < 4; k++) { const p = [b[k], b[(k + 1) % 4], e], m = V3(b[k], b[(k + 1) % 4]); quad(G, p, [[0, 0], [.2, 0], [.1, .2]], k ? c : 0xe0b0a4, M.lacquer, [m[0] / 2 - s * .31, .08, m[2] / 2 - .01]); } }
      beam(G, [0, f + .94, 0], [0, .02, 0], .05, 0x5c6165, M.metal); const m = G.mesh(mat); scene.add(m); this.g.push({ i, m, rider: null, x: 0, y: 0, plat: { x0: 0, x1: 0, z0: this.cz - .37, z1: this.cz + .37, y: 0, type: 'gondola', small: 1, links: [], gnd: [] } }); }
    this.place(0);
  }
  place(t) { this.rotor.rotation.z = this.a; for (const g of this.g) { const [x, y] = this.spot(g.i), dx = x - g.x, dy = y - g.y, p = g.plat; g.x = x; g.y = y; g.m.position.set(x, y, this.cz); g.m.rotation.z = -Math.cos(this.a + g.i / this.N * TAU) * this.om * .12 + Math.sin(t * 1.3 + g.i) * .004 * (this.om / this.max); p.x0 = x - .43; p.x1 = x + .43; p.y = y - this.hang; const a = g.rider?.a; if (a && a.plat === p) carry(a, dx, dy, 0); } }
  left(g) { const r = (((-this.a - g.i / this.N * TAU) % TAU) + TAU) % TAU; return r > TAU - .004 ? 0 : r; } // いちばん下に来るまでの角度
  update(dt, t) {
    let go = this.max; if (this.busy) { go = 0; this.om = 0; } else { const want = g => g.rider ? g.rider.out : this.wait?.ready; let b = this.tg && want(this.tg) ? this.tg : null, m = b ? this.left(b) : 9; if (!b) for (const g of this.g) { if (!want(g)) continue; const l = this.left(g); if (l < m && l >= this.om * this.om / (2 * this.dec) * .97) { m = l; b = g; } }
      this.tg = b; if (b) { if (m > 6) m = 0;  go = Math.min(go, Math.sqrt(2 * this.dec * m)); if (m <= Math.max(this.om * dt, .0012)) { this.a += m; this.om = go = 0; const q = b.rider || this.wait; this.busy = q; this.tg = null; q.stop(b); } } }
    this.om = go < this.om ? go : Math.min(go, this.om + this.dec * dt); this.a = (this.a + this.om * dt) % TAU; this.place(t); }
}
// 乗り物に運ばれる：体も、地面に固定していた足の位置も、いっしょに動かす
const carry = (a, x, y, z) => { a.pos.x += x; a.pos.y += y; a.pos.z += z; for (const l of [a.plant, a.lift]) for (const p of l) { p.x += x; p.z += z; } if (a.s.tw) for (const p of a.s.tw) { p.x += x; p.y += y; p.z += z; } a.v.group.position.set(a.pos.x, a.pos.y + a.hop, a.pos.z); };
export const calm = a => { a.path = a.resume = a.face = a.after = a.steps = a.back = null; a.queue = []; a.reach = null; a.exact = false; a.replan = false; a.tg = null; };
export const free = a => { if (a.goal) { a.goal.by = null; if (a.goal.src) a.goal.src.by = null; } };
const span = (p, q) => ({ x0: Math.max(p.x0, q.x0), x1: Math.min(p.x1, q.x1), z0: Math.min(p.z0, q.z0), z1: Math.max(p.z1, q.z1), y: q.y, type: 'deck', small: 1, links: [], gnd: [] });

// 観覧車に乗る：乗り場で待つ → 止まったゴンドラへ歩いて乗りこむ → 一、二周 → 反対側へ降りる
export class FerrisRide {
  constructor(a, W) { this.a = a; this.W = W; this.ph = 'wait'; this.t = 0; this.n = 0; this.ready = true; this.out = false; a.ride = this; W.wait = this; calm(a); this.next(); }
  get say() { const p = this.ph; if (p === 'wait') return '観覧車を待つ'; if (p === 'in') return '観覧車に乗りこむ'; if (p === 'leave') return '観覧車からおりる'; const c = Math.cos(this.W.a + this.g.i / this.W.N * TAU), s = Math.sin(this.W.a + this.g.i / this.W.N * TAU), m = c < -.88 ? '観覧車のてっぺん' : s > 0 ? '観覧車でのぼる' : '観覧車でくだる'; return m + (this.a.gest.tags[0] === 'ride' || this.a.gest.dur > 1e8 ? '' : '　' + this.a.gest.name); }
  next() { const a = this.a, L = this.ph === 'wait' ? ['watch', 'watch', 'rest', 'groom'] : ['watch', 'high', 'watch', 'rest', 'groom', 'curious']; if (this.ph === 'on' && this.n++ % 4 === 0) return a.play('観覧車にゆられる'); const g = a.choose(L[a.r() * L.length | 0]) || 'すわる'; a.play(g); }
  walk(p, x, z) { const a = this.a; calm(a); a.plat = p; this.to = [x, z]; this.t = 0; this.tries = 0; a.go4([[x, z]], '歩く', .36 * a.S); a.pauseAt = 99; }
  stop(g) { this.t = 0; if (this.ph === 'wait') { this.ph = 'in'; this.g = g; g.rider = this; this.W.wait = null; this.ready = false; this.walk(span(this.W.front, g.plat), g.x, this.W.cz); } else { this.ph = 'leave'; this.walk(span(this.W.back, g.plat), g.x, this.W.cz - 1.06); } }
  update(dt) {
    const a = this.a, W = this.W; this.t += dt;
    if (this.ph === 'in' || this.ph === 'leave') { const d = Math.hypot(this.to[0] - a.pos.x, this.to[1] - a.pos.z), late = this.t > 16; if (!late && (a.path || a.resume || a.wait > 0 && a.path)) return; if (!late && d > .16 && this.tries++ < 3) { a.go4([this.to], '歩く', .36 * a.S); return; } a.path = a.resume = null; if (late) { a.pos.x = this.to[0]; a.pos.z = this.to[1]; }
      W.busy = null; if (this.ph === 'in') { this.ph = 'on'; this.t = 0; a.plat = this.g.plat; this.turn = 0; this.laps = 1 + (a.r() < .35 ? 1 : 0); free(a); a.face = a.r() < .5 ? 1.571 : -1.571; a.after = () => this.next(); }
      else { this.g.rider = null; a.plat = W.back; a.ride = null; a.goal = { type: 'look', x: a.pos.x, z: a.pos.z, plat: W.back }; a.trip = Math.max(a.trip, 1); a.queue = ['stretch', 'watch']; a.next(); } return; }
    if (this.ph === 'on') { this.turn += W.om * dt; this.out = this.turn > TAU * this.laps - .9; if (!a.path && a.face == null && a.gest.dur > 1e8) this.next(); if (a.face != null && this.t > 9 && this.n < 1) { a.face = null; this.next(); } } }
  // 途中でやめて、別の場所へ移る時
  cancel() { const W = this.W; if (W.wait === this) W.wait = null; if (W.busy === this) W.busy = null; if (this.g?.rider === this) this.g.rider = null; this.a.ride = null; calm(this.a); }
}
// すべり台：下をのぞく → 縁まで歩く → 重さと摩擦のとおりに滑る → 砂場へ飛び出して、そのまま走り抜ける
export class SlideRide {
  constructor(a, deck) { this.a = a; this.deck = deck; this.ph = 'look'; this.t = 0; this.d = 1.2 + a.r() * 1.4; this.free = false; this.n = new THREE.Vector3(0, 1, 0); a.ride = this; calm(a); a.play('段差から下をのぞく', 9); }
  get say() { return this.ph === 'look' ? 'すべり台の上から下をのぞく' : this.ph === 'lip' ? 'すべり台のふちに立つ' : 'すべり台をすべる'; }
  next() { this.a.play('段差から下をのぞく', 6); }
  g(X, Z) { const a = this.a, S = SLIDE; if (this.ph === 'fly') return clamp(height(X, Z) + .1 - a.pos.y, -.3, .3) * this.land; const c = this.c, s = this.s + (X - c.x) * c.tx + (Z - c.z) * c.tz; return clamp(S.h(s) - a.pos.y, -.45, .45); }
  update(dt) {
    const a = this.a, S = SLIDE; this.t += dt; const E = S.at(0);
    if (this.ph === 'look') { if (this.t > this.d && !park.sliding.some(o => o !== this && o.s < 7)) { this.ph = 'lip'; this.t = 0; park.sliding.push(this); this.s = 0; calm(a); a.plat = { ...this.deck, x1: E.x + .34 }; a.go4([[E.x + .02, E.z]], '歩く', .34 * a.S); a.pauseAt = 99; } return; }
    if (this.ph === 'lip') { if (this.t < 9 && a.path) return; this.ph = 'go'; this.free = true; this.t = 0; free(a); calm(a); a.plat = null; this.s = Math.max(0, a.pos.x - E.x); this.v = .35; this.u = a.pos.z - E.z; a.play('すべり台をすべる', 60, .5); }
    if (this.ph === 'go') { const n = Math.max(1, Math.ceil(dt / .017)), h = dt / n; for (let i = 0; i < n; i++) { const q = -S.dh(this.s), k = 1 / Math.hypot(1, q); let f = 9.81 * k * (q - .10) - .13 * this.v * this.v; if (this.v < .7 && this.s < 2) f = Math.max(f, .7); this.v = Math.max(.45, this.v + f * h); this.s += this.v * k * h; }
      const c = this.c = S.at(this.s), b = c.k * this.v * this.v / 9.81; this.u += (-clamp(b * .16, 0, .10) - this.u) * (1 - Math.exp(-dt * 5)); a.pos.set(c.x - c.tz * this.u, S.h(this.s), c.z + c.tx * this.u); this.turn(Math.atan2(c.tx, c.tz), dt, 14); const q = S.dh(this.s); this.n.set(-q * c.tx, 1, -q * c.tz).normalize(); this.rush = clamp(this.v / 4.5); this.bank = b;
      if (this.s >= S.L) { this.ph = 'fly'; this.t = 0; this.land = 0; this.vy = .25; } return; }
    if (this.ph === 'fly') { const c = this.c; this.t += 0; this.vy -= 9.81 * dt; a.pos.x += c.tx * this.v * dt; a.pos.y += this.vy * dt; this.land = smooth(0, .15, this.t); const y = height(a.pos.x, a.pos.z) + .1; if (a.pos.y <= y) { a.pos.y = y; this.done(); } } }
  turn(y, dt, k) { const a = this.a, e = wrap(y - a.yaw); a.yaw += e * (1 - Math.exp(-dt * k)); a.hd = a.yaw; a.om = 0; }
  done() { const a = this.a; this.off(); a.plat = null; a.body.v.cy = -2; a.used.set(park.pois.slide, a.w.time); if (a.r() < .4 && a.canR.has(park.pois.slide.plat)) a.soon = park.pois.slide; a.steps = null; a.goal = { type: 'slideEnd', x: 97.7, z: 97.6 + a.r() * 1.8, yaw: null }; a.go4([[99.4, 98.4], [a.goal.x, a.goal.z]], '小走り', 1.5 * a.S); a.wait = 0; a.mixD = .38; a.speed = Math.min(1.7, this.v * .7); a.pauseAt = 99; }
  off() { const i = park.sliding.indexOf(this); if (i >= 0) park.sliding.splice(i, 1); this.free = false; this.a.ride = null; calm(this.a); }
  cancel() { this.off(); }
}

// ===== 建てる =====
// 園内は細かい区画ごとに形を分け、画面に入らない区画は描かない。飾り(det)は、画質によって遠くで省き、影も落とさない。flat は線路など、影のいらない平らな物
const zones = Builder => { const m = new Map(), f = (x, z) => { const k = Math.floor(x / 20) + ',' + Math.floor(z / 20); if (!m.has(k)) m.set(k, new Builder()); const b = Object.create(m.get(k)); b.T = new THREE.Matrix4(); b.N = new THREE.Matrix3(); return b.at(0, 0, 0); }; f.m = m; return f; };
export function buildPark({ scene, Builder, M, plat, poi, dish, lamps, greens }) {
  const bld = zones(Builder), det = zones(Builder), flat = zones(Builder);
  const pp = (type, x, z, o = {}) => poi(type, x, z, { park: 1, ...o }), at = (x, z, ry = 0) => bld(x, z).at(x, Y, z, ry), anim = [];
  const wood = 0x9a7750, dark = 0x5a4632, plush = 0xd2c4ab, sisal = 0xb99a6b, cream = 0xe8dcc4;

  // --- 広場と小道の石だたみ ---
  { const { cx, cz } = PARK, B = at(cx, cz), R = 5.6, n = 48; addCyl(cx, cz, R, Y - .2, Y + .03, { walk: true }); for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU, q = (t, y) => [Math.sin(t) * R, y, Math.cos(t) * R]; quad(B, [[0, .03, 0], q(a, .03), q(b, .03)], [[0, 0], [q(a, 0)[0], q(a, 0)[2]], [q(b, 0)[0], q(b, 0)[2]]], 0xb39a80, M.stone, [0, 1, 0]); quad(B, [q(a, -.2), q(b, -.2), q(b, .03), q(a, .03)], [[0, 0], [.7, 0], [.7, .2], [0, .2]], 0x9d9184, M.stone, q(a, 0)); } }

  // --- 入口の門 ---
  { const x = PARK.cx, z = 107.6, B = at(x, z); for (const s of [1, -1]) { B.cyl(s * 2.7, -.3, 0, .17, .14, 3.9, 0xb8463a, M.lacquer, 16); B.cyl(s * 2.7, 0, 0, .28, .26, .35, 0x8f8c82, M.stone, 16); B.soft = true; ball(B, s * 2.7, 3.72, 0, .2, 0xffd79a, M.lamp, 12); B.soft = false; lamps.push([x + s * 2.7, Y + 3.4, z, .9]); }
    B.soft = true; const cap = poly([[-3.2, 2.75], [3.2, 2.75], [3.2, 3.55], [0, 4.05, -3.2, 3.55], [-3.2, 2.75]]); plate(B, cap, -.09, .18, dark, M.wood); for (const s of [1, -1]) { plate(B, poly([[s * 1.05, 3.72], [s * 2.55, 3.55], [s * 2.2, 4.75], [s * 1.05, 3.72]]), -.07, .14, 0xb9793f, M.wood); for (const f of [1, -1]) plate(B, poly([[s * 1.45, 3.78], [s * 2.3, 3.70], [s * 2.1, 4.35], [s * 1.45, 3.78]]), f > 0 ? .07 : -.09, .02, 0xd9a59a, M.plaster); } B.soft = false; addBox(x, z, 3.2, .1, 0, Y + 2.75, Y + 3.8);
    const c = document.createElement('canvas'); c.width = 1024; c.height = 160; const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c), draw = () => { g.fillStyle = '#efe5cd'; g.fillRect(0, 0, 1024, 160); g.strokeStyle = '#8a3a2c'; g.lineWidth = 6; g.strokeRect(10, 10, 1004, 140); g.fillStyle = '#5b2a1c'; g.font = '700 104px "Zen Old Mincho","Hiragino Mincho ProN","Yu Mincho",serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const t = [...'猫の遊園地']; t.forEach((k, i) => g.fillText(k, 512 + (i - 2) * 168, 86)); tex.needsUpdate = true; }; draw(); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; document.fonts?.load('700 104px "Zen Old Mincho"', '猫の遊園地').then(draw).catch(() => { });
    const sm = park.stdMat({ map: tex, roughness: .7 }, { key: 'sign', end: 'outgoingLight+=diffuseColor.rgb*uNight*.35;' }); for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(4.9, .72), sm); m.position.set(x, Y + 3.2, z + s * .105); m.rotation.y = s > 0 ? 0 : Math.PI; m.receiveShadow = true; scene.add(m); } }

  // --- 広場をかこむ電球の飾り ---
  { const P = []; for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * TAU, x = PARK.cx + Math.sin(a) * 6.3, z = PARK.cz + Math.cos(a) * 6.3, B = at(x, z); B.cyl(0, -.3, 0, .06, .045, 3.6, 0x4a5256, M.metal, 10); B.soft = true; ball(B, 0, 3.36, 0, .09, 0xffd79a, M.lamp, 10); P.push([x, Y + 3.25, z]); if (i % 2) lamps.push([x, Y + 2.9, z, .8]); }
    const B = det(PARK.cx, PARK.cz).at(0, 0, 0); B.soft = true; const line = (a, b, sag) => { const n = Math.max(6, Math.round(Math.hypot(a[0] - b[0], a[2] - b[2]) / .55)), q = t => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - Math.sin(t * Math.PI) * sag, lerp(a[2], b[2], t)]; for (let i = 0; i < n; i++) { beam(B, q(i / n), q((i + 1) / n), .014, 0x23272a, 0); if (i) { const p = q(i / n); ball(B, p[0], p[1] - .06, p[2], .045, [0xffd79a, 0xffc37a, 0xffb0a0, 0xcfe6ff][i % 4], M.lamp, 6); } } };
    P.forEach((p, i) => line(p, P[(i + 1) % 8], .45)); for (const [i, s] of [[0, 1], [7, -1]]) line(P[i], [PARK.cx + s * 2.7, Y + 3.5, 107.6], .4); }

  // --- らせんに登る足場（キャットタワーとすべり台の塔） ---
  const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const spiral = (B, cx, cz, n, rise, rot, f) => { const L = []; for (let k = 1; k <= n; k++) { const [dx, dz] = DIR[(k - 1 + rot) % 4], x = dx * .85, z = dz * .85, y = rise * k; f(x, y, z, k, dx, dz); L[k] = plat(cx + x - .36, cz + z - .36, cx + x + .36, cz + z + .36, Y + y, 'tier', { small: 1 }); } return L; };

  // --- 巨大キャットタワー ---
  { const ax = 79.3, bx = 83.1, cz = 97.5, tier = B => (x, y, z, k, dx, dz) => { B.soft = true; B.box(dx * .33, y - .15, dz * .33, dx ? .5 : .12, .08, dz ? .5 : .12, dark, M.wood); B.soft = false; drum(B, x, y - .075, z, .48, .48, .04, wood, M.wood); B.soft = true; drum(B, x, y - .035, z, .50, .49, .035, k % 3 === 0 ? 0xa9b0a6 : k % 3 === 1 ? plush : 0xc3a78c, M.cloth, 28); B.soft = false; };
    const post = (B, h) => { B.cyl(0, -.1, 0, .20, .20, h + .1, sisal, M.rope, 24); B.soft = true; for (let y = .3; y < h - .2; y += 1.26) B.cyl(0, y, 0, .215, .215, .06, dark, M.wood, 24); B.soft = false; };
    { const B = at((ax + bx) / 2, cz); B.tag = { walk: true }; B.box(0, -.1, 0, 6.9, .17, 3.4, wood, M.wood); B.tag = undefined; }
    const A = at(ax, cz), LA = (post(A, 5.80), spiral(A, ax, cz, 13, .42, 0, tier(A))), top = 5.88;
    drum(A, 0, top - .08, 0, .66, .66, .045, wood, M.wood, 32); A.soft = true; drum(A, 0, top - .035, 0, .68, .67, .035, 0xe2d8c4, M.cloth, 32); for (let i = 0; i < 28; i++) { const p = a => [Math.sin(a) * .64, top + .035, Math.cos(a) * .64]; beam(A, p(i / 28 * TAU), p((i + 1) / 28 * TAU), .09, 0xc3a78c, M.cloth); } A.soft = false;
    const nest = plat(ax - .44, cz - .44, ax + .44, cz + .44, Y + top, 'nest', { small: 1 });
    const C = at(bx, cz), LB = (post(C, 3.45), spiral(C, bx, cz, 7, .42, 2, tier(C))); const bt = 3.36; drum(C, 0, bt - .08, 0, .5, .5, .045, wood, M.wood, 28); C.soft = true; drum(C, 0, bt - .035, 0, .52, .51, .035, plush, M.cloth, 28); C.soft = false; const cap = plat(bx - .40, cz - .40, bx + .40, cz + .40, Y + bt, 'nest', { small: 1 });
    // つり橋（どちらも5段目の高さ）
    { const y = 2.10, x0 = ax + 1.25, x1 = bx - 1.25, B = at((x0 + x1) / 2, cz), L = x1 - x0; B.box(0, y - .07, 0, L, .05, .40, wood, M.wood); B.soft = true; for (let i = 0; i < 9; i++) B.box((i / 8 - .5) * (L - .1), y - .02, 0, .1, .02, .42, i % 2 ? 0x8b6a48 : 0xa88458, M.wood); for (const s of [1, -1]) for (let i = 0; i < 8; i++) { const q = t => [(t - .5) * L * 1.02, y + .34 - .16 * Math.sin(t * Math.PI), s * .24]; beam(B, q(i / 8), q((i + 1) / 8), .025, sisal, M.rope); beam(B, q(i / 8), [q(i / 8)[0], y - .04, s * .2], .014, sisal, M.rope); } B.soft = false; const p = plat(x0, cz - .19, x1, cz + .19, Y + y, 'bridge', { small: 1 }); pp('look', (x0 + x1) / 2, cz, { plat: p, yaw: 1.571 }); }
    for (const [L, x, k, t, w] of [[LA, ax, 4, 'high', 3.1], [LA, ax, 7, 'high', -1.6], [LA, ax, 10, 'sun', .2], [LB, bx, 4, 'high', .3], [LB, bx, 7, 'high', 1.6]]) pp(t, (L[k].x0 + L[k].x1) / 2, (L[k].z0 + L[k].z1) / 2, { plat: L[k], yaw: w }); park.pois.tower = pp('high', ax, cz, { plat: nest, yaw: .4 }); pp('sun', bx, cz, { plat: cap, yaw: -.3 }); pp('bed', ax, cz, { plat: nest });
    pp('scratch', ax, cz, { yaw: 1.571, post: { x: ax, z: cz, r: .20 } }); pp('scratch', bx, cz, { yaw: -1.571, post: { x: bx, z: cz, r: .20 } }); pp('play', 81.2, 100.4); park.at = { tower: [81.3, 100.8] };
    // ゆれる毛糸玉
    for (const [x, y, z, L, c] of [[ax + .85, 3.68, cz + .38, .55, 0xb8463a], [ax - .85, 2.84, cz + .36, .6, 0xd3a03c], [ax + .36, 1.58, cz + .9, .45, 0x3f79ad], [bx + .85, 1.16, cz + .36, .5, 0xc27a86], [bx - .3, 2.40, cz - .9, .6, 0x5b8a68]]) { const G = new Builder(); G.at(0, 0, 0); G.soft = true; beam(G, [0, 0, 0], [0, -L, 0], .012, 0xe8e2d2, M.rope); ball(G, 0, -L - .07, 0, .085, c, M.rope, 14); anim.push(mat => { const m = G.mesh(mat), p = Math.random() * 9; m.position.set(x, Y + y - .08, z); scene.add(m); return t => { m.rotation.x = .13 * Math.sin(t * 2.1 + p); m.rotation.z = .10 * Math.sin(t * 1.7 + p * 2); }; }); } }

  // --- 巨大猫ハウス：顔が玄関の、中に入れる家 ---
  { const hx = 83.5, hz = 85.4, B = at(hx, hz), F = 3.02, or = 0xb9793f, wall = 0xd8c29c;
    const W = (x0, x1, y0, y1, z0, z1) => addBox(hx + (x0 + x1) / 2, hz + (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, 0, Y + y0, Y + y1);
    B.tag = { walk: true }; B.box(0, -.2, 0, 7.9, .28, 6.1, 0xb08a5e, M.wood); B.tag = undefined; B.soft = true;
    const face = poly([[-4.1, 0], [-.85, 0], [-.85, 1.02], [-.85, 1.78, 0, 1.78], [.85, 1.78, .85, 1.02], [.85, 0], [4.1, 0], [4.7, 1.9, 4.02, 3.55], [3.85, 5.95], [1.75, 4.72], [0, 5.02, -1.75, 4.72], [-3.85, 5.95], [-4.02, 3.55], [-4.7, 1.9, -4.1, 0]]); for (const s of [1, -1]) face.holes.push(oval(THREE.Path, s * 1.98, 2.35, .76, .64)); plate(B, face, F, .14, cream, M.plaster);
    for (const s of [1, -1]) { W(...(s > 0 ? [.85, 4.25] : [-4.25, -.85]), 0, 1.7, F, F + .14); W(...(s > 0 ? [.7, 1.3] : [-1.3, -.7]), 1.7, 3, F, F + .14); W(...(s > 0 ? [2.66, 4.25] : [-4.25, -2.66]), 1.7, 3, F, F + .14);
      const ring = oval(THREE.Shape, s * 1.98, 2.35, .90, .78); ring.holes.push(oval(THREE.Path, s * 1.98, 2.35, .74, .62)); plate(B, ring, F + .12, .07, 0xe0a83a, M.lamp); plate(B, oval(THREE.Shape, s * 1.98, 2.35, .085, .60), F + .05, .04, 0x1c1815, M.lacquer);
      plate(B, poly([[s * 2.15, 4.62], [s * 3.72, 3.9], [s * 3.78, 5.75], [s * 2.15, 4.62]]), F + .14, .03, or, M.plaster); plate(B, poly([[s * 2.65, 4.62], [s * 3.52, 4.22], [s * 3.6, 5.3], [s * 2.65, 4.62]]), F + .17, .02, 0xd9a59a, M.plaster);
      for (const [y0, y1, k] of [[1.62, 1.95, 0], [1.38, 1.40, .1], [1.12, .86, 0]]) beam(B, [s * (2.9 + k), y0, F + .17], [s * 5.15, y1, F + .30], .035, 0x3a2b1f, M.lacquer); }
    W(-.85, .85, 1.78, 3.0, F, F + .14); W(-4, 4, 3.0, 4.75, F, F + .14);
    for (const x of [-.62, 0, .62]) plate(B, poly([[x - .13, 4.9 - Math.abs(x) * .1], [x + .13, 4.9 - Math.abs(x) * .1], [x * .8, 3.75 + Math.abs(x) * .4], [x - .13, 4.9 - Math.abs(x) * .1]]), F + .14, .025, or, M.plaster); // 額のしま
    plate(B, poly([[-.26, 2.28], [0, 2.38, .26, 2.28], [.17, 2.06, 0, 1.98], [-.17, 2.06, -.26, 2.28]]), F + .14, .06, 0xc98a86, M.lacquer); { const q = poly([[-1, 0], [-1, 1.02], [-1, 1.93, 0, 1.93], [1, 1.93, 1, 1.02], [1, 0], [.86, 0], [.86, 1.02], [.86, 1.79, 0, 1.79], [-.86, 1.79, -.86, 1.02], [-.86, 0]]); plate(B, q, F + .13, .06, 0x6b4a32, M.wood); }
    B.soft = false;
    for (const s of [1, -1]) { const x = s * 3.93; B.box(x, 0, -.02, .12, 1.1, 6.08, wall, M.wood); B.box(x, 2.4, -.02, .12, .9, 6.08, wall, M.wood); for (const t of [1, -1]) B.box(x, 1.1, t * 2.17, .12, 1.3, 1.78, wall, M.wood); B.soft = true; for (const t of [-1.28, 0, 1.28]) B.box(x, 1.1, t, .16, 1.3, .07, dark, M.wood); for (const y of [1.06, 2.38]) B.box(x, y, 0, .2, .06, 2.7, dark, M.wood); B.soft = false; }
    B.box(0, 0, -3.0, 7.98, 1.2, .12, wall, M.wood); B.box(0, 2.6, -3.0, 7.98, .7, .12, wall, M.wood); for (const s of [1, -1]) B.box(s * 3, 1.2, -3.0, 1.98, 1.4, .12, wall, M.wood);
    B.soft = true; for (const x of [-2, 0, 2]) B.box(x, 1.2, -3.0, .07, 1.4, .16, dark, M.wood); { const n = 18, top = (a, k) => [-Math.cos(a) * (4.05 + k), 3.22 + Math.sin(a) * (1.42 + k)]; const back = [[-4.0, 3.2]]; for (let i = 0; i < n; i++) { const a = i / n * Math.PI, b = (i + 1) / n * Math.PI, p = top(a, .07), q = top(b, .07), e = top(a, 0), f = top(b, 0), z0 = -3.35, z1 = F + .01, m = [-Math.cos((a + b) / 2), Math.sin((a + b) / 2), 0], u = i * .36; quad(B, [[...p, z1], [...q, z1], [...q, z0], [...p, z0]], [[0, u], [0, u + .36], [6.4, u + .36], [6.4, u]], or, M.wood, m); quad(B, [[...e, z1], [...f, z1], [...f, z0], [...e, z0]], [[0, u], [0, u + .36], [6.4, u + .36], [6.4, u]], 0xc9a878, M.wood, m.map(v => -v)); quad(B, [[...p, z0], [...q, z0], [...f, z0], [...e, z0]], [[0, 0], [.3, 0], [.3, .07], [0, .07]], dark, M.wood, [0, 0, -1]); back.push(f); const s = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; W(Math.min(p[0], q[0]), Math.max(p[0], q[0]) + .001, Math.min(e[1], f[1]), Math.max(p[1], q[1]), z0, z1); }
      plate(B, poly(back.map(p => [...p])), -3.05, .1, wall, M.wood); } W(-3.9, 3.9, 3.2, 4.3, -3.06, -2.94);
    // しっぽの飾り
    for (let i = 0; i < 12; i++) { const q = t => [3.2 + Math.sin(t * 3.1) * .75, 3.4 + t * 2.3, -3.25 + Math.sin(t * 2) * .1]; beam(B, q(i / 12), q((i + 1.15) / 12), .26 - i * .006, i > 9 ? cream : i % 3 === 2 ? 0x8a5630 : or, M.plaster); } B.soft = false;
    // 中：段々・目の窓の見はり台・窓ぎわの寝床・クッション
    const slab = (x, z, w, d, y, c, type) => { B.box(x, .08, z, w, y - .08, d, c, M.wood); B.soft = true; B.box(x, y - .012, z, w - .06, .022, d - .06, plush, M.cloth); B.soft = false; return plat(hx + x - w / 2 + .03, hz + z - d / 2 + .03, hx + x + w / 2 - .03, hz + z + d / 2 - .03, Y + y + .01, type, { small: 1 }); };
    slab(-3.52, .66, .62, .60, .50, wood, "crate"); slab(-3.52, 1.33, .62, .60, .90, wood, "crate"); slab(-3.52, 2.00, .62, .60, 1.30, wood, 'crate'); slab(2.55, -2.62, .62, .56, .55, wood, 'crate');
    const shelf = (x, z, w, d, y) => { B.box(x, y - .06, z, w, .06, d, wood, M.wood); B.soft = true; B.box(x, y - .008, z, w - .06, .018, d - .06, 0xa9b0a6, M.cloth); for (const s of [-1, 0, 1]) if (s || w < 5) beam(B, [x + s * (w / 2 - .15), y - .06, z - Math.sign(z) * d * .3], [x + s * (w / 2 - .15), y - .42, z + Math.sign(z) * d * .45], .05, dark, M.wood); B.soft = false; return plat(hx + x - w / 2 + .03, hz + z - d / 2 + .03, hx + x + w / 2 - .03, hz + z + d / 2 - .03, Y + y + .01, 'ledge'); };
    const eye = shelf(0, 2.72, 7.6, .56, 1.67), sill = shelf(0, -2.62, 4.3, .58, 1.14);
    park.pois.house = pp('look', hx + 2.2, hz + 2.72, { plat: eye, yaw: 0 }); pp('look', hx - 1.72, hz + 2.72, { plat: eye, yaw: 0 }); pp('high', hx, hz + 2.72, { plat: eye, yaw: 3.0 }); pp('bed', hx - 1, hz - 2.62, { plat: sill }); pp('sun', hx + .9, hz - 2.62, { plat: sill, yaw: 2.9 }); B.tag = { walk: true };
    for (const [x, z, r, c] of [[-1.5, -.6, .46, 0xb8463a], [1.7, -.9, .52, 0x5b7f9c], [1.9, .8, .44, 0xd3a03c]]) { drum(B, x, .06, z, r, r * .96, .115, c, M.cloth, 26); pp('bed', hx + x, hz + z, {}); } B.tag = undefined; pp('play', hx, hz + .4); pp('sun', hx - .2, hz + 4.4); park.at.house = [hx, hz + 4.6];
    B.soft = true; beam(B, [0, 4.6, 0], [0, 3.2, 0], .02, 0x23272a, 0); drum(B, 0, 2.95, 0, .24, .20, .28, 0xffd79a, M.lamp, 18); B.soft = false; lamps.push([hx, Y + 2.7, hz, .9]); lamps.push([hx, Y + 2.2, hz + 4.2, .5]); }

  // --- すべり台：らせんの足場を登って、いちばん上からすべる ---
  { const cx = 100, cz = 93, B = at(cx, cz), blue = 0x3f6f9c, red = 0xb8463a, S = SLIDE; B.cyl(0, -.2, 0, .15, .13, 6.6, blue, M.lacquer, 20);
    const L = spiral(B, cx, cz, 12, .34, 0, (x, y, z, k, dx, dz) => { B.soft = true; B.box(dx * .3, y - .15, dz * .3, dx ? .5 : .1, .08, dz ? .5 : .1, blue, M.lacquer); B.soft = false; drum(B, x, y - .06, z, .47, .47, .06, [0xd3a03c, 0xcfc6b2, 0x5b8a68][k % 3], M.lacquer); });
    const T = 4.42, x0 = .49, x1 = 2.02; B.box((x0 + x1) / 2, T - .08, 0, x1 - x0, .08, 1.44, wood, M.wood); for (const s of [1, -1]) { B.cyl(x1 - .06, -.2, s * .66, .055, .055, T + 1.55, blue, M.lacquer, 12); B.soft = true; for (const y of [.26, .5]) beam(B, [x0 + .05, T + y, s * .69], [x1 - .06, T + y, s * .69], .04, red, M.lacquer); beam(B, [x0 + .05, T - .04, s * .69], [x0 + .05, T + 1.35, s * .69], .06, blue, M.lacquer); beam(B, [0, T - .7, 0], [x1 - .06, T - .1, s * .6], .06, blue, M.lacquer); B.soft = false; }
    B.soft = true; { const e = [(x0 + x1) / 2, T + 2.05, 0], c = [[x0 - .1, T + 1.35, .85], [x1 + .1, T + 1.35, .85], [x1 + .1, T + 1.35, -.85], [x0 - .1, T + 1.35, -.85]]; for (let k = 0; k < 4; k++) { const m = V3(c[k], c[(k + 1) % 4]), o = [m[0] / 2 - e[0], .5, m[2] / 2]; for (const s of [1, -1]) quad(B, [c[k], c[(k + 1) % 4], e], [[0, 0], [1.7, 0], [.85, 1]], s > 0 ? red : 0x8c3a30, s > 0 ? M.lacquer : M.wood, o.map(v => v * s)); } for (const s of [1, -1]) for (const f of [1, -1]) quad(B, [[e[0] + .52, T + 1.62, s * .15], [e[0] + .40, T + 1.68, s * .62], [e[0] + .34, T + 2.14, s * .44]], [[0, 0], [.4, 0], [.2, .4]], f > 0 ? 0xd9a59a : red, M.lacquer, [f, .1, 0]); } B.soft = false;
    const deck = plat(cx + x0, cz - .66, cx + x1, cz + .66, Y + T, 'slideDeck', { small: 1 });
    // 樋（とい）：断面を道すじに沿わせる
    const G = bld(cx, cz).at(0, 0, 0); G.soft = true; const st = .14, n = Math.ceil(S.L / st), ring = s => { const c = S.at(s), h = S.h(s), o = .22 + .20 * S.turn(s), P = [[-.30, o], [-.26, .07], [-.19, .012], [0, 0], [.19, .012], [.26, .07], [.30, .22], [.35, .22], [.35, -.02], [.24, -.08], [-.24, -.08], [-.35, -.02], [-.35, o]]; return P.map(([u, v]) => [c.x - c.tz * u, h + v, c.z + c.tx * u]); };
    let p = ring(0); for (let i = 1; i <= n; i++) { const s = Math.min(S.L, i * st), q = ring(s), m = S.at(s - st / 2), hy = S.h(s - st / 2); for (let k = 0; k < p.length; k++) { const k2 = (k + 1) % p.length, inner = k < 6, a = [p[k], p[k2], q[k2], q[k]], mid = a.reduce((t, v) => V3(t, v, .25), [0, 0, 0]), core = [m.x, hy + (inner ? .6 : .04), m.z], o = inner ? sub(core, mid) : k === 6 || k === 12 ? [0, 1, 0] : sub(mid, core); quad(G, a, [[k * .1, s - st], [k * .1 + .1, s - st], [k * .1 + .1, s], [k * .1, s]], inner && k > 0 && k < 5 ? 0xb9c2c6 : inner ? 0xc7cdd0 : red, inner ? M.metal : M.lacquer, o); } p = q; }
    for (let s = .15; s < S.L; s += .3) { const c = S.at(s), y = Math.min(S.h(s - .15), S.h(s + .15)) - .02; addBox(c.x, c.z, .34, .16, Math.atan2(c.tx, c.tz), y - .09, y); }
    for (const s of [2.3, 4.6, 6.9, 9.2, 11.4]) { const c = S.at(s), h = S.h(s) - Y - .09, Q = at(c.x, c.z); Q.cyl(0, -.2, 0, .055, .055, h + .2, blue, M.lacquer, 12); Q.soft = true; beam(Q, [-c.tz * -.3, h - .02, c.tx * -.3], [-c.tz * .3, h - .02, c.tx * .3], .06, blue, M.lacquer); }
    // 着地の砂場
    { const Q = at(100.66, 98.4); Q.tag = { walk: true }; Q.box(0, -.1, 0, 2.9, .20, 2.5, 0xd6c7a4, M.rope); for (const s of [1, -1]) { Q.box(0, 0, s * 1.31, 3.1, .15, .14, 0x8d7a5c, M.wood); Q.box(s * 1.5, 0, 0, .14, .15, 2.5, 0x8d7a5c, M.wood); } Q.tag = undefined; pp('dig', 100.2, 99.0); }
    park.pois.slide = pp('slide', cx + 1.42, cz, { plat: deck, yaw: 1.571 }); park.at.slide = L[9]; pp('look', cx + L[8].x0 - cx + .36, L[8].z0 + .36, { plat: L[8], yaw: -1.2 }); }

  // --- 観覧車の土台・支柱・乗り場 ---
  { const W = park.wheel = new Wheel(102.3, 84), B = at(W.cx, W.cz), H = W.hub - Y, white = 0xdcdcd6; B.box(0, -.3, 0, 5.6, .62, .78, 0xa7a398, M.stone);
    B.soft = true; for (const s of [1, -1]) { for (const k of [1, -1]) { beam(B, [k * .1, H, s * .80], [k * 3.7, -.1, s * 1.02], .20, white, M.lacquer, .16); B.box(k * 3.7, -.1, s * 1.02, .6, .28, .6, 0x9d998e, M.stone); addBox(W.cx + k * 3.7, W.cz + s * 1.02, .3, .3, 0, Y - .1, Y + 1.2); } for (const f of [.36, .66]) beam(B, [-3.6 * f - .04, H * (1 - f), s * (.80 + .22 * f)], [3.6 * f + .04, H * (1 - f), s * (.80 + .22 * f)], .10, white, M.lacquer); } beam(B, [0, H, -.95], [0, H, .95], .2, 0x5c6165, M.metal); B.soft = false;
    const y = W.deck, mk = s => { B.box(0, 0, s * 1.02, 2.3, y - .04, 1.12, 0x8b6a48, M.wood); B.soft = true; B.box(0, y - .04, s * 1.02, 2.4, .04, 1.16, 0xa88458, M.wood); for (const k of [1, -1]) { for (const z of [.5, 1.55]) B.box(k * 1.12, y, s * z, .06, .42, .06, 0xe8e2d2, M.lacquer); B.box(k * 1.12, y + .36, s * 1.02, .05, .05, 1.1, 0xb8463a, M.lacquer); } B.soft = false; for (const k of [1, -1]) addBox(W.cx + k * 1.12, W.cz + s * 1.02, .03, .55, 0, Y + y, Y + y + .42); B.box(0, 0, s * 1.92, 1.0, .31, .52, 0x9a7750, M.wood); plat(W.cx - .47, W.cz + s * 1.92 - .23, W.cx + .47, W.cz + s * 1.92 + .23, Y + .31, 'crate', { small: 1 }); return plat(W.cx - 1.06, W.cz + (s > 0 ? .47 : -1.57), W.cx + 1.06, W.cz + (s > 0 ? 1.57 : -.47), Y + y, 'deck'); };
    W.front = mk(1); W.back = mk(-1); park.pois.ferris = pp('ferris', W.cx, W.cz + 1.02, { plat: W.front, yaw: Math.PI }); park.at.ferris = [W.cx - .3, W.cz + 3.1]; lamps.push([W.cx, Y + 2.4, W.cz + 1.9, .9]); pp('look', W.cx - 5, W.cz + 4); }

  // --- 食事と水、植えこみ ---
  dish('food', 88.6, 90.6, 0, 0xb8463a, false, { park: 1 }); dish('water', 89.2, 90.6, 0, 0x3f6f9c, true, { park: 1 }); pp('grass', 94.4, 90.2); pp('sun', 107, 90.4); pp('sniff', 77.4, 91.2); pp('social', 91, 99); pp('grass', 108.6, 100.8);
  for (const [x, z, k, s, h] of [[74.7, 80.2, 0, .72, .245], [74.6, 92.4, 1, .62, .245], [74.7, 105.8, 2, .66, .245], [112.8, 80.6, 1, .7, .245], [112.6, 104.4, 0, .66, .245], [96.2, 79.4, 2, .6, .245]]) greens.push([x, z, k, s, h]); for (let i = 0; i < 26; i++) { const e = i < 9 ? [77.5 + i * 1.12, 106] : i < 17 ? [95.2 + (i - 9) * 1.2, 106] : i < 22 ? [113.2, 91 + (i - 17) * 2.2] : [74.7, 95 + (i - 22) * 2.2]; greens.push([...e, 7 + i % 2, .72 + (i * 37 % 10) * .03, 0]); }
  park.deco = [];
  park.finish = mat => {
    for (const b of bld.m.values()) scene.add(b.mesh(mat)); for (const b of flat.m.values()) { const m = b.mesh(mat); m.castShadow = false; scene.add(m); }
    for (const b of det.m.values()) { const m = b.mesh(mat); m.castShadow = park.q.shadow; scene.add(m); m.geometry.computeBoundingSphere(); const s = m.geometry.boundingSphere; park.deco.push({ m, x: s.center.x, y: s.center.y, z: s.center.z, r: s.radius }); }
    park.wheel.init(scene, Builder, M, mat); const f = anim.map(k => k(mat)), W = park.wheel; for (const k of park.more) k.init(mat); let n = 0;
    // view：{ cam, seen(x, y, z, r) }。見えていない間は動きを省く。猫が乗っている時と待っている時は、止めない
    park.update = (dt, t, view, agents) => { const on = (x, y, z, r) => !view || view.seen(x, y, z, r);
      if (W.wait || W.busy || W.g.some(g => g.rider) || on(W.cx, W.hub, W.cz, 8)) W.update(Math.min(dt, .1), t); if (on(81, Y + 3, 97.5, 5)) for (const k of f) k(t); for (const k of park.more) k.update(Math.min(dt, .1), t, on, agents);
      if (view && n++ % 12 === 0) { const far = park.lite ? Math.min(park.q.far, 70) : park.q.far; for (const d of park.deco) d.m.visible = far === Infinity || Math.hypot(d.x - view.cam.x, d.y - view.cam.y, d.z - view.cam.z) - d.r < far; } }; };
  return { scene, Builder, M, bld, det, flat, at, pp, plat, dish, lamps, greens };
}
