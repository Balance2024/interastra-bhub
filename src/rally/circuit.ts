import {clamp,mix,noise,smooth} from './terrain.ts'

// Earthlight Circuit uses world X and north (-Z). Distance runs continuously
// across the timing stripe. The geometry closes independently of lap scoring.
export const length=5227
export const printSamples=8192,printResolution=1.5
export const stoneBounds={left:-320,south:-470,w:1600,h:2200}
export const wrap=(s:number)=>s-Math.floor(s/length)*length
export const nearby=(s:number,reference:number)=>s+length*Math.round((reference-s)/length)
export const angle=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
const x=new Float64Array(length),north=new Float64Array(length)
const east=new Float64Array(length),ahead=new Float64Array(length)
const curvature=new Float64Array(length)
type Knot=[number,number,number,number,number,number]
const path:Knot[]=[
  [-104,148,0,169,0,347],
  [0,690,0,1160,0,1558],
  [0,1678,88,1756,211,1756],
  [345,1756,410,1636,410,1510],
  [410,1370,485,1290,610,1290],
  [770,1290,790,1475,963,1475],
  [1080,1475,1150,1400,1150,1240],
  [1150,1020,1150,785,1150,560],
  [1150,400,1050,370,900,370],
  [735,370,692,258,772,127],
  [895,-74,813,-248,582,-248],
  [444,-248,378,-88,235,-88],
  [156,-88,110,-165,30,-165],
  [-56,-165,-104,-97,-104,0]
]
function bake(){
  const points=[{x:-104,n:0,d:0}],ends=[0]
  let last=points[0]
  for(const [ax,an,bx,bn,cx,cn] of path){
    const p=last
    for(let j=1;j<=1024;j++){
      const t=j/1024,u=1-t
      const x=p.x*u**3+3*ax*t*u*u+3*bx*t*t*u+cx*t**3
      const n=p.n*u**3+3*an*t*u*u+3*bn*t*t*u+cn*t**3
      last={x,n,d:last.d+Math.hypot(x-last.x,n-last.n)}
      points.push(last)
    }
    ends.push(last.d)
  }
  const scale=length/last.d
  let k=0
  for(let i=0;i<length;i++){
    const d=i/scale
    while(k+2<points.length&&points[k+1].d<d)k++
    const a=points[k],b=points[k+1],w=(d-a.d)/(b.d-a.d)
    x[i]=mix(a.x,b.x,w)*scale
    north[i]=mix(a.n,b.n,w)*scale
  }
  for(let i=0;i<length;i++){
    const a=wrap(i-2),b=wrap(i+2),dx=x[b]-x[a],dn=north[b]-north[a]
    const span=Math.hypot(dx,dn)
    east[i]=dx/span;ahead[i]=dn/span
  }
  for(let i=0;i<length;i++){
    const a=wrap(i-9),b=wrap(i+9)
    curvature[i]=angle(Math.atan2(east[b],ahead[b])-Math.atan2(east[a],ahead[a]))/18
  }
  return ends.map(d=>Math.round(d*scale))
}
export const sections=bake()
export type Route={s:number,x:number,n:number,dx:number,dn:number,theta:number,k:number}
export const route=():Route=>({s:0,x:0,n:0,dx:0,dn:1,theta:0,k:0})
export function road(distance:number,out=route()){
  const d=wrap(distance),a=Math.floor(d),b=(a+1)%length,t=d-a
  out.s=distance
  out.x=mix(x[a],x[b],t);out.n=mix(north[a],north[b],t)
  out.dx=mix(east[a],east[b],t);out.dn=mix(ahead[a],ahead[b],t)
  out.theta=Math.atan2(out.dx,out.dn)
  out.k=mix(curvature[a],curvature[b],t)
  return out
}
export function offset(p:Route,x:number,n:number){
  return (x-p.x)*p.dn-(n-p.n)*p.dx
}
export function station(x:number,n:number,hint:number,pt=route()){
  // Newton iteration on the tangent projection. The previous station is
  // already within half a metre at racing speed.
  let s=hint
  for(let i=0;i<3;i++){
    road(s,pt)
    const ds=(x-pt.x)*pt.dx+(n-pt.n)*pt.dn
    if(Math.abs(ds)<.0006)return pt
    s+=clamp(ds/clamp(1-pt.k*offset(pt,x,n),.4,1.6),-36,36)
  }
  return road(s,pt)
}
const cells=new Map<number,number[]>()
const key=(x:number,n:number)=>Math.floor(x/48)+4096*Math.floor(n/48)
for(let i=0;i<length;i+=12){
  for(let u=-3;u<=3;u++)for(let v=-3;v<=3;v++){
    const id=key(x[i]+u*48,north[i]+v*48)
    if(!cells.has(id))cells.set(id,[])
    cells.get(id)!.push(i)
  }
}
export function nearest(wx:number,n:number,out=route()){
  let best=Infinity,hint=0
  const list=cells.get(key(wx,n))
  if(!list)return undefined
  for(const k of list){
    const d=(wx-x[k])**2+(n-north[k])**2
    if(d<best){best=d;hint=k}
  }
  return best<120**2?station(wx,n,hint,out):undefined
}
// Distances and heights are in metres. Both jumps use the same flight
// gravity. The long first ramp clears the deep cut through the basin.
export const flightGravity=2.6
export const jumps=[
  {name:'Earthlight Drop',lip:458,run:176,straight:86,grade:.5,range:685,depth:69,span:837},
  {name:'Relay Leap',lip:2955,run:87,straight:16,grade:.244,range:367,depth:25,span:462}
] as const
export type Ramp=typeof jumps[number]
export function jumpAt(s:number){
  return jumps.find(j=>s>=j.lip-j.run-70&&s<j.lip+j.span)
}
// The exposed outsides of fast turns have marker posts instead of a solid
// rail. Rendering and contact use the same station intervals.
const runoffs=[
  [1390,1520,-1],[2060,2175,1],[2590,2730,-1],
  [3480,3605,-1],[3810,3960,1],[4990,5100,-1]
]
export function openEdge(s:number,side:number){
  return runoffs.some(([begin,end,sign])=>side===sign&&s>=begin&&s<=end)
}
export function width(s:number){
  const d=wrap(s)
  let w=15.25+1.8*smooth(.003,.009,Math.abs(curvature[Math.floor(d)]))
  for(const j of jumps){
    const q=d-j.lip
    w+=(j===jumps[0]?17:10)*smooth(-135,240,q)*(1-smooth(j.range+10,j.span+10,q))
  }
  return w
}
const bank=curvature.map((k,i)=>-clamp((curvature[wrap(i-16)]+2*k+curvature[wrap(i+16)])*5.2,-.18,.18))
export function camber(s:number){
  const d=wrap(s),i=Math.floor(d)
  return mix(bank[i],bank[(i+1)%length],d-i)
}
const plateau=(s:number)=>9.5*smooth(1350,1630,s)-19*smooth(1740,2210,s)+9.5*smooth(2440,2810,s)
    +16*smooth(3490,3760,s)-27*smooth(3830,4200,s)+11*smooth(4270,4790,s)
