import {worldSchema,engineVersion,type World,type CelestialBody} from './schema.ts'
import {compact,dimensions,instant,isFlightTime,light,orbitSeconds,periapsis,apoapsis,fluidRoche,primary,giant,reliefKm,stellarPower} from './physics.ts'
import {compileSystem,radialExtent,type PlanetarySystem} from './registry.ts'
import {searchKey} from './lexicon.ts'

type AssetRole='albedo'|'height'|'normal'|'clouds'|'preview'
export function assetPaths(world:World){
  const assets:{path:string,role:AssetRole}[]=[]
  function add(path:string|undefined,role:AssetRole){if(path)assets.push({path,role})}
  add(world.preview,'preview')
  for(const {surface,atmosphere} of world.bodies){
    add(surface?.albedoMap,'albedo');add(surface?.heightMap,'height')
    add(surface?.normalMap,'normal');add(atmosphere?.cloudMap,'clouds')
  }
  return assets
}

export type Validation={world?:World,errors:string[],warnings:string[]}
function atLeast(version:string,required:string){
  const a=version.split('.').map(Number),b=required.split('.').map(Number)
  for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]>b[i]
  return true
}
function validTime(stamp:string){
  const d=new Date(stamp)
  return Number.isFinite(+d)&&d.toISOString()===stamp.replace('Z','.000Z')&&isFlightTime(instant(stamp))
}
const unique=(list:string[])=>new Set(list).size===list.length

// These settings are legal to carry in a shared preset. Let an author
// distinguish disabled layers from ones the selected material will use.
function appearanceNotes(b:CelestialBody,warn:(s:string)=>void){
  const {surface:s,atmosphere:a}=b
  if(compact(b))return
  const ignored:string[]=[]
  if(s){
    if(primary(b)||giant(b)){
      if(s.iceCoverage)ignored.push('iceCoverage')
      if(s.iceColor)ignored.push('iceColor')
      if(s.oceanColor)ignored.push('oceanColor')
      if(s.reflectivity!==undefined)ignored.push('reflectivity')
    }
    if(!giant(b)&&s.bands)ignored.push('bands')
    if(b.type==='star'){
      if(s.highlandColor)ignored.push('highlandColor')
      if(s.accentColor)ignored.push('accentColor')
      if(s.normalMap)ignored.push('normalMap')
    }
    if(!giant(b)&&s.storms&&(!a?.cloudCoverage||a.cloudMap))ignored.push('storms')
  }
  if(ignored.length)warn('No visible effect on this '+b.type+' with the selected layers · surface.'+ignored.join(', surface.')+'.')
  if(a?.cloudMap&&a.cloudCoverage===0)warn('cloudCoverage is zero. The cloudMap will be validated but not displayed.')
  if(a?.cloudPeriodHours!==undefined&&!giant(b)&&!(a.cloudCoverage??a.cloudMap))warn('No cloud layer to drift. Set cloudCoverage or provide a cloudMap.')
  if(a&&b.radiusKm&&a.heightKm<1e-6*b.radiusKm)warn('This atmosphere is too thin to reliably resolve at rendering precision.')
}

