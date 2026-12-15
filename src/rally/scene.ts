import * as T from 'three'
import {Vector3 as V} from 'three'
import {sky,sun,reflection} from './sky.ts'
import {landscape} from './landscape.ts'
import {vehicle} from './rover.ts'
import {wake} from './wake.ts'
import {markers} from './markers.ts'
import {JetRover,RangeCourse} from './moonshot.ts'
import {basinFloor} from './basin.ts'
import {rangeProps} from './basinProps.ts'
import {jets} from './jets.ts'
import {shotCamera} from './shotCamera.ts'
import {circuitProps} from './circuitProps.ts'
import {camber,jumpAt,road,slope,spot,surface} from './circuit.ts'
import {ArcadeRover} from './arcade.ts'
import {type Course} from './contact.ts'
import {field} from './race.ts'
import {defaultStart,type Rover} from './physics.ts'
import {smooth,height,mix} from './terrain.ts'

export type Frame={
  t:number
  station:number
  boost:number
  thrust:number
  rejoinedAt:number
  pos:V
  rot:T.Quaternion
  wheels:{a:number,s:number,d:number}[]
  brake:boolean
  damage?:Rover['scars']
  flight:number
  rivals?:Frame[]
}
export function snapshot(rover:Rover,rivals?:Rover[]):Frame{
  return {
    rivals:rivals?.map(r=>snapshot(r)),
    station:rover.s,boost:rover instanceof ArcadeRover?rover.surge:0,
    thrust:rover instanceof JetRover||rover instanceof ArcadeRover?rover.thrust:0,
    rejoinedAt:rover instanceof ArcadeRover?rover.rejoinedAt:-10,
    t:rover.time,pos:rover.position.clone(),rot:rover.orientation.clone(),
    wheels:rover.wheels.map(w=>({a:w.angle,s:w.steer,d:w.compression})),
    damage:rover.disabled?rover.scars:undefined,
    brake:rover.throttle<-.2,flight:rover.landing?0:rover.flightTime
  }
}
const vertical=new V(0,1,0)
export function chase(eye:T.PerspectiveCamera,location:V,airtime:number,narrow:number,reduced:boolean,w:number,h:number,grid=false){
  eye.clearViewOffset()
  const s=-location.z
  const flight=smooth(0,3.7,airtime)*(1-smooth(149,249,s))
  const landing=smooth(200,262,s)*(1-smooth(321,383,s))
  const climb=smooth(-107,-28,s)*(1-smooth(-26,65,s))
  const ground=.56*(1-smooth(-143,-64,s)+smooth(374,432,s))
  // Tall screens need more room on either side to see a full grid.
  const room=grid?1-smooth(.44,.68,eye.aspect):0
  const camLift=3.19+ground+flight*2.1+narrow*1.5+1.46*landing+room*1.32
  // Fixed world heading on the ground. Only the airborne arc moves
  // the camera around the rover. Steering always belongs to the hubs.
  const yaw=reduced?0:-flight*(.526-.32*narrow)
  const dist=10.85+narrow*4.2+flight*2.7+room*6.7
  eye.fov=53+narrow*22+(reduced?0:flight*3)
  eye.position.set(0,camLift-climb*2.64,dist).applyAxisAngle(vertical,yaw).add(location)
  eye.position.y=Math.max(eye.position.y,height(eye.position.x,-eye.position.z)+1.18)
  const pitch=Math.atan2(location.y-eye.position.y,dist)+.164+flight*.052
  eye.rotation.set(pitch,yaw,0,'YXZ')
  if(!reduced&&flight>0)eye.setViewOffset(w,h,-w*.083*flight*(1-narrow),0,w,h)
}

