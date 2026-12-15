import {Attempt,lineCue} from './session.ts'
import {bump} from './contact.ts'
import {center,clamp,finishLine,mix,raceStart,random,smooth} from './terrain.ts'
import {type Drive,type Rover} from './physics.ts'

// Lateral targets are relative to the road, in metres. All four vehicles
// have the same hardware, tyre forces, motor limits and rolling speed.
export const field=[
  {name:'You',full:'You',number:'07',color:'#ff893e',paint:0xf3601b},
  {name:'Jim',full:'Jim Lovell',number:'13',color:'#59daff',paint:0x009ad4},
  {name:'Neil',full:'Neil Armstrong',number:'11',color:'#d4a4ff',paint:0x9755e5},
  {name:'Buzz',full:'Buzz Aldrin',number:'12',color:'#d6ed62',paint:0xb5d92b}
]
// Lane assignment varies with the grid seed. Reaction time and preferred
// drive out of the landing stay with the driver, in any starting slot.
const habits=[
  {period:.11,power:.004,drive:.04},
  {period:.094,power:0,drive:0},
  {period:.126,power:-.003,drive:.066}
]
const lines=[
  {lane:6.6,lead:5.5,land:13.7,exit:6.4,power:.993,drive:.78,gain:1.36},
  {lane:-3.5,lead:12,land:-4.6,exit:-1.4,power:.961,drive:.51,gain:1.36},
  {lane:-7.1,lead:6.5,land:-11,exit:-5.8,power:.98,drive:.88,gain:1.29}
]
class Driver {
  readonly line:typeof lines[number]
  readonly car:Attempt
  readonly command:Drive={steer:0,pedal:1}
  private next=0
  private avoid=0
  private period:number
  constructor(index:number,slot:number,player:Attempt,rand:()=>number){
    const plan=lines[slot],habit=habits[index]
    const scatter=()=>2*rand()-1
    this.line={...plan,land:plan.land+.54*scatter(),exit:plan.exit+.38*scatter(),
      power:clamp(plan.power+habit.power+scatter()*.012),drive:clamp(plan.drive+habit.drive+.11*scatter())}
    this.period=habit.period+.055*rand()
    this.car=new Attempt(36,true,{station:raceStart+plan.lead,x:center(raceStart)+plan.lane},player.course)
  }
  control(pack:Attempt[]){
    const {car,line,command}=this,r=car.rover
    if(r.launch&&!r.landing){
      command.steer=command.pedal=0
      return command
    }
    if(r.time<this.next)return command
    this.next=r.time+this.period
    if(car.completed){
      command.steer=0;command.pedal=0
      return command
    }
    const exit=!!r.landing
    const aim=exit?line.exit-(line.exit>0?2.55:1.5)*smooth(455,585,r.s):mix(line.lane,line.land,smooth(-215,-90,r.s))
    // React to nearby traffic on the ground. Commit to a line before the lip.
    // A car alongside takes space, a slower one directly ahead costs throttle.
    let avoid=0,power=exit?line.drive:line.power
    if(r.s< -72||exit)for(const other of pack){
      if(other===car)continue
      const o=other.rover
      const gap=o.s-r.s
      if(gap< -3||gap>17||Math.abs(r.position.y-o.position.y)>3.6)continue
      const dx=r.position.x-center(r.s)-(o.position.x-center(o.s))
      const drift=(r.velocity.x-o.velocity.x)*.81
      const proximity=Math.min(Math.abs(dx),Math.abs(dx+drift))
      const danger=(1-smooth(3.1,6.3,proximity))*(1-smooth(6,17,gap))
      avoid+=Math.sign(dx||line.lane)*danger*3.9
      const closing=o.velocity.z-r.velocity.z
      if(gap>2&&closing>.1&&proximity<4.35){
        const brake=clamp((7+closing*2.8-gap)/4)
        power=Math.min(power,1-brake*(closing>2?2:1))
      }
    }
    this.avoid+=.42*(avoid-this.avoid)
    const limit=exit?mix(11,5.7,smooth(347,459,r.s)):r.s< -180?7.65:14.4
    const lane=clamp(aim+this.avoid,-limit,limit)
    command.steer=clamp(lineCue(r,lane)*(exit?line.gain:1.85),-1,1)
    command.pedal=power
    return command
  }
}

function retired(car:Attempt){return car.completed&&car.rover.s>=finishLine+90}

export function places(grid:Attempt[]){
  return grid.map((_,i)=>i).sort((i,j)=>{
    const a=grid[i],b=grid[j]
    if(a.completed&&b.completed)return a.finishTime-b.finishTime
    if(a.completed||b.completed)return a.completed?-1:1
    if(a.wreck||b.wreck)return a.wreck&&b.wreck?b.wreck.time-a.wreck.time:a.wreck?1:-1
    return b.rover.s-a.rover.s
  })
}

export class Race extends Attempt {
  readonly seed:number
  readonly grid:Attempt[]
  readonly opponents:Rover[]
  private drivers:Driver[]
  constructor(seed=1){
    super(36,true)
    this.seed=seed
    const rand=random(seed)
    const rotation=(seed>>>7)%lines.length
    this.drivers=lines.map((_,i)=>new Driver(i,(i+rotation)%lines.length,this,rand))
    this.grid=[this,...this.drivers.map(d=>d.car)]
    this.opponents=this.drivers.map(d=>d.car.rover)
  }
  override get quiet(){
    return super.quiet&&this.drivers.every(d=>retired(d.car)||d.car.quiet)
  }
  override playback(){return new Race(this.seed)}
  get order(){
    return places(this.grid)
  }
  get place(){return this.order.indexOf(0)+1}
  override step(input:Drive){
    if(!this.result)this.runTick(input)
  }
  // Keep the timekeepers running for the rest of the field. Already
  // recorded crossings are immutable, including a finish within one tick.
  get timing(){
    return this.completed&&this.grid.some(car=>!car.result&&!car.wreck&&car.rover.time<this.finishTime+30)
  }
  coast(){
    if(this.timing)this.runTick({steer:0,pedal:0})
  }
  private runTick(input:Drive){
    // Sample all decisions before any vehicle moves. A replay rebuilds the
    // same opponents, traffic and contacts from the seed and player inputs.
    for(const d of this.drivers)d.control(this.grid)
    if(!retired(this))this.advance(input,!this.result)
    for(const d of this.drivers){
      if(!retired(d.car))d.car.advance(d.command,false)
    }
    for(let i=0;i<this.grid.length;i++){
      const a=this.grid[i]
      if(retired(a))continue
      for(let j=i+1;j<this.grid.length;j++){
        const b=this.grid[j]
        if(!retired(b))bump(a.rover,b.rover)
      }
      a.score()
    }
  }
}
