// 猫の音：鳴き声・のど・足音・着地・しぐさの音を、体の動きに合わせて鳴らす
// 動きの側には手を入れず、毎フレーム「足が着いた」「口が開く頃合いになった」などの変わり目を見つけて音にする
import { height, maskAt, inPark, coastZ, SHRINE } from './terrain.js';
import { affinity } from './social.js';
import { park } from './park.js';
import { clamp, lerp, smooth, hash3 } from './util.js';
const R = Math.random, rr = (a, b) => a + (b - a) * R(), pickOf = l => l[R() * l.length | 0];

// ===== しぐさの表 =====
// [u, 音, 起こりやすさ]：しぐさの進み具合 u（0〜1）で一度鳴らす。{ hz, s, a, b, v, p }：a〜b の間、1秒に hz 回くり返す。p は動きの山に合わせるずらし（0〜1周）
// 台帳（moves.js）の動きは、しぐさの長さに合わせて伸び縮みするので、音も同じだけ伸び縮みさせる
const lick = (hz, a = .14, b = .88) => ({ hz, s: 'lick', a, b, v: .10 }), SNIFF = (a = .2, b = .82, hz = 3.4) => ({ hz, s: 'sniff', a, b, v: .035 });
export const GS = {
  // 声
  ニャーと鳴く: [[.09, 'meow']], 立ちどまってひと鳴き: [[.18, 'meow']], '遠くへ呼びかける（遠鳴き）': [[.14, 'howl']], 声を出さずに鳴く: [[.2, 'puff']], 'カカカッと鳴く（クラッキング）': [[.12, 'chatter']],
  しっぽを立てて挨拶: [[.12, 'trill', .28]], しっぽの先をぷるぷる: [[.15, 'trill', .5]], 甘えて見上げる: [[.70, 'mew', .8]], ちょうだいのポーズをする: [[.25, 'mew', .8], [.62, 'mew', .6]], 頭をこつんとあてる: [[.25, 'trill', .5]], 頭をぐいっと押しつける: [[.25, 'trill', .4]], 鼻キスの挨拶: [[.2, 'trill', .3]], お手のように前足を出す: [[.3, 'mew', .4]], ごろんとお腹を見せる: [[.05, 'rustle', .7], [.3, 'trill', .35]],
  毛を逆立てて威嚇: [[.05, 'growl', .6], [.17, 'hiss']], 'シャーッ（低く構えて）': [[.13, 'hiss'], [.6, 'growl', .7]], シャーッと威嚇する: [[.15, 'hiss']], やんのかステップ: [[.08, 'yowl', .7]], うなって牙を見せる: [[.16, 'growl']],
  大あくび: [[.22, 'yawn']], 寝起きのあくび: [[.22, 'yawn']], 小さくあくびをかみ殺す: [[.25, 'yawn2']], 大あくびのあと舌なめずり: [[.16, 'yawn'], [.62, 'lick'], [.75, 'lick']], 伸びながらあくびをする: [[.3, 'yawn']],
  くしゃみ: [[.36, 'sneeze']], 毛玉をはく: [{ hz: 1.2, s: 'cough', a: .12, b: .88, v: .30 }], せき込むように首を伸ばす: [{ hz: 2.4, s: 'cough', a: .22, b: .78, v: .26 }], しゃっくり: [{ hz: .7, s: 'hic', a: .05, b: .95, v: .10, p: .45 }], ふうっと息をつく: [[.4, 'sigh']], 丸まったまま深いため息をつく: [[.42, 'sigh']], 眠ったまま大きく息をつく: [[.42, 'sigh']],
  夢を見てひげをふるわせる: [[.35, 'dream', .5]], 寝言で口をもぐもぐさせる: [[.25, 'dream', .8]], 夢を見て足がぴくぴく: [[.4, 'dream', .4]], 夢の中で走っている: [[.4, 'dream', .5]], びくっと身をすくめる: [[.1, 'puff', .5]],
  // 食べる・飲む
  カリカリを食べる: [{ hz: 2.6, s: 'crunch', a: .06, b: .97, v: .20 }], 頭をふって食いちぎる: [{ hz: 3, s: 'nibble', a: .08, b: .95, v: .12 }, { hz: .6, s: 'tear', a: .1, b: .95, v: .12, p: .4 }], 草を食べる: [{ hz: 2.2, s: 'tear', a: .06, b: .95, v: .13 }], 舌を巻いて水を飲む: [{ hz: 3.4, s: 'lap', a: .06, b: .96, v: .17 }],
  食後の舌なめずり: [[.22, 'lick'], [.5, 'lick'], [.76, 'lick']], 舌をぺろっと出す: [[.3, 'lick']], 鼻をぺろりとなめる: [[.3, 'lick']], '口をもぐもぐさせる': [{ hz: 3.4, s: 'nibble', a: .12, b: .85, v: .03 }],
  // 毛づくろい
  前脚をなめる: [lick(1.9)], 肉球のあいだをなめる: [lick(2.6)], 顔を洗う: [lick(2, .08, .17), lick(2, .40, .47), lick(2, .66, .73), { hz: 1.6, s: 'fur', a: .22, b: .4, v: .035 }, { hz: 1.6, s: 'fur', a: .5, b: .66, v: .035 }], 耳のうしろまで洗う: [{ hz: 1.3, s: 'fur', a: .2, b: .8, v: .04 }], 胸元をなめる: [lick(1.7, .18, .84)], 肩をなめる: [lick(1.8, .2, .82)], わき腹をなめる: [lick(1.6, .2, .84)], 足をあげて毛づくろい: [lick(1.7)], 足の指をひらいてなめる: [lick(1.4)], しっぽをつくろう: [lick(1.7)], 寝ころんでお腹をなめる: [lick(1.7)], 仲間をなめてあげる: [lick(1.7)], 爪の間をかじって手入れ: [{ hz: 3.4, s: 'nibble', a: .12, b: .9, v: .09 }],
  後ろ脚で耳をかく: [{ hz: 7, s: 'fur', a: .2, b: .78, v: .17 }], 後ろ脚で首をかく: [{ hz: 7, s: 'fur', a: .22, b: .78, v: .17 }],
  'ぶるぶるっと体をふる': [[.08, 'flap']], 顔をぶるぶる振る: [[.10, 'flap']], 耳をぷるぷる振る: [[.08, 'flap2']],
  // 爪・砂・遊び
  /* 爪とぎの音は、手を引くたびに claw.js の数（n）に合わせて鳴らす */ 爪とぎの途中で手をなめる: [lick(1.8, .36, .66)], 爪とぎのあとに爪をかじる: [{ hz: 3.4, s: 'nibble', a: .42, b: .85, v: .09 }], 爪とぎの手を止めてあたりを見る: [{ hz: 3.4, s: 'sniff', a: .58, b: .72, v: .05 }], 爪とぎの仕上げに伸びる: [[.46, 'yawn2']], 砂をほる: [{ hz: 5.6, s: 'dig', a: .05, b: .95, v: .13 }], 後ろを向いて砂をかける: [{ hz: 1.2, s: 'dig', a: .05, b: .95, v: .22, p: .25 }],
  水面をちょいちょい: [{ hz: .7, s: 'splash', a: .08, b: .95, v: .16, p: .45 }], ぬれた前脚をふる: [{ hz: 7, s: 'drip', a: .18, b: .88, v: .05 }], 前足をぶらぶら振る: [{ hz: 8, s: 'fur', a: .22, b: .75, v: .03 }],
  左右から猫パンチ: [{ hz: 2.3, s: 'swipe', a: .08, b: .95, v: .09 }], 前脚でちょんと触る: [[.24, 'pat'], [.48, 'pat'], [.72, 'pat']], 飛びかかる: [[.185, 'leap'], [.36, 'land']], 空中ジャンプキャッチ: [[.18, 'leap'], [.3, 'swipe'], [.80, 'land']], '立ちあがって虫をつかまえる': [{ hz: 1.1, s: 'swipe', a: .1, b: .95, v: .09, p: .4 }], 両手でおさえこむ: [{ hz: 2.2, s: 'pat', a: .1, b: .9, v: .07 }], 落ち葉をころがす: [{ hz: 1.8, s: 'rustle', a: .05, b: .95, v: .11 }], 'けりけり（蹴りぐるみ）': [{ hz: 4.5, s: 'fur', a: .1, b: .95, v: .11 }], 飛びかかるふりをする: [[.5, 'pat']], '物を前脚で落とす': [[.72, 'drop']], おしりをふりふり: [{ hz: 3.6, s: 'pat', a: .3, b: .95, v: .025 }],
  ごろんと転がる: [[.06, 'rustle'], [.5, 'rustle', .7]], 背中を床にこすりつける: [{ hz: 1.1, s: 'rustle', a: .15, b: .88, v: .07 }], 仰向けで左右にくねる: [{ hz: 1.3, s: 'rustle', a: .1, b: .9, v: .07 }], 寝返りをうつ: [[.2, 'rustle']], しっぽをばたんばたん: [[.32, 'thump'], [.62, 'thump']], 眠ったまましっぽをぱたんと動かす: [[.42, 'thump']], ふみふみ: [{ hz: 2.2, s: 'knead', a: .1, b: .92, v: .035 }], その場で足踏みする: [{ hz: 2.78, s: 'pat', a: .22, b: .93, v: .03 }],
  // においを嗅ぐ
  '鼻をひくひくさせる': [SNIFF(.1, .85, 4)], 床のにおいをかぐ: [SNIFF(.25, .8)], 地面のにおいを嗅ぐ: [SNIFF(.08, .95, 3.2)], 顔を上げて空気をかぐ: [SNIFF(.22, .8, 3.2)], 風のにおいを読む: [SNIFF(.1, .9, 2.8)], 首を長く伸ばして探る: [SNIFF(.3, .75)] };
