import {DataUtils,type Vector3} from 'three'

export const side=1472,pixels=side*side,cols=16,rows=8
const span=Math.PI/rows
let lookup:Uint16Array|undefined
export function decode(data:Uint8Array){
  if(data.length!==2*pixels)throw Error('Incomplete elevation page')
  if(!lookup){
    lookup=new Uint16Array(65536)
    for(let i=0;i<lookup.length;i++)lookup[i]=DataUtils.toHalfFloat(i*.0005-10)
  }
  const samples=new Uint16Array(pixels)
  for(let y=0;y<side;y++){
    let previous=20000
    const end=(y+1)*side
    for(let i=y*side;i<end;i++){
      const value=data[i]|(data[pixels+i]<<8)
      previous=(previous+((value>>>1)^-(value&1)))&65535
      samples[i]=lookup[previous]
    }
  }
  return samples
}

// Maximum dot product between the local direction and a latitude/longitude
// rectangle. Selecting by the tile centre alone would omit limbs at the pole.
export function pages(eye:Vector3,horizon:number){
  const yaw=Math.atan2(-eye.z,eye.x),horizontal=Math.hypot(eye.x,eye.z)
  const visible:{key:number,score:number}[]=[]
  for(let x=0;x<cols;x++){
    const angle=(x+.5)*span-Math.PI-yaw
    const delta=Math.max(0,Math.abs(Math.atan2(Math.sin(angle),Math.cos(angle)))-span*.5)
    const east=horizontal*Math.cos(delta)
    const apex=Math.atan2(eye.y,east)
    const along=(lat:number)=>eye.y*Math.sin(lat)+east*Math.cos(lat)
    for(let y=0;y<rows;y++){
      const a=(y-4)*span,b=a+span
      const nearest=Math.max(along(a),along(b),apex>a&&apex<b?along(apex):-1)
      if(nearest<horizon)continue
      const mid=(a+b)/2
      const score=nearest+.023*(eye.y*Math.sin(mid)+horizontal*Math.cos(angle)*Math.cos(mid))
      visible.push({key:y*cols+x,score})
    }
  }
  return visible.sort((a,b)=>b.score-a.score).map(v=>v.key)
}
