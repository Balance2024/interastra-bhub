// Hold position and time fixed in a development-only scene. Change just
// lateral velocity, then compare the actual background pixels on the GPU.
import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const dir='../artifacts/saturn-run/'+(process.argv[2]||'check')+'/camera'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=metal']})
try{
  const page=await browser.newPage({viewport:{width:960,height:600}})
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  await page.route('**/lab.html',route=>route.fulfill({contentType:'text/html',body:'<style>body{margin:0}canvas{width:100%;height:100%}</style><canvas></canvas>'}))
  // Hiding the hull and its two plumes lets the test compare the entire
  // ice field. Inspect the actual instance transforms for both headings.
  await page.route('**/src/run/craft.ts*',async route=>{
    const response=await route.fetch()
    const code=await response.text()
    const body=code.replace(/return\s*\{\s*group,\s*uniforms,\s*hull\s*\}/,'window.shipGroup=group;return {group,uniforms,hull}')
    await route.fulfill({response,body})
  })
  await page.route('**/src/run/ice.ts*',async route=>{
    const response=await route.fetch()
    const code=await response.text()
    const body=code.replace(/return\s*\{\s*group,\s*draw\s*\}/,'window.fieldGroup=group;return {group,draw}')
    await route.fulfill({response,body})
  })
  await page.goto('http://127.0.0.1:4630/lab.html')
  const report=await page.evaluate(async()=>{
    const {stage}=await import('/src/run/scene.ts')
    const {Course,freshPose}=await import('/src/run/course.ts')
    const canvas=document.querySelector('canvas')
    const scene=await stage(canvas),course=new Course(20261215)
    const gl=canvas.getContext('webgl2')
    const {width,height}=canvas
    function frame(vx,t,s=437){
      const p={...freshPose(),s,t,vx,speed:114}
      scene.draw(p,course,t,0)
      const pixels=new Uint8Array(width*height*4)
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
      return pixels
    }
    window.draw=frame
    const left=frame(-145,4),right=frame(145,4)
    window.shipGroup.visible=false
    // No warnings at the launch point. Further in, amber reflections
    // depend on heading, so compare the geometry separately from colour.
    const a=frame(-145,0,0),b=frame(145,0,0)
    const transforms=()=>window.fieldGroup.children.flatMap(m=>Array.from(m.instanceMatrix.array.subarray(0,m.count*16)))
    const farLeft=frame(-145,4),before=transforms()
    const farRight=frame(145,4),after=transforms()
    const c=frame(-145,4.9)
    const matricesEqual=before.length===after.length&&before.every((n,i)=>n===after[i])
    window.shipGroup.visible=true
    let ship=0,changed=0,drift=0,warningPixels=0
    for(let i=0;i<a.length;i+=4){
      if(left[i]!==right[i]||left[i+1]!==right[i+1]||left[i+2]!==right[i+2])ship++
      if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2])changed++
      if(farLeft[i]!==farRight[i]||farLeft[i+1]!==farRight[i+1]||farLeft[i+2]!==farRight[i+2])warningPixels++
      if(Math.abs(farLeft[i]-c[i])+Math.abs(farLeft[i+1]-c[i+1])+Math.abs(farLeft[i+2]-c[i+2])>35)drift++
    }
    return {width,height,background:width*height,changed,ship,drift,warningPixels,matricesEqual,instances:before.length/16,renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}
  })
  for(const [name,vx,t] of [['left',-145,4],['right',145,4],['drift',-145,4.9]]){
    await page.evaluate(([vx,t])=>{window.draw(vx,t)},[vx,t])
    await page.screenshot({path:dir+'/'+name+'.png'})
  }
  console.log(report,errors)
  await writeFile(dir+'/report.json',JSON.stringify({...report,errors},null,2))
  assert.deepEqual(errors,[])
  assert.equal(report.changed,0)
  assert.ok(report.matricesEqual&&report.instances>50)
  assert.ok(report.ship>5000&&report.drift>2000)
}finally{await browser.close()}