const table=new Float64Array(length)
function relief(s:number){
  const base=plateau(s)
  for(const j of jumps){
    const d=s-j.lip,q=d/j.range
    if(d< -j.run||d>=j.span)continue
    const run=j.run-j.straight,h=(.5*run+j.straight)*j.grade
    if(d< -j.straight)return base+j.grade*(d+j.run)**2/(2*run)
    if(d<=0)return base+h+d*j.grade
    if(q<.42)return base+mix(h,-j.depth,smooth(0,.42,q))
    if(q<.86)return base+mix(-j.depth,h*.88,smooth(.57,.86,q))
    return base+mix(h*.88,0,smooth(.86*j.range,j.span,d))
  }
  return base
}
for(let i=0;i<length;i++)table[i]=relief(i)
export function altitude(s:number){
  const t=wrap(s),i=Math.floor(t)
  return mix(table[i],table[(i+1)%length],t-i)
}
export const slope=(s:number)=>(altitude(s+1.2)-altitude(s-1.2))/2.4
export function chasm(s:number){
  const d=wrap(s)
  for(const j of jumps){
    const q=(d-j.lip)/j.range
    if(q>0&&q<.88)return smooth(0,.08,q)*(1-smooth(.77,.88,q))
  }
  return 0
}
// Independent highlands around the route. Blend the compacted and banked
// racing strip into the crater field without a hard edge at the road.
export function wilderness(x:number,n:number){
  const dx=x-461,dz=n-657
  const r=Math.hypot(dx,dz)
  const ridge=1-Math.abs(noise(x*.0029,n*.0033)+.19*noise(n*.012,x*.012))
  const scale=smooth(980,1800,r+noise(x/240,n/215)*135)
  const peaks=117+139*ridge+62*noise(n*.003,x*.002)+smooth(1700,4500,r)*(270+245*noise(x/481,n/418))
  let y=-5+scale*peaks+(12+26*scale)*noise(x*.008,n*.008)+5*noise(n*.021,x*.023)+2.4*noise(x*.069,n*.061)
  // Scalloped floors and rims, with a clear Voronoi cell between bowls.
  for(const span of [197,65,24]){
    const a=Math.floor(x/span),b=Math.floor(n/span)
    const px=(a+.5+.101*noise(a*43,b*9))*span,pn=(b+.5+.103*noise(a*51,b*17))*span
    const size=span*(.24+.077*noise(a+5,b*37))
    const d=((px-x)**2+(pn-n)**2)/(size*size)
    if(d<1.66)y+=size*(.11*smooth(.47,.92,d)*(1-smooth(.93,1.66,d))-.35*(1-smooth(.09,.99,d)))
  }
  return y
}
export function surfaceAt(s:number,lane:number,x:number,n:number){
  const edge=Math.abs(lane)-width(s)
  const floor=altitude(s)+camber(s)*clamp(lane,-26,26)
  const gap=chasm(s)
  if(edge<=-2&&gap===0)return floor+.013*noise(x*.29,n*.34)+.025*noise(x*.116,n*.133)
  const slope=smooth(-2,9,edge)
  const rim=1.36*smooth(1,9,edge)+2.36*smooth(9,24,edge)
  const rough=gap*(7*noise(x*.028,n*.027)+2.6*noise(n*.112,x*.115))
    +slope*(.19*noise(x*.46,n*.55)+.51*noise(x*.14,n*.11))
  const blend=smooth(7,58,edge)
  return mix(floor+rim+rough,blend?wilderness(x,n):0,blend)
}
const sample=route()
export function surface(x:number,n:number){
  const p=nearest(x,n,sample)
  return p?surfaceAt(p.s,offset(p,x,n),x,n):wilderness(x,n)
}
export function spot(s:number,lane=0){
  const p=road(s),x=p.x+p.dn*lane,n=p.n-p.dx*lane
  return {...p,x,n,y:surfaceAt(s,lane,x,n)}
}

export function sector(s:number){
  const t=wrap(s)
  return t<300?'Launch bends':t<1320?'Earthlight Drop':t<1950?'North rim':
    t<2500?'The Esses':t<2800?'Relay bend':t<3425?'Relay Leap':t<3730?'The Dishes':
    t<4050?'Crater hook':t<4510?'South bank':t<5000?'Slingshot':'Home turn'
}
