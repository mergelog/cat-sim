// 仕草の表。姿勢(posture)に、時間で変わる動きを重ねる
import { mk } from './pose.js';
import { MOVES, applyMove } from './moves.js';
import { clamp, lerp, smooth, TAU } from './util.js';
const sin = Math.sin, cos = Math.cos, PI = Math.PI;
const win = (u, a, b, c = b, d = 1) => smooth(a, b, u) * (1 - smooth(c, d, u)); // 台形の窓
const osc = (t, f, p = 0) => sin((t * f + p) * TAU);
const pul = (t, f, k = 4) => Math.pow(sin(t * f * PI) ** 2, k);

// ===== 姿勢 =====
export const POST = {
  stand: mk({ tp: -.30, tc: -.03, tt: .24, tw: .16 }),
  proud: mk({ np: .1, hp: .05, tp: 1.35, tc: .02, tt: .25, tw: .08 }),
  sit: mk({ hy: .32, cy: .95, pz: .058, sb: .95, np: .40, hp: 0, Fx: -.012, Fz: .002, Fa: -.04, Fk: .1, Bx: .019, Bz: .180, Ba: -1.27, Bk: .10, tp: -.7, ty: .9, tyc: .30, tc: 0, tw: .03 }),
  sitTall: mk({ hy: .31, cy: 1.02, pz: .058, sb: .78, np: .52, hp: .05, Fx: -.013, Fz: -.012, Bx: .019, Bz: .165, Ba: -1.22, Bk: .15, tp: -.7, ty: -.9, tyc: -.33, tc: 0, tw: .02 }),
  crouch: mk({ Bx: .018, hy: .50, cy: .56, sb: .42, np: -.25, Bz: .045, Ba: -.62, Bk: .3, Fz: .016, Fa: -.2, tp: -.5, tw: .05 }),
  loaf: mk({ hy: .42, cy: .43, sb: .22, np: .42, pz: .004, Bz: .068, Ba: -1.08, Bk: .17, Bx: -.006, Fz: .004, Fy: .020, Fa: 2.7, Fx: -.012, Fk: 0, tp: -.9, ty: 1.0, tyc: .30, tc: 0, tw: 0, lid: .45 }),
  sphinx: mk({ hy: .40, cy: .45, sb: .10, np: .50, pz: .011, Bz: .078, Ba: -1.10, Bk: .19, Bx: -.012, Fx: 0, Fz: .070, Fa: -.92, Fk: .15, tp: -.7, ty: .37, tyc: .15, tc: .02, tw: .05 }),
  side: mk({ hy: 0, cy: 0, yaw: -.10, roll: 1.36, st: -.22, sb: .34, sy: .10, np: .10, ny: -.35, nr: .05, hp: -.12, hyw: .42, hr: -.42, nk: 1, Fpl: 0, Bpl: 0, FLx: .040, FLy: .046, FLz: .054, FLa: .6, FLk: .3, FRx: .006, FRy: .020, FRz: .074, FRa: .5, FRk: -.15, Fc: .25, BLx: -.004, BLy: .034, BLz: .044, BLa: -.5, BLk: .1, BRx: -.004, BRy: .022, BRz: .012, BRa: .1, BRk: -.2, Bc: .2, tp: -.25, ty: .1, tyc: .05, tc: -.01, tw: .03, lid: .55 }),
  curl: mk({ hy: 0, cy: 0, roll: 1.15, sb: 2.15, sy: .35, st: -.1, yaw: -.6, nk: 1, np: -1.0, ny: .2, hyw: .1, hp: -.75, hr: -.25, Fpl: 0, Bpl: 0, Fz: -.015, Fy: .045, Fa: .9, Fc: .3, Bz: .095, By: .035, Ba: .4, tp: -.2, ty: -.5, tyc: -.30, tc: -.02, tw: 0, lid: 1, breath: .62 }),
  back: mk({ hy: 0, cy: 0, yaw: -.05, roll: 2.87, sb: .28, st: -.14, nk: 1, np: -1.11, ny: -.24, nr: -.17, hp: 1.29, hyw: .26, hr: -1.19, Fpl: 0, Bpl: 0, FLx: .044, FLy: .080, FLz: .048, FLa: 1.12, FLk: .05, FRx: .034, FRy: .077, FRz: .042, FRa: 1.04, FRk: .2, Fc: .35, BLx: .050, BLy: .072, BLz: .040, BLa: .1, BLk: .7, BRx: .054, BRy: .080, BRz: .048, BRa: 0, BRk: .4, tp: .14, tc: 0, ty: -.13, tyc: -.10, tw: .15, lid: .4 }),
  melt: mk({ hy: 0, cy: 0, yaw: -.08, roll: 1.31, sb: .29, sy: .12, np: .07, ny: -.85, nr: .18, hp: .02, hyw: .76, hr: 0, nk: 1, Fpl: 0, Bpl: 0, FLx: .045, FLy: .044, FLz: .047, FLa: .45, FLk: .43, FRx: .007, FRy: .017, FRz: .067, FRa: .46, FRk: -.15, Fc: .25, BLx: -.014, BLy: .026, BLz: .036, BLa: -.75, BLk: .13, BRx: -.009, BRy: .024, BRz: .004, BRa: .1, BRk: -.22, Bc: .2, tp: -.23, tc: .01, ty: -.05, tyc: -.08, tw: .03, lid: .55 }),
  half: mk({ hy: .22, cy: .43, yaw: -.24, roll: 1.05, sb: .12, sy: .40, st: -.84, np: -.08, nr: -.30, hp: -.12, hyw: .55, hr: .05, FLx: -.012, FLz: .076, FLa: -.92, FLk: .17, FRx: -.004, FRz: .088, FRa: -.92, FRk: .2, Bpl: 0, BLx: -.027, BLy: .040, BLz: .046, BLa: -.8, BLk: .07, BRx: .026, BRy: .023, BRz: .051, BRa: -1.0, tp: -.9, tc: -.10, ty: .8, tyc: .12, tw: .04, lid: .35 }),
  sploot: mk({ hy: .18, cy: .485, sb: -.21, np: -1.0, hp: -.04, hyw: .20, pz: .014, Fx: -.012, Fz: .104, Fa: -.88, Fk: .15, BLx: 0, BLz: -.096, BLa: 1.12, BLk: .4, BRx: 0, BRz: -.084, BRa: 1.06, BRk: .2, tp: -.75, tc: .06, ty: .15, tyc: .06, tw: .03, lid: .6 }),
  gomen: mk({ hy: .46, cy: .51, sb: .43, np: -1.5, hp: -1.10, pz: .035, Fx: -.004, Fz: .094, Fa: -1.0, Fk: .2, Bx: -.014, Bz: .120, Ba: -1.16, Bk: .3, tp: -.85, tc: .02, ty: -.67, tyc: -.28, tw: .02, lid: .7 }),
  halfroll: mk({ hy: 0, cy: 0, roll: 2.1, sb: .55, sy: .35, st: .1, nk: 1, np: .0, hr: -.5, hp: -.2, hyw: .3, Fpl: 0, Bpl: 0, Fz: .02, Fy: .055, Fa: .9, Fc: .3, Bz: .06, By: .02, Bk: .4, Ba: .4, tp: .1, tw: .25 }),
  flop: mk({ hy: .20, cy: .40, sb: -.10, np: -.75, hp: -.05, Bz: -.095, Ba: 1.12, Bk: .3, Bx: .002, Fx: -.006, Fz: .098, Fa: -.95, Fk: .15, tp: -.72, tc: .05, tw: .03, lid: .8 }),
  bow: mk({ hy: .94, cy: .50, sb: -.66, np: .75, hp: .22, pz: .012, Fx: -.008, Fz: .066, Fa: -.90, Fk: .15, Fs: 1.4, Bx: .005, Bz: .004, Ba: .10, Bk: -.2, tp: 1.1, tc: .09, tt: .2, tw: .04 }),
  lean: mk({ hy: .84, cy: 1.04, sb: -.35, np: .35, hp: .15, pz: .055, Fz: .045, Bz: -.055, Ba: .55, tp: .1, tw: .03 }),
  arch: mk({ hy: 1.14, cy: 1.10, sb: 1.55, np: -.55, hp: -.15, Bz: .045, Fz: -.035, tp: 1.2, tt: -.2, tw: .05 }),
  up: mk({ hy: .86, up: 1.25, sb: .1, pz: .035, np: .35, hp: .05, Bz: .055, Ba: -.10, Bx: .012, Fpl: 0, Fz: .035, Fy: .03, Fa: .5, Fc: .15, tp: -1.0, tw: .1 }),
  meerkat: mk({ hy: .38, up: 1.38, sb: .16, pz: .063, np: .27, hp: .04, Bz: .178, Ba: -1.32, Bx: .006, Bk: .05, Fpl: 0, Fx: .004, Fy: .030, Fz: -.040, Fa: 1.05, Fk: .1, Fc: .3, tp: -.7, tc: 0, ty: -.9, tyc: -.33, tw: .05 }),
  // 上げた後ろ足は、地面基準の行き先(q)で体の外・顔の横へ運ぶ。骨盤基準だと、丸めた背中の中を通ってしまう
  legup: mk({ hy: .30, cy: .84, sb: 1.0, sy: .15, roll: -.22, pz: .045, np: -1.0, ny: .6, hp: -.9, hyw: 1.0, BRx: .030, BRz: .165, BRa: -1.24, BRk: .3, BLq: 1, BLx: .12, BLy: .18, BLz: .17, BLk: .6, Fz: .012, Fx: .012, tp: -.6, ty: -.8, tyc: -.28, tw: .02, lid: .5 }),
  stalk: mk({ Bx: .012, hy: .66, cy: .60, sb: .18, np: -.45, hp: .0, tp: -.35, tc: 0, tw: .03, ear: -.15, lid: 0, whk: .25 }),
  pounce: mk({ Bx: .018, hy: .66, cy: .55, sb: .38, np: -.35, hp: .02, Bz: .055, Ba: -.35, Fz: .034, Fa: -.25, tp: -.55, tw: .28, tf: 1.1, ear: -.2, lid: 0, whk: .4 }),
  eat: mk({ Bx: .018, hy: .52, cy: .52, sb: .45, np: -1.05, hp: -.95, Bz: .05, Ba: -.65, Bk: .3, Fz: .012, Fa: -.2, tp: -.6, ty: .25, tw: .03, lid: .35 }),
  drink: mk({ Bx: .014, hy: .62, cy: .50, sb: .35, np: -1.05, hp: -.80, Bz: .035, Ba: -.45, Fz: .012, tp: -.45, tw: .04, lid: .35 }),
  dig: mk({ hy: .92, cy: .78, sb: .25, np: -.85, hp: -.75, tp: .1, tw: .06 }),
  scratchPost: mk({ hy: .84, up: .98, sb: -.22, pz: .015, np: .30, hp: .42, Bz: .02, Ba: -.05, Bx: .015, Fpl: 0, Fz: .115, Fy: .065, Fa: -.65, Fs: 1.3, Fcl: 1, tp: .3, tw: .06 }),
  squat: mk({ hy: .46, cy: .92, sb: .55, np: .05, pz: .02, Bz: .115, Ba: -.95, Bx: .014, Bk: .1, Fz: -.02, tp: .7, tc: .1, tw: .0, lid: .3 }),
};
const G = [], g = (name, posture, dur, tags, fn = null) => G.push({ id: G.length, name, posture, dur, tags: tags.split(' '), fn });
const add = (P, o, w = 1) => { for (const k in o) if (k in P) P[k] += o[k] * w; else { P[k[0] + 'L' + k.slice(1)] += o[k] * w; P[k[0] + 'R' + k.slice(1)] += o[k] * w; } }; // Fz・By などは左右の足まとめて
const blink = (P, t, u, a, w = .03) => { const d = Math.abs(u - a); if (d < w) P.lid = Math.max(P.lid, 1 - d / w); };

