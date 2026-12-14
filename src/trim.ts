import * as T from 'three'
import {painted} from './finish.ts'

// Baked powder coat and brushed aluminium picking up local rubs around
// chamfers. Measures are in metres so the same marks read much smaller
// on the pressure vessel than on a dial under the pilot's fingertips.
export function powder(color:number,metal=.39,rough=.407,wear=1.18){
  const m=painted(color,metal,rough,wear)
  const base=m.onBeforeCompile
  m.customProgramCacheKey=()=> 'powder-1'
  m.onBeforeCompile=(s,r)=>{
    base.call(m,s,r)
    s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 brushUV=toolUV*vec2(.067,.532);
      float brushing=texture2D(grain,brushUV).r-.5;
      float wearMap=texture2D(grain,toolUV*.018+.13).g-.5;
      float smudge=texture2D(grain,toolUV*.0072+.58).r-.5;
      float flake=1.-texture2D(grain,toolUV*.479+.11).a;
      float edge=min(1.,accent*4.5);
      float bare=smoothstep(.15,.53,flake+.19*wearMap+.11*blotch)*(.145+.39*edge);
      diffuseColor.rgb*=1.+(.088*brushing+.144*wearMap+.122*smudge-.44*bare)*wear;
      vec3 alloy=vec3(.32,.291,.247);
      diffuseColor.rgb=mix(diffuseColor.rgb,alloy,edge*wear*(.042+.053*brushing)+.45*bare);
      diffuseColor.rgb+=alloy*max(0.,abrasion.b-.094)*(.227+.23*edge);
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor-.065*edge+.075*brushing-.088*bare+.121*smudge,.156,.92);
    `)
  }
  return m
}
// Staggered two-over-two weave for the centre pad and wrist rests.
// Filter the yarn at grazing angles so a camera pan cannot cause moiré.
export function twill(){
  const m=painted(0x211f1d,.071,.76,1.25)
  const base=m.onBeforeCompile
  m.customProgramCacheKey=()=> 'twill-1'
  m.onBeforeCompile=(s,r)=>{
    base.call(m,s,r)
    s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 loom=mat2(.894,-.447,.447,.894)*toolUV*257.;
      vec2 footprint=fwidth(loom);
      float thread=1.-smoothstep(.287,1.,max(footprint.x,footprint.y));
      float warp=step(mod(floor(loom.x)+floor(loom.y),4.),1.);
      vec2 yarn=cos(fract(loom)*6.283185);
      float lint=dot(yarn,vec2(warp,1.-warp));
      diffuseColor.rgb*=1.+thread*(.426*lint+.264*(warp-.5));
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      normal=normalize(normal+vec3(sin(loom*6.283185)*vec2(warp,1.-warp),.0)*thread*.148);
    `)
  }
  return m
}

// Recessed bridge leaves a continuous return along the inside corners.
export function bridgeShape(depth:number){
  const path=new T.Shape()
  path.moveTo(-.286,.0)
  path.lineTo(.286,.0)
  path.lineTo(.297,-.011)
  path.lineTo(.297,-.058)
  path.quadraticCurveTo(.297,-.064,.291,-.064)
  path.lineTo(.265,-.064)
  path.quadraticCurveTo(.261,-.064,.258,-.057)
  path.lineTo(.249,-.031)
  path.quadraticCurveTo(.245,-.021,.233,-.021)
  path.lineTo(-.233,-.021)
  path.quadraticCurveTo(-.245,-.021,-.249,-.031)
  path.lineTo(-.258,-.057)
  path.quadraticCurveTo(-.261,-.064,-.265,-.064)
  path.lineTo(-.291,-.064)
  path.quadraticCurveTo(-.297,-.064,-.297,-.058)
  path.lineTo(-.297,-.011)
  path.closePath()
  return new T.ExtrudeGeometry(path,{depth,bevelSegments:3,bevelSize:.0038,bevelThickness:.004,curveSegments:5})
}
