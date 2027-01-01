// 光の粒：ごくたまにふわりと現れて、一匹の猫がじゃれる。操作はできず、しばらくすると飛び去る
import * as THREE from 'three';
import { U } from './env.js';
import { BI } from './rig.js';
import { POST, BYNAME } from './gestures.js';
import { ground, blocked, direct, findPath, freeNear } from './nav.js';
import { surfY } from './surf.js';
import { hit, segFree } from './solid.js';
import { affinity } from './social.js';
import { clamp, lerp, smooth, TAU } from './util.js';
const NAME = '光にじゃれる', wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion();
// 現れやすさ：次に現れるまでの秒数（時間の流れの設定によらない）。しつこさ：しつこく追う遊びになる割合
export const FREQ = { off: ['出ない', null], rare: ['まれ（15〜30分に1回）', [900, 1800]], normal: ['ふつう（6〜15分に1回）', [360, 900]], some: ['ときどき（3〜6分に1回）', [180, 360]], often: ['よく（1〜2分に1回）', [60, 120]], always: ['ひっきりなし（10〜20秒おき）', [10, 20]] };
export const STICK = { none: ['なし', 0], some: ['たまに（6%ほど）', .06], many: ['多め（25%ほど）', .25], all: ['いつも', 1] };
// 遊びかたの種類：[名前, 出やすさ, 性格による増減]。名前は仕草図鑑にも使う
const mid = v => 1 - Math.abs(v - .5) * 2;
export const KINDS = {
  play: [NAME, 18, () => 1], watch: ['光を目で追うだけ', 12, t => .25 + 1.5 * t.lazy], once: ['光をひと叩きで満足', 12, t => .5 + mid(t.play)], stalk: ['光へ忍び寄る', 12, t => .4 + 1.3 * (1 - t.bold)], chase: ['光と追いかけっこ', 14, t => .1 + 1.6 * t.play],
  jump: ['光めがけて高跳び', 8, (t, a) => (.3 + 1.2 * (a.ag || 0)) * (.4 + t.play)], hide: ['光を見失って探す', 8, t => .4 + .6 * t.play + .5 * t.bold], spin: ['光とぐるぐる', 6, t => .1 + 2 * t.play * (1 - t.lazy)], stick: ['光をしつこく追う', 0, () => 0], duo: ['光を奪い合う', 4, () => 1] };

export class Glow {
  constructor(scene, r = Math.random) {
    this.r = r; this.p = new THREE.Vector3(0, -50, 0); this.tg = new THREE.Vector3(); this.on = 0; this.cat = null; this.k = 3.2; this.hit = 0; this.t = 0; this.dim = false; this.mx = 3.4; this.stick = STICK.some[1]; this.setFreq('normal');
    const VS = z => `varying vec2 v;uniform float uR;void main(){v=position.xy;vec4 q=modelViewMatrix*vec4(0.,0.,0.,1.);q.xy+=position.xy*uR;vec4 c=projectionMatrix*q;vec4 e=projectionMatrix*(q+vec4(0.,0.,${z},0.));c.z=e.z/e.w*c.w;gl_Position=c;}`, m = (z, f, o) => { const u = { uR: { value: .12 }, uA: { value: 0 }, uT: { value: 0 } }, h = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, uniforms: u, vertexShader: VS(z), fragmentShader: f, ...o })); h.frustumCulled = false; h.visible = false; h.castShadow = h.receiveShadow = false; h.renderOrder = 20; scene.add(h); return h; };
    // 芯は奥行きも書きこみ、背景といっしょにぼけないようにする
    this.halo = m('.09', `varying vec2 v;uniform float uA,uT;void main(){float r=length(v),a=atan(v.y,v.x);float k=exp(-r*r*70.)*2.2+exp(-r*5.)*.50*(1.+.22*sin(a*6.+uT*1.7))*smoothstep(1.,.45,r);gl_FragColor=vec4(vec3(1.,.80,.44)*k*uA,1.);}`);
    this.core = m('.01', `varying vec2 v;uniform float uA;void main(){float r=length(v);if(r>1.)discard;gl_FragColor=vec4(vec3(1.,.93,.74)*uA*3.*smoothstep(1.,.3,r),1.);}`, { depthWrite: true });
  }
  R(a, b) { return a + (b - a) * this.r(); }
  // 現れやすさを変える。遊んでいる最中なら、その遊びは最後まで続ける
  setFreq(k) { this.every = (FREQ[k] || FREQ.normal)[1]; if (!this.cat) this.wait = this.every ? this.R(this.every[0] * .5, this.every[1] * .53) : Infinity; }
  // 猫の性格に合わせて、遊びかたを選ぶ
  kind(a) { const t = a.c.temper, r = this.r; if (this.stick >= 1 || r() < this.stick * lerp(.3, 1.7, clamp(t.play))) return 'stick'; const room = !!a.lightRoute(1, 1.7, 3.3), W = Object.entries(KINDS).map(([k, [, w, f]]) => [k, k === 'duo' && !a.lightMate() || !room && (k === 'chase' || k === 'stalk') ? 0 : w * f(t, a)]); let s = r() * W.reduce((n, q) => n + q[1], 0); for (const [k, w] of W) if (w && (s -= w) < 0) return k; return 'play'; }
  // いま映っている猫を優先して選ぶ。遊べる状況の猫がいなければ、少し待つ
  pick(agents, focus) { let b = null, m = 0; for (const a of agents) { if (a !== focus && !(a.d < 12)) continue; if (!a.canLight()) continue; const w = (a === focus ? 8 : 1) * (.25 + a.c.temper.play) * (.5 + .5 * this.r()); if (w > m) { m = w; b = a; } } return b; }
  update(dt, agents, focus, exposure = 1) {
    this.t += dt; this.hit = Math.max(0, this.hit - dt);
    if (!this.cat && (this.wait -= dt) < 0) { const a = this.pick(agents, focus); if (a) a.startLight(this, false, this.kind(a)); else this.wait = this.every[1] < 60 ? .5 : 3; }
    if (!this.cat && this.on < .01) { this.halo.visible = this.core.visible = false; U.uMote.value.w = 0; return; }
    const lit = this.cat && !this.cat.lit?.bye && !this.dim; this.on += ((lit ? 1 : 0) - this.on) * (1 - Math.exp(-dt * (lit ? 3 : this.dim ? 4 : 1.7)));
    const t = this.t, k = 1 - Math.exp(-dt * this.k); _a.copy(this.tg).add(_b.set(Math.sin(t * 3.1) * .010 + Math.sin(t * 7.3) * .004, Math.sin(t * 4.3) * .009, Math.cos(t * 2.7) * .010)); _a.sub(this.p).multiplyScalar(k); const mx = this.mx * dt; if (_a.length() > mx) _a.setLength(mx); this.p.add(_a);
    const y = Math.max(ground(this.p.x, this.p.z), this.floor ?? -99) + .028; if (this.p.y < y) this.p.y = y;
    const tw = this.on * (.90 + .10 * Math.sin(t * 11) * Math.sin(t * 4.1)), e = 1 / Math.max(.2, exposure), nt = U.uNight.value; for (const h of [this.halo, this.core]) { h.visible = this.on > .01; h.position.copy(this.p); h.material.uniforms.uT.value = t; } this.halo.material.uniforms.uA.value = tw * e * lerp(1, .55, nt); this.core.material.uniforms.uA.value = tw * e * lerp(1, .8, nt); this.core.material.uniforms.uR.value = .0075; this.halo.material.uniforms.uR.value = .12;
    U.uMote.value.set(this.p.x, this.p.y, this.p.z, tw * e * lerp(1.5, .8, nt)); }
  // 猫が離れたら、次の出番まで長く休む
  free() { this.cat = null; this.floor = null; this.dim = false; this.mx = 3.4; this.wait = this.every ? this.R(...this.every) : Infinity; }
}

