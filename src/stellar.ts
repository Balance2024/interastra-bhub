import {Vector3 as V, Matrix3, MathUtils as M, type Quaternion} from 'three'
import {ecliptic as rotation} from './universe/frame.ts'
import type {Flight} from './flight.ts'
import {light} from './navigation.ts'
import {active,helio,center,epoch,au,spokenName} from './system.ts'
import {intervening} from './pointing.ts'

// Equatorial J2000 to the same ecliptic orientation as the Solar System.
// The exact same binary records supply the draw buffer and the computer.
const r=rotation.rot
export const starBasis=new Matrix3().set(r[0][0],r[1][0],r[2][0],
  r[0][2],r[1][2],r[2][2],-r[0][1],-r[1][1],-r[2][1])
const parsec=au*648000/Math.PI
const j2000=Date.UTC(2000,0,1,12)/1000
const yearLength=365.25*86400
export const skyShift=.077
export function stellarFrame(f:Flight,effect:number){
  const origin=active.solar?helio(active.home,f.t):new V()
  const eye=f.position.clone().add(origin).divideScalar(parsec).add(active.positionPc)
  const year=(f.t+epoch-j2000)/yearLength
  const speed=M.smoothstep(f.velocity.length()/light,.032,1)*effect
  const direction=f.velocity.clone().normalize()
  return {eye,year,speed,direction}
}

