// こたつ小屋：猫は、ふとんの口からもぐりこみ、中で向きを変えて伏せ、もぞもぞと顔だけ出して眠る
import * as THREE from 'three';
import { addBox } from './solid.js';
import { PARK } from './terrain.js';
import { clamp, lerp, smooth, TAU } from './util.js';
import { park, quad, beam, drum, ball, plate, poly, calm, free } from './park.js';
import { carry } from './train.js';
import { BI } from './rig.js';
export const HUT = { x: 86.5, z: 36.5 };
const Y = PARK.y, F = Y + .16, CX = HUT.x, CZ = HUT.z - .1, E = .96, MOUTH = .958; // MOUTH：ふとんの口の位置。首のつけ根を、ここに合わせる
export const kotatsu = { seats: [[0, 1], [1, 0], [-1, 0]].map(([dx, dz], i) => ({ i, dx, dz, yaw: Math.atan2(dx, dz), by: null, next: null, open: 0, m: null })), busy: null,
  // 空いている席の目的地。満席なら、いちばん長く寝ている猫に出てもらう
  pick() { const S = this.seats, s = S.find(s => !s.by && !s.next) || S.filter(s => !s.next).sort((a, b) => (b.by?.T || 0) - (a.by?.T || 0))[0] || S[0]; s.by?.end(); return s.poi; } };

export class KotatsuRide {
  constructor(a, i) { this.a = a; this.kind = 'kotatsu'; this.s = kotatsu.seats[i]; this.ph = 'wait'; this.t = 0; this.T = 0; this.n = new THREE.Vector3(0, 1, 0); this.k = 0; this.q = 0; this.ready = .7 + a.r() * 1.3; this.fast = .9 + a.r() * .9; this.peep = a.r() < .5 ? .5 + a.r() * 1.6 : 0; this.stay = 70 + a.r() * 100; this.ending = false; this.want = null; a.ride = this; this.s.next = this; calm(a); this.next(); }
  get free() { return this.ph !== 'wait'; }
  g() { return F - this.a.pos.y; }
  get say() { return this.ph === 'nap' && this.q < 1 ? 'こたつから、もぞもぞと顔を出す' : this.ph === 'wait' ? 'こたつが空くのを待つ' : this.ph === 'kin' || this.ph === 'kup' ? 'こたつにもぐりこむ' : this.ph === 'kout' ? 'こたつから出てくる' : this.a.gest.name; }
  next() { const a = this.a; if (this.ph === 'wait') return a.play(a.choose('watch') || 'すわる', 4); if (this.ph !== 'nap') return; a.play(this.k++ % 3 === 1 ? 'こたつからあたりを見る' : 'こたつで顔だけ出して眠る'); }
  // 体の中心を、どこに置けば首のつけ根がふとんの口に来るか。見えている間は、実際の頭の位置で合わせる
  deep() { const a = this.a, f = a.fitNap || (a.fitNap = a.probe('kotatsu')), h = a.solved && a.gest.posture === 'kotatsu' && a.mixT > .8 ? a.s.p[BI.head].z : this.hz ?? f.head; this.hz = h; return MOUTH + .034 * a.S - h; }
  end(want) { this.ending = true; if (want) this.want = want; }
  walk(r, v) { const a = this.a, s = this.s; calm(a); a.exact = true; a.plat = { x0: CX - 2.1, x1: CX + 2.1, z0: CZ - 2.1, z1: CZ + 2.1, y: F, type: 'gondola', along: s.dx ? 'x' : 'z', links: [], gnd: [] }; this.to = [CX + s.dx * r, CZ + s.dz * r]; this.t = 0; a.go4([this.to], '忍び足', v * a.S); a.pauseAt = 99; }
  at(d = .12) { const a = this.a, e = Math.hypot(this.to[0] - a.pos.x, this.to[1] - a.pos.z), late = this.t > 14; if (!late && a.path) return false; a.path = a.resume = null; if (late || e > d) { a.pos.x = this.to[0]; a.pos.z = this.to[1]; } return true; }
  update(dt) {
    const a = this.a, s = this.s, K = kotatsu; this.t += dt; if (this.free) a.pos.y = F;
    if (this.ph === 'wait') { if (s.by || K.busy) return; s.next = null; s.by = this; K.busy = this; this.ph = 'kin'; this.walk(.02, .30); return; }
    if (this.ph === 'kin') { s.open = Math.min(1, s.open + dt * 2.5); if (!this.at()) return; /* ふとんの中は外から見えないので、その場で向きを変える */ const r = Math.atan2(Math.sin(s.yaw - a.yaw), Math.cos(s.yaw - a.yaw)); carry(a, a.pos.x, a.pos.z, CX, CZ, r); a.om = 0; this.ph = 'kup'; this.walk(this.deep() - .20 * a.S, .24); return; }
    if (this.ph === 'kup') { s.open = Math.max(0, s.open - dt * .9); if (!this.at()) return; this.ph = 'nap'; K.busy = null; this.next(); return; }
    if (this.ph === 'nap') { this.T += dt; const k = 1 - Math.exp(-dt * 6);
      // ふとんの中で伏せてから、鼻先でふとんを持ちあげて顔を出す。途中で止まって、外のようすをうかがうこともある
      if (this.T > this.ready && this.q < 1) { if (this.q > .42 && this.peep > 0) this.peep -= dt; else this.q = Math.min(1, this.q + dt / this.fast * (.55 + .45 * Math.sin(this.T * 7) ** 2)); } const u = this.q, want = u < 1 ? .25 * smooth(.08, .42, u) * (1 - .8 * smooth(.70, 1, u)) : 0; s.open += clamp(want - s.open, -dt * .55, dt * 1.6);
      const r = this.deep() - .20 * a.S * (1 - smooth(0, 1, u)), to = [CX + s.dx * r, CZ + s.dz * r]; a.pos.x += (to[0] - a.pos.x) * k; a.pos.z += (to[1] - a.pos.z) * k; a.yaw += Math.atan2(Math.sin(s.yaw - a.yaw), Math.cos(s.yaw - a.yaw)) * k; a.hd = a.yaw; if ((this.ending || this.T > this.stay) && !K.busy) { K.busy = this; this.ph = 'kout'; this.walk(1.72, .34); } return; }
    if (this.ph === 'kout') { s.open = Math.min(1, s.open + dt * 2.5); if (!this.at()) return; const w = this.want; this.cancel(); a.plat = null; free(a); a.goal = { type: 'look', x: a.pos.x, z: a.pos.z }; a.trip = Math.max(a.trip, 1); a.queue = ['stretch', 'watch']; w ? a.play(w) : a.next(); } }
  cancel() { const K = kotatsu, s = this.s; if (s.by === this) s.by = null; if (s.next === this) s.next = null; if (K.busy === this) K.busy = null; this.a.ride = null; calm(this.a); }
}