// 猫の側のふるまい。Agent に混ぜて使う
export const LightPlay = {
  // のんびり起きていて、まわりに少し余裕がある時だけ
  canLight() { const g = this.gest; return !this.lit && this.can() && !this.follow && !this.replan && !['drink', 'scratch', 'dig', 'fish', 'threat', 'social'].some(t => g.tags.includes(t)) && !this.goal?.bowl && !(this.exact && this.path) && this.speed < 1.2 && hit(this.pos.x, this.pos.z, this.pos.y + .05, this.pos.y + .3, .30) <= 0 && this.nb.every(o => Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z) > .7); },
  startLight(G, quick, kind = 'play') {
    if (G.cat && G.cat !== this) G.cat.endLight(); if (this.path) this.resume = { path: this.path, v0: this.v0, mood: this.wk || '歩く', goal: this.goal, steps: this.steps }; this.path = null; this.face = this.after = null; const te = this.c.temper;
    this.lit = { G, t: 0, d: lerp(15, 27, clamp(te.play)) + this.r() * 7, act: '', n: 0, nt: 0, bt: .3, bat: null, bye: false, zest: clamp(te.play * 1.1 - Math.max(0, te.lazy - .5) + .15), say: '光を見つけた', kind, x0: this.pos.x, z0: this.pos.z };
    this.lit.it = this['p_' + kind](this.lit, G); G.cat = this; G.wait = 1e9; G.on = 0; G.k = 2.6; G.dim = false; G.mx = 3.4; G.floor = this.plat ? this.pos.y : null; const s = this.r() < .5 ? 1 : -1; this.lightAt(s * this.r2(.08, .22), this.r2(.34, .46), this.r2(.50, .62), G.p); this.lightAt(-s * .05, this.r2(.26, .36), this.r2(.42, .52), G.tg); this.lookAt = G.p;
    const p = this.gest.posture, stay = ['sit', 'sitTall', 'loaf', 'sphinx', 'crouch', 'stand', 'proud'].includes(p) ? p : 'sit'; this.act('see', stay === 'proud' ? 'stand' : stay, quick ? 1.3 : 1.6 + this.r() * .9, .5); },
  r2(a, b) { return a + (b - a) * this.r(); },
  // 猫から見た位置（横・高さ・前、体格に比例）を、世界の位置にする
  lightAt(x, y, z, o) { this.toW(x * this.S, z * this.S, o); o.y = this.pos.y + y * this.S; if (hit(o.x, o.z, o.y - .04, o.y + .04, .05) > 0) { this.toW(-x * this.S, z * .8 * this.S, o); o.y = this.pos.y + y * this.S; } return o; },
  act(k, posture, dur, mix) { const l = this.lit; l.act = k; l.at = 0; l.bat = null; const B = BYNAME[KINDS[l.kind][0]]; this.play(Object.assign(Object.create(B), { of: B, name: NAME, posture, dur, fn: (P, t, u, w, c) => this.lightPose(P, t, u, w, c) }), dur, mix); },
  // 次に何をするか：座って叩く・立ち上がる・低く狙って飛びかかる・追いかける
  // 遊びかたごとの手順（p_…）を一歩進める。手順が終われば、光は去る
  nextLight() { const l = this.lit, G = l.G; if (l.bye) return this.endLight(true); this.lookAt = G.p; l.route = null; if (!l.it.next().done || this.lit !== l) return; l.quiet ? this.endLight() : this.farewell(); },
  *p_play(l) { while (l.t <= l.d) { this.playStep(); yield; } },
  playStep() {
    const l = this.lit, G = l.G, r = this.r, open = !this.plat, run = open && this.lightRun(), leap = open && this.lightLeap(), z = l.zest, last = l.act;
    const W = [['sit', 1], ['low', .8], ['up', open || !this.plat.along ? .25 + 1.1 * z : 0], ['leap', leap ? .15 + 1.2 * z : 0], ['run', run ? .10 + 1.3 * z : 0]].map(([k, w]) => [k, k === last ? w * .12 : l.n < 1 && k !== 'sit' && k !== 'low' ? 0 : w]); let s = r() * W.reduce((a, b) => a + b[1], 0), k = 'sit'; for (const [q, w] of W) if ((s -= w) < 0) { k = q; break; } l.n++; if (k === 'sit') return this.swat('sit', this.r2(3.6, 5.6)); if (k === 'low') return this.swat('low', this.r2(3.0, 4.6)); if (k === 'up') return this.swat('up', this.r2(2.8, 4.4));
    if (k === 'leap') return this.leapAt(leap);
    l.say = '光を追いかける'; G.k = 3; G.tg.set(run.x, ground(run.x, run.z) + .09, run.z); this.burst = true; const v = lerp(1.25, 2.3, clamp(z * .6 + (this.ag || 0) * .4)) * Math.sqrt(this.S); l.act = 'run'; l.at = 0; this.go4([[run.sx, run.sz]], '小走り', v); this.burst = false; this.pauseAt = 99; },
  // ---- 遊びの部品 ----
  // 前足で光を叩く：座って・低く構えて・立ち上がって
  swat(k, dur, say = NAME) { const l = this.lit; if (k === 'up' && this.plat?.along) k = 'sit'; l.nt = 0; l.bt = this.r2(.35, .8); l.G.k = 3.6; l.say = say; this.act(k, { sit: 'sit', low: 'pounce', up: 'up' }[k], dur, k === 'up' ? .75 : undefined); },
  leapAt(to, say = '光に飛びかかる') { const l = this.lit; l.say = say; l.to = to; l.esc = false; l.G.tg.copy(to); l.G.k = 4; this.act('leap', 'pounce', 3.9, .8); },
  // 体の前に光をとどめたまま、跳べるなら跳び、無理なら低く叩く
  pounceOr(dur, say) { const to = !this.plat && this.lightLeap(); to ? this.leapAt(to, say) : this.swat('low', dur); },
  // 走る道すじ：開けた場所を n か所つなぐ。光が先を行き、猫が追う
  lightRoute(n, a, b, spread = 2.2) { if (this.plat) return null; const L = []; let x0 = this.pos.x, z0 = this.pos.z, y0 = this.yaw; for (let k = 0; k < n; k++) { let q = null; for (let i = 0; i < 12 && !q; i++) { const w = y0 + (this.r() - .5) * (i > 7 ? 6.2 : spread), d = this.r2(a, i > 5 ? (a + b) / 2 : b), x = x0 + Math.sin(w) * d, z = z0 + Math.cos(w) * d; if (this.clearAt(x, z) && dry(x0, z0, x, z) && direct(x0, z0, x, z) && Math.abs(ground(x, z) - ground(x0, z0)) < .3 * d) q = { x, z, w }; } if (!q) break; L.push(q); x0 = q.x; z0 = q.z; y0 = q.w; } return L.length ? L : null; },
  clearAt(x, z, r = .24) { const g = ground(x, z); return !blocked(x, z) && hit(x, z, g + .03, g + .34, r, true) <= 0 && !this.w.agents.some(o => o !== this && Math.hypot(o.pos.x - x, o.pos.z - z) < .8); },
  chase(R, v, say = '光を追いかける') { const l = this.lit, G = l.G, e = R[R.length - 1], f = this.fa + .16 * this.S, v1 = v * Math.sqrt(this.S); l.say = say; l.route = R; l.ri = 0; G.k = 4; G.mx = Math.max(3.4, v1 + 1.6); l.act = 'run'; l.at = 0; this.burst = true; this.go4(R.map((q, i) => i < R.length - 1 ? [q.x, q.z] : [e.x - Math.sin(e.w) * f, e.z - Math.cos(e.w) * f]), v1 > 2.6 ? '全力で駆ける' : '小走り', v1); this.burst = false; this.pauseAt = 99; },
  speedy(a, b) { return lerp(a, b, clamp(this.lit.zest * .6 + (this.ag || 0) * .4)); },
  faceTo(x, z) { const l = this.lit; l.act = 'turn'; l.at = 0; this.face = Math.atan2(x - this.pos.x, z - this.pos.z); this.after = () => this.lit === l && this.nextLight(); },
  walkTo(path, mood, v) { const l = this.lit; l.act = 'walk'; l.at = 0; this.go4(path, mood, v); this.pauseAt = 99; },
  // ---- 遊びかたの手順 ----
  // 目で追うだけ：寝そべったまま首と目で追い、そのうちどうでもよくなる
  *p_watch(l, G) { const p = this.gest.posture, q = p === 'loaf' || p === 'sphinx' ? p : this.r() < .6 ? 'sphinx' : 'loaf'; l.say = '光を目で追う'; G.k = 1.6; this.act('gaze', q, this.r2(8, 14)); yield; l.say = '光に興味をなくす'; this.lookAt = null; this.act('bored', q, this.r2(3.6, 5)); yield; l.quiet = true; },
  // ひと叩きで満足：一、二度叩いただけで毛づくろい。光だけが所在なく漂う
  *p_once(l, G) { this.swat('sit', 2.6, '光をちょいと叩く'); l.cap = this.r() < .6 ? 1 : 2; yield; l.cap = 0; l.say = 'もう満足して、毛づくろい'; this.lookAt = null; this.play('前脚をなめる', this.r2(5, 7.5)); l.act = 'drift'; l.at = 0; G.k = 1.8; yield; l.quiet = true; },
  // 忍び寄り：低く進んでは止まり、届く所まで来たら一撃
  *p_stalk(l, G) {
    const R = this.lightRoute(1, 2.1, 3.3, 1.5), q = R && R[0], D = .66 + this.fa + .05 * this.S; if (!q) { l.d = l.t + 14; return yield* this.p_play(l); }
    l.q = new THREE.Vector3(q.x, ground(q.x, q.z) + .07, q.z); G.k = 2.4; G.tg.copy(l.q); l.say = '離れた光を見すえる'; this.act('eye', 'crouch', this.r2(1.8, 2.6)); yield;
    for (let i = 0; i < 9; i++) { const dx = q.x - this.pos.x, dz = q.z - this.pos.z, d = Math.hypot(dx, dz), m = d - D; if (m < .14) break; const s = m < .6 ? m : this.r2(.35, .75), x = this.pos.x + dx / d * s, z = this.pos.z + dz / d * s; l.say = '光へ忍び寄る'; this.walkTo([[x, z]], '忍び足'); l.act = 'creep'; yield; l.say = '息をひそめて狙う'; this.act('eye', 'stalk', this.r2(.7, 2)); yield; }
    l.q = null; this.pounceOr(3); yield; if (this.r() < .7) { this.swat('low', this.r2(2, 3.2)); yield; } },
  // 追いかけっこ：逃げる光を走って追い、追いついては叩く
  *p_chase(l) { const n = 3 + (this.r() * 4 | 0); this.swat('low', 1.7); yield; for (let i = 0; i < n; i++) { const R = this.lightRoute(this.r() < .4 ? 2 : 1, 1.7, 3.4); if (R) { this.chase(R, this.speedy(1.6, 2.9)); yield; } if (i === n - 1 || this.r() < .25) this.pounceOr(2.4); else this.swat(this.r() < .55 ? 'low' : this.r() < .5 ? 'sit' : 'up', this.r2(1.7, 2.8)); yield; } },
  // 高跳び：頭の上の光へ、伸びあがっては跳ぶ
  *p_jump(l, G) { const y = this.pos.y, sky = !this.plat && hit(this.pos.x, this.pos.z, y + .4, y + 1.25, .22) <= 0, n = 3 + (this.r() * 3 | 0); this.swat('up', 2.2, '頭の上の光に手をのばす'); yield; for (let i = 0; i < n; i++) { if (sky) { l.say = '光めがけて跳びあがる'; G.k = 5; l.got = false; this.act('hop', 'up', 2.2, .3); yield; } if (i < n - 1 && (!sky || this.r() < .55)) { this.swat('up', this.r2(1.5, 2.4), '頭の上の光に手をのばす'); yield; } } },
  // 見失って探す：光が物かげへ消える。のぞいて、嗅いで、あきらめかけた頃に後ろから現れる
  *p_hide(l, G) {
    this.swat('sit', this.r2(2, 3)); yield; const q = this.lightCover(); l.say = '光を見失う'; G.k = 3.2; G.tg.set(q.x, ground(q.x, q.z) + .06, q.z); this.act('lose', 'sit', 2.4); yield; G.dim = true; this.lookAt = null;
    if (q.at) { l.say = '消えた光をさがす'; this.walkTo([q.at], '歩く'); yield; this.lookAt = null; }
    for (const g of [q.cover ? '物かげをのぞきこむ' : '地面のにおいを嗅ぐ', this.r() < .5 ? '首をかしげる' : q.cover ? '地面のにおいを嗅ぐ' : 'きょろきょろ見回す']) { l.say = '消えた光をさがす'; this.lookAt = null; this.play(g, this.r2(3.2, 4.6)); l.act = 'seek'; l.at = 0; yield; }
    this.lightAt((this.r() < .5 ? 1 : -1) * .14, .2, -.62, G.p); G.tg.copy(G.p); G.dim = false; G.k = 2.4; G.on = 0; l.say = '後ろに、光がいる'; this.lookAt = null; this.play('物音にはっと振り向く', 1.4); l.act = 'behind'; l.at = 0; yield;
    if (!this.plat) { this.faceTo(G.p.x, G.p.z); yield; } else this.lightAt(0, .2, .3, G.tg); this.pounceOr(3, '見つけた光に飛びつく'); yield; this.swat(this.r() < .5 ? 'sit' : 'low', this.r2(2.6, 4)); yield; },
  // ぐるぐる：体のまわりを回る光につられて回り、目を回して座りこむ
  *p_spin(l, G) { if (this.plat) { l.d = l.t + 12; return yield* this.p_play(l); } l.sg = this.r() < .5 ? 1 : -1; this.swat('low', 1.6); yield; for (let i = 0, n = this.r() < .4 ? 2 : 1; i < n; i++) { l.say = '光につられて、ぐるぐる回る'; G.k = 9; G.mx = 4.5; this.act('spin', 'stand', n > 1 ? this.r2(4, 5) : this.r2(6, 8.5), .4); yield; l.sg = -l.sg; } l.say = '目が回って、よろける'; G.k = 1.4; this.lookAt = null; this.act('dizzy', 'stand', 1.9, .4); yield; this.lookAt = null; l.say = '目が回って、座りこむ'; this.act('dizzy', 'sit', 3); yield; },
  // しつこく追う：光が去ろうとしても走って追いつき、また叩く。息を整えるあいだも目は離さない
  *p_stick(l, G) {
    l.d = this.r2(60, 150); let rest = this.r2(24, 36), last = ''; this.swat('low', 2.4); yield;
    while (l.t < l.d) {
      for (let i = 0, n = 1 + (this.r() * 3 | 0); i < n && l.t < l.d; i++) { let k = ['low', 'sit', 'up', 'leap', 'leap'][this.r() * 5 | 0]; if (k === last) k = 'low'; last = k; k === 'leap' ? this.pounceOr(2.6) : this.swat(k, this.r2(1.8, 3.4)); yield; }
      if (l.t > rest) { rest = l.t + this.r2(28, 40); l.say = '息を整えながら、光から目を離さない'; G.k = 2; this.act('pant', this.r() < .5 ? 'sphinx' : 'sit', this.r2(4, 6.5)); yield; }
      l.say = '逃げる光を、あきらめない'; this.lightAt(this.r2(-.4, .4), this.r2(.5, .9), this.r2(.9, 1.4), G.tg); G.k = 2; this.act('flee', this.plat ? 'sit' : 'crouch', this.r2(.6, 1)); yield;
      const R = this.lightRoute(2 + (this.r() * 2 | 0), 2, 4.6, 1.7); if (R) { this.chase(R, this.speedy(2.1, 3.6), '逃げる光に追いすがる'); yield; } }
    // 結末は三通り：力つきる・捕まえたつもり・未練
    let e = this.r() * 3 | 0; const leap = e === 1 && !this.plat && this.lightLeap(); if (e === 1 && !leap) e = 2; if (e === 0 && (this.plat || this.tight())) e = 2; l.fin = e;
    if (e === 0) { l.say = '力つきて、寝たまま手だけのばす'; this.play('寝転んで前足を宙に泳がせる', this.r2(6, 8)); l.act = 'flop'; l.at = 0; G.k = 2; yield; this.lookAt = null; G.dim = true; l.say = '遊び疲れて、ひと休み'; this.play('横になる', this.r2(6, 9)); l.act = 'done'; yield; }
    else if (e === 1) { l.gone = true; this.leapAt(leap, '光を押さえこむ'); yield; this.lookAt = null; l.say = '捕まえたはずの光が、いない'; this.act('peek', 'pounce', 4.6); yield; this.play('首をかしげる', 3); l.act = 'done'; this.lookAt = null; yield; }
    else { l.far = this.lightAt(this.r2(-.5, .5), 1.7, 1.1, new THREE.Vector3()); G.tg.copy(l.far); G.k = 1.2; l.say = '光が消えた空を、見上げている'; this.lookAt = l.far; this.act('yearn', 'sitTall', this.r2(10, 14)); yield; this.lookAt = l.far; this.play('声を出さずに鳴く', 2.6); l.act = 'done'; yield; }
    l.quiet = true; },
  // 奪い合い：仲のよい猫が割りこんで、光を取り合い、最後はどちらかが譲る
  *p_duo(l, G) {
    let D = null; for (let i = 0; i < 4 && !D; i++) { const o = l.call || this.lightMate(); if (!o || o.jump || o.plat || o.ride || o.duet || o.lit) break; if (this.joinLight(o)) { D = l.D; break; } const R = this.lightRoute(1, 1.5, 3, 6); if (!R) break; this.chase(R, this.speedy(1.5, 2.4)); yield; } // 場所が狭ければ、ひらけた所へ光を追ってから
    if (!D) { l.d = l.t + 16; return yield* this.p_play(l); }
    while (!D.off && !D.ready && l.t < 16) { this.swat(this.r() < .6 ? 'sit' : 'low', this.r2(1.6, 2.4)); yield; } if (!D.ready) D.b.endLight?.(true);
    const until = l.t + this.r2(24, 36); let race = l.t + this.r2(8, 11); while (!D.off && l.t < until) {
      if (l.t > race && !this.plat) { race = l.t + this.r2(10, 14); if (this.raceTo()) { l.say = '逃げた光を、二匹で追う'; yield; this.faceTo(D.q.x, D.q.z); yield; continue; } }
      this.rally(); yield; }
    if (D.off) { this.swat('sit', this.r2(3, 4.5)); yield; return; }
    D.win = this.c.temper.bold + this.r() * .5 > D.b.c.temper.bold + this.r() * .5 ? this : D.b; D.stage = 'end'; D.turn = D.win; if (D.win === this) { this.swat('low', 3.4, `${D.b.c.name}から、光をとった`); yield; } else { yield* this.giveWay(D.b); l.quiet = true; } },
  *p_mate(l, G) {
    const D = l.D, a = D.a; yield; this.faceTo(D.q.x, D.q.z); yield; D.ready = true;
    while (!D.off && D.stage !== 'end') { if (D.stage === 'race' && !l.raced) { l.raced = true; l.say = '逃げた光を、二匹で追う'; this.walkTo([D.mb], '小走り', D.v); yield; this.faceTo(D.q.x, D.q.z); yield; l.raced = false; if (D.stage === 'race') D.stage = ''; continue; } this.rally(); yield; }
    if (D.win === this) { this.swat('low', 3.4, `${a.c.name}から、光をとった`); yield; } else if (D.win) yield* this.giveWay(a); l.quiet = true; while (!D.off) { this.act('envy', 'sit', 1.5); yield; } },
  *giveWay(o) { const l = this.lit; l.say = `${o.c.name}に譲って、毛づくろい`; this.lookAt = null; this.play(this.r() < .5 ? '前脚をなめる' : '胸元をなめる', 4.6); l.act = 'done'; yield; },
  // 自分の番なら叩き、相手の番なら身を乗り出して待つ
  rally() { const D = this.lit.D, o = D.a === this ? D.b : D.a; if (D.turn === this) { this.swat('sit', this.r2(2.4, 3.4), `${o.c.name}と、光を奪い合う`); this.lit.bt = .15; } else { this.lit.say = `${o.c.name}と、光を奪い合う`; this.act('envy', 'sit', this.r2(2, 3)); } },
  // 一緒に遊べそうな、仲のよい猫
  lightMate(far = 6, f = .35) { let b = null, m = f; for (const o of this.w.agents) { if (o === this || Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z) > far || Math.abs(o.pos.y - this.pos.y) > .6 || affinity(this.c, o.c) < m || !o.canLight()) continue; m = affinity(this.c, o.c); b = o; } return b; },
  // 光をはさんで向かい合う位置をさがし、相手を走らせる
  joinLight(o) {
    if (this.plat) return false; const S = (this.S + o.S) / 2, R = .40 * S, q = this.toW(0, R, new THREE.Vector3()).clone(); let m = null; for (const a of [0, .5, -.5, .9, -.9]) { const x = q.x + Math.sin(this.yaw + a) * R, z = q.z + Math.cos(this.yaw + a) * R, g = ground(x, z); if (blocked(x, z) || Math.abs(g - this.pos.y) > .12 || hit(x, z, g + .03, g + .34, .18, true) > 0 || this.w.agents.some(c => c !== this && c !== o && Math.hypot(c.pos.x - x, c.pos.z - z) < .5)) continue; m = [x, z]; break; } if (!m) return false;
    const P = []; const v = this.toL(o.pos, _c); if (v.z < .55) { const w = this.toW((v.x < 0 ? -1 : 1) * .95, .5, _b); if (!blocked(w.x, w.z)) P.push([w.x, w.z]); } const s = P[0] || m, path = findPath(o.pos.x, o.pos.z, ...s); if (!path) return false; const L = [...path.slice(1, -1), ...P, m];
    if (o.path) o.resume = { path: o.path, v0: o.v0, mood: o.wk || '歩く', goal: o.goal, steps: o.steps }; o.path = o.face = o.after = null; const D = this.lit.D = { a: this, b: o, q, turn: this, tt: 3, hits: 0, stage: '', ready: false, off: false, v: 1.7 * Math.sqrt(o.S) }, te = o.c.temper;
    o.lit = { G: this.lit.G, D, kind: 'duo', t: 0, d: 99, act: '', n: 0, nt: 0, bt: .3, bat: null, bye: false, zest: clamp(te.play), say: '光に気づいて、駆けよる', x0: o.pos.x, z0: o.pos.z }; o.lit.it = o.p_mate(o.lit, this.lit.G); o.lit.it.next(); o.lookAt = this.lit.G.p; o.burst = true; o.walkTo(L, '小走り', D.v); o.burst = false; return true; },
  // 光が逃げた先へ二匹で走る。着いたら、また光をはさむ
  raceTo() { const D = this.lit.D, o = D.b, G = this.lit.G; for (let i = 0; i < 8; i++) { const R = this.lightRoute(1, 1.5, 2.8, 5); if (!R) return false; const e = R[0], r = .40 * (this.S + o.S) / 2, at = (w, c) => { const x = e.x - Math.sin(w) * r, z = e.z - Math.cos(w) * r, g = ground(x, z); return blocked(x, z) || hit(x, z, g + .03, g + .34, .18, true) > 0 || !direct(c.pos.x, c.pos.z, x, z) ? null : [x, z]; }, w = Math.atan2(e.x - o.pos.x, e.z - o.pos.z), d = wrap(w - e.w), wb = e.w + (d < 0 ? -1 : 1) * Math.max(1.9, Math.abs(d)), ma = at(e.w, this), mb = at(wb, o); if (!ma || !mb) continue; D.q.set(e.x, 0, e.z); D.mb = mb; D.stage = 'race'; D.turn = this.r() < .5 ? this : o; D.tt = 4; D.hits = 0; G.k = 4; G.tg.set(e.x, ground(e.x, e.z) + .2, e.z); this.burst = true; this.walkTo([ma], '小走り', 1.7 * Math.sqrt(this.S)); this.burst = false; return true; } return false; },
  // 光が隠れる場所：物かげがあればその裏、なければ少し離れた地面の近く
  lightCover() { const y = this.pos.y + .2, X = this.pos.x, Z = this.pos.z; if (!this.plat) for (let i = 0; i < 40; i++) { const a = this.yaw + (this.r() - .5) * 4.4, d = this.r2(.9, 3.4), x = X + Math.sin(a) * d, z = Z + Math.cos(a) * d, g = ground(x, z); if (Math.abs(g - this.pos.y) > .3 || hit(x, z, g + .02, g + .1, .04) > 0 || segFree(X, Z, x, z, y - .06, y, .02)) continue; for (let e = d - .25; e > .3; e -= .15) { const p = [X + Math.sin(a) * e, Z + Math.cos(a) * e]; if (this.clearAt(...p, .2) && direct(X, Z, ...p)) return { x, z, cover: true, at: e > .5 ? p : null }; } }
    const R = this.lightRoute(1, 1.1, 1.9, 2); if (R) { const q = R[0], f = this.fa + .2 * this.S; return { x: q.x, z: q.z, at: [q.x - Math.sin(q.w) * f, q.z - Math.cos(q.w) * f] }; } const w = this.toW(.1, .5, _b); return { x: w.x, z: w.z }; },
  // 図鑑から「奪い合う」を選んだ時：近くに仲間がいなければ、映っていない所にいる仲のよい猫を呼びよせる
  callMate(seenAt) { const near = this.lightMate(14, -.2); if (near) return near; const L = this.w.agents.filter(o => o !== this && !o.ride && !o.duet && !o.lit && !o.jump && !seenAt(o.pos)).sort((a, b) => affinity(this.c, b.c) - affinity(this.c, a.c)), o = L[0]; if (!o) return null; for (let i = 0; i < 60; i++) { const a = this.r() * TAU, d = this.r2(3, 7), f = freeNear(this.pos.x + Math.sin(a) * d, this.pos.z + Math.cos(a) * d, .5); if (!f || !this.clearAt(...f) || (i < 40 && seenAt({ x: f[0], y: this.pos.y, z: f[1] })) || Math.abs(ground(...f) - this.pos.y) > .6 || !findPath(...f, this.pos.x, this.pos.z, 4000)) continue;
      if (o.goal) { o.goal.by = null; if (o.goal.src) o.goal.src.by = null; } for (const k of ['path', 'resume', 'face', 'after', 'steps', 'via', 'follow', 'back', 'reach', 'soon', 'lookAt', 'plat', 'goal']) o[k] = null; o.queue = []; o.replan = true; o.exact = false; o.pos.set(f[0], ground(...f), f[1]); o.yaw = o.hd = Math.atan2(this.pos.x - f[0], this.pos.z - f[1]); o.om = o.speed = 0; o.moving = false; o.s.tw = null; o.s.bOn = false; o.body.on = false; o.play('しっぽを立てて挨拶', 9); o.mixT = 1; return o; } return null; },
  // 走って追える、開けた方向をさがす
  lightRun() { for (let i = 0; i < 7; i++) { const a = this.yaw + (this.r() - .5) * 2.4, d = this.r2(1.3, 2.7), x = this.pos.x + Math.sin(a) * d, z = this.pos.z + Math.cos(a) * d, f = this.fa + .16 * this.S, sx = x - Math.sin(a) * f, sz = z - Math.cos(a) * f, g = ground(x, z); if (blocked(x, z) || blocked(sx, sz) || !direct(this.pos.x, this.pos.z, x, z) || Math.abs(g - this.pos.y) > .3 * d || hit(x, z, g + .03, g + .34, .24, true) > 0 || this.w.agents.some(o => o !== this && Math.hypot(o.pos.x - x, o.pos.z - z) < .8)) continue; return { x, z, sx, sz }; } return null; },
  lightLeap() { const s = Math.sin(this.yaw), c = Math.cos(this.yaw), q = [.35, .6, .85, 1.1]; for (const d of q) { const x = this.pos.x + s * d, z = this.pos.z + c * d, g = ground(x, z); if (blocked(x, z) || Math.abs(g - this.pos.y) > .16 || hit(x, z, g + .03, g + .4, .16, true) > 0 || this.nb.some(o => Math.hypot(o.pos.x - x, o.pos.z - z) < .45)) return null; } const d = .66 + this.fa + .05 * this.S, o = new THREE.Vector3(this.pos.x + s * d, 0, this.pos.z + c * d); o.y = ground(o.x, o.z) + .05; return o; },
  // 光は高く舞いあがって消え、猫はしばらくその先を見ている
  farewell() { const l = this.lit, G = l.G; l.bye = true; l.say = '消えた光をさがす'; G.k = 1.1; this.lightAt(this.r2(-.5, .5), 1.5, .9, G.tg); this.act('bye', this.gest.posture === 'up' || this.gest.posture === 'stand' ? 'sit' : this.gest.posture, 2.8 + this.r()); },
  endLight(soft) { const l = this.lit, D = l?.D; if (!l) return; this.lit = null; this.lookAt = this.face = this.after = null; if (l.G.cat === this) l.G.free(); this.path = null;
    if (D && !D.off) { D.off = true; if (D.a === this) D.b.endLight(true); else D.turn = D.a; }
    // 遊びながら離れた所まで来ていたら、行き先を選びなおす
    if (!this.resume && !this.plat && Math.hypot(this.pos.x - l.x0, this.pos.z - l.z0) > 1.2) { if (this.goal) { this.goal.by = null; if (this.goal.src) this.goal.src.by = null; if (this.goal.x == null) this.goal = null; } this._last = null; this.queue = []; this.replan = true; }
    if (soft) this.play(this.r() < .5 ? 'きょろきょろ見回す' : '首をかしげる'); },
  // 毎フレーム：光の行き先と、前足を出す頃合い
  lightTick(dt) {
    const l = this.lit, G = l.G; const D = l.D, a = l.act, mine = !D || D.turn === this; l.t += dt; l.at += dt; if (l.bye) return;
    if (a === 'leap') return this.leapTick(l, G); if (a === 'run' || a === 'walk' || a === 'creep' || a === 'turn') { if (l.at > (a === 'turn' ? 5 : 14)) { this.path = this.face = this.after = null; return this.nextLight(); } if (l.route) this.leadTick(l, G); return; }
    if (D) { if (mine && !D.off) { D.tt -= dt; if (D.ready && D.stage !== 'end' && !l.bat && (D.tt < 0 || D.hits > 1)) { D.turn = D.a === this ? D.b : D.a; D.tt = this.r2(2.4, 4); D.hits = 0; G.k = 5; } } const cut = D.stage === 'race' && D.b === this && !l.raced ? .1 : D.stage === 'end' && a !== 'done' && !l.fin ? .1 : a === 'envy' && mine ? .1 : a === 'sit' && !mine && !l.bat ? .3 : 9; if (D.stage === 'end' && cut < 1) l.fin = 1; if (cut < 1 && !this.via && (a === 'envy' || a === 'sit')) this.gd = Math.min(this.gd, this.gt + cut); if (!mine) { l.bat = l.bat && l.bat.t < 1 && (l.bat.t += dt / l.bat.d) < 1 ? l.bat : null; return; } }
    if (!k0(a)) return this.roamTick(l, G, dt);
    // 光は体の前の届くあたりを、ふらふらと移っていく
    if ((l.nt -= dt) < 0) { l.nt = this.r2(.55, 1.5); const x = this.r2(-.13, .13), k = l.act; if (k === 'up') this.lightAt(x * .8, this.r2(.46, .58), this.r2(.16, .24), G.tg); else if (k === 'low') this.lightAt(x, this.r2(.035, .10), this.r2(.26, .34), G.tg); else this.lightAt(x, this.r2(.16, .32), this.r2(.23, .30), G.tg); }
    { if (!l.bat && (l.bt -= dt) < 0 && this.mixT > .8 && this.gd - this.gt > .9) { const q = this.toL(G.p, _a); l.bat = { t: 0, d: this.r2(.36, .52), n: l.cap || 1 + (this.r() * 3 | 0), s: q.x >= 0 ? 'L' : 'R', two: l.act === 'up' && this.r() < .45 }; } const b = l.bat; if (b) { b.t += dt / b.d; if (b.t >= 1) { if (--b.n > 0) { b.t = 0; b.s = b.s === 'L' ? 'R' : 'L'; } else { l.bat = null; l.bt = l.cap ? 99 : D ? this.r2(.2, .5) : this.r2(.5, 1.5); } } } }
    // 前足が当たると、光ははじかれて逃げる
    if (this.solved && G.hit <= 0 && l.bat && l.bat.t > .3) for (const s of ['L', 'R']) { const q = this.s.p[BI['toeF' + s + '1']], p = this.toL(G.p, _a); if (Math.hypot(q.x - p.x, q.y - (G.p.y - this.pos.y), q.z - p.z) < .055 * this.S) { G.hit = .35; G.k = 7; l.nt = .45; const y = clamp((G.p.y - this.pos.y) / this.S + this.r2(-.03, .12), .04, .62); this.lightAt((s === 'L' ? -1 : 1) * this.r2(.10, .22), y, this.r2(.27, .40), G.tg); l.hits = (l.hits || 0) + 1; if (D) D.hits++; break; } } if (G.hit <= 0 && G.k > 3.6) G.k = 3.6; },
  // 走っている間、光は猫の少し先を逃げていく
  leadTick(l, G) { const R = l.route, q = R[l.ri]; if (l.ri < R.length - 1 && Math.hypot(G.p.x - q.x, G.p.z - q.z) < .3) return void l.ri++; const d = Math.hypot(G.p.x - this.pos.x, G.p.z - this.pos.z), k = clamp((1.5 - d) / .6), t = G.t; _a.set(q.x - G.p.x, 0, q.z - G.p.z); const L = _a.length(), s = Math.min(L, .18 + k * (.5 + .30 * this.speed)); if (L > 1e-3) _a.multiplyScalar(s / L); G.tg.set(G.p.x + _a.x, 0, G.p.z + _a.z); G.tg.y = ground(G.tg.x, G.tg.z) + .11 + .06 * Math.sin(t * 5.3); G.k = 6; },
  // 叩かない間の、光の漂いかた
  roamTick(l, G, dt) {
    const a = l.act, R = (p, q) => this.r2(p, q); l.nt -= dt;
    if (a === 'see') { if (l.nt < 0) { l.nt = R(.55, 1.5); this.lightAt(R(-.13, .13), R(.36, .50), R(.26, .36), G.tg); } }
    else if (a === 'gaze') { if (l.nt < 0) { l.nt = R(1.1, 2.3); this.lightAt(R(-.55, .55), R(.12, .6), R(.5, 1), G.tg); } }
    else if (a === 'bored' || a === 'drift') { if (l.nt < 0) { l.nt = R(.9, 1.8); this.lightAt(R(-.4, .4), R(.12, .5), R(.38, .7), G.tg); } if (l.at > (a === 'bored' ? 2 : 4.2)) { G.dim = true; this.lightAt(.2, 1.1, .8, G.tg); } }
    else if (a === 'eye') { if (l.q && l.nt < 0) { l.nt = R(.7, 1.6); G.tg.copy(l.q); G.tg.x += R(-.05, .05); G.tg.z += R(-.05, .05); G.tg.y += R(-.02, .05); } }
    else if (a === 'hop') { const t = this.gt; if (!l.got) { this.lightAt(0, t < .5 ? .72 : .84, .13, G.tg); if (t > .86) { l.got = true; l.hits = (l.hits || 0) + 1; G.k = 6; this.lightAt(R(-.3, .3), R(.8, .95), R(.15, .35), G.tg); } } else if (t > 1.5) this.lightAt(R(-.02, .02), .66, .18, G.tg); }
    else if (a === 'lose') { if (l.at > .9) G.dim = true; if (l.at > 1.3) this.lookAt = null; }
    else if (a === 'spin') { const w = .85 * l.sg; this.lightAt(Math.sin(w) * .40, .13 + .05 * Math.sin(G.t * 3), Math.cos(w) * .40, G.tg); }
    else if (a === 'dizzy') { if (l.nt < 0) { l.nt = R(.8, 1.5); this.lightAt(R(-.3, .3), R(.2, .5), R(.35, .6), G.tg); } }
    else if (a === 'pant') { if (l.nt < 0) { l.nt = R(.9, 1.8); this.lightAt(R(-.4, .4), R(.15, .45), R(.4, .75), G.tg); } }
    else if (a === 'flop') { if (l.nt < 0) { l.nt = R(.8, 1.5); this.lightPaw(G.tg); } if (this.gd - this.gt < 1.2 && !this.via) G.dim = true; }
    else if (a === 'yearn') { if (l.at > 1.6) G.dim = true; } },
  // 寝ている猫の、前足の少し先
  lightPaw(o) { const p = this.s.p[BI.toeFL1], q = this.s.p[BI.toeFR1], t = p.y > q.y ? p : q; this.toW(t.x + this.r2(-.03, .03), t.z + this.r2(.02, .07), o); o.y = this.pos.y + t.y + this.r2(.02, .08); return o; },
  // 飛びかかり：腰を振って狙う→跳ぶ→おさえこむ→前足の下をのぞくと、光は横へ抜けている
  leapTick(l, G) { const t = this.gt; if (t < 2.05) return; if (l.gone) { if (t > 2.55) { G.dim = true; this.lookAt = null; } return; } if (!l.esc && t > 2.75) { l.esc = true; G.k = 5; G.hit = .3; this.lightAt((this.r() < .5 ? 1 : -1) * this.r2(.20, .32), this.r2(.10, .22), this.r2(.20, .34), G.tg); } if (t > 3.3) this.lookAt = G.p; else if (t > 2.0) this.lookAt = null; if (t > 3.8) l.esc = false; },
  lightPose(P, t, u, w, c) {
    const l = this.lit; if (!l) return; const G = l.G; P.lid = 0; P.whk = Math.max(P.whk, .4 * w); P.ear += -.15; P.pu += .15; P.tw += .10; P.tf += .5;
    if (l.act === 'leap') { if (t < 1.25) return BYNAME['おしりをふりふり'].fn(P, t, clamp(t / 1.25), 1, c); if (t < 3.1) BYNAME['飛びかかる'].fn(P, t - 1.25, (t - 1.25) / 1.9, 1, c); const k = smooth(2.75, 3.1, t) * (1 - smooth(3.4, 3.8, t)); P.FLz += .035 * k; P.FRz += .035 * k; P.np -= .45 * k; P.hp -= .50 * k; P.FLs += 1.1 * k; P.FRs += 1.1 * k; return; }
    const a = l.act, si = Math.sin; if (a === 'gaze') { P.lid = .12 + .2 * smooth(.3, 1, u); P.ear += .1; return; } if (a === 'bored') { P.lid = .25 + .5 * smooth(0, .6, u); P.np -= .12 * w; P.hp -= .1 * w; P.ear += .2; P.tw -= .06; return; } if (a === 'eye') { P.tw += .05; P.whk = Math.max(P.whk, .6 * w); return; }
    if (a === 'hop') return BYNAME['空中ジャンプキャッチ'].fn(P, t, u, 1, c);
    if (a === 'spin') { const s = l.sg * w; P.sy += .22 * s; P.ny += .30 * s; P.ty -= .6 * s; P.tyc -= .1 * s; P.np -= .3 * w; P.hy -= .08 * w; P.cy -= .05 * w; P.sb += .1 * w; if (c) c.spin = 3.4 * s; return; }
    if (a === 'dizzy') { const f = w * (this.gest.posture === 'sit' ? 1 - .8 * u : 1); P.px += .013 * f * si(t * 5.2); P.roll += .10 * f * si(t * 5.2 + .5); P.hr += .26 * f * si(t * 4.3); P.hyw += .22 * f * si(t * 3.4 + 1); P.lid = .3 * f; P.ear += .35 * f; return; }
    if (a === 'pant') { P.breath = 2.4; P.sb += .035 * si(t * 9) * w; P.jaw = Math.max(P.jaw, .07 * w); P.lid = .05; return; }
    if (a === 'peek') { const k = smooth(.06, .2, u) * (1 - smooth(.86, 1, u)), b = smooth(.28, .4, u) * (1 - smooth(.52, .62, u)), e = smooth(.6, .7, u) * (1 - smooth(.8, .9, u)); P.np -= .45 * k; P.hp -= .5 * k; P.FLz += .035; P.FRz += .035; P.hyw += .3 * (e - b) * k; P.hr += .15 * (b - e); P.FLq = Math.max(P.FLq, b); P.FLy += .045 * b; P.FLz += .03 * b; P.FRq = Math.max(P.FRq, e); P.FRy += .045 * e; P.FRz += .03 * e; return; }
    if (a === 'yearn') { P.np += .12 * w; P.tw = .05 + .1 * smooth(.3, .6, u); P.ear += .05; return; } if (a === 'envy') { P.pz += .012 * w; P.np -= .1 * w; P.tw += .15; }
    if (l.act === 'low') { P.hy -= .05 * w; P.tw += .12; }
    const b = l.bat; if (!b || !this.solved) return; const r = smooth(0, .24, b.t) * (1 - smooth(.76, 1, b.t)), h = smooth(.14, .42, b.t) * (1 - smooth(.55, .95, b.t)); for (const s of b.two ? ['L', 'R'] : [b.s]) this.paw(P, 'F' + s, s === 'L' ? 1 : -1, r, h); },
  // 前足を光まで伸ばす。r 持ち上げる度合い、h 光に届かせる度合い
  paw(P, f, k, r, h) {
    const s = this.s, S = this.S, b = s.R['ball' + f.slice(0)], m = this.toL(this.lit.G.p, _c); m.y = this.lit.G.p.y - this.pos.y; m.x = k * Math.max(k * m.x, -.03 * S);
    if (P[f + 'pl'] < .5) { // 立ち上がっている時：胸を基準に
      m.sub(s.p[BI.chest]).applyQuaternion(_q.copy(s.q[BI.chest]).invert()).add(s.R.chest).sub(b); const w = Math.max(h, r * .25); P[f + 'x'] = lerp(P[f + 'x'], k * m.x / S, w); P[f + 'y'] = lerp(P[f + 'y'], m.y / S, w); P[f + 'z'] = lerp(P[f + 'z'], m.z / S, w); P[f + 'a'] = lerp(P[f + 'a'], -.35, w); }
    else { const low = this.lit.act === 'low', y0 = low ? .045 : .13, z0 = low ? .02 : .035, X = lerp(0, (k * m.x - b.x * k) / S, h), Y = lerp(y0, (m.y - b.y) / S, h), Z = lerp(z0, (m.z - b.z) / S, h); P[f + 'q'] = Math.max(P[f + 'q'], r); P[f + 'x'] += X * r; P[f + 'y'] += Math.max(Y, .012) * r; P[f + 'z'] += (Z - P[f + 'z']) * r; P[f + 'n'] += (-.5 + .7 * h) * r; P.px -= k * .010 * r; P.roll += k * .035 * r; if (!low) P.pz += .010 * h; }
    P[f + 's'] = Math.max(P[f + 's'], 1.3 * h); P[f + 'cl'] = Math.max(P[f + 'cl'], h); } };
// 途中に水や通れない所がない（いま居る場所のすぐそばは問わない）
const dry = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0); for (let d = .4; d < L; d += .15) if (blocked(x0 + (x1 - x0) * d / L, z0 + (z1 - z0) * d / L)) return false; return true; };
const k0 = a => a === 'sit' || a === 'low' || a === 'up';
