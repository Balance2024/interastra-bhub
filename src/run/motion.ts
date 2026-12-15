import {clamp} from './math.ts'

// Metres and seconds, relative to the moving ring. A skim eases the
// throttle up and back down. Repeated skims extend it without stacking.
export const step=1/120
export const launchSpeed=84
const cruiseLimit=218
const rampLength=7200
const skimGain=.12
export const speedLimit=cruiseLimit*(1+skimGain)
export const skimDuration=1.3
const response=1-Math.exp(-4.2*step)
type Motion={s:number,speed:number,boost:number}

function cruise(s:number){
  return cruiseLimit-(cruiseLimit-launchSpeed)*Math.exp(-s/rampLength)
}

// Integral of 1 / cruise(s). This sets the phase of each orbit once,
// independent of where the pilot flies or how many skims they earn.
export function arrival(s:number){
  return (s+rampLength*Math.log(cruise(s)/launchSpeed))/cruiseLimit
}

export function advance(p:Motion){
  p.boost=Math.max(0,p.boost-step)
  const target=cruise(p.s)*(1+skimGain*Math.min(1,p.boost/.65))
  p.speed+=(target-p.speed)*response
  p.s+=p.speed*step
}

// Ease the camera, trails and sound with the actual excess speed.
export function thrust(p:Motion){
  return clamp((p.speed/cruise(p.s)-1)/skimGain,0,1)
}