// Expand the constellation codes present in the named subset of HYG.
const constellations:Record<string,string>={
  And:'Andromeda',Ant:'Antlia',Aql:'Aquila',Aqr:'Aquarius',Ara:'Ara',Ari:'Aries',Aur:'Auriga',Boo:'Boötes',
  CMa:'Canis Major',CMi:'Canis Minor',CVn:'Canes Venatici',Cam:'Camelopardalis',Cap:'Capricornus',Car:'Carina',
  Cas:'Cassiopeia',Cen:'Centaurus',Cep:'Cepheus',Cet:'Cetus',Cnc:'Cancer',Col:'Columba',Com:'Coma Berenices',
  CrA:'Corona Australis',CrB:'Corona Borealis',Crt:'Crater',Cru:'Crux',Crv:'Corvus',Cyg:'Cygnus',
  Del:'Delphinus',Dra:'Draco',Equ:'Equuleus',Eri:'Eridanus',For:'Fornax',Gem:'Gemini',Gru:'Grus',
  Her:'Hercules',Hya:'Hydra',LMi:'Leo Minor',Leo:'Leo',Lep:'Lepus',Lib:'Libra',Lyn:'Lynx',Lyr:'Lyra',
  Men:'Mensa',Mic:'Microscopium',Mon:'Monoceros',Oct:'Octans',Oph:'Ophiuchus',Ori:'Orion',Pav:'Pavo',
  Peg:'Pegasus',Per:'Perseus',Phe:'Phoenix',Pic:'Pictor',PsA:'Piscis Austrinus',Psc:'Pisces',Pup:'Puppis',Ret:'Reticulum',
  Scl:'Sculptor',Sco:'Scorpius',Ser:'Serpens',Sge:'Sagitta',Sgr:'Sagittarius',Tau:'Taurus',
  TrA:'Triangulum Australe',Tri:'Triangulum',Tuc:'Tucana',UMa:'Ursa Major',UMi:'Ursa Minor',
  Vel:'Vela',Vir:'Virgo',Vul:'Vulpecula'
}
type Label=[number,string,string,number]
export type CatalogueStar={id:number,name:string,search:string,region:string,location:V,proper:V,mag:number,index:number}
const normalise=(s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f’']/g,'').replace(/[^a-z0-9]+/g,' ').trim()
let catalogue:CatalogueStar[]=[]
export function installNames(data:Float32Array,labels:Label[]){
  if(!Array.isArray(labels)||!labels.length||labels.length>data.length/8)throw Error('Missing names')
  catalogue=labels.map(([id,name,con])=>{
    if(!constellations[con]||typeof name!=='string'||!Number.isInteger(id)||id<0||id*8+7>=data.length)throw Error('Star index')
    const location=new V().fromArray(data,8*id).applyMatrix3(starBasis)
    const proper=new V().fromArray(data,8*id+3).applyMatrix3(starBasis)
    return {id,name,region:constellations[con],location,proper,mag:data[8*id+6],index:data[8*id+7],search:normalise(name)}
  }).sort((a,b)=>b.search.length-a.search.length||a.mag-b.mag)
  return catalogue
}
export function placeStar(star:CatalogueStar,frame:ReturnType<typeof stellarFrame>,inverse:Quaternion){
  const ray=star.location.clone().addScaledVector(star.proper,frame.year).sub(frame.eye)
  const d=ray.length()
  const mag=star.mag+5*Math.log10(Math.max(.001,d/star.location.length()))
  // Smooth artistic displacement at high velocity. Match the GPU,
  // including when Motion is reduced by an accessibility preference.
  ray.normalize().addScaledVector(frame.direction,skyShift*frame.speed).normalize()
  const dir=ray.clone().applyQuaternion(inverse)
  const az=M.radToDeg(Math.atan2(dir.x,-dir.z))
  const el=M.radToDeg(Math.asin(M.clamp(dir.y,-1,1)))
  const separation=M.radToDeg(Math.acos(M.clamp(-dir.z,-1,1)))
  const distance=star.location.length()>=99000?undefined:d*parsec/(yearLength*light)
  return {star,ray,az,el,separation,mag,distance}
}
type Match=ReturnType<typeof placeStar>
const blocked=(f:Flight,m:Match)=>intervening(f.position,m.ray.clone().multiplyScalar(1e16),f.t)
const angle=(az:number,el:number)=>{
  const a=Math.abs(az)<.5?'centred':Math.abs(az).toFixed()+'° '+(az<0?'left':'right')
  const b=Math.abs(el)<.5?'level':Math.abs(el).toFixed()+'° '+(el<0?'down':'up')
  return Math.hypot(az,el)<.5?'straight ahead':a+' and '+b
}
const magnitude=(mag:number)=>Math.abs(mag)<.05?'0.0':mag.toFixed(1)
function details(f:Flight,m:Match,label=true){
  const obstacle=blocked(f,m)
  const heading=label?m.star.name+' in '+m.star.region+' is ':'Its bearing is '
  const away=m.distance===undefined?'Distance uncertain.':'About '+m.distance.toLocaleString('en-GB',{maximumSignificantDigits:3})+' light-years away.'
  const where=obstacle===undefined?'':(' Hidden behind '+spokenName(obstacle)+'.')
  return heading+angle(m.az,m.el)+'.'+where+' '+away+' Visual magnitude '+magnitude(m.mag)+'.'+(m.mag>8.45?' Too faint to see at this range.':'')
}
export type StarHit={name:string,region:string,mag:string,direction:string,tint:string}
export type StarReply={line:string,reading?:()=>string,stars?:()=>StarHit[]}
export function starQuestion(f:Flight,s:string,look:()=>Quaternion,motion:()=>number):StarReply|undefined{
  const q=' '+normalise(s)+' '
  const isGroup=/\b(?:star finder|stargaz\w*|which stars?|what stars?|stars? (?:here|in view|ahead|can i see|are (?:there|visible|these))|(?:bright|brightest|named|nearby) stars?|identify (?:the |that |a )?stars?|find stars|constellations? (?:ahead|in view|can i see))\b/.test(s)||q===' stars '
  const query=q.replace(/\b(?:north star|pole star)\b/g,'polaris').replace(/\balpha centauri b\b/g,'toliman').replace(/\balpha centauri(?: a)?\b/g,'rigil kentaurus')
  const target=catalogue.find(a=>query.includes(' '+a.search+' ')&&(a.search!=='ran'||query===' ran '||/\b(?:star|locate|where is|find|about) ran\b/.test(query)))
  if(!target&&/\b(?:(?:nearest|closest) star|star is (?:the )?(?:nearest|closest))\b/.test(q)){
    if(!catalogue.length)return {line:'The local star catalogue is unavailable.'}
    const reading=()=>{
      const frame=stellarFrame(f,motion()),inverse=look().clone().invert()
      const next=catalogue.map(a=>placeStar(a,frame,inverse)).filter(m=>m.distance!==undefined).sort((a,b)=>a.distance!-b.distance!)[0]
      const toSun=frame.eye.length()*parsec/(yearLength*light)
      if(!active.solar&&active.lights.length){
        const nearest=active.lights.map(i=>({i,distance:center(i,f.t).distanceTo(f.position)})).sort((a,b)=>a.distance-b.distance)[0]
        return spokenName(nearest.i)+' is the nearest star in '+active.name+'. '+details(f,next)
      }
      const line=next.distance!>toSun?'The Sun is closest. Next is '+next.star.name+'. ':'The closest named star is '+next.star.name+'. '
      return line+details(f,next,false)
    }
    return {line:reading(),reading}
  }
  if(!target&&!isGroup)return
  if(!catalogue.length)return {line:'I need the local star catalogue to take a bearing. Please try again in a moment.'}
  const route=/\b(?:plot|course|route|engage|take us|take me|navigate|flight|travel|fly|face|orbit|visit|go to)\b/.test(s)
  if(target){
    const reading=()=>{
      const a=placeStar(target,stellarFrame(f,motion()),look().clone().invert())
      return details(f,a)+(route?' Catalogue stars are reference points. Navigation plots orbits inside '+(active.solar?'the ':'')+active.name+'.':'')
    }
    return {line:reading(),reading}
  }
  if(route||/\b(?:sun|why|how many|how far|how hot|what are stars)\b/.test(s))return
  const rows=()=>{
    const frame=stellarFrame(f,motion()),inverse=look().clone().invert()
    const order=catalogue.map(a=>placeStar(a,frame,inverse))
      .filter(m=>m.mag<5.6&&m.separation<=20).sort((a,b)=>a.mag-b.mag)
    const list:Match[]=[]
    for(const m of order){
      if(!list.some(x=>x.star.name===m.star.name)&&blocked(f,m)===undefined)list.push(m)
      if(list.length===3)break
    }
    return list
  }
  const reading=()=>{
    const list=rows()
    if(!list.length)return 'No bright named star has a clear line of sight within 20° of centre. Turn toward open sky or ask where Sirius is.'
    const first=list[0]
    return 'The brightest named star within 20° of centre is '+first.star.name+' in '+first.star.region+', '+angle(first.az,first.el)+'.'
  }
  return {line:reading(),reading,stars:()=>rows().map(({star,mag,az,el})=>({
    name:star.name,region:star.region,mag:magnitude(mag),direction:angle(az,el),
    tint:star.index<.3?'#aecfff':star.index<.84?'#fff3db':'#ffc086'
  }))}
}