// Ground heading is a property of the course, independent of the rover's
// nose, velocity and steering wheel. Only the airborne shot orbits the car.
export function circuitChase(eye:T.PerspectiveCamera,location:V,s:number,airtime:number,narrow:number,reduced:boolean,w:number,h:number,boost=0,thrust=0){
  eye.clearViewOffset()
  const jump=jumpAt(s),d=jump?s-jump.lip:0
  const fraction=jump?d/jump.range:0
  const airborne=smooth(0,3.5,airtime)*(1-smooth(.52,.872,fraction))
  const lift=jump?smooth(-jump.run-10,-jump.straight,d)*(1-smooth(-8,82,d)):0
  const land=jump?smooth(.66,.88,fraction)*(1-smooth(1.09,1.26,fraction)):0
  const grade=jump?mix(jump.grade*lift,slope(s-6),smooth(.86,1.02,fraction)):slope(s-6)
  const room=1-smooth(.45,.73,eye.aspect)
  const yaw=-road(s+9).theta-(reduced?0:airborne*(.526-.32*narrow))
  const dist=11.82+4.5*narrow+room*6.22+airborne*4.85
  const rise=4.25+narrow*1.86+room*1.33+land*1.5+airborne*3.9-grade*dist*.81
  eye.fov=54+narrow*21+(reduced?0:airborne*4.8+smooth(0,.78,boost)*1.73+thrust*6.2)
  eye.position.set(0,rise,dist).applyAxisAngle(vertical,yaw).add(location)
  eye.position.y=Math.max(eye.position.y,surface(eye.position.x,-eye.position.z)+1.52)
  const pitch=Math.atan2(location.y-eye.position.y,dist)+.169+airborne*.083
  eye.rotation.set(pitch,yaw,0,'YXZ')
  if(!reduced&&airborne>0)eye.setViewOffset(w,h,-w*.083*airborne*(1-narrow),0,w,h)
}

