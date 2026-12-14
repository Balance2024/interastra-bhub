// Stateless route timer. A ticket is a claim about one planned transfer,
// independent of a pilot's identity, previous journeys or local save.
import {validOrbit} from '../src/flight.ts'
import {planFlight,stateInOrbit} from '../src/navigation.ts'
import {bodies} from '../src/system.ts'
import {passFor} from '../src/passes.ts'
import {epoch,isFlightTime,levels,light} from '../src/universe/physics.ts'

const origin='https://interastra.online'
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
const reject=status=>new Response(null,{status,headers})
const reply=data=>Response.json(data,{headers})
const fields=(o,keys)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k))
const encoder=new TextEncoder()
const encode=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const decode=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))

async function sign(key,kind,route){
  const body=kind+'.'+encode(encoder.encode(JSON.stringify(route)))
  const signature=await crypto.subtle.sign('HMAC',key,encoder.encode(body))
  return body+'.'+encode(new Uint8Array(signature))
}
async function open(key,kind,token){
  if(typeof token!=='string'||!/^[a-z]+1\.[\w-]{1,3000}\.[\w-]{43}$/.test(token))return
  const [prefix,text,sig]=token.split('.')
  if(prefix!==kind)return
  try{
    const bytes=decode(sig)
    if(encode(bytes)!==sig||!await crypto.subtle.verify('HMAC',key,bytes,encoder.encode(kind+'.'+text)))return
    return JSON.parse(new TextDecoder().decode(decode(text)))
  }catch{return}
}

function routeFor(input,now){
  if(!fields(input,['from','start','body','level','limit','pass','weatherT']))return
  const {from,start,body,level,limit,pass,weatherT}=input
  if(!fields(from,['body','start','radial','tangent','radius','pass'])||
    !validOrbit(from)||from.start>start||!isFlightTime(start)||Math.abs((epoch+start)*1000-now)>10000||
    !isFlightTime(weatherT)||weatherT>start||!Number.isInteger(body)||!bodies[body]||
    !levels.includes(level)||!Number.isFinite(limit)||limit<light*.001-1e-9||limit>light||
    (pass!==undefined&&!passFor(body,pass)))return
  if(body===from.body&&!pass&&Math.abs(from.radius-bodies[body].radius-bodies[body].heights[level])<.01)return
  // Only the launch geometry uses the observed simulation instant. No
  // client time, initial position, duration or ETA grants elapsed credit.
  const state={...stateInOrbit(from,start),t:start,anchor:from,weatherT}
  const plan=planFlight(state,body,limit,level,pass)
  if(!plan.valid||!Number.isFinite(plan.total)||plan.total<=0)return
  const issued=Math.max(now,Math.ceil((epoch+start)*1000))
  return {id:crypto.randomUUID(),issued,due:issued+Math.ceil(plan.total*1000),
    from,start,limit,weatherT,destination:plan.destination}
}

async function handle(req,env){
  const url=new URL(req.url)
  if(url.origin!==origin||url.search||!/^\/_flight\/(time|depart|arrive|verify)$/.test(url.pathname))return reject(404)
  if(req.method!=='POST')return reject(405)
  const h=req.headers
  if(h.get('origin')!==origin||(h.has('sec-fetch-site')&&h.get('sec-fetch-site')!=='same-origin'))return reject(403)
  const size=Number(h.get('content-length'))
  if(!Number.isInteger(size)||size<2||size>4096||h.has('content-encoding')||h.get('content-type')!=='application/json')return reject(400)
  if(typeof env.FLIGHT_SECRET!=='string'||!/^[0-9a-f]{64}$/i.test(env.FLIGHT_SECRET)||!env.RATE)return reject(503)
  if(!(await env.RATE.limit({key:h.get('cf-connecting-ip')||'unknown'})).success)return reject(429)
  const body=await req.arrayBuffer()
  if(body.byteLength!==size)return reject(400)
  let input
  try{input=JSON.parse(new TextDecoder().decode(body))}catch{return reject(400)}
  const now=Date.now()
  if(url.pathname==='/_flight/time')return fields(input,[])?reply({now}):reject(400)
  const key=await crypto.subtle.importKey('raw',encoder.encode(env.FLIGHT_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify'])
  if(url.pathname==='/_flight/depart'){
    let route
    try{route=routeFor(input,now)}catch{return reject(422)}
    if(!route)return reject(422)
    return reply({now,...route,ticket:await sign(key,'flight1',route)})
  }
  const check=url.pathname==='/_flight/verify'
  const field=check?'receipt':'ticket'
  if(!fields(input,[field]))return reject(400)
  const route=await open(key,check?'arrival1':'flight1',input[field])
  if(!route)return reject(403)
  if(check)return now>=route.due?reply({now,...route}):reject(403)
  // A retry produces exactly the same proof, with the same unique trip id.
  if(now<route.due)return reply({now,...route})
  return reply({now,...route,receipt:await sign(key,'arrival1',route)})
}
export default {
  async fetch(req,env){
    try{return await handle(req,env)}catch{return reject(503)}
  }
}
