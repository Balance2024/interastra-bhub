import {type Rover} from './physics.ts'
import {JetRover} from './moonshot.ts'
import {ArcadeRover} from './arcade.ts'
import {clamp,random} from './terrain.ts'

// Interior transducers only. Four hub motors, gear mesh, the rolling
// suspension and the two chassis rails conduct through the pressure shell.
function hardware(ctx:AudioContext){
  const master=ctx.createGain()
  master.gain.value=0
  const limiter=ctx.createDynamicsCompressor()
  limiter.threshold.value=-14;limiter.ratio.value=3;limiter.attack.value=.007
  limiter.release.value=.19
  master.connect(limiter).connect(ctx.destination)
  const rng=random(9272)
  const dust=ctx.createBuffer(1,Math.floor(ctx.sampleRate*2.4),ctx.sampleRate)
  const samples=dust.getChannelData(0)
  for(let i=0;i<samples.length;i++)samples[i]=rng()*2-1
  const stereo=(pan:number)=>{
    const p=ctx.createStereoPanner()
    p.pan.value=pan;p.connect(master);return p
  }
  function band(frequency:number,q:number){
    const filter=ctx.createBiquadFilter()
    filter.type='bandpass'
    filter.frequency.value=frequency;filter.Q.value=q
    return filter
  }
  function voice(frequency:number,channel:number,quality=0){
    const g=ctx.createGain()
    g.gain.value=0;g.connect(stereo(channel))
    if(quality){
      const n=ctx.createBufferSource(),f=band(frequency,quality)
      n.buffer=dust;n.loop=true;n.connect(f).connect(g)
      n.start(0,rng()*dust.duration)
      return {f:f.frequency,a:g.gain}
    }
    const o=ctx.createOscillator()
    o.type='sine';o.frequency.value=frequency;o.connect(g);o.start()
    return {f:o.frequency,a:g.gain}
  }
  const low=voice(70,-.08),motor=voice(170,.11),gear=voice(331,-.13)
  const left=voice(128,-.51,.81),right=voice(122,.51,.81),chips=voice(1160,.18,1.21)
  const hum=voice(51,0)
  const port=voice(189,-.51,.63),starboard=voice(213,.51,.66),turbine=voice(96,0)
  const grind=voice(300,-.12,1.9),coil=voice(220,.08)
  function boost(){
    pluck(144,379,.078,.54,-.24)
    pluck(375,1117,.122,.61,.26,.016,true)
    pluck(220,580,.033,.44,.1,.052)
  }
  function pluck(start:number,end:number,amp:number,duration:number,pan=0,delay=0,noise=false){
    const t=ctx.currentTime+delay,g=ctx.createGain()
    const output=stereo(pan)
    g.connect(output)
    g.gain.setValueAtTime(.00001,t)
    g.gain.linearRampToValueAtTime(amp,t+.006)
    g.gain.exponentialRampToValueAtTime(.00001,t+duration)
    let node:AudioBufferSourceNode|OscillatorNode
    if(noise){
      const buf=ctx.createBufferSource(),filter=band(start,.9)
      buf.buffer=dust;filter.frequency.setValueAtTime(start,t)
      filter.frequency.exponentialRampToValueAtTime(end,t+duration)
      buf.connect(filter).connect(g)
      node=buf
    }else{
      const osc=ctx.createOscillator()
      osc.frequency.setValueAtTime(start,t)
      osc.frequency.exponentialRampToValueAtTime(end,t+.7*duration)
      osc.connect(g);node=osc
    }
    node.onended=()=>{node.disconnect();g.disconnect();output.disconnect()}
    node.start(t);node.stop(t+duration+.01)
  }
  function sound(on:boolean){
    master.gain.setTargetAtTime(on?.61:0,ctx.currentTime,.022)
  }
  function strike(speed:number,pan:number){
    const f=clamp(speed/8,.14,1)
    pluck(117,34,.51*f,.62,pan)
    pluck(303,71,.82*f,.44,pan,.005,true)
    pluck(1906,245,.38*f,.27,-pan,.038,true)
    pluck(207,83,.14*f,.33,-pan,.096)
    pluck(790,157,.23*f,.32,pan,.17,true)
  }
  function ready(){
    pluck(330,331,.093,.35,-.15)
    pluck(494,496,.091,.48,.17,.094)
  }
  function finish(good:boolean){
    if(good){
      pluck(554,554,.081,.56,-.14)
      pluck(830,831,.064,.78,.19,.12)
    }else pluck(269,191,.087,.71)
  }
  function drive(r?:Rover){
    const t=ctx.currentTime
    const channel=(v:ReturnType<typeof voice>,gain:number,hz:number,slew=.07)=>{
      v.a.setTargetAtTime(r?gain:0,t,slew)
      v.f.setTargetAtTime(hz,t,.052)
    }
    const wheels=r?.wheels
    const spin=wheels?Math.abs(wheels.reduce((acc,w)=>acc+w.spin,0)*.25):0
    const motoring=!r||r.disabled?0:r.contacts?Math.abs(r.throttle):Math.abs(r.wheelDrive)/195
    const roll=r?clamp(r.speed/24)*(r.hullContact?1:r.contacts/4):0
    const load=(i:number)=>wheels?clamp((wheels[i].normalLoad+wheels[i+2].normalLoad)/1100,0,2):0
    const slip=wheels?clamp(wheels.reduce((acc,w)=>acc+w.slip,0)/12):0
    channel(low,.027*roll+.044*motoring,33+.97*spin)
    channel(motor,.007+.028*motoring+.013*roll,40+4.27*spin)
    channel(gear,.011*motoring,85+8.54*spin)
    channel(left,roll*(.32+.27*load(0)),59+spin*2.3,.041)
    channel(right,roll*(.32+.27*load(1)),61+spin*2.3,.041)
    channel(chips,roll*(r?.hullContact?.39:.031+.136*slip),474+18*spin)
    const racer=r instanceof ArcadeRover&&!r.disabled?r:undefined
    const slide=Math.abs(racer?.slide??0)
    const drive=racer?.surge??0
    channel(grind,roll*slide*.25,234+slide*412,.11)
    channel(coil,drive*.029,161+spin*2.26+drive*64)
    const thrust=r instanceof JetRover&&!r.disabled?r.thrust:racer?.thrust??0
    channel(port,thrust*.31,151+thrust*271,.034)
    channel(starboard,thrust*.29,175+thrust*244,.034)
    channel(turbine,thrust*.093,51+thrust*57+.194*spin,.057)
    channel(hum,.02,49.8)
  }
  return {drive,sound,strike,ready,finish,boost}
}

