import {active,bodies,center,fluxAt,ids,motion,spokenName} from '../system.ts'
import type {Answer} from '../companion.ts'
import type {Flight} from '../flight.ts'
import type {CelestialBody} from './schema.ts'
import {dimensions,escapeSpeed,orbitSeconds,surfaceGravity} from './physics.ts'
import {label,list,planet,quantity,searchKey,typeName} from './lexicon.ts'
import {duration,km,speed} from '../format.ts'

const size=(r:number)=>r<10?quantity(r)+' km':km(r)
const described=(s:string)=>'Author’s note  ·  '+label(s)
const model=()=>label(active.classification)+' system  ·  Calculated from supplied parameters'
const days=(seconds:number)=>seconds<86400?duration(seconds):quantity(seconds/86400)+' Earth days'
const power=(n:number)=>n.toExponential(3).replace('e+',' × 10^').replace('e-',' × 10^-')
const localField=(mu:number,r:number)=>quantity(surfaceGravity(mu,r))+' m/s²'

type Notes=CelestialBody['knowledge']
function entry(notes:Notes,s:string){
  const sentence=' '+searchKey(s)+' '
  let result:NonNullable<Notes>[number]|undefined,best=0
  for(const note of notes??[]){
    let score=0
    for(const tag of [note.title,...note.keywords??[]]){
      const term=searchKey(tag)
      if(term&&(sentence.includes(' '+term+' ')||sentence.includes(' '+term+'s ')))score+=term.length+5
    }
    for(const word of searchKey(note.title).split(' ')){
      if(word.length>3&&sentence.includes(' '+word+' '))score+=2
    }
    if(score>best){result=note;best=score}
  }
  return result
}
const history=/\b(?:history|origin story|story|background|discovered|legend|lore|explorers?)\b/
const question=/\b(?:tell|describe|whats|what is|about|explain|overview|interesting|facts|know|information)\b/
const travel=/\b(?:trip|plot|navigate|engage|take (?:me|us)|fly|go to|course|arriv\w*|travel to|approach to|return to|orbit around|how (?:soon|long).*(?:reach|get to)|how long (?:will it take |would it take |does it take )?to orbit)\b/

export function suggestedBody(f:Flight){
  const here=f.anchor?.body??f.nearest
  return active.order.find(i=>bodies[i].parent===here&&bodies[i].type==='moon')??
    bodies[here].parent??active.order.find(i=>i!==here)??here
}
export function nearestOf(f:Flight,indices:number[],skip?:number){
  const range=(i:number)=>center(i,f.t).distanceTo(f.position)-bodies[i].radius
  return indices.filter(i=>i!==skip).sort((a,b)=>range(a)-range(b))[0]
}

// Distinguish "no such object" from "no object mentioned". Falling back to
// the previous target on an impossible request can propose the wrong trip.
export function targetFor(text:string,f:Flight):number|string|undefined{
  if(/\b(?:nearest|closest) (?:other )?planet\b/.test(text)){
    const planets=ids.filter(i=>planet(bodies[i]))
    return nearestOf(f,planets,f.anchor?.body)??(planets.length?
      /\bother\b/.test(text)?'There is no other planet here.':planets[0]:'This system has no planets.')
  }
  if(/\b(?:nearest|closest) (?:other )?moon\b/.test(text))
    return nearestOf(f,ids.filter(i=>bodies[i].type==='moon'),/\bother\b/.test(text)?f.anchor?.body:undefined)??'There is no matching moon in this system.'
  if(/\b(?:black hole|event horizon|photon sphere|accretion (?:disc|disk)|isco|schwarzschild)\b/.test(text))
    return active.order.find(i=>bodies[i].hole)??'There is no black hole in '+active.name+'.'
  if(/\b(?:(?:our|the|this|nearest|closest|central) star(?! system| catalogue| finder)|the sun)\b/.test(text))
    return nearestOf(f,active.lights)??'There is no luminous star in this system.'
  if(!moonInventory(text)&&/\b(?:the moon|its moon|a moon)\b/.test(text)){
    const moons=ids.filter(i=>bodies[i].type==='moon')
    return moons.find(i=>bodies[i].parent===f.anchor?.body)??nearestOf(f,moons)??'There are no moons in this system.'
  }
  if(/\b(?:our home|back home|return home)\b/.test(text))return active.home
}
const moonInventory=(s:string)=>/\b(?:have|has|with) (?:a |any |its own |one )?(?:moons?|satellites?)\b|\b(?:its|this planets) moon (?:named|called|known as)\b/.test(s)

