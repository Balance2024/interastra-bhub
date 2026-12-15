import * as T from 'three'
import type {Pose} from './course.ts'
import type {FlightTape} from './recorder.ts'

// Swept exhaust. Each section starts at a previously recorded engine
// throat and moves aft as the gas expands. Replays use the same samples.
export function wake(){
  const segments=19
  const geometry=new T.BufferGeometry()
  const vertices=(segments+1)*4
  const pos=new T.BufferAttribute(new Float32Array(vertices*3),3).setUsage(T.DynamicDrawUsage)
  const uv=new T.BufferAttribute(new Float32Array(vertices*2),2)
  const indices=[]
  for(let j=0;j<=segments;j++)for(let side=0;side<2;side++){
    const i=j*4+side*2
    uv.setXY(i,-1,j/segments);uv.setXY(i+1,1,j/segments)
    if(j>0)indices.push(i-4,i-3,i,i,i-3,i+1)
  }
  geometry.setAttribute('position',pos)
  geometry.setAttribute('uv',uv)
  geometry.setIndex(indices)
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms:{thrust:{value:0}},
    vertexShader:`varying vec2 st;void main(){
      st=uv;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader:`
      varying vec2 st;
      uniform float thrust;
      void main(){
        float r=abs(st.x);
        float plume=exp(-r*r*7.)*.22+exp(-r*r*39.)*.71;
        float jet=(1.-smoothstep(.12,1.,st.y))*smoothstep(0.,.09,st.y);
        vec3 hue=mix(vec3(.14,.85,1.),vec3(.095,.34,1.),st.y);
        gl_FragColor=vec4(hue,jet*plume*thrust);
      }`,
    depthWrite:false,side:T.DoubleSide,forceSinglePass:true,blending:T.AdditiveBlending,transparent:true
  }))
  mesh.renderOrder=6
  mesh.frustumCulled=false
  const tilt=new T.Euler(),pos3=new T.Vector3(),right=new T.Vector3()
  function update(p:Pose,boost:number,tape?:FlightTape,calm=false){
    mesh.visible=false
    if(!tape||calm||boost<.01)return
    const clock=tape.sample(tape.duration)
    const end=tape.duration+p.t-clock.t
    if(end<.15)return
    mesh.visible=true
    mesh.material.uniforms.thrust.value=boost*.83
    for(let j=0;j<=segments;j++){
      const t=j/segments
      const age=t*39/(p.speed+270)
      const frame=tape.sample(end-age)
      tilt.set(frame.vy*.00172,-frame.vx*.00172,-frame.vx*.59/188,'YXZ')
      right.set(3.12+.86*t,0,0).applyEuler(tilt)
      for(let side=0;side<2;side++){
        const i=j*4+side*2
        pos3.set(side?5.22:-5.22,0,17.51).applyEuler(tilt)
        pos3.x+=frame.x-p.x;pos3.y+=frame.y-p.y
        pos3.z+=p.s-frame.s+age*270
        pos.setXYZ(i,pos3.x-right.x,pos3.y-right.y,pos3.z-right.z)
        pos.setXYZ(i+1,pos3.x+right.x,pos3.y+right.y,pos3.z+right.z)
      }
    }
    pos.needsUpdate=true
  }
  return {mesh,update}
}