export class AudioBus {
  enabled=true
  private ctx?:AudioContext
  private mix?:ReturnType<typeof hardware>
  private impact=-1
  private boostCount=0
  private burning=false
  constructor(){
    try{this.enabled=localStorage.getItem('interastra.rally.silent')!=='yes'}catch{}
  }
  unlock(){
    if(!this.enabled||typeof AudioContext==='undefined')return
    try{
      if(!this.ctx){
        this.ctx=new AudioContext()
        this.mix=hardware(this.ctx)
      }
      if(this.ctx.state==='suspended')void this.ctx.resume().catch(()=>{})
      this.mix?.sound(true)
    }catch{this.enabled=false}
  }
  toggle(){
    this.enabled=!this.enabled
    if(this.enabled)this.unlock()
    this.mix?.sound(this.enabled)
    try{localStorage.setItem('interastra.rally.silent',this.enabled?'no':'yes')}catch{}
  }
  ready(){this.impact=-1;this.burning=false;this.boostCount=0;this.unlock();this.mix?.ready()}
  finish(clean:boolean){if(this.enabled)this.mix?.finish(clean)}
  contact(r:Rover){
    if(r instanceof JetRover||r instanceof ArcadeRover){
      if(r.burning&&this.enabled&&!this.burning&&r.thrust<.38)this.mix?.boost()
      this.burning=r.burning
    }
    if(r instanceof ArcadeRover&&r.boosts!==this.boostCount){
      if(this.enabled&&r.boosts>this.boostCount&&r.boost>0)this.mix?.boost()
      this.boostCount=r.boosts
    }
    const hit=Math.max(r.impact,r.bottomStrike,r.strike)
    if(this.enabled&&hit>1.14&&r.time-this.impact>.215){
      this.impact=r.time
      const left=r.wheels[0].normalLoad+r.wheels[2].normalLoad
      const right=r.wheels[1].normalLoad+r.wheels[3].normalLoad
      const pan=r instanceof ArcadeRover&&r.strike>1?
        ((r.strikePoint.x-r.position.x)*r.path.dn+(r.strikePoint.z-r.position.z)*r.path.dx)*.38:
        .39*(right-left)/Math.max(left+right,1)
      this.mix?.strike(hit,clamp(pan,-.78,.78))
    }
  }
  drive(r?:Rover){this.mix?.drive(r)}
}
