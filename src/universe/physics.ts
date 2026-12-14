import type {CelestialBody,Elements} from './schema.ts'

// CODATA 2022, IAU 2012 B2 & 2015 B3. Distances in the solver are km.
// G therefore has a factor of 10^-9 relative to the published SI number.
export const G=6.67430e-20
export const light=299792.458
export const sigma=5.670374419e-8
export const au=149597870.7
export const solarPower=3.828e26
export const parsec=au*648000/Math.PI
export const epoch=Date.UTC(2026,0,1)/1000
export const isFlightTime=(t:number)=>Number.isFinite(t)&&Math.abs(t)<1e10
export const utc=(t:number)=>new Date((epoch+t)*1000)
export const instant=(stamp:string)=>Date.parse(stamp)/1000-epoch
export const tau=2*Math.PI
export const rad=Math.PI/180
export const levels=['low','standard','high'] as const
export type Level=typeof levels[number]
export type Heights=Record<Level,number>

export const sphereVolume=(rKm:number)=>4*Math.PI/3*(1000*rKm)**3
export const escapeSpeed=(mu:number,rKm:number)=>Math.sqrt(2*mu/rKm)
export const circularSpeed=(mu:number,rKm:number)=>Math.sqrt(mu/rKm)
export const orbitSeconds=(mu:number,aKm:number)=>tau*Math.sqrt(aKm**3/mu)
export const surfaceGravity=(mu:number,rKm:number)=>1000*mu/(rKm*rKm)
export const irradiance=(watts:number,dKm:number)=>watts/(4*Math.PI*(1000*dKm)**2)
export const stellarPower=(temperature:number,rKm:number)=>4*Math.PI*(1000*rKm)**2*sigma*temperature**4
export function temperatureK(body:CelestialBody){
  if(body.temperatureK!==undefined)return body.temperatureK
  if(body.type!=='star')return 0
  return (body.luminosityW!/stellarPower(1,body.radiusKm!))**.25
}

// White-balanced three-band approximation to a black-body spectrum, for
// art direction only. Irradiance uses total bolometric power separately.
export function stellarColor(temp:number){
  const t=Math.min(100000,Math.max(800,temp))
  const bands=[640,545,448].map(nm=>Math.expm1(1.438776877e7/(nm*6600))/Math.expm1(1.438776877e7/(nm*t)))
  const top=Math.max(...bands)
  return '#'+bands.map(x=>Math.round(255*(x/top)**.46).toString(16).padStart(2,'0')).join('')
}
export const giant=(b:CelestialBody)=>b.type==='gas-giant'||b.type==='ice-giant'
export const compact=(b:CelestialBody)=>b.type==='black-hole'
export const primary=(b:CelestialBody)=>b.type==='star'||compact(b)
export function reliefKm(b:CelestialBody){
  return primary(b)||giant(b)?0:b.surface?.reliefKm??Math.min(.025*b.radiusKm!,12)
}
export function physicalColor(b:CelestialBody){
  if(b.type==='star')return stellarColor(temperatureK(b))
  if(compact(b))return b.disk?.color??'#c0c9e0'
  const tint=b.surface
  if((tint?.oceanCoverage??0)>.5&&tint?.oceanColor)return tint.oceanColor
  return tint?.color??(b.type==='ice-giant'?'#77b3d3':giant(b)?'#e5bf94':'#ae9e8e')
}

export function schwarzschild(mu:number){
  const horizon=2*mu/(light*light)
  return {horizon,photonSphere:1.5*horizon,isco:3*horizon,shadow:1.5*Math.sqrt(3)*horizon}
}
export function shadowAngle(rs:number,range:number){
  // Static observer outside the photon sphere, distant background.
  const u=rs/range
  return Math.asin(Math.min(1,1.5*Math.sqrt(3)*u*Math.sqrt(Math.max(0,1-u))))
}
export const periapsis=(o:Elements)=>o.semiMajorKm*(1-(o.eccentricity??0))
export const apoapsis=(o:Elements)=>o.semiMajorKm*(1+(o.eccentricity??0))
export const hillRadius=(q:number,m:number,parent:number)=>q*Math.cbrt(m/(3*parent))
export const fluidRoche=(radius:number,primaryDensity:number,satelliteDensity:number)=>2.44*radius*Math.cbrt(primaryDensity/satelliteDensity)
export const periSpeed=(o:Elements,mu:number)=>Math.sqrt(mu*(1+(o.eccentricity??0))/periapsis(o))

// The validator establishes existence and consistency before any use in flight.
export function dimensions(b:CelestialBody){
  const mu=b.muKm3S2??G*(b.massKg??b.densityKgM3!*sphereVolume(b.radiusKm!))
  const mass=mu/G
  const hole=compact(b)?schwarzschild(mu):undefined
  const radius=hole?.horizon??b.radiusKm!
  const equator=radius/Math.cbrt(1-(b.flattening??0))
  const pole=equator*(1-(b.flattening??0))
  const density=hole?undefined:mass/sphereVolume(radius)
  const temperature=temperatureK(b)
  const luminosity=b.type==='star'?b.luminosityW??stellarPower(temperature,radius):0
  const envelope=equator+Math.max(reliefKm(b),b.atmosphere?.heightKm??0)
  // For stellar-mass holes the 20 Rs boundary can have a sub-frame
  // orbital period. Move it out to at least 120 manual integration steps.
  const guard=hole?Math.max(radius*Math.max(20,(b.disk?.outerRs??0)*1.25),Math.cbrt(mu*(2.05/tau)**2)):
    Math.max(envelope+Math.max(.1,radius*(b.type==='star'?.12:.018)),(b.rings?.outerKm??0)*1.04)
  return {mu,mass,radius,equator,pole,density,hole,guard,temperature,luminosity}
}

export function altitudeLevels(b:CelestialBody,d:ReturnType<typeof dimensions>,bound:number):Heights{
  const {radius:r,guard:g,hole}=d
  if(b.arrival?.altitudesKm){
    const [low,standard,high]=b.arrival.altitudesKm
    return {low,standard,high}
  }
  // Fit three distinct parking orbits inside the available envelope. Short
  // local transfers need finite braking room even around a sub-km asteroid.
  const desired=hole?[1.1*g,1.6*g,3.2*g]:b.type==='star'?[2.4*r,3.2*r,5.6*r]:
    b.rings?[1.18*g,1.72*g,2.37*g]:[Math.max(1.09*r,1.045*g),Math.max(1.72*r,1.28*g),Math.max(3.6*r,1.65*g)]
  const floor=g+Math.max(.15,.013*r)
  const low=Math.max(floor,Math.min(desired[0],g+.25*(bound-g)))
  const standard=Math.min(Math.max(desired[1],low+Math.max(.15,.1*r)),low+.5*(bound-low))
  const high=Math.min(bound,Math.max(desired[2],standard+Math.max(.15,.1*r)))
  const round=(x:number)=>Math.round((x-r)*1e4)/1e4
  return {low:round(low),standard:round(standard),high:round(high)}
}
