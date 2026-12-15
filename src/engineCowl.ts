import * as T from 'three'
import {Vector3 as V} from 'three'
import {enamel} from './cladding.ts'
import {chamfer,conduit,type Tools} from './metalwork.ts'
import {paint,deep,steel,gray,orange,graphite,lamp} from './ship.ts'

const scale=Math.PI/180
// z, transverse and vertical radii in metres. Short, nearly flat shoulders
// leave space for the heat exchanger doors. The leading shoulder is rounder.
type Row=[number,number,number]
const profile:Row[]=[
  [4.463,1.132,1.168],[4.522,1.376,1.38],[4.71,1.588,1.63],[4.96,1.79,1.823],
  [5.36,2.018,2.087],[5.815,2.219,2.291],[6.207,2.288,2.38],[6.935,2.354,2.426],
  [7.437,2.392,2.452],[9.547,2.409,2.46],[12.801,2.418,2.468],[14.202,2.391,2.44],
  [14.674,2.372,2.418],[15.155,2.269,2.318],[15.438,2.133,2.213],[15.529,2.06,2.156]
]
const shapes=[enamel(0xd6cdbc),enamel(0xcac2b2),enamel(0xe0d7c7),enamel(0xd7cebd),enamel(0xdcd5c8)]
const panel=paint(0x726b62,.67,.35),oxide=paint(0x2a2c2b,.71,.49),lip=paint(0xada99c,.65,.32)
const seam=paint(0x282b2e,.36,.53)
function section(a:number,x:number,w:number,h:number,z:number,offset=0){
  const c=Math.cos(a),s=Math.sin(a)
  const round=(v:number)=>Math.sign(v)*Math.pow(Math.abs(v),.809)
  return new V(x+(w+offset)*round(c),(h+offset)*round(s),z)
}

// A separate UV rectangle is machined into each sheet. Every exposed edge
// closes on the same physical rib as its neighbour, without coincident faces.
function panelMesh(x:number,rows:Row[],a:number,b:number){
  const pts:V[]=[],uv:number[]=[],index:number[]=[]
  const span=rows.at(-1)![0]-rows[0][0]
  const samples=[0,.037,.124,.26,.415,.585,.74,.876,.963,1]
  for(const [j,[z,w,h]] of rows.entries())for(const [i,u] of samples.entries()){
    const v=(z-rows[0][0])/span
    const lift=.011*Math.sin(u*Math.PI)*Math.sin(v*Math.PI)
    pts.push(section((a+(b-a)*u)*scale,x,w,h,z,lift))
    uv.push(u,v)
    if(i&&j){
      const k=pts.length-1,n=samples.length
      index.push(k-n-1,k-n,k,k-n-1,k,k-1)
    }
  }
  const g=new T.BufferGeometry().setFromPoints(pts)
  g.setIndex(index);g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals()
  return g
}
function station(z:number):Row{
  const i=profile.findIndex(p=>p[0]>=z)
  if(i<0)return profile.at(-1)!
  if(i===0)return profile[0]
  const [u,a,b]=profile[i-1],[v,c,d]=profile[i]
  return [z,a+(c-a)*(z-u)/(v-u),b+(d-b)*(z-u)/(v-u)]
}
function slice(start:number,end:number){
  const step=Math.min(.099,(end-start)*.225)
  return [station(start),station(start+step),...profile.filter(p=>p[0]>start+step&&p[0]<end-step),station(end-step),station(end)]
}

