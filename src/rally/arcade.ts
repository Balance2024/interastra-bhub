import {Euler,Vector3} from 'three'
import {Course} from './contact.ts'
import {coast,droop,mass,radius,Rover,tick,travel,type Drive,type FlightMark,type Impact} from './physics.ts'
import {Attempt} from './session.ts'
import {clamp,mix,smooth} from './terrain.ts'
import {angle,camber,chasm,flightGravity,jumpAt,jumps,length,offset,openEdge,road,route,slope,spot,station,surface,surfaceAt,width,type Ramp} from './circuit.ts'

type JumpRecord={launch:FlightMark,landing:Impact,rise:number,clearance:number,range:number}
type Grid={station:number,lane:number,speed:number}
const attitude=new Euler(0,0,0,'YXZ')
const wall=new Vector3(),ahead=route()
const rest=radius+droop-.117
const steerRate=.685,assist=.34,grip=1.96
const follow=(a:number,b:number,rate:number)=>mix(a,b,1-Math.exp(-tick*rate))
export const turboSeconds=2.4,recoverySeconds=3
type Recovery={reason:'Off course'|'Jump too long',until:number,station:number,lane:number}

// In the circuit the driver steers the direction of travel. The nose can
// point much further into a turn, while centrifugal slip and collisions
// carry the centre of mass wide. Releasing the slide unwinds the steering.
export class ArcadeRover extends Rover {
  readonly path=route()
  readonly flights:JumpRecord[]=[]
  lane=0
  slide=0
  drifting=false
  charge=0
  boost=0
  surge=0
  boosts=0
  turboAt?:number
  thrust=0
  recovery?:Recovery
  recoveries=0
  rejoinedAt=-10
  private ramp?:Ramp
  private readonly lip=route()
  private distance=0
  draft=0
  driftDistance=0
  bestSlide=0
  wallHits=0
  rubs=0
  private driftClock=0
  private driftSign=0
  private deep=false
  driftMetres=0
  private wallTime=-1
  private yaw=0
  private tilt=0
  private bank=0
  private heave=0
  private springRate=0
  private pitchSpeed=0
  constructor({station:s,lane,speed}:Grid){
    super({speed})
    this.ground=surface
    this.edge=()=>Math.abs(this.lane)-width(this.s)
    const p=spot(s,lane)
    this.lane=lane
    road(s,this.path)
    this.yaw=p.theta;this.tilt=Math.atan(slope(s));this.bank=Math.atan(camber(s))
    this.position.set(p.x,p.y+rest,-p.n)
    this.velocity.set(speed*p.dx,0,-speed*p.dn)
    this.orient()
    this.hubs(0)
  }
  override get s(){return this.path.s}
  get sideways(){return this.velocity.x*this.path.dn+this.velocity.z*this.path.dx}
  get along(){return this.velocity.x*this.path.dx-this.velocity.z*this.path.dn}
  get sky(){return !!this.launch&&!this.landing&&!this.disabled}
  get turboLeft(){return this.turboAt===undefined?turboSeconds:Math.max(0,this.turboAt+turboSeconds-this.time)}
  get burning(){return this.turboAt!==undefined&&this.turboLeft>1e-8&&!this.disabled&&!this.recovery}
  get ghosted(){return !!this.recovery||this.time-this.rejoinedAt<1.5}
  get long(){return !!this.ramp&&(this.landing?.s??this.s)>=this.ramp.lip+this.ramp.span}
  get landingLimit(){return this.ramp?.span}
  override get range(){return this.distance}
  locate(){
    const {position,path}=this
    if(this.sky&&this.ramp){
      // Keep the takeoff direction past the landing zone. The road can
      // turn away under a long jump without dragging the rover around it.
      const p=this.lip
      const progress=(position.x-p.x)*p.dx+(this.north-p.n)*p.dn
      road(Math.min(p.s+progress,this.ramp.lip+this.ramp.span),path)
      this.lane=offset(p,position.x,this.north)
      this.distance=Math.hypot(position.x-this.launch!.x,progress)
      return
    }
    station(position.x,this.north,path.s,path)
    this.lane=offset(path,position.x,this.north)
  }
  private orient(){
    this.orientation.setFromEuler(attitude.set(this.tilt,-this.yaw,this.bank))
  }
  private hubs(slip:number){
    const {path,position}=this
    const rpm=this.speed/radius
    for(const w of this.wheels){
      w.steer=w.z<0?this.frontSteer:this.rearSteer
      if(this.contacts){
        w.contact.set(w.x,-droop,w.z).applyQuaternion(this.orientation).add(position)
        const dx=w.contact.x-position.x,dn=-w.contact.z-this.north
        const s=this.s+dx*path.dx+dn*path.dn,lane=this.lane+dx*path.dn-dn*path.dx
        w.contact.y=surfaceAt(s,lane,w.contact.x,-w.contact.z)
        const height=position.y-w.contact.y+w.x*Math.sin(this.bank)-w.z*Math.sin(this.tilt)
        w.compression=clamp(radius+droop-height,0,travel)
        this.peakCompression=Math.max(this.peakCompression,w.compression)
        w.normalLoad=mass*(.46+w.compression*1.25)
        w.slip=slip*(w.z<0?.34:1)
        w.spin=follow(w.spin,rpm+w.slip*.24,14)
      }else{
        w.compression=follow(w.compression,0,9)
        w.normalLoad=w.slip=0
      }
      w.angle+=tick*w.spin
    }
    this.updateMomentum()
  }
  private sliding(input:Drive,speed:number){
    const amount=Math.abs(this.wheelInput)
    const sign=Math.sign(this.wheelInput)
    const available=!this.sky&&speed>13&&this.time-this.wallTime>.32
    // A few frames of neutral input between keyboard taps do not cash
    // the drift out. A countersteer or releasing Shift does.
    const deep=!!input.drift&&available
    const release=this.deep&&!deep
    this.deep=deep
    if(available&&amount>.21&&(!this.drifting||this.driftSign===sign)){
      this.driftClock=deep?.41:.29
      this.driftSign=sign
      this.drifting=true
    }else this.driftClock-=tick
    if(this.drifting&&(!available||release||this.driftClock<=0||sign!==this.driftSign&&amount>.16)){
      if(this.charge>=.45&&available){
        this.boost=Math.max(this.boost,.24+this.charge*1.08)
        this.boosts++
      }
      this.drifting=false;this.charge=this.driftMetres=0
    }
    if(this.drifting){
      const arc=Math.min(1,Math.abs(this.slide)*5)
      const ds=arc*speed*tick
      this.driftDistance+=ds;this.driftMetres+=ds
      this.bestSlide=Math.max(this.bestSlide,this.driftMetres)
      const bend=smooth(.001,.0042,this.path.k*this.driftSign)
      if(!this.boost)this.charge=clamp(this.charge+arc*tick*bend*(deep?.88:.44))
    }
    this.boost=Math.max(0,this.boost-tick)
    this.surge=follow(this.surge,this.boost>0&&!this.sky?1:0,11)
    const desired=this.wheelInput*(deep?.51:.235)*smooth(5,22,speed)
    this.slide=follow(this.slide,desired,deep?5.3:7.1)
  }
  private takeoff(input:Drive){
    const j=jumpAt(this.s)!
    this.ramp=j
    road(this.s,this.lip)
    this.distance=0
    // Induction strips keep the full field clear of the far rim. Momentum
    // into each jump still matters for distance and the landing order.
    const strip=clamp(45.15+(this.speed-44)*.32,44.6,j===jumps[0]?47.3:47.7)
    const hot=this.turboAt!==undefined&&this.time-this.turboAt<turboSeconds+2
    const speed=hot?Math.max(strip,this.speed):strip
    const v=speed/Math.hypot(1,j.grade),lateral=clamp(this.sideways*.35,-1.15,1.15)
    const p=this.path
    this.velocity.set(p.dx*v+p.dn*lateral,v*j.grade,-p.dn*v+p.dx*lateral)
    this.tilt=Math.atan(j.grade);this.trim=this.pitchSpeed=0
    this.released=input.pedal<.1
    this.launch={time:this.time,x:this.position.x,s:this.s,y:this.position.y,speed:this.speed,pitch:this.tilt,vy:this.velocity.y}
    this.peak=this.position.y
    this.peakCompression=0;this.peakClearance=0
    this.landing=undefined;this.contacts=0;this.contactTime=0
    this.drifting=false;this.charge=this.driftMetres=0
  }
  private flight(input:Drive){
    const p=this.path,v=this.velocity,position=this.position
    const lateral=this.sideways
    const slide=clamp(this.wheelInput*5.8,-5.8,5.8)
    const force=slide-1.2*lateral
    v.x+=p.dn*force*tick;v.z+=p.dx*force*tick
    if(this.burning){
      const delta=8.4*tick
      const along=delta*Math.cos(this.tilt)
      v.x+=p.dx*along;v.z-=p.dn*along
      v.y+=delta*Math.sin(this.tilt)
    }
    position.addScaledVector(v,tick);position.y-=.5*flightGravity*tick*tick
    v.y-=flightGravity*tick
    this.locate()
    this.airTime+=tick
    this.peak=Math.max(this.peak,position.y)
    this.peakClearance=Math.max(this.peakClearance,this.clearance)
    if(input.pedal<.1)this.released=true
    const bias=this.released?input.pedal:0
    const descent=clamp(Math.atan2(v.y,this.along),-.225,.49)
    this.pitchTarget=descent
    if(input.manual){
      this.trim=0
      this.pitchSpeed=clamp(this.pitchSpeed+tick*bias*1.32,-2.45,2.45)
    }else{
      this.trim=clamp(this.trim+tick*bias*.67,-1.35,1.35)
      this.pitchTarget+=this.trim
      this.pitchSpeed=follow(this.pitchSpeed,clamp(angle(this.pitchTarget-this.tilt)*4.5,-1.45,1.45),5)
    }
    this.tilt+=this.pitchSpeed*tick
    this.yaw+=angle(p.theta+this.sideways*.032-this.yaw)*3.7*tick
    this.bank=follow(this.bank,.13*this.wheelInput,3.5)
    this.rotation.set(this.pitchSpeed*p.dn,0,this.pitchSpeed*p.dx)
    this.frontSteer=-this.wheelInput*.16;this.rearSteer=0
    this.orient()
    if(this.airTime<.5||v.y>=0)return
    const slopeAngle=Math.atan(slope(this.s))
    const tilt=angle(this.pitch-slopeAngle)
    // A pitched rover lands on a bumper or roof before the centre of
    // mass reaches normal ride height. Avoid spawning a spring inside rock.
    const contactHeight=Math.abs(tilt)>.68?Math.max(0,Math.abs(Math.sin(tilt))*1.72+.64-rest):0
    if(this.clearance>contactHeight)return
    const normalSpeed=Math.max(0,this.along*Math.sin(slopeAngle)-v.y*Math.cos(slopeAngle))
    const pitch=this.pitch,launch=this.launch!
    this.landing={time:this.time,x:position.x,s:this.s,normalSpeed,pitch,slope:slopeAngle}
    this.flights.push({launch,landing:this.landing,range:this.range,rise:this.peak-launch.y,clearance:this.peakClearance})
    this.impact=normalSpeed
    this.airTime=0
    this.contacts=4
    const impactAngle=angle(pitch-slopeAngle)
    if(this.long||Math.abs(this.lane)>width(this.s)){
      position.y=this.ground(position.x,this.north)+rest
      this.recover(this.long)
      return
    }
    if(Math.abs(impactAngle)>.68||Math.abs(this.pitchSpeed)>1.65){
      this.shock=this.strike=normalSpeed+5
      this.strikePoint.set(0,-.5,Math.sign(impactAngle)*1.85).applyQuaternion(this.orientation).add(position)
      position.y=this.ground(position.x,this.north)+rest+contactHeight
      v.multiplyScalar(.55)
      v.y=this.along*Math.tan(slopeAngle)+Math.min(4.65,normalSpeed*.31)
      this.rotation.copy(wall.set(p.dn,0,p.dx)).multiplyScalar(-Math.sign(impactAngle)*3.12)
      this.rotation.y=this.wheelInput*1.9+.38
      this.rolled=this.upright<.42
      return
    }
    position.y=this.ground(position.x,this.north)+rest
    this.tilt=slopeAngle;this.heave=0;this.springRate=-Math.min(7.7,normalSpeed*.52)
    v.y=this.along*Math.tan(slopeAngle)
    this.orient()
  }
  private drive(input:Drive){
    const p=this.path,v=this.velocity
    const oldS=this.s,turn=this.wheelInput
    const grade=slope(oldS)
    const rel=clamp(Math.atan2(this.sideways,Math.max(2.5,this.along)),-.9,.9)
    const incoming=this.speed
    const outer=smooth(-5,-1,this.edge(this.position.x,this.north))
    const draft=this.draft*3.6,boost=this.boost>0?7.8:0
    const power=clamp(this.throttle)
    const limit=44.5+boost+draft-outer*9
    const jets=this.burning?22:0
    const drive=power*(this.boost>0?15:9.8)*clamp((limit-incoming)*.46)
      +(jets?10.7*clamp((limit+jets-incoming)*.46):0)
    const brake=Math.min(0,this.throttle)*17
    const drag=1.02+.015*incoming+outer*4+Math.max(0,incoming-limit-jets)*1.78
    const speed=Math.max(0,incoming+(drive+brake-drag-2.4*grade)*tick)
    const control=smooth(.25,7,speed)
    const yawRate=(turn*steerRate*(input.drift?1.1:1)-grip*rel)*control+assist*p.k*speed
    const heading=p.theta+rel+tick*yawRate
    const horizontal=speed/Math.hypot(1,grade)
    v.set(Math.sin(heading)*horizontal,grade*horizontal,-Math.cos(heading)*horizontal)
    this.position.addScaledVector(v,tick)
    this.locate()
    this.springRate-=tick*(this.heave*184+this.springRate*14.8)
    this.heave=clamp(this.heave+this.springRate*tick,-.36,.24)
    this.position.y=surfaceAt(this.s,this.lane,this.position.x,this.north)+rest+this.heave
    const prevYaw=this.yaw
    this.yaw+=angle(heading+this.slide-this.yaw)*(1-Math.exp(-tick*16))
    this.tilt=follow(this.tilt,Math.atan(grade)+this.springRate*.01+.0013*(drive+brake-drag),11)
    this.bank=follow(this.bank,Math.atan(camber(this.s))+.058*turn*control,9)
    this.rotation.set(0,-angle(this.yaw-prevYaw)/tick,0)
    this.orient()
    this.steering=-turn*.39
    const counter=Math.sign(this.slide)*.4*smooth(.24,.5,Math.abs(this.slide))
    this.frontSteer=clamp(this.steering+.58*this.slide+counter,-.52,.52)
    this.rearSteer=turn*.052
    this.contactTime+=tick
    for(const j of jumps)if(oldS<j.lip&&this.s>=j.lip)this.takeoff(input)
  }
  private recover(long=false){
    const landing=this.landing&&this.time-this.landing.time<.5
    let target=landing&&this.ramp?Math.min(this.s,this.ramp.lip+this.ramp.range):this.s-12
    const gap=jumpAt(target)
    if(gap&&target>gap.lip&&target<gap.lip+gap.range*.88)target=gap.lip-62
    // A landing beyond the final towers must not skip the bend. The
    // restart is on the receiver, never ahead of the point of departure.
    this.recovery={reason:long?'Jump too long':'Off course',until:this.time+recoverySeconds,
      station:Math.max(0,target),lane:0}
    this.recoveries++
    this.disabled=false
    this.thrust=this.draft=this.boost=this.surge=this.charge=this.driftMetres=0
    this.drifting=this.deep=false
    this.throttle=this.slide=this.wheelInput=this.driftClock=0
    this.velocity.multiplyScalar(.56)
    this.velocity.y=0
    this.strikePoint.copy(this.position)
    this.strike=Math.max(4,this.strike)
    this.shock=0
    this.rotation.setScalar(0)
    this.contacts=4
  }
  private returnToTrack(){
    const {station:s,lane,until}=this.recovery!
    if(this.time+1e-8<until){
      // Slide to a stop where the wheels touched. Freeze race progress
      // here while the rest of the field continues at normal speed.
      this.velocity.multiplyScalar(Math.exp(-4.7*tick))
      this.position.addScaledVector(this.velocity,tick)
      this.position.y=this.ground(this.position.x,this.north)+rest
      for(const w of this.wheels){w.normalLoad=0;w.spin*=.87}
      return
    }
    const p=spot(s,lane)
    this.recovery=undefined
    this.rejoinedAt=this.time
    this.lane=lane
    road(s,this.path)
    this.position.set(p.x,p.y+rest,-p.n)
    this.velocity.set(18*p.dx,18*slope(s),-18*p.dn)
    this.yaw=p.theta;this.tilt=Math.atan(slope(s));this.bank=Math.atan(camber(s))
    this.heave=this.springRate=this.pitchSpeed=this.trim=0
    this.steering=this.frontSteer=this.rearSteer=0
    this.airTime=this.contactTime=0
    this.rolled=this.hullContact=this.touchedBody=false
    this.scars.length=0
    this.contacts=4
    for(const w of this.wheels){w.spin=18/radius;w.toe=0}
    this.orient()
    this.hubs(0)
  }
  override step(input:Drive=coast){
    if(this.disabled){
      this.surge=this.boost=this.thrust=0
      super.step(input)
      // Loose regolith absorbs successive impacts after the drive fails.
      // The free rigid body keeps integrating under gravity between hits.
      if(this.bottomStrike>2||this.impact>3){
        this.velocity.multiplyScalar(.75)
        if(this.velocity.y>2)this.velocity.y=2+(this.velocity.y-2)*.35
        this.rotation.multiplyScalar(.83)
        this.updateMomentum()
      }
      this.locate()
      if(this.contacts||this.hullContact){
        const drag=1.08+3.4*(1-smooth(.5,2.1,this.speed))
        this.velocity.multiplyScalar(Math.exp(-tick*drag))
      }
      return
    }
    this.impact=this.bottomStrike=this.strike=this.shock=0
    this.time+=tick
    if(this.recovery){this.returnToTrack();return}
    if(input.boost&&this.turboAt===undefined)this.turboAt=this.time
    this.thrust=follow(this.thrust,this.burning?1:0,15)
    this.wheelInput=follow(this.wheelInput,clamp(input.steer,-1,1),11)
    this.throttle=follow(this.throttle,clamp(input.pedal,-1,1),15)
    this.sliding(input,this.speed)
    if(this.sky)this.flight(input)
    else this.drive(input)
    this.hubs(Math.abs(this.slide)*this.speed+this.boost*1.7+this.thrust*3)
  }
  rail(){
    if(this.recovery||this.sky)return
    const {path:p,lane,velocity:v}=this
    // There is no road or sideline at the bottom of a jump. A car that
    // already wrecked on the ramp cannot respawn inside the crater.
    if(this.disabled&&chasm(this.s)>.22)return
    if(Math.abs(lane)>width(this.s)){this.recover();return}
    if(this.disabled)return
    const side=Math.sign(lane),penetration=Math.abs(lane)+2.04-width(this.s)
    if(penetration<=0||openEdge(this.s,side))return
    // A fast, square hit under power can carry a rover over a low rail.
    wall.set(p.dn*side,0,p.dx*side)
    const smack=v.dot(wall)
    if(this.burning&&smack>12)return
    this.position.addScaledVector(wall,-penetration)
    this.lane-=side*penetration
    if(smack<=0)return
    if(this.time-this.wallTime>.55)this.wallHits++
    this.wallTime=this.time
    this.boost=0
    this.strike=smack
    this.strikePoint.copy(this.position).addScaledVector(wall,1.83)
    v.addScaledVector(wall,-1.49*smack)
    v.multiplyScalar(1-.016*smack)
    if(smack>14.6){
      this.shock=smack*.56
      this.rotation.y+=side*1.72
      this.rotation.addScaledVector(wall,1.1)
      v.y+=3.2
      this.updateMomentum()
    }
  }
}

