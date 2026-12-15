import {Vector3 as V,Quaternion as Q} from 'three'
import {clamp,gravity,height,profile,shoulder,smooth} from './terrain.ts'

// All equations use SI units. The chassis carries the mass of the vehicle.
// Each sliding hub has spring/damper travel and a separate wheel spin DOF.
// Angular momentum includes the four wheel rotors, even during free fall.
export const tick=1/120
export const mass=1160, radius=.755, wheelbase=3.16, track=3.04
export const droop=.34,travel=.62, wheelInertia=8.3
const inverse=new V(1/1750,1/1390,1/2410)
const spring=6300, staticSag=mass*gravity/(spring*4)
const down=new V(0,-1,0), forward=new V(0,0,-1)
const up=new V(),ahead=new V(),axis=new V(),delta=new V(),omega=new V(),torque=new V()
const normal=new V(),dir=new V(),side=new V(),r=new V(),pt=new V(),surfaceVelocity=new V()
const inverseRotation=new Q(),increment=new Q(),wheelMomentum=new V()
const force=new V(),friction=new V(),sum=new V(),pivot=new V()
const p=new V()
export interface Drive {pedal:number;steer:number;manual?:boolean;drift?:boolean;boost?:boolean}
export const coast:Drive={pedal:0,steer:0}
export class Wheel {
  x:number
  z:number
  compression=staticSag
  normalLoad=0
  spin=0
  angle=0
  steer=0
  toe=0
  slip=0
  contact=new V()
  constructor(x:number,z:number){
    this.x=x;this.z=z
  }
}

export type FlightMark={time:number,x:number,s:number,y:number,speed:number,pitch:number,vy:number}
export type Impact={time:number,x:number,s:number,normalSpeed:number,pitch:number,slope:number}
export type Setup={station?:number,speed?:number,x?:number}
export const defaultStart=-202
export const initialSpeed=18.2
const underside=[-1,1].flatMap(side=>[
  new V(.86*side,-.25,-1.72),new V(.86*side,-.25,1.72),
  new V(.86*side,.52,1.78),new V(.82*side,1.15,-.96),new V(.82*side,1.15,.42),
  new V(1.01*side,.45,-1.8)
])

