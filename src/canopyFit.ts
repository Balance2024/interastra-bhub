import {Vector3 as V} from 'three'

type Cast=(p:V,x:number,y:number,z:number,max?:number)=>number
export type Span={inner:V,outer:V}
export type Coaming={top:boolean,points:Span[]}

// The first glass interval near the horizon at each bearing defines the
// panel boundary. Do not interpolate across solid posts or a change in pane
// depth. All dimensions and the sampling origin are relative to this seat.
export function traceEdges(cast:Cast,eye:V,k:number){
  const output:Coaming[]=[]
  const ranges=[false,true].map(top=>({top,points:[] as Span[]}))
  function finish(range:Coaming){
    if(range.points.length>=2)output.push({top:range.top,points:range.points})
    range.points=[]
  }
  for(let j=-62;j<=62;j++){
    const yaw=j*.0247,x=Math.sin(yaw),z=-Math.cos(yaw)
    const ray=(q:number)=>cast(eye,x,Math.tan(q),z)
    let middle:number|undefined
    for(let s=0;s<=18;s++){
      const angle=.069+(s%2?-1:1)*Math.ceil(s/2)*.039
      if(ray(angle)>.7*k){middle=angle;break}
    }
    if(middle===undefined){ranges.forEach(finish);continue}
    for(const range of ranges){
      const {top}=range
      const sign=top?1:-1
      let a=middle
      const inc=.027*sign
      while(Math.abs(a)<1.055&&ray(a+inc)>.46*k)a+=inc
      if(Math.abs(a)>=1.055){finish(range);continue}
      let b=a+inc
      for(let step=0;step<9;step++){
        const test=(a+b)*.5
        if(ray(test)>.46*k)a=test
        else b=test
      }
      const hit=ray(a)
      const at=new V(x,Math.tan(a),z).normalize().multiplyScalar(hit-.032*k)
      const outer=at.clone().add(eye)
      // The inner edge follows the front and both returns of the pedestal,
      // or the overhead lining. It is always behind the hand controls.
      const r=top?.74*k:Math.min(1.34/-z,.934/Math.max(.001,Math.abs(x)))*k
      if(Math.hypot(at.x,at.z)<r+.032*k){finish(range);continue}
      const v=new V(x*r,(top?.644:-.232)*k,z*r)
      const inside=cast(eye,v.x,v.y,v.z,v.length()+.015*k)
      if(inside){
        if(!top||Math.abs(inside)<.55*k){finish(range);continue}
        v.setLength(Math.abs(inside)-.025*k)
      }
      const inner=v.add(eye)
      const travel=outer.clone().sub(inner)
      const stop=cast(inner,travel.x,travel.y,travel.z,travel.length())
      if(stop){
        if(Math.abs(stop)<.062*k){finish(range);continue}
        outer.copy(travel).setLength(Math.abs(stop)-.017*k).add(inner)
      }
      const prev=range.points.at(-1)
      if(prev&&(prev.outer.distanceTo(outer)>.298*k||prev.inner.distanceTo(inner)>.191*k))finish(range)
      range.points.push({inner,outer})
    }
  }
  ranges.forEach(finish)
  return output
}
