import * as T from 'three'
import {active,bodyIndex,bodies} from './system.ts'
import {instant,rad} from './universe/physics.ts'
import {random} from './surfaces/parameters.ts'

// Unresolved debris is an optical population. Each sample follows a
// circular orbit in the named plane with small vertical dispersion.
// Store only camera-relative display coordinates in the GPU buffer.
export function debris(scene:T.Scene){
  const epoch=instant(active.source!.epoch)
  const sets=(active.source!.belts??[]).map(spec=>{
    const i=spec.parent==='@binary'?undefined:bodyIndex(active.id+'.'+spec.parent)
    const mu=i!==undefined?bodies[i].mu:active.binary!.reduce((s,j)=>s+bodies[j].mu,0)
    const rng=random(spec.seed)
    const forward=new T.Vector3(1,0,0).applyAxisAngle(new T.Vector3(0,1,0),rad*(spec.nodeDeg??0))
    const n=new T.Vector3(0,1,0)
    const particles=Array.from({length:spec.count},()=>{
      const r=spec.innerKm+(spec.outerKm-spec.innerKm)*rng()
      const across=n.clone().cross(forward).applyAxisAngle(forward,rad*((spec.inclinationDeg??0)+3*(rng()+rng()-1)))
      return {r,across,phase:rng()*Math.PI*2,rate:Math.sqrt(mu/r**3),strength:rng()**3}
    })
    const positions=new T.BufferAttribute(new Float32Array(spec.count*3),3)
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',positions)
    geometry.setAttribute('strength',new T.BufferAttribute(Float32Array.from(particles,p=>p.strength),1))
    const material=new T.ShaderMaterial({
      depthWrite:false,transparent:true,blending:T.AdditiveBlending,
      uniforms:{tint:{value:new T.Color(spec.color).convertLinearToSRGB()},scale:{value:1}},
      vertexShader:`attribute float strength;varying float light;uniform float scale;
        void main(){
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          gl_PointSize=clamp(scale*(.72+strength),1.,3.);
          light=.026+.25*strength;
        }`,
      fragmentShader:`varying float light;uniform vec3 tint;
        void main(){vec2 d=gl_PointCoord-.5;gl_FragColor=vec4(tint,light*exp(-9.*dot(d,d)));}`
    })
    const dots=new T.Points(geometry,material)
    dots.frustumCulled=false
    scene.add(dots)
    const p=new T.Vector3(),previous=new T.Vector3()
    let last=NaN
    return (positionsKm:T.Vector3[],observer:T.Vector3,t:number,height:number)=>{
      const origin=i===undefined?observer.clone().negate():positionsKm[i]
      dots.visible=origin.length()<spec.outerKm*18
      if(!dots.visible)return
      material.uniforms.scale.value=Math.min(2,height/1080)
      // Both cameras share the same observation event. Keep the positions
      // and the uploaded buffer for the second pass of a dissolve.
      if(t===last&&previous.equals(origin))return
      previous.copy(origin)
      last=t
      const reference=origin.length()
      for(let k=0;k<particles.length;k++){
        const {r,phase,rate,across}=particles[k]
        const angle=phase+rate*(t-epoch)
        p.copy(origin).addScaledVector(forward,r*Math.cos(angle)).addScaledVector(across,r*Math.sin(angle))
        // Between the nearby solid bodies and the star catalogue.
        p.setLength(24500+900*Math.tanh((p.length()-reference)/spec.outerKm))
        positions.setXYZ(k,p.x,p.y,p.z)
      }
      positions.needsUpdate=true
    }
  })
  return (positions:T.Vector3[],observer:T.Vector3,t:number,height:number)=>{
    for(const update of sets)update(positions,observer,t,height)
  }
}
