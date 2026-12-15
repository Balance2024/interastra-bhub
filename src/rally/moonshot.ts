import {Euler} from 'three'
import {basinFloor,gradient,groove,halfWidth,field,runway,startLine,tankSeconds,type Hazard} from './basin.ts'
import {Course} from './contact.ts'
import {Rover,coast,droop,mass,radius,tick,travel,type Drive} from './physics.ts'
import {Attempt} from './session.ts'
import {clamp,mix,smooth} from './terrain.ts'

const follow=(value:number,target:number,rate:number)=>mix(value,target,1-Math.exp(-rate*tick))
const attitude=new Euler(0,0,0,'YXZ')
const rest=radius+droop-.117
const rollSpeed=24
// A quicker arc than the original sprint. Aim for about 32 seconds at
// full thrust. Use SI units and integrate free flight at the rally tick.
export const shotGravity=4.65,shields=3
type Collision={time:number,side:number,loss:number}
export class RangeCourse extends Course {
  readonly strikes=new Map<Hazard,Collision>()
  readonly field:ReturnType<typeof field>
  constructor(layout=0){
    super()
    this.field=field(layout)
  }
  override contact(rover:JetRover){
    if(rover.launch||rover.disabled)return
    for(const h of this.field.hazards){
      const ds=h.s-rover.s
      if(ds>h.r+3||ds< -1.75||this.strikes.has(h))continue
      const dx=rover.position.x-h.x
      const rock=h.kind==='rock',reach=h.r+(rock?1.65:.8)
      if(dx*dx+Math.max(0,ds-1.6)**2>reach*reach)continue
      const side=dx>=0?1:-1
      const loss=rover.hit(h,side,clamp(1-Math.abs(dx)/reach))
      this.strikes.set(h,{time:rover.time,side,loss})
      if(rover.shock>5.6)break
    }
  }
}
export class JetRover extends Rover {
  fuel=tankSeconds
  armor=shields
  thrust=0
  burning=false
  speedOnRamp=rollSpeed
  event?:{label:string,time:number,loss:number}
  private lift=0
  private shockSpeed=0
  private heading=0
  private tilt=0
  private roll=0
  private lateral=0
  private readonly craters:Hazard[]
  constructor(layout=0){
    super({speed:rollSpeed,station:startLine})
    this.craters=field(layout).craters
    this.ground=(x,s)=>basinFloor(x,s,this.craters)
    this.edge=x=>Math.abs(x)-halfWidth
    this.position.y=this.ground(0,startLine)+rest
    this.hubs()
  }
  get flying(){return !!this.launch&&!this.landing}
  // Score the horizontal distance downrange, to the first wheel contact.
  // Sideways corrections, bounces and the run-out never add to a score.
  override get range(){return this.launch?Math.max(0,this.landing?.s??this.s):0}
  private hubs(){
    const {position,wheelInput}=this
    this.frontSteer=-wheelInput*(this.flying?.13:.365)
    this.rearSteer=wheelInput*.045
    for(const w of this.wheels){
      w.steer=w.z<0?this.frontSteer:this.rearSteer
      if(this.contacts){
        w.contact.set(w.x,-droop,w.z).applyQuaternion(this.orientation).add(position)
        const s=-w.contact.z
        // The front axle crosses the lip before the centre of mass.
        w.contact.y=!this.launch&&s>0?runway(s):this.ground(w.contact.x,s)
        const height=position.y-w.contact.y+w.x*Math.sin(this.roll)-w.z*Math.sin(this.tilt)
        w.compression=clamp(radius+droop-height,0,travel)
        this.peakCompression=Math.max(this.peakCompression,w.compression)
        w.normalLoad=mass*(.6+w.compression*1.75)
        w.slip=Math.abs(this.lateral)*.27+this.thrust*2.7
        w.spin=follow(w.spin,(this.speedOnRamp+w.slip)/radius,14)
      }else{
        w.compression=follow(w.compression,0,11)
        w.normalLoad=w.slip=0
        w.spin*=Math.exp(-tick*.094)
      }
      w.angle+=w.spin*tick
    }
    this.updateMomentum()
  }
  hit(h:Hazard,side:number,depth:number){
    const rock=h.kind==='rock',speed=this.speedOnRamp
    const loss=speed*(rock?.21+.38*depth:.14+.31*depth)
    this.event={label:rock?'Rock':'Crater',time:this.time,loss}
    this.speedOnRamp-=loss
    this.lateral=clamp(this.lateral+side*(rock?1:-1)*(1.9+4*depth),-18,18)
    this.velocity.multiplyScalar(this.speedOnRamp/speed)
    this.strike=loss
    this.strikePoint.copy(this.position)
    this.strikePoint.x-=side*1.3
    this.strikePoint.z-=1.95
    this.shockSpeed=Math.min(5.2,.16*loss)
    this.roll+=side*(rock?.138:-.075)
    // Each separate impact costs a section of the chassis. A high-speed
    // square hit under thrust still ends the attempt on the spot.
    this.armor=rock&&speed>79&&depth>.53?0:this.armor-1
    if(!this.armor){
      this.shock=Math.max(6,loss)
      this.velocity.multiplyScalar(.53)
      this.velocity.x+=side*4.3
      this.velocity.y=Math.min(5,this.velocity.y+3.6)
      this.rotation.set(-2.84,side*1.2,-side*1.7)
      this.updateMomentum()
    }
    return loss
  }
  private drive(){
    const x=this.position.x,s=this.s,grade=gradient(s)
    const turn=this.wheelInput
    const shoulder=smooth(14.6,18.4,Math.abs(x))
    // Sharp steering scrubs speed. Grip falls off in the loose outer lanes.
    const brake=clamp(-this.throttle)
    const speed=this.speedOnRamp
    const motor=clamp(this.throttle)*clamp((70-speed)/22)*mix(7.1,3.68,smooth(startLine+160,startLine+455,s))
    const scrub=(.54+shoulder*5.8+Math.abs(turn)*2.33)*smooth(7,23,speed)
    const power=this.burning?20.3:0
    const coastDown=Math.max(0,speed-66)*.077
    const drag=brake*24+scrub+coastDown+grade*2.2*smooth(9,20,speed)
    this.speedOnRamp=clamp(speed+tick*(motor+power-drag),6,136)
    const limit=halfWidth-2.17
    const sideSpeed=Math.min(18.7,this.speedOnRamp*.42)
    this.lateral=follow(this.lateral,sideSpeed*turn,6.8)
    const lane=clamp(x+this.lateral*tick,-limit,limit)
    if(Math.abs(lane)===limit)this.lateral=0
    const forward=Math.sqrt(Math.max(1,this.speedOnRamp**2-this.lateral**2))/Math.hypot(1,grade)
    const next=s+forward*tick
    this.position.x=lane
    this.position.z=-next
    this.velocity.set(this.lateral,forward*grade,-forward)
    const lastHeading=this.heading
    this.heading=follow(this.heading,Math.atan2(this.lateral,forward)+turn*.094,12)
    this.rotation.set(0,(lastHeading-this.heading)/tick,0)
    const hollow=groove(lane,next,this.craters)
    const pitch=hollow?(groove(lane,next+1.4,this.craters)-groove(lane,next-1.4,this.craters))*.31:0
    this.tilt=follow(this.tilt,Math.atan(gradient(next)+pitch)+this.thrust*.028-brake*.043,19)
    this.roll=follow(this.roll,turn*.079,9)
    this.rideHeight()
    if(next>=0){
      // Split the last rolling tick at station zero, carrying the actual
      // approach velocity into the first fraction of a free-flight tick.
      const dt=next/forward
      this.position.set(lane-this.lateral*dt,runway(0)+rest,0)
      const vy=this.velocity.y
      this.launch={time:this.time-dt,x:this.position.x,s:0,y:this.position.y,speed:this.speed,pitch:this.tilt,vy}
      this.peak=this.position.y;this.peakCompression=0
      this.contactTime=0;this.contacts=0
      this.velocity.x*=.12
      this.position.addScaledVector(this.velocity,dt)
      this.position.y-=.5*shotGravity*dt*dt
      this.velocity.y-=shotGravity*dt
    }
  }
  private rideHeight(){
    this.shockSpeed-=tick*(this.lift*182+this.shockSpeed*14.7)
    this.lift=clamp(this.lift+tick*this.shockSpeed,-.39,.34)
    this.position.y=this.ground(this.position.x,this.s)+rest+this.lift
    this.contactTime+=tick
  }
  private fly(input:Drive){
    const v=this.velocity,p=this.position
    // Gimbal the jets in flight. A full tank burned on the ramp gives a
    // higher launch speed than saving the entire charge for free flight.
    const trim=input.pedal*.42
    const axis=clamp(Math.atan2(v.y,-v.z)+trim,-.9,1.11)
    const push=this.burning?13.3:0
    const ay=Math.sin(axis)*push-shotGravity,az=-Math.cos(axis)*push
    const correction=clamp(.37*(Math.abs(p.x)-15))*Math.sign(p.x)
    v.x=follow(v.x,(this.wheelInput-correction)*2.9,1.83)
    p.addScaledVector(v,tick)
    p.y+=ay*.5*tick*tick;p.z+=az*.5*tick*tick
    v.y+=ay*tick;v.z+=az*tick
    this.airTime+=tick
    this.peak=Math.max(this.peak,p.y)
    const clearance=this.clearance
    this.peakClearance=Math.max(this.peakClearance,clearance)
    const level=smooth(0,Math.max(35,-v.y*2.58),clearance)
    this.tilt=follow(this.tilt,clamp(axis,-.42,.87)*(v.y>0?1:level),4.24)
    this.roll=follow(this.roll,.17*this.wheelInput*level,3.3)
    this.heading=follow(this.heading,v.x*.036,4.1)
    if(v.y>=0||clearance>0)return
    const speed=-v.y
    const overshoot=clamp(-clearance/speed,0,tick)
    this.landing={time:this.time-overshoot,x:p.x-v.x*overshoot,s:this.s+v.z*overshoot,pitch:this.tilt,slope:0,normalSpeed:speed}
    this.contacts=4;this.airTime=0
    this.speedOnRamp=-v.z
    this.impact=speed;v.y=0
    this.shockSpeed=-9.1;this.lift=0
    this.rideHeight()
  }
  override step(input:Drive=coast){
    if(this.disabled){
      this.thrust=0;this.burning=false
      super.step(coast)
      if(this.contacts||this.hullContact){
        // A buckled chassis digs in at walking speed. Hold it on the steep
        // upper ramp once the slide dies out, with no damping in free fall.
        const drag=mix(13,3.3,smooth(.4,1.7,this.speed))
        this.velocity.multiplyScalar(Math.exp(-drag*tick))
      }
      if(this.bottomStrike>2||this.impact>3){
        this.velocity.multiplyScalar(.67);this.rotation.multiplyScalar(.77);this.updateMomentum()
      }
      return
    }
    this.impact=this.bottomStrike=this.strike=this.shock=0
    this.time+=tick
    this.burning=!!input.boost&&this.fuel>0&&!this.landing
    if(this.burning)this.fuel=this.fuel<tick+1e-9?0:this.fuel-tick
    this.thrust=follow(this.thrust,this.burning?1:0,15)
    this.wheelInput=follow(this.wheelInput,this.landing?0:clamp(input.steer,-1,1),14)
    this.throttle=follow(this.throttle,clamp(input.pedal,-1,1),17)
    if(this.landing){
      this.velocity.multiplyScalar(Math.exp(-1.04*tick))
      this.speedOnRamp=-this.velocity.z
      this.position.addScaledVector(this.velocity,tick)
      this.tilt=follow(this.tilt,this.shockSpeed*.009,19)
      this.roll=follow(this.roll,0,6)
      this.rideHeight()
    }else if(this.launch)this.fly(input)
    else this.drive()
    this.orientation.setFromEuler(attitude.set(this.tilt,-this.heading,this.roll))
    this.hubs()
  }
}
export class Moonshot extends Attempt {
  declare readonly rover:JetRover
  declare readonly course:RangeCourse
  constructor(layout=0){super(rollSpeed*3.6,false,undefined,new RangeCourse(layout),new JetRover(layout))}
  override playback(){return new Moonshot(this.course.field.layout)}
  protected override missed(){return false}
  protected override progress(){
    if(this.rover.landing&&this.rover.contactTime>2.3){
      this.completed=true
      this.finishTime=this.rover.landing.time
      this.result='soft'
    }
  }
}
