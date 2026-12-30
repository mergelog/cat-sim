// 空と太陽・月。時刻から光の色と露出を決める
import * as THREE from 'three';
import { U, GLSL_ENV } from './env.js';
import { clamp, lerp, smooth, mix3 } from './util.js';
export const RISE = 5.6, SET = 18.4;
const KEYS = [ // 太陽高度(sin), 太陽光, 空, 地面反射, 霧, 霧の太陽側, 露出
  [-1, [.0, .0, .0], [.010, .016, .036], [.004, .005, .008], [.007, .011, .022], [0, 0, 0], 7.5],
  [-.20, [.0, .0, .0], [.022, .032, .070], [.008, .008, .012], [.020, .026, .048], [.01, .005, .004], 5.6],
  [-.06, [.05, .02, .01], [.12, .13, .24], [.03, .025, .03], [.17, .13, .17], [.35, .13, .06], 2.9],
  [.04, [1.7, .72, .28], [.26, .27, .40], [.09, .07, .055], [.42, .32, .30], [.85, .36, .12], 1.75],
  [.20, [3.4, 2.3, 1.35], [.40, .52, .78], [.17, .14, .095], [.50, .53, .58], [.70, .42, .18], 1.0],
  [.55, [4.3, 3.85, 3.1], [.44, .62, .96], [.23, .20, .14], [.48, .62, .80], [.30, .25, .16], .86],
  [1, [4.7, 4.4, 3.8], [.46, .66, 1.02], [.25, .22, .16], [.47, .63, .84], [.22, .20, .14], .80]];
