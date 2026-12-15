// Earthlight Drop. Metres, x right and station s forward (-Z in the renderer).
// The graded strip, bowl and rough shoulders use the same surface for the
// suspension, contact shadows, dust impacts and landscape mesh.
export const gravity=1.62
export const lipAngle=Math.PI/10
export const grade=Math.tan(lipAngle)
export const lipStart=-27,rollIn=-97
export const takeoffLevel=grade*(lipStart+rollIn)*.5
export const landingStart=250,landingEnd=330
export const raceStart=-398,finishLine=623
export const shadowStart=-512,shadowLength=1344,trackResolution=3,trackSamples=4096
export const clamp=(n:number,l=0,h=1)=>Math.max(l,Math.min(h,n))
export function smooth(lo:number,hi:number,x:number){
  const w=clamp((x-lo)/(hi-lo))
  return w*w*(3-2*w)
}
export const mix=(a:number,b:number,t:number)=>a+(b-a)*t
export function random(seed:number){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
}
const source=random(595951)
const rand=Float32Array.from({length:256*256},()=>source()*2-1)
export function noise(x:number,y:number){
  const i=Math.floor(x),j=Math.floor(y)
  const fx=x-i,fy=y-j
  const a=fx*fx*(3-2*fx),b=fy*fy*(3-2*fy)
  const r=(j&255)*256,q=((j+1)&255)*256,l=i&255,h=(i+1)&255
  return mix(mix(rand[r+l],rand[r+h],a),mix(rand[q+l],rand[q+h],a),b)
}
export function profile(s:number){
  if(s< -208)return takeoffLevel-14*(1-smooth(raceStart,-208,s))
  if(s<rollIn)return takeoffLevel
  if(s<lipStart){
    const span=lipStart-rollIn,u=(s-rollIn)/span
    return takeoffLevel+grade*.5*span*(u-Math.sin(u*Math.PI)/Math.PI)
  }
  if(s<=0)return s*grade
  if(s<70)return -12*(1-Math.cos(Math.PI*s/70))
  if(s<105)return -24
  if(s<210)return -12*(1+Math.cos(Math.PI*(s-105)/105))
  if(s<230)return 0
  if(s<landingStart)return -.23*(s-230)**2/40
  if(s<landingEnd)return -.23*(s-240)
  if(s<370)return -20.7-.23*(s-330)+.23*(s-330)**2/80
  return -25.3
}
// A right-left entry feeds the original straight, then a left sweeper
// beyond the landing. Integrating the heading gives a continuous road.
export function center(s:number){
  if(s< -386)return -28.65
  if(s< -326)return -28.65+.0025*(s+386)**2
  if(s< -313)return -15.75+.30*(s+313)
  if(s< -208)return -1*(s+208)**2/700
  if(s<355)return 0
  if(s<585)return -.00078*(s-355)**2
  return -41.262-.3588*(s-585)
}
export function bank(s:number){
  if(s> -208&&s<355)return 0
  return -.145*smooth(-398,-365,s)*(1-smooth(-343,-305,s))
    +.153*smooth(-337,-298,s)*(1-smooth(-243,-208,s))
    +.266*smooth(355,442,s)*(1-smooth(570,665,s))
}
export function apron(s:number){
  return 12+smooth(-70,45,s)*9-smooth(360,535,s)*9.5
}
// Arc length along the centre of the graded corridor, including its slope.
const first=-460
const distances=new Float64Array(finishLine-first+1)
for(let s=first+1;s<=finishLine;s++){
  distances[s-first]=distances[s-first-1]+Math.hypot(1,center(s)-center(s-1),profile(s)-profile(s-1))
}
export function remaining(s:number,goal:number){
  const u=clamp(s-first,0,distances.length-1),i=Math.floor(u)
  const here=mix(distances[i],distances[Math.min(i+1,distances.length-1)],u-i)
  return Math.max(0,distances[goal-first]-here)
}
export function shoulder(x:number,s:number){
  return Math.abs(x-center(s))-apron(s)
}
export function relief(x:number,s:number){
  return .52*noise(x*.12,s*.12)+.26*noise(x*.31,s*.31)+.15*noise(x*.71,s*.71)+.07*noise(x*1.46,s*1.46)
}
export function height(x:number,s:number){
  if(Math.abs(x)<100&&s> -456&&s<705)return bedHeight(x,s)
  const k=Math.hypot(x,s-clamp(s,-109,387))
  if(k<365)return bedHeight(x,s)
  // A near wall scalloped by smaller bowls and a more distant massif.
  const a=x+116*noise(x/638,s/572),b=s+108*noise(x/513,s/682)
  const rim=1-smooth(85,520,Math.abs(k-1080-231*noise(x/512,s/650)))
  const far=smooth(1260,2820,k)
  const flank=1-Math.abs(noise(a/613,b/667)+.42*noise(a/281,b/316))
  const facet=1-Math.abs(noise(a/196,b/183)+.24*noise(a/72,b/68))
  const distant=1-Math.abs(noise(a/1370,b/1188))
  const mountain=(.26+.46*distant+.28*flank)*smooth(1500,4300,k)
  const bank=12+rim*(43+61*flank+23*facet)+far*(73*flank+44*facet)+414*mountain
  const y=bank-29+(1+far*2)*(16*noise(a/116,b/89)+7*noise(a/43,b/39)+3*noise(a/18,b/21))
  return k>656?y:mix(bedHeight(x,s),y,smooth(365,656,k))
}
function bedHeight(x:number,s:number):number{
  const d=shoulder(x,s)
  const bed=profile(s)+bank(s)*clamp(x-center(s),-32,32)
  const apronEnd=Math.max(-456-s,s-705)
  const rough=Math.max(d,apronEnd)
  const bowl=smooth(2,50,s)*(1-smooth(155,210,s))
  if(rough<-4&&bowl===0){
    // A compacted run-up. Ease out the last ripples ahead of the ramp.
    const ripple=(1-smooth(-114,-75,s))+smooth(380,460,s)
    return bed+ripple*(.013*noise(.45*x,.25*s)+.026*noise(x*.16,s*.115))
  }
  const v=relief(x,s)
  const edge=smooth(-4,8,rough)
  const blend=smooth(15,128,rough)
  const rim=smooth(-115,-10,s)*(1-smooth(220,370,s))
  const base=takeoffLevel-5*smooth(170,490,s)+rim*(23+3*smooth(92,141,Math.hypot(s-99,x)))
  const hills=3+7*noise(x*.009,s*.011)+4*noise(x*.021,s*.019)+2*noise(x*.048,s*.048)
  const bedWear=(1-smooth(-114,-75,s))+smooth(380,460,s)
  const smoothLane=bedWear*(.013*noise(.45*x,.25*s)+.026*noise(x*.16,s*.115))
  const embankment=.91+1.15*noise(x*.063,s*.052)
  return mix(bed+embankment*smooth(0,15,rough),base+hills,blend)
    +impactRelief(x,s)*Math.max(smooth(2,11,rough),bowl)
    +mix(smoothLane,v*.28,edge)+v*(blend*.7+.42*bowl)+bowl*(noise(x*.037,s*.034)+noise(x*.09,s*.09)*.43)
}