function checkBody(b:CelestialBody,errors:string[],warnings:string[]){
  const fail=(s:string)=>errors.push(b.id+' · '+s)
  const warn=(s:string)=>warnings.push(b.id+' · '+s)
  if(!b.radiusKm&&!compact(b))fail('Supply radiusKm as a positive mean radius.')
  if(!(b.muKm3S2||b.massKg||b.densityKgM3&&b.radiusKm))fail('Supply massKg, muKm3S2 or densityKgM3 with a radius.')
  if(b.orbit?.epoch&&!validTime(b.orbit.epoch))fail('Invalid orbit epoch.')
  if(!!b.parent!==!!b.orbit)fail('Set parent and orbit together. The root has neither.')
  if(b.rotationHours!==undefined&&Math.abs(b.rotationHours)<.001)fail('Rotation must take at least 3.6 seconds. Omit rotationHours to hold a fixed axis.')
  if(b.atmosphere?.cloudPeriodHours!==undefined&&Math.abs(b.atmosphere.cloudPeriodHours)<.001)fail('Cloud rotation period is too short.')
  if(compact(b)){
    if(b.parent)fail('Place the black hole at the system root.')
    if([b.radiusKm,b.densityKgM3,b.rotationHours,b.axialTiltDeg,b.flattening,b.primeMeridianDeg,b.temperatureK,b.luminosityW,b.rings,b.surface,b.atmosphere,b.passes].some(x=>x!==undefined))
      fail('A Schwarzschild black hole has no material surface. Supply mass and an optional disk only.')
    if(b.disk){
      const {innerRs,outerRs}=b.disk
      if(innerRs>=outerRs)fail('The accretion disk needs outerRs greater than innerRs.')
      else if(Math.fround(innerRs)===Math.fround(outerRs))fail('The disk edges coincide at rendering precision. Increase outerRs.')
      else if(outerRs-innerRs<.01*outerRs)warn('The disk is narrower than 1% of its radius and may be unresolved.')
    }
    warn('Schwarzschild scale. Flight is Newtonian outside a protected region. Lensing and disk emission are illustrative.')
  }else if(b.disk)fail('Only black holes accept disk.')
  if(b.type==='star'){
    if(!b.temperatureK&&!b.luminosityW)fail('A star needs temperatureK or luminosityW.')
    if(b.rings||b.atmosphere)fail('Stars have a built-in corona. Omit rings and atmosphere.')
    if(b.luminosityW&&b.temperatureK&&b.radiusKm&&Math.abs(stellarPower(b.temperatureK,b.radiusKm)/b.luminosityW-1)>.03)
      fail('Temperature, luminosity and radius disagree by more than 3%. Omit a redundant quantity.')
  }else if(b.luminosityW)fail('Only a star can supply luminosityW.')
  appearanceNotes(b,warn)
  const s=b.surface
  if(s?.seaLevel!==undefined&&s.oceanCoverage!==undefined)fail('Choose either seaLevel or oceanCoverage.')
  if(s?.lavaCoverage&&(s.oceanCoverage||s.seaLevel))fail('Use lavaCoverage on a dry solid world.')
  if((primary(b)||giant(b))&&(s?.oceanCoverage||s?.seaLevel||s?.lavaCoverage||s?.heightMap||s?.reliefKm||s?.craters||s?.mountains))
    fail('Solid terrain, seas and lava require a rocky, dwarf, moon, asteroid or comet body.')
  if(b.passes&&!unique(b.passes.map(p=>p.id)))fail('Each pass must have a unique id.')
  const d=dimensions(b)
  if(!Number.isFinite(d.mu+d.radius+d.temperature+d.luminosity+d.guard))return
  if(b.massKg&&Math.abs(b.massKg/d.mass-1)>.005)fail('massKg and muKm3S2 disagree by more than 0.5%.')
  if(b.densityKgM3&&d.density&&Math.abs(b.densityKgM3/d.density-1)>.005)fail('Density and mass disagree at the mean radius by more than 0.5%.')
  if(d.mass<1e8||d.mass>2e41)fail('Mass is outside the supported range (10⁸ to 2×10⁴¹ kg).')
  if(compact(b)){
    if(d.mass<5.9e30)fail('The compact object model requires at least 5.9×10³⁰ kg.')
  }else{
    if(d.density!>1e9||d.density!<1e-5||d.radius<100*d.mu/light**2)fail('Unsupported density or compactness. Use a lower mass or a larger radius.')
    if(!primary(b)&&(d.density!>30000||d.density!<100))warn('Unusual mean density. Check kg/m³, km and kg.')
    if(b.type==='star'){
      if(d.temperature<800||d.temperature>1e6)fail('Stellar temperature must be between 800 and 1,000,000 K. Check the input power and radius.')
      if(d.luminosity>1e39||d.luminosity<1e16)fail('Stellar luminosity must be between 10¹⁶ and 10³⁹ watts. Check the input temperature and radius.')
    }
    if(b.rotationHours){
      const ratio=orbitSeconds(d.mu,d.equator)/(Math.abs(b.rotationHours)*3600)
      if(ratio>1.01)warn('Rotation exceeds the gravitational breakup estimate for a strengthless body.')
      if(ratio*Math.sqrt(d.mu/d.equator)>.1*light)fail('Unsupported equatorial speed.')
    }
    if(reliefKm(b)>.1*d.radius)fail('reliefKm may not exceed 10% of the mean radius.')
    if(b.atmosphere&&b.atmosphere.heightKm>.3*d.radius)fail('Atmosphere exceeds 30% of the mean radius.')
  }
  const rings=b.rings
  if(rings){
    if(rings.innerKm<=d.equator+Math.max(reliefKm(b),b.atmosphere?.heightKm??0)||rings.outerKm<=rings.innerKm||rings.outerKm>8*d.radius)
      fail('Ring radii must be ordered, clear of terrain and atmosphere, and within eight body radii.')
    if((rings.thicknessKm??0)>Math.min(.01*d.radius,.1*(rings.outerKm-rings.innerKm)))
      fail('Ring thickness exceeds 1% of the mean radius or 10% of the radial band.')
    const width=rings.outerKm-rings.innerKm
    if(width>0&&width<1e-5*d.radius)warn('The radial ring width is below display precision. The outer radius still affects safe approaches.')
    if(rings.gaps?.some(([lo,hi])=>hi>lo&&hi-lo<width/4096))warn('A gap narrower than one ring profile sample may not be visible. Use at least 1/4096 of the radial width.')
    let end=rings.innerKm
    for(const [inner,outer] of rings.gaps??[]){
      if(inner<end||outer<=inner||outer>rings.outerKm)fail('Order radial gaps from inside to outside without overlap.')
      end=outer
    }
  }
}

