import * as T from 'three'
import {basinFloor,fieldCount,gradient,halfWidth,hazards,mirror,rocks,startLine,stonesBox,type Hazard} from './basin.ts'
import type {Course} from './contact.ts'
import {RangeCourse} from './moonshot.ts'
import {random} from './terrain.ts'
import {sun} from './sky.ts'
import {shape} from './ejecta.ts'
import {relay} from './relay.ts'
import {Workshop,amber,charcoal,dark,nameplate,orange,pearl,steel,white} from './fabrication.ts'

// Scatter small ejecta off the driving surface. A separate set of real,
// breakable boulders occupies the lane and is identical on every device.
export function basinRocks(compact:boolean){
  const root=new T.Group(),rng=random(97213)
  const canvas=document.createElement('canvas')
  canvas.width=compact?512:1024;canvas.height=compact?2048:4096
  const brush=canvas.getContext('2d')!
  const {left,south,w,h}=stonesBox
  brush.fillStyle='white';brush.fillRect(0,0,canvas.width,canvas.height)
  brush.scale(canvas.width/w,canvas.height/h);brush.translate(-left,-south)
  brush.fillStyle='rgba(0,0,0,.85)'
  const yaw=Math.atan2(sun.z,-sun.x)
  const mat=new T.MeshLambertMaterial({color:0x92918f})
  const batch=Array.from({length:8},(_,i)=>new T.InstancedMesh(shape(61+i,i<3?1:0),mat,compact?2300:4950))
  const unit=new T.Object3D(),color=new T.Color()
  for(const mesh of batch)mesh.count=0
  function drop(x:number,s:number,r:number){
    if(Math.abs(x)<23+r*1.7)return
    const mesh=batch[r>1.25?Math.floor(3*rng()):3+Math.floor(5*rng())]
    if(mesh.count===mesh.instanceMatrix.count)return
    const y=basinFloor(x,s),a=r*(.54+rng()*.49),b=r*(.57+rng()*.41)
    unit.position.set(x,y-r*.18-.021,-s)
    unit.rotation.set(rng()*.65-.3,rng()*6.28,rng()*.55-.27)
    unit.scale.set(r,a,b);unit.updateMatrix()
    mesh.setMatrixAt(mesh.count,unit.matrix)
    const value=.29+.64*rng()
    mesh.setColorAt(mesh.count++,color.setRGB(value*1.04,value,value*.983))
    if(r<.17)return
    brush.beginPath()
    brush.ellipse(x+1.12*a,s+.64*a,b+1.34*a,b*.86,yaw,0,Math.PI*2)
    brush.fill()
  }
  for(let i=0;i<(compact?1820:3920);i++){
    const s=startLine-100+5360*rng(),x=(rng()<.5?1:-1)*(24+rng()**1.79*490)
    const size=(.33+rng()**3*1.83)*Math.min(6.5,.44+Math.abs(x)*.024)
    drop(x,s,size)
    for(let j=0;j<5;j++)drop(x+(rng()-.5)*size*13,s+(rng()-.5)*size*13,size*(.09+.4*rng()**4))
  }
  for(let i=0;i<(compact?3300:7800);i++){
    const s=startLine-100+5350*rng()
    drop((rng()<.5?1:-1)*(24+rng()**2*26),s,.07+rng()**4*.57)
  }
  for(const b of batch){b.receiveShadow=true;root.add(b)}
  root.add(relay(brush,-186,-1420,basinFloor),relay(brush,0,450,basinFloor),relay(brush,-194,2480,basinFloor))
  const shadow=new T.CanvasTexture(canvas)
  shadow.flipY=false;shadow.anisotropy=4
  return {root,shadow}
}

