// 光の粒：ごくたまにふわりと現れて、一匹の猫がじゃれる。操作はできず、しばらくすると飛び去る
import * as THREE from 'three';
import { U } from './env.js';
import { BI } from './rig.js';
import { POST, BYNAME } from './gestures.js';
import { ground, blocked, direct } from './nav.js';
import { surfY } from './surf.js';
import { hit } from './solid.js';
import { clamp, lerp, smooth, TAU } from './util.js';
const NAME = '光にじゃれる', wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion();
const EVERY = [360, 900], FIRST = [180, 480]; // 次に現れるまでの秒数（時間の流れの設定によらない）

export class Glow {
  constructor(scene, r = Math.random) {
    this.r = r; this.p = new THREE.Vector3(0, -50, 0); this.tg = new THREE.Vector3(); this.on = 0; this.cat = null; this.k = 3.2; this.hit = 0; this.t = 0; this.wait = this.R(...FIRST);
    const VS = z => `varying vec2 v;uniform float uR;void main(){v=position.xy;vec4 q=modelViewMatrix*vec4(0.,0.,0.,1.);q.xy+=position.xy*uR;vec4 c=projectionMatrix*q;vec4 e=projectionMatrix*(q+vec4(0.,0.,${z},0.));c.z=e.z/e.w*c.w;gl_Position=c;}`, m = (z, f, o) => { const u = { uR: { value: .12 }, uA: { value: 0 }, uT: { value: 0 } }, h = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, uniforms: u, vertexShader: VS(z), fragmentShader: f, ...o })); h.frustumCulled = false; h.visible = false; h.castShadow = h.receiveShadow = false; h.renderOrder = 20; scene.add(h); return h; };
    // 芯は奥行きも書きこみ、背景といっしょにぼけないようにする
    this.halo = m('.09', `varying vec2 v;uniform float uA,uT;void main(){float r=length(v),a=atan(v.y,v.x);float k=exp(-r*r*70.)*2.2+exp(-r*5.)*.50*(1.+.22*sin(a*6.+uT*1.7))*smoothstep(1.,.45,r);gl_FragColor=vec4(vec3(1.,.80,.44)*k*uA,1.);}`);
    this.core = m('.01', `varying vec2 v;uniform float uA;void main(){float r=length(v);if(r>1.)discard;gl_FragColor=vec4(vec3(1.,.93,.74)*uA*3.*smoothstep(1.,.3,r),1.);}`, { depthWrite: true });
  }
  R(a, b) { return a + (b - a) * this.r(); }
  // いま映っている猫を優先して選ぶ。遊べる状況の猫がいなければ、少し待つ
  pick(agents, focus) { let b = null, m = 0; for (const a of agents) { if (a !== focus && !(a.d < 12)) continue; if (!a.canLight()) continue; const w = (a === focus ? 8 : 1) * (.25 + a.c.temper.play) * (.5 + .5 * this.r()); if (w > m) { m = w; b = a; } } return b; }
  update(dt, agents, focus, exposure = 1) {
    this.t += dt; this.hit = Math.max(0, this.hit - dt);
    if (!this.cat && (this.wait -= dt) < 0) { const a = this.pick(agents, focus); if (a) a.startLight(this); else this.wait = 5; }
    if (!this.cat && this.on < .01) { this.halo.visible = this.core.visible = false; U.uMote.value.w = 0; return; }
    this.on += ((this.cat && !this.cat.lit?.bye ? 1 : 0) - this.on) * (1 - Math.exp(-dt * (this.cat && !this.cat.lit?.bye ? 3 : 1.7)));
    const t = this.t, k = 1 - Math.exp(-dt * this.k); _a.copy(this.tg).add(_b.set(Math.sin(t * 3.1) * .010 + Math.sin(t * 7.3) * .004, Math.sin(t * 4.3) * .009, Math.cos(t * 2.7) * .010)); _a.sub(this.p).multiplyScalar(k); const mx = 3.4 * dt; if (_a.length() > mx) _a.setLength(mx); this.p.add(_a);
    const y = Math.max(ground(this.p.x, this.p.z), this.floor ?? -99) + .028; if (this.p.y < y) this.p.y = y;
    const tw = this.on * (.90 + .10 * Math.sin(t * 11) * Math.sin(t * 4.1)), e = 1 / Math.max(.2, exposure), nt = U.uNight.value; for (const h of [this.halo, this.core]) { h.visible = this.on > .01; h.position.copy(this.p); h.material.uniforms.uT.value = t; } this.halo.material.uniforms.uA.value = tw * e * lerp(1, .55, nt); this.core.material.uniforms.uA.value = tw * e * lerp(1, .8, nt); this.core.material.uniforms.uR.value = .0075; this.halo.material.uniforms.uR.value = .12;
    U.uMote.value.set(this.p.x, this.p.y, this.p.z, tw * e * lerp(1.5, .8, nt)); }
  // 猫が離れたら、次の出番まで長く休む
  free() { this.cat = null; this.floor = null; this.wait = this.R(...EVERY); }
}

