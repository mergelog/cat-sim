// 高さのある足場（塀・物置・庇・屋根・岩…）と、猫ごとの跳躍力で通れる道筋
import { clamp } from './util.js';
import { ground, blocked, freeNear, direct, linked } from './nav.js';
import { hit } from './solid.js';
const G = 9.81;
const hyp = (a, b, c, d) => Math.hypot(a - c, b - d);

// 最大の踏切速度(m/s)。成猫18匹の実測 2.86〜4.11（Harris & Steudel 2002）の範囲で、脂肪は下げ、後ろ脚の長さは上げる
export const jumpV = c => { const b = c.body, t = c.temper; return clamp(3.50 - .46 * Math.max(0, b.fat) - .12 * Math.max(0, -b.fat - .4) + 1.05 * (b.leg - 1) + .30 * (t.play - .5) - (t.lazy > .85 ? .30 : 0), 2.45, 4.05); };
// 身軽さ 0..1。跳躍力が上位2割ほどの猫は1で、ためらわずに跳び移っていく
export const agility = c => c.agile ?? clamp((jumpV(c) - 3.42) / .11);
export const dropMax = c => clamp(1.0 + (jumpV(c) - 2.4) * .95, 1.0, 2.45);
// 高低差dhと水平距離Dを跳ぶのに要る初速。脚の伸び切りと着地時のしゃがみぶん（体格比例）を差し引く
export function jumpNeed(S, dh, D, reach) { const rise = dh - (reach ? .57 : .22) * S; let best = null; for (let m = .03; m < .7; m += .04) { const e = Math.max(rise, 0) + m, end = e - rise, vy = Math.sqrt(2 * G * e), T = vy / G + Math.sqrt(2 * Math.max(end, 0) / G), vx = Math.max(.12, D) / T, v = Math.hypot(vx, vy); if (!best || v < best.v) best = { v, vx, vy, T, rise }; } return best; }
export function canJump(c, V, dh, D, noClimb) { const S = c.body.size * (.55 + .45 * c.body.leg); if (dh < -.12) { const t = Math.sqrt(2 * Math.max(.02, -dh) / G), v = D / Math.max(t, .16); return v > V * .8 ? null : { down: true, r: Math.max(-dh / dropMax(c), v / V), v }; } let j = jumpNeed(S, dh, D, false); if (j.v < V * .90) return { ...j, r: j.v / V }; if (!noClimb && jumpNeed(S, dh, D, true).v < V * .97) return { ...j, r: clamp(j.v / V, .82, 1) }; /* 前足が縁に届く高さまでは、力のない猫も思いきり跳んで一度で乗る */ return null; }

// 跳ばずに歩いて越える段：前足をかけ、そのまま歩いて上がり下りできる高さ。脚の長さで決まる（標準の猫で約20cm）
export const stepMax = c => Math.min(.23, .205 * c.body.size * (.55 + .45 * c.body.leg));
export const canStep = (c, l) => { const h = stepMax(c); return l.st <= h && Math.abs(l.dh) <= h * 2.1; };
const WALK = { walk: true, r: 0, v: 0 };

export const surfY = (p, x, z) => { const r = p.roof; if (!r) { const m = p.hm; if (!m) return p.y; const n = m.n - 1, u = clamp((x - m.x) / m.w) * n, v = clamp((z - m.z) / m.w) * n, i = Math.min(n - 1, u | 0), j = Math.min(n - 1, v | 0), a = u - i, b = v - j, d = m.d, k = j * m.n + i; return (d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + m.n] * (1 - a) + d[k + m.n + 1] * a) * b; } const h = r.top - Math.abs(z - r.zc) * r.k; return Math.abs(z - r.zc) < .13 ? Math.max(h, r.top + .13) : h; };
// その点での足場の高さ。岩は、上の面だけでなく裾の斜面も足場になる。外なら -1e9
export const topAt = (p, x, z) => { const m = p.hm; if (m && m.n > 20) return x > m.x && x < m.x + m.w && z > m.z && z < m.z + m.w ? surfY(p, x, z) : -1e9; return inside(p, x, z, .006) ? surfY(p, clamp(x, p.x0, p.x1), clamp(z, p.z0, p.z1)) : -1e9; };
export const inside = (p, x, z, m = 0) => x > p.x0 - m && x < p.x1 + m && z > p.z0 - m && z < p.z1 + m;
let S = [];
const near = (a, b) => { // 二つの矩形の最も近い縁どうし
  const ax = (a0, a1, b0, b1) => { const lo = Math.max(a0, b0), hi = Math.min(a1, b1); if (hi > lo) { const m = (lo + hi) / 2; return [m, m]; } return a1 <= b0 ? [a1, b0] : [a0, b1]; }; const [x, X] = ax(a.x0, a.x1, b.x0, b.x1), [z, Z] = ax(a.z0, a.z1, b.z0, b.z1); return [x, z, X, Z]; };
