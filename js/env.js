// このファイルの LIGHTS 定数は three.js のシェーダチャンク lights_fragment_begin を
// 改変したものです。three.js は MIT License / Copyright (c) 2010-2025 three.js authors.
// 全文は同梱の LICENSE-three.js を参照。
// 光・霧・影など、全マテリアルで共有する環境
import * as THREE from 'three';

export const U = {
  uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(.4, .6, .3).normalize() }, uSunCol: { value: new THREE.Color(3, 2.8, 2.4) },
  uSky: { value: new THREE.Color(.35, .5, .8) }, uGnd: { value: new THREE.Color(.2, .17, .12) },
  uFogCol: { value: new THREE.Color(.6, .7, .8) }, uFogSun: { value: new THREE.Color(1, .8, .5) }, uFogD: { value: .0012 }, uFogH: { value: .02 },
  uWind: { value: new THREE.Vector3(1, 0, .4) }, uNight: { value: 0 }, uWet: { value: 0 }, uCloud: { value: .4 },
  uSM0: { value: null }, uSMat0: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2(1280, 720) }, uFocus: { value: new THREE.Vector3() },
  uLamp: { value: new THREE.Vector4(0, -99, 0, 0) }, uLampCol: { value: new THREE.Color(1, .72, .42) },
  uMote: { value: new THREE.Vector4(0, -99, 0, 0) }, // ときどき現れる光の粒（位置と明るさ）
  uPx: { value: .001 }, // 距離1mあたりの1ピクセルの大きさ
};

export const GLSL_ENV = /* glsl */`
uniform float uTime,uFogD,uFogH,uNight,uCloud,uPx; uniform vec3 uSunDir,uSunCol,uSky,uGnd,uFogCol,uFogSun,uWind; uniform vec3 uFocus,uLampCol;uniform vec4 uLamp,uMote;
vec3 moteLit(vec3 w,vec3 n){if(uMote.w<.001)return vec3(0.);vec3 d=uMote.xyz-w;float q=dot(d,d)+1e-5;return vec3(1.,.78,.42)*uMote.w*clamp(dot(n,d)/sqrt(q)*.7+.3,0.,1.)/(1.+q*110.);}
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float cloudShade(vec3 w){vec2 p=(w.xz+uSunDir.xz/max(uSunDir.y,.15)*(140.-w.y))*.006+uTime*vec2(.006,.002);float c=vn(p)*.6+vn(p*2.7)*.3+vn(p*6.)*.1;return mix(1.,.28,uCloud*smoothstep(.45,.75,c));}
vec3 applyFog(vec3 col,vec3 w,vec3 cam){
  vec3 d=w-cam;float L=length(d);vec3 v=d/max(L,1e-4);
  float dy=v.y*L;float hf=abs(dy)>.05?(1.-exp(-uFogH*dy))/(uFogH*dy):1.;
  float f=1.-exp(-L*uFogD*exp(-uFogH*max(cam.y,0.))*hf);
  float s=pow(max(dot(v,uSunDir),0.),8.);
  return mix(col,uFogCol+uFogSun*s,clamp(f,0.,1.));
}`;

// three.js 標準マテリアルに、共有の霧・雲影・3段カスケード影を組み込む
const LIGHTS = /* glsl */`
vec3 geometryPosition=-vViewPosition;vec3 geometryNormal=normal;vec3 geometryViewDir=(isOrthographic)?vec3(0,0,1):normalize(vViewPosition);vec3 geometryClearcoatNormal=vec3(0.);
#ifdef USE_CLEARCOAT
 geometryClearcoatNormal=clearcoatNormal;
#endif
IncidentLight directLight;
{ DirectionalLight dl=directionalLights[0];getDirectionalLightInfo(dl,directLight);
  float sh=1.;
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 2
   vec3 c0=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w,c1=vDirectionalShadowCoord[1].xyz/vDirectionalShadowCoord[1].w;
   vec2 a0=abs(c0.xy-.5),a1=abs(c1.xy-.5);DirectionalLightShadow s;
   if(receiveShadow){
    if(max(a0.x,a0.y)<.48){s=directionalLightShadows[0];sh=getShadow(directionalShadowMap[0],s.shadowMapSize,1.,s.shadowBias,s.shadowRadius,vDirectionalShadowCoord[0]);}
    if(max(a0.x,a0.y)>.42){float t=clamp((max(a0.x,a0.y)-.42)/.06,0.,1.),q;
      if(max(a1.x,a1.y)<.48){s=directionalLightShadows[1];q=getShadow(directionalShadowMap[1],s.shadowMapSize,1.,s.shadowBias,s.shadowRadius,vDirectionalShadowCoord[1]);}
      else{s=directionalLightShadows[2];q=getShadow(directionalShadowMap[2],s.shadowMapSize,1.,s.shadowBias,s.shadowRadius,vDirectionalShadowCoord[2]);}
      sh=mix(sh,q,t);}
   }
  #endif
  sh*=cloudShade(vWPos);
  #ifdef TRANSLUCENT
   float bk=max(dot(-geometryNormal,dl.direction),0.);reflectedLight.directDiffuse+=directLight.color*sh*diffuseColor.rgb*vec3(1.,1.1,.55)*bk*TRANSLUCENT;
  #endif
  directLight.color*=sh;RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
}
#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )
 PointLight pointLight;
 #pragma unroll_loop_start
 for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) { pointLight = pointLights[ i ]; getPointLightInfo( pointLight, geometryPosition, directLight ); RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight ); }
 #pragma unroll_loop_end
#endif
vec3 iblIrradiance=vec3(0.);vec3 irradiance=getAmbientLightIrradiance(ambientLightColor);
#if NUM_HEMI_LIGHTS > 0
 #pragma unroll_loop_start
 for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) { irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal ); }
 #pragma unroll_loop_end
#endif
#if defined( RE_IndirectSpecular )
 vec3 radiance=vec3(0.);vec3 clearcoatRadiance=vec3(0.);
#endif
`;
export function patch(m, { vert = '', vertHead = '', frag = '', fragHead = '', normal = '', rough = '', end = '', trans = 0, uniforms = {}, key = '' } = {}) {
  if (trans) m.defines = { ...m.defines, TRANSLUCENT: trans.toFixed(2) };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;varying vec3 vWNor;\n' + GLSL_ENV + vertHead)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert)
      .replace('#include <project_vertex>', '#include <project_vertex>\n{vec4 wp=vec4(transformed,1.);vec3 wn=objectNormal;\n#ifdef USE_INSTANCING\nwp=instanceMatrix*wp;wn=mat3(instanceMatrix)*wn;\n#endif\nvWPos=(modelMatrix*wp).xyz;vWNor=normalize(mat3(modelMatrix)*wn);}');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;varying vec3 vWNor;\n' + GLSL_ENV + fragHead)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + frag)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + rough)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + normal)
      .replace('#include <lights_fragment_begin>', LIGHTS)
      .replace('#include <opaque_fragment>', end + '\noutgoingLight+=diffuseColor.rgb*moteLit(vWPos,normalize(vWNor));outgoingLight=applyFog(outgoingLight,vWPos,cameraPosition);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => key + (trans || '');
  return m;
}
export const stdMat = (p, o) => patch(new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0, ...p }), o);
