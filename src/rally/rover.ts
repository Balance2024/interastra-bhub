import * as T from 'three'
import {Vector3 as V} from 'three'
import {Workshop,pearl,stone,ash,alloy,steel,voidMat,charcoal,dark,rubber,tread,orange,glass,seal,copper,white,amber,brake,coating,nameplate} from './fabrication.ts'
import {droop,track,wheelbase,type Rover} from './physics.ts'

const pi=Math.PI
const signs=[-1,1]
function tire(){
  const a=new Workshop()
  // A continuous toroidal carcass, segmented outer bands, paired chevron
  // shoes and recessed bead lock. Local +X is the outboard side.
  const profile=[[.354,-.288],[.57,-.317],[.674,-.292],[.703,-.25],[.717,-.17],[.717,.17],[.703,.25],[.674,.292],[.57,.317],[.484,.318],[.455,.326],[.36,.302],[.354,-.288]]
  a.add(rubber,new T.LatheGeometry(profile.map(([u,v])=>new T.Vector2(u,v)),64),0,0,0,0,0,-pi/2)
  for(const side of signs){
    a.hoop(tread,.316*side,0,0,.53,.009,'x')
    a.hoop(rubber,.308*side,0,0,.594,.012,'x')
    a.hoop(steel,.305*side,0,0,.409,.032,'x')
  }
  for(let i=0;i<42;i++){
    const theta=i*pi/21
    const place=(x:number,r:number,t:number)=>new V(x,r*Math.cos(t),r*Math.sin(t))
    for(const s of signs){
      const t=theta+(s<0?.036:0)
      const pos=place(s*.139,.729,t)
      a.box(tread,pos.x,pos.y,pos.z,.3,.043,.061,0,t,s*.25)
      const edge=place(s*.275,.676,t-.047)
      a.box(tread,edge.x,edge.y,edge.z,.095,.05,.073,0,t-.047,0,-s*.8)
    }
    const mark=place(.312,.578,theta)
    a.box(tread,mark.x,mark.y,mark.z,.016,.069,.022,0,theta+.22)
  }
  a.cyl(voidMat,0,0,0,.396,.49,'x',48)
  a.cyl(steel,.25,0,0,.339,.034,'x',40)
  a.cyl(dark,.27,0,0,.295,.035,'x',40)
  a.hoop(alloy,.322,0,0,.406,.013,'x')
  a.hoop(orange,.32,0,0,.369,.024,'x')
  a.cyl(ash,.328,0,0,.201,.146,'x',24)
  a.cyl(orange,.407,0,0,.145,.037,'x',20)
  a.cyl(charcoal,.43,0,0,.096,.018,'x',12)
  a.cyl(alloy,.44,0,0,.05,.015,'x',6)
  for(let i=0;i<18;i++){
    const t=i*pi/9,c=Math.cos(t),s=Math.sin(t)
    a.cyl(dark,.331,.431*c,.431*s,.018,.021,'x',6)
    a.cyl(alloy,.344,.431*c,.431*s,.011,.012,'x',6)
    if(i%2===0){
      a.box(ash,.304,.256*c,.256*s,.079,.171,.062,0,t+.24)
      a.cyl(dark,.402,.174*c,.174*s,.018,.019,'x',6)
      a.cyl(alloy,.414,.174*c,.174*s,.01,.011,'x',6)
    }
  }
  return a.mesh()
}

