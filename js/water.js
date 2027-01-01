// 海と川
import * as THREE from 'three';
import { U, GLSL_ENV } from './env.js';
import { TU, GLSL_H, riverX, riverW, riverY } from './terrain.js';
let POOL = null; // 池の水面（川と同じ描き方で、底の魚が見えるよう浅く澄ませる）
export const pondWater = (...a) => { if (!POOL) buildWater(null); return POOL(...a); };
export function buildWater(scene) {
  const FR = /* glsl */`varying vec3 vW,vN;varying vec2 vF;varying float vD;${GLSL_ENV}
vec2 gr(vec2 p){float e=.35;float a=vn(p);return vec2(vn(p+vec2(e,0.))-a,vn(p+vec2(0.,e))-a)/e;}
void main(){float dist=length(cameraPosition-vW);float fd=1./(1.+dist*.018);vec2 p=vW.xz;vec2 g;
#ifdef RIVER
 vec2 fl=vF*uTime;vec2 q=p-fl*1.1,q2=p*1.7-fl*1.6;g=gr(q*vec2(1.6))*.45+gr(q2*2.6)*.35+gr((p-fl*.7)*7.)*.20;g*=fd;
#else
 g=gr(p*.55+uTime*vec2(.35,-.55))*.30+gr(p*1.7+uTime*vec2(-.5,-.7))*.26+gr(p*5.2+uTime*vec2(.9,-1.1))*.18;g*=fd;
#endif
 vec3 n=normalize(vN+vec3(-g.x,0.,-g.y));vec3 v=normalize(cameraPosition-vW);float nv=max(dot(n,v),0.02);float fr=.02+.98*pow(1.-nv,5.);
 vec3 r=reflect(-v,n);r.y=abs(r.y);vec3 sky=mix(uFogCol*1.1,uSky*vec3(.55,.70,1.05),1.-exp(-r.y*4.));sky+=uFogSun*pow(max(dot(r,uSunDir),0.),6.)*.5;
 float sh=cloudShade(vW);float sp=pow(max(dot(r,uSunDir),0.),mix(900.,160.,1.-fd));vec3 L=uSunCol*sh*max(uSunDir.y,.1)+uSky;
 float d=max(vD,0.);
#ifdef RIVER
 vec3 deep=vec3(.020,.050,.040)*L;float al=1.-exp(-d*2.0);
#ifdef POND
 deep=vec3(.022,.070,.055)*L;al=.22+.50*(1.-exp(-d*2.6));
#endif
 float fo=smoothstep(.62,.85,vn(q*2.2)*.6+vn(q2*5.)*.5)*smoothstep(1.1,2.6,length(vF))*.7;fo+=smoothstep(.10,.0,d)*.35*vn(q*6.);
#else
 vec3 deep=mix(vec3(.045,.16,.15),vec3(.008,.040,.065),smoothstep(.2,5.,d))*L;float al=1.-exp(-d*1.25);
 float ph=uTime*.42-d*1.15+vn(p*.07)*3.;float w=fract(ph/6.2832*1.0);float band=smoothstep(.0,.12,w)*smoothstep(.62,.12,w);
 float lace=vn(p*3.+uTime*.2)*.55+vn(p*8.-uTime*.3)*.45;float fo=band*smoothstep(1.7,.15,d)*smoothstep(.34,.62,lace+band*.18);fo+=smoothstep(.12,.0,d)*.55*step(.35,lace);fo+=smoothstep(.74,.86,vn(p*.33+uTime*vec2(.1,-.22))*.6+lace*.42)*.35*smoothstep(1.5,4.,d);
#endif
 fo=clamp(fo,0.,1.);vec3 c=mix(deep,sky,fr)+uSunCol*sh*sp*1.6;al=max(al,fr);c=mix(c,vec3(.80)*L,fo*.85);al=max(al,fo);al*=smoothstep(.0,.03,d);
 gl_FragColor=vec4(applyFog(c,vW,cameraPosition),al);}`;
  POOL = (x, y, z, a, b) => { const P = [x, y, z], F = [.07, .04], I = [], n = 56, m = 6; for (let j = 1; j <= m; j++) for (let i = 0; i < n; i++) { const t = i / n * 6.28319, k = j / m; P.push(x + Math.sin(t) * a * k, y, z + Math.cos(t) * b * k); F.push(.07, .04); const q = 1 + (j - 1) * n + i, r = 1 + (j - 1) * n + (i + 1) % n; if (j === 1) I.push(0, q, r); else I.push(q - n, q, r, q - n, r, r - n); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('flow', new THREE.Float32BufferAttribute(F, 2)); g.setIndex(I); const w = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, defines: { RIVER: 1, POND: 1 }, fragmentShader: FR, vertexShader: `attribute vec2 flow;varying vec3 vW,vN;varying vec2 vF;varying float vD;${GLSL_ENV}${GLSL_H}void main(){vec3 w=position;vD=w.y-hAt(w.xz);vF=flow;vN=vec3(0,1,0);vW=w;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}` }); w.uniforms = { ...U, ...TU }; const s = new THREE.Mesh(g, w); s.renderOrder = 3; return s; };
  if (!scene) return;
  // 海：手前ほど細かい格子
  const P = [], I = [], nx = 160, nz = 130; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const u = i / nx * 2 - 1, v = j / nz; P.push(Math.sign(u) * (Math.abs(u) * 430 + Math.pow(Math.abs(u), 6) * 1600), 0, 160 + v * 160 + Math.pow(v, 7) * 2100); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  const sea = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fragmentShader: FR, vertexShader: `varying vec3 vW,vN;varying vec2 vF;varying float vD;${GLSL_ENV}${GLSL_H}void main(){vec3 w=position;float h=abs(w.x)<449.&&w.z<449.?hAt(w.xz):-9.;float dp=-h;float k=smoothstep(.1,4.,dp);
 float y=0.;vec2 s=vec2(0.);vec4 A[4];A[0]=vec4(.10,-1.,.28,.9);A[1]=vec4(-.35,-.9,.47,1.25);A[2]=vec4(.5,-.8,.85,1.7);A[3]=vec4(-.8,-.5,1.5,2.4);float am[4];am[0]=.22;am[1]=.12;am[2]=.06;am[3]=.03;
 for(int i=0;i<4;i++){vec2 d=normalize(A[i].xy);float ph=dot(d,w.xz)*A[i].z+uTime*A[i].w;y+=am[i]*sin(ph);s+=d*A[i].z*am[i]*cos(ph);}
 w.y=y*k*.8+.045*sin(uTime*.42*1.+vn(w.xz*.07)*3.)*(1.-k);vN=normalize(vec3(-s.x*k*.8,1.,-s.y*k*.8));vW=w;vF=vec2(0.);vD=w.y-h;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}` });
  sea.uniforms = { ...U, ...TU }; const sm = new THREE.Mesh(g, sea); sm.frustumCulled = false; sm.renderOrder = 3; scene.add(sm);
  // 川：中心線に沿った帯
  const R = [], F = [], Ix = [], N = 420, M = 12, z0 = -448, z1 = 214; for (let j = 0; j <= N; j++) { const z = z0 + (z1 - z0) * j / N, dx = riverX(z + .5) - riverX(z - .5), sl = Math.max(0, riverY(z - 2) - riverY(z + 2)) / 4, w = riverW(z) + 4.5, l = Math.hypot(dx, 1); for (let i = 0; i <= M; i++) { const u = i / M * 2 - 1; R.push(riverX(z) + u * w, riverY(z), z); const v = (.55 + Math.min(2.6, sl * 9)) * (1 - .5 * u * u); F.push(dx / l * v, v / l); } }
  for (let j = 0; j < N; j++) for (let i = 0; i < M; i++) { const a = j * (M + 1) + i, b = a + M + 1; Ix.push(a, b, a + 1, a + 1, b, b + 1); }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(R, 3)); rg.setAttribute('flow', new THREE.Float32BufferAttribute(F, 2)); rg.setIndex(Ix);
  const rm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, defines: { RIVER: 1 }, fragmentShader: FR, vertexShader: `attribute vec2 flow;varying vec3 vW,vN;varying vec2 vF;varying float vD;${GLSL_ENV}${GLSL_H}void main(){vec3 w=position;vD=w.y-hAt(w.xz);vF=flow;vN=vec3(0,1,0);vW=w;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}` });
  rm.uniforms = { ...U, ...TU }; const r = new THREE.Mesh(rg, rm); r.frustumCulled = false; r.renderOrder = 3; scene.add(r);
}