function inventory(s:string):Answer|undefined{
  if(!/\b(?:how many|list|name|which|what)\b/.test(s)||/\b(?:in view|can (?:i|we) see|ahead|visible|brightest|named stars)\b/.test(s))return
  const source=label(active.classification)+' · System inventory'
  if(/\b(?:planets?|worlds?|bodies)\b/.test(s)){
    const candidates=active.order.filter(i=>!/\bplanets?\b/.test(s)||planet(bodies[i]))
    const feature=/\b(?:rings?|ringed)\b/.test(s)?'rings':/\b(?:moons|satellites)\b/.test(s)?'moons':undefined
    if(feature&&/\b(?:(?:planets?|worlds?|bodies) (?:has|have|with) (?:any )?(?:rings?|moons|satellites)|ringed)\b/.test(s)){
      const matches=candidates.filter(i=>feature==='rings'?bodies[i].rings:bodies.some(m=>m.parent===i&&m.type==='moon'))
      const line=matches.length?list(matches.map(i=>bodies[i].name),12)+(matches.length===1?' has ':' have ')+feature+' in '+active.name+'.':
        'No matching objects with '+feature+' in '+active.name+'.'
      return matches.length===1?{line,source,world:matches[0]}:{line,source,system:true}
    }
    const extreme=s.match(/\b(biggest|largest|smallest|most massive|least massive)\b/)?.[1]
    if(extreme&&candidates.length){
      const mass=extreme.includes('massive')
      const field=mass?'mass':'radius'
      const [i]=candidates.sort((a,b)=>(bodies[b][field]-bodies[a][field])*(/least|smallest/.test(extreme)?-1:1))
      const b=bodies[i]
      return {line:'The '+extreme+' '+(/\bplanets?\b/.test(s)?'planet':'body')+' is '+b.name+', with '+
        (mass?'a mass of '+power(b.mass)+' kg.':(b.hole?'a horizon':'a mean')+' radius of '+size(b.radius)+'.'),world:i,source}
    }
  }
  const kind=/\bplanets\b/.test(s)?'planet':/\bstars\b/.test(s)?'star':/\bmoons\b/.test(s)?'moon':undefined
  if(!kind||kind==='moon'&&!/\b(?:system|are there|exist|list (?:all|the))\b/.test(s))return
  const names=active.order.map(i=>bodies[i]).filter(b=>kind==='planet'?planet(b):b.type===kind).map(b=>b.name)
  return {line:active.name+' has '+names.length+' '+kind+(names.length===1?'':'s')+(names.length?', '+list(names,12):'')+'.',
    source,system:true}
}