const inset = (p, x, z, m) => { const mx = Math.min(m, (p.x1 - p.x0) / 2), mz = Math.min(m, (p.z1 - p.z0) / 2); return [clamp(x, p.x0 + mx, p.x1 - mx), clamp(z, p.z0 + mz, p.z1 - mz)]; };
// 跳ぶ弧の途中で、体がどこにも当たらないか。踏み切る台・乗る台そのものは除く
export function arcFree(ax, ay, az, bx, by, bz) { const D = Math.hypot(bx - ax, bz - az), up = by >= ay - .12, top = Math.max(ay, by) + .03, has = (o, x, z) => { const dx = x - o.x, dz = z - o.z; return o.r ? Math.hypot(dx, dz) < o.r + .10 : Math.abs(dx * o.c - dz * o.s) < o.hx + .10 && Math.abs(dx * o.s + dz * o.c) < o.hz + .10; }, own = o => (o.y1 <= top && (has(o, ax, az) || has(o, bx, bz))) || (up && o.y1 <= by + .03 && has(o, bx, bz));
  for (let i = 1; i < 12; i++) { const t = i / 12, y = up ? ay + (by - ay) * Math.min(1, t * 1.7) + .10 * Math.sin(t * Math.PI) : ay + (by - ay) * t * t + .05 * Math.sin(t * Math.PI), e = up ? (by - ay > .5 ? Math.max(0, t * 1.6 - .6) * .55 + t * .45 : t) : t, x = ax + (bx - ax) * e, z = az + (bz - az) * e; if (hit(x, z, y + .09, y + .30, .085, false, own) > 0) return false; } return true; }
