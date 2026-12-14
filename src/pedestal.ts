import * as T from 'three'
import {Vector3 as V} from 'three'
import {powder,twill,bridgeShape} from './trim.ts'
import {parts,paint,lit,lamp,orange,steel,deep,gray,graphite,ivory} from './ship.ts'
import {chamfer,ring,conduit,type Tools} from './metalwork.ts'
import {quadrant} from './handsets.ts'
import {cheeks,shelf} from './lining.ts'
import {fastening} from './pressure.ts'

export const rubber=paint(0x18191b,.04,.76,1.32)
export const panel=powder(0x46484a,.52,.378)
export const brushed=powder(0xb4ad9e,.85,.272)
export const crown=powder(0x746f69,.76,.309)
const chalk=powder(0xc6bba9,.37,.479,1.44)
const bolster=twill()
const block=paint(0x232526,.41,.54)
const amber=lit(0xff9a3f),tick=lit(0xe0c699)
const obsidian=paint(0x0b0e13,.28,.45)
const h=Math.PI/2,sides=[1,-1]

// The upper glare shield curves away from the screen into the side
// vents. Each return follows the same spline so the bright reveal and
// the compressible seal read as one surface when looking along the dash.
function dashLip(t:Tools){
  const rise=new T.CatmullRomCurve3([
    new V(0,-.155,-1.644),new V(.364,-.154,-1.63),new V(.512,-.145,-1.598),
    new V(.594,-.162,-1.572),new V(.903,-.158,-1.538),new V(1.192,-.149,-1.47),
    new V(1.262,-.133,-1.43),new V(1.376,-.094,-1.391),new V(1.53,-.122,-1.385)])
  const offsets=[
    [rubber,-.067,-.107],[rubber,-.011,-.083],
    [crown,.003,-.052],[crown,.004,-.027],[black,-.002,-.021],
    [chalk,-.004,.012],[chalk,-.028,.065],[panel,-.075,.077],
    [rubber,-.084,-.093]
  ] as const
  for(const s of sides){
    const curve=(u:number,level:number)=>{
      const p=rise.getPoint(u),[,y,z]=offsets[level]
      return new V(s*p.x,p.y+y,p.z+z)
    }
    for(let j=1;j<offsets.length;j++){
      for(let k=0;k<62;k++){
        const a=k/62,b=(k+1)/62
        t.quad(offsets[j][0],curve(a,j-1),curve(a,j),curve(b,j),curve(b,j-1),s<0)
      }
    }
    chamfer(t,rubber,s*.524,-.164,-1.55,.149,.067,.034,.022,.006,-1.02)
    chamfer(t,black,s*.524,-.157,-1.545,.109,.058,.026,.015,.004,-1.02)
    t.box(brushed,s*.524,-.15,-1.538,.069,.015,.039,.008,.51)
    for(const u of [.291,.433,.674,.921]){
      const p=curve(u,5)
      fastening(t,p.x,p.y,p.z,.005,-1.17)
    }
  }
  chamfer(t,black,0,-.181,-1.575,.742,.109,.029,.024,.006,-1.054)
  for(let i=-12;i<=12;i++)t.box(i%6?panel:crown,i*.0272,-.17,-1.568,.007,.033,.076,.002,.38)
  t.box(block,0,-.157,-1.544,.759,.009,.018,.003,.29)
}