// のどを鳴らすしぐさと、その強さ
const PURR = { ふみふみ: 1, ゆっくりまばたき: .55, 目を細めてうっとりする: .8, ほっぺをすりつける: .8, 'すりすり（頬）': .8, 体をあずけてすりつける: .8, あごをこすりつける: .5, 甘えて見上げる: .5, 頭をぐいっと押しつける: .7, 頭をこつんとあてる: .6, ごろんとお腹を見せる: .5, 仲間をなめてあげる: .7, 日なたで目を細める: .5, 目を閉じてまどろむ: .3, こたつで顔だけ出して眠る: .45 };
const METAL = new Set(['ac', 'shed', 'vending', 'bin', 'truck', 'boat', 'post', 'eave']), WOOD = new Set(['engawa', 'deck', 'bench', 'log', 'tower', 'ledge', 'crate', 'slideDeck', 'barrel']), CLOTH = new Set(['tier', 'nest', 'gondola']);
// 足もとの材質
export function surface(p, x, z, y) {
  if (p) { const t = p.type; if (METAL.has(t)) return 'metal'; if (WOOD.has(t)) return 'wood'; if (CLOTH.has(t)) return 'cloth'; if (t === 'roof') return 'tile'; if (t === 'bridge') return p.z0 < 0 ? 'wood' : 'stone'; return 'stone'; }
  if (inPark(x, z)) { if (Math.abs(x - 83.5) < 3.95 && Math.abs(z - 85.4) < 3.05) return 'wood'; if (Math.abs(x - 100.66) < 1.6 && Math.abs(z - 98.4) < 1.4) return 'sand'; }
  if (y > height(x, z) + .35) return z < 0 ? 'wood' : 'stone'; if (maskAt(x, z, 3) > .5) return 'stone'; if (maskAt(x, z, 1) > .4) return coastZ(x) - z < 60 && Math.hypot(x - SHRINE.x, z - SHRINE.z) > 30 ? 'sand' : 'gravel'; return maskAt(x, z, 2) > .3 ? 'leaf' : 'grass'; }

