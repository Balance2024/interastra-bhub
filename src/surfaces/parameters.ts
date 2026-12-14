import type {CelestialBody} from '../universe/schema.ts'
import {physicalColor} from '../universe/physics.ts'

// Plain data shared by the worker and GPU. Values here are display-referred,
// matching the separate Solar render pass. The cockpit has its own ACES grade.
export const chartWidth=256
export type RGB=[number,number,number]
export const rgb=(hex:string):RGB=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255) as RGB
export const clamp=(x:number)=>Math.max(0,Math.min(1,x))
export const mix=(a:number,b:number,t:number)=>a+(b-a)*t
export function ramp(a:number,b:number,v:number){
  const t=clamp((v-a)/(b-a))
  return t*t*(3-2*t)
}

// An omitted seed depends only on the local identifier. Changing the order
// of adjacent planets or survey resolution can never move a coastline.
export function identifierSeed(id:string){
  let h=2166136261
  for(let i=0;i<id.length;i++)h=Math.imul(h^id.charCodeAt(i),16777619)
  return h>>>0
}
export function random(seed:number){
  return ()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
}

export function parameters(body:CelestialBody){
  const {type,surface:s={},atmosphere:a}=body
  const seed=body.seed??identifierSeed(body.id)
  const rng=random(seed)
  const icy=type==='ice-giant'
  const gas=type==='gas-giant'||icy
  const star=type==='star'
  const moon=type==='moon',debris=type==='asteroid'||type==='comet'
  const cold=type==='dwarf'||type==='comet'
  const ocean=s.oceanCoverage??0,lava=s.lavaCoverage??0
  const wet=ocean>0||(s.seaLevel??0)>0
  const drainage=wet&&(s.seaLevel??ocean)<1&&!s.heightMap&&!s.normalMap&&!s.albedoMap&&!gas&&!star&&!lava
  const ice=gas||star?0:s.iceCoverage??(cold ? .72:0)
  const clouds=a?.cloudCoverage??(a?.cloudMap ? .5:0)
  const tone=star?physicalColor(body):icy?'#286592':gas?'#794533':moon?'#655f5e':cold?'#768694':
    wet?'#6f7750':debris?'#615b57':'#8c5341'
  const crest=icy?'#94cfdf':gas?'#f5d7ac':moon?'#b5b2aa':cold?'#dde7ef':
    wet?'#e4d4af':debris?'#9e9992':'#e4be91'
  const accent=icy?'#285292':gas?'#be5c30':lava?'#ff5715':wet?'#e0bf78':cold?'#6cade0':'#b58e71'
  const density=a?.density??(a?1:0)
  const craters=s.craters??(moon ? .9:debris ? .72:cold ? .41:wet ? .015:.31)
  // Fresh impact deposits are most apparent on dry, airless rock. Keep
  // this out of authored surveys, lava fields and optically thick ice.
  const ejecta=wet||lava||star||gas||s.albedoMap||s.normalMap||s.heightMap?0:
    ramp(.22,.88,craters)*(1-ramp(.02,.48,density))*(1-ramp(.07,.42,ice))
  return {
    seed,type,gas,icy,star,moon,debris,cold,wet,drainage,
    ground:rgb(s.color??tone),highland:rgb(s.highlandColor??crest),accent:rgb(s.accentColor??accent),
    water:rgb(s.oceanColor??'#125374'),iceTint:rgb(s.iceColor??'#e5eef6'),
    ocean,lava,ice,seaLevel:s.seaLevel,scale:s.scale??(.91+rng()*.32),
    mountains:s.mountains??(moon ? .32:.58),craters,ejecta,
    reflectivity:s.reflectivity??(wet ? .7:.18),
    storms:s.storms??(gas ? .64:.38),bands:s.bands??(icy ? .34:.72),
    clouds,cloudPeriod:a?.cloudPeriodHours??(gas?274:526),
    air:rgb(a?.color??(icy?'#73b3e4':'#6da6fc')),sunset:rgb(a?.sunsetColor??'#ff8c42'),
    // Height marks the top of the optical model in kilometres.
    airHeight:(a?.heightKm??0)/(body.radiusKm??1),
    density,haze:a?.haze??.38,
    albedo:s.albedoMap,normal:star?undefined:s.normalMap,height:s.heightMap,cloudMap:clouds>0?a?.cloudMap:undefined
  }
}
export type Parameters=ReturnType<typeof parameters>
