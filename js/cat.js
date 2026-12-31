// 猫1匹の描画：皮膚＋シェルファー＋ガードヘア＋目＋髭・爪・肉球・鼻・歯・舌
import * as THREE from 'three';
import { BONES, BI, buildRig, JAW_OPEN } from './rig.js';
import { makeShape, eyeFrame } from './catshape.js';
import { clamp, lerp, smooth, rng, srgb, TAU } from './util.js';
import { U, GLSL_ENV } from './env.js';

// --- 毛束の3Dテクスチャ（R:毛の高さ, G:毛ごとの乱数） ---
let furTex;
export function getFurTex() {
  if (furTex) return furTex;
  const C = 28, T = 4, N = C * T, d = new Uint8Array(N ** 3 * 2), best = new Float32Array(N ** 3), r = rng(5);
  for (let i = 0; i < C; i++) for (let j = 0; j < C; j++) for (let k = 0; k < C; k++) {
    const px = (i + r()) * T, py = (j + r()) * T, pz = (k + r()) * T, h = .45 + .55 * r(), id = r() * 255, R = 3.1;
    for (let a = Math.ceil(px - R); a <= px + R; a++) for (let b = Math.ceil(py - R); b <= py + R; b++) for (let c = Math.ceil(pz - R); c <= pz + R; c++) {
      const q = Math.sqrt((a - px) ** 2 + (b - py) ** 2 + (c - pz) ** 2) / R; if (q >= 1) continue;
      const o = (((c + N) % N) * N + ((b + N) % N)) * N + ((a + N) % N), v = Math.pow(1 - q, .8) * h; if (v > best[o]) { best[o] = v; d[o * 2] = Math.min(255, v * 290); d[o * 2 + 1] = id; }
    }
  }
  furTex = new THREE.Data3DTexture(d, N, N, N); furTex.format = THREE.RGFormat; furTex.wrapS = furTex.wrapT = furTex.wrapR = THREE.RepeatWrapping;
  furTex.minFilter = THREE.LinearMipmapLinearFilter; furTex.magFilter = THREE.LinearFilter; furTex.generateMipmaps = true; furTex.needsUpdate = true;
  return furTex;
}

const SHADOW_V = /* glsl */`
uniform sampler2D uSM0;uniform mat4 uSMat0;
float unpackD(vec4 v){return dot(v,vec4(1.,1./256.,1./65536.,1./16777216.)*(255./256.));}
float catShadow(vec3 w){vec4 c=uSMat0*vec4(w,1.);vec3 p=c.xyz/c.w;if(max(abs(p.x-.5),abs(p.y-.5))>.49)return 1.;p.z-=.00034;float s=0.;
 for(int i=0;i<4;i++){vec2 o=vec2(float(i&1),float(i>>1))*2.-1.;s+=step(p.z,unpackD(textureLod(uSM0,p.xy+o*.0009,0.)));}return s*.25;}`;
// まぶた：眼球の中心を軸に、皮膚を球面に沿って滑らせて閉じる
const LID = /* glsl */`
uniform vec3 uEyeC,uEyeAx;uniform vec4 uLidA;
vec3 rotA(vec3 v,vec3 a,float t){float c=cos(t),s=sin(t);return v*c+cross(a,v)*s+a*dot(a,v)*(1.-c);}
void lid(inout vec3 p,inout vec3 n,inout vec3 c,float w){if(abs(w)<.004)return;float k=sign(position.x);vec3 C=vec3(uEyeC.x*k,uEyeC.yz),A=vec3(uEyeAx.x,uEyeAx.yz*k);vec2 la=k>0.?uLidA.xy:uLidA.zw;float t=w>0.?la.x*w:la.y*w;p=C+rotA(p-C,A,t);n=rotA(n,A,t);c=rotA(c,A,t);}`;
const SKIN = /* glsl */`
#include <skinning_pars_vertex>
mat4 skinM(){return skinWeight.x*getBoneMatrix(skinIndex.x)+skinWeight.y*getBoneMatrix(skinIndex.y)+skinWeight.z*getBoneMatrix(skinIndex.z)+skinWeight.w*getBoneMatrix(skinIndex.w);}`;
// 毛の光：拡散（回り込み）＋毛流れに沿った鏡面＋逆光の透け
const FURLIGHT = /* glsl */`
void furLight(vec3 w,vec3 n,vec3 t,float ao,float h,out vec3 dif,out vec3 spc){
 vec3 v=normalize(cameraPosition-w);float sh=catShadow(w+n*.006)*cloudShade(w);float nl=dot(n,uSunDir),nv=dot(n,v);
 float tl=dot(t,uSunDir),sl=sqrt(max(0.,1.-tl*tl));float wr=clamp((nl+.28)/1.28,0.,1.);
 dif=uSunCol*sh*wr*mix(.72,1.,sl);
 float back=pow(clamp(dot(-v,uSunDir)*.5+.5,0.,1.),5.)*pow(1.-clamp(nv,0.,1.),2.5);
 dif+=uSunCol*sh*back*1.6*h;
 vec3 hv=normalize(v+uSunDir);float th=dot(t,hv);float s=sqrt(max(0.,1.-th*th));
 spc=uSunCol*sh*clamp(nl*2.+.4,0.,1.)*(pow(s,90.)*.10+pow(s,18.)*.045);
 float up=n.y*.5+.5;vec3 am=mix(uGnd,uSky,up)*ao;dif+=am*(1.+.5*h*pow(1.-clamp(nv,0.,1.),3.));
 vec3 lp=uLamp.xyz-w;float ld=dot(lp,lp);dif+=uLampCol*uLamp.w*clamp(dot(n,lp)/sqrt(ld)*.7+.3,0.,1.)/(1.+ld*.35)+moteLit(w,n);
 spc+=uSky*pow(1.-clamp(nv,0.,1.),4.)*.05*ao;}`;