export class CatSound {
  constructor(A) { this.A = A; this.S = new Map(); this.purrs = []; this.quiet = 0; }
  // 猫ごとの声：体の大きさに合う高さの「声の主」を選び、いつも同じ声で鳴く
  who(a) {
    const V = this.A.voices; if (!V) return null; const s = this.of(a); if (s.v) return s.v; const c = a.c, h = hash3(c.seed, 7, 3), h2 = hash3(c.seed, 11, 5), want = clamp(640 * Math.pow(c.body.size, -1.05) * (1 + (h - .5) * .16) * (c.temper.lazy > .85 ? .94 : 1), 430, 860); let l = Object.entries(V).map(([k, q]) => { const f = q.map(x => x.f).sort((a, b) => a - b)[q.length >> 1]; return { k, q, f, e: Math.abs(Math.log(want / f)) + .22 * hash3(c.seed, k.charCodeAt(0), 9) }; }).sort((a, b) => a.e - b.e)[0]; if (c.id === 'siam') l = { k: 'F', q: V.F, f: 570 }; // シャムは、よく通る長い声
    return s.v = { ...l, rate: clamp(want / l.f, .80, 1.26), raw: want, talk: .8 + .4 * h2 }; }
  of(a) { let s = this.S.get(a); if (!s) this.S.set(a, s = { g: null, gt: 0, u: 0, st: a.st.slice(), jp: null, last: -1, purr: 0, br: rr(0, 3), hit: 0, rp: null, tk: 0 }); return s; }
  mouth(a) { const h = a.s.head; return { x: a.pos.x + h.x, y: a.pos.y + a.hop + h.y, z: a.pos.z + h.z }; }