// Indexed crater bowls. A smooth raised collar casts a real shadow at the
// terminator. The excavated apron is left clear where it meets each lane.
const bucket=48
type Scar={x:number,s:number,size:number,depth:number}
const bowls=new Map<number,Scar[]>()
function scar(x:number,s:number,size:number,depth:number){
  const data={x,s,size,depth}
  const bounds=1.52*size
  for(let u=Math.floor((x-bounds)/bucket);u<=Math.floor((x+bounds)/bucket);u++){
    for(let v=Math.floor((s-bounds)/bucket);v<=Math.floor((s+bounds)/bucket);v++){
      const idx=u+v*4096
      if(!bowls.has(idx))bowls.set(idx,[])
      bowls.get(idx)!.push(data)
    }
  }
}
const craterSeed=random(4102)
for(let k=0;k<640;k++){
  const x=2*craterSeed()-1,r=2.43+craterSeed()**3*(5+Math.abs(x)*19)
  scar(x*244,craterSeed()*888-284,r,r*(.132+.19*craterSeed()))
}
for(const [x,s,r] of [[-52,163,27],[46,128,21],[69,185,24],[-23,83,19],[6,110,8],[39,343,11],[-46,-124,27],[44,-50,15],[-207,488,125],[164,-80,68],[74,501,34],[98,264,25]]){
  scar(x,s,r,r*.34)
}
function impactRelief(x:number,s:number){
  const list=bowls.get(Math.floor(x/bucket)+4096*Math.floor(s/bucket))
  if(!list)return 0
  let total=0
  for(const c of list){
    const r2=((x-c.x)**2+(s-c.s)**2)/(c.size*c.size)
    if(r2>=2.3)continue
    const r=Math.sqrt(r2)
    const collar=r<.94?smooth(.66,.94,r):1-smooth(.94,1.51,r)
    total+=c.depth*(.246*collar-(1-smooth(.09,.96,r)))
  }
  return total
}
