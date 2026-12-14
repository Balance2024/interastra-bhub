import * as T from 'three'
import {Vector3 as V} from 'three'
import {chamfer,conduit,jacket,ring,type Tools} from './metalwork.ts'
import {parts,rows,sections,paint,lit,steel,gray,graphite,orange,deep,ivory,lamp} from './ship.ts'
const seam=paint(0x201f1e,.34,.61),insulation=paint(0x2b2c2d,.24,.58)
const ceramic=paint(0xc6bdab,.22,.42),aluminium=paint(0xb2ab9f,.78,.34)
const alloy=paint(0x635d53,.63,.38),soot=paint(0x151819,.36,.56)
const amber=paint(0xb57635,.63,.39),tile=paint(0x4c4d50,.42,.49),glass=paint(0x182024,.72,.17)
const light=lit(0xfff1cc)
light.color.multiplyScalar(3.22)
const PI=Math.PI,h=PI/2,signs=[1,-1]

function serviceBus(t:Tools){
  const {box,tube}=t
  // Fixed dorsal beacon housing, including its unlit glass at rest.
  tube(graphite,0,2.238,10.34,.246,.083,0)
  tube(steel,0,2.298,10.34,.181,.066,0)
  tube(glass,0,2.389,10.34,.135,.119,0,0,.112)
  jacket(t,insulation,0,0,[[1.95,3.35,2.08],[3.43,3.18,2.12],[4.63,2.59,1.97],[11.87,2.44,1.91],[13.5,2.02,1.62]],.74)
  for(const [k,station] of [3.11,3.72,5.06,8.23,11.41,12.03].entries()){
    const r=k<2?2.86:2.46
    jacket(t,k===1?gray:alloy,0,0,[[station,r,2.04],[station+.047,r+.07,2.135],[station+.29,r+.07,2.135],[station+.353,r,2.04]],.62,false)
    jacket(t,k===1?orange:deep,0,0,[[station+.109,r+.081,2.146],[station+.173,r+.081,2.146]],.62,false)
    for(let j=-3;j<=3;j++){
      tube(steel,j*.43,2.148,station+.232,.033,.036,0,0,.033,8)
    }
  }
  for(const side of signs){
    const x=side*1.51
    for(let j=0;j<8;j++){
      const z=3.67+j*1.077
      if(j!==1&&j!==4){
        box(j%3?graphite:tile,x,1.819,z,1.26,.226,1.034,.046,0,0,-side*.49)
        box(soot,x+side*.09,1.91,z,.48,.096,.64,.029,0,0,-side*.49)
        for(let k=0;k<5;k++)box(steel,x+side*.085,1.969,z-.24+k*.12,.374,.056,.033,0,0,0,-side*.49)
      }
      box(j%2?tile:graphite,side*.57,-1.999,z,1.09,.095,1.028,.022)
    }
    for(let k=0;k<4;k++){
      const p=(.147+k*.289)*side
      tube(k===1?amber:steel,p,1.989,7.41,.086,7.87)
      for(let j=0;j<6;j++){
        tube(soot,p,1.993,4.02+1.47*j,.109,.15)
        tube(aluminium,p,1.995,4.05+1.47*j,.121,.045)
      }
    }
    for(let j=0;j<2;j++){
      const z=6.11+3.212*j
      chamfer(t,graphite,0,2.088,z+.58,1.97,2.66,.15,.186,.036,-h)
      chamfer(t,j?tile:alloy,0,2.173,z+.58,1.81,2.55,.068,.166,.016,-h)
      for(let k=0;k<6;k++)box(deep,side*.612,2.221,z+k*.151,.234,.04,.066,.011)
      box(steel,side*.88,2.21,z+.55,.06,.085,1.77,.022)
    }
    for(let j=0;j<3;j++){
      const z=4.55+3.26*j
      box(blackBrace,side*2.503,-.25,z,.67,1.06,1.61,.061)
      box(gray,side*2.65,-.27,z,.095,.82,1.49,.022)
      tube(steel,side*2.73,.229,z,.089,1.31)
    }
    jacket(t,soot,side*3.33,0,[[7.218,.99,1.01],[7.72,1.39,1.42],[11.63,1.27,1.37],[12.18,.77,.81]],.46)
    for(let j=0;j<3;j++){
      tube(j===1?gray:steel,side*2.88,-.94+j*.394,6.57,.139,5.56,h,h)
      tube(soot,side*2.665,-.94+j*.394,6.57,.209,.48,h,h)
    }
  }
  // Central propellant and thermal service interface at the stern.
  jacket(t,tile,0,0,[[12.1,2.276,1.988],[13.24,2.108,1.761],[13.73,1.93,1.584]],.69)
  jacket(t,alloy,0,0,[[13.654,2.013,1.66],[13.757,2.01,1.648],[13.88,1.91,1.608]],.69)
  chamfer(t,deep,0,0,13.894,3.28,2.65,.123,.48,.026)
  for(const s of signs){
    for(let j=0;j<6;j++)box(tile,1.296*s,-.575+j*.219,14.012,.44,.081,.167,.012,.17)
    box(lamp,1.039*s,1.097,14.01,.47,.067,.055)
  }
  tube(blackBrace,0,0,13.962,1.057,.24,h,0,1.057,36)
  for(const [i,m] of [steel,alloy,deep,aluminium,soot].entries())ring(t,m,0,0,14.086+i*.019,1.027-i*.094,.05)
  tube(soot,0,0,14.14,.625,.113)
  for(let j=0;j<12;j++){
    const angle=j*PI/6,dx=Math.cos(angle),dy=Math.sin(angle)
    tube(j%3?gray:lamp,.892*dx,.892*dy,14.165,.045,.032,h,0,.045,8)
    box(blackBrace,.446*dx,.446*dy,14.223,.216,.155,.06,.026,0,0,angle)
  }
}
const blackBrace=paint(0x393a39,.72,.41)
function upperCabin(t:Tools){
  const {box,tube,bar}=t
  // Black ceramic tiles protect the dorsal observation compartment.
  chamfer(t,deep,0,2.434,-10.421,3.448,5.768,.056,.38,.012,-h)
  for(let j=0;j<8;j++)for(let k=0;k<6;k++){
    const x=(k-2.5)*.557,z=-12.849+j*.691
    const corner=(k===0||k===5)&&(j===7||j===0)
    chamfer(t,(j*11+k)%5?graphite:tile,x,2.47,z,.546,.677,.041,corner?.118:.017,.008,-h)
  }
  for(let k=0;k<4;k++){
    const z=-13.17+k*.27
    box(alloy,0,2.492,z,2.06,.045,.032)
  }
  const hatch=-5.873
  tube(deep,0,2.451,hatch,1.284,.146,0,0,1.275,48)
  tube(alloy,0,2.534,hatch,1.181,.121,0,0,1.146,48)
  tube(ivory,0,2.612,hatch,1.043,.196,0,0,.935,48)
  topHatch(t,hatch)
  ring(t,steel,0,2.634,hatch,1.108,.036,h)
  for(let j=0;j<12;j++){
    const a=PI*j/6,dx=Math.cos(a),dz=Math.sin(a)
    box(j%3?alloy:deep,dx*1.149,2.683,hatch+dz*1.149,.229,.127,.128,.022,0,-a)
    tube(aluminium,dx*1.133,2.761,hatch+dz*1.133,.033,.04,0,0,.033,10)
  }
  for(const s of signs){
    // Tapered cladding scored across the angled roof and chin.
    const rows3=rows.map(row=>sections(row,s))
    for(const n of [0,1,2,6,7]){
      for(const u of [.23,.49,.76,.94]){
        const a=rows3[n][3].clone().lerp(rows3[n][4],u)
        const b=rows3[n+1][3].clone().lerp(rows3[n+1][4],u)
        bar(alloy,a,b,.017,.018)
      }
      for(const u of [.21,.77]){
        const a=rows3[n][0].clone().lerp(rows3[n][1],u)
        const b=rows3[n+1][0].clone().lerp(rows3[n+1][1],u)
        bar(gray,a,b,.019,.017)
      }
    }
    for(const j of [2,3,6,7,8]){
      const list=rows3[j]
      for(let k=1;k<list.length;k++)bar(j===6?seam:gray,list[k-1],list[k],.023,.025)
    }
    for(const j of [4,5]){
      const list=rows3[j]
      for(let k=1;k<list.length;k++){
        const a=list[k-1],b=list[k]
        bar(seam,a,b,.093,.097,.022)
        const q=new V(.024*s,j===4?-.052:.052,-.017)
        bar(steel,a.clone().add(q),b.clone().add(q),.029,.032)
      }
    }
    for(let j=0;j<4;j++){
      const z=-11.704+j*2.034
      const offset=j===0?1.96:2.318,w=j===0?.361:1.037
      chamfer(t,j===3?ceramic:ivory,s*offset,2.438,z,w,2.013,.055,.065,.012,-h)
      for(const k of signs)for(const u of signs)tube(alloy,s*offset+(w*.5-.074)*k,2.472,z+.845*u,.028,.021,0,0,.028,8)
      box(soot,s*(offset+.056),2.468,z+.646,.198,.02,.061)
      if(j<3){
        const x=s*(j===0?1.981:j===1?2.62:2.977)
        const start=z-.862,end=z+.862
        conduit(t,j===2?amber:alloy,[[x,2.455,start],[x,2.661,start],[x,2.74,start+.097],[x,2.74,end-.098],[x,2.66,end],[x,2.455,end]],.027)
        for(const zz of [start,end])tube(steel,x,2.518,zz,.055,.117,0)
      }
    }
    for(let j=0;j<5;j++)bar(alloy,new V(s*1.71,2.442,-12.313+j*1.904),new V(s*1.781,2.443,-10.424+j*1.904),.018,.017)
    // Recessed running lamps in a double seal under the forward glazing.
    const lx=s*1.631
    chamfer(t,alloy,lx,-.394,-16.72,1.118,.23,.071,.058,.009,.219)
    chamfer(t,seam,lx,-.389,-16.752,1.026,.159,.045,.043,.008,.219)
    chamfer(t,glass,lx,-.385,-16.775,.833,.097,.022,.031,.006,.219)
    for(let i=0;i<4;i++)box(light,lx-.267+.178*i,-.381,-16.786,.163,.042,.012,0,.219)
    for(const j of signs)tube(aluminium,lx+.465*j,-.384,-16.774,.024,.014,h+.219,0,.024,8)
    box(steel,s*4.42,-.282,-7.83,.141,.156,6.24,.046)
    for(let j=0;j<3;j++){
      box(s===1?ceramic:ivory,s*3.688,-1.528,-7.92+j*1.774,.779,.246,1.746,.05,0,0,s*.776)
      box(alloy,s*3.855,-1.471,-7.88+j*1.774,.58,.198,.18,.037,0,0,s*.776)
    }
  }
  chamfer(t,deep,0,2.193,-14.258,2.392,.77,.077,.069,.014,-h-.272)
  for(let j=0;j<5;j++)box(tile,0,2.159+j*.041,-14.56+j*.143,2.21,.063,.065,0,-.217)
}
function midBody(t:Tools){
  const {box,tube}=t
  // Pressure collar joins the canopy to the narrower service compartment.
  jacket(t,seam,0,.121,[[-4.354,4.434,2.26],[-3.111,4.404,2.257]],.41)
  jacket(t,orange,0,.121,[[-4.301,4.421,2.27],[-4.23,4.504,2.31],[-3.392,4.5,2.307],[-3.32,4.44,2.27]],.41)
  jacket(t,ivory,0,.119,[[-3.248,4.481,2.29],[-1.212,4.461,2.267]],.46)
  jacket(t,ceramic,0,.119,[[-1.187,4.456,2.269],[.473,4.461,2.256]],.46)
  jacket(t,ivory,0,.119,[[.498,4.46,2.256],[2.24,4.307,2.232],[2.927,3.995,2.105],[3.21,3.598,1.995]],.45)
  for(const side of signs){
    const x=side*4.532
    // Pressure hatch, hinge bars, handles, inset glazing.
    chamfer(t,seam,x,0,-2.069,1.723,2.448,.157,.241,.038,0,h*side)
    chamfer(t,gray,x+side*.092,0,-2.069,1.55,2.329,.10,.23,.024,0,h*side)
    chamfer(t,ceramic,x+side*.146,0,-2.069,1.422,2.19,.085,.194,.02,0,h*side)
    chamfer(t,alloy,x+side*.191,.436,-2.069,.609,.837,.067,.122,.014,0,h*side)
    chamfer(t,glass,x+side*.225,.436,-2.069,.45,.666,.051,.089,.012,0,h*side)
    for(const j of signs){
      box(gray,x+.168*side,j*.662,-1.352,.153,.324,.114,.029)
      box(steel,x+.233*side,j*.67,-1.345,.117,.281,.074,.025)
      for(let k=0;k<8;k++)tube(blackBrace,x+.18*side,-.831+k*.237,-2.742,.024,.042,h,h,.024,6)
      box(steel,x+.189*side,j*.2-.52,-2.53,.073,.047,.173,.015)
    }
    tube(blackBrace,x+.235*side,-.536,-2.423,.037,.487,0)
    // A hood protects the hatch light from a hand on the rail. A second,
    // cooler lamp throws across the service manifold under its own lip.
    for(const [index,z] of [-2.067,1.612].entries()){
      const y=index?1.242:1.373
      const out=index?4.966:4.914
      const mid=(out+4.512)/2
      chamfer(t,seam,side*4.531,y-.018,z,1.044,.236,.171,.081,.019,0,h*side)
      chamfer(t,graphite,side*mid,y,z,out-4.416,.916,.14,.077,.017,-h)
      chamfer(t,index?ceramic:ivory,side*mid,y+.066,z,out-4.387,.931,.051,.076,.011,-h)
      box(alloy,side*(out+.036),y-.007,z,.061,.154,.792,.022)
      box(index?light:lamp,side*(out-.031),y-.077,z,.088,.04,.582,.013)
      box(index?light:lamp,side*(out+.069),y-.043,z,.027,.041,.567,.009)
      for(const s of signs){
        tube(steel,side*(out-.012),y+.098,z+s*.315,.024,.014,0,0,.024,8)
        box(soot,side*mid,y-.06,z+s*.384,.275,.082,.055,.014)
      }
    }
    box(orange,x+.195*side,-.552,-1.876,.04,.109,.281,.015)
    // Exposed service bay with steel conduits and coolant manifolds.
    chamfer(t,blackBrace,x-.066*side,.126,.949,3.436,1.896,.155,.231,.036,0,h*side)
    chamfer(t,soot,x+.018*side,.13,.972,3.204,1.686,.067,.175,.014,0,h*side)
    for(let k=0;k<8;k++){
      const z=-.356+.386*k
      box(tile,x+.069*side,.19,z,.104,1.331,.207,.036)
      box(steel,x+.109*side,.53,z,.154,.348,.087,.018)
    }
    for(let k=0;k<3;k++){
      const y=-.572+k*.38,xx=x+(.236+k*.01)*side
      conduit(t,k===1?steel:alloy,[[xx-.1*side,y,-.53],[xx,y,-.385],[xx,y,.09],[xx,y,.26],[xx,y+.238,.53],[xx,y+.239,.785],[xx,y+.239,1.964],[xx,y+.371,2.191],[xx-.1*side,y+.474,2.276]],.081)
      for(let j=0;j<4;j++){
        const z=.746+j*.395
        tube(soot,xx,y+.238,z,.107,.086)
        tube(j===1?amber:steel,xx,y+.238,z+.041,.115,.052)
      }
    }
    for(const j of signs){
      box(gray,x+.051*side,1.054*j,.863,.131,.098,2.925,.024)
      if(j<0)box(lamp,x+.11*side,1.017*j,1.885,.028,.061,.421)
      tube(steel,side*3.427,j*1.25,3.016,.164,2.33)
      tube(blackBrace,side*3.425,j*1.25,3.477,.186,.522)
    }
    // Step and restraint rail.
    box(alloy,4.629*side,-1.172,-1.468,.682,.116,3.212,.035)
    for(let k=0;k<16;k++)box(blackBrace,4.654*side,-1.103,-2.875+k*.187,.568,.025,.034)
    for(const j of [0,1]){
      const xx=4.92*side,y=-.737+j*.487
      tube(j?amber:alloy,xx,y,-1.48,.029,3.044)
      for(let k=0;k<4;k++)tube(blackBrace,xx,-.716,-2.961+k*.993,.036,.937,0)
    }
    for(let j=0;j<4;j++){
      const z=-2.44+1.246*j
      box(j%2?ivory:ceramic,side*2.411,2.384,z,1.893,.113,1.216,.026)
      box(gray,side*2.47,2.457,z-.325,.271,.052,.136,.012)
      box(tile,side*1.15,-2.164,z,2.255,.143,1.22,.053)
      for(let k=0;k<4;k++)box(steel,side*1.01,-2.25,z-.387+k*.212,1.12,.044,.043)
    }
    tube(gray,side*3.267,2.554,-1.12,.047,3.722)
    for(let k=0;k<4;k++)tube(steel,side*3.268,2.426,-2.911+k*1.188,.043,.282,0)
    chamfer(t,graphite,side*3.87,1.929,.506,1.413,.452,.117,.091,.021,-.792,0,side*-.726)
  }
  // Dorsal instrument pack.
  chamfer(t,graphite,0,2.399,-.366,2.63,5.33,.221,.286,.039,-h)
  chamfer(t,ceramic,0,2.545,-.53,2.39,4.89,.24,.365,.049,-h)
  box(alloy,0,2.695,-.231,1.69,.16,2.81,.063)
  box(deep,0,2.775,.09,1.521,.085,1.69,.035)
  for(let k=0;k<11;k++)box(tile,0,2.859,-.617+k*.142,1.43,.09,.044,0,.36)
  chamfer(t,gray,0,2.785,-1.97,1.425,1.197,.369,.212,.064,-h)
  chamfer(t,ivory,0,3.039,-2.143,1.019,.731,.264,.118,.052,-h)
  box(deep,0,3.091,-2.521,.736,.152,.096,.034)
  for(const s of signs)tube(glass,.207*s,3.082,-2.589,.067,.1)
}

