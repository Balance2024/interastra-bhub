// Workshop-only view of the separate chassis and wheel assemblies.
// Uses the local development server and never enters the runnable game.
import {chromium} from 'playwright'
import {fileURLToPath} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import {strict as assert} from 'node:assert'
const out=fileURLToPath(new URL('../../../artifacts/moon-rally/hubs/',import.meta.url))
await mkdir(out,{recursive:true})
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=metal']})
try{
  const page=await browser.newPage({viewport:{width:1320,height:580}})
  await page.route('**/wheel-check',route=>route.fulfill({contentType:'text/html',body:'<body style="margin:0;background:#09111e"><canvas></canvas></body>'}))
  await page.goto('http://127.0.0.1:'+(process.argv[2]||4680)+'/wheel-check')
  const data=await page.evaluate(async()=>{
    const T=await import('/node_modules/three/build/three.module.js')
    const {Rover,degrees,tick}=await import('/src/rally/physics.ts')
    const {vehicle}=await import('/src/rally/rover.ts')
    const {reflection}=await import('/src/rally/sky.ts')
    const render=new T.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true,preserveDrawingBuffer:true})
    render.setSize(1320,580);render.toneMapping=T.ACESFilmicToneMapping
    const environment=reflection(render)
    const angles=[]
    for(const steer of [-1,1]){
      const rover=new Rover({speed:12}),rig=vehicle()
      for(let i=0;i<1.15/tick;i++)rover.step({steer,pedal:1})
      const scene=new T.Scene(),eye=new T.PerspectiveCamera(35,660/580,.1,70)
      scene.background=new T.Color(0x0c141f)
      scene.environment=environment
      const light=new T.DirectionalLight(0xfff4de,4)
      light.position.set(-1,3,-2)
      scene.add(light,new T.HemisphereLight(0xdef3ff,0xffe6d4,.92),rig.root)
      const turn=[]
      for(const [i,w] of rover.wheels.entries()){
        rig.hubs[i].update(w.compression,w.steer,w.angle)
        const hub=rig.root.children.find(obj=>obj.isGroup&&Math.abs(obj.position.x-w.x)<1e-6&&Math.abs(obj.position.z-w.z)<1e-6)
        turn.push(hub.rotation.y*degrees)
        if(Math.abs(hub.rotation.y-w.steer)>1e-8)throw Error('Wheel angle mismatch')
      }
      angles.push(turn)
      eye.position.set(3.31,6.2,-6.57);eye.lookAt(0,.13,0)
      render.setScissorTest(true)
      render.setScissor(steer<0?0:660,0,660,580)
      render.setViewport(steer<0?0:660,0,660,580)
      render.render(scene,eye)
    }
    return angles
  })
  assert.ok(data[0].every(x=>x>3)&&data[1].every(x=>x< -3))
  console.log(data)
  await page.screenshot({path:out+'comparison.jpg',type:'jpeg',quality:95})
  await writeFile(out+'report.json',JSON.stringify({left:data[0],right:data[1]},null,2))
}finally{await browser.close()}