const furVert = /* glsl */`
attribute vec4 comb;attribute vec4 col;attribute vec4 par;
#ifdef SHELL
attribute float sh;
#endif
varying vec3 vCol,vDif,vSpc,vRest,vW,vComb;varying float vH,vTick,vLen;uniform float uThin,uWetFur;
${GLSL_ENV}${SKIN}${LID}${SHADOW_V}${FURLIGHT}
void main(){
 #ifndef SHELL
 float sh=0.;
 #endif
 mat4 m=skinM();vec3 p0=position,n0=normal.xyz,c0=comb.xyz;lid(p0,n0,c0,comb.w);vec3 n=normalize(mat3(m)*n0),t=normalize(mat3(m)*c0+1e-5);
 float L=par.x*.024*uThin;vec3 p=(m*vec4(p0,1.)).xyz;vec3 q=(modelMatrix*vec4(p,1.)).xyz;float lg=smoothstep(.007,.014,L);
 float wv=sin(uTime*2.3+q.x*9.+q.z*7.)*.12*length(uWind)*L/.024;
 vec3 g=vec3(0.,-1.,0.)*smoothstep(.006,.02,L)*.35;
 vec3 dir=n*mix(mix(.62,.40,sh),mix(.85,.55,sh),lg)+t*(.55+.5*sh)+(g+uWind*wv)*sh;
 q+=dir*L*sh;vW=q;vH=sh;vRest=position;vCol=col.rgb*col.rgb;vTick=par.z;vLen=L;vComb=comb.xyz;
 furLight(q,n,normalize(dir),par.y,sh,vDif,vSpc);
 vDif*=mix(mix(mix(.55,.86,smoothstep(.004,.0,L)),.74,lg),1.12,sh);
 gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);
}`;
const furFrag = /* glsl */`
precision highp sampler3D;
varying vec3 vCol,vDif,vSpc,vRest,vW,vComb;varying float vH,vTick,vLen;uniform sampler3D uFur;uniform float uDens;
${GLSL_ENV}
void main(){
 vec3 s=vRest*uDens;vec2 f=texture(uFur,s).rg;
 float cl=(texture(uFur,s*.21+.3).r+texture(uFur,s*.21+.3+vComb*.05).r+texture(uFur,s*.21+.3-vComb*.05).r)*.333;
 float a=1.;
 #ifdef SHELL
 if(vLen<.0004)discard;float lg=smoothstep(.007,.014,vLen);float cb=texture(uFur,s*.085+.7+vComb*.02).r;float ht=f.r*mix(.62+.9*cl,.25+1.05*cl+.75*cb,lg);float w=max(fwidth(ht),.02);a=clamp((ht-vH*.92)/w+.5,0.,1.);
 #ifndef A2C
 if(a<.5)discard;a=1.;
 #else
 if(a<.05)discard;
 #endif
 #endif
 float k=.030;float st=(f.g+texture(uFur,s+vComb*k).g+texture(uFur,s-vComb*k).g+texture(uFur,s+vComb*k*2.).g+texture(uFur,s-vComb*k*2.).g)*.2;st=clamp((st-.5)*1.9+.5,0.,1.);
 vec3 vc=max(vCol,0.),c=vc*(.58+.84*st)*(.80+.46*cl);float lgc=smoothstep(.007,.014,vLen);c*=mix(1.,.80+.55*texture(uFur,s*.085+.7+vComb*.02).r,lgc);
 float bd=smoothstep(.35,.5,vH)*smoothstep(.95,.7,vH);c=mix(c,c*mix(vec3(.42,.36,.32),vec3(1.5,1.4,1.25),bd),vTick*.55*smoothstep(0.,.2,vH+.1));
 vec3 o=c*max(vDif,0.)+max(vSpc,0.)*mix(vec3(.55),vc+.25,.5)*(.12+2.1*st*st)*smoothstep(-.1,.5,vH+cl*.3);
 gl_FragColor=vec4(applyFog(o,vW,cameraPosition),a);
}`;
// 細い毛・髭：カメラを向くリボン
const hairVert = /* glsl */`
attribute vec4 comb;attribute vec4 col;attribute vec4 par;attribute vec2 st;
varying vec3 vCol,vDif,vSpc,vW;varying float vA;uniform float uThin,uWhisk;
${GLSL_ENV}${SKIN}${LID}${SHADOW_V}${FURLIGHT}
void main(){
 mat4 m=skinM();float whisk=step(.9,par.w);float t=st.x,L=par.x*mix(.024*uThin,.1,whisk);
 vec3 nr=normal.xyz,p0=position,c0=comb.xyz;lid(p0,nr,c0,comb.w*(1.-whisk));
 if(whisk>.5&&par.z>.5){float a=uWhisk*sign(position.x);float c=cos(a),s=sin(a);nr=vec3(c*nr.x+s*nr.z,nr.y,-s*nr.x+c*nr.z);}
 vec3 d=normalize(mat3(m)*nr),b=mat3(m)*c0;vec3 p=(m*vec4(p0,1.)).xyz;vec3 r=(modelMatrix*vec4(p,1.)).xyz;
 float sw=sin(uTime*(3.+par.y*4.)+position.x*200.)*.05*(whisk*.35+length(uWind)*.4);
 b+=vec3(0.,-.25,0.)*(1.-whisk)*smoothstep(.006,.02,L)+uWind*sw;
 vec3 q=r+L*(d*t+b*t*t*mix(.45,1.,whisk));vec3 tg=normalize(d+b*2.*t*.5);
 vec3 v=cameraPosition-q;float dist=length(v);vec3 side=normalize(cross(tg,v));
 float w=mix(.00011,.00024,whisk)*(1.-t*.85),px=dist*uPx;float ww=max(w,px*.75);vA=clamp(pow(w/ww,1.15)*1.45,.0,1.);
 q+=side*st.y*ww;vW=q;vCol=col.rgb*col.rgb;furLight(q,normalize(mix(mat3(m)*(nr-comb.xyz*.75),normalize(v),whisk*.4)),tg,mix(par.y,.9,whisk),1.,vDif,vSpc);
 vDif*=mix(.55,1.05,t)*mix(smoothstep(.0,.5,vA)*.3+.7,1.,whisk);vSpc*=mix(.35,2.2*min(1.,w/ww*1.6),whisk);gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);
}`;
const hairFrag = /* glsl */`varying vec3 vCol,vDif,vSpc,vW;varying float vA;${GLSL_ENV}
void main(){vec3 o=max(vCol,0.)*max(vDif,0.)+max(vSpc,0.);gl_FragColor=vec4(applyFog(o,vW,cameraPosition),vA);
#ifndef A2C
if(vA<.45)discard;
#endif
}`;
const eyeVert = /* glsl */`
attribute vec3 loc;varying vec3 vL,vV,vS,vN,vW;varying float vSh;attribute float sideR;varying float vSide;
${GLSL_ENV}${SKIN}${SHADOW_V}
uniform vec3 uEX,uEY,uEZ;
void main(){mat4 m=skinM();vec3 p=(m*vec4(position,1.)).xyz;vec3 q=(modelMatrix*vec4(p,1.)).xyz;vW=q;vL=loc;mat3 r=mat3(m);
 vec3 v=transpose(r)*(cameraPosition-q),s=transpose(r)*uSunDir;float k=sideR;vSide=k;
 vec3 X=vec3(uEX.x,uEX.y*k,uEX.z*k),Y=vec3(uEY.x*k,uEY.y,uEY.z),Z=vec3(uEZ.x*k,uEZ.y,uEZ.z);
 vV=vec3(dot(v,X),dot(v,Y),dot(v,Z));vS=vec3(dot(s,X),dot(s,Y),dot(s,Z));vN=normalize(r*normal);vSh=catShadow(q+vN*.004)*cloudShade(q);
 gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}`;