function cowl(t:Tools){
  const {box,bar,tube}=t
  dashLip(t)
  // The continuous cowl is below the bottom edge of the glass.
  box(black,0,-.692,-1.334,3.47,.428,.936,.049)
  box(panel,0,-.42,-1.561,4.92,.386,.464,.041)
  box(rubber,0,-.228,-1.702,4.79,.084,.457,.023)
  box(deep,0,-.231,-1.514,2.412,.137,.162,.04)
  chamfer(t,block,0,-.19,-1.452,1.072,.151,.06,.041,.014,-1.26)
  chamfer(t,panel,0,-.181,-1.455,1.018,.118,.061,.022,.011,-1.26)
  for(let k=0;k<4;k++)box(deep,0,-.179+k*.003,-1.488+k*.015,.335,.011,.006,0,.16)
  for(const s of sides){
    box(steel,s*.52,-.222,-1.551,.093,.098,.24,.026,.13,0,-s*.48)
    box(chalk,s*.964,-.23,-1.504,.801,.148,.138,.029,.234,s*.102)
    box(deep,s*1.282,-.323,-1.21,.595,.211,.671,.049,.094,-s*.253)
    box(panel,s*1.175,-.299,-1.236,.382,.177,.627,.036,.074,-s*.253)
    const moulding=parts()
    chamfer(moulding,deep,0,0,0,.201,.497,.028,.023,.006,-h)
    chamfer(moulding,block,0,.01,0,.185,.489,.017,.023,.004,-h)
    chamfer(moulding,obsidian,0,.017,0,.142,.444,.01,.017,.003,-h)
    for(let k=0;k<14;k++)moulding.box(k%5?graphite:crown,0,.024,(k-6.5)*.03,.119,.008,.016,.0015,-.33)
    for(const dx of sides)for(const dz of sides)fastening(moulding,.077*dx,.02,.224*dz,.005,-h)
    const vent=moulding.finish()
    vent.position.set(s*1.117,-.21,-1.243)
    vent.rotation.set(.074,-s*.253,0,'YXZ')
    t.group.add(vent)
    box(chalk,s*1.487,-.38,-1.23,.677,.212,.73,.016,-.062,-s*.2)
    for(const k of sides){
      fastening(t,s*.425+k*.04,-.154,-1.439,.006,-h)
      box(steel,s*1.276,-.207,-1.21+.183*k,.024,.017,.103,.004)
    }
    bar(orange,new V(s*1.593,-.257,-1.452),new V(s*1.599,-.281,-1.001),.022,.034,.007)
  }
}
const paintedRail=powder(0xa14612,.5,.377,1.57)
const black=paint(0x14161a,.12,.68)
// Upper lamps report guidance, assist or free drift. The lower stack
// rises with the drive and warms to orange under braking.
export function stripLights(){
  const mode={value:1},push={value:0},braking={value:0},brightness={value:1}
  const material=new T.ShaderMaterial({
    uniforms:{mode,push,braking,brightness},toneMapped:false,
    vertexShader:`
      varying float height;
      void main(){
        height=position.y;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      varying float height;
      uniform float mode,push,braking,brightness;
      void main(){
        float duty=0.;
        vec3 lamp=vec3(1.,.58,.171);
        if(height>0.){
          float rank=floor((height-.013)/.046+.5);
          duty=(1.-step(.5,abs(mode-rank)))*1.36;
        }else{
          float rank=floor((height+.069)/.019+.5);
          lamp=mix(lamp,vec3(1.,.199,.033),braking);
          duty=clamp(.44+2.68*push-rank,.0,1.)*1.793;
        }
        gl_FragColor=vec4(vec3(.031,.023,.018)+brightness*duty*lamp,1.);
      }
    `
  })
  return {material,set(drive:number,flight:number,stop:boolean,lights:number,hidden:boolean,dt:number){
    mode.value=flight
    push.value=T.MathUtils.damp(push.value,drive,13,dt)
    braking.value=T.MathUtils.damp(braking.value,+stop,15,dt)
    brightness.value=hidden?0:.48+.52*lights
  }}
}
function lowerDesk(t:Tools,indicators:T.Material){
  const {box,tube}=t
  // Mounting bridge behind the three instrument clusters.
  box(graphite,0,-.361,-1.203,1.88,.452,.156,.035,-.809)
  box(panel,0,-.362,-1.175,1.741,.388,.149,.023,-.809)
  box(rubber,0,-.491,-.998,1.675,.124,.3,.032)
  chamfer(t,block,0,-.428,-1.003,1.586,.291,.072,.048,.012,-h)
  chamfer(t,panel,0,-.395,-.953,.665,.135,.035,.021,.009,-h)
  // Arched guard over the centre knee pad. Its return is moulded in
  // section so the gap and relief stay open when viewed from below.
  t.add(block,bridgeShape(.087),0,-.375,-.913)
  t.add(chalk,bridgeShape(.097),0,-.3721,-.911)
  chamfer(t,black,0,-.441,-.869,.567,.088,.041,.015,.008)
  box(black,0,-.506,-.779,.657,.114,.193,.037)
  box(bolster,0,-.467,-.761,.552,.065,.167,.025)
  for(const s of sides){
    box(crown,s*.275,-.458,-.739,.016,.043,.158,.006)
    t.bar(block,new V(s*.248,-.435,-.816),new V(s*.248,-.435,-.698),.003,.003)
    for(let i=0;i<14;i++)box(gray,s*.248,-.434,-.807+.0077*i,.001,.001,.004)
  }
  for(const s of sides){
    chamfer(t,black,s*.48,-.408,-.943,.351,.214,.053,.032,.009,-h)
    chamfer(t,panel,s*.48,-.397,-.943,.345,.21,.047,.024,.006,-h)
    chamfer(t,panel,s*.353,-.407,-.86,.107,.065,.064,.01,.004)
    chamfer(t,black,s*.354,-.411,-.827,.069,.03,.011,.009,.002)
    box(crown,s*.38,-.405,-.822,.013,.006,.004,.001)
    chamfer(t,block,s*.513,-.401,-.885,.112,.056,.034,.009,.006,-h)
    box(chalk,s*.567,-.482,-.741,.127,.138,.332,.034)
    box(crown,s*.537,-.418,-.759,.038,.037,.226,.012)
    for(const a of sides){
      for(const q of [.302,.39,.646])fastening(t,s*q,-.378,-.946+.056*a,.006,-h)
      fastening(t,s*.28,-.398,-.81,.0054)
    }
    // Burnt-orange restraint handles in recessed pockets.
    const grip=paintedRail
    conduit(t,grip,[[s*.342,-.416,-.847],[s*.342,-.413,-.799],[s*.35,-.414,-.773],
      [s*.386,-.412,-.765],[s*.447,-.412,-.763],[s*.485,-.415,-.757],[s*.513,-.431,-.733],[s*.541,-.435,-.731]],.013,20)
    tube(black,s*.505,-.433,-.731,.022,.027,h,h,.022,26)
    tube(crown,s*.494,-.433,-.731,.021,.005,h,h,.021,26)
    tube(brushed,s*.342,-.413,-.811,.018,.039)
    tube(black,s*.342,-.413,-.795,.019,.008)
    for(const u of [.382,.471]){
      tube(crown,s*u,-.412,-.764,.0146,.003,h,h,.0146,26)
    }
    // A pair of recessed release slots and countersunk bolts in the sill.
    chamfer(t,block,s*.222,-.368,-.878,.078,.019,.006,.004,.001,-h)
    box(black,s*.222,-.365,-.879,.064,.003,.01,.001)
    box(steel,s*.223,-.364,-.88,.047,.003,.004,.001)
    for(const x of [.138,.271])fastening(t,s*x,-.368,-.877,.0041,-h)
    // Removable covers seat within a narrow dark gasket.
    chamfer(t,black,s*.443,-.3737,-.924,.133,.087,.004,.012,.0008,-h)
    chamfer(t,graphite,s*.443,-.3726,-.924,.128,.082,.004,.011,.0009,-h)
    for(const e of sides)for(const f of sides)fastening(t,s*.443+e*.051,-.37,-.924+.029*f,.0038,-h)
    for(const u of [.351,.577])fastening(t,s*u,-.373,-.877,.0045,-h)
    box(black,s*.554,-.374,-.928,.007,.004,.087,.0014)
    box(gray,s*.564,-.374,-.928,.003,.004,.087,.001)
    box(deep,s*.707,-.499,-.664,.357,.173,.793,.035)
    box(bolster,s*.722,-.446,-.582,.326,.088,.445,.043)
    box(brushed,s*.834,-.436,-.733,.027,.033,.623,.011)
  }
  // Low instrument separators and side status annunciators.
  for(const s of sides){
    const x=s*.403
    const g=new T.Group()
    g.position.set(x,-.28,-1.135);g.rotation.x=-.821
    const p=parts()
    chamfer(p,black,0,0,-.043,.072,.34,.091,.012,.005)
    chamfer(p,crown,0,.008,-.003,.063,.312,.025,.009,.004)
    chamfer(p,block,0,.032,.009,.05,.238,.015,.006,.003)
    for(let j=0;j<3;j++){
      p.box(black,0,.105-j*.046,.018,.041,.034,.013,.004)
      p.box(indicators,0,.105-j*.046,.027,.024,.005,.005,.001)
    }
    for(let j=0;j<3;j++)p.box(indicators,0,-.031-j*.019,.019,.019,.006,.003)
    for(const y of [.14,-.127])fastening(p,0,y,.018,.005)
    g.add(p.finish());t.group.add(g)
  }
}
function socket(t:Tools,x:number,z:number,stick:boolean){
  const {box,tube}=t
  const y=-.402
  chamfer(t,rubber,x,y-.044,z,.299,.343,.079,.047,.012,-h)
  chamfer(t,crown,x,y-.019,z,.278,.321,.049,.04,.011,-h)
  chamfer(t,panel,x,y-.003,z,.26,.297,.027,.035,.006,-h)
  for(const s of sides)for(const e of sides)fastening(t,x+.103*s,y+.011,z+.109*e,.006,-h)
  if(stick){
    for(const [k,m] of [seal,steel,black,rubber,crown,obsidian].entries()){
      tube(m,x,y+.011+.007*k,z,.119-.012*k,.021,0,0,.117-.012*k,42)
    }
    for(const s of sides){
      const a=s*.9
      fastening(t,x+Math.sin(a)*.106,y+.027,z+Math.cos(a)*.106,.0045,-h)
    }
    conduit(t,black,[[x+.08,y+.025,z+.035],[x+.124,y+.049,z+.038],[x+.141,y+.029,z+.011],[x+.146,y-.014,z-.051]],.008,14)
  }else quadrant(t,x,y,z)
}
const seal=paint(0x0b0c10,.13,.69)
export function pedestal(indicators:T.Material,compact=false){
  const t=parts()
  if(compact){
    chamfer(t,black,0,-.488,-1.281,1.89,.429,.221,.08,.042)
    chamfer(t,panel,0,-.292,-1.365,1.88,.133,.112,.031,.023)
    t.box(rubber,0,-.208,-1.358,1.738,.076,.142,.03)
  }else{cowl(t);cheeks(t)}
  lowerDesk(t,indicators);shelf(t)
  socket(t,-.759,-.892,false)
  socket(t,.75,-.92,true)
  return t.finish()
}
export function dial(t:Tools,x:number,y:number,main=false){
  const {tube,box}=t
  const r=main?.033:.028
  tube(black,x,y,.01,r+.011,.018,undefined,0,r+.009,32)
  tube(main?lamp:crown,x,y,.021,r+.005,.009,undefined,0,r+.005,32)
  const knob=parts()
  knob.tube(steel,0,0,.038,r,.033,undefined,0,r,32)
  for(let i=0;i<32;i++){
    const a=i*Math.PI/16
    knob.box(panel,Math.cos(a)*r,Math.sin(a)*r,.041,.003,.0024,.023,0,0,0,a)
  }
  knob.tube(crown,0,0,.056,r*.96,.009,undefined,0,r*.87,32)
  knob.tube(panel,0,0,.061,r*.81,.003,undefined,0,r*.81,32)
  knob.box(tick,0,.015,.064,.0036,.018,.002)
  knob.tube(black,0,0,.064,.005,.002,undefined,0,.005,10)
  knob.tube(crown,0,0,.065,.0041,.002,undefined,0,.0041,10)
  for(let k=0;k<11;k++){
    const a=(k-5)*.349
    box(k===5?lamp:gray,x+Math.sin(a)*(r+.016),y+Math.cos(a)*(r+.016),.004,.002,.005,.009,0,0,-a)
  }
  const top=knob.finish()
  top.position.set(x,y,0)
  return top
}