  // ----- 声 -----
  meow(a, { cut = 0, vol = 1, rate = 1, ref = 2.2, rev = .28, glide = 0, delay = 0, to = null, lp = 0 } = {}) { const v = this.who(a); if (!v) return; const s = this.of(a); let i = R() * v.q.length | 0; if (i === s.last) i = (i + 1) % v.q.length; s.last = i; const q = v.q[i], k = v.rate * rate * rr(.97, 1.03), at = this.mouth(a); this.A.play('meow', { buf: q.b, at, vol: .62 * vol, rate: k, ref, rev, bus: 'voice', dur: cut ? Math.min(cut, q.d / k) : 0, fade: cut ? cut * .45 : 0, glide, delay, to, lp, max: 75 }); }
  say(a, k) {
    const A = this.A, v = this.who(a), at = this.mouth(a), P = (n, vol, o = {}) => A.play(n, { at, vol, bus: 'voice', ref: 1.4, rev: .2, max: 45, ...o }), big = clamp(1 / a.c.body.size, .8, 1.25);
    if (k === 'meow') this.meow(a, { vol: v?.talk ?? 1 }); else if (k === 'mew') this.meow(a, { cut: rr(.30, .42), vol: .62, rate: 1.08, glide: 1.05 }); else if (k === 'puff') P('sniff', .03);
    else if (k === 'trill') this.meow(a, { cut: rr(.34, .48), vol: .62, rate: .84, glide: 1.42, to: (o, t) => { const g = A.c.createGain(), l = A.c.createOscillator(), d = A.c.createGain(); g.gain.value = .52; d.gain.value = .46; l.frequency.setValueAtTime(rr(24, 28), t); l.connect(d).connect(g.gain); l.start(t); l.stop(t + .7); return o.connect(g); } }); // クルルッ：短い声を、のどのふるえで細かく刻む
    else if (k === 'dream') { this.meow(a, { cut: .16, vol: .13, rate: 1.1, lp: 1700 }); if (R() < .6) this.meow(a, { cut: .13, vol: .10, rate: 1.0, lp: 1500, delay: rr(.3, .5) }); }
    else if (k === 'chatter') { if (!v) return; const n = 16 + (R() * 9 | 0); let t = 0; for (let i = 0; i < n; i++) { if (i && R() < .10) t += .16; const q = v.q[i % v.q.length]; A.play('chatter', { buf: q.b, off: q.d * .32, dur: .038, fade: .026, at, vol: .36 * rr(.6, 1), rate: v.rate * rr(1.12, 1.24), delay: t, ref: 1.6, rev: .2, bus: 'voice', max: 40 }); A.play('nibble', { at, vol: .05, delay: t + .03, bus: 'voice', rev: .1, max: 8 }); t += rr(.095, .125); } }
    else if (k === 'howl') P('howl', .55, { rate: clamp(1.12 * big, .9, 1.35), ref: 6, rev: .8, max: 200 }) || this.meow(a, { rate: .86, ref: 5, rev: .8 }); else if (k === 'yowl') P('yowl', .40, { rate: clamp(big, .86, 1.2), ref: 2.5, rev: .35, max: 80 });
    else if (k === 'fight') P('fight', .42, { rate: big, ref: 3, rev: .4, max: 90 }); else if (k === 'growl') P('growl', .26, { rate: big * rr(.94, 1.06) }); else if (k === 'hiss') P('hiss', .34, { rate: rr(.94, 1.08) }); else if (k === 'yawn') P('yawn', .13, { rate: big }); else if (k === 'yawn2') P('yawn', .06, { rate: big * 1.15 }); else if (k === 'sneeze') P('sneeze', .30, { rate: big }); else if (k === 'sigh') P('sigh', .07);
    else this.act(a, k); }
  // ----- 体の音 -----
  act(a, k, v) {
    const A = this.A, F = (n, vol, o = {}) => A.play(n, { at: { x: a.pos.x, y: a.pos.y + .08, z: a.pos.z }, vol, bus: 'foot', ref: 1, rev: .10, rate: rr(.93, 1.08), max: 24, ...o }), M = () => this.mouth(a), sf = () => surface(a.plat, a.pos.x, a.pos.z, a.pos.y);
    if (k === 'lick' || k === 'nibble' || k === 'crunch' || k === 'lap' || k === 'tear') return F(k, v || .08, { at: M() }); if (k === 'cough' || k === 'hic') return F(k, v, { at: M(), bus: 'voice' }); if (k === 'sniff') return F(k, v, { at: M(), max: 5 });
    if (k === 'flap') return F('flap', .22 * a.S, { rev: .2 }); if (k === 'flap2') return F('flap', .10, { rate: 1.45, dur: .7, at: M() }); if (k === 'land') return this.land(a, .5); if (k === 'leap') return F('swipe', .06, { rate: .8 }); if (k === 'thump') return F('thump', .13); if (k === 'drop') return F('clunk', .16, { rate: 1.3 });
    if (k === 'pat') return F('step_' + sf(), v || .06); if (k === 'knead') return F('step_cloth', v); if (k === 'rustle') { const s = sf(); return s === 'grass' || s === 'leaf' ? F('rustle', v || .10, { rate: s === 'leaf' ? 1.15 : .85 }) : F('fur', (v || .10) * .9, { rate: .7 }); } return F(k, v || .08); }
  step(a, i) { const A = this.A, p = a.plant[i], sp = a.speed; if (A.far(p.x, a.pos.y, p.z) > 13) return; const s = surface(a.plat, p.x, p.z, a.pos.y), soft = a.gest.name === '忍び足' ? .4 : 1, loud = { stone: .8, metal: 1.0, wood: 1.0, tile: .85, cloth: .5, grass: .75, leaf: 1.15, gravel: 1.05, sand: .8 }[s]; A.play('step_' + s, { at: { x: p.x, y: a.pos.y, z: p.z }, vol: .105 * loud * soft * lerp(.75, 2.1, smooth(.3, 3.2, sp)) * lerp(.7, 1.25, clamp(a.S - .5)), rate: rr(.9, 1.1) * clamp(1.12 / a.S, .86, 1.25), bus: 'foot', ref: 1, rev: .07, max: 13 }); }
  land(a, e) { const s = surface(a.plat, a.pos.x, a.pos.z, a.pos.y); this.A.play('land_' + s, { at: { x: a.pos.x, y: a.pos.y, z: a.pos.z }, vol: lerp(.16, .42, clamp(e)) * a.S * (s === 'cloth' ? .6 : 1), rate: rr(.92, 1.06) * clamp(1.08 / a.S, .85, 1.2), bus: 'foot', ref: 1.2, rev: .14, max: 26 }); }

