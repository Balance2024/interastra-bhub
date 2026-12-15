import * as T from 'three'
import {random,type Pose} from './course.ts'

export function motes(compact:boolean){
  const u={offset:{value:new T.Vector2()},s:{value:0},trail:{value:0},lit:{value:0}}
  const g=new T.BufferGeometry()
  const positions=[]
  const rng=random(773)
  for(let i=0;i<(compact?1450:3100);i++){
    const x=(rng()-.5)*520,y=(rng()-.5)*263,z=rng()*607
    positions.push(x,y,z,x,y,z)
  }
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  const lines=new T.LineSegments(g,new T.ShaderMaterial({
    uniforms:u,blending:T.AdditiveBlending,transparent:true,depthWrite:false,
    vertexShader:`
      uniform float s,trail,lit;
      uniform vec2 offset;
      varying vec4 color;
      void main(){
        float z=mod(position.z-s+69.,607.)-69.;
        float endpt=float(gl_VertexID%2);
        vec2 span=vec2(520.,263.);
        vec2 xy=mod(position.xy-offset+.5*span,span)-.5*span;
        vec3 p=vec3(xy,-z+trail*endpt);
        float rand=fract(abs(position.x*.195));
        vec3 col=mix(vec3(.29,.59,.98),vec3(1.,.77,.46),rand);
        float alpha=(.11+.63*rand*rand)*(.82+lit*.33)*smoothstep(-67.,-24.,z)*(1.-smoothstep(280.,520.,z));
        alpha*=1.-smoothstep(.40,.5,max(abs(xy.x/span.x),abs(xy.y/span.y)));
        color=vec4(col,alpha*(1.-.7*endpt));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`varying vec4 color;void main(){gl_FragColor=color;}`
  }))
  lines.frustumCulled=false
  lines.renderOrder=2
  function draw(p:Pose,clock:number,menu:number,boost:number){
    u.offset.value.set(p.x%520,p.y%263)
    u.s.value=(p.s+menu*25*Math.sin(clock*.2))%607
    u.trail.value=menu*.58+(1-menu)*(.77+p.speed*.021+boost*6.1)
    u.lit.value=boost
  }
  return {lines,draw}
}
