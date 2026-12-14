import * as T from 'three'
import type {Flight} from './flight.ts'
import type {Trip} from './navigation.ts'
import {light} from './universe/physics.ts'
import type {ExteriorPose} from './pointing.ts'
import {parts,drives} from './ship.ts'

const fade=T.MathUtils.smootherstep

// Offset only the automatic chase composition. A manual camera pose is
// never used as an accumulator, so a drag releases the framing immediately.
export function driftFrame(pose:Pick<ExteriorPose,'az'|'elevation'|'bank'>,trip:Trip,t:number,motion:number){
  const age=t-trip.legs[0].start
  const weight=motion*fade(age,3,16)*fade(trip.destination.start-t,11,43)
  pose.az+=weight*(.091*Math.sin(age*.158)+.038*Math.sin(age*.073))
  pose.elevation+=weight*(.042*Math.sin(age*.121)+.021*Math.sin(age*.231))
  pose.bank+=weight*.013*Math.sin(age*.104)
}

// Optical flow is time-compressed for the chase lens. There is no
// collision population. Derive the pattern from the journey, never frame
// count, so a reload, camera dissolve or a slow device sees the same pass.
export function transitSample(f:Flight,motion:number,rush:number){
  const trip=f.trip
  if(!trip||!motion)return
  const start=trip.legs[0],age=f.t-start.start
  const strength=motion*fade(age,0,2.4)*fade(f.remaining,.6,6)
  if(!strength)return
  const v=f.velocity.length(),peak=Math.max(1,trip.peak)
  const [x,y,z]=start.from
  const travel=Math.hypot(f.position.x-x,f.position.y-y,f.position.z-z)
  const rate=27/light+16/peak
  const sweep=age*7+travel*rate
  const leg=trip.legs.find(l=>f.t<l.start+l.total)
  const braking=leg?.down?fade(f.t-leg.start-leg.up-leg.flat,0,Math.min(6,.23*leg.down)):0
  const flow=strength*(1-rush)*fade(v/peak,.002,.125)*fade(f.remaining,2,10)
  const pulse=Math.pow(.5+.5*Math.cos(age*1.87),14)
  return {flow,sweep,pace:Math.min(1,(7+v*rate)/50),braking,strength,
    angle:(age*.44+sweep*.012)%(2*Math.PI),pulse}
}
type Sample=NonNullable<ReturnType<typeof transitSample>>