const cyan:[number,number,number,number]=[0x59cfff,.05,.42,3.9]
function warning(mark:Workshop,h:Hazard){
  const rock=h.kind==='rock',r=h.r+(rock?.53:.16)
  function point(angle:number,offset:number){
    const x=h.x+(r+offset)*Math.sin(angle),s=h.s+(r+offset)*Math.cos(angle)
    return new T.Vector3(x,basinFloor(x,s)+.084,-s)
  }
  // Raised reflective, interrupted edging picked out in the rover lights.
  // Sample the ring on the actual slope, including the crater rim.
  const count=Math.round(r*4.5)*2
  for(let i=0;i<count;i++){
    const a=2*Math.PI*i/count,b=2*Math.PI*(i+.86)/count
    mark.panel(i%2?dark:amber,point(a,0),point(b,0),point(b,.51),point(a,.51))
  }
  for(const side of [-1,1]){
    const x=h.x+side*(r+.17),z=-h.s,y=basinFloor(x,h.s)
    mark.cyl(charcoal,x,y+.72,z,.156,1.72,'y',8)
    mark.cyl(amber,x,y+1.35,z,.195,.94,'y',8)
    mark.cyl(white,x,y+1.81,z,.18,.11,'y',8)
    if(!rock){
      mark.box(dark,x,y+2.26,z,1.52,1.11,.23)
      for(const d of [-1,1])mark.box(amber,x+d*.32,y+2.26,z+.13,.8,.24,.08,0,0,0,d*.59)
    }
  }
}
// A low sun makes the length of the shadow a useful depth cue. Project
// onto the graded approach beyond the live vehicle shadow map.
function footprint(h:Hazard){
  const geo=new T.PlaneGeometry(2,2,15,12),pos=geo.getAttribute('position')
  const reach=h.r*1.04/(sun.y/-sun.x+gradient(h.s)*sun.z/-sun.x)
  for(let i=0;i<pos.count;i++){
    const a=pos.getX(i),b=pos.getY(i)
    const u=.5*((reach+h.r)*a+(reach-h.r)),v=b*h.r
    const x=h.x+u-v*.46,s=h.s+u*.567+v*.87
    pos.setXYZ(i,x,basinFloor(x,s)+.043,-s)
  }
  const shade=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 q;
      void main(){
        q=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 q;
      void main(){
        float d=length(q)+.061*sin(8.*q.x+6.*q.y)+.026*sin(9.*q.y-15.*q.x);
        gl_FragColor=vec4(.035,.048,.074,.85*(1.-smoothstep(.81,1.,d)));
      }`
  })
  return new T.Mesh(geo,shade)
}
function basalt(soil:T.Texture){
  const mat=new T.MeshStandardMaterial({color:0x6e6965,roughness:.97})
  mat.onBeforeCompile=shader=>{
    shader.uniforms.soil={value:soil}
    shader.vertexShader='varying vec3 rock;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nrock=position;')
    shader.fragmentShader='varying vec3 rock; uniform sampler2D soil;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec2 axis=rock.xy+rock.z*vec2(.41,.64);
        vec4 striae=texture2D(soil,axis*vec2(.148,.42));
        vec4 pits=texture2D(soil,axis*1.42+striae.xy*.016);
        vec4 dust=texture2D(soil,axis*4.93);
        diffuseColor.rgb*=.69+.29*rock.y+.63*(pits.b-.5)+.78*(striae.b-.5)+.45*(dust.b-.5);
      `).replace('#include <normal_fragment_maps>',`
        normal=normalize(normal+.72*(dust.xyz-.5)+.73*(pits.xyz-.5));
      `)
  }
  return mat
}
function obstacle(h:Hazard,index:number,mat:T.Material){
  const root=new T.Group()
  const rng=random(418+index*930)
  const shade=footprint(h)
  const stone=new T.Mesh(shape(991+index,4),mat)
  const y=basinFloor(h.x,h.s)
  stone.scale.set(h.r,h.r*1.16,h.r*.93)
  stone.rotation.y=rng()*Math.PI
  stone.position.set(h.x,y+.06*h.r,-h.s)
  stone.castShadow=stone.receiveShadow=true
  root.add(stone,shade)
  const shards=new T.InstancedMesh(shape(200+index,0),mat,19)
  shards.frustumCulled=false
  shards.castShadow=true
  shards.visible=false
  root.add(shards)
  const unit=new T.Object3D()
  const chips=Array.from({length:shards.count},()=>({
    size:h.r*(.07+.39*rng()**3),x:(rng()-.5)*18,y:2+rng()*9,z:rng()*16-2,spin:rng()*7-3
  }))
  function update(course:RangeCourse|undefined,time:number){
    const current=course?.field.rocks[index]??h
    const strike=course?.strikes.get(current),elapsed=strike?time-strike.time:-1
    stone.position.x=current.x
    shade.position.x=current.x-h.x
    stone.visible=shade.visible=elapsed<0
    shards.visible=elapsed>=0&&elapsed<4
    if(!shards.visible||!strike)return
    for(const [i,c] of chips.entries()){
      const t=elapsed
      const x=current.x+(c.x-strike.side*5.4)*t,s=h.s+c.z*t
      const hop=Math.max(0,c.y*t-3*t*t)
      unit.position.set(x,basinFloor(x,s,course?.field.craters)+hop+c.size*.24,-s)
      unit.rotation.set(c.spin*t,c.x*t,c.z*t)
      unit.scale.setScalar(c.size*Math.min(1,4-t));unit.updateMatrix()
      shards.setMatrixAt(i,unit.matrix)
    }
    shards.instanceMatrix.needsUpdate=true
  }
  return {root,update}
}