// ===== くつろぐ =====
g('すわる', 'sit', 9, 'rest watch', (P, t) => { add(P, { hyw: .35 * sin(t * .5), hp: .05 * sin(t * .8) }); });
g('姿勢よくすわって見渡す', 'sitTall', 10, 'watch', (P, t) => { const a = Math.round(sin(t * .42) * 1.4) * .5; P.hyw += a; P.ny += a * .4; });
g('香箱をくむ', 'loaf', 16, 'rest', (P, t) => { P.lid = .22 + .5 * smooth(.1, .9, sin(t * .35)); P.hp += .03 * sin(t * .4); });
g('香箱でうとうと', 'loaf', 18, 'rest sleep', (P, t, u) => { const n = (t * .14) % 1; P.lid = lerp(.5, 1, smooth(0, .5, n)); const d = smooth(.1, .8, n) * (1 - smooth(.86, .9, n)); P.hp -= .5 * d; P.np -= .35 * d; if (n > .88) P.lid = .25; });
g('スフィンクス座り', 'sphinx', 12, 'rest watch', (P, t) => { P.hyw += .4 * sin(t * .3); });
g('うつぶせで前脚をのばす', 'sphinx', 9, 'rest', (P, t, u, w) => { add(P, { Fz: .03 * w, np: -.35 * w, hp: -.05 * w, FLs: 1.2 * w * win(u, .2, .4, .6, .8) }); P.lid = .6; });
g('横になる', 'side', 16, 'rest', (P, t) => { P.lid = .5 + .3 * sin(t * .3); P.tw = .1; });
g('横倒しで伸びきる', 'side', 14, 'rest hot', (P, t, u, w) => { const k = w * win(u, .1, .35, .7, .95); add(P, { sb: -.75 * k, FLz: .06 * k, FRz: .05 * k, FLy: .03 * k, Fa: -.7 * k, Bz: -.09 * k, By: -.03 * k, Ba: .9 * k, Fs: 1.2 * k, Bs: 1 * k, Fc: -.3 * k } ); P.lid = .85; });
g('ごろんと転がる', 'halfroll', 9, 'play rest greet', (P, t) => { const s = sin(t * 1.5); add(P, { roll: .55 * s, hr: .35 * s, FLz: .02 * s, FRz: -.02 * s, BLy: .02 * s }); });
g('へそ天', 'back', 14, 'rest hot', (P, t) => { P.lid = .8; add(P, { FLa: .1 * sin(t * .9), BLx: .012 * sin(t * .5), hr: .1 * sin(t * .3) }); });
g('仰向けで左右にくねる', 'back', 7, 'play greet', (P, t) => { const s = sin(t * 4.2); add(P, { sy: .55 * s, st: .2 * s, hyw: -.45 * s, roll: .15 * s, BLz: .02 * s, BRz: -.02 * s, tw: .2 }); P.lid = .3; });
g('ぺたんこ寝そべり', 'flop', 14, 'rest hot', (P, t) => { P.lid = .7 + .25 * sin(t * .4); });
g('前脚に顎をのせる', 'sphinx', 13, 'rest sleep', (P, t, u, w) => { add(P, { np: -.95 * w, hp: -.12 * w, cy: -.05 * w }); P.lid = lerp(P.lid, .85, w); });
g('脚をだらりとたらす', 'flop', 13, 'rest high', (P, t) => { add(P, { FLx: .03, FLz: -.02, BLx: .03, FLy: -.0 }); P.lid = .9; P.tyc = .02; });
// ===== 眠る =====
g('丸くなって眠る（アンモナイト）', 'curl', 26, 'sleep', (P, t) => { P.earL = .3 * pul(t, .13, 60); });
g('しっぽで鼻を隠して眠る', 'curl', 24, 'sleep cold', (P, t) => { add(P, { tyc: .05, ty: .1, hp: -.1 }); });
g('横向きで熟睡', 'side', 24, 'sleep', (P) => { P.lid = 1; P.breath = .6; P.tw = 0; P.hp -= .15; });
g('夢を見て足がぴくぴく', 'side', 11, 'sleep', (P, t) => { P.lid = 1; P.breath = .8; P.tw = 0; const k = pul(t, .35, 3), f = osc(t, 7) * k; add(P, { FLz: .008 * f, FRz: -.007 * f, BLz: .007 * f, FLc: .3 * k * osc(t, 5), whk: .3 * k * osc(t, 8), earL: .3 * k * osc(t, 4), jaw: .04 * k * (osc(t, 6) + 1) }); });
g('あおむけで爆睡', 'back', 22, 'sleep hot', (P) => { P.lid = 1; P.breath = .55; P.tw = 0; P.jaw = .05; });
g('寝返りをうつ', 'side', 8, 'sleep', (P, t, u) => { const k = win(u, .15, .45, .55, .85); P.lid = 1; add(P, { roll: 1.35 * k, hr: -.4 * k, By: .02 * k, Fy: .02 * k }); });
g('座ったまま居眠り', 'sit', 13, 'sleep', (P, t) => { const n = (t * .2) % 1, d = smooth(0, .75, n) * (1 - smooth(.8, .84, n)); P.lid = lerp(.6, 1, smooth(0, .3, n)); if (n > .81) P.lid = .3; add(P, { hp: -.7 * d, np: -.45 * d, roll: .08 * d }); });
g('前脚で目をおおって眠る', 'side', 20, 'sleep', (P, t, u, w) => { P.lid = 1; P.breath = .6; add(P, { FLz: .055 * w, FLy: .085 * w, FLa: 1.1 * w, hp: -.35 * w }); });
// ===== のび・あくび =====
g('前のび（おじぎ）', 'bow', 4.6, 'stretch', (P, t, u, w) => { const k = win(u, .15, .45, .7, .95); add(P, { cy: -.05 * k, Fz: .025 * k, sb: -.3 * k, Fs: .6 * k, Fcl: 1 * k, hp: .15 * k }); P.lid = .35 + .6 * k; P.tp += .15 * osc(t, 1.4) * k; });
g('後ろのび（脚をのばす）', 'lean', 4.6, 'stretch', (P, t, u) => { const a = win(u, .1, .25, .42, .52), b = win(u, .5, .62, .8, .93); add(P, { BLz: -.075 * a, BLy: .045 * a, BLa: .9 * a, BLs: a, BRz: -.075 * b, BRy: .045 * b, BRa: .9 * b, BRs: b, pz: .015 * (a + b) }); P.lid = .4; });
g('背中を山なりにのばす', 'arch', 4.2, 'stretch', (P, t, u) => { const k = win(u, .1, .45, .65, .95); P.sb = 1.1 + .7 * k; P.lid = .3 + .6 * k; P.tpuff = 0; });
g('大あくび', 'sit', 4, 'stretch rest sleep', (P, t, u) => { const k = win(u, .18, .5, .62, .82); add(P, { jaw: 1.0 * k, hp: .42 * k, np: .15 * k, tgo: .20 * k, tgu: .95 * k, whk: -.5 * k, flat: .45 * k }); P.lid = Math.max(P.lid, k); P.sq = k; });
g('寝起きのあくび', 'sphinx', 4, 'stretch', (P, t, u) => { const k = win(u, .18, .5, .62, .82); add(P, { jaw: 1.0 * k, hp: .35 * k, tgo: .20 * k, tgu: .95 * k, whk: -.5 * k, flat: .4 * k, Fs: 1.4 * k, Fcl: k }); P.lid = Math.max(P.lid, k); P.sq = k; });
g('ぶるぶるっと体をふる', 'stand', 2.6, 'stretch wet', (P, t, u) => { const k = win(u, .08, .22, .65, .92), a = osc(t, 7.5) * k, b = osc(t, 7.5, -.18) * k, c = osc(t, 7.5, -.36) * k; add(P, { hr: .55 * a, nr: .4 * a, st: .35 * b, roll: .16 * c, tyc: .10 * c }); P.lid = Math.max(P.lid, k * .95); P.earL += .5 * a; P.earR -= .5 * a; P.flat += .25 * k; });
// ===== 毛づくろい =====
const lick = (P, t, f = 1.7) => { const n = (t * f) % 1, o = win(n, 0, .25, .55, .9); P.jaw = .17 + .10 * o; P.tgo = .25 + .75 * o; P.tgu = -.1 + .75 * smooth(.2, .8, n); return sin(n * TAU); };
g('前脚をなめる', 'sit', 9, 'groom', (P, t, u, w) => { const s = lick(P, t); add(P, { FLpl: -1 * w, FLz: .052 * w, FLy: .136 * w, FLx: -.026 * w, FLa: .9 * w, FLc: .1, np: -.30 * w, hp: (-.45 + .10 * s) * w, hyw: .12 * w, hr: .1 * w }); P.lid = .55; });
g('顔を洗う', 'sit', 10, 'groom', (P, t, u, w) => { const n = (t * .55) % 1, wip = smooth(.38, .55, n) * (1 - smooth(.92, 1, n)), s = sin(clamp((n - .5) / .45) * PI); if (wip < .3) lick(P, t); add(P, { FLpl: -1 * w, FLz: (.035 + .012 * wip) * w, FLy: (.112 + .062 * wip - .040 * s * wip) * w, FLx: (-.026 + .022 * wip) * w, FLa: (.9 + .35 * wip) * w, np: -.32 * w, hp: (-.42 - .05 * wip) * w, hyw: (.12 + .1 * wip) * w, hr: (.1 + .35 * wip) * w }); P.lid = lerp(.5, 1, wip); P.earL += .7 * s * wip; });
g('耳のうしろまで洗う', 'sit', 9, 'groom', (P, t, u, w) => { const s = sin(t * 3.6) * .5 + .5; add(P, { FRpl: -1 * w, FRz: .040 * w, FRy: (.200 - .055 * s) * w, FRx: (.008 - .012 * s) * w, FRa: 1.35 * w, np: -.42 * w, hp: -.60 * w, hyw: -.18 * w, hr: -.50 * w, earR: (1.1 - .9 * s) * w }); P.lid = 1; });
g('胸元をなめる', 'sit', 8, 'groom', (P, t, u, w) => { const s = lick(P, t); add(P, { np: -.75 * w, hp: (-1.15 + .16 * s) * w, sb: .3 * w }); P.lid = .7; });
g('肩をなめる', 'sit', 8, 'groom', (P, t, u, w) => { const s = lick(P, t); add(P, { ny: 1.0 * w, hyw: 1.75 * w, np: -.45 * w, hp: (-.75 + .14 * s) * w, sy: .35 * w }); P.lid = .6; });
g('わき腹をなめる', 'sit', 9, 'groom', (P, t, u, w) => { const s = lick(P, t); add(P, { ny: -1.4 * w, hyw: -2.15 * w, np: -.55 * w, hp: (-.65 + .15 * s) * w, sy: -.62 * w, Fx: .010 * w, st: -.15 * w }); P.lid = .6; });
g('足をあげて毛づくろい', 'legup', 11, 'groom', (P, t) => { const s = lick(P, t); add(P, { hp: .13 * s, BLs: .8 }); });
g('足の指をひらいてなめる', 'legup', 9, 'groom', (P, t) => { const s = lick(P, t, 1.4); add(P, { roll: .12, hp: .14 + .08 * s, np: .08, hyw: .08, BLx: -.012, BLy: -.022, BLz: .015, BLk: -.3, BLs: 1.8, BLcl: .6, BLc: .2 }); });
g('しっぽをつくろう', 'sit', 8, 'groom', (P, t, u, w) => { const s = lick(P, t); add(P, { ny: 1.5 * w, hyw: 2.0 * w, np: -.8 * w, hp: (-.9 + .12 * s) * w, sy: .9 * w, tyc: .12 * w }); P.lid = .6; });
g('爪の間をかじって手入れ', 'sit', 7, 'groom', (P, t, u, w) => { const n = osc(t, 3.4); add(P, { FRpl: -1 * w, FRz: .035 * w, FRy: .116 * w, FRx: -.026 * w, FRa: .8 * w, FRs: 1.6 * w, FRcl: 1 * w, np: -.3 * w, hp: (-.45 + .03 * n) * w, hr: (-.35 + .1 * n) * w, jaw: (.12 + .10 * n) * w }); P.lid = .7; });
g('後ろ脚で耳をかく', 'sit', 5, 'groom itch', (P, t, u) => { const k = win(u, .1, .25, .82, .96), s = osc(t, 7) * k; add(P, { BLpl: -1 * k, BLz: .215 * k + .010 * s, BLy: .165 * k + .022 * s, BLx: .035 * k, BLa: -.5 * k, BLk: .5 * k, BLcl: k, roll: -.22 * k, hr: .75 * k, np: -.35 * k, hyw: .35 * k, hp: -.25 * k, sy: .35 * k, flat: .4 * k }); P.lid = Math.max(P.lid, k * .85); });
g('後ろ脚で首をかく', 'sit', 5, 'groom itch', (P, t, u) => { const k = win(u, .1, .25, .82, .96), s = osc(t, 6.5) * k; add(P, { BRpl: -1 * k, BRz: .195 * k + .010 * s, BRy: .130 * k + .020 * s, BRx: .035 * k, BRa: -.4 * k, BRk: .5 * k, BRcl: k, roll: .22 * k, hr: -.6 * k, np: .15 * k, hyw: -.3 * k, sy: -.3 * k }); P.lid = Math.max(P.lid, k * .7); });
g('寝ころんでお腹をなめる', 'side', 10, 'groom', (P, t) => { const s = lick(P, t); add(P, { sb: 1.2, np: -.35, hp: -.75 + .12 * s, BLy: .09, BLx: .02, BLz: .02, Bk: .4 }); P.lid = .55; });
// ===== 見る・聞く・嗅ぐ =====
g('じっと見つめる', 'sit', 8, 'watch', (P, t, u) => { P.lid = .0; P.whk = .15; blink(P, t, u, .7); });
g('首をかしげる', 'sit', 4.5, 'watch curious', (P, t, u) => { const a = win(u, .12, .25, .45, .52), b = win(u, .5, .6, .8, .92); P.hr += .52 * a - .46 * b; P.hyw += .1 * (a - b); P.lid = 0; P.ear = -.15; });
g('耳だけ音のほうへ', 'loaf', 7, 'watch rest', (P, t) => { P.earL += 1.25 * smooth(.2, .7, sin(t * 1.3)); P.earR += 1.2 * smooth(.3, .8, sin(t * .9 + 2)); });
g('物音にはっと振り向く', 'stand', 3.6, 'watch alert', (P, t, u) => { const k = smooth(.12, .19, u) * (1 - smooth(.85, 1, u)); add(P, { hyw: 1.35 * k, ny: .7 * k, sy: .25 * k, np: .2 * k, ear: -.2 * k, whk: .3 * k }); P.lid = lerp(P.lid, 0, k); });
g('空を見あげる', 'sit', 7, 'watch', (P, t) => { add(P, { np: .55, hp: .75, hyw: .5 * sin(t * .5) }); P.lid = 0; });
g('鳥を目で追う', 'sitTall', 7, 'watch hunt', (P, t) => { const x = Math.floor(t * 1.3), f = smooth(0, .18, (t * 1.3) % 1), r = i => sin(i * 12.9) * .75; const v = lerp(r(x - 1), r(x), f); add(P, { hyw: v, ny: v * .4, hp: .4 + .15 * cos(x * 5), np: .2 }); P.tt += .3 * osc(t, 1.6) * .4; P.lid = 0; P.whk = .35; });
g('カカカッと鳴く（クラッキング）', 'sitTall', 5, 'watch hunt', (P, t, u) => { const k = win(u, .1, .2, .85, .95) * (sin(t * 3) > -.4 ? 1 : 0); P.jaw += k * (.16 + .10 * osc(t, 9)); add(P, { hp: .35, np: .1, whk: .4 }); P.lid = 0; P.tw = .2; P.tf = 1.4; });
g('立ちあがって遠くを見る', 'meerkat', 6, 'watch curious', (P, t) => { P.hyw += .7 * sin(t * .9); P.lid = 0; P.ear = -.2; });
g('地面のにおいを嗅ぐ', 'stand', 6, 'sniff explore', (P, t) => { add(P, { cy: -.18, np: -1.15, hp: -.72 + .04 * osc(t, 3.2), hyw: .32 * sin(t * 1.1), ny: .2 * sin(t * 1.1), whk: .3 + .2 * osc(t, 3.2) }); P.lid = .25; });
g('風のにおいを読む', 'stand', 6, 'sniff watch', (P, t) => { add(P, { np: .25, hp: .30 + .03 * osc(t, 2.8), hyw: .25 * sin(t * .8), whk: .1 * osc(t, 2.8) }); P.lid = .55; });
g('フレーメン反応', 'stand', 5, 'sniff', (P, t, u) => { const k = win(u, .25, .4, .8, .92); add(P, { np: lerp(-.9, .15, smooth(.15, .35, u)), hp: lerp(-.6, .22, smooth(.15, .35, u)), jaw: .26 * k, whk: -.3 * k, tgo: .1 * k }); P.sq = .6 * k; P.lid = Math.max(P.lid, .45 * k); });
g('物かげをのぞきこむ', 'crouch', 6, 'explore curious', (P, t) => { add(P, { cy: -.12, np: -.35, hr: .35 * sin(t * .8), hyw: .3 * sin(t * .6), Fz: .02 }); P.lid = 0; P.whk = .4; P.tw = .12; });
g('首をのばして慎重に近づく', 'stalk', 6, 'explore curious', (P, t, u, w) => { add(P, { np: .25 * w, hp: .05, pz: .045 * w * sin(u * PI), cy: .08, FLy: .035 * win(u, .3, .4, .5, .6), FLz: .03 * smooth(.35, .55, u) * (1 - smooth(.85, 1, u)) }); P.lid = 0; P.whk = .45; });
g('前脚でちょんと触る', 'crouch', 5, 'play curious', (P, t, u, w) => { const n = (t * 1.1) % 1, k = win(n, .1, .28, .34, .55) * w; add(P, { cy: .2, FRpl: -.95 * k, FRz: .085 * k, FRy: .035 * k, FRa: -.35 * k, FRs: k, np: -.2, hp: -.3 }); P.lid = 0; P.whk = .5; });
g('暗がりを見すえる', 'crouch', 7, 'watch night', (P, t) => { P.lid = 0; P.earL = .4 * pul(t, .4, 8); P.hyw += .15 * sin(t * .4); P.whk = .2; });
g('耳をぴくぴく', 'sit', 4, 'rest watch', (P, t) => { P.earL += .5 * pul(t, .9, 10) * osc(t, 9); P.earR += .5 * pul(t + .4, .8, 10) * osc(t, 8); });
// ===== 遊び・狩り =====
g('身をひくくして狙う', 'pounce', 5, 'hunt', (P, t) => { P.hp += .02 * sin(t * 2); });
g('おしりをふりふり', 'pounce', 2.8, 'hunt', (P, t, u) => { const k = smooth(0, .4, u), s = osc(t, 3.6) * k; add(P, { px: .010 * s, roll: .12 * s, sy: -.16 * s, hy: .06, BLy: .008 * Math.max(0, s), BRy: .008 * Math.max(0, -s) }); });
g('飛びかかる', 'pounce', 1.5, 'hunt', (P, t, u, w, c) => { // 沈む→後ろ脚で蹴る→低い姿勢のまま一直線に突っこむ→前足で押さえる（弧は描かない）
  const load = win(u, 0, .11, .165, .20), air = win(u, .192, .206, .340, .368), ext = win(u, .170, .200, .275, .335), tuck = win(u, .285, .340, .40, .50), press = win(u, .335, .372, .84, 1), pit = lerp(.20, -.12, smooth(.22, .35, u));
  add(P, { hy: -.13 * load + .10 * air + .06 * press, cy: -.06 * load + .17 * air, pz: -.014 * load, sb: .12 * load - .62 * ext + .34 * tuck, np: .22 * air - .25 * press, hp: .06 * air - .30 * press, fly: air, up: pit * air, tp: .40 * air, flat: .35 * air,
    Fpl: -air, Fz: .085 * air + .036 * press, Fy: .040 * air, Fa: -.35 * air, Fs: 1.3 * air + 1.1 * press, Fcl: Math.max(air, .7 * press), Bpl: -air, Bz: -.215 * ext + .015 * tuck, By: .050 * ext + .035 * tuck, Ba: 1.35 * ext + .35 * tuck });
  const q = (u - .2) / .16; if (c) { c.hop = q > 0 && q < 1 ? .012 + .045 * 4 * q * (1 - q) : 0; c.adv = c.hop > .01 ? 2.9 : 0; } });
