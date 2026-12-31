// 猫の体を距離関数の合成で彫刻し、非一様格子のサーフェスネットで高密度メッシュにする
import { BI, TAILN, JAW_OPEN, buildRig } from './rig.js';
import { clamp, lerp, smooth, noise3, fbm3, srgb } from './util.js';
import { makeCoat } from './coat.js';

const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };

export function makeShape(b) {
  const rig = buildRig(b), { J, S, hk, hp, dy } = rig, P = [];
  const F = b.fluff * .001 * S, W = b.bulk;
  // --- プリミティブ登録 ---
  const cone = (bone, a, c, r1, r2, k, o = {}) => P.push({ t: 1, bone: BI[bone], a, c, r1, r2, k: k * S, g: 0, ...o });
  const ell = (bone, c, r, k, o = {}) => P.push({ t: 0, bone: BI[bone], a: c, r, k: k * S, g: 0, ...o });
  const at = (n, x = 0, y = 0, z = 0) => [J[n][0] + x * S, J[n][1] + y * S, J[n][2] + z * S];
  const mid = (a, c, t) => [lerp(a[0], c[0], t), lerp(a[1], c[1], t), lerp(a[2], c[2], t)];

  // 胴体：背骨に沿って断面を掃引。脂肪は腹から下と横へつき、痩せると腹が巻き上がる
  const zc = [], tr = [], f1 = Math.max(0, b.fat), f0 = Math.max(0, -b.fat);
  const st = (z, top, bot, w, gw, gh) => { // 背の高さ・腹の高さ・半幅・脂肪の付き方
    const t = top * S - (f0 * gh * .10) * .02 * S, bt = (bot - f1 * gh * .026 + f0 * gh * .030) * S, hw = (w * W + f1 * gw * .027 - f0 * gw * .017) * S;
    zc.push(z); tr.push([(t + bt) / 2 + dy * S, hw + F * .8, (t - bt) / 2 + F * .8]); };
  const Z = n => J[n][2];
  st(Z('pelvis') - .054 * S, .214, .188, .013, .3, .1); // 尻
  st(Z('pelvis') - .036 * S, .230, .158, .033, .5, .2);
  st(Z('pelvis'), .242, .140, .045, .6, .45);
  st(Z('sp1'), .248, .126, .046, .9, .9);
  st(Z('sp2'), .247, .117, .049, 1.0, 1.0);
  st(Z('sp3'), .241, .112, .051, .9, .8);
  st(Z('chest'), .237, .114, .050, .7, .5);
  st(Z('chest') + .034 * S, .237, .126, .046, .6, .35);
  st(Z('neck1'), .235, .145, .040, .5, .3);
  st(Z('neck1') + .022 * S, .236, .168, .030, .4, .2);
  const sect = z => {
    let i = 0; while (i < zc.length - 2 && z > zc[i + 1]) i++;
    const t = clamp((z - zc[i]) / (zc[i + 1] - zc[i])), u = t * t * (3 - 2 * t), A = tr[i], C = tr[i + 1];
    return [lerp(A[0], C[0], u), lerp(A[1], C[1], u), lerp(A[2], C[2], u)];
  };
  const z0 = zc[0], z1 = zc[zc.length - 1];
  const trunk = (x, y, z) => {
    const s = sect(z), X = x / s[1], Y = (y - s[0]) / s[2], m = Math.min(s[1], s[2]);
    // 背は丸く、腹はやや平たい断面
    const e = Math.pow(Math.pow(Math.abs(X), 2.2) + Math.pow(Math.abs(Y), 2.2), 1 / 2.2);
    let d = (e - 1) * m;
    const o = Math.max(z0 - z, z - z1, 0);
    return o > 0 ? Math.hypot(Math.max(d, 0), o) : d;
  };

  // 首：短く太く、毛に埋もれる
  const nr = 1 + f1 * .12 - f0 * .10 + (b.jowl - 1) * .25;
  cone('neck1', at('neck1', 0, -.014, -.022), at('neck2', 0, -.010, .0), (.046 * nr) * S + F * .9, (.041 * nr) * S + F * .7, .030, { g: 1 });
  cone('neck2', at('neck2', 0, -.010, 0), at('head', 0, -.004, .010), (.041 * nr) * S + F * .7, (.034 * nr) * S + F * .3, .026, { g: 1 });
  if (b.ruff) { ell('neck2', at('neck2', 0, .002, -.012), [.040 * S + F * .8, .034 * S + F * .8, .036 * S], .03, { g: 1 }); ell('neck1', at('neck1', 0, -.050, .012), [.038 * S + F, .042 * S + F, .026 * S + F], .035, { g: 1 }); ell('chest', at('chest', 0, -.078, .050), [.038 * S + F, .040 * S + F, .032 * S + F], .04); }
  // 腹のたるみ（ルーズスキン）は揺れる骨につける
  ell('belly', at('belly', 0, -.040 - f1 * .016 + f0 * .010, 0), [(.026 + f1 * .020) * S + F * .5, (.014 + f1 * .014) * S + F * .4, (.044 + f1 * .012) * S], .036);
  if (f0 > .3) for (const k of [1, -1]) ell('pelvis', at('pelvis', k * .021, .024, .006), [.010 * S, .012 * S, .016 * S], .022);

  // 脚：筋肉の境目を出さず、毛のある円柱として胴へ溶け込ませる
  const lw = (.5 + .5 * W) * (1 + f1 * .10 - f0 * .10) * b.legR;
  for (const s of ['L', 'R']) {
    const k = s === 'L' ? 1 : -1, f = 'F' + s, h = 'B' + s, w = lw;
    ell('scap' + f, at('scap' + f, k * .010, -.034, .018), [.020 * S * w, .044 * S, .032 * S], .040);
    cone('hum' + f, at('hum' + f, -k * .002, -.004, -.006), at('rad' + f, 0, .004, .004), .0270 * S * w + F * .4, .0205 * S * w + F * .3, .034, { l: 1, s0: 0, s1: .35 });
    cone('rad' + f, at('rad' + f, 0, -.002, .003), at('paw' + f, 0, .004, 0), .0186 * S * w + F * .35, .0128 * S * w + F * .15, .018, { l: 1, s0: .35, s1: .85 });
    cone('paw' + f, J['paw' + f], [J['ball' + f][0], J['ball' + f][1] + .005 * S, J['ball' + f][2]], .0127 * S * w, .0132 * S * w, .010, { l: 1, s0: .85, s1: 1 });
    cone('fem' + h, at('fem' + h, -k * .004, -.004, .004), at('tib' + h, 0, .004, -.006), .036 * S * w + F * .7, .0265 * S * w + F * .6, .040, { l: 2, s0: 0, s1: .35 });
    ell('fem' + h, at('fem' + h, -k * .001, -.040, .008), [.023 * S * w + F * .4, .048 * S + F * .3, .040 * S + F * .4], .040, { l: 2, s0: 0, s1: .3 });
    cone('tib' + h, at('tib' + h, 0, 0, -.004), at('paw' + h, 0, .006, .004), .0235 * S * w + F * .5, .0118 * S * w + F * .18, .024, { l: 2, s0: .35, s1: .75 });
    cone('paw' + h, J['paw' + h], [J['ball' + h][0], J['ball' + h][1] + .005 * S, J['ball' + h][2]], .0112 * S * w, .0122 * S * w, .012, { l: 2, s0: .75, s1: 1 });
    for (const q of [f, h]) {
      const pw = S * b.paw * (q[0] === 'F' ? 1 : .92), B0 = J['ball' + q], fl = 1 + (b.fluff ? .06 : 0);
      ell('paw' + q, [B0[0], B0[1] + .0030 * S, B0[2] - .003 * S], [.0166 * pw * fl, .0112 * S, .0140 * pw], .008, { l: q[0] === 'F' ? 1 : 2, s0: .97, s1: 1 });
      for (let i = 0; i < 4; i++) {
        const t = J['toe' + q + i], c = J['claw' + q + i];
        cone('toe' + q + i, [t[0], t[1] + .0026 * S, t[2]], [c[0], c[1] - .0020 * S, c[2] - .0062 * pw], .0080 * pw * fl, .0074 * pw * fl, .0040, { l: q[0] === 'F' ? 1 : 2, s0: 1, s1: 1.1 });
      }
    }
  }
  // 尾：長い・短い・鍵しっぽ・ぽんぽん
  const plume = Math.max(0, b.tailR - 1), t0r = .0142 * (1 + f1 * .10 - f0 * .10);
  const tq = u => lerp(t0r, .0094, Math.pow(u, .8)) * S * Math.min(b.tailR, 1.05) + plume * .0125 * S * Math.sin(Math.min(u * 1.25 + .16, 1) * Math.PI * .78);
  for (let i = 0; i < TAILN; i++) {
    const a = J['t' + i], c = i < TAILN - 1 ? J['t' + (i + 1)] : J.tailEnd;
    cone('t' + i, a, c, tq(i / TAILN), tq((i + 1) / TAILN) * (i === TAILN - 1 ? .86 : 1), i ? .008 : .030, { tl: 1, s0: i / TAILN, s1: (i + 1) / TAILN });
  }
  { const e = J.tailEnd, r = .0088 * S * Math.min(b.tailR, 1.1), o = (x, y, z) => [e[0] + x * S, e[1] + y * S, e[2] + z * S], X = { tl: 1, s0: .97, s1: 1 };
    if (b.kink === 1) cone('t8', e, o(.012, .016, -.004), r, r * .9, .005, X);                                   // 先だけ折れた鍵しっぽ
    if (b.kink === 2) { cone('t8', e, o(-.004, .020, -.006), r * 1.05, r, .005, X); cone('t8', o(-.004, .020, -.006), o(-.012, .027, .008), r, r * .85, .005, X); } // くるりと巻く
    if (b.kink === 3) { ell('t8', o(.002, .004, .002), [.0165 * S, .0165 * S, .0160 * S], .010, X); ell('t7', at('t7', -.003, .001, 0), [.014 * S, .014 * S, .013 * S], .010, { tl: 1, s0: .8, s1: .9 }); } } // ぽんぽん
  // 頭（mm指定のローカル座標）。丸い頭骨＋毛に覆われた頬＋短い口元
  const m = b.muzzle, fl = b.flat, my = rig.my + fl * 2.2 + b.eyeY * 1.0, mz = 27 + 22 * m, mw = b.muzW, cw = b.cheek * (1 + f1 * .07 - f0 * .08), jo = b.jowl - 1;
  const he = (bone, x, y, z, a, c, d, k, o = {}) => P.push({ t: 0, bone: BI[bone], a: hp(x, y, z), r: [a * hk, c * hk, d * hk], k: k * hk, g: 2, ...o });
  const hc = (bone, p, q, r1, r2, k, o = {}) => P.push({ t: 1, bone: BI[bone], a: hp(...p), c: hp(...q), r1: r1 * hk, r2: r2 * hk, k: k * hk, g: 2, ...o });
  he('head', 0, 8, 22, 36.5, 24 + b.dome * 2, 32, 16);                                                // 頭骨
  he('head', 0, 14.5 + b.dome * 1.5, 34, 26, 14, 19, 18);                                                     // 額
  for (const k of [1, -1]) {
    he('head', k * (24 + jo * 5) * cw, -6.5 - jo * 7, 25 - jo * 2, (17.5 + jo * 5) * cw, 17.5 + jo * 3, 20, 22);            // 頬
    he('head', k * 15 * cw, -12 - jo * 2, 38, 13 * cw, 10, 13, 13);                                           // 頬の前下
    he('head', k * (6.9 + fl * 1.6) * mw, -7.0 + my, mz + 13.5, (9.2 + fl * 1.2) * mw, 7.6, 8.8, 5.5, { muz: 1 }); // ウィスカーパッド
    he('head', k * 12 * mw, -6 + my, mz + 4, 9, 9, 11, 9);                                                       // 口元から頬へのつなぎ
    he('head', k * rig.ex, rig.ey, rig.ez - .3, rig.eyeR + 1.7, rig.eyeR + 1.2, rig.eyeR + 1.35, 9.5);           // 眼球を包むまぶたのふくらみ
  }
  hc('head', [0, 15, 45], [0, 3.6 + my + fl * 2.6, mz + 17 - fl * 1.5], 12.0, 5.4 * b.noseW + fl * .5, 9);                 // 鼻梁
  hc('head', [0, -4, 34], [0, -5 + my, mz + 7], 18, 11.5, 11);
  // 下あご（少し開いた状態で造形し、骨で閉じる）。上唇の内側に収まる幅
  const ja = JAW_OPEN, jy = -9, jz = 20, jr = (x, y, z) => { const Y = y - jy, Zz = z - jz, c = Math.cos(ja), s = Math.sin(ja); return [x, jy + Y * c - Zz * s, jz + Y * s + Zz * c]; };
  const jaws = [];
  const jp = o => { o.bone = BI.jaw; o.g = 2; jaws.push(o); };
  for (const k of [1, -1]) jp({ t: 1, a: hp(...jr(k * 10, -15, 24)), c: hp(...jr(k * 3.6, -15.5 + my, mz + 6)), r1: 9.5 * hk, r2: 5.6 * hk, k: 7 * hk });
  jp({ t: 0, a: hp(...jr(0, -15.8 + my - b.chin * .8, mz + 9.0 + b.chin * .6)), r: [8.4 * hk, 6.2 * hk, 7.6 * hk], k: 6 * hk });
  const N = P.length, all = P.concat(jaws);

  const eyes = [1, -1].map(k => hp(k * rig.ex, rig.ey, rig.ez)), er = rig.eyeR * hk, esock = er * 1.028;
  const EF = [1, -1].map(k => { const f = eyeFrame(k, b); return [f([1, 0, 0]), f([0, 1, 0]), f([0, 0, 1])]; }), AU = rig.AU = .60 * b.eyeOpen, AL = rig.AL = .56 * b.eyeOpen;
  // まぶたの縁：アーモンド形。戻り値は縁からの角度距離（負なら開口部）
  const E0 = { f: 9, t: 9, el: 0, up: 0, lo: 0, r: 9, lz: 0 };
  const lidAt = (i, x, y, z) => {
    const c = eyes[i], k = i ? -1 : 1, M = EF[i], a = x - c[0], bb = y - c[1], d = z - c[2], lx = (a * M[0][0] + bb * M[0][1] + d * M[0][2]) * k, ly = a * M[1][0] + bb * M[1][1] + d * M[1][2], lz = a * M[2][0] + bb * M[2][1] + d * M[2][2], r = Math.sqrt(lx * lx + ly * ly + lz * lz) + 1e-9;
    const az = Math.atan2(lx, lz), el = Math.asin(clamp(ly / r, -1, 1)), t = az / (az > 0 ? .98 : 1.10), q = Math.min(1, t * t), e0 = az < 0 ? -.13 * q : .09 * q, p = 1 - q;
    E0.t = t; E0.el = el; E0.r = r / er; E0.lz = lz; E0.up = e0 + AU * Math.pow(p, .72); E0.lo = e0 - AL * Math.pow(p, .80); E0.mid = e0;
    E0.f = Math.max(el - E0.up, E0.lo - el, (Math.abs(t) - 1) * .8); return E0; };
  const nTip = hp(0, 3 + my, mz + 19);
  const dp = (p, x, y, z) => {
    if (p.t === 0) {
      const X = (x - p.a[0]) / p.r[0], Y = (y - p.a[1]) / p.r[1], Zz = (z - p.a[2]) / p.r[2];
      const k0 = Math.sqrt(X * X + Y * Y + Zz * Zz), X2 = X / p.r[0], Y2 = Y / p.r[1], Z2 = Zz / p.r[2], k1 = Math.sqrt(X2 * X2 + Y2 * Y2 + Z2 * Z2);
      return k1 < 1e-9 ? -Math.min(p.r[0], p.r[1], p.r[2]) : k0 * (k0 - 1) / k1;
    }
    const ax = p.c[0] - p.a[0], ay = p.c[1] - p.a[1], az = p.c[2] - p.a[2], bx = x - p.a[0], by = y - p.a[1], bz = z - p.a[2];
    const h = clamp((ax * bx + ay * by + az * bz) / (ax * ax + ay * ay + az * az)); p.h = h;
    const u = bx - ax * h, v = by - ay * h, w = bz - az * h;
    return Math.sqrt(u * u + v * v + w * w) - lerp(p.r1, p.r2, h);
  };
  const D = new Float64Array(all.length + 1);
  // 距離関数本体
  const sdf = (x, y, z, act) => {
    let d = trunk(x, y, z); D[all.length] = d;
    const L = act ? act.length : N;
    for (let i = 0; i < L; i++) { const j = act ? act[i] : i, p = P[j]; const e = dp(p, x, y, z); D[j] = e; d = smin(d, e, p.k); }
    // 頭まわりだけの処理
    const lz = (z - J.head[2]) / hk;
    if (lz > -10 && y > J.head[1] - 60 * hk) {
      let j = 1;
      for (let i = 0; i < jaws.length; i++) { const e = dp(jaws[i], x, y, z); D[N + i] = e; j = i ? smin(j, e, jaws[i].k) : e; }
      const lx = x / hk, ly = (y - J.head[1]) / hk;
      // 眼窩
      for (let i = 0; i < 2; i++) { const e = eyes[i], q = Math.hypot(x - e[0], y - e[1], z - e[2]); if (q > er * 1.9) continue; d = -smin(-d, q - esock, .7 * hk); const A = lidAt(i, x, y, z); if (A.lz > 0) d = -smin(-d, Math.max(A.f * er, q - er * 1.26), .8 * hk); }
      // 上唇の割れ目と鼻の下
      const cl = Math.hypot(lx * 1.0, 0) - .15, inz = smooth(mz + 7, mz + 15, lz) * smooth(1 + my, -2 + my, ly) * smooth(-19 + my, -14 + my, ly);
      d += Math.max(0, 1 - Math.abs(lx) / 1.4) * inz * 1.3 * hk;
      const kk = lerp(13, .5, smooth(mz + 2 + fl * 3, mz + 9 + fl * 2, lz)) * hk;
      d = smin(d, j, kk);
    } else for (let i = 0; i < jaws.length; i++) D[N + i] = 1;
    return d;
  };
  return { rig, P, all, N, sdf, D, dp, trunk, sect, eyes, er, nTip, mz, my, jr, z0, z1, lidAt };
}

