import {LoopAttempt,steerCue,type ArcadeRover} from './arcade.ts'
import {bump} from './contact.ts'
import {jumpAt,length,road,route,width} from './circuit.ts'
import {clamp,mix,random,smooth} from './terrain.ts'
import {places} from './race.ts'
import {coast,type Drive} from './physics.ts'

const line=route()
const slots=[{lane:-6,station:6},{lane:.7,station:12},{lane:6,station:4}]
const styles=[
  {period:.134,inside:3.5,pace:42.9,drift:.34},
  {period:.108,inside:4.2,pace:43.45,drift:.26},
  {period:.159,inside:2.8,pace:42.75,drift:.48}
]

// Drivers share the player's motor, launch strips and draft. Each looks
// through the bend, picks a line, and checks both doors before moving over.
class Rival {
  readonly car:LoopAttempt
  readonly command:Drive={steer:0,pedal:1}
  readonly style:typeof styles[number]
  readonly lane:number
  readonly phase:number
  readonly turboZone:number
  private next=0
  private avoid=0
  private passing=0
  private commit=0
  constructor(id:number,slot:number,player:LoopAttempt,rand:()=>number){
    const start=slots[slot]
    this.style=styles[id]
    this.phase=rand()*6.28
    this.lane=start.lane
    // Rotate the opening sprint and the two landing exits between drivers.
    // Each pilot can wait for room or fire early when chasing an overtake.
    this.turboZone=[46,1185,3365][slot]+17*Math.sin(this.phase)
    this.car=new LoopAttempt(false,{...start,speed:20+rand()*2},player.course)
  }
  control(pack:LoopAttempt[]){
    const {car,style,phase,command}=this,r=car.rover
    if(r.time<this.next||car.wreck)return
    this.next=r.time+style.period
    command.boost=false
    if(r.recovery){
      command.pedal=1;command.steer=0;command.drift=false
      this.avoid=this.commit=0
      return
    }
    if(car.completed){
      command.steer=steerCue(r);command.pedal=.48;command.drift=false
      return
    }
    const leader=pack[0],s=r.s
    const k=road(s+48,line).k
    const bend=clamp(k*160,-1,1)
    const preferred=this.lane*(1-smooth(0,126,s))
    const gapJump=jumpAt(s)
    const across=gapJump?(s-gapJump.lip)/gapJump.range:0
    const split=gapJump?smooth(-.12,.11,across)*(1-smooth(.58,.98,across)):0
    const aim=mix(preferred+smooth(0,105,s)*(3.2*Math.sin(s/92+phase)+bend*style.inside),
      this.lane*1.42+1.86*Math.sin(across*5.3+phase),split)
    const limit=width(s)-4.5
    let avoid=0,traffic=1
    for(const other of pack){
      if(other===car||other.rover.ghosted||r.ghosted)continue
      const o=other.rover,d=o.s-s
      if(d< -6||d>33||Math.abs(o.position.y-r.position.y)>4.8)continue
      const gap=r.lane-o.lane
      const closing=r.along-o.along
      const predict=gap+(r.sideways-o.sideways)*.44
      const space=Math.min(Math.abs(gap),Math.abs(predict))
      if(d>3&&d<25&&closing>.5&&space<4.8&&r.time>this.commit){
        const side=Math.abs(gap)>2.2?Math.sign(gap):Math.abs(bend)>.3?Math.sign(bend):Math.sign(aim-o.lane)
        this.passing=o.lane+side*5.3
        if(Math.abs(this.passing)>limit)this.passing=o.lane-side*5.3
        this.commit=r.time+1.14
      }
      const danger=(1-smooth(3.35,6.4,space))*(1-smooth(6,17,d))*smooth(-6,-2,d)
      avoid+=Math.sign(gap||this.lane)*danger*4.65
      if(d>4&&d<9+closing*.48&&closing>1&&Math.abs(gap)<3.6)traffic=closing>5?-.72:.14
    }
    this.avoid=mix(this.avoid,avoid,.6)
    const lane=clamp((r.time<this.commit?this.passing:aim)+this.avoid,-limit,limit)
    const wheel=steerCue(r,lane)
    const drift=!r.sky&&Math.abs(wheel)>style.drift&&Math.abs(k)>.0037&&Math.abs(r.lane)<10
    command.steer=wheel;command.drift=drift
    if(r.sky){command.pedal=0;return}
    // A leader defends and lifts on entry. A pursuer stays on the power.
    // The gap affects the target speed only, never the rover's position.
    const gap=leader.wreck?0:s-leader.rover.s
    const pressure=clamp(gap/21,-1,1)
    const distance=s-this.turboZone
    if(r.turboAt===undefined&&distance>-18){
      const room=traffic===1&&Math.abs(r.lane)<10
      command.boost=distance>64||room&&distance>=pressure*17
    }
    const pace=style.pace+1.5*Math.sin(phase+s/68)+.84*Math.cos(s/39-phase*3)
      -pressure*2.35+4.1*r.draft+(r.boost>0?6:0)+(r.burning||command.boost?22:0)
    command.pedal=Math.min(traffic,clamp(.23+(pace-r.speed)*.45,-.4,1))
  }
}

