import {clamp,type Point} from './course.ts'

export const pilotKeys=['ArrowLeft','ArrowUp','ArrowDown','ArrowRight','KeyW','KeyA','KeyS','KeyD']

// Limit steering rate, never position. A diagonal has the same speed as a
// straight climb. Scale with the forward rush so gaps remain reachable.
export function steeringRate(speed:number){
  return 39+.44*speed
}
function fly(x:number,y:number,target:Point,dt:number,speed:number){
  const d=dt*steeringRate(speed)/Math.max(1,Math.hypot(x,y))
  target.x+=x*d;target.y+=y*d
}
export function keyboard(keys:Set<string>,target:Point,dt:number,speed:number){
  const held=(a:string,b:string)=>Number(keys.has(a)||keys.has(b))
  const x=held('ArrowRight','KeyD')-held('ArrowLeft','KeyA')
  const y=held('ArrowDown','KeyS')-held('ArrowUp','KeyW')
  if(!x&&!y)return false
  fly(x,y,target,dt,speed)
  return true
}

// A held drag is a floating stick. A full deflection keeps steering with
// the finger still. Slide beyond that point to carry the centre along.
export function drag(w:number,h:number,touch:boolean,screen:Point,held:boolean){
  const radius=clamp(Math.min(w,h)*(touch?.15:.14),46,touch?90:125)
  const sensitivity=192/Math.min(w*.72,h*1.07,940)
  let x=0,y=0,ox=screen.x,oy=screen.y
  function move(px:number,py:number,target:Point){
    if(!held){
      // Small mouse movements still work without clicking. Rest against
      // an edge for continuous travel even on a short trackpad.
      target.x+=(px-ox)*sensitivity
      target.y+=(oy-py)*sensitivity
      ox=px;oy=py
      const edge=(p:number,n:number)=>clamp((p-12)/12,-1,0)+clamp((p-n+12)/12,0,1)
      x=edge(px,w);y=-edge(py,h)
      return
    }
    const dx=px-ox,dy=oy-py,r=Math.hypot(dx,dy)
    // A drag starting near the bezel needs less travel to reach full
    // deflection. Preserve the exact angle, including at a corner.
    const roomX=dx===0?Infinity:(dx>0?w-ox:ox)*r/Math.abs(dx)
    const roomY=dy===0?Infinity:(dy>0?oy:h-oy)*r/Math.abs(dy)
    const reach=clamp(.8*Math.min(roomX,roomY),8,radius)
    const f=clamp((r-2)/(reach-2),0,1)/Math.max(1,r)
    x=dx*f;y=dy*f
    if(r>radius){ox=px-x*radius;oy=py+y*radius}
  }
  return {move,tick(target:Point,dt:number,speed:number){fly(x,y,target,dt,speed)}}
}