// 非一様な1次元格子：区間ごとに細かさを指定
function axis(a, b, dens) {
  const v = [a]; let x = a;
  while (x < b) { x += dens(x); v.push(x); }
  return Float64Array.from(v);
}

export function buildCat(cat, lod, dens = 1) {
  const b = cat.body, sh = makeShape(b), { rig, P, all, N, sdf, D, eyes, er, nTip, mz, my } = sh, { J, S, hk } = rig;
  const Q = [dens, 2.1, 4.6][lod], fl = b.fluff * .001 * S;
  const headZ = J.head[2], faceZ = headZ + 40 * hk;
  const g = v => v * Q;
  const wide = (.094 + Math.max(0, b.fat) * .032) * S + fl;
  const ax = axis(-wide, wide, x => g(lerp(.00098, .0024, smooth(.038 * S, .058 * S, Math.abs(x)))));
  const ay = axis(-.002, J.head[1] + 46 * hk + .008, y => g(lod ? .0021 : (y < .028 * S ? .0011 : lerp(.0026, .00098, smooth(J.head[1] - 45 * hk, J.head[1] - 28 * hk, y)))));
  const az = axis(J.tailEnd[2] - .030 * S - fl * 2, headZ + 86 * hk, z => g(lod ? .0023 : lerp(.0028, .00098, smooth(headZ + 5 * hk, headZ + 28 * hk, z)) - (Math.abs(z - J.ballFL[2]) < .03 * S || Math.abs(z - J.ballBL[2]) < .03 * S ? .0010 : 0)));
  const nx = ax.length, ny = ay.length, nz = az.length, B = 8;
  const map = new Map(), verts = [], act = [], quads = [], key = (i, j, k) => (i * ny + j) * nz + k;
  const cellV = new Map();
  // ブロック単位で表面近傍だけ評価
  const val = new Float32Array((B + 1) ** 3);
  const blocks = [];
  for (let i = 0; i < nx - 1; i += B) for (let j = 0; j < ny - 1; j += B) for (let k = 0; k < nz - 1; k += B) {
    const i1 = Math.min(i + B, nx - 1), j1 = Math.min(j + B, ny - 1), k1 = Math.min(k + B, nz - 1);
    const cx = (ax[i] + ax[i1]) / 2, cy = (ay[j] + ay[j1]) / 2, cz = (az[k] + az[k1]) / 2;
    const r = Math.hypot(ax[i1] - ax[i], ay[j1] - ay[j], az[k1] - az[k]) / 2;
    const d = sdf(cx, cy, cz);
    if (Math.abs(d) > r * 1.7 + .006 * S) continue;
    const a = []; for (let q = 0; q < N; q++) if (D[q] < r * 1.3 + P[q].k + .03 * S) a.push(q);
    blocks.push([i, j, k, i1, j1, k1, a]);
  }
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const vals = new Map();
  const cv = new Float64Array(8);
  const cells = [];
  for (const [i0, j0, k0, i1, j1, k1, a] of blocks) {
    const NJ = B + 1;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) val[((i - i0) * NJ + (j - j0)) * NJ + (k - k0)] = sdf(ax[i], ay[j], az[k], a);
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) for (let k = k0; k < k1; k++) {
      let mk = 0;
      for (let c = 0; c < 8; c++) { const o = C[c]; cv[c] = val[((i - i0 + o[0]) * NJ + (j - j0 + o[1])) * NJ + (k - k0 + o[2])]; if (cv[c] < 0) mk |= 1 << c; }
      if (mk === 0 || mk === 255) continue;
      let x = 0, y = 0, z = 0, n = 0;
      for (const [p, q] of E) if ((cv[p] < 0) !== (cv[q] < 0)) {
        const t = cv[p] / (cv[p] - cv[q]);
        x += lerp(ax[i + C[p][0]], ax[i + C[q][0]], t); y += lerp(ay[j + C[p][1]], ay[j + C[q][1]], t); z += lerp(az[k + C[p][2]], az[k + C[q][2]], t); n++;
      }
      cellV.set(key(i, j, k), verts.length / 3); verts.push(x / n, y / n, z / n); act.push(a);
      cells.push([i, j, k, mk]);
    }
  }
  const idx = [];
  const quad = (a, b, c, d, f) => { if (a === undefined || b === undefined || c === undefined || d === undefined) return; f ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c); };
  for (const [i, j, k, mk] of cells) {
    const s0 = mk & 1, V = (a, b, c) => cellV.get(key(a, b, c));
    if (i >= 0 && j > 0 && k > 0 && s0 !== ((mk >> 1) & 1)) quad(V(i, j - 1, k - 1), V(i, j, k - 1), V(i, j, k), V(i, j - 1, k), !!s0);
    if (j >= 0 && i > 0 && k > 0 && s0 !== ((mk >> 2) & 1)) quad(V(i - 1, j, k - 1), V(i - 1, j, k), V(i, j, k), V(i, j, k - 1), !!s0);
    if (k >= 0 && i > 0 && j > 0 && s0 !== ((mk >> 4) & 1)) quad(V(i - 1, j - 1, k), V(i, j - 1, k), V(i, j, k), V(i - 1, j, k), !!s0);
  }
  // --- 頂点属性 ---
  const out = { pos: [], nor: [], comb: [], col: [], par: [], si: [], sw: [] };
  const coat = makeCoat(cat, sh);
  const w8 = new Float64Array(80);
  const emit = (x, y, z, n, cmb, c, len, ao, tick, bw, lid = 0) => {
    out.pos.push(x, y, z); out.nor.push(n[0] * 127, n[1] * 127, n[2] * 127, 0); out.comb.push(cmb[0] * 127, cmb[1] * 127, cmb[2] * 127, lid * 127);
    out.col.push(Math.sqrt(clamp(c[0])) * 255, Math.sqrt(clamp(c[1])) * 255, Math.sqrt(clamp(c[2])) * 255, 255); // √で量子化誤差を抑える
    out.par.push(clamp(len / 24) * 255, clamp(ao) * 255, clamp(tick) * 255, 0);
    bw.sort((p, q) => q[1] - p[1]); let t = 0; for (let i = 0; i < 4; i++) t += bw[i] ? bw[i][1] : 0;
    let r = 255; for (let i = 3; i >= 0; i--) { const v = bw[i] ? Math.round(bw[i][1] / t * 255) : 0; w8[i] = i ? v : 0; }
    w8[0] = 255 - w8[1] - w8[2] - w8[3];
    for (let i = 0; i < 4; i++) { out.si.push(bw[i] ? bw[i][0] : 0); out.sw.push(w8[i]); }
  };
  const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const spine = [['pelvis', J.pelvis[2] - .004 * S], ['sp1', J.sp1[2] + .018 * S], ['sp2', J.sp2[2] + .020 * S], ['sp3', J.sp3[2] + .020 * S], ['chest', J.chest[2] + .024 * S], ['neck1', J.neck1[2] + .012 * S]];
  const h = .0006 * S, nV = verts.length / 3;
  for (let v = 0; v < nV; v++) {
    let x = verts[v * 3], y = verts[v * 3 + 1], z = verts[v * 3 + 2]; const a = act[v];
    const n = norm([sdf(x + h, y, z, a) - sdf(x - h, y, z, a), sdf(x, y + h, z, a) - sdf(x, y - h, z, a), sdf(x, y, z + h, a) - sdf(x, y, z - h, a)]);
    // 簡易AO
    let ao = 1;
    for (const e of [.006, .014, .028]) { const q = sdf(x + n[0] * e * S, y + n[1] * e * S, z + n[2] * e * S, a); ao -= clamp((e * S - q) / (e * S)) * .27; }
    const d0 = sdf(x, y, z, a);
    // 重み
    const bw = new Map(), add = (i, w) => bw.set(i, (bw.get(i) || 0) + w);
    let dm = 1; for (const q of a) if (D[q] < dm) dm = D[q]; const Dt = D[all.length]; if (Dt < dm) dm = Dt;
    const headish = z > headZ - 12 * hk && y > J.head[1] - 62 * hk;
    if (headish) for (let q = N; q < all.length; q++) if (D[q] < dm) dm = D[q];
    const face = headish && z > headZ + 34 * hk;
    const wt = (d, s) => Math.exp(-Math.max(0, d - dm) / s);
    const info = { head: 0, limb: 0, limbK: 0, tail: 0, tailT: 0, toe: 0, jaw: 0, trunk: 0, muz: 0 };
    let cx = 0, cy = 0, cz = 0;
    for (const q of a) {
      const p = P[q], s = p.g === 2 ? .0045 * S : p.tl ? .006 * S : p.l ? (p.s0 >= .84 ? .0018 : p.s0 < .3 ? .015 : .010) * S : .015 * S, w = wt(D[q], s);
      if (w < .004) continue; add(p.bone, w);
      const hh = p.t ? (sh.dp(p, x, y, z), p.h) : .5;
      if (p.g === 2) { info.head += w; if (p.muz) info.muz += w; }
      if (p.l) { info.limb += w; info.limbT = (info.limbT || 0) + w * lerp(p.s0, p.s1, hh); info.limbK = p.l; if (p.s1 > 1.05) info.toe += w; const c0 = p.t ? norm([p.c[0] - p.a[0], p.c[1] - p.a[1], p.c[2] - p.a[2]]) : [0, -1, 0]; cx += c0[0] * w; cy += c0[1] * w; cz += c0[2] * w; }
      else if (p.tl) { info.tail += w; info.tailT += w * lerp(p.s0, p.s1, hh); cz -= w; }
      else if (p.g !== 2) { cz -= w; cy -= .35 * w * (1 - Math.abs(n[1])); }
      if (p.g === 1) add(BI.neck1, w * .4);
    }
    { const w = wt(Dt, .015 * S); if (w > .004) { info.trunk = w;
        let i = 0; while (i < 5 && z > spine[i][1]) i++;
        const i0 = Math.max(0, i - 1), t = i ? smooth(spine[i0][1], spine[i][1], z) : 0;
        add(BI[spine[i0][0]], w * (1 - t)); if (t > 0) add(BI[spine[i][0]], w * t);
        cz -= w; cy -= w * .45 * (1 - Math.abs(n[1])); } }
    if (headish) for (let q = N; q < all.length; q++) {
      const w = wt(D[q], (face ? .0009 : .005) * S); if (w > .004) { add(BI.jaw, w * (z < headZ + 26 * hk ? .5 : 1)); info.jaw += w; info.head += w; }
    }
    const lx = x / hk, ly = (y - J.head[1]) / hk, lz = (z - headZ) / hk;
    if (headish) { // 顔と頭蓋は一枚の硬い骨。首の骨に引かれると、頭を反らした時にまぶたや口が眼球・舌からずれる
      const k = 1 - Math.max(smooth(6, 28, lz) * smooth(-30, -10, ly), smooth(22, 52, lz), smooth(2, 20, ly) * smooth(-9, 6, lz)); let t = 0;
      if (k < 1) for (const n of ['chest', 'neck1', 'neck2']) { const i = BI[n], w = bw.get(i); if (w) { bw.set(i, w * k); t += w * (1 - k); } }
      if (t) { const h = bw.get(BI.head) || 0, j = bw.get(BI.jaw) || 0, m = h + j; if (m > 1e-6) { bw.set(BI.head, h + t * h / m); if (j) bw.set(BI.jaw, j + t * j / m); } else bw.set(BI.head, t); } }
    if (info.head > 0) { const c = norm([x - nTip[0], y - nTip[1], z - nTip[2]]); const w = info.head * 1.2; cx += c[0] * w; cy += c[1] * w; cz += c[2] * w; }
    if (info.limb) info.limbT /= info.limb; if (info.tail) info.tailT /= info.tail;
    const sum = info.head + info.limb + info.tail + info.trunk || 1;
    info.hx = lx; info.hy = ly; info.hz = lz; info.hw = info.head / sum; info.lw = info.limb / sum; info.tw = info.tail / sum; info.n = n;
    const dn = cx * n[0] + cy * n[1] + cz * n[2], cmb = norm([cx - dn * n[0], cy - dn * n[1], cz - dn * n[2]]);
    // 毛の長さ(mm)
    let len = b.fur * S;
    len = lerp(len, Math.min(b.fur, 9) * .42 * S, info.lw * smooth(.25, .8, info.limbT || 0));
    if (info.toe) len = lerp(len, 1.7 * S, clamp(info.toe / sum * 1.6));
    if (info.tw) len = lerp(len, b.fur * (b.tailR > 1.4 ? 1.25 : .95) * S, info.tw);
    if (info.hw > .3) {
      const f = smooth(20, 62, lz), face = lerp(b.fur * .62, 2.0, f) * S;
      len = lerp(len, face, smooth(.3, .8, info.hw));
      let e = 99; for (const q of eyes) e = Math.min(e, Math.hypot(x - q[0], y - q[1], z - q[2]) / er);
      len *= lerp(.30, 1, smooth(1.10, 1.7, e));
    }
    let lidW = 0, rim = 0;
    if (headish) for (let i = 0; i < 2; i++) { const e = sh.lidAt(i, x, y, z); if (e.r > 1.75 || e.lz < 0) continue; const pr = Math.pow(Math.max(0, 1 - e.t * e.t), .6), k = smooth(1.75, 1.25, e.r);
      if (e.el > e.mid) lidW = pr * k * smooth(1.05, 0, e.el - e.up); else lidW = -pr * k * smooth(.75, 0, e.lo - e.el);
      const mm = e.f * er / hk; rim = Math.max(rim, smooth(2.1, .9, mm + (e.r - 1.03) * 3) * smooth(1.35, 1.2, e.r)); if (e.r < 1.10 && mm < .5) rim = 1; info.eyeMM = mm; info.eyeT = e.t; }
    const inMouth = face && lz > mz - 16 && info.jaw > 0 && (() => { // 口の中（上下が向き合う面）
      let jd = 1; for (let q = N; q < all.length; q++) jd = Math.min(jd, D[q]); if (n[1] > .25 && jd < 5 * hk && n[2] < .75 && Math.abs(lx) < 9.5) return true; { let hd = 1; for (const q of act[v]) if (P[q].g === 2) hd = Math.min(hd, D[q]); if (hd < 7 * hk && jd < 7 * hk && lz < mz + 9 && n[2] > .1 && Math.abs(lx) < 10.5) return true; } /* 口の奥：上下のあごのあいだの膜 */ const up = D[N + 2] > d0 + .0015 * S; return up ? (n[1] < -.35 && ly > -21 + my && lz > mz - 10 && lz < mz + 15 && Math.abs(lx) < 8.5 && jd < 17 * hk) : (n[1] > .40 && n[2] < .75 && Math.abs(lx) < 8.5); })();
    let [c, tick] = coat(x, y, z, info);
    if (inMouth) { const dk = lerp(.35, 1, smooth(mz - 8, mz + 10, lz)); c = [.42 * dk, .13 * dk, .12 * dk]; len = 0; tick = 0; }
    if (rim > 0) { const dk = srgb(cat.nose).map((q, i) => q * (cat.coat.liner ?? .22) + [.004, .003, .002][i]); c = c.map((q, i) => lerp(q, dk[i], rim * .94)); len *= 1 - rim; tick *= 1 - rim; }
    // 足裏
    if (y < .0035 * S && n[1] < -.5) len *= .5;
    emit(x, y, z, n, cmb, c, len, ao, tick, [...bw], lidW);
  }
  // --- 耳（薄い二枚のシート） ---
  const RU = [30, 18, 9][lod], RV = [30, 18, 8][lod];
  const sheet = (fn, nu, nv, flip) => {
    const o = out.pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) fn(i / nu * 2 - 1, j / nv);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = o + j * (nu + 1) + i, c = a + nu + 1; flip ? idx.push(a, a + 1, c, a + 1, c + 1, c) : idx.push(a, c, a + 1, a + 1, c, c + 1); }
  };
  for (const k of [1, -1]) {
    const o = J[k > 0 ? 'earL' : 'earR'], bone = BI[k > 0 ? 'earL' : 'earR'], e = b.ear, eo = b.earOut, HH = 31 * e;
    // 内側の付け根・外側の付け根・先端（mm、耳の中心基準）。外側は頭の横まで下りる
    const I = [-14.5 * (.45 + .55 * e), 7.5 * (.5 + .5 * e), 6], O = [18.5 * (.45 + .55 * e), -16.5 * (.5 + .5 * e), -10], T = [(11.5 + eo * 12) * (.4 + .6 * e), HH * (1 - eo * .12), 0], notch = b.notch === k;
    const surf = (u, v) => {
      const uu = u * k; let vv = v; if (notch) vv = Math.min(v, .74 + .55 * Math.abs(uu - .1) * (1 - v * .5)); // さくら耳
      const w = Math.pow(1 - vv, .70) * (1 + .05 * Math.sin(vv * Math.PI)) * (1 - .12 * vv), s = (uu + 1) / 2, bx = lerp(I[0], O[0], s), by = lerp(I[1], O[1], s), bz = lerp(I[2], O[2], s);
      let X = T[0] * vv + bx * w, Y = T[1] * vv + by * w - 3.5 * (1 - vv), Zz = T[2] * vv + bz * w, cup = (1 - uu * uu) * Math.pow(1 - vv, .55) * 10.5 * (.4 + .6 * e); // 中央がくぼむ
      const nx = .55, nz = .83; X -= nx * cup; Zz -= nz * cup; Zz += 2.5 * Math.sin(vv * 2.2) - 1.5;
      if (b.earFold) { const f = clamp((vv - .12) / .88) * 2.5 * b.earFold, R = HH * .88 / 2.5, y0 = T[1] * Math.min(vv, .12), cc = Math.min(f, 2.5); Y = y0 + by * w + Math.sin(cc) * R * .72; Zz += (1 - Math.cos(cc)) * R * .62 + 2; X = X * 1.02 + vv * 3; }
      const cy = .952, sy = .306, X2 = X * cy + Zz * sy, Z2 = -X * sy + Zz * cy; return [o[0] + X2 * k * hk, o[1] + Y * hk, o[2] + Z2 * hk];
    };
    const nrm = (u, v) => { const e = .02, a = surf(Math.max(u - e, -1), v), c = surf(Math.min(u + e, 1), v), d = surf(u, Math.max(v - e, 0)), f = surf(u, Math.min(v + e, .995));
      const U = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], V = [f[0] - d[0], f[1] - d[1], f[2] - d[2]]; return norm([U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]]); };
    for (const side of [1, 0]) sheet((u, v) => {
      const p = surf(u, Math.min(v, .995)), n0 = nrm(u, v), rim = Math.max(Math.abs(u), v);
      const th = 1.15 * (1 - smooth(.9, 1, rim)) * hk, sg = side ? -1 : 1, n = n0.map(q => q * sg), q = p.map((c, i) => c + n[i] * th);
      const up = norm(surf(u, Math.min(v + .05, .99)).map((c, i) => c - surf(u, Math.max(v - .02, 0))[i] + 1e-9));
      const info = { hx: (q[0]) / hk, hy: (q[1] - J.head[1]) / hk, hz: (q[2] - headZ) / hk, hw: 1, lw: 0, tw: 0, ear: 1 + side, earV: v, earU: u, n };
      let [c, tick] = coat(q[0], q[1], q[2], info), len = side ? 2.4 * S * (1 - .5 * v) + b.fur * .1 : lerp(1.1, .45, v) * S;
      if (!side) { // 内側：皮膚が透ける。縁の飾り毛
        const t = smooth(1, .55, Math.abs(u)) * smooth(1, .8, v); c = [lerp(c[0], .46, t * .62), lerp(c[1], .27, t * .62), lerp(c[2], .23, t * .62)];
        if (cat.coat.base < 0x202020 || cat.coat.kind === 'point') c = c.map(q => q * .45); tick = 0;
        len += (smooth(.45, .95, -u * k) * smooth(.75, .1, v) * 9 + smooth(.5, .0, v) * 5) * S * (.8 + b.fluff * .08);
      }
      if (b.tuft && v > .86) len += 11 * b.tuft * S * (v - .86) / .14;
      emit(q[0], q[1], q[2], n, up, c, len, side ? .9 : lerp(.32, .85, v), tick, v < .10 ? [[bone, .35 + v * 6], [BI.head, .65 - v * 6]] : [[bone, 1]]);
    }, RU, RV, !side);
  }
  return {
    lod, count: out.pos.length / 3, tris: idx.length / 3,
    pos: Float32Array.from(out.pos), nor: Int8Array.from(out.nor), comb: Int8Array.from(out.comb), col: Uint8Array.from(out.col), par: Uint8Array.from(out.par.map(v => v + .5)),
    si: Uint8Array.from(out.si), sw: Uint8Array.from(out.sw), idx: Uint32Array.from(idx),
  };
}
// 目のローカル軸（外向き＋つり目）→モデル空間
export function eyeFrame(k, b) {
  const yaw = k * (.27 - b.flat * .07), roll = k * (.075 + b.slant * .12), pitch = -.05, cy = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll), cp = Math.cos(pitch), sp = Math.sin(pitch);
  return ([x, y, z]) => { const x1 = x * cr - y * sr, y1 = x * sr + y * cr; const y2 = y1 * cp - z * sp, z2 = y1 * sp + z * cp; return [x1 * cy + z2 * sy, y2, -x1 * sy + z2 * cy]; };
}
