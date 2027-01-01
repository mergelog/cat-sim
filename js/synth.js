// 合成音の素：足音、しぐさの音、日本の鳥・虫・鐘など、録音素材にないものを波形から作る
// どれも「名前: [作り方, 何通り作るか]」。同じ音が続いて聞こえないよう、短い音は少しずつ違うものを何通りか作っておく
import { clamp, lerp, smooth, TAU } from './util.js';

export function makers(sr, R = Math.random) {
  const rr = (a, b) => a + (b - a) * R(), buf = s => new Float32Array(Math.ceil(s * sr)), sin = Math.sin, exp = Math.exp;
  const noise = (s, g = 1) => { const o = buf(s); for (let i = 0; i < o.length; i++) o[i] = (R() * 2 - 1) * g; return o; };
  // 双二次フィルタ。f は数か、時刻の関数
  const filt = (o, type, f, q = .7) => { let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0, b1, b2, a1, a2; const fn = typeof f === 'function'; const set = F => { const w = TAU * clamp(F, 20, sr * .45) / sr, c = Math.cos(w), al = sin(w) / (2 * q), a0 = 1 + al; if (type === 'lp') { b0 = b2 = (1 - c) / 2 / a0; b1 = (1 - c) / a0; } else if (type === 'hp') { b0 = b2 = (1 + c) / 2 / a0; b1 = -(1 + c) / a0; } else { b0 = al / a0; b1 = 0; b2 = -b0; } a1 = -2 * c / a0; a2 = (1 - al) / a0; }; if (!fn) set(f); for (let i = 0; i < o.length; i++) { if (fn && i % 32 === 0) set(f(i / sr)); const x = o[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; o[i] = y; } return o; };
  const env = (o, f) => { for (let i = 0; i < o.length; i++) o[i] *= f(i / sr); return o; };
  const add = (o, p, at = 0, g = 1) => { const k = Math.round(at * sr); for (let i = 0; i < p.length && k + i < o.length; i++) if (k + i >= 0) o[k + i] += p[i] * g; return o; };
  const norm = (o, pk = .9) => { let m = 1e-9; for (const v of o) m = Math.max(m, Math.abs(v)); for (let i = 0; i < o.length; i++) o[i] *= pk / m; return o; };
  // なめらかに音程が動く音。f(t)=高さ, a(t)=大きさ, hs=倍音の強さ
  const tone = (o, at, d, f, a, hs = [1]) => { let p = 0; const k = Math.round(at * sr), n = Math.round(d * sr); for (let i = 0; i < n && k + i < o.length; i++) { const t = i / sr; p += f(t) / sr; let v = 0; for (let h = 0; h < hs.length; h++) v += hs[h] * sin(TAU * p * (h + 1)); o[k + i] += v * a(t); } return o; };
  // 打たれて減衰する響き。ms=[高さ, 減衰の速さ, 強さ]の組
  const ring = (o, at, ms, g = 1) => { const k = Math.round(at * sr); for (const [f, d, a] of ms) { const ph = rr(0, .3), n = Math.min(o.length - k, Math.ceil(7 / d * sr)); for (let i = 0; i < n; i++) { const t = i / sr; o[k + i] += a * g * exp(-t * d) * sin(TAU * f * t + ph) * Math.min(1, t * 2500); } } return o; };
  // 短い粒（ざらつき・ひびわれ）
  const grain = (o, at, f, d, g, q = 1.2) => add(o, env(filt(noise(d * 5), 'bp', f, q), t => exp(-t / d)), at, g);
  const bell = (t, a, b, c = b, d = 1) => smooth(a, b, t) * (1 - smooth(c, d, t));
  const loop = (o, xf) => { const n = Math.round(xf * sr), L = o.length - n, p = o.slice(0, L); for (let i = 0; i < n; i++) { const u = i / n * Math.PI / 2; p[i] = o[i] * sin(u) + o[L + i] * Math.cos(u); } return p; };
  // うなり：雑音だけを継ぎ、整数周期ちょうどの音はあとから足す（音の高さがそろったものどうしを重ねて継ぐと、継ぎ目でふくらむ）
  const drone = (s, xf, fs, fc, q, g, am = 0) => { const o = loop(filt(noise(s + xf, g), 'bp', fc, q), xf); for (const [f, a] of fs) for (let i = 0; i < o.length; i++) { const t = i / sr; o[i] += a * sin(TAU * f * t) * (1 + am * sin(TAU * .5 * t)); } return norm(o, .72); };

  // ===== 足音：肉球のやわらかい着地に、足もとの質感を重ねる。hard は着地の強さ =====
  const SURF = {
    grass: (o, h) => { for (let i = 0; i < 5 + h * 6; i++) grain(o, .004 + R() * (.07 + .05 * h), rr(2200, 5200), rr(.006, .016), rr(.3, .9), .8); },
    leaf: (o, h) => { for (let i = 0; i < 9 + h * 14; i++) grain(o, .002 + R() * (.09 + .08 * h), rr(2600, 7600), rr(.0015, .006), rr(.4, 1.5), 1.6); },
    sand: (o, h) => { add(o, env(filt(noise(.15), 'bp', rr(1300, 1900), .6), t => bell(t, 0, .018, .03, .11 + .04 * h)), 0, 1.5); },
    gravel: (o, h) => { for (let i = 0; i < 6 + h * 8; i++) grain(o, .002 + R() * .08, rr(1500, 4200), rr(.002, .006), rr(.6, 1.7), 3); },
    stone: (o) => { grain(o, .001, rr(700, 1100), .010, .8); if (R() < .6) grain(o, rr(.004, .02), rr(3200, 5200), .0012, .5, 4); },
    wood: (o, h) => { ring(o, .001, [[rr(165, 200), 42, .9], [rr(310, 370), 55, .55], [rr(520, 640), 75, .3], [rr(980, 1200), 120, .12]], .8 + .4 * h); grain(o, .001, 1400, .004, .5); },
    metal: (o, h) => { ring(o, .001, [[rr(118, 140), 15, .7], [rr(236, 262), 13, .5], [rr(402, 450), 17, .35], [rr(690, 760), 22, .2], [rr(1180, 1340), 30, .10]], .7 + .6 * h); grain(o, .001, 2200, .003, .35); },
    tile: (o, h) => { ring(o, .001, [[rr(860, 980), 95, .5], [rr(1420, 1580), 120, .35], [rr(2350, 2700), 150, .2]], .6 + .5 * h); if (R() < .5) ring(o, rr(.02, .05), [[rr(1500, 1900), 140, .25]]); },
    cloth: (o) => { add(o, env(filt(noise(.12), 'lp', 900, .6), t => bell(t, 0, .02, .03, .10)), 0, 1.1); } };
  const step = (s, h) => () => { const o = buf(.26 + .16 * h), low = h ? rr(70, 92) : rr(105, 145), a = h ? 1.5 : .55; tone(o, 0, h ? .16 : .06, t => low * (1 + .7 * exp(-t * 60)), t => a * Math.min(1, t * 900) * exp(-t * (h ? 26 : 62))); add(o, env(filt(noise(.05), 'lp', 420, .7), t => exp(-t * 80)), 0, h ? 2.4 : 1.1); SURF[s](o, h); return norm(env(o, t => 1 - smooth(o.length / sr - .03, o.length / sr, t)), .9); };
  const M = {}; for (const s in SURF) { M['step_' + s] = [step(s, 0), 4]; M['land_' + s] = [step(s, 1), 2]; }

  // ===== しぐさ =====
  Object.assign(M, {
    // カリッと割れて、細かく砕ける
    crunch: [() => { const o = buf(.17); for (let i = 0; i < 3 + R() * 3; i++) { const a = R() * R() * .07; grain(o, a, rr(1400, 2600), rr(.004, .009), rr(.8, 1.5), 1.4); grain(o, a + .002, rr(3500, 6200), .003, .7); } for (let i = 0; i < 12; i++) grain(o, .02 + R() * .11, rr(2200, 6500), rr(.001, .003), rr(.15, .5), 2); return norm(o); }, 6],
    // ぴちゃ
    lap: [() => { const o = buf(.11), f = rr(620, 980); grain(o, 0, rr(1500, 2600), .006, .8); tone(o, .010, .045, t => f * (1 + 14 * t), t => bell(t / .045, 0, .15, .2) * .8, [1, .2]); if (R() < .5) tone(o, .05, .03, t => f * 1.7 * (1 + 12 * t), t => bell(t / .03, 0, .2, .3) * .35); return norm(filt(o, 'lp', 5200)); }, 5],
    // ざらざらした舌
    lick: [() => { const d = rr(.15, .21), o = filt(filt(noise(d), 'bp', t => 2100 + 1700 * t / d, .7), 'hp', 900), k = rr(95, 135); return norm(env(o, t => Math.pow(sin(Math.PI * clamp(t / d)), 1.4) * (.55 + .45 * Math.abs(sin(t * k * Math.PI))))); }, 5],
    nibble: [() => { const o = buf(.07); grain(o, .002, rr(1800, 2600), .004, 1); grain(o, rr(.02, .035), rr(2400, 3600), .003, .7); return norm(o); }, 4],
    tear: [() => { const o = buf(.2); for (let i = 0; i < 26; i++) grain(o, R() * .13, rr(2500, 6800), rr(.001, .004), rr(.2, 1), 1.5); return norm(o); }, 3],
    // 爪が木の皮を引きさく
    scratch: [() => { const d = rr(.22, .30), o = buf(d + .04); for (let t = 0; t < d; t += rr(.002, .008)) grain(o, t, rr(1500, 3800), rr(.0015, .004), rr(.4, 1.2) * sin(Math.PI * Math.min(1, t / d + .12)), 2.4); add(o, env(filt(noise(d), 'bp', 420, 2), t => sin(Math.PI * t / d)), 0, .7); return norm(o); }, 5],
    dig: [() => { const d = rr(.16, .22), o = add(buf(d + .1), env(filt(noise(d), 'bp', t => 900 + 1900 * t / d, .6), t => Math.pow(sin(Math.PI * t / d), 1.2)), 0, 1); for (let i = 0; i < 9; i++) grain(o, d * .6 + R() * .09, rr(2500, 5500), .0025, .35, 2); return norm(o); }, 4],
    fur: [() => { const o = buf(.10); tone(o, 0, .05, () => rr(110, 140), t => .5 * exp(-t * 60)); add(o, env(filt(noise(.08), 'bp', rr(900, 1500), .5), t => bell(t, 0, .02, .025, .07)), 0, 1); return norm(o); }, 4],
    rustle: [() => { const o = buf(.5); for (let i = 0; i < 46; i++) { const a = R() * .4; grain(o, a, rr(2300, 6500), rr(.003, .012), rr(.2, .9) * sin(Math.PI * (a / .4 * .9 + .05)), .9); } return norm(o); }, 3],
    // 耳と毛皮が、ばたばたと鳴る
    flap: [() => { const o = buf(1.5), hz = 14.5; for (let i = 0; i < 17; i++) { const u = i / 17, g = bell(u, 0, .16, .6); add(o, env(filt(noise(.05), 'bp', rr(420, 780), .7), t => exp(-t * 75)), .05 + i / hz + rr(-.004, .004), 2.2 * g); grain(o, .052 + i / hz, rr(2000, 3200), .004, .7 * g); } return norm(o); }, 2],
    swipe: [() => { const d = .13; return norm(env(filt(noise(d), 'bp', t => 500 + 1500 * sin(Math.PI * t / d), 1.1), t => Math.pow(sin(Math.PI * t / d), 2))); }, 3],
    splash: [() => { const o = buf(.5); add(o, env(filt(noise(.2), 'bp', t => 2600 - 5000 * t, .6), t => bell(t, 0, .008, .012, .18)), 0, .9); for (let i = 0; i < 7; i++) { const f = rr(500, 1500); tone(o, .02 + R() * .3, .04, t => f * (1 + 9 * t), t => bell(t / .04, 0, .1, .2) * rr(.2, .5)); } return norm(o); }, 4],
    drip: [() => { const o = buf(.12), f = rr(1100, 2100); tone(o, .002, .05, t => f * (1 + 10 * t), t => exp(-t * 70)); grain(o, 0, 5000, .001, .4); return norm(o); }, 4],
    thump: [() => { const o = buf(.2); tone(o, 0, .1, t => 82 * (1 + .5 * exp(-t * 50)), t => exp(-t * 38)); add(o, env(filt(noise(.1), 'lp', 700, .6), t => exp(-t * 45)), 0, 1.6); return norm(o); }, 3],
    sniff: [() => { const d = rr(.07, .10); return norm(env(filt(noise(d), 'bp', t => 2000 + 9000 * t, .8), t => sin(Math.PI * t / d))); }, 3],
    sigh: [() => { const d = 1.2; return norm(env(filt(noise(d), 'bp', t => 1500 - 750 * t, .7), t => bell(t / d, 0, .18, .25))); }, 2],
    // 寝息：吸って、少し間をおいて、吐く
    breath: [() => { const o = buf(2.5); add(o, env(filt(noise(.95), 'bp', t => 1500 + 500 * t, .8), t => Math.pow(sin(Math.PI * t / .95), 1.5)), 0, .7); add(o, env(filt(noise(1.2), 'bp', t => 900 - 220 * t, .7), t => bell(t / 1.2, 0, .2, .25)), 1.1, 1); return norm(o); }, 2],
    snore: [() => { const o = buf(1.3); let t = .05; while (t < 1.05) { const u = (t - .05), g = bell(u, 0, .35, .6); ring(o, t, [[rr(290, 330), 60, 1], [rr(640, 720), 80, .5], [rr(1350, 1500), 110, .2]], g * rr(.7, 1)); t += 1 / lerp(31, 24, u); } return norm(o); }, 2],
    // クシッ
    sneeze: [() => { const o = buf(.42); add(o, env(filt(noise(.16), 'bp', t => 1500 + 6000 * t, 1), t => Math.pow(t / .16, 2)), 0, .25); tone(o, .16, .05, t => 1150 - 9000 * t, t => bell(t / .05, 0, .1, .3) * .7, [1, .6, .4, .2]); add(o, env(filt(noise(.2), 'hp', 1900, .7), t => Math.min(1, t * 400) * exp(-t * 26)), .17, 1.1); return norm(o); }, 2],
    // ケッ、カッ
    cough: [() => { const o = buf(.24); let t = .01; while (t < .12) { ring(o, t, [[rr(430, 500), 90, 1], [rr(980, 1120), 110, .7], [rr(2300, 2700), 160, .3]], bell(t / .12, 0, .2, .4)); t += rr(.006, .010); } add(o, env(filt(noise(.14), 'bp', 1500, .7), t => Math.min(1, t * 200) * exp(-t * 32)), .005, 1.1); return norm(o); }, 3],
    hic: [() => { const o = buf(.12); tone(o, .005, .06, t => 520 + 7000 * t, t => bell(t / .06, 0, .15, .3), [1, .5, .3]); return norm(o); }, 2],
    // ふぁ〜。息まじりで、だんだん低くなる声
    yawn: [() => { const d = 1.5, o = buf(d); const f = t => lerp(690, 390, smooth(.1, 1, t / d)) * (1 + .012 * sin(t * 33)); tone(o, 0, d, f, t => bell(t / d, .05, .3, .5) * .34, [1, .55, .32, .16, .08]); add(o, env(filt(noise(d), 'bp', t => 2300 - 700 * t, .7), t => bell(t / d, 0, .28, .4)), 0, .8); return norm(filt(o, 'lp', t => lerp(1500, 4200, bell(t / d, 0, .35, .5)))); }, 2],
    // シャーッ
    hiss: [() => { const d = rr(1.0, 1.25), a = filt(noise(d), 'bp', t => 4200 + 1500 * smooth(0, .25, t), .8), b = filt(noise(d), 'bp', 2300, 1.4), c = filt(noise(d), 'hp', 6500, .7), o = buf(d); add(o, a, 0, 1); add(o, b, 0, .45); add(o, c, 0, .5); grain(o, .012, 1700, .012, 1.4); return norm(env(o, t => smooth(0, .035, t) * (.72 + .28 * exp(-t * 7)) * (1 - smooth(d * .5, d, t)) * (1 + .12 * sin(t * 190)))); }, 3],
    // ウゥゥ…。声帯のふるえが不規則に割れる
    growl: [() => { const d = 2.3, o = buf(d + .1); let t = .02; while (t < d) { const u = t / d, f = (132 - 34 * u) * (1 + .05 * sin(t * 9)), g = bell(u, 0, .18, .72) * rr(.65, 1) * (.75 + .25 * sin(t * 26 * TAU)); ring(o, t, [[rr(430, 470), 95, 1], [rr(860, 940), 130, .6], [rr(1750, 1950), 210, .28], [210, 60, .7]], g); t += 1 / f * rr(.94, 1.06); } add(o, env(filt(noise(d), 'bp', 1300, .7), t => bell(t / d, 0, .2, .7)), 0, .10); return norm(o); }, 2],
    // ゴロゴロ：吐く息は強く、吸う息は少し速く軽い。1秒に25回前後のふるえ
    purr: [() => { const A = 2.25, B = 1.85, o = buf(A + B); for (const [t0, d, hz, g, br] of [[.03, A - .14, 24.6, 1, 1], [A + .02, B - .16, 27.2, .66, 1.16]]) { let t = 0; while (t < d - .03) { const e = Math.pow(sin(Math.PI * clamp(t / d * .92 + .04)), .55), a = g * e * rr(.8, 1); ring(o, t0 + t, [[rr(82, 92) * br, 62, 1.1], [rr(172, 192) * br, 85, .8], [rr(330, 370) * br, 120, .65], [rr(700, 820) * br, 170, .28]], a); grain(o, t0 + t, rr(1300, 1900), .004, .16 * a); t += 1 / hz * rr(.97, 1.03); } } return norm(filt(o, 'lp', 2600)); }, 1] });

  // ===== 遊園地と町 =====
  Object.assign(M, {
    // 金属の樋をすべる摩擦
    slide: [() => { const a = filt(noise(3.4), 'bp', 900, .5), b = filt(noise(3.4), 'bp', 330, 7), c = filt(noise(3.4), 'bp', 560, 8), o = buf(3.4); add(o, a, 0, .8); add(o, b, 0, 1.6); add(o, c, 0, 1.1); return norm(loop(o, .4)); }, 1],
    // 観覧車のモーターと、ころがる車輪
    motor: [() => drone(4, .4, [[50, .5], [100, 1], [150, .35], [200, .4], [300, .15]], 420, .6, .9, .1), 2],
    hum: [() => drone(2, .2, [[50, .4], [100, 1], [200, .5], [300, .3], [400, .12], [600, .08]], 700, .5, .7), 1],
    creak: [() => { const d = rr(.5, .9), o = buf(d + .15), m = [[rr(560, 640), 45, 1], [rr(1050, 1250), 60, .6], [rr(1900, 2200), 90, .25]]; let t = .01; const f0 = rr(34, 52), k = rr(.7, 1.6); while (t < d) { ring(o, t, m, Math.pow(sin(Math.PI * t / d), .8) * rr(.6, 1)); t += 1 / (f0 * (1 + k * sin(Math.PI * t / d))); } return norm(o); }, 4],
    clunk: [() => { const o = buf(.5); ring(o, .002, [[210, 22, 1], [437, 26, .7], [905, 34, .4], [1730, 60, .2]]); ring(o, .07, [[260, 30, .5], [610, 40, .3]]); return norm(o); }, 2],
    ding: [() => ring(buf(2.2), .002, [[1318, 2.4, 1], [1322, 2.6, .5], [3640, 4.5, .35], [7100, 9, .12]].map(m => [m[0], m[1], m[2] * .5])), 1],
    // 風鈴
    furin: [() => { const f = rr(2350, 2900), o = buf(1.9); ring(o, .002, [[f, 3.2, .8], [f * 1.004, 3.4, .4], [f * 2.32, 6, .35], [f * 3.9, 11, .15]]); if (R() < .6) ring(o, rr(.09, .22), [[f, 3.6, .35], [f * 2.32, 8, .15]]); return norm(o, .7); }, 4],
    // 遠くの寺の鐘
    bonsho: [() => { const o = buf(10), f = 112; ring(o, .004, [[f, .34, 1], [f * 1.006, .36, .8], [f * 2.02, .75, .7], [f * 2.61, 1.1, .4], [f * 3.95, 1.9, .3], [f * 5.4, 3.2, .16], [f * 7.2, 6, .08]]); return norm(o); }, 1],
    horn: [() => { const o = buf(2.6), a = t => bell(t / 2.5, 0, .10, .8); for (const f of [146, 184.5]) tone(o, 0, 2.5, t => f * (1 - .03 * exp(-t * 9)), a, [1, .7, .55, .4, .3, .2, .14, .1]); return norm(filt(o, 'lp', 900)); }, 1],
    // オルゴールの歯・放送のチャイム（高さは再生の速さで変える。基準は 880Hz と 440Hz）
    tine: [() => norm(ring(buf(1.9), .001, [[880, 3.4, 1], [881.6, 3.6, .3], [880 * 2.9, 9, .16], [880 * 5.4, 22, .10]])), 1],
    chime: [() => norm(ring(buf(3), .003, [[440, 1.7, 1], [880, 2.4, .30], [1760, 4.2, .22], [3080, 8, .06]])), 1],
    glint: [() => { const o = buf(1.1); for (let i = 0; i < 4; i++) { const f = [2093, 2637, 3136, 3951][i]; ring(o, .002 + i * rr(.03, .06), [[f, 6, .5], [f * 2.01, 10, .12]]); } return norm(o, .7); }, 3],
    // 岸壁や船べりに当たる、ちゃぷんという小波
    lapping: [() => { const o = buf(1.3), n = 5 + R() * 6; add(o, env(filt(noise(.9), 'lp', t => 500 + 900 * bell(t, 0, .2, .3, .9), .7), t => bell(t / .9, 0, .25, .35)), 0, .7); for (let i = 0; i < n; i++) { const f = rr(240, 620), d = rr(.05, .11); tone(o, .1 + R() * .8, d, t => f * (1 + 6 * t), t => bell(t / d, 0, .12, .2) * rr(.25, .8)); } return norm(o); }, 5] });

  // ===== 日本の鳥・虫・かえる =====
  const W = [1, .06, .02]; // 口笛のような澄んだ声
  const call = (d, notes, hs = W) => { const o = buf(d); for (const [t, l, f, a, at = .15, rl = .3] of notes) tone(o, t, l, typeof f === 'function' ? s => f(s / l) : () => f, s => a * bell(s / l, 0, at, 1 - rl), hs); return norm(o); };
  Object.assign(M, {
    // ホーー、ホケキョ
    uguisu: [() => { const k = rr(.96, 1.05); return call(1.75, [[0, .95, u => 1500 * k * (1 + .01 * u), .75, .7, .08], [1.02, .10, u => (1850 + 500 * u) * k, .8], [1.13, .11, u => (3500 - 500 * u) * k, 1], [1.26, .26, u => (2050 + 1250 * sin(Math.PI * Math.min(1, u * 1.5)) - 500 * u) * k, .95, .1, .5]]); }, 3],
    // デデッ、ポーポー（キジバト）
    kijibato: [() => { const n = []; const f = rr(465, 500); for (let i = 0; i < 4; i++) { const t = i * 1.55; n.push([t, .27, f * 1.08, .55, .3, .3], [t + .36, .30, f * 1.12, .75, .2, .4], [t + .80, .17, f * .93, .6], [t + 1.04, .36, u => f * (.95 - .05 * u), .8, .2, .5]); } const o = call(6.4, n, [1, .10, .05]); return env(o, t => ((t % 1.55) < .7 ? 1 - .35 * (.5 + .5 * sin(t * 31 * TAU)) : 1)); }, 2],
    // ピーー、ヒョロロロロ（トビ）
    tonbi: [() => { const o = buf(2.7), k = rr(.95, 1.06); tone(o, 0, 2.5, t => k * (t < .85 ? lerp(3050, 2750, t / .85) : 2350 + 260 * exp(-(t - .85) * 1.2) + 330 * sin((t - .85) * TAU * 8.2) * smooth(.85, 1.0, t)), t => bell(t / 2.5, 0, .12, .5) * (t < .85 ? 1 : .8 + .2 * sin((t - .85) * TAU * 8.2)), W); return norm(o); }, 3],
    // ミャーオ（ウミネコ）
    umineko: [() => { const d = rr(.55, .8), o = buf(d + .05), k = rr(.92, 1.08); tone(o, 0, d, t => k * (760 + 460 * Math.pow(sin(Math.PI * clamp(t / d * .9 + .05)), .8)), t => bell(t / d, 0, .12, .6) * (1 + .25 * sin(t * 70 * TAU)), [.5, 1, .9, .6, .45, .3, .18, .1]); return norm(filt(o, 'bp', 2300, .5)); }, 4],
    // チュン（スズメ）
    suzume: [() => { const n = 1 + (R() * 3 | 0), o = [], f = rr(3500, 4300); for (let i = 0; i < n; i++) o.push([i * rr(.15, .20), rr(.05, .08), u => f * (1 + .42 * sin(Math.PI * Math.min(1, u * 1.3)) - .22 * u), rr(.7, 1), .12, .5]); return call(.7, o, [1, .22, .08]); }, 6],
    // ゴロスケ、ホッホ（フクロウ）
    owl: [() => { const f = rr(318, 345); return call(3.4, [[0, .30, f, .75, .25, .4], [.62, .24, f * 1.03, .5], [.92, .22, f * .99, .5], [1.20, .22, f * 1.02, .55], [1.95, .30, f * 1.05, .9, .2, .4], [2.42, .62, u => f * (1.04 - .06 * u), 1, .12, .6]], [1, .12, .05]); }, 2],
    // カナカナカナ…（ヒグラシ）：だんだんゆっくり、低くなって消える
    higurashi: [() => { const o = buf(5.2), k = rr(.95, 1.04); let t = .05, i = 0; while (t < 4.7) { const u = t / 4.7, p = lerp(.098, .158, u * u), f = k * lerp(4350, 3650, u), a = smooth(0, .18, u) * (1 - smooth(.6, 1, u)); tone(o, t, p * .78, s => f * (1 - .055 * s / p), s => a * bell(s / (p * .78), 0, .12, .25) * (1 + .3 * sin(s * 420 * TAU)), [1, .12]); t += p; i++; } return norm(o); }, 3],
    // ジーー（ニイニイゼミ）
    semi: [() => { const o = filt(noise(3.6), 'bp', 5600, 5); add(o, filt(noise(3.6), 'bp', 4500, 6), 0, .8); env(o, t => .75 + .25 * sin(t * 88 * TAU)); return norm(loop(o, .5)); }, 1],
    // リーン、リーン（スズムシ）
    suzumushi: [() => { const o = buf(3.6); for (let i = 0; i < 4; i++) tone(o, i * .9, .78, () => 4150, t => smooth(0, .28, t) * (1 - smooth(.62, .78, t)) * (.6 + .4 * sin(t * 31 * TAU)), [1, .05]); return norm(o); }, 1],
    // フィフィフィ…（カジカガエル）
    kajika: [() => { const n = [], k = rr(.94, 1.06), m = 9 + (R() * 7 | 0); for (let i = 0; i < m; i++) n.push([i * .105, .075, u => k * (1750 + 28 * i) * (1 + .20 * u), .35 + .65 * i / m, .2, .4]); return call(m * .105 + .1, n); }, 3] });
  return M;
}
