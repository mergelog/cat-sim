// 毛色と柄。初期姿勢の座標から色を決めるので、体の形に沿った柄になる
import { clamp, lerp, smooth, noise3, fbm3, cell3, srgb, mix3, rng, TAU } from './util.js';

export function makeCoat(cat, sh) {
  const c = cat.coat, s = cat.seed, { rig } = sh, { J, S } = rig, R = rng(s * 991);
  const base = srgb(c.base), dark = srgb(c.dark), light = srgb(c.light ?? c.base), org = srgb(c.orange ?? 0xc27232), orgD = org.map((v, i) => v * [.55, .42, .35][i]), white = srgb(0xf6f1e8);
  const v = [R(), R(), R(), R(), R()], f = 1 / S;
  const flankZ = (J.sp2[2] + J.sp1[2]) / 2 * f, backY = J.sp2[1] * f + .024, flankY = backY - .058, bellyY = backY - .112;
  const ex = rig.ex, ey = rig.ey, ez = rig.ez, my = sh.my, mz = sh.mz, sw = c.width ?? 1, sc = c.contrast ?? .86;

  return (X, Y, Z, I) => {
    const x = X * f, y = Y * f, z = Z * f, ax = Math.abs(x), hx = I.hx, hy = I.hy, hz = I.hz, ahx = Math.abs(hx);
    const n1 = fbm3(x * 22, y * 22, z * 22, s, 3), n2 = fbm3(x * 70, y * 70, z * 70, s + 5, 3), n3 = noise3(x * 420, y * 420, z * 420, s + 9);
    const limb = I.lw * smooth(.12, .4, I.limbT ?? 0), lt = I.limbT ?? 0, tail = I.tw, tt = I.tailT ?? 0, head = I.hw > .5;
    const under = clamp(smooth(bellyY + .038, bellyY - .012, y) * (1 - tail) * (1 - limb));
    // ---- 縞の濃さ 0..1 ----
    const stripe = (p, w) => smooth(1 - w, 1 - w * .45, Math.cos(p) * .5 + .5);
    const faceTabby = () => {
      let d = 0; const j = n1 * 2.4 + n3 * .5;
      // 額のM字、頭頂の縦縞、目尻のライン、頬の渦
      if (hy > ey + 7) d = Math.max(d, stripe((ahx * (1 + .10 * (46 - hz) / 40) + j) * .84 + .2, .60) * smooth(ey + 7, ey + 13, hy) * smooth(24, 17, ahx) * (.75 + .25 * smooth(50, 20, hz)));
      const bx = ahx - ex - 8.5, l1 = Math.abs(hy - ey - 1 + bx * .22 + j); if (bx > 0) d = Math.max(d, smooth(2.4, 1.0, l1) * smooth(0, 3, bx));
      const l2 = Math.abs(hy - ey + 13 + bx * .10 + j * 1.3); if (ahx > ex - 1) d = Math.max(d, .85 * smooth(2.6, 1.0, l2) * smooth(ex - 1, ex + 6, ahx) * smooth(0, 12, hz));
      const l3 = Math.abs(hy - ey + 23 - (ahx - ex) * .2 + j * 1.3); if (ahx > ex) d = Math.max(d, .6 * smooth(2.4, 1.0, l3) * smooth(ex, ex + 7, ahx) * smooth(0, 12, hz));
      if (hz < 16) d = Math.max(d, stripe(hz * .40 + j, .55) * .7);
      return d * (.75 + .25 * n2);
    };
    const bands = (k) => limb * stripe(lt * 26 * k + n1 * 4 + (x > 0 ? v[0] : v[1]) * 6, .60) * smooth(1.0, .9, lt);
    const tailRing = () => tail * Math.max(stripe(tt * 40 + n1 * 1.5, .75), smooth(.86, .93, tt));
    let k = 0, tick = .55, col;
    const A = 1 - limb - tail;
    if (c.kind === 'solid') { col = mix3(base, light, clamp(.18 + n2 * .35 + under * .25)); if (c.base > 0x808080) col = mix3(base, dark, clamp(.2 + n1 * .5)); tick = c.tip ?? .12; }
    else if (c.kind === 'mackerel' || c.kind === 'classic' || c.kind === 'ticked' || c.kind === 'rosette') {
      let d = 0;
      if (head) d = I.ear ? (I.ear === 2 ? .75 - .6 * smooth(.5, .0, Math.abs(I.earV - .35) * 2 + Math.abs(I.earU) * .7) : .1) : faceTabby();
      else if (c.kind === 'mackerel') {
        const w = z + n1 * .016 + (y - flankY) * .12 * Math.sin(z * 14 + v[1] * 6) + (v[2] - .5) * .01 + n3 * .0009, per = .0215 * (1 + .25 * v[3]);
        const brk = smooth(-.30, .12, fbm3(x * 30 + 9, y * 46, z * 30, s + 61, 2) + .10); // 途切れて斑点になる
        d = stripe(w * TAU / per + n2 * .8, .50 * sw + n1 * .25) * smooth(bellyY - .004, bellyY + .040, y) * lerp(.25, 1, brk);
        d = Math.max(d, smooth(.0080, .0030, ax + n2 * .003 + Math.abs(n3) * .001) * smooth(backY - .03, backY - .008, y) * .95, .75 * smooth(.0024, .001, Math.abs(ax - .015 + n1 * .006)) * smooth(backY - .03, backY - .01, y));
      } else if (c.kind === 'classic') {
        // 脇腹の渦（ブルズアイ）と背の三本線
        const dx = (z - flankZ + .012) / 1.25, dyy = (y - flankY + .012), r = Math.hypot(dx, dyy * 1.05) + n1 * .012;
        const q = r * 2 * Math.PI / .036;
        const spiral = smooth(.32, .6, Math.cos(q + .35 * Math.atan2(dyy, dx)) * .5 + .5) * smooth(.064, .050, r) ;
        const shoulder = stripe((z + (y - flankY) * .5 + n1 * .03) * 2 * Math.PI / .046, .62) * smooth(.050, .064, r);
        d = Math.max(spiral, shoulder) * smooth(bellyY, bellyY + .03, y);
        const bk = smooth(backY - .036, backY - .014, y); d = Math.max(d * (1 - bk * .7), bk * stripe(ax * 2 * Math.PI / .017 + n1, .6));
      } else if (c.kind === 'rosette') {
        const q = cell3(x * 43 + n1 * .5, y * 46, z * 33 + n1 * .5, s), e = q[1] - q[0];
        const ring = smooth(.10, .20, e) * smooth(.62, .42, e), core = smooth(.45, .8, e);
        d = ring * smooth(bellyY - .01, bellyY + .02, y); if (q[2] > .72) d = Math.max(d, core * .9 * smooth(bellyY, bellyY + .03, y));
        const in2 = core * .35; col = mix3(base, light, under * .9); col = mix3(col, base.map((v, i) => v * [.62, .5, .42][i]), in2);
        const sp = smooth(backY - .012, backY, y) * smooth(.012, .006, ax); d = Math.max(d, sp * .85);
      } else { d = .16 + .5 * smooth(backY - .03, backY, y) * smooth(.02, .006, ax); tick = 1; }
      if (!head) {
        const lb = c.kind === 'ticked' ? .25 : c.kind === 'rosette' ? smooth(.18, .30, cell3(x * 62, y * 62, z * 62, s + 3)[1] - cell3(x * 62, y * 62, z * 62, s + 3)[0]) * limb * smooth(1, .9, lt) : bands(1);
        d = d * A + Math.max(lb * (c.kind === 'ticked' ? limb : 1), c.kind === 'ticked' ? tail * smooth(.75, .9, tt) : tailRing());
      }
      col = col ?? mix3(base, light, clamp(under * .9 + (head ? smooth(my, -14 + my, hy) * smooth(26, 50, hz) * .95 : 0) + n2 * .18 + limb * .12));
      if (head && !I.ear) { // 目の周りとマズルを明るく
        const e = Math.hypot(ahx - ex, (hy - ey) * 1.05); col = mix3(col, light, smooth(17, 11.5, e + n1 * 2) * .78 * smooth(20, 40, hz));
        if (hz > mz + 2) col = mix3(col, light, smooth(5 + my, -4 + my, hy) * .95); d *= smooth(mz + 14, mz + 2, hz);
        col = mix3(col, base.map((v, i) => v * [1, .72, .55][i]), smooth(7, 3, ahx) * smooth(46, 58, hz) * smooth(-3 + my, 3 + my, hy) * .6);
      }
      col = mix3(col, dark, clamp(d) * sc); tick *= 1 - .7 * d;
    } else if (c.kind === 'calico' || c.kind === 'tortie') {
      const t = c.kind === 'tortie', q = t ? 34 : 13, p = fbm3(x * q + 7, y * q, z * q, s + 31, 4) + (head ? (hx > 0 ? .13 : -.16) : 0), o = smooth(-.03, .03, p + (t ? -.03 + n2 * .16 : 0));
      const oc = mix3(org, orgD, stripe(z * 260 + n1 * 5, .5) * .5); col = mix3(mix3(dark, light, .02), oc, o); tick = .25;
    } else if (c.kind === 'point') {
      let m = Math.max(tail * smooth(-.05, .28, tt), limb * smooth(.35, .95, lt));
      if (head) { const e = Math.hypot(hx * .92, (hy - my) * .95, (hz - mz - 13) * .75); m = I.ear ? .97 : smooth(33, 15, e + n1 * 5); }
      col = mix3(mix3(base, light, under), mix3(base, dark, .22), clamp(smooth(flankY - .01, backY, y) * .5 * A)); col = mix3(col, dark, clamp(m * .94)); tick = .1;
    } else if (c.kind === 'tuxedo') { col = mix3(base, light, clamp(.1 + n2 * .3)); tick = .08; }

    // ---- 白斑：足先・胸・腹・顔の中心から広がる ----
    const W = c.white || 0;
    if (W > 0) {
      let w;
      if (head) {
        const wid = lerp(2.5, 15, W) * (1 + 1.1 * smooth(14, -8 + my, hy)), cut = 27 - 24 * (1 - W);
        w = smooth(1.6, -1.6, ahx + n1 * 7 + (v[3] - .5) * 6 * Math.sign(hx) - wid * smooth(cut + 14, cut - 12, hy)) ;
        w = Math.max(w, smooth(-6 + my, -10 + my, hy + n1 * 5 + (1 - W) * 5)); if (I.ear) w = 0;
      } else {
        const lvl = lerp(bellyY - .004, backY + .02, Math.pow(W, 1.5)) + n1 * .05 * (.4 + W) + (c.kind === 'calico' ? fbm3(x * 9, y * 9, z * 9, s + 77, 3) * .13 : 0);
        w = smooth(.003, -.003, y - lvl - (1 - smooth(J.chest[2] * f, J.neck1[2] * f + .02, z)) * 0);
        w = Math.max(w, smooth(.20, .34, I.n[2] * .55 - I.n[1] * .75 + (W - .5) * .55 + n1 * .5) * smooth(J.chest[2] * f, J.neck1[2] * f, z) * (1 - I.lw));
        if (I.lw > .3) w = Math.max(w, smooth(-.02, .02, lt - lerp(1.0, .2, W) + n1 * .25 + (x > 0 ? v[0] : v[4]) * .12 - .05));
        w *= 1 - tail * (W > .7 ? .5 : 1);
        if (tail > .3 && W > .35 && v[1] > .5) w = Math.max(w, smooth(.84, .87, tt));
      }
      col = mix3(col, white, clamp(w)); tick *= 1 - clamp(w);
    }
    const g = 1 + n3 * .10 + n2 * .08;
    const lu = col[0] * .3 + col[1] * .59 + col[2] * .11; return [col.map(q => lerp(q, lu, .17) * g), tick];
  };
}
