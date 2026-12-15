// A fragment has a fixed fracture pattern, three principal lengths and
// a slow tumble. Shape and pose are shared by physics and all mesh LODs.
import {clamp,random} from './math.ts'

const forms=[
  // A fractured block, a sheet, a splinter and a wedge.
  [1.08,.96,1.00], [1.32,.50,1.03], [1.58,.67,.60], [1.30,.84,.76],
  // A contact pair, a pitted boulder, a tilted ledge and a rubble pile.
  [1.44,.83,.80], [1.03,1.04,.91], [1.27,.62,1.07], [1.20,.88,.95]
]
export const variety=forms.length*3
type Plane={x:number,y:number,z:number}
function pattern(index:number){
  const rng=random(0x147cc+47391*index)
  const type=index%forms.length
  const cuts:Plane[]=[]
  function cut(x:number,y:number,z:number,d:number){
    const k=1/(Math.hypot(x,y,z)*d)
    cuts.push({x:x*k,y:y*k,z:z*k})
  }
  const square=type===0||type===1||type===3||type===6
  if(square){
    for(const sign of [-1,1]){
      cut(sign,rng()*.53-.265,rng()*.62-.31,.74+rng()*.24)
      cut(rng()*.32-.16,sign,rng()*.44-.22,.72+rng()*.19)
      cut(rng()*.55-.275,rng()*.51-.255,sign,.73+rng()*.23)
    }
  }
  if(type===3){
    cut(.8,.85,.4,.56)
    cut(.56,-.8,-.35,.68)
  }
  if(type===1||type===6){
    const side=index%3===0?1:-1
    cut(.86,-.17,side*.81,.61)
    cut(-.3,.47,-side*.91,.68)
    cut(-.93,-.81,side*.31,.66)
  }
  for(let i=0;i<(square?9:type===5?7:14);i++){
    const u=rng()*Math.PI*2,z=rng()*2-1,r=Math.sqrt(1-z*z)
    cut(Math.cos(u)*r,Math.sin(u)*r,z,(type===5?.83:type===4?.81:.63)+rng()*.44)
  }
  const pits=Array.from({length:type===5?11:4},(_,i)=>{
    const u=rng()*Math.PI*2,z=rng()*2-1,r=Math.sqrt(1-z*z)
    const radius=i===0?.34+rng()*.23:.132+rng()*.24
    return {x:Math.cos(u)*r,y:Math.sin(u)*r,z,scale:2/(radius*radius),depth:radius*(.24+rng()*.23)}
  })
  return {cuts,pits,type,seed:rng()*233,offset:rng()*.34-.17}
}
const patterns=Array.from({length:variety},(_,i)=>pattern(i))

// Sample the radial envelope in the fragment's unscaled frame. Oblique
// break planes produce flat facets. Waists, ledges and impacts cut into them.
export function envelope(id:number,x:number,y:number,z:number){
  const {type,cuts,pits,seed,offset}=patterns[id]
  const v=x*.86+y*.29-z*.22+offset
  const wave=Math.sin(3.51*x+1.37*z+seed)*Math.cos(3.82*y-2.2*z+seed*.73)
  const ridge=Math.sin(z*4.6-x*2.7+seed*1.4)*Math.sin(y*3.7+x+seed*.67)
  let h=1.015+wave*.09+ridge*.065
  if(type===0||type===1)h+=.075
  if(type===2)h-=.18*Math.abs(y+.37*x+offset)+.12*x
  if(type===3)h-=.12*(x-y*.39)
  if(type===4)h=1.03-.43*Math.exp(-v*v*6)+.09*wave-.075*v
  if(type===5)h-=.035
  if(type===6)h-=.22*Math.exp(-((v+.14)*(v+.14))*28)
  if(type===7)h+=.09*ridge-.21*Math.abs(Math.sin(v*5.2+seed))
  let plane=0
  for(const cut of cuts)plane=Math.max(plane,cut.x*x+cut.y*y+cut.z*z)
  h=Math.min(h,1/plane)
  for(const p of pits){
    const r=(1-x*p.x-y*p.y-z*p.z)*p.scale*(1+.14*ridge)
    if(r<1.52){
      const bowl=Math.max(0,1-r)
      const lip=Math.max(0,1-Math.abs(r-.95)*2.1)
      h+=p.depth*(.28*lip*lip-bowl*(.55+.45*bowl))
    }
  }
  return clamp(h,.37,1.147)
}

// Lattice noise in object space gives every face a continuous broken
// surface without seams at the edges of the texture projections.
const grains=Float32Array.from({length:65536},random(117412))
function noise(x:number,y:number,z:number){
  const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z)
  const f=x-i,g=y-j,h=z-k
  const a=i*117+j*853+k*1181
  const val=(offset:number)=>grains[(a+offset)&65535]
  const row=(offset:number)=>val(offset)*(1-f)+val(offset+117)*f
  return (row(0)*(1-g)+row(853)*g)*(1-h)+(row(1181)*(1-g)+row(2034)*g)*h
}
// Fine relief adds broken rims and smaller ridges without changing the
// broad collision envelope. It is evaluated once when building the mesh.
export function chip(id:number,x:number,y:number,z:number){
  const {seed,type}=patterns[id]
  let relief=0
  for(let j=0;j<4;j++){
    const k=3.74*2.115**j
    const n=noise(x*k+seed,y*k+seed*.73,z*k+seed*1.92)-.5
    relief+=(.82*n+1.1*(.125-Math.abs(n)))*(.22/1.91**j)
  }
  const u=y*10.5+x*3-z*2.8+Math.sin(seed+z*4)*.48
  const cut=Math.abs(Math.sin(u+relief*2.73))
  const layer=type===1||type===6?.066:.017
  const grain=type===5?.53:type===0?.66:1.
  return clamp(relief*grain-layer*Math.max(0,1-3.52*cut),-.097,.075)
}

const dimensions=Array.from({length:variety*32},(_,i)=>{
  const rng=random(0x236754+3677*i)
  const id=i%variety,[a,b,c]=forms[id%forms.length]
  const x=a*(.9+.19*rng()),y=b*(.82+.35*rng()),z=c*(.87+.29*rng())
  return {x,y,z,id,bound:Math.max(x,y,z)*1.23,tone:rng()}
})
export function shape(key:number){return dimensions[key%dimensions.length]}

export function basis(){
  return {xx:0,xy:0,xz:0,yx:0,yy:0,yz:0,zx:0,zy:0,zz:0}
}
export type Rotation=ReturnType<typeof basis>
// Columns of an orthogonal matrix in scene axes (+z toward the camera).
// The spin of a body never depends on the pilot, the view or the LOD.
export function spin(out:Rotation,key:number,time:number){
  const speed=(.046+(key%29)*.0053)*(key%2?-1:1)
  const u=key*.51+speed*time,v=key*4.1+speed*time*.61,w=key*.83+speed*time*.46
  const a=Math.cos(u),b=Math.sin(u),c=Math.cos(v),d=Math.sin(v),e=Math.cos(w),f=Math.sin(w)
  out.xx=c*e;out.xy=a*f+b*d*e;out.xz=b*f-a*d*e
  out.yx=-c*f;out.yy=a*e-b*d*f;out.yz=b*e+a*d*f
  out.zx=d;out.zy=-b*c;out.zz=a*c
  return out
}