function parked(c:LoopAttempt){return c.completed&&c.rover.s>=length+70}

export class CircuitRace extends LoopAttempt {
  readonly seed:number
  readonly grid:LoopAttempt[]
  readonly opponents:ArcadeRover[]
  readonly rivals:Rival[]
  private lastRub=new Float64Array(16).fill(-1)
  constructor(seed=1){
    super()
    const rand=random(seed)
    this.seed=seed
    this.rivals=slots.map((_,i)=>new Rival(i,(i+((seed>>>7)%3))%3,this,rand))
    this.grid=[this,...this.rivals.map(d=>d.car)]
    this.opponents=this.rivals.map(d=>d.car.rover)
  }
  override playback(){return new CircuitRace(this.seed)}
  override get quiet(){return super.quiet&&this.grid.slice(1).every(c=>parked(c)||c.quiet)}
  get order(){return places(this.grid)}
  get place(){return this.order.indexOf(0)+1}
  get timing(){
    return this.completed&&this.grid.some(car=>!car.result&&!car.wreck&&car.rover.time<this.finishTime+30)
  }
  coast(){if(this.timing)this.runTick(coast)}
  override step(input:Drive){if(!this.result)this.runTick(input)}
  private rejoinLane(a:LoopAttempt){
    const wait=a.rover.recovery!
    const traffic:number[]=[]
    for(const car of this.grid){
      if(a===car)continue
      const o=car.rover,other=o.recovery
      if(other){
        if(other.until>wait.until||other.until===wait.until&&this.grid.indexOf(car)>this.grid.indexOf(a))continue
        if(Math.abs(other.station-wait.station)<18)traffic.push(other.lane)
      }else if(Math.abs(o.s-wait.station)<18)traffic.push(o.lane)
    }
    // Reserve the nearest free lane. If the pack spans the full width,
    // leave the largest possible gap and let the ghost period expire.
    let best=0,most=-1
    for(const lane of [0,-6,6,-11,11]){
      const space=Math.min(...traffic.map(x=>Math.abs(x-lane)))
      if(space>4.8)return lane
      if(space>most){best=lane;most=space}
    }
    return best
  }
  private runTick(input:Drive){
    for(const a of this.grid){
      const r=a.rover
      const wait=r.recovery
      if(wait){
        // Pick an unoccupied lane on the final tick. Exclude the returning
        // car from passing, drafting and contact until it can get moving.
        if(wait.until-r.time<.02)wait.lane=this.rejoinLane(a)
        continue
      }
      let draft=0
      if(!r.sky&&!r.ghosted&&!a.wreck)for(const b of this.grid){
        const o=b.rover,d=o.s-r.s
        if(a===b||d<1||d>37||b.wreck||o.sky||o.ghosted)continue
        draft=Math.max(draft,(1-smooth(13,37,d))*(1-smooth(2,6.6,Math.abs(r.lane-o.lane))))
      }
      r.draft=mix(r.draft,draft,.022)
    }
    for(const rival of this.rivals)rival.control(this.grid)
    if(!parked(this))this.advance(input,!this.result)
    for(const d of this.rivals)if(!parked(d.car))d.car.advance(d.command,false)
    for(let i=0;i<this.grid.length;i++){
      const a=this.grid[i]
      if(parked(a))continue
      for(let j=i+1;j<this.grid.length;j++){
        const b=this.grid[j]
        const r=a.rover,o=b.rover,priorR=r.shock,priorO=o.shock
        if(parked(b)||r.ghosted||o.ghosted||!bump(r,o))continue
        const key=i*4+j
        r.locate();o.locate()
        if(this.lastRub[key]+.45<r.time){
          r.rubs++;o.rubs++
        }
        this.lastRub[key]=r.time
        // Door contact costs momentum. Only a violent hit into a wreck
        // or the wall retires a driver.
        if(!a.wreck&&!b.wreck){
          r.shock=Math.max(priorR,Math.min(r.shock,4.8))
          o.shock=Math.max(priorO,Math.min(o.shock,4.8))
        }
      }
      a.score()
    }
  }
}