export function details(){
  const t=parts()
  upperCabin(t);midBody(t);serviceBus(t);keel(t)
  return t.finish()
}

// A pressure hatch with a recessed turn-bar and three cam locks.
function topHatch(t:Tools,z:number){
  const {tube,box}=t
  tube(seam,0,2.712,z,.806,.018,0,0,.805,64)
  tube(ceramic,0,2.726,z,.772,.035,0,0,.742,64)
  ring(t,steel,0,2.742,z,.736,.012,h)
  chamfer(t,seam,0,2.748,z,.817,.236,.031,.062,.009,-h)
  chamfer(t,soot,0,2.764,z,.748,.182,.017,.052,.005,-h)
  box(alloy,0,2.788,z,.52,.042,.047,.012)
  for(const sign of signs){
    tube(steel,sign*.256,2.777,z,.044,.063,0)
    tube(gray,sign*.256,2.811,z,.024,.017,0,0,.023,8)
  }
  for(let i=0;i<24;i++){
    const a=i*PI/12
    const x=Math.cos(a),y=Math.sin(a)
    if(i%8===3){
      box(soot,x*.667,2.756,z+y*.667,.215,.033,.133,.016,0,-a)
      box(orange,x*.635,2.774,z+y*.635,.101,.034,.091,.013,0,-a)
    }else tube(i%2?alloy:gray,x*.695,2.746,z+y*.695,.016,.009,0,0,.016,6)
  }
  for(const s of signs){
    box(gray,s*.281,2.745,z-.41,.066,.012,.148)
    box(orange,s*.282,2.751,z-.428,.065,.014,.016)
  }
}