// 猫の側のふるまい。Agent に混ぜて使う
export const LightPlay = {
  // のんびり起きていて、まわりに少し余裕がある時だけ
  canLight() { const g = this.gest; return !this.lit && this.can() && !this.follow && !this.replan && !['drink', 'scratch', 'dig', 'fish', 'threat', 'social'].some(t => g.tags.includes(t)) && !this.goal?.bowl && !(this.exact && this.path) && this.speed < 1.2 && hit(this.pos.x, this.pos.z, this.pos.y + .05, this.pos.y + .3, .30) <= 0 && this.nb.every(o => Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z) > .7); },
  startLight(G, quick) {
    if (G.cat && G.cat !== this) G.cat.endLight(); if (this.path) this.resume = { path: this.path, v0: this.v0, mood: this.wk || '歩く', goal: this.goal, steps: this.steps }; this.path = null; this.face = this.after = null; const te = this.c.temper;
    this.lit = { G, t: 0, d: lerp(15, 27, clamp(te.play)) + this.r() * 7, act: '', n: 0, nt: 0, bt: .3, bat: null, bye: false, zest: clamp(te.play * 1.1 - Math.max(0, te.lazy - .5) + .15), say: '光を見つけた' };
    G.cat = this; G.wait = 1e9; G.on = 0; G.k = 2.6; G.floor = this.plat ? this.pos.y : null; const s = this.r() < .5 ? 1 : -1; this.lightAt(s * this.r2(.08, .22), this.r2(.34, .46), this.r2(.50, .62), G.p); this.lightAt(-s * .05, this.r2(.26, .36), this.r2(.42, .52), G.tg); this.lookAt = G.p;
    const p = this.gest.posture, stay = ['sit', 'sitTall', 'loaf', 'sphinx', 'crouch', 'stand', 'proud'].includes(p) ? p : 'sit'; this.act('see', stay === 'proud' ? 'stand' : stay, quick ? 1.3 : 1.6 + this.r() * .9, .5); },
  r2(a, b) { return a + (b - a) * this.r(); },
  // 猫から見た位置（横・高さ・前、体格に比例）を、世界の位置にする
  lightAt(x, y, z, o) { this.toW(x * this.S, z * this.S, o); o.y = this.pos.y + y * this.S; if (hit(o.x, o.z, o.y - .04, o.y + .04, .05) > 0) { this.toW(-x * this.S, z * .8 * this.S, o); o.y = this.pos.y + y * this.S; } return o; },
  act(k, posture, dur, mix) { const l = this.lit; l.act = k; l.at = 0; l.bat = null; const B = BYNAME[NAME]; this.play(Object.assign(Object.create(B), { of: B, posture, dur, fn: (P, t, u, w, c) => this.lightPose(P, t, u, w, c) }), dur, mix); },
  // 次に何をするか：座って叩く・立ち上がる・低く狙って飛びかかる・追いかける
  nextLight() {
    const l = this.lit, G = l.G, r = this.r; if (l.bye) return this.endLight(true); this.lookAt = G.p; if (l.t > l.d) return this.farewell(); const open = !this.plat, run = open && this.lightRun(), leap = open && this.lightLeap(), z = l.zest, last = l.act;
    const W = [['sit', 1], ['low', .8], ['up', open || !this.plat.along ? .25 + 1.1 * z : 0], ['leap', leap ? .15 + 1.2 * z : 0], ['run', run ? .10 + 1.3 * z : 0]].map(([k, w]) => [k, k === last ? w * .12 : l.n < 1 && k !== 'sit' && k !== 'low' ? 0 : w]); let s = r() * W.reduce((a, b) => a + b[1], 0), k = 'sit'; for (const [q, w] of W) if ((s -= w) < 0) { k = q; break; } l.n++; l.nt = 0; l.bt = this.r2(.45, .9); G.k = 3.6; l.say = NAME;
    if (k === 'sit') return this.act('sit', 'sit', this.r2(3.6, 5.6)); if (k === 'low') return this.act('low', 'pounce', this.r2(3.0, 4.6)); if (k === 'up') return this.act('up', 'up', this.r2(2.8, 4.4), .75);
    if (k === 'leap') { l.say = '光に飛びかかる'; l.to = leap; G.tg.copy(leap); G.k = 4; return this.act('leap', 'pounce', 3.9, .8); }
    l.say = '光を追いかける'; G.k = 3; G.tg.set(run.x, ground(run.x, run.z) + .09, run.z); this.burst = true; const v = lerp(1.25, 2.3, clamp(z * .6 + (this.ag || 0) * .4)) * Math.sqrt(this.S); l.act = 'run'; l.at = 0; this.go4([[run.sx, run.sz]], '小走り', v); this.burst = false; this.pauseAt = 99; },
  // 走って追える、開けた方向をさがす
  lightRun() { for (let i = 0; i < 7; i++) { const a = this.yaw + (this.r() - .5) * 2.4, d = this.r2(1.3, 2.7), x = this.pos.x + Math.sin(a) * d, z = this.pos.z + Math.cos(a) * d, f = this.fa + .16 * this.S, sx = x - Math.sin(a) * f, sz = z - Math.cos(a) * f, g = ground(x, z); if (blocked(x, z) || blocked(sx, sz) || !direct(this.pos.x, this.pos.z, x, z) || Math.abs(g - this.pos.y) > .3 * d || hit(x, z, g + .03, g + .34, .24, true) > 0 || this.w.agents.some(o => o !== this && Math.hypot(o.pos.x - x, o.pos.z - z) < .8)) continue; return { x, z, sx, sz }; } return null; },
  lightLeap() { const s = Math.sin(this.yaw), c = Math.cos(this.yaw), q = [.35, .6, .85, 1.1]; for (const d of q) { const x = this.pos.x + s * d, z = this.pos.z + c * d, g = ground(x, z); if (blocked(x, z) || Math.abs(g - this.pos.y) > .16 || hit(x, z, g + .03, g + .4, .16, true) > 0 || this.nb.some(o => Math.hypot(o.pos.x - x, o.pos.z - z) < .45)) return null; } const d = .66 + this.fa + .05 * this.S, o = new THREE.Vector3(this.pos.x + s * d, 0, this.pos.z + c * d); o.y = ground(o.x, o.z) + .05; return o; },
  // 光は高く舞いあがって消え、猫はしばらくその先を見ている
  farewell() { const l = this.lit, G = l.G; l.bye = true; l.say = '消えた光をさがす'; G.k = 1.1; this.lightAt(this.r2(-.5, .5), 1.5, .9, G.tg); this.act('bye', this.gest.posture === 'up' || this.gest.posture === 'stand' ? 'sit' : this.gest.posture, 2.8 + this.r()); },
  endLight(soft) { const l = this.lit; if (!l) return; this.lit = null; this.lookAt = null; l.G.free(); if (this.path) { this.path = null; } if (soft) this.play(this.r() < .5 ? 'きょろきょろ見回す' : '首をかしげる'); },
  // 毎フレーム：光の行き先と、前足を出す頃合い
  lightTick(dt) {
    const l = this.lit, G = l.G; l.t += dt; l.at += dt; if (l.bye || l.act === 'run' || l.act === 'leap') { if (l.act === 'leap') this.leapTick(l, G); return; }
    // 光は体の前の届くあたりを、ふらふらと移っていく
    if ((l.nt -= dt) < 0) { l.nt = this.r2(.55, 1.5); const x = this.r2(-.13, .13), k = l.act; if (k === 'up') this.lightAt(x * .8, this.r2(.46, .58), this.r2(.16, .24), G.tg); else if (k === 'low') this.lightAt(x, this.r2(.035, .10), this.r2(.26, .34), G.tg); else if (k === 'sit') this.lightAt(x, this.r2(.16, .32), this.r2(.23, .30), G.tg); else this.lightAt(x, this.r2(.36, .50), this.r2(.26, .36), G.tg); }
    if (k0(l.act)) { if (!l.bat && (l.bt -= dt) < 0 && this.mixT > .8 && this.gd - this.gt > .9) { const q = this.toL(G.p, _a); l.bat = { t: 0, d: this.r2(.36, .52), n: 1 + (this.r() * 3 | 0), s: q.x >= 0 ? 'L' : 'R', two: l.act === 'up' && this.r() < .45 }; } const b = l.bat; if (b) { b.t += dt / b.d; if (b.t >= 1) { if (--b.n > 0) { b.t = 0; b.s = b.s === 'L' ? 'R' : 'L'; } else { l.bat = null; l.bt = this.r2(.5, 1.5); } } } }
    // 前足が当たると、光ははじかれて逃げる
    if (this.solved && G.hit <= 0 && l.bat && l.bat.t > .3) for (const s of ['L', 'R']) { const q = this.s.p[BI['toeF' + s + '1']], p = this.toL(G.p, _a); if (Math.hypot(q.x - p.x, q.y - (G.p.y - this.pos.y), q.z - p.z) < .055 * this.S) { G.hit = .35; G.k = 7; l.nt = .45; const y = clamp((G.p.y - this.pos.y) / this.S + this.r2(-.03, .12), .04, .62); this.lightAt((s === 'L' ? -1 : 1) * this.r2(.10, .22), y, this.r2(.27, .40), G.tg); l.hits = (l.hits || 0) + 1; break; } } if (G.hit <= 0 && G.k > 3.6) G.k = 3.6; },
  // 飛びかかり：腰を振って狙う→跳ぶ→おさえこむ→前足の下をのぞくと、光は横へ抜けている
  leapTick(l, G) { const t = this.gt; if (t < 2.05) return; if (!l.esc && t > 2.75) { l.esc = true; G.k = 5; G.hit = .3; this.lightAt((this.r() < .5 ? 1 : -1) * this.r2(.20, .32), this.r2(.10, .22), this.r2(.20, .34), G.tg); } if (t > 3.3) this.lookAt = G.p; else if (t > 2.0) this.lookAt = null; if (t > 3.8) l.esc = false; },
  lightPose(P, t, u, w, c) {
    const l = this.lit; if (!l) return; const G = l.G; P.lid = 0; P.whk = Math.max(P.whk, .4 * w); P.ear += -.15; P.pu += .15; P.tw += .10; P.tf += .5;
    if (l.act === 'leap') { if (t < 1.25) return BYNAME['おしりをふりふり'].fn(P, t, clamp(t / 1.25), 1, c); if (t < 2.55) { const u2 = (t - 1.25) / 1.3; return BYNAME['飛びかかる'].fn(P, t, u2, 1, c); } const k = smooth(2.45, 2.75, t) * (1 - smooth(3.3, 3.7, t)); P.FLz += .035 * k; P.FRz += .035 * k; P.np -= .45 * k; P.hp -= .50 * k; P.FLs += 1.1 * k; P.FRs += 1.1 * k; return; }
    if (l.act === 'low') { P.hy -= .05 * w; P.tw += .12; }
    const b = l.bat; if (!b || !this.solved) return; const r = smooth(0, .24, b.t) * (1 - smooth(.76, 1, b.t)), h = smooth(.14, .42, b.t) * (1 - smooth(.55, .95, b.t)); for (const s of b.two ? ['L', 'R'] : [b.s]) this.paw(P, 'F' + s, s === 'L' ? 1 : -1, r, h); },
  // 前足を光まで伸ばす。r 持ち上げる度合い、h 光に届かせる度合い
  paw(P, f, k, r, h) {
    const s = this.s, S = this.S, b = s.R['ball' + f.slice(0)], m = this.toL(this.lit.G.p, _c); m.y = this.lit.G.p.y - this.pos.y; m.x = k * Math.max(k * m.x, -.03 * S);
    if (P[f + 'pl'] < .5) { // 立ち上がっている時：胸を基準に
      m.sub(s.p[BI.chest]).applyQuaternion(_q.copy(s.q[BI.chest]).invert()).add(s.R.chest).sub(b); const w = Math.max(h, r * .25); P[f + 'x'] = lerp(P[f + 'x'], k * m.x / S, w); P[f + 'y'] = lerp(P[f + 'y'], m.y / S, w); P[f + 'z'] = lerp(P[f + 'z'], m.z / S, w); P[f + 'a'] = lerp(P[f + 'a'], -.35, w); }
    else { const low = this.lit.act === 'low', y0 = low ? .045 : .13, z0 = low ? .02 : .035, X = lerp(0, (k * m.x - b.x * k) / S, h), Y = lerp(y0, (m.y - b.y) / S, h), Z = lerp(z0, (m.z - b.z) / S, h); P[f + 'q'] = Math.max(P[f + 'q'], r); P[f + 'x'] += X * r; P[f + 'y'] += Math.max(Y, .012) * r; P[f + 'z'] += (Z - P[f + 'z']) * r; P[f + 'n'] += (-.5 + .7 * h) * r; P.px -= k * .010 * r; P.roll += k * .035 * r; if (!low) P.pz += .010 * h; }
    P[f + 's'] = Math.max(P[f + 's'], 1.3 * h); P[f + 'cl'] = Math.max(P[f + 'cl'], h); } };
const k0 = a => a === 'sit' || a === 'low' || a === 'up';
