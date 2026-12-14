import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile,readdir} from 'node:fs/promises'
import {readPackage} from '../src/packages/archive.ts'
import entries from '../src/catalogue.json' with {type:'json'}

import destinations from '../creator/destinations.json' with {type:'json'}
import studies from '../creator/comparisons.json' with {type:'json'}
import groups from '../creator/ideas.json' with {type:'json'}

const get=name=>readFile(new URL('../public/'+name,import.meta.url))
const hash=data=>createHash('sha256').update(data).digest('hex')

test('The gallery contains exactly one entry per packaged world and uses local paths',async()=>{
  assert.equal(new Set(entries.map(w=>w.id)).size,entries.length)
  assert.deepEqual((await readdir(new URL('../public/worlds/',import.meta.url))).sort(),entries.map(w=>w.file).sort())
  for(const w of entries){
    assert.match(w.id,/^[a-z][a-z0-9-]{0,39}$/)
    assert.equal(w.file,w.id+'-'+w.version+'.interastra')
    assert.equal((await get('views/'+w.id+'.jpg')).readUInt16BE(),0xffd8)
  }
})
for(const item of entries)test('Installable gallery revision · '+item.name,async()=>{
  const bytes=await get('worlds/'+item.file)
  assert.equal(bytes.length,item.bytes)
  assert.equal(hash(bytes),item.archiveSha256)
  const {world,digest}=await readPackage(new Blob([bytes]))
  assert.equal(world.id,item.id)
  assert.equal(world.name,item.name)
  assert.equal(world.version,item.version)
  assert.equal(world.creator,item.by)
  assert.equal(world.classification,item.mode)
  assert.equal(world.bodies.length,item.bodies)
  assert.equal(digest,item.digest)
})
test('Reject an incomplete package',async()=>{
  const data=await get('worlds/'+entries[0].file)
  await assert.rejects(readPackage(new Blob([data.subarray(0,data.length-16)])))
})
test('Creator downloads match the release checksums',async()=>{
  const sums=(await get('downloads/ARCHIVES.sha256')).toString().trim().split(/\r?\n/)
  assert.equal(sums.length,5)
  for(const line of sums){
    const [digest,name]=line.split(/\s+/)
    assert.match(name,/^interastra-creator[-.\w]+\.zip$/)
    assert.equal(hash(await get('downloads/'+name)),digest)
  }
})

test('Creator offers the matching five downloads and 46 prompts',async()=>{
  const html=await readFile(new URL('../creator/index.html',import.meta.url),'utf8')
  const files=(await get('downloads/creator-r2.sha256')).toString().trim().split(/\r?\n/)
  assert.equal(files.length,5)
  const links=new Set(Array.from(html.matchAll(/href="\/downloads\/([^"]+\.zip)"/g),m=>m[1]))
  for(const row of files){
    const [digest,name]=row.split(/\s+/)
    assert.equal(hash(await get('downloads/'+name)),digest)
    assert.ok(links.delete(name))
  }
  assert.equal(links.size,0)
  const prompts=groups.flatMap(g=>g.items)
  assert.equal(prompts.length,46)
  assert.deepEqual(prompts.map(p=>p.n),Array.from({length:46},(_,i)=>i+1))
})
test('Creator covers all packaged bodies and has one video per world',async()=>{
  let total=0
  for(const w of entries){
    const {places}=destinations[w.id]
    const {world}=await readPackage(new Blob([await get('worlds/'+w.file)]))
    assert.deepEqual(places.map(b=>b.id).sort(),world.bodies.map(b=>b.id).sort())
    assert.ok(places.some(b=>b.id===w.cover))
    assert.equal((await get('flights/'+w.id+'.webm')).readUInt32BE(),0x1a45dfa3)
    for(const b of places){
      assert.equal((await get('portraits/'+w.id+'/'+b.id+'.webp')).toString('ascii',8,12),'WEBP')
      total++
    }
  }
  assert.equal(total,64)
})
test('Comparison pairs show two distinct renders of a known destination',async()=>{
  assert.equal(new Set(studies.map(s=>s.id)).size,13)
  for(const s of studies){
    assert.ok(destinations[s.system].places.some(b=>b.id===s.body))
    const images=await Promise.all([0,1].map(i=>get('comparisons/'+s.id+'-'+i+'.webp')))
    assert.notEqual(hash(images[0]),hash(images[1]))
  }
})
