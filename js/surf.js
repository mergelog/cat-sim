// 高さのある足場（塀・物置・庇・屋根・岩…）と、猫ごとの跳躍力で通れる道筋
import { clamp } from './util.js';
import { ground, blocked, freeNear, inBox, linked } from './nav.js';
const G = 9.81;
// 最大の踏切速度(m/s)。成猫18匹の実測 2.86〜4.11（Harris & Steudel 2002）の範囲で、脂肪は下げ、後ろ脚の長さは上げる
export const jumpV = c => { const b = c.body, t = c.temper; return clamp(3.50 - .46 * Math.max(0, b.fat) - .12 * Math.max(0, -b.fat - .4) + 1.05 * (b.leg - 1) + .30 * (t.play - .5) - (t.lazy > .85 ? .30 : 0), 2.45, 4.05); };
export const dropMax = c => clamp(1.0 + (jumpV(c) - 2.4) * .95, 1.0, 2.45);
// 高低差dhと水平距離Dを跳ぶのに要る初速。脚の伸び切りと着地時のしゃがみぶん（体格比例）を差し引く
export function jumpNeed(S, dh, D, climb) { const rise = dh - (climb ? .57 : .22) * S; let best = null; for (let m = .03; m < .7; m += .04) { const e = Math.max(rise, 0) + m, end = e - rise, vy = Math.sqrt(2 * G * e), T = vy / G + Math.sqrt(2 * Math.max(end, 0) / G), vx = Math.max(.12, D) / T, v = Math.hypot(vx, vy); if (!best || v < best.v) best = { v, vx, vy, T, rise, climb: !!climb }; } return best; }
export function canJump(c, V, dh, D) { const S = c.body.size * (.55 + .45 * c.body.leg); if (dh < -.12) { const t = Math.sqrt(2 * Math.max(.02, -dh) / G), v = D / Math.max(t, .16); return v > V * .8 ? null : { down: true, r: Math.max(-dh / dropMax(c), v / V), v }; } let j = jumpNeed(S, dh, D, false); if (j.v < V * .90) return { ...j, r: j.v / V }; if (dh > .40) { j = jumpNeed(S, dh, D, true); if (j.v < V * .97) return { ...j, r: Math.max(.82, j.v / V) }; } return null; }

export const surfY = (p, x, z) => { const r = p.roof; if (!r) return p.y; const h = r.top - Math.abs(z - r.zc) * r.k; return Math.abs(z - r.zc) < .13 ? Math.max(h, r.top + .13) : h; };
export const inside = (p, x, z, m = 0) => x > p.x0 - m && x < p.x1 + m && z > p.z0 - m && z < p.z1 + m;
let S = [];
const near = (a, b) => { // 二つの矩形の最も近い縁どうし
  const ax = (a0, a1, b0, b1) => { const lo = Math.max(a0, b0), hi = Math.min(a1, b1); if (hi > lo) { const m = (lo + hi) / 2; return [m, m]; } return a1 <= b0 ? [a1, b0] : [a0, b1]; }; const [x, X] = ax(a.x0, a.x1, b.x0, b.x1), [z, Z] = ax(a.z0, a.z1, b.z0, b.z1); return [x, z, X, Z]; };