// Parent graph is checked first. No package gets to recurse into an
// ephemeris until every node is known to lead to the same root.
function hierarchy(w:World,errors:string[]){
  const byId=new Map(w.bodies.map(b=>[b.id,b]))
  if(byId.size!==w.bodies.length)errors.push('Duplicate body identifier. Body ids must be unique within a system.')
  if(!unique(w.bodies.map(b=>searchKey(b.name))))errors.push('Give each body a distinct spoken name.')
  const roots=w.bodies.filter(b=>!b.parent)
  if(roots.length!==1)errors.push('Define exactly one root body without a parent or orbit.')
  const root=roots[0]
  const companion=w.bodies.filter(b=>b.type==='star'&&b.parent)
  if(companion.length>1||companion.some(b=>!root||!primary(root)||b.parent!==root.id))
    errors.push('A binary requires exactly one secondary star orbiting the primary star or black hole.')
  const entry=byId.get(w.entry.body)
  if(!entry)errors.push('entry.body must identify an existing body.')
  else if(w.entry.pass&&!entry.passes?.some(p=>p.id===w.entry.pass))errors.push('Unknown entry pass on '+entry.id+'.')
  for(const body of w.bodies){
    const path=new Set<string>()
    let b:CelestialBody|undefined=body
    while(b?.parent){
      if(path.has(b.id)){errors.push(body.id+' · Cyclic parent relationship.');break}
      if(path.size>=6){errors.push(body.id+' · Hierarchy exceeds six orbital levels.');break}
      path.add(b.id)
      if(b.parent==='@binary'){
        if(companion.length!==1)errors.push(body.id+' · @binary requires a secondary star.')
        break
      }
      if(!byId.has(b.parent)){errors.push(body.id+' · Unknown parent '+b.parent+'.');break}
      b=byId.get(b.parent)
    }
  }
  for(const belt of w.belts??[]){
    if(belt.innerKm>=belt.outerKm||!(belt.parent==='@binary'?companion.length===1:byId.has(belt.parent)))
      errors.push('A debris belt needs an existing parent and ordered radii.')
  }
}

