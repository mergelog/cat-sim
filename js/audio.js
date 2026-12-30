// 環境音：波・風・川・鳥・虫・のどのゴロゴロを合成する
import { height, coastZ, riverX } from './terrain.js';
import { clamp, smooth } from './util.js';
export class Audio {
  start() {
    if (this.c) { this.c.resume(); this.on = true; return; } const c = this.c = new (window.AudioContext || window.webkitAudioContext)(); this.on = true; this.m = c.createGain(); this.m.gain.value = 0; this.m.connect(c.destination);
    const b = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = b.getChannelData(0); let p = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; p = p * .97 + w * .03; d[i] = p * 6 + w * .08; }
    const n = (type, f, q) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; const F = c.createBiquadFilter(); F.type = type; F.frequency.value = f; F.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(F).connect(g).connect(this.m); s.start(0, Math.random() * 3); return { g: g.gain, f: F.frequency }; };
    this.sea = n('lowpass', 700, .4); this.wind = n('bandpass', 320, .6); this.river = n('bandpass', 1500, .5); this.leaf = n('highpass', 3200, .3); this.purr = n('lowpass', 130, 1.5); this.ins = []; for (const f of [4300, 3700]) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.value = 0; o.connect(g).connect(this.m); o.start(); this.ins.push(g.gain); } this.nb = 0;
  }
  stop() { this.on = false; this.m && this.m.gain.setTargetAtTime(0, this.c.currentTime, .2); }
  update(cam, st) {
    if (!this.on || !this.c) return; const t = this.c.currentTime, s = (p, v, k = .25) => p.setTargetAtTime(v, t, k); s(this.m.gain, .5); const sea = clamp(1 - Math.max(0, coastZ(cam.x) - cam.z) / 130), riv = clamp(1 - Math.abs(cam.x - riverX(cam.z)) / 38) * (cam.z < 215 ? 1 : 0), T = st.time;
    s(this.sea.g, sea * sea * (.16 + .26 * Math.pow(.5 + .5 * Math.sin(T * .42), 2))); s(this.sea.f, 420 + 700 * Math.pow(.5 + .5 * Math.sin(T * .42), 2)); s(this.wind.g, .05 + .05 * Math.sin(T * .21) + .05 * smooth(20, 80, cam.y)); s(this.river.g, riv * .13); s(this.leaf.g, .010 * (1 - sea) * (1 + Math.sin(T * .5))); s(this.purr.g, st.purr ? .55 * (.55 + .45 * Math.sin(T * 26 * 6.283)) * clamp(1.6 - st.dist) : 0, .01);
    const nt = st.night, pulse = Math.max(0, Math.sin(T * 38)) * (Math.sin(T * 1.7) > -.2 ? 1 : 0); s(this.ins[0], nt * .006 * pulse * (1 - sea * .7), .008); s(this.ins[1], nt * .004 * Math.max(0, Math.sin(T * 31 + 1)) * (Math.sin(T * 1.1 + 2) > 0 ? 1 : 0), .008);
    if (st.day > .3 && t > this.nb) { this.nb = t + 1.5 + Math.random() * 6; const k = 2 + Math.random() * 4 | 0, f0 = 2300 + Math.random() * 1900, pan = this.c.createStereoPanner(); pan.pan.value = Math.random() * 1.6 - .8; pan.connect(this.m); for (let i = 0; i < k; i++) { const o = this.c.createOscillator(), g = this.c.createGain(), a = t + .1 + i * (.13 + Math.random() * .06); o.frequency.setValueAtTime(f0 * (1 + Math.random() * .25), a); o.frequency.exponentialRampToValueAtTime(f0 * (.8 + Math.random() * .5), a + .09); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(.012 * (1 - sea * .5), a + .02); g.gain.linearRampToValueAtTime(0, a + .10); o.connect(g).connect(pan); o.start(a); o.stop(a + .12); } }
  }
}
