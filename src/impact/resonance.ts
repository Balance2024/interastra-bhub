// Instrument sonification, never a pressure wave through space. Every
// envelope follows encounter time, including after tab suspension or mute.
export function resonance(output:GainNode){
  const ctx=output.context
  const sources:AudioScheduledSourceNode[]=[]
  const gain=(to:AudioNode,level=1,pan=0)=>{
    const mix=ctx.createGain()
    mix.gain.value=level
    if(pan){
      const p=ctx.createStereoPanner()
      p.pan.value=pan
      mix.connect(p).connect(to)
    }else mix.connect(to)
    return mix
  }
  const group=gain(output,0)
  const sky=gain(group,0),foundation=gain(group,0),halo=gain(group,0),wake=gain(group,0)
  const ramp=(param:AudioParam,value:number,duration=.11)=>param.setTargetAtTime(value,ctx.currentTime,duration)
  const rise=(t:number,a:number,b:number)=>{
    const x=Math.max(0,Math.min(1,(t-a)/(b-a)))
    return x*x*(3-2*x)
  }
  function spectrum(...harmonics:number[]){
    const sine=new Float32Array([0,...harmonics])
    return ctx.createPeriodicWave(new Float32Array(sine.length),sine)
  }
  function tone(hz:number,vol:number,pan:number,bus:GainNode,wave?:PeriodicWave){
    const node=ctx.createOscillator()
    if(wave)node.setPeriodicWave(wave)
    node.frequency.value=hz
    node.connect(gain(bus,vol,pan))
    node.start()
    sources.push(node)
    return node.frequency
  }
  const noise=ctx.createBuffer(1,Math.round(ctx.sampleRate*5.27),ctx.sampleRate)
  const buffer=noise.getChannelData(0)
  let seed=2714
  for(let k=0;k<buffer.length;k++)buffer[k]=(seed=seed*16807%2147483647)/1073741824-1
  function band(hz:number,q:number,level:number,pan:number,bus:GainNode){
    const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter()
    src.buffer=noise;src.loop=true
    filter.type='bandpass';filter.frequency.value=hz;filter.Q.value=q
    src.connect(filter).connect(gain(bus,level,pan))
    src.start(0,1.74*(1+pan))
    sources.push(src)
    return filter.frequency
  }

  // Closely spaced partials are audible even on small speakers. The
  // fracture signal splits into a pair as the plates open on either side.
  const alloy=spectrum(1,.52,.28,.093,.107,.051,.02)
  const flyby=[tone(55,.054,-.45,sky,alloy),tone(55.36,.053,.45,sky,alloy),
    tone(82.52,.023,-.27,sky),tone(110,.018,.17,sky)]
  // Meridian's proximity tone pans from the incoming side. Its low
  // harmonics fall through the first chord as the range opens up.
  const bearing=ctx.createStereoPanner()
  bearing.connect(group)
  const passage=gain(bearing,0)
  const undertone=tone(55,.094,0,passage,spectrum(1,.51,.22,.114,.083,.048,.025))
  const overtone=tone(110,.031,0,passage,alloy)
  const grain=band(158,1.48,.63,0,passage)
  const breath=band(670,1.31,.123,0,passage)
  const air=[band(560,2.61,.14,-.85,wake),band(610,2.53,.15,.85,wake)]
  const faults=[-1,1].map(side=>{
    const bus=gain(group,0,side*.69)
    return {bus,body:band(180,1.07,1.08,0,bus),edge:band(450,1.45,.21,0,bus)}
  })
  const releases=[[-5.46,-4.28,-2.84,-1.93],[-5.24,-4.01,-3.77,-2.36]]
  const bass=tone(61,.155,0,foundation,alloy)
  const shell=tone(121,.051,.1,foundation)
  const pulse=band(123,.95,1.22,0,foundation)
  band(237,1.23,.37,-.78,foundation)
  band(173,.96,.39,.78,foundation)
  const shimmer=[tone(110,.021,.54,halo),tone(110.23,.022,-.54,halo),
    tone(164.81,.014,.67,halo),tone(165.16,.014,-.67,halo),tone(246.94,.007,.1,halo)]
  band(329,4,.089,.5,halo)
  band(441,5,.082,-.5,halo)

  // Optional original score. Two alternating string sections overlap
  // across the changes. Drop to silence before contact, then leave the
  // high line hanging above a sustained D as the surface disappears.
  function score(){
    const room=gain(group,0)
    const stage=gain(room,1.13)
    const space=ctx.createConvolver()
    const tail=ctx.createBuffer(2,Math.round(ctx.sampleRate*3.24),ctx.sampleRate)
    for(let j=0;j<2;j++){
      const channel=tail.getChannelData(j)
      for(let i=0;i<channel.length;i++){
        const t=i/ctx.sampleRate
        channel[i]=buffer[i+j*ctx.sampleRate]*rise(t,.023,.095)*Math.exp(-2.01*t)
      }
    }
    space.buffer=tail
    const roll=ctx.createBiquadFilter()
    roll.frequency.value=2800
    stage.connect(roll).connect(space).connect(gain(room,.51))
    const bow=spectrum(1,.61,.315,.27,.19,.09,.12,.096,.082,.036,.05,.024,.018,.014)
    const veil=spectrum(1,.32,.129,.06,.033,.013,.009)
    // Start, crest, release, end, level and notes from bass to soprano.
    const bars=[
      [-43,-27,-21,-15,.52,38,45,52,64,69],
      [-22,-16,-14,-8,.53,34,45,53,62,72],
      [-14,-9,-7,-3,.64,31,46,53,62,69],
      [-8,-3,-1.6,-.48,.93,33,45,52,58,76],
      [.54,3.3,9.2,17,.99,38,45,53,64,69],
      [9.8,17,20,28,.86,34,41,50,57,65],
      [19.5,26,30,38,.71,33,41,48,55,64],
      [29.4,36,41,48,.85,31,43,50,58,69],
      [39,46,50,57,.91,34,41,53,60,74],
      [49,56,61,69,.69,36,43,52,55,74],
      [60,67,70,79,.62,38,45,52,57,69]
    ]
    const sections=[-1,1].map(direction=>{
      const swell=gain(stage,0)
      const voices=[.055,.035,.031,.026,.021].map((volume,i)=>{
        const pan=direction*[-.16,.33,-.57,.38,-.74][i]
        const wave=i<3?bow:veil
        return [tone(110,volume,pan,swell,wave),tone(110,volume*.76,-.73*pan,swell,wave)]
      })
      return {swell,voices}
    })
    // A sparse glass motif. Inharmonic partials die away faster than
    // the fundamental. Alternate sides so each strike can ring out.
    const bells=[-.43,.4].map(side=>{
      const body=gain(stage,0,side),edge=gain(stage,0,-side)
      return {body,edge,hz:tone(440,.026,0,body),pair:tone(441,.012,0,body),
        high:tone(880,.009,0,edge),rim:tone(1770,.004,0,edge)}
    })
    const line=[[-24.5,76],[-20.4,74],[-15.1,69],[12,81],[18.5,76],[22.1,74],
      [32.6,77],[37.1,69],[44.7,74],[48.5,72],[56.1,79],[62,76],[67.8,74]]
    return (t:number,enabled:boolean,silence:number)=>{
      ramp(room.gain,enabled?silence:0,.053)
      for(const [i,bell] of bells.entries()){
        const note=line.find(([a],j)=>j%2===i&&t>=a-.15&&t<a+7.7)
        if(!note){ramp(bell.body.gain,0);ramp(bell.edge.gain,0);continue}
        const age=t-note[0],hz=440*2**((note[1]-69)/12)
        ramp(bell.hz,hz,.01)
        ramp(bell.pair,hz*1.0021,.01)
        ramp(bell.high,hz*2.006,.01)
        ramp(bell.rim,hz*4.039,.01)
        const amplitude=rise(age,0,.18)*(1-rise(age,5.2,7.6))*(t>0?1:.61)
        ramp(bell.body.gain,amplitude*Math.exp(-age*.48),.057)
        ramp(bell.edge.gain,amplitude*Math.exp(-age*1.36),.032)
      }
      for(const [i,section] of sections.entries()){
        const bar=bars.find(([a,,,d],j)=>j%2===i&&t>=a&&t<=d)
        if(!bar){
          ramp(section.swell.gain,0,.04)
          continue
        }
        const [a,b,c,d,level,...notes]=bar
        ramp(section.swell.gain,level*rise(t,a,b)*(1-rise(t,c,d)),.087)
        for(const [k,[l,r]] of section.voices.entries()){
          const hz=440*2**((notes[k]-69)/12)
          const bend=.0011+.00082*Math.cos(t*(.37+k*.14)+k)
          ramp(l,hz*(1-bend),.036)
          ramp(r,hz*(1.0011+bend),.036)
        }
      }
    }
  }

  let last=-1,strings:ReturnType<typeof score>|undefined
  function update(t:number,range:number,side:number,music:boolean,main:number,runIn=43){
    if(ctx.currentTime-last<.022)return
    last=ctx.currentTime
    const close=rise(t,-21,-1)
    const silence=1-rise(t,-.93,-.24)
    const reverb=Math.max(0,t-main-.78)
    const attack=rise(reverb,0,.17)
    const swell=attack*Math.exp(-reverb*.12)
    const depth=rise(t,4,18)*(1-rise(t,34,73))
    ramp(group.gain,rise(t,-runIn,-runIn+5)*(1-rise(t,68,79)),.061)
    const transit=rise(range,42,282)
    const weight=rise(t+runIn,.78,3.28)*(1-rise(range,109,421))
    ramp(passage.gain,weight,.113)
    ramp(bearing.pan,side*(-.64+.82*transit),.16)
    const root=36.71+18.29*(1-transit)
    ramp(undertone,root,.113)
    ramp(overtone,2.01*root+.28,.131)
    ramp(grain,88+119*(1-transit),.13)
    ramp(breath,286+731*(1-transit),.147)
    ramp(sky.gain,(.43+.83*close)*silence,.053)
    const pitch=1+.52*close
    const detune=.023*(1-close)
    for(const [i,freq] of flyby.entries())ramp(freq,55*pitch*[1,1.004+detune,1.498,2.005][i])
    ramp(wake.gain,rise(t,-14,-1.1)*silence+.36*swell,.06)
    const filter=470+1350*rise(range,410,1060)
    ramp(air[0],filter)
    ramp(air[1],filter*1.09)
    for(const [i,{bus,body,edge}] of faults.entries()){
      const left=i===(side>0?0:1)
      const peaks=releases[left?0:1]
      let stress=0
      for(const [k,when] of peaks.entries()){
        const dt=Math.max(0,t-when)
        stress+=rise(dt,0,.04+.11*k)*Math.exp(-dt*(.94+.45*k))*(.53+.28*Math.sin(when*6))
      }
      ramp(bus.gain,(stress+.44*rise(t,-11,-.91))*silence+1.09*attack*Math.exp(-reverb*.67),.026)
      ramp(body,106+stress*122+147*attack*Math.exp(-reverb*1.34),.057)
      ramp(edge,391+stress*620+356*rise(t,-10,-2)+722*attack*Math.exp(-reverb*1.14),.041)
    }
    // Leave a pocket of silence at first light before the instrument's
    // response. Bend through the octave into a slow, dark interference.
    ramp(foundation.gain,swell*(1+.52*Math.exp(-reverb*2))+.35*depth*(.84+.16*Math.cos(.42*t))*(music?.68:1),.035)
    const hz=36.708+45*Math.exp(-reverb*3.05)+2.6*Math.exp(-reverb*.21)
    ramp(bass,hz,.049)
    ramp(shell,2.004*hz,.047)
    ramp(pulse,66+142*Math.exp(-reverb*.73)+14*Math.cos(t*.69),.08)
    const fall=rise(t,11,63)
    ramp(halo.gain,rise(t,1.4,9)*(1-rise(t,46,78))*(.76+.19*Math.sin(t*.312)),.35)
    for(const [i,freq] of shimmer.entries()){
      ramp(freq,[110,110.23,164.81,165.16,246.94][i]*(1-fall*(music?0:.109)),.36)
    }
    if(music)strings??=score()
    // Extend the first swell over the longer high-orbit approach.
    // The closing notes and the impact still use event time.
    const beat=t< -27?-27+(t+27)*16/(runIn-27):t
    strings?.(beat,music,silence+attack)
  }
  return {output,update,dispose(){
    ramp(group.gain,0,.031)
    for(const node of sources)node.stop(ctx.currentTime+.34)
    sources[0].onended=()=>group.disconnect()
  }}
}