const eyeFrag = /* glsl */`
varying vec3 vL,vV,vS,vN,vW;varying float vSh,vSide;uniform vec3 uIrisL,uIrisR;uniform float uDil,uLid,uGlow;
${GLSL_ENV}
void main(){
 vec3 n=normalize(vL),v=normalize(vV);vec3 iris=vSide>0.?uIrisL:uIrisR;iris=mix(iris,vec3(dot(iris,vec3(.3,.6,.1))),.24)*.86;
 // 角膜で屈折させ、奥の虹彩面に当てる
 vec3 r=refract(-v,n,.74);float pz=.60;float t=(pz-n.z)/min(r.z,-.08);vec2 q=(n.xy+r.xy*clamp(t,0.,.8))/.93;
 float R=length(q),A=atan(q.y,q.x);
 float hw=mix(.09,.82,uDil),hh=mix(.80,.84,uDil);float yy=clamp(abs(q.y)/hh,0.,1.);float bound=hw*mix(1.-yy*yy,sqrt(1.-yy*yy),uDil);
 float pd=abs(q.x)-bound;float pup=1.-smoothstep(-.012,.03,pd+step(hh,abs(q.y)));
 float fib=vn(vec2(A*22.,R*3.))*.5+vn(vec2(A*60.,R*7.))*.35+vn(q*9.)*.3;
 vec3 inner=mix(iris,iris*vec3(.72,1.12,.75),.55),c=mix(inner,iris*vec3(1.12,.92,.72),smoothstep(.25,.85,R));
 c*=(.22+.62*fib);c*=mix(1.45,.85,smoothstep(0.,.3,pd));c*=1.-.88*smoothstep(.80,1.0,R);
 vec3 L=uSunCol*vSh*(.25+.75*max(dot(normalize(vec3(-vS.xy*.4,vS.z)),vec3(0,0,1)),0.))*.9+mix(uGnd,uSky,.62)*1.25;
 float lid=1.-.62*smoothstep(uLid-.42,uLid,n.y);
 vec3 o=c*L*lid*(1.-pup)+vec3(.004)*L;
 o+=pup*uGlow*vec3(.35,1.,.45)*pow(max(dot(v,vec3(0,0,1)),0.),2.)*smoothstep(1.,.1,R);
 o=mix(o,vec3(.018,.012,.01)*L,smoothstep(1.02,1.10,R));
 // 角膜の映り込み
 vec3 V=normalize(cameraPosition-vW),rf=reflect(-V,normalize(vN));float fr=.028+.6*pow(1.-max(dot(V,normalize(vN)),0.),5.);
 float hz=smoothstep(-.06,.10,rf.y+.05*vn(rf.xz*6.));vec3 env=mix(uGnd*.6,uSky*mix(1.9,1.1,smoothstep(0.,.8,rf.y)),hz);
 o+=env*fr*lid*1.5;vec3 h=normalize(v+normalize(vS));o+=uSunCol*vSh*pow(max(dot(n,h),0.),1400.)*7.;
 o+=uSky*.55*smoothstep(.075,.05,length(n.xy-vec2(.26,.40)))*lid; 
 gl_FragColor=vec4(applyFog(o,vW,cameraPosition),1.);}`;
