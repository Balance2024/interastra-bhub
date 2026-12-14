import * as T from 'three'
import {parts,paint,steel,gray,graphite,orange,deep,type Mat} from './ship.ts'
import {fastening} from './pressure.ts'
import {ring,conduit,type Tools} from './metalwork.ts'
const brush=paint(0xb6ac9b,.78,.265,1.18),collar=paint(0x847d71,.74,.33)
const gripRubber=paint(0x1c1d20,.07,.58,1.7),boot=paint(0x101115,.03,.72,1.1)

const h=Math.PI*.5
const sides=[-1,1]
const hard=paint(0x23262a,.34,.35,1.4)
const pad=paint(0x313132,.08,.52,1.31)
const inlay=paint(0xcabca5,.59,.34,1.27)
type Section=[y:number,centerX:number,centerZ:number,width:number,depth:number]

// Loft elliptical sections around a curved centre line. Interpolate from one
// plane to the next at each azimuth to avoid a seam under grazing light.
function mould(t:Tools,material:Mat,profile:Section[],n=48,steps=3){
  const p:T.Vector3[]=[],uv:number[]=[],tri:number[]=[]
  const count=(profile.length-1)*steps
  const lines=Array.from({length:n},(_,i)=>{
    const a=Math.PI*2*i/n
    return new T.CatmullRomCurve3(profile.map(([y,x,z,w,d])=>new T.Vector3(x+Math.cos(a)*w,y,z-Math.sin(a)*d)))
  })
  for(let j=0;j<=count;j++)for(let i=0;i<n;i++){
    p.push(lines[i].getPoint(j/count))
    uv.push(i/n,j/count)
    if(j===count)continue
    const a=i+j*n,b=(i+1)%n+j*n
    tri.push(a,b,b+n,b+n,a+n,a)
  }
  const mesh=new T.BufferGeometry().setFromPoints(p)
  mesh.setIndex(tri);mesh.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  mesh.computeVertexNormals()
  t.add(material,mesh)
}
export function sidestick(){
  const t=parts(),{tube}=t
  // A small gimbal turns in the fixed socket, below the flexible gaiter.
  tube(boot,0,.062,0,.051,.053,0,0,.042,42)
  for(let j=0;j<4;j++){
    const y=.05+j*.0097
    ring(t,boot,0,y,0,.055-j*.005,.0065,h)
  }
  tube(collar,0,.09,0,.041,.012,0,0,.039,42)
  tube(brush,0,.096,0,.039,.004,0,0,.037,42)
  const waist:Section[]=[
    [.097,0,0,.037,.038],[.101,0,0,.04,.04],
    [.107,0,0,.036,.037],[.122,-.001,-.001,.032,.034],
    [.148,-.004,-.006,.03,.036],[.175,-.012,-.011,.032,.037],
    [.184,-.014,-.015,.034,.038],[.193,-.016,-.021,.042,.042],
    [.202,-.018,-.023,.044,.041],[.216,-.02,-.023,.032,.029],
    [.222,-.019,-.023,.001,.001]
  ]
  mould(t,gripRubber,waist)
  // Finger scallops, a shallow palm seam and a hard-shell thumb rest.
  for(let i=0;i<3;i++){
    const y=.119+.022*i,x=-.0008-i*i*.0018,z=-.002-i*.004
    conduit(t,boot,[[x-.031,y,z+.009],[x-.031,y+.004,z-.013],[x-.021,y+.01,z-.031],
      [x,y+.012,z-.037],[x+.028,y+.005,z-.023],[x+.031,y,z+.005]],.0028)
  }
  conduit(t,hard,[[.013,.101,.035],[.01,.112,.034],[.007,.141,.029],[.002,.168,.023],[-.002,.191,.018]],.0016)
  const head=parts()
  mould(head,hard,[
    [-.032,0,-.014,.005,.006],[-.028,0,-.012,.033,.025],
    [-.021,0,-.009,.048,.035],[.003,0,-.007,.055,.041],
    [.017,0,-.004,.048,.034],[.027,-.002,-.004,.034,.024],[.032,-.004,-.004,.003,.003]
  ])
  const cap=head.finish()
  cap.position.set(-.021,.211,-.016)
  cap.rotation.set(-.38,-.554,-.435,'YXZ')
  t.group.add(cap)
  // The trim ring, serrated cap and orange button share the oblique face.
  const controls=parts()
  for(const [i,m] of [boot,brush,collar,deep,hard].entries()){
    const r=.022-i*.0017
    controls.tube(m,-.019,0,.028+i*.0026,r,.008,h,0,r-.001,36)
  }
  controls.tube(boot,-.019,0,.042,.015,.013,h,0,.016,36)
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12
    controls.box(hard,-.019+Math.cos(a)*.0158,Math.sin(a)*.0158,.044,.0024,.0019,.009,.0006,0,0,a)
  }
  controls.tube(pad,-.019,0,.049,.014,.003,h,0,.0125,40)
  ring(controls,hard,-.019,0,.0501,.0117,.00145)
  controls.tube(boot,.022,-.001,.027,.017,.018,h,0,.015,34)
  controls.tube(collar,.022,-.001,.036,.014,.004,h,0,.012,34)
  controls.tube(orange,.022,-.001,.04,.0115,.008,h,0,.011,34)
  ring(controls,orange,.022,-.001,.043,.0098,.0016)
  fastening(controls,.004,-.017,.029,.0042)
  controls.box(orange,.008,-.022,-.046,.024,.041,.016,.007,-.411)
  cap.add(controls.finish())
  return t.finish()
}