// Suggested steering is also the basis of the bots' path tracking. An
// untouched steering wheel still runs out of road in the opening bends.
export function steerCue(r:ArcadeRover,goal=0){
  if(r.sky)return clamp((goal-r.lane)*.26-r.sideways*.34,-1,1)
  const v=Math.max(8,r.along),k=road(r.s+v*.36,ahead).k
  return clamp(((1-assist)*k*v/steerRate+(goal-r.lane)*.079-r.sideways*.102)-.082*r.wheelInput,-1,1)
}

class CircuitCourse extends Course {
  override contact(r:ArcadeRover){r.rail()}
}
export class LoopAttempt extends Attempt {
  declare readonly rover:ArcadeRover
  readonly quick:boolean
  constructor(quick=false,grid?:Grid,course=new CircuitCourse()){
    const start=grid??{station:quick?306:0,lane:0,speed:quick?36:21}
    super(start.speed*3.6,!quick,undefined,course,new ArcadeRover(start))
    this.quick=quick
  }
  override playback():Attempt{return new LoopAttempt(this.quick)}
  override get highlight(){
    return this.rover.flights[0]??super.highlight
  }
  override score(){
    if(this.rover.recovery){
      this.wreck=undefined
      this.stopped=0
      return
    }
    super.score()
  }
  protected override missed(){return false}
  protected override progress(){
    const r=this.rover
    if(r.landing&&r.contactTime>1.1){
      this.landingResult=this.quick&&r.recoveries?(r.long?'long':'wide'):
        Math.abs(angle(r.landing.pitch-r.landing.slope))>.27?'heavy':'soft'
      if(this.quick&&r.contactTime>3.25)this.result=this.landingResult
    }
    if(!this.quick&&r.s>=length){
      this.completed=true
      this.finishTime=r.time-tick*(r.s-length)/Math.max(1e-8,r.s-this.previous)
      this.result=this.landingResult??'soft'
    }
  }
}