function guard(side:number,end:number){
  const a=new Workshop()
  // A formed double-skin fender follows the upright, leaving the body free
  // to settle between the wheels. Orange panels face the outer corners.
  const at=(x:number,t:number,r:number)=>new V(x,r*Math.cos(t),r*Math.sin(t))
  for(let i=-6;i<6;i++){
    const lo=.145*i,hi=lo+.144
    const panel=end*(i+.5)>3?orange:pearl
    const edge=.386-.059*smoothEnd(i+.5)
    const next=.386-.059*smoothEnd(i+1.5)
    const r=.895,k=.845
    a.panel(panel,at(-edge,lo,r),at(-next,hi,r),at(next,hi,r),at(edge,lo,r))
    // The longitudinal stripe rotates with the knuckle. Its angle can be
    // read from the chase view even when the wheels are spinning quickly.
    if(panel===pearl){
      const x=.18*side
      a.panel(orange,at(x-.056,lo,r+.004),at(x-.056,hi,r+.004),at(x+.056,hi,r+.004),at(x+.056,lo,r+.004))
      const line=x+.093*side
      a.panel(charcoal,at(line-.016,lo,r+.004),at(line-.016,hi,r+.004),at(line+.016,hi,r+.004),at(line+.016,lo,r+.004))
    }
    a.panel(dark,at(edge,lo,k),at(next,hi,k),at(-next,hi,k),at(-edge,lo,k))
    for(const s of signs){
      const pts=[at(s*edge,lo,k-.039),at(s*edge,lo,r),at(s*next,hi,r),at(s*next,hi,k-.039)]
      if(s<0)pts.reverse()
      a.panel(panel,pts[0],pts[1],pts[2],pts[3])
      a.rod(dark,at(s*edge,lo,k-.039),at(s*next,hi,k-.039),.016,6)
      if(i%3===0){
        const v=at(s*(edge-.048),lo+.063,r)
        a.add(alloy,new T.CylinderGeometry(.015,.015,.015,6),v.x,v.y,v.z,lo+.063)
      }
    }
  }
  for(const s of signs){
    const v=at(0,s*.878,.845)
    a.box(charcoal,0,v.y,v.z,.663,.098,.051,.018,s*.875)
    const lamp=at(0,s*.782,.887)
    a.box(dark,0,lamp.y,lamp.z,.414,.036,.095,.014,s*.782)
    const tip=at(0,s*.782,.908)
    a.box(s===end?(end<0?white:brake):steel,0,tip.y,tip.z,.336,.014,.041,0,s*.782)
    const mount=new V(-side*.37,.086,s*.082)
    const top=at(-side*.36,s*.397,.873)
    a.rod(steel,mount,top,.034)
    a.rod(alloy,top,at(side*.346,s*.397,.873),.021)
    a.cyl(steel,-side*.349,.09,s*.099,.065,.116,'x',12)
    const rail=at(side*.383,s*.501,.853)
    a.cyl(amber,rail.x,rail.y,rail.z,.024,.046,'x')
  }
  for(let i=-1;i<=1;i++){
    const corner=at(-side*.291,.115*i,.897)
    a.box(charcoal,corner.x,corner.y,corner.z,.073,.012,.048,.004,.115*i)
  }
  return a.mesh()
}
const smoothEnd=(t:number)=>Math.min(1,Math.max(0,(Math.abs(t)-3.5)/2))

