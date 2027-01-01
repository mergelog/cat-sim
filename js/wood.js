// 爪とぎのできる木の場所。描いた部品のうち木でできたもの（幹・杭・柱・板塀・板壁・縁台）と、木の床を探しておく
import { solids, hit, segFree } from './solid.js';
import { ground, blocked, freeNear, linked } from './nav.js';
import { surface } from './catsound.js';
import { surfY } from './surf.js';
import { clamp, TAU } from './util.js';
const G = new Map(), CELL = 8, key = (x, z) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);
export const woods = [];
const SOFT = new Set(['ledge', 'crate']), house = (x, z) => Math.abs(x - 83.5) < 4.2 && Math.abs(z - 85.4) < 3.3; // 天面が布張りの棚や箱
const ST = .30; // 標準の猫が木の前に立つ距離
// 木の前に、体を起こしても何にも当たらない余地があるか
const stand = (x, z, ux, uz, own, top) => { // ux,uz：猫の向き（木へ向かう）
  const sx = x - ux * ST, sz = z - uz * ST, g = ground(sx, sz), G0 = (a, b) => ground(x - ux * a + uz * b, z - uz * a - ux * b); for (const [a, b] of [[.12, 0], [.45, 0], [.45, .07], [.45, -.07], [.2, .06], [.2, -.06]]) if (Math.abs(G0(a, b) - g) > .035) return null;
  const not = o => o === own; if (hit(sx, sz, g + .03, g + .62, .17, true, not) > 0 || hit(x - ux * .10, z - uz * .10, g + .05, g + .72, .085, true, not) > 0 || hit(x - ux * .50, z - uz * .50, g + .03, g + .4, .13, true, not) > 0) return null;
  let pre = null; for (const e of [.72, .85, 1.0, 1.2]) { const p = [x - ux * e, z - uz * e]; if (!blocked(...p)) { pre = p; break; } } if (!pre || Math.abs(ground(...pre) - g) > .08 || !segFree(pre[0], pre[1], sx, sz, g + .05, g + .38, .09)) return null; const f = freeNear(...pre, 1); if (!f || !linked(...f)) return null; return g; };
