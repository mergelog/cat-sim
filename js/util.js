// 共通の数学・乱数・ノイズ（ワーカーからも使う。three.js には依存しない）
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const TAU = Math.PI * 2, DEG = Math.PI / 180;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash3(x, y, z, s = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
const f5 = t => t * t * t * (t * (t * 6 - 15) + 10);
// -1..1 の値ノイズ
export function noise3(x, y, z, s = 0) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  const u = f5(x - X), v = f5(y - Y), w = f5(z - Z);
  const a = lerp(lerp(hash3(X, Y, Z, s), hash3(X + 1, Y, Z, s), u), lerp(hash3(X, Y + 1, Z, s), hash3(X + 1, Y + 1, Z, s), u), v);
  const b = lerp(lerp(hash3(X, Y, Z + 1, s), hash3(X + 1, Y, Z + 1, s), u), lerp(hash3(X, Y + 1, Z + 1, s), hash3(X + 1, Y + 1, Z + 1, s), u), v);
  return lerp(a, b, w) * 2 - 1;
}
export function fbm3(x, y, z, s = 0, o = 4) {
  let a = 0.5, f = 1, r = 0;
  for (let i = 0; i < o; i++) { r += a * noise3(x * f, y * f, z * f, s + i * 17); f *= 2.03; a *= 0.5; }
  return r;
}
export const noise2 = (x, y, s = 0) => noise3(x, y, 0.37, s);
export const fbm2 = (x, y, s = 0, o = 4) => fbm3(x, y, 0.37, s, o);
// セルノイズ：最近点までの距離と二番目、セルID
export function cell3(x, y, z, s = 0) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  let d1 = 9, d2 = 9, id = 0;
  for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) {
    const a = X + i, b = Y + j, c = Z + k;
    const dx = a + hash3(a, b, c, s) - x, dy = b + hash3(a, b, c, s + 1) - y, dz = c + hash3(a, b, c, s + 2) - z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < d1) { d2 = d1; d1 = d; id = hash3(a, b, c, s + 3); } else if (d < d2) d2 = d;
  }
  return [d1, d2, id];
}
export const srgb = hex => [16, 8, 0].map(s => { const c = ((hex >> s) & 255) / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
export const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