export function rangeProps(soil:T.Texture){
  const group=new T.Group(),fixtures=new Workshop()
  const signs=Array.from({length:Math.log2(fieldCount)},()=>new Workshop())
  for(const h of hazards)warning(signs[h.part],h)
  const mat=basalt(soil)
  const moving=rocks.map((h,i)=>obstacle(h,i,mat))
  // Two parallel rows of low beacons graduate into taller illuminated pylons
  // on the rising launch ramp. The last pair stands directly on the lip.
  for(const sign of [-1,1]){
    const x=sign*(halfWidth+.9)
    for(let s=startLine-30;s<=0;s+=15){
      if(s< -315&&s%30)continue
      const y=basinFloor(x,s),tall=s>=-315&&s%75===0
      const h=tall?12:s>=-315?4:2.2
      const r=tall?.35:.12
      fixtures.cyl(steel,x,y+h*.48,-s,r,h+1,'y',8)
      fixtures.cyl(orange,x,y+h*.6,-s,r*1.16,h*.57,'y',8)
      fixtures.cyl(s>=-315?cyan:white,x,y+h,-s,r*1.44,h*.22,'y',8)
      if(tall){
        fixtures.box(dark,x+sign*1.09,y+7,-s,2.02,8,.38)
        for(let j=0;j<5;j++)for(const side of [-1,1]){
          fixtures.box(cyan,x+sign*1.09+side*.426,y+4.66+j*1.2,-s+.24,1.06,.34,.16,0,0,0,-side*.58)
        }
      }
    }
    for(let s=250;s<4150;s+=250){
      const major=s%500===0,x=sign*(major?44:30),y=basinFloor(x,s)
      const top=major?21:8
      fixtures.cyl(charcoal,x,y+top*.5,-s,major?.59:.27,top,'y',8)
      fixtures.cyl(orange,x,y+top*.62,-s,major?.62:.29,top*.57,'y',8)
      fixtures.cyl(white,x,y+top,-s,major?.85:.34,top*.12,'y',8)
      if(major){
        fixtures.box(orange,x,y+16,-s,26.14,8.69,1.21)
        fixtures.box(dark,x,y+16,-s+.65,25.6,8,.35)
        const text=nameplate(s+' m',23,6.4,'#fff7e5')
        text.position.set(x,y+16,-s+.88)
        group.add(text)
      }
    }
  }
  const record=new T.Group(),flag=new Workshop()
  for(const sign of [-1,1]){
    const x=sign*22.4
    flag.cyl(steel,x,6,0,.21,12,'y',9)
    flag.box(cyan,x,10,0,11.6,3.74,.35)
    flag.box(dark,x,10,.21,11.24,3.39,.18)
    const text=nameplate('BEST',9.1,2.85,'#a7edff')
    text.position.set(x,10,.32);record.add(text)
  }
  record.add(flag.mesh())
  record.visible=false
  const paint=signs.map(a=>a.mesh())
  for(const panel of paint)panel.castShadow=false
  group.add(fixtures.mesh(),...paint,record,...moving.map(b=>b.root))
  return {
    group,
    markBest(distance:number){
      record.visible=Number.isFinite(distance)&&distance>0
      if(record.visible)record.position.set(0,basinFloor(0,distance),-distance)
    },
    update(course:Course,time:number){
      const range=course instanceof RangeCourse?course:undefined
      for(let i=0;i<paint.length;i++)paint[i].scale.x=mirror(range?.field.layout??0,i)
      for(const b of moving)b.update(range,time)
    }
  }
}