// Handle measurements before retrieving any package prose. The result of
// a knowledge lookup can contain only text and an optional local focus.
// It cannot propose a route, change aircraft controls or call a model.
export function surveyQuestion(f:Flight,s:string,i:number,explicit:boolean,systemFocus=false,spoken=s):Answer|undefined{
  const w=active.source!
  const b=bodies[i],item=b.source!,name=b.name
  const reading=(line:string):Answer=>({line,world:i,source:model()})
  const position=()=>center(i,f.t).distanceTo(f.position)
  const query=' '+searchKey(spoken)+' '
  const general=!explicit&&(/\b(?:system|world package|catalogue|installed world|created (?:this|the) world|worlds creator)\b/.test(s)||query.includes(' '+searchKey(w.name)+' ')||
    query.includes(' '+searchKey(w.name)+'s ')||systemFocus&&/\b(?:created|history|creator|license|version|author|story|references?)\b/.test(s)&&!/\b(?:planet|moon|worlds?|stars?)\b/.test(s))
  if(travel.test(s)&&!/\b(?:orbital speed|safe|safety|light (?:travel|time)|orbit takes)\b/.test(s))return
  if(!explicit){
    const count=inventory(s)
    if(count)return count
  }
  if(/\b(?:closest|nearest) star\b/.test(s)){
    if(!active.lights.length)return {line:'There is no luminous star in this system.'}
    const star=nearestOf(f,active.lights)!
    const line=()=>'The nearest star in '+active.name+' is '+bodies[star].name+', '+size(center(star,f.t).distanceTo(f.position))+' away.'
    return {line:line(),reading:line,world:star,source:model()}
  }
  if(/\b(?:closest|nearest) (?:other )?(?:planet|moon)\b/.test(s)){
    if((/\bplanet\b/.test(s)&&!planet(b))||(/\bmoon\b/.test(s)&&b.type!=='moon'))
      return {line:'This system has no matching destination.'}
    const line=()=>{
      const held=f.anchor&&planet(bodies[f.anchor.body])&&f.anchor.body!==i&&planet(b)
      return (held?'We’re orbiting '+bodies[f.anchor!.body].name+'. The nearest other planet':'The nearest '+(planet(b)?'planet':'moon'))+
        ' is '+name+', '+size(position())+' from us to its centre.'
    }
    return {...reading(line()),reading:line}
  }
  if(general){
    if(/\b(?:creator|created|license|version|author|source|references?|citation)\b/.test(s))
      return {line:w.name+' v'+w.version+' by '+w.creator+'. License '+w.license+'. '+(w.references.length?list(w.references,2):'No external references listed.'),source:described(w.classification),system:true}
    const primary=active.lights.length?list(active.lights.map(j=>bodies[j].name)):'no luminous star'
    const types=[['planet',bodies.filter(planet).length],['moon',bodies.filter(t=>t.type==='moon').length]] as const
    const counts=types.map(([type,n])=>n+' '+type+(n!==1?'s':'')).join(' and ')
    if(/\b(?:many|name|which|list|contains?|bodies|planets|stars)\b/.test(s))
      return {line:w.name+' has '+bodies.length+' bodies including '+primary+', with '+counts+'. '+list(active.order.map(j=>bodies[j].name),12)+'.',source:label(w.classification)+' · System inventory',system:true}
    const topic=entry(w.knowledge,spoken)??(history.test(s)?w.knowledge?.[0]:undefined)
    if(topic)return {line:topic.title+' — '+topic.text,source:described(topic.classification),system:true}
    return {line:w.name+' is a '+w.classification+' system with '+counts+'. '+w.description,source:described(w.classification),system:true}
  }
  if(/\b(?:provenance|assumed|measured|classification|fictional|speculative|real world|data source|real or|is (?:it|that|this) real)\b/.test(s)){
    const props=Object.entries(item.properties??{}).map(([k,v])=>k+' '+v)
    return {line:name+' belongs to a '+active.classification+' system. '+
      (item.provenance?'The author labels the inputs '+item.provenance+'. ':'')+
      (props.length?'Property labels include '+list(props)+'.':item.provenance?'':'No separate provenance is supplied.'),
      world:i,source:'Author-supplied provenance'}
  }
  if(/\b(?:how many moons|moons?|satellites?|orbiting it)\b/.test(s)&&
      (moonInventory(s)||/\b(?:many|list|any|have|has|does|are there|satellites?|moons|which)\b/.test(s))&&
      !/\b(?:how (?:wide|large|far|long|big)|gravity|size|mass|orbit(?:al)? period)\b/.test(s)){
    const children=bodies.filter(t=>t.parent===i&&t.type==='moon').map(t=>t.name)
    return reading(name+(children.length?' has '+(children.length===1?'one moon, ':children.length+' moons, ')+list(children)+'.':' has no listed moons.'))
  }
  // Share the question match. A horizon has no material density or surface.
  const massQuestion=/\b(?:mass|massive|density|heavy|escape velocity|escape speed|how much does (?:@|it|this|that|the black hole) weigh)\b/.test(s)
  const gravityQuestion=!massQuestion&&/\b(?:gravity|gravitational pull|weight|strong is (?:its|the) pull|how much.*weigh)\b/.test(s)
  const lensing=/\b(?:lensing|bends? (?:the )?light|light (?:is )?(?:bent|bend))\b/.test(s)
  if(b.hole&&(massQuestion||gravityQuestion||lensing||/\b(?:gravitational|escape|horizon|radius|diameter|large|size|shadow|schwarzschild|photon|accretion|disk|disc|isco|safety|safe|stand off|close|fall in|black hole|surface|relativity|stable|approach limit)\b/.test(s))){
    const h=b.hole
    if(/\b(?:safety|safe|close|approach|fall in|orbit limit|stand off|stable)\b/.test(s))
      return reading('Flight protection begins at '+size(b.guard)+' from the centre of '+name+', outside the innermost stable circular orbit at '+size(h.isco)+'. Our lowest observation orbit is at '+size(b.radius+b.heights.low)+' from the centre.')
    if(/\b(?:disk|disc|accretion)\b/.test(s)){
      const disk=item.disk
      return reading(disk?'The disk extends from '+disk.innerRs+' to '+disk.outerRs+' horizon radii. Its light and colour are illustrative. The shadow and bending use a non-rotating model.':'No accretion disk is depicted. The shadow is independent of any glowing gas.')
    }
    if(/\bdensity\b/.test(s))return reading(name+' has no bulk material density in this model. The horizon is a boundary in spacetime, with radius '+size(h.horizon)+'.')
    if(gravityQuestion||/\b(?:gravity|gravitational(?! lensing)|weight|surface|escape)\b/.test(s))
      return reading(name+' has no solid surface. At our distance the Newtonian model gives a pull of '+localField(b.mu,position())+'. Flight stays outside the protected region. Relativistic flight effects are omitted.')
    if(lensing&&!massQuestion&&!/\b(?:radius|diameter|size|horizon|schwarzschild|photon|isco)\b/.test(s)){
      const note=entry(item.knowledge,'lensing')
      if(note)return {line:note.title+' — '+note.text,world:i,source:described(note.classification)}
      return reading('Gravity curves light paths around '+name+'. Light from behind it can reach us by different routes. The view approximates a non-rotating black hole.')
    }
    return reading(name+' has a mass of '+power(b.mass)+' kg. Its event horizon radius is '+size(h.horizon)+', the photon sphere is at '+size(h.photonSphere)+' and the innermost stable circular orbit is at '+size(h.isco)+'. The distant shadow radius is about '+size(h.shadow)+'.')
  }
  if(gravityQuestion){
    const line=()=>name+' has a gravitational acceleration of '+localField(b.mu,b.radius)+' at its mean radius. Its pull at the ship is '+localField(b.mu,position())+'.'
    return {...reading(line()),reading:line}
  }
  if(massQuestion)
    return reading(name+' has a mass of '+power(b.mass)+' kg, a mean density of '+quantity(dimensions(item).density!)+' kg/m³ and an escape speed of '+speed(escapeSpeed(b.mu,b.radius))+' at its mean radius.')
  if(/\b(?:our orbit|one (?:lap|orbit|circuit)|this orbit|ship.s orbit|how long.*orbit (?:around|above))\b/.test(s)&&/\b(?:duration|period|how long|time)\b/.test(s)&&f.anchor?.body===i)
    return reading('A circuit in our current orbit around '+name+' takes '+duration(orbitSeconds(b.mu,f.anchor.radius))+'.')
  if(/\b(?:can|could) (?:i|we) orbit\b/.test(s)){
    const origin=b.hole?' above the horizon radius':' above the mean radius'
    return reading('The lowest observation orbit at '+name+' is '+size(b.heights.low)+origin+'. Check the approach and confirm on Navigation.')
  }
  // A pilot's lap at a selected height is handled by the orbital almanac.
  if(/\b(?:(?:one|a|an|the|low|high|standard) orbit of|period (?:in|of) (?:a |an )?(?:low |high |standard )?orbit)\b/.test(s))return
  if(/\b(?:orbital period|orbit period|period of|its period|year|how long.*(?:orbit|circle|revolve)|revolution|parent body|what (?:is|does) (?:it |this (?:world|moon|planet) )?orbit(?:ing)?|which (?:planet|star|world|body).*\borbit(?:ing|s)?)\b/.test(s)
    ||/\bwhat (?:does|is) @ orbit(?:ing)?\b/.test(s)){
    const parent=b.parent===undefined?'the system barycentre':spokenName(b.parent)
    return reading(b.period?name+' takes '+days(b.period)+' to orbit '+parent+' in the Kepler model.':
      name+' defines the system origin and has no parent orbit here.')
  }
  if(/\b(?:day on|its day|day last|sidereal day|rotation|spin|rotates?|solar day)\b/.test(s)){
    const hours=item.rotationHours
    return reading(hours?name+' turns once in '+days(Math.abs(hours)*3600)+(hours<0?' in the negative direction':'')+' relative to the fixed frame.':
      name+' has no rotation period in this model.')
  }
  if(/\b(?:orbital speed|orbital velocity|how fast.*orbit)\b/.test(s)){
    const v=motion(i,f.t)
    if(b.parent!==undefined)v.sub(motion(b.parent,f.t))
    return reading(name+' moves at '+speed(v.length())+' relative to '+(b.parent===undefined?'the system origin':spokenName(b.parent))+'.')
  }
  if(/\b(?:temperature|hot|cold|luminosity|luminous|watts)\b/.test(s)){
    if(b.luminosity)return reading(name+' has an effective temperature of '+quantity(b.temperature)+' K and a luminosity of '+power(b.luminosity)+' W.')
    return reading(b.temperature?name+' has a listed temperature of '+quantity(b.temperature)+' K.':
      'No temperature is supplied for '+name+'. Incident power is '+quantity(fluxAt(center(i,f.t),f.t,i))+' W/m² before atmospheric losses or eclipses.')
  }
  if(/\b(?:flux|irradiance|stellar intensity)\b/.test(s)){
    const line=()=>quantity(fluxAt(explicit?center(i,f.t):f.position,f.t,explicit?i:undefined))+' W/m² of direct stellar radiation '+(explicit?'at '+name:'at the ship')+', before shadows or atmospheric losses.'
    return {...reading(line()),reading:line,world:explicit?i:undefined}
  }
  if(/\b(?:rings?|ring system)\b/.test(s)&&/\b(?:how|have|does|radius|wide|size|exist|visible)\b/.test(s)){
    return reading(b.rings?'The rings of '+name+' extend from '+size(b.rings.innerKm)+' to '+size(b.rings.outerKm)+' from its centre.':'No ring system is specified for '+name+'.')
  }
  if(/\b(?:atmosphere|air|cloud cover)\b/.test(s)&&/\b(?:how|have|does|thick|height|cloud cover)\b/.test(s)){
    const a=item.atmosphere
    return reading(a?name+' has a modelled atmosphere reaching '+size(a.heightKm)+' above the reference radius. '+(a.cloudCoverage!==undefined?'Its cloud setting is '+quantity(a.cloudCoverage*100)+'%.':''):'No atmosphere layer is specified for '+name+'.')
  }
}
// The title of a field note may also be a chart label. Prefer an exact,
// named note on the right body. Never substitute the first history entry
// just because a different pass has no story of its own.
export function passNote(s:string,spoken:string,i:number,name:string):Answer|undefined{
  if(!history.test(s)&&!question.test(s))return
  const notes=bodies[i].source?.knowledge
  if(!notes)return
  const site=searchKey(name),phrase=' '+searchKey(spoken)+' '
  const matches=notes.filter(note=>{
    const title=searchKey(note.title)
    return title===site||(' '+title+' ').includes(' '+site+' ')&&phrase.includes(' '+title+' ')
  }).sort((a,b)=>searchKey(b.title).length-searchKey(a.title).length)
  const topic=matches[0]??notes.find(note=>note.keywords?.some(tag=>searchKey(tag)===site))
  if(topic)return {line:topic.title+' — '+topic.text,world:i,source:described(topic.classification)}
}
export function lore(s:string,i:number,explicit:boolean):Answer|undefined{
  const b=bodies[i],item=b.source!,w=active.source!
  // Resolve complete titles ahead of keyword hits, even when the author’s
  // note belongs to a body in a different orbit. Do not guess between ties.
  if(!explicit){
    const text=' '+searchKey(s)+' '
    const byTitle=(e:NonNullable<Notes>[number])=>text.includes(' '+searchKey(e.title)+' ')
    const system=w.knowledge?.find(byTitle)
    if(system)return {line:system.title+' — '+system.text,source:described(system.classification),system:true}
    const matches=bodies.flatMap((body,j)=>(body.source!.knowledge??[]).filter(byTitle).map(note=>({j,note})))
    if(matches.length===1){
      const {j,note}=matches[0]
      return {line:note.title+' — '+note.text,world:j,source:described(note.classification)}
    }
  }
  const topic=entry(item.knowledge,s)??(history.test(s)?item.knowledge?.[0]:undefined)
  if(topic)return {line:topic.title+' — '+topic.text,world:i,source:described(topic.classification)}
  const systemEntry=explicit?undefined:entry(w.knowledge,s)
  if(systemEntry)return {line:systemEntry.title+' — '+systemEntry.text,source:described(systemEntry.classification),system:true}
  if(explicit||question.test(s)||history.test(s)){
    const parent=b.parent===undefined?b.barycentric?' in the binary system':' at the system origin':' orbiting '+spokenName(b.parent)
    const kind=typeName(b)
    const summary=b.name+' is '+(/^[aeiou]/.test(kind)?'an ':'a ')+kind+parent+'.'
    const noHistory=history.test(s)&&!item.knowledge?.length
    const extra=noHistory?'The author supplied no history for '+b.name+'.':item.description
    return {line:extra?summary+' '+extra:summary,world:i,source:extra&&!noHistory?described(w.classification):label(w.classification)+' · System inventory'}
  }
}
