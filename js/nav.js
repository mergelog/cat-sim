// 0.5m格子の経路探索と足もとの高さ
import { height, inWater, W, HW, maskAt, normalAt } from './terrain.js';
import { solids, stepTop, hit, segFree, inSolid } from './solid.js';
import * as THREE from 'three';
const Q = .5, N = W / Q, B = new Uint8Array(N * N), G = new Float32Array(N * N), F = new Int32Array(N * N), ST = new Int32Array(N * N), PV = new Uint8Array(N * N).fill(255), C2 = new Float32Array(N * N); let stamp = 0, floors = [], boxes = [];
const id = (x, z) => { const i = Math.floor((x + HW) / Q), j = Math.floor((z + HW) / Q); return i < 1 || j < 1 || i >= N - 1 || j >= N - 1 ? -1 : j * N + i; }, cx = k => (k % N + .5) * Q - HW, cz = k => ((k / N | 0) + .5) * Q - HW;
const can = new Map(), M = .20; // M:体の幅ぶんの余白
export function buildNav(town, canopy) {
  for (const c of canopy) for (let a = Math.floor((c[0] - c[2]) / 8); a <= (c[0] + c[2]) / 8; a++) for (let b = Math.floor((c[1] - c[2]) / 8); b <= (c[1] + c[2]) / 8; b++) { const k = a * 4096 + b; can.has(k) || can.set(k, []); can.get(k).push(c); }
  floors = town.plats.filter(p => p.floor); boxes = town.boxes; const n = new THREE.Vector3(), R = 1 / Q;
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const x = i + .5 - HW, z = j + .5 - HW; let b = inWater(x, z) > -.03 || height(x, z) < .12 ? 1 : 0; if (!b && z < -40) { normalAt(x, z, n, 1); if (n.y < .66) b = 1; } if (b) for (let u = 0; u < R; u++) for (let v = 0; v < R; v++) B[(j * R + u) * N + i * R + v] = 1; }
  const cells = (x0, z0, x1, z1, f) => { for (let j = Math.max(1, Math.floor((z0 + HW) / Q)); j <= Math.min(N - 2, Math.floor((z1 + HW) / Q)); j++) for (let i = Math.max(1, Math.floor((x0 + HW) / Q)); i <= Math.min(N - 2, Math.floor((x1 + HW) / Q)); i++) f(j * N + i); };
  for (const p of floors) cells(p.x0 + .15, p.z0 + .15, p.x1 - .15, p.z1 - .15, k => { const x = cx(k), z = cz(k); if (x > p.x0 + .12 && x < p.x1 - .12 && z > p.z0 + .12 && z < p.z1 - .12) B[k] = 0; });
  for (const o of solids) if (!o.step && !o.ghost) { const M1 = o.low && o.r > .09 && o.r < .11 ? .36 : M; cells(o.x - o.ex - M1, o.z - o.ez - M1, o.x + o.ex + M1, o.z + o.ez + M1, k => { if (B[k]) return; const x = cx(k), z = cz(k), g = ground(x, z); if (hit(x, z, g + (o.low ? .015 : .13), g + .46, M1, true) > 0) B[k] = 1; }); }
}
// 集会所から歩いて行ける範囲（地続きかどうか）
let CC = null; export function flood(x, z) { CC = new Uint8Array(N * N); const f = freeNear(x, z), Q = [id(...f)]; CC[Q[0]] = 1; while (Q.length) { const k = Q.pop(), i = k % N, j = k / N | 0; if (i < 2 || j < 2 || i > N - 3 || j > N - 3) continue; for (const m of [k - 1, k + 1, k - N, k + N]) if (!CC[m] && !B[m]) { CC[m] = 1; Q.push(m); } } }
export const linked = (x, z) => { const k = id(x, z); return !CC || (k >= 0 && CC[k] === 1); };
export const inBox = inSolid;
export const blocked = (x, z) => { const k = id(x, z); return k < 0 || B[k] === 1; };
export const ground = (x, z, top = 1e9) => { let h = height(x, z); for (const p of floors) if (p.y < top && x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) h = Math.max(h, p.y); return stepTop(x, z, h); };
// 直線で歩いて行けるか（壁ごしは不可）
export const direct = (x0, z0, x1, z1) => { const g = Math.max(ground(x0, z0), ground(x1, z1)); return Math.abs(ground(x0, z0) - ground(x1, z1)) < .6 && segFree(x0, z0, x1, z1, g + .13, g + .40, .05) && over(x0, z0, x1, z1, g); };
// 皿などの低い物をまたがない。いま触れている場合は、離れる向きなら良い
const over = (x0, z0, x1, z1, g) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / .06)); let p = 0; for (let i = 0; i <= n; i++) { const d = hit(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n, g + .02, g + .12, .09, true); if (i && d > 0 && d > p + 1e-4) return false; p = d; } return true; };
export const freeNear = (x, z, R = 6) => { if (!blocked(x, z)) return [x, z]; let alt = null; for (let r = .3; r <= R; r += r < 2 ? .25 : .6) for (let a = 0; a < 16; a++) { const X = x + Math.cos(a / 16 * 6.283) * r, Z = z + Math.sin(a / 16 * 6.283) * r; if (blocked(X, Z)) continue; const c = [cx(id(X, Z)), cz(id(X, Z))]; if (r > 3 || direct(x, z, ...c)) return c; alt = alt || c; } return alt; };
export const clear = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / .12); for (let i = 1; i < n; i++) if (blocked(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)) return false; return true; };
export function findPath(x0, z0, x1, z1, max = 420000) {
  const a = freeNear(x0, z0), b = freeNear(x1, z1); if (!a || !b) return null; const s = id(...a), e = id(...b); if (s < 0 || e < 0) return null; if (clear(...a, ...b)) return [a, b]; if (CC && CC[s] !== CC[e]) return null;
  stamp++; const ex = e % N, ez = e / N | 0, L0 = Math.hypot(x1 - x0, z1 - z0), far = L0 > 60 ? 1.9 : L0 > 25 ? 1.5 : 1.15, h = k => Math.hypot(k % N - ex, (k / N | 0) - ez) * far, hk = [s], hv = [h(s)]; G[s] = 0; ST[s] = stamp; F[s] = -1; let n = 0;
  const push = (v, k) => { let i = hk.length; hk.push(k); hv.push(v); while (i) { const p = (i - 1) >> 1; if (hv[p] <= v) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; }, pop = () => { const t = hk[0], k = hk.pop(), v = hv.pop(), L = hk.length; if (L) { let i = 0; for (; ;) { let c = i * 2 + 1; if (c >= L) break; if (c + 1 < L && hv[c + 1] < hv[c]) c++; if (v <= hv[c]) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = v; } return t; };
  while (hk.length && n++ < max) { const k = pop(); if (C2[k] === stamp) continue; C2[k] = stamp; if (k === e) { const P = []; let q = e; while (q >= 0) { P.push([cx(q), cz(q)]); q = F[q]; } P.reverse(); P[0] = a; P[P.length - 1] = b; const R = [P[0]]; let i = 0; while (i < P.length - 1) { let j = Math.min(P.length - 1, i + 40); while (j > i + 1 && !clear(...P[i], ...P[j])) j--; R.push(P[j]); i = j; } return R; }
    for (let dj = -1; dj < 2; dj++) for (let di = -1; di < 2; di++) { if (!di && !dj) continue; const m = k + dj * N + di; if (B[m]) continue; if (di && dj && (B[k + di] || B[k + dj * N])) continue; const pv = (PV[m] < 255 ? PV[m] : (PV[m] = maskAt(cx(m), cz(m), 3) > .3 ? 75 : 100)) * .01, g = G[k] + (di && dj ? 1.414 : 1) * pv; if (C2[m] === stamp || (ST[m] === stamp && G[m] <= g)) continue; ST[m] = stamp; G[m] = g; F[m] = k; push(g + h(m), m); } }
  return null;
}
// カメラ用：視線が建物や地形に遮られないか
export function sight(a, b, pad = .12) { const L = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), n = Math.max(6, Math.ceil(L / .15)); for (let i = 0; i <= n; i++) { const t = i / n, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t; if (y < height(x, z) + .06) return t; const cl = can.get(Math.floor(x / 8) * 4096 + Math.floor(z / 8)); if (cl) for (const c of cl) if (y > c[3] && y < c[4] && (x - c[0]) ** 2 + (z - c[1]) ** 2 < c[2] * c[2]) return t; for (const q of boxes) if (x > q.x0 - pad && x < q.x1 + pad && z > q.z0 - pad && z < q.z1 + pad && y > q.y0 && y < q.y1 + .04) return t; if (i && hit(x, z, y - .05, y + .05, .07) > 0) return t; } return 1; }
