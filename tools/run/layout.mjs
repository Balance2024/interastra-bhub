// Visit real app states, resize them and verify visibility and tap targets.
import {chromium,webkit} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const [name='layout',engine='chromium',port=4632,...sizes]=process.argv.slice(2)
const folder='../artifacts/saturn-run/'+name+'/layout-'+engine
await mkdir(folder,{recursive:true})
const browser=await (engine==='webkit'?webkit:chromium).launch({args:engine==='webkit'?[]:['--use-gl=angle','--use-angle=metal']})
const report={version:browser.version(),checks:[],errors:[]}
const failures=[],gallery=[]
try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1})
  page.on('pageerror',e=>report.errors.push(e.message))
  const until=state=>page.waitForSelector('body[data-state="'+state+'"]',{timeout:18000})
  const test=async(state)=>{
    for(const label of sizes.length?sizes:['320x568','360x640','375x667','390x844','430x932','540x720','768x1024','568x320','667x375','844x390','932x430','736x736','852x960','1024x768','1280x600','1366x768','1920x815']){
      const [width,height]=label.split('x').map(Number)
      await page.setViewportSize({width,height})
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
      const data=await page.evaluate(()=>{
        const issues=[]
        const elements=[...document.querySelectorAll('button,a,footer,#heading,#summary,#message,.tagline,.wordmark,.bestline,#eyebrow')]
        const visible=elements.filter(el=>el.getBoundingClientRect().width)
        const name=el=>el.id||el.getAttribute('class')||el.localName
        for(const el of visible){
          const r=el.getBoundingClientRect()
          if(r.right>innerWidth+.1||r.bottom>innerHeight+.1||r.left<-.1||r.top<-.1)
            issues.push([name(el),'clipped',Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)])
          if(el.matches('button,a')&&!el.contains(document.elementFromPoint(r.x+r.width*.5,r.y+r.height*.5)))issues.push([name(el),'covered'])
          for(const other of visible){
            if(el===other||el.contains(other)||other.contains(el)||visible.indexOf(el)>visible.indexOf(other))continue
            const s=other.getBoundingClientRect()
            if(Math.min(r.bottom,s.bottom)-Math.max(r.top,s.top)>1&&Math.min(r.right,s.right)-Math.max(r.left,s.left)>1)
              issues.push([name(el),'overlaps',name(other)])
          }
        }
        const box=document.querySelector('canvas').getBoundingClientRect()
        if(box.width!==innerWidth||box.height!==innerHeight)issues.push(['canvas','viewport',box.width,box.height])
        return {state:document.body.dataset.state,issues,controls:visible.length,width:innerWidth,height:innerHeight}
      })
      assert.equal(data.state,state)
      report.checks.push(data)
      if(data.issues.length)failures.push([state,label,data.issues])
      const bytes=await page.screenshot({path:folder+'/'+state+'-'+label+'.jpg',type:'jpeg',quality:91,scale:'css'})
      gallery.push({label,state,uri:'data:image/jpeg;base64,'+bytes.toString('base64')})
    }
    await page.setViewportSize({width:390,height:844})
  }
  await page.goto('http://127.0.0.1:'+port+'/saturn-run/')
  await until('title')
  await page.tap('#start')
  await until('result')
  await page.tap('#watch')
  await until('replay')
  await until('result')
  await page.waitForTimeout(800)
  report.saveButton=await page.isVisible('#save-clip')
  await test('result')
  await page.tap('#back')
  await until('title')
  await page.waitForTimeout(350)
  await test('title')
  await page.tap('#instructions')
  await until('help')
  await test('help')
  await page.close()
  const board=await browser.newPage({viewport:{width:1200,height:800}})
  for(const key of ['title','help','result']){
    const all=gallery.filter(s=>s.state===key)
    await board.setContent('<style>*{margin:0}body{display:grid;grid-template-columns:repeat(4,300px);background:#142335;color:white;font:12px system-ui}figure{text-align:center;padding:4px}img{width:100%;height:190px;object-fit:contain}</style>'+all.map(s=>'<figure><img src="'+s.uri+'"><figcaption>'+s.label+'</figcaption></figure>').join(''))
    await board.screenshot({path:folder+'/'+key+'.jpg',fullPage:true,type:'jpeg',quality:93})
  }
  console.log(report.checks.length,'viewports & panels',report.saveButton,'video',JSON.stringify(failures),report.errors)
  await writeFile(folder+'/report.json',JSON.stringify(report,null,2))
  assert.deepEqual(report.errors,[])
  assert.equal(failures.length,0)
}finally{await browser.close()}