g('両手でおさえこむ', 'pounce', 4, 'hunt play', (P, t, u) => { add(P, { Fz: .035, cy: .02, np: -.45, hp: -.55, Fs: 1.2, Fcl: .8, FLx: -.01 + .006 * osc(t, 2.2), FRx: -.01 - .006 * osc(t, 2.2) }); });
g('左右から猫パンチ', 'sit', 4, 'play', (P, t, u, w) => { const a = pul(t, 1.15, 3) * w, b = pul(t + .43, 1.15, 3) * w; add(P, { FLpl: -a, FLz: .085 * a, FLy: .09 * a, FLx: -.03 * a, FLs: a, FLa: -.3 * a, FRpl: -b, FRz: .085 * b, FRy: .09 * b, FRx: -.03 * b, FRs: b, FRa: -.3 * b, ear: .25 }); P.lid = 0; });
g('立ちあがって虫をつかまえる', 'up', 3.2, 'play hunt', (P, t, u) => { const k = pul(t, 1.1, 2); add(P, { FLz: .06 * k, FLy: .06 * k, FRz: .05 * k, FRy: .065 * k, Fs: 1.3 * k, Fa: -.6 * k, Fcl: k, np: .1, hp: .25 }); P.lid = 0; P.tw = .25; });
g('空中ジャンプキャッチ', 'up', 1.5, 'play hunt', (P, t, u, w, c) => { const k = win(u, .2, .4, .6, .8); add(P, { hy: .1 * k, FLz: .06 * k, Fy: .08 * k, Bpl: -1 * k, Bz: -.15 * k, By: .115 * k, Ba: 1.1 * k, Fs: k * 1.5, Fcl: k, sb: -.4 * k, st: .5 * k }); if (c) c.hop = .42 * sin(clamp((u - .2) / .6) * PI); });
g('けりけり（蹴りぐるみ）', 'halfroll', 5, 'play', (P, t, u, w) => { const s = osc(t, 4.5); add(P, { roll: -.5, sb: .6 * w, FLz: .02 * w, Fy: -.02 * w, Fa: .3, BLy: (.02 + .03 * s) * w, BRy: (.02 - .03 * s) * w, BLz: .05 * w, BRz: .05 * w, Bcl: w, Bs: w, np: -.4 * w, hp: -.35 * w, jaw: .15 * w }); P.flat = .3; });
g('自分のしっぽを追う', 'stand', 5, 'play', (P, t, u, w, c) => { add(P, { sy: 1.05 * w, ny: 1.1 * w, hyw: 1.8 * w, np: -.35 * w, hp: -.3 * w, ty: -.6 * w, tyc: -.12 * w, hy: -.12 }); if (c) c.spin = 3.6 * w; });
g('落ち葉をころがす', 'stand', 5, 'play', (P, t, u, w) => { const k = pul(t, .9, 3) * w, b = pul(t + .55, .9, 3) * w; add(P, { cy: -.16, np: -.62, hp: -.62, FLy: .02 * k, FLz: .045 * k, FLx: -.012 * k, FRy: .02 * b, FRz: .045 * b, FRx: -.012 * b }); P.lid = 0; });
g('水面をちょいちょい', 'crouch', 6, 'water', (P, t, u, w) => { const k = pul(t, .7, 2) * w; add(P, { cy: .05, np: -.7, hp: -.75, FLpl: -.9 * k, FLz: .075 * k, FLy: -.01 * k, FLs: k, FLc: .5 * k }); P.lid = 0; P.whk = .3; });
g('ぬれた前脚をふる', 'stand', 3, 'water wet', (P, t, u, w) => { const s = osc(t, 7) * win(u, .15, .3, .8, .95); add(P, { FRpl: -.95 * w, FRy: .065 * w, FRz: .03 * w, FRa: (.6 + .7 * s) * w, FRc: .3 * s, FRs: w, hyw: -.2 * w, np: -.35 * w, hp: -.35 * w }); P.sq = .4; });
g('急に走りだす前のためこみ', 'pounce', 1.4, 'play', (P, t, u) => { add(P, { hyw: .5 * sin(t * 5), flat: .25 }); P.tpuff = .2; });
g('物を前脚で落とす', 'sit', 5, 'play high', (P, t, u, w) => { const n = clamp((u - .2) / .6), k = win(n, 0, .15, .85, 1); add(P, { FRpl: -k, FRz: .058 * k, FRy: .012 * k, FRx: (-.022 + .05 * n) * k, FRa: .55 * k, np: -.45 * k, hp: -.45 * k, hyw: -.3 * n * k }); P.lid = .1; });
// ===== 伝える =====
g('ゆっくりまばたき', 'sit', 6, 'greet rest', (P, t) => { P.lid = Math.max(.3, smooth(0, 1, .5 - .5 * cos(t * 1.25)) * 1.05); P.lid = clamp(P.lid); });
g('ニャーと鳴く', 'sit', 2.6, 'call greet', (P, t, u) => { const k = win(u, .2, .35, .6, .8); add(P, { jaw: .50 * k, hp: .10 * k, np: .1 * k, whk: .15 * k }); P.lid = Math.max(P.lid, .4 * k); });
g('立ちどまってひと鳴き', 'proud', 2.6, 'call greet', (P, t, u) => { const k = win(u, .2, .35, .6, .8); add(P, { jaw: .5 * k, hp: .3 * k }); P.lid = Math.max(P.lid, .35 * k); });
g('遠くへ呼びかける（遠鳴き）', 'sitTall', 5, 'call night', (P, t, u) => { const k = win(u, .1, .25, .75, .92); add(P, { jaw: (.45 + .12 * sin(t * 5)) * k, hp: .62 * k, np: .3 * k }); P.lid = Math.max(P.lid, .65 * k); });
g('声を出さずに鳴く', 'sit', 2.8, 'call greet', (P, t, u) => { const k = win(u, .25, .4, .6, .8); P.jaw += .36 * k; P.lid = Math.max(P.lid, .7 * k); });
g('しっぽを立てて挨拶', 'proud', 4, 'greet', (P, t) => { P.tt = .35; P.tw = .16; P.tf = .8; P.lid = .3; });
g('しっぽの先をぷるぷる', 'proud', 3, 'greet', (P, t) => { P.tw = .06; P.tf = 6; P.tp = 1.5; P.hyw += .3; P.lid = .3; });
g('すりすり（頬）', 'proud', 5, 'greet rub', (P, t, u, w) => { const s = sin(t * 2.1); add(P, { hyw: .5 * s, hr: .45 * w * (0.6 + .4 * s), np: -.1, hp: .12, sy: .25 * s, roll: .06 * w }); P.lid = .8; P.ear = .25; });
g('体をあずけてすりつける', 'proud', 5, 'greet rub', (P, t, u, w) => { const s = sin(u * PI * 2); add(P, { roll: .20 * w, sy: .55 * s, st: .1 * w, hr: .3 * w, hyw: .6 * s, px: .01 * w }); P.lid = .75; });
g('あごをこすりつける', 'stand', 4.5, 'rub', (P, t, u, w) => { const s = sin(t * 2.6); add(P, { np: .15, hp: .42 * w, hyw: .28 * s * w, cy: -.05 }); P.lid = .85; });
g('頭をこつんとあてる', 'stand', 3, 'greet', (P, t, u) => { const k = win(u, .2, .4, .55, .8); add(P, { np: -.25 * k, hp: -.75 * k, pz: .04 * k, hr: .2 * k }); P.lid = Math.max(P.lid, k); });
g('鼻キスの挨拶', 'stand', 4, 'greet social', (P, t, u, w) => { add(P, { np: .05 * w, hp: .05, pz: .03 * w, whk: .5 * w }); P.lid = .2; });
g('ふみふみ', 'sphinx', 12, 'rest knead', (P, t, u, w) => { const s = osc(t, .75); add(P, { cy: .22 * w, FLy: .022 * Math.max(0, s) * w, FRy: .022 * Math.max(0, -s) * w, Fz: -.012, FLs: 1.3 * Math.max(0, -s), FRs: 1.3 * Math.max(0, s), FLcl: Math.max(0, -s), FRcl: Math.max(0, s), roll: .025 * s, np: -.1 }); P.lid = .72; });
g('やんのかステップ', 'arch', 5, 'threat play', (P, t, u, w, c) => { const s = osc(t, 2.4); add(P, { hy: .05 * Math.abs(s), FLy: .02 * Math.max(0, s), BRy: .02 * Math.max(0, s), FRy: .02 * Math.max(0, -s), BLy: .02 * Math.max(0, -s), hyw: .75, ny: .3, flat: .35 }); P.tpuff = .75 * w; P.lid = 0; if (c) c.side = .35 * w; });
g('毛を逆立てて威嚇', 'arch', 4.5, 'threat', (P, t, u, w) => { const k = win(u, .15, .28, .7, .85); add(P, { jaw: .42 * k, flat: .95 * w, tgu: .5 * k, tgo: .15 * k, hp: .1 }); P.tpuff = .8 * w; P.lid = .05; P.whk = .4; });
g('シャーッ（低く構えて）', 'crouch', 4, 'threat', (P, t, u, w) => { const k = win(u, .12, .22, .65, .85); add(P, { jaw: .45 * k, flat: 1.0 * w, pz: -.03 * w, np: .1, hp: .1, tgu: .5 * k }); P.sq = .25; P.lid = .0; });
g('イカ耳で不機嫌', 'sit', 6, 'threat rest', (P, t, u, w) => { P.flat = .78 * w; P.tw = .45; P.tf = 1.3; P.lid = .35; P.hp -= .1; });
g('しっぽをばたんばたん', 'sphinx', 7, 'threat rest', (P, t) => { P.tw = .5; P.tf = .9; P.ear = .35; P.lid = .3; });
g('仲間をなめてあげる', 'sit', 8, 'social', (P, t, u, w) => { const s = lick(P, t); add(P, { hyw: .35 * w, hp: (-.15 + .15 * s) * w, np: -.05 }); P.lid = .6; });
// ===== 食べる・用を足す =====
g('カリカリを食べる', 'eat', 12, 'eat', (P, t) => { const c = osc(t, 2.6); P.jaw += .12 + .10 * c; add(P, { hr: .16 * sin(t * 1.4), hp: .05 * osc(t, .7) }); P.ear = .15; });
g('頭をふって食いちぎる', 'eat', 6, 'eat fish', (P, t) => { const k = pul(t, .6, 3); add(P, { hyw: .35 * osc(t, 4) * k, hp: .25 * k, jaw: .12 + .05 * osc(t, 3), hr: .3 * k }); });
g('舌を巻いて水を飲む', 'drink', 9, 'drink', (P, t) => { const n = (t * 3.4) % 1, o = win(n, .0, .3, .5, .85); P.jaw += .10 + .05 * o; P.tgo = o; P.tgu = -.55 * o; P.hp += .02 * o; });
g('食後の舌なめずり', 'sit', 4, 'eat', (P, t, u) => { const n = (t * .9) % 1, k = win(n, .1, .35, .55, .8); P.jaw += .13 * k; P.tgo = 1.0 * k; P.tgu = 1.15 * k; P.hr += .1 * sin(t * 2) * k; P.lid = Math.max(P.lid, .4); });
g('草を食べる', 'eat', 7, 'grass', (P, t) => { add(P, { np: .3, hp: .28, hr: .55, hyw: .25, jaw: .15 + .13 * osc(t, 2.2) }); });
g('砂をほる', 'dig', 4.5, 'dig', (P, t) => { const a = osc(t, 2.8); add(P, { FLz: .035 * a, FLy: .016 * Math.max(0, cos(t * 2.8 * TAU)), FRz: -.035 * a, FRy: .016 * Math.max(0, -cos(t * 2.8 * TAU)), Fc: .4, Fcl: .5 }); });
g('砂場にしゃがむ', 'squat', 7, 'dig', (P, t) => { P.lid = .35 + .15 * sin(t); });
g('後ろを向いて砂をかける', 'dig', 5, 'dig', (P, t, u, w) => { const n = (t * 1.2) % 1, k = win(n, 0, .2, .5, .8); add(P, { FLz: (.05 - .09 * smooth(.2, .7, n)) * k, FLx: .025 * k, FLy: .012 * win(n, 0, .15, .2, .4), FLc: .4 * k, hyw: .35, sy: .25 }); });
g('爪をとぐ', 'scratchPost', 6, 'scratch', (P, t) => { const s = osc(t, 1.5); add(P, { FLy: .028 * s, FRy: -.028 * s, sb: .06 * s, hp: .05 * osc(t, 3) }); P.ear = .3; P.lid = .3; });
g('地面で爪をとぐ', 'bow', 5, 'scratch', (P, t) => { const s = osc(t, 1.7); add(P, { FLz: .028 * s, FRz: -.028 * s, Fcl: 1, Fy: .003, sb: .1 }); });
g('毛玉をはく', 'crouch', 6, 'odd', (P, t, u) => { const k = win(u, .1, .2, .8, .92), s = Math.pow(osc(t, 1.2) * .5 + .5, 2) * k; add(P, { np: -.55 * k + .3 * s, hp: -.35 * k, sb: .55 * s, cy: .05 * s, jaw: .4 * s, tgo: .5 * s, hy: .05 * s }); P.lid = Math.max(P.lid, .4 * k); });
g('くしゃみ', 'sit', 2.4, 'odd', (P, t, u) => { const a = win(u, .1, .4, .45, .5), b = win(u, .47, .53, .56, .8); add(P, { hp: .3 * a - .75 * b, np: -.35 * b, jaw: .15 * b }); P.lid = Math.max(P.lid, a * .7, b); P.sq = b; });
g('しゃっくり', 'loaf', 6, 'odd', (P, t) => { const k = pul(t, .7, 30); add(P, { np: .15 * k, sb: .12 * k, cy: .04 * k }); });
g('ふと固まって一点を見る', 'stand', 6, 'odd watch', (P, t, u, w) => { add(P, { FRy: .045 * w, FRz: .015 * w, FRa: .6 * w, hyw: .4 * w, np: .1 }); P.lid = 0; P.tw = 0; P.breath = .3; });
g('舌をしまい忘れる', 'loaf', 9, 'odd rest', (P) => { P.jaw = .055; P.tgo = .55; P.tgu = -.1; P.lid = .2; });
g('段差から下をのぞく', 'crouch', 6, 'high watch', (P, t) => { add(P, { cy: -.1, np: -.8, hp: -.75, hyw: .4 * sin(t * .7), Fz: .02 }); P.lid = 0; });
g('日なたで目を細める', 'sit', 12, 'rest sun', (P, t) => { P.lid = .72 + .12 * sin(t * .5); add(P, { hp: .22, np: .1 }); P.ear = .1; });
g('冷えた足をしまう', 'loaf', 10, 'cold rest', (P, t, u, w) => { add(P, { cy: -.03, np: -.35 * w, hp: -.2 * w }); P.lid = .8; P.flat = .15; });
g('波から後ずさり', 'crouch', 3.5, 'water', (P, t, u, w, c) => { const s = osc(t, 2.2); add(P, { FLy: .02 * Math.max(0, s), FRy: .02 * Math.max(0, -s), BLy: .02 * Math.max(0, -s), BRy: .02 * Math.max(0, s), np: .3, hy: .15, cy: .2 }); P.ear = .4; P.lid = 0; if (c) c.adv = -.22 * w; });
// ===== 移動（歩容が脚を動かす） =====
g('歩く', 'stand', 1e9, 'move'); g('しっぽを立てて歩く', 'proud', 1e9, 'move'); g('忍び足', 'stalk', 1e9, 'move'); g('小走り', 'stand', 1e9, 'move'); g('全力で駆ける', 'stand', 1e9, 'move');
g('高い所へ跳びのる', 'stand', 1, 'jump'); g('ふわりと飛びおりる', 'stand', 1, 'jump');
// ===== 日本猫レビューから取り込んだ動き。同じ仕草があれば置きかえ、なければ加える =====
for (const m of MOVES) { const o = G.find(x => x.name === m.name), z = { posture: m.ps[0], ps: m.ps, dur: m.dur, m, tags: o ? o.tags : m.tags.split(' ') }; if (o) Object.assign(o, z); else G.push({ id: G.length, name: m.name, ...z }); }
// 光の粒が現れた時だけの仕草（動きは glow.js）
G.push({ id: G.length, name: '光にじゃれる', posture: 'sit', dur: 20, tags: ['play', 'light'], fn: null, light: true });
// 遊園地の乗り物の上での仕草（体の運びは park.js）
G.push({ id: G.length, name: 'すべり台をすべる', posture: 'sphinx', dur: 20, tags: ['ride'], park: 'slide', fn: (P, t, u, w) => { const k = w * smooth(.3, 1.4, t); add(P, { Fz: .018 * k, Fx: .012 * k, cy: .05 * k, np: .12 * k, tp: .75 * k, tw: .04 * sin(t * 7) * k, hyw: .10 * sin(t * 1.3) * k }); P.ear = .35 * k; P.lid = .05; } });
G.push({ id: G.length, name: '観覧車にゆられる', posture: 'sit', dur: 11, tags: ['ride'], park: 'ferris', fn: (P, t, u, w) => { add(P, { hyw: .75 * sin(t * .42) * w, hp: (-.22 + .12 * sin(t * .3)) * w, np: .08 * w, tw: .02 }); P.lid = .05; } });
// するたびに、とる姿勢と左右を決めて一回ぶんの動きにする。いまの姿勢のままできるなら、姿勢は変えない
export function variant(g, now, r = Math.random, ok = () => true) { if (!g.ps || g.of) return g; const l = g.ps.filter(ok), p = l.includes(now) ? now : l.length ? l[r() * l.length | 0] : g.ps[0], mir = r() < .5, z = g.tags.includes('sleep'); return Object.assign(Object.create(g), { of: g, posture: p, fn: (P, t, u, w) => applyMove(P, g.m, u, p, mir, z ? w : 0) }); }
export const GEST = G, BYNAME = Object.fromEntries(G.map(x => [x.name, x]));
export const byTag = tag => G.filter(x => x.tags.includes(tag) && x.dur < 1e8 && !x.light);