const partVert = /* glsl */`
attribute vec4 col;attribute vec2 mat;varying vec3 vCol,vN,vW,vR;varying vec2 vM;varying float vSh;
${GLSL_ENV}${SKIN}${SHADOW_V}
void main(){mat4 m=skinM();vec3 p=(m*vec4(position,1.)).xyz;vec3 q=(modelMatrix*vec4(p,1.)).xyz;vN=mat3(m)*normal;vW=q;vR=position;vM=mat;vCol=col.rgb*col.rgb;vSh=catShadow(q+vN*.004)*cloudShade(q);gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}`;
const partFrag = /* glsl */`
varying vec3 vCol,vN,vW,vR;varying vec2 vM;varying float vSh;${GLSL_ENV}
void main(){vec3 v=normalize(cameraPosition-vW),n=dot(vN,vN)<1e-5?v:normalize(vN);if(!gl_FrontFacing)n=-n;
 // 革のような細かい凹凸
 vec2 s=vR.xz*2600.+vR.y*1900.;float b=vn(s),e=vn(s*2.3);n=normalize(n+(vec3(b,e,vn(s.yx))-.5)*.5*vM.y);
 float nl=dot(n,uSunDir);vec3 lp=uLamp.xyz-vW;float ld=dot(lp,lp);vec3 d=uSunCol*vSh*clamp((nl+.3)/1.3,0.,1.)+uLampCol*uLamp.w*clamp(dot(n,lp)/sqrt(ld)*.7+.3,0.,1.)/(1.+ld*.35)+moteLit(vW,n)+mix(uGnd,uSky,n.y*.5+.5);
 vec3 o=vCol*(1.-.35*vM.y*(1.-b))*d;vec3 h=normalize(v+uSunDir);float g=1.-vM.x;
 float sp=pow(max(dot(n,h),0.),mix(12.,260.,g*g))*mix(.05,1.2,g*g);o+=uSunCol*vSh*sp*step(0.,nl);
 float f=.04+.5*pow(1.-max(dot(n,v),0.),5.);o+=mix(uGnd,uSky,reflect(-v,n).y*.5+.5)*f*g*1.2;
 gl_FragColor=vec4(applyFog(o,vW,cameraPosition),1.);}`;

export const QUALITY = { shells: 22, a2c: true, strands: 34000 };

export function makeMaterials(cat) {
  const eyeAx = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(a => new THREE.Vector3(...eyeFrame(1, cat.body)(a)));
  const own = { uThin: { value: 1 }, uWetFur: { value: 0 }, uWhisk: { value: 0 }, uDil: { value: .45 }, uLid: { value: .8 }, uGlow: { value: 0 }, uLidA: { value: new THREE.Vector4() }, uEyeC: { value: new THREE.Vector3() }, uEyeAx: { value: new THREE.Vector3(1, 0, 0) },
    uIrisL: { value: new THREE.Color(cat.eyes[0]) }, uIrisR: { value: new THREE.Color(cat.eyes[1]) }, uEX: { value: eyeAx[0] }, uEY: { value: eyeAx[1] }, uEZ: { value: eyeAx[2] },
    uFur: { value: getFurTex() }, uDens: { value: 1 / (.00058 * 28 * (1 + Math.max(0, cat.body.fur - 7) * .035)) } };
  const u = { ...U, ...own }, D = QUALITY.a2c ? { A2C: 1 } : {};
  const M = (v, f, d = {}, o = {}) => { const m = new THREE.ShaderMaterial({ vertexShader: v, fragmentShader: f, defines: { ...D, ...d }, ...o }); m.uniforms = u; return m; };
  return { own, base: M(furVert, furFrag), shell: M(furVert, furFrag, { SHELL: 1 }, { alphaToCoverage: QUALITY.a2c }), hair: M(hairVert, hairFrag, {}, { side: THREE.DoubleSide, alphaToCoverage: QUALITY.a2c }), eye: M(eyeVert, eyeFrag), part: M(partVert, partFrag, {}, { side: THREE.DoubleSide }) };
}

const BA = (a, n, norm) => new THREE.BufferAttribute(a, n, norm);
export function furGeometry(d) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', BA(d.pos, 3)); g.setAttribute('normal', BA(d.nor, 4, true)); g.setAttribute('comb', BA(d.comb, 4, true));
  g.setAttribute('col', BA(d.col, 4, true)); g.setAttribute('par', BA(d.par, 4, true)); g.setAttribute('skinIndex', BA(d.si, 4)); g.setAttribute('skinWeight', BA(d.sw, 4, true));
  g.setIndex(BA(d.idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9); return g;
}
export function shellGeometry(g, n) {
  const s = new THREE.InstancedBufferGeometry(); for (const k in g.attributes) s.setAttribute(k, g.attributes[k]); s.setIndex(g.index);
  const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = Math.pow((i + 1) / n, .92);
  s.setAttribute('sh', new THREE.InstancedBufferAttribute(a, 1)); s.instanceCount = n; s.boundingSphere = g.boundingSphere; return s;
}

