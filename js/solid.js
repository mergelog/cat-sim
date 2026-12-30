// 当たり判定。描いた部品（箱・円柱・木・岩）の一つ一つを、向きつきの立体として登録する
import { clamp } from './util.js';
export const solids = []; const map = new Map(), step = new Map(), key = (i, j) => (i + 2048) * 4096 + j + 2048, NONE = [];
export const addBox = (x, z, hx, hz, ry, y0, y1, o = {}) => { const c = Math.cos(ry), s = Math.sin(ry), ex = Math.abs(c) * hx + Math.abs(s) * hz, ez = Math.abs(s) * hx + Math.abs(c) * hz; solids.push({ x, z, hx, hz, c, s, y0, y1, r: 0, ex, ez, ...o }); };
export const addCyl = (x, z, r, y0, y1, o = {}) => { solids.push({ x, z, r, y0, y1, ex: r, ez: r, ...o }); };
const put = (m, o, pad) => { for (let i = Math.floor(o.x - o.ex - pad); i <= Math.floor(o.x + o.ex + pad); i++) for (let j = Math.floor(o.z - o.ez - pad); j <= Math.floor(o.z + o.ez + pad); j++) { const k = key(i, j); let l = m.get(k); if (!l) m.set(k, l = []); l.push(o); } };
export const near = (x, z) => map.get(key(Math.floor(x), Math.floor(z))) || NONE;
// 地形の高さが決まってから、またげる段（足場になる）・足だけがよける小物・壁、に分ける
export function seal(height) { map.clear(); step.clear(); for (const o of solids) { const g = height(o.x, o.z), top = o.y1 - g, m = o.r || Math.min(o.hx, o.hz); if (top < .015 || o.ghost) continue; if (top <= .19 && o.y0 < g + .1) { if ((m >= .15 || o.walk) && !o.low) { o.step = true; put(step, o, 0); continue; } o.low = true; } put(map, o, .55); } }
const within = (o, x, z, p = 0) => { const dx = x - o.x, dz = z - o.z; if (o.r) return dx * dx + dz * dz < (o.r + p) ** 2; return Math.abs(dx * o.c - dz * o.s) < o.hx + p && Math.abs(dx * o.s + dz * o.c) < o.hz + p; };
export const stepTop = (x, z, h) => { const l = step.get(key(Math.floor(x), Math.floor(z))); if (l) for (const o of l) if (o.y1 > h && within(o, x, z)) h = o.y1; return h; };
// 半径r・高さy0..y1の柱が、立体に食い込む深さと、抜け出す向き
export const out = { x: 0, z: 0, d: 0, o: null };
export function hit(x, z, y0, y1, r, feet = false, skip = null) { out.d = 0; out.o = null; for (const o of near(x, z)) { if (o.y1 <= y0 || o.y0 >= y1 || (o.low && !feet) || (skip && skip(o))) continue; const dx = x - o.x, dz = z - o.z; let nx, nz, d;
    if (o.r) { const L = Math.hypot(dx, dz); d = o.r + r - L; if (d <= out.d) continue; if (L < 1e-5) { nx = 1; nz = 0; } else { nx = dx / L; nz = dz / L; } }
    else { const u = dx * o.c - dz * o.s, v = dx * o.s + dz * o.c, a = Math.abs(u) - o.hx, b = Math.abs(v) - o.hz; if (a >= r || b >= r) continue; let U = 0, V = 0; if (a > 0 && b > 0) { const L = Math.hypot(a, b); d = r - L; if (d <= out.d) continue; U = Math.sign(u) * a / (L || 1); V = Math.sign(v) * b / (L || 1); } else if (a > b) { d = r - a; U = Math.sign(u) || 1; } else { d = r - b; V = Math.sign(v) || 1; } if (d <= out.d) continue; nx = U * o.c + V * o.s; nz = -U * o.s + V * o.c; }
    out.d = d; out.x = nx * d; out.z = nz * d; out.o = o; } return out.d; }
export const inSolid = (x, y, z) => { for (const o of near(x, z)) if (!o.low && y > o.y0 && y < o.y1 && within(o, x, z)) return true; return false; };
// まっすぐ通り抜けられるか
export function segFree(x0, z0, x1, z1, y0, y1, r = .06, feet = false) { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / .08)); for (let i = 0; i <= n; i++) if (hit(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n, y0, y1, r, feet) > 0) return false; return true; }
