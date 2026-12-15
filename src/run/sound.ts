import {speedLimit,thrust} from './motion.ts'
import {type RunEvent,type Pose,clamp} from './course.ts'

// All sounds are generated in the local AudioContext after a pilot gesture.
export class AudioDeck {
  enabled=true
  private context?:AudioContext
  private feed?:MediaStreamAudioDestinationNode
  get stream(){return this.enabled?this.feed?.stream:undefined}
  private main?:GainNode
  private thrusters:OscillatorNode[]=[]
  private wash?:BiquadFilterNode
  private power?:GainNode
  private noise?:AudioBuffer
  private flyby?:GainNode
  private side?:StereoPannerNode
  private pass?:BiquadFilterNode
  constructor(){
    try{this.enabled=localStorage.getItem('interastra.run.mute')!=='1'}catch{}
  }
  unlock(){
    if(!this.enabled||typeof AudioContext==='undefined')return
    try{
      if(!this.context){
        const c=this.context=new AudioContext()
        const mix=this.main=c.createGain()
        mix.gain.value=.44
        const limiter=c.createDynamicsCompressor()
        mix.connect(limiter);limiter.connect(c.destination)
        try{
          this.feed=c.createMediaStreamDestination()
          limiter.connect(this.feed)
        }catch{/* Video capture can still record silent frames. */}
        const power=this.power=c.createGain()
        power.gain.value=0
        power.connect(mix)
        for(const freq of [48,49,94]){
          const osc=c.createOscillator(),amp=c.createGain()
          osc.type=freq>90?'triangle':'sine'
          osc.frequency.value=freq
          osc.connect(amp);amp.gain.value=.17
          amp.connect(power);osc.start()
          this.thrusters.push(osc)
        }
        const src=c.createBufferSource()
        const wind=this.noise=c.createBuffer(1,c.sampleRate*2,c.sampleRate)
        const data=wind.getChannelData(0)
        for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
        src.loop=true;src.buffer=wind
        const filter=this.wash=c.createBiquadFilter()
        filter.type='lowpass';filter.frequency.value=420
        src.connect(filter);filter.connect(power);src.start()
        const pass=this.pass=c.createBiquadFilter()
        pass.type='bandpass';pass.Q.value=.82
        const flyby=this.flyby=c.createGain()
        flyby.gain.value=0
        src.connect(pass);pass.connect(flyby)
        if(typeof c.createStereoPanner==='function'){
          this.side=c.createStereoPanner()
          flyby.connect(this.side);this.side.connect(mix)
        }else flyby.connect(mix)
      }
      if(this.context.state!=='running')void this.context.resume().catch(()=>{})
    }catch{this.enabled=false}
  }
  toggle(){
    this.enabled=!this.enabled
    this.unlock()
    if(this.context&&this.main)this.main.gain.setTargetAtTime(this.enabled?.44:0,this.context.currentTime,.015)
    try{localStorage.setItem('interastra.run.mute',this.enabled?'0':'1')}catch{}
    if(this.enabled)this.tone(480,720,.15,.12)
  }
  drive(p?:Pose){
    const c=this.context
    if(!c||!this.power||!this.wash)return
    const speed=p?.speed??0,boost=p?thrust(p):0
    const bank=p?Math.hypot(p.vx,p.vy):0
    const rush=p?.rush??0
    this.pass?.frequency.setTargetAtTime(270+1050*rush,c.currentTime,.032)
    this.flyby?.gain.setTargetAtTime(rush*rush*.64,c.currentTime,.053)
    if(p&&rush>0)this.side?.pan.setTargetAtTime(p.pan*.88,c.currentTime,.042)
    this.power.gain.setTargetAtTime(speed?.38+boost*.19:0,c.currentTime,.11)
    const f=clamp(speed/speedLimit,0,1)
    this.wash.frequency.setTargetAtTime(320+f*420+boost*600+Math.abs(bank)*4,c.currentTime,.07)
    this.thrusters.forEach((osc,i)=>osc.frequency.setTargetAtTime((44+26*f+boost*5)*(i===2?1.5:1)+i*1.9,c.currentTime,.12))
  }
  private crack(hz:number,length:number,level:number,delay=0){
    const c=this.context
    if(!c||!this.enabled||!this.main||!this.noise)return
    const src=c.createBufferSource(),filter=c.createBiquadFilter(),amp=c.createGain()
    const now=c.currentTime+delay
    src.buffer=this.noise;src.connect(filter);filter.connect(amp);amp.connect(this.main)
    filter.type='bandpass';filter.Q.value=.7
    filter.frequency.setValueAtTime(hz,now)
    filter.frequency.exponentialRampToValueAtTime(hz*.14,now+length)
    amp.gain.setValueAtTime(0,now);amp.gain.linearRampToValueAtTime(level,now+.004)
    amp.gain.exponentialRampToValueAtTime(.0001,now+length)
    src.start(now,delay*2);src.stop(now+length)
  }
  private tone(freq:number,end:number,length:number,level:number,delay=0,wave:OscillatorType='sine'){
    const c=this.context
    if(!c||!this.enabled||!this.main)return
    const osc=c.createOscillator(),amp=c.createGain(),now=c.currentTime+delay
    osc.type=wave
    osc.frequency.setValueAtTime(freq,now)
    osc.frequency.exponentialRampToValueAtTime(end,now+length)
    amp.gain.setValueAtTime(0,now);amp.gain.linearRampToValueAtTime(level,now+.014)
    amp.gain.exponentialRampToValueAtTime(.0001,now+length)
    osc.connect(amp);amp.connect(this.main)
    osc.start(now);osc.stop(now+length)
  }
  cue(event:RunEvent|'start'|'record',chain=0){
    if(event==='record'){
      this.tone(550,554,.29,.11)
      this.tone(660,664,.33,.12,.071)
      this.tone(880,886,.52,.16,.152)
    }else if(event==='skim'){
      const pitch=[440,554,659,880,988,1108][Math.min(5,Math.max(0,chain-1))]
      this.tone(pitch,pitch*1.015,.41,.17)
      this.tone(pitch*1.5,pitch*1.5,.47,.12,.051)
      this.tone(158,50,.39,.36)
    }else if(event==='start'){
      this.tone(94,330,.72,.36,0,'triangle');this.tone(165,660,.65,.16,.1)
    }else if(event==='crash'){
      this.crack(1720,.84,1.2)
      this.crack(7300,.24,.66,.046)
      this.crack(4520,.36,.51,.139)
      this.crack(6800,.17,.25,.262)
      this.tone(124,29,1.1,.89,0,'triangle')
      this.tone(420,42,.53,.15,.015,'sawtooth')
      this.tone(81,39,1.44,.78,.034)
    }
  }
}