// 髭とガードヘア
export function hairGeometry(d, cat, sh, strands) {
  const R = rng(cat.seed + 3), S = sh.rig.S, hk = sh.rig.hk, hp = sh.rig.hp, V = { p: [], n: [], c: [], col: [], par: [], si: [], sw: [], st: [], ix: [] };
  const add = (p, dir, bend, col, len, ao, z, w, si, sw, seg, lw = 0) => {
    const o = V.p.length / 3;
    for (let i = 0; i <= seg; i++) for (const s of i === seg ? [0] : [-1, 1]) {
      V.p.push(...p); V.n.push(dir[0] * 127, dir[1] * 127, dir[2] * 127, 0); V.c.push(bend[0] * 127, bend[1] * 127, bend[2] * 127, lw);
      V.col.push(...col, 255); V.par.push(len * 255 + .5, ao, z, w); V.si.push(...si); V.sw.push(...sw); V.st.push(i / seg, s);
    }
    for (let i = 0; i < seg; i++) { const a = o + i * 2; if (i === seg - 1) V.ix.push(a, a + 1, a + 2); else V.ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  };
  const nT = d.idx.length / 3; let acc = 0; const cum = new Float32Array(nT);
  for (let i = 0; i < nT; i++) { const a = d.idx[i * 3] * 3, b = d.idx[i * 3 + 1] * 3, c = d.idx[i * 3 + 2] * 3, P = d.pos;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const A = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx), L = d.par[d.idx[i * 3] * 4] / 255 * 24; acc += A * (L < .9 ? .0 : L < 2.5 ? .7 : 1); cum[i] = acc; }
  for (let s = 0; s < strands; s++) {
    const q = R() * acc; let lo = 0, hi = nT - 1; while (lo < hi) { const m = (lo + hi) >> 1; cum[m] < q ? lo = m + 1 : hi = m; }
    const v = d.idx[lo * 3 + (R() * 3 | 0)], w = d.idx[lo * 3 + (R() * 3 | 0)], t = R(), p = [0, 1, 2].map(i => lerp(d.pos[v * 3 + i], d.pos[w * 3 + i], t));
    const n = [0, 1, 2].map(i => d.nor[v * 4 + i] / 127), c = [0, 1, 2].map(i => d.comb[v * 4 + i] / 127), j = () => (R() - .5) * .34;
    let dir = n.map((x, i) => x * .55 + c[i] * .62 + j()); const l = Math.hypot(...dir); dir = dir.map(x => x / l);
    const br = .86 + R() * .26, col = [0, 1, 2].map(i => Math.min(255, d.col[v * 4 + i] * br));
    add(p, dir, c.map((x, i) => x * .55 - n[i] * .3), col, Math.min(1, d.par[v * 4] / 255 * (1.0 + R() * .45)), d.par[v * 4 + 1], 0, 0, d.si.slice(v * 4, v * 4 + 4), d.sw.slice(v * 4, v * 4 + 4), 3, d.comb[v * 4 + 3]);
  }
  // 髭：上唇4列、眉、頬、あご、前脚の触毛
  const wc = srgb(cat.coat.base) .reduce((a, b) => a + b) < .06 && !cat.coat.white ? [120, 116, 112] : [250, 248, 244], H = [BI.head, 0, 0, 0], W1 = [255, 0, 0, 0], mz = sh.mz;
  const wh = (x, y, z, dx, dy, dz, L, bone = H, z1 = 255, bend = [0, -.24, -.24]) => { const l = Math.hypot(dx, dy, dz); add(hp(x, y, z), [dx / l, dy / l, dz / l], bend, wc, L / 100 * S, R() * 255, z1, 255, bone, W1, 12); };
  for (const k of [1, -1]) {
    for (let r = 0; r < 4; r++) for (let c = 0; c < (r === 0 || r === 3 ? 3 : 4); c++) {
      const x = k * (8.6 + (3 - c) * 1.5 + cat.body.flat * 2) * cat.body.muzW, y = -2.6 - r * 2.6 + sh.my, z = mz + 17.5 - (3 - c) * 3.0 - (r % 2) * 1.2;
      wh(x, y, z, k * (1 + R() * .1), .34 - r * .20 + (R() - .5) * .1, .28 - (3 - c) * .22, (27 + (3 - c) * 11 + R() * 8) * (.8 + .2 * cat.body.muzzle));
    }
    for (let i = 0; i < 5; i++) wh(k * (13.5 + i * 1.8), sh.rig.ey + 13.5 + Math.sin(i) * 1.2, sh.rig.ez + 7 - i * 1.0, k * (.25 + i * .16), 1, .25 - i * .1, 24 + R() * 14, H, 0, [k * .15, .0, -.35]);
    for (let i = 0; i < 2; i++) wh(k * 34 * (.7 + .3 * cat.body.cheek), -8 - i * 5, 30, k, -.15, .0, 22 + R() * 8, H, 0);
    for (let i = 0; i < 3; i++) { const J = sh.rig.J['pawF' + (k > 0 ? 'L' : 'R')], o = V.p.length; add([J[0] - k * .006 * S, J[1] + (.018 + i * .003) * S, J[2] - .010 * S], [-k * .3, -.25, -.9], [0, -.2, 0], wc, .17, 100, 0, 255, [BI['radF' + (k > 0 ? 'L' : 'R')], 0, 0, 0], W1, 6); }
  }
  for (let i = 0; i < 6; i++) { const p = sh.jr((i - 2.5) * 2, -20 + sh.my, mz + 11 - Math.abs(i - 2.5)); wh(p[0], p[1], p[2], (i - 2.5) * .25, -.6, .7, 13 + R() * 6, [BI.jaw, 0, 0, 0], 0); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', BA(new Float32Array(V.p), 3)); g.setAttribute('normal', BA(new Int8Array(V.n), 4, true)); g.setAttribute('comb', BA(new Int8Array(V.c), 4, true)); g.setAttribute('col', BA(new Uint8Array(V.col), 4, true));
  g.setAttribute('par', BA(new Uint8Array(V.par), 4, true)); g.setAttribute('skinIndex', BA(new Uint8Array(V.si), 4)); g.setAttribute('skinWeight', BA(new Uint8Array(V.sw), 4, true)); g.setAttribute('st', BA(new Float32Array(V.st), 2)); g.setIndex(BA(new Uint32Array(V.ix), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9); return g;
}

export function eyeGeometry(cat, sh) {
  const s = new THREE.SphereGeometry(1, 48, 32), n = s.attributes.position.count, P = [], N = [], L = [], SI = [], SW = [], SD = [], ix = [], er = sh.er;
  for (const e of [0, 1]) {
    const k = e ? -1 : 1, f = eyeFrame(k, cat.body), c = sh.eyes[e], o = P.length / 3, p = s.attributes.position;
    for (let i = 0; i < n; i++) { const l = [p.getX(i), p.getY(i), p.getZ(i)], m = f(l), b = 1 + .02 * smooth(.62, 1, l[2]); P.push(c[0] + m[0] * er * b, c[1] + m[1] * er * b, c[2] + m[2] * er * b); N.push(...m); L.push(...l); SI.push(BI[e ? 'eyeR' : 'eyeL'], 0, 0, 0); SW.push(1, 0, 0, 0); SD.push(k); }
    for (let i = 0; i < s.index.count; i++) ix.push(o + s.index.getX(i));
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('loc', new THREE.Float32BufferAttribute(L, 3)); g.setAttribute('sideR', new THREE.Float32BufferAttribute(SD, 1));
  g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(SI, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4)); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9); return g;
}

// 鼻・肉球・爪・歯・舌
export function partGeometry(cat, sh) {
  const V = { p: [], n: [], c: [], m: [], si: [], sw: [], ix: [] }, { rig, sdf, jr, mz, my } = sh, { J, S, hk, hp } = rig, R = rng(cat.seed + 9);
  const grid = (fn, nu, nv, col, mat, bone) => { const o = V.p.length / 3, pts = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const q = fn(i / nu, j / nv); pts.push(q); V.p.push(q[0], q[1], q[2]); const c = typeof col === 'function' ? col(i / nu, j / nv, q) : col; V.c.push(...c.map(v => Math.sqrt(clamp(v)) * 255), 255); V.m.push(...mat);
      const b = typeof bone === 'function' ? bone(i / nu, j / nv) : [[bone, 1]]; V.si.push(b[0][0], b[1]?.[0] ?? 0, 0, 0); V.sw.push(b[0][1], b[1]?.[1] ?? 0, 0, 0); }
    const at = (i, j) => pts[clamp(j, 0, nv) * (nu + 1) + clamp(i, 0, nu)];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = at(i - 1, j), b = at(i + 1, j), c = at(i, j - 1), d = at(i, j + 1), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - c[0], d[1] - c[1], d[2] - c[2]]; const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1; V.n.push(n[0] / l, n[1] / l, n[2] / l); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = o + j * (nu + 1) + i, c = a + nu + 1; V.ix.push(a, a + 1, c, a + 1, c + 1, c); } };
  const ball = (c, r, col, mat, bone, seg = 20, tw = 0) => grid((u, v) => { const a = u * TAU, b = v * Math.PI, x = Math.sin(b) * Math.cos(a) * r[0], y = Math.cos(b) * r[1], z = -Math.sin(b) * Math.sin(a) * r[2]; return [c[0] + x * Math.cos(tw) + z * Math.sin(tw), c[1] + y, c[2] - x * Math.sin(tw) + z * Math.cos(tw)]; }, seg, seg * .7 | 0, col, mat, bone);
  const nose = srgb(cat.nose), pad = srgb(cat.pad), fl = cat.body.flat;
  // 鼻：体表へ投影した三角形の革
  let zl = 1e9; const march = (x, y) => { let z = Math.min(J.head[2] + 110 * hk, zl + 9 * hk); for (let i = 0; i < 60; i++) { const d = sdf(x, y, z); if (d < 2e-5) break; z -= Math.max(d * .8, 2e-5); } zl = z; return z; };
  const ny = 1.0 + my + fl * 1.6, nw = (6.2 + fl * .8) * cat.body.noseW;
  grid((u, v) => {
    const a = u * TAU, r = v, ca = Math.cos(a), sa = Math.sin(a); // 逆三角形の輪郭
    const w = sa > 0 ? 1 : lerp(1, .30, Math.pow(-sa, .8)), x = ca * r * nw * w * (1 - .08 * sa), y = ny + sa * r * (sa > 0 ? 3.3 : 5.0);
    let z = (march(x * hk, J.head[1] + y * hk) - J.head[2]) / hk + 1.5 * Math.pow(1 - Math.pow(r, 4), .6) - .5;
    const nx = Math.abs(x) - 3.3, nyy = y - ny + .9 + (Math.abs(x) - 3.3) * -.35, h = Math.exp(-((nx / 1.45) ** 2) - (nyy / .95) ** 2); z -= h * 2.6; z -= .7 * Math.exp(-((x / .4) ** 2)) * smooth(ny + 1, ny - 2, y);
    return hp(x, y, z);
  }, 52, 20, (u, v, q) => { const x = q[0] / hk, y = (q[1] - J.head[1]) / hk, h = Math.exp(-(((Math.abs(x) - 3.3) / 1.5) ** 2) - ((y - ny + .9 - (Math.abs(x) - 3.3) * .35) / 1.0) ** 2); return nose.map(c => c * (1 - .93 * h) * (.9 + .1 * v)); }, [.42, .55], BI.head);
  for (const f of ['FL', 'FR', 'BL', 'BR']) {
    const k = f[1] === 'L' ? 1 : -1, q = J['ball' + f], pw = S * (f[0] === 'F' ? 1 : .9), jit = () => .92 + R() * .16, bone = BI['paw' + f];
    // 掌球（三つ葉形）と指球
    grid((u, v) => { const a = u * TAU, r = Math.sin(v * Math.PI * .5), sa = Math.sin(a), ca = Math.cos(a), lobes = 1 + .10 * Math.cos(a * 3 + Math.PI / 2) - .16 * Math.exp(-(((Math.abs(a - Math.PI * 1.5) - .42) / .22) ** 2)) * 0;
      const back = sa < 0 ? 1 + .16 * Math.cos(ca * Math.PI * 1.9) : 1 - .28 * ca * ca; const x = ca * r * 8.2e-3 * pw * lobes * (1 - .12 * sa), z = sa * r * 6.0e-3 * pw * back;
      return [q[0] + x, .0062 * S - Math.cos(v * Math.PI * .5) * .0056 * S, q[2] - .0035 * S + z]; }, 40, 12, () => pad.map(c => c * jit()), [.62, 1], [[bone, 1]].map(b => b)[0][0]);
    for (let i = 0; i < 4; i++) { const t = J['toe' + f + i], c = J['claw' + f + i];
      ball([c[0], .0044 * S, c[2] - .0088 * pw], [.0033 * pw, .0040 * S, .0044 * pw], () => pad.map(c => c * jit()), [.6, 1], BI['toe' + f + i], 18, (i - 1.5) * .12);
      // 爪：鎌形に湾曲
      const L = .0098 * pw, base = [c[0], c[1] + .0012 * S, c[2] - .0035 * pw], sp = (i - 1.5) * k * 0 + (i - 1.5) * .10;
      grid((u, v) => { const a = u * TAU, th = v * 1.25, rr = L / 1.25, cy = (Math.cos(th) - 1) * rr, cz = Math.sin(th) * rr, rd = .00145 * pw * Math.pow(1 - v, .75) + .00003; const nx = Math.cos(a) * rd * .62, nn = Math.sin(a) * rd * 1.15;
        const y = cy + nn * Math.cos(th), z = cz + nn * Math.sin(th); return [base[0] + nx + z * Math.sin(sp), base[1] + y, base[2] + z * Math.cos(sp)]; }, 12, 12, (u, v) => { const t = smooth(.15, .7, v); return [lerp(.62, .86, t), lerp(.40, .78, t), lerp(.34, .66, t)]; }, [.22, 0], BI['claw' + f + i]);
    }
    if (f[0] === 'F') ball([J['paw' + f][0], J['paw' + f][1] + .001 * S, J['paw' + f][2] - .0098 * S], [.0032 * S, .0034 * S, .0028 * S], () => pad.map(c => c * jit()), [.6, 1], BI['rad' + f], 14); // 手根球
  }
  // 歯
  const tooth = (p, L, r, up, bone, lean = 0) => grid((u, v) => { const a = u * TAU, rd = r * Math.pow(1 - v, .6) * hk; return [p[0] + Math.cos(a) * rd, p[1] + (up ? 1 : -1) * v * L * hk, p[2] + Math.sin(a) * rd + (-v * v * 1.6 + lean * v) * hk]; }, 10, 8, [.88, .84, .72], [.15, 0], bone);
  const jc = J.jaw;
  for (const k of [1, -1]) {
    tooth(hp(k * 5.0, -11 + my, mz + 13), 9.0, 1.5, false, BI.head); const q = jr(k * 4.6, -12.2 + my, mz + 11); tooth(hp(...q), 7.2, 1.45, true, BI.jaw, 1);
    for (let i = 0; i < 3; i++) { tooth(hp(k * (.8 + i * 1.4), -12.4 + my, mz + 16.6 - i * .5), 1.9, .75, false, BI.head); const w = jr(k * (.7 + i * 1.1), -12.4 + my, mz + 13.6 - i * .4); tooth(hp(...w), 1.7, .65, true, BI.jaw); }
    for (let i = 0; i < 3; i++) { tooth(hp(k * (7 + i * 1.4), -10.5 + my, mz + 3 - i * 6), 4.0 + (i === 1 ? 1 : 0), 1.8, false, BI.head); }
  }
  // 舌（糸状乳頭のざらつき）
  const T = [BI.tng1, BI.tng2, BI.tng3], bz = [36, 46, 55];
  grid((u, v) => { const a = u * TAU, z = lerp(26, mz + 9, v), w = 6.8 * Math.sqrt(Math.max(0, 1 - Math.pow(v, 6))) + .02, x = Math.cos(a) * w, y = -14.6 + my + Math.sin(a) * 1.7 * Math.sqrt(Math.max(.01, 1 - Math.pow(v, 6))) - 1.0 * Math.exp(-((x / 1.6) ** 2)) * Math.max(0, Math.sin(a)); return hp(...jr(x, y, z)); }, 32, 26,
    [.60, .19, .19], [.30, .9], (u, v) => { const z = lerp(26, mz + 9, v), t = clamp((z - bz[0]) / (bz[1] - bz[0])), s = clamp((z - bz[1]) / (bz[2] - bz[1])); return s > 0 ? [[T[1], 1 - s], [T[2], s]] : [[T[0], 1 - t], [T[1], t]]; });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(V.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(V.n, 3)); g.setAttribute('col', new THREE.Uint8BufferAttribute(V.c, 4, true)); g.setAttribute('mat', new THREE.Float32BufferAttribute(V.m, 2));
  g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(V.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(V.sw, 4)); g.setIndex(V.ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9); return g;
}

