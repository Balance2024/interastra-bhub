import * as T from 'three'
import {surfaceGrain} from './finish.ts'

// AR-coated instrument glass. The reflected ceiling is evaluated in
// desk-local metres, including the narrow overhead lighting channels.
// It dims on the same circuit as the pilot's lamps.
export const readout={
  station:{value:new T.Vector4(0,.34,-13.03,1)},
  overhead:{value:1},
  coverGrain:{value:surfaceGrain()}
}
export const coatVertex=`
  varying vec3 coverNormal,coverEye;
  varying vec2 coverUv;
`
export const coatPoint=`
  coverNormal=mat3(modelMatrix)*normal;
  coverEye=cameraPosition-(modelMatrix*vec4(position,1.)).xyz;
  coverUv=uv;
`
export const coatShader=coatVertex+`
  uniform vec4 station;
  uniform float overhead;
  uniform sampler2D coverGrain;
  vec3 cover(vec3 lightOut){
    vec3 v=normalize(coverEye),n=normalize(coverNormal);
    vec3 dir=reflect(-v,n);
    vec3 origin=(cameraPosition-coverEye-station.xyz)/station.w;
    vec3 at=origin+dir*((1.21-origin.y)/max(.07,dir.y));
    float grazing=pow(1.-clamp(dot(n,v),0.,1.),3.);
    float y=abs(mod(at.z+2.1595,.961)-.4805);
    float x=abs(at.x);
    float frame=1.-smoothstep(.307,.383,y);
    float reflected=frame*(1.-smoothstep(.478,.572,abs(x-.71)));
    float room=smoothstep(.08,.317,dir.y)*(1.-smoothstep(1.68,2.24,abs(at.z+.33)));
    float warm=exp(-abs(x-1.556)*22.)*(1.-smoothstep(.215,.368,y));
    vec3 haze=vec3(.002,.003,.005)+vec3(.0027,.0022,.0018)*reflected+vec3(.043,.026,.014)*warm;
    vec3 grain=texture2D(coverGrain,coverUv*vec2(.44,.21)).rgb-.5;
    vec3 coating=haze*room*overhead*(.774+.54*coverUv.y+1.25*grazing);
    coating+=vec3(.02,.034,.051)*grazing;
    coating*=1.+.157*grain.r+.62*grain.b;
    // Seal a rounded rectangular display into its matching recess.
    vec2 q=abs(coverUv-.5)*vec2(2.153,1.)-vec2(1.015,.439);
    float dist=length(max(q,vec2(.0)))+min(max(q.x,q.y),.0)-.061;
    float pix=max(.0004,fwidth(dist));
    float black=1.-smoothstep(-.004-pix,-.003+pix,dist);
    float rim=1.-smoothstep(.0001,.0027+pix,abs(dist+.0042));
    return mix(vec3(.003,.004,.005),lightOut+coating,black)+rim*vec3(.014,.013,.011)*overhead;
  }
`
export function terminalCoating(m:T.Material){
  m.customProgramCacheKey=()=> 'computer-glass-1'
  m.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,readout)
    shader.vertexShader=coatVertex+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+coatPoint)
    shader.fragmentShader=coatShader+shader.fragmentShader.replace('#include <opaque_fragment>',
      'outgoingLight=cover(outgoingLight);\n#include <opaque_fragment>')
  }
}
