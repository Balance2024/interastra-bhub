import {Vector3} from 'three'

export const flightKeys=new Set([
  'Space','KeyW','KeyS','KeyA','KeyD','KeyI','KeyK','ControlLeft','ControlRight',
  'ShiftLeft','ShiftRight','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'
])

// A tap is a fine correction. A sustained turn ramps up over a third
// of a second. Integrate the rate so the angle is independent of refresh.
function arc(t:number){
  const ramp=.32,accelerating=Math.min(ramp,t)
  return .24*t+.54*accelerating*(t-.5*accelerating)/ramp
}
function turnAxis(){
  let direction=0,age=0
  return (input:number,dt:number)=>{
    if(direction!==input){direction=input;age=0}
    if(!input)return 0
    const start=age
    age+=dt
    return direction*(arc(age)-arc(start))
  }
}

export function flightControls(){
  const keys=new Set<string>()
  const pending=new Set<string>()
  const yaw=turnAxis(),pitch=turnAxis(),roll=turnAxis()
  const held=(code:string)=>Number(keys.has(code))
  function translation(touch=false){
    const forward=touch||keys.has('Space')||keys.has('KeyW')
    const down=keys.has('KeyK')||keys.has('ControlLeft')||keys.has('ControlRight')
    return new Vector3(held('KeyD')-held('KeyA'),held('KeyI')-Number(down),held('KeyS')-Number(forward))
  }
  function steer(dt:number,inverted=false){
    pending.clear()
    const x=held('ArrowLeft')-held('ArrowRight')
    const y=(held('ArrowUp')-held('ArrowDown'))*(inverted?-1:1)
    const z=held('KeyQ')-held('KeyE')
    const diagonal=Math.max(1,Math.hypot(x,y))
    return {yaw:yaw(x,dt)/diagonal,pitch:pitch(y,dt)/diagonal,roll:roll(z,dt)*1.2}
  }
  // On a slow frame both ends of a tap can arrive between samples.
  // Give that tap the same small correction as a single 30 Hz frame.
  function tap(key:string,inverted=false){
    if(!pending.has(key))return
    const step=arc(1/30)
    const axis=(a:string,b:string)=>key===a&&!keys.has(b)?step:key===b&&!keys.has(a)?-step:0
    return {yaw:axis('ArrowLeft','ArrowRight'),pitch:axis('ArrowUp','ArrowDown')*(inverted?-1:1),
      roll:axis('KeyQ','KeyE')*1.2}
  }
  function release(key:string){
    if(!keys.delete(key))return false
    pending.delete(key)
    // Two taps can land in adjacent frames without an idle sample.
    if(key==='ArrowUp'||key==='ArrowDown')pitch(0,0)
    if(key==='ArrowLeft'||key==='ArrowRight')yaw(0,0)
    if(key==='KeyQ'||key==='KeyE')roll(0,0)
    return true
  }
  return {
    translation,steer,tap,release,
    press(key:string){
      if(!flightKeys.has(key)||keys.has(key))return
      keys.add(key)
      if(key.startsWith('Arrow')||key==='KeyQ'||key==='KeyE')pending.add(key)
    },
    releaseArrows(){for(const key of keys)if(key.startsWith('Arrow'))release(key)},
    get boost(){return keys.has('ShiftLeft')||keys.has('ShiftRight')},
    clear(){keys.clear();steer(0)}
  }
}
