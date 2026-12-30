// 仕上げ：HDR描画→被写界深度→ブルーム→トーンマップ
import * as THREE from 'three';
const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
export class Post {
  constructor(r) {
    this.r = r; this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.scene.add(this.q);
    const m = (f, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false });
    const C = () => ({ value: null });
    this.coc = m(`varying vec2 vUv;uniform sampler2D t,d;uniform float uN,uF,uFo,uAp;void main(){float z=texture2D(d,vUv).r;float L=uN*uF/(uF-z*(uF-uN));float c=clamp(uAp*(L-uFo)/max(L,.05),-1.,1.);vec3 q=min(texture2D(t,vUv).rgb,vec3(3.));gl_FragColor=vec4(q,c);}`, { t: C(), d: C(), uN: { value: .1 }, uF: { value: 1000 }, uFo: { value: 2 }, uAp: { value: .5 } });
    this.blur = m(`varying vec2 vUv;uniform sampler2D t;uniform vec2 uS;uniform float uMax;void main(){vec4 c=texture2D(t,vUv);vec3 a=c.rgb;float w=1.;float cr=abs(c.a);for(int i=1;i<44;i++){float f=float(i);float r=sqrt(f/44.);float th=f*2.39996;vec2 o=vec2(cos(th),sin(th))*r*uMax;vec4 s=texture2D(t,vUv+o*uS);float sc=abs(s.a);if(s.a>c.a)sc=min(sc,cr*1.5+.0);float k=smoothstep(r-.12,r+.06,sc);float lum=1.+.6*min(dot(s.rgb,vec3(.33)),6.);a+=s.rgb*k*lum;w+=k*lum;}gl_FragColor=vec4(a/w,c.a);}`, { t: C(), uS: { value: new THREE.Vector2() }, uMax: { value: 14 } });
    this.down = m(`varying vec2 vUv;uniform sampler2D t;uniform vec2 uS;uniform float uTh;void main(){vec3 a=vec3(0.);for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){vec3 q=min(texture2D(t,vUv+vec2(x,y)*uS*1.3).rgb,vec3(12.));float l=max(q.r,max(q.g,q.b));a+=q*(uTh>0.?smoothstep(uTh,uTh*2.2,l):1.);}gl_FragColor=vec4(a/9.,1.);}`, { t: C(), uS: { value: new THREE.Vector2() }, uTh: { value: 0 } });
    this.up = m(`varying vec2 vUv;uniform sampler2D t,b;uniform vec2 uS;void main(){vec3 a=vec3(0.);for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)a+=texture2D(t,vUv+vec2(x,y)*uS).rgb;gl_FragColor=vec4(a/9.*.75+texture2D(b,vUv).rgb,1.);}`, { t: C(), b: C(), uS: { value: new THREE.Vector2() } });
    this.fin = m(`varying vec2 vUv;uniform sampler2D t,h,b;uniform float uE,uB,uDof,uT,uNight,uFade;
vec3 agx(vec3 v){const mat3 A=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);v=A*v;v=clamp(log2(max(v,1e-10)),-12.47393,4.026069);v=(v+12.47393)/(4.026069+12.47393);vec3 x2=v*v,x4=x2*x2;v=15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232;
 v=max(v,0.);float l=dot(v,vec3(.2126,.7152,.0722));v=pow(v,vec3(1.32));l=pow(l,1.32);v=l+1.18*(v-l);const mat3 I=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);v=I*v;return clamp(v,0.,1.);}
void main(){vec2 c=vUv-.5;vec4 b2=texture2D(b,vUv);vec4 h2=texture2D(h,vUv);vec3 a=texture2D(t,vUv).rgb;a=mix(a,h2.rgb,uDof*smoothstep(.06,.22,abs(h2.a)));a+=b2.rgb*uB;a*=uE*(1.-dot(c,c)*.75);
 a=agx(a);float l=dot(a,vec3(.2126,.7152,.0722));a=mix(a,vec3(l)*vec3(.92,.98,1.12),uNight*.22);a+=(fract(sin(dot(gl_FragCoord.xy+uT,vec2(12.9898,78.233)))*43758.5453)-.5)*.012;gl_FragColor=vec4(a*uFade,1.);}`, { t: C(), h: C(), b: C(), uE: { value: 1 }, uB: { value: .06 }, uDof: { value: 1 }, uT: { value: 0 }, uNight: { value: 0 }, uFade: { value: 1 } });
    this.dof = true;
  }
  size(w, h, samples) {
    this.dispose(); const o = { type: THREE.HalfFloatType, depthBuffer: false }, R = (a, b, x = {}) => new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), { ...o, ...x }); this.w = w; this.h = h;
    this.main = R(w, h, { depthBuffer: true, samples }); this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.half = R(w / 2, h / 2); this.half2 = R(w / 2, h / 2); this.mips = []; let a = w / 4, b = h / 4; for (let i = 0; i < 5; i++) { this.mips.push([R(a, b), R(a, b)]); a /= 2; b /= 2; }
  }
  dispose() { if (!this.main) return; this.main.dispose(); this.half.dispose(); this.half2.dispose(); this.mips.flat().forEach(m => m.dispose()); }
  pass(m, out, u) { for (const k in u) m.uniforms[k].value?.isVector2 && Array.isArray(u[k]) ? m.uniforms[k].value.set(...u[k]) : m.uniforms[k].value = u[k]; this.q.material = m; this.r.setRenderTarget(out); this.r.render(this.scene, this.cam); }
  render(scene, cam, o) {
    const r = this.r, au = r.shadowMap.autoUpdate; r.setRenderTarget(this.main); r.clear(); r.render(scene, cam); const M = this.main.texture, m = this.mips; r.shadowMap.autoUpdate = false;
    if (this.dof) { this.pass(this.coc, this.half, { t: M, d: this.main.depthTexture, uN: cam.near, uF: cam.far, uFo: o.focus, uAp: o.aperture }); this.pass(this.blur, this.half2, { t: this.half.texture, uS: [2 / this.w, 2 / this.h], uMax: this.h * .0135 }); }
    this.pass(this.down, m[0][0], { t: M, uS: [2 / this.w, 2 / this.h], uTh: .9 / o.exposure }); for (let i = 1; i < 5; i++) this.pass(this.down, m[i][0], { t: m[i - 1][0].texture, uS: [1 / m[i - 1][0].width, 1 / m[i - 1][0].height], uTh: 0 });
    let t = m[4][0]; for (let i = 3; i >= 0; i--) { this.pass(this.up, m[i][1], { t: t.texture, b: m[i][0].texture, uS: [1 / t.width, 1 / t.height] }); t = m[i][1]; }
    this.pass(this.fin, null, { t: M, h: this.half2.texture, b: t.texture, uE: o.exposure, uB: .07, uDof: this.dof ? 1 : 0, uT: o.time % 10, uNight: o.night, uFade: o.fade ?? 1 }); r.shadowMap.autoUpdate = au;
  }
}