function body(){
  const a=new Workshop()
  a.shell(dark,[-2.18,.04,.37,.81,.913,.06],[-1.79,-.356,.55,.94,1.033,.12],[1.68,-.356,.56,.96,1.03,.12],[2.144,-.05,.41,.91,.95,.08])
  a.box(steel,0,-.352,.016,1.64,.08,3.36,.035)
  a.shell(pearl,[-2.16,.31,.58,.935,.886,.056],[-1.79,.206,.72,1.05,.982,.09],[.72,.182,.75,1.058,.985,.084],[2.063,.272,.642,.975,.962,.063])
  a.shell(seal,[-1.812,.668,.72,.95,.905,.02],[-1.565,.65,.789,.946,.893,.025],[-.91,.65,1.259,.925,.777,.075],[.285,.65,1.254,.922,.758,.071],[.856,.659,.802,.964,.91,.038])
  a.shell(glass,[-1.778,.712,.748,.932,.897,.015],[-1.557,.708,.908,.981,.933,.043],[-.92,.709,1.357,.96,.811,.051],[.227,.712,1.349,.966,.807,.078],[.74,.713,.866,.977,.896,.06])
  a.box(charcoal,0,.745,-1.781,1.81,.045,.064,.021,-.62)
  a.box(dark,0,1.287,-1.045,1.645,.063,.069,.02,-.61)
  a.rod(steel,new V(-.84,1.305,-1.109),new V(.84,1.305,-1.109),.014)
  a.shell(pearl,[-1.11,1.279,1.31,.807,.788,.012],[-.93,1.3,1.419,.852,.77,.04],[.336,1.303,1.42,.85,.77,.041],[.545,1.188,1.237,.858,.82,.023])
  // Instrument mast, navigation receiver and two longitudinal service rails.
  a.box(ash,0,1.417,-.26,1.04,.021,.92,.01)
  a.box(charcoal,0,1.429,-.26,.992,.019,.87,.009)
  for(let i=-4;i<=4;i++)a.box(steel,i*.109,1.441,-.26,.008,.005,.86)
  a.box(dark,0,1.446,-.83,.47,.078,.128,.032)
  for(let j=-3;j<=3;j++)a.box(white,j*.061,1.453,-.898,.047,.032,.011)
  a.cyl(ash,.55,1.45,.245,.093,.116,'y')
  a.cyl(stone,.55,1.542,.245,.069,.084,'y')
  a.cyl(dark,.55,1.802,.245,.012,.445,'y')
  a.cyl(amber,.55,2.038,.245,.018,.044,'y')
  a.box(charcoal,0,1.426,.26,.472,.08,.172,.027)
  a.box(brake,0,1.429,.352,.373,.034,.02)
  for(const s of signs){
    const rod=(m:typeof alloy,x:number,y:number,z:number,X:number,Y:number,Z:number,r:number)=>a.rod(m,new V(s*x,y,z),new V(s*X,Y,Z),r)
    rod(stone,.756,1.443,-.79,.756,1.443,.17,.027)
    for(const z of [-.8,.174])a.box(ash,s*.756,1.417,z,.079,.066,.126,.02)
    rod(charcoal,.934,.745,-1.767,.758,1.32,-.991,.043)
    rod(steel,.958,.749,-1.752,.796,1.32,-.985,.017)
    rod(charcoal,.966,.741,-1.536,.802,1.318,-.923,.037)
    rod(steel,.834,1.288,-.88,.834,1.288,.205,.02)
    rod(dark,.994,.747,-1.539,.994,.747,.541,.024)
    rod(orange,.969,.709,.36,.824,1.334,.142,.072)
    rod(pearl,.965,.71,.61,.816,1.32,.328,.076)
    rod(alloy,.99,.69,-1.604,.99,.69,.744,.027)
    // Sill, door, access panel, handle, tie downs and protected cabling.
    a.box(charcoal,s*1.057,.389,-.119,.047,.573,1.396,.02)
    a.box(pearl,s*1.086,.416,-.155,.035,.475,1.246,.014)
    a.box(orange,s*1.107,.305,.346,.013,.244,.216)
    a.box(dark,s*1.115,.573,.312,.013,.069,.221)
    a.box(stone,s*1.124,.581,.314,.016,.025,.172)
    a.box(ash,s*.99,-.046,0,.194,.302,1.44,.056)
    a.box(dark,s*1.097,-.029,0,.037,.176,1.29)
    for(let k=-6;k<=6;k++)a.box(steel,s*1.118,-.03,k*.086,.023,.142,.022,0,.33)
    rod(alloy,1.22,-.191,-.63,1.22,-.191,.63,.042)
    for(const j of signs){
      rod(steel,.939,-.06,j*.61,1.22,-.191,j*.61,.04)
      a.box(orange,s*1.065,.49,j*.89,.11,.337,.209,.031)
      a.cyl(dark,s*1.12,.484,j*.89,.052,.023,'x')
      a.cyl(alloy,s*1.134,.484,j*.89,.03,.009,'x',6)
      const z=j*wheelbase*.5
      a.box(ash,s*1.036,.354,z,.115,.37,.81,.042)
      a.box(charcoal,s*1.084,.451,z,.043,.154,.742)
      for(const t of signs)rod(steel,1,.314,z+t*.29,1.108,.312,z+t*.31,.06)
      // Receiver for the inboard end of the coilover.
      rod(steel,1.043,.54,z-.26,1.061,.815,z,.039)
      rod(steel,1.043,.54,z+.26,1.061,.815,z,.039)
      a.cyl(charcoal,s*1.054,.81,z,.098,.154,'x')
      a.cyl(alloy,s*1.141,.81,z,.056,.031,'x',6)
    }
    // White headlights, dark intake, sacrificial guard.
    a.box(orange,s*.686,.469,-2.147,.53,.275,.106,.049)
    a.box(dark,s*.69,.475,-2.204,.426,.166,.04,.017)
    a.box(white,s*.681,.506,-2.231,.341,.049,.02,.009)
    for(let j=0;j<3;j++)a.box(amber,s*(.55+.091*j),.428,-2.229,.057,.026,.019)
    rod(alloy,.88,.15,-2.242,1.101,.526,-1.941,.047)
    a.box(orange,s*.694,.161,-2.224,.153,.144,.116,.04)
    a.cyl(dark,s*.694,.161,-2.293,.04,.036)
    // Rear heat sink packs, bumper, lights and external cage.
    a.box(charcoal,s*.882,.377,2.072,.274,.55,.226,.074)
    a.box(orange,s*.891,.404,2.193,.209,.463,.051,.022)
    a.box(dark,s*.891,.422,2.218,.143,.32,.026,.01)
    for(let j=0;j<4;j++)a.box(brake,s*.89,.533-j*.066,2.238,.113,.039,.019)
    rod(steel,.902,.123,2.23,1.115,.695,1.974,.04)
    rod(steel,1.113,.696,1.974,.842,1.289,.364,.048)
    rod(alloy,.77,.657,1.928,.77,.857,.98,.034)
    a.box(pearl,s*.789,.733,1.42,.273,.212,1.122,.064,.08)
    a.box(orange,s*.789,.754,1.558,.278,.199,.205,.027,.08)
    a.cyl(dark,s*.496,.014,2.17,.111,.181)
    a.hoop(copper,s*.496,.014,2.264,.093,.012,'z')
    a.box(brake,s*.526,.584,2.149,.326,.048,.038,.015)
    a.box(steel,s*.519,.203,2.159,.39,.04,.034)
    a.cyl(alloy,s*.237,.394,2.156,.018,.044,'z',6)
  }
  a.box(charcoal,0,.422,-2.178,.922,.214,.078,.031)
  for(let i=-5;i<=5;i++)a.box(steel,i*.071,.414,-2.224,.027,.157,.036)
  a.rod(alloy,new V(-.88,.152,-2.244),new V(.88,.152,-2.244),.044)
  a.rod(steel,new V(-.916,.14,2.247),new V(.916,.14,2.247),.043)
  a.box(ash,0,.822,1.185,1.382,.22,.949,.04,.162)
  a.box(dark,0,.944,1.172,1.279,.042,.909,.009,.162)
  for(let i=0;i<13;i++)a.box(ash,0,1.059-i*.011,.77+i*.067,1.234,.036,.03,0,.43)
  a.box(steel,0,.632,1.966,1.318,.135,.3,.042)
  a.box(dark,0,.408,2.093,1.484,.43,.117,.038)
  for(let i=-8;i<=8;i++)a.box(ash,i*.077,.382,2.16,.026,.239,.033)
  a.box(pearl,0,.412,2.189,.552,.25,.079,.023)
  a.box(orange,0,.44,2.237,.043,.19,.024)
  a.box(orange,0,.201,2.283,.215,.161,.041,.016)
  a.box(dark,0,.199,2.312,.12,.074,.034)
  // Removable rear stay, tread plate and recovery eye.
  for(const s of signs){
    a.box(charcoal,.534*s,.053,2.208,.42,.175,.112,.04)
    a.box(alloy,.431*s,.66,1.94,.34,.112,.18,.031)
    a.rod(steel,new V(.57*s,-.214,1.985),new V(.981*s,.087,2.193),.038)
    a.rod(ash,new V(.86*s,-.19,-1.884),new V(.55*s,.115,-2.231),.048)
    a.box(dark,.789*s,.82,1.437,.139,.06,.674,.019,.12)
    for(let i=0;i<4;i++)a.box(stone,.789*s,.876-i*.02,1.218+i*.13,.128,.033,.061,0,.08)
    a.box(dark,s*.96,.705,-.74,.044,.052,1.226,0,0,.009)
    for(let j=0;j<4;j++)a.cyl(alloy,s*1.112,.247+j*.103,-.708,.014,.018,'x',6)
  }
  a.box(orange,0,.619,1.89,1.432,.057,.342,.017)
  a.box(dark,0,.703,1.859,1.214,.114,.217,.032)
  a.box(brake,0,.718,1.987,.981,.023,.047)
  a.rod(charcoal,new V(-.747,.708,1.789),new V(.747,.708,1.789),.048)
  a.cyl(copper,0,.202,2.322,.046,.074)
  a.hoop(orange,0,.146,2.373,.086,.02,'z',20)
  for(let i=-4;i<=4;i++)a.box(ash,.138*i,-.028,-2.041,.073,.094,.258,0,-.35)
  a.box(orange,0,.602,-2.081,.35,.021,.154,0,-.36)
  return a.mesh()
}

