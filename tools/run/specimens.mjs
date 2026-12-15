// Development-only contact sheet rendered with the game's WebGL2 material.
// Use "node tools/run/specimens.mjs ice/review 0" with Vite on port 4630.
import {chromium} from 'playwright'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
const [tag='ice/review',first='0',clock='2.5']=process.argv.slice(2)
const folder='../artifacts/saturn-run/'+tag
await mkdir(folder,{recursive:true})
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=metal']})
try{
  const page=await browser.newPage({viewport:{width:1320,height:880}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.route('**/lab.html',r=>r.fulfill({contentType:'text/html',body:'<style>body{margin:0;background:#10151d}canvas{display:block}span{position:absolute;color:white;font:12px monospace;opacity:.68}</style><canvas></canvas>'}))
  await page.route('**/src/run/ice.ts*',async route=>{
    const response=await route.fetch()
    const body=(await response.text()).replace('export async function iceField','window.THREE=T;export async function iceField').replace(/for\s*\(const b of grit\)/,'for(const b of [])')
    await route.fulfill({response,body})
  })
  await page.goto('http://127.0.0.1:4630/lab.html')
  await page.evaluate(async([first,t])=>{
    const {iceField}=await import('/src/run/ice.ts')
    const {grainTexture}=await import('/src/run/sky.ts')
    const {freshPose}=await import('/src/run/course.ts')
    const T=window.THREE
    const scene=new T.Scene()
    const renderer=new T.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true})
    renderer.setSize(innerWidth,innerHeight)
    renderer.setClearColor(0x19212a)
    const camera=new T.OrthographicCamera(-154,154,102.67,-102.67,.5,1200)
    camera.position.set(0,0,76)
    const field=await iceField(grainTexture(),false)
    scene.add(field.group)
    const ice=Array.from({length:24},(_,i)=>{
      const col=i%6,row=Math.floor(i/6)
      const tag=document.createElement('span')
      tag.style.left=col*220+9+'px';tag.style.top=row*220+196+'px'
      tag.textContent=String(first+i);document.body.append(tag)
      return {x:(col-2.5)*51.333,y:(1.5-row)*51.333,s:94,r:15,key:first+i,dx:0,dy:0,ds:0,epoch:0,rate:0}
    })
    field.draw({...freshPose(),t,speed:30},{ice},0,t,0,0)
    renderer.render(scene,camera)
  },[Number(first),Number(clock)])
  assert.deepEqual(errors,[])
  await page.screenshot({path:folder+'/shapes-'+first+'.jpg',type:'jpeg',quality:97})
}finally{await browser.close()}