// Bolted inspection panels on the belly follow the actual lower perimeter.
function keel(t:Tools){
  const {box,tube,bar}=t
  const y=-2.137
  for(const s of signs){
    const curve=sections(rows[0],s)
    for(let i=1;i<curve.length;i++)bar(gray,curve[i-1],curve[i],.025,.025)
    for(let j=0;j<6;j++){
      const z=-14.359+1.777*j
      const width=j===0?2.23:j===1?2.62:3.08
      const x=s*(.174+width/2)
      chamfer(t,gray,x,y-.008,z,width+.018,1.776,.033,.076,.008,h)
      chamfer(t,j===0||j===3?ceramic:ivory,x,y-.026,z,width,1.748,.053,.093,.011,h)
      for(const a of signs)for(const b of signs){
        const dx=x+a*(width*.5-.112),dz=z+b*.733
        tube(alloy,dx,y-.06,dz,.036,.024,0,0,.034,8)
        tube(deep,dx,y-.074,dz,.018,.012,0,0,.018,6)
      }
      box(alloy,x-s*.812,y-.054,z+.431,.262,.02,.087,.011)
      if(j>2)box(j===4?orange:gray,x+s*1.086,y-.055,z+.514,.386,.017,.053)
    }
    // Optical sensors, radiator insets, and protected lines.
    chamfer(t,alloy,s*1.722,-2.237,-12.581,1.676,1.37,.102,.16,.021,h)
    chamfer(t,seam,s*1.722,-2.306,-12.581,1.462,1.183,.057,.147,.014,h)
    for(let i=0;i<2;i++){
      const x=s*(1.414+.632*i)
      tube(graphite,x,-2.368,-12.543,.292,.127,0)
      ring(t,steel,x,-2.433,-12.543,.271,.021,h)
      tube(glass,x,-2.428,-12.543,.235,.029,0,0,.24,40)
    }
    chamfer(t,alloy,s*2.086,-2.226,-8.124,1.67,2.678,.123,.206,.037,h)
    chamfer(t,deep,s*2.086,-2.289,-8.124,1.501,2.484,.059,.152,.016,h)
    for(let j=0;j<16;j++)box(j%5?graphite:tile,s*2.086,-2.339,-9.201+j*.143,1.28,.075,.065,0,.52)
    for(const j of signs)bar(steel,new V(s*(2.086+j*.557),-2.377,-9.157),new V(s*(2.086+j*.557),-2.377,-7.088),.041,.041,.008)
    for(let j=0;j<3;j++)box(j===0?seam:orange,s*1.02,-2.2,-5.08-j*.11,1.359,.025,.046)
  }
  box(gray,0,y-.019,-9.98,.315,.054,10.04,.019)
  box(seam,0,y-.045,-10.044,.185,.045,9.88,.014)
  for(let i=0;i<18;i++)box(alloy,0,y-.074,-14.64+.534*i,.268,.053,.085,.012)
  chamfer(t,gray,0,-2.215,-6.795,1.891,3.89,.162,.24,.033,h)
  chamfer(t,graphite,0,-2.33,-6.795,1.757,3.691,.137,.154,.026,h)
  for(let j=0;j<10;j++)box(tile,0,-2.417,-8.24+.321*j,1.463,.081,.287,.017)
}
