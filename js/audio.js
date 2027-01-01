// 音の土台：録音と合成の素を用意し、場所のある音として鳴らす。場所・時刻に応じた環境音もここで流す
// 猫そのものの音（声・足音・しぐさ）は catsound.js、合成音の波形は synth.js、録音の目次は samples.js
import { coastZ, riverX, riverW, riverY, height, maskAt, inPark, TOWN, SHRINE, PORT, PARK, PARK_N } from './terrain.js';
import { VOICES, CALLS, NATURE } from './samples.js';
import { makers } from './synth.js';
import { CatSound } from './catsound.js';
import { park } from './park.js';
import { pond } from './pond.js';
import { clamp, lerp, smooth } from './util.js';

export const BUSES = { all: '全体', nature: '自然と町', voice: '猫の声', foot: '足音としぐさ', music: '遊園地の音楽' };
const BASE = { nature: 1, voice: 1, foot: 1, music: 1 }, MAXV = 40;
const R = Math.random, rr = (a, b) => a + (b - a) * R(), pickOf = l => l[R() * l.length | 0], hump = (h, c, w) => { let d = Math.abs(h - c); d = Math.min(d, 24 - d); return Math.exp(-((d / w) ** 2)); };
const box = (x, z, r, f) => 1 - smooth(0, f, Math.hypot(Math.max(r.x0 - x, x - r.x1, 0), Math.max(r.z0 - z, z - r.z1, 0)));

// ときどき聞こえる生きもの。h=時刻ごとの出やすさ、w=場所ごとの出やすさ、gap=平均の間隔(秒)、d=距離、y=高さ
const LIFE = [
  { n: 'uguisu', h: h => 1.2 * hump(h, 6, 2) + .6 * hump(h, 10, 3), w: b => b.forest * .9 + b.shrine * .6 + b.town * .12, gap: 13, d: [14, 45], y: [2, 7], v: .30 },
  { n: 'wren', h: h => hump(h, 6.5, 2.5) + .3 * hump(h, 12, 4), w: b => b.stream * (.3 + b.forest) + b.high * .5, gap: 24, d: [10, 26], y: [1, 4], v: .30 },
  { n: 'tit', h: h => hump(h, 7, 2.5) + .7 * hump(h, 12.5, 4.5), w: b => b.forest * .8 + b.shrine * .8 + b.town * .3, gap: 11, d: [8, 26], y: [3, 9], v: .26 },
  { n: 'bird', h: h => hump(h, 7, 2.5) + .6 * hump(h, 14, 4), w: b => b.town * .7 + b.park * .7 + b.shrine * .3, gap: 19, d: [9, 24], y: [4, 9], v: .20 },
  { n: 'suzume', h: h => 1.3 * hump(h, 6.5, 2) + .7 * hump(h, 12, 5) + .5 * hump(h, 17, 1.4), w: b => b.town + b.park * .7 + b.port * .5, gap: 4.6, d: [6, 24], y: [2.5, 8], v: .16, many: 3 },
  { n: 'kijibato', h: h => hump(h, 7, 2) + .4 * hump(h, 14, 3), w: b => b.town * .5 + b.shrine + b.forest * .5 + b.park * .3, gap: 34, d: [18, 45], y: [5, 11], v: .34 },
  { n: 'tonbi', h: h => hump(h, 12.5, 3.6), w: b => b.port + b.beach + b.town * .25 + b.high * .5, gap: 21, d: [35, 90], y: [30, 60], v: .5, ref: 12 },
  { n: 'umineko', h: h => 1.2 * hump(h, 6.5, 2.4) + .7 * hump(h, 14, 4.5), w: b => b.port * 1.2 + b.beach + b.town * .08, gap: 9, d: [16, 70], y: [5, 22], v: .42, ref: 5, many: 3 },
  { n: 'crow', h: h => 1.1 * hump(h, 5.6, 1.3) + 1.4 * hump(h, 17.4, 1.5) + .3 * hump(h, 12, 4), w: b => .35 + b.town * .5 + b.shrine * .7 + b.park * .3, gap: 24, d: [20, 60], y: [8, 20], v: .55, ref: 6 },
  { n: 'higurashi', h: h => .7 * hump(h, 5, .8) + 1.4 * hump(h, 18, 1.3), w: b => b.forest + b.shrine * .9 + b.high * .4 + b.town * .08, gap: 5.5, d: [12, 45], y: [3, 9], v: .26 },
  { n: 'owl', h: h => hump(h, 21.5, 2.2) + hump(h, 2.5, 2.5), w: b => b.forest + b.shrine * .7 + b.high * .5, gap: 24, d: [22, 60], y: [5, 12], v: .6, ref: 4 },
  { n: 'kajika', h: h => hump(h, 20, 2.4) + .8 * hump(h, 1.5, 4), w: b => b.stream * 1.1, gap: 5, d: [5, 16], y: [0, .3], v: .17 },
  { n: 'wave', h: () => 1, w: b => b.beach, gap: 5.5, at: 'shore', v: .5, ref: 5 },
  { n: 'lapping', h: () => 1, w: b => b.port, gap: 1.7, at: 'quay', v: .30, ref: 2.5 },
  { n: 'creak', h: () => 1, w: b => b.port, gap: 8, at: 'boat', v: .20, ref: 2.5, rate: [.42, .7] },
  { n: 'horn', h: h => .6 + hump(h, 7, 1.5) + hump(h, 17, 2), w: b => b.port * .8 + b.beach * .5 + b.town * .2, gap: 95, at: 'sea', v: .9, ref: 45, rate: [.92, 1.05] },
  { n: 'furin', h: h => .5 + .6 * hump(h, 15, 4), w: b => b.town, gap: 6.5, at: 'eave', v: .10, ref: 2, gust: true }];