export function grip(){
  const t=parts(),{box,tube}=t
  for(const s of sides){
    const x=.046*s
    box(brush,x,.139,-.003,.022,.115,.027,.006,-.127)
    box(collar,x,.134,.008,.014,.063,.009,.004,-.127)
    for(const a of sides)fastening(t,x,.135+.018*a,.014-a*.0024,.0037)
    const y=.187
    tube(boot,s*.049,y,0,.032,.088,h,h,.032,48)
    for(let k=0;k<26;k++){
      const j=(k+.5)/26
      const r=.0322+.00183*Math.sin(j*Math.PI)
      tube(k%6===5?pad:gripRubber,s*(.0095+.08*j),y,0,r,.00237,h,h,r,42)
    }
    tube(brush,s*.006,y,0,.035,.007,h,h,.034,42)
    tube(collar,s*.091,y,0,.034,.006,h,h,.034,42)
    tube(brush,s*.095,y,0,.035,.005,h,h,.034,42)
    tube(collar,s*.099,y,0,.033,.004,h,h,.031,42)
    tube(hard,s*.102,y,0,.026,.004,h,h,.025,42)
    tube(s<0?gripRubber:orange,s*.105,y,0,.016,.005,h,h,.015,42)
    for(let i=0;i<3;i++){
      const a=i*Math.PI*2/3
      fastening(t,s*.1045,y+.021*Math.cos(a),.021*Math.sin(a),.0026,0,s*h)
    }
  }
  tube(steel,0,.187,0,.027,.121,h,h)
  tube(graphite,0,.187,0,.033,.006,h,h,.033,40)
  return t.finish()
}

// Radiused shoulders, detent marks and end bearings on the fixed quadrant.
export function quadrant(t:Tools,x:number,y:number,z:number){
  const {box,tube}=t
  box(boot,x,y+.022,z,.236,.031,.257,.015)
  for(const s of sides){
    tube(graphite,x+s*.055,y-.005,z,.106,.104,h,h,.106,48)
    tube(inlay,x+s*.091,y-.003,z,.11,.027,h,h,.11,48)
    tube(hard,x+s*.102,y-.003,z,.111,.006,h,h,.111,48)
    tube(collar,x+s*.109,y-.003,z,.104,.009,h,h,.101,48)
    tube(pad,x+s*.113,y-.003,z,.09,.005,h,h,.09,48)
    tube(boot,x+s*.048,y-.005,z,.109,.035,h,h,.109,48)
    for(const dx of [.03,.066,.078])ring(t,collar,x+s*dx,y-.005,z,.106,.003,0,h)
    for(let j=-2;j<=2;j++){
      const a=j*.557
      fastening(t,x+s*.093,y+Math.cos(a)*.108-.003,z+Math.sin(a)*.108,.005,-h+a)
    }
    for(let j=-9;j<=9;j++){
      const a=j*.119
      box(j%3===0?gray:hard,x+s*.067,y+Math.cos(a)*.109-.003,z+Math.sin(a)*.109,.011,.006,.004,.001,a)
    }
  }
  tube(boot,x,y-.004,z,.111,.054,h,h,.111,48)
  for(let j=-10;j<=10;j++){
    const a=j*.112
    box(j%4===0?inlay:gray,x,y+Math.cos(a)*.111-.003,z+Math.sin(a)*.111,j%4===0?.034:.019,.004,.003,0,a)
  }
  box(orange,x-.048,y+.073,z+.071,.017,.008,.042,.003,.78)
}
