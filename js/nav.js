// 1m格子の経路探索と足もとの高さ
import { height, inWater, W, HW, maskAt, normalAt } from './terrain.js';
import * as THREE from 'three';
const N = W, B = new Uint8Array(N * N), G = new Float32Array(N * N), F = new Int32Array(N * N), ST = new Int32Array(N * N); let stamp = 0, plats = [], floors = [], boxes = [];
const id = (x, z) => { const i = Math.floor(x + HW), j = Math.floor(z + HW); return i < 1 || j < 1 || i >= N - 1 || j >= N - 1 ? -1 : j * N + i; };
const can = new Map();
export function buildNav(town, trunks, canopy) {
  for (const c of canopy) for (let a = Math.floor((c[0] - c[2]) / 8); a <= (c[0] + c[2]) / 8; a++) for (let b = Math.floor((c[1] - c[2]) / 8); b <= (c[1] + c[2]) / 8; b++) { const k = a * 4096 + b; can.has(k) || can.set(k, []); can.get(k).push(c); }
  plats = town.plats; floors = plats.filter(p => p.floor); boxes = town.boxes; const n = new THREE.Vector3();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = i + .5 - HW, z = j + .5 - HW; let b = inWater(x, z) > -.03 || height(x, z) < .12 ? 1 : 0; if (!b && z < -40) { normalAt(x, z, n, 1); if (n.y < .66) b = 1; } B[j * N + i] = b; }
  const fill = (x0, z0, x1, z1, v, m) => { for (let j = Math.max(1, Math.ceil(z0 - .5 - m + HW)); j <= Math.min(N - 2, Math.floor(z1 - .5 + m + HW)); j++) for (let i = Math.max(1, Math.ceil(x0 - .5 - m + HW)); i <= Math.min(N - 2, Math.floor(x1 - .5 + m + HW)); i++) B[j * N + i] = v; };
  for (const p of floors) fill(p.x0, p.z0, p.x1, p.z1, 0, 0); for (const b of boxes) fill(b.x0, b.z0, b.x1, b.z1, 1, .42); for (const t of trunks) if (t.r > .22) fill(t.x - t.r, t.z - t.r, t.x + t.r, t.z + t.r, 1, .12);
}
// 集会所から歩いて行ける範囲（地続きかどうか）
let CC = null; export function flood(x, z) { CC = new Uint8Array(N * N); const f = freeNear(x, z), Q = [id(...f)]; CC[Q[0]] = 1; while (Q.length) { const k = Q.pop(), i = k % N, j = k / N | 0; if (i < 2 || j < 2 || i > N - 3 || j > N - 3) continue; for (const m of [k - 1, k + 1, k - N, k + N]) if (!CC[m] && !B[m]) { CC[m] = 1; Q.push(m); } } }
export const linked = (x, z) => { const k = id(x, z); return !CC || (k >= 0 && CC[k] === 1); };
export const inBox = (x, y, z) => boxes.some(b => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && y > b.y0 && y < b.y1);
export const blocked = (x, z) => { const k = id(x, z); return k < 0 || B[k] === 1; };
export const ground = (x, z) => { let h = height(x, z); for (const p of floors) if (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) h = Math.max(h, p.y); return h; };
export const freeNear = (x, z, R = 6) => { if (!blocked(x, z)) return [x, z]; for (let r = 1; r <= R; r++) for (let a = 0; a < 16; a++) { const X = x + Math.cos(a / 16 * 6.283) * r, Z = z + Math.sin(a / 16 * 6.283) * r; if (!blocked(X, Z)) return [Math.floor(X) + .5, Math.floor(Z) + .5]; } return null; };
export const clear = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / .4); for (let i = 1; i < n; i++) if (blocked(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n)) return false; return true; };
export function findPath(x0, z0, x1, z1, max = 150000) {
  const a = freeNear(x0, z0), b = freeNear(x1, z1); if (!a || !b) return null; const s = id(...a), e = id(...b); if (s < 0 || e < 0) return null; if (clear(...a, ...b)) return [a, b];
  stamp++; const ex = e % N, ez = e / N | 0, h = k => Math.hypot(k % N - ex, (k / N | 0) - ez), heap = [[h(s), s]]; G[s] = 0; ST[s] = stamp; F[s] = -1; let n = 0;
  const push = v => { let i = heap.push(v) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break;[heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } }, pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (; ;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break;[heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return t; };
  while (heap.length && n++ < max) { const [, k] = pop(); if (k === e) { const P = []; let q = e; while (q >= 0) { P.push([q % N + .5 - HW, (q / N | 0) + .5 - HW]); q = F[q]; } P.reverse(); const R = [P[0]]; let i = 0; while (i < P.length - 1) { let j = Math.min(P.length - 1, i + 24); while (j > i + 1 && !clear(...P[i], ...P[j])) j--; R.push(P[j]); i = j; } return R; }
    for (let dj = -1; dj < 2; dj++) for (let di = -1; di < 2; di++) { if (!di && !dj) continue; const m = k + dj * N + di; if (B[m]) continue; if (di && dj && (B[k + di] || B[k + dj * N])) continue; const pv = 1 - .25 * (maskAt(m % N + .5 - HW, (m / N | 0) + .5 - HW, 3) > .3), g = G[k] + Math.hypot(di, dj) * pv; if (ST[m] === stamp && G[m] <= g) continue; ST[m] = stamp; G[m] = g; F[m] = k; push([g + h(m) * 1.12, m]); } }
  return null;
}
// カメラ用：視線が建物や地形に遮られないか
export function sight(a, b, pad = .12) { const L = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), n = Math.max(6, Math.ceil(L / .22)); for (let i = 0; i <= n; i++) { const t = i / n, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t; if (y < height(x, z) + .06) return t; const cl = can.get(Math.floor(x / 8) * 4096 + Math.floor(z / 8)); if (cl) for (const c of cl) if (y > c[3] && y < c[4] && (x - c[0]) ** 2 + (z - c[1]) ** 2 < c[2] * c[2]) return t; for (const q of boxes) if (x > q.x0 - pad && x < q.x1 + pad && z > q.z0 - pad && z < q.z1 + pad && y > q.y0 && y < q.y1 + .04) return t; } return 1; }