export class Sky {
  constructor(scene, small) {
    this.scene = scene;
    this.sun = [6, 34, 210].map((s, i) => {
      const l = new THREE.DirectionalLight(0xffffff, i ? 0 : 1), z = (small ? [1024, 1024, 1024] : [2048, 2048, 2048])[i], c = l.shadow.camera; l.castShadow = true; l.shadow.mapSize.set(z, z); c.left = c.bottom = -s; c.right = c.top = s; c.near = 1; c.far = [44, 160, 620][i]; l.D = [30, 80, 310][i]; l.S = s;
      l.shadow.bias = [-.00014, -.0005, -.0012][i]; l.shadow.normalBias = [.010, .05, .25][i]; l.shadow.radius = [2.2, 1.6, 1.2][i]; l.shadow.autoUpdate = false; scene.add(l, l.target); return l; });
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, Math.PI); scene.add(this.hemi); this.sun[0].intensity = Math.PI;
    this.mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...U, uMoon: { value: new THREE.Vector3() }, uSunD: { value: new THREE.Vector3() }, uEl: { value: 0 } },
      vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*1000.,1.);gl_Position.z=gl_Position.w*.99999;}',
      fragmentShader: `varying vec3 vD;uniform vec3 uMoon,uSunD;uniform float uEl;${GLSL_ENV}
float fb(vec2 p){float a=.5,r=0.;for(int i=0;i<6;i++){r+=a*vn(p);p=p*2.03+7.1;a*=.5;}return r;}
void main(){vec3 d=normalize(vD);float y=max(d.y,0.);float s=max(dot(d,uSunD),0.);
 vec3 zen=uSky*vec3(.50,.66,1.02),hor=uFogCol*1.18;vec3 c=mix(hor,zen,1.-exp(-y*4.2));c+=uFogSun*(pow(s,5.)*.35+pow(s,40.)*.5)*(1.-y*.6);
 float night=smoothstep(.02,-.22,uEl);
 if(night>0.){vec2 g=vec2(atan(d.z,d.x)*60.,asin(clamp(d.y,-1.,1.))*110.);vec2 i=floor(g);float r=h21(i);vec2 o=vec2(h21(i+3.),h21(i+9.))*.6+.2;float st=smoothstep(.13,.0,length(fract(g)-o))*step(.90,r)*(.35+.65*h21(i+5.))*(.75+.25*sin(uTime*3.+r*90.));c+=st*night*smoothstep(0.,.25,d.y)*vec3(.30,.33,.40);
  float mw=fb(vec2(dot(d,vec3(.6,.3,-.74))*3.,atan(d.x,d.y)*3.))*exp(-pow(dot(d,normalize(vec3(.6,.3,-.74)))*3.4,2.));c+=mw*night*vec3(.016,.018,.028);}
 c+=uSunCol*smoothstep(.99990,.99996,dot(d,uSunD))*18.*step(-.02,d.y);
 float md=dot(d,uMoon);vec3 mu=normalize(cross(uMoon,vec3(0,1,0))),mv=cross(mu,uMoon);vec2 mp=vec2(dot(d,mu),dot(d,mv))*75.;float mr=length(mp);
 float disc=smoothstep(1.,.94,mr)*step(0.,md);c+=disc*vec3(.62,.60,.54)*(.55+.45*fb(mp*2.+4.))*(.25+.75*night);c+=pow(max(md,0.),300.)*.02*night*vec3(.7,.8,1.);
 // 雲
 if(d.y>.015){vec2 p=d.xz/(d.y+.10)*1.15+uTime*vec2(.0022,.0008);float n=fb(p),m=fb(p*2.7+n);float cv=mix(.62,.40,uCloud);float a=smoothstep(cv,cv+.26,n*.72+m*.28);float n2=fb(p+uSunD.xz*.10/(abs(uSunD.y)+.35));float lit=clamp(.55+(n-n2)*2.6,0.,1.);
  vec3 cc=mix(uSky*.62+uFogCol*.35,uSunCol*.30+uFogCol*.62+uFogSun*.5*pow(s,3.),lit);cc+=uSunCol*pow(s,24.)*.5*(1.-a);c=mix(c,cc,a*smoothstep(.015,.16,d.y)*.92);}
 gl_FragColor=vec4(c,1.);}` });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), this.mat); this.dome.frustumCulled = false; this.dome.renderOrder = -10; scene.add(this.dome); this.frame = 0;
  }
  setTime(h) {
    this.h = h; const day = (h - RISE) / (SET - RISE), a = day * Math.PI, el = Math.sin(a) * .88, night = h < RISE ? (h + 24 - SET) / (24 - SET + RISE) : (h - SET) / (24 - SET + RISE);
    const e = day >= 0 && day <= 1 ? el : -Math.sin(clamp(night) * Math.PI) * .75;
    const sd = this.mat.uniforms.uSunD.value.set(Math.cos(a) * .92, e, .42 - .15 * Math.abs(e)).normalize(); this.mat.uniforms.uEl.value = this.el = sd.y;
    const na = clamp(night) * Math.PI, moon = this.mat.uniforms.uMoon.value.set(Math.cos(na) * .8, day >= 0 && day <= 1 ? -.5 : .10 + Math.sin(na) * .75, .45).normalize();
    let i = 0; while (i < KEYS.length - 2 && sd.y > KEYS[i + 1][0]) i++; const A = KEYS[i], B = KEYS[i + 1], t = clamp((sd.y - A[0]) / (B[0] - A[0])), m = k => mix3(A[k], B[k], t);
    const mo = smooth(-.05, -.16, sd.y) * smooth(.08, .3, moon.y); const sc = m(1); U.uSunCol.value.setRGB(...(mo > 0 ? [.075 * mo, .095 * mo, .145 * mo] : sc)); U.uSunDir.value.copy(mo > 0 ? moon : sd); if (U.uSunDir.value.y < .045) { U.uSunDir.value.y = .045; U.uSunDir.value.normalize(); }
    U.uSky.value.setRGB(...m(2)); U.uGnd.value.setRGB(...m(3)); U.uFogCol.value.setRGB(...m(4)); U.uFogSun.value.setRGB(...m(5)); this.exposure = lerp(A[6], B[6], t); U.uNight.value = smooth(.08, -.10, sd.y);
    U.uFogD.value = lerp(.00115, .0030, Math.exp(-(((h - 6.2) / 1.5) ** 2))) ; U.uFogH.value = .012;
    this.sun[0].color.copy(U.uSunCol.value); this.hemi.color.copy(U.uSky.value); this.hemi.groundColor.copy(U.uGnd.value);
  }
  update(focus, cam, force) {
    this.dome.position.set(0, 0, 0); this.frame++;
    this.sun.forEach((l, i) => { const due = force || i === 0 || (i === 1 ? this.frame % 3 === 0 : this.frame % 24 === 0); if (!due) return; l.shadow.needsUpdate = true;
      const c = i ? cam.position.clone().lerp(focus, i === 1 ? .7 : .2) : focus.clone(), q = l.S * 2 / l.shadow.mapSize.x * 4; if (i) c.set(Math.round(c.x / q) * q, Math.round(c.y / q) * q, Math.round(c.z / q) * q); l.target.position.copy(c); l.position.copy(c).addScaledVector(U.uSunDir.value, l.D); l.target.updateMatrixWorld(); l.updateMatrixWorld(); });
    if (this.sun[0].shadow.map) { U.uSM0.value = this.sun[0].shadow.map.texture; U.uSMat0.value = this.sun[0].shadow.matrix; }
  }
}
