import {Moonshot} from '../../src/rally/moonshot.ts'
import {mirror} from '../../src/rally/basin.ts'
import {tick} from '../../src/rally/physics.ts'

// Test driver only. Target the visible openings with ordinary digital arrow
// inputs. No steering targets, corrections or special physics in the game.
const gates=[
  [-1062,8.4,0],[-971,-6,0],[-888,-10.8,0],[-819,0,0],
  [-735,10.5,1],[-650,-3.8,1],[-581,7.4,1],[-506,0,1],
  [-425,-10,2],[-350,4.6,2],[-267,-7,2],[-201,0,2],
  [-127,8.8,3],[-39,-3.9,3]
]
export function line({layout=0,burn=-268,period=12,wait=0,margin=1.42,offset=0}={}){
  const a=new Moonshot(layout),r=a.rover,events=[],queue=[]
  let steer=0,boost=false
  for(let frame=0;frame<120*100&&!a.quiet&&!a.result;frame++){
    if(frame%period===0){
      const gate=gates.find(([s])=>s+offset>r.s)
      const target=gate?gate[1]*mirror(layout,gate[2]):r.position.x
      const dx=target-r.position.x-r.velocity.x*.216
      queue.push({steer:!r.launch&&gate&&Math.abs(dx)>margin?Math.sign(dx):0,boost:r.s>=burn&&r.fuel>0})
      if(queue.length>wait){
        const next=queue.shift()
        if(steer!==next.steer||boost!==next.boost){
          events.push({time:Math.round(frame*tick*1000),...next})
          steer=next.steer;boost=next.boost
        }
      }
    }
    a.step({steer,pedal:r.launch?0:1,boost})
  }
  return {a,r,events}
}
