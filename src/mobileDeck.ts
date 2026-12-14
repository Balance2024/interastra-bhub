import * as T from 'three'
import {parts,deep} from './ship.ts'
import {chamfer} from './metalwork.ts'
import {panel,rubber} from './pedestal.ts'
import {screen} from './instruments.ts'
import type {AudioState} from './sound.ts'

// The chart and the two illuminated keycaps use the same engraved symbols.
export const cameraPath='M2 7Q2 5 4 5H14Q16 5 16 7V17Q16 19 14 19H4Q2 19 2 17Z M16 10L22 6V18L16 14'
const speaker='M2 9H6L12 4V20L6 15H2Z '
export const soundPath=speaker+'M16 8Q20 12 16 16 M19 5Q26 12 19 19'
export const silentPath=speaker+'M16 9L22 15M22 9L16 15'

export function mobileDeck(){
  const frame=parts()
  const keys=(['view','mute'] as const).map((action,i)=>{
    const x=i===1 ? .053 : -.053
    // Recess each switch into the existing sill. Keep the original bridge
    // visible between the caps, with no raised panel around the pair.
    chamfer(frame,deep,x,0,-.01,.097,.065,.035,.006,.003)
    chamfer(frame,panel,x,0,.004,.094,.061,.012,.005,.002)
    chamfer(frame,deep,x,0,.008,.087,.055,.008,.004,.002)
    const cap=parts()
    chamfer(cap,rubber,0,0,.012,.080,.049,.014,.004,.003)
    const key=cap.finish()
    key.position.x=x
    const mark=screen(key,.034,.034,96,96,0,0,.0195)
    const material=mark.mesh.material as T.MeshBasicMaterial
    material.transparent=true
    material.depthWrite=false
    frame.group.add(key)
    return {action,key,mark,pressed:-Infinity}
  })
  const group=frame.finish()
  group.position.set(0,-.367,-.819)
  group.rotation.x=-.46
  function engrave(i:number,path:string,color:string){
    const {c,texture}=keys[i].mark
    c.setTransform(4,0,0,4,0,0)
    c.clearRect(0,0,24,24)
    c.strokeStyle=color;c.lineJoin=c.lineCap='round';c.lineWidth=1.85
    c.stroke(new Path2D(path))
    texture.needsUpdate=true
  }
  engrave(0,cameraPath,'#dcc7a6')
  let previous:AudioState|undefined
  function update(state:AudioState,height:number,now:number){
    const scale=T.MathUtils.clamp(Math.sqrt(500/height),.53,1.28)
    group.scale.set(scale,scale,1)
    if(state!==previous){
      previous=state
      engrave(1,state==='playing'?soundPath:silentPath,
        state==='playing'?'#e2c397':state==='failed'?'#ff7552':'#e59961')
    }
    for(const k of keys)k.key.position.z=-.004*Math.max(0,1-(now-k.pressed)/180)**2
  }
  function press(action:string){
    const k=keys.find(k=>k.action===action)
    if(k)k.pressed=performance.now()
  }
  return {group,keys,update,press}
}