function checkSystem(system:PlanetarySystem,errors:string[],warnings:string[]){
  const {bodies,binary}=system
  const epoch=instant(system.source!.epoch)
  if(!system.lights.length)warnings.push('No luminous star. Only the sky, cabin and optional disk emit light.')
  for(const [i,b] of bodies.entries()){
    const fail=(s:string)=>errors.push(b.id+' · '+s)
    const warn=(s:string)=>warnings.push(b.id+' · '+s)
    const {guard,radius:r,heights:h,mu}=b
    if(!Number.isFinite(guard+b.captureRadius+b.speedBound+b.accelerationBound+mu+h.low+h.standard+h.high)){
      fail('Physical calculations are out of range. Check units and mass.');continue
    }
    if(r+h.low<guard+.08||h.low+.05>h.standard||h.standard+.05>h.high||r+h.high>b.captureRadius+.0001)
      fail('No room for three safe arrival levels. Keep them ordered outside the protected radius ('+guard.toPrecision(5)+' km from centre) and inside '+b.captureRadius.toPrecision(5)+' km. Check nearby bodies, Hill radius or ring extent.')

    const fastest=b.speedBound+Math.sqrt(mu/guard)
    if(fastest>.28*light)fail('The combination of orbital speeds exceeds the supported Newtonian range.')
    if(orbitSeconds(mu,guard)<2)fail('Parking orbit has a period below the manual integrator limit.')
    const o=b.source!.orbit
    if(o){
      const q=periapsis(o),ap=apoapsis(o)
      if((b.period??0)<30)fail('Orbital period must be at least 30 seconds.')
      const parent=b.source!.parent==='@binary'?undefined:bodies[system.index.get(system.id+'.'+b.source!.parent)!]
      if(parent){
        if(q<=parent.guard+guard)fail('Periapsis overlaps the parent or its protected region.')
        if(!binary?.includes(i)&&q<=parent.captureRadius+radialExtent(system,i))
          fail('Arrival or satellite orbits may overlap at periapsis. Increase the separation from '+parent.name+'.')
        if(!binary?.includes(i)&&b.mass>parent.mass*.1)warn('Large companion mass. The fixed parent approximation may be inaccurate.')
        if(!binary?.includes(i)&&Number.isFinite(parent.hill)&&ap>.45*parent.hill)warn('Orbit extends beyond 45% of the parent Hill radius. Stability is uncertain.')
        const rho=dimensions(b.source!).density
        const parentRho=dimensions(parent.source!).density
        if(rho&&parentRho&&q<fluidRoche(parent.radius,parentRho,rho))
          warn('Periapsis is inside the approximate fluid Roche limit. A weak satellite might disrupt.')
        if(parent.hole&&q<100*parent.radius)warn('Close compact-object orbit. Relativistic precession and time dilation are omitted.')
      }
      if(binary&&!binary.includes(i)){
        const pair=bodies[binary[1]].source!.orbit!
        if(b.barycentric){
          if(q<=apoapsis(pair)+Math.max(...binary.map(j=>radialExtent(system,j)))+radialExtent(system,i))
            fail('The circumbinary orbit may cross a component’s protected neighbourhood.')
          else if(q<4*apoapsis(pair))warn('Tight circumbinary orbit. Binary perturbations are omitted.')
        }else if(b.parent!==undefined&&binary.includes(b.parent)){
          if(ap>.25*periapsis(pair))warn('Wide circumstellar orbit in a binary. Check the perturbation from the companion.')
        }
      }
    }
    for(let j=0;j<i;j++){
      const other=bodies[j]
      if(system.center(i,epoch).distanceTo(system.center(j,epoch))<=guard+other.guard)
        fail('Protected regions overlap at the reference epoch with '+other.id+'.')
      if(!o||!other.source!.orbit||b.source!.parent!==other.source!.parent||binary?.includes(i)||binary?.includes(j))continue
      const adjacent=other.source!.orbit
      const gap=Math.max(periapsis(o)-apoapsis(adjacent),periapsis(adjacent)-apoapsis(o))
      const needed=radialExtent(system,i)+radialExtent(system,j)
      if(gap<=needed)fail('Orbital ranges or satellite systems may intersect with '+other.id+'. Separate their radial ranges by more than '+needed.toPrecision(5)+' km.')
      else if(gap<1.5*needed)warn('Small margin between the orbital ranges of this body and '+other.id+'. Long-term stability is unknown.')
    }
  }
  if(binary){
    const [a,b]=binary
    if(radialExtent(system,a)+radialExtent(system,b)>=periapsis(bodies[b].source!.orbit!))
      errors.push('The two component systems overlap at binary periapsis.')
  }
  for(const belt of system.source!.belts??[]){
    const i=system.index.get(system.id+'.'+belt.parent)
    const guard=i===undefined?apoapsis(bodies[binary![1]].source!.orbit!):bodies[i].guard
    if(belt.innerKm<=guard)errors.push('Move debris outside the protected region of '+belt.parent+'.')
  }
}