export async function stage(canvas:HTMLCanvasElement,loop=false,moonshot=false){
  const compact=matchMedia('(pointer:coarse)').matches
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  const render=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  render.debug.onShaderError=(gl,program,vs,fs)=>{
    const clue=[gl.getProgramInfoLog(program),gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs)].filter(Boolean).join(' ')
    throw new Error('Moon Rally shader could not compile. '+clue)
  }
  render.toneMapping=T.ACESFilmicToneMapping
  render.toneMappingExposure=1.19
  render.shadowMap.enabled=true
  render.shadowMap.type=T.PCFShadowMap
  const scene=new T.Scene(),eye=new T.PerspectiveCamera(51,1,.145,12100)
  const earthSky=sky(moonshot)
  const floor=moonshot?basinFloor:loop?surface:height
  const trail=wake(compact,loop,moonshot)
  const ground=landscape(compact,trail.tracks,loop,moonshot),rover=vehicle()
  const burn=moonshot||loop?jets(rover.root):undefined
  const range=moonshot?rangeProps(ground.soil):undefined
  const circuit=loop?circuitProps():undefined
  const posts=range??circuit??markers()
  function markBest(distance:number){
    range?.markBest(distance)
    ground.record.value=Number.isFinite(distance)?distance:0
  }
  const others=moonshot?[]:field.slice(1).map(entry=>vehicle(entry))
  const rivalJets=loop?others.map((car,i)=>jets(car.root,field[i+1].paint)):[]
  const tags=others.map(()=>new V())
  const ambient=new T.HemisphereLight(0xc4dcff,0xfceada,.58)
  const key=new T.DirectionalLight(0xfff3e3,4.9)
  key.castShadow=true
  key.shadow.mapSize.setScalar(compact?1024:2048)
  key.shadow.camera.left=-16;key.shadow.camera.right=16;key.shadow.camera.top=16;key.shadow.camera.bottom=-16
  key.shadow.camera.near=.25;key.shadow.camera.far=335
  key.shadow.normalBias=.015;key.shadow.bias=-.000045;key.shadow.radius=1.55
  key.shadow.camera.updateProjectionMatrix()
  scene.environment=reflection(render)
  scene.environmentIntensity=1.32
  const universe=await earthSky
  scene.add(universe.dome,ambient,key,key.target,ground.root,rover.root,posts.group,trail.points,...others.map(car=>car.root))
  let aspect=1,quality=1,elapsed=0,frames=0
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    const density=Math.min(devicePixelRatio,compact?2:1.8,Math.sqrt((compact?910000:2304000)/(w*h)),3840/Math.max(w,h))*quality
    render.setSize(Math.round(w*density),Math.round(h*density),false)
    aspect=eye.aspect=w/h
  }
  function budget(dt:number){
    if(quality<.74)return
    elapsed+=dt;frames++
    if(elapsed<2.2)return
    if(frames/elapsed<(quality>.95?45:35)){
      quality=quality>.95?.84:.72
      resize()
    }
    elapsed=frames=0
  }
  resize()
  const location=new V(),away=new V(),up=new V(0,1,0)
  const titlePose=new T.Quaternion()
  function wheels(car:typeof rover,a:Frame,b:Frame,alpha:number){
    car.body(b.brake,b.damage,moonshot?0:mix(a.boost,b.boost,alpha))
    for(let i=0;i<4;i++){
      const f=a.wheels[i],t=b.wheels[i]
      car.hubs[i].update(mix(f.d,t.d,alpha),mix(f.s,t.s,alpha),mix(f.a,t.a,alpha))
    }
  }
  const along=new V()
  function placeTag(tag:V,pos:V){
    tag.copy(pos)
    tag.y+=2.36
    const count=Math.floor(eye.position.distanceTo(tag)/3)
    for(let k=1;k<count;k++){
      along.lerpVectors(eye.position,tag,k/count)
      if(along.y<floor(along.x,-along.z)){
        tag.z=2
        return
      }
    }
    tag.project(eye)
  }
  function draw(a:Frame,b:Frame,alpha:number,title:boolean,wall:number,course:Course,untilImpact?:number){
    const m=rover.root
    // A rejoin changes position between ticks. Never fly the camera back
    // through the terrain from the missed landing to the receiver.
    if(a.rejoinedAt!==b.rejoinedAt)a=b
    const now=mix(a.t,b.t,alpha)
    const thrust=mix(a.thrust,b.thrust,alpha)
    location.copy(a.pos).lerp(b.pos,alpha)
    const narrow=1-smooth(.78,1.3,aspect)
    eye.clearViewOffset()
    if(moonshot&&title){
      const tall=aspect<=1
      const glide=reduced?0:Math.sin(wall*.24)
      location.set(0,337,-680)
      m.rotation.set(.137,1.014+.043*glide,-.118,'YXZ')
      eye.fov=tall?64:42
      const share=tall?.71:.455
      const dist=6.66/(aspect*share*2*Math.tan(eye.fov*Math.PI/360))
      eye.position.set(0,1.14+glide*.16,Math.max(dist,8.94)).add(location)
      eye.rotation.set(tall?.027:.022,tall?-.003:-.03,0,'YXZ')
      eye.setViewOffset(canvas.width,canvas.height,-canvas.width*(tall?-.039:.158),canvas.height*(tall?.145:0),canvas.width,canvas.height)
    }else if(title){
      const glide=reduced?0:Math.sin(wall*.16)
      titlePose.setFromAxisAngle(up,2.07)
      if(loop){
        const p=spot(218,9.45)
        location.set(p.x,p.y+.982,-p.n)
        titlePose.premultiply(new T.Quaternion().setFromAxisAngle(along.set(p.dx,0,-p.dn),-Math.atan(camber(p.s))))
      }else location.set(0,height(0,defaultStart)+1.021,-defaultStart)
      m.quaternion.copy(titlePose)
      const portrait=aspect<=1?1:0
      const yaw=-.117-.049*(1-portrait)*(1-smooth(1.4,1.78,aspect))-.04*(1-smooth(350,500,canvas.clientHeight))+glide*.02
      eye.fov=35+27*portrait
      const share=mix(.46,.81,portrait)
      const depth=5.92/(aspect*share*2*Math.tan(eye.fov*Math.PI/360))
      eye.position.set(0,1.365,Math.max(9,depth)).applyAxisAngle(up,yaw).add(location)
      eye.rotation.set(-.0008,yaw,0,'YXZ')
      const w=canvas.width,h=canvas.height
      eye.setViewOffset(w,h,-.199*w*(1-portrait),.197*h*portrait,w,h)
    }else if(moonshot){
      m.quaternion.copy(a.rot).slerp(b.rot,alpha)
      const layout=course instanceof RangeCourse?course.field.layout:0
      ground.craterLayout?.(layout)
      shotCamera(eye,location,mix(a.flight,b.flight,alpha),narrow,reduced,thrust,untilImpact!==undefined,layout)
    }else if(untilImpact!==undefined){
      m.quaternion.copy(a.rot).slerp(b.rot,alpha)
      const flight=mix(a.flight,b.flight,alpha)
      const arc=reduced?0:smooth(.15,5.4,flight)*smooth(1.62,6.8,untilImpact)
      const yaw=reduced?-1.32:-2.16+.66*arc+.86*smooth(.7,10,flight)
      const dist=9.8+arc*10+narrow*5.7
      eye.fov=43+5*arc+narrow*24
      away.set(0,1.12+arc*6.18,dist).applyAxisAngle(up,yaw)
      eye.position.copy(location).add(away)
      eye.position.y=Math.max(eye.position.y,floor(eye.position.x,-eye.position.z)+1.42)
      const pitch=Math.atan2(location.y-eye.position.y,dist)+.037-.137*arc
      eye.rotation.set(pitch,yaw,0,'YXZ')
      eye.setViewOffset(canvas.width,canvas.height,-canvas.width*.074*(1-narrow),0,canvas.width,canvas.height)
    }else{
      m.quaternion.copy(a.rot).slerp(b.rot,alpha)
      if(loop)circuitChase(eye,location,mix(a.station,b.station,alpha),mix(a.flight,b.flight,alpha),narrow,reduced,canvas.width,canvas.height,mix(a.boost,b.boost,alpha),thrust)
      else chase(eye,location,mix(a.flight,b.flight,alpha),narrow,reduced,canvas.width,canvas.height,!!b.rivals)
    }
    m.position.copy(location)
    wheels(rover,a,b,alpha)
    burn?.(title?wall:now,title?(moonshot?.66:0):thrust)
    if(circuit)circuit.gate.visible=title||b.station>34
    posts.update(course,now)
    ground.positions[0].copy(location)
    ground.cars.value=1+(b.rivals?.length??0)
    key.target.position.copy(location)
    key.position.copy(location).addScaledVector(sun,145)
    eye.updateProjectionMatrix();eye.updateMatrixWorld()
    for(let i=0;i<others.length;i++){
      const before=a.rivals?.[i],current=b.rivals?.[i]
      const car=others[i],other=car.root
      other.visible=false
      tags[i].z=2
      if(!before||!current||title)continue
      const previous=before.rejoinedAt===current.rejoinedAt?before:current
      other.position.lerpVectors(previous.pos,current.pos,alpha)
      ground.positions[i+1].copy(other.position)
      const distance=other.position.distanceTo(eye.position)
      if(distance>200)continue
      // A faster rover coming from directly behind must not fill the
      // entire chase view before the two vehicles draw alongside.
      along.copy(other.position).sub(eye.position)
      const depth=along.dot(away.copy(location).sub(eye.position).normalize())
      const across=along.addScaledVector(away,-depth).length()
      if(depth<7&&across<2.65)continue
      other.visible=true
      other.quaternion.copy(previous.rot).slerp(current.rot,alpha)
      wheels(car,previous,current,alpha)
      rivalJets[i]?.(now,mix(previous.thrust,current.thrust,alpha))
      if(distance<90)placeTag(tags[i],other.position)
    }
    trail.points.visible=!title
    trail.draw(now,canvas.height/(2*Math.tan(eye.fov*Math.PI/360)))
    universe.update(eye)
    render.render(scene,eye)
  }
  return {resize,budget,draw,trail,tags,markBest}
}