const inset = (p, x, z, m) => { const mx = Math.min(m, (p.x1 - p.x0) / 2), mz = Math.min(m, (p.z1 - p.z0) / 2); return [clamp(x, p.x0 + mx, p.x1 - mx), clamp(z, p.z0 + mz, p.z1 - mz)]; };
export function buildSurf(plats) {
  S = plats.filter(p => !p.floor); S.forEach((p, i) => { p.id = i; p.links = []; p.gnd = []; });
  for (const p of S) for (const q of S) { if (p === q) continue; const [ax, az, bx, bz] = near(p, q), d = Math.hypot(ax - bx, az - bz); if (d > 1.9) continue; const a = inset(p, ax, az, .10), b = inset(q, bx, bz, .16), ya = surfY(p, ...a), yb = surfY(q, ...b), dh = yb - ya, over = d < .01; if (Math.abs(dh) > 2.5 || (over && Math.abs(dh) < .05 && p === q)) continue; const mx = (ax + bx) / 2, mz = (az + bz) / 2, my = Math.max(ya, yb) + .22; if (inBox(mx, my, mz)) continue; if (over && dh < 0 && !(q.x1 - q.x0 > .3)) { } p.links.push({ to: q, a, b, ya, yb, dh, D: Math.hypot(a[0] - b[0], a[1] - b[1]) }); }
  for (const p of S) { const c = []; const side = (x, z, nx, nz) => { const y = surfY(p, clamp(x, p.x0, p.x1), clamp(z, p.z0, p.z1)), gx = x + nx * .42, gz = z + nz * .42, g = ground(gx, gz), dh = y - g; if (dh < .12 || dh > 2.5 || inBox(gx, g + .25, gz)) return; const f = freeNear(gx, gz, 2); if (!f || Math.hypot(f[0] - gx, f[1] - gz) > 1.6 || !linked(...f)) return; c.push({ g: [gx, gz], n: [nx, nz], gy: g, b: inset(p, x, z, .16), y, dh }); };
    const st = 1.4, nx = Math.max(1, Math.round((p.x1 - p.x0) / st)), nz = Math.max(1, Math.round((p.z1 - p.z0) / st)); for (let i = 0; i < nx; i++) { const x = p.x0 + (i + .5) * (p.x1 - p.x0) / nx; side(x, p.z0, 0, -1); side(x, p.z1, 0, 1); } if (p.along !== 'x' || true) for (let i = 0; i < nz; i++) { const z = p.z0 + (i + .5) * (p.z1 - p.z0) / nz; side(p.x0, z, -1, 0); side(p.x1, z, 1, 0); } p.gnd = c; }
  return S;
}
// その跳躍力でたどり着ける足場の集合
export function reach(cat, V) { const R = new Set(), Q = []; for (const p of S) if (p.gnd.some(l => canJump(cat, V, l.dh, Math.hypot(l.g[0] - l.b[0], l.g[1] - l.b[1])))) { R.add(p); Q.push(p); } while (Q.length) for (const l of Q.pop().links) if (!R.has(l.to) && canJump(cat, V, l.dh, l.D)) { R.add(l.to); Q.push(l.to); } return R; }
const hyp = (a, b, c, d) => Math.hypot(a - c, b - d);
// 今いる場所→目的地。返り値は [walk/jump] の列。行けなければ null
export function route(cat, V, from, x0, z0, goal, gx, gz, ban) {
  if (!from && !goal) return [{ ground: true, x: gx, z: gz }];
  const cost = (j, dh) => 1.2 + 7 * Math.max(0, j.r - .55) + (dh < -1.3 ? 1.5 : 0), Q = [], best = new Map(), push = (k, c, n) => { if ((best.get(k) ?? 1e9) <= c) return; best.set(k, c); Q.push({ k, c, h: c + (goal && !n.done ? hyp(n.x, n.z, gx, gz) * .5 : 0), ...n }); };
  const fromG = (x, z, c, prev) => { for (const p of S) { if ((!goal && hyp(p.x0, p.z0, x, z) > 40) || (goal && hyp(clamp(gx, p.x0, p.x1), clamp(gz, p.z0, p.z1), gx, gz) > 13)) continue; for (const l of p.gnd) { if (ban?.has(l)) continue; const j = canJump(cat, V, l.dh, hyp(...l.g, ...l.b)); if (!j) continue; push('s' + p.id, c + hyp(x, z, ...l.g) * .5 + cost(j, l.dh), { p, x: l.b[0], z: l.b[1], prev, step: [{ ground: true, x: l.g[0], z: l.g[1], n: l.n }, { jump: true, to: p, x: l.b[0], z: l.b[1], y: l.y, j, link: l }] }); } } };
  if (from) push('s' + from.id, 0, { p: from, x: x0, z: z0, prev: null, step: [] }); else fromG(x0, z0, 0, null);
  let n = 0; while (Q.length && n++ < 1500) { let bi = 0; for (let i = 1; i < Q.length; i++) if (Q[i].h < Q[bi].h) bi = i; const u = Q.splice(bi, 1)[0]; if (u.c > best.get(u.k)) continue;
    if (u.done) { const R = []; let q = u; while (q) { R.unshift(...q.step); q = q.prev; } return R; }
    if (u.p) { if (u.p === goal) push('END', u.c + hyp(u.x, u.z, gx, gz) * .8, { done: true, prev: u, step: [{ on: u.p, x: gx, z: gz }] });
      for (const l of u.p.links) { if (ban?.has(l)) continue; const j = canJump(cat, V, l.dh, l.D); if (!j) continue; push('s' + l.to.id, u.c + hyp(u.x, u.z, ...l.a) * .8 + cost(j, l.dh), { p: l.to, x: l.b[0], z: l.b[1], prev: u, step: [{ on: u.p, x: l.a[0], z: l.a[1] }, { jump: true, to: l.to, x: l.b[0], z: l.b[1], y: l.yb, j, link: l }] }); }
      if (!goal || from) for (const l of u.p.gnd) { if (ban?.has(l)) continue; const dr = l.dh, D = .34 + .20 * Math.sqrt(dr), j = canJump(cat, V, -dr, D); if (!j) continue; const X = l.g[0] + l.n[0] * (D - .30), Z = l.g[1] + l.n[1] * (D - .30), c = u.c + hyp(u.x, u.z, ...l.b) * .8 + cost(j, -dr), st = [{ on: u.p, x: l.b[0], z: l.b[1] }, { jump: true, to: null, x: X, z: Z, y: ground(X, Z), j, link: l }]; if (!goal) push('END', c + hyp(X, Z, gx, gz) * .5, { done: true, prev: u, step: [...st, { ground: true, x: gx, z: gz }] }); else if (!u.g) push('g' + u.p.id, c, { ground: true, x: X, z: Z, prev: u, step: st }); } }
    else if (u.ground) fromG(u.x, u.z, u.c, u); }
  return null;
}