// A single depth-tested draw of short, tapered exposures. The grains occupy
// a hollow cylinder around the flight vector, outside the ship. Projecting
// both ends allows true parallax from a side view or a reversed camera.
function grains(){
  const count=680
  const geometry=new T.InstancedBufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([0,-1,0,1,-1,0,1,1,0,0,1,0],3))
  geometry.setIndex([0,1,2,0,2,3])
  const orbit=new Float32Array(count*4),seeds=new Float32Array(count*3)
  let seed=28167
  const random=()=>(seed=seed*16807%2147483647)/2147483647
  for(let i=0;i<count;i++){
    const angle=random()*2*Math.PI,r=Math.sqrt(17*17+random()*94*94)
    orbit.set([r*Math.cos(angle),r*Math.sin(angle),random(),96*(3+i%4)],i*4)
    seeds.set([random(),random(),random()],i*3)
  }
  geometry.instanceCount=count
  geometry.setAttribute('lane',new T.InstancedBufferAttribute(orbit,4))
  geometry.setAttribute('seed',new T.InstancedBufferAttribute(seeds,3))
  const uniforms={sweep:{value:0},flow:{value:0},pace:{value:0},braking:{value:0},height:{value:1}}
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      uniform float sweep,flow,pace,braking,height;
      attribute vec4 lane;
      attribute vec3 seed;
      varying vec3 tint;
      varying vec4 trail;
      void main(){
        float z=mod(sweep+lane.z*lane.w,lane.w)-.5*lane.w;
        vec3 p=(modelViewMatrix*vec4(lane.xy,z,1.)).xyz;
        float depth=-p.z;
        if(depth<8.||depth>150.||abs(z)>142.){
          gl_Position=vec4(2.,2.,2.,1.);
          return;
        }
        float glint=pow(seed.x,3.);
        float amber=braking*smoothstep(.82,.98,seed.y);
        vec3 velocity=normalize(modelViewMatrix[2].xyz);
        vec3 tail=p-velocity*(.48+(2.1+4.6*seed.z)*pace);
        vec2 head=p.xy/depth,delta=head-tail.xy/-tail.z;
        float lengthPx=length(delta)*height*.5*projectionMatrix[1][1];
        vec2 tangent=delta/max(.000001,length(delta));
        float radius=(.79+.87*glint+.42*amber)*clamp(sqrt(height/900.),.93,1.65);
        float span=max(2.5*radius,lengthPx);
        float u=mix(-span,2.6*radius,position.x);
        vec2 shift=tangent*u+vec2(-tangent.y,tangent.x)*position.y*radius*2.8;
        gl_Position=projectionMatrix*vec4(p,1.);
        gl_Position.xy+=2.*shift*depth/height*vec2(projectionMatrix[0][0]/projectionMatrix[1][1],1.);
        float envelope=smoothstep(9.,31.,depth)*(1.-smoothstep(83.,147.,depth))*
          (1.-smoothstep(99.,141.,abs(z)));
        float flicker=.84+.16*sin(z*.21+seed.y*38.);
        float density=flow*envelope*flicker*(.255+.645*glint+.23*amber);
        tint=mix(vec3(.31,.52,.88),vec3(.85,.94,1.),seed.y);
        tint=mix(tint,vec3(1.55,.82,.35),amber);
        trail=vec4(u/span,position.y*2.8,density,u/radius);
      }`,
    fragmentShader:`
      varying vec3 tint;
      varying vec4 trail;
      void main(){
        float u=trail.x;
        float shape=(.88*exp(-1.45*trail.y*trail.y)+.12*exp(-.36*trail.y*trail.y))*
          smoothstep(-1.,0.,u)*exp(-.92*max(0.,trail.w)*max(0.,trail.w));
        gl_FragColor=vec4(tint,shape*trail.z);
      }`
  }))
  mesh.frustumCulled=false
  mesh.renderOrder=3
  const axis=new T.Vector3(0,0,1),back=new T.Vector3(),rotation=new T.Quaternion()
  function update(s:Sample,velocity:T.Vector3,attitude:T.Quaternion,height:number,scale:number){
    back.copy(velocity).normalize().negate()
    mesh.quaternion.copy(attitude).invert().multiply(rotation.setFromUnitVectors(axis,back))
    mesh.scale.setScalar(scale)
    // A common multiple of the four lane lengths preserves float precision.
    uniforms.sweep.value=s.sweep%(96*60)
    uniforms.height.value=height
    uniforms.flow.value=s.flow
    uniforms.pace.value=s.pace
    uniforms.braking.value=s.braking
  }
  return {mesh,update}
}

// Light moves along the fixed collars. Leave the plumbing and exhaust
// hardware stationary. Both engine rims and the dorsal lens share a draw.
function runningLights(){
  const tool=parts(),angle={value:0},power={value:0},pulse={value:0},brake={value:0}
  const material=new T.ShaderMaterial({
    uniforms:{angle,power,pulse,brake},transparent:true,depthWrite:false,
    vertexShader:`
      uniform float angle,power,pulse,brake;
      varying vec4 radiance;
      void main(){
        if(abs(position.x)<1.){
          radiance=vec4(vec3(1.,.135,.027)*(.65+11.*pulse),power);
        }else{
          float a=atan(position.y,abs(position.x)-5.22);
          float sweep=pow(.5+.5*cos(2.*(a-angle)),12.);
          vec3 tint=mix(vec3(.134,.58,1.),vec3(1.,.32,.076),brake);
          radiance=vec4(tint*(.23+5.8*sweep),power*(.41+.59*sweep));
        }
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec4 radiance;void main(){gl_FragColor=radiance;}`
  })
  for(const {x,z} of drives)for(let i=0;i<28;i++){
    const a=i*Math.PI/14
    tool.box(material,x+1.855*Math.cos(a),1.855*Math.sin(a),z,.095,.296,.043,0,0,0,a)
  }
  tool.tube(material,0,2.389,10.34,.142,.13,0,0,.118)
  const group=tool.finish()
  function update(s:Sample,glow:T.PointLight){
    angle.value=s.angle;power.value=s.strength;pulse.value=s.pulse;brake.value=s.braking
    // The departure jet has finished by this point. Use its light for
    // the brief reflection on the service bay without a new light pass.
    glow.position.set(0,2.69,10.34)
    glow.color.setHex(0xff5123)
    glow.distance=4.4
    glow.intensity=s.strength*(.19+21*s.pulse)
  }
  return {group,update}
}

export function passage(scene:T.Scene,hull:T.Group){
  const dust=grains(),lamps=runningLights()
  scene.add(dust.mesh)
  hull.add(lamps.group)
  return (f:Flight,attitude:T.Quaternion,height:number,scale:number,motion:number,rush:number,glow:T.PointLight)=>{
    const s=transitSample(f,motion,rush)
    dust.mesh.visible=!!s&&s.flow>.001
    lamps.group.visible=!!s&&hull.visible
    if(!s)return
    if(dust.mesh.visible)dust.update(s,f.velocity,attitude,height,scale)
    if(lamps.group.visible)lamps.update(s,glow)
  }
}
