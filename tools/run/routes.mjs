// Test pilot only. Evaluate multiple steering options against the visible
// field, without a route, a game shortcut or access to running flight state.
import {Run,locate,step} from '../../src/run/course.ts'
import {basis,shape,spin} from '../../src/run/bodies.ts'
const choices=[{x:0,y:0,r:0}]
for(const r of [18,29,42,54,67,86,109]){
  for(let i=0;i<18;i++){
    const theta=i*Math.PI/9
    choices.push({x:r*Math.cos(theta),y:r*Math.sin(theta),r})
  }
}
export function select(course,p,{margin=16,horizon=1.8,delay=.08,side=1}={}){
  const nearby=[]
  for(const r of course.ice){
    if(r.s<p.s-80||r.s>p.s+p.speed*horizon+80||Math.abs(r.x-p.x)>230||Math.abs(r.y-p.y)>230)continue
    const seconds=(r.s-p.s)/p.speed
    const rock=locate(r,p.t+seconds)
    const due=(rock.s-p.s)/p.speed
    if(due<-.23||due>horizon)continue
    // Project the rotating principal axes onto the plane of the pass.
    const m=spin(basis(),r.key,p.t+due),a=shape(r.key)
    const xx=(m.xx*a.x)**2+(m.yx*a.y)**2+(m.zx*a.z)**2
    const yy=(m.xy*a.x)**2+(m.yy*a.y)**2+(m.zy*a.z)**2
    const xy=m.xx*m.xy*a.x*a.x+m.yx*m.yy*a.y*a.y+m.zx*m.zy*a.z*a.z
    nearby.push({...rock,due,xx,yy,xy})
  }
  let cost=Infinity,best=p
  for(const c of choices){
    const x=p.x+c.x*side,y=p.y+c.y
    const dist=Math.hypot(x-p.x,y-p.y)
    let score=dist*.095
    for(const b of nearby){
      const move=Math.max(0,b.due-delay)
      const k=Math.min(1,move*158/(dist+12))
      const u=p.x+(x-p.x)*k-b.x,v=p.y+(y-p.y)*k-b.y
      const d=Math.hypot(u,v)
      const support=d?Math.sqrt(b.xx*u*u+2*b.xy*u*v+b.yy*v*v)/d:1
      const gap=d-b.r*support-5
      const loss=Math.max(0,margin-gap)
      score+=loss*loss*(.46-.26*b.due/horizon)+Math.max(0,6-gap)*25
      if(score>=cost)break
    }
    if(score<cost){cost=score;best={x,y}}
  }
  return {x:best.x,y:best.y}
}
export function route(seed,goal=5000,settings={}){
  const run=new Run(seed),turns=[]
  let until=0
  let action={x:0,y:0}
  while(run.pose.s<goal&&!run.crashed){
    if(until--<=0){
      const next=select(run.course,run.pose,settings)
      if(Math.hypot(next.x-action.x,next.y-action.y)>2){
        turns.push({...next,s:run.pose.s,t:run.pose.t})
        action=next
      }
      until=Math.round(.34/step)
    }
    run.tick(action)
  }
  return {turns,run}
}