// 二つの足場（null は地面）の継ぎ目。歩く線の上で、足もとが途切れないか。返り値は、猫の一歩ぶん（12cm）の間にある最大の段差。歩けなければ 9
const seam = (p, q, a, b) => { const L = hyp(a[0], a[1], b[0], b[1]), n = Math.max(1, Math.ceil(L / .02)), H = []; let gap = 0, m = 0; const wide = p && q && Math.abs(surfY(p, ...a) - surfY(q, ...b)) < .10 ? 12 : 4; /* 同じ高さなら、歩幅に収まる隙間（24cmまで）はまたぐ */ for (let i = 0; i <= n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n; let h = p && q ? -1e9 : ground(x, z); for (const o of [p, q]) if (o) h = Math.max(h, topAt(o, x, z)); if (h < -1e8) { if (++gap > wide || !i) return 9; h = H[i - 1]; } else gap = 0; H.push(h); for (let k = 1; k <= 6 && k <= i; k++) m = Math.max(m, Math.abs(h - H[i - k])); } const top = Math.max(...H) + .03; for (let i = 0; i <= n; i += 3) { const x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n; if (hit(x, z, H[i] + .10, H[i] + .32, .075, false, o => o.y1 <= top || (o.r && o.y1 <= top + .15 && [p, q].some(k => k?.hm && Math.hypot(o.x - (k.x0 + k.x1) / 2, o.z - (k.z0 + k.z1) / 2) < o.r))) > 0) return 9; } return m; };
const room = (p, x, z) => { const y = surfY(p, x, z); return hit(x, z, y + .06, y + .30, .07) <= 0; };
export function buildSurf(plats) {
  S = plats.filter(p => !p.floor); S.forEach((p, i) => { p.id = i; p.links = []; p.gnd = []; });
  const pts = (p, q) => { // 近い縁を数か所ためす
    const [ax, az, bx, bz] = near(p, q), L = [[ax, az, bx, bz]]; const ox = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0), oz = Math.min(p.z1, q.z1) - Math.max(p.z0, q.z0); for (const f of [-.32, .32]) { if (ox > .6) L.push([ax + ox * f, az, bx + ox * f, bz]); if (oz > .6) L.push([ax, az + oz * f, bx, bz + oz * f]); } return L; };
  for (const p of S) for (const q of S) { if (p === q || p.x0 > q.x1 + 2 || q.x0 > p.x1 + 2 || p.z0 > q.z1 + 2 || q.z0 > p.z1 + 2) continue; for (const [ax, az, bx, bz] of pts(p, q)) { const d = Math.hypot(ax - bx, az - bz); if (d > 1.9) continue; const a = inset(p, ax, az, .15), b = inset(q, bx, bz, .17), ya = surfY(p, ...a), yb = surfY(q, ...b), dh = yb - ya; if (Math.abs(dh) > 2.5 || (d < .01 && Math.abs(dh) > .12)) continue; if (!room(p, ...a) || !room(q, ...b) || !arcFree(a[0], ya, a[1], b[0], yb, b[1])) continue; p.links.push({ nc: !!q.hm, st: Math.abs(dh) < .5 ? seam(p, q, a, b) : 9, to: q, a, b, ya, yb, dh, D: Math.hypot(a[0] - b[0], a[1] - b[1]) }); break; } }
  for (const p of S) { const c = []; const side = (x, z, nx, nz) => { const X = clamp(x, p.x0, p.x1), Z = clamp(z, p.z0, p.z1), y = surfY(p, X, Z), b = inset(p, x, z, .16); if (!room(p, ...b)) return; for (const o of [.46, .62, .80, 1.0]) { const gx = x + nx * o, gz = z + nz * o, g = ground(gx, gz), dh = y - g; if (dh < .12 || dh > 2.5) { if (o < .5 && dh < .12) return; continue; } if (hit(gx, gz, g + .13, g + .42, .15) > 0 || blocked(gx, gz) && !((f => f && Math.hypot(f[0] - gx, f[1] - gz) < .8 && direct(gx, gz, ...f))(freeNear(gx, gz, 1)))) continue; const f = freeNear(gx, gz, 1); if (!f || !linked(...f) || !arcFree(gx, g, gz, b[0], y, b[1]) || !arcFree(b[0], y, b[1], gx, g, gz)) continue; c.push({ nc: !!p.hm, st: o < (p.hm ? 1.1 : .5) && dh < .5 ? seam(null, p, [gx, gz], b) : 9, g: [gx, gz], n: [nx, nz], gy: g, b, y, dh, o }); return; } };
    const st = p.small ? 9 : 1.2, nx = Math.max(1, Math.round((p.x1 - p.x0) / st)), nz = Math.max(1, Math.round((p.z1 - p.z0) / st)); for (let i = 0; i < nx; i++) { const x = p.x0 + (i + .5) * (p.x1 - p.x0) / nx; side(x, p.z0, 0, -1); side(x, p.z1, 0, 1); } for (let i = 0; i < nz; i++) { const z = p.z0 + (i + .5) * (p.z1 - p.z0) / nz; side(p.x0, z, -1, 0); side(p.x1, z, 1, 0); } p.gnd = c; }
  return S;
}
// その跳躍力でたどり着ける足場の集合
// 上がれても降りられない所には行かない
export const downTo = l => { const nr = l.o < .5 ? Math.max(0, .12 - .10 * l.dh) : 0; return [l.g[0] - l.n[0] * nr, l.g[1] - l.n[1] * nr]; };
export function reach(cat, V) { const E = new Set(); for (const p of S) if (p.gnd.some(l => canStep(cat, l) || canJump(cat, V, -l.dh, hyp(...downTo(l), ...l.b)))) E.add(p); for (let n = 1; n;) { n = 0; for (const p of S) if (!E.has(p) && p.links.some(l => E.has(l.to) && (canStep(cat, l) || canJump(cat, V, l.dh, l.D, l.nc)))) { E.add(p); n++; } }
  const R = new Set(), Q = []; for (const p of S) if (E.has(p) && p.gnd.some(l => canStep(cat, l) || canJump(cat, V, l.dh, hyp(...l.g, ...l.b), l.nc))) { R.add(p); Q.push(p); } while (Q.length) for (const l of Q.pop().links) if (!R.has(l.to) && E.has(l.to) && (canStep(cat, l) || canJump(cat, V, l.dh, l.D, l.nc))) { R.add(l.to); Q.push(l.to); } return R; }
