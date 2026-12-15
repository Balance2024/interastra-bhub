import * as T from 'three'
import {thrust} from './motion.ts'
import {craft} from './craft.ts'
import {sky,grainTexture} from './sky.ts'
import {iceField} from './ice.ts'
import {motes} from './motes.ts'
import {type Course,type Pose,type Ice,clamp,mix} from './course.ts'
import {ghostHull,fragments} from './effects.ts'
import {strata} from './strata.ts'
import type {Trace,FlightTape} from './recorder.ts'
import {wake} from './wake.ts'

export type Shot={impact?:number,contact?:Ice,ghost?:Trace,replay?:number,calm?:boolean,tape?:FlightTape}

export async function stage(canvas:HTMLCanvasElement){
  const compact=matchMedia('(pointer:coarse)').matches||innerWidth<740
  const render=new T.WebGLRenderer({canvas,powerPreference:'high-performance',alpha:false,antialias:true})
  render.debug.onShaderError=()=>{throw new Error('Could not compile a Saturn Run shader.')}
  const scene=new T.Scene(),eye=new T.PerspectiveCamera(64,1,.75,3000)
  const grain=grainTexture()
  const [world,ship,field]=await Promise.all([sky(grain),craft(grain),iceField(grain,compact)])
  const dust=motes(compact)
  const sheet=strata(grain,compact)
  const trail=wake()
  const ghost=ghostHull(ship.hull.geometry),burst=fragments(compact)
  scene.add(world.pass,sheet.group,field.group,dust.lines,ship.group,ghost.ghost,burst.mesh,burst.flare,trail.mesh)
  const title=new T.Vector3(),tilt=new T.Quaternion(),angles=new T.Euler()
  let aspect=1,quality=1,elapsed=0,frames=0
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    const density=Math.min(devicePixelRatio,compact?2:1.6,Math.sqrt((compact?735000:2090000)/(w*h)),3840/Math.max(w,h))*quality
    render.setSize(Math.round(w*density),Math.round(h*density),false)
    aspect=w/h
    eye.aspect=aspect
    world.uniforms.aspect.value=aspect
  }
  // Only lower the pixel count after sustained slow flight. Menus, startup
  // compilation, pause and video encoding do not count toward the budget.
  function budget(dt:number){
    if(quality<=.68)return
    elapsed+=dt;frames++
    if(elapsed<1.6)return
    if(frames/elapsed<(quality===1?42:29)){
      quality=quality===1?.83:.68
      resize()
    }
    elapsed=frames=0
  }
  resize()
  render.compile(scene,eye)
  function draw(p:Pose,course:Course,time:number,menu:number,shot:Shot={}){
    const {calm,impact=0,contact,replay}=shot
    const hit=contact&&!calm?Math.exp(-impact*5):0
    const orbit=replay===undefined||calm?0:Math.cos(replay*Math.PI)*.27
    const back=contact&&!calm?(1-Math.exp(-2*impact)):0
    const wide=T.MathUtils.smoothstep(aspect,.7,1.38)
    const portrait=aspect<.87
    const boost=thrust(p)
    const phase=p.s%12000
    const shadow=T.MathUtils.smoothstep(phase,6300,7200)*(1-T.MathUtils.smoothstep(phase,9130,9660))
    const flash=T.MathUtils.smoothstep(phase,9200,9600)*(1-T.MathUtils.smoothstep(phase,9600,10400))
    const lean=calm?0:p.vx/188
    const drift=6*Math.sin(p.s*.0000383)+.16*Math.sin(time*.127)*menu
    // A level chase mount leaves Saturn and the ice stable when the pilot banks.
    const roll=hit*.029*Math.sin(impact*52)
    // Frame sustained climbs on desktop and lateral crossings on phones
    // without rotating the view or changing zoom with steering input.
    const vertical=clamp(2*Math.atan(.71/aspect)*180/Math.PI,91,114)
    const flightFov=mix(vertical,71,wide)
    eye.fov=mix(flightFov,mix(83,59,wide),menu)+(calm?0:boost*2.2)-Math.abs(orbit)*15
    eye.updateProjectionMatrix()
    eye.position.set(orbit*57,mix(25,18,wide)+back*3,mix(92,76,wide)+back*12)
    eye.rotation.set(-.082+hit*.023*Math.cos(impact*61),orbit*.7,roll,'YXZ')
    eye.updateMatrixWorld()
    const u=world.uniforms
    u.menu.value=menu
    u.shadow.value=shadow;u.flash.value=flash
    u.drift.value=drift-orbit
    // Translate all scenery into the ship's local frame. The mount never
    // accumulates an offset when the pilot climbs or banks for a long time.
    course.extend(p)
    field.draw(p,course,menu,time,shadow,flash,portrait)
    sheet.draw(p.s+menu*14*Math.sin(time*.15),shadow,canvas.height,menu,p.x,p.y)
    dust.draw(p,time,menu,boost)
    ghost.update(p,eye,shot.ghost)
    burst.draw(p,impact,contact,calm)
    trail.update(p,(.32+boost*.68)*(1-back)*(1-menu),shot.tape,calm)
    const model=ship.group
    const dist=portrait?59:Math.max(46,82/aspect)
    const half=dist*Math.tan(eye.fov*Math.PI/360)
    title.set((portrait?-.025:.343)*aspect*half,(portrait?.17:-.225)*half+Math.sin(time*.38)*.5,-dist)
    title.applyMatrix4(eye.matrixWorld)
    model.position.set(0,0,0).lerp(title,menu)
    model.rotation.set(p.vy*.00172,-p.vx*.00172,-lean*.59,'YXZ')
    angles.set(.31+Math.cos(time*.211)*.046,.654+.085*Math.sin(time*.205),.29+.083*Math.sin(time*.29),'YXZ')
    tilt.setFromEuler(angles)
    model.quaternion.slerp(tilt,menu)
    ship.uniforms.thrust.value=boost
    ship.uniforms.clock.value=time
    ship.uniforms.shadow.value=shadow
    ship.uniforms.impact.value=hit*.61
    render.render(scene,eye)
  }
  return {draw,resize,budget}
}