// ===== 1匹ぶんの表示オブジェクト =====
export class CatView {
  constructor(cat, scene) {
    this.cat = cat; this.scene = scene; this.shape = makeShape(cat.body); this.rig = this.shape.rig; this.mats = makeMaterials(cat);
    this.mats.own.uEyeC.value.set(...this.shape.eyes[0]); this.mats.own.uEyeAx.value.set(...eyeFrame(1, cat.body)([1, 0, 0]));
    this.bones = BONES.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; b.matrixWorldAutoUpdate = false; return b; });
    this.skel = new THREE.Skeleton(this.bones, this.rig.pos.map(p => new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2])));
    this.group = new THREE.Group(); scene.add(this.group); this.lods = []; this.cur = -1;
    this.eye = this.part = null; this.far = false;
    this.reset();
  }
  reset() { this.rig.pos.forEach((p, i) => this.bones[i].matrixWorld.makeTranslation(p[0], p[1], p[2])); }
  mesh(g, m, cast = false) {
    const s = new THREE.SkinnedMesh(g, m); s.bindMode = 'detached'; s.bind(this.skel, new THREE.Matrix4()); s.frustumCulled = false; s.castShadow = cast; s.receiveShadow = false; this.group.add(s); return s;
  }
  // 目は最初に、鼻・肉球・爪・歯は近くで見る時に作る
  ensure(part) { if (!this.eye) { this.eye = this.mesh(eyeGeometry(this.cat, this.shape), this.mats.eye); this.eye.visible = this.best(0) >= 0; } if (part && !this.part) { this.part = this.mesh(partGeometry(this.cat, this.shape), this.mats.part); this.part.visible = this.eye.visible && !this.far; return true; } return false; }
  setLod(l, data) { this.ensure(false); if (!this.under) this.under = underside(data, this.rig);
    if (this.lods[l]) this.dropLod(l);
    const g = furGeometry(data), n = [QUALITY.shells, Math.round(QUALITY.shells * .55), 5][l], o = { g, base: this.mesh(g, this.mats.base, true) };
    o.base.customDepthMaterial = depthMat; o.shell = this.mesh(shellGeometry(g, n), this.mats.shell); o.shell.renderOrder = 1;
    if (l < 2) { o.hair = this.mesh(hairGeometry(data, this.cat, this.shape, l ? QUALITY.strands >> 2 : QUALITY.strands), this.mats.hair); o.hair.renderOrder = 2; }
    this.lods[l] = o; this.tris = data.tris; this.show(this.cur < 0 ? l : this.cur);
  }
  dropLod(l) { const o = this.lods[l]; if (!o) return; for (const k of ['base', 'shell', 'hair']) if (o[k]) { this.group.remove(o[k]); o[k].geometry.dispose(); } this.lods[l] = null; if (this.cur === l) this.cur = -1; }
  best(l) { for (let i = l; i < 3; i++) if (this.lods[i]) return i; for (let i = l; i >= 0; i--) if (this.lods[i]) return i; return -1; }
  show(l) { const b = this.best(l); this.cur = l; this.lods.forEach((o, i) => { if (o) for (const k of ['base', 'shell', 'hair']) if (o[k]) o[k].visible = i === b && !(this.far && k !== 'base'); }); if (this.eye) this.eye.visible = b >= 0; if (this.part) this.part.visible = b >= 0 && !this.far; }
  setShells(f) { this.lods.forEach((o, l) => { if (!o) return; const n = Math.max(4, Math.round([QUALITY.shells, QUALITY.shells * .55, 5][l] * f)); o.shell.geometry.instanceCount = n; const a = o.shell.geometry.attributes.sh; for (let i = 0; i < a.count; i++) a.array[i] = Math.pow(Math.min(1, (i + 1) / n), .92); a.needsUpdate = true; }); }
}
// 体のすぐ下にできる、やわらかい接地影
let blobTex; const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
export function groundShade(v, a, dt) {
  if (!v.blob) { if (!blobTex) { const N = 64, d = new Uint8Array(N * N * 4); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const r = Math.hypot((i + .5) / N * 2 - 1, (j + .5) / N * 2 - 1); d[(j * N + i) * 4 + 3] = 255 * Math.pow(smooth(1, .15, r), 1.35); } blobTex = new THREE.DataTexture(d, N, N); blobTex.magFilter = blobTex.minFilter = THREE.LinearFilter; blobTex.needsUpdate = true; }
    v.blob = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ map: blobTex, color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, fog: false, toneMapped: false })); v.blob.renderOrder = -1; v.scene.add(v.blob); }
  const b = v.blob, on = v.group.visible && !v.far && a.d < 28 && !a.air && a.solved && !!v.eye; b.visible = on; if (!on) return; const s = a.s, p = s.p, c = p[BI.chest], h = p[BI.pelvis], y = Math.min(c.y, h.y) / a.S, near = smooth(.20, .07, y), mz = (c.z + h.z) / 2, mx = (c.x + h.x) / 2, L = Math.abs(c.z - h.z) + .17 * a.S, W = s.halfW * 2 * (1.5 + .3 * near) + Math.abs(c.x - h.x); let w = W, l = L; const q = a.plat; if (q) { const X = Math.min(q.x1 - q.x0, 9), Z = Math.min(q.z1 - q.z0, 9), k = Math.abs(Math.sin(a.yaw)); w = Math.min(w, lerp(X, Z, k)); l = Math.min(l, lerp(Z, X, k)); }
  const cs = Math.cos(a.yaw), sn = Math.sin(a.yaw); b.position.set(a.pos.x + mx * cs + mz * sn, a.pos.y + .006, a.pos.z - mx * sn + mz * cs); b.quaternion.setFromAxisAngle(b.up, a.yaw).multiply(s.slope); b.scale.set(w, 1, l); b.material.opacity = (.26 + .52 * near) * smooth(28, 18, a.d) * Math.max(0, 1 - (a.hop || 0) * 6);
}
// 体の下側の皮膚の点を数十個ひろい、寝そべった時に床へぴったり着ける基準にする
function underside(d, rig) {
  const out = [[], []], set = [[BI.chest], [BI.pelvis, BI.sp1]], n = d.pos.length / 3, bin = [new Map(), new Map()];
  for (let i = 0; i < n; i++) { let m = 0, b = 0; for (let j = 0; j < 4; j++) if (d.sw[i * 4 + j] > m) { m = d.sw[i * 4 + j]; b = d.si[i * 4 + j]; } const s = set[0].includes(b) ? 0 : set[1].includes(b) ? 1 : -1; if (s < 0 || (s === 0 && d.pos[i * 3 + 2] > rig.pos[BI.chest][2] + .022 * rig.S)) continue; /* 胸の飾り毛は数えない */ const z = Math.floor(d.pos[i * 3 + 2] / (.022 * rig.S)), l = bin[s].get(z) || bin[s].set(z, []).get(z); l.push(i); }
  for (const s of [0, 1]) for (const l of bin[s].values()) { l.sort((a, b) => d.pos[a * 3 + 1] - d.pos[b * 3 + 1]); for (const i of [l[0], l[Math.min(l.length - 1, 5)]]) { const w = []; let t = 0; for (let j = 0; j < 4; j++) t += d.sw[i * 4 + j]; for (let j = 0; j < 4; j++) if (d.sw[i * 4 + j]) { const b = d.si[i * 4 + j], p = rig.pos[b]; w.push([b, d.sw[i * 4 + j] / t, d.pos[i * 3] - p[0], d.pos[i * 3 + 1] - p[1], d.pos[i * 3 + 2] - p[2]]); } out[s].push(w); } }
  return out;
}
const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