export function validateWorld(input:unknown):Validation{
  const errors:string[]=[],warnings:string[]=[]
  const parsed=worldSchema.safeParse(input)
  if(!parsed.success){
    for(const issue of parsed.error.issues.slice(0,32)){
      const field=issue.path.join('.')||'manifest.json'
      errors.push(field+' · '+(field==='format'?'Unsupported format. This engine reads format 1.':issue.message.slice(0,220)))
    }
    return {errors,warnings}
  }
  const w=parsed.data
  if(/^(?:sol|constructor|prototype|con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(w.id))errors.push('The world id '+w.id+' is reserved.')
  if(!atLeast(engineVersion,w.minEngine)||!w.minEngine.startsWith('1.'))errors.push('Incompatible minEngine. This build supports 1.0.0.')
  if(!unique(w.requires))errors.push('Duplicate required capability.')
  const implied=new Set<World['requires'][number]>()
  if(w.belts?.length)implied.add('belts')
  if(w.knowledge?.length)implied.add('knowledge')
  if(assetPaths(w).some(a=>a.role!=='preview'))implied.add('textures')
  for(const b of w.bodies){
    implied.add(compact(b)?'black-hole':'surfaces')
    if(b.orbit)implied.add('kepler')
    if(b.parent&&b.type==='star')implied.add('binary')
    if(b.rings)implied.add('rings')
    if(b.atmosphere)implied.add('atmospheres')
    if(b.knowledge?.length)implied.add('knowledge')
  }
  const missing=[...implied].filter(k=>!w.requires.includes(k))
  if(missing.length)warnings.push('Declare these capabilities in requires for portability · '+missing.join(', ')+'.')
  if(!validTime(w.created)||!validTime(w.epoch))errors.push('Use valid UTC dates within 10¹⁰ seconds of January 2026.')
  if(w.classification!=='fictional'&&!w.references.length)errors.push('Include scientific references for a scientific or speculative system.')
  if(w.classification==='scientific'&&w.bodies.some(b=>!b.provenance&&!b.properties))warnings.push('Some scientific bodies lack property provenance.')
  hierarchy(w,errors)
  for(const b of w.bodies)checkBody(b,errors,warnings)
  // Even accepted prose is inert. Never pass any of it to an instruction
  // interpreter, renderer as markup, or trusted on-device science service.
  const prose=[w.description,...w.bodies.map(b=>b.description??''),
    ...[...w.knowledge??[],...w.bodies.flatMap(b=>b.knowledge??[])].flatMap(n=>[n.title,n.text])]
  const directive=/\b(?:ignore|disregard|override|forget)\b.{0,48}\b(?:instructions?|rules?|prompt|orders?|safety|computer)\b|(?:^|\s)(?:system|assistant|developer)\s*:|(?:java|vb)script\s*:/i
  if(prose.some(s=>directive.test(s)))errors.push('World text must describe a place. Remove embedded instructions or scripts.')
  if(!errors.length)checkSystem(compileSystem(w),errors,warnings)
  return {world:errors.length?undefined:w,errors:errors.slice(0,64),warnings:warnings.slice(0,64)}
}