// A swept inspection pocket in the leading shoulder. Use the original
// sheet boundary and its sampling, even where the shoulder bends fastest.
function inspection(t:Tools,x:number,rs:Row[],a:number,b:number){
  const s=Math.sign(x)
  const uv=[[-1,-.61],[-.78,-1],[.29,-1],[.978,-.344],[.978,.519],[.563,1],[-.618,1],[-1,.639]]
  const samples=[0,.037,.124,.26,.415,.585,.74,.876,.963,1]
  const perimeter=[
    ...samples.map(u=>[u,0]),...rs.slice(1,-1).map(([z])=>[1,(z-5.36)/1.575]),
    ...samples.map(u=>[1-u,1]),...rs.slice(1,-1).reverse().map(([z])=>[0,(z-5.36)/1.575])]
  const point=(u:number,v:number,offset:number)=>{
    const [z,w,h]=station(5.36+1.575*v)
    return section((a+(b-a)*u)*scale,x,w,h,z,offset)
  }
  const local=(k:number)=>uv.map(([u,v])=>[.482+.371*u*k,.473+.352*v*k])
  const outside=perimeter.map(p=>new T.Vector2(...p))
  const hole=local(1).map(p=>new T.Vector2(...p))
  const pts=[...outside,...hole]
  const geo=new T.BufferGeometry().setFromPoints(pts.map(p=>point(p.x,p.y,0)))
  geo.setIndex(T.ShapeUtils.triangulateShape(outside,[hole]).flat())
  geo.setAttribute('uv',new T.Float32BufferAttribute(pts.flatMap(p=>p.toArray()),2))
  geo.computeVertexNormals()
  t.add(shapes[2],geo)
  let prev=hole.map(p=>point(p.x,p.y,0))
  for(const [material,k,offset] of [[lip,.945,.027],[oxide,.864,-.044],[deep,.819,-.076]] as const){
    const next=local(k).map(([u,v])=>point(u,v,offset))
    for(let j=0;j<8;j++)t.quad(material,prev[j],prev[(j+1)%8],next[(j+1)%8],next[j])
    prev=next
  }
  const at=point(.477,.456,-.081)
  const backing=new T.BufferGeometry().setFromPoints([at,...prev])
  backing.setIndex(prev.flatMap((_,i)=>[0,i+1,(i+1)%prev.length+1]))
  backing.setAttribute('uv',new T.Float32BufferAttribute([.5,.5,...local(.819).flat()],2))
  backing.computeVertexNormals()
  t.add(seam,backing)
  const n=point(.477,.456,.198).sub(at).normalize()
  n.z=-.231;n.normalize()
  const p=at.clone().addScaledVector(n,.049)
  const q=new T.Quaternion().setFromUnitVectors(new V(0,1,0),n)
  for(const [m,r,distance] of [[oxide,.284,.005],[panel,.231,.033],[deep,.172,.045],[lip,.104,.064],[seam,.071,.08]] as const){
    const loc=p.clone().addScaledVector(n,distance)
    const g=new T.CylinderGeometry(r*.917,r,.047,12)
    t.add(m,g.applyQuaternion(q),loc.x,loc.y,loc.z)
  }
  for(let j=0;j<3;j++){
    const v=point(.329+j*.112,.681,-.018)
    t.box(j===1?lamp:lip,v.x,v.y,v.z,.093,.081,.048,.012,0,s*.18)
  }
}

function shoulderMark(port:boolean){
  // The paint is sampled directly on the curved plate in plate coordinates.
  const surface=enamel(0xd7cebd)
  if(!globalThis.document)return surface
  const cv=document.createElement('canvas')
  cv.width=512;cv.height=1024
  const c=cv.getContext('2d')!
  c.fillStyle='#ffffff';c.fillRect(0,0,512,1024)
  if(port){c.translate(0,1024);c.rotate(-Math.PI/2)}
  else{c.translate(512,0);c.rotate(Math.PI/2)}
  c.fillStyle='#282a2c';c.lineWidth=6;c.strokeStyle='#282a2c'
  c.font='bold 91px Helvetica Neue, Arial, sans-serif'
  c.fillText('MERIDIAN',222,265)
  c.font='600 34px Menlo,monospace'
  c.fillText(port?'07   /   L':'07   /   R',681,228)
  c.fillStyle='#b44c1a'
  c.beginPath();c.moveTo(114,267);c.lineTo(165,187);c.lineTo(194,267);c.lineTo(173,253);c.lineTo(162,227);c.lineTo(141,267);c.fill()
  c.fillRect(222,282,693,10)
  c.fillStyle='#616260';c.font='bold 18px Menlo,monospace'
  c.fillText('THERMAL   •   ACCESS  05',225,326)
  for(let k=0;k<13;k++)c.fillRect(796+k*9,308,k%4+2,16)
  const map=new T.CanvasTexture(cv)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
  surface.map=map
  return surface
}

