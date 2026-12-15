// Optional local phone check. The control page is loopback only. A pilot
// gesture starts an in-memory copy of just the race on one private interface.
import {createServer} from 'node:http'
import {randomBytes} from 'node:crypto'
import {networkInterfaces} from 'node:os'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
const execute=promisify(execFile)
const source=new URL('../../dist/',import.meta.url)
const loopback=process.argv.includes('--test-local')
const control=loopback?4644:4634
const play=control+1
const home='http://127.0.0.1:'+control
const action=randomBytes(22).toString('hex')
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.gz':'application/octet-stream'}
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; img-src 'self' data: blob:; media-src 'self' blob:; base-uri 'none'; object-src 'none'; form-action 'self'"}
const privateV4=s=>/^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(s)
function adapter(){
  if(loopback)return {address:'127.0.0.1',netmask:'255.255.255.255'}
  for(const [name,all] of Object.entries(networkInterfaces())){
    if(!/^en[0-9]+$/.test(name))continue
    const a=all.find(info=>!info.internal&&info.family==='IPv4'&&privateV4(info.address))
    if(a)return a
  }
  throw Error('Connect the Mac to your private Wi-Fi network and try again.')
}
const ip=value=>value.split('.').reduce((a,n)=>(a<<8)|Number(n),0)
const missing=res=>res.writeHead(404,headers).end()

async function bundle(prefix){
  const files=new Map()
  let doc=await readFile(new URL('saturn-run/index.html',source),'utf8')
  const list=new Set([...doc.matchAll(/(?:href|src)="(\/assets\/[\w.-]+\.(?:css|js))"/g)].map(m=>m[1]))
  list.add('/maps/2k_saturn.jpg');list.add('/maps/voyager.png');list.add('/insignia.svg')
  const pathFor=s=>s.replaceAll('/assets/',prefix+'assets/').replaceAll('/maps/',prefix+'maps/').replaceAll('/insignia.svg',prefix+'insignia.svg')
  const names=/\/assets\/(?:meridian\.bin-[\w-]+\.gz|frost-[\w-]+\.png)/g
  for(const file of list){
    if(!/^\/(?:assets|maps)\/[\w.-]+$/.test(file)&&file!=='/insignia.svg')throw Error('Unexpected file')
    let bytes=await readFile(new URL(file.slice(1),source))
    if(file.endsWith('.js')&&file.startsWith('/assets/saturnRun-')){
      const code=bytes.toString()
      for(const match of code.matchAll(names))list.add(match[0])
      bytes=Buffer.from(pathFor(code))
    }
    files.set(prefix+file.slice(1),{type:types[extname(file)],bytes})
  }
  if(![...list].some(f=>f.endsWith('.gz'))||![...list].some(f=>f.startsWith('/assets/frost-')))throw Error('Build the current race with npm run build first.')
  doc=pathFor(doc).replace('href="/"','href="'+prefix+'"')
  files.set(prefix,{type:types['.html'],bytes:Buffer.from(doc)})
  return files
}

let live,busy=false,timer
function stop(){
  clearTimeout(timer)
  if(live){live.server.close();live.server.closeAllConnections()}
  live=undefined
}
function expire(){
  clearTimeout(timer)
  timer=setTimeout(stop,60*60*1000)
}
async function start(){
  const {address,netmask}=adapter()
  const prefix='/'+randomBytes(18).toString('base64url')+'/'
  const url='http://'+address+':'+play+prefix
  const files=await bundle(prefix)
  let image=''
  try{
    const {stdout}=await execute('/usr/bin/swift',[fileURLToPath(new URL('code.swift',import.meta.url)),url],{encoding:'buffer',timeout:25000})
    if(stdout.length>0)image='data:image/png;base64,'+stdout.toString('base64')
  }catch{/* The typed address still works without Swift. */}
  const server=createServer((req,res)=>{
    const {remoteAddress:remote}=req.socket
    if(!remote||!loopback&&!privateV4(remote)||(ip(remote)&ip(netmask))!==(ip(address)&ip(netmask))||
        req.headers.host!==address+':'+play||!['GET','HEAD'].includes(req.method))return missing(res)
    const asset=files.get(req.url)
    if(!asset)return missing(res)
    expire()
    res.writeHead(200,{...headers,'Content-Type':asset.type,'Content-Length':asset.bytes.length})
    res.end(req.method==='HEAD'?undefined:asset.bytes)
  })
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(play,address,resolve)})
  live={server,url,image};expire()
}
function html(error=''){
  const status=live?'Scan to fly':'Play on your phone'
  const card=live?
    (live.image?'<img alt="Saturn Run QR code" src="'+live.image+'">':'')+
    '<p>Use your phone’s camera on the same Wi-Fi, or type this address into its browser.</p><code>'+live.url+'</code>':
    '<p>Connect your phone to the same private Wi-Fi as this Mac. Start a local preview to get a QR code.</p>'
  return `<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Saturn Run · Phone preview</title><style>
    *{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at 60% 0,#193048,#070d17 58%);color:#fff8ef;font:17px/1.5 -apple-system,BlinkMacSystemFont,Arial,sans-serif;min-height:100vh;display:grid;place-items:center;text-align:center}
    main{max-width:min(490px,92vw);padding:40px 14px}h1{letter-spacing:-.04em;line-height:1.14;margin:17px auto 20px}
    b{text-transform:uppercase;font:italic 900 19px Helvetica,Arial,sans-serif}i{color:#ff8b40}
    img{width:min(325px,70vw);background:white;padding:22px;border-radius:15px;image-rendering:pixelated}
    p{color:#d4e0ed;text-wrap:pretty}code{font-size:14px;word-break:break-all;user-select:all}
    button{border:0;background:#ff934a;border-radius:8px;font:inherit;font-weight:650;color:#170e08;padding:14px 30px;cursor:pointer;margin:16px auto}
    small{color:#a0b6ca;display:block;font-size:14px;text-wrap:balance}
    </style><main><b>Saturn <i>Run</i></b><h1>${status}</h1>${card}${error?'<p role="alert">'+error+'</p>':''}
    <form action="/${action}/${live?'stop':'start'}" method="post">
    <button ${busy?'disabled':''}>${live?'Stop phone preview':'Start phone preview'}</button></form>
    <small>Only the race is available through this link. It closes after an hour without a request. You can keep flying in a loaded tab.</small></main></html>`
}
const controlServer=createServer(async(req,res)=>{
  if(req.headers.host!=='127.0.0.1:'+control)return missing(res)
  const show=error=>res.writeHead(200,{...headers,'Referrer-Policy':'same-origin','Content-Type':types['.html']}).end(html(error))
  if(req.method==='GET'&&req.url==='/')return show()
  if(req.method!=='POST'||req.headers.origin!==home||busy)return missing(res)
  if(req.url==='/'+action+'/start'&&!live){
    busy=true
    try{await start()}catch(e){
      console.error(e.code||e.message)
      busy=false
      return show('Check the build, your Wi-Fi and the availability of port '+play+'.')
    }finally{busy=false}
  }else if(req.url==='/'+action+'/stop')stop()
  else return missing(res)
  res.writeHead(303,{...headers,Location:'/'}).end()
})
controlServer.listen(control,'127.0.0.1',()=>{
  console.log('Phone preview controls on this Mac — '+home+'/')
  if(process.argv.includes('--open'))execFile('open',[home+'/'])
})
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{stop();controlServer.close();controlServer.closeAllConnections()})