function decals(model:T.Mesh,number:string){
  for(const s of signs){
    const logo=nameplate(number,.601,.443,'#18222b')
    logo.rotation.y=s*pi*.5;logo.position.set(s*1.108,.412,-.251)
    model.add(logo)
  }
  const deck=nameplate('I N T E R A S T R A',.921,.096,'#e9eced')
  deck.position.set(0,.405,1.996)
  deck.position.y=.695
  model.add(deck)
  const plate=nameplate('I A    '+number.split('').join(' '),.47,.173,number==='07'?'#12151b':'#fff9e9')
  plate.position.set(0,.421,2.235);model.add(plate)
  const brand=nameplate('I N T E R A S T R A',.81,.113,'#15181b')
  brand.rotation.set(-pi*.5-.38,pi,0,'YXZ')
  brand.position.set(0,.658,-1.963);model.add(brand)
  if(number!=='07'){
    const bib=new Workshop()
    bib.box(pearl,0,1.008,1.18,1.17,.043,.695,.013,.162)
    model.add(bib.mesh())
    const raceNumber=nameplate(number,.81,.51,'#fff8f3',900)
    raceNumber.rotation.x=-pi*.5+.162
    raceNumber.position.set(0,1.036,1.188)
    model.add(raceNumber)
  }
}

