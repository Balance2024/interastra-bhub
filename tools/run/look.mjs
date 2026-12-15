import {chromium,webkit} from 'playwright'
import {mkdir} from 'node:fs/promises'
const [name='look',engine='chromium',port=4630,...sizes]=process.argv.slice(2)
const out='../artifacts/saturn-run/'+name
await mkdir(out,{recursive:true})
const browser=await (engine==='webkit'?webkit:chromium).launch({args:engine==='webkit'?[]:['--use-gl=angle','--use-angle=metal']})
try{
  for(const size of sizes.length?sizes:['1440x900','390x844','844x390']){
    const [width,height]=size.split('x').map(Number)
    const mobile=width<960||height<540
    const page=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:mobile?2:1})
    page.on('pageerror',e=>console.log(e.message))
    page.on('requestfailed',r=>console.log(r.url(),r.failure()))
    page.on('console',msg=>{if(!['log','debug','info'].includes(msg.type()))console.log(msg.text().slice(0,1300))})
    const start=Date.now()
    await page.goto('http://127.0.0.1:'+port+'/saturn-run/')
    await page.waitForSelector('body[data-state="title"],body[data-state="failed"]')
    const info=await page.evaluate(()=>{
      const canvas=document.querySelector('canvas'),gl=canvas.getContext('webgl2')
      return [document.body.dataset.state,gl&&gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),canvas.width,canvas.height]
    })
    console.log(size,...info,Date.now()-start)
    const snap=async tag=>page.screenshot({path:out+'/'+engine+'-'+size+'-'+tag+'.jpg',type:'jpeg',quality:94,scale:'css'})
    await page.waitForTimeout(680)
    await snap('title')
    if(info[0]==='failed')continue
    await page.click('#start')
    await page.waitForTimeout(1230)
    await snap('go')
    await page.waitForTimeout(1990)
    await snap('dodge')
    await page.waitForSelector('body[data-state="result"]',{timeout:18000})
    await snap('score')
    await page.close()
  }
}finally{await browser.close()}