export function buildKotatsu({ scene, Builder, M, bld, det, at, pp, lamps }) {
  const { x: hx, z: hz } = HUT, B = at(hx, hz), wood = 0x8b6a48, dark = 0x4f3b29, D = det(hx, hz).at(hx, Y, hz); D.soft = true;
  // --- 小屋：畳・柱・奥の壁・瓦屋根 ---
  B.tag = { walk: true }; B.box(0, -.2, 0, 5.0, .34, 4.0, wood, M.wood); B.tag = undefined; B.soft = true; for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const x = (i - 1) * 1.62, z = (j - .5) * 1.92; B.box(x, .13, z, 1.60, .03, 1.90, (i + j) % 2 ? 0xa9a668 : 0xb3ae70, M.cloth); for (const s of [1, -1]) B.box(x + s * .775, .131, z, .05, .031, 1.90, 0x3d4a3a, M.cloth); } B.soft = false;
  for (const x of [-2.4, 2.4]) for (const z of [-1.9, 1.9]) B.box(x, -.2, z, .13, 2.6, .13, dark, M.wood); B.soft = true; for (const z of [-1.9, 1.9]) B.box(0, 2.22, z, 5.1, .16, .12, dark, M.wood); for (const x of [-2.4, 2.4]) { B.box(x, 2.22, 0, .12, .16, 3.9, dark, M.wood); } B.soft = false;
  { const z = -1.93; for (const s of [1, -1]) { B.box(s * 1.62, .14, z, 1.5, 2.1, .09, 0xd8cdb4, M.plaster); } B.box(0, .14, z, 1.76, .62, .09, 0xd8cdb4, M.plaster); B.box(0, 1.72, z, 1.76, .52, .09, 0xd8cdb4, M.plaster); B.soft = true; for (const s of [1, -1]) B.box(s * .88, .74, z, .06, 1.0, .13, dark, M.wood); for (const y of [.74, 1.70]) B.box(0, y, z, 1.82, .06, .13, dark, M.wood); for (let i = 1; i < 6; i++) B.box((i / 6 - .5) * 1.76, .78, z, .025, .94, .03, dark, M.wood); for (const y of [1.08, 1.4]) B.box(0, y, z, 1.76, .025, .03, dark, M.wood); B.soft = false; }
  for (const s of [1, -1]) { B.box(s * 2.4, .14, -1.15, .08, .55, 1.4, 0x9a7750, M.wood); } B.gable(0, 2.38, 0, 5.0, 4.0, 1.15, .5, 0x474e56, M.tile, 0xd8cdb4); B.soft = true; for (const s of [1, -1]) for (const z of [-1, 0, 1]) B.box(s * 2.44, 2.5, z * .9, .05, .75 - Math.abs(z) * .5, .08, dark, M.wood);
  beam(B, [0, 3.3, .1], [0, 1.86, -.1], .018, 0x23272a, 0); drum(B, 0, 1.58, -.1, .17, .21, .30, 0xffdca8, M.lamp, 18); drum(B, 0, 1.88, -.1, .22, .12, .04, dark, M.wood, 18); lamps.push([hx, Y + 1.5, hz + .4, .55]);
  for (const [x, z, c] of [[1.75, -1.25, 0x5b7f9c], [-1.75, -1.25, 0x5b8a68]]) { drum(B, x, .16, z, .32, .30, .09, c, M.cloth, 24); pp('bed', hx + x, hz + z); }

  // --- こたつ：ふとんは、外へふっくら広がって床まで落ちる。四辺のまん中に、もぐりこむ口 ---
  const C = at(CX, CZ), top = .60, cl = [0x9c3b34, 0xa8483c, 0xe2d3b4], N = 112, PR = [[.42, top - .035], [.60, top - .04], [.76, top - .065], [.87, top - .12], [.935, top - .20], [E, .30], [E + .01, .165]], rim = t => { const a = t / N * TAU, s = Math.sin(a), c = Math.cos(a), k = 1 / (Math.abs(s) ** 7 + Math.abs(c) ** 7) ** (1 / 7); return [s * k, c * k]; };
  C.soft = true; for (let i = 0; i < N; i++) { const a = rim(i), b = rim(i + 1), lat = Math.min(Math.abs(a[0] + b[0]), Math.abs(a[1] + b[1])) / 2 * E, w = i => 1 + .012 * Math.sin(i / N * TAU * 14); for (let j = 0; j < PR.length - 1; j++) { const [r0, y0] = PR[j], [r1, y1] = PR[j + 1]; if (lat < .20 && j >= 4) continue; const q = (p, r, y, m) => [p[0] * r * (j ? w(m) : 1), y, p[1] * r * (j ? w(m) : 1)], P = [q(a, r0, y0, i), q(b, r0, y0, i + 1), q(b, r1, y1, i + 1), q(a, r1, y1, i)], uv = [[i * .07, j * .15], [i * .07 + .07, j * .15], [i * .07 + .07, j * .15 + .15], [i * .07, j * .15 + .15]], o = [a[0] + b[0], j < 3 ? 3 : .5, a[1] + b[1]]; quad(C, P, uv, j === 5 ? cl[2] : i % 8 < 1 || j === 2 ? cl[2] : cl[(i >> 3) % 2], M.cloth, o); quad(C, P.map(p => [p[0] * .975, p[1] - .012, p[2] * .975]), uv, 0x40201a, M.cloth, o.map(v => -v)); } }
  C.box(0, top - .03, 0, .98, .045, .98, 0x7a4f30, M.wood); C.box(0, top - .045, 0, 1.02, .02, 1.02, dark, M.wood); for (const s of [1, -1]) for (const k of [1, -1]) C.box(s * .40, .16, k * .40, .06, top - .2, .06, dark, M.wood); C.box(0, top - .09, 0, .34, .04, .34, 0xff9a4a, M.lamp);
  for (const [w, d] of [[1.5, 1.5], [1.86, .5], [.5, 1.86]]) C.box(0, .158, 0, w, .006, d, 0x24120e, M.cloth); for (const [w, d] of [[1.72, .02], [.02, 1.72]]) C.box(0, .16, 0, w, .41, d, 0x1c0e0a, M.cloth); /* 中の垂れ布：ふとんの口から、反対側の明かりが透けないように */ addBox(CX, CZ, .90, .90, 0, Y, Y + top);
  // みかんの鉢と湯のみ
  { const y = top + .015; drum(C, .05, y, -.05, .09, .15, .06, 0x3f5f7c, M.lacquer, 20); for (const [x, h, z] of [[0, .07, -.05], [.1, .07, -.09], [.09, .07, .02], [-.02, .07, .04], [.05, .125, -.04]]) { ball(C, x, y + h, z, .042, 0xe58a2b, M.lacquer, 10); ball(D, x + CX - hx, y + h + .04, z + CZ - hz, .008, 0x4a6b34, M.plain, 4); } drum(C, -.27, y, .18, .032, .038, .075, 0xd9d3c4, M.lacquer, 14); drum(C, -.27, y + .066, .18, .030, .030, .002, 0x6f8a3c, M.lacquer, 12); }
  for (const s of kotatsu.seats) s.poi = pp('kotatsu', CX + s.dx * 1.66, CZ + s.dz * 1.66, { yaw: s.yaw + Math.PI, door: s.i }); park.pois.kotatsu = kotatsu.seats[0].poi; park.at.kotatsu = [hx + .3, hz + 3.6]; pp('look', hx + .8, hz + 3.1);
  // 看板
  { const c = document.createElement('canvas'); c.width = 512; c.height = 160; const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c), draw = () => { g.fillStyle = '#7b4a30'; g.fillRect(0, 0, 512, 160); g.fillStyle = '#f3e6c8'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 112px "Zen Old Mincho","Hiragino Mincho ProN","Yu Mincho",serif'; g.fillText('こたつ', 256, 84); tex.needsUpdate = true; }; draw(); document.fonts?.load('700 112px "Zen Old Mincho"', 'こたつ').then(draw, () => { }); tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 4; const m = new THREE.Mesh(new THREE.PlaneGeometry(1.28, .40), park.stdMat({ map: tex, roughness: .7 }, { key: 'sign', end: 'outgoingLight+=diffuseColor.rgb*uNight*.35;' })); m.position.set(hx - 3.3, Y + .86, hz + 1.555); m.receiveShadow = true; scene.add(m); const S = at(hx - 3.3, hz + 1.5); for (const s of [1, -1]) S.box(s * .58, -.2, 0, .07, 1.34, .07, dark, M.wood); S.soft = true; S.box(0, .62, 0, 1.36, .48, .08, dark, M.wood); S.box(0, 1.12, 0, 1.56, .05, .22, 0x474e56, M.wood); S.soft = false; }
  // もぐる口の垂れ布：猫が通る時だけ持ちあがり、寝ている間は首もとに下りる
  const flap = mat => { for (const s of [...kotatsu.seats, { dx: 0, dz: -1, yaw: Math.PI, open: 0 }]) { const G = new Builder(); G.at(0, 0, 0); G.soft = true; const h = top - .20 - .165, sh = new THREE.Shape(); sh.moveTo(-.235, .02); sh.lineTo(.235, .02); sh.lineTo(.235, -h); if (s.poi) { sh.lineTo(.088, -h); sh.lineTo(.088, -h + .075); sh.quadraticCurveTo(.084, -h + .150, 0, -h + .150); sh.quadraticCurveTo(-.084, -h + .150, -.088, -h + .075); sh.lineTo(-.088, -h); const q2 = (a, b, c, k) => a * (1 - k) * (1 - k) + 2 * b * k * (1 - k) + c * k * k, R = [[.090, -h + .002], [.090, -h + .040], [.090, -h + .077], ...Array.from({ length: 9 }, (_, i) => { const k = (i + 1) / 9; return [q2(.090, .086, 0, k), -h + q2(.077, .153, .153, k)]; })], L = [...R, ...R.slice(0, -1).reverse().map(p => [-p[0], p[1]])]; for (let i = 0; i < L.length - 1; i++) { const a = L[i], b = L[i + 1], e = .12; beam(G, [a[0] - (b[0] - a[0]) * e, a[1] - (b[1] - a[1]) * e, .004], [b[0] + (b[0] - a[0]) * e, b[1] + (b[1] - a[1]) * e, .004], .026, cl[2], M.cloth, .036); } } sh.lineTo(-.235, -h); sh.lineTo(-.235, .02); plate(G, sh, -.012, .024, cl[1], M.cloth); G.box(0, -.035, .013, .46, .03, .004, cl[2], M.cloth); const m = s.m = G.mesh(mat); m.position.set(CX + s.dx * .945, Y + top - .20, CZ + s.dz * .945); m.rotation.order = 'YXZ'; m.rotation.y = s.yaw; scene.add(m); } };
  park.more.push({ init: flap, update: () => { for (const s of kotatsu.seats) s.m.rotation.x = -.05 - 1.75 * smooth(0, 1, s.open); } });
}
