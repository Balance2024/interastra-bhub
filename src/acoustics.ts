// A small pressure compartment with absorptive side panels. First returns
// follow the distance from the desk via the centre sill, the ceiling and
// the side bulkheads. Add a short diffuse tail behind the discrete returns.
// All material is generated in memory once after the pilot boards.
export function cabinResponse(ctx:AudioContext,output:AudioNode){
  const rate=ctx.sampleRate
  const response=ctx.createBuffer(2,Math.round(rate*.193),rate)
  const reflections=[
    [1.74,2.13,.087],[2.93,2.88,.096],[4.15,4.91,.123],[6.74,5.69,.051],
    [7.27,8.41,.064],[10.76,9.14,.037],[13.95,13.44,.019],[17.67,18.92,.013]
  ]
  let seed=438
  for(let c=0;c<2;c++){
    const p=response.getChannelData(c)
    for(let j=Math.round(.011*rate);j<p.length;j++){
      const dt=j/rate-.011
      seed=seed*16807%2147483647
      p[j]=(seed/2147483647-.5)*.016*(1-Math.exp(-226*dt))*Math.exp(-32*dt)
    }
    for(const entry of reflections){
      const i=Math.round(entry[c]/343*rate)
      p[i]+=entry[2]*.62;p[i+1]+=entry[2]*.28;p[i+2]+=entry[2]*.1
    }
  }
  const wall=ctx.createConvolver()
  const damping=ctx.createBiquadFilter()
  wall.normalize=false;wall.buffer=response
  damping.type='lowpass';damping.frequency.value=3260;damping.Q.value=-2
  wall.connect(damping).connect(output)
  return wall
}

// Slow, original suspended chords. Adjacent voices overlap and tails move
// out slightly in stereo. Activation never schedules an entire concert
// ahead of play. One new chord is queued only while the score is audible.
export function horizonScore(ctx:AudioContext,bus:AudioNode){
  const chords=[
    [45,52,59,64],[42,49,57,61],[38,45,52,61],[40,47,54,59],
    [45,52,56,64],[43,50,57,62],[38,45,54,64],[40,47,56,59],
    [42,49,57,64],[45,52,59,61],[38,45,52,57],[43,50,59,64],
    [47,54,61,66],[42,49,57,64],[38,45,52,61],[40,47,57,59]
  ]
  const melody=[76,73,69,71,76,74,69,68,73,71,69,74,78,76,73,71]
  let seed=559,bar=0,next=0,previous=0
  const random=()=> (seed=seed*16807%2147483647)/2147483647
  function voice(note:number,t:number,level:number,side:number,accent=false){
    const freq=440*2**((note-69)/12)
    const attack=accent?.074:4.5+random()*2.3
    const hold=accent?.12:attack+1.27
    const tail=accent?9.1:14.62
    const wave=ctx.createGain(),pan=ctx.createStereoPanner()
    wave.connect(pan).connect(bus)
    pan.pan.setValueAtTime(side,t)
    pan.pan.linearRampToValueAtTime(-.39*side,t+hold+tail)
    const env=wave.gain
    env.setValueAtTime(0,t)
    env.linearRampToValueAtTime(level,t+attack)
    env.linearRampToValueAtTime(level*.831,t+hold)
    env.setTargetAtTime(0,t+hold,tail*.148)
    env.setValueAtTime(0,t+hold+tail)
    // Paired slightly detuned strings with an overtone in the glass voice.
    for(const [k,v] of (accent?[[1,.71],[2.001,.15],[3.007,.049],[4.01,.014]]:[[1,.678],[1.00138,.312],[2.0006,.169]])){
      const source=ctx.createOscillator(),amp=ctx.createGain()
      source.frequency.value=freq*k;amp.gain.value=v
      source.connect(amp).connect(wave)
      source.start(t);source.stop(t+hold+tail+.01)
    }
  }
  return (t:number,enabled:boolean,settle=0)=>{
    // Answer the launch chime in the current chord as the drive quiets.
    // Changing cameras or unmuting during the tail cannot retrigger it.
    if(enabled&&previous<.2&&settle>=.2){
      const chord=chords[Math.max(0,bar-1)%chords.length]
      voice(chord[2]+12,t+.022,.015,-.36,true)
      voice(chord[3]+12,t+.69,.011,.34,true)
    }
    previous=settle
    if(!enabled||t<next)return
    const idx=bar%chords.length,chord=chords[idx]
    for(const [i,note] of chord.entries()){
      voice(note,t+.081+random()*1.7,[.022,.019,.016,.014][i],i%2?.461:-.51)
    }
    if(bar%4===1||bar%4===2){
      const when=t+2.7+random()*3.3
      voice(melody[idx],when,.011,-.315,true)
      if(bar%4===2)voice(chord[3]+12,when+1.9,.0075,.41,true)
    }
    next=t+9.4+random()*2.2
    bar++
  }
}
