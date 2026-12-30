// 骨格の定義。前 = +Z、上 = +Y、左 = +X。単位はメートル（標準体型の猫）。
// 全ての骨は初期姿勢で回転なし。姿勢計算は pose.js がモデル空間で行う。
export const BONES = ['pelvis', 'sp1', 'sp2', 'sp3', 'chest', 'belly', 'neck1', 'neck2', 'head', 'jaw', 'tng1', 'tng2', 'tng3', 'earL', 'earR', 'eyeL', 'eyeR',
  't0', 't1', 't2', 't3', 't4', 't5', 't6', 't7', 't8',
  ...['FL', 'FR'].flatMap(s => ['scap' + s, 'hum' + s, 'rad' + s, 'paw' + s]),
  ...['BL', 'BR'].flatMap(s => ['fem' + s, 'tib' + s, 'paw' + s]),
  ...['FL', 'FR', 'BL', 'BR'].flatMap(s => [0, 1, 2, 3].flatMap(i => ['toe' + s + i, 'claw' + s + i]))];
export const BI = Object.fromEntries(BONES.map((b, i) => [b, i]));
export const TAILN = 9, JAW_OPEN = 0.34;

// 体型：骨格の太さ(bulk)と脂肪(fat -1..1.5)は別。日本の外猫らしい、首の短い丸い体が基準
export function buildRig(b) {
  const S = b.size, dy = 0.084 * (b.leg - 1), Lh = 1 + dy / 0.178, dz = 0.233 * (b.len - 1), W = 0.45 + 0.55 * b.bulk, fat = b.fat;
  const J = {};
  const put = (n, x, y, z) => { J[n] = [x * S, y * S, z * S]; };
  const tz = z => z + dz * Math.max(0, Math.min(1, (z + 0.125) / 0.233));
  put('pelvis', 0, .204 + dy, -.122); put('sp1', 0, .212 + dy, tz(-.080)); put('sp2', 0, .216 + dy, tz(-.038)); put('sp3', 0, .213 + dy, tz(.006)); put('chest', 0, .206 + dy, tz(.048));
  put('belly', 0, .168 + dy, tz(-.050));
  const nk = b.neck, nz = z => tz(.100) + (z - .100) * nk, ny = y => .208 + (y - .208) * nk;
  put('neck1', 0, .208 + dy, tz(.100)); put('neck2', 0, ny(.225) + dy, nz(.120)); put('head', 0, ny(.243) + dy, nz(.139));
  // 頭部ローカル(mm)→モデル
  const hs = 0.00117 * b.head;
  const H = J.head, hk = hs * S;
  const hp = (x, y, z) => [H[0] + x * hk, H[1] + y * hk, H[2] + z * hk];
  J.jaw = hp(0, -9, 20); J.tng1 = hp(0, -19, 36); J.tng2 = hp(0, -20, 46); J.tng3 = hp(0, -21, 55);
  const flat = b.flat, ez = 48.0 + flat * .5, ex = 17.0 + b.eyeX * 2.0 + (b.eye - 1) * 6 + flat * 1.6, ey = 8.6 + b.eyeY * 2.5 - flat * .5;
  const ear = b.ear, es = .5 + .5 * ear;
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    J['ear' + s] = hp(k * (26 + b.earOut * 4), 24 - b.earOut * 4, 17);
    J['eye' + s] = hp(k * ex, ey, ez);
  }
  const tl = 0.030 * b.tail;
  for (let i = 0; i < TAILN; i++) put('t' + i, 0, .210 + dy - Math.min(i, 2) * .002, -.160 - fat * .006 - i * tl);
  J.tailEnd = [0, J.t8[1], J.t8[2] - tl * S];
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    const x = k * (.0285 * W + Math.max(0, fat) * .004), F = 'F' + s, Bk = 'B' + s, fz = tz(.108) - .108;
    // 前脚の骨の比率は実際の猫に合わせる：肩甲骨は後ろ下がり、上腕骨と橈骨はほぼ同じ長さ、肘は胸の横の後ろ寄り
    put('scap' + F, k * .018 * W, .222 + dy, .071 + fz); put('hum' + F, x, .162 + dy, .111 + fz);
    put('rad' + F, x * 1.03, .037 + .0755 * b.leg, .061 + fz); put('paw' + F, x, .037, .0815 + fz); J['ball' + F] = [x * S, .010 * S, (.097 + fz) * S];
    const hx = k * (.0285 * W + Math.max(0, fat) * .004), h0 = .010, hy = v => h0 + (v - h0) * Lh;
    put('fem' + Bk, hx, hy(.188), -.124); put('tib' + Bk, hx * 1.2, hy(.124), -.083); put('paw' + Bk, hx * 1.08, hy(.076), -.1605); J['ball' + Bk] = [hx * 1.08 * S, .010 * S, -.144 * S];
    for (const f of [F, Bk]) {
      const q = J['ball' + f], pw = S * b.paw * (f[0] === 'F' ? 1 : .92);
      [-1, -.36, .36, 1].forEach((t, i) => {
        const z = (.004 - Math.abs(t) * .0055) * pw;
        J['toe' + f + i] = [q[0] + t * .0104 * pw, q[1] + .001 * S, q[2] + z];
        J['claw' + f + i] = [q[0] + t * .0120 * pw, q[1] + .003 * S, q[2] + z + .0148 * pw];
      });
    }
  }
  const pos = BONES.map(n => J[n]);
  return { J, pos, S, dy, hk, hp, ex, ey, ez, es, eyeR: 10.2 * b.eye, body: b, tl: tl * S, W, my: -5.2 };
}

// 猫の関節が動く範囲（度）。健康な猫の関節可動域の実測値を丸めたもの。どの仕草でも、脚はこの外へは曲がらない
const D = Math.PI / 180;
export const ROM = { shoulder: [52 * D, 166 * D], elbow: [26 * D, 165 * D], wristPalm: 115 * D, wristTuck: 172 * D, wristBack: 40 * D, wristBackFree: 26 * D, supinate: 70 * D, knee: [26 * D, 163 * D], hock: [24 * D, 168 * D], hip: [30 * D, 165 * D], blade: 30 * D, glide: .013, abduct: 48 * D, adduct: 34 * D };