export function cowl(t:Tools,x:number){
  const {add,tube,box}=t
  const s=Math.sign(x)
  const label=shoulderMark(s<0)
  const ends=[4.463,5.36,6.935,7.437,9.547,12.801,14.202,15.529]
  const divisions=[-26,0,26,54,79,101,126,154,180,206,232,258,282,308,334]
  for(let j=1;j<ends.length;j++){
    const rows=slice(ends[j-1],ends[j])
    for(let k=1;k<divisions.length;k++){
      const a=divisions[k-1],b=divisions[k]
      if(j===2&&(a===0&&s>0||a===154&&s<0)){
        inspection(t,x,rows,a,b)
        continue
      }
      const marked=(a===26&&s>0||a===126&&s<0)&&j===5
      add(marked?label:shapes[(k*13+4*j+(j===2?1:0))%shapes.length],panelMesh(x,rows,a,b))
    }
  }
  tube(graphite,x,0,4.491,1.111,.053,Math.PI/2,0,1.104,48)
  // Narrow identification lamps stand above the painted shoulder on
  // two insulated feet. They aim along the lettering, away from the deck.
  for(const dir of [-1,1]){
    const z=11.174+dir*1.647
    const ax=x+s*1.789
    box(seam,ax,1.879,z,.349,.151,.214,.034,0,0,-s*.727)
    box(lip,ax+s*.049,1.936,z,.238,.164,.139,.022,0,0,-s*.727)
    box(oxide,ax+s*.115,2.035,z,.236,.115,.273,.039,0,0,-s*.727)
    box(lamp,ax+s*.129,2.045,z-dir*.141,.132,.043,.016,.007,0,0,-s*.727)
  }
  // Front service aperture with a dull metal reveal and a ceramic fairing.
  chamfer(t,seam,x,0,4.458,2.071,1.815,.121,.434,.027,0,Math.PI)
  chamfer(t,panel,x,0,4.386,1.942,1.66,.056,.37,.013,0,Math.PI)
  for(const sign of [-1,1]){
    for(let i=0;i<4;i++){
      tube(lip,x+sign*.892,-.396+i*.264,4.345,.034,.023,Math.PI/2,0,.034,8)
      tube(deep,x+sign*.892,-.396+i*.264,4.332,.017,.013,Math.PI/2,0,.017,6)
    }
    chamfer(t,oxide,x+sign*1.17,.025,4.578,.27,.912,.171,.083,.033,0,Math.PI-sign*.877)
    chamfer(t,lip,x+sign*1.217,.026,4.49,.155,.696,.136,.064,.023,0,Math.PI-sign*.877)
    for(let k=0;k<3;k++){
      tube(deep,x+sign*1.267,.239-.201*k,4.443,.042,.112,Math.PI/2,-sign*.87,.047,12)
    }
    for(let j=0;j<4;j++){
      const z=7.784+j*1.826
      const y=1.968,px=x+sign*1.627
      box(seam,px,y,z,.307,.062,.244,.016,0,0,-sign*.688)
      box(j===2?orange:lip,px+sign*.017,y+.022,z,.188,.066,.138,.016,0,0,-sign*.688)
    }
    for(let k=0;k<(s===sign?2:3);k++){
      const y=-.577+k*.497
      const px=x+sign*(2.304-.15*y*y)
      box(seam,px,y,6.439,.075,.317,.245,.026,0,-sign*.148)
      box(lip,px+sign*.031,y,6.452,.07,.262,.147,.019,0,-sign*.148)
      tube(steel,px+.068*sign,y,6.449,.047,.066,Math.PI/2,Math.PI/2,.046,8)
    }
    for(const z of [8.165,12.271]){
      const positions=[z-.648,z+.648]
      const column=x+sign*1.195
      conduit(t,z<10?lip:panel,[[column,2.122,z-.648],[column,2.308,z-.648],[column,2.417,z-.584],
        [column,2.417,z+.584],[column,2.308,z+.648],[column,2.107,z+.648]],.028,8)
      for(const longitudinal of positions){
        box(oxide,column,2.211,longitudinal,.198,.133,.193,.022,0,0,-sign*.413)
        tube(lip,column,2.289,longitudinal,.05,.099,0,0,.05,8)
      }
    }
    // Low inspection channels echo the lines following the top radiator.
    for(let k=0;k<3;k++){
      const z=8.114+k*2.21
      box(k===1?oxide:gray,x+sign*1.495,-2.107,z,.995,.107,2.165,.039,0,0,sign*.59)
      for(let m=0;m<7;m++)box(graphite,x+sign*1.512,-2.169,z-.731+.24*m,.795,.072,.087,.019,0,0,sign*.59)
    }
  }
  box(seam,x,-.879,4.372,.674,.134,.135,.018)
  box(lamp,x,-.899,4.289,.361,.027,.026)
}
