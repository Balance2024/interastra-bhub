import {clamp,mix,noise,smooth} from './terrain.ts'

// Moonshot is a straight instrumented range. Forward is -Z, and the
// origin is the lip, so even a short jump can be scored at first contact.
export const startLine=-1200, rampStart=-320, straight=-85
export const grade=.78, rimHeight=grade*-(straight+rampStart)/2
export const halfWidth=20
export const stonesBox={left:-210,south:-1400,w:420,h:5950}
export const printStart=-1350,printScale=1.35,printCount=8192
export const tankSeconds=3.6

export type Hazard={kind:'rock'|'crater',x:number,s:number,r:number}
const rock=(x:number,s:number,r:number):Hazard=>({kind:'rock',x,s,r})
const pit=(x:number,s:number,r:number):Hazard=>({kind:'crater',x,s,r})
// Four independent sections meet at open centre gates. Mirror whole rock
// and crater groups together. Each resulting course is fixed before the
// driver rolls, and the same index reconstructs it for replay.
const sections=[
  [
    rock(0,-1083,3.18),pit(-10,-1071,5.74),rock(17.3,-1065,2.53),rock(-17,-1052,2.57),
    rock(14,-1001,3.4),pit(4.3,-983,5.92),rock(-16.6,-974,3.05),
    rock(16,-926,2.91),rock(-18,-913,2.12),pit(-.7,-905,5.92),rock(9,-890,3.16),
    pit(-10.7,-840,5.66),rock(10.4,-824,3.68),rock(-18,-816,2.39),rock(17,-807,2.58)
  ],[
    rock(1.25,-753,3.15),rock(18.4,-746,2.18),pit(-9.4,-733,6.48),rock(-18,-716,2.36),
    rock(16,-681,3.67),pit(-14.1,-669,5.2),rock(5.9,-660,3.35),rock(12.7,-635,2.68),
    rock(-15.4,-609,3.35),pit(-2.5,-595,5.9),rock(17,-579,3.24),
    rock(-9.6,-525,3.45),pit(11.3,-511,5.8),rock(-17,-493,3.19)
  ],[
    pit(.5,-446,6.07),rock(12,-436,3.84),rock(-18.4,-425,2.14),rock(18,-412,2.51),
    rock(-16.4,-381,2.89),pit(-5.9,-362,5.55),rock(14.3,-351,3.61),
    pit(12.7,-297,6.54),rock(-16.5,-281,2.64),rock(2.35,-273,3.19),
    rock(16,-231,2.7),pit(-11.6,-212,6.26),rock(10,-202,3.85)
  ],[
    rock(-15.1,-146,3.44),pit(-1.8,-135,5.8),rock(18.1,-126,2.58),
    rock(-14.6,-66,3.12),rock(6.7,-54,3.06),pit(15.3,-46,4.86)
  ]
]
export const fieldCount=1<<sections.length
export const mirror=(layout:number,part:number)=>layout&(1<<part)?-1:1
function layoutField(layout:number){
  const hazards=sections.flatMap((group,part)=>group.map(h=>({...h,x:h.x*mirror(layout,part),part})))
  return {layout,hazards,craters:hazards.filter(h=>h.kind==='crater'),rocks:hazards.filter(h=>h.kind==='rock')}
}
const layouts=Array.from({length:fieldCount},(_,i)=>layoutField(i))
export const field=(layout=0)=>layouts[layout&(fieldCount-1)]
export const {hazards,craters,rocks}=field()


export function gradient(s:number){
  return grade*clamp((s-rampStart)/(straight-rampStart))
}
export function runway(s:number){
  if(s<=rampStart)return 0
  if(s<straight)return (s-rampStart)*gradient(s)*.5
  return rimHeight+grade*s
}
// Calibrated hollows with a raised rim and a curved inner wall. Use the
// same depression for the suspension, scoring impacts and rendered ground.
function bowl(d2:number){
  if(d2>=1.68)return 0
  return .094*smooth(.45,.91,d2)*(1-smooth(.94,1.68,d2))-.28*(1-smooth(.03,.98,d2))
}
export function groove(x:number,s:number,pits:Hazard[]=craters){
  if(s> -35||s< -1100)return 0
  let y=0
  for(const p of pits){
    if(Math.abs(s-p.s)>p.r*1.31)continue
    y+=p.r*bowl(((p.x-x)**2+(p.s-s)**2)/(p.r*p.r))
  }
  return y
}
function highlands(x:number,s:number){
  const dx=Math.abs(x),end=smooth(3990,6000,s)
  const slope=smooth(175,1350,dx+noise(x/328,s/539)*140)
  const crest=Math.max(slope,end)
  const ridges=1-Math.abs(noise(x*.0023,s*.0024)+.19*noise(s*.009,x*.01))
  const height=mix(.64,1,smooth(-620,0,x))
  const mountains=(126+241*ridges+84*noise(s*.002,x*.0014))*crest*height
  const far=smooth(1570,5300,dx+Math.max(0,s-5000))
  const rough=10*noise(x*.009,s*.007)+4.4*noise(s*.023,x*.018)+1.65*noise(x*.08,s*.06)
  let y=-6+mountains+far*(230+211*noise(s/420,x/360))+(1+1.76*crest)*rough
  for(const cell of [392,113,38]){
    const a=Math.floor(x/cell),b=Math.floor(s/cell)
    const i=(a+.5+.116*noise(a*41,b*18))*cell,j=(b+.5+.112*noise(b*51,a*4))*cell
    const r=cell*(.21+.092*noise(b*9,a*45))
    y+=r*1.55*bowl(((i-x)**2+(j-s)**2)/(r*r))
  }
  return y
}
export function basinFloor(x:number,s:number,pits:Hazard[]=craters){
  const lateral=Math.abs(x)
  const outside=smooth(halfWidth,halfWidth+8,lateral)
  const rough=.022*noise(x*.135,s*.196)+.012*noise(x*.35,s*.29)
  const wall=outside*(1.4+.52*noise(x*.31,s*.14))
  if(s<=0){
    const shoulder=smooth(halfWidth+3,63+Math.max(0,runway(s))*.54,lateral)
    const level=runway(s)+groove(x,s,pits)+wall+rough
    return shoulder?mix(level,highlands(x,s),shoulder):level
  }
  const edge=smooth(21,150,lateral)
  const fall=rimHeight*(1-smooth(0,145,s))
  // The crater opens onto a long, low plain. Flatten only the instrumented
  // landing lane, so there is no invisible preset landing point.
  const chasm=smooth(8,185,s)*(1-smooth(415,766,s))
  const basin=-69*chasm-8*smooth(0,345,s)+fall
  const surface=basin+rough+chasm*(7*noise(x*.026,s*.017)+2.4*noise(s*.077,x*.061))
  const border=Math.max(edge,smooth(4170,4530,s))
  return border?mix(surface,highlands(x,s),border):surface
}
