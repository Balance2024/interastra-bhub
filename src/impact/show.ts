import {MathUtils as M,type Vector3 as V,type Vector4,type Quaternion,type PerspectiveCamera,type WebGLRenderer} from 'three'
import {bodies,type Flight} from '../flight.ts'
import type {ExteriorPose} from '../pointing.ts'
import {encounter,aftermath} from './event.ts'
import {frameExterior,frameSeat} from './camera.ts'
import {impactRender,type WeatherLayers} from './render.ts'
import {asteroidShape} from './stone.ts'
import {resonance} from './resonance.ts'
import './show.css'

interface Playback {
  leave:()=>void
  again:()=>void
  mute:()=>void
  support?:()=>void
  score:boolean
}

export function watchImpact(f:Flight,renderer:WebGLRenderer,mount:Quaternion,layers:WeatherLayers,playback:Playback){
  // Allocate the event once per showing. No additional animation loop,
  // ephemeris, flight clone, stored hazard or third camera.
  const orbit=f.anchor!
  const shape=asteroidShape()
  const plan=()=>encounter(orbit,f.t,shape.pieces)
  let scenario=plan()
  let sample=scenario.update(f.t,f.position,1)
  const effects=impactRender(renderer,sample,shape,layers)
  const label=document.createElement('aside')
  label.id='impact'
  label.setAttribute('aria-label','Asteroid impact simulation')
  label.innerHTML=`
    <div class="reading"><span>Simulation</span><b></b><time></time></div>
    <div class="impact-info"><strong>Asteroid impact</strong><span></span></div>
    <div class="impact-audio">
      <button type="button" aria-label="Film score" class="impact-music">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.4 14.7V5l9-2v10M7.4 8l9-2"/><ellipse cx="4.9" cy="15" rx="2.5" ry="1.9"/><ellipse cx="13.9" cy="13" rx="2.5" ry="1.9"/></svg>
        <span>Score</span>
      </button>
      <button type="button" aria-label="Sound" class="impact-volume">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 8h3l5-4v12l-5-4H2Z"/>
          <path class="on" d="M12.8 7a4 4 0 0 1 0 6M15.1 4.4a7.3 7.3 0 0 1 0 11.2"/>
          <path class="off" d="M13.5 7.5l5 5m-5 0 5-5"/></svg>
      </button>
    </div>
    <div class="impact-keys">
      <button type="button" title="Watch again" aria-label="Replay impact simulation" class="impact-replay">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.2 8a7 7 0 1 1 1.4 6.6M3 3v5h5"/></svg>
        <span>Replay</span>
      </button>
      <button type="button" title="Support Interastra" aria-label="Support Interastra" class="impact-support">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 17.2 3.3 10.7a4.3 4.3 0 0 1 6.1-6.1l.6.6.6-.6a4.3 4.3 0 0 1 6.1 6.1Z"/></svg>
        <span>Support</span>
      </button>
      <button type="button" title="End simulation (Esc)" aria-label="End simulation" class="impact-exit">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4l12 12M4 16 16 4"/></svg>
        <span>End</span>
      </button>
    </div>`
  document.body.append(label)
  label.addEventListener('click',e=>{
    if(e.detail&&e.target instanceof Element)e.target.closest('button')?.blur()
  })
  const phase=label.querySelector('b')!,time=label.querySelector('time')!
  const title=label.querySelector<HTMLElement>('.impact-info')!
  const caption=title.querySelector('span')!
  function describe(){
    const altitude=Math.round(orbit.radius-bodies[orbit.body].radius)
    const pass=altitude>450?' \u00a0 / \u00a0 '+altitude.toLocaleString('en-US')+' km orbit':''
    caption.textContent=sample.diameter+' km across \u00a0 / \u00a0 '+sample.speed+' km/s'+pass
  }
  describe()
  const music=label.querySelector<HTMLButtonElement>('.impact-music')!
  const volume=label.querySelector<HTMLButtonElement>('.impact-volume')!
  function score(on:boolean){
    playback.score=on
    music.setAttribute('aria-pressed',String(on))
    music.title=on?'Turn score off':'Play the film score'
  }
  score(playback.score)
  volume.onclick=playback.mute
  music.onclick=()=>score(!playback.score)
  label.querySelector<HTMLButtonElement>('.impact-exit')!.onclick=playback.leave
  label.querySelector<HTMLButtonElement>('.impact-replay')!.onclick=playback.again
  const supportBtn=label.querySelector<HTMLButtonElement>('.impact-support')!
  if(playback.support)supportBtn.onclick=playback.support
  else supportBtn.hidden=true
  let motion=1
  let curtain:HTMLElement|undefined
  let tones:ReturnType<typeof resonance>|undefined
  let unavailable=false
  function listen(output:GainNode|undefined,muted:boolean){
    const active=String(!muted)
    if(volume.getAttribute('aria-pressed')!==active){
      volume.setAttribute('aria-pressed',active)
      volume.title=muted?'Enable sound (M)':'Mute (M)'
      music.disabled=muted
    }
    if(!output||unavailable)return
    try{
      if(tones?.output!==output){tones?.dispose();tones=resonance(output)}
      tones.update(sample.age,sample.rock.distanceTo(sample.origin),sample.side,playback.score,sample.main,sample.runIn)
    }catch{unavailable=true;tones?.dispose();tones=undefined}
  }
  function update(attitude:Quaternion,hidden:boolean,inside:boolean,strength:number){
    if(orbit!==f.anchor||f.t-scenario.epoch>=aftermath+12)return false
    motion=strength
    const {age,direction}=scenario.update(f.t,f.position,motion)
    attitude.copy(direction)
    // Close on the aftermath. Preserve it all the way to black instead
    // of dissolving the scar back into a visibly undamaged planet.
    if(age>=aftermath+9.4){
      if(!curtain){
        curtain=document.createElement('div')
        curtain.id='impact-close'
        document.body.append(curtain)
      }
      curtain.style.opacity=String(M.smootherstep(age,aftermath+9.4,aftermath+11.93))
    }
    label.hidden=hidden
    const stage=sample.phase
    if(stage!==phase.textContent)phase.textContent=stage
    if(sample.time!==time.textContent)time.textContent=sample.time
    if(!title.hidden){
      title.style.opacity=String(M.smoothstep(age+sample.runIn,.42,1.8)*(1-M.smoothstep(age+sample.runIn,5.4,7)))
      title.hidden=age+sample.runIn>=7
    }
    label.classList.toggle('finale',age>=aftermath)
    label.classList.toggle('seat',inside)
    return true
  }
  function exterior(eye:PerspectiveCamera,view:ExteriorPose,scale:number){
    frameExterior(eye,view,scale,sample,motion,mount)
  }
  function seated(eye:PerspectiveCamera,scale:number){
    frameSeat(eye,scale,sample.age-sample.main,motion)
  }
  function illuminate(attitude:Quaternion,inside:boolean){
    const {entry,flash,origin,emitter,toWorld}=sample,age=sample.age-sample.main
    const tint=age<0?0xffb478:age<2?0xffe3bd:0xff792f
    const position=emitter.clone().sub(origin).applyQuaternion(toWorld)
      .applyQuaternion(attitude.clone().invert()).normalize()
    const hot=entry*2+flash*(3+motion*14)+M.smoothstep(age,0,4)*(6.8*Math.exp(-age*.032)+.6)
    return {position,tint,power:hot*(inside?.84:1)}
  }
  return {
    update,exterior,seated,illuminate,listen,field:effects.clouds,
    get sample(){return sample},
    get transmission(){return sample.transmission},
    get sun(){return sample.daySun},
    replay(){
      // The orbit has advanced since the last showing. Solve a new
      // encounter, retaining the rock, event shaders and sound graph.
      scenario=plan()
      sample=scenario.update(f.t,f.position,motion)
      effects.restart(sample)
      describe()
      title.hidden=false
      curtain?.remove()
      curtain=undefined
    },
    weather(light:Vector4,tint:V,wave:Vector4,track:V){
      track.copy(sample.cloudTrack)
      wave.copy(sample.cloudWave)
      const {source,age,entry,flash,main}=sample,t=Math.max(0,age-main)
      const warmth=M.smoothstep(t,0,23)
      const power=entry*27900+M.smoothstep(t,0,.52)*(174000*Math.exp(-t*.013)+187000*Math.exp(-t*.109))
      light.set(source.x,source.y,source.z,power+flash*265000*(.08+.92*motion))
      tint.set(1,.565-.23*warmth,.312-.194*warmth)
    },
    prepare(camera:PerspectiveCamera,detail:0|1|2,offset:V){
      effects.prepare(camera,320/f.position.length(),detail,offset)
    },
    paint(camera:PerspectiveCamera,detail:0|1|2){
      effects.paint(camera,detail,motion)
    },
    dispose(){
      if(curtain){
        const layer=curtain
        const end=layer.animate([{opacity:layer.style.opacity},{opacity:0}],{duration:850,fill:'forwards'})
        end.onfinish=end.oncancel=()=>layer.remove()
      }
      label.remove()
      effects.dispose()
      tones?.dispose()
    }
  }
}
export type Impact=ReturnType<typeof watchImpact>
