import {Course} from './contact.ts'
import {Rover,tick, type Drive, degrees} from './physics.ts'
import {landingEnd,landingStart,apron,raceStart,finishLine,shoulder,center,clamp,smooth} from './terrain.ts'

export type Result='soft'|'heavy'|'tumble'|'short'|'long'|'wide'|'miss'
export const finish:Record<Result,string>={
  soft:'Clean landing',heavy:'Hard landing',tumble:'Rolled over',short:'Came up short',
  long:'Overshot the slope',wide:'Wide landing',miss:'Off course'
}
export const advice:Record<Result,string>={
  soft:'Try a faster run-in or hold the landing on a new line.',
  heavy:'Match the slope with a little nose-down trim.',
  tumble:'Use smaller inputs. Let the wheels meet the ground together.',
  short:'Carry more speed up the ramp. Hold the accelerator to the edge.',
  long:'Lift a little earlier or start slower to meet the downslope.',
  wide:'Straighten up before the lip. Steering only works on the ground.',
  miss:'Keep between the amber posts and drive over the lip.'
}

// Bearing error from the current velocity to the road ahead. On the launch
// straight the sight extends to the receiver. It never steers the player.
export function lineCue(r:Rover,offset=0){
  if(r.launch&&!r.landing)return 0
  const s=r.s,forward=Math.max(4,-r.velocity.z)
  const approach=smooth(-208,-126,s)*(1-smooth(1,90,s))
  const look=r.landing?Math.min(forward*3.75,Math.max(25,finishLine-s))
    :Math.min(300-s,forward*2.8+Math.max(0,s+200)*3)
  const sight=(center(s+look)+offset-r.position.x)/Math.max(6,look)
  const error=sight-r.velocity.x/forward-r.wheelInput*.018
  return clamp(error/(.108-.056*approach),-1,1)
}