const add = s => { const near = (G.get(key(s.x, s.z)) || []); if (near.some(q => q.kinds[0] === s.kinds[0] && Math.hypot(q.x - s.x, q.z - s.z) < 1.6)) return; s.type = 'scratch'; s.gen = true; woods.push(s); near.push(s); G.set(key(s.x, s.z), near); };
export function buildWoods(plats) {
  woods.length = 0; G.clear();
  for (const o of solids) { if (!o.wd || o.ghost) continue; const g = ground(o.x, o.z, o.y0 + .5);
    if (o.r) { if (o.r < .055 || o.r > .6 || o.y1 < g + .9 || o.y0 > g + .06) continue; for (let i = 0, n = 0; i < 8 && n < 1; i++) { const a = (i * 3 % 8) / 8 * TAU + o.x, ux = Math.sin(a), uz = Math.cos(a), x = o.x - ux * o.r, z = o.z - uz * o.r, y = stand(x, z, ux, uz, o); if (y == null || o.y1 < y + .9) continue; n++; add({ x: o.x, z: o.z, yaw: Math.atan2(ux, uz), post: { x: o.x, z: o.z, r: o.r }, kinds: o.r < .30 ? ['scratchPost', 'scratchHug', 'scratchLow'] : ['scratchPost', 'scratchLow'] }); } continue; }
    for (const [lx, lz, h, w] of [[0, 1, o.hz, o.hx], [0, -1, o.hz, o.hx], [1, 0, o.hx, o.hz], [-1, 0, o.hx, o.hz]]) { if (w < .10) continue; const nx = lx * o.c + lz * o.s, nz = -lx * o.s + lz * o.c, tx = -nz, tz = nx, n = Math.max(1, Math.min(8, Math.round(w * 2 / 1.9))); for (let i = 0; i < n; i++) { const t = ((i + .5) / n * 2 - 1) * (w - Math.min(w, .10)), x = o.x + nx * h + tx * t, z = o.z + nz * h + tz * t, gg = ground(x + nx * ST, z + nz * ST), top = o.y1 - gg, bot = o.y0 - gg;
      if (top > .85 && bot < .22) { const y = stand(x, z, -nx, -nz, o); if (y != null) add({ x, z, yaw: Math.atan2(-nx, -nz), post: { x, z, r: 0, nx, nz }, kinds: ['scratchPost', 'scratchLow'] }); }
      else if (!house(o.x, o.z) && top > .20 && top < .47 && w > .16 && h > .09 && hit(x - nx * .09, z - nz * .09, o.y1 + .02, o.y1 + .42, .07, true, q => q === o) <= 0) { const y = stand(x, z, -nx, -nz, o); if (y != null) add({ x, z, yaw: Math.atan2(-nx, -nz), post: { x, z, r: 0, nx, nz, y: o.y1 }, kinds: ['scratchEdge'] }); } } } }
  // 木の床：縁側・デッキ・木の橋・猫の家の床
  const free = (x, z, y, yaw, p) => { const s = Math.sin(yaw), c = Math.cos(yaw); for (const d of [-.30, -.1, .12, .34]) { const X = x + s * d, Z = z + c * d; if (p && (X < p.x0 + .05 || X > p.x1 - .05 || Z < p.z0 + .05 || Z > p.z1 - .05)) return false; if (!p && Math.abs(ground(X, Z) - y) > .01) return false; if (hit(X, Z, y + .03, y + .38, .11, true) > 0) return false; } return true; };
  const floor = (x0, z0, x1, z1, p) => { const nx = clamp(Math.round((x1 - x0) / 1.8), 1, 8), nz = clamp(Math.round((z1 - z0) / 1.8), 1, 8); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = x0 + (i + .5) / nx * (x1 - x0), z = z0 + (j + .5) / nz * (z1 - z0), up = p && !p.floor, y = up ? surfY(p, x, z) : ground(x, z); if (surface(up ? p : null, x, z, y) !== 'wood' && !(p?.floor && p.type === 'bridge' && p.z0 < 0)) continue; if (!up && !(f => f && linked(...f))(freeNear(x, z, 1))) continue; for (let k = 0; k < 4; k++) { const yaw = (k + (x1 - x0 > z1 - z0 ? 1 : 0)) * Math.PI / 2; if (free(x, z, y, yaw, up ? p : null)) { add({ x, z, yaw, plat: up ? p : undefined, kinds: ['scratchFloor'] }); break; } } } };
  for (const p of plats) { if (p.roof || p.hm || p.along || p.small || SOFT.has(p.type)) continue; floor(p.x0, p.z0, p.x1, p.z1, p); } floor(83.5 - 3.6, 85.4 - 2.7, 83.5 + 3.6, 85.4 + 2.7, null); return woods;
}
// 足もとが木の床で、前足を伸ばせるだけの余地がある（その場で始められる）か
export const woodFloor = a => { const p = a.plat, y = a.pos.y, s = Math.sin(a.yaw), c = Math.cos(a.yaw); if (p && (p.roof || p.hm || p.along || p.small || SOFT.has(p.type))) return false; for (const [d, e] of [[-.26, 0], [0, 0], [.20, .07], [.20, -.07], [.36, .06], [.36, -.06]]) { const x = a.pos.x + (s * d + c * e) * a.S, z = a.pos.z + (c * d - s * e) * a.S; if (surface(p, x, z, y) !== 'wood') return false; if (p ? x < p.x0 + .04 || x > p.x1 - .04 || z < p.z0 + .04 || z > p.z1 - .04 : Math.abs(ground(x, z) - y) > .012) return false; if (d && hit(x, z, y + .03, y + .36, .06, true) > 0) return false; } return true; };
export const woodsNear = (x, z, R) => { const L = [], n = Math.ceil(R / CELL), i0 = Math.floor(x / CELL), j0 = Math.floor(z / CELL); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const s of G.get((i0 + i) * 4096 + j0 + j) || []) { const d = Math.hypot(s.x - x, s.z - z); if (d < R) L.push([d, s]); } return L.sort((a, b) => a[0] - b[0]).map(q => q[1]); };
