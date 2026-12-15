import * as T from 'three'
import {random} from './course.ts'
import {noiseShader} from './sky.ts'

// Fly through successive, gently sloping sheets of fine ring dust. The grain
// pattern is fixed in space and scrolls in both axes as the pilot passes.
export function strata(grain:T.Texture,compact:boolean){
  const group=new T.Group()
  const uniforms={grain:{value:grain},shift:{value:0},distance:{value:0},night:{value:0},brightness:{value:1},
    size:{value:800},lift:{value:0},tilt:{value:0},gap:{value:0}}
  const light=`
    uniform float night,brightness,lift,tilt,gap,shift;
    varying vec3 point;
    float illumination(vec3 p){
      float r=dot(normalize(cameraPosition-p),normalize(vec3(.01,.03,1.)));
      return pow(max(r,0.),13.);
    }
    vec3 scatter(vec3 p){
      float d=illumination(p);
      return brightness*mix(mix(vec3(.22,.41,.72),vec3(1.12,.718,.41),d),
        vec3(.12,.35,.94)*(.52+.42*d),night);
    }
  `
  const plane=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms,depthWrite:false,transparent:true,side:T.DoubleSide,forceSinglePass:true,blending:T.AdditiveBlending,
    vertexShader:light+`
      void main(){
        point=vec3(position.x*1890.,-98.+lift,position.y*1230.-1070.);
        point.y+=point.x*tilt;
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    fragmentShader:light+noiseShader+`
      uniform float distance;
      void main(){
        float range=length(point-cameraPosition);
        vec2 p=vec2(point.x+shift,distance-point.z)*.014;
        p.x-=sin(p.y*.031)*3.;
        float arc=noise(vec2(p.x*.28,.012*p.y))*.65+.35*noise(vec2(p.x*.79,.036*p.y));
        float lanes=smoothstep(.24,.72,arc);
        float clump=noise(p*vec2(4.,1.1));
        float d=texture2D(grain,p*vec2(.32,.218)).r;
        float chips=texture2D(grain,p*vec2(1.42,.85)).r;
        float bank=lanes*(.53+clump*.62);
        float band=smoothstep(.0,.33,illumination(point));
        float alpha=bank*(.054+.13*d+.35*smoothstep(.56,1.,chips))*(.37+.62*band);
        alpha+=(.022+.063*noise(p*.75))*band;
        alpha*=smoothstep(90.,241.,range)*(1.-smoothstep(1040.,2040.,range))*(1.-gap*.85);
        gl_FragColor=vec4(scatter(point),alpha);
      }`
  }))
  plane.frustumCulled=false
  plane.renderOrder=-8
  group.add(plane)
  const count=compact?9300:23600,rand=random(65673)
  const positions=new Float32Array(count*3),radii=new Float32Array(count)
  for(let i=0;i<count;i++){
    const x=(rand()-.5)*1830
    const depth=rand()*1440
    const spread=rand()<.8?11:49
    positions.set([x,(rand()-.5)*spread,depth],i*3)
    radii[i]=.175+rand()**4*1.73
  }
  const field=new T.BufferGeometry()
  field.setAttribute('position',new T.BufferAttribute(positions,3))
  field.setAttribute('radius',new T.BufferAttribute(radii,1))
  const particles=new T.Points(field,new T.ShaderMaterial({
    uniforms,depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    vertexShader:light+`
      uniform float distance,size;
      attribute float radius;
      varying vec4 col;
      void main(){
        float ahead=mod(position.z-distance,1440.);
        float x=mod(position.x-shift+915.,1830.)-915.;
        point=vec3(x,-89.+position.y+lift+x*tilt,-ahead);
        vec4 mv=viewMatrix*vec4(point,1.);
        gl_Position=projectionMatrix*mv;
        float sizePx=radius*size/max(1.,-mv.z);
        gl_PointSize=clamp(sizePx,1.,3.5);
        float glint=.28+.58*pow(.5+.5*cos(position.y*118.+distance*.04),9.);
        float fade=smoothstep(34.,132.,ahead)*(1.-smoothstep(800.,1440.,ahead))*(1.-gap*.8);
        fade*=1.-smoothstep(730.,915.,abs(x));
        col=vec4(scatter(point)+vec3(.15,.23,.27),glint*fade*min(1.,sizePx));
      }`,
    fragmentShader:`varying vec4 col;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float mask=1.-smoothstep(.06,.29,dot(p,p));
        gl_FragColor=vec4(col.rgb,col.a*mask);
      }`
  }))
  particles.frustumCulled=false
  particles.renderOrder=-7
  group.add(particles)
  const smooth=T.MathUtils.smoothstep
  function draw(travel:number,night:number,display:number,menu:number,x:number,y:number){
    const d=travel%12000
    uniforms.distance.value=travel
    uniforms.size.value=display
    uniforms.night.value=night
    uniforms.tilt.value=.083
    uniforms.shift.value=x
    const altitude=T.MathUtils.euclideanModulo(x*.083-y+270,720)-270
    uniforms.lift.value=altitude+smooth(d,1950,2750)*(1-smooth(d,4070,4860))*14.
    uniforms.gap.value=smooth(d,4300,4800)*(1-smooth(d,6750,7600))
    uniforms.brightness.value=(menu*.34+.83)*(1-smooth(240,350,Math.abs(altitude-90)))
  }
  return {group,draw}
}