// 今いる場所→目的地。返り値は [walk/jump] の列。行けなければ null
export function route(cat, V, from, x0, z0, goal, gx, gz, ban, ok) {
  if (!from && !goal) return [{ ground: true, x: gx, z: gz }];
  const cost = (j, dh) => j.walk ? .2 : 1.2 + 7 * Math.max(0, j.r - .55) + (dh < -1.3 ? 1.5 : 0), Q = [], best = new Map(), push = (k, c, n) => { if ((best.get(k) ?? 1e9) <= c) return; best.set(k, c); Q.push({ k, c, h: c + (goal && !n.done ? hyp(n.x, n.z, gx, gz) * .5 : 0), ...n }); };
  const fromG = (x, z, c, prev) => { for (const p of S) { if ((ok && !ok.has(p)) || (!goal && hyp(p.x0, p.z0, x, z) > 40) || (goal && hyp(clamp(gx, p.x0, p.x1), clamp(gz, p.z0, p.z1), gx, gz) > 13)) continue; for (const l of p.gnd) { if (ban?.has(l)) continue; const j = canStep(cat, l) ? WALK : canJump(cat, V, l.dh, hyp(...l.g, ...l.b), l.nc); if (!j) continue; push('s' + p.id, c + hyp(x, z, ...l.g) * .5 + cost(j, l.dh), { p, x: l.b[0], z: l.b[1], prev, step: [{ ground: true, x: l.g[0], z: l.g[1], n: l.n }, { jump: !j.walk, walk: j.walk, on0: null, from: l.g, to: p, x: l.b[0], z: l.b[1], y: l.y, j, link: l }] }); } } };
  if (from) push('s' + from.id, 0, { p: from, x: x0, z: z0, prev: null, step: [] }); else fromG(x0, z0, 0, null);
  let n = 0; while (Q.length && n++ < 1500) { let bi = 0; for (let i = 1; i < Q.length; i++) if (Q[i].h < Q[bi].h) bi = i; const u = Q.splice(bi, 1)[0]; if (u.c > best.get(u.k)) continue;
    if (u.done) { const R = []; let q = u; while (q) { R.unshift(...q.step); q = q.prev; } return R; }
    if (u.p) { if (u.p === goal) push('END', u.c + hyp(u.x, u.z, gx, gz) * .8, { done: true, prev: u, step: [{ on: u.p, x: gx, z: gz }] });
      for (const l of u.p.links) { if (ban?.has(l) || (ok && !ok.has(l.to))) continue; const j = canStep(cat, l) ? WALK : canJump(cat, V, l.dh, l.D, l.nc); if (!j) continue; push('s' + l.to.id, u.c + hyp(u.x, u.z, ...l.a) * .8 + cost(j, l.dh), { p: l.to, x: l.b[0], z: l.b[1], prev: u, step: [{ on: u.p, x: l.a[0], z: l.a[1] }, { jump: !j.walk, walk: j.walk, on0: u.p, from: l.a, to: l.to, x: l.b[0], z: l.b[1], y: l.yb, j, link: l }] }); }
      if (!goal || from) for (const l of u.p.gnd) { if (ban?.has(l)) continue; const dr = l.dh, wk = canStep(cat, l), [X, Z] = wk ? l.g : downTo(l), D = hyp(X, Z, ...l.b), j = wk ? WALK : canJump(cat, V, -dr, D); if (!j) continue; const c = u.c + hyp(u.x, u.z, ...l.b) * .8 + cost(j, -dr), st = [{ on: u.p, x: l.b[0], z: l.b[1] }, { jump: !wk, walk: wk, on0: u.p, from: l.b, to: null, x: X, z: Z, y: ground(X, Z), j, link: l }]; if (!goal) push('END', c + hyp(X, Z, gx, gz) * .5, { done: true, prev: u, step: [...st, { ground: true, x: gx, z: gz }] }); else if (!u.g) push('g' + u.p.id, c, { ground: true, x: X, z: Z, prev: u, step: st }); } }
    else if (u.ground) fromG(u.x, u.z, u.c, u); }
  return null;
}