const up=new V(0,1,0),delta=new V()
function arm(parent:T.Group,a:V,b:V,r:number,mat:typeof alloy){
  const build=new Workshop()
  build.cyl(mat,0,0,0,r,1,'y',10)
  const mesh=build.mesh()
  parent.add(mesh)
  return (y:number,start=0,end=1)=>{
    delta.copy(b);delta.y+=y;delta.sub(a)
    mesh.position.copy(a).addScaledVector(delta,(start+end)*.5)
    mesh.scale.y=delta.length()*(end-start)
    mesh.quaternion.setFromUnitVectors(up,delta.normalize())
  }
}
// A small lens halo local to each LED. Opaque panels still occlude it.
function lamps(root:T.Group){
  const halo=new T.CanvasTexture(document.createElement('canvas'))
  const img=halo.image as HTMLCanvasElement
  img.width=img.height=128
  const ctx=img.getContext('2d')!
  const grad=ctx.createRadialGradient(64,64,0,64,64,64)
  for(const [at,alpha] of [[0,1],[.15,.66],[.36,.24],[.68,.043],[1,0]]){
    grad.addColorStop(at,'rgba(255,255,255,'+alpha+')')
  }
  ctx.fillStyle=grad;ctx.fillRect(0,0,128,128)
  const led=(color:number)=>new T.SpriteMaterial({map:halo,color,toneMapped:false,transparent:true,blending:T.AdditiveBlending,depthWrite:false})
  const front=led(0xffebcc),rear=led(0xff3811),motors=led(0x61cbff)
  const jets:T.Sprite[]=[]
  for(const s of signs){
    const headlight=new T.Sprite(front)
    headlight.position.set(.681*s,.51,-2.263);headlight.scale.set(.76,.41,1);root.add(headlight)
    const taillight=new T.Sprite(rear)
    taillight.position.set(.89*s,.431,2.275);taillight.scale.set(.53,.63,1);root.add(taillight)
    const drive=new T.Sprite(motors)
    drive.scale.set(1.06,.56,1)
    drive.position.set(.55*s,.073,2.31)
    root.add(drive);jets.push(drive)
  }
  front.opacity=.59
  return {front,rear,motors,jets}
}
// Share the fabricated meshes across the grid. Each vehicle retains its
// own paint, lamp intensity, wheel rotation and suspension transforms.
function kit(){
  return {wheel:tire(),shell:body(),guards:signs.flatMap(end=>signs.map(s=>guard(s,end)))}
}
let parts:ReturnType<typeof kit>
export function vehicle(spec?:{number:string,paint:number}){
  parts??=kit()
  const root=new T.Group(),{wheel,shell,guards}=parts
  const hull=shell.clone()
  const brakeGain={value:1}
  const marks=Array.from({length:3},()=>new T.Vector4(0,0,0,0))
  const finish=coating(spec?.paint,brakeGain,marks)
  decals(hull,spec?.number??'07')
  root.add(hull)
  const lights=lamps(root)
  const hubs=signs.flatMap((end,j)=>signs.map((s,k)=>{
    const z=end*wheelbase/2,x=s*track/2
    const hub=new T.Group()
    const tire=wheel.clone()
    tire.scale.x=s;hub.add(tire,guards[j*2+k].clone())
    root.add(hub)
    const links:ReturnType<typeof arm>[]=[]
    for(const j of signs)for(const k of signs){
      links.push(arm(root,new V(s*.76,j*.16-.13,z+k*.45),new V(s*1.478,j*.17,z),.044,j===1?steel:ash))
    }
    const top=new V(s*1.055,.81,z),bottom=new V(s*1.211,-.066,z)
    const ram=arm(root,top,bottom,.063,copper)
    const coilBody=new Workshop()
    for(let i=0;i<10;i++)coilBody.hoop(i===0||i===9?steel:orange,0,.055+i*.098,0,.081,.014,'y',14)
    const coil=coilBody.mesh()
    root.add(coil)
    const rod=arm(root,top,bottom,.044,alloy)
    return {update(sag:number,steer:number,angle:number){
      const y=sag-droop
      hub.position.set(x,y,z);hub.rotation.y=steer
      tire.rotation.x=-angle
      for(const link of links)link(y)
      rod(y,.38);ram(y,0,.55)
      coil.position.copy(top)
      delta.copy(bottom);delta.y+=y;delta.sub(top)
      coil.scale.y=delta.length()*.81
      coil.quaternion.setFromUnitVectors(up,delta.normalize())
    }}
  }))
  const stock=coating()
  root.traverse(item=>{
    if(item instanceof T.Mesh&&item.material===stock)item.material=finish
  })
  return {root,hubs,body(active:boolean,damage?:Rover['scars'],boost=0){
    brakeGain.value=damage?-1:active?4:1
    lights.front.opacity=damage?0:.59
    lights.rear.opacity=damage?0:active?.96:.33
    lights.motors.opacity=boost*1.55
    for(const jet of lights.jets)jet.visible=!damage&&boost>.02
    // Rigid parts share a finish but each rover carries its own scuffs.
    for(let i=0;i<marks.length;i++){
      const hit=damage?.[i]
      if(!hit){marks[i].w=0;continue}
      delta.copy(hit.at).applyQuaternion(root.quaternion).add(root.position)
      marks[i].set(delta.x,delta.y,delta.z,hit.size)
    }
  }}
}
