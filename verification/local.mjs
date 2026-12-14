import {randomBytes} from 'node:crypto'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const site='https://interastra.online'
const loopback=new Set(['127.0.0.1','::1','::ffff:127.0.0.1'])
function sameOrigin({headers,socket}){
  const scheme=socket.encrypted?'https':'http'
  const port=socket.localPort===(socket.encrypted?443:80)?'':':'+socket.localPort
  return loopback.has(socket.remoteAddress)&&
    ['localhost','127.0.0.1','[::1]'].some(host=>headers.host===host+port)&&
    headers.origin===scheme+'://'+headers.host
}

// Keep the local key in memory for the lifetime of this Vite server only.
// Nothing here forwards traffic to the public site.
export function flightMiddleware(load){
  const env={FLIGHT_SECRET:randomBytes(32).toString('hex'),RATE:{limit:async()=>({success:true})}}
  return async(req,res,next)=>{
    if(!req.url.startsWith('/_flight/'))return next()
    res.setHeader('Cache-Control','no-store')
    const fail=status=>{res.statusCode=status;res.end()}
    if(req.method!=='POST')return fail(405)
    if(!sameOrigin(req))return fail(403)
    if(!/^\/_flight\/[a-z-]+$/.test(req.url))return fail(404)
    const size=Number(req.headers['content-length'])
    if(!Number.isSafeInteger(size)||size<0||size>4096)return fail(413)
    try{
      const headers=new Headers({origin:site,'cf-connecting-ip':req.socket.remoteAddress})
      for(const name of ['content-length','content-type','content-encoding','sec-fetch-site']){
        if(req.headers[name])headers.set(name,req.headers[name])
      }
      const chunks=[]
      for await(const chunk of req)chunks.push(chunk)
      const body=Buffer.concat(chunks)
      if(body.length!==size)return fail(400)
      const request=new Request(site+req.url,{method:'POST',headers,body})
      const {default:worker}=await load()
      const response=await worker.fetch(request,env)
      res.statusCode=response.status
      response.headers.forEach((value,name)=>res.setHeader(name,value))
      res.end(Buffer.from(await response.arrayBuffer()))
    }catch(error){
      console.error('Local flight service unavailable',error)
      fail(503)
    }
  }
}

function install({config,middlewares}){
  // A variable file URL keeps the Worker and its TS imports in Node 24,
  // outside Vite's config bundling and client module graph.
  const file=process.env.FLIGHT_BUNDLE==='1'?'.flight-worker/worker.mjs':'verification/worker.mjs'
  const entry=pathToFileURL(resolve(config.root,file)).href
  middlewares.use(flightMiddleware(()=>import(entry)))
}
export const localFlights={name:'local-flight-verification',configureServer:install,configurePreviewServer:install}