export function assess(r:Rover):Result{
  if(r.upright<.45||r.rolled&&r.touchedBody)return 'tumble'
  if(!r.landing)return 'miss'
  const {x,s,normalSpeed,pitch,slope}=r.landing
  if(Math.abs(x)>apron(s))return 'wide'
  if(s<landingStart-4)return 'short'
  if(s>landingEnd+4)return 'long'
  if(r.touchedBody||normalSpeed>6||Math.abs(slope-pitch)*degrees>7||r.peakCompression>.54||r.contacts<2)return 'heavy'
  return 'soft'
}
export type Failure='crash'|'tumble'|'miss'
const stopDrive:Drive={steer:0,pedal:-1,manual:true}
const maxTape=Math.round(360/tick)
export class Attempt {
  readonly rover:Rover
  readonly course:Course
  readonly inputs:Drive[]=[]
  readonly startKmh:number
  readonly trial:boolean
  completed=false
  finishTime=0
  landingResult?:Result
  result?:Result
  stopped=0
  wreck?:{cause:Failure,time:number}
  settled=false
  sleepTime=0
  protected previous=0
  private still=0
  private lastSupport=-1
  constructor(startKmh=70,trial=false,grid?:{station:number,x:number},course=new Course(),rover?:Rover){
    this.startKmh=startKmh;this.trial=trial
    this.course=course
    const pose=grid??(trial?{station:raceStart,x:center(raceStart)}:{})
    this.rover=rover??new Rover({...pose,speed:startKmh/3.6})
  }
  get quiet(){return this.settled&&this.rover.time>this.sleepTime+4.1}
  get highlight(){return {launch:this.rover.launch,landing:this.rover.landing}}
  get replayable(){
    return !!(this.result&&this.rover.landing&&this.inputs.length<maxTape)
  }
  playback():Attempt{return new Attempt(this.startKmh,this.trial)}
  // Advance everyone on the same tick before resolving pair contacts.
  advance(input:Drive,record=true){
    const r=this.rover
    this.previous=r.s
    // A tumbling circuit rover can still cross the boundary and rejoin.
    if(record&&!this.settled&&this.inputs.length<maxTape)this.inputs.push({...input})
    if(this.settled){
      r.time+=tick
      r.bottomStrike=r.impact=r.strike=r.shock=0
      return
    }
    r.step(this.wreck?stopDrive:input)
    this.course.contact(r)
  }
  score(){
    const r=this.rover
    if(this.result)return
    if(this.settled){
      if(r.speed<.01)return
      this.settled=false;this.still=0
    }
    const wide=r.edge(r.position.x,r.north)
    this.stopped=r.speed<.8?this.stopped+tick:0
    if(!this.wreck||this.wreck.cause==='miss'){
      // A roof can land on a boulder or another rover before touching soil.
      const contact=r.hullContact||r.contacts>0||r.bottomStrike>0||r.shock>.4
      const overturned=contact&&r.upright<.42
      const broken=r.shock>5.6||r.bottomStrike>8.2&&r.touchedBody
      const outside=this.missed(wide)
      if(overturned||broken||!this.wreck&&outside){
        const cause=overturned?'tumble':broken?'crash':'miss'
        this.wreck={cause,time:this.wreck?.time??r.time}
      }
    }
    if(this.wreck){
      if(this.wreck.cause!=='miss')r.damage()
      // The motors disengage on a wreck. Keep integrating through rebounds,
      // slides and secondary impacts. Sleep only after actual supported rest.
      const supported=r.hullContact||r.contacts>0
      if(supported)this.lastSupport=r.time
      // A resting roof can lose support for a substep on rough, banked
      // ground. Count through that chatter, sleep only on a contact tick.
      const quiet=r.time-this.lastSupport<.075&&r.speed<.2&&r.rotation.length()<.16
      this.still=quiet?this.still+tick:0
      if(supported&&this.still>.88){
        r.velocity.setScalar(0);r.rotation.setScalar(0)
        for(const w of r.wheels)w.spin=0
        r.updateMomentum();r.throttle=0
        this.settled=true;this.sleepTime=r.time
      }
      return
    }
    this.progress()
  }
  protected missed(wide:number){
    const r=this.rover
    return r.s>=finishLine&&(wide>0||!r.landing)||Math.abs(r.position.x)>165||r.s<raceStart-42||r.s>finishLine+2
  }
  protected progress(){
    const r=this.rover
    const elapsed=r.landing?r.time-r.landing.time:0
    if(!this.landingResult&&elapsed>3.25&&r.contactTime>.55&&r.upright>.7&&r.contacts>=2&&r.rotation.length()<.7){
      this.landingResult=assess(r)
      if(!this.trial)this.result=this.landingResult
    }
    if(this.trial&&r.s>=finishLine){
      this.completed=true
      this.finishTime=r.time-tick*(r.s-finishLine)/Math.max(1e-8,r.s-this.previous)
      this.result=this.landingResult??assess(r)
    }
  }
  step(input:Drive){
    if(this.result)return
    this.advance(input)
    this.score()
  }
}

// Replay the recorded driver commands on a fresh instance of the same
// simulation. Changing playback speed never changes the physics step.
export class Replay {
  readonly attempt:Attempt
  readonly marker:number
  readonly start:number
  readonly source:Attempt
  constructor(source:Attempt){
    this.source=source
    const {launch,landing}=source.highlight
    if(!launch||!landing||!source.replayable)throw new Error('Finish the jump before replaying')
    this.attempt=source.playback()
    this.marker=landing.time
    this.start=Math.max(0,launch.time-1.52)
  }
  get untilImpact(){return this.marker-this.attempt.rover.time}
  get speed(){
    const t=this.untilImpact
    return .32+.68*Math.min(1,Math.max(0,(Math.abs(t+.125)-.64)/.57))
  }
  step(){
    const input=this.source.inputs[this.attempt.inputs.length]
    if(!input)throw new Error('Replay ran out of inputs')
    this.attempt.step(input)
  }
}
