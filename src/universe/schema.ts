import {z} from 'zod'

// This same contract drives the browser worker, CLI and published JSON Schema.
// Keep it outside the normal Sol boot path. Never compile schema from packages.
z.config({jitless:true})
export const engineVersion='1.0.0'
export const capabilities=['kepler','binary','surfaces','textures','rings','atmospheres','black-hole','belts','knowledge'] as const
const limit=(min:number,max:number)=>z.number().min(min).max(max)
const fraction=limit(0,1)
const degrees=limit(-360,360)
const seed=z.int().min(0).max(4294967295)
const slug=z.string().regex(/^[a-z][a-z0-9-]{0,39}$/, 'Use 1–40 lower-case letters, digits or hyphens, starting with a letter.')
// JSON Schema measures strings in Unicode code points. JS .length counts
// UTF-16 units, so a non-BMP letter would otherwise consume two places.
function bounded(s:z.ZodString,limit:number){
  return s.refine(value=>value.length<=limit||value.length<=limit*2&&Array.from(value).length<=limit,
    'Use at most '+limit+' characters.').meta({maxLength:limit})
}
const name=bounded(z.string().min(1).regex(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .’'+-]*$/u,'Use a short name in plain text.'),32)
const text=(size:number)=>bounded(z.string().min(1)
  .regex(/^[^<>\x00-\x1F\x7F-\x9F\u200B-\u200F\u2028-\u202E\u2066-\u2069\uFEFF]+$/,'Use one line of plain text without tags, control codes or direction overrides.')
  .regex(/\S/,'Please supply text.'),size)
const classification=z.enum(['scientific','speculative','fictional'])
const color=z.string().regex(/^#[0-9a-fA-F]{6}$/,'Use #rrggbb.')
const image=z.string().max(128).regex(/^assets\/(?:[a-z0-9][a-z0-9_-]{0,47}\/){0,2}[a-z0-9][a-z0-9_-]{0,47}\.png$/,'Use a relative lower-case assets/…png path.')
const version=z.string().regex(/^(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})$/,'Use three version numbers, e.g. 1.0.0.')
const time=z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/,'Use UTC, e.g. 2026-01-01T00:00:00Z.')
const period=limit(-1e7,1e7)
const level=z.enum(['low','standard','high'])
const km=limit(0.01,2e12)
const point=limit(-1e6,1e6)

const elements=z.strictObject({
  semiMajorKm:km,
  eccentricity:limit(0,.98).optional(),
  inclinationDeg:limit(0,180).optional(),
  nodeDeg:degrees.optional(),
  periapsisDeg:degrees.optional(),
  meanAnomalyDeg:degrees.optional(),
  epoch:time.optional()
}).describe('Bound Kepler ellipse relative to the parent at the given UTC epoch. Angles in degrees.')
const surface=z.strictObject({
  color:color.optional(),highlandColor:color.optional(),oceanColor:color.optional(),
  iceColor:color.optional(),accentColor:color.optional(),
  oceanCoverage:fraction.optional(),seaLevel:fraction.optional(),lavaCoverage:fraction.optional(),
  mountains:fraction.optional(),craters:fraction.optional(),iceCoverage:fraction.optional(),
  reflectivity:fraction.optional(),storms:fraction.optional(),bands:fraction.optional(),
  scale:limit(.3,6).optional(),reliefKm:limit(0,1000).optional(),
  albedoMap:image.optional(),heightMap:image.optional(),normalMap:image.optional()
})
const atmosphere=z.strictObject({
  color,heightKm:limit(.01,1e5),density:limit(0,3).optional(),haze:fraction.optional(),
  cloudCoverage:fraction.optional(),cloudPeriodHours:period.optional(),
  cloudMap:image.optional(),sunsetColor:color.optional()
})
const rings=z.strictObject({
  innerKm:km,outerKm:km,color,thicknessKm:limit(0,2e7).optional(),opacity:fraction.default(.75),tiltDeg:degrees.default(0),
  variation:fraction.optional(),gaps:z.array(z.tuple([km,km])).max(16).optional()
}).describe('Ring radii and radial gaps are measured from the centre, in km.')
const disk=z.strictObject({
  innerRs:limit(3,80).default(3),outerRs:limit(3.1,100).default(9),
  tiltDeg:degrees.default(0),nodeDeg:degrees.default(0),
  color:color.default('#ffb15b'),brightness:limit(.01,4).default(1)
}).describe('Illustrative emission around a Schwarzschild compact object. Distances in Schwarzschild radii.')
const pass=z.strictObject({
  id:slug,name,latitudeDeg:limit(-90,90),longitudeDeg:limit(-180,180)
})
const note=z.strictObject({
  title:text(64),text:text(560),classification,keywords:z.array(text(32)).max(12).optional()
})
const provenance=z.enum(['measured','derived','assumed','artistic'])
const body=z.strictObject({
  id:slug,name,type:z.enum(['star','rocky','gas-giant','ice-giant','dwarf','moon','asteroid','comet','black-hole']),
  description:text(480).optional(),provenance:provenance.optional(),
  properties:z.strictObject({
    size:provenance.optional(),mass:provenance.optional(),spin:provenance.optional(),
    orbit:provenance.optional(),appearance:provenance.optional(),radiation:provenance.optional()
  }).optional(),
  parent:z.union([slug,z.literal('@binary')]).optional(),orbit:elements.optional(),
  radiusKm:limit(.1,2e9).optional(),massKg:limit(1e8,2e41).optional(),
  densityKgM3:limit(.00001,1e9).optional(),muKm3S2:limit(6e-12,1.5e22).optional(),
  rotationHours:period.optional(),axialTiltDeg:limit(0,180).optional(),
  primeMeridianDeg:degrees.optional(),flattening:limit(0,.25).optional(),
  temperatureK:limit(1,1e6).optional(),luminosityW:limit(1e16,1e39).optional(),
  seed:seed.optional(),surface:surface.optional(),atmosphere:atmosphere.optional(),
  rings:rings.optional(),disk:disk.optional(),
  arrival:z.strictObject({
    default:level.optional(),altitudesKm:z.tuple([km,km,km]).optional()
  }).optional(),
  passes:z.array(pass).max(16).optional(),knowledge:z.array(note).max(16).optional()
})
const belt=z.strictObject({
  parent:z.union([slug,z.literal('@binary')]),innerKm:km,outerKm:km,
  inclinationDeg:degrees.optional(),nodeDeg:degrees.optional(),color,seed,
  count:z.int().min(8).max(3000)
})
export const worldSchema=z.strictObject({
  format:z.literal(1),id:slug,name,description:text(560),creator:text(100),version,
  classification,license:text(96),credits:z.array(text(240)).max(32),
  created:time,minEngine:version,requires:z.array(z.enum(capabilities)).max(capabilities.length),
  references:z.array(text(360)).max(32),preview:image.optional(),
  frame:z.literal('ECLIPJ2000'),positionPc:z.tuple([point,point,point]),epoch:time,
  entry:z.strictObject({body:slug,level:level.optional(),pass:slug.optional()}),
  bodies:z.array(body).min(1).max(48),belts:z.array(belt).max(4).optional(),
  knowledge:z.array(note).max(16).optional()
}).describe('Interastra 1 · a single system and its local body identifiers. See WORLD_FORMAT.md for physical constraints.')
export type World=z.infer<typeof worldSchema>
export type CelestialBody=z.infer<typeof body>
export type BodyType=CelestialBody['type']
export type Elements=z.infer<typeof elements>
export type Classification=World['classification']

export function jsonSchema(){
  const document=z.toJSONSchema(worldSchema,{
    io:'input',reused:'ref',
    override({jsonSchema:schema}){
      // In draft 2020-12, prefixItems constrains only the elements that
      // happen to exist. All tuples in this format have an exact length.
      if(Array.isArray(schema.prefixItems)){
        schema.minItems=schema.maxItems=schema.prefixItems.length
      }
    }
  })
  return {$id:'urn:interastra:world:1',title:'Interastra world 1',...document}
}