  // ----- 毎フレーム -----
  update(dt, st) {
    const A = this.A; this.quiet -= dt; const near = []; for (const a of st.agents) { const D = A.far(a.pos.x, a.pos.y, a.pos.z), s = this.of(a); s.D = D; const J = a.jump, g = a.gest, d = a.duet;
      // 足：地面を離れていた足が、着いた
      for (let i = 0; i < 4; i++) { if (a.st[i] && !s.st[i] && D < 13 && a.moving && !a.lat) this.step(a, i); s.st[i] = a.st[i]; }
      // 跳ぶ・着く
      const ph = J ? J.ph : null; if (ph !== s.jp) { if (D < 28) { if (ph === 'push') { A.play('step_' + surface(a.plat, a.pos.x, a.pos.z, a.pos.y), { at: { ...a.pos }, vol: .16, rate: .9, bus: 'foot', max: 16 }); if (!J.dn && D < 9 && R() < .10) this.say(a, 'trill'); } if (ph === 'touch') this.land(a, J.effort * (J.dn ? 1 : .6)); if ((ph === 'land' || J?.bnc && ph === 'crouch') && s.jp === 'touch') this.land(a, J.effort * (J.dn ? .45 : .3)); /* 前足のあと、少し遅れて後ろ足が着く */ } s.jp = ph; }
      // すべり台
      const r = a.ride, rp = r && r.free !== undefined ? r.ph : null; if (rp !== s.rp) { if (s.rp === 'fly' && !rp) { A.play('land_sand', { at: { ...a.pos }, vol: .5, bus: 'foot', ref: 1.6, max: 40 }); A.play('dig', { at: { ...a.pos }, vol: .22, bus: 'foot', ref: 1.4, delay: .05, max: 30 }); if (R() < .6) this.say(a, 'trill'); } s.rp = rp; }
      // しぐさの進み具合
      { const K = g.claw && a.ctx.claw; if (K) { if (s.cn != null && K.n > s.cn && K.n - s.cn < 4 && D < 24) this.act(a, 'scratch', (g.posture === 'scratchFloor' || g.posture === 'scratchEdge' ? .17 : .25) * rr(.7, 1.1)); s.cn = K.n; } }
      if (g !== s.g) { s.g = g; s.u = 0; if (g.dur > 1e8 && D < 14 && st.time > s.tk && (a.goal?.eat || a.goal?.type === 'food') && !d) { s.tk = st.time + 25; if (R() < .55) this.cue(a, R() < .6 ? 'meow' : 'mew', st); } /* ごはんへ向かう時は、ねだるように鳴く */ s.gt = 0; }
      if (a.gt < s.gt) s.gt = s.u = 0; // 同じしぐさを、もう一度はじめた
      if (g.dur < 1e8) { const row = GS[g.name], u = a.gt / a.gd, u0 = s.gt / a.gd; if (row && D < 60 && !a.via && a.gt > s.gt && a.gt - s.gt < .5) /* 見ていない間に過ぎたぶんは、鳴らさない */ for (const e of row) { if (Array.isArray(e)) { if (e[0] > Math.max(s.u, u0) && e[0] <= u && (e[2] == null || R() < e[2])) this.cue(a, e[1], st); } else if (g.span ? a.gt > e.a * 5 && a.gt < a.gd - (1 - e.b) * 5 : u > e.a && u < e.b) { const n = x => Math.floor(g.m ? (x - e.a) * g.m.dur * e.hz : x * a.gd * e.hz - (e.p || 0)); if (n(u) > n(u0)) this.act(a, e.s, e.v * rr(.7, 1.1)); } } s.u = Math.max(s.u, u); s.gt = a.gt; }
      // けんかの始まりと終わり
      const ds = d ? d.kind + (d.stage > 0 ? 1 : 0) : ''; if (ds !== s.ds) { if (d && d.a === a && ds === 'hiss1' && R() < .75) this.say(d.a.c.temper.bold > d.b.c.temper.bold ? d.a : d.b, 'yowl'); if (d && d.a === a && d.stage === 0 && d.kind !== 'hiss' && D < 14 && R() < .5) this.cue(a, R() < .7 ? 'trill' : 'mew', st); /* 近づきながら、短く声をかける */ if (s.ds === 'hiss1' && !d && a.burst && R() < .45) this.say(a, 'fight'); s.ds = ds; }
      // 光の粒を、前足ではじいた
      const li = a.lit; if (li) { if ((li.hits || 0) > s.hit) { const p = li.G.p; A.play('glint', { at: { x: p.x, y: p.y, z: p.z }, vol: .10, bus: 'foot', ref: 1.2, rev: .5, rate: rr(.9, 1.15) }); this.act(a, 'swipe', .07); } else if (!s.li) A.play('glint', { at: this.mouth(a), vol: .07, bus: 'foot', ref: 1.5, rev: .7, rate: .75 }); s.hit = li.hits || 0; } else s.hit = 0; s.li = !!li;
      // のどのゴロゴロ
      let want = PURR[g.name] && !a.via && g.dur < 1e8 ? PURR[g.name] : 0; if (d && d.stage > 0 && d.kind !== 'hiss' && affinity(d.a.c, d.b.c) > .35) want = Math.max(want, d.kind === 'nose' ? 0 : .85); if (!want && s.purr > .3 && g.tags.includes('rest')) want = .45 * s.purr; /* いったん鳴りだすと、しばらく続く */ s.purr += (want - s.purr) * (1 - Math.exp(-dt * (want > s.purr ? 1.2 : .22))); if (s.purr > .04 && D < 5) near.push([a, s, D]);
      // 寝息
      if (g.tags.includes('sleep') && D < 3.2 && !a.via && (s.br -= dt) < 0) { s.br = rr(3, 3.9); const fat = a.c.body.fat > .8 || a.c.body.flat > .5 || a.c.body.size > 1.12; if (fat && R() < .6) A.play('snore', { at: this.mouth(a), vol: .06, bus: 'voice', rev: .05, rate: clamp(1.1 / a.S, .85, 1.3), max: 4 }); else A.play('breath', { at: this.mouth(a), vol: .032, bus: 'voice', rev: .05, max: 4 }); } }
    this.purring(near, dt); this.slide(st); }
  // 声は、続けざまに重ならないようにする（映っている猫は優先）
  cue(a, k, st) { const loud = k === 'meow' || k === 'howl' || k === 'yowl'; if (loud && a !== st.focus) { if (this.quiet > 0) return; this.quiet = rr(.8, 2); } this.say(a, k); }
  purring(near, dt) {
    const A = this.A; if (!A.b.purr) return; near.sort((a, b) => a[2] - b[2]); while (this.purrs.length < 3) { const s = A.c.createBufferSource(), g = A.c.createGain(), p = A.pan(.55); g.gain.value = 0; s.buffer = A.b.purr[0]; s.loop = true; s.connect(g).connect(p).connect(A.bus.voice); s.start(0, R() * 4); this.purrs.push({ s, g: g.gain, p, a: null, v: 0 }); }
    const L = near.slice(0, 3).map(n => n[0]); for (const q of this.purrs) if (q.a && !L.includes(q.a)) { q.v = 0; q.g.setTargetAtTime(0, A.c.currentTime, .15); q.a = null; } for (const [a, s] of near.slice(0, 3)) { let q = this.purrs.find(q => q.a === a) || this.purrs.find(q => !q.a); if (!q) continue; if (q.a !== a) { q.a = a; q.s.playbackRate.value = clamp(1.05 / Math.sqrt(a.c.body.size), .9, 1.18) * (1 + .06 * (hash3(a.c.seed, 3, 1) - .5)); } A.put(q.p, a.pos.x, a.pos.y + .15, a.pos.z); q.g.setTargetAtTime(.27 * s.purr, A.c.currentTime, .12); } }
  slide(st) { const A = this.A, L = A.L?.slide?.[0]; if (!L) return; const r = park.sliding.find(o => o.ph === 'go'); if (r) { const p = r.a.pos; A.put(L.p, p.x, p.y, p.z); L.p.refDistance = 1.6; L.g.setTargetAtTime(.05 + .26 * clamp(r.v / 4.5), A.c.currentTime, .06); L.s.playbackRate.value = .7 + .16 * r.v; } else L.g.setTargetAtTime(0, A.c.currentTime, .04); }
}