function sampleNormal(x:number,z:number,out:V,ground:typeof height){
  const e=.036
  return out.set(ground(x-e,-z)-ground(x+e,-z),2*e,ground(x,-z+e)-ground(x,-z-e)).normalize()
}
export const degrees=180/Math.PI
export class Rover {
  ground=height
  edge=shoulder
  get north(){return -this.position.z}
  position=new V()
  velocity=new V()
  orientation=new Q()
  rotation=new V()
  momentum=new V()
  wheels=[-1,1].flatMap(f=>[-1,1].map(side=>new Wheel(side*track/2,f*wheelbase/2)))
  time=0
  contacts=4
  steering=0
  wheelInput=0
  frontSteer=0
  rearSteer=0
  vectorForce=0
  wheelDrive=0
  impact=0
  bottomStrike=0
  // Largest collision speed and change in velocity this tick, in m/s.
  strike=0
  shock=0
  strikePoint=new V()
  disabled=false
  scars:{at:V,size:number}[]=[]
  touchedBody=false
  hullContact=false
  rolled=false
  released=false
  trim=0
  pitchTarget=0
  throttle=0
  launch?:FlightMark
  landing?:Impact
  peak=0
  peakClearance=0
  peakCompression=0
  airTime=0
  contactTime=0
  constructor({station=defaultStart,speed=initialSpeed,x=0}:Setup={}){
    this.position.set(x,height(x,station)+radius+droop-staticSag,-station)
    this.velocity.set(0,0,-speed)
    for(const w of this.wheels)w.spin=speed/radius
    this.updateMomentum()
  }
  get s(){return -this.position.z}
  get speed(){return this.velocity.length()}
  get pitch(){return Math.atan2(p.copy(forward).applyQuaternion(this.orientation).y,this.upright)}
  get pitchRate(){return this.rotation.dot(axis.set(1,0,0).applyQuaternion(this.orientation))}
  get upright(){return -p.copy(down).applyQuaternion(this.orientation).y}
  get clearance(){return this.position.y-this.ground(this.position.x,this.north)-radius-droop+staticSag}
  get range(){
    if(!this.launch)return 0
    return Math.hypot((this.landing?.x??this.position.x)-this.launch.x,(this.landing?.s??this.s)-this.launch.s)
  }
  get flightTime(){
    return this.launch?(this.landing?.time??this.time)-this.launch.time:0
  }
  private rotors(){
    wheelMomentum.set(0,0,0)
    for(const w of this.wheels){
      const h=w.spin*wheelInertia
      wheelMomentum.x-=Math.cos(w.steer)*h
      wheelMomentum.z+=Math.sin(w.steer)*h
    }
    return wheelMomentum.applyQuaternion(this.orientation)
  }
  updateMomentum(){
    inverseRotation.copy(this.orientation).invert()
    this.momentum.copy(this.rotation).applyQuaternion(inverseRotation).divide(inverse).applyQuaternion(this.orientation).add(this.rotors())
  }
  // Effective mass includes the rotation caused by a blow off-centre.
  inverseMass(offset:V,direction:V){
    inverseRotation.copy(this.orientation).invert()
    delta.crossVectors(offset,direction).applyQuaternion(inverseRotation)
    return 1/mass+delta.dot(omega.copy(delta).multiply(inverse))
  }
  impulse(offset:V,j:V){
    this.velocity.addScaledVector(j,1/mass)
    this.momentum.add(delta.crossVectors(offset,j))
    inverseRotation.copy(this.orientation).invert()
    this.rotation.add(delta.applyQuaternion(inverseRotation).multiply(inverse).applyQuaternion(this.orientation))
  }
  // Keep impact locations in chassis coordinates as the rover tumbles.
  // Only a disabling hit can buckle the steering link of a nearby wheel.
  damage(){
    this.disabled=true
    const severity=Math.max(this.strike,this.bottomStrike)
    if(severity<2.4)return
    const at=this.strikePoint.clone().sub(this.position).applyQuaternion(inverseRotation.copy(this.orientation).invert())
    if(at.lengthSq()>12||this.scars.some(mark=>mark.at.distanceToSquared(at)<1.1))return
    const size=clamp(.65+severity*.086,.9,1.95)
    if(this.scars.length<3)this.scars.push({at,size})
    if(severity>7.5){
      const wheel=this.wheels.find(w=>delta.set(w.x,w.compression-droop,w.z).distanceToSquared(at)<1.45)
      if(wheel&&!wheel.toe)wheel.toe=Math.sign(wheel.x*wheel.z)*clamp(severity*.023,.19,.41)
    }
  }
  private at(offset:V){
    return surfaceVelocity.crossVectors(this.rotation,offset).add(this.velocity)
  }
  private exert(offset:V,f:V){
    sum.add(f)
    torque.add(delta.crossVectors(offset,f))
  }
  private sphere(center:V,rad:number,body:boolean){
    const depth=this.ground(center.x,-center.z)-center.y+rad
    if(depth<=0)return
    sampleNormal(center.x,center.z,normal,this.ground)
    const squeeze=rad+(depth-rad)*normal.y
    if(squeeze<=0)return
    r.copy(center).sub(this.position).addScaledVector(normal,-rad)
    const v=this.at(r),speed=v.dot(normal)
    const load=Math.max(0,squeeze*217000-speed*10800)
    if(load===0)return
    friction.copy(v).addScaledVector(normal,-speed)
    force.copy(normal).multiplyScalar(load).addScaledVector(friction,-load*.57/Math.max(.85,friction.length()))
    this.exert(r,force)
    this.hullContact=true
    if(body)this.touchedBody=true
    if(-speed>this.bottomStrike)this.strikePoint.copy(this.position).add(r)
    this.bottomStrike=Math.max(-speed,this.bottomStrike)
  }
  private suspension(w:Wheel,dt:number,pedal:number){
    w.steer=(w.z<0?this.frontSteer:this.rearSteer)+w.toe
    const prev=w.compression
    w.normalLoad=0;w.slip=0
    // Solve for wheel centre distance along the tilted suspension against
    // the local ground plane. The radius is measured along its normal.
    pivot.set(w.x,-droop,w.z).applyQuaternion(this.orientation).add(this.position)
    let d=this.ground(pivot.x,-pivot.z)-pivot.y+radius
    let compression=-1
    if(d>-.16&&up.y>.26){
      sampleNormal(pivot.x,pivot.z,normal,this.ground)
      const alignment=up.dot(normal)
      if(alignment>.32)compression=(radius+(d-radius)*normal.y)/alignment
    }
    const minTravel=Math.max(0,prev*Math.exp(-dt*spring/1960)-.00002)
    w.compression=clamp(Math.max(compression,minTravel),0,travel)
    let load=0,rate=0
    if(compression>=0&&compression>=minTravel){
      pt.copy(pivot).addScaledVector(up,w.compression)
      r.copy(pt).sub(this.position).addScaledVector(normal,-radius)
      w.contact.copy(r).add(this.position)
      const v=this.at(r)
      rate=-normal.dot(v)/Math.max(.32,normal.dot(up))
      const bump=Math.max(0,compression-.44)
      const limit=Math.max(0,compression-travel)
      const damp=rate>0?2850:1960
      load=Math.max(0,spring*compression+59000*bump*bump+196000*limit+damp*rate+Math.max(0,rate)*8500*smooth(.51,.63,compression))
      if(load>0){
        this.contacts++
        this.impact=Math.max(this.impact,rate)
        if(limit>0&&rate>this.bottomStrike){
          this.bottomStrike=rate
          this.strikePoint.copy(w.contact)
        }
        w.normalLoad=load
        dir.copy(ahead).applyAxisAngle(up,w.steer)
        side.crossVectors(dir,normal).normalize()
        dir.crossVectors(normal,side).normalize()
        const vf=dir.dot(v),vs=side.dot(v)
        const edge=smooth(-3,7,this.edge(pt.x,-pt.z))
        // Combined longitudinal and lateral grip on compacted regolith.
        // A slipping tire spends some of the same grip it needs to turn.
        const grip=load*(.91-.29*edge)
        const abs=Math.max(Math.abs(vf),2.5)
        // Loose earth builds lateral force over a wider slip angle. This
        // lets the hub turn appreciably before reaching its grip limit.
        const lateral=-Math.tanh(vs*6.9/abs)
        const lateralForce=lateral*grip
        const available=grip*Math.sqrt(Math.max(0,1-lateral*lateral))
        const brake=pedal<0
        const input=brake?-Math.sign(vf)*Math.min(1,Math.abs(vf)*4)*-pedal:pedal
        const drive=input*mass*.331*(brake?1.35:(1-smooth(29.6,32,Math.abs(vf))))
        const demand=clamp(drive+this.vectorForce*Math.sign(w.x),-available*.986,available*.986)
        const spinDiff=w.spin*radius-vf
        const invEffective=radius*radius/wheelInertia+1/mass
        const stiffness=grip*(brake?16:12)/abs
        // Backward Euler regularization of the wheel slip, then the ellipse.
        const pull=clamp((spinDiff+dt*demand*radius*radius/wheelInertia)/(1/stiffness+dt*invEffective),-available,available)
        const drag=-Math.tanh(vf*2)*load*(.027+.094*edge)
        force.copy(normal).multiplyScalar(load).addScaledVector(dir,pull+drag).addScaledVector(side,lateralForce)
        this.exert(r,force)
        w.spin+=dt*radius*(demand-pull)/wheelInertia
        w.slip=Math.hypot(spinDiff,vs)
      }
    }
    if(!load){
      // Inverted or very steep impacts can hit the wheel flank without
      // being supported by a spring along the chassis up axis.
      if(d>0&&compression<0)this.sphere(pt.copy(pivot).addScaledVector(up,w.compression),radius,false)
      if(this.disabled)w.spin*=Math.exp(-dt*.86)
      else if(this.contacts===0&&this.airTime>0){
        w.spin+=this.wheelDrive*dt/wheelInertia
      }
    }
    w.angle+=dt*w.spin
  }
  private balance(input:Drive,dt:number){
    this.wheelDrive=0
    if(this.disabled||!this.launch||this.landing||this.contacts)return
    // A held accelerator at takeoff leaves the wheel controller in charge
    // until released. The pilot can then bias its target in either direction.
    if(input.pedal<.1)this.released=true
    const trimInput=this.released?input.pedal:0
    const vxz=Math.hypot(this.velocity.x,this.velocity.z)
    const descent=clamp(Math.atan2(this.velocity.y,vxz),-.244,.315)
    if(input.manual){
      // Direct torque on the wheel shafts. With no command the rover
      // keeps its pitch rate. Centre the assist for a smooth handover.
      this.trim=0
      this.wheelDrive=trimInput*65
    }else{
      this.trim=clamp(this.trim+dt*trimInput*.48,-1.1,1.1)
      const command=clamp((descent+this.trim-this.pitch)*4.6-3.7*this.pitchRate,-.49,.49)
      this.wheelDrive=clamp(command/(4*inverse.x),-195,195)
    }
    this.pitchTarget=descent+this.trim
    // Motor speed and stored angular momentum limit even full manual trim.
    for(const w of this.wheels){
      this.wheelDrive=clamp(this.wheelDrive,Math.min(0,(-7-w.spin)*wheelInertia/dt),Math.max(0,(68-w.spin)*wheelInertia/dt))
    }
  }
  private integrate(input:Drive,dt:number){
    const pedal=clamp(input.pedal,-1,1)
    ahead.copy(forward).applyQuaternion(this.orientation)
    up.set(0,1,0).applyQuaternion(this.orientation)
    const v=this.velocity.dot(ahead)
    const maxSteering=.128+.18/(1+v*v*.035)
    const target=-clamp(input.steer,-1,1)*maxSteering
    this.steering+=(target-this.steering)*(1-Math.exp(-dt*10))
    this.wheelInput+=((this.contacts?-target/maxSteering:0)-this.wheelInput)*(1-Math.exp(-dt*5.3))
    // Independent hub motors can shed drive or regenerate on the inside
    // pair. This yaw damper only acts through available contact friction.
    const slip=Math.atan2(this.velocity.dot(side.crossVectors(ahead,up)),Math.max(4,Math.abs(v)))
    const yaw=this.rotation.dot(up)
    const demand=1.18*this.steering/maxSteering/Math.max(5,Math.abs(v))
    // Same-phase rear steering builds side force quickly on loose dirt.
    // Countersteer at the front prevents a sustained spin on key release.
    const assist=smooth(3,8,v)
    const counter=clamp((demand-yaw)*.75-slip*.81,-.29,.29)*assist
    this.vectorForce=clamp((demand-yaw-1.08*slip)*1280,-610,610)*assist
    this.frontSteer=this.steering+counter
    this.rearSteer=this.steering*.5*assist
    this.throttle+=(pedal-this.throttle)*(1-Math.exp(-dt*18))
    this.balance(input,dt)
    if(up.y<.15)this.rolled=true
    const oldContacts=this.contacts
    this.contacts=0
    this.hullContact=false
    sum.set(0,-gravity*mass,0)
    torque.set(0,0,0)
    for(const w of this.wheels)this.suspension(w,dt,this.throttle)
    for(const ball of underside){
      pt.copy(ball).applyQuaternion(this.orientation).add(this.position)
      this.sphere(pt,.21,true)
    }
    if(this.contacts===0){
      this.airTime+=dt;this.contactTime=0
      if(!this.disabled&&!this.launch&&this.s>-.6&&this.s<6&&oldContacts>0&&this.velocity.y>1){
        this.launch={time:this.time,x:this.position.x,s:this.s,y:this.position.y,speed:this.speed,pitch:this.pitch,vy:this.velocity.y}
        this.peak=this.position.y;this.released=Math.abs(pedal)<.1
      }
    }else{
      this.contactTime+=dt;this.airTime=0
    }
    // On the rough shoulder a wheel can skip twice over the crest. Mark
    // takeoff from final separation, never the first millimetre of daylight.
    if(this.launch&&(this.contacts||this.hullContact)&&this.flightTime<.14&&this.s<5)this.launch=undefined
    if(this.launch&&!this.landing){
      this.peak=Math.max(this.peak,this.position.y)
      this.peakClearance=Math.max(this.peakClearance,this.clearance)
      if(this.contacts>0||this.hullContact){
        const slope=Math.atan((profile(this.s+.1)-profile(this.s-.1))*5)
        this.landing={time:this.time,x:this.position.x,s:this.s,normalSpeed:Math.max(this.impact,this.bottomStrike),pitch:this.pitch,slope}
      }
    }
    if(this.landing&&this.time-this.landing.time<2)this.peakCompression=Math.max(this.peakCompression,...this.wheels.map(w=>w.compression))
    this.position.addScaledVector(this.velocity,dt).addScaledVector(sum,.5*dt*dt/mass)
    this.velocity.addScaledVector(sum,dt/mass)
    this.momentum.addScaledVector(torque,dt)
    inverseRotation.copy(this.orientation).invert()
    omega.copy(this.momentum).sub(this.rotors()).applyQuaternion(inverseRotation).multiply(inverse).applyQuaternion(this.orientation)
    this.rotation.copy(omega)
    const speed=omega.length()
    if(speed>1e-9)this.orientation.premultiply(increment.setFromAxisAngle(omega.multiplyScalar(1/speed),speed*dt)).normalize()
    this.time+=dt
  }
  step(input:Drive=coast){
    this.impact=this.bottomStrike=this.strike=this.shock=0
    for(let i=0;i<2;i++)this.integrate(input,tick*.5)
  }
}
