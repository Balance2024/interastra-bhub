// Build an offline, in-memory WebGL entry. Requests are fulfilled using
// the fixed release packages and two local star catalogue files only.
import {chromium} from 'playwright'
import {build} from 'vite'
import {join,resolve,extname} from 'node:path'

import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {mkdir,writeFile,readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {readPackage} from '../../src/packages/archive.ts'
const here=fileURLToPath(new URL('.',import.meta.url)),root=resolve(here,'../..')
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const [output,...ids]=process.argv.slice(2)
const compare=ids[0]==='--compare'
if(compare)ids.shift()
const variations=JSON.parse(await readFile(join(root,'creator/comparisons.json')))
const dest=resolve(output)
const worlds=JSON.parse(await readFile(join(root,'src/catalogue.json')))
const settings=JSON.parse(await readFile(join(here,'settings.json')))
const entry=join(here,'render.js')
const built=await build({configFile:false,root,publicDir:false,logLevel:'error',worker:{format:'es'},
  build:{target:'esnext',write:false,minify:false,rollupOptions:{input:entry}}})
const assets=new Map()
for(const part of built.output)assets.set('/'+part.fileName,part.code??part.source)
const main=built.output.find(a=>a.isEntry).fileName
for(const file of ['hyg41.bin','hyg-names.json'])assets.set('/maps/'+file,await readFile(join(root,'public/maps',file)))
await mkdir(dest)
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=metal']})
const results={browser:'Chromium '+browser.version(),worlds:{}}
const errors=[]
try{
  for(const w of worlds){
    if(ids.length&&!ids.includes(w.id))continue
    const {cover,angles}=settings[w.id]
    const file=join(root,'public/worlds',w.file)
    const bytes=await readFile(file)
    assert.equal(sha(bytes),w.archiveSha256)
    const {world}=await readPackage(new Blob([bytes]))
    if(!compare)await mkdir(join(dest,w.id))
    assert.ok(world.bodies.some(b=>b.id===cover))
    const photos={}
    const jobs=compare?variations.filter(s=>s.system===w.id).flatMap(s=>s.values.map((value,i)=>({
      body:s.body,property:s.property,value,file:s.id+'-'+i+'.webp'
    }))):[null]
    for(const variant of jobs){
      const page=await browser.newPage()
      if(variant)await page.addInitScript(v=>window.variant=v,variant)
      page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
      page.on('console',m=>{if(['error','warning'].includes(m.type())&&!m.text().includes('ReadPixels'))console.log(m.text().slice(0,400))})
      await page.route('**/*',route=>{
        const url=new URL(route.request().url()),p=url.pathname
        if(url.origin!=='http://localhost')return route.abort()
        if(p==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><script type="module" src="/'+main+'"></script>'})
        if(p==='/world.interastra')return route.fulfill({path:file})
        if(!assets.has(p)){errors.push(p);return route.abort()}
        return route.fulfill({body:assets.get(p),contentType:extname(p)==='.js'?'text/javascript':'application/octet-stream'})
      })
      await page.goto('http://localhost/')
      await page.waitForFunction(()=>typeof window.plate==='function',null,{timeout:12000})
      for(const [n,b]of world.bodies.entries()){
        if(variant&&variant.body!==b.id)continue
        const ring=!!b.rings,hole=b.type==='black-hole',star=b.type==='star'
        const [azimuth,elevation,roll,fill]=angles[b.id]??(hole?[33,10,5,1.46]:ring?[46,21,17,1.46]:
          star?[38,12,3,.70]:[[54,14,15,.84],[-38,-16,-12,.86],[67,-8,-20,.88],[-58,22,24,.83]][n%4])
        const args={id:b.id,at:settings[w.id].at,width:1600,azimuth,elevation,roll,fill}
        const {image,...meta}=await page.evaluate(args=>window.plate(args),args)
        assert.equal(meta.digest,w.digest)
        const path=variant?.file??w.id+'/'+b.id+'.webp'
        const data=Buffer.from(image,'base64')
        await writeFile(join(dest,path),data)
        photos[b.id]={...args,...meta,file:path,sha256:sha(data)}
        console.log(w.id,b.id,Math.round(image.length*.75/1024)+' kB')
      }
      await page.close()
      assert.deepEqual(errors,[])
    }
    if(!compare)results.worlds[w.id]={cover,photos}
  }
}finally{await browser.close()}
if(!ids.length&&!compare)assert.equal(Object.values(results.worlds).flatMap(w=>Object.values(w.photos)).length,64)
if(!compare)await writeFile(join(dest,'index.json'),JSON.stringify(results,null,2)+'\n')