// 遊園地のオルゴール（この作品のための曲。四分の三拍子、十六小節）：[小節の頭からの拍, 音の高さ(半音), 長さは次の音まで]
const TUNE = [[0, 7], [1, 12], [2, 11], [3, 9], [4.5, 7], [5, 4], [6, 5], [7, 9], [8, 7], [9, 4], [11, 2], [12, 4], [13, 7], [14, 12], [15, 14], [16.5, 12], [17, 9], [18, 11], [19, 7], [20, 9], [21, 7], [24, 16], [25, 14], [26, 12], [27, 14], [28.5, 11], [29, 7], [30, 12], [31, 11], [32, 9], [33, 11], [35, 7], [36, 9], [37, 5], [38, 9], [39, 7], [40, 4], [41, 7], [42, 5], [43, 2], [44, 11 - 12], [45, 0]], BEATS = 48;
const CHORD = [0, 5, 5, 0, 0, 2, 7, 0, 0, 7, 5, 7, 5, 0, 7, 0]; // 小節ごとの低い音
// 町に流れる時報（正午と夕方五時）。これも、この作品のための節
const CALLTUNE = [[0, 3], [1, 7], [2, 10], [3, 7], [4, 8], [5, 5], [6, 3]];

export class Audio {
  constructor() { this.on = false; this.vol = { all: .8, nature: .8, voice: .8, foot: .8, music: .6 }; this.b = {}; this.live = 0; this.status = ''; this.due = {}; this.ear = { x: 0, y: 0, z: 0 }; this.bi = {}; this.tb = -1; this.hour = null; this.cats = new CatSound(this); this.log = null; }
  start() { this.on = true; if (!this.c) this.build(); const p = this.c.resume?.(); p?.catch?.(() => { }); this.m.gain.cancelScheduledValues(this.c.currentTime); this.m.gain.setTargetAtTime(this.gainOf('all'), this.c.currentTime, .4); }
  stop() { this.on = false; if (!this.c) return; this.m.gain.setTargetAtTime(0, this.c.currentTime, .12); clearTimeout(this.sl); this.sl = setTimeout(() => { if (!this.on) this.c.suspend(); }, 700); }
  // 別のタブを見ている間は、鳴らしたままにしない
  sleep(v) { if (!this.c || !this.on) return; if (v) this.c.suspend(); else this.c.resume(); }
  gainOf(k) { return k === 'all' ? 1.5 * this.vol.all ** 1.6 : BASE[k] * (this.vol[k] / .8) ** 1.6; }
  setVol(k, v) { this.vol[k] = v; if (!this.c) return; const q = k === 'all' && !this.on ? 0 : this.gainOf(k); for (const g of k === 'all' ? [this.m] : [this.bus[k], this.rvBus[k]]) { const t = this.c.currentTime, v = g.gain.value; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(v, t); g.gain.linearRampToValueAtTime(q, t + .08); } } // 響きのほうも、いっしょに上げ下げする
  build() {
    const c = this.c = new (window.AudioContext || window.webkitAudioContext)(), G = (v, to) => { const g = c.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    const lim = this.lim = c.createDynamicsCompressor(); lim.threshold.value = -10; lim.knee.value = 8; lim.ratio.value = 8; lim.attack.value = .003; lim.release.value = .18; lim.connect(c.destination);
    this.m = G(0, lim); this.bus = {}; for (const k in BASE) this.bus[k] = G(this.gainOf(k), this.m);
    // 屋外の響き：近くの壁や木からの短い反射と、うすい余韻
    const n = c.sampleRate * 2.2 | 0, ir = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let p = 0; for (let i = 0; i < n; i++) { const t = i / c.sampleRate, k = lerp(.65, .12, clamp(t / 1.2)); p += ((R() * 2 - 1) - p) * k; d[i] = p * Math.exp(-t * 3.4) * smooth(.012, .05, t) * .5; } for (let i = 0; i < 9; i++) { const t = .014 + R() * R() * .16; d[t * c.sampleRate | 0] += (R() < .5 ? -1 : 1) * .5 * Math.exp(-t * 9); } }
    const cv = c.createConvolver(); cv.buffer = ir; this.rv = G(1, cv); this.rvOut = G(.5, this.m); cv.connect(this.rvOut); this.rvBus = {}; for (const k in BASE) this.rvBus[k] = G(this.gainOf(k), this.rv);
    // 遠くの放送のこだま
    const dl = this.echo = c.createDelay(2), fb = G(.38), lp = c.createBiquadFilter(); dl.delayTime.value = .62; lp.type = 'lowpass'; lp.frequency.value = 1500; dl.connect(lp).connect(fb).connect(dl); lp.connect(this.bus.nature); this.echoIn = G(0, dl);
    // ずっと鳴り続ける音：風・葉ずれ
    const nb = c.createBuffer(2, c.sampleRate * 7, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = nb.getChannelData(ch); let a = 0, b = 0; for (let i = 0; i < d.length; i++) { const w = R() * 2 - 1; a = .985 * a + .05 * w; b = .80 * b + .2 * w; d[i] = a * 2.2 + b * .4 + w * .05; } for (let i = 0; i < 22050; i++) { const u = i / 22050, L = d.length - 22050; d[i] = d[i] * Math.sqrt(u) + d[L + i] * Math.sqrt(1 - u); } }
    const air = (type, f, q) => { const s = c.createBufferSource(), F = c.createBiquadFilter(), g = G(0, this.bus.nature); s.buffer = nb; s.loop = true; s.loopEnd = 7 - 22050 / c.sampleRate; F.type = type; F.frequency.value = f; F.Q.value = q; s.connect(F).connect(g); s.start(0, R() * 4); return { g: g.gain, f: F.frequency }; };
    this.wind = air('bandpass', 380, .55); this.leaf = air('highpass', 2600, .4);
    this.prepare();
  }
  // 合成音は、画面が止まらないよう少しずつ作る。録音は並行して読みこむ
  async prepare() {
    const c = this.c, M = makers(c.sampleRate), keys = Object.keys(M).sort((a, b) => (/^(step|land)/.test(b) ? 1 : 0) - (/^(step|land)/.test(a) ? 1 : 0)); this.ready = false;
    const rec = Promise.all([['cats', 'cats.mp3'], ['nat', 'nature.mp3']].map(async ([k, f]) => { const r = await fetch(new URL('../audio/' + f, import.meta.url)); if (!r.ok) throw new Error(f + ' ' + r.status); const a = await r.arrayBuffer(); this['rec_' + k] = await new Promise((ok, ng) => { const p = c.decodeAudioData(a, ok, ng); p?.catch?.(ng); }); })).then(() => { const cut = (b, [t, d], xf = 0) => { const sr = b.sampleRate, s = b.getChannelData(0), i0 = t * sr | 0, n = d * sr | 0, x = xf * sr | 0, L = n - x, o = c.createBuffer(1, L, sr), q = o.getChannelData(0); q.set(s.subarray(i0, i0 + L)); for (let i = 0; i < x; i++) { const u = i / x * Math.PI / 2; q[i] = q[i] * Math.sin(u) + s[i0 + L + i] * Math.cos(u); } return o; };
      this.voices = {}; for (const g in VOICES) this.voices[g] = VOICES[g].map(v => ({ b: cut(this.rec_cats, v), f: v[2], d: v[1] })); for (const k in CALLS) this.b[k] = CALLS[k].map(v => cut(this.rec_cats, v)); const loops = { sea: 1.2, stream: .8, cricket: .5, frog: .5 }; for (const k in NATURE) this.b[k] = NATURE[k].map(v => cut(this.rec_nat, v, loops[k] || 0)); this.rec_cats = this.rec_nat = null; }); rec.catch(() => { }); // 失敗は下の await で受ける
    const t0 = performance.now(); let t = t0; for (const k of keys) { const [fn, n] = M[k], l = []; for (let i = 0; i < n; i++) { const d = fn(), b = c.createBuffer(1, d.length, c.sampleRate); b.getChannelData(0).set(d); l.push(b); if (performance.now() - t > 6) { await new Promise(r => setTimeout(r, 8)); t = performance.now(); } } this.b[k] = l; }
    this.loops(['hum', 'motor', 'semi', 'suzumushi', 'slide']); try { await rec; this.loops(['sea', 'stream', 'cricket', 'frog']); this.status = ''; } catch (e) { console.warn('録音素材を読み込めませんでした', e); this.status = '録音の音（猫の鳴き声・海・一部の鳥）を読み込めませんでした。ほかの音だけで鳴らしています。ページを読み込み直すと戻ることがあります。'; } this.ready = true; this.onReady?.();
  }
  // 場所のある、鳴り続ける音。大きさが 0 の間も流しておき、近づいたら上げる
  loops(ks) { this.L ||= {}; for (const k of ks) { const l = this.b[k]; if (!l) continue; const flat = k === 'sea'; this.L[k] = (flat ? [l[0], l[0]] : l).map((b, i) => { const s = this.c.createBufferSource(), g = this.c.createGain(); g.gain.value = 0; s.buffer = b; s.loop = true; let p = null; if (flat || k === 'semi' || k === 'cricket') { p = this.c.createStereoPanner?.(); if (p) p.pan.value = (i ? 1 : -1) * (flat ? .7 : .45) * (l.length > 1 || flat ? 1 : 0); } else p = this.pan(3); s.connect(g); const to = this.bus[k === 'slide' ? 'foot' : 'nature']; p ? g.connect(p).connect(to) : g.connect(to); if (k === 'frog' || k === 'semi') g.connect(this.rvBus.nature); s.start(0, R() * b.duration); return { g: g.gain, p, s }; }); } }
  pan(ref, x = 0, y = 0, z = 0) { const p = this.c.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.15; p.maxDistance = 1e4; this.put(p, x, y, z); return p; }
  put(p, x, y, z) { if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z); }
  far(x, y, z) { const e = this.ear; return Math.hypot(x - e.x, y - e.y, z - e.z); }
  // 音をひとつ鳴らす。at=場所（省くと頭の中心）、ref=この距離までは大きさそのまま、rev=響きの量
  play(n, { at = null, vol = 1, rate = 1, bus = 'nature', ref = 1, rev = .2, delay = 0, dur = 0, fade = .05, off = 0, buf = null, lp = 0, max = 0, to = null, glide = 0 } = {}) {
    if (!this.on || !this.c || this.c.state !== 'running') return null; const b = buf || (this.b[n] && pickOf(this.b[n])); if (!b || vol <= 0) return null; let g0 = vol; if (at) { const d = this.far(at.x, at.y, at.z); if (max && d > max) return null; g0 = vol * ref / (ref + 1.15 * Math.max(0, d - ref)); } if (g0 < .0025 || (this.live >= MAXV && g0 < .06)) return null;
    const c = this.c, t = c.currentTime + delay, s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rate; if (glide) s.playbackRate.setValueAtTime(rate, t), s.playbackRate.linearRampToValueAtTime(rate * glide, t + (dur || b.duration)); g.gain.value = vol; let o = s; if (lp) { const F = c.createBiquadFilter(); F.type = 'lowpass'; F.frequency.value = lp; o = o.connect(F); } if (to) o = to(o, t) || o; o.connect(g); const L = dur || (b.duration - off) / Math.min(rate, rate * (glide || 1)); if (dur) { g.gain.setValueAtTime(vol, t + Math.max(0, dur - fade)); g.gain.linearRampToValueAtTime(0, t + dur); }
    let p = null; if (at) { p = this.pan(ref, at.x, at.y, at.z); g.connect(p).connect(this.bus[bus]); } else g.connect(this.bus[bus]); if (rev) { const w = c.createGain(); w.gain.value = rev * (at ? Math.min(1, 1.6 * ref / (ref + .45 * Math.max(0, this.far(at.x, at.y, at.z) - ref))) : 1); g.connect(w).connect(this.rvBus[bus]); s.onended = () => { this.live--; w.disconnect(); g.disconnect(); p?.disconnect(); }; } else s.onended = () => { this.live--; g.disconnect(); p?.disconnect(); };
    this.live++; s.start(t, off); if (dur) s.stop(t + dur + .02); this.log?.push([+c.currentTime.toFixed(2), n, +g0.toFixed(3)]); return { s, g: g.gain, p, dur: L }; }

  // ===== 毎フレーム =====
  // st: { time, hour, night, wind, cam, dir(向き), mode, focus, agents, town }
  update(dt, st) {
    if (!this.on || !this.c || this.c.state !== 'running') return; const c = this.c, t = c.currentTime, F = st.focus, cam = st.cam, e = this.ear;
    // 望遠で撮っている時も、耳は猫のそばに置く
    if (st.mode === 'auto' || st.mode === 'follow') { const k = .55, dx = F.pos.x - cam.x, dy = F.pos.y + .2 - cam.y, dz = F.pos.z - cam.z; e.x = cam.x + dx * k; e.y = cam.y + dy * k; e.z = cam.z + dz * k; } else { e.x = cam.x; e.y = cam.y; e.z = cam.z; }
    const l = c.listener, d = st.dir; if (l.positionX) { l.positionX.value = e.x; l.positionY.value = e.y; l.positionZ.value = e.z; l.forwardX.value = d.x; l.forwardY.value = d.y; l.forwardZ.value = d.z; l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0; } else { l.setPosition(e.x, e.y, e.z); l.setOrientation(d.x, d.y, d.z, 0, 1, 0); }
    this.cats.update(dt, st); if (t < this.tb) return; this.tb = t + .1; this.scene(st, t); // 画面が重い時も遅れないよう、音の時計で測る
  }
  // いまいる場所の性格
  biome(st) {
    const e = this.ear, B = this.bi, x = e.x, z = e.z; let f = 0; for (const [a, b] of [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]]) f += maskAt(x + a, z + b, 2) / 5; let rz = z, m = 1e9; for (let i = -8; i <= 8; i++) { const q = z + i * 5, D = Math.hypot(riverX(q) - x, q - z); if (D < m) { m = D; rz = q; } }
    B.up = Math.max(0, e.y - Math.max(0, height(x, z))); B.river = { x: riverX(rz), y: riverY(rz), z: rz, d: Math.max(0, m - riverW(rz)) }; B.rapid = smooth(150, -160, rz); B.coast = coastZ(x) - z; B.sea = clamp(1 - Math.max(0, B.coast) / 150); B.forest = clamp(f * 1.5); B.town = box(x, z, TOWN, 26); B.shrine = 1 - smooth(20, 44, Math.hypot(x - SHRINE.x, z - SHRINE.z)); B.port = box(x, z, { x0: PORT.x0 - 6, x1: PORT.x1 + 6, z0: 174, z1: 222 }, 24); B.beach = (1 - smooth(18, 60, Math.abs(B.coast))) * (1 - B.port); B.stream = rz < 200 ? 1 - smooth(4, 36, B.river.d) : 0; B.park = Math.max(box(x, z, PARK, 16), box(x, z, PARK_N, 16)); B.high = smooth(26, 60, e.y); return B; }
  scene(st, t) {
    const b = this.biome(st), h = st.hour, s = (p, v, k = .5) => p.setTargetAtTime(v, t, k), L = this.L || {}, w = clamp(st.wind / .55), T = st.time, e = this.ear, nt = st.night;
    // 風と葉ずれ：画面の草木をゆらしている風と、同じ強さで
    s(this.wind.g, (.045 + .15 * w * w) * (.35 + .30 * b.high + .22 * b.beach + .12 * b.port + .3 * smooth(6, 40, b.up))); s(this.wind.f, 300 + 330 * w); s(this.leaf.g, (.03 + .24 * w * w) * (.05 + .30 * b.forest + .13 * b.shrine + .06 * b.town)); s(this.leaf.f, 2300 + 900 * (1 - w)); s(this.rvOut.gain, .30 + .35 * b.forest + .2 * b.town + .25 * b.shrine);
    if (L.sea) for (const [i, q] of L.sea.entries()) s(q.g, (.24 * b.sea ** 2.6 + .015 * b.sea) * (.72 + .28 * Math.sin(T * .42 + i * 1.9)) * (1 - .45 * b.port));
    if (L.stream) { const q = L.stream[0], r = b.river; this.put(q.p, r.x, r.y, r.z); q.p.refDistance = 9; s(q.g, r.z < 205 ? .20 + .22 * b.rapid : .06); if (q.s.playbackRate) q.s.playbackRate.value = 1 + .12 * b.rapid; }
    if (L.cricket) { const k = nt * smooth(0, .5, 1 - b.beach) * (.5 + .5 * (1 - b.high)); s(L.cricket[0].g, .050 * k * (.6 + .4 * Math.sin(T * .11))); s(L.cricket[1].g, .045 * k * (.6 + .4 * Math.sin(T * .083 + 2))); }
    if (L.suzumushi) { const q = L.suzumushi[0]; if (this.szT == null || this.far(...this.szT) > 26) this.szT = [e.x + rr(-9, 9), e.y - .5, e.z + rr(-9, 9)]; this.put(q.p, ...this.szT); s(q.g, .10 * nt * clamp(b.town * .8 + b.shrine + b.park * .6 + b.forest * .3) * (Math.sin(T * .07) > -.35 ? 1 : 0), 1); }
    if (L.frog) { const q = L.frog[0], r = b.river; this.put(q.p, r.x + 5, r.y, r.z + 8); q.p.refDistance = 6; s(q.g, .16 * nt * b.stream, 1); }
    if (L.semi) s(L.semi[0].g, .034 * hump(h, 12.8, 3) * clamp(b.forest * .9 + b.shrine + b.town * .25 + b.park * .3) * (.45 + .55 * smooth(-.4, .8, Math.sin(T * .09))), 1);
    this.places(st, b, L, s); this.life(st, b, t); this.clock(st, b, t); this.music(st, t); }
  // 置いてある物の音：自販機のうなり、観覧車
  places(st, b, L, s) {
    if (!this.P) { const o = this.P = { vending: [], boat: [], engawa: [] }; for (const p of st.town.plats) o[p.type]?.push({ x: (p.x0 + p.x1) / 2, y: p.y, z: (p.z0 + p.z1) / 2 }); } if (L.hum) { let q = null, m = 14; for (const p of this.P.vending) { const D = this.far(p.x, p.y - .8, p.z); if (D < m) { m = D; q = p; } } if (q) this.put(L.hum[0].p, q.x, q.y - .8, q.z); L.hum[0].p.refDistance = .8; s(L.hum[0].g, q ? .075 : 0); }
    const W = park.wheel; if (W && L.motor) { L.motor[0].p.refDistance = 3; this.put(L.motor[0].p, W.cx, PARK.y + 1.2, W.cz); const k = W.om / W.max; s(L.motor[0].g, b.park > 0 ? .11 * k : 0, .3); L.motor[0].s.playbackRate.value = .7 + .3 * k; if (b.park > 0 && k > .5 && R() < .012) this.play('creak', { at: { x: W.cx, y: W.hub, z: W.cz }, vol: .12, rate: rr(.7, .95), ref: 5, rev: .3 }); const u = W.busy; if (!!u !== !!this.wb) { const at = { x: W.cx, y: PARK.y + 1.8, z: W.cz + 1 }; if (u) { this.play('clunk', { at, vol: .35, ref: 3, rev: .3 }); this.play('ding', { at, vol: .22, ref: 4, rev: .5, delay: .35 }); } else { this.play('ding', { at, vol: .18, ref: 4, rev: .5 }); this.play('ding', { at, vol: .18, ref: 4, rev: .5, delay: .28, rate: 1.26 }); this.play('clunk', { at, vol: .3, ref: 3, rev: .3, delay: .8, rate: .85 }); } } this.wb = u; }
    // メリーゴーラウンドのオルゴール（この作品のために作った、五音音階の短い曲）
    const Mg = park.merry; if (Mg && b.park > 0 && Mg.om > .02) { const T0 = this.c.currentTime; if ((this.mgT ?? 0) <= T0) { const k = Mg.om / Mg.max, n = this.mgN = (this.mgN ?? -1) + 1, TUNE = [0, 7, 4, 9, 7, 4, 2, 4, 0, 9, 7, 12, 9, 7, 4, 2, 4, 7, 2, 7, 9, 4, 7, 0, 2, 4, 9, 7, 4, 2, 0, null], q = TUNE[n % 32], at = { x: Mg.cx, y: PARK.y + 2.2, z: Mg.cz }; if (this.far(at.x, at.y, at.z) < 45) { if (q != null) this.play('ding', { at, vol: .085, ref: 4, rev: .4, rate: .80 * 2 ** (q / 12) }); if (n % 4 === 0) this.play('ding', { at, vol: .05, ref: 4, rev: .4, rate: .40 * 2 ** ([0, 9, 5, 7][(n >> 3) % 4] / 12) }); } this.mgT = T0 + .30 / clamp(k, .45, 1); } }
    if (pond.ev && pond.ev.id !== this.pdI) { const e = pond.ev; this.pdI = e.id; this.play(e.n, { at: { x: e.x, y: PARK.y + .1, z: e.z }, vol: e.n === 'clunk' ? .22 : .20 * e.k, rate: e.n === 'clunk' ? 1.9 : rr(1.1, 1.4), ref: 2, rev: .25, max: 45 }); }
    // ミニ列車：走る音、レールのつぎ目、発車と到着のベル
    const N = park.train; if (N && L.motor?.[1]) { const c = N.cars[0], at = { x: c.x, y: PARK.y + .4, z: c.z }, D = this.far(at.x, at.y, at.z), k = clamp(N.v / N.max); this.put(L.motor[1].p, at.x, at.y, at.z); L.motor[1].p.refDistance = 2; s(L.motor[1].g, D < 60 ? .10 * k : 0, .3); L.motor[1].s.playbackRate.value = .9 + .7 * k; if (N.clack > 1.9) { N.clack = 0; if (D < 34) for (const e of [0, .13]) this.play('clunk', { at, vol: .05 + .04 * k, rate: rr(1.5, 1.65), ref: 2, delay: e / Math.max(.5, k), max: 34 }); }
      if (N.bell && N.bell !== this.tb && D < 70) for (let i = 0; i < N.bell; i++) this.play('ding', { at: { x: N.loco.x, y: PARK.y + 1, z: N.loco.z }, vol: .2, ref: 4, rev: .35, delay: i * .32, rate: .82 }); this.tb = N.bell; } }
  // 生きものや波を、頃合いを見て鳴らす
  life(st, b, t) {
    const h = st.hour, e = this.ear; for (const q of LIFE) { if (this.due[q.n] == null) { this.due[q.n] = t + R() * q.gap; continue; } if (t < this.due[q.n]) continue; const k = clamp(q.h(h), 0, 1.5) * clamp(q.w(b), 0, 1.3); this.due[q.n] = t + q.gap * rr(.45, 1.55) / clamp(k, .3, 1.5); if (!this.b[q.n] || R() > k * 1.25 || (q.gust && st.wind < .24)) continue; let at; if (q.at === 'shore') { const x = e.x + rr(-22, 22); at = { x, y: 0, z: coastZ(x) + rr(-1, 4) }; } else if (q.at === 'quay') at = { x: clamp(e.x + rr(-9, 9), PORT.x0, PORT.x1), y: .2, z: PORT.z + 1.3 }; else if (q.at === 'boat') at = pickOf(this.P.boat); else if (q.at === 'sea') at = { x: e.x + rr(-160, 160), y: 3, z: 440 }; else if (q.at === 'eave') { const l = this.P.engawa.filter(p => Math.hypot(p.x - e.x, p.z - e.z) < 26); if (!l.length) continue; const p = this.fu && R() < .6 && l.includes(this.fu) ? this.fu : pickOf(l); this.fu = p; at = { x: p.x, y: p.y + 2, z: p.z + .3 }; } else { const a = R() * 6.283, D = rr(...q.d); at = { x: e.x + Math.sin(a) * D, y: 0, z: e.z + Math.cos(a) * D }; at.y = Math.max(0, height(at.x, at.z)) + rr(...q.y); }
      if (!at) continue; const n = q.many ? 1 + (R() * q.many | 0) : 1; for (let i = 0; i < n; i++) this.play(q.n, { at: i ? { x: at.x + rr(-4, 4), y: at.y, z: at.z + rr(-4, 4) } : at, vol: q.v * rr(.7, 1.1), rate: q.rate ? rr(...q.rate) : rr(.95, 1.06), ref: q.ref || 3, rev: q.at === 'shore' || q.at === 'quay' ? .05 : .55, delay: i * rr(.2, 1.1) }); } }
  // 時報と鐘。時刻のつまみを動かした時は鳴らさない
  clock(st, b, t) { const h = st.hour, o = this.hour; this.hour = h; if (o == null) return; const d = (h - o + 24) % 24; if (d <= 0 || d > .04) return; /* つまみの一目盛りは .05 時間 */ const past = x => o < x && h >= x || (o > h && (x > o || x <= h));
    if (past(12) || past(17)) { const v = .10 + .5 * b.town + .3 * b.port + .3 * b.park + .3 * b.shrine; this.b.chime && CALLTUNE.forEach(([k, n]) => this.play('chime', { at: { x: -37, y: 16, z: 104 }, vol: .34 * clamp(v), ref: 28, rate: 2 ** (n / 12), delay: .2 + k * .78, rev: .6, lp: 1900, to: o => { o.connect(this.echoIn); } })); this.echoIn.gain.value = .06 * clamp(v); }
    if (past(6) || past(18)) for (let i = 0; i < 3; i++) this.play('bonsho', { at: { x: -330, y: 60, z: -60 }, vol: .42, ref: 85, delay: .5 + i * 6.5, rev: .7, lp: 1300 }); }
  // オルゴール：近くにいて、昼から宵のうちだけ
  music(st, t) { const e = this.ear, D = Math.hypot(e.x - 95, e.z - 91), on = D < 70 && st.hour > 8.5 && st.hour < 20.5 && this.b.tine; if (!on) { this.mt = null; return; } const q = .40; if (this.mt == null) { this.mt = t + .8; this.mb = 0; } if (this.mt < t) this.mt = t + .05; /* 画面が長く止まった後は、たまった音をまとめて鳴らさず続きから */ while (this.mt < t + .6) { const b = this.mb % BEATS, at = { x: 96, y: PARK.y + 3, z: 90 }, n = (s, o, v, dl = 0) => this.play('tine', { at, bus: 'music', vol: v, ref: 5, rate: 2 ** ((s + o) / 12), delay: Math.max(0, this.mt - t) + dl + R() * .006, rev: .35, max: 80 }); for (const [k, s] of TUNE) if (k >= b && k < b + 1) n(s, -5, .12, (k - b) * q); const c = CHORD[b / 3 | 0]; if (b % 3 === 0) n(c, -17, .09); else { n(c + (c === 2 ? 3 : 4), -5, .045); n(c + 7, -5, .045); } this.mt += q; if (++this.mb % BEATS === 0) this.mt += (this.mb / BEATS) % 3 === 0 ? 9 : .8; } }
}
