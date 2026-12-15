import {PerspectiveCamera,Vector3} from 'three'
import {basinFloor,field,gradient,rampStart,runway} from './basin.ts'
import {mix,smooth} from './terrain.ts'

const up=new Vector3(0,1,0)
// Keep heading fixed through the slalom. Ease out of the ramp after
// launch, then pan across the planetary disc as the basin opens up.
export function shotCamera(eye:PerspectiveCamera,location:Vector3,airtime:number,narrow:number,reduced:boolean,power:number,replay:boolean,layout=0){
  eye.clearViewOffset()
  const s=-location.z,pits=field(layout).craters
  const clearance=Math.max(0,location.y-basinFloor(location.x,s,pits)-1)
  const flight=smooth(0,3.25,airtime)
  const sailing=flight*smooth(2,185,clearance)
  const orbit=reduced?0:sailing
  const climb=smooth(rampStart-110,-120,s)*(1-smooth(0,176,s))
  const rising=gradient(s)*(1-smooth(0,198,s))
  const shoulder=1-smooth(.5,.84,eye.aspect)
  const slide=orbit*(.5+.5*Math.sin(airtime*.213-.5))
  const yaw=replay?mix(-1.24,-.51,slide):-(.48-.31*narrow)*slide
  const dist=(replay?10.3:13.34)+3.5*narrow+2.13*shoulder+orbit*(replay?2.28:1.37)+power*.97
  const ground=4.95+1.6*narrow+shoulder*1.66
  const airborne=dist*(.171+.104*narrow)+slide*.44
  const height=mix(ground,airborne,sailing)-rising*dist*.81
  eye.fov=(replay?52:60)+narrow*18+(reduced?0:power*5.7-orbit*7.5)
  eye.position.set(0,height-(replay?1.93:0),dist).applyAxisAngle(up,yaw).add(location)
  // Dampen sharp vertical motion over the crater edges. The camera never
  // drops into a hole with the suspension or looks back at an obstacle.
  if(s< -25)eye.position.y=mix(eye.position.y,runway(s)+height+1,.72)
  eye.position.y=Math.max(eye.position.y,basinFloor(eye.position.x,-eye.position.z,pits)+1.36)
  const angle=Math.atan2(location.y-eye.position.y,dist)
  const framing=replay?.06:mix(.218+.061*narrow-.043*climb,.167+.071*narrow,sailing)
  eye.rotation.set(angle+framing,yaw,0,'YXZ')
}
